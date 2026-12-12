import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import * as Y from "yjs";

export type RoomClock = (client: PoolClient) => Promise<Date>;

export const databaseRoomTime: RoomClock = async (client) => {
  const {
    rows: [time],
  } = await client.query<{ now: Date }>("SELECT clock_timestamp() AS now");
  if (!time) throw new Error("Database clock is unavailable.");
  return time.now;
};

type SharedEvent =
  | { kind: "start" | "end"; actorId: string | null }
  | { kind: "consent"; actorId: string; aiAllowed: boolean }
  | { kind: "edit"; actorId: string; requestId: string; update: Buffer };

// The caller holds the room lock until any accompanying state or snapshot commits.
export async function appendRoomEvent(client: PoolClient, roomId: string, event: SharedEvent) {
  const { rows } = await client.query<{ seq: string }>(
    `UPDATE trestel.rooms SET next_seq = next_seq + 1 WHERE id = $1
     RETURNING (next_seq - 1)::text AS seq`,
    [roomId],
  );
  const seq = rows[0]?.seq;
  if (!seq) throw new Error("Event has no room.");
  if (event.kind === "edit") {
    await client.query(
      `INSERT INTO trestel.room_events
        (room_id, seq, actor_id, kind, visibility, client_request_id, update_bytes)
       VALUES ($1, $2, $3, 'edit', 'shared', $4, $5)`,
      [roomId, seq, event.actorId, event.requestId, event.update],
    );
  } else {
    await client.query(
      `INSERT INTO trestel.room_events (room_id, seq, actor_id, kind, visibility, payload)
       VALUES ($1, $2, $3, $4, 'shared', $5)`,
      [
        roomId,
        seq,
        event.actorId,
        event.kind,
        event.kind === "consent" ? { aiAllowed: event.aiAllowed } : {},
      ],
    );
  }
  return seq;
}

export const roomTextRoot = "code";
const digest = (text: string) =>
  createHash("sha256").update(text.replace(/\r\n?/g, "\n")).digest("hex");

export function readSnapshot(state: Uint8Array, sha256: string) {
  const doc = new Y.Doc();
  try {
    const text = doc.getText(roomTextRoot);
    Y.applyUpdate(doc, state);
    if (doc.share.size !== 1 || digest(text.toString()) !== sha256) {
      throw new Error("Invalid room snapshot.");
    }
    return doc;
  } catch (error) {
    doc.destroy();
    throw error;
  }
}

async function writeSnapshot(client: PoolClient, roomId: string, seq: string, doc: Y.Doc) {
  await client.query(
    "INSERT INTO trestel.snapshots (room_id, seq, y_state, sha256) VALUES ($1, $2, $3, $4)",
    [
      roomId,
      seq,
      Buffer.from(Y.encodeStateAsUpdate(doc)),
      digest(doc.getText(roomTextRoot).toString()),
    ],
  );
}

export async function writeInitialSnapshot(
  client: PoolClient,
  roomId: string,
  seq: string,
  starter: string,
) {
  const doc = new Y.Doc();
  try {
    if (starter) doc.getText(roomTextRoot).insert(0, starter);
    await writeSnapshot(client, roomId, seq, doc);
  } finally {
    doc.destroy();
  }
}

export async function writeFinalSnapshot(
  client: PoolClient,
  roomId: string,
  actorId: string | null,
) {
  const {
    rows: [base],
  } = await client.query<{ seq: string; y_state: Buffer; sha256: string }>(
    "SELECT seq, y_state, sha256 FROM trestel.snapshots WHERE room_id = $1 ORDER BY seq DESC LIMIT 1",
    [roomId],
  );
  if (!base) throw new Error("Room snapshot is missing.");
  const doc = readSnapshot(base.y_state, base.sha256);
  try {
    const { rows } = await client.query<{ update_bytes: Buffer }>(
      `SELECT update_bytes FROM trestel.shared_room_events
       WHERE room_id = $1 AND seq > $2 AND update_bytes IS NOT NULL ORDER BY seq`,
      [roomId, base.seq],
    );
    for (const row of rows) Y.applyUpdate(doc, row.update_bytes);
    if (doc.share.size !== 1) throw new Error("Room has unexpected shared document roots.");
    const seq = await appendRoomEvent(client, roomId, { kind: "end", actorId });
    await writeSnapshot(client, roomId, seq, doc);
  } finally {
    doc.destroy();
  }
}

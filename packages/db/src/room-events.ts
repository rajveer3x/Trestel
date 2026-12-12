import type { PoolClient } from "pg";

// The caller holds the room lock so consent and its event commit together.
export async function appendRoomEvent(
  client: PoolClient,
  roomId: string,
  event: { kind: "consent"; actorId: string; aiAllowed: boolean },
) {
  const { rows } = await client.query<{ seq: string }>(
    `UPDATE trestel.rooms SET next_seq = next_seq + 1 WHERE id = $1
     RETURNING (next_seq - 1)::text AS seq`,
    [roomId],
  );
  const seq = rows[0]?.seq;
  if (!seq) throw new Error("Event has no room.");
  await client.query(
    `INSERT INTO trestel.room_events (room_id, seq, actor_id, kind, visibility, payload)
     VALUES ($1, $2, $3, $4, 'shared', $5)`,
    [roomId, seq, event.actorId, event.kind, { aiAllowed: event.aiAllowed }],
  );
  return seq;
}

import { projectPublicProblem, type RoomProblem } from "@trestel/contracts";
import { Pool, type PoolClient, type PoolConfig } from "pg";
import { appendRoomEvent, databaseRoomTime, readSnapshot, roomTextRoot, type RoomClock } from "./room-events.ts";

export type Position = { time: string; id: string };

export function createPool(config: PoolConfig) {
  const pool = new Pool({
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 2_000,
    ...config,
  });
  // pg removes failed idle clients. Active query failures still reach callers.
  pool.on("error", () => {});
  return pool;
}

export async function inTransaction<T>(pool: Pool, work: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect();
  let destroy = false;
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      destroy = true;
    }
    throw error;
  } finally {
    client.release(destroy);
  }
}

type ProblemRow = Omit<RoomProblem, "constraints"> & {
  constraints: string | null;
  y_state: Buffer | null;
  sha256: string | null;
};

// userId comes from a trusted session. Join the room before selecting its pinned projection.
export async function readRoomProblem(pool: Pool, roomId: string, userId: string): Promise<RoomProblem | undefined> {
  const { rows } = await pool.query<ProblemRow>(
    `
    SELECT p.version_id AS "versionId", p.prompt, p.starter, p.language, p.constraints,
      p.hidden_count AS "hiddenCount", p.limits,
      final.y_state, final.sha256,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('input', e.input::text, 'expected', e.expected::text)
         ORDER BY e.ordinal) FROM trestel.public_examples e WHERE e.version_id = p.version_id), '[]'::jsonb) AS examples
    FROM trestel.rooms r
    JOIN trestel.published_problems p ON p.version_id = r.version_id
    JOIN trestel.participants m ON m.room_id = r.id AND m.user_id = $2
    LEFT JOIN LATERAL (
      SELECT y_state, sha256 FROM trestel.snapshots
      WHERE room_id = r.id AND r.state = 'ended' ORDER BY seq DESC LIMIT 1
    ) final ON true
    WHERE r.id = $1 AND r.deleted_at IS NULL AND r.state IN ('live', 'ended')
      AND (m.role = 'candidate' OR (m.role = 'owner' AND r.owner_id = $2))
  `,
    [roomId, userId],
  );
  const problem = rows[0];
  if (!problem) return undefined;
  const { constraints, y_state: state, sha256, ...published } = problem;
  const result = {
    versionId: published.versionId,
    ...projectPublicProblem({ ...published, ...(constraints !== null && { constraints }) }),
  };
  if (!state || !sha256) return result;
  const doc = readSnapshot(state, sha256);
  try {
    return { ...result, finalSource: doc.getText(roomTextRoot).toString() };
  } finally {
    doc.destroy();
  }
}

export async function readGradingCases(pool: Pool, versionId: string, mode: "run" | "submit") {
  const { rows } = await pool.query<{
    ordinal: number;
    visibility: "public" | "hidden";
    input: unknown;
    expected: unknown;
  }>(
    `
    SELECT ordinal, visibility, input, expected FROM trestel.test_cases
    WHERE version_id = $1 AND ($2 = 'submit' OR visibility = 'public')
    ORDER BY (visibility = 'hidden'), ordinal
  `,
    [versionId, mode],
  );
  return rows;
}

type AcceptedEdit = { roomId: string; userId: string; requestId: string; update: Buffer };

// The caller validates the Yjs update before entering this transaction.
export async function appendRoomEdit(pool: Pool, edit: AcceptedEdit, clock: RoomClock = databaseRoomTime) {
  return inTransaction(pool, async (client) => {
    const {
      rows: [room],
    } = await client.query<{ ends_at: Date | null }>(
      `
      SELECT ends_at FROM trestel.rooms r
      WHERE id = $1 AND state = 'live' AND deleted_at IS NULL AND EXISTS (
        SELECT FROM trestel.participants m WHERE m.room_id = r.id AND m.user_id = $2
      )
      FOR UPDATE
    `,
      [edit.roomId, edit.userId],
    );
    if (!room?.ends_at || room.ends_at <= (await clock(client))) return undefined;
    return appendRoomEvent(client, edit.roomId, {
      kind: "edit",
      actorId: edit.userId,
      requestId: edit.requestId,
      update: edit.update,
    });
  });
}

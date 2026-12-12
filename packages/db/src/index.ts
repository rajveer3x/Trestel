import { projectPublicProblem, type PublicProblem } from "@trestel/contracts";
import { Pool, type PoolClient, type PoolConfig } from "pg";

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

type Problem = PublicProblem & { versionId: string };

// userId comes from a trusted session. Join the room before selecting its pinned projection.
export async function readRoomProblem(pool: Pool, roomId: string, userId: string) {
  const { rows } = await pool.query<Problem>(
    `
    SELECT p.version_id AS "versionId", p.prompt, p.starter, p.language,
      p.hidden_count AS "hiddenCount", p.limits,
      (SELECT jsonb_agg(jsonb_build_object('input', e.input::text, 'expected', e.expected::text)
         ORDER BY e.ordinal) FROM trestel.public_examples e WHERE e.version_id = p.version_id) AS examples
    FROM trestel.rooms r
    JOIN trestel.published_problems p ON p.version_id = r.version_id
    JOIN trestel.participants m ON m.room_id = r.id AND m.user_id = $2
    WHERE r.id = $1 AND r.deleted_at IS NULL AND r.state IN ('live', 'ended')
      AND (m.role = 'candidate' OR (m.role = 'owner' AND r.owner_id = $2))
  `,
    [roomId, userId],
  );
  const problem = rows[0];
  return problem && { versionId: problem.versionId, ...projectPublicProblem(problem) };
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
export async function appendRoomEdit(pool: Pool, edit: AcceptedEdit) {
  return inTransaction(pool, async (client) => {
    const {
      rows: [room],
    } = await client.query<{ seq: string }>(
      `
      UPDATE trestel.rooms r SET next_seq = next_seq + 1
      WHERE id = $1 AND state = 'live' AND deleted_at IS NULL AND EXISTS (
        SELECT FROM trestel.participants m WHERE m.room_id = r.id AND m.user_id = $2
      )
      RETURNING (next_seq - 1)::text AS seq
    `,
      [edit.roomId, edit.userId],
    );
    if (!room) return undefined;
    await client.query(
      `
      INSERT INTO trestel.room_events
        (room_id, seq, actor_id, kind, visibility, client_request_id, update_bytes)
      VALUES ($1, $2, $3, 'edit', 'shared', $4, $5)
    `,
      [edit.roomId, room.seq, edit.userId, edit.requestId, edit.update],
    );
    return room.seq;
  });
}

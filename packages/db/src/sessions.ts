import type { Pool, PoolClient } from "pg";
import { inTransaction } from "./index.ts";

type SessionRow = {
  sessionId: string;
  userId: string;
  alias: string;
  role: "owner" | "operator" | "candidate";
  roomId: string | null;
  expiresAt: Date;
};

export const sessionSeconds = 4 * 60 * 60;

export async function insertSession(
  client: PoolClient,
  identity: Omit<SessionRow, "sessionId" | "expiresAt">,
  sessionHash: Buffer,
  previousHash?: Buffer,
): Promise<SessionRow> {
  if (previousHash) {
    await client.query(
      `UPDATE trestel.sessions SET revoked_at = clock_timestamp()
       WHERE secret_hash = $1 AND revoked_at IS NULL`,
      [previousHash],
    );
  }
  const {
    rows: [session],
  } = await client.query<Pick<SessionRow, "sessionId" | "expiresAt">>(
    `INSERT INTO trestel.sessions (user_id, room_id, secret_hash, expires_at)
     VALUES ($1, $2, $3, clock_timestamp() + $4 * interval '1 second')
     RETURNING id AS "sessionId", expires_at AS "expiresAt"`,
    [identity.userId, identity.roomId, sessionHash, sessionSeconds],
  );
  if (!session) throw new Error("Session insert returned no row.");
  return { ...identity, ...session };
}

export function createSessionStore(pool: Pool) {
  return {
    exchange(credentialHash: Buffer, sessionHash: Buffer, previousHash?: Buffer) {
      return inTransaction(pool, async (client) => {
        const {
          rows: [identity],
        } = await client.query<Pick<SessionRow, "userId" | "alias" | "role">>(
          `UPDATE trestel.login_credentials c SET used_at = clock_timestamp()
           FROM trestel.users u
           WHERE c.secret_hash = $1 AND c.expires_at > clock_timestamp() AND c.used_at IS NULL
             AND c.user_id = u.id AND u.role IN ('owner', 'operator')
           RETURNING u.id AS "userId", u.alias, u.role`,
          [credentialHash],
        );
        if (!identity) return undefined;

        return insertSession(client, { ...identity, roomId: null }, sessionHash, previousHash);
      });
    },

    async find(sessionHash: Buffer) {
      const {
        rows: [session],
      } = await pool.query<SessionRow>(
        `SELECT s.id AS "sessionId", u.id AS "userId", u.alias, u.role,
           s.room_id AS "roomId", s.expires_at AS "expiresAt"
         FROM trestel.sessions s JOIN trestel.users u ON u.id = s.user_id
         WHERE s.secret_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > clock_timestamp()
           AND (u.role = 'candidate') = (s.room_id IS NOT NULL)
           AND (s.room_id IS NULL OR EXISTS (
             SELECT FROM trestel.rooms r WHERE r.id = s.room_id AND r.deleted_at IS NULL
           ))`,
        [sessionHash],
      );
      return session;
    },

    async revoke(sessionId: string) {
      await pool.query(
        `UPDATE trestel.sessions SET revoked_at = clock_timestamp()
         WHERE id = $1 AND revoked_at IS NULL`,
        [sessionId],
      );
    },
  };
}

export type SessionStore = ReturnType<typeof createSessionStore>;
export type { SessionRow };

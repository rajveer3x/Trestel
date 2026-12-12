import type { RoomState } from "@trestel/contracts";
import type { Pool, PoolClient } from "pg";
import { inTransaction } from "./index.ts";
import { appendRoomEvent } from "./room-events.ts";
import { insertSession } from "./sessions.ts";

type LockedRoom = { id: string; state: RoomState; owner_id: string };
type InviteRow = { id: string; expires_at: Date };

async function lockRoom(client: PoolClient, roomId: string, ownerId?: string) {
  const {
    rows: [room],
  } = await client.query<LockedRoom>(
    `SELECT id, state, owner_id FROM trestel.rooms
     WHERE id = $1 AND deleted_at IS NULL AND ($2::uuid IS NULL OR owner_id = $2)
     FOR UPDATE`,
    [roomId, ownerId ?? null],
  );
  return room;
}

async function revokeOpenInvites(client: PoolClient, roomId: string) {
  await client.query(
    `UPDATE trestel.invites SET revoked_at = clock_timestamp()
     WHERE room_id = $1 AND redeemed_at IS NULL AND revoked_at IS NULL`,
    [roomId],
  );
}

async function occupied(client: PoolClient, roomId: string) {
  const existing = await client.query(
    "SELECT user_id FROM trestel.participants WHERE room_id = $1 AND role = 'candidate'",
    [roomId],
  );
  return existing.rowCount === 1;
}


export function createInvitationStore(pool: Pool) {
  return {
    issue(roomId: string, ownerId: string, tokenHash: Buffer) {
      return inTransaction(pool, async (client) => {
        const room = await lockRoom(client, roomId, ownerId);
        if (!room) return { state: "missing" } as const;
        if (room.state !== "lobby" || (await occupied(client, roomId))) {
          return { state: "unavailable" } as const;
        }
        // The partial unique index includes expired but unconsumed invites.
        await revokeOpenInvites(client, roomId);
        const {
          rows: [invite],
        } = await client.query<InviteRow>(
          `INSERT INTO trestel.invites (room_id, token_hash, expires_at)
           VALUES ($1, $2, clock_timestamp() + interval '15 minutes')
           RETURNING id, expires_at`,
          [roomId, tokenHash],
        );
        if (!invite) throw new Error("Invite insert returned no row.");
        return {
          state: "issued",
          id: invite.id,
          expiresAt: invite.expires_at.toISOString(),
        } as const;
      });
    },

    revoke(roomId: string, ownerId: string, inviteId: string) {
      return inTransaction(pool, async (client) => {
        if (!(await lockRoom(client, roomId, ownerId))) return "missing";
        const {
          rows: [invite],
        } = await client.query<{ redeemed_at: Date | null }>(
          "SELECT redeemed_at FROM trestel.invites WHERE id = $1 AND room_id = $2",
          [inviteId, roomId],
        );
        if (!invite) return "missing";
        if (invite.redeemed_at) return "unavailable";
        await client.query(
          `UPDATE trestel.invites SET revoked_at = clock_timestamp()
           WHERE id = $1 AND room_id = $2 AND revoked_at IS NULL`,
          [inviteId, roomId],
        );
        return "revoked";
      });
    },

    redeem(input: {
      tokenHash: Buffer;
      sessionHash: Buffer;
      previousHash: Buffer | undefined;
      guestSubject: string;
      alias: string;
      aiAllowed: boolean;
    }) {
      return inTransaction(pool, async (client) => {
        const {
          rows: [invite],
        } = await client.query<{ id: string; room_id: string }>(
          `SELECT id, room_id FROM trestel.invites
           WHERE token_hash = $1 AND redeemed_at IS NULL AND revoked_at IS NULL
             AND expires_at > clock_timestamp()`,
          [input.tokenHash],
        );
        if (!invite) return undefined;
        const room = await lockRoom(client, invite.room_id);
        if (room?.state !== "lobby" || (await occupied(client, room.id))) return undefined;
        const consumed = await client.query(
          `UPDATE trestel.invites SET redeemed_at = clock_timestamp()
           WHERE id = $1 AND room_id = $2 AND redeemed_at IS NULL AND revoked_at IS NULL
             AND expires_at > clock_timestamp()`,
          [invite.id, room.id],
        );
        if (consumed.rowCount !== 1) return undefined;
        const {
          rows: [guest],
        } = await client.query<{ id: string }>(
          "INSERT INTO trestel.users (subject, alias, role) VALUES ($1, $2, 'candidate') RETURNING id",
          [input.guestSubject, input.alias],
        );
        if (!guest) throw new Error("Guest insert returned no row.");
        await client.query(
          `INSERT INTO trestel.participants (room_id, user_id, role, ai_allowed)
           VALUES ($1, $2, 'candidate', $3)`,
          [room.id, guest.id, input.aiAllowed],
        );
        await appendRoomEvent(client, room.id, { kind: "consent", actorId: guest.id, aiAllowed: input.aiAllowed });
        return insertSession(
          client,
          { userId: guest.id, alias: input.alias, role: "candidate", roomId: room.id },
          input.sessionHash,
          input.previousHash,
        );
      });
    },

    changeConsent(roomId: string, userId: string, aiAllowed: boolean) {
      return inTransaction(pool, async (client) => {
        if (!(await lockRoom(client, roomId))) return false;
        const {
          rows: [member],
        } = await client.query<{ ai_allowed: boolean }>(
          `SELECT ai_allowed FROM trestel.participants
           WHERE room_id = $1 AND user_id = $2 AND role = 'candidate'`,
          [roomId, userId],
        );
        if (!member) return false;
        if (member.ai_allowed !== aiAllowed) {
          await client.query(
            `UPDATE trestel.participants SET ai_allowed = $3
             WHERE room_id = $1 AND user_id = $2 AND role = 'candidate'`,
            [roomId, userId, aiAllowed],
          );
          await appendRoomEvent(client, roomId, { kind: "consent", actorId: userId, aiAllowed });
        }
        return true;
      });
    },

    deleteRoom(roomId: string, ownerId: string) {
      return inTransaction(pool, async (client) => {
        if (!(await lockRoom(client, roomId, ownerId))) return false;
        await client.query(
          "UPDATE trestel.rooms SET deleted_at = clock_timestamp(), purge_at = clock_timestamp() WHERE id = $1",
          [roomId],
        );
        await revokeOpenInvites(client, roomId);
        await client.query(
          "UPDATE trestel.sessions SET revoked_at = clock_timestamp() WHERE room_id = $1 AND revoked_at IS NULL",
          [roomId],
        );
        return true;
      });
    },
  };
}

export type InvitationStore = ReturnType<typeof createInvitationStore>;

import type { Room, RoomState } from "@trestel/contracts";
import type { Pool, PoolClient } from "pg";
import { inTransaction, readRoomProblem, type Position } from "./index.ts";
import { appendRoomEvent, databaseRoomTime, writeFinalSnapshot, writeInitialSnapshot, type RoomClock } from "./room-events.ts";

type RoomRow = {
  id: string;
  version_id: string;
  title: string;
  state: RoomState;
  duration_min: number;
  guest_joined: boolean;
  ai_allowed: boolean;
  version_number: number;
  language: "javascript";
  created_at: Date;
  started_at: Date | null;
  ends_at: Date | null;
  ended_at: Date | null;
  owner_alias?: string;
  guest_alias?: string | null;
  invitation?: { id: string; expiresAt: string } | null;
  review_status?: "draft" | "final" | null;
};
type Viewer = { userId: string; role: "owner" | "candidate" };
type RoomFilter = { state?: RoomState; creationKey?: string };

const fields = `
  r.id, r.version_id, v.title, r.state, v.duration_min, v.number AS version_number, v.language,
  r.created_at, r.started_at, r.ends_at, r.ended_at,
  (guest.user_id IS NOT NULL) AS guest_joined, COALESCE(guest.ai_allowed, false) AS ai_allowed
`;
const joins = `
  FROM trestel.rooms r
  JOIN trestel.assessment_versions v ON v.id = r.version_id AND v.owner_id = r.owner_id
  LEFT JOIN trestel.participants guest ON guest.room_id = r.id AND guest.role = 'candidate'
`;
const review = `(SELECT status FROM trestel.reviews
  WHERE room_id = r.id AND owner_id = r.owner_id ORDER BY version DESC LIMIT 1) AS review_status`;

function project(row: RoomRow): Room {
  return {
    id: row.id,
    versionId: row.version_id,
    title: row.title,
    state: row.state,
    durationMin: row.duration_min,
    guestJoined: row.guest_joined,
    aiAllowed: row.ai_allowed,
    createdAt: row.created_at.toISOString(),
    versionNumber: row.version_number,
    language: row.language,
    ...(row.started_at && { startedAt: row.started_at.toISOString() }),
    ...(row.ends_at && { endsAt: row.ends_at.toISOString() }),
    ...(row.ended_at && { endedAt: row.ended_at.toISOString() }),
    ...(row.owner_alias && { ownerAlias: row.owner_alias }),
    ...(row.guest_alias && { guestAlias: row.guest_alias }),
    ...(row.invitation && { invitation: row.invitation }),
    ...(row.review_status && { reviewStatus: row.review_status }),
  };
}

async function readRoom(db: Pool | PoolClient, viewer: Viewer, id: string) {
  // The candidate query does not select review status at all.
  const owner = viewer.role === "owner";
  const ownerFields = `, ${review}, (SELECT jsonb_build_object('id', i.id, 'expiresAt', i.expires_at)
    FROM trestel.invites i WHERE i.room_id = r.id AND i.redeemed_at IS NULL
      AND i.revoked_at IS NULL AND i.expires_at > clock_timestamp()) AS invitation`;
  const {
    rows: [row],
  } = await db.query<RoomRow>(
    `
    SELECT ${fields}, u.alias AS owner_alias, g.alias AS guest_alias ${owner ? ownerFields : ""}
    ${joins}
    JOIN trestel.users u ON u.id = r.owner_id
    LEFT JOIN trestel.users g ON g.id = guest.user_id
    WHERE r.id = $1 AND r.deleted_at IS NULL AND ${owner ? "r.owner_id" : "guest.user_id"} = $2
  `,
    [id, viewer.userId],
  );
  return row && project(row);
}

async function finishRoom(client: PoolClient, id: string, endedAt: Date, actorId: string | null) {
  await writeFinalSnapshot(client, id, actorId);
  await client.query(
    "UPDATE trestel.rooms SET state = 'ended', ended_at = $2 WHERE id = $1",
    [id, endedAt],
  );
}

export function createRoomStore(pool: Pool, clock: RoomClock = databaseRoomTime) {
  return {
    get(viewer: Viewer, id: string) {
      return readRoom(pool, viewer, id);
    },

    problem(userId: string, id: string) {
      return readRoomProblem(pool, id, userId);
    },

    transition(ownerId: string, id: string, action: "start" | "end") {
      return inTransaction(pool, async (client) => {
        const { rows: [locked] } = await client.query<{ state: RoomState; ends_at: Date | null }>(
          `SELECT state, ends_at FROM trestel.rooms
           WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL FOR UPDATE`,
          [id, ownerId],
        );
        if (!locked) return { status: "missing" } as const;
        const viewer = { userId: ownerId, role: "owner" } as const;
        const room = await readRoom(client, viewer, id);
        if (!room) return { status: "missing" } as const;

        if (action === "start") {
          if (locked.state === "ended") return { status: "conflict" } as const;
          const now = await clock(client);
          if (locked.state === "live") {
            if (locked.ends_at && locked.ends_at <= now) {
              await finishRoom(client, id, locked.ends_at, null);
              return { status: "conflict" } as const;
            }
            return { status: "ok", room } as const;
          }
          if (!room.guestJoined) return { status: "waiting" } as const;
          const { rows: [problem] } = await client.query<{ starter: string }>(
            "SELECT starter FROM trestel.published_problems WHERE version_id = $1",
            [room.versionId],
          );
          if (!problem) throw new Error("Published starter is missing.");
          const endsAt = new Date(now.getTime() + room.durationMin * 60_000);
          const seq = await appendRoomEvent(client, id, { kind: "start", actorId: ownerId });
          await writeInitialSnapshot(client, id, seq, problem.starter);
          await client.query(
            "UPDATE trestel.rooms SET state = 'live', started_at = $2, ends_at = $3 WHERE id = $1",
            [id, now, endsAt],
          );
        } else {
          if (locked.state === "ended") return { status: "ok", room } as const;
          if (locked.state !== "live") return { status: "conflict" } as const;
          const now = await clock(client);
          const deadline = locked.ends_at && locked.ends_at <= now ? locked.ends_at : null;
          await finishRoom(client, id, deadline ?? now, deadline ? null : ownerId);
        }
        const updated = await readRoom(client, viewer, id);
        if (!updated) throw new Error("Updated room is unavailable.");
        return { status: "ok", room: updated } as const;
      });
    },

    expireNext() {
      return inTransaction(pool, async (client) => {
        const now = await clock(client);
        const { rows: [due] } = await client.query<{ id: string; ends_at: Date }>(
          `SELECT id, ends_at FROM trestel.rooms
           WHERE state = 'live' AND deleted_at IS NULL AND ends_at <= $1
           ORDER BY ends_at, id LIMIT 1 FOR UPDATE SKIP LOCKED`,
          [now],
        );
        if (!due) return false;
        await finishRoom(client, due.id, due.ends_at, null);
        return true;
      });
    },

    async list(ownerId: string, filter: RoomFilter, limit: number, after?: Position) {
      const { rows } = await pool.query<RoomRow & { sort_time: string }>(
        `
        SELECT ${fields}, ${review}, r.created_at::text AS sort_time
        ${joins}
        WHERE r.owner_id = $1 AND r.deleted_at IS NULL
          AND ($2::text IS NULL OR r.state = $2)
          AND ($3::uuid IS NULL OR r.creation_key = $3)
          AND ($4::timestamptz IS NULL OR (r.created_at, r.id) < ($4, $5::uuid))
        ORDER BY r.created_at DESC, r.id DESC LIMIT $6
      `,
        [
          ownerId,
          filter.state ?? null,
          filter.creationKey ?? null,
          after?.time ?? null,
          after?.id ?? null,
          limit + 1,
        ],
      );
      const page = rows.slice(0, limit);
      const last = page.at(-1);
      return {
        items: page.map(project),
        next: last && rows.length > limit ? { time: last.sort_time, id: last.id } : undefined,
      };
    },

    create(ownerId: string, versionId: string, creationKey?: string) {
      return inTransaction(pool, async (client) => {
        const version = await client.query(
          "SELECT id FROM trestel.assessment_versions WHERE id = $1 AND owner_id = $2",
          [versionId, ownerId],
        );
        if (!version.rowCount) return { state: "missing" } as const;
        const {
          rows: [inserted],
        } = await client.query<{ id: string }>(
          `
          INSERT INTO trestel.rooms (owner_id, version_id, creation_key) VALUES ($1, $2, $3)
          ON CONFLICT (owner_id, creation_key) WHERE creation_key IS NOT NULL DO NOTHING
          RETURNING id
        `,
          [ownerId, versionId, creationKey ?? null],
        );

        if (inserted) {
          await client.query(
            "INSERT INTO trestel.participants (room_id, user_id, role) VALUES ($1, $2, 'owner')",
            [inserted.id, ownerId],
          );
          const room = await readRoom(client, { userId: ownerId, role: "owner" }, inserted.id);
          if (!room) throw new Error("Created room is unavailable.");
          return { state: "created", room } as const;
        }

        // A concurrent matching insert has committed before this next statement can read it.
        const {
          rows: [existing],
        } = await client.query<{ id: string; version_id: string }>(
          `
          SELECT id, version_id FROM trestel.rooms WHERE owner_id = $1 AND creation_key = $2
        `,
          [ownerId, creationKey],
        );
        if (!existing) return { state: "missing" } as const;
        if (existing.version_id !== versionId) return { state: "conflict" } as const;
        const room = await readRoom(client, { userId: ownerId, role: "owner" }, existing.id);
        return room ? ({ state: "created", room } as const) : ({ state: "missing" } as const);
      });
    },
  };
}

export type RoomStore = ReturnType<typeof createRoomStore>;

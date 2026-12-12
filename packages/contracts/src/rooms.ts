import { invitationStatusSchema, type InvitationStatus } from "./invitations.ts";
import type { Page } from "./assessments.ts";

export const roomStates = ["lobby", "live", "ended"] as const;
export type RoomState = (typeof roomStates)[number];

export type Room = {
  id: string;
  versionId: string;
  title: string;
  state: RoomState;
  durationMin: number;
  guestJoined: boolean;
  aiAllowed: boolean;
  createdAt?: string;
  versionNumber?: number;
  language?: "javascript";
  startedAt?: string;
  endsAt?: string;
  endedAt?: string;
  ownerAlias?: string;
  guestAlias?: string;
  invitation?: InvitationStatus;
  reviewStatus?: "draft" | "final";
};

export type RoomPage = Page<Room>;

const uuid = { type: "string", format: "uuid" };
const time = { type: "string", format: "date-time" };
export const roomStateSchema = { type: "string", enum: roomStates };

export const newRoomSchema = {
  type: "object",
  properties: { versionId: uuid },
  required: ["versionId"],
  additionalProperties: false,
};

export const roomSchema = {
  type: "object",
  properties: {
    id: uuid,
    versionId: uuid,
    title: { type: "string", minLength: 1, maxLength: 120 },
    state: roomStateSchema,
    durationMin: { type: "integer", minimum: 10, maximum: 120 },
    guestJoined: { type: "boolean" },
    aiAllowed: { type: "boolean" },
    startedAt: time,
    endsAt: time,
    endedAt: time,
    reviewStatus: { type: "string", enum: ["draft", "final"] },
    createdAt: time,
    versionNumber: { type: "integer", minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
    language: { type: "string", enum: ["javascript"] },
    ownerAlias: { type: "string", minLength: 1, maxLength: 64 },
    guestAlias: { type: "string", minLength: 1, maxLength: 64 },
    invitation: invitationStatusSchema,
  },
  required: ["id", "versionId", "title", "state", "durationMin", "guestJoined", "aiAllowed"],
  additionalProperties: false,
};

export const roomPageSchema = {
  type: "object",
  properties: {
    items: { type: "array", items: roomSchema, minItems: 0, maxItems: 100 },
    nextCursor: { type: "string", minLength: 1, maxLength: 256 },
  },
  required: ["items"],
  additionalProperties: false,
};

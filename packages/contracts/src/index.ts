// Only the public health projection crosses the wire.
export const healthSchema = {
  type: "object",
  properties: { status: { type: "string", enum: ["live", "ready"] } },
  required: ["status"],
  additionalProperties: false,
} as const;

export const unavailableSchema = {
  type: "object",
  properties: {
    code: { type: "string", enum: ["unavailable"] },
    message: { type: "string", minLength: 1, maxLength: 500 },
    traceId: { type: "string", minLength: 1, maxLength: 128 },
  },
  required: ["code", "message", "traceId"],
  additionalProperties: false,
} as const;

export type Identity = {
  userId: string;
  alias: string;
  role: "owner" | "candidate" | "operator";
  roomId?: string;
  csrfToken: string;
  expiresAt: string;
};

export const loginSchema = {
  type: "object",
  properties: { credential: { type: "string", minLength: 1, maxLength: 4096 } },
  required: ["credential"],
  additionalProperties: false,
} as const;

export const identitySchema = {
  type: "object",
  properties: {
    userId: { type: "string", format: "uuid" },
    alias: { type: "string", minLength: 1, maxLength: 64 },
    role: { type: "string", enum: ["owner", "candidate", "operator"] },
    roomId: { type: "string", format: "uuid" },
    csrfToken: { type: "string", minLength: 1, maxLength: 256 },
    expiresAt: { type: "string", format: "date-time" },
  },
  required: ["userId", "alias", "role", "csrfToken", "expiresAt"],
  additionalProperties: false,
} as const;

export * from "./assessments.ts";
export * from "./rooms.ts";
export * from "./invitations.ts";

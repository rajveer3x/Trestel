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

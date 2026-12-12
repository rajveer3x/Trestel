const uuid = { type: "string", format: "uuid" };
const expiresAt = { type: "string", format: "date-time" };
const token = { type: "string", minLength: 32, maxLength: 256 };

export type InvitationStatus = { id: string; expiresAt: string };
export type Invite = InvitationStatus & { token: string };
export type Consent = { aiAllowed: boolean };
export type Redeem = Consent & { token: string; alias: string };

export const invitationStatusSchema = {
  type: "object",
  properties: { id: uuid, expiresAt },
  required: ["id", "expiresAt"],
  additionalProperties: false,
};
export const inviteSchema = {
  ...invitationStatusSchema,
  properties: { ...invitationStatusSchema.properties, token },
  required: ["id", "token", "expiresAt"],
};
export const consentSchema = {
  type: "object",
  properties: { aiAllowed: { type: "boolean" } },
  required: ["aiAllowed"],
  additionalProperties: false,
};
export const redeemSchema = {
  ...consentSchema,
  properties: {
    token,
    alias: { type: "string", minLength: 1, maxLength: 64 },
    ...consentSchema.properties,
  },
  required: ["token", "alias", "aiAllowed"],
};

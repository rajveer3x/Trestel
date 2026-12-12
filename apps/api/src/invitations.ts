import { randomBytes, randomUUID } from "node:crypto";
import {
  consentSchema,
  identitySchema,
  inviteSchema,
  redeemSchema,
  type Consent,
  type Redeem,
} from "@trestel/contracts";
import type { InvitationStore } from "@trestel/db/invitations";
import type { SessionStore } from "@trestel/db/sessions";
import type { FastifyInstance, FastifyRequest } from "fastify";
import {
  AuthError,
  exchangeBudget,
  hashSecret,
  isOpaqueSecret,
  presentSession,
  previousSessionHash,
  requireCsrf,
  requireJson,
  requireOrigin,
  requireOwner,
  requirePrincipal,
} from "./auth.ts";
import { noQuery } from "./pagination.ts";

const roomPath = "/v1/rooms/:roomId";
const uuid = { type: "string", format: "uuid" };
const roomParams = {
  type: "object",
  properties: { roomId: uuid },
  required: ["roomId"],
  additionalProperties: false,
};
const inviteParams = {
  ...roomParams,
  properties: { ...roomParams.properties, inviteId: uuid },
  required: ["roomId", "inviteId"],
};
const noBody = { type: "null" };
type RoomParams = { roomId: string };

export function registerInvitationRoutes(
  app: FastifyInstance,
  invites: InvitationStore,
  sessions: SessionStore,
  origin: string,
) {
  const budget = exchangeBudget();
  const originOnly = async (request: FastifyRequest) => requireOrigin(request, origin);
  const jsonMutation = async (request: FastifyRequest) => {
    requireOrigin(request, origin);
    requireJson(request);
  };
  async function mutationPrincipal(request: FastifyRequest) {
    const principal = await requirePrincipal(sessions, request);
    requireCsrf(principal, request);
    return principal;
  }

  app.post<{ Params: RoomParams }>(
    `${roomPath}/invites`,
    {
      onRequest: originOnly,
      schema: {
        params: roomParams,
        querystring: noQuery,
        body: noBody,
        response: { 201: inviteSchema },
      },
    },
    async (request, reply) => {
      const owner = requireOwner(await mutationPrincipal(request));
      const token = randomBytes(32).toString("base64url");
      const result = await invites.issue(request.params.roomId, owner.userId, hashSecret(token));
      if (result.state === "missing") throw new AuthError("not_found");
      if (result.state === "unavailable") throw new AuthError("invite_unavailable");
      return reply.code(201).send({ id: result.id, expiresAt: result.expiresAt, token });
    },
  );

  app.delete<{ Params: RoomParams & { inviteId: string } }>(
    `${roomPath}/invites/:inviteId`,
    {
      onRequest: originOnly,
      schema: { params: inviteParams, querystring: noQuery, body: noBody },
    },
    async (request, reply) => {
      const owner = requireOwner(await mutationPrincipal(request));
      const result = await invites.revoke(
        request.params.roomId,
        owner.userId,
        request.params.inviteId,
      );
      if (result === "missing") throw new AuthError("not_found");
      if (result === "unavailable") throw new AuthError("invite_unavailable");
      return reply.code(204).send();
    },
  );

  app.post<{ Body: Redeem }>(
    "/v1/invites/redeem",
    {
      onRequest: jsonMutation,
      bodyLimit: 4096,
      schema: { querystring: noQuery, body: redeemSchema, response: { 201: identitySchema } },
    },
    async (request, reply) => {
      const { token, aiAllowed } = request.body;
      const alias = request.body.alias.trim().normalize("NFC");
      if (!alias || [...alias].length > 64 || /\p{C}/u.test(alias))
        throw new AuthError("invalid_content");
      const release = budget(request.ip, reply);
      if (!isOpaqueSecret(token)) throw new AuthError("invite_unavailable");
      const secret = randomBytes(32).toString("base64url");
      const session = await invites
        .redeem({
          tokenHash: hashSecret(token),
          sessionHash: hashSecret(secret),
          previousHash: previousSessionHash(request),
          guestSubject: `guest:${randomUUID()}`,
          alias,
          aiAllowed,
        })
        .catch((error: unknown) => {
          release();
          throw error;
        });
      if (!session) throw new AuthError("invite_unavailable");
      release();
      return presentSession(reply.code(201), session, secret);
    },
  );

  app.put<{ Params: RoomParams; Body: Consent }>(
    `${roomPath}/consent`,
    {
      onRequest: jsonMutation,
      schema: {
        params: roomParams,
        querystring: noQuery,
        body: consentSchema,
        response: { 200: consentSchema },
      },
    },
    async (request) => {
      const candidate = await mutationPrincipal(request);
      if (candidate.role !== "candidate") throw new AuthError("forbidden");
      const roomId = request.params.roomId.toLowerCase();
      if (
        candidate.roomId !== roomId ||
        !(await invites.changeConsent(roomId, candidate.userId, request.body.aiAllowed))
      ) {
        throw new AuthError("not_found");
      }
      return { aiAllowed: request.body.aiAllowed };
    },
  );

  app.delete<{ Params: RoomParams }>(
    roomPath,
    {
      onRequest: originOnly,
      schema: { params: roomParams, querystring: noQuery, body: noBody },
    },
    async (request, reply) => {
      const owner = requireOwner(await mutationPrincipal(request));
      if (!(await invites.deleteRoom(request.params.roomId, owner.userId)))
        throw new AuthError("not_found");
      return reply.code(204).send();
    },
  );
}

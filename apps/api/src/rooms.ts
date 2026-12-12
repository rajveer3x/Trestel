import {
  newRoomSchema,
  roomPageSchema,
  roomSchema,
  roomStateSchema,
  type RoomState,
} from "@trestel/contracts";
import type { RoomStore } from "@trestel/db/rooms";
import type { SessionStore } from "@trestel/db/sessions";
import type { FastifyInstance, FastifyRequest } from "fastify";
import {
  AuthError,
  requireCsrf,
  requireJson,
  requireOrigin,
  requireOwner,
  requirePrincipal,
} from "./auth.ts";
import { noQuery, pageQuery, signedCursors, type PageQuery } from "./pagination.ts";

const base = "/v1/rooms";
const uuid = { type: "string", format: "uuid" };
const querystring = {
  ...pageQuery,
  properties: { ...pageQuery.properties, state: roomStateSchema, creationKey: uuid },
};
const params = {
  type: "object",
  properties: { roomId: uuid },
  required: ["roomId"],
  additionalProperties: false,
};
type RoomQuery = PageQuery & { state?: RoomState; creationKey?: string };

export function registerRoomRoutes(
  app: FastifyInstance,
  rooms: RoomStore,
  sessions: SessionStore,
  origin: string,
) {
  const cursors = signedCursors();
  async function principal(request: FastifyRequest) {
    requireOrigin(request, origin);
    return requirePrincipal(sessions, request);
  }

  app.get<{ Querystring: RoomQuery }>(
    base,
    {
      schema: { querystring, response: { 200: roomPageSchema } },
    },
    async (request) => {
      const owner = requireOwner(await principal(request));
      const { cursor, limit, state, creationKey } = request.query;
      const key = creationKey?.toLowerCase();
      const scope = `rooms:${owner.userId}:${state ?? ""}:${key ?? ""}`;
      const page = await rooms.list(
        owner.userId,
        { ...(state && { state }), ...(key && { creationKey: key }) },
        Number(limit ?? 25),
        cursors.read(scope, cursor),
      );
      return cursors.page(scope, page);
    },
  );

  app.post<{ Body: { versionId: string }; Headers: { "idempotency-key"?: string } }>(
    base,
    {
      onRequest: async (request) => {
        requireOrigin(request, origin);
        requireJson(request);
      },
      schema: {
        querystring: noQuery,
        body: newRoomSchema,
        headers: { type: "object", properties: { "idempotency-key": uuid } },
        response: { 201: roomSchema },
      },
    },
    async (request, reply) => {
      const owner = requireOwner(await requirePrincipal(sessions, request));
      requireCsrf(owner, request);
      const result = await rooms.create(
        owner.userId,
        request.body.versionId.toLowerCase(),
        request.headers["idempotency-key"],
      );
      if (result.state === "missing") throw new AuthError("not_found");
      if (result.state === "conflict") throw new AuthError("key_conflict");
      return reply.code(201).send(result.room);
    },
  );

  app.get<{ Params: { roomId: string } }>(
    `${base}/:roomId`,
    {
      schema: { params, querystring: noQuery, response: { 200: roomSchema } },
    },
    async (request) => {
      const session = await principal(request);
      const roomId = request.params.roomId.toLowerCase();
      if (session.role === "operator") throw new AuthError("forbidden");
      if (session.role === "candidate" && session.roomId !== roomId)
        throw new AuthError("not_found");
      const room = await rooms.get({ userId: session.userId, role: session.role }, roomId);
      if (!room) throw new AuthError("not_found");
      return room;
    },
  );
}

import {
  assessmentPageSchema,
  assessmentSchema,
  authoringBodyBytes,
  contentSchema,
  editSchema,
  inputBytes,
  sourceBytes,
  versionPageSchema,
  type Content,
} from "@trestel/contracts";
import {
  InvalidDraftFixtures,
  OversizedDraftFixtures,
  type AssessmentStore,
} from "@trestel/db/assessments";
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

const base = "/v1/assessments";
const params = {
  type: "object",
  additionalProperties: false,
  required: ["assessmentId"],
  properties: { assessmentId: { type: "string", format: "uuid" } },
};
type Params = { assessmentId: string };

function checkContent(content: Content) {
  if (
    Buffer.byteLength(content.starter) > sourceBytes ||
    Buffer.byteLength(content.referenceSource) > sourceBytes ||
    content.cases.some(
      ({ input, expected }) =>
        Buffer.byteLength(input) > inputBytes || Buffer.byteLength(expected) > sourceBytes,
    )
  ) {
    throw new AuthError("too_large");
  }
  if (
    !content.title.trim() ||
    !content.prompt.trim() ||
    content.rubric.some(({ demonstrated, strong }) => !demonstrated.trim() || !strong.trim()) ||
    new Set(content.rubric.map(({ dimension }) => dimension)).size !== content.rubric.length
  ) {
    throw new AuthError("invalid_content");
  }
}

function safeWriteError(error: unknown): never {
  if (error instanceof InvalidDraftFixtures) throw new AuthError("invalid_content");
  if (error instanceof OversizedDraftFixtures) throw new AuthError("too_large");
  throw error;
}

export function registerAssessmentRoutes(
  app: FastifyInstance,
  store: AssessmentStore,
  sessions: SessionStore,
  origin: string,
) {
  const cursors = signedCursors();
  const owners = new WeakMap<FastifyRequest, string>();
  async function owner(request: FastifyRequest) {
    requireOrigin(request, origin);
    const principal = requireOwner(await requirePrincipal(sessions, request));
    if (request.method === "POST" || request.method === "PUT") {
      requireCsrf(principal, request);
      requireJson(request);
    }
    owners.set(request, principal.userId);
  }
  function ownerId(request: FastifyRequest) {
    const id = owners.get(request);
    if (!id) throw new Error("Assessment route missing owner authentication.");
    return id;
  }

  app.get<{ Querystring: PageQuery }>(
    base,
    {
      onRequest: owner,
      schema: { querystring: pageQuery, response: { 200: assessmentPageSchema } },
    },
    async (request) => {
      const id = ownerId(request);
      const scope = `assessments:${id}`;
      const { cursor, limit } = request.query;
      return cursors.page(
        scope,
        await store.list(id, Number(limit ?? 25), cursors.read(scope, cursor)),
      );
    },
  );

  app.post<{ Body: Content }>(
    base,
    {
      onRequest: owner,
      bodyLimit: authoringBodyBytes,
      schema: { querystring: noQuery, body: contentSchema, response: { 201: assessmentSchema } },
    },
    async (request, reply) => {
      checkContent(request.body);
      const assessment = await store.create(ownerId(request), request.body).catch(safeWriteError);
      return reply.code(201).send(assessment);
    },
  );

  app.get<{ Params: Params }>(
    `${base}/:assessmentId`,
    {
      onRequest: owner,
      schema: { params, querystring: noQuery, response: { 200: assessmentSchema } },
    },
    async (request) => {
      const assessment = await store.get(ownerId(request), request.params.assessmentId);
      if (!assessment) throw new AuthError("not_found");
      return assessment;
    },
  );

  app.put<{ Params: Params; Body: { editVersion: number; content: Content } }>(
    `${base}/:assessmentId`,
    {
      onRequest: owner,
      bodyLimit: authoringBodyBytes,
      schema: {
        params,
        querystring: noQuery,
        body: editSchema,
        response: { 200: assessmentSchema },
      },
    },
    async (request) => {
      const { editVersion, content } = request.body;
      checkContent(content);
      const saved = await store
        .update(ownerId(request), request.params.assessmentId, editVersion, content)
        .catch(safeWriteError);
      if (saved.state === "missing") throw new AuthError("not_found");
      if (saved.state === "stale") throw new AuthError("stale_version");
      return saved.value;
    },
  );

  app.get<{ Params: Params; Querystring: PageQuery }>(
    `${base}/:assessmentId/versions`,
    {
      onRequest: owner,
      schema: { params, querystring: pageQuery, response: { 200: versionPageSchema } },
    },
    async (request) => {
      const id = ownerId(request);
      const { assessmentId } = request.params;
      if (!(await store.owns(id, assessmentId))) throw new AuthError("not_found");
      const scope = `versions:${id}:${assessmentId}`;
      const { cursor, limit } = request.query;
      return cursors.page(
        scope,
        await store.versions(id, assessmentId, Number(limit ?? 25), cursors.read(scope, cursor)),
      );
    },
  );
}

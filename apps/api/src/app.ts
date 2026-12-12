import { randomUUID } from "node:crypto";
import { healthSchema, unavailableSchema } from "@trestel/contracts";
import Fastify, { type FastifyReply } from "fastify";

const schema = {
  querystring: { type: "object", additionalProperties: false },
  response: { 200: healthSchema, 503: unavailableSchema },
};

function invalidRequest(traceId: string) {
  return { code: "invalid_request", message: "Invalid request.", traceId };
}

function unavailable(traceId: string) {
  return { code: "unavailable", message: "Service temporarily unavailable.", traceId };
}

export function createApi(ready: () => Promise<boolean>, logging = false) {
  const app = Fastify({
    logger: logging,
    logController: new Fastify.LogController({ disableRequestLogging: true }),
    requestIdHeader: false,
    genReqId: () => randomUUID(),
    frameworkErrors: (_error, request, reply: FastifyReply) => {
      reply.code(400).send(invalidRequest(request.id));
    },
    bodyLimit: 128 * 1024,
    ajv: { customOptions: { removeAdditional: false } },
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof Error && "validation" in error) {
      return reply.code(400).send(invalidRequest(request.id));
    }
    request.log.error({ traceId: request.id }, "Request failed");
    return reply.code(503).send(unavailable(request.id));
  });
  app.setNotFoundHandler((request, reply) =>
    reply.code(404).send({
      code: "not_found",
      message: "Resource not found.",
      traceId: request.id,
    }),
  );
  app.addHook("onRequest", async (_request, reply) => {
    reply.header("Cache-Control", "no-store");
  });

  app.get("/health/live", { schema }, async () => ({ status: "live" }));
  app.get("/health/ready", { schema }, async (request, reply) => {
    if (!(await ready())) {
      request.log.warn({ traceId: request.id }, "Dependency check failed or timed out");
      return reply.code(503).send(unavailable(request.id));
    }
    return { status: "ready" };
  });
  return app;
}

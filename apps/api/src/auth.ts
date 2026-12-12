import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { identitySchema, loginSchema, type Identity } from "@trestel/contracts";
import { sessionSeconds, type SessionRow, type SessionStore } from "@trestel/db/sessions";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

const route = "/v1/session";
const cookieName = "__Host-trestel";
const cookieFlags = "Path=/; Secure; HttpOnly; SameSite=Lax";
const querystring = { type: "object", additionalProperties: false };

export function isOpaqueSecret(value: string | undefined): value is string {
  return value?.length === 43 && !/[^A-Za-z0-9_-]/.test(value);
}

const errors = {
  invalid_request: [400, "Invalid request."],
  session_required: [401, "Sign in to continue."],
  forbidden: [403, "You don’t have access to this action."],
  csrf_failed: [403, "Your session could not be verified. Reload and try again."],
  not_found: [404, "Resource not found."],
  state_conflict: [409, "This credential is invalid, expired or already used. Request a new one."],
  invite_unavailable: [409, "This invitation is unavailable. Ask the interviewer for a new link."],
  key_conflict: [409, "This request key already identifies another interview."],
  stale_version: [409, "A newer draft was saved. Copy your edits before reloading."],
  too_large: [413, "The request exceeds the allowed size."],
  unsupported_media: [415, "Use application/json for this request."],
  invalid_content: [422, "Check the supplied fields and try again."],
  rate_limited: [429, "Too many attempts. Wait a minute and try again."],
} as const;

export class AuthError extends Error {
  constructor(code: keyof typeof errors, message: string = errors[code][1]) {
    super(message);
    this.code = code;
  }
  readonly code: keyof typeof errors;
}

export function sendAuthError(error: AuthError, request: FastifyRequest, reply: FastifyReply) {
  const [status] = errors[error.code];
  return reply.code(status).send({ code: error.code, message: error.message, traceId: request.id });
}

export function hashSecret(secret: string) {
  return createHash("sha256").update(secret).digest();
}

function sessionSecret(request: FastifyRequest) {
  const prefix = `${cookieName}=`;
  const cookies = request.headers.cookie?.split(";").map((pair) => pair.trim());
  const matches = cookies?.filter((pair) => pair.startsWith(prefix));
  const secret = matches?.length === 1 ? matches[0]?.slice(prefix.length) : undefined;
  return isOpaqueSecret(secret) ? secret : undefined;
}

export function previousSessionHash(request: FastifyRequest) {
  const secret = sessionSecret(request);
  return secret ? hashSecret(secret) : undefined;
}

export function presentSession(reply: FastifyReply, session: SessionRow, secret: string) {
  reply.header("Set-Cookie", `${cookieName}=${secret}; ${cookieFlags}; Max-Age=${sessionSeconds}`);
  return project({ ...session, csrfToken: csrfToken(secret) });
}

function csrfToken(secret: string) {
  return createHmac("sha256", Buffer.from(secret, "base64url"))
    .update("trestel:csrf:v1")
    .digest("base64url");
}

export type Principal = SessionRow & { csrfToken: string };

export async function requirePrincipal(store: SessionStore, request: FastifyRequest) {
  const secret = sessionSecret(request);
  const session = secret ? await store.find(hashSecret(secret)) : undefined;
  if (!secret || !session) throw new AuthError("session_required");
  return { ...session, csrfToken: csrfToken(secret) };
}

export function requireOwner(principal: Principal) {
  if (principal.role !== "owner" || principal.roomId !== null) throw new AuthError("forbidden");
  return principal;
}

// Pass the owner from a server-side parent lookup. Use within the write transaction for mutations.
export function requireOwnership<T extends { ownerId: string }>(
  principal: Principal,
  resource: T | undefined,
) {
  requireOwner(principal);
  if (!resource || resource.ownerId !== principal.userId) throw new AuthError("not_found");
  return resource;
}

export function requireCsrf(principal: Principal, request: FastifyRequest) {
  const supplied = request.headers["x-csrf-token"];
  if (
    typeof supplied !== "string" ||
    !isOpaqueSecret(supplied) ||
    !timingSafeEqual(Buffer.from(supplied), Buffer.from(principal.csrfToken))
  ) {
    throw new AuthError("csrf_failed");
  }
}

export function requireOrigin(request: FastifyRequest, origin: string) {
  const provided = request.headers.origin;
  const site = request.headers["sec-fetch-site"];
  const read = request.method === "GET" || request.method === "HEAD";
  if ((!read || provided !== undefined) && provided !== origin) throw new AuthError("forbidden");
  if (site !== undefined && site !== "same-origin" && site !== "none") {
    throw new AuthError("forbidden");
  }
}

export function requireJson(request: FastifyRequest) {
  const media = request.headers["content-type"]?.split(";", 1)[0]?.trim().toLowerCase();
  if (media !== "application/json") throw new AuthError("unsupported_media");
}

function project(principal: Principal): Identity {
  return {
    userId: principal.userId,
    alias: principal.alias,
    role: principal.role,
    ...(principal.roomId !== null && { roomId: principal.roomId }),
    csrfToken: principal.csrfToken,
    expiresAt: principal.expiresAt.toISOString(),
  };
}

export function exchangeBudget() {
  const windowMs = 60_000;
  const sources = new Map<string, { attempts: number; until: number }>();
  let sweepAt = 0;

  return (source: string, reply: FastifyReply) => {
    const now = Date.now();
    if (now >= sweepAt) {
      for (const [ip, window] of sources) if (window.until <= now) sources.delete(ip);
      sweepAt = now + windowMs;
    }
    let window = sources.get(source);
    if (!window || window.until <= now) {
      if (!window && sources.size >= 10_000) {
        reply.header("Retry-After", 60);
        throw new AuthError("rate_limited");
      }
      window = { attempts: 0, until: now + windowMs };
      sources.set(source, window);
    }
    if (window.attempts >= 5) {
      reply.header("Retry-After", Math.ceil((window.until - now) / 1000));
      throw new AuthError("rate_limited");
    }
    window.attempts++;
    return () => {
      window.attempts--;
    };
  };
}

export function registerSessionRoutes(app: FastifyInstance, store: SessionStore, origin: string) {
  const takeAttempt = exchangeBudget();
  const preflight = async (request: FastifyRequest) => requireOrigin(request, origin);
  const schema = { querystring, response: { 200: identitySchema } };

  app.post<{ Body: { credential: string } }>(
    route,
    {
      bodyLimit: 32 * 1024,
      schema: { ...schema, body: loginSchema },
      onRequest: async (request) => {
        await preflight(request);
        requireJson(request);
      },
    },
    async (request, reply) => {
      const { credential } = request.body;
      if (Buffer.byteLength(credential) > 4096) throw new AuthError("too_large");
      const release = takeAttempt(request.ip, reply);
      if (!isOpaqueSecret(credential)) throw new AuthError("state_conflict");

      const secret = randomBytes(32).toString("base64url");
      const session = await store
        .exchange(hashSecret(credential), hashSecret(secret), previousSessionHash(request))
        .catch((error: unknown) => {
          release();
          throw error;
        });
      if (!session) throw new AuthError("state_conflict");
      release();
      return presentSession(reply, session, secret);
    },
  );

  app.get(route, { schema, onRequest: preflight }, async (request) =>
    project(await requirePrincipal(store, request)),
  );

  app.delete(
    route,
    {
      schema: { querystring, body: { type: "null" } },
      onRequest: preflight,
    },
    async (request, reply) => {
      const principal = await requirePrincipal(store, request);
      requireCsrf(principal, request);
      await store.revoke(principal.sessionId);
      return reply
        .header("Set-Cookie", `${cookieName}=; ${cookieFlags}; Max-Age=0`)
        .code(204)
        .send();
    },
  );
}

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Position } from "@trestel/db";
import { AuthError } from "./auth.ts";

export const noQuery = { type: "object", additionalProperties: false };
export const pageQuery = {
  ...noQuery,
  properties: {
    cursor: { type: "string", minLength: 1, maxLength: 256 },
    limit: { type: "string", pattern: "^(?:[1-9][0-9]?|100)$" },
  },
};
export type PageQuery = { cursor?: string; limit?: string };

export function signedCursors() {
  const key = randomBytes(32);
  function signature(scope: string, value: string) {
    return createHmac("sha256", key).update(scope).update("\n").update(value).digest("base64url");
  }
  return {
    read(scope: string, token?: string): Position | undefined {
      if (!token) return undefined;
      const [value, mac, extra] = token.split(".");
      if (
        !value ||
        !mac ||
        extra !== undefined ||
        !/^[A-Za-z0-9_-]{43}$/.test(mac) ||
        mac.length !== 43 ||
        !timingSafeEqual(Buffer.from(mac), Buffer.from(signature(scope, value)))
      ) {
        throw new AuthError("invalid_request");
      }
      return JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    },
    page<T>(scope: string, page: { items: T[]; next: Position | undefined }) {
      if (!page.next) return { items: page.items };
      const value = Buffer.from(JSON.stringify(page.next)).toString("base64url");
      return { items: page.items, nextCursor: `${value}.${signature(scope, value)}` };
    },
  };
}

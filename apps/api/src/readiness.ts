import { Socket } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { Redis } from "ioredis";
import { Client } from "pg";
import type { Config } from "./config.ts";

type Probe = (signal: AbortSignal) => Promise<void>;
type Probes = { postgres: Probe; redis: Probe };

// Leave room for HTTP serialization and scheduling within the one-second limit.
const budgetMs = 900;
const host = "127.0.0.1";

export function dependencyProbes(config: Config): Probes {
  return {
    async postgres(signal) {
      const socket = new Socket();
      const client = new Client({
        ...config.postgres,
        host,
        user: "trestel_health",
        database: "trestel",
        stream: () => socket,
      });
      // The same deadline covers startup, authentication and the query.
      signal.addEventListener("abort", () => socket.destroy(), { once: true });
      client.on("error", () => socket.destroy());
      try {
        await client.connect();
        await client.query("SELECT 1");
      } finally {
        await client.end();
      }
    },
    async redis(signal) {
      const redis = new Redis({
        ...config.redis,
        host,
        lazyConnect: true,
        retryStrategy: null,
        enableOfflineQueue: false,
        disableClientInfo: true,
        disconnectTimeout: 0,
      });
      const disconnect = () => redis.disconnect();
      signal.addEventListener("abort", disconnect, { once: true });
      // connect and ping reject on failure. Suppress the driver's raw stderr fallback.
      redis.on("error", () => {});
      try {
        await redis.connect();
        if ((await redis.ping()) !== "PONG") throw new Error("Unexpected ping response");
      } finally {
        signal.removeEventListener("abort", disconnect);
        if (!signal.aborted) disconnect();
      }
    },
  };
}

export function createReadiness(probes: Probes) {
  let pending: Promise<boolean> | undefined;

  async function check() {
    const controller = new AbortController();
    const { signal } = controller;
    try {
      return await Promise.race([
        delay(budgetMs, false, { signal }),
        Promise.all([probes.postgres(signal), probes.redis(signal)]).then(() => true),
      ]);
    } catch {
      return false;
    } finally {
      // Cancel the timer, stalled sockets or the sibling of a failed probe.
      controller.abort();
    }
  }

  // Share work only while in flight. A new request can see recovery immediately.
  return () => {
    pending ??= check().finally(() => {
      pending = undefined;
    });
    return pending;
  };
}

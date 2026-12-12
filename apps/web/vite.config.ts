import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { X509Certificate } from "node:crypto";
import { defineConfig, type ProxyOptions } from "vite";

function httpsOptions() {
  const directory = fileURLToPath(new URL("../../.local-https/", import.meta.url));
  const key = resolve(directory, "localhost-key.pem");
  const cert = resolve(directory, "localhost.pem");

  try {
    const certificate = new X509Certificate(readFileSync(cert));
    if (Date.parse(certificate.validTo) > Date.now() + 86_400_000) {
      return { cert: readFileSync(cert), key: readFileSync(key) };
    }
  } catch {
    // A fresh checkout has no certificate.
  }
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const config = resolve(directory, "openssl.cnf");
  writeFileSync(
    config,
    `[req]
prompt = no
distinguished_name = dn
x509_extensions = extensions
[dn]
CN = localhost
[extensions]
subjectAltName = DNS:localhost,IP:127.0.0.1
`,
  );
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-sha256",
      "-nodes",
      "-days",
      "30",
      "-keyout",
      key,
      "-out",
      cert,
      "-config",
      config,
    ],
    { stdio: "ignore" },
  );
  return { cert: readFileSync(cert), key: readFileSync(key) };
}

export default defineConfig(({ command }) => {
  const https = command === "serve" ? httpsOptions() : undefined;
  const proxy: Record<string, ProxyOptions> = {
    "^/v1/rooms/[^/?]+/socket(?:\\?|$)": { target: "ws://127.0.0.1:3001", ws: true },
    "^/(?:v1|health)(?:/|$)": {
      target: `http://127.0.0.1:${process.env.TRESTEL_API_PORT ?? 3000}`,
      configure(proxy) {
        proxy.on("proxyReq", (forwarded, incoming) => {
          forwarded.setHeader("X-Forwarded-For", incoming.socket.remoteAddress ?? "127.0.0.1");
        });
      },
    },
  };
  return {
    server: {
      host: "localhost",
      port: Number(process.env.TRESTEL_WEB_PORT ?? 5173),
      strictPort: true,
      ...(https && { https }),
      proxy,
    },
    preview: {
      host: "localhost",
      port: Number(process.env.TRESTEL_PREVIEW_PORT ?? 4173),
      strictPort: true,
      ...(https && { https }),
      proxy,
    },
  };
});

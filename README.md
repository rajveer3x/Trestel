# Trestel

Feature 01 provides a local Fastify API and two health endpoints. The [build tracker](context/progress-tracker.md) lists the remaining interview features.

## Prerequisites

Use Node.js 26.5.0 (see `.node-version`), pnpm 11.11.0, curl and a running Docker engine with the Compose plugin. Use a Compose version with `up --wait` and `start --wait`. Run the commands from the workspace root.

- **macOS** — Use a Linux VM with Docker and Compose, such as Colima with the Docker CLI and Compose plugin. An existing Docker Desktop installation also works. Start the VM first.
- **Linux** — Use Docker Engine with the Compose plugin. Run the commands as a user who can reach the daemon.
- **Both** — Select the pinned Node version with your version manager. If pnpm is missing, run `npm install --global pnpm@11.11.0`. Check `node -v`, `pnpm -v`, `docker info` and `docker compose version`. The first install and image pulls need network access. No hosted database, cloud account or model key is required.

## Run locally

The API listens on 127.0.0.1:3000. PostgreSQL and Redis publish only on 127.0.0.1, on ports 5432 and 6379 by default. The public values in `.env.example` work for a disposable local walkthrough. For a retained workspace, generate unique passwords **before the first startup**. This command leaves an existing `.env` untouched.

```sh
node --input-type=module <<'JS'
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
const secret = () => randomBytes(32).toString("hex");
writeFileSync(".env", `POSTGRES_PASSWORD=${secret()}\nREDIS_PASSWORD=${secret()}\n`, { flag: "wx", mode: 0o600 });
JS
```

Keep `.env` private. Both Compose and `pnpm dev` read it. Exported shell variables take precedence. Set `TRESTEL_PG_PORT` and `TRESTEL_REDIS_PORT` there if needed. Ports must be integers in 1–65535 and passwords must be nonblank single lines. PostgreSQL initializes its probe password only on an empty volume. Keep the original password when reusing a volume. The API connects as `trestel_health`. Local administration uses `docker compose exec postgres psql -U postgres -d trestel` over the container socket.

```sh
pnpm install --frozen-lockfile
docker compose up -d postgres redis
pnpm dev
```

In a second terminal, wait for both services to show healthy in `docker compose ps`. Check the public endpoints.

```sh
curl -i http://localhost:3000/health/live
curl -i http://localhost:3000/health/ready
```

Expect HTTP 200 with `{"status":"live"}` and `{"status":"ready"}`. Liveness only checks the API. Readiness requires PostgreSQL `SELECT 1` and Redis `PING`. A fresh pair of connections is shared across concurrent checks. A 900 ms deadline leaves time to return HTTP 503 within one second if a dependency stalls. Failures contain `code: unavailable`, a safe message and a generated trace ID. A 503 during startup can clear as the services finish starting.

### Try an outage

Use this only on your local development stack. Leave the API running.

```sh
for service in redis postgres; do
  docker compose stop "$service"
  curl -i http://localhost:3000/health/live
  curl -i http://localhost:3000/health/ready
  docker compose start --wait "$service"
  curl -i http://localhost:3000/health/ready
done
```

Expect 200, 503, then 200 for each service. If interrupted, use `docker compose up -d --wait postgres redis`. Press Ctrl+C in the API terminal and look for `API stopped`. Run `docker compose down` to remove the containers and network while keeping both named volumes. Only for a disposable stack, `docker compose down --volumes` also erases the local data.

## Verify

With port 3000 free, run the same checks as CI after the frozen install.

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm verify:health
```

The unit suite covers validation, [OpenAPI](docs/engineering/openapi.json) responses, redaction and stalled sockets. The build emits JavaScript in each package's `dist/`. To run the compiled API against the development services, use `node --env-file=.env.example --env-file-if-exists=.env apps/api/dist/main.js`.

The verifier creates a unique Compose project with temporary credentials, free loopback ports and disposable volumes. It starts one API, checks both outages and recoveries, checks responses and API logs for leaked credentials, verifies SIGTERM shutdown and removes its own stack. These are functional checks. They do not measure interview workload capacity.

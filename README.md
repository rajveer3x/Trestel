# Trestel

Trestel has a React interface shell, a local Fastify API and a PostgreSQL workspace with a seeded reference assessment. The [build tracker](context/progress-tracker.md) lists the remaining interview features.

## Prerequisites

Use Node.js 26.5.0 (see `.node-version`), pnpm 11.11.0, OpenSSL and curl. For the local stores and database checks, use a running Docker engine with a Compose version that supports `up --wait` and `start --wait`. Run the commands from the workspace root.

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

Open [the local development interface](https://localhost:5173/). The first run generates a development certificate for localhost in `.local-https/`. Your browser may ask you to accept the self-signed certificate for this local origin. Requests to `/health` and `/v1` go through the HTTPS web origin to the API, and room socket upgrades are forwarded to the collaboration service's reserved loopback port 3001.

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

## Interface gallery

Run `pnpm dev` and open [the component gallery](https://localhost:5173/dev/ui). The gallery uses synthetic previews and can run without PostgreSQL or Redis. In **Live room**, use **Interviewer view** or **Candidate view** and switch the result state. At phone widths, focus **Code** and use Left and Right Arrow to move among panes. Open **Preview dialog** and press Escape to return focus to the opening button.

In **Workspace**, enter an interview title. To rehearse an API outage with two terminals, run `pnpm dev:web` in the first and `pnpm dev:api` in the second in place of the combined command. Stop the API with Ctrl+C and choose **Retry connection**. The status reports the outage and the title stays in the field. Restart `pnpm dev:api` and retry again. Stop the development processes with Ctrl+C.

To run browser checks, free ports 3000, 3001, 4173 and 5173 and install Chromium.

```sh
pnpm --filter @trestel/web exec playwright install chromium
pnpm test:browser
```

On Linux use `playwright install --with-deps chromium` if browser system libraries are missing. The suite checks all viewports, actual Chromium tab zoom, keyboard behavior, contrast, API recovery and the built route. Apple Silicon macOS compares against the three versioned screenshots. Other platforms run the same interaction and accessibility checks and save screenshots in `apps/web/test-results/` for review.

## Database

Start the local PostgreSQL service and run the migration and seed commands from
the workspace root.

```sh
docker compose up -d --wait postgres
pnpm db:migrate
pnpm db:seed
pnpm db:seed
pnpm db:status
```

Expect `0 pending migrations, 2 applied` and `1 published seed, seed version 1`.
The first run loads the baseline, separate service grants and the reviewed
30-minute First occurrence assessment. Repeating either command preserves
existing data and the seed's IDs. The seed carries no sign-in credentials.

The commands use the PostgreSQL administrator socket inside the container.
DDL and seed writes run as the `trestel_migrator` schema owner. The roles
`trestel_app`, `trestel_room`, `trestel_grader`, `trestel_copilot` and
`trestel_cleanup` have separate grants and start without passwords. To provision
a service that needs a connection, run
`docker compose exec postgres psql -U postgres -d trestel`, set its password
interactively with `\password trestel_app` (or the appropriate role), and keep
that credential in its server environment. Keep the administrator socket and
migration role away from runtime services. Feature 01 readiness continues to use
the separate `trestel_health` account.

The [seed manifest](packages/db/seed/manifest.json) pins the reviewed assessment
to a specific Linux Node image index. Feature 13 must verify that digest and the
selected platform image before execution.

### Database checks

```sh
pnpm test:db
```

This starts a fresh PostgreSQL container under a unique Compose project with its
own volume and a loopback port. It exercises real logins, repeats migration and
seed, and checks the public projection, protected writes, sequence allocation
and database constraints. Look for the test that rejects a foreign-room revision
with PostgreSQL error `23503` and constraint `submissions_room_id_revision_id_fkey`.
The test removes its database and volume on exit.

### Migration failure and restore

Migration SQL and its ledger entries commit together. If a migration fails,
correct the unapplied migration and rerun `pnpm db:migrate`. If a checksum
differs, recover the original applied file before continuing. Add a new numbered
migration for subsequent schema changes.

Before changes to retained data, stop writers and save a protected backup.
The following example keeps the archive private and restores it into a new
database on the same PostgreSQL instance, where the service roles already exist.

```sh
umask 077
docker compose exec -T postgres pg_dump -U postgres -Fc -n trestel trestel > trestel.backup
docker compose exec -T postgres createdb -U postgres trestel_restore
docker compose exec -T postgres pg_restore -U postgres --single-transaction --exit-on-error -d trestel_restore < trestel.backup
docker compose exec -T postgres psql -U postgres -d trestel_restore -c 'SELECT name, seed_version, version_id FROM trestel.seed_ledger;'
```

Inspect the restored checksums and seed row before switching any service
connection. With real interview data, reapply deletion records before restoring
access. To clean up the rehearsal, run
`docker compose exec -T postgres dropdb -U postgres trestel_restore` and remove
the temporary archive when it is no longer needed. Use `docker compose down`
to stop local services while keeping their data.

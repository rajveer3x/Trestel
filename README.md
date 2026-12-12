# Trestel

Trestel has a React interface shell, secure sign-in for provisioned interviewers and operators, and a PostgreSQL workspace with a seeded reference assessment. The [build tracker](context/progress-tracker.md) lists the remaining interview features.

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

Keep `.env` private. Both Compose and `pnpm dev` read it. Exported shell variables take precedence. Set `TRESTEL_PG_PORT` and `TRESTEL_REDIS_PORT` there if needed. Ports must be integers in 1–65535 and passwords must be nonblank single lines. PostgreSQL initializes its probe password only on an empty volume. Keep the original password when reusing a volume. Readiness connects as `trestel_health`. Sign-in uses `trestel_app`. Local administration uses `docker compose exec postgres psql -U postgres -d trestel` over the container socket.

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

## Sign in

Run these commands once on the local stack. In `psql`, enter `\password trestel_app`, set a unique password, and exit with `\q`. Save the same value in the private `.env` as `TRESTEL_APP_DB_PASSWORD`, then start or restart `pnpm dev`.

```sh
docker compose up -d --wait postgres redis
pnpm db:migrate
docker compose exec postgres psql -X -U postgres -d trestel
```

From an interactive administrator terminal with local Compose access, issue a credential.

```sh
pnpm auth:issue --role owner --alias Raj
```

Paste the credential at [the local sign-in page](https://localhost:5173/sign-in). The interviewer account opens at `/account`. Use `--role operator` to provision an account for `/ops`. The same role and case-sensitive alias address the same account. Every issue command creates a fresh ten-minute, single-use credential. A successful exchange creates a four-hour session. Refresh restores it. Sign out revokes the current session and updates the other open tabs. Reusing the credential gives a safe error. Issue a fresh one to sign in again.

To revoke all sessions and unused credentials for an account, run `pnpm auth:revoke --role owner --alias Raj`. The account can receive a new credential afterward. Keep credentials in the invoking terminal and share them privately with the intended recipient.

The exact local web origin is `https://localhost:5173`. For a different local web port, export `TRESTEL_WEB_PORT` and set the matching `TRESTEL_WEB_ORIGIN` for the API. The development HTTPS proxy replaces `X-Forwarded-For` and forwards the original `Origin` to the private loopback API. `TRESTEL_API_PORT` can select an alternate loopback port when exported for both processes.

Run `pnpm test:auth` after installing Chromium as above. The verifier uses a disposable Compose project, temporary ports and synthetic owner and operator credentials. It removes its database and volume after the HTTP and browser checks. Its CLI fixture uses the system `script` command to capture a test credential from a pseudo-terminal.

## Author an assessment

Sign in with an owner credential, then choose **Assessments** on your account page or open [the local assessment library](https://localhost:5173/assessments). Choose **New assessment**, enter a title and problem statement, and add a public and a hidden case. For example, use `{"values":[2,2,3]}` and `2` for a public case, then `{"values":[]}` and `0` for a hidden case. Choose **Save draft**, refresh the resulting `/assessments/<id>` page and open **Candidate preview**. The public example and hidden-case count appear in the preview. Starter code and constraints appear when filled in.

To try conflict recovery, open the same saved draft in two tabs, change the title in each and save the first tab. Saving the second displays **Draft conflict** and preserves that tab’s fields. **Copy local draft** copies the unsaved text so you can keep it before choosing **Reload latest draft**. The copy can contain private cases and reference source. Owner-only **Published versions** lists existing version numbers and IDs. Custom publication requires the validation workflow in Feature 15.

Run `pnpm test:assessment` with Chromium installed. It creates a disposable PostgreSQL stack and runs the owner-scoped HTTP, pagination, validation and two-tab browser checks. It removes its database and volume after the run.

## Create an interview

After `pnpm db:migrate`, provision a local owner and install their copy of the reviewed **First occurrence** publication.

```sh
pnpm auth:issue --role owner --alias Raj
pnpm db:seed --owner-alias Raj
```

Issue the credential in an interactive terminal. The seed command reuses the same publication on later runs. Sign in and visit [the interview dashboard](https://localhost:5173/interviews). Choose **New interview**, select **First occurrence**, confirm **Version 1**, then choose **Create interview**. The resulting `/rooms/<id>` lobby shows the pinned version, duration, language and participant slots. Use **Interviews** to find and reopen the same room. A second owner opening that URL sees an unavailable-room message.

Run `pnpm test:interviews` with Chromium installed to repeat the HTTP and browser acceptance checks, including tied timestamps and a dropped create response. The verifier removes its disposable database and volume.

## Invite a candidate

Run `pnpm db:migrate` and restart `pnpm dev`, then open an owned lobby from [Interviews](https://localhost:5173/interviews). Choose **Copy invitation** to issue a link that expires in 15 minutes. Use **Replace invitation** to copy a fresh link and revoke the previous one, or **Revoke invitation** to cancel it. The lobby shows that a link is active after refresh. Use **Replace invitation** if you need another copy.

Open the replacement link in a separate browser profile or private window. The page at [https://localhost:5173/join](https://localhost:5173/join) removes the fragment as it loads. Enter a display name, read the code-history notice, leave **Allow AI assistance** off, and choose **Join lobby**. Opening the same invitation in a third profile should ask for a fresh link. The candidate can turn AI assistance on or off in the lobby. The owner sees the confirmed setting through the lobby refresh.

Run `pnpm test:invitations` with Chromium installed to repeat the HTTPS browser race, privacy and consent checks on a disposable stack. The verifier removes its database and volume.

## Start and end an interview

Run `pnpm db:migrate` and restart `pnpm dev`. Create an interview from [Interviews](https://localhost:5173/interviews) and admit a candidate in a separate profile. In the lobby at `https://localhost:5173/rooms/<id>`, the candidate sees a waiting message. **Start interview** appears for the owner after the candidate joins. Use **Refresh status** if you want to check membership immediately.

Choose **Start interview**, then reload the candidate tab. Both participants see the same published problem, public examples, execution limits and remaining time. Use the **Problem** and **Code** tabs on a phone. The owner can open **End interview** and choose **Cancel** to keep the interview running. Open the confirmation again and choose **End interview**. Both profiles show **Ended · Read-only** and the final code, including after a reload. If a request fails, check the room status and retry the action if it is still available.

Run `pnpm test:lifecycle` with Chromium installed to repeat the two-profile check, the edit and End race, and deadline recovery with a controlled clock. The verifier removes its disposable database and volume.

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

Expect `0 pending migrations, 7 applied` and `1 published seed, seed version 1` before installing any per-owner copies.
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

Migrations 003 and 004 add grants over existing tables. Migration 004 also adds an index for published version history. An application rollback can retain both migrations. To remove the grants or index, stop the affected API and reverse them in a new migration so the applied ledger stays valid.

Migration 005 adds room creation grants and an optional request key on each room. An application rollback can retain the migration and existing rooms. To remove those grants or the key, stop room creation and use a new migration. Keep the key data if further create retries must still resolve to the original rooms.

Migration 006 adds invitation and consent grants, an event insertion policy, and a deleted-room filter on the copilot consent view. Rollback can retain existing invitations, sessions and consent events. To remove the new permissions, stop invitation and consent writes and apply a forward migration. Keep the deleted-room filter while retained deleted records still exist.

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

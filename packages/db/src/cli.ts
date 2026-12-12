import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const lock = "SELECT pg_advisory_xact_lock(205043343, 2) \\g /dev/null\n";

function psql(input: string, vars: Record<string, string> = {}) {
  const args = Object.entries(vars).map(([key, value]) => `--set=${key}=${value}`);
  const result = spawnSync(
    "docker",
    [
      "compose",
      "exec",
      "-T",
      "postgres",
      "psql",
      "-X",
      "-qAt",
      "--no-password",
      "--host=/var/run/postgresql",
      "--username=postgres",
      "--dbname=trestel",
      "--set=ON_ERROR_STOP=1",
      "--set=VERBOSITY=sqlstate",
      ...args,
    ],
    { input, encoding: "utf8" },
  );
  if (result.error || result.status !== 0) {
    // Avoid forwarding driver diagnostics or SQL fragments that may contain data.
    const sqlState = result.stderr?.match(/^ERROR:\s+([A-Z0-9]{5})\s*$/m)?.[1];
    throw new Error(
      sqlState
        ? `PostgreSQL rejected the operation (${sqlState}).`
        : "Could not run psql through Compose. Check that postgres is healthy.",
    );
  }
  return result.stdout.trim();
}

function run(command: string | undefined) {
  if (command !== "migrate" && command !== "status" && command !== "seed") {
    throw new Error("Expected migrate, status or seed.");
  }
  const directory = new URL("migrations/", root);
  const migrations = readdirSync(directory)
    .filter((name) => /^\d{3}_[a-z_]+\.sql$/.test(name))
    .sort()
    .map((name) => {
      const sql = readFileSync(new URL(name, directory), "utf8");
      return { name, sql, hash: createHash("sha256").update(sql).digest("hex") };
    });
  if (!migrations.length) throw new Error("Migration files are missing.");
  if (command === "migrate") psql(readFileSync(new URL("bootstrap.sql", root), "utf8"));

  // The session holds one transaction across reading the ledger, executing SQL and recording it.
  const begin = `BEGIN;
${lock}
SELECT to_regclass('trestel.schema_migrations') IS NOT NULL AS has_ledger \\gset
\\if :has_ledger
  SET LOCAL ROLE trestel_migrator;
  SET LOCAL search_path = trestel, pg_catalog;
\\else
`;
  const records = migrations.map(({ name, hash }) => `${name}:${hash}`);
  const list = (values: string[]) => `ARRAY[${values.map((value) => `'${value}'`).join(",")}]`;
  const checkLedger = `
SELECT COALESCE(array_agg(name || ':' || sha256 ORDER BY name), ARRAY[]::text[]) =
  (${list(records)})[1:count(*)::int] AS ledger_ok FROM schema_migrations \\gset
\\if :ledger_ok
\\else
  DO $$ BEGIN RAISE EXCEPTION 'Migration history differs from files' USING ERRCODE = 'P0201'; END $$;
\\endif
`;
  if (command === "status") {
    console.log(
      psql(`${begin}
SELECT '${migrations.length} pending migrations, 0 applied';
COMMIT;
\\endif
\\if :has_ledger
${checkLedger}
SELECT (${migrations.length} - count(*)) || ' pending migrations, ' || count(*) || ' applied' FROM schema_migrations;
SELECT to_regclass('trestel.seed_ledger') IS NOT NULL AS has_seed_ledger \\gset
\\if :has_seed_ledger
SELECT count(*) || ' published seed, seed version ' || COALESCE(max(seed_version)::text, 'none') FROM seed_ledger;
\\endif
COMMIT;
\\endif`),
    );
    return;
  }
  if (command === "migrate") {
    const steps = migrations
      .map(
        ({ name, sql, hash }) => `
SELECT EXISTS (SELECT FROM schema_migrations WHERE name = '${name}') AS applied \\gset
\\if :applied
\\else
${sql}
INSERT INTO schema_migrations (name, sha256) VALUES ('${name}', '${hash}');
\\echo Applied ${name}
\\endif
`,
      )
      .join("\n");
    const output = psql(`${begin}
SET LOCAL ROLE trestel_migrator;
SET LOCAL search_path = trestel, pg_catalog;
CREATE TABLE schema_migrations (
  name text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
);
\\endif
${checkLedger}
${steps}
COMMIT;`);
    console.log(output || "Migrations already current.");
    return;
  }
  const { runtimeImage: _image, ...manifest } = JSON.parse(
    readFileSync(new URL("seed/manifest.json", root), "utf8"),
  ) as Record<string, string | number>;
  psql(
    `${begin}
DO $$ BEGIN RAISE EXCEPTION 'Run migrations first' USING ERRCODE = 'P0202'; END $$;
\\endif
${checkLedger}
SELECT count(*) = ${migrations.length} AS current FROM schema_migrations \\gset
\\if :current
${readFileSync(new URL("seed/first-occurrence.sql", root), "utf8")}
\\else
DO $$ BEGIN RAISE EXCEPTION 'Run migrations first' USING ERRCODE = 'P0202'; END $$;
\\endif
COMMIT;`,
    Object.fromEntries(Object.entries(manifest).map(([key, value]) => [key, String(value)])),
  );
  console.log("First occurrence published, seed version 1.");
}

try {
  run(process.argv[2]);
} catch (error) {
  const message = error instanceof Error ? error.message : "Database command failed.";
  console.error(
    message.includes("(P0201)")
      ? "Migration history differs from the files. Restore the original migration files."
      : message.includes("(P0202)")
        ? "Run pnpm db:migrate before seeding."
        : message,
  );
  process.exitCode = 1;
}

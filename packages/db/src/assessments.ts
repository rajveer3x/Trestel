import {
  inputBytes,
  sourceBytes,
  type Assessment,
  type Content,
  type Version,
} from "@trestel/contracts";
import type { Pool } from "pg";
import { inTransaction, type Position } from "./index.ts";

type DraftRow = Omit<Assessment, "updatedAt"> & { updatedAt: Date };
type LibraryRow = DraftRow & { sortTime: string; row: number; total: number };
type VersionRow = Version & { sortTime: string };

export class InvalidDraftFixtures extends Error {}
export class OversizedDraftFixtures extends Error {}

// New writes store JSONB values in explicitly named fields. The seed and older drafts use JSON text.
const encodeDraft = `(
  SELECT jsonb_set(doc, '{cases}', COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'visibility', fixture->>'visibility',
      'inputValue', (fixture->>'input')::jsonb,
      'expectedValue', (fixture->>'expected')::jsonb
    ) ORDER BY ordinal)
    FROM jsonb_array_elements(doc->'cases') WITH ORDINALITY AS cases(fixture, ordinal)
  ), '[]'::jsonb))
  FROM (SELECT $1::jsonb AS doc) input
)`;

const assessmentFields = `id, edit_version AS "editVersion", updated_at AS "updatedAt",
  jsonb_set(draft, '{cases}', COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'visibility', fixture->>'visibility',
      'input', CASE WHEN fixture ? 'inputValue' THEN (fixture->'inputValue')::text ELSE fixture->>'input' END,
      'expected', CASE WHEN fixture ? 'expectedValue' THEN (fixture->'expectedValue')::text ELSE fixture->>'expected' END
    ) ORDER BY ordinal)
    FROM jsonb_array_elements(draft->'cases') WITH ORDINALITY AS cases(fixture, ordinal)
  ), '[]'::jsonb)) AS content`;

function checkedDraft(row: DraftRow | undefined) {
  if (!row) throw new Error("Assessment write returned no row.");
  for (const { input, expected } of row.content.cases) {
    if (
      Buffer.byteLength(input) > inputBytes ||
      Buffer.byteLength(expected) > sourceBytes ||
      (input.length > 2_000_000 && [...input].length > 2_000_000)
    ) {
      throw new OversizedDraftFixtures();
    }
  }
  return toAssessment(row);
}

function toAssessment({ id, editVersion, content, updatedAt }: DraftRow): Assessment {
  return { id, editVersion, content, updatedAt: updatedAt.toISOString() };
}

function fixtureError(error: unknown): never {
  if (
    error &&
    typeof error === "object" &&
    "code" in error &&
    ["22P02", "22P05", "22003", "54001"].includes(String(error.code))
  ) {
    throw new InvalidDraftFixtures();
  }
  throw error;
}

function position<T extends { sortTime: string }>(item: T, id: string): Position {
  return { time: item.sortTime, id };
}

export function createAssessmentStore(pool: Pool) {
  return {
    async list(ownerId: string, limit: number, after?: Position) {
      // Limit the combined draft payload, with at least one item for forward progress.
      const { rows } = await pool.query<LibraryRow>(
        `
        WITH candidates AS MATERIALIZED (
          SELECT id, draft, edit_version, updated_at
          FROM trestel.assessments
          WHERE owner_id = $1 AND ($2::timestamptz IS NULL OR (updated_at, id) < ($2, $3::uuid))
          ORDER BY updated_at DESC, id DESC LIMIT $4 + 1
        ), page AS (
          SELECT *, (row_number() OVER sorted)::int AS row, (count(*) OVER ())::int AS total,
            sum(octet_length(draft::text)) OVER sorted AS draft_bytes
          FROM candidates WINDOW sorted AS (ORDER BY updated_at DESC, id DESC)
        )
        SELECT ${assessmentFields}, updated_at::text AS "sortTime", row, total
        FROM page WHERE row <= $4 AND (row = 1 OR draft_bytes <= 8388608)
        ORDER BY updated_at DESC, id DESC
      `,
        [ownerId, after?.time ?? null, after?.id ?? null, limit],
      );
      const last = rows.at(-1);
      return {
        items: rows.map(toAssessment),
        next: last && last.row < last.total ? position(last, last.id) : undefined,
      };
    },

    async get(ownerId: string, id: string) {
      const { rows } = await pool.query<DraftRow>(
        `
        SELECT ${assessmentFields} FROM trestel.assessments WHERE owner_id = $1 AND id = $2
      `,
        [ownerId, id],
      );
      return rows[0] && toAssessment(rows[0]);
    },

    create(ownerId: string, content: Content) {
      return inTransaction(pool, async (client) => {
        const { rows } = await client
          .query<DraftRow>(
            `
          INSERT INTO trestel.assessments (owner_id, title, draft)
          VALUES ($2, $1::jsonb->>'title', ${encodeDraft}) RETURNING ${assessmentFields}
        `,
            [JSON.stringify(content), ownerId],
          )
          .catch(fixtureError);
        return checkedDraft(rows[0]);
      });
    },

    update(ownerId: string, id: string, editVersion: number, content: Content) {
      return inTransaction(pool, async (client) => {
        const {
          rows: [current],
        } = await client.query<{ edit_version: number }>(
          "SELECT edit_version FROM trestel.assessments WHERE owner_id = $1 AND id = $2 FOR UPDATE",
          [ownerId, id],
        );
        if (!current) return { state: "missing" } as const;
        if (current.edit_version !== editVersion) return { state: "stale" } as const;
        const { rows } = await client
          .query<DraftRow>(
            `
          UPDATE trestel.assessments
          SET title = $1::jsonb->>'title', draft = ${encodeDraft},
            edit_version = edit_version + 1, updated_at = clock_timestamp()
          WHERE owner_id = $2 AND id = $3 RETURNING ${assessmentFields}
        `,
            [JSON.stringify(content), ownerId, id],
          )
          .catch(fixtureError);
        return { state: "saved", value: checkedDraft(rows[0]) } as const;
      });
    },

    async owns(ownerId: string, id: string) {
      const { rowCount } = await pool.query(
        "SELECT id FROM trestel.assessments WHERE owner_id = $1 AND id = $2",
        [ownerId, id],
      );
      return rowCount === 1;
    },

    async versions(ownerId: string, id: string, limit: number, after?: Position) {
      const { rows } = await pool.query<VersionRow>(
        `
        SELECT id AS "versionId", number, assessment_id AS "assessmentId", published_at::text AS "sortTime"
        FROM trestel.assessment_versions
        WHERE owner_id = $1 AND assessment_id = $2
          AND ($3::timestamptz IS NULL OR (published_at, id) < ($3, $4::uuid))
        ORDER BY published_at DESC, id DESC LIMIT $5
      `,
        [ownerId, id, after?.time ?? null, after?.id ?? null, limit + 1],
      );
      const page = rows.slice(0, limit);
      const last = page.at(-1);
      return {
        items: page.map(({ versionId, number, assessmentId }) => ({
          versionId,
          number,
          assessmentId,
        })),
        next: last && rows.length > limit ? position(last, last.versionId) : undefined,
      };
    },
  };
}

export type AssessmentStore = ReturnType<typeof createAssessmentStore>;

export const dimensions = ["correctness", "termination", "complexity", "testing"] as const;
export const inputBytes = 2 * 1024 * 1024;
export const sourceBytes = 64 * 1024;
export const authoringBodyBytes = 26 * 1024 * 1024;

export type Example = { input: string; expected: string };
export type Fixture = Example & { visibility: "public" | "hidden" };
export type Anchor = {
  dimension: (typeof dimensions)[number];
  demonstrated: string;
  strong: string;
};
export type Content = {
  title: string;
  prompt: string;
  constraints?: string;
  starter: string;
  referenceSource: string;
  durationMin: number;
  cases: Fixture[];
  rubric: Anchor[];
};
export type Assessment = { id: string; editVersion: number; content: Content; updatedAt?: string };
export type Version = { versionId: string; number: number; assessmentId: string };
export type Page<T> = { items: T[]; nextCursor?: string };

export type PublicProblem = {
  prompt: string;
  constraints?: string;
  starter: string;
  examples: Example[];
  hiddenCount: number;
  language: "javascript";
  limits: { cpuCores: number; memoryMiB: number; wallMs: number; outputBytes: number };
};
export type RoomProblem = PublicProblem & { versionId: string; finalSource?: string };

export const defaultLimits: PublicProblem["limits"] = {
  cpuCores: 0.5,
  memoryMiB: 256,
  wallMs: 2000,
  outputBytes: sourceBytes,
};

type DraftProblem = Omit<PublicProblem, "examples" | "hiddenCount"> & { cases: readonly Fixture[] };

// Published inputs already use the restricted SQL view. Draft inputs are filtered here.
export function projectPublicProblem(problem: PublicProblem | DraftProblem): PublicProblem {
  const { prompt, constraints, starter, language, limits } = problem;
  const examples =
    "cases" in problem
      ? problem.cases.filter(({ visibility }) => visibility === "public")
      : problem.examples;
  const hiddenCount =
    "cases" in problem ? problem.cases.length - examples.length : problem.hiddenCount;
  return {
    prompt,
    ...(constraints !== undefined && { constraints }),
    starter,
    language,
    examples: examples.map(({ input, expected }) => ({ input, expected })),
    hiddenCount,
    limits: {
      cpuCores: limits.cpuCores,
      memoryMiB: limits.memoryMiB,
      wallMs: limits.wallMs,
      outputBytes: limits.outputBytes,
    },
  };
}

const string = (minLength: number, maxLength: number) => ({ type: "string", minLength, maxLength });
const integer = (minimum: number, maximum: number) => ({ type: "integer", minimum, maximum });
const object = <T extends Record<string, object>>(
  properties: T,
  required: readonly (keyof T)[],
) => ({ type: "object", properties, required, additionalProperties: false });

const uuid = { type: "string", format: "uuid" };
const limitsInteger = integer(0, 2_147_483_647);
export const roomProblemSchema = object(
  {
    versionId: uuid,
    prompt: string(1, 8000),
    starter: string(0, sourceBytes),
    language: { type: "string", enum: ["javascript"] },
    examples: {
      type: "array",
      items: object({ input: string(1, 2_000_000), expected: string(1, sourceBytes) }, ["input", "expected"]),
      minItems: 1,
      maxItems: 12,
    },
    hiddenCount: integer(0, 11),
    limits: object(
      { cpuCores: { type: "number" }, memoryMiB: limitsInteger, wallMs: limitsInteger, outputBytes: limitsInteger },
      ["cpuCores", "memoryMiB", "wallMs", "outputBytes"],
    ),
    constraints: { type: "string", maxLength: 4000 },
    finalSource: string(0, sourceBytes),
  },
  ["versionId", "prompt", "starter", "language", "examples", "hiddenCount", "limits"],
);
const editVersion = integer(1, Number.MAX_SAFE_INTEGER);
const fixture = object(
  {
    visibility: { type: "string", enum: ["public", "hidden"] },
    input: string(1, 2_000_000),
    expected: string(1, sourceBytes),
  },
  ["visibility", "input", "expected"],
);
const anchor = object(
  {
    dimension: { type: "string", enum: dimensions },
    demonstrated: string(1, 300),
    strong: string(1, 300),
  },
  ["dimension", "demonstrated", "strong"],
);

export const contentSchema = object(
  {
    title: string(1, 120),
    prompt: string(1, 8000),
    starter: string(0, sourceBytes),
    referenceSource: string(0, sourceBytes),
    durationMin: integer(10, 120),
    cases: { type: "array", items: fixture, minItems: 0, maxItems: 12 },
    rubric: { type: "array", items: anchor, minItems: 0, maxItems: 4 },
    constraints: { type: "string", maxLength: 4000 },
  },
  ["title", "prompt", "starter", "referenceSource", "durationMin", "cases", "rubric"],
);

export const editSchema = object({ editVersion, content: contentSchema }, [
  "editVersion",
  "content",
]);
export const assessmentSchema = object(
  {
    id: uuid,
    editVersion,
    content: contentSchema,
    updatedAt: { type: "string", format: "date-time" },
  },
  ["id", "editVersion", "content"],
);
export const versionSchema = object(
  {
    versionId: uuid,
    number: editVersion,
    assessmentId: uuid,
  },
  ["versionId", "number", "assessmentId"],
);
const page = (schema: object) =>
  object(
    {
      items: { type: "array", items: schema, minItems: 0, maxItems: 100 },
      nextCursor: string(1, 256),
    },
    ["items"],
  );

export const assessmentPageSchema = page(assessmentSchema);
export const versionPageSchema = page(versionSchema);

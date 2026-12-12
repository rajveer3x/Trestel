import {
  defaultLimits,
  dimensions,
  inputBytes,
  projectPublicProblem,
  sourceBytes,
  type Anchor,
  type Assessment,
  type Content,
  type Fixture,
  type Page,
  type PublicProblem,
  type Version,
} from "@trestel/contracts";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { assessmentApi, assessmentError, AssessmentRequestError } from "./assessment-api.ts";
import { SavedTime } from "./AssessmentLibrary.tsx";
import { useWorkspaceOwner } from "./OwnerWorkspace.tsx";
import { Button, Field, StatusText } from "./ui.tsx";

type LocalFixture = Fixture & { key: string };
type Draft = Omit<Content, "cases" | "durationMin"> & { cases: LocalFixture[]; duration: string };

const descriptions: Record<Anchor["dimension"], string> = {
  correctness: "Correctness",
  termination: "Termination",
  complexity: "Complexity",
  testing: "Testing",
};

function newDraft(content?: Content): Draft {
  const { durationMin, cases, ...fields } = content ?? {
    title: "",
    prompt: "",
    constraints: "",
    starter: "",
    referenceSource: "",
    durationMin: 30,
    cases: [],
    rubric: [],
  };
  return {
    ...fields,
    duration: String(durationMin),
    cases: cases.map((fixture) => ({ ...fixture, key: crypto.randomUUID() })),
  };
}

function contentOf(draft: Draft): Content {
  const { duration, cases, ...fields } = draft;
  return {
    ...fields,
    durationMin: Number(duration),
    cases: cases.map(({ visibility, input, expected }) => ({ visibility, input, expected })),
  };
}

function draftError(content: Content) {
  if (!content.title.trim() || !content.prompt.trim())
    return "Enter a title and a problem statement.";
  if (
    !Number.isInteger(content.durationMin) ||
    content.durationMin < 10 ||
    content.durationMin > 120
  ) {
    return "Enter a whole duration between 10 and 120 minutes.";
  }
  const bytes = (value: string) => new TextEncoder().encode(value).length;
  if (bytes(content.starter) > sourceBytes || bytes(content.referenceSource) > sourceBytes) {
    return "Starter and reference source must each fit within 64 KiB.";
  }
  for (const [index, fixture] of content.cases.entries()) {
    if (bytes(fixture.input) > inputBytes || bytes(fixture.expected) > sourceBytes) {
      return `Case ${index + 1} exceeds the input or expected output size limit.`;
    }
    try {
      JSON.parse(fixture.input);
      JSON.parse(fixture.expected);
    } catch {
      return `Enter valid JSON for the input and expected output in case ${index + 1}.`;
    }
  }
  const incomplete = content.rubric.find(
    ({ demonstrated, strong }) => !demonstrated.trim() || !strong.trim(),
  );
  if (incomplete)
    return `Complete both ${descriptions[incomplete.dimension].toLowerCase()} anchors or leave both blank.`;
  return "";
}

function CandidatePreview({
  problem,
  exampleKeys,
}: {
  problem: PublicProblem;
  exampleKeys: string[];
}) {
  return (
    <aside
      id="candidate-preview"
      className="candidate-preview"
      aria-labelledby="preview-heading"
      // biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard focus lets users scroll this preview.
      tabIndex={0}
    >
      <h2 id="preview-heading">Candidate preview</h2>
      <p className="muted">
        JavaScript · {problem.hiddenCount} hidden {problem.hiddenCount === 1 ? "case" : "cases"}
      </p>
      {problem.prompt && <p className="assessment-prose">{problem.prompt}</p>}
      {problem.constraints && (
        <section>
          <h3>Constraints</h3>
          <p className="assessment-prose">{problem.constraints}</p>
        </section>
      )}
      {problem.examples.length > 0 && (
        <section>
          <h3>Public examples</h3>
          {problem.examples.map(({ input, expected }, index) => (
            <div className="preview-example" key={exampleKeys[index]}>
              <p className="muted">Example {index + 1}</p>
              <dl>
                <dt>Input</dt>
                <dd>
                  <pre>{input}</pre>
                </dd>
                <dt>Expected output</dt>
                <dd>
                  <pre>{expected}</pre>
                </dd>
              </dl>
            </div>
          ))}
        </section>
      )}
      {problem.starter && (
        <section>
          <h3>Starter code</h3>
          <pre>{problem.starter}</pre>
        </section>
      )}
    </aside>
  );
}

type TextField = "title" | "prompt" | "constraints" | "starter" | "referenceSource";

function DraftForm({ initial }: { initial?: Assessment | undefined }) {
  const navigate = useNavigate();
  const owner = useWorkspaceOwner();
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(() => newDraft(initial?.content));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [copyStatus, setCopyStatus] = useState<"copied" | "manual" | undefined>();
  const [preview, setPreview] = useState(false);
  const feedback = useRef<HTMLParagraphElement>(null);
  function editDraft(update: (previous: Draft) => Draft) {
    setDraft(update);
    setDirty(true);
  }

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  useEffect(() => {
    if (error) feedback.current?.focus();
  }, [error]);

  function applySaved(assessment: Assessment) {
    const latest = newDraft(assessment.content);
    setDirty(false);
    setSaved(assessment);
    setDraft(latest);
    setConflict(false);
    setCopyStatus(undefined);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving || conflict) return;
    const value = contentOf(draft);
    const invalid = draftError(value);
    setError(invalid);
    if (invalid) {
      if (invalid === error) feedback.current?.focus();
      return;
    }

    setSaving(true);
    try {
      const assessment = await assessmentApi.save(value, owner.csrfToken, saved);
      applySaved(assessment);
      if (!saved) void navigate(`/assessments/${assessment.id}`, { replace: true });
    } catch (failure) {
      if (failure instanceof AssessmentRequestError && failure.status === 409) setConflict(true);
      setError(assessmentError(failure, "Couldn’t save. Your local edits are still here."));
    } finally {
      setSaving(false);
    }
  }

  async function reload() {
    if (!saved || saving) return;
    setSaving(true);
    setError("");
    try {
      applySaved(await assessmentApi.get(saved.id));
    } catch (failure) {
      setError(assessmentError(failure, "Couldn’t reload. Your local edits are still here."));
    } finally {
      setSaving(false);
    }
  }

  function field(name: TextField, label: string, maxLength: number, rows?: number, hint?: string) {
    const value = draft[name] ?? "";
    const change = (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      editDraft((previous) => ({ ...previous, [name]: event.target.value }));
    return (
      <Field label={label} {...(hint && { hint })}>
        {(props) =>
          rows ? (
            <textarea
              {...props}
              rows={rows}
              value={value}
              maxLength={maxLength}
              onChange={change}
              className={
                name.endsWith("Source") || name === "starter" ? "authoring-code" : undefined
              }
            />
          ) : (
            <input {...props} value={value} maxLength={maxLength} onChange={change} required />
          )
        }
      </Field>
    );
  }

  function updateFixture(key: string, field: "input" | "expected", value: string) {
    editDraft((previous) => ({
      ...previous,
      cases: previous.cases.map((fixture) =>
        fixture.key === key ? { ...fixture, [field]: value } : fixture,
      ),
    }));
  }

  function updateAnchor(
    dimension: Anchor["dimension"],
    key: "demonstrated" | "strong",
    value: string,
  ) {
    editDraft((previous) => {
      const current = previous.rubric.find((anchor) => anchor.dimension === dimension) ?? {
        dimension,
        demonstrated: "",
        strong: "",
      };
      const next = { ...current, [key]: value };
      const remaining = previous.rubric.filter((anchor) => anchor.dimension !== dimension);
      if (next.demonstrated || next.strong) remaining.push(next);
      return { ...previous, rubric: remaining };
    });
  }

  const exampleKeys = draft.cases.flatMap(({ key, visibility }) =>
    visibility === "public" ? [key] : [],
  );
  const publicProblem = preview
    ? projectPublicProblem({
        prompt: draft.prompt,
        constraints: draft.constraints ?? "",
        starter: draft.starter,
        language: "javascript",
        limits: defaultLimits,
        cases: draft.cases,
      })
    : undefined;

  return (
    <>
      <div className="assessment-heading">
        <div>
          <Link to="/assessments">Assessments</Link>
          <h1>{saved ? "Edit assessment" : "New assessment"}</h1>
        </div>
        <Button
          aria-expanded={preview}
          aria-controls={preview ? "candidate-preview" : undefined}
          onClick={() => setPreview((open) => !open)}
        >
          {preview ? "Hide candidate preview" : "Candidate preview"}
        </Button>
      </div>
      <nav className="assessment-sections" aria-label="Draft sections">
        <a href="#task">Task</a>
        <a href="#source">Source</a>
        <a href="#cases">Cases</a>
        <a href="#rubric">Rubric</a>
      </nav>
      <div
        className={
          publicProblem ? "authoring-layout authoring-layout--preview" : "authoring-layout"
        }
      >
        {publicProblem && <CandidatePreview problem={publicProblem} exampleKeys={exampleKeys} />}
        <form className="authoring-form" noValidate onSubmit={(event) => void save(event)}>
          <div className="assessment-save">
            <div>
              <p>Draft</p>
              <span role="status" className="muted">
                {saving ? (
                  "Working…"
                ) : dirty ? (
                  "Unsaved changes"
                ) : saved ? (
                  <>
                    Last saved <SavedTime value={saved.updatedAt} />
                  </>
                ) : (
                  "New draft"
                )}
              </span>
            </div>
            <Button type="submit" variant="primary" disabled={saving || conflict}>
              Save draft
            </Button>
          </div>
          {error && (
            <p ref={feedback} tabIndex={-1} role="alert" className="field-error assessment-feedback">
              {error}
            </p>
          )}
          {conflict && (
            <section
              className="assessment-feedback assessment-conflict"
              aria-labelledby="conflict-heading"
            >
              <h2 id="conflict-heading">Draft conflict</h2>
              <div className="assessment-actions">
                <Button
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(
                        JSON.stringify(contentOf(draft), null, 2),
                      );
                      setCopyStatus("copied");
                    } catch {
                      setCopyStatus("manual");
                    }
                  }}
                >
                  Copy local draft
                </Button>
                <Button disabled={saving} onClick={() => void reload()}>
                  Reload latest draft
                </Button>
              </div>
              {copyStatus === "copied" && (
                <StatusText live tone="success">
                  Local draft copied.
                </StatusText>
              )}
              {copyStatus === "manual" && (
                <Field label="Local draft text" hint="Select and copy this text before reloading.">
                  {(props) => (
                    <textarea
                      {...props}
                      readOnly
                      rows={5}
                      value={JSON.stringify(contentOf(draft), null, 2)}
                    />
                  )}
                </Field>
              )}
            </section>
          )}
          <fieldset id="task" disabled={saving}>
            <legend>Task</legend>
            {field("title", "Title", 120)}
            {field("prompt", "Problem statement", 8000, 5)}
            {field("constraints", "Constraints", 4000, 3)}
            <Field label="Duration (minutes)" hint="10–120 minutes">
              {(props) => (
                <input
                  {...props}
                  type="number"
                  min={10}
                  max={120}
                  value={draft.duration}
                  onChange={(event) =>
                    editDraft((previous) => ({ ...previous, duration: event.target.value }))
                  }
                />
              )}
            </Field>
          </fieldset>
          <fieldset id="source" disabled={saving}>
            <legend>Source</legend>
            {field("starter", "Starter code", sourceBytes, 6, "Visible to the candidate.")}
            {field(
              "referenceSource",
              "Reference source",
              sourceBytes,
              6,
              "Private to the interviewer.",
            )}
          </fieldset>
          <fieldset id="cases" disabled={saving}>
            <legend>Cases</legend>
            <p className="muted">
              Use one JSON value for the input and one for the expected output.
            </p>
            {draft.cases.map((fixture, index) => {
              const name = `${fixture.visibility === "public" ? "Public" : "Hidden"} case ${index + 1}`;
              return (
                <fieldset className="case-fields" key={fixture.key}>
                  <legend>{name}</legend>
                  {fixture.visibility === "hidden" && (
                    <p className="muted">Private to the interviewer.</p>
                  )}
                  <Field label={`${name} input (JSON)`}>
                    {(props) => (
                      <textarea
                        {...props}
                        className="authoring-code"
                        rows={3}
                        value={fixture.input}
                        onChange={(event) =>
                          updateFixture(fixture.key, "input", event.target.value)
                        }
                      />
                    )}
                  </Field>
                  <Field label={`${name} expected output (JSON)`}>
                    {(props) => (
                      <textarea
                        {...props}
                        className="authoring-code"
                        rows={2}
                        value={fixture.expected}
                        onChange={(event) =>
                          updateFixture(fixture.key, "expected", event.target.value)
                        }
                      />
                    )}
                  </Field>
                  <Button
                    aria-label={`Remove case ${index + 1} (${fixture.visibility})`}
                    variant="quiet"
                    onClick={() =>
                      editDraft((previous) => ({
                        ...previous,
                        cases: previous.cases.filter((item) => item.key !== fixture.key),
                      }))
                    }
                  >
                    Remove case
                  </Button>
                </fieldset>
              );
            })}
            <div className="assessment-actions">
              {(["public", "hidden"] as const).map((visibility) => (
                <Button
                  key={visibility}
                  disabled={draft.cases.length >= 12}
                  onClick={() => {
                    const key = crypto.randomUUID();
                    editDraft((previous) => ({
                      ...previous,
                      cases: [...previous.cases, { visibility, key, input: "", expected: "" }],
                    }));
                  }}
                >
                  Add {visibility} case
                </Button>
              ))}
            </div>
          </fieldset>
          <fieldset id="rubric" disabled={saving}>
            <legend>Rubric anchors</legend>
            {dimensions.map((dimension) => {
              const anchor = draft.rubric.find((item) => item.dimension === dimension);
              return (
                <fieldset key={dimension} className="case-fields">
                  <legend>{descriptions[dimension]}</legend>
                  {(["demonstrated", "strong"] as const).map((key) => (
                    <Field key={key} label={`${descriptions[dimension]} · ${key}`}>
                      {(props) => (
                        <textarea
                          {...props}
                          rows={2}
                          maxLength={300}
                          value={anchor?.[key] ?? ""}
                          onChange={(event) => updateAnchor(dimension, key, event.target.value)}
                        />
                      )}
                    </Field>
                  ))}
                </fieldset>
              );
            })}
          </fieldset>
        </form>
      </div>
      {saved && <PublishedVersions assessmentId={saved.id} />}
    </>
  );
}

function PublishedVersions({ assessmentId }: { assessmentId: string }) {
  const [page, setPage] = useState<Page<Version>>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      const next = await assessmentApi.versions(assessmentId, page?.nextCursor);
      setPage((previous) => ({ ...next, items: [...(previous?.items ?? []), ...next.items] }));
    } catch (failure) {
      setError(assessmentError(failure, "Couldn’t load published versions."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="publication-history" aria-labelledby="publication-heading">
      <h2 id="publication-heading">Published versions</h2>
      {page?.items.length === 0 && <p>No published versions yet.</p>}
      {!!page?.items.length && (
        <ul>
          {page.items.map((version) => (
            <li key={version.versionId}>
              Version {version.number} <code>{version.versionId}</code>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      {(!page || page.nextCursor) && (
        <Button aria-disabled={loading} onClick={() => void load()}>
          {loading
            ? "Loading versions…"
            : error
              ? "Retry"
              : page
                ? "Load more versions"
                : "Show published versions"}
        </Button>
      )}
    </section>
  );
}

function ExistingDraft({ id }: { id: string }) {
  const [assessment, setAssessment] = useState<Assessment>();
  const [error, setError] = useState("");
  const load = useCallback(
    async (signal?: AbortSignal) => {
      setError("");
      try {
        const data = await assessmentApi.get(id, signal);
        if (!signal?.aborted) setAssessment(data);
      } catch (failure) {
        if (!signal?.aborted) setError(assessmentError(failure, "Couldn’t load this draft."));
      }
    },
    [id],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  if (assessment) return <DraftForm initial={assessment} />;
  return (
    <div className="assessment-page">
      <Link to="/assessments">Assessments</Link>
      <h1>Assessment draft</h1>
      {error ? (
        <>
          <p role="alert" className="field-error">
            {error}
          </p>
          <Button onClick={() => void load()}>Retry</Button>
        </>
      ) : (
        <StatusText live>Loading draft…</StatusText>
      )}
    </div>
  );
}

export function AssessmentEditor() {
  const { assessmentId } = useParams();
  return assessmentId ? (
    <ExistingDraft key={assessmentId} id={assessmentId} />
  ) : (
    <DraftForm key="new" />
  );
}

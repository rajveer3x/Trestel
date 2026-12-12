import type { Page, Version } from "@trestel/contracts";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { assessmentApi } from "./assessment-api.ts";
import { useWorkspaceOwner } from "./OwnerWorkspace.tsx";
import { interviewApi, InterviewRequestError } from "./interview-api.ts";
import { Button, Field, StatusText } from "./ui.tsx";

function useOptions<T>(fetchPage: (cursor?: string, signal?: AbortSignal) => Promise<Page<T>>) {
  const [page, setPage] = useState<Page<T>>({ items: [] });
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");

  const load = useCallback(
    async (cursor?: string, signal?: AbortSignal) => {
      setStatus("loading");
      try {
        const result = await fetchPage(cursor, signal);
        if (!signal?.aborted) {
          setPage((old) =>
            cursor ? { ...result, items: [...old.items, ...result.items] } : result,
          );
          setStatus("ready");
        }
      } catch {
        if (!signal?.aborted) setStatus("failed");
      }
    },
    [fetchPage],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(undefined, controller.signal);
    return () => controller.abort();
  }, [load]);

  return { ...page, status, load };
}

function PublicationVersions({
  assessmentId,
  onChoose,
}: {
  assessmentId: string;
  onChoose: (id: string) => void;
}) {
  const fetchPage = useCallback(
    (cursor?: string, signal?: AbortSignal) => assessmentApi.versions(assessmentId, cursor, signal),
    [assessmentId],
  );
  const { items, nextCursor, status, load } = useOptions<Version>(fetchPage);
  const [selected, setSelected] = useState("");
  const only = items.length === 1 && !nextCursor ? items[0]?.versionId : undefined;
  const version = selected || only || "";

  useEffect(() => {
    onChoose(version);
  }, [onChoose, version]);

  return (
    <>
      {items.length > 0 && (
        <Field label="Published version">
          {(props) => (
            <select
              {...props}
              value={version}
              onChange={(event) => setSelected(event.target.value)}
            >
              <option value="">Choose a version</option>
              {items.map(({ versionId, number }) => (
                <option key={versionId} value={versionId}>
                  Version {number}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      {status === "loading" && <StatusText live>Loading published versions…</StatusText>}
      {status === "ready" && !items.length && <p>This assessment has no published versions yet.</p>}
      {status === "failed" && (
        <p role="alert" className="field-error">
          Couldn’t load published versions.
        </p>
      )}
      {(nextCursor || status === "failed") && (
        <Button disabled={status === "loading"} onClick={() => void load(nextCursor)}>
          {status === "failed" ? "Retry loading versions" : "Load more versions"}
        </Button>
      )}
    </>
  );
}

function PublicationPicker({
  onChoose,
  disabled,
}: {
  onChoose: (id: string) => void;
  disabled: boolean;
}) {
  const { items, nextCursor, status, load } = useOptions(assessmentApi.list);
  const [assessment, setAssessment] = useState("");

  return (
    <fieldset className="interview-picker" disabled={disabled}>
      <legend>Choose a publication</legend>
      {items.length > 0 && (
        <Field label="Assessment">
          {(props) => (
            <select
              {...props}
              value={assessment}
              onChange={(event) => {
                setAssessment(event.target.value);
                onChoose("");
              }}
            >
              <option value="">Choose an assessment</option>
              {items.map(({ id, content }) => (
                <option key={id} value={id}>
                  {content.title}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      {status === "loading" && <StatusText live>Loading assessments…</StatusText>}
      {status === "ready" && !items.length && <p>There are no assessments in your library.</p>}
      {status === "failed" && (
        <p role="alert" className="field-error">
          Couldn’t load the assessment library.
        </p>
      )}
      {(nextCursor || status === "failed") && (
        <Button disabled={status === "loading"} onClick={() => void load(nextCursor)}>
          {status === "failed" ? "Retry loading assessments" : "Load more assessments"}
        </Button>
      )}
      {assessment && (
        <PublicationVersions key={assessment} assessmentId={assessment} onChoose={onChoose} />
      )}
    </fieldset>
  );
}

type Attempt = { versionId: string; key: string };
type Recovery = { attempt: Attempt; check: "unknown" | "missing" };

export function NewInterview() {
  const owner = useWorkspaceOwner();
  const navigate = useNavigate();
  const [version, setVersion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [recovery, setRecovery] = useState<Recovery>();
  const pending = useRef<AbortController | null>(null);

  useEffect(() => () => pending.current?.abort(), []);

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || !version) return;
    const attempt = recovery?.attempt ?? { versionId: version, key: crypto.randomUUID() };
    const controller = new AbortController();
    pending.current = controller;
    const { signal } = controller;
    setBusy(true);
    setError("");

    function open(id: string) {
      if (!signal.aborted) void navigate(`/rooms/${id}`, { replace: true });
    }

    async function reconcile() {
      try {
        const page = await interviewApi.list({ creationKey: attempt.key, signal });
        const existing = page.items[0];
        if (existing) {
          open(existing.id);
          return "found";
        }
        if (!signal.aborted) {
          setRecovery({ attempt, check: "missing" });
          setError("No interview was found for this attempt. You can retry creation.");
        }
        return "missing";
      } catch {
        if (!signal.aborted) {
          setRecovery({ attempt, check: "unknown" });
          setError(
            "Couldn’t check whether the interview was created. Check again before retrying.",
          );
        }
        return "unknown";
      }
    }

    try {
      if (recovery) {
        const result = await reconcile();
        if (result !== "missing" || recovery.check === "unknown") return;
        setError("");
      }
      const room = await interviewApi.create(
        attempt.versionId,
        owner.csrfToken,
        attempt.key,
        signal,
      );
      open(room.id);
    } catch (failure) {
      if (signal.aborted) return;
      if (
        failure instanceof InterviewRequestError &&
        failure.status < 500 &&
        failure.status !== 408
      ) {
        setRecovery(undefined);
        setError(
          failure.status === 404
            ? "This published version is unavailable. Choose another version."
            : "Couldn’t create the interview. Check your session and try again.",
        );
      } else {
        await reconcile();
      }
    } finally {
      pending.current = null;
      if (!signal.aborted) setBusy(false);
    }
  }

  return (
    <div className="interview-workspace interview-creation">
      <h1>New interview</h1>
      <form onSubmit={(event) => void run(event)}>
        <PublicationPicker onChoose={setVersion} disabled={busy || !!recovery} />
        {error && (
          <p className="field-error interview-error" role="alert">
            {error}
          </p>
        )}
        {busy && <StatusText live>Checking the interview request…</StatusText>}
        <div className="interview-actions">
          <Button variant="primary" type="submit" disabled={!version || busy}>
            {recovery?.check === "unknown"
              ? "Check again"
              : recovery
                ? "Retry creation"
                : "Create interview"}
          </Button>
          <Link to="/interviews">Back to interviews</Link>
        </div>
      </form>
    </div>
  );
}

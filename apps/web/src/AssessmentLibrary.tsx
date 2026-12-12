import type { Assessment, Page } from "@trestel/contracts";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { assessmentApi, assessmentError } from "./assessment-api.ts";
import { Button, Field, StatusText } from "./ui.tsx";

export function SavedTime({ value }: { value?: string | undefined }) {
  if (!value) return <span>Saved</span>;
  return (
    <time dateTime={value}>
      {new Date(value).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })}
    </time>
  );
}

export function AssessmentLibrary() {
  const [page, setPage] = useState<Page<Assessment>>({ items: [] });
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const result = await assessmentApi.list(undefined, signal);
      if (!signal?.aborted) setPage(result);
    } catch (failure) {
      if (!signal?.aborted) setError(assessmentError(failure, "Couldn’t load assessments."));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function more() {
    if (loading || !page.nextCursor) return;
    setLoading(true);
    setError("");
    try {
      const result = await assessmentApi.list(page.nextCursor);
      setPage((previous) => ({
        ...result,
        items: [
          ...previous.items,
          ...result.items.filter((item) => !previous.items.some((loaded) => loaded.id === item.id)),
        ],
      }));
    } catch (failure) {
      setError(assessmentError(failure, "Couldn’t load more assessments."));
    } finally {
      setLoading(false);
    }
  }

  const matches = page.items.filter(({ content }) =>
    content.title.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
  );

  return (
    <div className="assessment-page">
      <div className="assessment-heading">
        <h1>Assessments</h1>
        <Link to="/assessments/new" className="button button--primary">
          New assessment
        </Link>
      </div>
      {page.items.length > 0 && (
        <div className="assessment-search">
          <Field label="Search loaded assessments">
            {(props) => (
              <input
                {...props}
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            )}
          </Field>
        </div>
      )}
      {matches.length > 0 && (
        <ul className="assessment-list" aria-label="Saved assessments">
          {matches.map((assessment) => (
            <li key={assessment.id}>
              <Link to={`/assessments/${assessment.id}`}>{assessment.content.title}</Link>
              <span className="assessment-list-status">Draft</span>
              <span className="muted">
                Last saved <SavedTime value={assessment.updatedAt} />
              </span>
            </li>
          ))}
        </ul>
      )}
      {!loading && !error && matches.length === 0 && (
        <p>
          {page.items.length
            ? "No loaded assessments match your search."
            : "You have no assessments yet."}
        </p>
      )}
      {loading && <StatusText live>Loading assessments…</StatusText>}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      {page.nextCursor && (
        <Button aria-disabled={loading} onClick={() => void more()}>
          {error ? "Retry loading more" : "Load more"}
        </Button>
      )}
      {error && page.items.length === 0 && <Button onClick={() => void load()}>Retry</Button>}
    </div>
  );
}

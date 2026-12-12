import { useState } from "react";
import { ApiStatus } from "../ApiStatus.tsx";
import { AppShell, RoomShell } from "../shells.tsx";
import { Button, Dialog, ErrorBoundary, Field, StatusText, Toast } from "../ui.tsx";
import { longOutput, longProblem, problemTitle, revisionId, sampleCode } from "./fixtures.ts";

function tokenize(line: string) {
  if (line.trimStart().startsWith("//")) return <span className="code-comment">{line}</span>;
  return line
    .split(/(\b(?:function|let|while|const|if|else|return)\b|\b\d+\b)/g)
    .map((part, index) =>
      index % 2 ? (
        // biome-ignore lint/suspicious/noArrayIndexKey: Tokens belong to fixed fixture text.
        <span className={/^\d/.test(part) ? "code-number" : "code-keyword"} key={index}>
          {part}
        </span>
      ) : (
        part
      ),
    );
}

function Problem() {
  return (
    <>
      <div className="pane-heading">
        <h2>Problem</h2>
        <span className="label">JavaScript</span>
      </div>
      <div className="pane-body problem-content">
        <h3>{problemTitle}</h3>
        {longProblem.slice(0, 2).map((text) => (
          <p key={text}>{text}</p>
        ))}
        <h3>Input and output</h3>
        <p>{longProblem[2]}</p>
        <h3>Examples</h3>
        <dl className="examples">
          <dt>Duplicates</dt>
          <dd>
            <code>{'{"values":[1,2,2,4],"target":2}'}</code> → <b>1</b>
          </dd>
          <dt>Missing target</dt>
          <dd>
            <code>{'{"values":[1,3],"target":2}'}</code> → <b>−1</b>
          </dd>
        </dl>
        <h3>Constraints</h3>
        <p>{longProblem[3]}</p>
      </div>
    </>
  );
}

function Code() {
  return (
    <>
      <div className="file-bar">
        <span className="file-type" aria-hidden="true">
          JS
        </span>
        <h2>solution.js</h2>
        <span className="read-only">Revision 8 · read-only</span>
      </div>
      <section
        aria-label="JavaScript code preview"
        className="code-scroll"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: The code scroll region needs a keyboard entry point.
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            const next = document.querySelector<HTMLElement>(
              ".results-pane [role=tab][tabindex='0'], .room-shell > [role=tablist] [tabindex='0']",
            );
            (next ?? document.getElementById("room-workspace"))?.focus();
          }
        }}
      >
        <pre>
          <code>
            {sampleCode.split("\n").map((line, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: The fixed sample is indexed by source line.
              <span className="code-line" key={index}>
                <span className="line-number" aria-hidden="true">
                  {index + 1}
                </span>
                {tokenize(line)}
                {"\n"}
              </span>
            ))}
          </code>
        </pre>
      </section>
    </>
  );
}

function Results({ scenario }: { scenario: string }) {
  return (
    <div className="pane-body results-content">
      <div className="result-meta">
        <span>Run examples</span>
        <span className="label">Revision 7</span>
      </div>
      {scenario === "slow" ? (
        <>
          <StatusText tone="warning">Queued</StatusText>
          <p>Your submission is queued. You can keep editing.</p>
        </>
      ) : (
        <>
          <div className="result-notice">
            <StatusText tone="error">Time limit reached</StatusText>
            <p>
              Execution stopped at the 2-second time limit. Review the submitted revision and check
              whether the search range shrinks on every iteration, including when the input contains
              a long sequence of identical values.
            </p>
          </div>
          <dl className="metrics">
            <div>
              <dt>Queue wait</dt>
              <dd>420 ms</dd>
            </div>
            <div>
              <dt>Runtime</dt>
              <dd>2,000 ms</dd>
            </div>
          </dl>
          <h3>Public examples</h3>
          <div className="case">
            <span>Duplicates</span>
            <StatusText tone="success">Passed</StatusText>
          </div>
          <div className="case">
            <span>Missing target</span>
            <StatusText tone="error">Timed out</StatusText>
          </div>
          <details className="output">
            <summary>Public output · 64 KiB</summary>
            <section
              className="output-text"
              aria-label="Public output"
              // biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard users need access to the bounded scroll area.
              tabIndex={0}
            >
              <pre>{longOutput}</pre>
            </section>
          </details>
          <p className="revision">
            <strong>Revision ID</strong>
            <code>{revisionId}</code>
          </p>
        </>
      )}
    </div>
  );
}

function History() {
  return (
    <div className="pane-body">
      <h2>Run history</h2>
      <div className="case">
        <span>Revision 8 · 14:23</span>
        <StatusText tone="error">Hidden cases failed</StatusText>
      </div>
      <p>3 of 4 hidden cases passed.</p>
      <div className="case">
        <span>Revision 7 · 14:20</span>
        <StatusText tone="error">Timed out</StatusText>
      </div>
    </div>
  );
}

function BrokenPreview({ broken }: { broken: boolean }) {
  if (broken) throw new Error("Local gallery render check");
  return <p className="muted">This panel can recover independently.</p>;
}

export default function Gallery() {
  const [view, setView] = useState<"room" | "workspace">("room");
  const [profile, setProfile] = useState("owner");
  const [scenario, setScenario] = useState("timeout");
  const [dialog, setDialog] = useState(false);
  const [toast, setToast] = useState("");
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState(
    "Ask the candidate to explain why the right boundary moves when the midpoint equals the target.",
  );
  const [touched, setTouched] = useState(false);
  const [broken, setBroken] = useState(false);
  const [feedback, setFeedback] = useState("permission");
  const example = {
    permission: [
      "Permission required",
      "Ask the interviewer for access to this private interview.",
    ],
    expired: ["Invitation expired", "Ask the interviewer for a new link."],
    conflict: ["Review changed", "Reload the latest review before saving your draft."],
    dismissed: ["Hint dismissed", "The interviewer can continue without the suggestion."],
  }[feedback];
  const owner = profile === "owner";
  const switching = (
    <div className="gallery-controls">
      <fieldset className="segmented" aria-label="Gallery view">
        <Button variant="quiet" aria-pressed={view === "room"} onClick={() => setView("room")}>
          Live room
        </Button>
        <Button
          variant="quiet"
          aria-pressed={view === "workspace"}
          onClick={() => setView("workspace")}
        >
          Workspace
        </Button>
      </fieldset>
      {view === "room" && (
        <div className="preview-options">
          <label className="sr-only" htmlFor="profile">
            Preview role
          </label>
          <select id="profile" value={profile} onChange={(event) => setProfile(event.target.value)}>
            <option value="owner">Interviewer view</option>
            <option value="candidate">Candidate view</option>
          </select>
          <label className="sr-only" htmlFor="scenario">
            Preview state
          </label>
          <select
            id="scenario"
            value={scenario}
            onChange={(event) => setScenario(event.target.value)}
          >
            <option value="timeout">Time limit</option>
            <option value="slow">Slow queue</option>
            <option value="reconnect">Disconnected peer</option>
          </select>
        </div>
      )}
    </div>
  );

  return (
    <>
      <AppShell
        room={view === "room"}
        navigation={
          <>
            <span className="gallery-label">Component gallery</span>
            {switching}
          </>
        }
      >
        {view === "room" ? (
          <RoomShell
            session={
              <>
                <div className="session-title">
                  <span className="session-icon" aria-hidden="true">
                    {"{ }"}
                  </span>
                  <div>
                    <h1>{problemTitle}</h1>
                    <p className="muted">Practice interview</p>
                  </div>
                </div>
                <div className="session-state">
                  <span className="participants">
                    <span className="avatar" aria-hidden="true">
                      I
                    </span>
                    <span className="avatar" aria-hidden="true">
                      C
                    </span>
                    <span className="sr-only">Interviewer and candidate</span>
                  </span>
                  <StatusText tone={scenario === "reconnect" ? "warning" : "success"} live>
                    {scenario === "reconnect" ? "Reconnecting" : "Synced"}
                  </StatusText>
                  <span className="timer">
                    19:42<span className="sr-only"> remaining</span>
                  </span>
                  <Button onClick={() => setDialog(true)}>Preview dialog</Button>
                </div>
              </>
            }
            problem={<Problem />}
            code={
              <>
                {scenario === "reconnect" && (
                  <p className="offline-banner" role="status">
                    Reconnecting. Your unsynced edits are in this tab.
                  </p>
                )}
                <Code />
              </>
            }
            results={<Results scenario={scenario} />}
            history={<History />}
            {...(owner && {
              notes: (
                <div className="pane-body">
                  <h2>Interviewer notes</h2>
                  <p className="muted">Private to the interviewer.</p>
                  <Field label="Private note">
                    {(field) => (
                      <textarea
                        {...field}
                        rows={6}
                        value={note}
                        onChange={(event) => setNote(event.target.value)}
                      />
                    )}
                  </Field>
                </div>
              ),
            })}
            commands={<span className="preview-label">Local preview</span>}
          />
        ) : (
          <>
            <div className="workspace-intro">
              <h1>Workspace preview</h1>
              <p className="muted">Form controls, connection feedback and recovery.</p>
            </div>
            <ApiStatus />
            <div className="workspace-grid">
              <section className="surface-card">
                <h2>Interview details</h2>
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    setTouched(true);
                    if (draft.trim()) setToast("Preview complete. Your draft stays in this tab.");
                  }}
                >
                  <Field
                    label="Interview title"
                    hint="Use a short title participants can recognize."
                    {...(touched && !draft.trim() && { error: "Enter an interview title." })}
                  >
                    {(field) => (
                      <input
                        {...field}
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                      />
                    )}
                  </Field>
                  <div className="form-actions">
                    <Button type="submit" variant="primary">
                      Preview feedback
                    </Button>
                    <Button onClick={() => setDialog(true)}>Preview dialog</Button>
                  </div>
                </form>
              </section>
              <section className="surface-card">
                <h2>Access and recovery</h2>
                <Field label="Feedback example">
                  {(field) => (
                    <select
                      {...field}
                      value={feedback}
                      onChange={(event) => setFeedback(event.target.value)}
                    >
                      <option value="permission">Permission required</option>
                      <option value="expired">Expired invitation</option>
                      <option value="conflict">Review conflict</option>
                      <option value="dismissed">Dismissed hint</option>
                    </select>
                  )}
                </Field>
                <StatusText live tone={feedback === "dismissed" ? "neutral" : "error"}>
                  {example?.[0]}
                </StatusText>
                <p>{example?.[1]}</p>
                <ErrorBoundary onRetry={() => setBroken(false)}>
                  <BrokenPreview broken={broken} />
                </ErrorBoundary>
                {!broken && <Button onClick={() => setBroken(true)}>Simulate view error</Button>}
              </section>
            </div>
          </>
        )}
      </AppShell>
      <Dialog title="Preview confirmation" open={dialog} onDismiss={() => setDialog(false)}>
        <p>Close this dialog or press Escape to return to the control that opened it.</p>
      </Dialog>
      <Toast message={toast} onDismiss={() => setToast("")} />
    </>
  );
}

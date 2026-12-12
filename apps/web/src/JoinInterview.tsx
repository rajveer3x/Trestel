import { useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { invitationApi } from "./invitation-api.ts";
import { InterviewRequestError } from "./interview-api.ts";
import { readIdentity, requestSession, useSession } from "./Session.tsx";
import { AppShell } from "./shells.tsx";
import { Button, Field } from "./ui.tsx";

let capturedToken = "";

export function captureInvitationFragment() {
  if (window.location.pathname.replace(/\/$/, "") !== "/join" || !window.location.hash) return;
  const fragment = window.location.hash;
  window.history.replaceState(window.history.state, "", window.location.pathname);
  const value = fragment.length <= 280 && new URLSearchParams(fragment.slice(1)).get("token");
  if (value && /^[A-Za-z0-9_-]{43}$/.test(value) && value.length === 43) capturedToken = value;
}

const unavailable = "This invitation is unavailable. Ask your interviewer for a new link.";

export function JoinInterview() {
  const { session, update } = useSession();
  const navigate = useNavigate();
  const [token, setToken] = useState(() => {
    const value = capturedToken;
    capturedToken = "";
    return value;
  });
  const [alias, setAlias] = useState("");
  const [aiAllowed, setAiAllowed] = useState(false);
  const [fieldError, setFieldError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const input = useRef<HTMLInputElement>(null);

  async function enter(response: Response) {
    const identity = await readIdentity(response);
    if (
      identity.state !== "signed-in" ||
      identity.identity.role !== "candidate" ||
      !identity.identity.roomId
    )
      return false;
    setToken("");
    update(identity);
    void navigate(`/rooms/${identity.identity.roomId}`, { replace: true });
    return true;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || !token) return;
    const displayName = alias.trim().normalize("NFC");
    if (!displayName || /\p{C}/u.test(displayName)) {
      setFieldError("Enter a display name using visible characters.");
      input.current?.focus();
      return;
    }
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await enter(await invitationApi.redeem({ token, alias: displayName, aiAllowed }));
    } catch (failure) {
      if (failure instanceof InterviewRequestError && failure.status === 422) {
        setFieldError("Check your display name and try again.");
        input.current?.focus();
      } else if (failure instanceof InterviewRequestError && failure.status === 429) {
        setError("Too many attempts. Wait a minute and try again.");
      } else {
        // Redemption may have succeeded before the connection dropped.
        const current = await requestSession().catch(() => undefined);
        if (current?.ok && (await enter(current))) return;
        if (failure instanceof InterviewRequestError && [400, 409].includes(failure.status)) {
          setToken("");
          setError(unavailable);
        } else {
          setError("Couldn’t join the interview. Check your connection and try again.");
        }
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const candidateRoom =
    session.state === "signed-in" && session.identity.role === "candidate"
      ? session.identity.roomId
      : undefined;
  return (
    <AppShell>
      <section className="access-card invitation-access">
        <h1>Join interview</h1>
        {session.state === "signed-in" ? (
          <>
            {token && (
              <p>
                Open the invitation in a private browser window to join with a separate session.
              </p>
            )}
            {candidateRoom && <Link to={`/rooms/${candidateRoom}`}>Return to your lobby</Link>}
          </>
        ) : !token ? (
          <p role="alert" className="field-error">
            {error || unavailable}
          </p>
        ) : (
          <form className="access-form" onSubmit={(event) => void submit(event)} noValidate>
            <Field
              label="Display name"
              hint="Use a name or pseudonym your interviewer will recognize."
              {...(fieldError && { error: fieldError })}
            >
              {(props) => (
                <input
                  {...props}
                  ref={input}
                  autoComplete="off"
                  required
                  value={alias}
                  maxLength={64}
                  onChange={(event) => {
                    setAlias(event.target.value);
                    setFieldError("");
                  }}
                />
              )}
            </Field>
            <section className="invitation-disclosure" aria-labelledby="history-heading">
              <h2 id="history-heading">Code history</h2>
              <p>
                Your code edits and run results are recorded for your interviewer to review. Room
                records are kept for seven days by default.
              </p>
            </section>
            <section className="invitation-disclosure" aria-labelledby="join-ai-heading">
              <h2 id="join-ai-heading">Optional AI assistance</h2>
              <p id="join-ai-description">
                If available, AI can use parts of your code and interview activity to suggest
                follow-ups and draft observations. You can change your choice in the lobby.
              </p>
              <label className="invite-choice">
                <input
                  type="checkbox"
                  aria-describedby="join-ai-description"
                  checked={aiAllowed}
                  onChange={(event) => setAiAllowed(event.target.checked)}
                />
                Allow AI assistance
              </label>
            </section>
            {fieldError && (
              <p className="sr-only" role="alert">
                {fieldError}
              </p>
            )}
            {error && (
              <p role="alert" className="field-error">
                {error}
              </p>
            )}
            <Button variant="primary" type="submit" disabled={busy}>
              {busy ? "Joining…" : "Join lobby"}
            </Button>
          </form>
        )}
      </section>
    </AppShell>
  );
}

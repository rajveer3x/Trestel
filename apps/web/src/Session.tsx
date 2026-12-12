import type { Identity } from "@trestel/contracts";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link, Navigate, Outlet, useOutletContext } from "react-router";
import { AppShell } from "./shells.tsx";
import { Button, Field, StatusText } from "./ui.tsx";

const endpoint = "/v1/session";
const notification = "trestel:session-change";

type Session =
  | { state: "loading" | "unavailable" | "signed-out" }
  | { state: "signed-in"; identity: Identity; remainingMs: number };

export async function readIdentity(response: Response): Promise<Session> {
  const identity: Identity = await response.json();
  const date = Date.parse(response.headers.get("Date") ?? "");
  const serverTime = Number.isFinite(date) ? date : Date.now();
  const remainingMs = Math.max(0, Date.parse(identity.expiresAt) - serverTime);
  return { state: "signed-in", identity, remainingMs };
}

export async function requestSession(options: RequestInit = {}) {
  const timeout = AbortSignal.timeout(5000);
  const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
  return fetch(endpoint, { ...options, cache: "no-store", signal });
}

export function SessionLayout() {
  const [session, setSession] = useState<Session>({ state: "loading" });
  const pending = useRef<AbortController | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);

  const refresh = useCallback(async (clear = false) => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    if (clear) setSession({ state: "loading" });
    let current: Session;
    try {
      const response = await requestSession({ signal: controller.signal });
      if (response.ok) current = await readIdentity(response);
      else
        current = {
          state: response.status === 401 ? "signed-out" : "unavailable",
        };
    } catch {
      current = { state: "unavailable" };
    }
    if (!controller.signal.aborted) {
      setSession((previous) =>
        !clear && current.state === "unavailable" && previous.state === "signed-in"
          ? previous
          : current,
      );
    }
  }, []);

  useEffect(() => {
    if ("BroadcastChannel" in window) channel.current = new BroadcastChannel(notification);
    const clearAndRefresh = () => void refresh(true);
    const resume = (event: PageTransitionEvent) => {
      if (event.persisted) clearAndRefresh();
    };
    const refocus = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const storage = (event: StorageEvent) => {
      if (event.key === notification) clearAndRefresh();
    };
    channel.current?.addEventListener("message", clearAndRefresh);
    window.addEventListener("storage", storage);
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", refocus);
    void refresh();

    return () => {
      pending.current?.abort();
      channel.current?.close();
      channel.current = null;
      window.removeEventListener("storage", storage);
      window.removeEventListener("pageshow", resume);
      document.removeEventListener("visibilitychange", refocus);
    };
  }, [refresh]);

  useEffect(() => {
    if (session.state !== "signed-in") return;
    const timer = window.setTimeout(() => void refresh(true), session.remainingMs);
    return () => window.clearTimeout(timer);
  }, [session, refresh]);

  function update(next: Session) {
    pending.current?.abort();
    setSession(next);
    if (channel.current) {
      channel.current.postMessage(null);
    } else {
      try {
        localStorage.setItem(notification, String(Date.now()));
        localStorage.removeItem(notification);
      } catch {
        // Tabs still recover the session when they become visible.
      }
    }
  }

  if (session.state === "loading" || session.state === "unavailable") {
    return (
      <AccessCard>
        <h1>Account access</h1>
        {session.state === "loading" ? (
          <StatusText live>Checking your session…</StatusText>
        ) : (
          <>
            <StatusText tone="error" live>
              Couldn’t check your session.
            </StatusText>
            <Button onClick={() => void refresh(true)}>Retry</Button>
          </>
        )}
      </AccessCard>
    );
  }
  return <Outlet context={{ session, update } satisfies SessionContext} />;
}

type SessionContext = { session: Session; update: (next: Session) => void };

export function useSession() {
  return useOutletContext<SessionContext>();
}

function AccessCard({ children }: { children: React.ReactNode }) {
  return (
    <AppShell>
      <section className="access-card">{children}</section>
    </AppShell>
  );
}

function accountPath(role: Identity["role"]) {
  return role === "operator" ? "/ops" : "/account";
}

export function SignIn() {
  const { session, update } = useSession();
  const [credential, setCredential] = useState("");
  const [error, setError] = useState("");
  const [failedField, setFailedField] = useState(false);
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);

  if (session.state === "signed-in") {
    const current = session.identity;
    return (
      <Navigate
        replace
        to={
          current.role === "candidate" && current.roomId
            ? `/rooms/${current.roomId}`
            : accountPath(current.role)
        }
      />
    );
  }

  function fieldError(message: string) {
    setError(message);
    setFailedField(true);
    field.current?.focus();
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const token = credential.trim();
    if (!token) return fieldError("Enter your sign-in credential.");
    setError("");
    setFailedField(false);
    setBusy(true);
    try {
      const response = await requestSession({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credential: token }),
      });
      if (response.status === 409) {
        setCredential("");
        fieldError("This credential is invalid, expired or already used. Request a new one.");
      } else if (response.status === 429) {
        setError("Too many sign-in attempts. Wait a minute and try again.");
      } else if (response.ok) {
        const identity = await readIdentity(response);
        setCredential("");
        update(identity);
      } else {
        setError("Couldn’t sign in. Check your connection and try again.");
      }
    } catch {
      setError("Couldn’t sign in. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AccessCard>
      <h1>Sign in</h1>
      <form className="access-form" onSubmit={signIn} noValidate>
        <Field
          label="Sign-in credential"
          hint="Paste the one-time credential from your administrator."
          {...(failedField && { error })}
        >
          {(props) => (
            <input
              {...props}
              ref={field}
              type="password"
              value={credential}
              required
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={4096}
              onChange={(event) => {
                setCredential(event.target.value);
                if (failedField) {
                  setFailedField(false);
                  setError("");
                }
              }}
            />
          )}
        </Field>
        {error && (
          <div className={failedField ? "sr-only" : "field-error"} role="alert">
            {error}
          </div>
        )}
        <Button variant="primary" type="submit" aria-disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </Button>
      </form>
    </AccessCard>
  );
}

export function Account({ requiredRole }: { requiredRole: "owner" | "operator" }) {
  const { session, update } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (session.state !== "signed-in") return <Navigate replace to="/sign-in" />;
  const { identity } = session;

  async function signOut() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await requestSession({
        method: "DELETE",
        headers: { "X-CSRF-Token": identity.csrfToken },
      });
      if (response.status === 204 || response.status === 401) update({ state: "signed-out" });
      else setError("Couldn’t sign out. Reload the page and try again.");
    } catch {
      setError("Couldn’t sign out. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AccessCard>
      {identity.role === requiredRole ? (
        <>
          <h1>{requiredRole === "owner" ? "Interviewer account" : "Operator account"}</h1>
          <p className="muted">
            Signed in as <strong>{identity.alias}</strong>
          </p>
          {requiredRole === "owner" && (
            <nav className="account-links" aria-label="Workspace">
              <Link to="/interviews">Interviews</Link>
              <Link to="/assessments">Assessments</Link>
            </nav>
          )}
        </>
      ) : (
        <>
          <h1>Access denied</h1>
          <p>
            This page requires {requiredRole === "owner" ? "an interviewer" : "an operator"}{" "}
            account.
          </p>
          {identity.role !== "candidate" && (
            <Link to={accountPath(identity.role)}>Go to your account</Link>
          )}
        </>
      )}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <Button onClick={() => void signOut()} aria-disabled={busy}>
        {busy ? "Signing out…" : "Sign out"}
      </Button>
    </AccessCard>
  );
}

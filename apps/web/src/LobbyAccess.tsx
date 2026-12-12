import type { Room } from "@trestel/contracts";
import { useEffect, useRef, useState } from "react";
import { invitationApi } from "./invitation-api.ts";
import { Button, Field, StatusText } from "./ui.tsx";

export function InviteControls({
  room,
  csrf,
  refresh,
}: {
  room: Room;
  csrf: string;
  refresh: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [fallback, setFallback] = useState<{ id: string; url: string }>();
  const pending = useRef(false);
  const link = fallback?.id === room.invitation?.id ? fallback?.url : undefined;

  useEffect(() => {
    if (!fallback) return;
    const timeout = window.setTimeout(() => setFallback(undefined), 60_000);
    return () => window.clearTimeout(timeout);
  }, [fallback]);

  async function run(action: "issue" | "revoke") {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setNotice("");
    setError("");
    setFallback(undefined);
    try {
      if (action === "revoke" && room.invitation) {
        await invitationApi.revoke(room.id, room.invitation.id, csrf);
        setNotice("Invitation revoked.");
      } else {
        const invite = await invitationApi.issue(room.id, csrf);
        const url = new URL("/join", location.origin);
        url.hash = new URLSearchParams({ token: invite.token }).toString();
        try {
          await navigator.clipboard.writeText(url.href);
          setNotice(room.invitation ? "Replacement invitation copied." : "Invitation copied.");
        } catch {
          setFallback({ id: invite.id, url: url.href });
        }
      }
    } catch {
      setError("Couldn’t update the invitation. Check the current status and try again.");
    } finally {
      await refresh();
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="interview-participants" aria-labelledby="invitation-heading">
      <div>
        <h2 id="invitation-heading">Candidate invitation</h2>
        <p>
          {room.invitation
            ? "A single-use link is active."
            : "Create a single-use link that expires after 15 minutes."}
        </p>
      </div>
      <div className="interview-actions">
        <Button variant="primary" disabled={busy} onClick={() => void run("issue")}>
          {room.invitation ? "Replace invitation" : "Copy invitation"}
        </Button>
        {room.invitation && (
          <Button disabled={busy} onClick={() => void run("revoke")}>
            Revoke invitation
          </Button>
        )}
      </div>
      {notice && (
        <StatusText live tone="success">
          {notice}
        </StatusText>
      )}
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      {link && (
        <div className="invitation-disclosure">
          <Field
            label="Invitation link"
            hint="Clipboard access is unavailable. Select and copy the link, then hide it."
          >
            {(props) => (
              <input {...props} readOnly value={link} onFocus={(event) => event.target.select()} />
            )}
          </Field>
          <Button onClick={() => setFallback(undefined)}>Hide link</Button>
        </div>
      )}
    </section>
  );
}

export function CandidateConsent({
  room,
  csrf,
  apply,
}: {
  room: Room;
  csrf: string;
  apply: (allowed: boolean) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function change(allowed: boolean) {
    setSaving(true);
    setError("");
    try {
      const result = await invitationApi.consent(room.id, allowed, csrf);
      apply(result.aiAllowed);
    } catch {
      setError("Couldn’t save your AI preference. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="interview-participants" aria-labelledby="room-ai-heading">
      <div>
        <h2 id="room-ai-heading">AI assistance</h2>
        <p id="room-ai-description">The interview can continue with AI assistance off.</p>
      </div>
      <label className="invite-choice">
        <input
          type="checkbox"
          aria-describedby="room-ai-description"
          checked={room.aiAllowed}
          disabled={saving}
          onChange={(event) => void change(event.target.checked)}
        />
        Allow AI assistance
      </label>
      {saving && <StatusText live>Saving your preference…</StatusText>}
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
    </section>
  );
}

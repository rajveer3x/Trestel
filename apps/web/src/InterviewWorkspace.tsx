import { roomStates, type Room, type RoomPage, type RoomState } from "@trestel/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router";
import { ActiveInterview } from "./ActiveInterview.tsx";
import { CandidateConsent, InviteControls } from "./LobbyAccess.tsx";
import { interviewApi, InterviewRequestError, type RoomObservation } from "./interview-api.ts";
import { useSession } from "./Session.tsx";
import { AppShell } from "./shells.tsx";
import { Button, Dialog, Field, StatusText } from "./ui.tsx";

const labels: Record<RoomState, string> = { lobby: "Lobby", live: "Live", ended: "Ended" };

function RoomStatus({ room }: { room: Room }) {
  return (
    <span className="interview-state">
      <StatusText tone={room.state === "live" ? "success" : "neutral"}>
        {labels[room.state]}
      </StatusText>
      {room.state === "ended" && room.reviewStatus && (
        <span className="muted">
          {room.reviewStatus === "final" ? "Review finalized" : "Review draft"}
        </span>
      )}
    </span>
  );
}

function RoomTime({ value }: { value?: string | undefined }) {
  return value ? (
    <time dateTime={value}>
      {new Date(value).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })}
    </time>
  ) : null;
}

function InterviewRows({ state }: { state: RoomState | undefined }) {
  const [page, setPage] = useState<RoomPage>({ items: [] });
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState(false);
  const load = useCallback(
    async (cursor?: string, signal?: AbortSignal) => {
      setLoading(true);
      setFailure(false);
      try {
        const result = await interviewApi.list({
          ...(state && { state }),
          ...(cursor && { cursor }),
          ...(signal && { signal }),
        });
        if (signal?.aborted) return;
        if (cursor) {
          setPage((previous) => ({
            ...result,
            items: [
              ...previous.items,
              ...result.items.filter(
                (room) => !previous.items.some((loaded) => loaded.id === room.id),
              ),
            ],
          }));
        } else setPage(result);
      } catch {
        if (!signal?.aborted) setFailure(true);
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [state],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(undefined, controller.signal);
    return () => controller.abort();
  }, [load]);

  return (
    <>
      {page.items.length > 0 && (
        <ul className="interview-list" aria-label="Saved interviews">
          {page.items.map((room) => (
            <li className="interview-row" key={room.id}>
              <div className="interview-title">
                <Link to={`/rooms/${room.id}`}>{room.title}</Link>
                {room.versionNumber && <span className="muted">Version {room.versionNumber}</span>}
              </div>
              <RoomStatus room={room} />
              <span>{room.durationMin} min</span>
              <span className="muted">
                Created <RoomTime value={room.createdAt} />
              </span>
            </li>
          ))}
        </ul>
      )}
      {!loading && !failure && page.items.length === 0 && (
        <div className="interview-empty">
          <h2>{state ? "No interviews in this status" : "No interviews yet"}</h2>
          {!state && <p>Choose a published assessment to create your first lobby.</p>}
        </div>
      )}
      {loading && <StatusText live>Loading interviews…</StatusText>}
      {failure && (
        <p className="field-error" role="alert">
          Couldn’t load interviews.
        </p>
      )}
      {page.nextCursor && (
        <Button disabled={loading} onClick={() => void load(page.nextCursor)}>
          {failure ? "Retry loading more" : "Load more"}
        </Button>
      )}
      {failure && !page.nextCursor && <Button onClick={() => void load()}>Retry</Button>}
    </>
  );
}

export function InterviewWorkspace() {
  const [search, setSearch] = useSearchParams();
  const state = roomStates.find((value) => value === search.get("state"));
  return (
    <div className="interview-workspace">
      <div className="assessment-heading">
        <h1>Interviews</h1>
        <Link to="/interviews/new" className="button button--primary">
          New interview
        </Link>
      </div>
      <div className="interview-filter">
        <Field label="Interview status">
          {(props) => (
            <select
              {...props}
              value={state ?? ""}
              onChange={(event) => {
                const value = event.target.value;
                setSearch(value ? { state: value } : {});
              }}
            >
              <option value="">All statuses</option>
              {roomStates.map((value) => (
                <option key={value} value={value}>
                  {labels[value]}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <InterviewRows key={state ?? "all"} state={state} />
    </div>
  );
}

function RoomDetails({ roomId, owner, csrf }: { roomId: string; owner: boolean; csrf: string }) {
  const [observation, setObservation] = useState<RoomObservation>();
  const room = observation?.room;
  const [state, setState] = useState<"loading" | "ready" | "unavailable" | "hidden">("loading");
  const [transitioning, setTransitioning] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [actionError, setActionError] = useState("");
  const [focusState, setFocusState] = useState<RoomState>();
  const pending = useRef<AbortController | null>(null);
  const actionRequest = useRef<AbortController | null>(null);

  const reload = useCallback(
    async (showLoading = true) => {
      pending.current?.abort();
      const controller = new AbortController();
      pending.current = controller;
      if (showLoading) setState("loading");
      try {
        const response = await interviewApi.get(roomId, controller.signal);
        if (!controller.signal.aborted) {
          setObservation(response);
          setState("ready");
          return response.room;
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        const inaccessible =
          error instanceof InterviewRequestError && [400, 401, 403, 404].includes(error.status);
        if (inaccessible) setObservation(undefined);
        setState(inaccessible ? "hidden" : "unavailable");
      } finally {
        if (pending.current === controller) pending.current = null;
      }
    },
    [roomId],
  );

  useEffect(() => {
    void reload();
    return () => {
      pending.current?.abort();
      actionRequest.current?.abort();
    };
  }, [reload]);

  const watching = room?.state === "lobby" || room?.state === "live";
  useEffect(() => {
    function refreshVisible() {
      if (document.visibilityState === "visible" && !pending.current && !actionRequest.current) {
        void reload(false);
      }
    }
    const interval = watching ? window.setInterval(refreshVisible, 3000) : undefined;
    document.addEventListener("visibilitychange", refreshVisible);
    window.addEventListener("pageshow", refreshVisible);
    window.addEventListener("focus", refreshVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshVisible);
      window.removeEventListener("pageshow", refreshVisible);
      window.removeEventListener("focus", refreshVisible);
    };
  }, [watching, reload]);

  async function transition(action: "start" | "end") {
    if (actionRequest.current) return;
    pending.current?.abort();
    const controller = new AbortController();
    actionRequest.current = controller;
    setTransitioning(true);
    setConfirmEnd(false);
    setActionError("");
    const target = action === "start" ? "live" : "ended";
    try {
      const response = await interviewApi.transition(roomId, action, csrf, controller.signal);
      if (controller.signal.aborted) return;
      setFocusState(target);
      setObservation(response);
      setState("ready");
    } catch {
      if (controller.signal.aborted) return;
      const recovered = await reload(false);
      if (controller.signal.aborted) return;
      if (recovered?.state === target) setFocusState(target);
      else setActionError(`Couldn’t ${action} the interview. Check the room status and try again.`);
    } finally {
      if (actionRequest.current === controller) actionRequest.current = null;
      if (!controller.signal.aborted) setTransitioning(false);
    }
  }

  const navigation = owner && (
    <nav aria-label="Workspace">
      <Link to="/interviews">Interviews</Link>
    </nav>
  );

  if (!room || !observation)
    return (
      <AppShell navigation={navigation}>
        <div className="interview-workspace">
          <h1>Interview room</h1>
          {state === "loading" ? (
            <StatusText live>Loading room…</StatusText>
          ) : (
            <>
              <p className="field-error" role="alert">
                {state === "hidden"
                  ? "This interview room is unavailable."
                  : "Couldn’t load the interview room."}
              </p>
              {state === "unavailable" && <Button onClick={() => void reload()}>Retry</Button>}
            </>
          )}
        </div>
      </AppShell>
    );

  const feedback =
    actionError || state === "unavailable" ? (
      <p className="field-error room-feedback" role="alert">
        {actionError || "Couldn’t refresh the room status."}
      </p>
    ) : null;
  const consent = !owner && (
    <CandidateConsent
      room={room}
      csrf={csrf}
      apply={(allowed) => {
        setObservation(
          (current) => current && { ...current, room: { ...current.room, aiAllowed: allowed } },
        );
        void reload(false);
      }}
    />
  );

  if (room.state !== "lobby") {
    return (
      <AppShell navigation={navigation} room>
        <ActiveInterview
          room={room}
          clock={observation.clock}
          focusState={focusState}
          consent={consent}
          feedback={feedback}
          actions={
            owner &&
            room.state === "live" && (
              <Button
                aria-disabled={transitioning}
                onClick={() => {
                  if (!transitioning) setConfirmEnd(true);
                }}
              >
                {transitioning ? "Ending…" : "End interview"}
              </Button>
            )
          }
        />
        <Dialog
          title="End the interview?"
          open={confirmEnd && room.state === "live"}
          onDismiss={() => setConfirmEnd(false)}
          dismissLabel="Cancel"
          action={
            <Button variant="primary" onClick={() => void transition("end")}>
              End interview
            </Button>
          }
        >
          <p>Both participants will switch to a read-only view.</p>
        </Dialog>
      </AppShell>
    );
  }

  return (
    <AppShell navigation={navigation}>
      <div className="interview-workspace">
        <div className="interview-room-heading">
          <RoomStatus room={room} />
          <h1>{room.title}</h1>
        </div>
        <dl className="interview-metadata">
          <div>
            <dt>Publication</dt>
            <dd>Version {room.versionNumber}</dd>
          </div>
          <div>
            <dt>Duration</dt>
            <dd>{room.durationMin} minutes</dd>
          </div>
          <div>
            <dt>Language</dt>
            <dd>{room.language === "javascript" ? "JavaScript" : "—"}</dd>
          </div>
        </dl>
        {feedback}
        <section className="interview-participants" aria-labelledby="participant-slots">
          <div>
            <h2 id="participant-slots">Participants</h2>
            <p role="status">
              {owner
                ? room.guestJoined
                  ? "Candidate has joined the lobby."
                  : "Waiting for a candidate to join."
                : "Waiting for the interviewer to start."}
            </p>
          </div>
          <dl>
            <div>
              <dt>Interviewer</dt>
              <dd>
                {room.ownerAlias ?? "Interviewer"}
                {owner && " (you)"}
              </dd>
            </div>
            <div>
              <dt>Candidate</dt>
              <dd>
                {room.guestAlias ?? (room.guestJoined ? "Joined" : "Waiting to join")}
                {!owner && " (you)"}
              </dd>
            </div>
          </dl>
          {owner && room.guestJoined && <p>AI assistance {room.aiAllowed ? "allowed" : "off"}</p>}
          <div className="room-lobby-actions">
            {owner && room.guestJoined && (
              <Button
                variant="primary"
                aria-disabled={transitioning}
                onClick={() => void transition("start")}
              >
                {transitioning ? "Starting…" : "Start interview"}
              </Button>
            )}
            <Button disabled={state === "loading" || transitioning} onClick={() => void reload()}>
              {state === "loading" ? "Refreshing…" : "Refresh status"}
            </Button>
          </div>
        </section>
        {owner && !room.guestJoined && (
          <InviteControls
            room={room}
            csrf={csrf}
            refresh={async () => {
              await reload(false);
            }}
          />
        )}
        {consent}
      </div>
    </AppShell>
  );
}

export function InterviewRoom() {
  const { session } = useSession();
  const { roomId } = useParams();
  if (session.state !== "signed-in") return <Navigate replace to="/sign-in" />;
  if (!roomId) throw new Error("Missing room ID.");
  const owner = session.identity.role === "owner";

  return (
    <RoomDetails
      key={`${session.identity.userId}:${roomId}`}
      roomId={roomId}
      owner={owner}
      csrf={session.identity.csrfToken}
    />
  );
}

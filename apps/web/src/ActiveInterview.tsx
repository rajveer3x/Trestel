import type { Room, RoomProblem } from "@trestel/contracts";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { interviewApi, type RoomClockSample } from "./interview-api.ts";
import { RoomShell } from "./shells.tsx";
import { Button, StatusText } from "./ui.tsx";

function Countdown({ endsAt, clock }: { endsAt: string; clock: RoomClockSample }) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const update = () => setNow(performance.now());
    const interval = window.setInterval(update, 250);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  const remaining = Date.parse(endsAt) - clock.serverTime - Math.max(0, now - clock.receivedAt);
  const seconds = Math.max(0, Math.floor(remaining / 1000));
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return (
    <span
      className="room-countdown"
      role="timer"
      aria-label={`${minutes} minutes ${remainder} seconds remaining`}
    >
      {minutes}:{String(remainder).padStart(2, "0")}
    </span>
  );
}

function ProblemPanel({ problem }: { problem: RoomProblem }) {
  const { limits } = problem;
  return (
    <div className="problem-content">
      <div className="pane-heading">
        <h2>Problem</h2>
      </div>
      <div className="pane-body">
        <p className="room-prompt">{problem.prompt}</p>
        {problem.constraints && (
          <>
            <h3>Constraints</h3>
            <p className="room-prompt">{problem.constraints}</p>
          </>
        )}
        <h3>Examples</h3>
        {problem.examples.map(({ input, expected }, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: Published examples are immutable and ordered.
          <dl className="examples" key={index}>
            <dt>Input</dt>
            <dd>
              <code>{input}</code>
            </dd>
            <dt>Expected output</dt>
            <dd>
              <code>{expected}</code>
            </dd>
          </dl>
        ))}
        <p className="muted">
          {problem.hiddenCount} hidden {problem.hiddenCount === 1 ? "case" : "cases"}
        </p>
        <h3>Execution limits</h3>
        <dl className="examples">
          <dt>Runtime</dt>
          <dd>JavaScript</dd>
          <dt>Wall time</dt>
          <dd>{limits.wallMs} ms</dd>
          <dt>CPU</dt>
          <dd>{limits.cpuCores} cores</dd>
          <dt>Memory</dt>
          <dd>{limits.memoryMiB} MiB</dd>
          <dt>Output</dt>
          <dd>{limits.outputBytes.toLocaleString()} bytes</dd>
        </dl>
      </div>
    </div>
  );
}

export function ActiveInterview({
  room,
  clock,
  focusState,
  actions,
  consent,
  feedback,
}: {
  room: Room;
  clock: RoomClockSample;
  focusState: Room["state"] | undefined;
  actions: ReactNode;
  consent?: ReactNode;
  feedback?: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [attempt, retry] = useState(0);
  const [loaded, setLoaded] = useState<{
    state: Room["state"];
    attempt: number;
    problem?: RoomProblem;
  }>();
  const { id, state } = room;
  const ended = state === "ended";
  useEffect(() => {
    if (focusState === state) heading.current?.focus();
  }, [focusState, state]);
  useEffect(() => {
    const controller = new AbortController();
    void interviewApi.problem(id, controller.signal).then(
      (problem) => {
        if (!controller.signal.aborted) setLoaded({ state, attempt, problem });
      },
      () => {
        if (!controller.signal.aborted) setLoaded({ state, attempt });
      },
    );
    return () => controller.abort();
  }, [id, state, attempt]);
  const current = loaded?.state === state && loaded.attempt === attempt ? loaded : undefined;
  const problem = current?.problem;
  const unavailable = current && !problem;

  return (
    <RoomShell
      initialPane="problem"
      session={
        <>
          <div className="session-title">
            <h1 tabIndex={-1} ref={heading}>
              {room.title}
            </h1>
            <span className="room-publication muted">Version {room.versionNumber}</span>
          </div>
          <div className="session-state">
            <StatusText live tone={ended ? "neutral" : "success"}>
              {ended ? "Ended · Read-only" : "Live"}
            </StatusText>
            {!ended && room.endsAt && <Countdown endsAt={room.endsAt} clock={clock} />}
            {actions}
          </div>
          {feedback}
        </>
      }
      problem={
        <>
          {problem ? (
            <ProblemPanel problem={problem} />
          ) : (
            <div className="pane-body">
              <h2>Problem</h2>
              {unavailable ? (
                <>
                  <p className="field-error" role="alert">
                    Couldn’t load the problem.
                  </p>
                  <Button onClick={() => retry(attempt + 1)}>Retry problem</Button>
                </>
              ) : (
                <StatusText live>Loading problem…</StatusText>
              )}
            </div>
          )}
          {consent && <div className="pane-body room-consent">{consent}</div>}
        </>
      }
      code={
        <>
          <div className="file-bar">
            <h2>{ended ? "Final code" : "Starter code"}</h2>
          </div>
          {problem &&
            (ended && problem.finalSource === undefined ? (
              <p className="code-scroll room-source">Final code is unavailable.</p>
            ) : (
              // biome-ignore lint/a11y/noNoninteractiveTabindex: Source may scroll horizontally and needs keyboard access.
              <pre className="code-scroll room-source" tabIndex={0}>
                <code>{ended ? problem.finalSource : problem.starter}</code>
              </pre>
            ))}
        </>
      }
      results={
        <div className="pane-body">
          <p>No results yet.</p>
        </div>
      }
      history={
        <div className="pane-body">
          <p>{ended ? "Interview ended." : "Interview started."}</p>
        </div>
      }
    />
  );
}

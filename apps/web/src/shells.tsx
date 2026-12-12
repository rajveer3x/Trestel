import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Link } from "react-router";
import { Button, TabPanel, Tabs } from "./ui.tsx";

export function Brand() {
  return (
    <Link to="/" className="brand">
      <span className="brand-mark" aria-hidden="true">
        T
      </span>
      Trestel
    </Link>
  );
}

export function SkipLink({ to }: { to: string }) {
  return (
    <a
      className="skip-link"
      href={`#${to}`}
      onClick={(event) => {
        const target = document.getElementById(to);
        if (!target) return;
        event.preventDefault();
        target.focus();
      }}
    >
      Skip to content
    </a>
  );
}

export function AppShell({
  children,
  navigation,
  room = false,
}: {
  children: ReactNode;
  navigation?: ReactNode;
  room?: boolean;
}) {
  return (
    <div className={room ? "gallery-room" : "app-shell"}>
      <SkipLink to={room ? "room-workspace" : "workspace"} />
      <header className={room ? "gallery-bar" : "app-header"}>
        <Brand />
        {navigation}
      </header>
      {room ? (
        children
      ) : (
        <main className="workspace" id="workspace" tabIndex={-1}>
          {children}
        </main>
      )}
    </div>
  );
}

function subscribeToWidth(notify: () => void) {
  const tablet = matchMedia("(min-width: 1100px)");
  const phone = matchMedia("(min-width: 768px)");
  tablet.addEventListener("change", notify);
  phone.addEventListener("change", notify);
  return () => {
    tablet.removeEventListener("change", notify);
    phone.removeEventListener("change", notify);
  };
}
function layout() {
  if (matchMedia("(min-width: 1100px)").matches) return "wide";
  return matchMedia("(min-width: 768px)").matches ? "tablet" : "phone";
}

const standard = [26, 50, 24] as const;
type Sizes = readonly [number, number, number];
const layoutKey = "trestel:room-layout";

function storedSizes(): Sizes {
  try {
    const values: unknown = JSON.parse(localStorage.getItem(layoutKey) ?? "null");
    if (Array.isArray(values) && values.length === 3 && values.every(Number.isInteger)) {
      const [left, code, right] = values;
      if (left >= 18 && code >= 34 && right >= 18 && left + code + right === 100) {
        return [left, code, right];
      }
    }
  } catch {
    // Storage can be disabled. The current tab still supports resizing.
  }
  return standard;
}

export function SplitPane({
  children,
  sizes,
  onResize,
  enabled,
}: {
  children: readonly [ReactNode, ReactNode, ReactNode];
  sizes: Sizes;
  onResize: (sizes: Sizes) => void;
  enabled: boolean;
}) {
  function change(index: 0 | 2, percent: number, origin: Sizes = sizes) {
    const next = Math.round(Math.max(18, Math.min(percent, origin[1] + origin[index] - 34)));
    const center = origin[1] + origin[index] - next;
    onResize(index === 0 ? [next, center, origin[2]] : [origin[0], center, next]);
  }
  function separator(index: 0 | 2, label: string, controls: string) {
    return (
      <hr
        className="split-handle"
        aria-label={label}
        aria-orientation="vertical"
        aria-controls={controls}
        aria-valuenow={sizes[index]}
        aria-valuemin={18}
        aria-valuemax={sizes[1] + sizes[index] - 34}
        tabIndex={0}
        onKeyDown={(event) => {
          const direction = index === 0 ? 1 : -1;
          const key = event.key;
          if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(key)) return;
          event.preventDefault();
          if (key === "Home") change(index, 18);
          else if (key === "End") change(index, 100);
          else change(index, sizes[index] + (key === "ArrowRight" ? 2 : -2) * direction);
        }}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.preventDefault();
          const separator = event.currentTarget;
          const width = (separator.parentElement?.clientWidth ?? 0) - 16;
          if (width <= 0) return;
          separator.setPointerCapture(event.pointerId);
          separator.focus();
          const initial = event.clientX;
          const move = (pointer: PointerEvent) => {
            if (pointer.pointerId === event.pointerId) {
              const amount = ((pointer.clientX - initial) / width) * 100;
              change(index, sizes[index] + amount * (index === 0 ? 1 : -1), sizes);
            }
          };
          const stop = () => separator.removeEventListener("pointermove", move);
          separator.addEventListener("pointermove", move);
          separator.addEventListener("lostpointercapture", stop, { once: true });
        }}
      />
    );
  }
  return (
    <div
      className="split-pane"
      style={{
        gridTemplateColumns: enabled
          ? `minmax(0, ${sizes[0]}fr) 8px minmax(0, ${sizes[1]}fr) 8px minmax(0, ${sizes[2]}fr)`
          : undefined,
      }}
    >
      {children[0]}
      {enabled && separator(0, "Resize problem pane", "problem-pane")}
      {children[1]}
      {enabled && separator(2, "Resize results pane", "results-pane")}
      {children[2]}
    </div>
  );
}

type Support = "problem" | "results" | "history" | "notes";
type RoomTab = Support | "code";

export function RoomShell({
  session,
  problem,
  code,
  results,
  history,
  notes,
  commands,
  initialPane = "code",
}: {
  session: ReactNode;
  problem: ReactNode;
  code: ReactNode;
  results: ReactNode;
  history: ReactNode;
  notes?: ReactNode;
  commands?: ReactNode;
  initialPane?: "problem" | "code";
}) {
  const mode = useSyncExternalStore(subscribeToWidth, layout, () => "wide");
  const wide = mode === "wide";
  const phone = mode === "phone";
  const [sizes, setSizes] = useState<Sizes>(storedSizes);
  function resize(next: Sizes) {
    setSizes(next);
    try {
      localStorage.setItem(layoutKey, JSON.stringify(next));
    } catch {
      // Keep the current layout if browser storage is unavailable.
    }
  }
  const [support, setSupport] = useState<Support>(initialPane === "problem" ? "problem" : "results");
  const [codeSelected, setCodeSelected] = useState(initialPane === "code");
  const items = [
    ...(!wide ? [{ id: "problem", label: "Problem" } as const] : []),
    { id: "results", label: "Results" },
    { id: "history", label: "History" },
    ...(notes ? [{ id: "notes", label: "Notes" } as const] : []),
  ] satisfies { id: Support; label: string }[];
  const visibleSupport = items.some((item) => item.id === support) ? support : "results";
  const selected: RoomTab = phone && codeSelected ? "code" : visibleSupport;
  const tabs = (
    <Tabs<RoomTab>
      id="room"
      label="Room panes"
      items={phone ? [{ id: "code", label: "Code" }, ...items] : items}
      selected={selected}
      onSelect={(item) => {
        setCodeSelected(item === "code");
        if (item !== "code") setSupport(item);
      }}
    />
  );

  return (
    <main id="room-workspace" className={`room-shell room-shell--${mode}`} tabIndex={-1}>
      <header className="session-bar">{session}</header>
      {!wide && tabs}
      <SplitPane sizes={sizes} onResize={resize} enabled={wide}>
        {[
          <section
            className="room-pane problem-pane"
            aria-label={wide ? "Problem" : undefined}
            tabIndex={wide ? 0 : undefined}
            id="problem-pane"
            key="problem"
            hidden={!wide && selected !== "problem"}
          >
            {wide ? (
              problem
            ) : (
              <TabPanel scope="room" name="problem" selected={selected === "problem"}>
                {problem}
              </TabPanel>
            )}
          </section>,
          <section
            className="room-pane code-pane"
            key="code"
            id={phone ? "room-panel-code" : undefined}
            role={phone ? "tabpanel" : undefined}
            aria-labelledby={phone ? "room-tab-code" : undefined}
            aria-label={phone ? undefined : "Code"}
            hidden={phone && selected !== "code"}
          >
            {code}
          </section>,
          <div
            className="room-pane results-pane"
            id="results-pane"
            key="results"
            hidden={!wide && (selected === "problem" || selected === "code")}
          >
            {wide && tabs}
            <div className="results-scroll">
              <TabPanel scope="room" name="results" selected={selected === "results"}>
                {results}
              </TabPanel>
              <TabPanel scope="room" name="history" selected={selected === "history"}>
                {history}
              </TabPanel>
              {notes && (
                <TabPanel scope="room" name="notes" selected={selected === "notes"}>
                  {notes}
                </TabPanel>
              )}
            </div>
          </div>,
        ]}
      </SplitPane>
      <footer className="command-bar">
        <span>{phone ? "Use a larger screen for coding." : "JavaScript · UTF-8"}</span>
        {commands}
        {wide && (
          <Button variant="quiet" onClick={() => resize(standard)}>
            Reset layout
          </Button>
        )}
      </footer>
    </main>
  );
}

import {
  Component,
  useEffect,
  useId,
  useRef,
  type ComponentPropsWithoutRef,
  type KeyboardEvent,
  type ReactNode,
} from "react";

export function Button({
  variant = "secondary",
  type = "button",
  className = "",
  ...props
}: ComponentPropsWithoutRef<"button"> & { variant?: "primary" | "secondary" | "quiet" }) {
  return <button type={type} className={`button button--${variant} ${className}`} {...props} />;
}

type Tone = "neutral" | "success" | "warning" | "error";

export function StatusText({
  tone = "neutral",
  live = false,
  children,
}: {
  tone?: Tone;
  live?: boolean;
  children: ReactNode;
}) {
  return (
    <span className={`status status--${tone}`} role={live ? "status" : undefined}>
      <span aria-hidden="true" className="status-dot" />
      {children}
    </span>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: (props: {
    id: string;
    "aria-describedby": string | undefined;
    "aria-invalid": true | undefined;
  }) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {hint && (
        <p className="muted" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      {children({
        id,
        "aria-describedby":
          [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined,
        "aria-invalid": error ? true : undefined,
      })}
      {error && (
        <p className="field-error" id={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  );
}

export type TabItem<T extends string> = { id: T; label: string };

export function Tabs<T extends string>({
  id,
  label,
  items,
  selected,
  onSelect,
}: {
  id: string;
  label: string;
  items: readonly TabItem<T>[];
  selected: T;
  onSelect: (id: T) => void;
}) {
  function move(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const end = items.length - 1;
    const next = {
      ArrowLeft: index === 0 ? end : index - 1,
      ArrowRight: index === end ? 0 : index + 1,
      Home: 0,
      End: end,
    }[event.key];
    const item = next === undefined ? undefined : items[next];
    if (!item) return;
    event.preventDefault();
    onSelect(item.id);
    document.getElementById(`${id}-tab-${item.id}`)?.focus();
  }
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {items.map((item, i) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          id={`${id}-tab-${item.id}`}
          aria-controls={`${id}-panel-${item.id}`}
          aria-selected={item.id === selected}
          tabIndex={item.id === selected ? 0 : -1}
          onKeyDown={(event) => move(event, i)}
          onClick={() => onSelect(item.id)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export function TabPanel({
  scope,
  name,
  selected,
  children,
}: {
  scope: string;
  name: string;
  selected: boolean;
  children: ReactNode;
}) {
  return (
    <section
      className="tab-panel"
      id={`${scope}-panel-${name}`}
      role="tabpanel"
      aria-labelledby={`${scope}-tab-${name}`}
      hidden={!selected}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: Tabs move focus into panels whose first element may be text.
      tabIndex={0}
    >
      {children}
    </section>
  );
}

export function Dialog({
  title,
  open,
  onDismiss,
  children,
  dismissLabel = "Close dialog",
  action,
}: {
  title: string;
  open: boolean;
  onDismiss: () => void;
  children: ReactNode;
  dismissLabel?: string;
  action?: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    const node = dialog.current;
    if (!open || !node) return;
    const trigger = document.activeElement;
    node.showModal();
    cancel.current?.focus();
    return () => {
      node.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, [open]);
  return (
    <dialog
      ref={dialog}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
    >
      <h2 id={id}>{title}</h2>
      {children}
      <div className="dialog-actions">
        <button ref={cancel} className="button button--secondary" type="button" onClick={onDismiss}>
          {dismissLabel}
        </button>
        {action}
      </div>
    </dialog>
  );
}

export function Toast({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return (
    <div className={message ? "toast" : undefined}>
      <span className={message ? undefined : "sr-only"} role="status">
        {message}
      </span>
      {message && (
        <Button variant="quiet" onClick={onDismiss}>
          Dismiss
        </Button>
      )}
    </div>
  );
}

export class ErrorBoundary extends Component<
  { children: ReactNode; onRetry?: () => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section className="failure-card">
        <h2 role="alert">This view could not load</h2>
        <Button
          onClick={() => {
            this.props.onRetry?.();
            this.setState({ failed: false });
          }}
        >
          Retry view
        </Button>
      </section>
    );
  }
}

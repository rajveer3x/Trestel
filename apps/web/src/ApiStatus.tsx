import { useEffect, useState } from "react";
import { Button, StatusText } from "./ui.tsx";

type ApiState = "loading" | "available" | "offline" | "permission";
export function ApiStatus() {
  const [state, setState] = useState<ApiState>("loading");
  useEffect(() => {
    if (state !== "loading") return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(3000)]);
    (async () => {
      try {
        const response = await fetch("/health/live", { signal, cache: "no-store" });
        if (controller.signal.aborted) return;
        if (response.status === 401 || response.status === 403) setState("permission");
        else setState(response.ok ? "available" : "offline");
      } catch {
        if (!controller.signal.aborted) setState("offline");
      }
    })();
    return () => controller.abort();
  }, [state]);

  const message = {
    loading: "Checking API connection…",
    available: "API available",
    offline: "API unavailable. Your input stays in this tab.",
    permission: "Permission required to reach the API.",
  }[state];
  return (
    <section className="connection" aria-label="API connection">
      <StatusText
        live
        tone={state === "available" ? "success" : state === "loading" ? "neutral" : "error"}
      >
        {message}
      </StatusText>
      <Button
        variant="quiet"
        onClick={() => setState("loading")}
        aria-disabled={state === "loading"}
      >
        Retry connection
      </Button>
    </section>
  );
}

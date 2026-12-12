import type { Room, RoomPage, RoomProblem, RoomState } from "@trestel/contracts";

export type RoomClockSample = { serverTime: number; receivedAt: number };
export type RoomObservation = { room: Room; clock: RoomClockSample };

export class InterviewRequestError extends Error {
  constructor(readonlyStatus: number) {
    super("Interview request failed.");
    this.status = readonlyStatus;
  }
  readonly status: number;
}

async function fetchRoom(path: string, options: RequestInit) {
  const timeout = AbortSignal.timeout(8000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  const response = await fetch(`/v1/rooms${path}`, { ...options, signal, cache: "no-store" });
  if (!response.ok) throw new InterviewRequestError(response.status);
  return response;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  return (await fetchRoom(path, options)).json();
}

async function observe(path: string, options: RequestInit): Promise<RoomObservation> {
  const response = await fetchRoom(path, options);
  const receivedAt = performance.now();
  const serverTime = Date.parse(response.headers.get("Date") ?? "");
  if (!Number.isFinite(serverTime)) throw new Error("Room clock unavailable.");
  return { room: await response.json(), clock: { serverTime, receivedAt } };
}

export const interviewApi = {
  list({
    state,
    cursor,
    creationKey,
    signal,
  }: {
    state?: RoomState;
    cursor?: string;
    creationKey?: string;
    signal?: AbortSignal;
  } = {}) {
    const query = new URLSearchParams({
      ...(state && { state }),
      ...(cursor && { cursor }),
      ...(creationKey && { creationKey }),
    });
    return request<RoomPage>(`?${query}`, { ...(signal && { signal }) });
  },
  get(id: string, signal: AbortSignal) {
    return observe(`/${encodeURIComponent(id)}`, { signal });
  },
  problem(id: string, signal: AbortSignal) {
    return request<RoomProblem>(`/${encodeURIComponent(id)}/problem`, { signal });
  },
  transition(id: string, action: "start" | "end", csrfToken: string, signal: AbortSignal) {
    return observe(`/${encodeURIComponent(id)}/${action}`, {
      method: "POST",
      headers: { "X-CSRF-Token": csrfToken },
      signal,
    });
  },
  create(versionId: string, csrfToken: string, key: string, signal: AbortSignal) {
    return request<Room>("", {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": csrfToken,
        "Idempotency-Key": key,
      },
      body: JSON.stringify({ versionId }),
    });
  },
};

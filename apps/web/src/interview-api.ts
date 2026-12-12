import type { Room, RoomPage, RoomState } from "@trestel/contracts";

export class InterviewRequestError extends Error {
  constructor(readonlyStatus: number) {
    super("Interview request failed.");
    this.status = readonlyStatus;
  }
  readonly status: number;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const timeout = AbortSignal.timeout(8000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  const response = await fetch(`/v1/rooms${path}`, { ...options, signal, cache: "no-store" });
  if (!response.ok) throw new InterviewRequestError(response.status);
  return response.json();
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
    return request<Room>(`/${encodeURIComponent(id)}`, { signal });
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

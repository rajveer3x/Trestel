import type { Assessment, Content, Page, Version } from "@trestel/contracts";

export class AssessmentRequestError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const messages: Record<number, string> = {
  400: "Check the draft fields and their lengths.",
  401: "Your session expired. Copy your work before signing in again.",
  403: "Your session cannot access this assessment.",
  404: "Assessment not found.",
  409: "A newer draft was saved. Your local edits are still here.",
  413: "The draft exceeds the allowed size.",
  422: "Check the task, JSON cases and rubric anchors.",
};

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const timeout = AbortSignal.timeout(10_000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  const response = await fetch(`/v1/assessments${path}`, { ...options, cache: "no-store", signal });
  if (!response.ok) {
    throw new AssessmentRequestError(
      response.status,
      messages[response.status] ?? "The assessment service is unavailable. Try again.",
    );
  }
  return response.json();
}

function query(cursor?: string) {
  return cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
}

export const assessmentApi = {
  list: (cursor?: string, signal?: AbortSignal) =>
    request<Page<Assessment>>(query(cursor), { ...(signal && { signal }) }),
  get: (id: string, signal?: AbortSignal) =>
    request<Assessment>(`/${encodeURIComponent(id)}`, { ...(signal && { signal }) }),
  versions: (id: string, cursor?: string, signal?: AbortSignal) =>
    request<Page<Version>>(`/${encodeURIComponent(id)}/versions${query(cursor)}`, {
      ...(signal && { signal }),
    }),
  save(content: Content, csrf: string, assessment?: Assessment) {
    return request<Assessment>(assessment ? `/${assessment.id}` : "", {
      method: assessment ? "PUT" : "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
      body: JSON.stringify(assessment ? { editVersion: assessment.editVersion, content } : content),
    });
  },
};

export function assessmentError(error: unknown, fallback: string) {
  return error instanceof AssessmentRequestError ? error.message : fallback;
}

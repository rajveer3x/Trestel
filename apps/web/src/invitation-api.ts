import type { Consent, Invite, Redeem } from "@trestel/contracts";
import { InterviewRequestError } from "./interview-api.ts";

async function invitationRequest(
  path: string,
  method: string,
  body?: Consent | Redeem,
  csrf?: string,
) {
  const response = await fetch(`/v1${path}`, {
    method,
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
    headers: {
      ...(body && { "Content-Type": "application/json" }),
      ...(csrf && { "X-CSRF-Token": csrf }),
    },
    ...(body && { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new InterviewRequestError(response.status);
  return response;
}

export const invitationApi = {
  async issue(roomId: string, csrf: string): Promise<Invite> {
    const response = await invitationRequest(`/rooms/${roomId}/invites`, "POST", undefined, csrf);
    return response.json();
  },
  async revoke(roomId: string, id: string, csrf: string) {
    await invitationRequest(`/rooms/${roomId}/invites/${id}`, "DELETE", undefined, csrf);
  },
  redeem(body: Redeem) {
    return invitationRequest("/invites/redeem", "POST", body);
  },
  async consent(roomId: string, aiAllowed: boolean, csrf: string): Promise<Consent> {
    const response = await invitationRequest(
      `/rooms/${roomId}/consent`,
      "PUT",
      { aiAllowed },
      csrf,
    );
    return response.json();
  },
};

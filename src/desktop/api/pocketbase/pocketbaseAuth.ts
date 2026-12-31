import { invoke } from "@tauri-apps/api/core";
import { fetch as tauriFetch } from "@tauri-apps/plugin-http";

// The editorial collections answer only the owner's signed-in account. The
// desktop backend signs in from `.env` (src-tauri/src/pocketbase_auth.rs); every
// PocketBase request from the webview goes through here to carry that session.
// Without credentials the request goes out anonymous, exactly as before.

let lastAuthError: string | null = null;
let signedIn = false;

async function sessionToken(refresh = false): Promise<string | null> {
  try {
    const token = await invoke<string | null>("pocketbase_token", refresh ? { refresh } : {});
    lastAuthError = null;
    return typeof token === "string" && token ? token : null;
  } catch (error) {
    // Outside Tauri (tests, web) there is no backend: anonymous, silently.
    const message = typeof error === "string" ? error : error instanceof Error ? error.message : "";
    lastAuthError = message && !/__TAURI|invoke|undefined/i.test(message) ? message : null;
    if (lastAuthError) console.error("[PB] desktop sign-in failed:", lastAuthError);
    return null;
  }
}

function withAuth(init: RequestInit | undefined, token: string | null): RequestInit | undefined {
  if (!token) return init;
  return { ...init, headers: { ...(init?.headers as Record<string, string> | undefined), Authorization: token } };
}

/** tauri-http fetch with the owner's PocketBase session, retried once on a stale token. */
export async function pocketBaseFetch(url: string, init?: RequestInit): Promise<Response> {
  const token = await sessionToken();
  signedIn = Boolean(token);
  const response = await tauriFetch(url, withAuth(init, token));
  if (!token || (response.status !== 401 && response.status !== 403)) return response;
  const fresh = await sessionToken(true);
  return fresh && fresh !== token ? tauriFetch(url, withAuth(init, fresh)) : response;
}

/** A readable reason from a failed PocketBase answer: its message plus field errors. */
export function pocketBaseFailure(status: number, body: string): string {
  let reason = `HTTP ${status}`;
  try {
    const data = JSON.parse(body) as { message?: unknown; data?: Record<string, { message?: unknown }> };
    const fields = Object.entries(data.data ?? {})
      .map(([field, error]) => `${field}: ${typeof error?.message === "string" ? error.message : "invalid"}`);
    const message = typeof data.message === "string" ? data.message.trim() : "";
    reason = [message || reason, ...fields].join(" · ");
    if (message) reason += ` (HTTP ${status})`;
  } catch {
    if (body.trim()) reason += `: ${body.trim().slice(0, 200)}`;
  }
  return [400, 401, 403, 404].includes(status) ? reason + signInProblem() : reason;
}

/** Why the last request went out without the owner's session, or "" when it had one. */
export function signInProblem(): string {
  if (lastAuthError) return `. ${lastAuthError}`;
  return signedIn ? "" : ". The desktop is not signed in to PocketBase: add ANTIMONKEY_PB_EMAIL and ANTIMONKEY_PB_PASSWORD to .env";
}

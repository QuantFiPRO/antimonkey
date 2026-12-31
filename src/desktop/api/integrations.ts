import { invoke } from "@tauri-apps/api/core";

/**
 * Which bring-your-own integrations this desktop has, as the native side reads
 * them from `.env` at launch (see `.env.example`). With none, every page runs on
 * the bundled data and the features that need a service are hidden.
 */
export interface DesktopIntegrations {
  /** The user's PocketBase, e.g. `https://pb.example.com/pb`, or null. */
  pocketBaseUrl: string | null;
  influx: boolean;
  twitter: boolean;
}

const NONE: DesktopIntegrations = { pocketBaseUrl: null, influx: false, twitter: false };
let current: DesktopIntegrations = NONE;

/** Read once before the app renders; a failure leaves everything off. */
export async function loadDesktopIntegrations(): Promise<DesktopIntegrations> {
  try {
    const value = await invoke<Partial<DesktopIntegrations>>("desktop_integrations");
    current = {
      pocketBaseUrl: typeof value?.pocketBaseUrl === "string" && value.pocketBaseUrl ? value.pocketBaseUrl : null,
      influx: value?.influx === true,
      twitter: value?.twitter === true,
    };
  } catch (error) {
    console.warn("[integrations] unavailable; running on bundled data:", error);
    current = NONE;
  }
  return current;
}

export const desktopIntegrations = (): DesktopIntegrations => current;

/** Test hook. */
export function setDesktopIntegrations(value: Partial<DesktopIntegrations>): void {
  current = { ...NONE, ...value };
}

export const PB_NOT_CONFIGURED = "PocketBase is not configured. Set ANTIMONKEY_PB_URL in .env to edit.";

export function pocketBaseUrl(): string | null {
  return current.pocketBaseUrl;
}

/** The configured PocketBase, or an error explaining how to configure one. */
export function requirePocketBase(): string {
  if (!current.pocketBaseUrl) throw new Error(PB_NOT_CONFIGURED);
  return current.pocketBaseUrl;
}

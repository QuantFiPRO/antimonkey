/** What the desktop sidebar shows about the last antimonkey.app deploy. */
export interface DeployRecord {
  ran_at: string;
  result: string;
  failed_step?: string;
  version_id?: string;
  commit?: string;
  duration_s?: number;
  source?: string;
}

/** The desktop backend's answer: `enabled` is false unless the local admin flag is on. */
export interface DeployStatusPayload {
  enabled: boolean;
  latest: DeployRecord | null;
  lastOk: DeployRecord | null;
  error: string | null;
}

/** A nightly deploy lands every 24 hours; two hours of grace before it counts as missed. */
export const STALE_AFTER_HOURS = 26;
const HOUR_MS = 3_600_000;

export type DeployTone = "ok" | "failed" | "stale" | "unknown";

export interface DeploySummary {
  tone: DeployTone;
  label: string;
  /** The full details shown on hover, one per line. */
  details: string[];
}

const clock = (date: Date, now: Date) => {
  const time = date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return date.toDateString() === now.toDateString() ? time : `${date.toLocaleDateString("en-US", { weekday: "short" })} ${time}`;
};
const full = (date: Date) => date.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
const when = (record: DeployRecord) => new Date(record.ran_at);
const valid = (record: DeployRecord | null): record is DeployRecord => !!record && !Number.isNaN(when(record).getTime());

function detailLines(record: DeployRecord, lastOk: DeployRecord | null, now: Date): string[] {
  const lines = [`Result: ${record.result}`, `Started: ${full(when(record))}`];
  if (record.failed_step) lines.push(`Failed step: ${record.failed_step}`);
  if (record.version_id) lines.push(`Version: ${record.version_id}`);
  if (record.commit) lines.push(`Commit: ${record.commit}`);
  if (record.duration_s != null) lines.push(`Took: ${Math.floor(record.duration_s / 60)}m ${record.duration_s % 60}s`);
  if (record.source) lines.push(`Source: ${record.source}`);
  if (!valid(lastOk)) lines.push("No successful deploy recorded");
  else if (lastOk.ran_at !== record.ran_at) lines.push(`Last OK: ${full(when(lastOk))} (${Math.floor((now.getTime() - when(lastOk).getTime()) / HOUR_MS)}h ago)`);
  return lines;
}

/** Red when the last run failed or the last OK deploy is older than 26 hours; green otherwise. */
export function summarizeDeploy(payload: DeployStatusPayload, now: Date): DeploySummary {
  const { latest, lastOk } = payload;
  if (payload.error || !valid(latest)) {
    return { tone: "unknown",
      label: payload.error ? "Deploy status unavailable" : "No deploys recorded",
      details: [payload.error ?? "The web_deploys collection has no records yet."] };
  }
  const details = detailLines(latest, lastOk, now);
  const stepSuffix = latest.failed_step ? `: ${latest.failed_step}` : "";
  if (latest.result !== "OK") {
    const label = latest.result === "ROLLED-BACK" ? `Rolled back${stepSuffix}` : `Failed${stepSuffix || ` (${latest.result})`}`;
    return { tone: "failed", label, details };
  }
  const okAge = (now.getTime() - when(latest).getTime()) / HOUR_MS;
  if (okAge > STALE_AFTER_HOURS) {
    return { tone: "stale", label: `Last deploy ${Math.floor(okAge)}h ago`, details };
  }
  return { tone: "ok", label: `Deployed ${clock(when(latest), now)}`, details };
}

import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AmTooltip } from "../../../shared/components/ui";
import { summarizeDeploy, type DeployStatusPayload, type DeploySummary } from "./deployStatusModel";
import "./deploy-status.css";

const REFRESH_MS = 10 * 60_000;
const CLOCK_MS = 60_000;

const DOT: Record<DeploySummary["tone"], string> = {
  ok: "market-dot open", failed: "market-dot closed", stale: "market-dot closed", unknown: "heartbeat-dot",
};

/** The row itself, with no data access, so every state can be rendered in a test. */
export function DeployStatusView({ summary }: { summary: DeploySummary }) {
  const tooltip = <div className="deploy-status-tip">{summary.details.map(line => <div key={line}>{line}</div>)}</div>;
  return <AmTooltip title={tooltip} placement="right">
    <div className="deploy-status" data-tone={summary.tone} role="status" aria-label={`Deploy status: ${summary.label}`}>
      <span className={DOT[summary.tone]} aria-hidden="true" />
      <span className="deploy-status-label">{summary.label}</span>
    </div>
  </AmTooltip>;
}

/** Admin only: renders nothing unless the desktop backend reports the local flag as on. */
export function DeployStatus() {
  const [payload, setPayload] = useState<DeployStatusPayload | null>(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let alive = true;
    const load = () => invoke<DeployStatusPayload>("get_deploy_status")
      .then(next => { if (alive) setPayload(next); })
      .catch(() => { if (alive) setPayload({ enabled: false, latest: null, lastOk: null, error: null }); });
    void load();
    const refresh = setInterval(load, REFRESH_MS);
    const tick = setInterval(() => setNow(new Date()), CLOCK_MS);
    return () => { alive = false; clearInterval(refresh); clearInterval(tick); };
  }, []);
  if (!payload?.enabled) return null;
  return <DeployStatusView summary={summarizeDeploy(payload, now)} />;
}

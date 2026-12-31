import type { JSX } from "react";
import type { ShipmentStatus } from "../../../../../data/deliveries/dlaDeliveries";

const ICON = { width: 10, height: 10, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

export const IconCheck = () => <svg {...ICON} strokeWidth={3}><path d="M5 12l5 5 9-10" /></svg>;
export const IconFlask = () => <svg {...ICON}><path d="M9 3h6M10 3v6l-5 9a2 2 0 002 3h10a2 2 0 002-3l-5-9V3" /></svg>;
export const IconHourglass = () => <svg {...ICON}><path d="M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9s10 4 10 9" /></svg>;
export const IconClock = () => <svg {...ICON}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>;

const STATUS: Record<ShipmentStatus | "pending", { tone: string; icon: () => JSX.Element; label: string }> = {
  accepted: { tone: "done", icon: IconCheck, label: "Accepted" },
  sampled: { tone: "sampled", icon: IconFlask, label: "Sampled" },
  waiting: { tone: "waiting", icon: IconHourglass, label: "Waiting on sampling" },
  pending: { tone: "pending", icon: IconClock, label: "Pending" },
};

/** A status pill; with `count` it shows the icon and the number instead of the word. */
export function StatusPill({ status, count }: { status: keyof typeof STATUS; count?: number }) {
  const { tone, icon: Icon, label } = STATUS[status];
  return (
    <span className={`quote-change-pill dlv-pill dlv-status dlv-status-${tone}`} title={count === undefined ? undefined : `${count} ${label.toLowerCase()}`}>
      <Icon />{count === undefined ? label : count}
    </span>
  );
}

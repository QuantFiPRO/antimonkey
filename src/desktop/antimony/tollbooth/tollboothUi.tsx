import { openUrl } from "@tauri-apps/plugin-opener";
import { useCallback, useRef, useState, type ReactNode } from "react";
import type { FlowStatus } from "./tollboothChain";

export const STATUS_NAME: Record<FlowStatus, string> = { live: "Live", ramping: "Ramping", planned: "Planned" };

/** Width of an element that may mount after data arrives (a callback ref, so a late node is still observed). */
export function useMeasuredWidth<T extends HTMLElement>(): [(node: T | null) => void, number] {
  const [width, setWidth] = useState(0);
  const observerRef = useRef<ResizeObserver | null>(null);
  const ref = useCallback((node: T | null) => {
    observerRef.current?.disconnect();
    observerRef.current = null;
    if (!node) return;
    const update = () => {
      const next = node.getBoundingClientRect().width;
      setWidth((current) => (Math.abs(current - next) < 0.5 ? current : next));
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(node);
    observerRef.current = observer;
  }, []);
  return [ref, width];
}

export function SectionHead({ id, index, title, aside }: { id: string; index: string; title: string; aside?: ReactNode }) {
  return (
    <header className="tb-head" id={id}>
      <h2><span className="tb-head-index">{index}</span>{title}</h2>
      {aside}
    </header>
  );
}

/** Caption over value, the readout grid's one cell. */
export function Stat({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={`tb-stat${className ? ` ${className}` : ""}`}>
      <span className="tb-cap">{label}</span>
      <span className="tb-stat-value">{children}</span>
    </div>
  );
}

/** Line sample used by the legends; matches the schematic's edge strokes. */
export function FlowSwatch({ status }: { status: FlowStatus }) {
  return (
    <svg width="22" height="6" viewBox="0 0 22 6" aria-hidden="true" className={`tb-swatch is-${status}`}>
      <line x1="1" y1="3" x2="21" y2="3" />
    </svg>
  );
}

export function FlowLegend() {
  return (
    <div className="tb-legend">
      {(["live", "ramping", "planned"] as const).map((status) => (
        <span key={status}><FlowSwatch status={status} />{STATUS_NAME[status]}</span>
      ))}
    </div>
  );
}

/** External source, opened in the system browser rather than the webview. */
export function SourceLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="tb-link" href={href} title={href} onClick={(event) => {
      event.preventDefault();
      openUrl(href).catch((error) => console.error("Could not open source link", error));
    }}>{children}</a>
  );
}

export function pct(share: number, digits = 1): string {
  return `${(share * 100).toFixed(digits)}%`;
}

import { useState } from "react";
import { Dropdown } from "antd";
import { AmButton } from "../../../ui";

export const MA_WINDOWS = [20, 50, 200] as const;
export type MAWindow = (typeof MA_WINDOWS)[number];
export type MAKind = "dma" | "sma" | "ema";

const MA_KIND_LABEL: Record<MAKind, string> = {
  dma: "DMA",
  sma: "SMA",
  ema: "EMA",
};

/** Distinct palette per kind so three overlays of the same window stay tellable apart. */
export const MA_COLORS: Record<MAKind, Record<MAWindow, string>> = {
  dma: { 20: "#06b6d4", 50: "#f59e0b", 200: "#ec4899" },
  sma: { 20: "#22c55e", 50: "#eab308", 200: "#a855f7" },
  ema: { 20: "#38bdf8", 50: "#fb923c", 200: "#f43f5e" },
};

export function maOverlayId(kind: MAKind, window: MAWindow): string {
  return `${kind}:${window}`;
}

interface MovingAverageMenuProps {
  /** Every family the one menu covers, each its own labelled group. */
  kinds: MAKind[];
  label: string;
  active: Set<string>;
  onToggle: (id: string) => void;
}

/**
 * One `MA` control covering the DMA, SMA and EMA families. They used to be
 * three adjacent dropdowns, which cost three slots in a header row that ran out
 * of room; folding them into labelled groups inside a single panel frees two.
 */
export function MovingAverageMenu({ kinds, label, active, onToggle }: MovingAverageMenuProps) {
  // Open state is held here only so that picking a window does not dismiss the
  // panel — several overlays are usually turned on in one visit. Dismissal
  // itself (outside click, Escape, focus return) stays antd's.
  const [open, setOpen] = useState(false);

  const activeCount = kinds.reduce(
    (total, kind) => total + MA_WINDOWS.filter((w) => active.has(maOverlayId(kind, w))).length,
    0,
  );

  // The panel keeps its own class so `.ma-menu-panel` / `.ma-menu-item` still
  // own the look; antd supplies the open/close behaviour — outside click,
  // Escape, focus return and arrow-key movement between the items.
  const items = kinds.map((kind) => ({
    key: `group:${kind}`,
    type: "group" as const,
    label: MA_KIND_LABEL[kind],
    children: MA_WINDOWS.map((w) => {
      const id = maOverlayId(kind, w);
      const on = active.has(id);
      const color = MA_COLORS[kind][w];
      return {
        key: id,
        className: `ma-menu-item ${on ? "active" : ""}`,
        label: (
          <>
            <span
              className="ma-menu-swatch"
              style={{ background: on ? color : "transparent", borderColor: color }}
            />
            {w} {MA_KIND_LABEL[kind]}
          </>
        ),
        "aria-checked": on,
        role: "menuitemcheckbox",
      };
    }),
  }));

  return (
    <Dropdown
      trigger={["click"]}
      placement="bottomLeft"
      open={open}
      onOpenChange={(next, info) => {
        if (info.source === "menu") return;
        setOpen(next);
      }}
      classNames={{ root: "ma-menu-panel ma-menu-panel-grouped" }}
      menu={{
        items,
        onClick: ({ key }) => onToggle(key),
      }}
    >
      <AmButton
        className={`am-toggle chart-overlay-btn ma-menu-btn ${activeCount > 0 ? "active" : ""}`}
        aria-label="Moving average overlays"
      >
        {label}
        {activeCount > 0 ? <span className="ma-menu-count">{activeCount}</span> : null}
        <svg className="ma-menu-caret" width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </AmButton>
    </Dropdown>
  );
}

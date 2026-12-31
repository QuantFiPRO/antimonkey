import { createContext, useContext, type ReactNode } from "react";
import { chartPartVisible } from "../../../../utils/chart/display/chartToolbarLayout";

export const ChartHeaderContext = createContext<{
  stage: number; corner: HTMLElement | null; mobile?: boolean; rangeTarget?: HTMLElement | null;
}>({ stage: 0, corner: null });
export const useChartHeader = () => useContext(ChartHeaderContext);

/** Inactive variants retain intrinsic geometry for measurement, but cannot be
 * painted, focused or announced. Controls keep their original handlers. */
export function ChartControlPart({ name, children }: { name: string; children: ReactNode }) {
  const { stage, mobile } = useChartHeader();
  const hidden = !(mobile && name === "download") && !chartPartVisible(name, stage);
  return <span className="chart-control-part" data-chart-size={name} data-hidden={hidden}
    inert={hidden} aria-hidden={hidden || undefined}>{children}</span>;
}

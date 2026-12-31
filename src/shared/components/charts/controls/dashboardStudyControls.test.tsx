import { Children, isValidElement, type ReactNode, type ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { dashboardStudyControls } from "./dashboardStudyControls";
import type { DashboardChartSettings } from "./dashboardChartSettings";
import { cupHandleAvailable } from "@/shared/utils/chart/indicators/patterns/cupHandleAvailability";
import type { TimeRange } from "@/shared/support/model/types";

function elements(node: ReactNode): ReactElement<Record<string, unknown>>[] {
  return Children.toArray(node).flatMap(child => isValidElement<Record<string, unknown>>(child)
    ? [child, ...elements(child.props.children as ReactNode)] : []);
}
const settings = { chartOverlayTypes: new Set(["cup-handle"]), indicators: { rsi: true, bb: true }, intradayRefsAvailable: true } as DashboardChartSettings;
const colors = { volume: "#fff", vwap: "#fff", bb: "#fff", rsi: "#fff" };

describe("C&H range eligibility", () => {
  it.each(["1D", "1W"] as TimeRange[])("omits the control entirely on %s even if selected elsewhere", range => {
    const { studies } = dashboardStudyControls(settings, colors, cupHandleAvailable(range, 1000));
    expect(elements(studies).some(e => String(e.props["aria-label"]).includes("Cup & Handle"))).toBe(false);
  });
  it.each(["1M", "3M", "1Y", "MAX"] as TimeRange[])("offers the control on supported %s history", range => {
    const { studies } = dashboardStudyControls(settings, colors, cupHandleAvailable(range, 48));
    expect(elements(studies).some(e => String(e.props["aria-label"]).includes("Cup & Handle"))).toBe(true);
    expect(cupHandleAvailable(range, 47)).toBe(false);
  });
});

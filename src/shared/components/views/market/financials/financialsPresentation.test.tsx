import { Children, isValidElement, type KeyboardEvent, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { FinancialChangeControl, FinancialPeriodControl, IncomeStatement } from "./Financials";
import { normalizeFinancialHistory } from "../../../../utils/market/financials/financials";
import css from "../../../../styles/market/financials/financials.css?raw";
import baseCss from "../../../../styles/shell/base.css?raw";

const history = normalizeFinancialHistory([
  { fiscal_quarter: "q1_2025", period_date: "2025-03-31", rev: 10, ni: -2 },
  { fiscal_quarter: "q2_2025", period_date: "2025-06-30", rev: 20, ni: 4 },
  { fiscal_quarter: "q1_2026", period_date: "2026-03-31", rev: 15, ni: -3, eps: -0.03 },
  { fiscal_quarter: "q2_2026", period_date: "2026-06-30", rev: 25, ni: 5, eps: 0, source: "edgar_xbrl" },
], [{ quarter: 2, year: 2026, eps_actual: 0, has_eps_actual: true }], "2026-10-12");

type ElementProps = Record<string, unknown> & { children?: ReactNode };
function elements(node: ReactNode): ReactElement<ElementProps>[] {
  return Children.toArray(node).flatMap((child) => isValidElement<ElementProps>(child)
    ? [child, ...elements(child.props.children)] : []);
}

function statement(overrides: Partial<Parameters<typeof IncomeStatement>[0]> = {}) {
  return IncomeStatement({ history, mode: "quarterly", metricKey: "rev", setMetricKey: vi.fn(), changeMode: "off", setChangeMode: vi.fn(), ...overrides });
}

describe("Financials presentation and selection", () => {
  it("puts live provenance next to the statement title in the top header", () => {
    const html = renderToStaticMarkup(statement());
    const head = html.slice(html.indexOf('class="financials-statement-head"'), html.indexOf('class="financials-table-scroll"'));
    expect(head).toContain("Income Statement</h2>");
    expect(head).toContain('class="financials-provenance"');
    expect(head).toContain("SEC EDGAR XBRL via QuantFiPRO · Latest report Q2 &#x27;26 · Jun 30, 2026");
    expect(html.match(/financials-provenance/g)).toHaveLength(1);
    expect(html.slice(html.indexOf("</table>"))).not.toContain("Latest report");
    const annual = renderToStaticMarkup(statement({ mode: "annual" }));
    expect(annual).toContain("Latest report Q2 &#x27;26");
    expect(annual).not.toContain("Latest report 2026 YTD");
  });

  it("preserves negative, corroborated zero, missing and YTD values in both modes", () => {
    const original = structuredClone(history);
    const quarter = renderToStaticMarkup(statement());
    const annual = renderToStaticMarkup(statement({ mode: "annual", changeMode: "delta" }));
    expect(quarter).toContain('class="negative">-$3');
    expect(quarter).toContain("$0.00");
    expect(quarter).toContain('class="missing">—');
    expect(annual).toContain("2026 YTD");
    expect(annual).toContain("$40");
    expect(annual).toContain("+$10");
    expect(history).toEqual(original);
  });

  it("makes the whole row selectable with pointer, Enter and Space while preserving table semantics", () => {
    const select = vi.fn();
    const rows = elements(statement({ setMetricKey: select })).filter((element) => element.type === "tr" && element.props.tabIndex === 0);
    const netIncome = rows.find((row) => String(row.props["aria-label"]).startsWith("Net Income"))!;
    expect(rows[0].props["aria-selected"]).toBe(true);
    expect(netIncome.props["aria-controls"]).toBe("financials-metric-chart");
    expect(elements(netIncome).filter((element) => element.type === "button")).toHaveLength(0);
    (netIncome.props.onClick as () => void)();
    const keyDown = netIncome.props.onKeyDown as (event: KeyboardEvent<HTMLTableRowElement>) => void;
    const preventDefault = vi.fn();
    keyDown({ key: "Enter", preventDefault } as unknown as KeyboardEvent<HTMLTableRowElement>);
    keyDown({ key: " ", preventDefault } as unknown as KeyboardEvent<HTMLTableRowElement>);
    keyDown({ key: "Tab", preventDefault } as unknown as KeyboardEvent<HTMLTableRowElement>);
    expect(select.mock.calls).toEqual([["ni"], ["ni"], ["ni"]]);
    expect(preventDefault).toHaveBeenCalledTimes(2);
  });

  it("selects quarterly/annual without altering the data and disables an unavailable period", () => {
    const setMode = vi.fn();
    const control = FinancialPeriodControl({ history, mode: "quarterly", setMode });
    const buttons = elements(control).filter((element) => element.type === "button");
    expect(buttons[0].props["aria-pressed"]).toBe(true);
    (buttons[1].props.onClick as () => void)();
    expect(setMode).toHaveBeenCalledWith("annual");
    const disabled = renderToStaticMarkup(FinancialPeriodControl({ history: { quarterly: history.quarterly, annual: [] }, mode: "quarterly", setMode }));
    expect(disabled).toMatch(/disabled=""[^>]*>Annual<\/button>/);
  });

  it("keeps YoY mutually exclusive, optional and mapped to matching-period values", () => {
    const change = vi.fn();
    const buttons = elements(FinancialChangeControl({ changeMode: "delta", setChangeMode: change })).filter((element) => element.type === "button");
    (buttons[0].props.onClick as () => void)();
    (buttons[1].props.onClick as () => void)();
    expect(change.mock.calls).toEqual([["off"], ["percent"]]);
    const delta = renderToStaticMarkup(statement({ changeMode: "delta" }));
    const percent = renderToStaticMarkup(statement({ changeMode: "percent" }));
    expect(delta).toContain("+$5");
    expect(percent).toContain("+25.0%");
    expect(percent).toContain("No comparable prior-year value");
  });

  it("keeps the sticky labels, compact rows and local horizontal scroll with tabular values", () => {
    expect(css).toContain("position: sticky; left: 0");
    expect(css).toContain("height: 30px; border-bottom");
    expect(css).toContain("font-variant-numeric: tabular-nums");
    expect(css).toMatch(/\.financials-table-scroll \{[^}]*overflow-x: auto/);
    expect(css).toContain("@container (max-width: 740px)");
    expect(css).toContain("@container (max-width: 480px)");
    expect(css).not.toContain("linear-gradient");
  });

  it("uses a single plot height for the axis, bars, baseline and future separator", () => {
    for (const selector of ["financials-chart-axis", "financials-chart-grid", "financials-chart-bar-button", "financials-chart-column.forward-start::before"]) {
      expect(css).toMatch(new RegExp(`\\.${selector.replaceAll(".", "\\.")} \\{[^}]*height: var\\(--financials-plot-height\\)`));
    }
    expect(css).toMatch(/\.financials-chart-bar\.estimate \{[^}]*border: 1px dashed/);
    expect(css).toMatch(/\.financials-chart-bar\.projected \{[^}]*border: 1px dotted/);
  });

  it("uses only existing theme tokens and locally declared chart tokens", () => {
    const definitions = new Set([...`${baseCss}\n${css}`.matchAll(/(--[\w-]+)\s*:/g)].map((match) => match[1]));
    const references = [...css.matchAll(/var\((--[\w-]+)\)/g)].map((match) => match[1]);
    expect(references.filter((name) => !definitions.has(name))).toEqual([]);
  });
});

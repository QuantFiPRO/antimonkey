import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppSidebar, type SidebarQuote } from "./AppSidebar";
import { PUBLIC_PAGES } from "../../../../../public/shell/publicPages";
import { stylesheetSource } from "../../../../styles/shell/stylesheetSource";
import brandCss from "../../../../styles/shell/layout/brand.css?raw";
import shellCss from "../../../../styles/shell/layout/shell.css?raw";

const sidebarCss = stylesheetSource("sidebar.css");

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const react = createRequire(import.meta.url)("react");
  return { ...react, default: react };
});
vi.mock("../../../ui", () => ({
  AmButton: ({ children, ...props }: React.ComponentProps<"button">) => <button {...props}>{children}</button>,
  AmTooltip: ({ children, title }: { children: React.ReactNode; title?: string }) =>
    <>{title ? <span data-tooltip={title} /> : null}{children}</>,
}));
vi.mock("../../LiveNumber", () => ({ LiveNumber: ({ value }: { value?: number | null }) => <span>{value ?? "Loading value"}</span> }));

const quote: SidebarQuote = { price: 12.34, changePercent: 5.67, open: 11.2, previousClose: 11.3,
  low: 11, high: 12.5, vwap: 12, marketCap: 123_000_000, volume: 1_000_000, avg5D: 500_000, avg30D: 600_000, avg90D: 700_000 };

function render(edition: "desktop" | "web", narrow = false, loading = false, suppliedQuote = quote) {
  vi.stubGlobal("window", { matchMedia: () => ({ matches: narrow }) });
  return renderToStaticMarkup(<AppSidebar activeId="foundry" onNavigate={() => {}} edition={edition}
    items={PUBLIC_PAGES.map(item => ({ ...item, icon: <svg /> }))} quote={loading ? null : suppliedQuote}
    loading={loading} earnings={{ dte: "3 DTE", date: "Oct 28, 2026" }} marketOpen footerLabel="Live 60s" />);
}

afterEach(() => vi.unstubAllGlobals());

describe("shared sidebar compact web presentation", () => {
  it.each(["desktop", "web"] as const)("shows the sourced after-hours price and completed close in %s", edition => {
    const html = render(edition, false, false, { ...quote, price: 2.9098, changePercent: (2.9098 - 2.85) / 2.85 * 100, previousClose: 3.06, regularClose: 2.85 });
    expect(html).toContain('class="price-card-price up"');
    expect(html).toContain("2.9098");
    expect(html).toContain('Close</span><span class="am-kv-value">$2.85</span>');
    const missing = render(edition, false, false, { ...quote, previousClose: 3.06, regularClose: null });
    expect(missing).toContain('Close</span><span class="am-kv-value">N/A</span>');
  });
  it.each(["desktop", "web"] as const)("retains every quote field and route in the %s expanded markup", edition => {
    const html = render(edition);
    expect(html).toContain(`data-edition="${edition}"`);
    expect(html).toContain('class="app-brand-wordmark">ANTI<span>MONKEY</span>');
    expect(html).toContain('class="app-brand-monogram" aria-label="Antimonkey">A<span>M</span>');
    for (const label of ["Open", "Close", "Low", "High", "VWAP", "MCap", "VOL", "AVG 5D", "AVG 30D", "AVG 90D", "3 DTE", "Oct 28, 2026"]) expect(html).toContain(label);
    expect(html.match(/data-volume-stat="average"/g)).toHaveLength(3);
    for (const item of PUBLIC_PAGES) expect(html).toContain(`aria-label="${item.label}"`);
    expect(html.indexOf('class="sidebar-footer"')).toBeGreaterThan(html.indexOf("</nav>"));
    expect(html).toContain('aria-label="Collapse sidebar" aria-expanded="true"');
    expect(html).toContain('aria-current="page"');
  });

  it.each(["desktop", "web"] as const)("puts the dedication heart in the %s footer, closed by default", edition => {
    for (const narrow of [false, true]) {
      const html = render(edition, narrow);
      expect(html.match(/aria-label="Dedication"/g)).toHaveLength(1);
      expect(html.indexOf('aria-label="Dedication"')).toBeGreaterThan(html.indexOf("</nav>"));
      expect(html).not.toContain("DEDICATED TO");
    }
    expect(render(edition)).toContain('data-tooltip="Dedication"');
    expect(render(edition, true)).not.toContain('data-tooltip="Dedication"');
  });

  it.each(["desktop", "web"] as const)("starts narrow %s on the icon rail with a drawer toggle", edition => {
    const html = render(edition, true);
    expect(html).toContain('class="sidebar collapsed"');
    expect(html).not.toContain("data-drawer");
    expect(html).not.toContain("sidebar-scrim");
    expect(html).toContain('aria-label="Expand sidebar" aria-expanded="false"');
    expect(html).not.toContain('class="price-card-stats"');
    for (const item of PUBLIC_PAGES) expect(html).toContain(`aria-label="${item.label}"`);
    expect(html).toContain("Market open · Live 60s");
  });

  it.each(["desktop", "web"] as const)("shows no hover labels on the collapsed %s phone rail", edition => {
    expect(render(edition, true)).not.toContain("data-tooltip");
  });

  it("retains loading and earnings states", () => {
    const html = render("web", false, true);
    expect(html).toContain('aria-label="Loading quote"');
    expect(html).toContain("Loading value");
    expect(html).toContain("Oct 28, 2026");
  });

  it.each(["desktop", "web"] as const)("omits the earnings row instead of showing N/A in %s", edition => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    const html = renderToStaticMarkup(<AppSidebar activeId="foundry" onNavigate={() => {}} edition={edition}
      items={PUBLIC_PAGES.map(item => ({ ...item, icon: <svg /> }))} quote={quote} earnings={null} marketOpen footerLabel={null} />);
    expect(html).not.toContain("earnings-row");
    expect(html).not.toContain("Earnings");
  });

  it("does not add a separate currency symbol to the web spot price", () => {
    expect(render("web")).not.toContain('class="price-card-currency"');
    expect(render("desktop")).not.toContain('class="price-card-currency"');
    expect(render("web", false, true)).not.toContain('class="price-card-currency"');
  });

  it("opens the phone rail as an overlay drawer instead of a narrow pushed rail", () => {
    expect(sidebarCss).not.toContain("156px");
    expect(sidebarCss).not.toContain("[data-mobile-hidden]");
    const [, phone] = sidebarCss.split("@media (max-width: 760px) {");
    expect(phone).toMatch(/\.sidebar\[data-drawer\] \{[^}]*z-index: 30;[^}]*margin-right: calc\(48px - var\(--sidebar-width\)\);/);
    expect(phone).toMatch(/\.sidebar-scrim \{[^}]*position: fixed;[^}]*z-index: 25;/);
    expect(phone).toContain("min-height: 44px");
    expect(brandCss).toMatch(/\.app-brand-monogram\s*\{[^}]*display: none;[^}]*font-family: [^;]+;[^}]*font-weight: 400;[^}]*color: #fff;/);
    const families = [...brandCss.matchAll(/font-family:\s*([^;]+);/g)].map(match => match[1]);
    expect(families[1]).toBe(families[0]);
    expect(brandCss).toContain(".app-brand-monogram span { color: var(--accent-red); }");
    expect(shellCss).toContain("container: app-shell / inline-size");
  });
});

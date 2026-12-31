import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { financialBookSnapshot } from "../../shared/data/financial-book";
import { FinancialBookDetailedData } from "./data/FinancialBookDetailedData";
import { FinancialBookLoadFallback } from "./surfaces/FinancialBookLoadBoundary";

describe("desktop financial book boundary and offline alternative", () => {
  it("exposes exact financial values and original letter before a WebGL context exists", () => {
    const html = renderToStaticMarkup(<FinancialBookDetailedData snapshot={financialBookSnapshot} />);
    expect(html).toContain("$7,925,601");
    expect(html).toContain("January 5, 2026");
    expect(html).toContain("tm261769d1_ex99-1.htm");
    expect(html).toContain("Financial book structured text and source data");
    expect(html).not.toContain("<canvas");
  });
  it("provides usable bundled financial tables after a lazy module failure", () => {
    const html = renderToStaticMarkup(<FinancialBookLoadFallback message="Scene download failed." />);
    expect(html).toContain('role="alert"');
    expect(html).toContain("Scene download failed.");
    expect(html).toContain("$7,925,601");
    expect(html).toContain("tm261769d1_ex99-1.htm");
    expect(html).toContain("<table");
    expect(html).not.toContain("hidden=");
    expect(html).not.toContain("<canvas");
  });
  it("enables the shared public book while retaining the private entry boundary", () => {
    expect(readFileSync("src/public/shell/publicPages.ts", "utf8")).toMatch(/id:\s*"financials"/);
    expect(readFileSync("src/public/markets/market/FinancialsPage.tsx", "utf8")).toContain("FinancialBookPublicPresentation");
    expect(readFileSync("src/public/markets/market/FinancialsPage.tsx", "utf8")).not.toContain("FinancialBookDesktop");
    expect(readFileSync("vite.config.ts", "utf8")).toContain('label: "the private financial book adapter, references or full letter"');
    // The guard's text rules live in one module that the guard and the transcript sync both import.
    expect(readFileSync("scripts/web/bundle/guard/guard-public-bundle.mjs", "utf8")).toContain('import { FORBIDDEN_OUTPUT } from "./public-text-rules.mjs"');
    expect(readFileSync("scripts/web/bundle/guard/public-text-rules.mjs", "utf8")).toContain('label: "private financial book adapter, full letter or supplied artwork"');
  });
  it("keeps one publication implementation and forwards first-frame readiness", () => {
    const desktop = readFileSync("src/financial-book/presentation/surfaces/FinancialBookDesktop.tsx", "utf8");
    const web = readFileSync("src/financial-book/presentation/surfaces/FinancialBookPublicPresentation.tsx", "utf8");
    expect(desktop).toContain("FinancialBookPresentation");
    expect(web).toContain("FinancialBookPresentation");
    expect(desktop).toContain("onReady={onReady}");
    expect(web).toContain("onReady={onReady}");
    expect(desktop).not.toContain("financial-book-alternative");
    expect(readFileSync("src/public/markets/market/FinancialsPage.tsx", "utf8")).toMatch(/!ready && <PageLoader/);
    expect(readFileSync("src/public/markets/market/FinancialsPage.tsx", "utf8")).toContain("<Suspense fallback={null}>");
  });
});

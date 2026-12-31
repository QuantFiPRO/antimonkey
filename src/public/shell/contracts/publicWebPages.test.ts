import { describe, expect, it } from "vitest";
import { PUBLIC_PAGES } from "../publicPages";
import { NAV_ITEMS } from "../../../desktop/shell/navigation/constants";
import ts from "typescript";

/**
 * Every page declared web-enabled in publicPages.ts must render in the public
 * build, and nothing private may be reachable from that build. This walks the
 * public entry's real (value) import graph from source text and pins both.
 */
const SOURCES = import.meta.glob<string>(["/src/**/*.{ts,tsx}", "!/src/**/*.test.{ts,tsx}"], {
  query: "?raw",
  import: "default",
  eager: true,
});

/** Specifiers of imports/re-exports that survive compilation (type-only ones are erased). */
function valueSpecifiers(source: string): string[] {
  const out: string[] = [];
  const file = ts.createSourceFile("graph.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = node.importClause;
      const named = clause?.namedBindings;
      const erased = clause?.isTypeOnly || (!clause?.name && named && ts.isNamedImports(named)
        && named.elements.length > 0 && named.elements.every(specifier => specifier.isTypeOnly));
      if (!erased) out.push(node.moduleSpecifier.text);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      const named = node.exportClause;
      const erased = node.isTypeOnly || (named && ts.isNamedExports(named)
        && named.elements.length > 0 && named.elements.every(specifier => specifier.isTypeOnly));
      if (!erased) out.push(node.moduleSpecifier.text);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword
      && node.arguments[0] && ts.isStringLiteralLike(node.arguments[0])) {
      out.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return out;
}

function resolve(from: string, spec: string): string | null {
  const parts = from.split("/").slice(0, -1);
  for (const segment of spec.split("/")) {
    if (segment === "..") parts.pop();
    else if (segment !== ".") parts.push(segment);
  }
  const base = spec.startsWith("@/") ? `/src/${spec.slice(2)}` : parts.join("/");
  return [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`, base].find((candidate) => candidate in SOURCES) ?? null;
}

function publicGraph(entry = "/src/public/main.tsx") {
  const modules = new Set<string>();
  const externals = new Set<string>();
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (modules.has(file)) continue;
    modules.add(file);
    for (const spec of valueSpecifiers(SOURCES[file])) {
      if (!spec.startsWith(".") && !spec.startsWith("@/")) externals.add(spec);
      else {
        const next = resolve(file, spec);
        if (next) queue.push(next);
      }
    }
  }
  return { modules, externals };
}

const graph = publicGraph();
const has = (pattern: RegExp) => [...graph.modules].filter((file) => pattern.test(file));

describe("every web-enabled page renders in the public build", () => {
  const viewsSource = SOURCES["/src/public/shell/publicPageViews.tsx"];

  it("has a view for each declared page, and for nothing else", () => {
    const keys = [...viewsSource.matchAll(/^\s{2}(\w+): \{ icon:/gm)].map((m) => m[1]);
    expect(keys.sort()).toEqual(PUBLIC_PAGES.map((page) => page.id).sort());
  });

  it("types the view record by page id, so a missing view cannot compile", () => {
    expect(viewsSource).toMatch(/PUBLIC_PAGE_VIEWS:\s*Record<PublicPageId,\s*PublicPageView>/);
  });

  it("shares the sidebar while limiting navigation and views to public routes", () => {
    const app = SOURCES["/src/public/shell/PublicApp.tsx"];
    expect(app).toMatch(/<PublicSidebar activeId=\{activePage\} onNavigate=\{navigate\}/);
    expect(app).toMatch(/!isPublicPage\(page\)/);
    expect(SOURCES["/src/public/shell/PublicSidebar.tsx"]).toMatch(/PUBLIC_PAGES\.map/);
    expect(SOURCES["/src/shared/components/shell/navigation/sidebar/AppSidebar.tsx"]).toMatch(/items\.map/);
    expect(app).toMatch(/PUBLIC_PAGE_VIEWS\[activePage\]/);
  });

  it("puts the real page modules in the public graph", () => {
    for (const module of ["Calendar", "Transcripts", "Projects", "Historical", "Atlas", "Timeline", "AntimonyPage"]) {
      expect(has(new RegExp(`/components/(?:[^/]+/)*${module}\\.tsx$`)), module).toHaveLength(1);
    }
    expect(has(/\/public\/markets\/dashboard\/PublicDashboard\.tsx$/)).toHaveLength(1);
    expect(has(/\/components\/(?:[^/]+\/)*AppSidebar\.tsx$/)).toHaveLength(1);
    expect(SOURCES["/src/desktop/shell/app/App.tsx"]).toMatch(/<AppSidebar/);
  });

  it("gives the shared pages one data source, provided by the lazy app root", () => {
    expect(SOURCES["/src/public/shell/PublicApp.tsx"]).toMatch(/<PageDataProvider value=\{provider\}>/);
    expect(SOURCES["/src/public/shell/PublicApp.tsx"]).toContain("withPublicMarket(data)");
    expect(SOURCES["/src/desktop/shell/app/DesktopApp.tsx"]).toMatch(/<PageDataProvider value=\{desktopPageData\}>/);
    expect(has(/\/pageData\/PageDataContext\.tsx$/)).toHaveLength(1);
  });
});

describe("the public graph stays clear of the desktop and private layers", () => {
  it("walks lazy imports while excluding comments and erased type imports", () => {
    expect(valueSpecifiers(`
      import type { Private } from "./api/type-only";
      import { type Shape } from "./api/shape-only";
      type Stored = import("./api/stored-type").Stored;
      // import("./api/comment")
      const text = 'import("./api/string")';
      const App = lazy(() => import("../PublicApp"));
      const Private = lazy(() => import("./api/private-client"));
    `)).toEqual(["../PublicApp", "./api/private-client"]);
  });

  it("(control) sees those layers when walking the desktop entry", () => {
    const desktop = publicGraph("/src/desktop/main.tsx");
    expect([...desktop.modules].some((file) => file.startsWith("/src/desktop/api/pocketbase/pocketbase"))).toBe(true);
    expect([...desktop.modules].some((file) => /Leadership\.tsx$/.test(file))).toBe(true);
    expect([...desktop.externals].some((spec) => spec.startsWith("@tauri-apps/"))).toBe(true);
    expect(graph.modules.size).toBeGreaterThan(40);
  });

  it("imports no Tauri package", () => {
    expect([...graph.externals].filter((spec) => /^@tauri-apps\//.test(spec))).toEqual([]);
  });

  it("reaches no desktop entry, data client or shell module", () => {
    expect(has(/^\/src\/(?:api|desktop|private)\//)).toEqual([]);
    expect(has(/^\/src\/desktop\/shell\/(?:app\/App|navigation\/constants)\.tsx?$/)).toEqual([]);
    expect(has(/\/components\/(?:[^/]+\/)*Icons\.tsx$/)).toEqual([]);
    expect(has(/\/components\/(?:[^/]+\/)*NavIcons\.tsx$/)).toEqual([]);
    expect(has(/^\/src\/desktop\/shell\/navigation\/navigation\.ts$/)).toEqual([]);
    expect(has(/\/pageData\/.*desktop/i)).toEqual([]);
  });

  it("leaves Leadership, Content, Options Flow and Offtake out entirely", () => {
    expect(has(/\/components\/(?:[^/]+\/)*(?:Leadership|Content|Offtake|OptionsFlow|OptionsTape|Checklist|Twitter)[^/]*\.tsx$/)).toEqual([]);
    expect(has(/\/components\/(?:[^/]+\/)*(?:CalendarDayModal|CalendarModeSwitch|CalendarSurface)\.tsx$/)).toEqual([]);
    expect(has(/\/utils\/features\/editorial\/checklist\/checklist\.ts$/)).toEqual([]);
    expect(has(/\/utils\/features\/calendar\/export\/calendarExport\.ts$/)).toHaveLength(1);
    expect(valueSpecifiers(SOURCES["/src/shared/utils/features/calendar/export/calendarExport.ts"]).filter(spec => /(^|\/)api\//.test(spec))).toEqual([]);
  });

  it("exposes no desktop-only page through the public routing list", () => {
    const publicIds = new Set<string>(PUBLIC_PAGES.map((page) => page.id));
    const desktopOnly = NAV_ITEMS.filter((item) => item.desktopOnly).map((item) => item.id);
    expect(desktopOnly.sort()).toEqual(["board", "deliveries", "offtake", "options-flow", "tollbooth"]);
    for (const id of desktopOnly) expect(publicIds.has(id)).toBe(false);
  });

  it("keeps the web provider on the public data shapes, with no desktop or private imports", () => {
    const provider = "/src/public/data/webPageData.ts";
    const allowed = new Set([
      "/src/shared/support/pageData/contract.ts", "/src/shared/utils/chart/series/chartSeries.ts",
      "/src/shared/utils/market/historical/historical.ts", "/src/public/data/publicData.ts",
    ]);
    const imports = valueSpecifiers(SOURCES[provider]);
    expect(imports.filter((spec) => !allowed.has(resolve(provider, spec) ?? spec))).toEqual([]);
    // publicData.ts holds pure mappers: it may import nothing at runtime.
    expect(valueSpecifiers(SOURCES["/src/public/data/publicData.ts"])).toEqual([]);
    for (const file of ["/src/public/data/webPageData.ts", "/src/public/data/publicData.ts"]) {
      expect(SOURCES[file]).not.toMatch(/@tauri-apps|influxdb|sqlite/i);
    }
  });

  it("renders read-only Notes without importing any desktop note operator modules", () => {
    expect(has(/\/public\/notes\/NotesPage\.tsx$/)).toHaveLength(1);
    expect(SOURCES["/src/public/notes/NotesPage.tsx"]).toContain("/data/public/notes.json");
    expect(has(/\/components\/(?:[^/]+\/)*Content[^/]*\.tsx$/)).toEqual([]);
    expect([...graph.modules].some(file => /public-notes/.test(SOURCES[file]))).toBe(false);
  });

  it("shares the financial publication and authorized photographs without its private adapter or full letter", () => {
    expect(has(/\/public\/markets\/market\/FinancialsPage\.tsx$/)).toHaveLength(1);
    expect(has(/\/financial-book\/presentation\/surfaces\/FinancialBookPresentation\.tsx$/)).toHaveLength(1);
    expect(has(/\/financial-book\/presentation\/surfaces\/FinancialBookPrototype\.tsx$/)).toHaveLength(1);
    expect(has(/\/financial-book\/edition\/media\/publicAssets\.ts$/)).toHaveLength(1);
    expect(has(/\/financial-book\/(?:private\/|presentation\/surfaces\/FinancialBookDesktop\.tsx)/)).toEqual([]);
    expect(has(/\/financial-book\/edition\/media\/photographs\.ts/)).toHaveLength(1);
    expect(has(/\/financial-book\/edition\/media\/publicPhotographs\.ts/)).toHaveLength(1);
    expect([...graph.externals].filter(spec => spec === "virtual:financial-book-assets")).toEqual([]);
    for (const file of has(/\/financial-book\//)) {
      expect(SOURCES[file], file).not.toMatch(/references\/other-facilities|privateShareholderLetterPages|sourcePdfSha256/);
    }
    expect(SOURCES["/src/financial-book/edition/media/publicAssets.ts"]).toContain("financial-book-v7.glb?url");
    expect(SOURCES["/src/financial-book/edition/media/publicAssets.ts"]).toContain("photographForPage");
    expect(SOURCES["/src/financial-book/edition/media/publicAssets.ts"]).not.toMatch(/letterPages:|letterheadDataUri/);
  });

  it("keeps the shared pages off the data layer: they read usePageData()", () => {
    for (const page of ["Calendar", "Transcripts", "Projects", "Historical"]) {
      const path = has(new RegExp(`/components/(?:[^/]+/)*${page}\\.tsx$`))[0];
      const source = SOURCES[path];
      expect(source, page).toMatch(/usePageData\(\)/);
      expect(valueSpecifiers(source).filter((spec) => /(^|\/)api\//.test(spec)), page).toEqual([]);
    }
  });
});

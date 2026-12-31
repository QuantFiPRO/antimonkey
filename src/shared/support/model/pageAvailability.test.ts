import { describe, expect, it } from "vitest";
import { NAV_ITEMS } from "../../../desktop/shell/navigation/constants";
import { PUBLIC_PAGES, isPublicPage, publicPageFromHash } from "../../../public/shell/publicPages";

/**
 * publicPages.ts is the one list of what exists on antimonkey.app. The public
 * build reads it for its nav and routes; the desktop sidebar derives its red
 * "desktop-only" dots from it. Pin the product's shared and desktop-only pages
 * together so a metadata edit cannot silently reclassify either build.
 */
const SOURCES = import.meta.glob<string>(
  ["../../../public/shell/PublicApp.tsx", "../../components/shell/navigation/sidebar/AppSidebar.tsx", "../../../../vite.config.ts", "../../../../scripts/web/bundle/guard/guard-public-bundle.mjs", "../../../../scripts/web/bundle/guard/public-text-rules.mjs"],
  { query: "?raw", import: "default", eager: true },
);
const source = (path: string) => SOURCES[path];

const desktopOnlyIds = () => NAV_ITEMS.filter((item) => item.desktopOnly).map((item) => item.id);

describe("desktop-only navigation", () => {
  it("derives the flag from the public page list, for every sidebar page", () => {
    for (const item of NAV_ITEMS) {
      expect({ id: item.id, desktopOnly: item.desktopOnly }).toEqual({ id: item.id, desktopOnly: !isPublicPage(item.id) });
    }
  });

  it("offers every public page in the desktop sidebar too, undotted", () => {
    for (const page of PUBLIC_PAGES) {
      const item = NAV_ITEMS.find((candidate) => candidate.id === page.id);
      expect(item, `${page.id} must be a desktop nav page`).toBeDefined();
      expect(item?.desktopOnly).toBe(false);
    }
  });

  it("exposes exactly the eleven shared pages", () => {
    expect(PUBLIC_PAGES.map((page) => page.id)).toEqual([
      "dashboard", "calendar", "transcripts", "projects", "historical", "financials", "antimony", "atlas", "foundry", "timeline", "notes",
    ]);
  });

  it("dots only the desktop-only pages", () => {
    expect(desktopOnlyIds()).toEqual([
      "board",
      "deliveries",
      "offtake",
      "tollbooth",
      "options-flow",
    ]);
    expect(NAV_ITEMS.find((item) => item.id === "board")?.label).toBe("Leadership");
  });

  it("renders the dot from the derived flag alone", () => {
    expect(source("../../components/shell/navigation/sidebar/AppSidebar.tsx")).toMatch(/item\.desktopOnly\s*&&\s*<span className="nav-desktop-dot"/);
  });
});

describe("public routing", () => {
  it("cannot reach any desktop-only page by hash", () => {
    for (const id of ["board", "leadership", "content", "options-flow", "offtake", "tollbooth", "deliveries"]) {
      expect(isPublicPage(id)).toBe(false);
    }
    for (const hash of ["#board", "#leadership", "#Leadership", "#content", "#Content", "#options-flow", "#offtake", "#tollbooth", "#deliveries"]) {
      expect(publicPageFromHash(hash)).toBe("dashboard");
    }
  });

  it("still resolves the public pages, whatever the case", () => {
    for (const page of PUBLIC_PAGES) {
      expect(publicPageFromHash(`#${page.id}`)).toBe(page.id);
      expect(publicPageFromHash(`#${page.id.toUpperCase()}`)).toBe(page.id);
    }
    expect(publicPageFromHash("")).toBe("dashboard");
    expect(publicPageFromHash("#unknown")).toBe("dashboard");
  });

  it("does not import the desktop shell or page implementation into the public app", () => {
    const publicApp = source("../../../public/shell/PublicApp.tsx");
    expect(publicApp).not.toMatch(/Leadership|leadership/);
    expect(publicApp).not.toMatch(/from\s+["']\.\.\/(?:constants|App)["']/);
  });

  it("is refused by both public-build gates", () => {
    expect(source("../../../../vite.config.ts")).toMatch(/desktop-only Leadership page[\s\S]*Leadership\[\^\/\]\*\\\.tsx[\s\S]*leadership\(\?:-\[\^\/\]\+\)\?\\\.css/);
    // The guard's text rules live in one module that the guard and the transcript sync both import.
    expect(source("../../../../scripts/web/bundle/guard/guard-public-bundle.mjs")).toMatch(/import \{ FORBIDDEN_OUTPUT \} from "\.\/public-text-rules\.mjs"/);
    expect(source("../../../../scripts/web/bundle/guard/public-text-rules.mjs")).toMatch(/label: "Leadership page"/);
  });
});

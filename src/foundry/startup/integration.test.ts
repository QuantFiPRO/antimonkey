import { posix } from "node:path";
import { describe, expect, it } from "vitest";
import { NAV_ITEMS } from "../../desktop/shell/navigation/navigation";
import { PUBLIC_PAGES, publicPageFromHash } from "../../public/shell/publicPages";
const sources = import.meta.glob<string>(["../**/*.tsx", "../**/*.ts", "../../shared/components/views/editorial/foundry/Foundry.tsx", "../../public/shell/publicPageViews.tsx", "../../shared/data/foundryLedger.ts"], { query: "?raw", import: "default", eager: true });

/** Runtime (non-type, non-lazy) relative imports of a module in this folder. */
function staticImports(path: string): string[] {
  const source = sources[path] ?? "";
  return [...source.matchAll(/^import\s+(?!type\b)[^;]*?from\s+["'](\.\.?\/[^"']+)["']/gm)].map(match => match[1])
    .map(specifier => posix.normalize(posix.join(posix.dirname(path), specifier)))
    .map(specifier => [`${specifier}.ts`, `${specifier}.tsx`].find(candidate => candidate in sources) ?? specifier);
}
function closure(entry: string) {
  const seen = new Set<string>(), queue = [entry];
  while (queue.length) {
    const next = queue.pop()!;
    if (seen.has(next)) continue;
    seen.add(next);
    queue.push(...staticImports(next));
  }
  return seen;
}
describe("shared Foundry integration", () => {
  it("joins the real navigation contracts between Antimony and Timeline with no private indicator", () => {
    for (const pages of [NAV_ITEMS, PUBLIC_PAGES]) {
      const index = pages.findIndex(page => page.id === "foundry");
      expect(pages[index - 1].id).toBe("atlas"); expect(pages[index + 1].id).toBe("timeline");
    }
    expect(NAV_ITEMS.find(page => page.id === "foundry")?.desktopOnly).toBe(false);
    expect(publicPageFromHash("#FOUNDRY")).toBe("foundry");
    expect(sources["../../public/shell/publicPageViews.tsx"]).toContain("view: <Foundry />");
  });
  it("loads both the page and heavy renderer lazily", () => {
    expect(sources["../../shared/components/views/editorial/foundry/Foundry.tsx"]).toContain('lazy(() => measureStartupAsync("experience-module", () => import("../../../../../foundry/ui/screens/FoundryExperience")))');
    expect(sources["../ui/screens/FoundryExperience.tsx"]).toContain('lazy(() => measureStartupAsync("scene-module", () => import("./FoundryScene")))');
    expect(sources["../ui/screens/FoundryExperience.tsx"]).not.toMatch(/from ["'](?:three|@react-three)/);
  });
  it("keeps three.js out of everything the page imports before the scene chunk", () => {
    const eager = closure("../ui/screens/FoundryExperience.tsx");
    expect(eager.has("../operations/playback/routes/routes.ts") && eager.has("../ui/controls/FoundryDock.tsx")).toBe(true);
    for (const scene of ["../ui/screens/FoundryScene.tsx", "../blender/scene/BlenderFoundryScene.tsx", "../procedural/scene/ProceduralFoundryScene.tsx", "../blender/assets/loader/blenderAssets.ts", "../procedural/scene/render/sceneKit.tsx", "../procedural/scene/motion/sceneMotion.tsx", "../procedural/terrain/surface/sceneTerrain.tsx"]) expect(eager.has(scene), scene).toBe(false);
    const leaks = [...eager].filter(path => /from ["'](?:three|@react-three)/.test(sources[path] ?? ""));
    expect(leaks).toEqual([]);
  });
  it("has a public-safe ledger and no live requests during playback", () => {
    const production = Object.entries(sources).filter(([path]) => !path.includes(".test."));
    expect(production.filter(([, source]) => /from ["'][^"']*(?:\/api\/|@tauri-apps|\/desktop\/|pocketbase|influx)/i.test(source)).map(([path]) => path)).toEqual([]);
    // Static GLB transport is startup-only. Playback and domain modules still
    // cannot open live data connections in either application.
    const transports = new Set(["../blender/assets/loader/blenderAssets.ts", "../blender/assets/loader/blenderAssets.worker.ts"]);
    expect(production.filter(([path, source]) => /\bfetch\s*\(/.test(source) && !transports.has(path)).map(([path]) => path)).toEqual([]);
    expect(production.filter(([, source]) => /<video\b|setInterval\s*\(|XMLHttpRequest|WebSocket/.test(source)).map(([path]) => path)).toEqual([]);
    expect(sources["../blender/assets/loader/blenderAssets.ts"]).toContain('../../../assets/thompson-falls-v13.glb?url');
    expect(sources["../ui/controls/usePlayback.ts"]).toContain('document.addEventListener("visibilitychange"');
    expect(sources["../ui/controls/usePlayback.ts"]).toContain("IntersectionObserver");
  });
  it("drives every animation from the one playback clock", () => {
    const production = Object.entries(sources).filter(([path]) => !path.includes(".test.") && path.startsWith("../"));
    // No module keeps its own simulation time; the only clock class is FoundryClock.
    expect(production.filter(([, source]) => /class\s+\w*Clock\b/.test(source)).map(([path]) => path)).toEqual(["../operations/playback/clock/playback.ts"]);
    // Startup diagnostics measure elapsed wall time but never drive animation.
    // Keep this exception confined to the reporting module, outside simulation.
    expect(production.filter(([, source]) => /performance\.now\(\)|Date\.now\(\)/.test(source)).map(([path]) => path)).toEqual(["../blender/assets/diagnostics/blenderDiagnostics.ts"]);
    expect(sources["../blender/assets/diagnostics/blenderDiagnostics.ts"]).not.toMatch(/requestAnimationFrame|useFrame|FoundryClock|from ["'][^"']*\/(?:construction|playback|engine)/);
    for (const path of ["../procedural/scene/motion/sceneMotion.tsx", "../ui/controls/navigation/FoundrySchematic.tsx"]) expect(sources[path]).toContain("clock.at");
  });
});

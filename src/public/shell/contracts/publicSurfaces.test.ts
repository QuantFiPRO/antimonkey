import { describe, expect, it } from "vitest";

/**
 * Atlas and Timeline are candidates for the public web build, so every module
 * they are made of must render in a plain browser: no Tauri API, none of the
 * app's private data layer (PocketBase, Influx, local files), no path on this
 * machine. This reads their sources as text and fails on any of those — a new
 * import that would tie them to the desktop app has to be a deliberate edit.
 */
const SURFACE_FILES = import.meta.glob<string>(
  [
    "../../../shared/components/views/atlas/Atlas.tsx",
    "../../../shared/components/views/atlas/map/AtlasMap.tsx",
    "../../../shared/components/views/atlas/inspector/AtlasInspector.tsx",
    "../../../shared/components/views/atlas/inspector/AtlasGlyph.tsx",
    "../../../shared/components/views/atlas/inspector/AtlasGuideModal.tsx",
    "../../../shared/components/views/atlas/view/AtlasView.tsx",
    "../../../shared/components/views/editorial/research/timeline/Timeline.tsx",
    "../../../shared/components/shell/navigation/branding/UsacLockup.tsx",
    "../../../shared/data/atlas/atlas.ts",
    "../../../shared/data/editorial/timeline/timelineEvents.ts",
    "../../../shared/utils/features/atlas/geo/atlasGeo.ts",
    "../../../shared/utils/features/atlas/geo/atlasBasemap.ts",
    "../../../shared/utils/features/editorial/timeline/layout/timelineLayout.ts",
    "../../../shared/support/model/brand.ts",
  ],
  { query: "?raw", import: "default", eager: true },
);

const imports = (source: string) =>
  [...source.matchAll(/(?:^|\n)\s*import\s[^;]*?from\s+["']([^"']+)["']/g)].map((m) => m[1]);

describe("public-web surfaces", () => {
  it("found every module it guards", () => {
    expect(Object.keys(SURFACE_FILES)).toHaveLength(14);
  });

  it("import nothing from Tauri or the private data layer", () => {
    const offending = Object.entries(SURFACE_FILES).flatMap(([file, source]) =>
      imports(source)
        .filter((spec) => /^@tauri-apps\//.test(spec) || /(^|\/)api\//.test(spec) || /pocketbase|influx/i.test(spec))
        .map((spec) => `${file} → ${spec}`),
    );
    expect(offending).toEqual([]);
  });

  it("reach only each other, the shared UI and bundled packages", () => {
    // lucide-react: bundled icon components, no runtime data or platform API.
    const allowed = /^(\.{1,2}\/|react$|d3-geo$|topojson-client$|topojson-specification$|world-atlas\/|us-atlas\/|lucide-react$)/;
    const unexpected = Object.entries(SURFACE_FILES).flatMap(([file, source]) =>
      imports(source)
        .filter((spec) => !allowed.test(spec))
        .map((spec) => `${file} → ${spec}`),
    );
    expect(unexpected).toEqual([]);
  });

  it("hold no path on this machine", () => {
    const offending = Object.entries(SURFACE_FILES).filter(([, source]) =>
      /[A-Za-z]:[\\/](?:Users|projects)|\\Desktop\\|\/Desktop\/|file:\/\//.test(source),
    );
    expect(offending.map(([file]) => file)).toEqual([]);
  });
});

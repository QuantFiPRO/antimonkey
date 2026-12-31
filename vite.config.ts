/// <reference types="vitest/config" />
import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";
import { PUBLIC_DATA_DIR, loadPublicData } from "./scripts/web/data/export-public-data.mjs";
import { publicMarketPlugin } from "./scripts/web/feeds/market/public-market.mjs";
import { notesFeedPlugin } from "./scripts/web/feeds/notes-feed.mjs";
import { calendarFeedPlugin } from "./scripts/web/feeds/calendar/calendar-feed.mjs";
import { financialBookRuntimeAssetsPlugin } from "./scripts/financial-book/assets/runtime-assets.mjs";
import { foundryMilestonePhotosPlugin } from "./scripts/research/foundry/photos/runtime/foundry-milestone-photos.mjs";
import { bundleAnalysisPlugin } from "./scripts/web/bundle/bundle-analysis.mjs";
import { edgeHeadersPlugin } from "./scripts/web/bundle/edge-headers.mjs";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const host = process.env.TAURI_DEV_HOST;
const includeLocalBookArtwork = process.env.FINANCIAL_BOOK_LOCAL_ARTWORK !== "0";
const bundleAnalysisReport = process.env.ANTIMONKEY_BUNDLE_REPORT;
const PUBLIC_SOURCE_DENYLIST: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  { label: "the full desktop App", pattern: /\/src\/desktop\/shell\/app\/App\.tsx$/i },
  { label: "a desktop entry or adapter", pattern: /\/src\/(?:desktop|private|api)\//i },
  { label: "desktop shell configuration", pattern: /\/src\/(?:desktop\/shell\/navigation\/(?:constants|navigation)\.ts|shared\/components\/(?:[^/]+\/)*(?:Icons|NavIcons)\.tsx|shared\/styles\/(?:[^/]+\/)*layout\.css)$/i },
  { label: "Content admin", pattern: /\/src\/(?:shared\/components\/(?:[^/]+\/)*(?:Content[^/]*\.tsx|useContentPage\.tsx|useSpotlightEditor\.ts)|shared\/utils\/(?:[^/]+\/)*markdownSelection\.ts)$/i },
  { label: "Checklist functionality", pattern: /\/src\/(?:shared\/components\/(?:[^/]+\/)*(?:Checklist[^/]*\.tsx|checklistRecurrenceLabel\.ts)|shared\/styles\/(?:[^/]+\/)*checklist(?:-[^/]+)?\.css|shared\/utils\/(?:[^/]+\/)*checklist\.ts)$/i },
  { label: "the desktop-only Leadership page", pattern: /\/src\/(?:shared\/components\/(?:[^/]+\/)*(?:Leadership[^/]*\.tsx|useLeadershipDirectory\.ts)|shared\/styles\/(?:[^/]+\/)*leadership(?:-[^/]+)?\.css)$/i },
  { label: "desktop-only commercial pages", pattern: /\/src\/(?:shared\/components\/(?:[^/]+\/)*(?:Offtake|OptionsFlow|OptionsTape)[^/]*\.tsx|shared\/styles\/(?:[^/]+\/)*(?:offtake|options-flow)(?:-[^/]+)?\.css)$/i },
  { label: "the private financial book adapter, references or full letter", pattern: /\/src\/(?:financial-book\/(?:private\/|presentation\/surfaces\/FinancialBookDesktop\.tsx)|shared\/components\/(?:[^/]+\/)*Financials(?:Table)?\.tsx|shared\/styles\/(?:[^/]+\/)*financials\.css)/i },
  { label: "private financial book reference files", pattern: /\/references\/financial-book\/|\/references\/other-facilities\/|\/references\/analysts\//i },
  { label: "the private financial book artwork module", pattern: /virtual:financial-book-assets|\/scripts\/financial-book\/assets\/(?:runtime-assets|photos\/private-artwork)\.mjs/i },
  { label: "private Foundry reference files or milestone photographs", pattern: /\/references\/thompson-falls\/|\/scripts\/research\/foundry\/photos\/manifest\/foundry-milestone-photo-paths\.mjs/i },
];

const PUBLIC_SOURCE_SECRETS: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  { label: "a Tauri import", pattern: /@tauri-apps\// },
  { label: "the Influx token variable", pattern: /VITE_INFLUX_TOKEN/ },
  { label: "a private Tailscale host", pattern: /[a-z0-9-]+\.[a-z0-9-]+\.ts\.net/i },
  { label: "a private financial book asset or supplied full letter", pattern: /virtual:financial-book-assets|references\/other-facilities\/|references\/analysts\/|references\/Letter-to-Shareholders|privateShareholderLetter(?:Pages|Blocks|Source)|sourcePdfSha256|analystCoverageCovers/i },
  // Path-shaped: Foundry source may cite its Blender working files (references/thompson-falls/blender-v15/...), never a photograph.
  { label: "a private Foundry milestone photograph", pattern: /references\/thompson-falls\/(?:milestone-photos\/|[^/\s"'`]+\.(?:jfif|jpe?g|png|webp|heic)\b)|foundry-milestone-photo-paths/i },
  { label: "a local filesystem or database path", pattern: /(?:^|[\s"'(])(?:[A-Za-z]:[\\/]|\/(?:home|Users|var\/lib)\/)|file:\/\/|\.(?:sqlite3?|db)\b|\bAppData\b|\bAPP(?:DATA|CACHE)\b/i },
];

const toPosix = (path: string) => path.split("?", 1)[0].replace(/\\/g, "/");
const REPO_ROOT = toPosix(realpathSync(fileURLToPath(new URL(".", import.meta.url)))).replace(/\/$/, "");

/** Repo-relative (`/src/...`), so a checkout kept inside a folder named `src` is not read as project source. */
const normaliseModuleId = (id: string) => {
  const path = toPosix(id);
  return path.startsWith(`${REPO_ROOT}/`) ? path.slice(REPO_ROOT.length) : path;
};

/** One library per chunk. Each group pairs a chunk name with the module ids it owns. */
const LIBRARY_CHUNKS: ReadonlyArray<[name: string, pattern: RegExp]> = [
  ["three-core", /\/three\/build\/three\.core\.js$/],
  ["three-renderer", /\/three\/build\/three\.module\.js$/],
  // Language packs remain dynamic imports; grouping them here would make
  // the editor eagerly download every supported language on its first use.
  ["editor-codemirror", /\/node_modules\/(?:@codemirror\/(?:view|state|language|commands|autocomplete|lint|search)|@lezer\/(?:common|highlight|lr)|@marijn\/find-cluster-break|style-mod|w3c-keyname|crelt)\//],
  ["editor-lexical", /\/node_modules\/(?:lexical|@lexical)\//],
];

/**
 * Split along dependency direction, without pulling unrelated dependencies in:
 * a group captures only its own modules, so React and other shared code stay
 * out of the editor and three.js chunks and the entry never loads them eagerly.
 */
const libraryChunks = {
  codeSplitting: {
    includeDependenciesRecursively: false,
    groups: LIBRARY_CHUNKS.map(([name, pattern]) => ({ name, test: (id: string) => pattern.test(normaliseModuleId(id)) })),
  },
};

const PUBLIC_DATA_TYPES: Record<string, string> = {
  json: "application/json",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  svg: "image/svg+xml",
  ico: "image/x-icon",
  csv: "text/csv; charset=utf-8",
  md: "text/plain; charset=utf-8",
};

/** Only these brand assets are served/emitted; the rest of public/ stays private. */
function publicBrandPlugin(): Plugin {
  const names = ["usac-lockup.jpg", "usac-chart-logo.png", "antimonkey-icon.png", "antimonkey.ico", "social-preview.png"];
  return {
    name: "antimonkey-public-brand",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = ((req as { url?: string }).url ?? "").split("?", 1)[0];
        const name = names.find(name => path === `/brand/${name}`);
        if (!name) { next(); return; }
        res.setHeader("Content-Type", PUBLIC_DATA_TYPES[name.split(".").pop() ?? ""]);
        res.end(readFileSync(`public/brand/${name}`));
      });
    },
    generateBundle() {
      for (const name of names) this.emitFile({
        type: "asset", fileName: `brand/${name}`, source: readFileSync(`public/brand/${name}`),
      });
    },
  };
}

/**
 * The static data behind the shared pages (Transcripts, Projects, Calendar and
 * the market snapshot), taken from the private sources at build time by
 * scripts/web/data/export-public-data.mjs, field by field from allowlists. Emitted under
 * /data/public/; the dev server serves the same files.
 */
function publicDataPlugin(): Plugin {
  return {
    name: "antimonkey-public-data",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = decodeURIComponent(((req as { url?: string }).url ?? "").split("?", 1)[0]).replace(/^\//, "");
        if (!path.startsWith(`${PUBLIC_DATA_DIR}/`)) {
          next();
          return;
        }
        void loadPublicData().then((files: Map<string, string | Uint8Array>) => {
          const body = files.get(path);
          if (body === undefined) {
            next();
            return;
          }
          res.setHeader("Content-Type", PUBLIC_DATA_TYPES[path.split(".").pop() ?? ""] ?? "application/octet-stream");
          res.end(body);
        }, next);
      });
    },
    async generateBundle() {
      const files: Map<string, string | Uint8Array> = await loadPublicData();
      for (const [fileName, source] of files) this.emitFile({ type: "asset", fileName, source });
    },
  };
}

/**
 * Enforce the public boundary while Rollup still has the complete module graph.
 * The standalone post-build guard separately inspects the emitted directory.
 */
function publicBoundaryPlugin(): Plugin {
  return {
    name: "antimonkey-public-boundary",
    enforce: "pre",
    transform(code, rawId) {
      const id = normaliseModuleId(rawId);
      for (const rule of PUBLIC_SOURCE_DENYLIST) {
        if (rule.pattern.test(id)) {
          this.error(`Public build imported ${rule.label}: ${id}`);
        }
      }

      if (!id.includes("/src/")) return null;
      for (const rule of PUBLIC_SOURCE_SECRETS) {
        if (rule.pattern.test(code)) {
          this.error(`Public build source contains ${rule.label}: ${id}`);
        }
      }
      return null;
    },
    generateBundle(_options, bundle) {
      for (const item of Object.values(bundle)) {
        if (item.type !== "chunk") continue;
        for (const rawId of Object.keys(item.modules)) {
          const id = normaliseModuleId(rawId);
          for (const rule of PUBLIC_SOURCE_DENYLIST) {
            if (rule.pattern.test(id)) {
              this.error(`Public bundle contains ${rule.label}: ${id}`);
            }
          }
        }
      }

    },
  };
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const publicBuild = mode === "public";

  return {
    envPrefix: [],
    root: publicBuild ? "web" : ".",
    publicDir: publicBuild ? false : "public",
    plugins: [
      bundleAnalysisPlugin(bundleAnalysisReport),
      // Check authored source before React's dev transform adds absolute paths
      // for debugging. The same boundary stays active in dev and production.
      ...(publicBuild ? [publicBoundaryPlugin()] : []),
      ...(!publicBuild ? [financialBookRuntimeAssetsPlugin({ includeLocalArtwork: includeLocalBookArtwork })] : []),
      // Both graphs import the same milestone photo map: the three allowlisted, committed derivatives.
      foundryMilestonePhotosPlugin(),
      react(),
      ...tailwindcss(),
      ...(publicBuild ? [publicDataPlugin(), publicBrandPlugin(), publicMarketPlugin(), notesFeedPlugin(), calendarFeedPlugin(), edgeHeadersPlugin()] : []),
    ] as unknown as Plugin[],
    resolve: {
      alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
    },

    // Scan the actual entry for each root, not historical HTML or Rust output.
    optimizeDeps: { entries: ["index.html"] },

    build: publicBuild
      ? {
          outDir: "../dist-public",
          emptyOutDir: true,
          manifest: true,
          rolldownOptions: { output: libraryChunks },
        }
      : {
          outDir: "dist",
          emptyOutDir: true,
          rolldownOptions: { output: libraryChunks },
        },

    // Keep Rust errors visible during native desktop development.
    clearScreen: false,
    // Desktop matches Tauri's devUrl; web uses its own fixed port so both can run.
    server: {
      port: publicBuild ? 5175 : 1420,
      strictPort: true,
      host: publicBuild ? false : host || false,
      hmr: !publicBuild && host
        ? {
            protocol: "ws",
            host,
            port: 1421,
          }
        : undefined,
      watch: {
        // Rust changes are handled by Tauri rather than Vite.
        ignored: ["**/src-tauri/**"],
      },
    },

    test: {
      // Vitest hands every stylesheet back empty unless told otherwise. The
      // square-corner contract reads them as text (`?raw`), so only those reads
      // get the real file; styles imported for their side effect stay skipped.
      css: { include: [/\.css\?raw$/] },
    },
  };
});

/**
 * Bundles Financial Book TypeScript modules for build scripts. config.ts reads
 * the edition snapshot (its register length decides the page allocation), so
 * the modules are bundled rather than transpiled file by file. Three.js stays
 * external so a script's own loader and the bundled controller share one copy.
 */
import { createHash } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const require = createRequire(import.meta.url);
const esbuild = createRequire(require.resolve("vite"))("esbuild");

/** Import repository TypeScript modules by path, merged into one namespace. */
export async function importBookModules(paths, { root = repo } = {}) {
  const contents = paths.map((path) => `export * from ${JSON.stringify(`./${path.replace(/\\/g, "/")}`)};`).join("\n");
  const result = await esbuild.build({
    stdin: { contents, resolveDir: root, loader: "ts", sourcefile: "financial-book-modules.ts" },
    bundle: true, platform: "node", format: "esm", write: false, logLevel: "silent",
    external: ["three", "three/*"],
  });
  const code = result.outputFiles[0].text;
  const cache = join(root, "node_modules/.cache");
  mkdirSync(cache, { recursive: true });
  const file = join(cache, `financial-book-modules-${createHash("sha256").update(code).digest("hex").slice(0, 16)}.mjs`);
  writeFileSync(file, code);
  try { return await import(pathToFileURL(file).href); }
  finally { rmSync(file, { force: true }); }
}

/** The shared print, chapter and physical configuration. */
export const importBookConfig = (root = repo) => importBookModules(["src/financial-book/edition/state/config.ts"], { root });

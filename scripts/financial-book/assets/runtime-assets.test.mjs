import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, mkdir, writeFile, utimes, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { financialBookRuntimeAssetsPlugin } from "./runtime-assets.mjs";
import { financialBookAnalystCoverCache, financialBookAnalystCoverDpi } from "./photos/private-artwork.mjs";
import { testTimeout } from "../../../src/shared/support/lib/testTimeout.ts";

const fixtures = [];
const emitted = new WeakMap();
afterEach(async () => {
  for (const fixture of fixtures.splice(0)) {
    if (!resolve(fixture).startsWith(`${resolve(tmpdir())}${process.platform === "win32" ? "\\" : "/"}financial-book-assets-`)) throw new Error("Unexpected cleanup target.");
    await rm(fixture, { recursive: true, force: true });
  }
});
async function fixture({ photograph = false, model = true, letter = false } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "financial-book-assets-")); fixtures.push(dir);
  await Promise.all(["src/financial-book/assets", "src/financial-book/private", "src/financial-book/edition/state", "public/brand", "references/local"].map(path => mkdir(join(dir, path), { recursive: true })));
  await writeFile(join(dir, "src/financial-book/edition/state/config.ts"), `export const FINANCIAL_BOOK_SPREADS = [{ leftPageId: "index", rightPageId: "letter" }];\nexport const FINANCIAL_BOOK_IMAGES = [{ id: "private-reference", assignment: "index", requiredCrop: [0, 0, 1, .55], compositionCrop: [.1, .2, .7, .6], gamma: 1.2 }];`);
  await writeFile(join(dir, "public/brand/usac-chart-logo.png"), "authentic tracked logo");
  await writeFile(join(dir, "public/brand/usac-lockup.jpg"), "authentic tracked lockup");
  if (model) await writeFile(join(dir, "src/financial-book/assets/financial-book-v7.glb"), "content-free generated model");
  if (photograph) await writeFile(join(dir, "references/local/photo.jfif"), "private local photograph");
  if (letter) await writeFile(join(dir, "src/financial-book/private/shareholderLetterFullText.ts"), "export const privateShareholderLetterPages = [{ paragraphs: ['Private full correspondence'] }];");
  return dir;
}
async function source(plugin, command = "build") {
  plugin.configResolved({ mode: "desktop", command });
  const files = []; emitted.set(plugin, files);
  const id = plugin.resolveId("virtual:financial-book-assets");
  return plugin.load.call({ addWatchFile() {}, emitFile(file) { files.push(file); return `artwork${files.length}`; } }, id);
}
const pluginFor = (options) => financialBookRuntimeAssetsPlugin({ artworkPaths: { "private-reference": "references/local/photo.jfif" }, ...options });
// The plugin bundles config.ts with esbuild; its first start-up can take seconds under a parallel suite.
describe("private desktop Financial Book assets", { timeout: testTimeout(20_000) }, () => {
  it("rejects a plugin wired into the public build", () => {
    expect(() => financialBookRuntimeAssetsPlugin().configResolved({ mode: "public" })).toThrow("private desktop graph");
  });
  it("works from tracked model/logo when private photographs are absent", async () => {
    const plugin = pluginFor({ repoRoot: await fixture() });
    const code = await source(plugin);
    expect(code).toContain("photographs: {}");
    // The official lockup is the logo; the letter's own letterhead and signature are optional private extras.
    expect(code).toMatch(/logoDataUri: import\.meta\.ROLLUP_FILE_URL_artwork\d+/);
    expect(emitted.get(plugin).some(file => file.source.toString() === "authentic tracked lockup")).toBe(true);
    expect(code).not.toContain("data:image/");
    expect(code).not.toContain("letterheadDataUri");
    expect(code).toContain("analystCovers: {}");
    expect(code).toContain("financial-book-v7.glb?url");
  });
  it("emits local photograph bytes separately and preserves the required crop", async () => {
    const plugin = pluginFor({ repoRoot: await fixture({ photograph: true }) });
    const code = await source(plugin);
    expect(code).not.toContain(Buffer.from("private local photograph").toString("base64"));
    expect(emitted.get(plugin).some(file => file.source.toString() === "private local photograph")).toBe(true);
    expect(code).toMatch(/"dataUri":import\.meta\.ROLLUP_FILE_URL_artwork\d+/);
    expect(code).toContain('"requiredCrop":[0,0,1,0.55]');
    expect(code).toContain('"compositionCrop":[0.1,0.2,0.7,0.6]');
    expect(code).toContain('"gamma":1.2');
    expect(code).not.toContain("references/local/photo.jfif");
  });
  it("emits analyst covers and letter artwork without changing their image bytes", async () => {
    const repoRoot = await fixture();
    const cache = join(repoRoot, financialBookAnalystCoverCache);
    await mkdir(cache, { recursive: true });
    const pdf = join(repoRoot, "references/local/report.pdf");
    const cover = join(cache, `fixture-report-r${financialBookAnalystCoverDpi}.jpg`);
    await writeFile(pdf, "inert PDF; never rendered");
    await writeFile(cover, "optimized analyst cover");
    await utimes(pdf, 1, 1); await utimes(cover, 2, 2);
    await writeFile(join(repoRoot, "references/local/head.png"), "original letterhead");
    const plugin = pluginFor({ repoRoot, analystReportPaths: { "fixture-report": "references/local/report.pdf" },
      letterArtworkPaths: { letterhead: "references/local/head.png" } });
    const code = await source(plugin);
    expect(code).not.toContain("base64");
    expect(code).toMatch(/letterheadDataUri: import\.meta\.ROLLUP_FILE_URL_artwork\d+/);
    expect(code).toMatch(/"fixture-report":import\.meta\.ROLLUP_FILE_URL_artwork\d+/);
    const bytes = emitted.get(plugin).map(file => file.source.toString());
    expect(bytes).toContain("optimized analyst cover");
    expect(bytes).toContain("original letterhead");
  });
  it("serves optimized artwork only through the desktop dev plugin", async () => {
    const plugin = pluginFor({ repoRoot: await fixture({ photograph: true }) });
    const code = await source(plugin, "serve");
    expect(code).toContain("/@financial-book-artwork/financial-book-");
    expect(code).not.toContain("base64");
    expect(emitted.get(plugin)).toEqual([]);
    let middleware;
    plugin.configureServer({ middlewares: { use(handler) { middleware = handler; } } });
    const url = code.match(/"dataUri":"([^"]+)"/)[1];
    const headers = {};
    let body;
    middleware({ url }, { setHeader(key, value) { headers[key] = value; }, end(value) { body = value; } }, () => { throw new Error("Missing asset"); });
    expect(body.toString()).toBe("private local photograph");
    expect(headers["Content-Type"]).toBe("image/jpeg");
  });
  it("supports packaging the composed fallback without any local artwork", async () => {
    const plugin = pluginFor({ repoRoot: await fixture({ photograph: true, letter: true }), includeLocalArtwork: false });
    expect(await source(plugin)).not.toContain(Buffer.from("private local photograph").toString("base64"));
    expect(await source(plugin)).not.toContain("privateShareholderLetterPages");
    expect(emitted.get(plugin)).toHaveLength(1); // tracked logo only
  });
  it("reports a missing required tracked model with the recovery command", async () => {
    const plugin = pluginFor({ repoRoot: await fixture({ model: false }) });
    await expect(source(plugin)).rejects.toThrow("pnpm financial-book:model");
  });
  it("imports the supplied full letter only into the private desktop virtual module", async () => {
    const code = await source(pluginFor({ repoRoot: await fixture({ letter: true }) }));
    expect(code).toContain("import { privateShareholderLetterPages }");
    expect(code).toContain("letterPages: privateShareholderLetterPages");
  });
  it("rejects artwork paths escaping the reference directory", async () => {
    const plugin = pluginFor({ repoRoot: await fixture({ photograph: true }), artworkPaths: { "private-reference": "public/brand/usac-chart-logo.png" } });
    await expect(source(plugin)).rejects.toThrow("must resolve beneath references");
  });
});

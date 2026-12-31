// Offline companion to build-atlas-inventory.py. Produces its reconciliation
// input and reports measurement coverage without launching the application.
import ts from "typescript";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname, extname } from "node:path";

const urls = new Map();
function moduleUrl(path) {
  const file = resolve(path);
  if (urls.has(file)) return urls.get(file);
  const input = readFileSync(file, "utf8");
  const code = extname(file) === ".json"
    ? `export default ${JSON.stringify(JSON.parse(input))};`
    : ts.transpileModule(input, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText
      .replace(/(from\s+)["'](\.\/[^"']+)["']/g, (_, prefix, ref) => {
        const dependency = resolve(dirname(file), extname(ref) ? ref : `${ref}.ts`);
        return `${prefix}${JSON.stringify(moduleUrl(dependency))}`;
      });
  const url = `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;
  urls.set(file, url);
  return url;
}

const atlas = await import(moduleUrl("src/shared/data/atlas/atlas.ts"));
const global = await import(moduleUrl("src/shared/data/atlas/research/strategy/atlasGlobalResearch.ts"));
// atlasAntimony imports the atlas at runtime, so reuse the same module URLs.
const antimony = await import(moduleUrl("src/shared/data/atlas/inventory/antimony/atlasAntimony.ts"));
writeFileSync(resolve(process.argv[2], "curated-sites.json"), JSON.stringify([...atlas.ATLAS_CURATED_SITES, ...global.ATLAS_GLOBAL_PROJECTS]));
const figures = atlas.ATLAS_SITES.map(antimony.antimonyFactsForSite);
console.log(JSON.stringify({
  nodes: atlas.ATLAS_SITES.length,
  countries: new Set(atlas.ATLAS_SITES.map(site => site.country)).size,
  grades: figures.filter(f => !["not-reported", "not-applicable"].includes(f.grade.basis)).length,
  amounts: figures.filter(f => !["not-reported", "not-applicable"].includes(f.amount.basis)).length,
}, null, 2));

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve, relative } from "node:path";
import { parseArgs } from "node:util";
import { assertFoundryNativePolicy } from "./foundry-native-policy.mjs";

const root = resolve(import.meta.dirname, "../../..");
const { values } = parseArgs({ options: { "desktop-only": { type: "boolean" }, "public-only": { type: "boolean" } } });
assert(!(values["desktop-only"] && values["public-only"]), "Choose one build graph or omit both flags");
const builds = values["desktop-only"] ? ["dist"] : values["public-only"] ? ["dist-public"] : ["dist", "dist-public"];
if (builds.includes("dist")) assertFoundryNativePolicy(JSON.parse(readFileSync(join(root, "src-tauri/tauri.conf.json"), "utf8")));
const source = readFileSync(join(root, "src/foundry/assets/thompson-falls-v13.glb"));
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const expected = hash(source);
function files(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? files(join(directory, entry.name)) : [join(directory, entry.name)]);
}
const results = [];
for (const build of builds) {
  const emitted = files(join(root, build));
  const models = emitted.filter(path => /thompson-falls-v13-[^/\\]+\.glb$/.test(path));
  assert.equal(models.length, 1, `${build} must ship exactly one Foundry runtime model`);
  assert.equal(hash(readFileSync(models[0])), expected, `${build} model differs from the validated runtime source`);
  const file = models[0].split(/[\\/]/).at(-1);
  assert(emitted.some(path => path.endsWith(".js") && readFileSync(path, "utf8").includes(file)), `${build} loader does not resolve its emitted model`);
  assert(!emitted.some(path => /thompson-falls-v1[01]-(?:completed|foundation|steel|partial)\.glb$|\.blend$/i.test(path)), `${build} includes redundant modeling sources`);
  results.push({ build, file: relative(root, models[0]), bytes: source.length, sha256: expected });
}
console.log(JSON.stringify({ passed: true, assets: results }, null, 2));

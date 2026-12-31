import assert from "node:assert/strict";

/** Three's ImageBitmapLoader fetches embedded GLB images via blob URLs.
 * img-src alone does not permit that fetch; connect-src must permit it too. */
export function assertFoundryNativePolicy(config) {
  for (const name of ["csp", "devCsp"]) {
    const policy = config.app?.security?.[name];
    const directive = policy?.["connect-src"] ?? policy?.["default-src"];
    const sources = Array.isArray(directive) ? directive : directive?.split(/\s+/) ?? [];
    assert(sources.includes("blob:"), `Foundry ${name} connect-src must allow blob: for the Blender model's embedded textures; img-src alone is insufficient`);
  }
}

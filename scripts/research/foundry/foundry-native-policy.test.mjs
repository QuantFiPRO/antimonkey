import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { assertFoundryNativePolicy } from "./foundry-native-policy.mjs";

const config = JSON.parse(readFileSync(new URL("../../../src-tauri/tauri.conf.json", import.meta.url)));

describe("Foundry native texture policy", () => {
  it("permits the embedded Blender texture transport in release and development", () => {
    expect(() => assertFoundryNativePolicy(config)).not.toThrow();
  });
  for (const name of ["csp", "devCsp"]) {
    it(`rejects the ${name} regression even when img-src still allows blob images`, () => {
      const blocked = structuredClone(config);
      blocked.app.security[name]["connect-src"] = blocked.app.security[name]["connect-src"]
        .split(/\s+/).filter(source => source !== "blob:").join(" ");
      expect(blocked.app.security[name]["img-src"]).toContain("blob:");
      expect(() => assertFoundryNativePolicy(blocked)).toThrow(`${name} connect-src must allow blob:`);
    });
  }
});

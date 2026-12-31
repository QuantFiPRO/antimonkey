import { describe, expect, it } from "vitest";
import config from "../../../src-tauri/tauri.conf.json";

describe("Tauri main window", () => {
  it("opens maximized without exclusive fullscreen", () => {
    const main = config.app.windows[0];
    expect(main.maximized).toBe(true);
    expect(main.fullscreen).toBe(false);
    expect(main.decorations).toBe(true);
  });
});

describe("Tauri content security policy", () => {
  it("allows the book model's embedded textures to be fetched from local blob URLs", () => {
    for (const policy of [config.app.security.csp, config.app.security.devCsp]) {
      expect(policy["connect-src"].split(/\s+/)).toContain("blob:");
    }
  });
  it("lets the book's meshopt decoder compile WebAssembly without allowing eval", () => {
    for (const policy of [config.app.security.csp, config.app.security.devCsp]) {
      const sources = policy["script-src"];
      // A list: Tauri appends its own 'self' to an inline string holding only "'self'".
      expect(Array.isArray(sources)).toBe(true);
      expect(sources).toContain("'wasm-unsafe-eval'");
      expect(sources).not.toContain("'unsafe-eval'");
      expect(sources.filter((source: string) => source === "'self'")).toHaveLength(1);
    }
  });
});

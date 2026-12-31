import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { styles } from "@number-flow/react";
import { describe, expect, it } from "vitest";

describe("desktop Number Flow stylesheet", () => {
  it("authorizes the installed shadow stylesheet under the Tauri CSP", () => {
    const configuration = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8"));
    const hash = createHash("sha256").update(styles[2]).digest("base64");
    expect(configuration.app.security.csp["style-src"]).toContain(`'sha256-${hash}'`);
  });
});

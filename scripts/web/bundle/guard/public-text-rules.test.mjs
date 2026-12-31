import { describe,expect,it } from "vitest";
import { FORBIDDEN_OUTPUT,PRIVATE_PATH,publicTextBlockers } from "./public-text-rules.mjs";

describe("public text rules", () => {
  it("keeps every forbidden-output rule the guard had", () => {
    expect(FORBIDDEN_OUTPUT.map(rule => rule.label)).toEqual([
      "Tauri package import",
      "Tauri runtime bridge",
      "Content admin storage key",
      "Checklist functionality",
      "Leadership page",
      "desktop-only navigation",
      "desktop-only Deliveries page",
      "desktop/private adapter module",
      "Influx token variable",
      "private Tailscale host",
      "admin deploy status",
      "the retired public notes feed",
      "private financial book adapter, full letter or supplied artwork",
      "private Foundry milestone photograph",
    ]);
  });

  it("names the rule a private host, path or database file breaks", () => {
    expect(publicTextBlockers("dial in at box.tail1234.ts.net please")).toContain("private Tailscale host");
    for (const text of ["C:\\Users\\someone\\file", "see /home/someone/notes", "in AppData", "open file:///etc/x", "the cache.sqlite file"]) {
      expect(publicTextBlockers(text)).toContain("local filesystem or database path");
    }
  });

  it("passes ordinary call text, however often it is checked", () => {
    const call = "Operator: Greetings.\n\nGary C. Evans: Q&A follows; antimony at $60,000 per ton, up 3.5%.";
    for (let attempt = 0; attempt < 3; attempt++) expect(publicTextBlockers(call)).toEqual([]);
    expect(PRIVATE_PATH.flags).toContain("g");
  });
});

describe("photograph references", () => {
  it("names the references the guard rejects in any text artifact", () => {
    expect(publicTextBlockers("see public-photo-ab.jpg")).toContain("public photograph reference");
    expect(publicTextBlockers("see foundry-milestone-ab.JPG")).toContain("Foundry milestone photograph reference");
    expect(publicTextBlockers("a public photo of a milestone")).toEqual([]);
  });
});

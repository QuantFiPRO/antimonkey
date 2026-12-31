import { describe, expect, it } from "vitest";
import { hasPrivatePath } from "../../../../scripts/web/bundle/guard/public-path-guard.mjs";

describe("public output private path guard", () => {
  it("accepts minified spread identifiers without interpreting them as database filenames", () => {
    expect(hasPrivatePath('const theme = {...Db, colorPrimary: "#1677ff"}; const rows = [...sqlite3];', true)).toBe(false);
  });

  it("accepts a spread of a minified helper call (antd's box(\"fixed\") as ...Db(\"fixed\"))", () => {
    expect(hasPrivatePath('const mask = {...Db("fixed"), zIndex: 1000}; const wrap = {...Db.box("fixed")};', true)).toBe(false);
    expect(hasPrivatePath('const mask = {...Db("fixed")}; const file = "state.db";', true)).toBe(true);
    expect(hasPrivatePath('const text = "...Db(\\"fixed\\")"; const mask = {...Db("fixed")};', true)).toBe(true);
  });

  it("still rejects every private path category in JavaScript literals and plain output", () => {
    for (const path of ['C:/Users/operator/file', 'C:\\data\\secret', '/home/operator', '/Users/operator', '/var/lib/data', 'file:///data', 'cache.db', 'local.sqlite', 'local.sqlite3', 'AppData', 'APPDATA', 'APPCACHE', '...Db']) {
      expect(hasPrivatePath(path)).toBe(true);
      expect(hasPrivatePath(`const theme = {...Db}; const path = ${JSON.stringify(path)};`, true)).toBe(true);
      expect(hasPrivatePath('const path = `' + path + '`;', true)).toBe(true);
      expect(hasPrivatePath('const path = `prefix${value}' + path + '`;', true)).toBe(true);
    }
  });

  it("accepts a minified hex byte table but not a short or mixed literal", () => {
    const table = Array.from({ length: 256 }, (_, byte) => byte.toString(16).padStart(2, "0")).join(".");
    expect(hasPrivatePath("const lut = `" + table + "`.split(`.`);", true)).toBe(false);
    expect(hasPrivatePath('const lut = "' + table + '".split(".");', true)).toBe(false);
    expect(hasPrivatePath("const lut = `" + table + "`; const file = `state.db`;", true)).toBe(true);
    expect(hasPrivatePath('const file = "da.db";', true)).toBe(true);
    expect(hasPrivatePath('const file = "' + table + '.notes.db";', true)).toBe(true);
    expect(hasPrivatePath(table)).toBe(true);
  });

  it("checks later matches even when the first match was valid spread syntax", () => {
    expect(hasPrivatePath('const rows = [...Db]; const file = "state.sqlite3";', true)).toBe(true);
    expect(hasPrivatePath('const name = "...Db"; const rows = [...Db];', true)).toBe(true);
    expect(hasPrivatePath('const pattern = /...Db/; const rows = [...Db];', true)).toBe(true);
  });
});

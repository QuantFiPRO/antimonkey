import { spawnSync } from "node:child_process";
import { mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname,join,resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach,describe,expect,it } from "vitest";
import { publicCalendarEvent,publicProject,publicTranscript } from "../../data/export-public-data.mjs";
import { transcriptRecord,projectRecord,eventRecord } from "../../data/public-data-test-fixtures.mjs";
import { testTimeout } from "../../../../src/shared/support/lib/testTimeout.ts";

// The post-build guard, run for real against a fabricated output directory.
// Every case spawns a Node process, which can exceed the 5s default under a full parallel run.
describe("public bundle guard", { timeout: testTimeout(30_000) }, () => {
  const GUARD = resolve(dirname(fileURLToPath(import.meta.url)), "guard-public-bundle.mjs");
  const dirs = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  function output(extra = {}) {
    const dir = mkdtempSync(join(tmpdir(), "antimonkey-guard-"));
    dirs.push(dir);
    const base = {
      "index.html": "<!doctype html><title>x</title>",
      "data/public/transcripts.json": JSON.stringify([publicTranscript(transcriptRecord)]),
      "data/public/projects.json": JSON.stringify([publicProject(projectRecord, "a.png")]),
      "data/public/calendar.json": JSON.stringify([publicCalendarEvent(eventRecord, "b.png")]),
      "data/public/notes.json": "[]",
      "data/public/files/projects/p1/a.png": "img",
      "data/public/files/calendar/e1/b.png": "img",
      ...extra,
    };
    for (const [name, body] of Object.entries(base)) {
      if (body === null) continue;
      mkdirSync(dirname(join(dir, name)), { recursive: true });
      writeFileSync(join(dir, name), body);
    }
    return dir;
  }

  const run = (dir) => spawnSync(process.execPath, [GUARD, dir], { encoding: "utf8" });

  it("passes a clean public output", () => {
    const result = run(output());
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
  });

  function glb(document) {
    const json = Buffer.from(JSON.stringify(document));
    const padded = Buffer.alloc(Math.ceil(json.length / 4) * 4, 0x20);
    json.copy(padded);
    const header = Buffer.alloc(20);
    header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4);
    header.writeUInt32LE(20 + padded.length, 8); header.writeUInt32LE(padded.length, 12);
    header.writeUInt32LE(0x4e4f534a, 16);
    return Buffer.concat([header, padded]);
  }

  it("inspects embedded GLB metadata without rejecting a self-contained public model", () => {
    const result = run(output({ "assets/foundry.glb": glb({ asset: { version: "2.0" }, nodes: [{ name: "USAC_exterior" }], buffers: [{ byteLength: 0 }] }) }));
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("1 runtime models inspected");
  });

  it("rejects private metadata and external texture dependencies in runtime models", () => {
    const privateMetadata = run(output({ "assets/foundry.glb": glb({ asset: { version: "2.0" }, extras: { host: "pb.tailnet-example.ts.net" } }) }));
    expect(privateMetadata.status).not.toBe(0);
    expect(privateMetadata.stderr).toContain("private Tailscale host");
    const external = run(output({ "assets/foundry.glb": glb({ asset: { version: "2.0" }, images: [{ uri: "../references/local-texture.png" }] }) }));
    expect(external.status).not.toBe(0);
    expect(external.stderr).toContain("runtime model has an external dependency");
  });

  it("rejects truncated runtime models", () => {
    const result = run(output({ "assets/foundry.glb": Buffer.from("glTF") }));
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("invalid runtime model");
  });

  it("allows the audited content-free V7 financial model", () => {
    const bytes = readFileSync(resolve("src/financial-book/assets/financial-book-v7.glb"));
    const result = run(output({ "assets/financial-book-v7-approved.glb": bytes }));
    expect(result.status, result.stderr).toBe(0);
  });

  it("rejects unapproved financial book models and full-letter assets", () => {
    const result = run(output({ "assets/financial-book-v7-tampered.glb": glb({ asset: { version: "2.0" }, images: [] }) }));
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("unapproved financial book runtime model");
    const letter = run(output({ "assets/Letter-to-Shareholders_2025.pdf": Buffer.from("private supplied source") }));
    expect(letter.status).not.toBe(0);
    expect(letter.stderr).toContain("private financial book asset is emitted");
  });


  it("fails when a calendar record carries an unapproved field", () => {
    const leaked = JSON.stringify([{ ...publicCalendarEvent(eventRecord), internal_flag: true }]);
    const result = run(output({ "data/public/calendar.json": leaked }));
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/calendar\.json record e1 carries unapproved field\(s\) internal_flag/);
  });

  it("still rejects the retired local public-notes feed", () => {
    const result = run(output({ "data/public-notes.json": "[]" }));
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/public notes feed/);
  });

  it("rejects the desktop-only Deliveries page", () => {
    for (const body of [".dlv-page{display:flex}", 'const o="SP8000-26-F-0028"', '{label:"Deliveries"}']) {
      const result = run(output({ "assets/index.js": body }));
      expect(result.status).not.toBe(0);
      expect(result.stderr).toMatch(/desktop-only (?:Deliveries page|navigation)/);
    }
  });

  it("fails on a picture no exported record points at", () => {
    const result = run(output({ "data/public/files/projects/p9/secret.png": "img" }));
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/no exported record points at/);
  });

  it("fails on a missing record list", () => {
    const result = run(output({ "data/public/projects.json": null }));
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/missing public data file/);
  });
});

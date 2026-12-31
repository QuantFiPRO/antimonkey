import { sorted,transcriptRecord,projectRecord,eventRecord } from "./public-data-test-fixtures.mjs";
import { describe,expect,it,vi } from "vitest";
import {
PUBLIC_CALENDAR_EVENT_KEYS,
PUBLIC_DATA_DIR,
PUBLIC_PROJECT_KEYS,
PUBLIC_TRANSCRIPT_KEYS,
PUBLIC_NOTE_KEYS,
buildPublicData,
publicCalendarEvent,
publicProject,
publicTranscript,
safeFileName,
} from "./export-public-data.mjs";
import {
PUBLIC_CALENDAR_EVENT_KEYS as TS_CALENDAR_KEYS,
PUBLIC_PROJECT_KEYS as TS_PROJECT_KEYS,
PUBLIC_TRANSCRIPT_KEYS as TS_TRANSCRIPT_KEYS,
} from "../../../src/public/data/publicData";
import { PUBLIC_NOTE_KEYS as TS_NOTE_KEYS } from "../../../src/public/notes/publicNotes";

const quiet = { log: () => {}, warn: () => {} };

function io(overrides = {}) {
  return {
    list: overrides.list ?? (async (collection) => overrides.lists?.[collection] ?? []),
    readFile: overrides.readFile ?? (async () => Buffer.from("img")),
    readSeed: () => '{"seed":true}',
  };
}

const json = (files, name) => JSON.parse(files.get(`${PUBLIC_DATA_DIR}/${name}`));


// Everything a PocketBase record can carry that must never be published: the
// administrative fields, flags, and local paths.






describe("public record shapes", () => {
  it("builds each record from its approved keys only", () => {
    expect(sorted(Object.keys(publicTranscript(transcriptRecord)))).toEqual(sorted(PUBLIC_TRANSCRIPT_KEYS));
    expect(sorted(Object.keys(publicProject(projectRecord)))).toEqual(sorted(PUBLIC_PROJECT_KEYS));
    expect(sorted(Object.keys(publicCalendarEvent(eventRecord)))).toEqual(sorted(PUBLIC_CALENDAR_EVENT_KEYS));
  });

  it("keeps the script's allowlists equal to the typed shapes the web provider reads", () => {
    expect(sorted(PUBLIC_TRANSCRIPT_KEYS)).toEqual(sorted(TS_TRANSCRIPT_KEYS));
    expect(sorted(PUBLIC_PROJECT_KEYS)).toEqual(sorted(TS_PROJECT_KEYS));
    expect(sorted(PUBLIC_CALENDAR_EVENT_KEYS)).toEqual(sorted(TS_CALENDAR_KEYS));
    expect(sorted(PUBLIC_NOTE_KEYS)).toEqual(sorted(TS_NOTE_KEYS));
  });

  it("never publishes PocketBase administrative fields", () => {
    const admin = ["collectionId", "collectionName", "expand", "created", "updated"];
    for (const keys of [PUBLIC_TRANSCRIPT_KEYS, PUBLIC_PROJECT_KEYS, PUBLIC_CALENDAR_EVENT_KEYS]) {
      for (const key of admin) expect(keys).not.toContain(key);
    }
  });

  it("coerces values, so an allowlisted key cannot carry an object or a stray type", () => {
    const out = publicTranscript({ id: "t", title: { nested: "x" }, length: "12", transcript: ["a"], date: null });
    expect(out).toEqual({ id: "t", title: "", text: "", type: "", date: "", length: 0, transcript: "" });
    expect(publicProject({ id: "p", percent_complete: Number.NaN, project_name: 5 })).toMatchObject({ percent_complete: 0, project_name: "" });
  });

  it("publishes the calendar's approved context and notes", () => {
    const out = publicCalendarEvent(eventRecord);
    expect(out).toEqual({ id: "e1", event: "Q2 earnings", date: "2026-08-11 13:00:00.000Z", type: "earnings", image: "", details: eventRecord.details, notes: eventRecord.notes });
    expect(JSON.stringify(out)).not.toContain("PRIVATE");
    expect(publicCalendarEvent({ notes: "Target $9.50; C:\\Users\\owner\\file.txt" }).notes).toBe("Target $9.50; [local path]");
  });
});

describe("public data export", () => {
  it("emits exactly the approved public files, including Notes", async () => {
    const files = await buildPublicData(io(), quiet);
    expect(sorted(files.keys())).toEqual(
      sorted(["transcripts.json", "projects.json", "calendar.json", "chart.json", "notes.json"].map((name) => `${PUBLIC_DATA_DIR}/${name}`)),
    );
    expect(json(files, "notes.json")).toEqual([]);
  });

  it("leaks nothing private from a fully loaded record", async () => {
    const files = await buildPublicData(
      io({ lists: { uamy_transcripts: [transcriptRecord], uamy_projects: [projectRecord], uamy_timeline: [eventRecord] } }),
      quiet,
    );
    for (const name of ["transcripts.json", "projects.json", "calendar.json"]) {
      const body = String(files.get(`${PUBLIC_DATA_DIR}/${name}`));
      expect(body, name).not.toMatch(/PRIVATE|owner@example|AppData|sqlite|\/home\/|C:\\\\|"created"|"updated"|collectionName|"collectionId"|"expand"/);
    }
    expect(Object.keys(json(files, "transcripts.json")[0]).sort()).toEqual(sorted(PUBLIC_TRANSCRIPT_KEYS));
    expect(Object.keys(json(files, "projects.json")[0]).sort()).toEqual(sorted(PUBLIC_PROJECT_KEYS));
    expect(Object.keys(json(files, "calendar.json")[0]).sort()).toEqual(sorted(PUBLIC_CALENDAR_EVENT_KEYS));
  });

  it("publishes calendar pictures whether PocketBase sends one file name or a list", async () => {
    const readFile = vi.fn(async () => Buffer.from("png"));
    const files = await buildPublicData(io({ lists: { uamy_timeline: [
      { ...eventRecord, id: "e1", image: "one.png" },
      { ...eventRecord, id: "e2", event: "", image: ["first.png", "second.png"] },
      { ...eventRecord, id: "e3", image: [] },
    ] }, readFile }), quiet);
    expect(json(files, "calendar.json").map((event) => [event.id, event.image])).toEqual([["e1", "one.png"], ["e2", "first.png"], ["e3", ""]]);
    expect(files.has(`${PUBLIC_DATA_DIR}/files/calendar/e2/first.png`)).toBe(true);
  });

  it("asks PocketBase only for the public fields, so private columns never leave the server", async () => {
    const list = vi.fn(async () => []);
    await buildPublicData(io({ list }), quiet);
    const queries = Object.fromEntries(list.mock.calls.map(([name, query]) => [name, query]));
    for (const query of Object.values(queries)) expect(query).toMatch(/fields=/);
    expect(queries.uamy_timeline).toMatch(/notes/);
    expect(queries.uamy_timeline).toMatch(/fields=[^&]*details/);
    expect(queries.uamy_transcripts).not.toMatch(/created|updated|collectionId/);
  });

  it("makes picture names safe for a static host and points each record at its own copy", async () => {
    expect(safeFileName("thompson falls_ab.jfif")).toBe("thompson_falls_ab.jpg");
    const files = await buildPublicData(
      io({ lists: { uamy_projects: [projectRecord], uamy_timeline: [eventRecord] } }),
      quiet,
    );
    expect(json(files, "projects.json")[0].picture).toBe("thompson_falls.jpg");
    expect(json(files, "calendar.json")[0].image).toBe("shot.png");
    // No PocketBase collection id in the published path.
    expect(files.has(`${PUBLIC_DATA_DIR}/files/projects/p1/thompson_falls.jpg`)).toBe(true);
    expect(files.has(`${PUBLIC_DATA_DIR}/files/calendar/e1/shot.png`)).toBe(true);
  });

  it("copies a picture only for a record it exports", async () => {
    const readFile = vi.fn(async () => Buffer.from("img"));
    const files = await buildPublicData(
      io({
        readFile,
        lists: {
          // No id: not exported, so its picture is never fetched or copied.
          uamy_projects: [{ ...projectRecord, id: "" }, { ...projectRecord, id: "p2", picture: "" }],
          uamy_timeline: [{ ...eventRecord, id: undefined }],
        },
      }),
      quiet,
    );
    expect(json(files, "projects.json").map((project) => project.id)).toEqual(["p2"]);
    expect(json(files, "calendar.json")).toEqual([]);
    expect(readFile).not.toHaveBeenCalled();
    expect([...files.keys()].some((path) => path.includes("/files/"))).toBe(false);
  });

  it("includes dated image-only calendar events and excludes empty or undated events", async () => {
    const readFile = vi.fn(async () => Buffer.from("img"));
    const files = await buildPublicData(
      io({
        readFile,
        lists: {
          uamy_timeline: [
            eventRecord,
            { ...eventRecord, id: "no-date", date: "" },
            { ...eventRecord, id: "blank-date", date: "  \t" },
            { ...eventRecord, id: "no-title", event: "", image: "orphan.png" },
            { ...eventRecord, id: "blank-title", event: " \n ", image: "" },
            { ...eventRecord, id: "missing", date: undefined, event: undefined },
            { ...eventRecord, id: "padded", event: "  Padded  ", date: " 2026-09-01 00:00:00.000Z ", image: "" },
          ],
        },
      }),
      quiet,
    );
    // Values are checked trimmed but published as stored.
    expect(json(files, "calendar.json").map((event) => event.id)).toEqual(["e1", "no-title", "padded"]);
    // Nothing is fetched or copied for a rejected event.
    expect(readFile).toHaveBeenCalledTimes(2);
    expect([...files.keys()].filter((path) => path.includes("/files/"))).toEqual([`${PUBLIC_DATA_DIR}/files/calendar/e1/shot.png`, `${PUBLIC_DATA_DIR}/files/calendar/no-title/orphan.png`]);
  });

  it("does not apply the calendar filter to transcripts or projects", async () => {
    const files = await buildPublicData(
      io({ lists: { uamy_transcripts: [{ ...transcriptRecord, date: "", title: "" }], uamy_projects: [{ ...projectRecord, project_name: "" }] } }),
      quiet,
    );
    expect(json(files, "transcripts.json")).toHaveLength(1);
    expect(json(files, "projects.json")).toHaveLength(1);
  });

  it("drops a picture it cannot read, or cannot serve as an image, instead of publishing a broken link", async () => {
    const files = await buildPublicData(
      io({
        lists: {
          uamy_projects: [{ ...projectRecord, picture: "a.png" }],
          uamy_timeline: [{ ...eventRecord, image: "notes.pdf" }],
        },
        readFile: async () => null,
      }),
      quiet,
    );
    expect(json(files, "projects.json")[0].picture).toBe("");
    expect(json(files, "calendar.json")[0].image).toBe("");
    expect([...files.keys()].some((path) => path.includes("/files/"))).toBe(false);
  });

  it("fails closed: publishes empty lists, and warns, when PocketBase is unreachable", async () => {
    const warn = vi.fn();
    const readFile = vi.fn(async () => null);
    const files = await buildPublicData(
      { list: async () => { throw new Error("connect ETIMEDOUT"); }, readFile, readSeed: () => "{}" },
      { log: () => {}, warn },
    );
    for (const name of ["transcripts", "projects", "calendar", "notes"]) expect(json(files, `${name}.json`)).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(4);
    expect(warn.mock.calls[0][0]).toMatch(/WARNING.*uamy_transcripts.*EMPTY.*No fallback/);
    expect(readFile).not.toHaveBeenCalled();
    expect([...files.keys()].some((path) => path.includes("/files/"))).toBe(false);
  });

  it("fails closed on a response that is not a record list", async () => {
    const warn = vi.fn();
    const files = await buildPublicData(io({ list: async () => ({ items: "nope" }) }), { log: () => {}, warn });
    for (const name of ["transcripts", "projects", "calendar", "notes"]) expect(json(files, `${name}.json`)).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(4);
  });

  it("carries the committed market snapshot and nothing outside /data/public", async () => {
    const files = await buildPublicData(io(), quiet);
    expect(files.get(`${PUBLIC_DATA_DIR}/chart.json`)).toBe('{"seed":true}');
    for (const path of files.keys()) expect(path.startsWith(`${PUBLIC_DATA_DIR}/`)).toBe(true);
    // No private host or collection path survives into any text artifact.
    for (const [path, body] of files) {
      if (path.endsWith(".json")) expect(String(body)).not.toMatch(/\.ts\.net|\/api\/files|\/pb\//);
    }
  });
});

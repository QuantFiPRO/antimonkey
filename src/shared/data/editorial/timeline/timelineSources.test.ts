import { describe, expect, it } from "vitest";
import type { TranscriptRecord } from "../../../support/model/types";
import { buildTimelineEntries } from "./timelineSources";
import { UAMY_TIMELINE_EVENTS } from "./timelineEvents";
import { layoutTimeline } from "../../../utils/features/editorial/timeline/layout/timelineLayout";

const record = (id: string, date = "2020-03-15"): TranscriptRecord => ({ id, date, title: "Interview", text: "Summary", type: "Video", length: 300,
  transcript: "<p>Full transcript</p>", datetime: "", created: "", updated: "" });

describe("combined timeline sources", () => {
  it("includes every transcript beyond an old date window or page-sized limit", () => {
    const records = Array.from({ length: 601 }, (_, index) => record(String(index)));
    const { entries, undated } = buildTimelineEntries(records);
    expect(entries).toHaveLength(UAMY_TIMELINE_EVENTS.length + 601);
    expect(undated).toEqual([]);
    const layout = layoutTimeline(entries, "2026-10-03", 12);
    expect(layout.events.filter(entry => entry.event.transcript)).toHaveLength(601);
    expect(layout.events.find(entry => entry.event.transcript)?.event.when).toEqual({ kind: "day", date: "2020-03-15" });
    expect(layout.rows.length).toBe(Math.ceil(entries.length / 12));
    expect(entries.find(entry => entry.id === "transcript:600")?.transcript?.transcript).toBe("<p>Full transcript</p>");
  });
  it("keeps distinct transcripts on the same date and exposes undated records", () => {
    const a = record("a", "2026-10-03 01:00:00.000Z");
    const { entries, undated } = buildTimelineEntries([a, a, record("b", a.date), record("c", "")]);
    expect(entries.filter(entry => entry.transcript)).toHaveLength(2);
    expect(entries.find(entry => entry.transcript?.id === "a")?.when).toEqual({ kind: "day", date: "2026-10-02" });
    expect(undated.map(record => record.id)).toEqual(["c"]);
  });
  it("accepts future sources with stable identities and precise temporal ranges", () => {
    const extra = { id: "custom:1", title: "New milestone", certainty: "target" as const, when: { kind: "year" as const, year: 2035 } };
    const { entries } = buildTimelineEntries([], [extra, extra]);
    expect(entries.filter(entry => entry.id === extra.id)).toEqual([extra]);
    expect(layoutTimeline(entries, "2026-10-03", 12).events.at(-1)?.event).toEqual(extra);
  });
});

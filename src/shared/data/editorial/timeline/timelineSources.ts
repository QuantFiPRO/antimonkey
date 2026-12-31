import type { TranscriptRecord } from "../../../support/model/types";
import { etDayKey } from "../../../utils/market/sessions/prices/history/closeOnDate";
import { assertTimelineWhen, UAMY_TIMELINE_EVENTS, type UamyTimelineEvent } from "./timelineEvents";

export interface TimelineEntry extends UamyTimelineEvent {
  id: string;
  transcript?: TranscriptRecord;
}

/** Each source supplies stable identities and explicit dates. The layout grows
 * with the combined list; additional sources need no hard-coded year window.
 */
export function buildTimelineEntries(transcripts: readonly TranscriptRecord[], additional: readonly TimelineEntry[] = []) {
  const entries: TimelineEntry[] = UAMY_TIMELINE_EVENTS.map((event, index) => ({ ...event, id: `catalyst:${index}` }));
  const undated: TranscriptRecord[] = [];
  const seen = new Set<string>();
  for (const transcript of transcripts) {
    if (seen.has(transcript.id)) continue;
    seen.add(transcript.id);
    const when = { kind: "day", date: etDayKey(transcript.date) } as const;
    try { assertTimelineWhen(when); } catch { undated.push(transcript); continue; }
    entries.push({ id: `transcript:${transcript.id}`, when, certainty: "confirmed",
      title: transcript.title || "Transcript", detail: transcript.text, transcript });
  }
  for (const entry of additional) {
    assertTimelineWhen(entry.when);
    if (!entries.some(existing => existing.id === entry.id)) entries.push(entry);
  }
  return { entries, undated };
}

import type { TranscriptRecord } from "../../../../../support/model/types";
import { REFERENCE_TRANSCRIPT_WORDS } from "../../../../../data/editorial/transcripts/transcriptReferenceWords";

type LengthFields = Pick<TranscriptRecord, "id" | "type" | "length" | "transcript">;

/** Link-only records ("Source Reference") point at a licensed transcript and
 *  carry no text of their own. */
export function isLinkedTranscript(t: Pick<TranscriptRecord, "type">): boolean {
  return t.type?.trim().toLowerCase() === "source reference";
}

/** Words to measure a transcript by: the stored count; for a link-only record,
 *  its source transcript's counted words; otherwise the record's own text. */
export function transcriptWordCount(t: LengthFields): number {
  if (t.length > 0) return t.length;
  if (isLinkedTranscript(t)) return REFERENCE_TRANSCRIPT_WORDS[t.id] ?? 0;
  const text = (t.transcript || "").replace(/<[^>]*>/g, " ").replace(/&[a-z]+;/gi, " ");
  return text.split(/\s+/).filter(Boolean).length;
}

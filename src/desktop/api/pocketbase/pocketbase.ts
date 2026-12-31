import { pocketBaseFetch } from "./pocketbaseAuth";
import type { LeadershipRecord,LeadershipDraft,EcosystemRecord,ProjectRecord,TranscriptRecord } from "../../../shared/support/model/types";
import type { ExecutiveCompensationRecord } from "../../../shared/utils/market/people/leadership/leadershipMetrics";
import { transcriptWordCount } from "../../../shared/utils/features/editorial/transcripts/dates/transcriptLength";

import { deleteRecord, pbFetch, pocketBaseUrl, requirePocketBase } from "./pocketbaseRecords";
export { pocketBaseUrl, requirePocketBase } from "./pocketbaseRecords";

// ─── Leadership ──────────────────────────────────────────────────────────────

const LEADERSHIP_COLLECTION = "uamy_leadership";

/**
 * Without a PocketBase (ANTIMONKEY_PB_URL) these lists come read-only from the
 * bundled copy in public/data/desktop (scripts/web/data/refresh-bundled-data.mjs).
 */
async function bundledRecords<T>(name: string): Promise<T[]> {
  const response = await fetch(`/data/desktop/${name}.json`);
  if (!response.ok) throw new Error(`Bundled ${name} data is missing (HTTP ${response.status}).`);
  const records: unknown = await response.json();
  if (!Array.isArray(records)) throw new Error(`Bundled ${name} data is not a list.`);
  return records as T[];
}

export function fetchLeadership(): Promise<LeadershipRecord[]> {
  if (!pocketBaseUrl()) {
    return bundledRecords<Omit<LeadershipRecord, "notes">>("leadership").then(rows => rows.map(row => ({ ...row, notes: "" })));
  }
  return pbFetch<LeadershipRecord>(LEADERSHIP_COLLECTION, "sort=joined&perPage=200");
}

export function fetchLeadershipCompensation(): Promise<ExecutiveCompensationRecord[]> {
  const params = new URLSearchParams({
    filter: 'symbol = "UAMY"', sort: "-fiscal_year,-source_filing_date", perPage: "100",
    fields: "id,symbol,exec_name,fiscal_year,total,source_filing_date,source_url",
  });
  if (!pocketBaseUrl()) return bundledRecords<ExecutiveCompensationRecord>("executive-comp");
  return pbFetch<ExecutiveCompensationRecord>("executive_comp", params.toString(), true);
}

export async function createLeadership(draft: LeadershipDraft): Promise<LeadershipRecord | null> {
  try {
    const url = `${requirePocketBase()}/api/collections/${LEADERSHIP_COLLECTION}/records`;
    const res = await pocketBaseFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(draft),
    });
    if (res.status !== 200 && res.status !== 201) {
      const body = await res.text();
      console.error(`[PB] create ${LEADERSHIP_COLLECTION} HTTP ${res.status}:`, body.slice(0, 300));
      return null;
    }
    return (await res.json()) as LeadershipRecord;
  } catch (e) {
    console.error(`[PB] create ${LEADERSHIP_COLLECTION} FAILED:`, e);
    return null;
  }
}

export async function updateLeadership(
  id: string,
  patch: Partial<LeadershipDraft>,
): Promise<LeadershipRecord | null> {
  try {
    const url = `${requirePocketBase()}/api/collections/${LEADERSHIP_COLLECTION}/records/${id}`;
    const res = await pocketBaseFetch(url, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.status !== 200) {
      const body = await res.text();
      console.error(`[PB] update ${LEADERSHIP_COLLECTION} HTTP ${res.status}:`, body.slice(0, 300));
      return null;
    }
    return (await res.json()) as LeadershipRecord;
  } catch (e) {
    console.error(`[PB] update ${LEADERSHIP_COLLECTION} FAILED:`, e);
    return null;
  }
}

export const deleteLeadership = (id: string) => deleteRecord(LEADERSHIP_COLLECTION, id);

export function fetchEcosystem(): Promise<EcosystemRecord[]> {
  if (!pocketBaseUrl()) return bundledRecords<EcosystemRecord>("offtake");
  return pbFetch<EcosystemRecord>("uamy_offtake", "perPage=200");
}

export function fetchProjects(): Promise<ProjectRecord[]> {
  return pbFetch<ProjectRecord>("uamy_projects", "sort=-percent_complete&perPage=50");
}

export async function fetchTranscripts(signal?: AbortSignal): Promise<TranscriptRecord[]> {
  try {
    return await pbFetch<TranscriptRecord>("uamy_transcripts", "sort=-date,id&perPage=500", true, { signal, timeoutMs: 15_000 });
  } catch (error) {
    if (signal?.aborted) throw error;
    console.warn("[PB] Retrying transcript history after a failed read:", error);
    return pbFetch<TranscriptRecord>("uamy_transcripts", "sort=-date,id&perPage=500", true, { signal, timeoutMs: 15_000 });
  }
}

export async function fetchTranscriptById(id: string, signal?: AbortSignal): Promise<TranscriptRecord> {
  const escaped = id.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const params = new URLSearchParams({ filter: `id="${escaped}"`, perPage: "1" });
  const records = await pbFetch<TranscriptRecord>("uamy_transcripts", params.toString(), false, { signal, timeoutMs: 15_000 });
  if (!records[0]) throw new Error("Transcript was not found.");
  return records[0];
}

export async function fetchTranscriptIndex(signal?: AbortSignal): Promise<TranscriptRecord[]> {
  const params = new URLSearchParams({ sort: "-date,id", perPage: "500", fields: "id,title,text,type,date,datetime,length,created,updated" });
  const records = await pbFetch<TranscriptRecord>("uamy_transcripts", params.toString(), true, { signal, timeoutMs: 15_000 });
  const missing = records.filter(record => !(record.length > 0) && record.type?.trim().toLowerCase() !== "source reference");
  const details: TranscriptRecord[] = [];
  let next = 0;
  let failed = false;
  const worker = async () => {
    while (!failed && next < missing.length) {
      const record = missing[next++];
      try { details.push(await fetchTranscriptById(record.id, signal)); }
      catch (error) { failed = true; throw error; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, missing.length) }, worker));
  const counts = new Map(details.map(record => [record.id, transcriptWordCount(record)]));
  return records.map(record => ({ ...record, transcript: "", length: counts.get(record.id) ?? record.length }));
}

export { type TimelineImageUpload, type TimelineImageChange, fetchTimeline, createTimelineEvent, updateTimelineEvent, deleteTimelineEvent, timelineImageUrl, timelineSaveError } from "./pocketbaseTimeline";

import type { LeadershipRecord } from "../../../../support/model/types";

export const LEADERSHIP_GROUPS = [
  "Board of Directors",
  "Executive Leadership",
  "Operations",
  "Founder & Historical",
  "Other",
] as const;

export type LeadershipGroup = (typeof LEADERSHIP_GROUPS)[number];

// These are directory assignments, not a claim that an appointment is current.
// Keep existing roster membership and order independently of joined dates.
const DEFAULT_MEMBERS: Record<Exclude<LeadershipGroup, "Other">, string[]> = {
  "Executive Leadership": [
    "Shawn Winkler", "Rick Isaak", "John Gustavsen", "Aaron Tenesch",
    "Jonathan Miller", "Leo Jackson", "Rod Blakestad", "Rebecca Gower",
    "Rachel Hubert",
  ],
  "Board of Directors": [
    "Gary C Evans", "Lloyd Joseph Bardswich", "General Jack Keane",
    "Blaise A Aguirre", "Michael A. McManus", "Joseph A. Carrabba",
    "Jon R. Marinelli",
  ],
  Operations: ["Melissa Pagen", "Fred Pete Bunger", "Jeffrey Fink"],
  "Founder & Historical": ["Russ C Lawrence", "Al Dugan"],
};

const legacyGroupNames: Record<string, LeadershipGroup> = {
  Leadership: "Executive Leadership",
  "BRZ / Zeolite Operations": "Operations",
};

const normalizeName = (name: string) => name.toLowerCase().replace(/[.]/g, "").replace(/\s+/g, " ").trim();

const defaults = new Map<string, LeadershipGroup>();
const rank = new Map<string, number>();
for (const group of LEADERSHIP_GROUPS) {
  if (group === "Other") continue;
  DEFAULT_MEMBERS[group].forEach((name, index) => {
    defaults.set(normalizeName(name), group);
    rank.set(normalizeName(name), index);
  });
}

export function isGaryEvans(person: LeadershipRecord): boolean {
  return normalizeName(person.name) === "gary c evans";
}

export function normalizeLeadershipGroup(value: string | undefined): LeadershipGroup | null {
  if (!value) return null;
  if (LEADERSHIP_GROUPS.some((group) => group === value)) return value as LeadershipGroup;
  return legacyGroupNames[value] ?? null;
}

export function leadershipGroupOf(
  person: LeadershipRecord,
  overrides: Record<string, string>,
): LeadershipGroup {
  if (isGaryEvans(person)) return "Board of Directors";
  return normalizeLeadershipGroup(overrides[person.id])
    ?? defaults.get(normalizeName(person.name))
    ?? "Other";
}

export function leadershipMatches(person: LeadershipRecord, query: string): boolean {
  const needle = query.trim().toLocaleLowerCase();
  return !needle || person.name.toLocaleLowerCase().includes(needle)
    || person.position.toLocaleLowerCase().includes(needle);
}

export function groupLeadership(
  records: LeadershipRecord[],
  overrides: Record<string, string>,
  query = "",
): Array<{ title: LeadershipGroup; members: LeadershipRecord[] }> {
  const buckets = new Map<LeadershipGroup, LeadershipRecord[]>(
    LEADERSHIP_GROUPS.map((title) => [title, []]),
  );
  for (const person of records) {
    if (leadershipMatches(person, query)) {
      buckets.get(leadershipGroupOf(person, overrides))!.push(person);
    }
  }
  return LEADERSHIP_GROUPS.map((title) => ({
    title,
    members: buckets.get(title)!.sort((a, b) =>
      (rank.get(normalizeName(a.name)) ?? Number.MAX_SAFE_INTEGER)
      - (rank.get(normalizeName(b.name)) ?? Number.MAX_SAFE_INTEGER)
      || a.name.localeCompare(b.name)),
  }));
}

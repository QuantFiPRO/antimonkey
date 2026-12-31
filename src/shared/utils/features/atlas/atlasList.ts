import { ATLAS_COUNTRY_LABEL, operatorOf, type AtlasSite } from "../../../data/atlas/atlas";

/** The rail search's words: lower-cased, split on whitespace, empty for a blank query. */
export function atlasQueryWords(query: string): string[] {
  return query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
}

/** Every word must appear somewhere in the site's names, place, operator or commodities. */
export function atlasSiteMatches(site: AtlasSite, words: readonly string[]): boolean {
  if (!words.length) return true;
  const operator = operatorOf(site);
  const text = [site.name, site.short, site.country, ATLAS_COUNTRY_LABEL[site.country], site.admin, site.locality, operator.name, operator.ticker, ...site.commodities]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase();
  return words.every((word) => text.includes(word));
}

/**
 * The first `limit` rows across the rail's groups, in draw order. Each group
 * keeps its full `sites` (so its header counts everything) and gains `rows`,
 * the part drawn now; a group past the limit is left out until "show more".
 */
export function visibleGroups<T extends { sites: readonly unknown[] }>(
  groups: readonly T[],
  limit: number,
): Array<T & { rows: T["sites"] }> {
  let budget = Math.max(0, limit);
  return groups.flatMap((group) => {
    if (budget <= 0) return [];
    const rows = group.sites.slice(0, budget) as T["sites"];
    budget -= rows.length;
    return [{ ...group, rows }];
  });
}

/** localStorage key for the site rail's folded state ("1" folded, "0" open). */
export const ATLAS_PANEL_COLLAPSED_KEY = "antimonkey:atlas:panelCollapsed";

/**
 * Whether the site rail starts folded. A first visit (nothing stored) opens on
 * the full-width map; a reader who has opened or folded the rail keeps that
 * choice, so a saved "0" still opens it.
 */
export function atlasPanelStartsCollapsed(stored: string | null): boolean {
  return stored !== "0";
}

/**
 * The rail after a pick. Choosing a site — a marker, a fanned-out marker, a
 * row, a related site — opens a folded rail so its readout shows at once;
 * clearing the selection leaves the rail as the reader set it. The page never
 * stores this, so the saved choice still decides how the next visit starts.
 */
export function atlasPanelCollapsedAfterPick(collapsed: boolean, picked: boolean): boolean {
  return picked ? false : collapsed;
}

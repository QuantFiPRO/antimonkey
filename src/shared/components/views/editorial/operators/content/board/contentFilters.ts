import type { ContentIdea } from "../../../../../../support/model/types";
import { pinnedFirst } from "../../../../../../../desktop/api/content/content";
import { extractTags, searchHaystack } from "../../../../../../utils/features/editorial/content/text/noteText";

export const SORT_KEY = "antimonkey:content:sort";

export type SortMode = "manual" | "newest" | "oldest" | "az";

export const SORT_LABELS: Record<SortMode, string> = {
  manual: "My order",
  newest: "Newest first",
  oldest: "Oldest first",
  az: "A → Z",
};

export const VISIBILITY_KEY = "antimonkey:content:visibility";

/** Which notes the board shows: only the private ones, all of them, or only those published to the web. */
export type VisibilityMode = "private" | "both" | "public";

export const VISIBILITY_LABELS: Record<VisibilityMode, string> = { private: "Private", both: "Both", public: "Public" };
export const NEXT_VISIBILITY: Record<VisibilityMode, VisibilityMode> = { private: "both", both: "public", public: "private" };

export function matchesVisibility(idea: ContentIdea, mode: VisibilityMode): boolean {
  return mode === "both" || (idea.isPublic === true) === (mode === "public");
}

export function sortIdeas(list: ContentIdea[], mode: SortMode): ContentIdea[] {
  if (mode === "manual") return list;
  const compare = (a: ContentIdea, b: ContentIdea) => {
    if (mode === "az") return (a.text || a.attachment?.name || "").localeCompare(b.text || b.attachment?.name || "");
    const delta = new Date(b.created).getTime() - new Date(a.created).getTime();
    return mode === "newest" ? delta : -delta;
  };
  return pinnedFirst([...list].sort(compare));
}

export function matchesFilter(idea: ContentIdea, query: string, tag: string): boolean {
  if (tag && !extractTags(idea.text, idea.description).includes(tag)) return false;
  if (!query) return true;
  return searchHaystack(idea.text, idea.description, idea.attachment?.name, idea.attachment?.preview).includes(query);
}

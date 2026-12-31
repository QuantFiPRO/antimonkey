import type { ContentIdea } from "../../../model/types";
import { searchHaystack } from "../../../../utils/features/editorial/content/text/noteText";

/** Keep a clicked tag visible and clearable in the existing search field. */
export function noteSearchValue(query: string, tag: string): string {
  return tag ? `#${tag}${query ? ` ${query}` : ""}` : query;
}

export function editNoteSearch(value: string, tag: string): { query: string; tag: string } {
  const prefix = `#${tag}`;
  return tag && (value === prefix || value.startsWith(`${prefix} `))
    ? { query: value.slice(prefix.length).trimStart(), tag }
    : { query: value, tag: "" };
}

function isPublicNote(idea: ContentIdea): boolean {
  return idea.isPublic === true;
}

export function publicNotes(ideas: ContentIdea[]): ContentIdea[] {
  return ideas.filter(isPublicNote);
}

export function notesMatching(ideas: ContentIdea[], query: string): ContentIdea[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return ideas;
  return ideas.filter((idea) =>
    searchHaystack(idea.text, idea.description, idea.attachment?.name, idea.attachment?.preview).includes(needle),
  );
}

/**
 * The pages that exist on antimonkey.app — the one list both builds read.
 *
 * The public build takes its navigation and its hash routes from here, and the
 * desktop sidebar marks every page that is NOT listed with a red dot
 * (`desktopOnly` in constants.ts). A page joins the web by being added here; a
 * desktop page that is never added stays desktop-only, dot included, with
 * nothing else to keep in step. `PublicApp` renders the listed pages whose views
 * are already in the public bundle.
 *
 * Nothing here may name a desktop-only page: this module ships in the public
 * bundle, so the private pages are defined by absence.
 */
export const PUBLIC_PAGES = [
  { id: "dashboard", label: "Dashboard" },
  { id: "calendar", label: "Calendar" },
  { id: "transcripts", label: "Transcripts" },
  { id: "projects", label: "Projects" },
  { id: "historical", label: "Historical" },
  { id: "financials", label: "Financials" },
  { id: "antimony", label: "Antimony" },
  { id: "atlas", label: "Atlas" },
  { id: "foundry", label: "Foundry" },
  { id: "timeline", label: "Timeline" },
  { id: "notes", label: "Notes" },
] as const;

export type PublicPageId = (typeof PUBLIC_PAGES)[number]["id"];

const DEFAULT_PUBLIC_PAGE: PublicPageId = "dashboard";

export function isPublicPage(id: string): id is PublicPageId {
  return PUBLIC_PAGES.some((page) => page.id === id);
}

/** `#timeline` → `timeline`. Anything that is not a public page lands on the default. */
export function publicPageFromHash(hash: string): PublicPageId {
  const id = hash.replace(/^#/, "").toLowerCase();
  return isPublicPage(id) ? id : DEFAULT_PUBLIC_PAGE;
}

import { isPublicPage } from "../../../public/shell/publicPages";

/** Desktop navigation only. Never import this list into the public build. */
const PAGES = [
  { id: "dashboard", label: "Dashboard", icon: "grid" },
  { id: "calendar", label: "Calendar", icon: "calendar" },
  { id: "board", label: "Leadership", icon: "kanban" },
  { id: "transcripts", label: "Transcripts", icon: "mic" },
  { id: "projects", label: "Projects", icon: "hammer" },
  { id: "historical", label: "Historical", icon: "trending-up" },
  { id: "financials", label: "Financials", icon: "financials" },
  { id: "deliveries", label: "Deliveries", icon: "truck", badge: "NEW" },
  { id: "offtake", label: "Offtake", icon: "handshake" },
  { id: "antimony", label: "Antimony", icon: "element", badge: "NEW" },
  { id: "tollbooth", label: "Tollbooth", icon: "tollbooth", badge: "NEW" },
  { id: "atlas", label: "Atlas", icon: "globe" },
  { id: "foundry", label: "Foundry", icon: "furnace" },
  { id: "timeline", label: "Timeline", icon: "timeline", badge: "NEW" },
  { id: "notes", label: "Notes", icon: "lightbulb" },
  { id: "options-flow", label: "Options", icon: "layers", badge: "NEW" },
];

export const NAV_ITEMS = PAGES.map(item => ({ ...item, desktopOnly: !isPublicPage(item.id) }));

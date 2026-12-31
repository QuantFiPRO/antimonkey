/**
 * What the public build renders for each page in PUBLIC_PAGES.
 *
 * The record is keyed by `PublicPageId`, so a page declared web-enabled in
 * publicPages.ts without a view here is a type error: navigation and
 * renderability cannot drift apart. Shared views use the public page provider;
 * Financials uses the audited bundled snapshot. None reads the desktop data layer.
 */
import type { ReactNode } from "react";
import { IconGrid, IconMic, IconTrendingUp, IconHammer, IconCalendar, IconGlobe, IconTimeline, IconNotes, IconFurnace, IconFinancials, IconElementPrice } from "../../shared/components/shell/navigation/icons/SharedNavIcons";
import { Foundry } from "../../shared/components/views/editorial/foundry/Foundry";
import { Atlas } from "../../shared/components/views/atlas/Atlas";
import { AntimonyPage } from "../../shared/components/views/market/historical/antimony/AntimonyPage";
import { Calendar } from "../../shared/components/views/calendar/Calendar";
import { Historical } from "../../shared/components/views/market/historical/Historical";
import { Projects } from "../../shared/components/views/editorial/research/projects/Projects";
import { Timeline } from "../../shared/components/views/editorial/research/timeline/Timeline";
import { Transcripts } from "../../shared/components/views/editorial/research/transcripts/Transcripts";
import type { PublicPageId } from "./publicPages";
import { PublicDashboard } from "../markets/dashboard/PublicDashboard";
import { NotesPage } from "../notes/NotesPage";
import { FinancialsPage } from "../markets/market/FinancialsPage";

const TICKER = "UAMY";

export interface PublicPageView {
  icon: ReactNode;
  view: ReactNode;
}

export const PUBLIC_PAGE_VIEWS: Record<PublicPageId, PublicPageView> = {
  dashboard: { icon: <IconGrid />, view: <PublicDashboard /> },
  calendar: { icon: <IconCalendar />, view: <Calendar /> },
  transcripts: { icon: <IconMic />, view: <Transcripts /> },
  projects: { icon: <IconHammer />, view: <Projects /> },
  historical: { icon: <IconTrendingUp />, view: <Historical symbol={TICKER} /> },
  financials: { icon: <IconFinancials />, view: <FinancialsPage /> },
  antimony: { icon: <IconElementPrice />, view: <AntimonyPage /> },
  atlas: { icon: <IconGlobe />, view: <Atlas /> },
  timeline: { icon: <IconTimeline />, view: <Timeline /> },
  foundry: { icon: <IconFurnace />, view: <Foundry /> },
  notes: { icon: <IconNotes />, view: <NotesPage /> },
};

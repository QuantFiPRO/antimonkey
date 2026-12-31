import type { ReactNode } from "react";
import { ParticleBackground } from "./ParticleBackground";
import { DotFieldBackground } from "./DotFieldBackground";
import "../../../styles/shell/motion/backgrounds.css";

/**
 * The page-background contract.
 *
 * Each build hands AppShell exactly one background node for the page on
 * screen (or none), so only the active page's effect is ever mounted: leaving
 * a page unmounts its background, which stops its timers and frame loop and
 * releases its WebGL context before the next one starts. Every background is
 * a `.page-background` (backgrounds.css): behind the page, inside the panel,
 * never hit-testable. Each one resizes with the panel, honours reduced
 * motion, and has a static stand-in when WebGL is unavailable.
 *
 * This module holds the pages both builds share, so it may import nothing
 * private. Desktop-only pages can choose a bare panel or supply their own
 * background.
 */

/**
 * Pages that sit on the bare panel black. Historical's lower-left shimmer
 * pulled the eye away from its table, so it went back to solid black
 * (2026-10-09).
 */
const BARE = new Set(["dashboard", "deliveries", "calendar", "transcripts", "historical", "financials", "antimony", "foundry", "timeline", "options-flow"]);

export function sharedPageBackground(page: string): ReactNode {
  switch (page) {
    case "projects":
      return <DotFieldBackground key="projects" />;
    default:
      return BARE.has(page) ? null : <ParticleBackground key="particles" />;
  }
}

import { constructionAt, constructionNote, CONSTRUCTION_LABEL, miningAt } from "../../../operations/construction/construction";
import type { ReactNode } from "react";
import { ZONES, type FoundrySelection, type ZoneId } from "../../../procedural/terrain/layout/layout";
import { capacityLabel } from "./copy";
import type { FurnaceDisplay } from "../../../procedural/plant/plant";
import type { FoundryState } from "../../../operations/types";
import type { FoundrySceneMode } from "../../../procedural/scene/state/sceneMode";
import { BLENDER_ACTIVITY_LIMITATIONS } from "../../../blender/scene/blenderNotes";

export type Inspection = Exclude<FoundrySelection, null>;
/**
 * One or two plain sentences per area: what it is and what it does. Where a building's role is
 * a reading of the photographs rather than a record, the note says "likely"; the general limits
 * of the reconstruction live once, under "About this view", instead of in every note.
 */
const ZONE_NOTES: Record<ZoneId, string> = {
  mining: "Stibnite Hill lies a short drive from the plant; it is drawn here on the hillside at a compressed distance.",
  receiving: "Truck scale and unloading on the upper yard, where inbound feed arrives.",
  "raw-yard": "Purchased feed waits here in white bulk bags on pallets.",
  "flake-store": "Likely flake storage: metallic flake kept apart from ore until it is charged.",
  preparation: "Feed is sized and blended here before it is charged to the furnaces.",
  legacy: "The original smelter. The vessel drawn inside stands for its process.",
  smelting: "The nine-furnace expansion.",
  refining: "Refining kettles between the furnaces and the casting line.",
  casting: "Moulds and cooling at the end of the line.",
  finished: "Finished antimony waiting for dispatch.",
  dispatch: "Finished antimony is loaded for delivery here.",
  offgas: "Fume ducts, baghouse and stack serving the furnaces.",
  support: "Offices, laboratory, maintenance shop and parking on the lower yard.",
  downslope: "A long building stepping down the slope from the process bench. Likely the site's gravity-fed incline.",
};
const BLENDER_ZONE_NOTES: Partial<Record<ZoneId, string>> = {
  receiving: "Receiving yard beside the access lane, by the site's pale storage silo.",
  preparation: "Likely feed preparation: sizing and blending feed before it reaches the furnaces.",
  legacy: "The original smelter building, as photographed. The vessel shown inside stands for its process.",
  refining: "Likely refining: kettles that clean the metal between the furnaces and casting.",
  casting: "Casting and cooling, the last step before finished stock.",
  dispatch: "Loading and dispatch beside the yard.",
  offgas: "Exhaust and fume handling: the filter housing, stack and ducting on the USAC building.",
  support: "Probable support buildings: offices, workshop and storage, including the two red barns.",
  downslope: "The long gallery stepping down the hillside, with a headhouse and a small hut above it. Likely a gravity belt carrying material down to the plant.",
};
/** The view's general limits, said once (the fallbacks are drawings, not the photographic model). */
export const ABOUT_THIS_VIEW: Record<FoundrySceneMode, string> = {
  blender: "Built from aerial photographs of the site. Interiors, equipment layout and site activity show how the plant works; they are not production volumes, inventory, staffing or furnace use.",
  procedural: "An illustrative drawing of the site. Layout, equipment, trucks and bag counts show how the plant works; they are not a survey, inventory, shipments or furnace use.",
  plan: "An illustrative plan of the site. Areas and routes show how the plant works; they are not a survey, inventory, shipments or furnace use.",
};
export function FoundryInspector({ inspection, state, display, at = state.at, environment = "procedural", onClose }: {
  inspection: Inspection; state: FoundryState; display: FurnaceDisplay; at?: number; environment?: FoundrySceneMode; onClose: () => void;
}) {
  let title = "", body: ReactNode = null;
  if (inspection.kind === "furnace") {
    title = `Furnace ${inspection.id}`;
    body = <dl>
      <div><dt>Installed</dt><dd>{display.installed ? `Yes · one of ${display.installed}` : "Not yet reported"}</dd></div>
      <div><dt>Running now</dt><dd className="is-unknown">Not disclosed</dd></div>
      <div><dt>Plant capacity</dt><dd>{state.facilities.expansion.nameplate ? `${capacityLabel(state.facilities.expansion.nameplate)}, with all nine running` : "Not yet stated"}</dd></div>
    </dl>;
  } else if (inspection.kind === "zone") {
    const zone = ZONES[inspection.id];
    title = zone.label;
    body = <><p>{environment === "blender" ? BLENDER_ZONE_NOTES[inspection.id] ?? ZONE_NOTES[inspection.id] : ZONE_NOTES[inspection.id]}</p>{inspection.id === "legacy" && state.facilities.legacy.nameplate && <p>Capacity {capacityLabel(state.facilities.legacy.nameplate)}.</p>}</>;
  }
  if (inspection.kind === "zone" && inspection.id === "smelting") { const construction = constructionAt(at); title = `Expansion · ${CONSTRUCTION_LABEL[construction.phase]}`; body = <p>{constructionNote(construction)}</p>; }
  if (inspection.kind === "zone" && inspection.id === "mining") {
    const mine = miningAt(at);
    title = `Stibnite Hill · ${mine.status}`;
    body = <><p>{ZONE_NOTES.mining}</p><p>Its ore goes to {mine.destination}, never straight into this smelter.</p>
      <p>Montana DEQ approved the plan on October 2, 2025; work began October 7 and a hydraulic hammer arrived October 8. Work stopped for the winter in early November and restarted after the April 2, 2026 announcement.</p></>;
  }
  return <section className="foundry-inspector" aria-label={`${title} detail`}>
    <button type="button" onClick={onClose} aria-label="Close detail">×</button>
    <h3>{title}</h3>{body}
    <details className="foundry-provenance"><summary>About this view</summary>
      <p>{ABOUT_THIS_VIEW[environment]}</p>
      {environment === "blender" && <ul>{BLENDER_ACTIVITY_LIMITATIONS.map(item => <li key={item}>{item}</li>)}</ul>}
    </details>
  </section>;
}

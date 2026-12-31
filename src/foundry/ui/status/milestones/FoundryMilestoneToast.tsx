import { useState, type CSSProperties } from "react";
import { motion } from "motion/react";
import { FOUNDRY_SOURCES } from "../../../../shared/data/foundryLedger";
import { evidenceLabel } from "../readouts/copy";
import { dlaMonthlyRequirements, DLA_SCENARIO_ASSUMPTIONS } from "../../../operations/production/contracts/dlaScenario";
import { milestonePhoto, type MilestonePhoto } from "./milestonePhotos";
import { dateLabel, isPlanned } from "../../../operations/production/model";
import type { HistoricalEvent } from "../../../operations/types";

export interface FoundryMilestoneToastProps {
  readonly event: HistoricalEvent;
  /** Same-day companions, listed under "Also this day". */
  readonly also: readonly HistoricalEvent[];
  readonly reduced: boolean;
  readonly onDismiss: () => void;
  readonly onExplore?: () => void;
  /** Width of a text notice, and of a notice that carries a photograph (overlay.ts). */
  readonly width: number;
  readonly photoWidth: number;
  /** Defaults to the manifest's photograph for this milestone, when the build bundled one. */
  readonly photo?: MilestonePhoto | null;
}

const accelerated = dlaMonthlyRequirements(24);
const fiveYear = dlaMonthlyRequirements(60);
const thousandLb = (pounds: number) => `${Math.round(pounds / 1_000).toLocaleString("en-US")},000 lb`;
const percent = (fraction: number) => `${Math.round(fraction * 100)}%`;

function DlaAcceleration({ onExplore }: { onExplore?: () => void }) {
  const { oreGrade, flotationRecovery, refiningRecovery, equipmentUtilization, ingotCapacityShare, referenceLoadLb } = DLA_SCENARIO_ASSUMPTIONS;
  return <details className="foundry-dla-scenario" onToggle={event => { if (event.currentTarget.open) onExplore?.(); }}>
    <summary>DLA scenario · {thousandLb(accelerated.ingotLb)}/month over two years</summary>
    <section tabIndex={0} aria-label="Operating assumptions and sources">
      <p>Evans discusses a two-year pace at 7:58. Spreading the filed estimate of 6.69 million lb of ingots evenly over five years averages {thousandLb(fiveYear.ingotLb)}/month. Two years requires 2.5× that pace. The contract sets a $245M ceiling and a five-year ordering window. Actual quantities depend on delivery orders.</p>
      <p>At an assumed {percent(refiningRecovery)} refining recovery, that pace needs about {thousandLb(accelerated.smelterFeedSbLb)} of contained antimony at the smelter each month. An ore-only case at {percent(oreGrade)} Sb and {percent(flotationRecovery)} flotation recovery would require about {Math.round(accelerated.oreOnlyLb / 2_000).toLocaleString("en-US")} US short tons of ore each month. Radersburg's stated nameplate is 150+ tons of ore per day, with the ton basis undisclosed. Available ore, mill uptime, assayed purchased feed and landed Bolivian flake determine the mix. Nolan Creek's bulk shipment is pending confirmation.</p>
      <p>At an assumed {percent(equipmentUtilization)} equipment utilization and {percent(ingotCapacityShare)} allocation to DLA ingots, the implied full-rate finished capacity is about {thousandLb(accelerated.finishedCapacityLb)}/month. The published smelter nameplates cover several product lines. Actual utilization and recoveries are undisclosed.</p>
      <p>Delivery would average about {Math.round(accelerated.loadEquivalents)} equivalents of a {referenceLoadLb.toLocaleString("en-US")} lb load per month. Lots require testing and release before shipping, with depot deliveries scheduled at least 21 days ahead and formal acceptance after receipt.</p>
      <p>
        <a href={FOUNDRY_SOURCES.theLine.url} target="_blank" rel="noopener noreferrer">The Line, Episode 167 ↗</a> ·{" "}
        <a href={FOUNDRY_SOURCES.dlaContract.url} target="_blank" rel="noopener noreferrer">Filed DLA contract ↗</a> ·{" "}
        <a href={FOUNDRY_SOURCES.september.url} target="_blank" rel="noopener noreferrer">Q3 shipments ↗</a> ·{" "}
        <a href={FOUNDRY_SOURCES.hill.url} target="_blank" rel="noopener noreferrer">Stibnite haul ↗</a> ·{" "}
        <a href={FOUNDRY_SOURCES.deck.url} target="_blank" rel="noopener noreferrer">Mill nameplate ↗</a>
      </p>
    </section>
  </details>;
}

/**
 * The milestone notice. A few milestones carry the photograph published with them: a small
 * exhibit on the left, date, title and detail on the right, credit underneath. Without one,
 * or if the image cannot load, it is the text notice exactly as before.
 */
export function FoundryMilestoneToast({ event, also, reduced, onDismiss, onExplore, width, photoWidth, photo = milestonePhoto(event.id) }: FoundryMilestoneToastProps) {
  const [failed, setFailed] = useState(false);
  const shown = photo && !failed ? photo : null;
  const text = <>
    <div><span>{isPlanned(event) || event.sourceId === "theLine" ? `${evidenceLabel(event.evidence)} · ` : ""}{dateLabel(event.when)}</span><button type="button" onClick={onDismiss} aria-label="Dismiss milestone">×</button></div>
    <h3>{event.title}</h3><p>{event.detail}</p>
    {event.sourceId === "theLine" && <DlaAcceleration onExplore={onExplore} />}
    {also.length > 0 && <p className="foundry-toast-also"><span>Also this day</span>{also.map(item => item.title).join(" · ")}</p>}
  </>;
  // Each notice keeps its own width through its exit, so a photograph never reflows as it fades.
  // A short panel hides the photograph (foundry.css) and the notice returns to the text width.
  const style = shown ? { width: photoWidth, "--foundry-toast-text-width": `${width}px` } as CSSProperties : { width };
  return <motion.div className={shown ? "foundry-toast has-photo" : "foundry-toast"} style={style}
    initial={{ opacity: 0, y: reduced ? 0 : -8, scale: reduced ? 1 : 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: reduced ? 0 : -6 }}
    transition={{ duration: reduced ? 0 : 0.26, ease: [0.22, 1, 0.36, 1] }}>
    {shown ? <>
      <figure className="foundry-toast-photo" title={`${shown.caption} · ${shown.credit}`}>
        <img src={shown.url} alt={shown.alt} loading="lazy" decoding="async" onError={() => setFailed(true)}
          style={{ objectPosition: shown.focus, transformOrigin: shown.focus, transform: shown.zoom && shown.zoom !== 1 ? `scale(${shown.zoom})` : undefined }} />
      </figure>
      <div className="foundry-toast-text">
        {text}
        <small className="foundry-toast-credit">{shown.caption} · <a href={shown.source.url} target="_blank" rel="noopener noreferrer" title={shown.source.title}>{shown.credit} ↗</a></small>
      </div>
    </> : text}
  </motion.div>;
}

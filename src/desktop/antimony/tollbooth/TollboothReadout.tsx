import { usePageData } from "../../../shared/support/pageData/PageDataContext";
import { BEYOND_SB, type FlowStatus, type LineNodeSpec } from "./tollboothChain";
import { firstParagraph, hostLabel, phaseStatus, projectFor, sourceLinks, type OfftakeRow, type ProjectRow } from "./tollboothLine";
import { fmtIsoDate, primaryRelationship, titleCase } from "./tollboothMarket";
import { NODE_BY_ID, STAGE_LABEL } from "./TollboothSchematic";
import { STATUS_NAME, SourceLink, Stat } from "./tollboothUi";

export type Selection = { kind: "node" | "beyond"; id: string };

interface ReadoutProps {
  selection: Selection;
  projects: readonly ProjectRow[];
  offtake: readonly OfftakeRow[];
  statusById: Map<string, FlowStatus>;
}

export function LineReadout({ selection, projects, offtake, statusById }: ReadoutProps) {
  if (selection.kind === "beyond") {
    const project = projects.find((p) => p.id === selection.id);
    const metal = BEYOND_SB.find((b) => b.id === selection.id)?.metal ?? "";
    return project ? <ProjectReadout key={project.id} project={project} stage={metal} status={phaseStatus(project.phase)} /> : null;
  }
  const node = NODE_BY_ID.get(selection.id);
  if (!node) return null;
  const status = statusById.get(node.id) ?? "planned";
  const partner = node.partnerTicker ? offtake.find((o) => o.Ticker.trim().toUpperCase() === node.partnerTicker) : undefined;
  if (partner) return <PartnerReadout key={node.id} node={node} partner={partner} status={status} />;
  if (node.facts) return <FactsReadout key={node.id} node={node} status={status} />;
  const project = projectFor(node, projects);
  return project ? <ProjectReadout key={node.id} project={project} stage={STAGE_LABEL.get(node.stage) ?? ""} status={status} title={node.title} /> : null;
}

function ReadoutHeader({ title, place, status, label }: { title: string; place: string; status: FlowStatus; label: string }) {
  return (
    <div className="tb-readout-head">
      <h3>{title}</h3>
      <span className="tb-readout-place">{place}</span>
      <span className={`tb-pill is-${status}`}>{label}</span>
    </div>
  );
}

function ProjectReadout({ project, stage, status, title }: { project: ProjectRow; stage: string; status: FlowStatus; title?: string }) {
  const photo = usePageData().projectPictureUrl({ id: project.id, picture: project.picture, collectionId: project.collectionId ?? "" });
  const links = sourceLinks(project.status);
  return (
    <div className={`tb-readout${photo ? " has-photo" : ""}`}>
      {photo && <img className="tb-readout-photo" src={photo} alt={project.project_name} decoding="async" />}
      <div className="tb-readout-body">
        <ReadoutHeader title={title ?? project.project_name} place={project.location} status={status} label={titleCase(project.phase)} />
        <div className="tb-readout-grid">
          <Stat label="Stage">{stage}</Stat>
          <Stat label="Phase">{titleCase(project.phase)}</Stat>
          <Stat label="Complete">{Number.isFinite(project.percent_complete) ? `${project.percent_complete}%` : ""}</Stat>
          <Stat label="Project">{project.project_name}</Stat>
        </div>
        {project.capacity_size && <Stat label="Capacity" className="tb-readout-wide">{project.capacity_size}</Stat>}
        <p className="tb-readout-text">{firstParagraph(project.status)}</p>
        {links.length > 0 && <div className="tb-readout-links">{links.map((link) => <SourceLink key={link.url} href={link.url}>{link.label}</SourceLink>)}</div>}
      </div>
    </div>
  );
}

function PartnerReadout({ node, partner, status }: { node: LineNodeSpec; partner: OfftakeRow; status: FlowStatus }) {
  return (
    <div className="tb-readout">
      <div className="tb-readout-body">
        <ReadoutHeader title={partner.Business_Name} place={partner.Region_District} status={status} label={primaryRelationship(partner.Relationship)} />
        <div className="tb-readout-grid">
          <Stat label="Ticker">{partner.Ticker}</Stat>
          <Stat label="Offtake">{partner.Offtake}</Stat>
          <Stat label="Feeds">{node.id === "galena" ? "Idaho Hydromet JV" : "Thompson Falls"}</Stat>
          <Stat label="Asset">{partner.Projects_Asset}</Stat>
        </div>
        <p className="tb-readout-text">{partner.UAMY_Relevance}</p>
        {partner.Link && <div className="tb-readout-links"><SourceLink href={partner.Link}>{hostLabel(partner.Link)}</SourceLink></div>}
      </div>
    </div>
  );
}

function FactsReadout({ node, status }: { node: LineNodeSpec; status: FlowStatus }) {
  const facts = node.facts ?? [];
  const meter = node.meter;
  return (
    <div className="tb-readout">
      <div className="tb-readout-body">
        <ReadoutHeader title={node.title} place={node.place} status={status} label={node.statusLabel ?? STATUS_NAME[status]} />
        <div className="tb-readout-grid">
          {facts.map((fact) => (
            <Stat key={fact.label} label={fact.label}>{fact.value}<small>{fmtIsoDate(fact.date)}</small></Stat>
          ))}
        </div>
        {meter && (
          <div className="tb-meter">
            <div className="tb-meter-legend"><span><b>${meter.value}M</b> ordered</span><span>${meter.of}M ceiling</span></div>
            <div className="tb-meter-track"><span style={{ width: `${((meter.value / meter.of) * 100).toFixed(1)}%` }} /></div>
          </div>
        )}
      </div>
    </div>
  );
}

export function BeyondRail({ projects, selectedId, onSelect }: { projects: readonly ProjectRow[]; selectedId: string | null; onSelect: (id: string) => void }) {
  const items = BEYOND_SB.flatMap((item) => {
    const project = projects.find((p) => p.id === item.id);
    return project ? [{ item, project }] : [];
  });
  if (!items.length) return null;
  return (
    <div className="tb-beyond">
      <div className="tb-cap tb-beyond-title">Beyond antimony</div>
      <div className="tb-beyond-grid">
        {items.map(({ item, project }) => {
          const status = phaseStatus(project.phase);
          return (
            <button key={item.id} type="button" aria-pressed={selectedId === item.id}
              className={`tb-beyond-item is-${status}${selectedId === item.id ? " is-selected" : ""}`} onClick={() => onSelect(item.id)}>
              <span className="tb-beyond-row"><b>{project.project_name}</b><span className="tb-cap">{item.metal}</span></span>
              <span className="tb-beyond-row tb-beyond-sub"><span>{project.location}</span><span className="tb-num">{titleCase(project.phase)} {project.percent_complete}%</span></span>
              <span className="tb-node-meter is-inline" aria-hidden="true"><span style={{ width: `${Math.min(100, project.percent_complete)}%` }} /></span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

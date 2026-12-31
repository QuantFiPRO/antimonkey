import type { ReactNode } from "react";
import type { AtlasPhoto } from "../../../../../data/atlas/inventory/photos/atlasPhotos";
import { AtlasSitePhotos } from "./AtlasSitePhotos";
import { antimonyFactsForSite, type AntimonyFigure } from "../../../../../data/atlas/inventory/antimony/atlasAntimony";
import {
  ATLAS_COUNTRY_LABEL,
  ATLAS_KIND_LABEL,
  ATLAS_LINKS,
  ATLAS_SITE_BY_ID,
  ATLAS_SOURCES,
  isDormantSite,
  isHomeSite,
  isLegacySite,
  operatorOf,
  type AtlasSite,
} from "../../../../../data/atlas/atlas";
import { formatLonLat } from "../../../../../utils/features/atlas/geo/atlasGeo";
import { AtlasGlyphIcon } from "../AtlasGlyph";
import { UsacLockup } from "../../../../shell/navigation/branding/UsacLockup";
import { AmButton } from "../../../../ui";
import { atlasCapacityLabel, atlasCompatibilityLabel, atlasContaminantLabel, atlasMarkerSizeNote, isAtlasFacility } from "../../../../../utils/features/atlas/atlasStrategy";
import type { AtlasCapacity } from "../../../../../data/atlas/research/strategy/atlasStrategyTypes";
import type { AtlasInspectorProps } from "../AtlasInspector";

function Fact({ label, children, numeric }: { label: string; children: ReactNode; numeric?: boolean }) {
  return (
    <>
      <dt>{label}</dt>
      <dd className={numeric ? "numeric" : undefined}>{children}</dd>
    </>
  );
}

function AntimonyValue({ figure }: { figure: AntimonyFigure }) {
  return <span title={figure.note} data-basis={figure.basis}>
    {figure.source ? <a href={figure.source} target="_blank" rel="noopener noreferrer">{figure.text}</a> : figure.text}
    {figure.asOf && <span className="atlas-fact-aside"> · {figure.asOf}</span>}
  </span>;
}

/** Always mounted, including facilities and records without published figures. */
function AntimonyFields({ site }: { site: AtlasSite }) {
  const antimony = antimonyFactsForSite(site);
  return <>
    <Fact label="Antimony grade" numeric><AntimonyValue figure={antimony.grade}/></Fact>
    <Fact label="Antimony amount" numeric><AntimonyValue figure={antimony.amount}/></Fact>
  </>;
}

function SourceLink({ id, children }: { id: string; children: ReactNode }) {
  const ref = ATLAS_SOURCES[id]?.ref ?? id;
  const url = ref.startsWith("dp.gg/") ? `https://${ref}` : ref;
  return /^https?:\/\//.test(url) ? <a href={url} target="_blank" rel="noopener noreferrer">{children}</a> : <span title={ref}>{children}</span>;
}

function CapacityValue({ capacity }: { capacity: AtlasCapacity }) {
  return <span data-capacity-status={capacity.status} title={capacity.note}>
    <SourceLink id={capacity.source}>{atlasCapacityLabel(capacity)}</SourceLink>
    <span className="atlas-fact-aside"> · {capacity.asOf}</span>
    <span className="atlas-capacity-product">{capacity.product}</span>
    {capacity.note && <span className="atlas-capacity-note">{capacity.note}</span>}
  </span>;
}

const CONTAMINANTS = ["arsenic", "lead", "iron"] as const;

function StrategicFields({ site }: { site: AtlasSite }) {
  const chemistry = site.feedChemistry;
  return <>
    {site.processRole && <Fact label="Role">{site.processRole}</Fact>}
    {site.operatingState && <Fact label="Supply state">{site.operatingState}</Fact>}
    {site.capacity && <Fact label="Sb processing / output"><CapacityValue capacity={site.capacity}/></Fact>}
    {site.additionalCapacities?.map((capacity, index) => <Fact key={index} label={capacity.scope === "additional" ? "Expansion capacity" : "Other capacity / output"}><CapacityValue capacity={capacity}/></Fact>)}
    {site.products?.length && <Fact label="Product">{site.products.join(" · ")}</Fact>}
    {chemistry?.material && <Fact label="Feed material">{chemistry.material}</Fact>}
    {(isAtlasFacility(site) || chemistry) && <Fact label="Compatibility">{atlasCompatibilityLabel(chemistry)}</Fact>}
    {chemistry?.statedSpecs?.map((spec, index) => <Fact key={index} label="Stated feed spec">
      <span className="atlas-chemistry-value">{spec.text}</span>
      <span className="atlas-capacity-note">{spec.basis} · {spec.statedBy} · <SourceLink id={spec.source}>Evidence</SourceLink> · {spec.asOf}</span>
      {spec.note && <span className="atlas-capacity-note">{spec.note}</span>}
    </Fact>)}
    {chemistry && (CONTAMINANTS.some(element => chemistry[element]) || chemistry.note) && <Fact label="Feed chemistry">
      {CONTAMINANTS.map(element => chemistry[element]
        ? <span className="atlas-chemistry-value" key={element} data-measurement={chemistry[element].value ? chemistry[element].measurement ?? "reported" : "none"}>{atlasContaminantLabel(element, chemistry[element])}</span>
        : null)}
      {chemistry.note && <span>{chemistry.note}</span>}
      {chemistry.source && <span className="atlas-fact-aside"> · <SourceLink id={chemistry.source}>Evidence</SourceLink>{chemistry.asOf ? ` · ${chemistry.asOf}` : ""}</span>}
    </Fact>}
  </>;
}

/** A site named from another site's readout: a flow's other end, or a sibling. */
function RelatedRow({
  site,
  note,
  onSelect,
  onHover,
}: {
  site: AtlasSite;
  note?: string;
  onSelect(id: string): void;
  onHover(id: string | null): void;
}) {
  return (
    <AmButton
      className="atlas-related"
      onClick={() => onSelect(site.id)}
      onMouseEnter={() => onHover(site.id)}
      onMouseLeave={() => onHover(null)}
    >
      <AtlasGlyphIcon kind={site.kind} tone={isHomeSite(site) ? "home" : "peer"} dormant={isDormantSite(site)} />
      <span className="atlas-related-text">
        <span className="atlas-related-name">{site.name}</span>
        {note && <span className="atlas-related-note">{note}</span>}
      </span>
    </AmButton>
  );
}

function formatDay(iso: string): string {
  const date = new Date(`${iso}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function SiteDetail({
  site,
  photos,
  onSelect,
  onHover,
}: AtlasInspectorProps & { site: AtlasSite; photos: AtlasPhoto[] }) {
  const operator = operatorOf(site);
  const home = isHomeSite(site);
  const sizeNote = atlasMarkerSizeNote(site);
  const where = [site.locality, site.admin, ATLAS_COUNTRY_LABEL[site.country]].filter(Boolean).join(", ");
  const feeds = ATLAS_LINKS.filter((l) => l.from === site.id);
  const fedBy = ATLAS_LINKS.filter((l) => l.to === site.id);
  const dod = (tag: string) => /\bDoD\b/.test(tag);
  const tags = [...new Set([...(site.tags ?? []), ...(site.operatingState ? [site.operatingState === "ramp-up" ? "Ramp-up" : site.operatingState[0].toUpperCase() + site.operatingState.slice(1)] : []), ...(site.processRole === "recycler" ? ["Recycler"] : []), ...(site.feedChemistry?.complexFeedCapable ? ["Complex-feed capable"] : [])])];

  return (
    <>
      <div className="atlas-inspector-scroll atlas-detail">
        <div className="atlas-detail-title">
          <AtlasGlyphIcon kind={site.kind} tone={home ? "home" : "peer"} dormant={isDormantSite(site)} size={14} />
          <h3 className="atlas-detail-name">{site.name}</h3>
          {operator.ticker && <span className="atlas-detail-ticker">{operator.ticker}</span>}
        </div>

        <div className="atlas-detail-operator">
          {home && <UsacLockup width={64} className="atlas-brand" label={false} />}
          <span className="atlas-detail-operator-name">{site.operatorLabel ?? operator.name}</span>
          {operator.listing && operator.listing !== operator.ticker && <span className="am-meta">{operator.listing}</span>}
        </div>

        <AtlasSitePhotos photos={photos}/>

        <dl className="atlas-facts">
          <Fact label="Type">{ATLAS_KIND_LABEL[site.kind]}</Fact>
          {isAtlasFacility(site) ? <>
            {site.status && <Fact label="Status">{site.status}</Fact>}
            <StrategicFields site={site}/>
            {sizeNote && <Fact label="Marker size">{sizeNote}</Fact>}
          </> : <>
            <AntimonyFields site={site}/>
            {site.status && <Fact label="Status">{site.status}</Fact>}
            <StrategicFields site={site}/>
          </>}
          {site.commodities.length > 0 && <Fact label="Commodity">{site.commodities.join(" · ")}</Fact>}
          {site.grade && !site.commodities.includes("Sb") && (
            <Fact label="Other grade" numeric>
              {site.grade}
            </Fact>
          )}
          {site.metrics?.map((metric) => (
            <Fact key={metric.label} label={metric.label}>
              {metric.value}
            </Fact>
          ))}
          <Fact label="Location">{where}</Fact>
          {site.inventory && <Fact label="Sb role">{site.inventory.importance}</Fact>}
          <Fact label="Coordinates" numeric>
            {site.locationPrecision === "approximate" ? "≈ " : ""}{formatLonLat(site.at)}
          </Fact>
          {site.locationNote && <Fact label="Location evidence">{site.locationNote}</Fact>}
          {operator.marketCap && (
            <Fact label="Mkt cap">
              {operator.marketCap.value}
              <span className="atlas-fact-aside"> · {formatDay(operator.marketCap.asOf)}</span>
            </Fact>
          )}
          {operator.employees && <Fact label="Employees">{operator.employees}</Fact>}
        </dl>

        {(site.historic || site.compliance || tags.length > 0) && (
          <div className="atlas-tags">
            {site.historic && <span className="am-tag atlas-tag-strong">★ Historic producer</span>}
            {site.compliance && <span className="am-tag atlas-tag-strong">✓ {site.compliance}</span>}
            {tags.map((tag) => tag !== site.compliance ? (
              <span key={tag} className={`am-tag${dod(tag) ? " atlas-tag-strong" : ""}`}>
                {tag}
              </span>
            ) : null)}
          </div>
        )}

        <p className="atlas-note">{site.note}</p>
        {site.detail && <p className="atlas-detail-text">{site.detail}</p>}
        {operator.supplyContext && <p className="atlas-detail-text">{operator.supplyContext.text} · <SourceLink id={operator.supplyContext.source}>Evidence</SourceLink> · {operator.supplyContext.asOf}</p>}
        {site.inventory && <p className="atlas-detail-text"><a href={site.inventory.source} target="_blank" rel="noopener noreferrer">View geological record</a> · {site.inventory.recordIds.join(" · ")}</p>}

        {feeds.length > 0 && (
          <section className="atlas-detail-section">
            <div className="am-section-title">Feeds</div>
            {feeds.map((link) => {
              const target = ATLAS_SITE_BY_ID.get(link.to);
              return target ? (
                <div key={link.to}><RelatedRow site={target} note={link.basis} onSelect={onSelect} onHover={onHover} />
                  <div className="atlas-feed-evidence">{link.feedForm} · {link.status ?? "undated"}{link.volume ? ` · ${link.volume.value.toLocaleString()} ${link.volume.unit} (${link.volume.basis})` : ""}{link.asOf ? ` · ${link.asOf}` : ""} · <SourceLink id={link.source}>Evidence</SourceLink>
                    {link.chemistry && <span> · {atlasCompatibilityLabel(link.chemistry)} · {link.chemistry.note}</span>}
                  </div></div>
              ) : null;
            })}
          </section>
        )}

        {fedBy.length > 0 && (
          <section className="atlas-detail-section">
            <div className="am-section-title">Fed by</div>
            {fedBy.map((link) => {
              const from = ATLAS_SITE_BY_ID.get(link.from);
              return from ? (
                <div key={link.from}><RelatedRow site={from} note={link.basis} onSelect={onSelect} onHover={onHover} /><div className="atlas-feed-evidence">{link.feedForm} · {link.status ?? "undated"}{link.asOf ? ` · ${link.asOf}` : ""} · <SourceLink id={link.source}>Evidence</SourceLink>{link.chemistry && <span> · {atlasCompatibilityLabel(link.chemistry)} · {link.chemistry.note}</span>}</div></div>
              ) : null;
            })}
          </section>
        )}

        <div className="atlas-sources">
          <span className="am-caption">Source</span>
          {site.sources.map((id) => {
            const source = ATLAS_SOURCES[id];
            return source ? (
              <span key={id} className="atlas-source"><SourceLink id={id}>{source.title} · {formatDay(source.captured)}</SourceLink></span>
            ) : null;
          })}
          {isLegacySite(site) && <span className="am-tag atlas-legacy">Legacy</span>}
        </div>
      </div>
    </>
  );
}

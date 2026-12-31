import { useEffect,useMemo,useState,type Ref } from "react";
import type { ProjectRecord } from "../../../../support/model/types";
import { usePageData } from "../../../../support/pageData/PageDataContext";
import { photosForAtlasSite } from "../../../../data/atlas/inventory/photos/atlasPhotos";
import { atlasGradeLabel } from "../../../../data/atlas/inventory/antimony/atlasAntimony";
import { ATLAS_COUNTRY_LABEL,ATLAS_REGIONS,isDormantSite,isHomeSite,operatorOf,type AtlasRegionId,type AtlasSite } from "../../../../data/atlas/atlas";
import { atlasQueryWords,atlasSiteMatches,visibleGroups } from "../../../../utils/features/atlas/atlasList";
import { AtlasGlyphIcon } from "./AtlasGlyph";
import { AmButton } from "../../../ui";
import { atlasSiteProminence } from "../../../../utils/features/atlas/atlasStrategy";
import { SiteDetail } from "./sites/AtlasSiteDetail";
import { SiteSearch } from "./sites/AtlasSiteSearch";

export interface AtlasInspectorProps {
  scope: AtlasRegionId | null;
  /** The sites the list shows: in scope and through the filters. */
  sites: readonly AtlasSite[];
  selected: AtlasSite | null;
  hoveredId: string | null;
  onSelect(id: string): void;
  onBack(): void;
  onHover(id: string | null): void;
  onTogglePanel(): void;
  panelToggleRef: Ref<HTMLButtonElement>;
}

export function AtlasInspector(props: AtlasInspectorProps) {
  const data = usePageData();
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  useEffect(() => {
    let alive = true;
    data.projects().then(records => { if (alive) setProjects(records); }).catch(error => console.error("[Atlas] project photos unavailable:", error));
    return () => { alive = false; };
  }, [data]);
  const photos = useMemo(() => props.selected ? photosForAtlasSite(props.selected, projects, data.projectPictureUrl) : [], [props.selected, projects, data]);
  const homeCount = props.sites.filter(isHomeSite).length;
  // The list's search lives here so the header can hold its field. Closing it
  // always clears it: a filter is never left running behind a shut field.
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  return (
    <aside className="atlas-inspector" aria-label="Site details">
      <div className={`atlas-inspector-head${searchOpen && !props.selected ? " searching" : ""}`}>
        <AmButton
          ref={props.panelToggleRef}
          className="am-icon-btn atlas-panel-toggle"
          title="Hide site panel"
          tooltipPlacement="left"
          aria-label="Hide site panel"
          aria-expanded={true}
          onClick={props.onTogglePanel}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square">
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </AmButton>
        <span className="am-section-title">UAMY</span>
        {!props.selected && <span className="am-meta">{homeCount}</span>}
        {props.selected ? (
          <AmButton
            className="am-icon-btn atlas-back"
            title="Back (Esc)"
            aria-label="Back to the site list"
            onClick={props.onBack}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square">
              <polyline points="14 6 8 12 14 18" />
            </svg>
          </AmButton>
        ) : (
          <SiteSearch
            open={searchOpen}
            query={query}
            onOpen={() => setSearchOpen(true)}
            onQuery={setQuery}
            onClose={() => { setQuery(""); setSearchOpen(false); }}
          />
        )}
      </div>
      {props.selected ? <SiteDetail {...props} site={props.selected} photos={photos} /> : <SiteList {...props} query={query} />}
    </aside>
  );
}

/** "2025-11-30" → "Nov 30, 2025". */
interface SiteGroup {
  key: string;
  title: string;
  home: boolean;
  sites: AtlasSite[];
}

function groupSites(scope: AtlasRegionId | null, sites: readonly AtlasSite[]): SiteGroup[] {
  const ordered = [...sites].sort((a, b) => atlasSiteProminence(b) - atlasSiteProminence(a));
  const home = ordered.filter(isHomeSite);
  const peers = ordered.filter((s) => !isHomeSite(s));
  const groups: SiteGroup[] = [{ key: "home", title: "UAMY", home: true, sites: home }];
  if (scope) {
    groups.push({ key: "peers", title: "Peers", home: false, sites: peers });
  } else {
    for (const region of ATLAS_REGIONS) {
      groups.push({ key: region.id, title: region.label, home: false, sites: peers.filter((s) => s.region === region.id) });
    }
    const abroad = peers.filter((s) => !s.region);
    const countries = [...new Set(abroad.map(site => site.country))].sort((a, b) => ATLAS_COUNTRY_LABEL[a].localeCompare(ATLAS_COUNTRY_LABEL[b]));
    for (const country of countries) groups.push({ key: country, title: ATLAS_COUNTRY_LABEL[country], home: false, sites: abroad.filter(site => site.country === country) });
  }
  return groups.filter((g) => g.sites.length > 0);
}

/** Rows drawn at first, and added per "show more": the list never truncates. */
const LIST_STEP = 120;

function SiteList({ scope, sites, hoveredId, onSelect, onHover, query }: AtlasInspectorProps & { query: string }) {
  const [limit, setLimit] = useState(LIST_STEP);
  const words = useMemo(() => atlasQueryWords(query), [query]);
  // Groups over the whole match, in the order they draw; "show more" then only
  // ever appends at the foot rather than slotting rows in above the fold.
  const groups = useMemo(() => groupSites(scope, sites.filter(site => atlasSiteMatches(site, words))), [scope, sites, words]);
  const total = groups.reduce((sum, group) => sum + group.sites.length, 0);
  useEffect(() => { setLimit(LIST_STEP); }, [scope, sites, words]);
  const shown = visibleGroups(groups, limit);
  const hidden = Math.max(0, total - limit);
  return (
    <div className="atlas-inspector-scroll" onMouseLeave={() => onHover(null)}>
      {total === 0 ? (
        <div className="am-empty">{words.length ? "No sites match the search" : "No sites match the filters"}</div>
      ) : (
        shown.map((group) => (
          <section key={group.key} className={`atlas-group${group.home ? " atlas-group-home" : ""}`}>
            {!group.home && (
              <div className="atlas-group-head">
                <span className="am-section-title">{group.title}</span>
                <span className="am-meta">{group.sites.length}</span>
              </div>
            )}
            {group.rows.map((site) => (
              <SiteRow
                key={site.id}
                site={site}
                columns={!group.home}
                hovered={site.id === hoveredId}
                onSelect={onSelect}
                onHover={onHover}
              />
            ))}
          </section>
        ))
      )}
      {hidden > 0 && (
        <AmButton className="am-btn atlas-list-more" onClick={() => setLimit(value => value + LIST_STEP)}>
          Show {Math.min(LIST_STEP, hidden).toLocaleString()} more
          <span className="atlas-list-more-count">{hidden.toLocaleString()} not shown</span>
        </AmButton>
      )}
    </div>
  );
}

/**
 * Peer rows keep listing and grade in fixed columns so a scan down the rail
 * lines them up. UAMY's own rows carry no listing and use the two-column grid.
 */
function SiteRow({
  site,
  columns,
  hovered,
  onSelect,
  onHover,
}: {
  site: AtlasSite;
  columns: boolean;
  hovered: boolean;
  onSelect(id: string): void;
  onHover(id: string | null): void;
}) {
  const operator = operatorOf(site);
  const grade = atlasGradeLabel(site);
  return (
    <AmButton
      className={`atlas-row${columns ? "" : " atlas-row-full"}${hovered ? " hovered" : ""}`}
      onClick={() => onSelect(site.id)}
      onMouseEnter={() => onHover(site.id)}
      onFocus={() => onHover(site.id)}
      onBlur={() => onHover(null)}
    >
      <AtlasGlyphIcon kind={site.kind} tone={isHomeSite(site) ? "home" : "peer"} dormant={isDormantSite(site)} />
      <span className="atlas-row-name">{site.name}</span>
      {columns && <span className="atlas-row-ticker">{operator.ticker ?? (site.inventory ? site.country : "")}</span>}
      {(columns || (grade && site.id !== "stibnite-hill")) && (
        <span className="atlas-row-grade" title={grade}>
          {grade ?? (site.kind === "mine" || site.kind === "project" || site.kind === "occurrence" ? "Not reported" : "")}
        </span>
      )}
    </AmButton>
  );
}

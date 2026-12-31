import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import type { EcosystemRecord } from "../../../../../support/model/types";
import { fetchEcosystem } from "../../../../../../desktop/api/pocketbase/pocketbase";
import { getCountryISO, getCountryFlag } from "../../../../../data/filings/offtake/offtakeData";
import { SourcedText } from "../../../editorial/SourcedText";
import { withPresentationOfftake } from "../../../../../data/filings/offtake/uamyPresentationOfftake";
import { offtakeDate, offtakeIdentity, offtakeLocation, offtakeTicker } from "../../../../../data/filings/offtake/offtakeDisplay";
import { AmModal } from "../../../../ui";
import { PageLoader } from "../../../../shell/loading/orb/LoadingOrb";
import { motion, useReducedMotion } from "motion/react";
import { HatGlasses, Landmark, X } from "lucide-react";

/**
 * The company's mark in a fixed square that never shrinks. The artwork keeps
 * its own aspect ratio (contain) inside even padding: nothing is cropped, a
 * wide wordmark simply sits smaller. Dark-ink marks get the one neutral light
 * backing; an opaque rectangular logo gets its own ground extended to the
 * square. A named agency gets an institutional icon, an undisclosed
 * counterparty a restrained anonymous one; nothing else gets a placeholder.
 */
function OfftakeAvatar({ record, detail = false }: { record: EcosystemRecord; detail?: boolean }) {
  const identity = offtakeIdentity(record);
  if (identity.kind === "none") return null;
  const size = detail ? " is-detail" : "";
  if (identity.kind === "logo") {
    const { backing, blend, logo, tight } = identity;
    const tone = backing === "dark" || backing === "light" ? ` is-${backing}` : " is-matched";
    const style = tone === " is-matched" ? { "--avatar-backing": backing } as CSSProperties : undefined;
    return <span className={`offtake-avatar${size}${tone}${blend ? " is-multiply" : ""}${tight ? " is-tight" : ""}`} style={style} aria-hidden="true">
      <img src={logo.src} alt="" decoding="async" draggable={false} />
    </span>;
  }
  const Icon = identity.kind === "institution" ? Landmark : HatGlasses;
  return <span className={`offtake-avatar${size} is-${identity.kind}`} title={identity.label} aria-hidden="true">
    <Icon strokeWidth={1.6} />
  </span>;
}

type RelType = "confirmed" | "potential" | "past" | "target" | "competitor";

interface RelData {
  type: RelType;
  label: string;
}

function getRelationshipData(rel: string): RelData {
  const r = rel.toLowerCase();
  if (r.includes("confirmed partner")) return { type: "confirmed", label: "Confirmed Partner" };
  if (r.includes("potential partner")) return { type: "potential", label: "Potential Partner" };
  if (r.includes("past partner")) return { type: "past", label: "Past Partner" };
  if (r.includes("acquisition target")) return { type: "target", label: "Acquisition Target" };
  if (r.includes("competitor")) return { type: "competitor", label: "Competitor" };
  return { type: "potential", label: "Potential Partner" };
}

function parseRelationships(relationship: string | string[]): RelData[] {
  if (Array.isArray(relationship)) {
    return relationship.slice(0, 2).map((r) => getRelationshipData(r));
  }
  return [getRelationshipData(relationship || "")];
}

function parseCountries(country: string): { iso: string; flag: string }[] {
  if (!country) return [{ iso: "XX", flag: "🌍" }];
  const parts = country.split(/[,/]|(?:\s+and\s+)/i).map((c) => c.trim()).filter(Boolean);
  return parts.map((c) => ({
    iso: getCountryISO(c),
    flag: getCountryFlag(c)
  }));
}

function formatMarketCap(mc: number): string {
  if (!mc || mc === 0) return "\u2014";
  if (mc >= 1e9) return `$${(mc / 1e9).toFixed(1)}B`;
  if (mc >= 1e6) return `$${Math.round(mc / 1e6)}M`;
  if (mc >= 1e3) return `$${Math.round(mc / 1e3)}K`;
  return `$${mc}`;
}

function externalLink(value: string): string | undefined {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : undefined;
  } catch { return undefined; }
}

/**
 * The detail card turns from the name to the details and reverses that turn
 * before dismissal. When it lands the card drops its 3D transform, so the
 * details read and scroll as a flat, sharp surface. Reduced motion skips the
 * turn in both directions.
 */
function OfftakeFlipCard({ front, children, closing, onClosed }: {
  front: ReactNode;
  children: ReactNode;
  closing: boolean;
  onClosed: () => void;
}) {
  const reduced = useReducedMotion();
  const [settled, setSettled] = useState(Boolean(reduced));
  const flat = settled && !closing;
  return <motion.div className={`offtake-flip${flat ? " is-settled" : ""}`} style={{ transformPerspective: 1400 }}
    initial={{ rotateY: reduced ? 180 : 0 }} animate={{ rotateY: closing ? 0 : 180 }}
    transition={{ duration: reduced ? 0 : 0.62, ease: [0.65, 0, 0.35, 1] }}
    onAnimationComplete={() => { if (closing) onClosed(); else setSettled(true); }}>
    {!flat && <div className="offtake-flip-front" aria-hidden="true">{front}</div>}
    <div className="offtake-flip-back">{children}</div>
  </motion.div>;
}

export function Offtake() {
  const [records, setRecords] = useState<EcosystemRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [selected, setSelected] = useState<EcosystemRecord | null>(null);
  const [closing, setClosing] = useState(false);
  const updatedDate = selected ? offtakeDate(selected.updated) : null;
  const sourceDate = selected?.sourceAsOf ? offtakeDate(selected.sourceAsOf) : null;

  function closeDetail() {
    if (selected && !closing) setClosing(true);
  }

  useEffect(() => {
    let cancelled = false;
    void fetchEcosystem()
      .then(items => { if (!cancelled) setRecords(withPresentationOfftake(items)); })
      .catch(error => {
        console.error("[Offtake] could not load partners:", error);
        if (!cancelled) setLoadFailed(true);
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  return (
    <div className="offtake-page">
      {loading ? (
        <PageLoader label="Loading offtake partners" />
      ) : records.length === 0 ? (
        <div className="offtake-loading">
          <span className="am-empty">{loadFailed ? "Could not load offtake partners" : "No data available"}</span>
        </div>
      ) : (
        <div className="offtake-grid am-edge-scroll">
          {records.map((record) => {
            const rels = parseRelationships(record.Relationship);
            const primaryType = rels[0].type;
            const countries = parseCountries(record.Country);
            const ticker = offtakeTicker(record.Ticker);

            return (
              <div
                key={record.id}
                className={`offtake-card ${primaryType} offtake-card-link`}
                role="button" tabIndex={0} aria-label={`Show ${record.Business_Name} details and update date`}
                onClick={() => setSelected(record)}
                onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelected(record); } }}
              >
                <div className="offtake-card-head">
                  <div className="offtake-card-head-left">
                    <OfftakeAvatar record={record} />
                    {ticker && <>
                      <span className="offtake-ticker">{ticker}</span>
                      <span className="offtake-sep">&middot;</span>
                    </>}
                    {countries.map((c, i) => (
                      <span key={i} className="offtake-country" title={record.Country}>
                        <img
                          src={`https://flagcdn.com/16x12/${c.iso.toLowerCase()}.png`}
                          alt={c.iso}
                          className="offtake-flag"
                          onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                        />
                        {c.iso}
                      </span>
                    ))}
                    {record.DoD === true && (
                      <span className="am-tag offtake-dod" title="Department of Defense">DoD</span>
                    )}
                  </div>
                  <span className={`offtake-mcap${record.Market_Cap ? "" : " offtake-absent"}`}>
                    {formatMarketCap(record.Market_Cap)}
                  </span>
                </div>

                <div className="offtake-card-body">
                  <div className="offtake-name-row">
                    <h3 className="offtake-name">{record.Business_Name || "Unknown"}</h3>
                    {record.Primary_Minerals && (
                      <span className="offtake-minerals">{record.Primary_Minerals}</span>
                    )}
                  </div>

                  {(record.Projects_Asset || record.Region_District) && (
                    <div className="offtake-details">
                      {record.Projects_Asset && (
                        <div className="offtake-detail-row">
                          <span className="am-caption offtake-detail-label">Project</span>
                          <span className="offtake-detail-value offtake-project-value" title={record.Projects_Asset}>{record.Projects_Asset}</span>
                        </div>
                      )}
                      {record.Region_District && (
                        <div className="offtake-detail-row">
                          <span className="am-caption offtake-detail-label">Location</span>
                          <span className="offtake-detail-value" title={record.Region_District}>{offtakeLocation(record)}</span>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="offtake-badges">
                    {rels.map((rel, i) => (
                      <span key={i} className={`am-tag offtake-rel-badge ${rel.type}`}>{rel.label}</span>
                    ))}
                    {record.Offtake && (
                      <span className="am-tag offtake-offtake-badge">{record.Offtake}</span>
                    )}
                  </div>

                </div>
              </div>
            );
          })}
        </div>
      )}
      <AmModal open={Boolean(selected)} onCancel={closeDetail} className="offtake-detail-modal" centered footer={null} width={620} aria-label={selected?.Business_Name || "Company details"}>
        {selected && <OfftakeFlipCard key={selected.id} closing={closing} onClosed={() => { setSelected(null); setClosing(false); }} front={<><strong>{offtakeTicker(selected.Ticker)}</strong><h3>{selected.Business_Name}</h3></>}>
            <div className="offtake-back-head"><OfftakeAvatar record={selected} detail /><div>{offtakeTicker(selected.Ticker) && <span className="offtake-ticker">{offtakeTicker(selected.Ticker)}</span>}<h3 className="offtake-name">{selected.Business_Name}</h3></div><button type="button" className="offtake-close" aria-label="Close details" onClick={closeDetail}><X size={18} strokeWidth={1.8} /></button></div>
            {(updatedDate !== "Not recorded" || (sourceDate && sourceDate !== "Not recorded")) && <dl className="offtake-freshness">
              {updatedDate && updatedDate !== "Not recorded" && <div><dt>Record updated</dt><dd>{updatedDate}</dd></div>}
              {sourceDate && sourceDate !== "Not recorded" && <div><dt>Source as of</dt><dd>{sourceDate}</dd></div>}
            </dl>}
            {selected.Research_Note && <div className="offtake-notes"><SourcedText text={selected.Research_Note} /></div>}
            {selected.UAMY_Relevance && <div className="offtake-notes"><SourcedText text={selected.UAMY_Relevance} /></div>}
            <dl className="offtake-back-facts">
              {selected.Projects_Asset && <div><dt>Project</dt><dd>{selected.Projects_Asset}</dd></div>}
              {selected.Region_District && <div><dt>Location</dt><dd>{selected.Region_District}</dd></div>}
              {selected.Primary_Minerals && <div><dt>Minerals</dt><dd>{selected.Primary_Minerals}</dd></div>}
              <div><dt>Relationship</dt><dd>{parseRelationships(selected.Relationship).map(rel => rel.label).join(" · ")}</dd></div>
              {selected.Offtake && <div><dt>Offtake</dt><dd>{selected.Offtake}</dd></div>}
              {selected.Market_Cap > 0 && <div><dt>Stored market cap</dt><dd>{formatMarketCap(selected.Market_Cap)}</dd></div>}
            </dl>
            {externalLink(selected.Link) && <a className="offtake-source" href={externalLink(selected.Link)} target="_blank" rel="noopener noreferrer">Company source ↗</a>}
        </OfftakeFlipCard>}
      </AmModal>
    </div>
  );
}

import { BOOK_EDITION } from "../../../shared/data/financial-book/schema/edition";
import { quarterLabel } from "../../edition/content/research/research";

const n = (value: number | null | undefined) => value === null || value === undefined ? "Unavailable" : Math.round(value).toLocaleString("en-US");
const pct = (value: number | null | undefined, digits = 2) => value === null || value === undefined ? "Unavailable" : `${value.toFixed(digits)}%`;
const usd = (value: number) => `$${value.toFixed(2)}`;
const Link = ({ href, children }: { href: string | null; children: string }) => href ? <a href={href} target="_blank" rel="noreferrer">{children}</a> : <>{children}</>;

/** The year's dated developments: complete dates, figures, qualifications and sources. */
export function DevelopmentsData() {
  const data = BOOK_EDITION.developments;
  return <section aria-labelledby="book-developments-heading">
    <h3 id="book-developments-heading">{data.edition} developments</h3>
    <p>{data.method} Reviewed {data.reviewedOn}.</p>
    <ol>{data.entries.map((entry) => <li key={entry.id}>
      <p><time dateTime={entry.date}>{entry.date}</time> · <strong>{entry.headline}</strong> · {entry.status}</p>
      <p>Printed: {entry.printed}</p>
      <ul>{entry.facts.map((fact) => <li key={fact}>{fact}</li>)}</ul>
      {entry.qualification && <p><em>{entry.qualification}</em></p>}
      <p>“{entry.quote}”</p>
      <p>{[entry.source, ...(entry.additionalSources ?? [])].map((source) => <span key={source.url}><Link href={source.url}>{source.title}</Link>{source.accession ? ` · accession ${source.accession}` : ""}{" "}</span>)}</p>
    </li>)}</ol>
  </section>;
}

/** Dilution and the share bridge, quarter by quarter, with QuantFiPRO's definitions. */
export function DilutionData() {
  const data = BOOK_EDITION.dilution;
  const quarters = data.quarters.slice(-20);
  return <section aria-labelledby="book-dilution-heading">
    <h3 id="book-dilution-heading">Dilution and share bridge</h3>
    {Object.values(data.methodology).map((line) => <p key={line}>{line}</p>)}
    <p>Source: {data.source.publisher} ({data.source.collections.join(", ")}), read {data.source.readAt.slice(0, 10)}. Primary data: {data.source.primary}. Reconciled against {data.source.reconciledAgainst}.</p>
    <table>
      <caption>Common shares by quarter. Signed effects on the share count; dashes are untagged or zero.</caption>
      <thead><tr><th scope="col">Quarter</th><th scope="col">Beginning</th><th scope="col">Gross issued</th><th scope="col">Retired</th><th scope="col">Treasury added</th><th scope="col">Residual</th><th scope="col">Ending</th><th scope="col">Q/Q</th><th scope="col">Y/Y</th><th scope="col">Quality</th><th scope="col">Bridge closes</th></tr></thead>
      <tbody>{quarters.map((quarter) => <tr key={quarter.quarter}>
        <th scope="row">{quarterLabel(quarter.quarter)}</th><td>{n(quarter.sharesBegin)}</td><td>{n(quarter.grossIssued)}</td><td>{n(quarter.retired)}</td><td>{n(quarter.treasuryDelta)}</td><td>{n(quarter.residual)}</td><td>{n(quarter.sharesEnd)}</td>
        <td>{pct(quarter.qoqPct)}</td><td>{pct(quarter.yoyPct)}</td><td>{quarter.quality}</td><td>{quarter.reconciles ? "Yes" : "No"}</td>
      </tr>)}</tbody>
    </table>
    <p>Issuance by source, {quarterLabel(quarters[quarters.length - 1].quarter)}: {quarters[quarters.length - 1].issuance.map((source) => `${source.label}: ${source.shares !== null ? `${n(source.shares)} shares` : ""}${source.shares !== null && source.value !== null ? ", " : ""}${source.value !== null ? `$${n(source.value)}` : ""}`).join("; ")}.</p>
    <p>Program repurchases in these quarters: {n(quarters.reduce((sum, quarter) => sum + quarter.buybackShares, 0))} shares. Buyback class {quarters[quarters.length - 1].buybackClass}. The $100 million authorization of August 19, 2026 follows the latest quarter shown.</p>
  </section>;
}

/** Every price indicator and trade fact, with product, basis and citation. */
export function PriceData() {
  const data = BOOK_EDITION.prices;
  return <section aria-labelledby="book-prices-heading">
    <h3 id="book-prices-heading">Antimony price indicators and trade</h3>
    {Object.values(data.methodology).map((line) => <p key={line}>{line}</p>)}
    <table>
      <caption>USGS annual average, {data.unit}.</caption>
      <thead><tr><th scope="col">Year</th><th scope="col">Price</th><th scope="col">Status</th></tr></thead>
      <tbody>{data.annual.map((row) => <tr key={row.year}><th scope="row">{row.year}</th><td>{usd(row.usdPerLb)}</td><td>{row.estimate ? "USGS estimate" : "Reported"}</td></tr>)}</tbody>
    </table>
    <table>
      <caption>Dated assessments and disclosures, {data.unit}. Each is a separate observation.</caption>
      <thead><tr><th scope="col">Date</th><th scope="col">Price</th><th scope="col">Product</th><th scope="col">Basis</th><th scope="col">Source</th></tr></thead>
      <tbody>{data.discrete.map((row) => <tr key={row.date}><th scope="row">{row.date}</th><td>{usd(row.usdPerLb)}</td><td>{row.product}</td><td>{row.basis}</td><td><Link href={row.sourceUrl}>{row.publisher}</Link>{row.note ? ` · ${row.note}` : ""}</td></tr>)}</tbody>
    </table>
    <table>
      <caption>U.S. Census customs unit value, HTS 8110.10.0000, by month. A proxy, not a price.</caption>
      <thead><tr><th scope="col">Month</th><th scope="col">US$ per lb</th><th scope="col">Customs value</th><th scope="col">Quantity, kg</th><th scope="col">Line items</th><th scope="col">Thin month</th></tr></thead>
      <tbody>{data.customsProxy.map((row) => <tr key={row.month}><th scope="row"><Link href={row.sourceUrl}>{row.month}</Link></th><td>{usd(row.usdPerLb)}</td><td>${n(row.customsValueUsd)}</td><td>{n(row.quantityKg)}</td><td>{row.lineItems}</td><td>{row.thin ? "Yes" : ""}</td></tr>)}</tbody>
    </table>
    {data.excluded.map((row) => <p key={row.date}>Excluded {row.date}, {usd(row.usdPerLb)} ({row.source}): {row.reason}</p>)}
    <p>Import sources by form, {data.trade.importSourcesByForm.period}, <Link href={data.trade.importSourcesByForm.source.url}>{data.trade.importSourcesByForm.source.title}</Link>: {data.trade.importSourcesByForm.forms.map((form) => `${form.form} (HTS ${form.hts}): ${form.shares.map((share) => `${share.country} ${share.percent}%`).join(", ")}`).join(". ")}.</p>
    <ul>{data.trade.exportControls.map((event) => <li key={event.date}><time dateTime={event.date}>{event.date}</time> · {event.text} <Link href={event.source.url}>{event.source.title}</Link></li>)}</ul>
  </section>;
}

/** Institutional ownership: the census, its history, reconciliation and every filer. */
export function OwnershipData() {
  const data = BOOK_EDITION.ownership;
  const { latest, register } = data;
  const reconciliation = register.reconciliation;
  return <section aria-labelledby="book-ownership-heading">
    <h3 id="book-ownership-heading">Institutional ownership · {quarterLabel(latest.quarter)}</h3>
    <p>{latest.managers} reporting 13F managers held {n(latest.shares)} shares, {pct(latest.pct)} of {n(latest.sharesOutstanding)} shares outstanding, as of {latest.periodEnd} (filing deadline {latest.filingDeadline}). {latest.dealers ? `Dealers and market makers within that population: ${latest.dealers.managers} filers, ${n(latest.dealers.shares)} shares.` : ""}</p>
    {latest.combined && <p>{latest.combined.label}: {pct(latest.combined.pct)} across {latest.combined.description}. {data.methodology.combined}</p>}
    {Object.entries(data.methodology).filter(([key]) => key !== "combined").map(([key, line]) => <p key={key}>{line}</p>)}
    <p>Source: {data.source.publisher} ({data.source.collections.join(", ")}), read {data.source.readAt.slice(0, 10)}; {data.source.primary}. Independent check: QuantFiPRO SEC census reconstruction to {data.source.secCensus.cutoff} ({data.source.secCensus.path}).</p>
    <p>Register {register.complete ? "reconciles" : "does not fully reconcile"}: {reconciliation.registerManagers} rows against {reconciliation.summaryManagers} stored managers; {n(reconciliation.registerShares)} shares against {n(reconciliation.summaryShares)}. SEC census: {reconciliation.secCensus.positiveCiks} positive filers, {reconciliation.secCensus.censusCiksMissingFromRegister.length} missing from the register, {reconciliation.secCensus.registerCiksMissingFromCensus.length} not in the census. Position changes: {reconciliation.positionChanges.new} new, {reconciliation.positionChanges.increased} increased, {reconciliation.positionChanges.decreased} decreased, {reconciliation.positionChanges.unchanged} unchanged against {reconciliation.positionChanges.priorQuarter}.</p>
    {reconciliation.treatments.map((treatment) => <p key={treatment.cik}>CIK {treatment.cik}: {treatment.note} Register shares {n(treatment.shares)}; declared amendment chain {n(treatment.declaredChainShares)} (accessions {treatment.accessions.join(", ")}).</p>)}
    {reconciliation.findings.map((finding, index) => <p key={index}>{finding.quarter}: {finding.note ?? finding.kind} (CIK {finding.cik}).</p>)}
    <table>
      <caption>Reported 13F ownership by quarter. Positions are as of quarter end, reported up to 45 days later.</caption>
      <thead><tr><th scope="col">Quarter</th><th scope="col">Managers</th><th scope="col">Shares</th><th scope="col">13F ownership</th><th scope="col">13F + funds estimate</th><th scope="col">New</th><th scope="col">Increased</th><th scope="col">Decreased</th></tr></thead>
      <tbody>{data.history.slice().reverse().map((point) => <tr key={point.quarter}>
        <th scope="row">{quarterLabel(point.quarter)}</th><td>{point.managers}</td><td>{n(point.shares)}</td><td>{pct(point.pct)}</td>
        <td>{point.combined ? `${pct(point.combined.pct)} (${point.combined.institutions} groups)` : "—"}</td><td>{point.positions.new ?? "—"}</td><td>{point.positions.increased ?? "—"}</td><td>{point.positions.decreased ?? "—"}</td>
      </tr>)}</tbody>
    </table>
    <table>
      <caption>Register of reporting 13F managers, {quarterLabel(register.quarter)}, largest position first.</caption>
      <thead><tr><th scope="col">No.</th><th scope="col">Institution</th><th scope="col">SEC filer name</th><th scope="col">CIK</th><th scope="col">Shares</th><th scope="col">% outstanding</th><th scope="col">Q/Q change</th><th scope="col">Prior quarter</th><th scope="col">Filed</th><th scope="col">Filing</th></tr></thead>
      <tbody>{register.rows.map((row) => <tr key={row.cik}>
        <td>{row.rank}</td><th scope="row">{row.name}</th><td>{row.filerName}</td><td>{row.cik}</td><td>{n(row.shares)}</td><td>{pct(row.pctOutstanding, 4)}</td>
        <td>{row.change.status === "new" ? "New position" : row.change.status === "closed" ? "Position closed" : n(row.change.shares)}</td><td>{n(row.change.priorShares)}</td><td>{row.filingDate ?? "—"}</td>
        <td>{row.filing ? <Link href={row.filing.url}>{`${row.filing.forms.join(" + ")} · ${row.filing.accessions.join(", ")}`}</Link> : "Not in the SEC census snapshot"}{row.treatment ? ` · ${row.treatment.note}` : ""}</td>
      </tr>)}</tbody>
    </table>
  </section>;
}

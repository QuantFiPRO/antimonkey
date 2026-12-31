import type { FinancialBookSnapshot } from "../../../shared/data/financial-book/schema/schema";
import { SUPPLY_CONTROL } from "../../../shared/data/financial-book/market/supplyControl";
import { shareholderLetter2026, type ShareholderLetterPage } from "../../../shared/data/financial-book/company/shareholderLetter";
import { secShareholderLetter2026Pages, secShareholderLetterPages } from "../../edition/content/print/secLetterLayout";
import { ShareholderLetterData } from "./ShareholderLetterData";
import { DevelopmentsData, DilutionData, OwnershipData, PriceData } from "./FinancialBookResearchData";
import type { FinancialMode } from "../../../shared/utils/market/financials/financials";
import { buildAccessibleBook, buildInterimStatement, EVIDENCE_MARKS, formatBookChange, statementNotes } from "../../edition/content/content";
import { antimonyMarketSnapshot, marketFactDisplay } from "../../../shared/data/financial-book/market/market";
import { analystCoverage, analystTarget, formatUsd } from "../../../shared/data/financial-book/company/analystCoverage";
import { isForeignAdversary } from "../../print/pages/markets/market";
import { IDAHO_AGREEMENT } from "../../../shared/data/financial-book/company/idahoAgreement";

const exact = (value: number | null, eps = false) => value === null ? "Unavailable" : new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", minimumFractionDigits: eps ? 2 : 0, maximumFractionDigits: eps ? 6 : 0,
}).format(value);

/** Semantic equivalent of the print surfaces; readable without WebGL, photographs or API access. */
export function FinancialBookDetailedData({ snapshot, mode = "quarterly", periodKey, letterPages = secShareholderLetterPages() }: {
  snapshot: FinancialBookSnapshot; mode?: FinancialMode; periodKey?: string; letterPages?: readonly ShareholderLetterPage[];
}) {
  const detail = buildAccessibleBook(snapshot, mode, periodKey, letterPages);
  return <article aria-label="Financial book structured text and source data">
    <h2>{detail.companyName} · Financial research</h2>
    <p>Snapshot {detail.snapshotVersion}. Refreshed <time dateTime={detail.lastRefresh}>{detail.lastRefresh}</time>.</p>
    <section aria-label="Idaho JV operating agreement">
      <h3>Idaho Hydromet JV · {IDAHO_AGREEMENT.effectiveDate}</h3>
      {[...IDAHO_AGREEMENT.overview, ...IDAHO_AGREEMENT.guide].map(([heading, body]) => <p key={heading}><strong>{heading}.</strong> {body}</p>)}
      <p>{IDAHO_AGREEMENT.note}</p>
      <a href={IDAHO_AGREEMENT.url} target="_blank" rel="noreferrer">Read the complete SEC-filed operating agreement · Exhibit 10.1</a>
    </section>
    <ShareholderLetterData year="2026" letter={shareholderLetter2026} pages={secShareholderLetter2026Pages()} />
    <ShareholderLetterData year="2025" letter={detail.shareholderLetter} pages={detail.shareholderLetterPages} />
    <DevelopmentsData />
    {(["income", "cash"] as const).map((kind) => {
      const interim = buildInterimStatement(snapshot, kind);
      const notes = statementNotes(snapshot, kind);
      const markText = (mark: string) => Object.values(EVIDENCE_MARKS).find((entry) => entry.mark === mark)?.text;
      return <section key={kind} aria-label={`${kind === "income" ? "Income" : "Cash flow"} statement, three and year-to-date months`}>
        <h3>{kind === "income" ? "Income statement" : "Cash flows"} · {interim.quarterTitle}</h3>
        <table>
          <caption>{interim.quarterHeading} and {interim.ytdHeading?.toLowerCase() ?? "year to date"}, {interim.auditStatus}. Exact U.S. dollars{kind === "income" ? ", except per-share amounts" : ""}.</caption>
          <thead><tr><th scope="col">Line</th><th scope="col">3 months {interim.year}</th><th scope="col">3 months {interim.year - 1}</th><th scope="col">Change</th><th scope="col">Year to date {interim.year}</th><th scope="col">Year to date {interim.year - 1}</th><th scope="col">Change</th></tr></thead>
          <tbody>{interim.rows.map((row) => <tr key={row.key}>
            <th scope="row">{row.label}</th>
            {([[row.quarter, row.marks.quarter], [row.priorQuarter, row.marks.priorQuarter]] as const).map(([value, mark], index) => <td key={index}>{exact(value, row.unit === "USD/shares")}{mark && ` ${mark}`}</td>)}
            <td>{row.quarterChange}</td>
            {([[row.ytd, row.marks.ytd], [row.priorYtd, row.marks.priorYtd]] as const).map(([value, mark], index) => <td key={index}>{exact(value, row.unit === "USD/shares")}{mark && ` ${mark}`}</td>)}
            <td>{row.ytdChange}</td>
          </tr>)}</tbody>
        </table>
        {interim.marksUsed.map((mark) => <p key={mark}>{mark} {markText(mark)}</p>)}
        <p>Change: a percentage where the prior period was positive and the move under 1,000%; otherwise the dollar change.</p>
        {notes.map((note, index) => <p key={index}>Note {index + 1}. {note.fullText} {note.sources.map((source) => <a key={source.id} href={source.url} target="_blank" rel="noreferrer">{source.title}</a>)}</p>)}
      </section>;
    })}
    <section aria-labelledby="book-statement-heading">
      <h3 id="book-statement-heading">Income statement · {detail.statement.currentLabel}</h3>
      <p>Exact U.S. dollar figures, except earnings per share. {detail.statement.period.presentation === "year-to-date" && "This is a partial year, compared with the matching prior-year quarters."}</p>
      <table>
        <caption>Period ended {detail.statement.period.periodEnd}; report published {detail.statement.period.publicationDate ?? "date unavailable"}.</caption>
        <thead><tr><th scope="col">Metric</th><th scope="col">{detail.statement.currentLabel}</th><th scope="col">{detail.statement.priorLabel}</th>{detail.statement.showChangeColumn && <th scope="col">Year-over-year change</th>}</tr></thead>
        <tbody>{detail.statement.rows.map((row) => <tr key={row.key}>
          <th scope="row">{row.label}</th><td>{exact(row.current, row.unit === "USD/shares")}</td><td>{exact(row.prior, row.unit === "USD/shares")}</td>{detail.statement.showChangeColumn && <td>{formatBookChange(row.changePercent)}</td>}
        </tr>)}</tbody>
      </table>
      <p>{detail.statement.changeNote}</p>
    </section>
    <section aria-labelledby="book-cash-flow-heading">
      <h3 id="book-cash-flow-heading">Cash flow statement · {detail.cashFlow.currentLabel}</h3>
      <p>{detail.cashFlow.definition}</p>
      <p>{detail.cashFlow.derivedQuarter ? "Quarterly cash flows are differences of compatible published year-to-date statements, with both source filings retained." : "Values cover the reported fiscal duration."}</p>
      <table>
        <caption>Period {detail.cashFlow.period.periodStart} through {detail.cashFlow.period.periodEnd}; evidence available {detail.cashFlow.period.publicationDate ?? "date unavailable"}.</caption>
        <thead><tr><th scope="col">Metric</th><th scope="col">{detail.cashFlow.currentLabel}</th><th scope="col">{detail.cashFlow.priorLabel}</th>{detail.cashFlow.showChangeColumn && <th scope="col">Year-over-year change</th>}</tr></thead>
        <tbody>{detail.cashFlow.rows.map((row) => <tr key={row.key}>
          <th scope="row">{row.label}</th><td>{exact(row.current)}</td><td>{exact(row.prior)}</td>{detail.cashFlow.showChangeColumn && <td>{formatBookChange(row.changePercent)}</td>}
        </tr>)}</tbody>
      </table>
      <p>{detail.cashFlow.changeNote}</p>
    </section>
    <DilutionData />
    <section aria-labelledby="book-historical-heading">
      <h3 id="book-historical-heading">Historical financials · completed fiscal years</h3>
      <p>{detail.historical.note}</p>
      {detail.historical.insights.map((insight) => <p key={insight.label}>{insight.text}</p>)}
      <table>
        <caption>Annual figures behind the historical revenue, operating profitability and cash-flow charts.</caption>
        <thead><tr><th scope="col">Fiscal year</th><th scope="col">Revenue</th><th scope="col">Operating result</th><th scope="col">Operating cash flow</th><th scope="col">Signed cash PP&E purchases</th><th scope="col">Free cash flow</th><th scope="col">Latest cited publication date</th></tr></thead>
        <tbody>{detail.historical.chart.map((point) => <tr key={point.key}>
          <th scope="row">{point.label}</th><td>{exact(point.revenue)}</td><td>{exact(point.operatingIncome)}</td><td>{exact(point.operatingCashFlow)}</td><td>{exact(point.capex)}</td><td>{exact(point.freeCashFlow)}</td><td>{point.publicationDate ?? "Unavailable"}</td>
        </tr>)}</tbody>
      </table>
      {detail.historical.ytd && <p>{detail.historical.ytd.label}, {detail.historical.ytd.periodStart} through {detail.historical.ytd.periodEnd}, separately reported and not annualized: revenue {exact(detail.historical.ytd.values.rev)}; operating result {exact(detail.historical.ytd.values.oi)}; free cash flow {exact(detail.historical.ytd.values.fcf)}.</p>}
    </section>
    <section aria-labelledby="book-market-heading">
      <h3 id="book-market-heading">Global antimony market · USGS {antimonyMarketSnapshot.edition}</h3>
      <p>Mine production, reserves, trade, smelter output and rated processing capacity are distinct measures. The {antimonyMarketSnapshot.estimatedProductionYear} production figures are estimates. World reserve tonnage is a lower bound.</p>
      <table>
        <caption>Metric tonnes of antimony content. Withheld cells remain unavailable.</caption>
        <thead><tr><th scope="col">Country</th><th scope="col">2025 estimated mine production</th><th scope="col">Reserves</th></tr></thead>
        <tbody>{antimonyMarketSnapshot.worldMine.countries.map((country) => <tr key={country.isoCode}>
          <th scope="row">{country.country}{isForeignAdversary(country.isoCode) && " (foreign adversary)"}</th><td>{marketFactDisplay(country.production2025)}</td><td>{marketFactDisplay(country.reserves)}{country.reserves.note && ` · ${country.reserves.note}`}</td>
        </tr>)}</tbody>
      </table>
      <p>Rounded world mine total: {marketFactDisplay(antimonyMarketSnapshot.worldMine.total2025)} tonnes, excluding withheld U.S. output. World reserves: {marketFactDisplay(antimonyMarketSnapshot.worldMine.reserves)} tonnes. U.S. rated processing capacity: unavailable in this source; primary smelter production is not capacity.</p>
      <table>
        <caption>U.S. net import reliance, percent of apparent consumption; 2025 is estimated.</caption>
        <thead><tr><th scope="col">Year</th><th scope="col">Import reliance</th><th scope="col">Oxide imports, tonnes antimony content</th><th scope="col">Primary smelter output, tonnes</th></tr></thead>
        <tbody>{antimonyMarketSnapshot.unitedStates.history.map((year) => <tr key={year.year}>
          <th scope="row">{year.year}</th><td>{marketFactDisplay(year.netImportReliance)}%</td><td>{marketFactDisplay(year.importsOxide)}</td><td>{marketFactDisplay(year.primarySmelterProduction)}</td>
        </tr>)}</tbody>
      </table>
      <p>Foreign adversaries, printed in red in the binder, are the governments designated by the U.S. Department of Commerce in 15 CFR 791.4: China (including Hong Kong), Cuba, Iran, North Korea, Russia and the Maduro regime in Venezuela.</p>
      <table>
        <caption>Global supply shares by stage, {SUPPLY_CONTROL.period}. {SUPPLY_CONTROL.qualification}</caption>
        <thead><tr><th scope="col">Stage</th><th scope="col">Country</th><th scope="col">Share</th></tr></thead>
        <tbody>{(["extraction", "processing"] as const).flatMap((stage) => SUPPLY_CONTROL[stage].map((share) => <tr key={`${stage}-${share.isoCode}`}>
          <th scope="row">{stage === "extraction" ? "Mining" : "Processing"}</th><td>{share.country}</td><td>{share.percent.toFixed(1)}%</td>
        </tr>))}</tbody>
      </table>
      <ul>{[...antimonyMarketSnapshot.sources, SUPPLY_CONTROL.source].map((source) => <li key={source.id}><a href={source.url} target="_blank" rel="noreferrer">{source.title}</a> · published {source.publicationDate}</li>)}</ul>
    </section>
    <PriceData />
    <OwnershipData />
    <section aria-labelledby="book-analyst-heading">
      <h3 id="book-analyst-heading">Analyst coverage</h3>
      <p>Bibliographic facts and the rating and target lines each report prints, read on {analystCoverage.reviewedOn}. The reports themselves are proprietary and are not reproduced.</p>
      <table>
        <caption>Supplied research reports, newest first.</caption>
        <thead><tr><th scope="col">Firm</th><th scope="col">Published</th><th scope="col">Title</th><th scope="col">Rating</th><th scope="col">Target</th><th scope="col">Pages</th><th scope="col">Analysts</th><th scope="col">Printed line</th></tr></thead>
        <tbody>{analystCoverage.reports.map((report) => { const target = analystTarget(report); return <tr key={report.id}>
          <th scope="row">{report.firm}</th><td><time dateTime={report.reportDate}>{report.reportDate}</time></td><td>{report.title}</td><td>{report.rating ?? "Not printed"}</td>
          <td>{target.label} {target.value}{report.priorPriceTargetUsd !== null && ` (from ${formatUsd(report.priorPriceTargetUsd)})`}</td><td>{report.pages}</td><td>{report.analysts.join(", ")}</td>
          <td>“{report.evidence.quote}” (p. {report.evidence.page})</td>
        </tr>; })}</tbody>
      </table>
    </section>
    <details>
      <summary>Historical figures and chart data</summary>
      <table>
        <caption>{mode === "quarterly" ? "Quarterly" : "Annual / year-to-date"} reported figures. Missing values remain unavailable.</caption>
        <thead><tr><th scope="col">Period</th><th scope="col">Revenue</th><th scope="col">Net income</th><th scope="col">Operating cash flow</th><th scope="col">Capital expenditure</th><th scope="col">Free cash flow</th></tr></thead>
        <tbody>{detail.allReportedPeriods[mode].map((period) => <tr key={period.key}>
          <th scope="row">{period.label}</th><td>{exact(period.values.rev)}</td><td>{exact(period.values.ni)}</td><td>{exact(period.values.ocf)}</td><td>{exact(period.values.capex)}</td><td>{exact(period.values.fcf)}</td>
        </tr>)}</tbody>
      </table>
    </details>
    <details>
      <summary>Sources and data limitations</summary>
      <ul>{detail.sources.map((source) => <li key={source.id}><a href={source.url} target="_blank" rel="noreferrer">{source.title}</a>{source.publicationDate ? ` · published ${source.publicationDate}` : " · publication date unavailable"}</li>)}</ul>
      <ul>{detail.omissions.map((omission) => <li key={omission}>{omission}</li>)}</ul>
    </details>
  </article>;
}

import { useEffect, useMemo, useRef, useState } from "react";
import { fetchAvailableSessions, fetchPrintsSince, fetchSessionPrints, loadFlowTape, peekFlowTape, type FlowTape, type OptionPrint } from "../../../../../desktop/api/markets/options/optionsTape";
import { FLOW_MAX_QUOTE_AGE_MS, classifyPrint, etDateKey, printKey, summarizeFlow } from "../../../../utils/market/options/flow/optionsFlow";
import { contractLabel, etStamp, formatExpiry, formatStrike } from "../../../../utils/market/options/optionsContract";
import { capturedSessionInProgress, describePrintRead, formatUsd, sessionFrame } from "../../../../utils/market/options/adapters/optionsFlowView";
import { capturedSessionRows, historicalStockFlowBuckets, intradayStockFlowBuckets } from "../../../../utils/market/options/adapters/optionsFlowStockAdapter";
import { OptionsFlowChart } from "./chart/OptionsFlowChart";
import { OptionsFlowTrades } from "./chart/OptionsFlowTrades";
import { OptionsFlowSubtabs, type OptionsFlowSubtab } from "./OptionsFlowSubtabs";

const POLL_MS = 20_000;
const BUCKET_MS = 5 * 60_000;
const SESSION_LIMIT = 6_000;
const todayEtKey = () => etDateKey(Date.now());

export function TradeInspector({ print, onClose, onContract }: { print: OptionPrint; onClose: () => void; onContract: (contract: string) => void }) {
  const flow = classifyPrint(print, FLOW_MAX_QUOTE_AGE_MS);
  const read = describePrintRead(print);
  const field = (label: string, value: string | number | null | undefined) => <div><dt>{label}</dt><dd>{value === null || value === undefined || value === "" ? "Unavailable" : value}</dd></div>;
  return <div className="qflow-inspector-backdrop" onMouseDown={onClose}>
    <section className="qflow-inspector" role="dialog" aria-modal="true" aria-label="Captured trade details" onMouseDown={(event) => event.stopPropagation()}>
      <header>
        <div><small>CAPTURED TRADE · {etStamp(print.time, true)}</small><h2>{contractLabel(print.contract)}</h2></div>
        <button type="button" onClick={onClose} aria-label="Close trade details">×</button>
      </header>
      <div className="qflow-inspector-lead"><span className={`qflow-right-badge ${print.right}`}>{print.right.toUpperCase()}</span><strong>{formatUsd(print.premium)}</strong><span className={`qflow-read ${read.tone}`}>{read.label}</span></div>
      <dl>
        {field("Contract", print.contract)}{field("Expiration", formatExpiry(print.expiration))}{field("Strike", formatStrike(print.strike))}
        {field("Trade price", `$${print.price.toFixed(2)}`)}{field("Size", print.size.toLocaleString())}{field("Exchange", print.exchange)}
        {field("Conditions", print.conditions)}{field("Matched bid", print.bid === null ? null : `$${print.bid.toFixed(2)}`)}{field("Matched ask", print.ask === null ? null : `$${print.ask.toFixed(2)}`)}
        {field("Quote age", print.quoteAgeMs === null ? null : `${print.quoteAgeMs.toLocaleString()} ms`)}{field("Quote source", print.quoteSource)}{field("Tape side", print.side)}
        {field("Capture source", print.captureSource)}{field("Open interest", print.openInterest)}{field("IV", print.iv === null ? null : `${(print.iv * 100).toFixed(1)}%`)}
        {field("Delta", print.delta)}{field("Gamma", print.gamma)}{field("Underlying spot", print.spot === null ? null : `$${print.spot.toFixed(2)}`)}
      </dl>
      <p className="qflow-inspector-note">{flow.classified ? "Direction uses the matched NBBO under the 60-second quote-age gate." : `No directional claim: ${read.label}.`} Missing snapshot fields are unavailable, not zero.</p>
      <button type="button" className="qflow-inspect-contract" onClick={() => { onContract(print.contract); onClose(); }}>Inspect contract trades</button>
    </section>
  </div>;
}

/** Private desktop flow surface, using the retained UAMY tape as its only source. */
export function OptionsFlow() {
  const [subtab, setSubtab] = useState<OptionsFlowSubtab>("flow");
  const [sessions, setSessions] = useState<string[]>([]);
  const [historicalSession, setHistoricalSession] = useState("");
  const [loaded, setLoaded] = useState<{ date: string; prints: OptionPrint[]; limited: boolean; error: string | null } | null>(null);
  const [tape, setTape] = useState<FlowTape | null>(() => peekFlowTape());
  const [tapeLoading, setTapeLoading] = useState(true);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [now, setNow] = useState(Date.now);
  const [error, setError] = useState<string | null>(null);
  const [tapeError, setTapeError] = useState<string | null>(null);
  const [selectedBucket, setSelectedBucket] = useState<number | null>(null);
  const [contract, setContract] = useState<string | null>(null);
  const [selectedTrade, setSelectedTrade] = useState<OptionPrint | null>(null);
  const [live, setLive] = useState(false);
  const seenKeys = useRef<Set<string>>(new Set());
  const newestTime = useRef<string | null>(null);

  // Refresh at minute boundaries so the session badge retires at the close,
  // even when the page stays open. Focus catches up after a suspended webview.
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = window.setTimeout(update, 60_000 - now % 60_000);
    window.addEventListener("focus", update);
    return () => { window.clearTimeout(timer); window.removeEventListener("focus", update); };
  }, [now]);

  useEffect(() => {
    let cancelled = false;
    fetchAvailableSessions(400).then((available) => {
      if (cancelled) return;
      setSessions(available);
      setHistoricalSession((current) => current || available[0] || "");
    }).catch((reason) => { if (!cancelled) setError(reason instanceof Error ? reason.message : String(reason)); })
      .finally(() => { if (!cancelled) setSessionsLoading(false); });
    loadFlowTape().then((snapshot) => { if (!cancelled) setTape(snapshot); })
      .catch((reason) => { if (!cancelled) setTapeError(reason instanceof Error ? reason.message : String(reason)); })
      .finally(() => { if (!cancelled) setTapeLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const currentSession = subtab === "flow" ? sessions[0] ?? "" : historicalSession;
  const prints = loaded?.date === currentSession ? loaded.prints : [];
  const limited = loaded?.date === currentSession && loaded.limited;

  useEffect(() => {
    if (!currentSession) return;
    let cancelled = false;
    setSelectedBucket(null);
    setContract(null);
    setSelectedTrade(null);
    fetchSessionPrints(currentSession, SESSION_LIMIT).then((rows) => {
      if (cancelled) return;
      setLoaded({ date: currentSession, prints: rows, limited: rows.length >= SESSION_LIMIT, error: null });
      seenKeys.current = new Set(rows.map(printKey));
      newestTime.current = rows[0]?.time ?? null;
      setLive(subtab === "flow" && currentSession === todayEtKey());
    }).catch((reason) => {
      if (cancelled) return;
      const message = reason instanceof Error ? reason.message : String(reason);
      setLoaded((current) => current?.date === currentSession
        ? { ...current, error: message }
        : { date: currentSession, prints: [], limited: false, error: message });
    });
    return () => { cancelled = true; };
  }, [currentSession, subtab]);

  useEffect(() => {
    if (!live || subtab !== "flow" || currentSession !== todayEtKey()) return;
    let cancelled = false;
    const poll = async () => {
      if (!newestTime.current) return;
      try {
        const incoming = await fetchPrintsSince(newestTime.current, 1_000);
        if (cancelled) return;
        const added = incoming.filter((print) => !seenKeys.current.has(printKey(print)) && etDateKey(Date.parse(print.time)) === currentSession);
        if (added.length === 0) return;
        for (const print of added) seenKeys.current.add(printKey(print));
        newestTime.current = added[0].time;
        setLoaded((current) => current?.date === currentSession ? { ...current, prints: [...added, ...current.prints] } : current);
      } catch { /* Expected fallback: Retain the loaded session and retry on the next poll. */ }
    };
    const timer = window.setInterval(() => { void poll(); }, POLL_MS);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [live, currentSession, subtab]);

  useEffect(() => {
    if (!selectedTrade) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setSelectedTrade(null); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [selectedTrade]);

  const frame = useMemo(() => currentSession && prints.length ? sessionFrame(currentSession, prints) : null, [currentSession, prints]);
  const intradayBuckets = useMemo(() => frame ? intradayStockFlowBuckets(prints, frame.open, frame.close, BUCKET_MS) : [], [prints, frame]);
  const todayEt = etDateKey(now);
  const historicalRows = useMemo(() => tape ? capturedSessionRows(tape, todayEt) : [], [tape, todayEt]);
  const historicalBuckets = useMemo(() => historicalStockFlowBuckets(historicalRows), [historicalRows]);
  const scopedPrints = useMemo(() => contract ? prints.filter((print) => print.contract === contract) : prints, [prints, contract]);
  const totals = useMemo(() => summarizeFlow(scopedPrints, FLOW_MAX_QUOTE_AGE_MS), [scopedPrints]);
  // A newly selected date is pending before its fetch effect even starts.
  // Both successful empty reads and failures settle that date explicitly.
  const pending = sessionsLoading || Boolean(currentSession && loaded?.date !== currentSession);
  const sessionError = error ?? (loaded?.date === currentSession ? loaded.error : null);
  return <>
    <div className="qflow-page">
      <OptionsFlowSubtabs value={subtab} onChange={setSubtab} totals={totals} loading={pending} />
      {subtab === "historical" && <div className="qflow-history-control">
        <label htmlFor="qflow-session">CAPTURED SESSION</label>
        <select id="qflow-session" value={historicalSession} onChange={(event) => setHistoricalSession(event.target.value)} disabled={sessions.length === 0}>
          {sessions.length === 0 && <option value="">{sessionsLoading ? "Loading sessions…" : "No sessions available"}</option>}
          {sessions.map((date) => <option value={date} key={date}>{date}{capturedSessionInProgress(date, now) ? " · in progress" : ""}</option>)}
        </select>
      </div>}
      {sessionError && prints.length === 0 && !pending ? <div className="qflow-state" role="alert">Options tape unavailable: {sessionError}</div> : !sessionsLoading && sessions.length === 0 ? <div className="qflow-state">No captured UAMY options sessions are available in the retained tape.</div> : <>
        {subtab === "flow" ? <OptionsFlowChart buckets={intradayBuckets} variant="intraday" selectedKey={selectedBucket === null ? null : String(selectedBucket)} onSelect={(key) => setSelectedBucket(key === null ? null : Number(key))} loading={pending} />
          : <OptionsFlowChart buckets={historicalBuckets} variant="historical" selectedKey={historicalSession} onSelect={(key) => { if (key && sessions.includes(key)) setHistoricalSession(key); }} loading={tapeLoading && !tape} />}
        {tapeError && subtab === "historical" && <p className="qflow-coverage warning">Daily chart unavailable: {tapeError}.</p>}
        {limited && <p className="qflow-coverage warning">The selected session reached the {SESSION_LIMIT.toLocaleString()}-print read limit. Its trades and premium splits may be incomplete.</p>}
        <OptionsFlowTrades prints={prints} bucketStart={subtab === "flow" ? selectedBucket : null} bucketMs={BUCKET_MS} onClearBucket={() => setSelectedBucket(null)} contract={contract} onContractChange={setContract} onTradeSelect={setSelectedTrade} selectedPrintKey={selectedTrade ? printKey(selectedTrade) : null} loading={pending} historical={subtab === "historical"} />
      </>}
    </div>
    {selectedTrade && <TradeInspector print={selectedTrade} onClose={() => setSelectedTrade(null)} onContract={setContract} />}
  </>;
}

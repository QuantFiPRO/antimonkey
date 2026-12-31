import { PRICE_SYMBOL, renderTranscriptIndex } from "./index/TranscriptIndex";
import { renderTranscriptReader } from "./reader/TranscriptReader";
import { useState,useEffect,useLayoutEffect,useMemo,useRef } from "react";
import type { InputRef } from "antd";
import { usePageData } from "../../../../../support/pageData/PageDataContext";
import { TranscriptHeaderSearch } from "./index/TranscriptHeaderSearch";
import { recordPriceHistory,type RecordPriceBar } from "../../../../../utils/market/sessions/prices/history/recordPrices";
import { closeOnOrBefore,etDayKey } from "../../../../../utils/market/sessions/prices/history/closeOnDate";
import { transcriptDateLabel } from "../../../../../utils/features/editorial/transcripts/dates/transcriptDays";
import { useTranscriptDay } from "./index/useTranscriptDay";
import { useTranscriptLoad } from "./index/useTranscriptLoad";
import { transcriptWordCount } from "../../../../../utils/features/editorial/transcripts/dates/transcriptLength";
import { activateTranscriptMatch } from "../../../../../utils/features/editorial/transcripts/search/transcriptSearch";
import { fitTranscriptTitles } from "../../../../../utils/features/editorial/transcripts/search/transcriptTitleFit";

/** Strip HTML tags to get plain text for searching */
function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, " ").replace(/&[a-z]+;/gi, " ").replace(/\s+/g, " ");
}

/** Count case-insensitive occurrences of needle in haystack */
function countMatches(haystack: string, needle: string): number {
  const h = haystack.toLowerCase();
  const n = needle.toLowerCase();
  let count = 0;
  let pos = 0;
  while ((pos = h.indexOf(n, pos)) !== -1) {
    count++;
    pos += n.length;
  }
  return count;
}

export function Transcripts() {
  const data = usePageData();
  const currentDay = useTranscriptDay();
  const [search, setSearch] = useState("");
  const [listSearchOpen, setListSearchOpen] = useState(false);
  const { transcripts, selectedId, setSelectedId, loading, loadFailed, searchLoading, searchFailed, retry, openReader: loadReader } = useTranscriptLoad(data, search);
  const [readerSearchOpen, setReaderSearchOpen] = useState(false);
  const readerSearchRef = useRef<InputRef>(null);
  const readerSearchToggleRef = useRef<HTMLButtonElement>(null);
  const readerMatchesRef = useRef<HTMLElement[]>([]);
  const [readerMatch, setReaderMatch] = useState({ index: -1, count: 0 });
  // Daily UAMY bars, ascending by ET session date; null until loaded.
  const [dailyBars, setDailyBars] = useState<RecordPriceBar[] | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const lastOpened = useRef<string | null>(null);
  const openReader = (id: string) => { lastOpened.current = id; setReaderSearchOpen(false); loadReader(id); };
  const collapseReaderSearch = () => {
    setReaderSearchOpen(false);
    readerSearchToggleRef.current?.focus({ preventScroll: true });
  };
  const closeReader = () => {
    setSelectedId(null);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-transcript-id="${CSS.escape(lastOpened.current ?? "")}"]`)?.focus({ preventScroll: true }));
  };

  // The full stored history (transcripts reach back to 2020) plus Yahoo's last
  // few sessions, which cover any day InfluxDB has not ingested yet.
  useEffect(() => {
    let cancelled = false;
    Promise.all([data.dailyHistory(PRICE_SYMBOL), data.recentDailyBars(PRICE_SYMBOL), data.splitEvents(PRICE_SYMBOL)])
      .then(([stored, live, splits]) => {
        if (!cancelled) setDailyBars(recordPriceHistory(stored, live, splits));
      })
      .catch((err) => {
        console.error("[Transcripts] price history load error:", err);
        if (!cancelled) setDailyBars([]);
      });
    return () => {
      cancelled = true;
    };
  }, [data]);

  // Close on each transcript's ET date, or the last close before it.
  const closeById = useMemo(() => {
    const map = new Map<string, RecordPriceBar | null>();
    if (!dailyBars) return map;
    for (const t of transcripts) {
      const bar = closeOnOrBefore(dailyBars, etDayKey(t.date));
      map.set(t.id, bar);
    }
    return map;
  }, [transcripts, dailyBars]);

  useEffect(() => {
    if (!selectedId || !bodyRef.current) return;
    bodyRef.current.focus({ preventScroll: true });
    bodyRef.current.scrollTop = 0;
  }, [selectedId]);

  useEffect(() => {
    if (readerSearchOpen) readerSearchRef.current?.focus({ preventScroll: true });
  }, [readerSearchOpen]);

  const maxLength = useMemo(() => {
    return transcripts.reduce((maximum, transcript) => Math.max(maximum, transcriptWordCount(transcript)), 1);
  }, [transcripts]);

  // Pre-strip HTML for search — only recompute when transcripts change
  const plainTexts = useMemo(() => {
    return transcripts.map((t) => ({
      id: t.id,
      text: stripHtml(t.transcript || "") + " " + (t.title || "") + " " + (t.text || ""),
    }));
  }, [transcripts]);

  // Compute match counts per transcript
  const matchCounts = useMemo(() => {
    if (search.length < 3) return new Map<string, number>();
    const counts = new Map<string, number>();
    for (const pt of plainTexts) {
      const n = countMatches(pt.text, search);
      if (n > 0) counts.set(pt.id, n);
    }
    return counts;
  }, [search, plainTexts]);

  const isSearching = search.length >= 3;

  // Sort: default is most recent first; when searching, matched cards first (by count desc), then by date
  const sortedTranscripts = useMemo(() => {
    return [...transcripts].sort((a, b) => {
      if (isSearching) {
        const countDiff = (matchCounts.get(b.id) || 0) - (matchCounts.get(a.id) || 0);
        if (countDiff !== 0) return countDiff;
      }
      return new Date(b.date).getTime() - new Date(a.date).getTime();
    });
  }, [transcripts, matchCounts, isSearching]);

  const selected = useMemo(() => {
    if (!selectedId) return null;
    return transcripts.find((t) => t.id === selectedId) || null;
  }, [selectedId, transcripts]);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    let active = true;
    const fit = () => { if (active) fitTranscriptTitles(list); };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(list);
    // Web fonts can change a title's width without resizing the list itself.
    void document.fonts.ready.then(fit);
    document.fonts.addEventListener("loadingdone", fit);
    return () => {
      active = false;
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone", fit);
    };
  }, [sortedTranscripts, isSearching, loading, selectedId]);

  // Refresh after React renders each query; never move focus away from typing.
  useEffect(() => {
    const scroller = bodyRef.current;
    const matches = selected && search && scroller
      ? Array.from(scroller.querySelectorAll<HTMLElement>(".transcript-body [data-transcript-match]"))
      : [];
    readerMatchesRef.current = matches;
    setReaderMatch({ index: scroller ? activateTranscriptMatch(scroller, matches, 0) : -1, count: matches.length });
  }, [selectedId, selected?.transcript, search]);

  const navigateReaderMatch = (direction: number) => {
    if (!bodyRef.current) return;
    const index = activateTranscriptMatch(bodyRef.current, readerMatchesRef.current, readerMatch.index + direction);
    setReaderMatch({ index, count: readerMatchesRef.current.length });
  };

  const fmtDate = transcriptDateLabel;

  // Search folds into the column header row; while open, an active search
  // reports its totals there. The live region stays mounted (empty when idle)
  // so a result is announced.
  const totalMatches = useMemo(() => {
    let total = 0;
    for (const count of matchCounts.values()) total += count;
    return total;
  }, [matchCounts]);
  const headerSearch = (
    <TranscriptHeaderSearch
      value={search}
      onChange={setSearch}
      open={listSearchOpen}
      setOpen={setListSearchOpen}
      summary={isSearching && !loading && !searchLoading && !searchFailed && transcripts.length > 0 && (
        <>
          <span className="transcripts-toolbar-fig">{totalMatches.toLocaleString()}</span> {totalMatches === 1 ? "match" : "matches"}
          {" in "}
          <span className="transcripts-toolbar-fig">{matchCounts.size}</span> of {transcripts.length}
        </>
      )}
    />
  );

  const rendered = renderTranscriptReader({
    selected, closeReader, fmtDate, search, readerMatch, readerSearchOpen, collapseReaderSearch,
    navigateReaderMatch, readerSearchRef, setSearch, readerSearchToggleRef, setReaderSearchOpen,
    bodyRef,
  });
  if (rendered) return rendered;

  return renderTranscriptIndex({
    loading, loadFailed, searchLoading, searchFailed, retry,
    headerSearch, transcripts, listRef, isSearching, sortedTranscripts, maxLength, matchCounts,
    closeById, currentDay, openReader, fmtDate, dailyBars,
  });
}

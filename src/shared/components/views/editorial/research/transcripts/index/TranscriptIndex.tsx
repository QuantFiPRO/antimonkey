import { PageLoader } from "../../../../../shell/loading/orb/LoadingOrb";
import { AmButton } from "../../../../../ui";
import type { TranscriptRecord } from "../../../../../../support/model/types";
import type { RecordPriceBar } from "../../../../../../utils/market/sessions/prices/history/recordPrices";
import { Range52Week } from "../../../../market/quote/Range52Week";
import { formatClose } from "../../../../../../utils/market/sessions/prices/history/closeOnDate";
import { transcriptDaysAgo, transcriptShortDateLabel } from "../../../../../../utils/features/editorial/transcripts/dates/transcriptDays";
import { transcriptTitle } from "../../../../../../utils/features/editorial/transcripts/titles/transcriptTitles";
import { transcriptWordCount } from "../../../../../../utils/features/editorial/transcripts/dates/transcriptLength";

function lengthLabel(words: number): string {
  if (words >= 2000) return "Extra Long";
  if (words >= 1500) return "Long";
  if (words >= 1000) return "Medium";
  if (words >= 500) return "Short";
  return "Tiny";
}

/** Transcripts are all UAMY; the close column prices that ticker. */
export const PRICE_SYMBOL = "UAMY";

interface RenderTranscriptIndexOptions {
  loading: boolean;
  loadFailed: boolean;
  searchLoading: boolean;
  searchFailed: boolean;
  retry: () => void;
  headerSearch: React.JSX.Element;
  transcripts: TranscriptRecord[];
  listRef: React.RefObject<HTMLDivElement | null>;
  isSearching: boolean;
  sortedTranscripts: TranscriptRecord[];
  maxLength: number;
  matchCounts: Map<string, number>;
  closeById: Map<string, RecordPriceBar | null>;
  currentDay: string;
  openReader: (id: string) => void;
  fmtDate: (recordedDate: string) => string;
  dailyBars: RecordPriceBar[] | null;
}

export function renderTranscriptIndex({
  loading, loadFailed, searchLoading, searchFailed, retry, headerSearch, transcripts, listRef, isSearching, sortedTranscripts, maxLength, matchCounts,
  closeById, currentDay, openReader, fmtDate, dailyBars,
}: RenderTranscriptIndexOptions) {
  const failed = (
    <div className="transcript-coming-soon" role="alert">
      <span className="transcript-coming-title">Transcripts could not be loaded</span>
      <AmButton onClick={retry}>Try again</AmButton>
    </div>
  );
  return (
    <div className="transcripts-page">
      {loading ? (
        <PageLoader label="Loading transcripts" />
      ) : loadFailed ? failed : transcripts.length === 0 ? (
        <div className="transcript-coming-soon">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2a3 3 0 0 0-3 3v4a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>
          <span className="transcript-coming-title">No Transcripts Yet</span>
          <span className="transcript-coming-desc">Transcripts will appear here once loaded into PocketBase.</span>
        </div>
      ) : (
        <div ref={listRef} className={`transcripts-grid am-edge-scroll${isSearching ? " has-hits" : ""}`} tabIndex={0} aria-label="Transcript list">
          <div className={`transcripts-cols${isSearching ? " has-hits" : ""}`}>
            <span data-transcript-column="date">Date</span>
            <span data-transcript-column="days" className="num transcript-days-heading">Days Ago</span>
            <span data-transcript-column="price" className="num transcript-price-heading">Stock Price</span>
            <span data-transcript-column="52w" className="transcript-52w-heading" title="Where the stock close sat in its trailing 52-week range on the recording date">52W</span>
            <span data-transcript-column="title" className="transcript-title-heading">Transcript Title</span>
            <span data-transcript-column="length" className="transcript-length-heading"><span>Length</span></span>
            {isSearching && <span data-transcript-column="matches" className="transcript-matches-heading" aria-hidden="true" />}
            {headerSearch}
          </div>
          {/* The header, and with it the open search field, stays mounted while a
              first search fetches full texts, so typing keeps its focus. */}
          {searchLoading ? <PageLoader label="Searching transcripts" /> : searchFailed ? failed : sortedTranscripts.map((t, index) => {
            const title = transcriptTitle(t);
            const words = transcriptWordCount(t);
            const pct = maxLength > 0 ? Math.min((words / maxLength) * 100, 100) : 0;
            const matches = matchCounts.get(t.id);
            const dimmed = isSearching && !matches;
            const close = closeById.get(t.id);
            const daysAgo = transcriptDaysAgo(t.date, currentDay);
            const type = t.type?.trim() ?? "";
            const typeLabel = type.charAt(0).toUpperCase() + type.slice(1).toLowerCase();
            return (
              <div
                key={t.id}
                data-transcript-id={t.id}
                role="button"
                tabIndex={dimmed ? -1 : 0}
                aria-label={`Read ${title}`}
                style={{ animationDelay: `${Math.min(index, 12) * 12}ms` }}
                className={`transcript-card ${dimmed ? "transcript-card-dimmed" : ""}`}
                onClick={() => openReader(t.id)}
                onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openReader(t.id); } }}
              >
                <span data-transcript-column="date" className="transcript-card-date">
                  <span className="transcript-date-long">{t.date ? fmtDate(t.date) : ""}</span>
                  <span className="transcript-date-short">{t.date ? transcriptShortDateLabel(t.date) : ""}</span>
                </span>
                <span data-transcript-column="days" className="transcript-card-days" title="Calendar days since recording (Eastern Time)">{daysAgo ?? "—"}</span>
                <span
                  data-transcript-column="price"
                  className={`transcript-card-close${close ? "" : " transcript-card-close-none"}`}
                  title={close ? `${PRICE_SYMBOL} close, ${close.date}` : undefined}
                >
                  {dailyBars ? formatClose(close?.close) : ""}
                </span>
                <span data-transcript-column="52w" className="transcript-card-52w" title={close ? `Trailing 52-week range as of ${close.date}` : "No price history for this recording date"}>
                  {dailyBars && <Range52Week range={close?.range52w} />}
                </span>
                <div data-transcript-column="title" className="transcript-card-quarter">
                  <span className="transcript-card-title-text">{title}</span>
                  {type && (
                    <span className={`transcript-type-chip quote-change-pill ${type.toLowerCase().startsWith("v") ? "type-video" : "type-default"}`} title={type}>
                      <span>{typeLabel}</span>
                    </span>
                  )}
                </div>
                {t.text && <div data-transcript-column="title" className="transcript-card-range">{t.text}</div>}
                <div data-transcript-column="length" className="transcript-word-section">
                  <span className="transcript-word-label">{lengthLabel(words)}</span>
                  <div className="transcript-word-bar">
                    <div className="transcript-word-fill" style={{ width: `${pct}%`, opacity: 0.32 + pct * 0.0068 }} />
                  </div>
                  <span className="transcript-word-count">{words > 0 ? words.toLocaleString() : "—"}</span>
                </div>
                {isSearching && matches && (
                  <div data-transcript-column="matches" className="transcript-match-count">
                    <span className="transcript-match-number">{matches}</span>
                    <span className="transcript-match-label">{matches === 1 ? "match" : "matches"}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

import type { InputRef } from "antd";
import type { TranscriptRecord } from "../../../../../../support/model/types";
import { AmButton } from "../../../../../ui";
import { SearchInput } from "../../../../../shell/navigation/toolbar/SearchInput";
import { TranscriptContent } from "./TranscriptContent";
import { TracingBeam } from "../../../../../ui/animation/tracing-beam";
import { transcriptWordCount } from "../../../../../../utils/features/editorial/transcripts/dates/transcriptLength";

interface RenderTranscriptReaderOptions {
  selected: TranscriptRecord | null;
  closeReader: () => void;
  fmtDate: (recordedDate: string) => string;
  search: string;
  readerMatch: { index: number; count: number; };
  readerSearchOpen: boolean;
  collapseReaderSearch: () => void;
  navigateReaderMatch: (direction: number) => void;
  readerSearchRef: React.RefObject<InputRef | null>;
  setSearch: React.Dispatch<React.SetStateAction<string>>;
  readerSearchToggleRef: React.RefObject<HTMLButtonElement | null>;
  setReaderSearchOpen: React.Dispatch<React.SetStateAction<boolean>>;
  bodyRef: React.RefObject<HTMLDivElement | null>;
}

export function renderTranscriptReader({
  selected, closeReader, fmtDate, search, readerMatch, readerSearchOpen, collapseReaderSearch,
  navigateReaderMatch, readerSearchRef, setSearch, readerSearchToggleRef, setReaderSearchOpen, bodyRef,
}: RenderTranscriptReaderOptions) {
  if (selected) {
    return (
      <>
        <div className="transcripts-page">
        <div className="transcript-expanded transcript-page-reader" onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); closeReader(); } }}>
          <div className="transcript-expanded-header">
            <div className="transcript-reader-leading">
              <AmButton className="am-btn transcript-back-btn" onClick={closeReader}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
                Back
              </AmButton>
              <div className="transcript-heading-meta">
                <time className="transcript-meta-item" dateTime={selected.date}>{fmtDate(selected.date)}</time>
                {transcriptWordCount(selected) > 0 && <span className="transcript-meta-item">{transcriptWordCount(selected).toLocaleString()} words</span>}
              </div>
            </div>
            <h2 className="transcript-expanded-title am-page-title">{selected.title}</h2>
            <div className="transcript-reader-actions">
              <span className="transcript-reader-match-status" role="status" aria-live="polite"
                aria-label={search ? (readerMatch.count ? `Match ${readerMatch.index + 1} of ${readerMatch.count} in transcript body` : "No matches in transcript body") : undefined}>
                {search && `${readerMatch.index + 1} / ${readerMatch.count}`}
              </span>
              {readerSearchOpen && (
                <div id="transcript-reader-search" className="transcript-reader-search" onKeyDown={event => {
                  if (event.key === "Escape") {
                    event.preventDefault();
                    event.stopPropagation();
                    collapseReaderSearch();
                  } else if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
                    event.preventDefault();
                    navigateReaderMatch(event.shiftKey ? -1 : 1);
                  }
                }}>
                  <SearchInput inputRef={readerSearchRef} placeholder="Search transcripts..." value={search} onChange={setSearch}/>
                </div>
              )}
              {search && <div className="transcript-match-navigation" role="group" aria-label="Transcript matches">
                <AmButton className="am-icon-btn" aria-label="Previous match" title="Previous match (Shift+Enter)" disabled={!readerMatch.count} onClick={() => navigateReaderMatch(-1)}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>
                </AmButton>
                <AmButton className="am-icon-btn" aria-label="Next match" title="Next match (Enter)" disabled={!readerMatch.count} onClick={() => navigateReaderMatch(1)}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
                </AmButton>
              </div>}
              <AmButton ref={readerSearchToggleRef} className="am-icon-btn transcript-search-toggle"
                aria-label={readerSearchOpen ? "Collapse transcript search" : "Search transcripts"}
                title={readerSearchOpen ? "Collapse transcript search" : "Search transcripts"}
                aria-expanded={readerSearchOpen} aria-controls={readerSearchOpen ? "transcript-reader-search" : undefined}
                onClick={() => readerSearchOpen ? collapseReaderSearch() : setReaderSearchOpen(true)}>
                {readerSearchOpen
                  ? <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
                  : <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>}
              </AmButton>
            </div>
          </div>
          <div className="transcript-expanded-body am-edge-scroll" ref={bodyRef} tabIndex={0} aria-label="Transcript reading area">
            <TracingBeam scrollRef={bodyRef}>
              <TranscriptContent transcript={selected} search={search}/>
            </TracingBeam>
          </div>
        </div>
      </div>
      </>
    );
  }
  return null;
}

import { useEffect, useRef } from "react";
import type { TranscriptRecord } from "../../../../../../support/model/types";
import { etDayKey } from "../../../../../../utils/market/sessions/prices/history/closeOnDate";
import { TranscriptContent } from "./TranscriptContent";
import { TracingBeam } from "../../../../../ui/animation/tracing-beam";
import { AmButton, AmModal } from "../../../../../ui";

/**
 * A transcript opened from the Timeline: one flat panel — title and date, a
 * single hairline, then the text in a centred reading column that scrolls on
 * its own. The reader's own word count stays on the Transcripts page.
 */
export function TranscriptModal({ transcript, onClose }: { transcript: TranscriptRecord; onClose: () => void }) {
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => { body.current?.focus({ preventScroll: true }); }, [transcript.id]);
  const day = etDayKey(transcript.date);
  return <AmModal onCancel={onClose} classNames={{ mask: "am-modal-mask" }} aria-label={transcript.title || "Transcript"}>
    <section className="transcript-modal transcript-expanded">
      <header className="transcript-expanded-header">
        <div className="transcript-heading">
          <h2 className="transcript-expanded-title am-page-title">{transcript.title || "Transcript"}</h2>
          {day && <div className="transcript-heading-meta">
            <time className="transcript-meta-item" dateTime={day}>{new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}</time>
          </div>}
        </div>
        <AmButton className="am-icon-btn transcript-modal-close" aria-label="Close transcript" onClick={onClose}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </AmButton>
      </header>
      <div ref={body} className="transcript-expanded-body am-edge-scroll" tabIndex={0} aria-label="Transcript reading area">
        <TracingBeam scrollRef={body}>
          <TranscriptContent transcript={transcript}/>
        </TracingBeam>
      </div>
    </section>
  </AmModal>;
}

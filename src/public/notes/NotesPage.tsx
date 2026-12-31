import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ContentIdea } from "../../shared/support/model/types";
import { NoteCardBody } from "../../shared/support/editing/notes/board/NoteCard";
import { NoteMarkdown } from "../../shared/support/editing/notes/editor/NoteMarkdown";
import { noteDocument } from "../../shared/support/editing/notes/editor/noteDocument";
import { isSingleImageNote } from "../../shared/support/editing/notes/media/singleImage";
import { boardReadingOrder } from "../../shared/utils/features/editorial/content/board/contentBoard";
import { AmButton, AmModal } from "../../shared/components/ui";
import { publicNotes } from "./publicNotes";
import { publicNotesLayout } from "./publicNotesLayout";
import { PageLoader } from "../../shared/components/shell/loading/orb/LoadingOrb";
import "../../shared/styles/pages/editorial/notes/notes-public.css";

let noLiveNotes = false;

export function NotesPage() {
  const [notes, setNotes] = useState<ContentIdea[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [opened, setOpened] = useState<string | null>(null);
  const [unit, setUnit] = useState(77);
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const abort = new AbortController();
    const load = async () => {
      try {
        let response = noLiveNotes ? null : await fetch("/api/notes", { signal: abort.signal });
        // antimonkey.app answers 404: no live feed this visit, so later polls skip the Worker request.
        if (response?.status === 404) noLiveNotes = true;
        // No live feed (static host, desktop, or no PocketBase configured): the published snapshot.
        if (!response?.ok || response.headers.get("content-type")?.includes("text/html")) response = await fetch("/data/public/notes.json", { signal: abort.signal });
        if (!response.ok) throw new Error("Notes unavailable");
        const records: unknown = await response.json();
        if (!Array.isArray(records)) throw new Error("Invalid notes");
        if (!abort.signal.aborted) { setNotes(publicNotes(records)); setLoading(false); setFailed(false); }
      } catch {
        if (!abort.signal.aborted) { setNotes([]); setOpened(null); setFailed(true); setLoading(false); }
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 30000);
    return () => { window.clearInterval(timer); abort.abort(); };
  }, []);
  useLayoutEffect(() => {
    if (!grid.current) return;
    const observer = new ResizeObserver(([entry]) => setUnit(Math.max(12, (entry.contentRect.width - 16 * 11) / 12)));
    observer.observe(grid.current); return () => observer.disconnect();
  }, []);
  const visible = useMemo(() => boardReadingOrder(notes), [notes]);
  const positions = useMemo(() => publicNotesLayout(visible), [visible]);
  const selected = notes.find(note => note.id === opened);
  return <div className="notes-public-page am-edge-scroll">
    {loading ? <PageLoader label="Loading notes" /> : failed || !visible.length ? <div className="notes-public-empty" role="status">{failed ? "Could not load notes." : "No notes yet."}</div> : null}
    <div ref={grid} className="content-grid notes-public-grid" style={{ "--content-row": `${unit}px` } as React.CSSProperties}>
      {visible.map(note => {
        const position = positions.get(note.id)!;
        return <div key={note.id} className="content-card notes-public-card"
          role="button" tabIndex={0} aria-label={`Open ${note.text || "note"}`}
          style={{ gridColumn: `${position.col} / span ${position.cols}`, gridRow: `${position.row} / span ${position.rows}` }}
          onClick={() => setOpened(note.id)}
          onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setOpened(note.id); } }}>
          <NoteCardBody idea={note} srcFor={image => image}/>
        </div>;
      })}
    </div>
    <AmModal open={Boolean(selected)} onCancel={() => setOpened(null)} classNames={{ mask: "am-modal-mask" }} aria-label={selected?.text || "Note"}>
      {selected && <div className={`am-modal notes-reader-panel${isSingleImageNote(selected) ? " notes-reader-single" : ""}`}>
      <header className="notes-reader-head"><h2>{selected.text || "Note"}</h2><AmButton className="am-btn am-btn-quiet" aria-label="Close note" onClick={() => setOpened(null)}>×</AmButton></header>
      <div className="notes-public-reader">
        <NoteMarkdown>{noteDocument(selected)}</NoteMarkdown>
        {selected.attachment && <><a href={selected.attachment.file} target="_blank" rel="noopener noreferrer">{selected.attachment.name}</a><pre>{selected.attachment.preview}</pre></>}
      </div></div>}
    </AmModal>
  </div>;
}

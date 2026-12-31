import type { ContentIdea } from "../../../../../../support/model/types";
import type { SelectionBox } from "../../../../../../support/editing/notes/board/interaction/gestures/boardSelection";
import { gridColumnFor,parseSpan,presetLabelFor,type CardSpan } from "../../../../../../utils/features/editorial/content/text/contentSpans";
import { AmButton } from "../../../../../ui";
import type { DragState } from "../../../../../../../desktop/content/board/contentBoardTypes";
import { CardBody } from "./ContentCardBody";

interface RenderContentCardsOptions {
  gridRef: React.RefObject<HTMLDivElement | null>;
  drag: DragState | null;
  groupDragging: boolean;
  resize: { id: string; span: CardSpan; } | null;
  visibleIdeas: ContentIdea[];
  cardRefs: React.RefObject<Map<string, HTMLDivElement>>;
  spotlight: { id: string; rect: DOMRect; } | null;
  pendingDeleteId: string | null;
  droppedId: string | null;
  canReorder: boolean;
  selectedIds: ReadonlySet<string>;
  boardPositions: Map<string, { row: number; col: number; }>;
  handleCardPointerDown: (e: React.PointerEvent<HTMLDivElement>, id: string) => void;
  setCardMenu: React.Dispatch<React.SetStateAction<{ id: string; x: number; y: number; } | null>>;
  dragRef: React.RefObject<DragState | null>;
  setDroppedId: React.Dispatch<React.SetStateAction<string | null>>;
  suppressClick: React.RefObject<boolean>;
  setSpotlight: React.Dispatch<React.SetStateAction<{ id: string; rect: DOMRect; } | null>>;
  handleResizePointerDown: (e: React.PointerEvent<HTMLElement>, id: string) => void;
  marquee: SelectionBox | null;
}

export function renderContentCards({
  gridRef, drag, groupDragging, resize, visibleIdeas, cardRefs, spotlight, pendingDeleteId, droppedId,
  canReorder, selectedIds, boardPositions, handleCardPointerDown, setCardMenu, dragRef, setDroppedId,
  suppressClick, setSpotlight, handleResizePointerDown, marquee,
}: RenderContentCardsOptions) {
  return (<div
        ref={gridRef}
        className={`content-grid${drag || groupDragging ? " content-grid-dragging" : ""}${resize ? " content-grid-resizing" : ""}`}
      >
        {visibleIdeas.map((idea) => {
          const span = resize?.id === idea.id ? resize.span : parseSpan(idea.size);
          return (
            <div
              key={idea.id}
              data-idea-id={idea.id}
              ref={(el) => {
                if (el) cardRefs.current.set(idea.id, el);
                else cardRefs.current.delete(idea.id);
              }}
              className={`content-card${spotlight?.id === idea.id ? " content-card-hidden" : ""}${drag?.id === idea.id || pendingDeleteId === idea.id ? " content-card-ghost" : ""}${droppedId === idea.id ? " content-card-dropped" : ""}${idea.pinned ? " content-card-pinned" : ""}${resize?.id === idea.id ? " content-card-resizing" : ""}${canReorder && selectedIds.has(idea.id) ? " content-card-selected" : ""}`}
              // A sorted or filtered view is a transient list, so it packs by span; only the
              // arranged board honours the track each note was dropped on.
              style={{
                gridColumn: gridColumnFor(span, boardPositions.get(idea.id)?.col),
                gridRow: boardPositions.has(idea.id) ? `${boardPositions.get(idea.id)!.row} / span ${span.rows}` : `span ${span.rows}`,
              }}
              onPointerDown={(e) => handleCardPointerDown(e, idea.id)}
              onContextMenu={(e) => {
                e.preventDefault();
                setCardMenu({
                  id: idea.id,
                  x: Math.min(e.clientX, window.innerWidth - 214),
                  y: Math.min(e.clientY, window.innerHeight - 252),
                });
              }}
              onPointerLeave={() => {
                // keep the hover state suppressed while the card is settling or mid-thump;
                // releasing it then would light the card up mid-landing
                if (dragRef.current?.settling && dragRef.current.id === idea.id) return;
                const el = cardRefs.current.get(idea.id);
                if (el?.getAnimations().some((a) => a.id === "land")) return;
                setDroppedId((d) => (d === idea.id ? null : d));
              }}
              onClick={(e) => {
                if (suppressClick.current || e.shiftKey || e.ctrlKey || e.metaKey) return;
                setSpotlight({ id: idea.id, rect: e.currentTarget.getBoundingClientRect() });
              }}
            >
              <button type="button" className="content-card-open" aria-label={`Open note: ${idea.text || idea.attachment?.name || "Untitled"}`}
                onPointerDown={event => event.stopPropagation()}
                onClick={event => { event.stopPropagation(); const card = cardRefs.current.get(idea.id); if (card) setSpotlight({ id: idea.id, rect: card.getBoundingClientRect() }); }}>
                Open note
              </button>
              <CardBody idea={idea} />
              {resize?.id === idea.id && (
                <span className="content-card-span-readout" aria-hidden="true">
                  {presetLabelFor(span) ?? `${span.cols} × ${span.rows}`}
                </span>
              )}
              <AmButton
                className="content-card-resize"
                title="Drag to resize · click to cycle shapes · Esc to cancel"
                aria-label="Resize note"
                onPointerDown={(e) => handleResizePointerDown(e, idea.id)}
                onClick={(e) => e.stopPropagation()}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setCardMenu({ id: idea.id, x: e.clientX, y: e.clientY });
                }}
              >
                <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M15 6v9H6M15 11h-4v4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </AmButton>
            </div>
          );
        })}
        {marquee && <div className="content-selection-box" aria-hidden="true" style={{ left: marquee.left, top: marquee.top, width: marquee.width, height: marquee.height }} />}
      </div>);
}

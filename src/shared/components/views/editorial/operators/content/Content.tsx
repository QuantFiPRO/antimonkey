import { CardBody } from "./board/ContentCardBody";
import { renderContentCards } from "./board/ContentCards";
import { useContentPage } from "./shell/useContentPage";
import { createPortal } from "react-dom";
import { NewIdeaModal } from "./board/ContentNewIdeaModal";
import { Spotlight } from "./shell/ContentSpotlight";
import { PlusIcon,TrashIcon,UndoIcon,explodeAt,hasFiles } from "./shell/ContentShared";
import { Dropdown,Select } from "antd";
import { AmButton } from "../../../../ui";
import { SidebarDropPortal } from "../../../../shell/navigation/sidebar/SidebarDropSlot";
import { PageToolbar } from "../../../../shell/navigation/toolbar/PageToolbar";
import { NotesSearch } from "../../../../../support/editing/notes/board/NotesSearch";
import { editNoteSearch,noteSearchValue } from "../../../../../support/editing/notes/record/notesQuery";
import { PageLoader } from "../../../../shell/loading/orb/LoadingOrb";
import { noteContextMenu } from "../../../../../support/editing/notes/board/interaction/noteContextMenu";
import { LAYOUT_UNDO_MS,UNDO_MS } from "../../../../../../desktop/content/useContentIdeas";

import { NEXT_VISIBILITY, SORT_LABELS, VISIBILITY_LABELS, type SortMode } from "./board/contentFilters";
import { BothIcon, GlobeIcon, LockIcon, MasonryIcon } from "./board/ContentIcons";

const VISIBILITY_ICONS = { private: <LockIcon />, both: <BothIcon />, public: <GlobeIcon /> };

// ─── Page ────────────────────────────────────────────────────

export function Content() {
  const {
    modalOpen, setModalOpen, spotlight, setSpotlight, query, setQuery, tagFilter, setTagFilter,
    sortMode, setSortMode, selectedIds, setSelectedIds, marquee, groupDragging, pageDrag, setPageDrag,
    cardMenu, setCardMenu, clipboardMessageHolder, handleCopyImage, searchRef, cancelBoardDrag, drag,
    setDrag, dragRef, settleTimer, loading, failure, undo, layoutUndo, ideasRef, handleCreate,
    handleUpdate, handleTogglePin, handleSetSpan, pendingDeleteId, handleDelete, handleUndo, undoLayout,
    filtering, canReorder, visibleIdeas, droppedId, setDroppedId, suppressClick, gridRef, trashRef,
    toolbarWidth, pageRef, cardRefs, resize, boardPositions, explodeAtTrash, landImpact,
    handleBoardPointerDown, handleResizePointerDown, handleCardPointerDown, overlayOpen, dropFile,
    spotlightIndex, spotlightIdea, navigateSpotlight, applyTagFilter, visibility, setVisibility, handleArrange,
  } = useContentPage({

  });

  return (
    <div
      className={`content-page am-edge-scroll${pageDrag ? " content-page-dropping" : ""}`}
      ref={pageRef}
      onPointerDown={handleBoardPointerDown}
      onDragEnter={(e) => {
        if (!overlayOpen && hasFiles(e.dataTransfer)) setPageDrag(true);
      }}
      onDragOver={(e) => {
        if (overlayOpen || !hasFiles(e.dataTransfer)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setPageDrag(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPageDrag(false);
      }}
      onDrop={(e) => {
        if (overlayOpen) return;
        e.preventDefault();
        setPageDrag(false);
        dropFile(e.dataTransfer);
      }}
    >
      <PageToolbar className="content-toolbar content-desktop-toolbar" label="Notes controls">
        <div className="content-toolbar-boundary" style={{ width: toolbarWidth }}>
        {!loading && <NotesSearch value={noteSearchValue(query, tagFilter)} onChange={value => { cancelBoardDrag.current?.(); const next = editNoteSearch(value, tagFilter); setTagFilter(next.tag); setQuery(next.query); setSelectedIds(new Set()); }} inputRef={searchRef} />}
        {/* Sort and New wait for the board too: the orb shows alone. */}
        {!loading && <div className="content-toolbar-start">
          <Select<SortMode>
            className="content-sort am-select-bare am-select-no-arrow"
            popupMatchSelectWidth={false}
            value={sortMode}
            title="Sort order"
            aria-label="Sort order"
            onChange={value => { cancelBoardDrag.current?.(); setSortMode(value); setSelectedIds(new Set()); }}
            options={(Object.keys(SORT_LABELS) as SortMode[]).map((mode) => ({
              value: mode,
              label: SORT_LABELS[mode],
            }))}
          />
          {layoutUndo !== null && <div key={layoutUndo} className="content-layout-undo" role="status"><AmButton className="am-btn am-btn-quiet" onClick={undoLayout} aria-label="Undo note arrangement"><UndoIcon /> Undo</AmButton><span className="content-undo-bar" style={{ animationDuration: `${LAYOUT_UNDO_MS}ms` }} /></div>}
        </div>}
        {!loading && <div className="content-toolbar-actions">
          <AmButton
            className="am-btn am-btn-lg content-visibility-btn"
            title={`Showing ${VISIBILITY_LABELS[visibility].toLowerCase()} notes · click to switch`}
            aria-label={`Note visibility: ${VISIBILITY_LABELS[visibility]}`}
            onClick={() => { cancelBoardDrag.current?.(); setVisibility(NEXT_VISIBILITY[visibility]); setSelectedIds(new Set()); }}
          >
            {VISIBILITY_ICONS[visibility]}<span className="content-visibility-label">{VISIBILITY_LABELS[visibility]}</span>
          </AmButton>
          <AmButton
            className="am-btn am-btn-lg content-arrange-btn"
            disabled={!canReorder}
            title={canReorder ? "Rearrange notes to fit together without gaps (sizes stay the same)" : "Set the sort to “My order”, and clear search and the visibility filter, to rearrange"}
            aria-label="Rearrange notes"
            onClick={handleArrange}
          >
            <MasonryIcon />
          </AmButton>
          <AmButton className="am-btn am-btn-lg am-btn-primary content-new-btn" onClick={() => setModalOpen(true)}>
            <PlusIcon size={15} /> New <span className="content-kbd">Ctrl+N</span>
          </AmButton>
        </div>}
        </div>
      </PageToolbar>

      {clipboardMessageHolder}

      {failure && <div className="notes-save-error" role="alert">{failure}</div>}
      {loading && <PageLoader label="Loading notes" />}

      {!loading && !filtering && sortMode !== "manual" && (
        <div className="content-result-line">
          <span className="content-result-hint">Sorted by {SORT_LABELS[sortMode].toLowerCase()} · switch to “My order” to drag</span>
        </div>
      )}

      {renderContentCards({
        gridRef, drag, groupDragging, resize, visibleIdeas, cardRefs, spotlight, pendingDeleteId,
        droppedId, canReorder, selectedIds, boardPositions, handleCardPointerDown, setCardMenu, dragRef,
        setDroppedId, suppressClick, setSpotlight, handleResizePointerDown, marquee,
      })}

      {cardMenu && (() => {
        const idea = ideasRef.current.find((item) => item.id === cardMenu.id);
        if (!idea) return null;
        return (
          <Dropdown
            open
            trigger={["click"]}
            classNames={{ root: "content-card-menu" }}
            onOpenChange={(next) => { if (!next) setCardMenu(null); }}
            menu={noteContextMenu(idea, {
              close: () => setCardMenu(null),
              copyImage: handleCopyImage,
              togglePin: handleTogglePin,
              setSpan: handleSetSpan,
            })}
          >
            {/* A zero-size anchor at the pointer: antd positions the menu against
                it and keeps it on screen, which the manual clamping used to do. */}
            <span
              aria-hidden="true"
              style={{ position: "fixed", left: cardMenu.x, top: cardMenu.y, width: 0, height: 0 }}
            />
          </Dropdown>
        );
      })()}

      {filtering && visibleIdeas.length === 0 && (
        <div className="content-empty-search">
          No notes match {tagFilter ? <code>#{tagFilter}</code> : <code>{query}</code>}.
        </div>
      )}

      {drag && !drag.settling && <SidebarDropPortal><div ref={trashRef} className={`content-trash-zone${drag.overTrash ? " content-trash-over" : ""}`} aria-label="Drag note here to delete"><TrashIcon /></div></SidebarDropPortal>}
      {drag &&
        // portal: .app-panel-body is a z-index:1 stacking context, so an inline fixed
        // clone would slide underneath the rails (z-index:10)
        createPortal(
          <>
            <div
              className={`content-drag-clone${drag.settling ? " content-drag-settling" : ""}${drag.overTrash && !drag.settling ? " content-drag-overtrash" : ""}${drag.trashing ? " content-drag-trashing" : ""}`}
              style={{
                width: drag.w,
                height: drag.h,
                transform: `translate(${drag.x}px, ${drag.y}px) rotate(${drag.tilt ?? 0}deg)`,
              }}
              onTransitionEnd={(e) => {
                if (e.target === e.currentTarget && e.propertyName === "transform" && dragRef.current?.settling) {
                  const d = dragRef.current;
                  window.clearTimeout(settleTimer.current);
                  if (d.trashing) explodeAtTrash(); // before setDrag unmounts the zone
                  setDrag(null);
                  if (!d.trashing) landImpact(d.id);
                }
              }}
            >
              <div className="content-card content-drag-lift">
                <CardBody idea={drag.idea} />
              </div>
            </div>
          </>,
          document.body,
        )}

      {undo &&
        createPortal(
          <div className="content-undo-toast" role="status">
            <span className="content-undo-text">
              Deleted {undo.text ? `“${undo.text.slice(0, 42)}${undo.text.length > 42 ? "…" : ""}”` : "note"}
            </span>
            <AmButton className="am-btn am-btn-primary content-undo-btn" onClick={handleUndo}>
              <UndoIcon /> Undo <span className="content-kbd">Ctrl+Z</span>
            </AmButton>
            <span className="content-undo-bar" style={{ animationDuration: `${UNDO_MS}ms` }} />
          </div>,
          document.body,
        )}

      {modalOpen && (
        <NewIdeaModal
          onClose={() => setModalOpen(false)}
          onSave={async (title, description, attachment, isPublic) => {
            const saved = await handleCreate(title, description, attachment, isPublic);
            if (saved) setModalOpen(false);
            return Boolean(saved);
          }}
        />
      )}

      {spotlight && spotlightIdea && (
        <Spotlight
          idea={spotlightIdea}
          rect={spotlight.rect}
          position={spotlightIndex + 1}
          total={visibleIdeas.length}
          onClose={() => setSpotlight(null)}
          onNavigate={navigateSpotlight}
          onSave={async (patch) => Boolean(await handleUpdate(spotlightIdea.id, patch))}
          onTogglePin={() => handleTogglePin(spotlightIdea.id)}
          onTagClick={applyTagFilter}
          onDelete={() => {
            handleDelete(spotlightIdea.id);
            setSpotlight(null);
            // the spotlight sits dead-center by construction; blow it up there
            explodeAt(window.innerWidth / 2, window.innerHeight / 2, { count: 38, power: 160 });
          }}
        />
      )}
    </div>
  );
}

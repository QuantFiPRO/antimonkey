import { renderSpotlightEditor } from "../editor/ContentSpotlightEditor";
import { useSpotlightEditor } from "../editor/useSpotlightEditor";
import { createPortal } from "react-dom";
import type { ContentIdea } from "../../../../../../support/model/types";
import type { IdeaPatch } from "../../../../../../../desktop/api/content/content";
import { ContentAttachmentView } from "../attachments/ContentAttachmentView";
import { NoteMarkdown } from "../editor/ContentNoteMarkdown";
import { noteDocument } from "../../../../../../support/editing/notes/editor/noteDocument";
import {
CheckIcon,
ChevronIcon,
CopyIcon,
LinkIcon,PencilIcon,
PinIcon,
PrivateStatusIcon,
PublicStatusIcon,
TrashIcon,
XIcon
} from "./ContentShared";
import { relativeTime } from "../../../../../../utils/features/editorial/content/text/noteText";
import { AmButton } from "../../../../../ui";

interface SpotlightProps {
  idea: ContentIdea;
  rect: DOMRect;
  position: number;
  total: number;
  onClose: () => void;
  onNavigate: (delta: number) => void;
  onSave: (patch: IdeaPatch) => Promise<boolean>;
  onDelete: () => void;
  onTogglePin: () => void;
  onTagClick: (tag: string) => void;
}

export function Spotlight({
  idea,
  rect,
  position,
  total,
  onClose,
  onNavigate,
  onSave,
  onDelete,
  onTogglePin,
  onTagClick,
}: SpotlightProps) {
  const {
    phase, editing, setEditing, editTitle, setEditTitle, editDesc, setEditDesc, makePublic,
    setMakePublic, setAttachmentRemoved, dragActive, setDragActive, fileError, setFileError,
    stagedAttachments, isStaging, clearStaged, removeStaged, confirmLinks, setConfirmLinks, copied,
    fileRef, links, words, editorRef, uploading, setUploading, stagedDocument, editDocument, stageFiles,
    width, height, left, top, fromTransform, close, startEdit, commit, openAllLinks, copyNote,
    canSaveEdit, toggleVisibility, fitImageWidth,
  } = useSpotlightEditor({
    idea, rect, onClose, onSave, onNavigate, onDelete, onTogglePin,
  });

  const caption = <>
    {idea.text && <div className="content-spotlight-title">{idea.text}</div>}
    <NoteMarkdown className="content-markdown content-spotlight-md" onTagClick={onTagClick}>{noteDocument(idea)}</NoteMarkdown>
  </>;

  // Portal: .app-panel-body is a z-index:1 stacking context, so an inline spotlight
  // would paint underneath the sidebars (z-index:10) and clip the icon rail.
  return createPortal(
    <>
      <div
        className={`content-spotlight-backdrop${phase === "open" ? " visible" : ""}`}
        onMouseDown={() => {
          if (editing) { clearStaged(); setEditing(false); }
          else close();
        }}
      />
      <div
        className="content-spotlight"
        role="dialog"
        aria-modal="true"
        aria-label={editing ? "Edit note" : idea.text || "Note"}
        style={{ left, top, width, height, transform: phase === "open" ? "none" : fromTransform }}
        onTransitionEnd={(e) => {
          if (e.target === e.currentTarget && e.propertyName === "transform" && phase === "closing") {
            onClose();
          }
        }}
      >
        <div className="content-spotlight-body">
          {editing ? (
            renderSpotlightEditor({
              dragActive, setDragActive, stageFiles, setFileError, editTitle, setEditTitle, editorRef,
              setUploading, editDesc, setEditDesc, editDocument, stagedDocument, removeStaged,
              stagedAttachments, setAttachmentRemoved, fileError, makePublic, setMakePublic, isStaging,
              uploading, fileRef, clearStaged, setEditing, canSaveEdit, commit,
            })
          ) : (
            <div className={`content-spotlight-document${fitImageWidth ? " content-spotlight-fit" : ""}`}
              style={fitImageWidth ? { "--spot-img-w": `${fitImageWidth}px` } as React.CSSProperties : undefined}>
              {caption}
              {idea.attachment && <ContentAttachmentView idea={idea} />}
            </div>
          )}
        </div>

        {!editing && (
          <div className={`content-spotlight-meta${phase === "open" ? " visible" : ""}`}>
            {total > 1 && position > 0 && (
              <>
                <AmButton
                  className="content-meta-nav"
                  title="Previous note  (←)"
                  aria-label="Previous note"
                  onClick={() => onNavigate(-1)}
                >
                  <ChevronIcon size={15} dir="left" />
                </AmButton>
                <span className="content-meta-count">{position} / {total}</span>
                <AmButton
                  className="content-meta-nav"
                  title="Next note  (→)"
                  aria-label="Next note"
                  onClick={() => onNavigate(1)}
                >
                  <ChevronIcon size={15} dir="right" />
                </AmButton>
                <span className="content-meta-sep" />
              </>
            )}
            <span>{idea.updated ? `edited ${relativeTime(idea.updated)}` : `added ${relativeTime(idea.created)}`}</span>
            {words > 0 && <><span className="content-meta-sep" /><span>{words} words</span></>}
            {links.length > 0 && <><span className="content-meta-sep" /><span>{links.length} {links.length === 1 ? "link" : "links"}</span></>}
          </div>
        )}

        <div className={`content-spotlight-rail${phase === "open" ? " visible" : ""}`}>
          {!editing && (
            <>
              <AmButton
                key="visibility"
                className={`content-rail-btn ${idea.isPublic ? "content-rail-public" : "content-rail-private"}`}
                data-tip={idea.isPublic ? "Public · click to make private" : "Private · click to make public"}
                aria-label={idea.isPublic ? "Public. Make private" : "Private. Make public"}
                aria-pressed={Boolean(idea.isPublic)}
                onClick={toggleVisibility}
              >
                {idea.isPublic ? <PublicStatusIcon /> : <PrivateStatusIcon />}
              </AmButton>
              <AmButton
                key="pin"
                className={`content-rail-btn${idea.pinned ? " content-rail-pinned" : ""}`}
                data-tip={idea.pinned ? "Unpin  (P)" : "Pin to top  (P)"}
                aria-label={idea.pinned ? "Unpin" : "Pin to top"}
                onClick={onTogglePin}
              >
                <PinIcon filled={Boolean(idea.pinned)} />
              </AmButton>
              <AmButton key="edit" className="content-rail-btn" data-tip="Edit  (E)" aria-label="Edit" onClick={startEdit}>
                <PencilIcon />
              </AmButton>
              <AmButton
                key="copy"
                className="content-rail-btn"
                data-tip={copied ? "Copied" : "Copy text  (C)"}
                aria-label="Copy text"
                onClick={copyNote}
              >
                {copied ? <CheckIcon /> : <CopyIcon />}
              </AmButton>
              {links.length > 0 && (
                <AmButton
                  key="links"
                  className={`content-rail-btn${confirmLinks ? " content-rail-armed" : ""}`}
                  data-tip={confirmLinks ? `Open ${links.length}?` : `Open ${links.length === 1 ? "link" : `all ${links.length} links`}`}
                  aria-label="Open links in browser"
                  onClick={() => (links.length === 1 || confirmLinks ? openAllLinks() : setConfirmLinks(true))}
                  onMouseLeave={() => setConfirmLinks(false)}
                >
                  <LinkIcon />
                </AmButton>
              )}
              <AmButton
                key="delete"
                className="content-rail-btn content-rail-delete"
                data-tip="Delete  (Del)"
                aria-label="Delete"
                onClick={onDelete}
              >
                <TrashIcon size={18} />
              </AmButton>
              <AmButton key="close" className="content-rail-btn" data-tip="Close  (Esc)" aria-label="Close" onClick={close}>
                <XIcon />
              </AmButton>
            </>
          )}
        </div>
      </div>
    </>,
    document.body,
  );
}

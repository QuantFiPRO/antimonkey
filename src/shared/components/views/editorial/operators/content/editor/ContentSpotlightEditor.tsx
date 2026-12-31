import { noteFileDragHandlers } from "./stageNoteFiles";
import { MarkdownEditor,type MarkdownEditorHandle } from "./ContentMarkdownEditor";
import { ATTACHMENT_ACCEPT,ATTACHMENT_TYPE_ERROR,AttachmentPreview,PaperclipIcon,attachmentFiles } from "../shell/ContentShared";
import { AmButton,AmTooltip } from "../../../../../ui";
import { Checkbox,Input } from "antd";
import type { StagedAttachment } from "../attachments/ContentAttachments";
import type { ContentAttachment } from "../../../../../../support/model/types";

interface RenderSpotlightEditorOptions {
  dragActive: boolean;
  setDragActive: React.Dispatch<React.SetStateAction<boolean>>;
  stageFiles: (files: File[]) => void;
  setFileError: React.Dispatch<React.SetStateAction<string>>;
  editTitle: string;
  setEditTitle: React.Dispatch<React.SetStateAction<string>>;
  editorRef: React.RefObject<MarkdownEditorHandle | null>;
  setUploading: React.Dispatch<React.SetStateAction<boolean>>;
  editDesc: string;
  setEditDesc: React.Dispatch<React.SetStateAction<string>>;
  editDocument: StagedAttachment | ContentAttachment | undefined;
  stagedDocument: StagedAttachment | undefined;
  removeStaged: (index: number) => void;
  stagedAttachments: StagedAttachment[];
  setAttachmentRemoved: React.Dispatch<React.SetStateAction<boolean>>;
  fileError: string;
  makePublic: boolean;
  setMakePublic: React.Dispatch<React.SetStateAction<boolean>>;
  isStaging: boolean;
  uploading: boolean;
  fileRef: React.RefObject<HTMLInputElement | null>;
  clearStaged: () => void;
  setEditing: React.Dispatch<React.SetStateAction<boolean>>;
  canSaveEdit: boolean;
  commit: () => void;
}

export function renderSpotlightEditor({
  dragActive, setDragActive, stageFiles, setFileError, editTitle, setEditTitle, editorRef, setUploading,
  editDesc, setEditDesc, editDocument, stagedDocument, removeStaged, stagedAttachments,
  setAttachmentRemoved, fileError, makePublic, setMakePublic, isStaging, uploading, fileRef,
  clearStaged, setEditing, canSaveEdit, commit,
}: RenderSpotlightEditorOptions) {
  return (
            <div
              className={`am-modal content-idea-modal content-spotlight-editor${dragActive ? " content-file-drop-active" : ""}`}
              {...noteFileDragHandlers(setDragActive)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                if ((e.target as HTMLElement).closest(".mdxeditor")) return;
                const files = attachmentFiles(e.dataTransfer);
                if (files.length > 0) stageFiles(files);
                else setFileError(ATTACHMENT_TYPE_ERROR);
              }}
            >
              <div className="am-modal-body content-idea-body">
                <Input
                  className="content-title-input"
                  autoFocus
                  placeholder="Title..."
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                />
                <MarkdownEditor
                  ref={editorRef}
                  onBusyChange={setUploading}
                  onError={setFileError}
                  className="content-md-editor-fill"
                  value={editDesc}
                  onChange={setEditDesc}
                  placeholder="Notes… markdown, #tags and pasted links all work."
                />
                {editDocument && (
                  <AttachmentPreview
                    kind={editDocument.kind}
                    name={editDocument.name}
                    onRemove={() => {
                      if (stagedDocument) removeStaged(stagedAttachments.indexOf(stagedDocument));
                      else setAttachmentRemoved(true);
                      setFileError("");
                    }}
                  />
                )}
                {fileError && <div className="content-file-error" role="alert">{fileError}</div>}
              </div>
              <div className="am-modal-foot content-idea-foot">
                <div className="content-editor-attachments">
                <Checkbox
                  className="content-public-toggle"
                  checked={makePublic}
                  onChange={(e) => setMakePublic(e.target.checked)}
                >
                  Make public
                </Checkbox>
                <AmTooltip title="Attach file (Ctrl+V)">
                  <AmButton className="content-attach-btn" aria-label="Attach file" disabled={isStaging || uploading} onClick={() => fileRef.current?.click()}><PaperclipIcon /></AmButton>
                </AmTooltip>
                <input
                  ref={fileRef}
                  type="file"
                  accept={ATTACHMENT_ACCEPT}
                  multiple
                  style={{ display: "none" }}
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? []);
                    if (files.length > 0) stageFiles(files);
                    e.target.value = "";
                  }}
                />
                </div>
                <AmButton
                  className="am-btn am-btn-lg"
                  onClick={() => {
                    clearStaged();
                    setEditing(false);
                  }}
                >
                  Cancel
                </AmButton>
                <AmButton className="am-btn am-btn-lg am-btn-primary" disabled={!canSaveEdit} onClick={commit}>
                  Save
                </AmButton>
              </div>
            </div>
  );
}

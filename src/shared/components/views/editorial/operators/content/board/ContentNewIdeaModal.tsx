import { useState, useEffect, useRef } from "react";
import type { IdeaAttachmentData } from "../../../../../../../desktop/api/content/content";
import { MarkdownEditor, type MarkdownEditorHandle } from "../editor/ContentMarkdownEditor";
import { noteFileDragHandlers, stageNoteFiles } from "../editor/stageNoteFiles";
import {
  ATTACHMENT_ACCEPT,
  ATTACHMENT_TYPE_ERROR,
  AttachmentPreview,
  PaperclipIcon,
  attachmentFiles,
  useStagedAttachments,
} from "../shell/ContentShared";
import { appendMarkdown } from "../../../../../../utils/features/editorial/content/text/noteText";
import { AmButton, AmModal, AmTooltip } from "../../../../../ui";
import { Checkbox, Input } from "antd";

export function NewIdeaModal({
  onSave,
  onClose,
}: {
  onSave: (title: string, description: string, attachments: IdeaAttachmentData[] | undefined, isPublic: boolean) => Promise<boolean>;
  onClose: () => void;
}) {
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [isPublic, setIsPublic] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [fileError, setFileError] = useState("");
  const [saving, setSaving] = useState(false);
  const savePending = useRef(false);
  // a dropped .md is note text; append it rather than replacing what has been typed
  const { attachments, isStaging, attach, remove } = useStagedAttachments((markdown) =>
    setDesc((current) => appendMarkdown(current, markdown)),
  );
  const editorRef = useRef<MarkdownEditorHandle>(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const canSave = !saving && !isStaging && !uploading && (Boolean(title.trim()) || Boolean(desc.trim()) || attachments.length > 0);

  const stageFiles = (files: File[]) => stageNoteFiles(files, editorRef.current, attach, setFileError);

  const save = async () => {
    if (savePending.current) return;
    savePending.current = true; setSaving(true);
    try {
      if (!await onSave(title.trim(), desc.trim(), attachments.length > 0 ? attachments : undefined, isPublic)) setFileError("Could not save. Your draft is still here.");
    } finally { savePending.current = false; setSaving(false); }
  };

  const canSaveRef = useRef(canSave);
  canSaveRef.current = canSave;
  const saveRef = useRef(save);
  saveRef.current = save;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && canSaveRef.current) {
        e.preventDefault();
        saveRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Portal: .app-panel-body is a z-index:1 stacking context, so an inline modal
  // would paint underneath the sidebars (z-index:10).
  return (
    <AmModal
      onCancel={onClose}
      classNames={{ mask: "am-modal-mask" }}
      aria-label="New note"
    >
      <div
        className={`am-modal content-idea-modal${dragActive ? " content-file-drop-active" : ""}`}
        onPaste={(e) => {
          if ((e.target as HTMLElement).closest(".mdxeditor")) return;
          const files = attachmentFiles(e.clipboardData);
          if (files.length > 0) {
            e.preventDefault();
            stageFiles(files);
          }
        }}
        {...noteFileDragHandlers(setDragActive)}
        onDrop={(e) => {
          setDragActive(false);
          if ((e.target as HTMLElement).closest(".mdxeditor")) return;
          e.preventDefault();
          const files = attachmentFiles(e.dataTransfer);
          if (files.length > 0) stageFiles(files);
          else setFileError(ATTACHMENT_TYPE_ERROR);
        }}
      >
        <div className="am-modal-head">
          <h3 className="am-modal-title">New note</h3>
        </div>
        <div className="am-modal-body content-idea-body">
          <Input
            className="content-title-input"
            autoFocus
            placeholder="Title..."
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <MarkdownEditor
            ref={editorRef}
            onBusyChange={setUploading}
            onError={setFileError}
            value={desc}
            onChange={setDesc}
            placeholder="Notes… markdown, #tags and pasted links all work."
          />
          {attachments.length > 0 && (
            <div className={`content-modal-preview-list${attachments.length > 1 ? " content-modal-preview-grid" : ""}`}>
              {attachments.map((attachment, index) => (
                <AttachmentPreview
                  key={`${attachment.name}-${index}`}
                  kind={attachment.kind}
                  name={attachment.name}
                  imagePreview={attachment.preview}
                  onRemove={() => {
                    remove(index);
                    setFileError("");
                  }}
                />
              ))}
            </div>
          )}
          {fileError && <div className="content-file-error" role="alert">{fileError}</div>}
        </div>
        <div className="am-modal-foot content-idea-foot">
          <div className="content-editor-attachments">
          <Checkbox className="content-public-toggle" checked={isPublic} disabled={saving} onChange={event => setIsPublic(event.target.checked)}>Make public</Checkbox>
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
          <AmButton className="am-btn am-btn-lg" onClick={onClose}>
            Cancel
          </AmButton>
          <AmButton className="am-btn am-btn-lg am-btn-primary" disabled={!canSave} onClick={save}>
            Save
          </AmButton>
        </div>
      </div>
    </AmModal>
  );
}

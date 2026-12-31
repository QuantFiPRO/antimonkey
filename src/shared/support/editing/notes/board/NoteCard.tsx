import type { ReactNode } from "react";
import type { ContentIdea } from "../../../model/types";
import { noteDocument } from "../editor/noteDocument";
import { mapNoteImages } from "../media/noteMedia.mjs";
import { NoteMarkdown } from "../editor/NoteMarkdown";

export function NoteCardBody({ idea, srcFor, openLink, attachment }: {
  idea: ContentIdea; srcFor: (image: string) => string; openLink?: (url: string) => void; attachment?: ReactNode;
}) {
  const document = mapNoteImages(noteDocument(idea), srcFor);
  return <>
    <div className="note-card-preview">
      <div className="note-card-document">
        {idea.text && <div className="content-card-title">{idea.text}</div>}
        {document && <NoteMarkdown compact className="content-markdown content-card-md" openLink={openLink}>{document}</NoteMarkdown>}
        {idea.attachment && (attachment ?? <div className="content-file-status">{idea.attachment.name}{idea.attachment.preview && <pre>{idea.attachment.preview}</pre>}</div>)}
      </div>
    </div>
    {idea.pinned && <span className="content-card-pin" title="Pinned"><svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M12 17v5" fill="none" /><path d="M9 10.5 7 17h10l-2-6.5V7a3 3 0 0 0-6 0v3.5Z" /></svg></span>}
  </>;
}

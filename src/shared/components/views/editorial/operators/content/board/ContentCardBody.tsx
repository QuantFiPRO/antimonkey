import type { ContentIdea } from "../../../../../../support/model/types";
import { imageSrc } from "../../../../../../../desktop/api/content/content";
import { ContentAttachmentView } from "../attachments/ContentAttachmentView";
import { openExternal } from "../editor/ContentNoteMarkdown";
import { NoteCardBody } from "../../../../../../support/editing/notes/board/NoteCard";

export function CardBody({ idea }: { idea: ContentIdea }) {
  return (
    <NoteCardBody
      idea={idea}
      srcFor={(image) => imageSrc(idea, image)}
      openLink={openExternal}
      attachment={idea.attachment ? <ContentAttachmentView idea={idea} compact /> : undefined}
    />
  );
}

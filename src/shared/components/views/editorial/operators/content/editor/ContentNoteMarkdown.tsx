import { openUrl } from "@tauri-apps/plugin-opener";
import { NoteMarkdown as SharedNoteMarkdown, type NoteMarkdownProps } from "../../../../../../support/editing/notes/editor/NoteMarkdown";

export function openExternal(url: string): void {
  void openUrl(url).catch((error) => {
    console.error("[content] open link FAILED:", error);
    window.open(url, "_blank", "noopener,noreferrer");
  });
}

export function NoteMarkdown(props: NoteMarkdownProps) {
  return <SharedNoteMarkdown {...props} openLink={props.openLink ?? openExternal} />;
}

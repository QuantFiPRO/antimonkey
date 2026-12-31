import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NoteMarkdown } from "../../../shared/support/editing/notes/editor/NoteMarkdown";

/** The PocketBase rich-text field mirrors the lossless Markdown used by the app. */
export function notesHtml(title: string, markdown: string): string {
  return renderToStaticMarkup(createElement("div", null,
    title ? createElement("h1", null, title) : null,
    createElement(NoteMarkdown, { breaks: false, children: markdown }),
  ));
}

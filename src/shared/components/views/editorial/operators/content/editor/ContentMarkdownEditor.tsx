import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from "react";
import {
  MDXEditor,
  UndoRedo,
  BoldItalicUnderlineToggles,
  BlockTypeSelect,
  ListsToggle,
  CreateLink,
  InsertTable,
  InsertImage,
  InsertCodeBlock,
  InsertThematicBreak,
  headingsPlugin,
  listsPlugin,
  quotePlugin,
  thematicBreakPlugin,
  markdownShortcutPlugin,
  linkPlugin,
  linkDialogPlugin,
  tablePlugin,
  imagePlugin,
  codeBlockPlugin,
  codeMirrorPlugin,
  toolbarPlugin,
  type MDXEditorMethods,
} from "@mdxeditor/editor";
import "@mdxeditor/editor/style.css";
import { fileToIdeaAttachment } from "../shell/ContentShared";
import { saveInlineImage } from "../../../../../../../desktop/api/content/content";
import { editorSafeMarkdown } from "../../../../../../support/editing/notes/editor/editorMarkdown";
import { IMAGE_DRAG_TYPE, preserveDraggedImageSize } from "../../../../../../support/editing/notes/editor/editorImageDrag";

interface MarkdownEditorProps {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
  trailing?: ReactNode;
  onBusyChange?: (busy: boolean) => void;
  onError?: (message: string) => void;
}

export interface MarkdownEditorHandle { insertImages: (files: File[]) => Promise<void> }

const CODE_LANGUAGES = {
  txt: "Text",
  js: "JavaScript",
  ts: "TypeScript",
  tsx: "TSX",
  jsx: "JSX",
  css: "CSS",
  json: "JSON",
  md: "Markdown",
  bash: "Bash",
  py: "Python",
};

async function uploadNoteImage(file: File): Promise<string> {
  const attachment = await fileToIdeaAttachment(file);
  if (attachment.kind !== "image") throw new Error("Only images can be inserted into a note.");
  return saveInlineImage(attachment);
}

export const MarkdownEditor = forwardRef<MarkdownEditorHandle, MarkdownEditorProps>(function MarkdownEditor({ value, onChange, placeholder, className, autoFocus, trailing, onBusyChange, onError }, ref) {
  const editorRef = useRef<MDXEditorMethods>(null);
  const initial = useRef(editorSafeMarkdown(value));
  const last = useRef(value);
  const callbacks = useRef({ onChange, onBusyChange, onError });
  callbacks.current = { onChange, onBusyChange, onError };
  const pending = useRef(0);
  const imagePreviews = useRef(new Map<string, string>());
  const previewGeneration = useRef(0);
  const [dropLine, setDropLine] = useState<{ left: number; top: number; width: number } | null>(null);
  useEffect(() => () => {
    previewGeneration.current++;
    for (const url of imagePreviews.current.values()) URL.revokeObjectURL(url);
    imagePreviews.current.clear();
  }, []);
  const upload = async (file: File) => {
    const generation = previewGeneration.current;
    pending.current++;
    callbacks.current.onBusyChange?.(true);
    try {
      const source = await uploadNoteImage(file);
      // The authored document keeps its durable storage URL. MDXEditor gets an
      // immediately loadable preview of the pasted file, like the attachment rail.
      if (generation === previewGeneration.current) {
        const previous = imagePreviews.current.get(source);
        if (previous) URL.revokeObjectURL(previous);
        imagePreviews.current.set(source, URL.createObjectURL(file));
      }
      return source;
    }
    catch (error) { callbacks.current.onError?.(error instanceof Error ? error.message : "Could not attach image."); throw error; }
    finally { pending.current--; callbacks.current.onBusyChange?.(pending.current > 0); }
  };
  useImperativeHandle(ref, () => ({
    async insertImages(files) {
      try {
        // Serial uploads preserve picker order and insert at the current caret.
        const sources = [];
        for (const file of files) sources.push(await upload(file));
        editorRef.current?.insertMarkdown(sources.map(src => `![](${src})`).join("\n\n"));
      } catch { /* Expected fallback: The upload caller shows the failure and retains the draft. */ }
    },
  }));
  useEffect(() => {
    if (value !== last.current) { last.current = value; editorRef.current?.setMarkdown(editorSafeMarkdown(value)); }
  }, [value]);
  useEffect(() => {
    const clear = () => setDropLine(null);
    window.addEventListener("dragend", clear);
    window.addEventListener("drop", clear);
    return () => { window.removeEventListener("dragend", clear); window.removeEventListener("drop", clear); };
  }, []);
  const plugins = useMemo(
    () => [
      headingsPlugin({ allowedHeadingLevels: [1, 2, 3, 4, 5, 6] }),
      listsPlugin(),
      quotePlugin(),
      thematicBreakPlugin(),
      markdownShortcutPlugin(),
      linkPlugin(),
      linkDialogPlugin(),
      tablePlugin(),
      imagePlugin({
        imageUploadHandler: upload,
        imagePreviewHandler: async source => imagePreviews.current.get(source) ?? source,
        allowSetImageDimensions: true, disableImageResize: false,
      }),
      codeBlockPlugin({ defaultCodeBlockLanguage: "txt" }),
      codeMirrorPlugin({ codeBlockLanguages: CODE_LANGUAGES }),
      toolbarPlugin({
        toolbarContents: () => (
          <>
            <UndoRedo />
            <BoldItalicUnderlineToggles />
            <BlockTypeSelect />
            <ListsToggle />
            <CreateLink />
            <InsertTable />
            <InsertImage />
            <InsertCodeBlock />
            <InsertThematicBreak />
          </>
        ),
      }),
    ],
    [],
  );

  return (
    <div className={`content-md-editor${className ? ` ${className}` : ""}`}
      onDragStart={event => {
        const target = event.target as HTMLElement;
        preserveDraggedImageSize(event.dataTransfer, target instanceof HTMLImageElement ? target : target.querySelector("img"));
      }}
      onDragOverCapture={event => {
        if (!event.dataTransfer.types.includes(IMAGE_DRAG_TYPE)) return;
        // Use the same native caret range as MDXEditor's drop handler.
        const range = document.caretRangeFromPoint(event.clientX, event.clientY);
        const rect = range?.getBoundingClientRect();
        if (rect && (rect.width || rect.height)) setDropLine({ left: rect.left, top: rect.bottom, width: Math.max(rect.width, 24) });
        else {
          const block = (event.target as HTMLElement).closest(".content-mdx-body > *");
          const bounds = block?.getBoundingClientRect();
          if (bounds) setDropLine({ left: bounds.left, top: event.clientY < bounds.top + bounds.height / 2 ? bounds.top : bounds.bottom, width: bounds.width });
        }
      }}
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropLine(null); }}>
      <MDXEditor
        ref={editorRef}
        className="dark-theme dark-editor content-mdx mdxeditor-full-height"
        markdown={initial.current}
        placeholder={placeholder}
        autoFocus={autoFocus}
        onChange={next => { last.current = next; callbacks.current.onChange(next); }}
        // A note the editor cannot read opens blank; say so instead of looking editable.
        onError={() => callbacks.current.onError?.("The editor could not read this note's markup, so it opened empty. Saving will keep the original text unless you type.")}
        plugins={plugins}
        contentEditableClassName="content-markdown content-mdx-body"
      />
      {dropLine && <div className="note-image-drop-indicator" style={dropLine} aria-hidden="true" />}
      {trailing && <span className="content-md-trailing">{trailing}</span>}
    </div>
  );
});

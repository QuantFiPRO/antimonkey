import { Children, isValidElement, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MarkdownEditor, type MarkdownEditorHandle } from "./ContentMarkdownEditor";
import { MDXEditor } from "@mdxeditor/editor";
import { saveInlineImage } from "../../../../../../../desktop/api/content/content";
import { fileToIdeaAttachment } from "../shell/ContentShared";

const hooks = vi.hoisted(() => ({ index: 0, refs: [] as { current: unknown }[], effects: [] as (() => unknown)[] }));
vi.mock("react", async original => ({
  ...await original<typeof import("react")>(),
  useRef: (value: unknown) => hooks.refs[hooks.index++] ??= { current: value },
  useState: (value: unknown) => [value, vi.fn()],
  useMemo: (calculate: () => unknown) => calculate(),
  useEffect: (effect: () => unknown) => hooks.effects.push(effect),
  useImperativeHandle: (ref: { current: unknown }, create: () => unknown) => { ref.current = create(); },
}));
vi.mock("@mdxeditor/editor", () => {
  const component = () => null;
  const plugin = () => ({});
  return {
    MDXEditor: component, UndoRedo: component, BoldItalicUnderlineToggles: component,
    BlockTypeSelect: component, ListsToggle: component, CreateLink: component, InsertTable: component,
    InsertImage: component, InsertCodeBlock: component, InsertThematicBreak: component,
    headingsPlugin: plugin, listsPlugin: plugin, quotePlugin: plugin, thematicBreakPlugin: plugin,
    markdownShortcutPlugin: plugin, linkPlugin: plugin, linkDialogPlugin: plugin, tablePlugin: plugin,
    codeBlockPlugin: plugin, codeMirrorPlugin: plugin, toolbarPlugin: plugin,
    imagePlugin: (options: object) => ({ kind: "image", ...options }),
  };
});
vi.mock("../../../../../../../desktop/api/content/content", () => ({ saveInlineImage: vi.fn() }));
vi.mock("../shell/ContentShared", () => ({ fileToIdeaAttachment: vi.fn() }));

const canonical = "http://asset.localhost/C%3A%5CUsers%5CTest%5CAppData%5CRoaming%5Capp.antimonkey.desktop%5Ccontent%5Cimages%5Cstored.png";
const file = () => new File(["pasted pixels"], "paste.png", { type: "image/png" });
function editor() {
  hooks.index = 0;
  hooks.effects = [];
  const handle = { current: null as MarkdownEditorHandle | null };
  const onBusyChange = vi.fn();
  const onError = vi.fn();
  const view = (MarkdownEditor as unknown as { render: Function }).render({ value: "", onChange: vi.fn(), onBusyChange, onError }, handle);
  type MockEditorProps = {
    ref: { current: unknown };
    plugins: { kind?: string; imageUploadHandler: (file: File) => Promise<string>; imagePreviewHandler: (source: string) => Promise<string> }[];
  };
  const mdx = Children.toArray(view.props.children).find(child => isValidElement(child) && child.type === MDXEditor) as ReactElement<MockEditorProps>;
  const insertMarkdown = vi.fn();
  mdx.props.ref.current = { insertMarkdown, setMarkdown: vi.fn() };
  const images = mdx.props.plugins.find(plugin => plugin.kind === "image")!;
  return { handle, images, insertMarkdown, onBusyChange, onError };
}
beforeEach(() => {
  hooks.refs = [];
  vi.clearAllMocks();
  vi.mocked(fileToIdeaAttachment).mockResolvedValue({ kind: "image", name: "paste.png", mime: "image/png", bytes: new Uint8Array([137, 80, 78, 71]) });
  vi.mocked(saveInlineImage).mockResolvedValue(canonical);
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:visible-preview");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("Notes inline image preview", () => {
  it("shows the pasted file immediately while returning its durable URL to the editor", async () => {
    const { images, onBusyChange } = editor();
    const pasted = file();
    const source = await images.imageUploadHandler(pasted);
    expect(source).toBe(canonical);
    expect(await images.imagePreviewHandler(source)).toBe("blob:visible-preview");
    expect(URL.createObjectURL).toHaveBeenCalledWith(pasted);
    expect(saveInlineImage).toHaveBeenCalledWith(expect.objectContaining({ kind: "image", bytes: expect.any(Uint8Array) }));
    expect(images).toMatchObject({ allowSetImageDimensions: true, disableImageResize: false });
    expect(onBusyChange.mock.calls).toEqual([[true], [false]]);
  });

  it("inserts durable image references through picker/outside-editor paste without saving preview URLs", async () => {
    const { handle, images, insertMarkdown } = editor();
    await handle.current!.insertImages([file()]);
    expect(insertMarkdown).toHaveBeenCalledWith(`![](${canonical})`);
    expect(insertMarkdown.mock.calls[0][0]).not.toContain("blob:");
    expect(await images.imagePreviewHandler(canonical)).toBe("blob:visible-preview");
    expect(await images.imagePreviewHandler("https://example.com/saved.png")).toBe("https://example.com/saved.png");
  });

  it("releases preview URLs when the editor closes", async () => {
    const { images } = editor();
    const cleanups = hooks.effects.map(effect => effect());
    await images.imageUploadHandler(file());
    cleanups.forEach(cleanup => { if (typeof cleanup === "function") cleanup(); });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:visible-preview");
  });

  it("does not leak a preview if an upload completes after the editor closes", async () => {
    let finish!: (source: string) => void;
    vi.mocked(saveInlineImage).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const { images } = editor();
    const cleanups = hooks.effects.map(effect => effect());
    const pending = images.imageUploadHandler(file());
    await Promise.resolve();
    cleanups.forEach(cleanup => { if (typeof cleanup === "function") cleanup(); });
    finish(canonical);
    await pending;
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it("reports upload failures and keeps previews out of failed storage writes", async () => {
    vi.mocked(saveInlineImage).mockRejectedValueOnce(new Error("Storage unavailable"));
    const { images, onError, onBusyChange } = editor();
    await expect(images.imageUploadHandler(file())).rejects.toThrow("Storage unavailable");
    expect(onError).toHaveBeenCalledWith("Storage unavailable");
    expect(onBusyChange.mock.calls).toEqual([[true], [false]]);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });
});

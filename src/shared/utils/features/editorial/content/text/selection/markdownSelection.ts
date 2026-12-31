export interface MarkdownSelectionEdit {
  value: string;
  selectionStart: number;
  selectionEnd: number;
}

/** Wrap selected text without trapping boundary whitespace inside Markdown delimiters. */
export function wrapMarkdownSelection(
  value: string,
  start: number,
  end: number,
  open: string,
  close: string,
): MarkdownSelectionEdit {
  const selected = value.slice(start, end);
  const leading = selected.match(/^\s*/)?.[0] ?? "";
  const trailing = selected.match(/\s*$/)?.[0] ?? "";
  const coreEnd = selected.length - trailing.length;
  const core = selected.slice(leading.length, coreEnd);

  // With no selected text, leave a formatting insertion point before any
  // selected whitespace instead of producing delimiters that cannot close.
  if (!core) {
    const next = value.slice(0, start) + open + close + selected + value.slice(end);
    const caret = start + open.length;
    return { value: next, selectionStart: caret, selectionEnd: caret };
  }

  const replacement = leading + open + core + close + trailing;
  const selectionStart = start + leading.length + open.length;
  return {
    value: value.slice(0, start) + replacement + value.slice(end),
    selectionStart,
    selectionEnd: selectionStart + core.length,
  };
}

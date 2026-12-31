// CSV attachments only. Markdown used to live here too, which gave the same content a
// second storage path, a filename strip on the card, and its own editor separate from
// the note body; it is note text now (see migrateMarkdownAttachments).
import { useEffect, useState } from "react";
import { readAttachmentText } from "../../../../../../../desktop/api/content/content";
import type { ContentIdea } from "../../../../../../support/model/types";

interface ContentAttachmentViewProps {
  idea: ContentIdea;
  compact?: boolean;
}

interface CsvPreview {
  rows: string[][];
  truncated: boolean;
}

function parseCsvPreview(source: string, maxRows: number, maxColumns: number, maxChars: number): CsvPreview {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  let truncated = source.length > maxChars;
  const length = Math.min(source.length, maxChars);

  const pushCell = () => {
    if (row.length < maxColumns) row.push(cell);
    else truncated = true;
    cell = "";
  };

  const pushRow = () => {
    pushCell();
    if (rows.length < maxRows) rows.push(row);
    else truncated = true;
    row = [];
  };

  for (let i = 0; i < length; i++) {
    const char = source[i];
    if (inQuotes) {
      if (char === '"' && source[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        cell += char;
      }
      continue;
    }

    if (char === '"' && cell.length === 0) {
      inQuotes = true;
    } else if (char === ",") {
      pushCell();
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[i + 1] === "\n") i++;
      pushRow();
      if (rows.length >= maxRows) {
        if (i < source.length - 1) truncated = true;
        break;
      }
    } else {
      cell += char;
    }
  }

  if (rows.length < maxRows && (cell.length > 0 || row.length > 0)) pushRow();
  if (rows[0]?.[0]?.charCodeAt(0) === 0xfeff) rows[0][0] = rows[0][0].slice(1);
  return { rows, truncated };
}

export function ContentAttachmentView({ idea, compact = false }: ContentAttachmentViewProps) {
  const attachment = idea.attachment;
  const compactPreview = compact ? attachment?.preview : undefined;
  const [text, setText] = useState<string | null>(() => compactPreview ?? null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (compactPreview !== undefined) {
      setText(compactPreview);
      setFailed(false);
      return;
    }
    let active = true;
    setText(null);
    setFailed(false);
    void readAttachmentText(idea).then(
      (next) => {
        if (active) setText(next);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [idea, attachment, compactPreview]);

  if (!attachment) return null;

  let body;

  if (failed) {
    body = <div className="content-file-status">Could not read this file.</div>;
  } else if (text === null) {
    body = <div className="content-file-status">Loading file…</div>;
  } else {
    const parsed = parseCsvPreview(text, compact ? 6 : 250, compact ? 6 : 30, compact ? 50_000 : 1_000_000);
    const [header = [], ...dataRows] = parsed.rows;
    const columns = Array.from({ length: Math.max(header.length, ...dataRows.map((row) => row.length)) });
    body = parsed.rows.length ? (
      <>
        <div className="content-csv-scroll">
          <table className="content-csv-table">
            <thead>
              <tr>{columns.map((_, index) => <th key={index}>{header[index] || <span aria-hidden="true">N/A</span>}</th>)}</tr>
            </thead>
            <tbody>
              {dataRows.map((dataRow, rowIndex) => (
                <tr key={rowIndex}>
                  {columns.map((_, columnIndex) => <td key={columnIndex}>{dataRow[columnIndex] ?? ""}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {parsed.truncated && <div className="content-file-limit">Showing a limited preview.</div>}
      </>
    ) : (
      <div className="content-file-status">This CSV file is empty.</div>
    );
  }

  return (
    <div className={`content-file-view${compact ? " content-file-view-compact" : ""}`}>
      <div className="content-file-heading">
        <span className="content-file-kind">CSV</span>
        <span className="content-file-name" title={attachment.name}>{attachment.name}</span>
      </div>
      <div className="content-file-body">{body}</div>
    </div>
  );
}

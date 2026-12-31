import { useEffect,useId,useRef,type KeyboardEvent } from "react";
import { AmButton } from "../../../../ui";

/**
 * The rail's search: a magnifier at the header's right end that opens into a
 * field across the header's free width (the header never changes height, so
 * nothing below it moves). The field takes focus as it opens; typing filters
 * the list at once; × clears the text and keeps the field; Escape — or
 * leaving an empty field — shuts it, which also clears it, and hands focus
 * back to the magnifier when the shut came from the keyboard.
 */
export function SiteSearch({ open, query, onOpen, onQuery, onClose }: {
  open: boolean;
  query: string;
  onOpen(): void;
  onQuery(query: string): void;
  onClose(): void;
}) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  const shut = (restoreFocus: boolean) => {
    onClose();
    if (restoreFocus) requestAnimationFrame(() => toggle.current?.focus());
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Escape") return;
    // The page's own Escape (close a readout) must not also fire.
    event.preventDefault();
    event.stopPropagation();
    shut(true);
  };
  return (
    <div className={`atlas-search${open ? " open" : ""}`}>
      <div className="atlas-search-field" aria-hidden={!open}>
        <input
          ref={input}
          id={inputId}
          className="atlas-search-input"
          type="text"
          role="searchbox"
          aria-label="Search sites by name, country or operator"
          placeholder="Site, country or operator"
          autoComplete="off"
          spellCheck={false}
          tabIndex={open ? 0 : -1}
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          onKeyDown={onKeyDown}
          onBlur={(event) => {
            const next = event.relatedTarget as Node | null;
            if (!query && !(next && event.currentTarget.closest(".atlas-search")?.contains(next))) shut(false);
          }}
        />
        {query && (
          <AmButton
            className="am-icon-btn atlas-search-clear"
            aria-label="Clear search"
            tabIndex={open ? 0 : -1}
            onClick={() => { onQuery(""); input.current?.focus(); }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" aria-hidden="true">
              <path d="M17 7 7 17M7 7l10 10" />
            </svg>
          </AmButton>
        )}
      </div>
      <AmButton
        ref={toggle}
        className={`am-icon-btn atlas-search-toggle${query ? " filtering" : ""}`}
        title={open ? "Close search (Esc)" : "Search sites"}
        tooltipPlacement="left"
        aria-label={open ? "Close search" : "Search sites"}
        aria-expanded={open}
        aria-controls={inputId}
        onMouseDown={(event) => { if (open) event.preventDefault(); }}
        onClick={() => (open ? shut(true) : onOpen())}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" aria-hidden="true">
          <circle cx="10.5" cy="10.5" r="6" />
          <path d="m15 15 5 5" />
        </svg>
      </AmButton>
    </div>
  );
}

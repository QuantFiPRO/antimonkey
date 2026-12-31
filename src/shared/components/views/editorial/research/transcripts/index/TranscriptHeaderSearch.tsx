import { useEffect, useRef, type ReactNode } from "react";
import { Input, type InputRef } from "antd";
import { AmButton } from "../../../../../ui";

interface TranscriptHeaderSearchProps {
  value: string;
  onChange: (value: string) => void;
  open: boolean;
  setOpen: (open: boolean) => void;
  summary: ReactNode;
}

const SEARCH_ICON = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>
  </svg>
);

/**
 * Search lives at the right end of the column headers as one icon. Opening it
 * lays the field over the whole header row. The field is always mounted, so a
 * tap can focus it inside the same gesture and a phone raises its keyboard.
 * A press anywhere else folds it back to the icon and keeps the query; the X
 * and Escape clear the query as they close.
 */
export function TranscriptHeaderSearch({ value, onChange, open, setOpen, summary }: TranscriptHeaderSearchProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<InputRef>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    // Touch first: a tap on plain page content may never move focus.
    const onOutside = (event: Event) => {
      if (rootRef.current?.contains(event.target as Node)) return;
      inputRef.current?.blur();
      setOpen(false);
    };
    document.addEventListener("pointerdown", onOutside, true);
    document.addEventListener("touchstart", onOutside, { capture: true, passive: true });
    return () => {
      document.removeEventListener("pointerdown", onOutside, true);
      document.removeEventListener("touchstart", onOutside, { capture: true });
    };
  }, [open, setOpen]);

  const expand = () => {
    // Focus synchronously in the tap itself: iOS opens the keyboard only then.
    inputRef.current?.focus({ preventScroll: true });
    setOpen(true);
  };
  const close = () => {
    onChange("");
    inputRef.current?.blur();
    setOpen(false);
    // The icon is hidden until the closed state renders; focus it after that.
    requestAnimationFrame(() => toggleRef.current?.focus({ preventScroll: true }));
  };

  return (
    <div ref={rootRef} className={`transcripts-header-search${open ? " is-open" : ""}${value ? " has-query" : ""}`}>
      <AmButton
        ref={toggleRef}
        className="transcripts-search-toggle"
        aria-label="Search transcripts"
        aria-expanded={open}
        tabIndex={open ? -1 : 0}
        onClick={expand}
      >
        {SEARCH_ICON}
      </AmButton>
      <div className="transcripts-search-bar" aria-hidden={!open}>
        {SEARCH_ICON}
        <Input
          ref={inputRef}
          className="am-search-input am-input-bare"
          type="search"
          enterKeyHint="search"
          aria-label="Search transcripts"
          placeholder="Search transcripts..."
          tabIndex={open ? 0 : -1}
          value={value}
          onChange={event => onChange(event.target.value)}
          onFocus={() => setOpen(true)}
          onBlur={event => { if (event.relatedTarget && !rootRef.current?.contains(event.relatedTarget)) setOpen(false); }}
          onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); close(); } }}
        />
        <span className="transcripts-search-summary" aria-live="polite">{summary}</span>
        <AmButton className="transcripts-search-close" aria-label="Close search" tabIndex={open ? 0 : -1} onClick={close}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
        </AmButton>
      </div>
    </div>
  );
}

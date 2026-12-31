import { useEffect, useRef, useState, type ReactNode } from "react";

/** Fit the full facts and linked graphics without a nested scrolling pane. */
export function ProjectFacts({ children }: { children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const outer = frame.current, inner = content.current;
    const pane = outer?.parentElement, body = pane?.parentElement;
    if (!outer || !inner || !pane || !body) return;
    const fit = () => {
      const style = getComputedStyle(pane);
      const available = body.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
      const scale = Math.min(1, Math.max(1, available) / Math.max(1, inner.offsetHeight));
      outer.style.height = `${inner.offsetHeight * scale}px`;
      inner.style.transform = `scale(${scale})`;
    };
    const observer = new ResizeObserver(fit);
    observer.observe(body); observer.observe(inner); fit();
    return () => observer.disconnect();
  }, []);
  return <div ref={frame} className="project-facts-frame"><div ref={content} className="project-facts-content">{children}</div></div>;
}

export function ProjectPhoto({ src, name }: { src: string | null; name: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  return src && failedSrc !== src ? (
    <img src={src} alt={name} draggable={false} crossOrigin="anonymous" onError={() => setFailedSrc(src)} />
  ) : (
    <div className="project-wheel-photo-fallback">
      <svg viewBox="0 0 64 48" fill="none" stroke="currentColor" strokeWidth="1" aria-hidden="true">
        <path d="M4 40 23 12l12 18 8-11 17 21H4Z M17 21l6 4 5-5" />
      </svg>
      <span>{name}</span>
    </div>
  );
}

/** The stepper's chevron: one stroked glyph, flipped for "up". */
export function WheelChevron({ up = false }: { up?: boolean }) {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
    style={up ? { transform: "rotate(180deg)" } : undefined}><polyline points="6 9 12 15 18 9" /></svg>;
}

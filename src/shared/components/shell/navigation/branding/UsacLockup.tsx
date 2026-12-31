import type { CSSProperties } from "react";
import { USAC_LOCKUP } from "../../../../support/model/brand";

/**
 * The USAC lockup cropped to its painted box, `width` px wide. The source
 * file keeps its wide black margin; this shows only the peaks and the words,
 * so the mark can sit in a row of text at any size.
 *
 * The crop is percentages of the frame (a margin's percentage resolves against
 * the width, top margin included), so one set of numbers holds at every size.
 */
export function UsacLockup({ width, className, label = true }: { width: number; className?: string; label?: boolean }) {
  const { src, content } = USAC_LOCKUP;
  const frame: CSSProperties = {
    display: "inline-block",
    flexShrink: 0,
    width,
    aspectRatio: `${content.width} / ${content.height}`,
    overflow: "hidden",
    lineHeight: 0,
    verticalAlign: "middle",
  };
  const image: CSSProperties = {
    display: "block",
    maxWidth: "none",
    height: "auto",
    width: `${(USAC_LOCKUP.width / content.width) * 100}%`,
    marginLeft: `${(-content.x / content.width) * 100}%`,
    marginTop: `${(-content.y / content.width) * 100}%`,
  };
  return (
    <span className={className} style={frame} role={label ? "img" : undefined} aria-label={label ? "USAC · US Antimony" : undefined} aria-hidden={label ? undefined : true}>
      <img src={src} alt="" draggable={false} style={image} />
    </span>
  );
}

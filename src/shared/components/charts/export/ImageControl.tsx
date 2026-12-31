import type { ImgHTMLAttributes } from "react";
import "../../../styles/primitives/widgets/image-control.css";

/** Native keyboard activation, with the image's existing layout and fallback. */
export function ImageControl({ onOpen, label, className, ...image }: ImgHTMLAttributes<HTMLImageElement> & {
  onOpen?: () => void;
  label?: string;
}) {
  if (!onOpen) return <img {...image} className={className} />;
  return <button type="button" className={`${className ?? ""} image-control`} aria-label={label ?? `Enlarge ${image.alt || "image"}`}
    onClick={event => { event.stopPropagation(); onOpen(); }}
    onKeyDown={event => { if (event.key === "Enter" || event.key === " ") event.stopPropagation(); }}>
    <img {...image} />
  </button>;
}

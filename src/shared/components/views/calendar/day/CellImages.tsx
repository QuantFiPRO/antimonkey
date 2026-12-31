import { ImageControl } from "../../../charts/export/ImageControl";
import { imageFocusStyle, parseImageFocus, type ImageFocus } from "../../../../utils/features/calendar/imageFocus";
import { PannableImage } from "./PannableImage";

/**
 * An event's images in a day cell: one fills the space; several share it as a
 * grid (two side by side, three with the first tall, four or more as 2×2 with
 * the first four shown). Each keeps its own crop; the editor can drag each one.
 */
export function CellImages({ srcs, foci, alt, onOpen, onFocusChange }: {
  srcs: string[];
  foci: string[];
  alt: string;
  onOpen?: (src: string) => void;
  onFocusChange?: (index: number, focus: ImageFocus) => void;
}) {
  const shown = srcs.slice(0, 4);
  const image = (src: string, index: number) => {
    const focus = parseImageFocus(foci[index]);
    return onFocusChange
      ? <PannableImage className="cal-zoom-image" src={src} alt={alt} focus={focus} onChange={(next) => onFocusChange(index, next)} />
      : <ImageControl className="cal-zoom-image" src={src} alt={alt} style={imageFocusStyle(focus)}
        onOpen={onOpen ? () => onOpen(src) : undefined} />;
  };
  if (shown.length === 1) return <div className="cal-zoom-image-wrap">{image(shown[0], 0)}</div>;
  return <div className={`cal-zoom-image-wrap cal-zoom-image-grid cal-zoom-image-grid-${shown.length}`}>
    {shown.map((src, index) => <div key={`${index}-${src}`} className="cal-zoom-image-tile">{image(src, index)}</div>)}
  </div>;
}

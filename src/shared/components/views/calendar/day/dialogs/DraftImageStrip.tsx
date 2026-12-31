import type { DraftImage } from "./useDraftImages";
import { XIcon } from "../../../editorial/operators/content/shell/ContentShared";

/** The event's images as thumbnails; while editing, each has an x to remove it. */
export function DraftImageStrip({ images, onRemove }: { images: DraftImage[]; onRemove?: (key: string) => void }) {
  if (images.length === 0) return null;
  return (
    <div className="cal-modal-thumbs">
      {images.map((image) => (
        <div key={image.key} className="cal-modal-thumb">
          <img src={image.src} alt="" />
          {onRemove && (
            <button type="button" className="cal-modal-thumb-remove" title="Remove image" aria-label="Remove image"
              onClick={() => onRemove(image.key)}>
              <XIcon size={12} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

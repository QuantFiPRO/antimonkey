import { useEffect, useRef, type PointerEvent } from "react";
import { clampZoom, DEFAULT_FOCUS, imageFocusStyle, panImageFocus, type ImageFocus } from "../../../../utils/features/calendar/imageFocus";

/**
 * The editor preview's cell image: drag (mouse, pen or one finger) to choose
 * which part shows, wheel or pinch to zoom, double-click to center again.
 */
export function PannableImage({ src, alt, focus, onChange, className }: {
  src: string;
  alt: string;
  focus: ImageFocus;
  onChange: (focus: ImageFocus) => void;
  className?: string;
}) {
  const ref = useRef<HTMLImageElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ distance: number; zoom: number } | null>(null);
  // Between renders several moves can arrive; each builds on the last one.
  const live = useRef(focus);
  if (pointers.current.size === 0) live.current = focus;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const emit = (next: ImageFocus) => {
    live.current = next;
    onChangeRef.current(next);
  };

  useEffect(() => {
    const image = ref.current;
    if (!image) return;
    // React's wheel listener is passive; this one must stop the dialog scrolling.
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const current = live.current;
      emit({ ...current, zoom: clampZoom(current.zoom * Math.exp(-event.deltaY * 0.0015)) });
    };
    image.addEventListener("wheel", onWheel, { passive: false });
    return () => image.removeEventListener("wheel", onWheel);
  }, []);

  const spread = () => {
    const [a, b] = [...pointers.current.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  const down = (event: PointerEvent<HTMLImageElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    pinch.current = pointers.current.size === 2 ? { distance: spread(), zoom: live.current.zoom } : null;
  };

  const move = (event: PointerEvent<HTMLImageElement>) => {
    const previous = pointers.current.get(event.pointerId);
    if (!previous) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinch.current && pointers.current.size === 2) {
      const ratio = spread() / Math.max(1, pinch.current.distance);
      emit({ ...live.current, zoom: clampZoom(pinch.current.zoom * ratio) });
      return;
    }
    const image = event.currentTarget;
    emit(panImageFocus(live.current, event.clientX - previous.x, event.clientY - previous.y, {
      naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight,
      width: image.clientWidth, height: image.clientHeight,
    }));
  };

  const up = (event: PointerEvent<HTMLImageElement>) => {
    pointers.current.delete(event.pointerId);
    pinch.current = null;
  };

  return <img ref={ref} className={`${className ?? ""} cal-zoom-image-pan`} src={src} alt={alt} draggable={false}
    style={imageFocusStyle(focus)} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
    onLostPointerCapture={up} onDoubleClick={() => emit(DEFAULT_FOCUS)} />;
}

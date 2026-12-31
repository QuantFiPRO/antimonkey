import { useEffect, useRef, useState } from "react";
import type { TimelineImageChange, TimelineImageUpload } from "../../../../../../desktop/api/pocketbase/pocketbase";
import type { TimelineRecord } from "../../../../../support/model/types";
import { downscaleImage } from "../../../../../utils/features/calendar/export/calendarImage";
import { formatImageFocus, imageFocusTextFor, parseImageFocus, storeImageFocus, type ImageFocus } from "../../../../../utils/features/calendar/imageFocus";

/** PocketBase's file field takes up to this many images per event. */
export const MAX_EVENT_IMAGES = 10;

/** One image in the editor: a saved file (by name) or a new upload, with its crop. */
export interface DraftImage {
  key: string;
  src: string;
  saved?: string;
  upload?: TimelineImageUpload;
  focus: string;
}

const savedImages = (record: TimelineRecord | null, url: (record: TimelineRecord, name: string) => string | null): DraftImage[] =>
  record ? (record.images ?? (record.image ? [record.image] : [])).flatMap((name, index) => {
    const src = url(record, name);
    return src ? [{ key: name, src, saved: name, focus: formatImageFocus(parseImageFocus(imageFocusTextFor(record, name, index))) }] : [];
  }) : [];

/**
 * The editor's images: the saved ones of the event being edited plus anything
 * pasted, dropped or picked, each with its own crop. A paste adds; it never
 * replaces. `change` describes the save for PocketBase.
 */
export function useDraftImages({ editing, saving, setError, url }: {
  editing: TimelineRecord | null;
  saving: boolean;
  setError: (error: string) => void;
  url: (record: TimelineRecord, name: string) => string | null;
}) {
  const [images, setImages] = useState<DraftImage[]>(() => savedImages(editing, url));
  const [processing, setProcessing] = useState(false);
  const version = useRef(0);
  const live = useRef(images);
  live.current = images;
  useEffect(() => () => {
    version.current++;
    for (const image of live.current) if (image.upload) URL.revokeObjectURL(image.src);
  }, []);

  const revokeNew = (list: DraftImage[]) => { for (const image of list) if (image.upload) URL.revokeObjectURL(image.src); };

  const load = (record: TimelineRecord | null) => {
    version.current++;
    setProcessing(false);
    setImages((previous) => { revokeNew(previous); return savedImages(record, url); });
  };

  const add = (files: File[]) => {
    if (saving || files.length === 0) return;
    const room = MAX_EVENT_IMAGES - live.current.length;
    if (room <= 0) { setError(`An event holds up to ${MAX_EVENT_IMAGES} images.`); return; }
    const current = ++version.current;
    setProcessing(true);
    void Promise.all(files.slice(0, room).map((file) => downscaleImage(file))).then(
      (uploads) => {
        if (current !== version.current) return;
        setProcessing(false);
        setImages((previous) => [...previous, ...uploads.map((upload) => {
          const src = URL.createObjectURL(upload.blob);
          return { key: src, src, upload, focus: "" };
        })]);
        setError(files.length > room ? `An event holds up to ${MAX_EVENT_IMAGES} images.` : "");
      },
      () => {
        if (current !== version.current) return;
        setProcessing(false);
        setError("Could not read that image.");
      },
    );
  };

  const remove = (key: string) => {
    version.current++;
    setProcessing(false);
    setImages((previous) => {
      revokeNew(previous.filter((image) => image.key === key));
      return previous.filter((image) => image.key !== key);
    });
  };

  const setFocus = (key: string, focus: ImageFocus) =>
    setImages((previous) => previous.map((image) => image.key === key ? { ...image, focus: formatImageFocus(focus) } : image));

  const saved = savedImages(editing, url);
  const filesChanged = images.length !== saved.length || images.some((image, index) => image.saved !== saved[index]?.saved);
  const focusChanged = images.some((image) => image.saved && image.focus !== saved.find((s) => s.saved === image.saved)?.focus);
  const uploads = images.flatMap((image) => image.upload ? [image.upload] : []);
  const removed = saved.flatMap((image) => images.some((kept) => kept.saved === image.saved) ? [] : [image.saved!]);

  /** What the save sends: nothing, a clear, one replacement file, or files to drop and add. */
  const change: TimelineImageChange | undefined = !filesChanged ? undefined
    : images.length === 0 ? null
      : removed.length === saved.length && uploads.length === 1 ? uploads[0]
        : editing ? { remove: removed, add: uploads }
          : uploads.length === 1 ? uploads[0] : uploads;

  /** After a save: each image's crop is kept against the file name PocketBase gave it. */
  const keepFocus = (record: TimelineRecord) => {
    const names = record.images ?? (record.image ? [record.image] : []);
    const fresh = names.filter((name) => !images.some((image) => image.saved === name));
    let next = 0;
    for (const image of images) {
      const name = image.saved ?? fresh[next++];
      if (name) storeImageFocus(`${record.id}/${name}`, image.focus);
    }
  };

  return { images, processing, add, remove, setFocus, load, change, changed: filesChanged || focusChanged, keepFocus };
}

export interface NoteImage { src: string; alt?: string; title?: string; width?: number; height?: number }
export function htmlImage(value: string): NoteImage | null;
export function imageTag(image: NoteImage): string;
export function mapNoteImages(markdown: string, mapper: (src: string) => string | undefined): string;
export function noteImageSources(markdown: string): string[];

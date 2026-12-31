import type { Ref } from "react";
import type { AtlasLink, AtlasRegionId, AtlasSite } from "../../../../data/atlas/atlas";

export interface AtlasMapHandle {
  frameWorld(): void;
  frameRegion(id: AtlasRegionId): void;
  focusSite(id: string): void;
  /** Keep a site on screen through the next resize, e.g. the rail opening beside the map. */
  keepInView(id: string): void;
}

export interface AtlasMapProps {
  ref?: Ref<AtlasMapHandle>;
  /** Sites to draw — already filtered by the page. */
  sites: readonly AtlasSite[];
  links: readonly AtlasLink[];
  /** The frame the reset control returns to: a region, or the world. */
  scope: AtlasRegionId | null;
  selectedId: string | null;
  hoveredId: string | null;
  /** The rail is showing, so the selected site's readout is already on screen. */
  readoutOpen?: boolean;
  onSelect(id: string | null): void;
  onHover(id: string | null): void;
  onRegion(id: AtlasRegionId): void;
}

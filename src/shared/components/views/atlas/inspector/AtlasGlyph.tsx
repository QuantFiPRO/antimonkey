import type { AtlasSiteKind } from "../../../../data/atlas/atlas";

/**
 * One glyph per kind of site, the shapes the dp.gg maps used, squared off:
 * the HQ ring becomes a ringed square, and the mine, project and processing
 * marks keep their diamond, triangle and hexagon. The smelter is an industrial
 * silhouette — a stack and a sawtooth roof — with a furnace mouth at its foot.
 * Colour is not part of the glyph — the surface sets it (brand red for UAMY's
 * own sites, neutral for everyone else) through `currentColor`; a smelter's
 * body stays neutral for everyone and only its mouth carries UAMY's red (see
 * atlas.css), so ownership reads without a block of red.
 *
 * Drawn centred on 0,0 inside a ±6 box.
 */
const HEX = Array.from({ length: 6 }, (_, i) => {
  const a = (Math.PI / 3) * i;
  return `${(5.6 * Math.cos(a)).toFixed(2)},${(5.6 * Math.sin(a)).toFixed(2)}`;
}).join(" ");

/** Stack on the left, then two roof teeth rising to the right; flat foot at y = 6. */
const SMELTER_BODY = "M-6 6V-6H-3.3V-0.8L0.7-3.6V-0.8L6-3.8V6Z";

export function AtlasGlyphShape({ kind }: { kind: AtlasSiteKind }) {
  switch (kind) {
    case "hq":
      // The ring is a stroke, so it cannot take the keyline the solid glyphs
      // get; a plate behind it does that job on the map (and is unpainted
      // elsewhere).
      return (
        <g className="atlas-glyph-shape">
          <rect className="atlas-glyph-plate" x={-6.5} y={-6.5} width={13} height={13} />
          <rect x={-5} y={-5} width={10} height={10} fill="none" stroke="currentColor" strokeWidth={1.5} />
          <rect x={-2} y={-2} width={4} height={4} fill="currentColor" />
        </g>
      );
    case "smelter":
      return <g className="atlas-glyph-smelter">
        <path className="atlas-glyph-shape" d={SMELTER_BODY} fill="currentColor" />
        <rect className="atlas-furnace-mouth" x={-0.4} y={2} width={3.4} height={4} />
      </g>;
    case "mine":
      return <polygon className="atlas-glyph-shape" points="0,-6.2 6.2,0 0,6.2 -6.2,0" fill="currentColor" />;
    case "project":
      return <polygon className="atlas-glyph-shape" points="0,-6 5.6,4.4 -5.6,4.4" fill="currentColor" />;
    case "processing":
      return <polygon className="atlas-glyph-shape" points={HEX} fill="currentColor" />;
    case "occurrence":
      return <circle className="atlas-glyph-shape" r={3.5} fill="none" stroke="currentColor" strokeWidth={1.3} />;
  }
}

export function atlasGlyphDiameter(kind: AtlasSiteKind): number {
  return kind === "occurrence" ? 7 : kind === "mine" ? 12.4 : kind === "processing" ? 11.2 : 12;
}

/**
 * The glyph as a standalone inline icon, for the legend and the inspector
 * rows. `tone` colours it as a site (UAMY red or peer grey); without one it
 * takes the surrounding text colour, as the legend toggles need.
 */
export function AtlasGlyphIcon({
  kind,
  tone,
  dormant,
  size = 12,
}: {
  kind: AtlasSiteKind;
  tone?: "home" | "peer";
  dormant?: boolean;
  size?: number;
}) {
  const classes = ["atlas-glyph-icon", `kind-${kind}`, tone, dormant ? "dormant" : null].filter(Boolean).join(" ");
  return (
    <svg className={classes} width={size} height={size} viewBox="-7 -7 14 14" aria-hidden="true">
      <AtlasGlyphShape kind={kind} />
    </svg>
  );
}

import { assertImageUsage, FINANCIAL_BOOK_IMAGES } from "../../../edition/state/config";
import { label, text } from "../../svg";
import { isRasterUri, LOCKUP_BOX, type PagePhotograph } from "../common";

/** Print units of the front-cover art; the board's flat face is 2.788 × 3.868 model units. */
export const COVER_SIZE = { width: 2048, height: 2841 } as const;

export interface CoverOptions {
  /** The official USAC lockup on black. */
  logoDataUri?: string;
  /** Authorized photograph tipped onto the board. */
  photo?: PagePhotograph;
  destination?: "local-preview" | "public";
  /** The binder's year, written on its label. */
  year?: string;
}

/**
 * Hand-lettered digits for the binder's tape label, drawn in a 100 × 140 box
 * as single marker strokes. Original artwork, so every platform prints it alike.
 */
const DIGITS: Record<string, string> = {
  "0": "M54 10C26 8 12 46 14 78C16 112 34 134 56 132C80 130 92 98 90 64C88 34 76 10 50 12C44 13 40 16 37 21",
  "1": "M30 34C42 26 52 18 58 10C58 50 57 92 56 132",
  "2": "M14 42C18 14 52 4 72 16C92 30 84 58 62 80C46 96 28 112 14 130C40 127 66 125 92 127",
  "3": "M16 26C36 4 82 8 80 36C78 58 56 64 40 66C64 66 90 80 86 106C82 134 38 140 14 118",
  "4": "M66 132C66 92 66 50 68 10C50 40 32 70 12 96C40 94 68 94 94 96",
  "5": "M82 12C60 12 40 12 24 14C22 34 20 50 18 66C40 54 78 56 84 90C90 128 42 142 14 120",
  "6": "M76 16C56 6 28 22 20 58C12 96 22 132 52 132C78 132 88 108 82 90C76 70 52 66 36 78C28 84 22 94 20 104",
  "7": "M12 14C40 12 66 12 92 12C76 50 60 92 46 132",
  "8": "M52 70C26 62 18 40 26 24C36 6 74 6 80 26C86 46 64 62 52 70C30 80 16 98 22 116C30 136 74 138 84 114C92 94 74 78 52 70",
  "9": "M80 50C80 22 56 8 36 14C14 22 12 54 32 64C52 72 74 62 80 50C82 80 78 108 60 132",
};

function handwritten(value: string, x: number, y: number, height: number, ink: string) {
  const scale = height / 140;
  let svg = `<g fill="none" stroke="${ink}" stroke-linecap="round" stroke-linejoin="round" opacity=".93">`;
  [...value].forEach((digit, index) => {
    const path = DIGITS[digit];
    if (!path) return;
    // A little irregularity in pitch and slant, as a quick hand writes.
    const dx = x + index * 88 * scale + (index % 2 ? 4 : -2) * scale, tilt = [-5, -2, -6, -3][index % 4];
    svg += `<path d="${path}" transform="translate(${dx.toFixed(1)} ${(y + (index % 2 ? 3 : -2) * scale).toFixed(1)}) scale(${scale.toFixed(3)}) skewX(${tilt})" stroke-width="12.5"/>`;
  });
  return svg + "</g>";
}

/** Off-white painter's tape with torn ends and crepe texture, laid at a slight angle. */
function tapeLabel(year: string, cx: number, cy: number, width: number, height: number, angle: number) {
  const half = width / 2, top = -height / 2, bottom = height / 2;
  const tear = (x: number, direction: 1 | -1) => Array.from({ length: 9 }, (_, index) => {
    const y = top + (bottom - top) * index / 8;
    return `${(x + direction * (index % 2 ? 9 : -7) * (1 + (index % 3) * .3)).toFixed(1)} ${y.toFixed(1)}`;
  });
  const outline = `M${-half} ${top}L${half} ${top}L${tear(half, 1).join("L")}L${-half} ${bottom}L${tear(-half, -1).reverse().join("L")}Z`;
  const crepe = Array.from({ length: 12 }, (_, index) => {
    const y = top + 8 + index * (height - 16) / 11;
    return `<path d="M${-half + 6} ${y.toFixed(1)}H${half - 6}" stroke="#000" stroke-width="1.6" opacity="${(.025 + (index % 3) * .012).toFixed(3)}"/>`;
  }).join("");
  return `<g id="cover-year-label" transform="translate(${cx} ${cy}) rotate(${angle})" filter="url(#tapeShadow)">`
    + `<path d="${outline}" fill="#ece8dd" opacity=".97"/><g clip-path="url(#tapeClip)">${crepe}</g>`
    + `<defs><clipPath id="tapeClip"><path d="${outline}"/></clipPath></defs>`
    + handwritten(year, -half + 70, top + 22, height - 46, "#18181a")
    + "</g>";
}

/**
 * The binder's front cover: the official lockup, the company's name in small
 * silver capitals, the photograph tipped onto the board as a plate on the
 * private edition (a blind-debossed panel on the public one), the exchange
 * line, and the year on a strip of painter's tape so the same binder design
 * carries any year. The background stays transparent so the leather shows.
 */
export function renderCoverSvg(options: CoverOptions): string {
  const { width: W, height: H } = COVER_SIZE;
  const foilQuiet = "#a6a6a1";
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`;
  svg += `<defs>
    <filter id="tapeShadow" x="-10%" y="-30%" width="120%" height="170%"><feDropShadow dx="4" dy="10" stdDeviation="9" flood-color="#000" flood-opacity=".55"/></filter>
    <filter id="plateShadow" x="-10%" y="-10%" width="120%" height="125%"><feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="#000" flood-opacity=".6"/></filter>
    <!-- Black clears from the lockup: alpha follows the brightest channel. -->
    <filter id="dropBlack" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  1.35 .9 .45 0 -.08"/></filter>
  </defs>`;
  // Blind-debossed border: a pressed groove with a faint lit lower edge.
  svg += `<rect x="118" y="118" width="${W - 236}" height="${H - 236}" fill="none" stroke="#000" stroke-width="7" opacity=".5"/>`;
  svg += `<rect x="122" y="122" width="${W - 236}" height="${H - 236}" fill="none" stroke="#fff" stroke-width="2.5" opacity=".07"/>`;
  if (isRasterUri(options.logoDataUri)) {
    const logoWidth = 1180, logoHeight = logoWidth * LOCKUP_BOX.height / LOCKUP_BOX.width;
    svg += `<svg id="cover-logo" x="${(W - logoWidth) / 2}" y="470" width="${logoWidth}" height="${logoHeight}" viewBox="${LOCKUP_BOX.x} ${LOCKUP_BOX.y} ${LOCKUP_BOX.width} ${LOCKUP_BOX.height}"><image width="1500" height="900" href="${options.logoDataUri}" filter="url(#dropBlack)"/></svg>`;
  }
  svg += label("United States Antimony Corporation", W / 2, 900, 40, foilQuiet, "middle", 10);
  const plateWidth = 1560, plateHeight = 1000, x = (W - plateWidth) / 2, y = 1050, mount = 22;
  if (options.photo) {
    const record = FINANCIAL_BOOK_IMAGES.find((image) => image.id === options.photo!.imageId);
    if (!record || record.assignment !== "front-cover") throw new Error("Only the registered front-cover photograph may be tipped onto the board.");
    assertImageUsage(record, options.destination ?? "local-preview");
    if (!isRasterUri(options.photo.dataUri)) throw new Error("Cover photographs must be preprocessed raster data URIs.");
    svg += `<rect x="${x - mount}" y="${y - mount}" width="${plateWidth + mount * 2}" height="${plateHeight + mount * 2}" fill="#efefea" filter="url(#plateShadow)"/>`;
    svg += `<image x="${x}" y="${y}" width="${plateWidth}" height="${plateHeight}" href="${options.photo.dataUri}" preserveAspectRatio="xMidYMid slice"/>`;
    svg += text("Thompson Falls, Montana", W / 2, y + plateHeight + mount + 96, 40, { face: "serif", fill: foilQuiet, anchor: "middle", attributes: `font-style="italic"` });
  } else {
    // A blind-debossed panel preserves the mount if a photograph cannot decode.
    svg += `<rect x="${x}" y="${y}" width="${plateWidth}" height="${plateHeight}" fill="none" stroke="#000" stroke-width="6" opacity=".45"/>`;
    svg += `<rect x="${x + 3}" y="${y + 3}" width="${plateWidth}" height="${plateHeight}" fill="none" stroke="#fff" stroke-width="2" opacity=".06"/>`;
  }
  svg += `<path d="M${W / 2 - 120} 2420H${W / 2 + 120}" stroke="#c4232a" stroke-width="4"/>`;
  svg += label("NYSE · UAMY", W / 2, H - 270, 38, foilQuiet, "middle", 12);
  svg += tapeLabel(options.year ?? "2026", W - 520, 232, 560, 196, -3.2);
  return svg + "</svg>";
}

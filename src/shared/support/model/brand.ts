/**
 * USAC / US Antimony brand marks for any Antimonkey surface — the desktop app
 * and a plain web deployment resolve them the same way.
 *
 * The files live in `public/brand/`, so their URLs stay stable (no content
 * hash) and a page, an export or an og:image can point at them directly.
 * Built from Vite's BASE_URL rather than a bare "/" so a build served from a
 * sub-path still finds them.
 *
 * Both sources are drawn on pure black, so they sit on the app's black
 * without a box around them.
 */
const base = import.meta.env.BASE_URL;

/**
 * The horizontal lockup — red peaks, USAC, US ANTIMONY — on a wide black
 * field. `content` is the painted box inside the 1500 × 900 frame, measured
 * from the file, so a surface can crop the empty margin away in CSS instead
 * of keeping a second, trimmed copy of the file.
 */
export const USAC_LOCKUP = {
  src: `${base}brand/usac-lockup.jpg`,
  width: 1500,
  height: 900,
  content: { x: 107, y: 315, width: 1266, height: 257 },
} as const;

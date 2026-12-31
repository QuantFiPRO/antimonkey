/**
 * The Projects background's dot field, painted on the CPU — the still frame
 * the 4K export uses in place of the live shader (DotFieldBackground).
 *
 * Reading a WebGL canvas back is fragile (its buffer is cleared once
 * composited) and the animated frame would differ from one export to the
 * next, so the export never touches the GPU canvas. This paints the same
 * field at the shader's still time with the same hash, noise, warp and bands,
 * one dot per lattice point: deterministic, so the same view exports the same
 * pixels every time, and drawn at the PNG's own resolution.
 */

const fract = (x: number) => x - Math.floor(x);

/** The shader's `hash`: fract-sin-free, so GLSL and JS agree closely. */
function hash(x: number, y: number): number {
  let px = fract(x * 123.34);
  let py = fract(y * 456.21);
  const d = px * (px + 45.32) + py * (py + 45.32);
  px += d;
  py += d;
  return fract(px * py);
}

function noise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy);
  const b = hash(ix + 1, iy);
  const c = hash(ix, iy + 1);
  const d = hash(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number): number {
  let value = 0;
  let amplitude = 0.5;
  for (let i = 0; i < 4; i++) {
    value += amplitude * noise(x, y);
    x = x * 2.03 + 17.1;
    y = y * 2.03 + 17.1;
    amplitude *= 0.5;
  }
  return value;
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The shader's still time (seconds), shared so the export matches a reduced-motion frame. */
export const DOT_FIELD_STILL_TIME = 40;
/** Lattice spacing in CSS px. */
export const DOT_FIELD_CELL = 11;

/** Grey level of the lattice point `(ix, iy)` at time `t` (already × 0.05): the bands and the rare glint. */
export function dotFieldShade(ix: number, iy: number, t: number): number {
  const band = smoothstep(0.45, 0.72, fbm(ix * 0.04 + 1.3 * t, iy * 0.04 + 0.9 * t));
  return 0.13 + (0.42 - 0.13) * band + 0.18 * band * smoothstep(0.6, 0.95, noise(ix * 0.05 + t * 2, iy * 0.05 + t * 2));
}

/**
 * Paint the field into `ctx` over `width × height` device pixels, `scale`
 * device pixels per CSS pixel. The caller fills the black first.
 */
export function paintDotField(ctx: CanvasRenderingContext2D, width: number, height: number, scale: number): void {
  const cell = DOT_FIELD_CELL * scale;
  const t = DOT_FIELD_STILL_TIME * 0.05;
  const radius = 0.85 * scale;
  const columns = Math.ceil(width / cell) + 4;
  const rows = Math.ceil(height / cell) + 4;
  for (let iy = -2; iy < rows; iy++) {
    for (let ix = -2; ix < columns; ix++) {
      // A lattice point lands where the warp of its neighbourhood pushes it.
      const gx = (ix + 0.5) * cell;
      const gy = (iy + 0.5) * cell;
      const qx = (gx / height) * 2.1;
      const qy = (gy / height) * 2.1;
      const wx = fbm(qx + t, qy - 0.7 * t) - 0.5;
      const wy = fbm(qx - 0.8 * t + 7.3, qy + t + 7.3) - 0.5;
      const x = gx + wx * cell * 2.2;
      const y = gy + wy * cell * 2.2;
      if (x < -cell || y < -cell || x > width + cell || y > height + cell) continue;
      const ux = x / width - 0.5;
      const uy = (y / height - 0.42) * 1.1;
      const vignette = 1 - smoothstep(0.15, 1.4, Math.hypot(ux, uy));
      const grey = dotFieldShade(ix, iy, t) * (0.5 + 0.5 * vignette);
      const level = Math.round(Math.min(1, grey) * 255);
      ctx.fillStyle = `rgb(${level},${level},${level})`;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

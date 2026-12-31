import { arrowPaths, dashArray, PRIMITIVES } from "../geometry/primitives";
import type { CoordinateFrame, DrawingDocument } from "../geometry/types";

/** The PNG uses its own 4K coordinate frame; live-screen pixels are never copied. */
export function paintAnnotations(ctx: CanvasRenderingContext2D, document: DrawingDocument, frame: CoordinateFrame, scale = 1) {
  ctx.save();
  const p = frame.plot;
  ctx.beginPath(); ctx.rect(p.x, p.y, p.width, p.height); ctx.clip();
  const objects = document.objects;
  const spots = objects.filter(o => o.kind === "spotlight");
  if (spots.length) {
    const mask = globalThis.document.createElement("canvas"); mask.width = frame.width; mask.height = frame.height;
    const layer = mask.getContext("2d");
    if (layer) {
      layer.fillStyle = document.spotlight.color; layer.globalAlpha = document.spotlight.opacity;
      layer.fillRect(p.x, p.y, p.width, p.height);
      layer.globalAlpha = 1; layer.globalCompositeOperation = "destination-out";
      for (const drawing of spots) layer.fill(new Path2D(PRIMITIVES.spotlight.geometry(drawing, frame).path));
      ctx.drawImage(mask, 0, 0);
    }
  }
  for (const object of objects) {
    const d = { ...object, style: { ...object.style, fontSize: object.style.fontSize * scale, padding: object.style.padding * scale, radius: object.style.radius * scale } };
    const g = PRIMITIVES[d.kind].geometry(d, frame), path = new Path2D(g.path), s = d.style;
    ctx.save(); ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.lineWidth = s.width * scale;
    ctx.setLineDash(dashArray(d)?.split(" ").map(Number).map(v => v * scale) ?? []);
    if (PRIMITIVES[d.kind].closed && d.kind !== "spotlight") { ctx.globalAlpha = s.fillOpacity; ctx.fillStyle = s.fill; ctx.fill(path); }
    ctx.globalAlpha = s.opacity; ctx.strokeStyle = s.color;
    if (s.width > 0) { ctx.stroke(path); for (const arrow of arrowPaths({ ...d, style: { ...s, width: s.width * scale } }, g)) ctx.stroke(new Path2D(arrow)); }
    if (g.lines) {
      ctx.fillStyle = s.textColor; ctx.font = `${s.bold ? 600 : 400} ${s.fontSize}px 'Segoe UI', system-ui, sans-serif`;
      ctx.textBaseline = "middle"; ctx.textAlign = s.align;
      const x = g.bounds.x + (s.align === "center" ? g.bounds.width / 2 : s.align === "right" ? g.bounds.width - s.padding : s.padding);
      g.lines.forEach((line, i) => ctx.fillText(line, x, g.bounds.y + s.padding + g.lineHeight! * (i + 0.5)));
    }
    ctx.restore();
  }
  ctx.restore();
}

import { useCallback, useState } from "react";
import { Popover } from "antd";
import Color from "color";
import {
ColorPicker,
ColorPickerAlpha,
ColorPickerEyeDropper,
ColorPickerFormat,
ColorPickerHue,
ColorPickerOutput,
ColorPickerSelection,
} from "../../ui/kibo-ui/color-picker";
import { DEFAULT_CHART_IMAGE_BACKGROUND } from "../../../utils/chart/export/chartImageExport";

function cssColor(next: unknown): string | null {
  if (!Array.isArray(next) || next.length < 3) return null;
  const [r, g, b, a = 1] = next as number[];
  return `rgba(${Math.round(Number(r))}, ${Math.round(Number(g))}, ${Math.round(Number(b))}, ${Number(Number(a).toFixed(3))})`;
}

/** One spelling per colour, so "#080808" and the picker's rgba() of it compare equal. */
function canonicalColor(value: string): string {
  try {
    const color = Color(value);
    return cssColor([...color.rgb().array().slice(0, 3), color.alpha()]) ?? value;
  } catch {
    return value;
  }
}

/** The ready-made grounds; the chart's own black (or the surface's default) always comes first. */
const PRESETS = [
  { value: "#15171c", label: "Graphite" },
  { value: "#ffffff", label: "White" },
  { value: "rgba(0, 0, 0, 0)", label: "Transparent" },
];

/** A row of round swatches, the last of which opens the app's colour picker for anything else. */
export function BackgroundColorControl({ value, onChange, defaultValue = DEFAULT_CHART_IMAGE_BACKGROUND }: {
  value: string; onChange: (value: string) => void; defaultValue?: string;
}) {
  const [open, setOpen] = useState(false);
  const current = canonicalColor(value);
  const swatches = [{ value: defaultValue, label: "Default" }, ...PRESETS]
    .filter((swatch, index, all) => all.findIndex(other => canonicalColor(other.value) === canonicalColor(swatch.value)) === index);
  const custom = !swatches.some(swatch => canonicalColor(swatch.value) === current);
  // The picker reports its value on mount; only a real change moves the export.
  const handlePick = useCallback((next: unknown) => {
    const css = cssColor(next);
    if (css && css !== current) onChange(css);
  }, [current, onChange]);
  return (
    <div className="export-swatches" role="radiogroup" aria-label="Background colour">
      {swatches.map(swatch => {
        const selected = canonicalColor(swatch.value) === current;
        const transparent = Color(swatch.value).alpha() === 0;
        return <button key={swatch.label} type="button" role="radio" aria-checked={selected} aria-label={swatch.label}
          className={`export-swatch${selected ? " is-selected" : ""}`} onClick={() => onChange(swatch.value)}>
          <i className={transparent ? "export-swatch-fill is-transparent" : "export-swatch-fill"} style={transparent ? undefined : { background: swatch.value }} />
        </button>;
      })}
      <Popover
        trigger="click"
        open={open}
        arrow={false}
        placement="top"
        classNames={{ root: "annotation-color-popover" }}
        onOpenChange={setOpen}
        content={
          <div className="annotation-kibo-picker">
            <ColorPicker value={value} onChange={handlePick}>
              <ColorPickerSelection className="h-28" />
              <div className="flex items-center gap-3">
                <ColorPickerEyeDropper />
                <div className="grid w-full gap-1">
                  <ColorPickerHue />
                  <ColorPickerAlpha />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <ColorPickerOutput />
                <ColorPickerFormat />
              </div>
            </ColorPicker>
          </div>
        }
      >
        <button type="button" role="radio" aria-checked={custom} aria-label="Custom colour"
          className={`export-swatch export-swatch-custom${custom ? " is-selected" : ""}`}>
          <i className="export-swatch-fill" style={custom ? { background: value } : undefined} />
        </button>
      </Popover>
    </div>
  );
}

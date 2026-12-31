import { useEffect, useState, useSyncExternalStore } from "react";
import { Popover, Select, Slider } from "antd";
import { PaintBucket, Pencil } from "lucide-react";
import {
  ColorPicker,
  ColorPickerAlpha,
  ColorPickerEyeDropper,
  ColorPickerFormat,
  ColorPickerHue,
  ColorPickerOutput,
  ColorPickerSelection,
} from "../../../../../components/ui/kibo-ui/color-picker";
import { AmButton, AmTooltip } from "../../../../../components/ui";
import { ChartControlPart, useChartHeader } from "../../../../../components/charts/controls/header/ChartHeaderContext";
import { ChartControlPopover } from "../../../../../components/charts/controls/ChartControls";
import { AnnotationController } from "../../tools/controller";
import { AnnotationIcon, type AnnotationIconName } from "./Icons";
import { PRIMITIVES } from "../../geometry/primitives";
import { DEFAULT_STYLE, selectedDrawing, type DrawingStyle, type Primitive } from "../../geometry/types";
import "../annotations.css";

const SHAPES: Primitive[] = ["rectangle", "ellipse", "spotlight", "curve"];
const WIDTHS = [0, 0.5, 1, 2, 3, 4, 6, 8, 12].map(value => ({ value, label: `${value}px` }));
const FONT_SIZES = [10, 12, 14, 16, 18, 24, 32, 48, 64, 72].map(value => ({ value, label: `${value}px` }));

function IconButton({ icon, label, active, disabled, onClick, className = "" }: { icon: AnnotationIconName; label: string; active?: boolean; disabled?: boolean; onClick?: () => void; className?: string }) {
  return <AmButton className={`am-icon-btn annotation-button ${active ? "active" : ""} ${className}`} title={label} aria-label={label} aria-pressed={active} disabled={disabled} onClick={onClick}><AnnotationIcon name={icon}/></AmButton>;
}

function cssColor(next: unknown): string | null {
  if (!Array.isArray(next) || next.length < 3) return null;
  const [r, g, b, a = 1] = next as number[];
  return `rgba(${Math.round(Number(r))}, ${Math.round(Number(g))}, ${Math.round(Number(b))}, ${Number(a)})`;
}

function ColorControl({ label, value, iconVariant = "other", allowClear = false, onPreview, onCommit }: { label: string; value: string; iconVariant?: "stroke" | "fill" | "other"; allowClear?: boolean; onPreview: (value: string) => void; onCommit: () => void }) {
  const [open, setOpen] = useState(false);
  const transparent = () => { onPreview("rgba(0, 0, 0, 0)"); onCommit(); };
  const iconColor = /rgba\([^)]*,\s*0\s*\)$/i.test(value) ? DEFAULT_STYLE.color : value;
  return <AmTooltip title={label}>
    <Popover
      trigger="click"
      open={open}
      arrow={false}
      placement="bottom"
      classNames={{ root: "annotation-color-popover" }}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) onCommit();
      }}
      content={
        <div className="annotation-kibo-picker">
          <ColorPicker
            value={value}
            onChange={(next) => {
              const css = cssColor(next);
              if (css && css !== value) onPreview(css);
            }}
          >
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
          {allowClear && <AmButton className="am-btn annotation-color-clear" onClick={transparent}>Clear</AmButton>}
        </div>
      }
    >
      <button type="button" className="annotation-color" aria-label={label}>
        {iconVariant === "stroke" ? <Pencil style={{ color: iconColor }} aria-hidden="true" />
          : iconVariant === "fill" ? <PaintBucket style={{ color: iconColor }} aria-hidden="true" />
          : <span className="annotation-color-checker"><i style={{ background: value }}/></span>}
      </button>
    </Popover>
  </AmTooltip>;
}

function CompactSelect<T extends string | number>({ label, value, options, onChange, className = "" }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void; className?: string }) {
  return <Select<T>
    size="small"
    aria-label={label}
    value={value}
    options={options}
    onChange={onChange}
    popupMatchSelectWidth={false}
    className={`annotation-select ${className}`}
    classNames={{ popup: { root: "annotation-select-popup" } }}
  />;
}

function SliderControl({ label, value, max = 100, step = 1, suffix = "%", compact = false, onPreview, onCommit }: { label: string; value: number; max?: number; step?: number; suffix?: string; compact?: boolean; onPreview: (value: number) => void; onCommit: () => void }) {
  return <label className={`annotation-slider ${compact ? "is-compact" : ""}`} title={label}>
    {!compact && <span>{label}</span>}
    <Slider aria-label={label} min={0} max={max} step={step} value={value} tooltip={{ open: false }} onChange={onPreview} onChangeComplete={() => onCommit()}/>
    <output>{Math.round(value)}{suffix}</output>
  </label>;
}

export function AnnotationToolButtons({ controller }: { controller: AnnotationController }) {
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const shapeActive = state.tool != null && SHAPES.includes(state.tool);
  const { stage } = useChartHeader();
  const text = <IconButton icon="text" label="Place text" active={state.tool === "text"} onClick={() => controller.activate("text")}/>;
  const line = <IconButton icon="line" label="Draw line" active={state.tool === "line"} onClick={() => controller.activate("line")}/>;
  const shape = <IconButton icon="shapes" label="Draw shape" active={shapeActive} onClick={() => controller.activate(shapeActive ? null : "rectangle")}/>;
  const choice = (icon: AnnotationIconName, label: string, active: boolean, onClick: () => void) =>
    <AmButton className={`chart-drawing-item${active ? " active" : ""}`} aria-pressed={active} onClick={onClick}><AnnotationIcon name={icon}/><span>{label}</span></AmButton>;
  return <div className="annotation-tool-buttons" role="group" aria-label="Chart drawing tools">
    <ChartControlPart name="draw-text">{text}</ChartControlPart>
    <ChartControlPart name="draw-line">{line}</ChartControlPart>
    <ChartControlPart name="draw-shape">{shape}</ChartControlPart>
    <ChartControlPart name="draw-menu"><ChartControlPopover label="Drawing tools" active={shapeActive || state.tool === "line" || (stage >= 3 && state.tool === "text")}
      content={<>{choice("line", "Line", state.tool === "line", () => controller.activate("line"))}
        {choice("shapes", "Shapes", shapeActive, () => controller.activate(shapeActive ? null : "rectangle"))}
        {stage >= 3 && choice("text", "Text", state.tool === "text", () => controller.activate("text"))}</>}>
      <AnnotationIcon name="shapes"/><svg width="7" height="7" viewBox="0 0 12 12" aria-hidden="true"><path d="m2 4 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5"/></svg>
    </ChartControlPopover></ChartControlPart>
  </div>;
}

export function AnnotationToolbar({ controller }: { controller: AnnotationController }) {
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const selected = selectedDrawing(state), object = state.editor?.drawing ?? selected;
  const kind = state.tool ?? object?.kind;
  const style = object?.style ?? state.defaults;
  const [advanced, setAdvanced] = useState(false);
  useEffect(() => () => controller.completePreview(), [controller]);
  if (!kind) return null;

  const update = (patch: Partial<DrawingStyle>) => controller.style(patch);
  const preview = (patch: Partial<DrawingStyle>) => controller.previewStyle(patch);
  const finishPreview = () => controller.completePreview();
  const isText = kind === "text";
  const isSpotlight = kind === "spotlight";
  const filled = kind === "rectangle" || kind === "ellipse" || isText;
  const lineLike = kind === "line" || kind === "curve" || kind === "horizontal";
  const hasFillOpacity = filled || isSpotlight;
  const opacity = isSpotlight ? state.document.spotlight.opacity * 100 : style.fillOpacity * 100;
  const previewOpacity = (value: number) => isSpotlight ? controller.previewSpotlight({ opacity: value / 100 }) : preview({ fillOpacity: value / 100 });
  const opacityLabel = isSpotlight ? "Darkness" : isText ? "Background opacity" : "Fill opacity";
  const shapeOptions = SHAPES.map(value => ({ value, label: PRIMITIVES[value].label }));
  const dashOptions: { value: DrawingStyle["dash"]; label: string }[] = [{ value: "solid", label: "Solid" }, { value: "dashed", label: "Dashed" }, { value: "dotted", label: "Dotted" }];
  const arrowOptions: { value: DrawingStyle["arrows"]; label: string }[] = [{ value: "none", label: "No arrows" }, { value: "end", label: "End" }, { value: "start", label: "Start" }, { value: "both", label: "Both" }];
  const alignOptions: { value: DrawingStyle["align"]; label: string }[] = [{ value: "left", label: "Left" }, { value: "center", label: "Center" }, { value: "right", label: "Right" }];
  const primaryColor = isText ? style.textColor : style.color;

  const advancedControls = <div className="annotation-properties">
    {hasFillOpacity && <SliderControl label={opacityLabel} value={opacity} max={isSpotlight ? 95 : 100} onPreview={previewOpacity} onCommit={finishPreview}/>}
    <div className="annotation-property"><span>Line style</span><CompactSelect label="Line style" value={style.dash} options={dashOptions} onChange={dash => update({ dash })}/></div>
    {lineLike && kind !== "horizontal" && <div className="annotation-property"><span>Arrowheads</span><CompactSelect label="Arrowheads" value={style.arrows} options={arrowOptions} onChange={arrows => update({ arrows })}/></div>}
    {isText && <>
      <div className="annotation-property"><span>Border</span><ColorControl label="Text border color" value={style.color} onPreview={color => preview({ color })} onCommit={finishPreview}/></div>
      <div className="annotation-property"><span>Border width</span><CompactSelect label="Text border width" value={style.width} options={WIDTHS} onChange={width => update({ width })}/></div>
      <div className="annotation-property"><span>Background</span><ColorControl label="Text background color" iconVariant="fill" value={style.fill} allowClear onPreview={fill => preview({ fill })} onCommit={finishPreview}/></div>
      <div className="annotation-property"><span>Alignment</span><CompactSelect label="Text alignment" value={style.align} options={alignOptions} onChange={align => update({ align })}/></div>
      <SliderControl label="Padding" value={style.padding} max={32} suffix="px" onPreview={padding => preview({ padding })} onCommit={finishPreview}/>
      <SliderControl label="Corner radius" value={style.radius} max={32} suffix="px" onPreview={radius => preview({ radius })} onCommit={finishPreview}/>
    </>}
    {isSpotlight && <div className="annotation-property"><span>Outside color</span><ColorControl label="Spotlight outside color" value={state.document.spotlight.color} onPreview={color => controller.previewSpotlight({ color })} onCommit={finishPreview}/></div>}
  </div>;

  return <div className="annotation-toolbar-slot">
    <div className="annotation-toolbar" role="toolbar" aria-label="Drawing properties">
      <div className="annotation-toolbar-mode" key={kind}>
        {SHAPES.includes(kind) && state.tool
          ? <CompactSelect label="Shape type" value={kind} options={shapeOptions} onChange={next => controller.activate(next)} className="annotation-kind"/>
          : <span className="annotation-mode-label"><AnnotationIcon name={kind}/><span>{PRIMITIVES[kind].label}</span></span>}
        <fieldset disabled={object?.locked} className={`annotation-common-controls ${object?.locked ? "is-locked" : ""}`}>
          <ColorControl label={isText ? "Text color" : isSpotlight ? "Spotlight border color" : "Stroke color"} iconVariant="stroke" value={primaryColor} onPreview={color => preview(isText ? { textColor: color } : { color })} onCommit={finishPreview}/>
          {filled && !isText && <span className="annotation-secondary"><ColorControl label="Fill color" iconVariant="fill" value={style.fill} allowClear onPreview={fill => preview({ fill })} onCommit={finishPreview}/></span>}
          {isSpotlight && <span className="annotation-secondary"><ColorControl label="Spotlight outside color" value={state.document.spotlight.color} onPreview={color => controller.previewSpotlight({ color })} onCommit={finishPreview}/></span>}
          <CompactSelect label={isText ? "Text size" : "Stroke width"} value={isText ? style.fontSize : style.width} options={isText ? FONT_SIZES : WIDTHS} onChange={value => update(isText ? { fontSize: value } : { width: value })}/>
          {isText && <IconButton icon="bold" label="Bold text" active={style.bold} onClick={() => update({ bold: !style.bold })}/>} 
          {(kind === "line" || kind === "curve") && <span className="annotation-secondary"><CompactSelect label="Line style" value={style.dash} options={dashOptions} onChange={dash => update({ dash })}/></span>}
          {hasFillOpacity && <span className="annotation-secondary annotation-opacity-inline"><SliderControl compact label={opacityLabel} value={opacity} max={isSpotlight ? 95 : 100} onPreview={previewOpacity} onCommit={finishPreview}/></span>}
        </fieldset>
        <Popover trigger="click" open={advanced} onOpenChange={open => { if (!open) finishPreview(); setAdvanced(open); }} placement="bottom" classNames={{ root: "annotation-popover" }} content={advancedControls}>
          <AmButton className={`am-icon-btn annotation-button ${advanced ? "active" : ""}`} aria-label="More drawing properties" title="More drawing properties" aria-expanded={advanced}><AnnotationIcon name="more"/></AmButton>
        </Popover>
        <span className="am-vr"/>
        {state.editor ? <IconButton icon="check" label="Save text (Ctrl Enter)" onClick={() => controller.finishText()}/> : selected && <>
          {isText && <IconButton icon="edit" label="Edit text (Enter)" disabled={selected.locked} onClick={() => controller.editText(selected)}/>} 
          <span className="annotation-secondary"><IconButton icon="copy" label="Duplicate drawing (Ctrl D)" onClick={() => controller.duplicate()}/></span>
          <IconButton icon={selected.locked ? "lock" : "unlock"} label={selected.locked ? "Unlock drawing" : "Lock drawing"} active={selected.locked} onClick={() => controller.toggleLock()}/>
          <IconButton icon="trash" label="Delete drawing" disabled={selected.locked} onClick={() => controller.remove()}/>
        </>}
        <span className="annotation-secondary"><IconButton icon="undo" label="Undo drawing edit (Ctrl Z)" disabled={!state.canUndo} onClick={() => controller.undo()}/><IconButton icon="redo" label="Redo drawing edit (Ctrl Shift Z)" disabled={!state.canRedo} onClick={() => controller.redo()}/></span>
        {state.storageError && <AmTooltip title={state.storageError}><span className="annotation-storage-warning" role="status">!</span></AmTooltip>}
        <IconButton icon="close" label="Dismiss drawing tool (Escape)" onClick={() => { controller.finishText(); controller.cancel(); }}/>
      </div>
    </div>
  </div>;
}

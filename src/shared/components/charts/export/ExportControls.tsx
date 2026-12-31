import type { ComponentProps, ReactNode } from "react";
import { AmButton, AmModal, AmTooltip } from "../../ui";

/** Touch screens have no hover, so a tooltip opened by the tap would stay stuck over the dialog. */
const canHover = () => typeof window === "undefined" || !window.matchMedia || window.matchMedia("(hover: hover)").matches;

/** One export glyph and treatment; the page still owns the button's geometry. */
export function ExportButton({ className = "", children, iconSize = 14, title, ...props }:
  ComponentProps<typeof AmButton> & { iconSize?: number }) {
  return <AmButton {...props} title={canHover() ? title : undefined} className={`${className} export-trigger`}>
    {children ?? <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <path d="m7 10 5 5 5-5M12 15V3" />
    </svg>}
  </AmButton>;
}

/** Shared chrome for all PNG exports: the preview, any options beside or under it, then the file and its actions. */
export function ExportDialog({ filename, meta, wide = false, bodyClassName = "", children, options, error, saving = false, onSave, onClose }: {
  filename: string; meta?: string; wide?: boolean; bodyClassName?: string; children: ReactNode; options?: ReactNode;
  error?: string | null; saving?: boolean; onSave: () => void | Promise<void>; onClose: () => void;
}) {
  return <AmModal onCancel={onClose} classNames={{ mask: "am-modal-mask" }} aria-label={`Preview ${filename}`}>
    <div className={`am-modal image-export-preview${wide ? " chart-export-preview" : ""}`}>
      <div className="export-dialog-main">
        <div className={`am-modal-body image-export-preview-body ${bodyClassName}`}>{children}</div>
        {error && <div className="calendar-export-status" role="alert">{error}</div>}
        {options}
      </div>
      <div className="am-modal-foot export-dialog-foot">
        <div className="export-file-info" title={filename}>
          <span className="export-file-format">PNG</span><span className="export-file-name">{filename}</span>
          {meta && <span className="export-file-meta">{meta}</span>}
        </div>
        <AmButton className="am-btn" onClick={onClose}>Cancel</AmButton>
        <AmButton className="am-btn am-btn-primary" disabled={saving} aria-busy={saving} onClick={onSave}>
          {saving ? "Saving…" : "Save"}
        </AmButton>
      </div>
    </div>
  </AmModal>;
}

export function ExportTitleField({ value, placeholder, onChange }: { value: string; placeholder: string; onChange: (value: string) => void }) {
  return <label className="am-field chart-export-title">
    <span className="am-field-label">Title</span>
    <input className="chart-export-input" type="text" value={value} placeholder={placeholder} maxLength={60} spellCheck={false}
      onChange={event => onChange(event.target.value)} />
  </label>;
}

export function ExportVisibility<K extends string>({ choices, values, onToggle }: {
  choices: readonly { key: K; label: string; hint: string }[];
  values: Record<K, boolean>; onToggle: (key: K) => void;
}) {
  return <div className="am-field chart-export-visibility">
    <span className="am-field-label">Show</span>
    <div className="chart-overlay-btns">
      {choices.map(({ key, label, hint }) => <AmTooltip key={key} title={hint}>
        <AmButton className={`am-toggle chart-overlay-btn ${values[key] ? "active" : ""}`}
          aria-pressed={values[key]} onClick={() => onToggle(key)}>{label}</AmButton>
      </AmTooltip>)}
    </div>
  </div>;
}

/** A grouped list with one switch per item: each row is plainly on or off. */
export function ExportSwitches<K extends string>({ groups, values, onToggle }: {
  groups: readonly (readonly { key: K; label: string }[])[];
  values: Record<K, boolean>; onToggle: (key: K) => void;
}) {
  return <>
    {groups.map((group, index) => <div key={index} className="export-group">
      {group.map(({ key, label }) => <button key={key} type="button" role="switch" aria-checked={values[key]}
        className="export-row export-switch-row" onClick={() => onToggle(key)}>
        <span className="export-row-label">{label}</span>
        <span className="export-switch" aria-hidden="true"><i /></span>
      </button>)}
    </div>)}
  </>;
}

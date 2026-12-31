import { useEffect, useRef } from "react";
import { Input } from "antd";
import type { TextAreaRef } from "antd/es/input/TextArea";
import { AmButton } from "../../../../components/ui";
import type { AnnotationController } from "../tools/controller";
import type { CoordinateFrame, TextEdit } from "../geometry/types";

export function TextEditor({ controller, edit, frame, returnFocus }: { controller: AnnotationController; edit: TextEdit; frame: CoordinateFrame; returnFocus: () => void }) {
  const input = useRef<TextAreaRef>(null);
  useEffect(() => { input.current?.focus(); input.current?.resizableTextArea?.textArea.select(); }, [edit.drawing.id]);
  const point = frame.project(edit.drawing.points[0]), s = edit.drawing.style;
  const width = Math.min(320, frame.plot.width);
  const x = Math.max(frame.plot.x, Math.min(frame.plot.x + frame.plot.width - width, point.x));
  const y = Math.max(frame.plot.y, Math.min(frame.plot.y + frame.plot.height - 128, point.y));
  const finish = (cancel = false) => { controller.finishText(cancel); returnFocus(); };
  return <div className="annotation-text-editor" data-annotation-editor style={{ left: x, top: y, width }} role="group" aria-label="Edit chart text">
    <Input.TextArea ref={input} className="annotation-text-input" value={edit.drawing.text} aria-label="Annotation text" placeholder="Write a chart note…" maxLength={4000} spellCheck style={{ fontSize: s.fontSize, fontWeight: s.bold ? 600 : 400, color: s.textColor, textAlign: s.align }} onChange={e => controller.text(e.target.value)} onKeyDown={e => {
      e.stopPropagation();
      if (e.nativeEvent.isComposing) return;
      if (e.key === "Escape") { e.preventDefault(); finish(true); }
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); finish(); }
    }}/>
    <div className="annotation-text-footer"><AmButton onClick={() => finish(true)}>Cancel</AmButton><AmButton onClick={() => finish()}>Done</AmButton></div>
  </div>;
}

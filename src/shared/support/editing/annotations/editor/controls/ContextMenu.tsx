import { Dropdown } from "antd";
import type { MenuProps } from "antd";
import { createPortal } from "react-dom";
import type { AnnotationController } from "../../tools/controller";
import { AnnotationIcon } from "./Icons";
import { selectedDrawing, type Pixel } from "../../geometry/types";

const shortcut = (value: string) => <span className="annotation-menu-shortcut">{value}</span>;

/** Ant Design owns dismissal, focus and collision-aware placement; the tiny
 * fixed anchor only tells it where the SVG context-menu event occurred. */
export function AnnotationContextMenu({ controller, point, close }: { controller: AnnotationController; point: Pixel; close: () => void }) {
  const object = selectedDrawing(controller.getSnapshot());
  if (!object) return null;
  const items: MenuProps["items"] = [
    ...(object.kind === "text" ? [{ key: "edit", icon: <AnnotationIcon name="edit"/>, label: <>Edit {shortcut("Enter")}</>, disabled: object.locked }] : []),
    { key: "duplicate", icon: <AnnotationIcon name="copy"/>, label: <>Duplicate {shortcut("Ctrl D")}</> },
    { key: "lock", icon: <AnnotationIcon name={object.locked ? "unlock" : "lock"}/>, label: object.locked ? "Unlock" : "Lock" },
    { type: "divider" },
    { key: "forward", icon: <AnnotationIcon name="front"/>, label: "Bring forward", disabled: object.locked },
    { key: "backward", icon: <AnnotationIcon name="back"/>, label: "Send backward", disabled: object.locked },
    { type: "divider" },
    { key: "delete", icon: <AnnotationIcon name="trash"/>, label: <>Delete {shortcut("Del")}</>, danger: true, disabled: object.locked },
  ];
  const act: MenuProps["onClick"] = ({ key }) => {
    if (key === "edit") controller.editText(object);
    else if (key === "duplicate") controller.duplicate();
    else if (key === "lock") controller.toggleLock();
    else if (key === "forward" || key === "backward") controller.reorder(key);
    else if (key === "delete") controller.remove();
    close();
  };
  return createPortal(
    <Dropdown
      open
      autoFocus
      trigger={[]}
      placement="bottomLeft"
      destroyOnHidden
      classNames={{ root: "annotation-context-dropdown" }}
      menu={{ items, onClick: act, selectable: false }}
      onOpenChange={open => { if (!open) close(); }}
    >
      <span className="annotation-context-anchor" style={{ left: point.x, top: point.y }} aria-hidden="true"/>
    </Dropdown>,
    document.body,
  );
}

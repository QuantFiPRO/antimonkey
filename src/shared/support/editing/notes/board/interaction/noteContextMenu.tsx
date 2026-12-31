import type { MenuProps } from "antd";
import type { ContentIdea } from "../../../../model/types";
import { CopyIcon, PinIcon } from "../../../../../components/views/editorial/operators/content/shell/ContentShared";
import { SPAN_PRESETS, parseSpan, spansEqual, type CardSpan } from "../../../../../utils/features/editorial/content/text/contentSpans";
import { imageOnlyNoteSource } from "../../media/noteImage";

export interface NoteMenuActions {
  close: () => void;
  copyImage: (source: string) => void;
  togglePin: (id: string) => void;
  setSpan: (id: string, span: CardSpan) => unknown;
}

export function noteContextMenu(idea: ContentIdea, actions: NoteMenuActions): MenuProps {
  const image = imageOnlyNoteSource(idea);
  const currentSpan = parseSpan(idea.size);
  return {
    items: [
      ...(image ? [{
        key: "copy-image",
        className: "content-card-menu-item",
        label: <><CopyIcon size={14} />Copy image</>,
      }] : []),
      {
        key: "pin",
        className: "content-card-menu-item",
        label: <><PinIcon size={14} filled={Boolean(idea.pinned)} />{idea.pinned ? "Unpin note" : "Pin to top"}</>,
      },
      { key: "shape-label", className: "content-card-menu-label", disabled: true, label: "Note shape" },
      ...SPAN_PRESETS.map((preset) => {
        const selected = spansEqual(currentSpan, preset.span);
        return {
          key: `span:${preset.label}`,
          className: `content-card-menu-item content-card-menu-size${selected ? " selected" : ""}`,
          role: "menuitemradio",
          "aria-checked": selected,
          label: <><span>{preset.label}</span><small>{preset.hint}</small></>,
        };
      }),
    ],
    onClick: ({ key }) => {
      actions.close();
      if (key === "copy-image" && image) actions.copyImage(image);
      else if (key === "pin") actions.togglePin(idea.id);
      else {
        const preset = SPAN_PRESETS.find((item) => `span:${item.label}` === key);
        if (preset) actions.setSpan(idea.id, preset.span);
      }
    },
  };
}

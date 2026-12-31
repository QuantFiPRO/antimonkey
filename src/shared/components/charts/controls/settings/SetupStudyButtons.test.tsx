import { describe, expect, it, vi } from "vitest";
import { Children, type ReactElement } from "react";
import { SetupStudyButtons } from "./SetupStudyButtons";

describe("setup study controls", () => {
  it("uses the existing compact toggle with its selected state", () => {
    const toggle = vi.fn(), element = SetupStudyButtons({ selected: new Set(["sniper"]), toggle });
    const tooltips = Children.toArray(element.props.children) as ReactElement<{ children: ReactElement<{
      "aria-pressed": boolean; children: string; onClick: () => void;
    }> }>[];
    const buttons = tooltips.map(tooltip => tooltip.props.children.props);
    expect(buttons.map(button => [button.children, button["aria-pressed"]])).toEqual([["SNIP", true]]);
    buttons.forEach(button => button.onClick());
    expect(toggle.mock.calls).toEqual([["sniper"]]);
  });
});

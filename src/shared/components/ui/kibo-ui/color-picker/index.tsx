import Color from "color";
import { type HTMLAttributes, useEffect, useState } from "react";
import { ColorPickerContext } from "./context";
import { cn } from "@/shared/support/lib/utils";
import "@/shared/styles/primitives/shadcn.css";

"use client";

function parsePickerColor(input: ColorPickerProps["value"] | undefined, fallback: string) {
  try {
    if (input == null || input === "") return Color(fallback);
    return Color(input);
  } catch {
    return Color(fallback);
  }
}

export type ColorPickerProps = HTMLAttributes<HTMLDivElement> & {
  value?: Parameters<typeof Color>[0];
  defaultValue?: Parameters<typeof Color>[0];
  onChange?: (value: Parameters<typeof Color.rgb>[0]) => void;
};

export const ColorPicker = ({
  value,
  defaultValue = "#000000",
  onChange,
  className,
  ...props
}: ColorPickerProps) => {
  const fallback = typeof defaultValue === "string" ? defaultValue : "#000000";
  const selectedColor = parsePickerColor(value, fallback);
  const [h0, s0, l0] = selectedColor.hsl().array();

  const [hue, setHue] = useState(Number.isFinite(h0) ? h0 : 0);
  const [saturation, setSaturation] = useState(Number.isFinite(s0) ? s0 : 0);
  const [lightness, setLightness] = useState(Number.isFinite(l0) ? l0 : 0);
  const [alpha, setAlpha] = useState(selectedColor.alpha() * 100);
  const [mode, setMode] = useState("hex");

  // Controlled value arrives as hex, rgb(), or an rgba tuple. Read HSL from it;
  // copying the raw RGB channels into hue/saturation made the thumb jump.
  useEffect(() => {
    if (value == null || value === "") return;
    const color = parsePickerColor(value, fallback);
    const [h, s, l] = color.hsl().array();
    setHue(Number.isFinite(h) ? h : 0);
    setSaturation(Number.isFinite(s) ? s : 0);
    setLightness(Number.isFinite(l) ? l : 0);
    setAlpha(color.alpha() * 100);
  }, [value, fallback]);

  // Notify parent of changes
  useEffect(() => {
    if (onChange) {
      const color = Color.hsl(hue, saturation, lightness).alpha(alpha / 100);
      const rgba = color.rgb().array();

      onChange([rgba[0], rgba[1], rgba[2], alpha / 100]);
    }
  }, [hue, saturation, lightness, alpha, onChange]);

  return (
    <ColorPickerContext.Provider
      value={{
        hue,
        saturation,
        lightness,
        alpha,
        mode,
        setHue,
        setSaturation,
        setLightness,
        setAlpha,
        setMode,
      }}
    >
      <div
        className={cn("kibo-color-picker dark flex size-full flex-col gap-4", className)}
        {...props}
      />
    </ColorPickerContext.Provider>
  );
};

export type ColorPickerSelectionProps = HTMLAttributes<HTMLDivElement>;

export { ColorPickerSelection, ColorPickerHue, ColorPickerAlpha, ColorPickerEyeDropper } from "./selection";

export { ColorPickerOutput, ColorPickerFormat } from "./format";

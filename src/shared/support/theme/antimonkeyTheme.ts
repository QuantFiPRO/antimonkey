import type { ThemeConfig } from "antd";
import { theme as antdTheme } from "antd";
import { AM } from "./tokens/themePalette";
import { controlTokens } from "./tokens/themeControlTokens";
import { displayTokens } from "./tokens/themeDisplayTokens";

export const antimonkeyTheme: ThemeConfig = {
  // The dark algorithm gets the derived greys close; the tokens below pin the
  // ones the app actually shows.
  algorithm: antdTheme.darkAlgorithm,
  token: {
    colorPrimary: AM.accentRed,
    colorInfo: AM.accentRed,
    colorSuccess: AM.accentGreen,
    colorError: AM.accentRed,
    colorWarning: AM.accentAmber,
    colorLink: AM.accentRed,

    colorBgBase: AM.bgPrimary,
    colorTextBase: AM.textPrimary,

    // Surfaces. Containers, popups and tooltips all sit on the same near-black
    // panel colour the app uses, not antd's lifted greys.
    colorBgContainer: AM.bgContainer,
    colorBgElevated: AM.surfaceRaised,
    colorBgSpotlight: AM.surfaceRaised,
    colorBgLayout: AM.bgPrimary,
    colorBgMask: "rgba(0, 0, 0, 0.65)",

    colorBorder: AM.borderColor,
    colorBorderSecondary: AM.borderSubtle,
    colorSplit: AM.borderColor,

    colorText: AM.textPrimary,
    colorTextSecondary: AM.textSecondary,
    colorTextTertiary: AM.textTertiary,
    colorTextQuaternary: AM.textMuted,
    colorTextDescription: AM.textMuted,
    colorTextPlaceholder: AM.textMuted,
    colorTextDisabled: AM.textMuted,
    colorIcon: AM.textMuted,
    colorIconHover: AM.textPrimary,

    // Hover/selected washes, so menus and options never flash antd blue — and
    // never red either, which reads as a bearish tint in this app.
    controlItemBgHover: AM.hoverWash,
    controlItemBgActive: AM.selectedWash,
    controlItemBgActiveHover: AM.selectedWashHover,

    // Geometry. The app is dense and square: no corner anywhere is rounded
    // (src/shared/support/theme/contracts/squareContract.test.ts holds that line), 10-13px type and
    // 28px form controls (base.css `--ctl-h-lg`); toolbar controls are 24px
    // (`--ctl-h`). Every component below derives its radius from these.
    borderRadius: 0,
    borderRadiusLG: 0,
    borderRadiusSM: 0,
    borderRadiusXS: 0,
    borderRadiusOuter: 0,
    controlHeight: 28,
    controlHeightSM: 24,
    controlHeightLG: 36,
    controlHeightXS: 18,

    fontFamily: AM.fontFamily,
    fontSize: 12,
    fontSizeSM: 11,
    fontSizeLG: 13,
    fontSizeXL: 15,
    fontSizeHeading1: 20,
    fontSizeHeading2: 18,
    fontSizeHeading3: 15,
    fontSizeHeading4: 13,
    fontSizeHeading5: 12,
    lineHeight: 1.5,

    // antd's focus glow is zeroed out: a focused field shows a red border, and
    // keyboard focus on a control gets base.css's one-hairline `:focus-visible`
    // ring instead.
    controlOutlineWidth: 0,
    controlOutline: "transparent",
    controlTmpOutline: "transparent",
    lineWidth: 1,

    // Shadows lifted from the app's existing menus and modals.
    boxShadow: "0 6px 18px rgba(0, 0, 0, 0.55)",
    boxShadowSecondary: "0 12px 32px rgba(0, 0, 0, 0.62)",
    boxShadowTertiary: "0 2px 8px rgba(0, 0, 0, 0.4)",

    wireframe: false,
    // The hand-rolled menus, popovers and modals this replaces appeared and
    // disappeared instantly; antd's slide/zoom transitions would be a new
    // behaviour, not a preserved one.
    motion: false,
  },
  components: {
    ...controlTokens,
    ...displayTokens,
  },
};

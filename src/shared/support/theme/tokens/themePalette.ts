import { MARKET_DOWN,MARKET_UP } from "../market/marketColors";

/**
 * Antimonkey's Ant Design theme.
 *
 * The app's own stylesheets stay the source of truth for geometry and colour;
 * every value here is lifted from `src/shared/styles/shell/base.css` or from the rule that
 * already styled the hand-rolled control it replaces, so Ant Design's defaults
 * never surface. ConfigProvider is mounted inside `StyleProvider layer`, which
 * puts antd's rules in `@layer antd` — any unlayered app CSS still wins, so
 * these tokens only decide what the app was not already styling.
 */

/** Mirrors the custom properties declared on `:root` in base.css. */
export const AM = {
  bgPrimary: "#000000",
  bgSecondary: "#0a0a0a",
  bgSidebar: "#0d0d0d",
  bgContainer: "#111111",
  bgContainerHover: "#161616",
  bgInput: "#0a0a0a",
  accentRed: MARKET_DOWN,
  accentRedHover: "#a00000",
  accentGreen: MARKET_UP,
  accentAmber: "#eab308",
  accentBlue: "#38bdf8",
  textPrimary: "#e8e8e8",
  textSecondary: "#C7C7C7",
  textTertiary: "#9a9a9a",
  textMuted: "#767676",
  textFaint: "#4a4a4a",
  borderColor: "#1e1e1e",
  borderSubtle: "#161616",
  /** Hairline for anything floating above the page (base.css `--line-strong`). */
  lineStrong: "rgba(255, 255, 255, 0.14)",
  /** Menus, popovers, tooltips and modals (base.css `--surface-raised`). */
  surfaceRaised: "#0f0f0f",
  fontFamily: "'Segoe UI', system-ui, -apple-system, sans-serif",
  /** Hover wash used by nearly every hand-rolled control in the app. */
  hoverWash: "rgba(255, 255, 255, 0.04)",
  /**
   * The wash behind a selected option, row or segment. Neutral on purpose:
   * red and green washes mean something about the data in this app, so a
   * selection must never borrow them.
   */
  selectedWash: "rgba(255, 255, 255, 0.075)",
  selectedWashHover: "rgba(255, 255, 255, 0.1)",
  /** The red wash kept for a control that is switched on (base.css `--wash-accent`). */
  activeWash: "rgba(200, 0, 0, 0.14)",
} as const;

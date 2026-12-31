import type { ReactNode } from "react";
import { ConfigProvider } from "antd";
import { StyleProvider } from "@ant-design/cssinjs";
import { antimonkeyTheme } from "./antimonkeyTheme";
import "../../styles/primitives/antd/antd-bridge.css";

/**
 * The single Ant Design root for the app.
 *
 * `StyleProvider layer` emits every antd rule inside `@layer antd`. Unlayered
 * CSS always beats layered CSS regardless of selector specificity, so all of
 * Antimonkey's existing stylesheets keep winning over antd's defaults without
 * `!important` or specificity games — that is what holds the layout still
 * while the primitives underneath change.
 */
export function AntimonkeyConfigProvider({ children }: { children: ReactNode }) {
  const nonce = typeof document === "undefined" ? undefined : document.querySelector<HTMLStyleElement>("style[nonce]")?.nonce;
  return (
    <StyleProvider layer>
      <ConfigProvider
        csp={nonce ? { nonce } : undefined}
        theme={antimonkeyTheme}
        // The app is a single fixed-size desktop window; scrolling popups with
        // the surface they are anchored to is the behaviour every hand-rolled
        // menu here already had.
        getPopupContainer={() => document.body}
        wave={{ disabled: true }}
      >
        {children}
      </ConfigProvider>
    </StyleProvider>
  );
}

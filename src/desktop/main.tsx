import React from "react";
import ReactDOM from "react-dom/client";
// Imported first so its `@layer reset, antd;` statement is the one that fixes
// the cascade order before antd injects any rules.
import "../shared/styles/shell/base.css";
import { loadBundledChartSeed } from "./dashboard/market/chartSeed";
import { loadDesktopIntegrations } from "./api/integrations";

// The integrations (.env) decide each page's data source, so they are read
// before the app chunk evaluates.
const DesktopApp = React.lazy(() => Promise.all([
  loadDesktopIntegrations().then(() => import("./shell/app/DesktopApp")), loadBundledChartSeed(),
]).then(([{ default: App }, chartSeed]) => ({ default: () => <App chartSeed={chartSeed} /> })));

function preventFileDropNavigation(event: DragEvent) {
  if (Array.from(event.dataTransfer?.types ?? []).includes("Files")) {
    event.preventDefault();
  }
}

// Tauri's native drag/drop handling is disabled so the Content modals can use
// HTML drag events. Keep file drops elsewhere from navigating the webview.
window.addEventListener("dragover", preventFileDropNavigation);
window.addEventListener("drop", preventFileDropNavigation);

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <React.Suspense fallback={null}>
      <DesktopApp />
    </React.Suspense>
  </React.StrictMode>,
);

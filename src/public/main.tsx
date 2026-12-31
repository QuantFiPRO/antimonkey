import React from "react";
import ReactDOM from "react-dom/client";
import "../shared/styles/shell/base.css";
import "../shared/styles/primitives/primitives.css";
import "../shared/styles/market/dashboard/dashboard.css";
import "../shared/styles/shell/utilities.css";
import "../shared/styles/shell/motion/animations.css";
import "../shared/styles/pages/calendar/calendar.css";
import "../shared/styles/pages/calendar/dialogs/calendar-dialogs.css";
import "../shared/styles/pages/editorial/research/transcripts/transcripts.css";
import "../shared/styles/pages/editorial/directory/projects.css";
import "../shared/styles/pages/atlas/atlas.css";
import "../shared/styles/pages/editorial/research/timeline/timeline.css";
import "../shared/styles/pages/editorial/content/content.css";
import { StartupIntro } from "../shared/components/shell/loading/StartupIntro";
import { claimStartupIntroView } from "../shared/components/shell/loading/startupIntroViews";

const PublicApp = React.lazy(() => import("./shell/PublicApp").then(module => ({ default: module.PublicApp })));

// The welcome plays for a visitor's first five loads only; after that the site opens on the app.
const app = <React.Suspense fallback={null}><PublicApp /></React.Suspense>;

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    {claimStartupIntroView() ? <StartupIntro>{app}</StartupIntro> : app}
  </React.StrictMode>,
);

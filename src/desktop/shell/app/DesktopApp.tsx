// Keep the desktop providers in the lazy app chunk so the startup intro can
// render before the full application initializes.
import App from "./App";
import { PageDataProvider } from "../../../shared/support/pageData/PageDataContext";
import { createDesktopPageData } from "../desktopPageData";
import { AntimonkeyConfigProvider } from "../../../shared/support/theme/AntimonkeyConfigProvider";
import type { ChartSnapshot } from "../../../shared/utils/chart/series/chartSeries";

// main.tsx reads the integrations before this chunk loads, so this is decided once.
const desktopPageData = createDesktopPageData();

export default function DesktopApp({ chartSeed }: { chartSeed: ChartSnapshot }) {
  return (
    <AntimonkeyConfigProvider>
      <PageDataProvider value={desktopPageData}>
        <App chartSeed={chartSeed} />
      </PageDataProvider>
    </AntimonkeyConfigProvider>
  );
}

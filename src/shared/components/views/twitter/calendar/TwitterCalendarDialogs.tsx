import type { DailyPrice } from "../../../../../desktop/api/markets/market/influxdb";
import type { TwitterPost,TwitterSnapshot,TwitterStatus } from "../../../../../desktop/api/twitter/twitter";
import { SPOTLIGHT_Z } from "../../calendar/grid/shared/calendarShared";
import { TwitterAnalyticsModal } from "../analytics/TwitterAnalyticsModal";
import { TwitterHoverCard,type HoverTarget } from "../posts/TwitterHoverCard";
import { AmButton,AmModal } from "../../../ui";
import type { DayStats } from "../../../../utils/features/twitter/calendar/twitterDayMetrics";

interface RenderTwitterCalendarDialogsOptions {
  spotlightImage: { src: string; alt: string; } | null;
  setSpotlightImage: React.Dispatch<React.SetStateAction<{ src: string; alt: string; } | null>>;
  analyticsOpen: boolean;
  status: TwitterStatus | null;
  account: "USAC_Bull" | "NYSE_UAMY";
  posts: TwitterPost[];
  dayMap: Map<string, DayStats>;
  snapshots: TwitterSnapshot[];
  prices: Map<string, DailyPrice>;
  todayKey: string;
  setAnalyticsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setStatus: React.Dispatch<React.SetStateAction<TwitterStatus | null>>;
  reload: () => Promise<void>;
  hover: HoverTarget | null;
  modalDay: number | null;
}

export function renderTwitterCalendarDialogs({
  spotlightImage, setSpotlightImage, analyticsOpen, status, account, posts, dayMap, snapshots, prices,
  todayKey, setAnalyticsOpen, setStatus, reload, hover, modalDay,
}: RenderTwitterCalendarDialogsOptions) {
  const spotlight = spotlightImage && (
    <AmModal
      zIndex={SPOTLIGHT_Z}
      onCancel={() => setSpotlightImage(null)}
      classNames={{ mask: "cal-spotlight-backdrop", wrapper: "cal-spotlight-wrap" }}
      aria-label={spotlightImage.alt || "Image"}
    >
      <AmButton className="cal-spotlight-close" onClick={() => setSpotlightImage(null)} aria-label="Close">
        ×
      </AmButton>
      <img className="cal-spotlight-img" src={spotlightImage.src} alt={spotlightImage.alt} />
    </AmModal>
  );

  const analytics = analyticsOpen && (
    <TwitterAnalyticsModal
      status={status}
      account={account}
      posts={posts}
      dayMap={dayMap}
      snapshots={snapshots}
      prices={prices}
      todayKey={todayKey}
      onClose={() => setAnalyticsOpen(false)}
      onStatus={setStatus}
      onReload={reload}
    />
  );

  const hoverCard = hover && !modalDay && !analyticsOpen && <TwitterHoverCard target={hover} />;

  return {
    spotlight, analytics, hoverCard,
  };
}

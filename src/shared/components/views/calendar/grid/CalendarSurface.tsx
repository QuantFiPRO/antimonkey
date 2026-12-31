import { Calendar } from "../Calendar";
import { CalendarModeSwitch } from "./mode/CalendarModeSwitch";
import { Twitter } from "../../twitter/Twitter";
import type { TwitterAccount } from "../../../../../desktop/api/twitter/twitter";
import type { CalendarMode } from "./mode/calendarMode";
import { desktopIntegrations } from "../../../../../desktop/api/integrations";

export function CalendarSurface({
  mode,
  onModeChange,
  twitterRefreshVersion = 0,
  onFetchNewPosts,
  fetchingNewPosts = false,
}: {
  mode: CalendarMode;
  onModeChange: (mode: CalendarMode) => void;
  twitterRefreshVersion?: number;
  onFetchNewPosts?: (account: TwitterAccount) => void;
  fetchingNewPosts?: boolean;
}) {
  // The X calendars read the local post store, which needs X keys or a
  // collector in .env. Without them the calendar is the events view alone.
  if (!desktopIntegrations().twitter) return <Calendar />;

  const modeSwitch = <CalendarModeSwitch mode={mode} onChange={onModeChange} />;

  if (mode === "events") {
    return <Calendar modeSwitch={modeSwitch} />;
  }

  return (
    <Twitter
      account={mode}
      modeSwitch={modeSwitch}
      refreshVersion={twitterRefreshVersion}
      onFetchNewPosts={onFetchNewPosts && (() => onFetchNewPosts(mode))}
      fetchingNewPosts={fetchingNewPosts}
    />
  );
}

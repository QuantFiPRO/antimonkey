import { AmButton, AmTooltip } from "../../../ui";
import { swatch } from "../dashboardChartSettings";
import { MARKET_UP } from "@/shared/support/theme/market/marketColors";
import { SNIPER_VERSION } from "../../../../utils/chart/indicators/setups/sniperV8";

const SNIP_TITLE = <>
  <strong>SNIP v{SNIPER_VERSION}</strong><br />
  @USAC_Bull's personal UAMY indicator, backtested over the past couple of years.
  Triangles mark scored setups; small marks show volume-confirmed breakouts and compression releases.
  Hover a mark for its evidence. Not financial advice.
</>;

export function SetupStudyButtons({ selected, toggle }: {
  selected: Set<string>; toggle: (id: string) => void;
}) {
  return <>
    <AmTooltip title={SNIP_TITLE}>
      <AmButton className={`am-toggle chart-overlay-btn ${selected.has("sniper") ? "active" : ""}`}
        style={swatch(MARKET_UP)} aria-pressed={selected.has("sniper")} onClick={() => toggle("sniper")}>SNIP</AmButton>
    </AmTooltip>
  </>;
}

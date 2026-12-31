import { useEffect, useState } from "react";
import { fetchEcosystem } from "../../api/pocketbase/pocketbase";
import { PageLoader } from "../../../shared/components/shell/loading/orb/LoadingOrb";
import { PageToolbar } from "../../../shared/components/shell/navigation/toolbar/PageToolbar";
import { usePageData } from "../../../shared/support/pageData/PageDataContext";
import type { TimelineRecord } from "../../../shared/support/model/types";
import { toOfftakeRow, type OfftakeRow, type ProjectRow } from "./tollboothLine";
import type { DailyClose } from "./tollboothMoves";
import { TollboothChokepoint } from "./TollboothChokepoint";
import { TollboothLineSection } from "./TollboothLineSection";
import { TollboothMovesSection } from "./TollboothMovesSection";
import { TollboothRadar } from "./TollboothRadar";
import "./tollbooth.css";
import "./tollbooth-charts.css";

interface Records { projects: ProjectRow[]; offtake: OfftakeRow[]; timeline: TimelineRecord[] }

const SECTIONS = [
  { id: "tb-line", label: "Line" },
  { id: "tb-chokepoint", label: "Chokepoint" },
  { id: "tb-radar", label: "Radar" },
  { id: "tb-moves", label: "Moves" },
] as const;

export function TollboothPage() {
  const data = usePageData();
  const [records, setRecords] = useState<Records | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [closes, setCloses] = useState<DailyClose[] | null>(null);
  const [closesFailed, setClosesFailed] = useState(false);
  const [section, setSection] = useState<string>(SECTIONS[0].id);

  useEffect(() => {
    let live = true;
    Promise.all([data.projects(), fetchEcosystem(), data.timeline()])
      .then(([projects, offtake, timeline]) => { if (live) setRecords({ projects, offtake: offtake.map(toOfftakeRow), timeline }); })
      .catch((error: unknown) => { if (live) setFailed(error instanceof Error ? error.message : "The UAMY research tables did not load."); });
    data.dailyPrices("UAMY")
      .then((prices) => { if (live) setCloses(prices.map((price) => ({ date: price.date, close: price.close }))); })
      .catch(() => { if (live) setClosesFailed(true); });
    return () => { live = false; };
  }, [data]);

  const jump = (id: string) => {
    setSection(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="tb-page am-edge-scroll">
      <PageToolbar className="tb-toolbar" label="Tollbooth sections">
        <div className="am-tabs" role="tablist" aria-label="Section">
          {SECTIONS.map((item) => (
            <button key={item.id} type="button" role="tab" className="am-tab" aria-selected={section === item.id} onClick={() => jump(item.id)}>{item.label}</button>
          ))}
        </div>
      </PageToolbar>
      {failed ? (
        <div className="tb-panel tb-empty" role="alert">{failed}</div>
      ) : !records ? (
        <PageLoader label="Loading Tollbooth" />
      ) : (
        <div className="tb-body">
          <TollboothLineSection projects={records.projects} offtake={records.offtake} />
          <TollboothChokepoint />
          <TollboothRadar offtake={records.offtake} />
          <TollboothMovesSection timeline={records.timeline} closes={closes} closesFailed={closesFailed} />
        </div>
      )}
    </div>
  );
}

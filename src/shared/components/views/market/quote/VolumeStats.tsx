import { LiveNumber } from "../../../shell/LiveNumber";

export function VolumeStats({ volume, avg5D, avg30D, avg90D, loading = false }: {
  volume: number | null | undefined;
  avg5D: number | null;
  avg30D: number | null;
  avg90D: number | null;
  loading?: boolean;
}) {
  return <div className="quote-volume-stats" aria-label="Volume statistics">
    {([["VOL", volume], ["AVG 5D", avg5D], ["AVG 30D", avg30D], ["AVG 90D", avg90D]] as const).map(([label, value]) => (
      <div className="am-kv" data-volume-stat={label === "VOL" ? "volume" : "average"} key={label}>
        <span className="am-kv-key">{label}</span>
        <span className="am-kv-value">{value == null && !loading ? "N/A" : <LiveNumber value={value} kind="volume" />}</span>
      </div>
    ))}
  </div>;
}

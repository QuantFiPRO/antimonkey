import { CONTRACT_CEILING } from "../../../../../data/deliveries/dlaDeliveries";
import { ACCEPTED, ORDERED, PIPELINE, money } from "../../../../../utils/deliveries/deliveryModel";

/**
 * The whole $245M contract to true scale: accepted, in the pipeline, ordered but not
 * shipped, and not yet ordered. The pipeline is too thin to hold a pill, so the
 * accepted pill is allowed to run over it. On a phone the bar is too narrow to hold
 * pills, so they sit in a row under it, each with its segment's swatch.
 */
export function DeliveryContractBar({ compact }: { compact: boolean }) {
  const pct = (value: number) => `${(value / CONTRACT_CEILING) * 100}%`;
  const parts = [
    { key: "accepted", from: 0, to: ACCEPTED },
    { key: "pipeline", from: ACCEPTED, to: ACCEPTED + PIPELINE },
    { key: "ordered", from: ACCEPTED + PIPELINE, to: ORDERED },
    { key: "open", from: ORDERED, to: CONTRACT_CEILING },
  ];
  const amounts = [
    { key: "accepted", value: ACCEPTED },
    { key: "ordered", value: ORDERED - ACCEPTED - PIPELINE },
    { key: "open", value: CONTRACT_CEILING - ORDERED },
  ];
  if (compact) {
    return (
      <div className="dlv-bar-compact">
        <div className="dlv-bar" role="img" aria-label={`${money(ACCEPTED)} accepted of ${money(CONTRACT_CEILING, 0)}`}>
          {parts.map(part => (
            <div key={part.key} className={`dlv-seg dlv-seg-${part.key}`} style={{ left: pct(part.from), width: `calc(${pct(part.to - part.from)} - 1px)` }} />
          ))}
        </div>
        <div className="dlv-bar-key">
          {amounts.map(amount => (
            <span key={amount.key} className={`quote-change-pill dlv-pill dlv-num-${amount.key}`}><i className={`dlv-seg-${amount.key}`} />{money(amount.value, 1)}</span>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="dlv-bar" role="img" aria-label={`${money(ACCEPTED)} accepted of ${money(CONTRACT_CEILING, 0)}`}>
      {parts.map(part => (
        <div key={part.key} className={`dlv-seg dlv-seg-${part.key}`} style={{ left: pct(part.from), width: `calc(${pct(part.to - part.from)} - 2px)` }} />
      ))}
      <span className="quote-change-pill dlv-pill dlv-num dlv-num-accepted" style={{ left: 6 }}>{money(ACCEPTED, 1)}</span>
      <span className="quote-change-pill dlv-pill dlv-num dlv-num-ordered" style={{ left: pct((ACCEPTED + PIPELINE + ORDERED) / 2) }}>
        {money(ORDERED - ACCEPTED - PIPELINE, 1)}
      </span>
      <span className="quote-change-pill dlv-pill dlv-num dlv-num-open" style={{ left: pct((ORDERED + CONTRACT_CEILING) / 2) }}>
        {money(CONTRACT_CEILING - ORDERED, 1)}
      </span>
    </div>
  );
}

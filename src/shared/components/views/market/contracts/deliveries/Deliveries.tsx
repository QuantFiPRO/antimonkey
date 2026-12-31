import { useState } from "react";
import "../../../../../styles/market/deliveries/deliveries.css";
import { useMediaQuery } from "../../../../../utils/ui/layout/useMediaQuery";
import { DeliveryContractBar } from "./DeliveryContractBar";
import { DeliveryLanes } from "./DeliveryLanes";
import { DeliveryOrders, DeliveryShipments } from "./DeliveryTables";

/**
 * DLA deliveries, sourced numbers only: when accepted dollars fill each delivery order at
 * the Jul–Oct pace, the whole contract to scale, the orders, and the shipments as the 8-K
 * reports them. Hovering an order lights its lane. Desktop only for now.
 */
export function Deliveries() {
  const [hot, setHot] = useState<string | null>(null);
  const compact = useMediaQuery("(max-width: 760px)");
  return (
    <div className={compact ? "dlv-page is-compact" : "dlv-page"}>
      <DeliveryLanes hotOrder={hot} compact={compact} />
      <DeliveryContractBar compact={compact} />
      <div className="dlv-tables">
        <DeliveryOrders hot={hot} onHot={setHot} />
        <DeliveryShipments />
      </div>
    </div>
  );
}

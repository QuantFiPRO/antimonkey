import { DELIVERY_ORDERS, SHIPMENT_GROUPS } from "../../../../../data/deliveries/dlaDeliveries";
import { ACCEPTED, ORDERED, PIPELINE, SHIPPED_POUNDS, money } from "../../../../../utils/deliveries/deliveryModel";
import { StatusPill } from "./DeliveryParts";

const pounds = (value: number) => value.toLocaleString("en-US");

/** Delivery orders as USAspending lists them. Hovering a row lights its lane. */
export function DeliveryOrders({ hot, onHot }: { hot: string | null; onHot: (id: string | null) => void }) {
  return (
    <table className="dlv-table">
      <thead>
        <tr>
          <th>Order</th>
          <th>Obligated</th>
          <th>Signed</th>
          <th>Ends</th>
        </tr>
      </thead>
      <tbody>
        {DELIVERY_ORDERS.map(order => (
          <tr key={order.id} className={hot === order.id ? "is-hot" : undefined} onMouseEnter={() => onHot(order.id)} onMouseLeave={() => onHot(null)}>
            <td>DO {order.id}<span className="dlv-meta">{order.piid}</span></td>
            <td className="dlv-strong">{money(order.obligated)}</td>
            <td>{order.signed}</td>
            <td>{order.ends}</td>
          </tr>
        ))}
        <tr className="dlv-total">
          <td>Total</td>
          <td className="dlv-strong">{money(ORDERED)}</td>
          <td />
          <td />
        </tr>
      </tbody>
    </table>
  );
}

/** Shipments grouped exactly as the Q3 8-K groups them. A phone drops the Paid column. */
export function DeliveryShipments() {
  return (
    <table className="dlv-table">
      <thead>
        <tr>
          <th>Shipments</th>
          <th>Pounds</th>
          <th>Value</th>
          <th>Accepted</th>
          <th className="dlv-col-paid">Paid</th>
        </tr>
      </thead>
      <tbody>
        {SHIPMENT_GROUPS.map(group => (
          <tr key={group.label}>
            <td>{group.label}</td>
            <td>{pounds(group.pounds)}</td>
            <td className="dlv-strong">{money(group.value)}</td>
            <td>
              {group.accepted ?? (
                <span className="dlv-chips">
                  {group.counts.sampled ? <StatusPill status="sampled" count={group.counts.sampled} /> : null}
                  {group.counts.waiting ? <StatusPill status="waiting" count={group.counts.waiting} /> : null}
                </span>
              )}
            </td>
            <td className="dlv-col-paid">{group.paid ?? <StatusPill status="pending" />}</td>
          </tr>
        ))}
        <tr className="dlv-total">
          <td>Total</td>
          <td>{pounds(SHIPPED_POUNDS)}</td>
          <td className="dlv-strong">{money(ACCEPTED + PIPELINE)}</td>
          <td />
          <td className="dlv-col-paid" />
        </tr>
      </tbody>
    </table>
  );
}

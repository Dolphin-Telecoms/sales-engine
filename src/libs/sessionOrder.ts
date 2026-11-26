import OddoAxios from "@/src/libs/Oddo";
import type { NextRequest } from "next/server";
import { getSessionPartner } from "@/src/libs/partnerSession";

export type OwnedOrder = {
  id: number;
  name: string;
  state: string;
  amount_total: number;
  currency: string;
  partner: { id: number; name: string; email: string | false; account_numbers: string | false };
};

/** The sales order with this id, if it belongs to the customer this browser created or verified. */
export async function getOwnedOrder(req: NextRequest, orderId: unknown): Promise<OwnedOrder | null> {
  const partnerId = await getSessionPartner(req);
  const id = Number(orderId);
  if (!partnerId || !Number.isInteger(id) || id <= 0) return null;

  const [order] = await OddoAxios.post("/json/2/sale.order/search_read", {
    domain: [["id", "=", id], ["partner_id", "=", partnerId]],
    fields: ["id", "name", "state", "amount_total", "currency_id"],
  }).then((r) => r.data);
  if (!order) return null;

  const [partner] = await OddoAxios.post("/json/2/res.partner/read", {
    ids: [partnerId],
    fields: ["id", "name", "email", "account_numbers"],
  }).then((r) => r.data);

  return {
    id: order.id,
    name: order.name,
    state: order.state,
    amount_total: order.amount_total,
    currency: Array.isArray(order.currency_id) ? order.currency_id[1] : "USD",
    partner,
  };
}

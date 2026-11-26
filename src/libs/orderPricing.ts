// Builds sales order lines on the server. Prices sent by the browser are ignored.
//
// - Normal products: only product_id and quantity are kept; Odoo prices the line from the product (its list price,
//   variant extras and pricelist), exactly as a salesperson creating the order would get.
// - The two open-priced products ("Voucher" and "Airtime" in Odoo) have no price of their own, so their lines are
//   rebuilt here from the real source: the voucher service's category price and NetOne's bundle list.
import OddoAxios from "@/src/libs/Oddo";
import VoucherAxios from "@/src/libs/Voucher";
import NetOneAxios from "@/src/libs/NetOne";

export class OrderInputError extends Error {}

type OdooLine = [0, 0, Record<string, unknown>];

const MAX_LINES = 20;
const MAX_QTY = 10;

async function openPricedProductIds(): Promise<{ voucher?: number; airtime?: number }> {
  const rows: { id: number; display_name: string }[] = await OddoAxios.post(
    "/json/2/product.product/search_read",
    { domain: [["display_name", "in", ["Voucher", "Airtime"]]], fields: ["id", "display_name"] },
  ).then((r) => r.data);
  return {
    voucher: rows.find((r) => r.display_name === "Voucher")?.id,
    airtime: rows.find((r) => r.display_name === "Airtime")?.id,
  };
}

function toInt(v: unknown): number | null {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * @param clientLines  order_line as the browser sends it: [[0, 0, { product_id, product_uom_qty, ... }], ...]
 * @param vouchers     voucher categories the customer chose: [{ category_id }]
 * @param airtimeBundleId  NetOne BundleId, if the order includes an airtime bundle
 */
export async function buildOrderLines(
  clientLines: unknown,
  vouchers: unknown,
  airtimeBundleId: unknown,
): Promise<OdooLine[]> {
  const open = await openPricedProductIds();
  const lines: OdooLine[] = [];

  // 1. Normal products: product and quantity only.
  const wanted: { product_id: number; qty: number }[] = [];
  for (const raw of Array.isArray(clientLines) ? clientLines : []) {
    const vals = Array.isArray(raw) ? raw[2] : null;
    const productId = toInt(vals?.product_id);
    if (!productId) throw new OrderInputError("Order line without a valid product");
    if (productId === open.voucher || productId === open.airtime) continue; // rebuilt below
    const qty = Math.min(toInt(vals?.product_uom_qty) ?? 1, MAX_QTY);
    wanted.push({ product_id: productId, qty });
  }
  if (wanted.length) {
    const ids = [...new Set(wanted.map((w) => w.product_id))];
    const found: { id: number }[] = await OddoAxios.post("/json/2/product.product/search_read", {
      domain: [["id", "in", ids], ["sale_ok", "=", true]],
      fields: ["id"],
    }).then((r) => r.data);
    const ok = new Set(found.map((p) => p.id));
    for (const w of wanted) {
      if (!ok.has(w.product_id)) throw new OrderInputError(`Product ${w.product_id} is not for sale`);
      lines.push([0, 0, { product_id: w.product_id, product_uom_qty: w.qty }]);
    }
  }

  // 2. Vouchers: price from the voucher service, never from the browser.
  const voucherList = Array.isArray(vouchers) ? vouchers : [];
  if (voucherList.length) {
    if (!open.voucher) throw new OrderInputError("Vouchers are not set up in Odoo");
    const categories: {
      id: string;
      name: string;
      available_count?: number;
      prices?: { currency: string; value: string | number }[];
    }[] = await VoucherAxios.get("/api/v1/categories").then((r) => r.data);
    for (const v of voucherList) {
      const cat = categories.find((c) => c.id === v?.category_id);
      const usd = Number(cat?.prices?.find((p) => p.currency.toLowerCase() === "usd")?.value);
      if (!cat || !Number.isFinite(usd) || usd <= 0) {
        throw new OrderInputError("Unknown voucher or voucher without a USD price");
      }
      lines.push([
        0,
        0,
        { product_id: open.voucher, product_uom_qty: 1, price_unit: usd, name: `${cat.name} Voucher` },
      ]);
    }
  }

  // 3. Airtime bundle: price from NetOne's bundle list.
  if (airtimeBundleId !== undefined && airtimeBundleId !== null && airtimeBundleId !== "") {
    if (!open.airtime) throw new OrderInputError("Airtime is not set up in Odoo");
    const res = await NetOneAxios.get("/agents/get-data-bundles-usd").then((r) => r.data);
    const bundle = (res?.Bundles ?? []).find(
      (b: { BundleId: unknown }) => String(b.BundleId) === String(airtimeBundleId),
    );
    const amount = Number(bundle?.Amount);
    if (!bundle || !Number.isFinite(amount) || amount <= 0) {
      throw new OrderInputError("Unknown airtime bundle");
    }
    lines.push([
      0,
      0,
      { product_id: open.airtime, product_uom_qty: 1, price_unit: amount, name: `${bundle.Name}` },
    ]);
  }

  if (!lines.length) throw new OrderInputError("The order has no products");
  if (lines.length > MAX_LINES) throw new OrderInputError("Too many order lines");
  return lines;
}

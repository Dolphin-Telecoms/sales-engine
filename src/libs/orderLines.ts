// Builds the single Odoo order line for a plan or an equipment item.
//
// The wizard stores the base product (`product` / `productEquipment`) and, when the item has options, the
// chosen variant(s) (`variant` / `variantEquipment`). The chosen variant *is* the product being sold, so it
// replaces the base product: ordering both charged the customer twice.
export type OrderLineVals = {
  product_id: number;
  product_uom_qty: number;
  price_unit: number;
  name: string;
};

export function singleProductLine(
  baseId: string | null,
  baseName: string | null,
  price: string | null,
  variantsJson: string | null,
): OrderLineVals | null {
  const unitPrice = Number(price);
  if (!baseId || !Number.isFinite(unitPrice)) return null;

  let variants: { variant_id?: unknown; variant_name?: unknown }[] = [];
  try {
    const parsed = JSON.parse(variantsJson || "[]");
    if (Array.isArray(parsed)) variants = parsed;
  } catch {
    /* no variants */
  }

  const ids = [
    ...new Set(
      variants
        .map((v) => Number(v?.variant_id))
        .filter((id) => Number.isInteger(id) && id > 0),
    ),
  ];

  // Exactly one variant matched: sell that variant. Otherwise (none, or options that matched different
  // variants) sell the base product once rather than guess.
  if (ids.length === 1) {
    const chosen = variants.find((v) => Number(v?.variant_id) === ids[0]);
    return {
      product_id: ids[0],
      product_uom_qty: 1,
      price_unit: unitPrice,
      name: `${chosen?.variant_name ?? baseName ?? ""}`,
    };
  }

  const productId = Number(baseId);
  if (!Number.isInteger(productId) || productId <= 0) return null;
  return {
    product_id: productId,
    product_uom_qty: 1,
    price_unit: unitPrice,
    name: `${baseName ?? ""}`,
  };
}

/**
 * The NetOne bundle the customer picked, but only if the order actually includes the airtime line. The server
 * prices that line from NetOne's bundle list.
 */
export function airtimeBundleIdFor(
  orderLines: unknown[],
  airtimeProductId: unknown,
  selectedVariantJson: string | null,
): string | undefined {
  const hasAirtime = orderLines.some(
    (l) => Array.isArray(l) && Number(l[2]?.product_id) === Number(airtimeProductId),
  );
  if (!hasAirtime) return undefined;
  try {
    const id = JSON.parse(selectedVariantJson || "[]")?.[0]?.variant_id;
    return id === undefined || id === null ? undefined : String(id);
  } catch {
    return undefined;
  }
}

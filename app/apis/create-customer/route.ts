import OddoAxios from "@/src/libs/Oddo";
import { NextRequest, NextResponse } from "next/server";
import { setPartnerSession } from "@/src/libs/partnerSession";

// Only these fields can be set from the website. Anything else in the request is ignored, so a caller can't set
// arbitrary partner fields (credit limits, tags, salesperson, ...).
const TEXT_FIELDS = ["name", "email", "phone", "street", "city", "national_id_number"] as const;

function clean(body: Record<string, unknown>) {
  const vals: Record<string, unknown> = {};
  for (const f of TEXT_FIELDS) {
    const v = body[f];
    if (typeof v === "string" && v.trim() && v !== "null" && v !== "undefined") {
      vals[f] = v.trim().slice(0, 256);
    }
  }
  if (typeof vals.email === "string") vals.email = vals.email.toLowerCase();
  for (const f of ["partner_latitude", "partner_longitude"] as const) {
    const n = Number(body[f]);
    if (body[f] !== undefined && body[f] !== null && Number.isFinite(n)) vals[f] = n;
  }
  if (body.is_company === true) vals.is_company = true;
  vals.country_code = "ZW";
  return vals;
}

export async function POST(req: NextRequest) {
  try {
    const vals = clean(await req.json());
    if (!vals.name) {
      return NextResponse.json({ message: "Name is required", data: null }, { status: 400 });
    }

    // Reuse an existing customer with the same email, as before.
    let partnerId: number | null = null;
    if (vals.email) {
      const found = await OddoAxios.post(`/json/2/res.partner/search_read`, {
        domain: [["email", "=ilike", vals.email]],
        fields: ["id"],
        limit: 1,
      }).then((res) => res.data);
      if (found?.length) partnerId = found[0].id;
    }

    if (!partnerId) {
      const created = await OddoAxios.post(`/json/2/res.partner/create`, {
        vals_list: [vals],
      }).then((res) => res.data);
      partnerId = Array.isArray(created) ? created[0] : null;
    }

    if (!partnerId) {
      return NextResponse.json(
        { message: "Oddo customer generated failed", data: null },
        { status: 500 },
      );
    }

    const response = NextResponse.json(
      { message: "Oddo customer generated successful", data: [partnerId] },
      { status: 200 },
    );
    await setPartnerSession(response, partnerId);
    return response;
  } catch (error) {
    console.error("Error in Oddo customer generated API route:", (error as Error)?.message);
    return NextResponse.json(
      { message: "Something went wrong", data: null },
      { status: 500 },
    );
  }
}

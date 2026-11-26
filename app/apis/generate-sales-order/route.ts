import OddoAxios from "@/src/libs/Oddo";
import { NextRequest, NextResponse } from "next/server";
import { REFERRAL_TOKEN_RE } from "@/src/libs/referralToken";
import { getSessionPartner } from "@/src/libs/partnerSession";
import { buildOrderLines, OrderInputError } from "@/src/libs/orderPricing";

const COMPANY_ID = 1; // Dolphin Telecoms (company selection is CR-7)
const MONTHLY_PLAN_ID = 1;

export async function POST(req: NextRequest) {
  try {
    // The order is always for the customer this browser created or verified, never an id from the request.
    const partnerId = await getSessionPartner(req);
    if (!partnerId) {
      return NextResponse.json(
        { message: "Your session has expired. Please enter your details again.", data: null },
        { status: 401 },
      );
    }

    const {
      tag_ids,
      order_line,
      plan_id,
      vouchers,
      airtime_bundle_id,
      rewards_referral_token,
    } = await req.json();

    // Prices come from Odoo, the voucher service and NetOne, not from the request.
    const lines = await buildOrderLines(order_line, vouchers, airtime_bundle_id);

    const body: Record<string, unknown> = {
      company_id: COMPANY_ID,
      partner_id: partnerId,
      partner_invoice_id: partnerId,
      partner_shipping_id: partnerId,
      picking_policy: "direct",
      tag_ids: (Array.isArray(tag_ids) ? tag_ids : [])
        .map(Number)
        .filter((id: number) => Number.isInteger(id) && id > 0)
        .slice(0, 10),
      order_line: lines,
    };
    if (plan_id) body.plan_id = MONTHLY_PLAN_ID;

    // Dolphin Rewards: the referral link's token on the order. Only with REWARDS_REFERRALS=on (server setting):
    // Odoo has the field only once the dolphin_rewards add-on is installed, and an unknown field fails the order.
    if (
      process.env.REWARDS_REFERRALS === "on" &&
      typeof rewards_referral_token === "string" &&
      REFERRAL_TOKEN_RE.test(rewards_referral_token)
    ) {
      body.rewards_referral_token = rewards_referral_token;
    }

    const response = await OddoAxios.post(`/json/2/sale.order/create`, {
      vals_list: [body],
    }).then((res) => res.data);

    if (response) {
      return NextResponse.json(
        { message: "Oddo sales order generated successful", data: response },
        { status: 200 },
      );
    }
    return NextResponse.json(
      { message: "Oddo sales order generated failed", data: response },
      { status: 500 },
    );
  } catch (error) {
    if (error instanceof OrderInputError) {
      return NextResponse.json({ message: error.message, data: null }, { status: 400 });
    }
    console.error("Error in Oddo sales order generated API route:", (error as Error)?.message);
    return NextResponse.json(
      { message: "Something went wrong", data: null },
      { status: 500 },
    );
  }
}

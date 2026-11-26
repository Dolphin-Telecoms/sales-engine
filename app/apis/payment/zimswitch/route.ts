import { NextRequest, NextResponse } from "next/server";
import OddoAxios from "@/src/libs/Oddo";
import { getOwnedOrder } from "@/src/libs/sessionOrder";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    // ✅ get query params
    const { searchParams } = new URL(req.url);

    const paramsObject = Object.fromEntries(searchParams.entries());

    // The order must belong to this browser's customer and still be unpaid. Amount, name and account number
    // come from Odoo, not from the request, so the browser can't change what is charged.
    const order = await getOwnedOrder(req, searchParams.get("salesOderId"));
    if (!order) {
      return NextResponse.json(
        { error: "Order not found. Please start your order again." },
        { status: 403 },
      );
    }
    if (!["draft", "sent"].includes(order.state)) {
      return NextResponse.json(
        { error: "This order has already been paid or cancelled." },
        { status: 409 },
      );
    }

    const res = await OddoAxios.post(
      `/api/payment/initiate`,
      {
        payment_method: "zimswitch",
        amount: order.amount_total,
        customer_name: order.partner.name,
        account_number: order.partner.account_numbers || body.account_number,
        phone: body.phone,
        webhook_url: `${process.env.API_BASE_URL}/apis/payment/webhook?${searchParams.toString()}`,
        customer_email: order.partner.email || body.customer_email,
        currency: order.currency,
        return_url: `${process.env.API_BASE_URL}/payment-success/zimswitch?${searchParams.toString()}`,
      },
      {
        headers: {
          "X-API-Key": `${process.env.ECOCASH_API_KEY}`,
        },
      },
    );

    const data = res.data;

    const response = NextResponse.json(data);

    Object.entries(paramsObject).forEach(([key, value]) => {
      response.cookies.set(key, value, {
        httpOnly: true,
        secure: true,
        path: "/",
        maxAge: 60 * 60 * 24 * 365, // 1 year
        sameSite: "lax",
      });
    });

    response.cookies.set("widget_url", data?.widget_url, {
      httpOnly: true,
      secure: true,
      path: "/",
      maxAge: 60 * 60 * 24 * 365, // 365 days
    });

    response.cookies.set("checkout_id", data?.checkout_id, {
      httpOnly: true,
      secure: true,
      path: "/",
      maxAge: 60 * 60 * 24 * 365, // 365 days
    });

    response.cookies.set("transactionID", data?.transaction_id, {
      httpOnly: true,
      secure: true,
      path: "/",
      maxAge: 60 * 60 * 24 * 365, // 365 days
    });

    response.cookies.set("method", data?.payment_method, {
      httpOnly: true,
      secure: true,
      path: "/",
      maxAge: 60 * 60 * 24 * 365, // 365 days
    });

    return response;
  } catch (error) {
    // Log what Odoo said, not the whole Axios error (it includes the request headers, i.e. the API keys).
    const e = error as { response?: { status?: number; data?: unknown }; message?: string };
    console.error(
      "zimswitch payment initiation failed:",
      e?.response?.status ?? "",
      JSON.stringify(e?.response?.data ?? e?.message ?? "").slice(0, 500),
    );
    return NextResponse.json(
      { error: "Payment initiation failed" },
      { status: 500 },
    );
  }
}

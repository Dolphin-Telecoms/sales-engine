import { NextRequest, NextResponse } from "next/server";
import { getOwnedOrder } from "@/src/libs/sessionOrder";

// The order reference (e.g. S04347) for the success page: only for the customer's own order.
export async function POST(req: NextRequest) {
  try {
    const { id } = await req.json();
    const order = await getOwnedOrder(req, id);

    if (order) {
      return NextResponse.json(
        { message: "Oddo sales order fetched successful", data: order.name },
        { status: 200 },
      );
    }
    return NextResponse.json(
      { message: "Oddo sales order fetched failed", data: null },
      { status: 404 },
    );
  } catch (error) {
    console.error("Error in Oddo sales order fetched API route:", (error as Error)?.message);
    return NextResponse.json(
      { message: "Something went wrong", data: null },
      { status: 500 },
    );
  }
}

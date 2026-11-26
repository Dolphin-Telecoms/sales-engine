import OddoAxios from "@/src/libs/Oddo";
import { NextRequest, NextResponse } from "next/server";
import { getSessionPartner, setPartnerSession } from "@/src/libs/partnerSession";

// Returns the account number of the customer this browser created, or, for an existing account (SIM flow),
// of the account whose email the customer also entered. It no longer hands out anyone's details by id.
export async function POST(req: NextRequest) {
  try {
    const { customer_id, email }: { customer_id?: string | number; email?: string } = await req.json();
    const requested = Number(customer_id);
    if (!Number.isInteger(requested) || requested <= 0) {
      return NextResponse.json({ message: "Invalid customer", data: null }, { status: 400 });
    }

    const sessionPartner = await getSessionPartner(req);
    const [partner] = await OddoAxios.post(`/json/2/res.partner/read`, {
      ids: [requested],
      fields: ["id", "name", "email", "phone", "account_numbers"],
    })
      .then((res) => res.data)
      .catch(() => []);

    const ownsBySession = sessionPartner === requested;
    const ownsByEmail =
      !!partner?.email &&
      typeof email === "string" &&
      email.trim().toLowerCase() === String(partner.email).trim().toLowerCase();

    if (!partner || (!ownsBySession && !ownsByEmail)) {
      // Same answer whether the account doesn't exist or the email is wrong, so ids can't be probed.
      return NextResponse.json(
        { message: "We couldn't find an account with those details.", data: null },
        { status: 404 },
      );
    }

    const response = NextResponse.json(
      {
        message: "Oddo customer account fetch successful",
        data: {
          id: partner.id,
          account_numbers: partner.account_numbers,
          // Only returned to someone who already proved they own the account.
          name: partner.name,
          email: partner.email,
          phone: partner.phone,
        },
      },
      { status: 200 },
    );
    if (!ownsBySession) await setPartnerSession(response, partner.id);
    return response;
  } catch (error) {
    console.error("Error in Oddo customer account fetch API route:", (error as Error)?.message);
    return NextResponse.json(
      { message: "Something went wrong", data: null },
      { status: 500 },
    );
  }
}

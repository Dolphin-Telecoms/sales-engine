import Axios from "@/src/libs/Axios";
import { getReferralToken } from "@/src/libs/referralToken";

export const generateSaleOrder = async ({
  companyId,
  partnerId,
  partnerInvoiceId,
  partnerShippingId,
  order_line,
  tag_ids,
  plan_id,
  vouchers,
  airtime_bundle_id,
}: {
  companyId: number;
  partnerId: number;
  partnerInvoiceId: number;
  partnerShippingId: number;
  order_line: any[];
  tag_ids: number[];
  plan_id?: number;
  // Prices are set on the server; these say which voucher categories / NetOne bundle were chosen.
  vouchers?: { category_id: string }[];
  airtime_bundle_id?: string | number;
}) => {
  try {
    const response = await Axios.post(`/apis/generate-sales-order`, {
      companyId,
      partnerId,
      partnerInvoiceId,
      partnerShippingId,
      order_line,
      tag_ids,
      plan_id,
      vouchers,
      airtime_bundle_id,
      rewards_referral_token: getReferralToken(), // Dolphin Rewards link, if the customer came from one
    }).then((res) => res.data);

    if (response) {
      return { status: true, data: response.data };
    } else {
      return { status: false, data: null };
    }
  } catch (error) {
    console.error("Error generating sales order:", error);
    return { status: false, data: null };
  }
};

import { FiInfo } from "react-icons/fi";

// Shown on the payment status pages while we wait for the customer to approve the payment on their phone.
export default function PaymentWaitNotice({
  slow,
  timedOut,
}: {
  slow: boolean;
  timedOut: boolean;
}) {
  if (!slow && !timedOut) return null;

  return (
    <div
      role="status"
      className="w-full flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-left font-exo text-[14px] text-[#111827]"
    >
      <FiInfo className="mt-0.5 shrink-0 text-amber-600" />
      {timedOut ? (
        <p>
          We haven&apos;t received confirmation of this payment. If money left your account, please contact us
          with your order reference and we&apos;ll sort it out. Otherwise you can go back and try again, or choose
          another payment method.
        </p>
      ) : (
        <p>
          Still waiting for your payment. Check your phone for the payment prompt and enter your PIN. If you
          don&apos;t have enough funds, the payment will be cancelled in about a minute and you can try again or
          choose another payment method.
        </p>
      )}
    </div>
  );
}

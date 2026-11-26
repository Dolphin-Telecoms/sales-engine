"use client";

import { useEffect, useRef, useState } from "react";

// Polls the payment status for a transaction.
//
// EcoCash timings from Odoo (30 days to 26 Nov 2026): failed/cancelled payments are settled in 40-100 s;
// completed ones take a median 48 s but up to ~4.5 min when the customer enters the PIN late. So: check
// often (a failure shows within seconds of Odoo recording it), tell the customer after 90 s that we're
// still waiting, and stop after 5 min instead of polling forever.
export const POLL_MS = 4_000;
export const SLOW_AFTER_MS = 90_000;
export const GIVE_UP_AFTER_MS = 5 * 60_000;

const FINAL = ["completed", "failed", "cancelled"];

type Fetcher<T> = (args: { transaction_id: string }) => Promise<{ status?: boolean; data?: T | null } | undefined>;

export function usePaymentStatus<T extends { status?: string }>(
  transactionID: string | null,
  getTransaction: Fetcher<T>,
) {
  const [paymentData, setPaymentData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [slow, setSlow] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const fetcher = useRef(getTransaction);

  useEffect(() => {
    if (!transactionID) return;

    let stopped = false;
    let interval: ReturnType<typeof setInterval> | null = null;
    const startedAt = Date.now();

    const stop = () => {
      stopped = true;
      if (interval) clearInterval(interval);
      clearTimeout(slowTimer);
    };

    const slowTimer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);

    const poll = async () => {
      if (stopped) return;
      try {
        const response = await fetcher.current({ transaction_id: transactionID });
        const status = response?.data?.status;
        if (status) setPaymentData(response!.data!);
        if (status && FINAL.includes(status)) {
          stop();
          return;
        }
      } catch (error) {
        console.error("Polling error:", error);
      } finally {
        setLoading(false);
      }
      if (Date.now() - startedAt >= GIVE_UP_AFTER_MS) {
        stop();
        setTimedOut(true);
      }
    };

    poll();
    interval = setInterval(poll, POLL_MS);
    return stop;
  }, [transactionID]);

  const status = paymentData?.status;
  const waiting = !timedOut && (!status || !FINAL.includes(status));

  return { paymentData, loading, slow: slow && waiting, timedOut, waiting };
}

// Ties a browser to the Odoo customer (res.partner) it created or proved it owns.
//
// create-customer (or get-account-number with the account's email) sets a signed, httpOnly cookie holding the
// partner id. The routes that read or write customer data (account number, sales order, document upload, order
// name, payment) only act for that partner, so nobody can read or write another customer's data by changing an
// id in a request.
import type { NextRequest, NextResponse } from "next/server";

export const PARTNER_COOKIE = "se_partner";
const MAX_AGE_SECONDS = 60 * 60 * 24; // long enough to come back from the payment page

function secret(): string {
  // SESSION_SECRET is preferred. Without it, derive one from the server-only Odoo key so the cookie still can't
  // be forged by someone who doesn't have that key.
  const s = process.env.SESSION_SECRET || process.env.NEXT_PUBLIC_ODOO_API_KEY;
  if (!s) throw new Error("SESSION_SECRET (or the Odoo API key) is not configured");
  return `se-partner-session:${s}`;
}

async function hmac(value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Buffer.from(sig).toString("base64url");
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function setPartnerSession(res: NextResponse, partnerId: number) {
  const expires = Math.floor(Date.now() / 1000) + MAX_AGE_SECONDS;
  const value = `${partnerId}.${expires}`;
  res.cookies.set(PARTNER_COOKIE, `${value}.${await hmac(value)}`, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

/** The partner id this browser may act for, or null. */
export async function getSessionPartner(req: NextRequest): Promise<number | null> {
  const raw = req.cookies.get(PARTNER_COOKIE)?.value;
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 3) return null;
  const [id, expires, sig] = parts;
  if (!timingSafeEqual(sig, await hmac(`${id}.${expires}`))) return null;
  if (Number(expires) * 1000 < Date.now()) return null;
  const partnerId = Number(id);
  return Number.isInteger(partnerId) && partnerId > 0 ? partnerId : null;
}

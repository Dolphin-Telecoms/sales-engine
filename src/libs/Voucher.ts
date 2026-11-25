import axios, { InternalAxiosRequestConfig } from "axios";
import { generateVoucherToken } from "./generateToken";

// Tokens for the voucher vault are always signed here, on the server. Never take one from the request
// (for example a "token" cookie): any cookie of that name on the same host or parent domain would be sent
// to the vault, which then rejects it with "Signature verification failed".
let cached: { token: string; exp: number } | null = null;

const expiryOf = (token: string): number => {
  try {
    const payload = JSON.parse(
      Buffer.from(token.split(".")[1], "base64url").toString(),
    );
    return payload.exp * 1000;
  } catch {
    return 0;
  }
};

export const getServerAccessToken = async (): Promise<string> => {
  // Reuse a token until a minute before it expires (tokens last 15 minutes).
  if (cached && Date.now() < cached.exp - 60_000) {
    return cached.token;
  }
  const token = await generateVoucherToken();
  cached = { token, exp: expiryOf(token) };
  return token;
};

const VoucherAxios = axios.create({
  baseURL: process.env.NEXT_PUBLIC_VOUCHER_BASE_URL,
});

VoucherAxios.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    const token = await getServerAccessToken();
    config.headers.set("Authorization", `Bearer ${token}`);
    return config;
  },
  (error) => Promise.reject(error),
);

export default VoucherAxios;

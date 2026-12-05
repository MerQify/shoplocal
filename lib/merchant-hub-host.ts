import { headers } from "next/headers";
import { readEnv } from "@/lib/config";

export function merchantHubHost(): string | undefined {
  const host = readEnv("MERCHANT_HUB_HOST")?.trim().toLowerCase();
  return host && /^(?:localhost|shoplocal(?:-staging)?\.merqify\.com)$/.test(host)
    ? host
    : undefined;
}

export async function isMerchantHubRequest() {
  const host = merchantHubHost();
  if (!host) return false;
  const requestHost = (await headers()).get("host")?.toLowerCase();
  return (
    requestHost === host || (host === "localhost" && /^localhost:\d+$/.test(requestHost ?? ""))
  );
}

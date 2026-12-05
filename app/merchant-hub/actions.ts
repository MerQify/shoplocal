"use server";

import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getEnv } from "@/lib/config";
import { merchantApplicationInput } from "@/lib/merchant-hub";
import { isMerchantHubRequest } from "@/lib/merchant-hub-host";
import {
  saveMerchantApplication,
  reserveApplicationSlot,
} from "@/lib/merchant-applications-service";

async function hashKey(value: string) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(getEnv().BETTER_AUTH_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const hash = await crypto.subtle.sign("HMAC", key, encoder.encode(value));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function submitMerchantApplication(form: FormData) {
  if (!(await isMerchantHubRequest())) notFound();
  const parsed = merchantApplicationInput(form);
  if (!parsed.success) redirect("/merchant-hub?result=invalid#apply");
  const source = (await headers()).get("cf-connecting-ip") ?? "unknown";
  const now = new Date();
  const windowMs = 15 * 60 * 1000;
  const bucket = Math.floor(now.getTime() / windowMs);
  let result = "unavailable";
  try {
    const key = await hashKey(JSON.stringify(["merchant-application-rate", source, bucket]));
    if (await reserveApplicationSlot(key, now, new Date((bucket + 1) * windowMs))) {
      const { email, businessName } = parsed.data;
      const identity = businessName.normalize("NFKC").toLowerCase().replace(/\s+/g, " ");
      const dedupeKey = await hashKey(JSON.stringify(["merchant-application", email, identity]));
      await saveMerchantApplication(dedupeKey, parsed.data);
      result = "received";
    } else {
      result = "limited";
    }
  } catch {
    console.error("Merchant application submission failed");
  }
  redirect("/merchant-hub?result=" + result + "#apply");
}

import { getPrisma, getPrismaWs } from "@/lib/db";
import {
  createMerchantApplication,
  decideMerchantApplication,
  listMerchantApplications,
  reserveMerchantApplication,
} from "@/lib/repositories/merchant-applications";

export function reserveApplicationSlot(key: string, now: Date, expiresAt: Date) {
  return reserveMerchantApplication(getPrismaWs(), key, now, expiresAt);
}

export function saveMerchantApplication(
  dedupeKey: string,
  data: Parameters<typeof createMerchantApplication>[2],
) {
  return createMerchantApplication(getPrisma(), dedupeKey, data);
}

export function getMerchantApplicationPage(before?: string) {
  return listMerchantApplications(getPrisma(), before);
}

export function saveMerchantDecision(
  id: string,
  status: "APPROVED" | "REJECTED",
  reviewer: { id: string; name: string },
) {
  return decideMerchantApplication(getPrismaWs(), id, status, reviewer);
}

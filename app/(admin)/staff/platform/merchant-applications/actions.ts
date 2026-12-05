"use server";

import { notFound, redirect } from "next/navigation";
import { requirePlatformAdmin } from "@/lib/auth-rbac";
import { decisionSchema } from "@/lib/merchant-hub";
import { merchantHubHost } from "@/lib/merchant-hub-host";
import { saveMerchantDecision } from "@/lib/merchant-applications-service";

export async function reviewMerchantApplication(form: FormData) {
  if (!merchantHubHost()) notFound();
  const admin = await requirePlatformAdmin();
  if (!admin.ok) notFound();
  const parsed = decisionSchema.safeParse({
    applicationId: form.get("applicationId"),
    status: form.get("status"),
  });
  if (!parsed.success) redirect("/staff/platform/merchant-applications?result=invalid");
  const { applicationId, status } = parsed.data;
  let result = "unavailable";
  try {
    const changed = await saveMerchantDecision(applicationId, status, admin.user);
    result = changed ? "saved" : "unchanged";
  } catch {
    console.error("Merchant application decision failed");
  }
  redirect("/staff/platform/merchant-applications?result=" + result);
}

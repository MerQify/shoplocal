import { NextResponse } from "next/server";
import { requireVendorRole } from "@/lib/auth-rbac";
import { describeAiBudgetRefusal } from "@/lib/ai-meter";
import { getVendorAiMeter } from "@/lib/ai-meter-service";
import { AI_UNAVAILABLE_MESSAGE, generateAndStoreImage } from "@/lib/ai-image-store";
import { buildBonusPeriodImagePrompt } from "@/lib/ai-image-prompts";
import { listBonusPeriods } from "@/lib/loyalty-bonus-service";
import { BONUS_IMAGE_MESSAGES, bonusImageKeyPrefix } from "@/lib/loyalty-bonus-settings";
import { getEnv } from "@/lib/config";
import { composePublicUrl } from "@/lib/storage";

/**
 * #1913 R4 — "Generate with AI" for a bonus period's picture, as `promotions/banner-generate`.
 *
 * Like the banner route, this does NOT save anything on the period. It returns the stored key; the
 * form then calls `setLoyaltyBonusImage(…, "ai")`, which flags it for review. The period is looked up
 * scoped to the session's vendor, so the prompt can only come from the store's own period name.
 */
export async function POST(request: Request) {
  const auth = await requireVendorRole("ADMIN");
  if (!auth.ok) {
    return NextResponse.json({ error: auth.reason }, { status: auth.status });
  }

  try {
    const body = (await request.json()) as { periodId?: unknown };
    const periodId = typeof body.periodId === "string" ? body.periodId : "";
    const period = (await listBonusPeriods(auth.vendorId)).find((p) => p.id === periodId);
    if (!period) {
      return NextResponse.json({ error: BONUS_IMAGE_MESSAGES.noPeriod }, { status: 404 });
    }

    const result = await generateAndStoreImage(
      buildBonusPeriodImagePrompt(period.name),
      `${bonusImageKeyPrefix(auth.vendorId)}${crypto.randomUUID()}.png`,
      getVendorAiMeter(auth.vendorId, "CAMPAIGN_IMAGE"),
    );
    if (!result.ok) {
      return "budgetRefused" in result
        ? NextResponse.json(
            { error: describeAiBudgetRefusal(result.budgetRefused) },
            { status: 429 },
          )
        : NextResponse.json({ error: AI_UNAVAILABLE_MESSAGE }, { status: 503 });
    }

    const { CDN_BASE_URL } = getEnv();
    return NextResponse.json({
      imageKey: result.imageKey,
      imageUrl: CDN_BASE_URL ? composePublicUrl(CDN_BASE_URL, result.imageKey) : null,
    });
  } catch (error) {
    console.error("Bonus period picture generation error:", error);
    return NextResponse.json({ error: "Picture generation failed." }, { status: 500 });
  }
}

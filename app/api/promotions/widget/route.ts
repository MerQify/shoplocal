import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { getAuth } from "@/lib/auth";
import { getWidgetPromotionsForVisitor } from "@/lib/promotion-widget-service";
import type { WidgetPromotion } from "@/lib/promotion-widget";
import type { FestiveBonusCard } from "@/lib/festive-bonus";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-cache, no-store, must-revalidate" };

/**
 * #1872, #1896 — the Ending Soon panel's promotions for this visitor, fetched by the widget after the page
 * has rendered, and #1910's festive bonus card. Never fails the page: with no store, or on any error,
 * it answers an empty list and no bonus.
 */
export async function GET(request: Request) {
  let promotions: WidgetPromotion[] = [];
  let bonus: FestiveBonusCard | null = null;
  try {
    // As `app/api/rewards/route.ts`: request headers first, next/headers as the fallback.
    const reqHeaders = new Headers(request.headers);
    const nextHeaders = await headers();
    if (!reqHeaders.has("cookie") && nextHeaders.has("cookie")) {
      reqHeaders.set("cookie", nextHeaders.get("cookie")!);
    }
    const session = await (await getAuth()).api.getSession({ headers: reqHeaders });
    ({ promotions, bonus } = await getWidgetPromotionsForVisitor(session?.user?.id ?? null));
  } catch (error) {
    console.error("Ending Soon deals could not be read:", error);
    promotions = [];
    bonus = null;
  }
  return NextResponse.json({ promotions, bonus }, { headers: NO_STORE });
}

import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { getAuth } from "@/lib/auth";
import { getWidgetPromotionsForVisitor } from "@/lib/promotion-widget-service";
import type { WidgetPromotion } from "@/lib/promotion-widget";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-cache, no-store, must-revalidate" };

/**
 * #1872, #1896 — the Ending Soon panel's promotions for this visitor, fetched by the widget after the page
 * has rendered. Never fails the page: with no store, or on any error, it answers an empty list.
 */
export async function GET(request: Request) {
  let promotions: WidgetPromotion[] = [];
  try {
    // As `app/api/rewards/route.ts`: request headers first, next/headers as the fallback.
    const reqHeaders = new Headers(request.headers);
    const nextHeaders = await headers();
    if (!reqHeaders.has("cookie") && nextHeaders.has("cookie")) {
      reqHeaders.set("cookie", nextHeaders.get("cookie")!);
    }
    const session = await (await getAuth()).api.getSession({ headers: reqHeaders });
    promotions = await getWidgetPromotionsForVisitor(session?.user?.id ?? null);
  } catch (error) {
    console.error("Ending Soon deals could not be read:", error);
    promotions = [];
  }
  return NextResponse.json({ promotions }, { headers: NO_STORE });
}

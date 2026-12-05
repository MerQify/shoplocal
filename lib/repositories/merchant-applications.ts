import type { getPrisma, getPrismaWs } from "@/lib/db";
import type { applicationSchema } from "@/lib/merchant-hub";
import type { z } from "zod";
import { keysetCursorArgs } from "./pagination";

export async function reserveMerchantApplication(
  prisma: ReturnType<typeof getPrismaWs>,
  key: string,
  now: Date,
  expiresAt: Date,
) {
  return prisma.$transaction(async (tx) => {
    await tx.merchantApplicationRateWindow.deleteMany({ where: { expiresAt: { lte: now } } });
    const window = await tx.merchantApplicationRateWindow.upsert({
      where: { key },
      create: { key, expiresAt },
      update: { count: { increment: 1 } },
    });
    return window.count <= 5;
  });
}

export async function createMerchantApplication(
  prisma: ReturnType<typeof getPrisma>,
  dedupeKey: string,
  data: z.infer<typeof applicationSchema>,
) {
  try {
    await prisma.merchantApplication.create({ data: { ...data, dedupeKey } });
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code !== "P2002" && code !== "23505") throw error;
    const duplicate = await prisma.merchantApplication.findUnique({
      where: { dedupeKey },
      select: { id: true },
    });
    if (!duplicate) throw error;
  }
}

export function listMerchantApplications(prisma: ReturnType<typeof getPrisma>, before?: string) {
  return prisma.merchantApplication.findMany({
    orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
    take: 26,
    ...keysetCursorArgs(before),
    include: { decision: true },
  });
}

export function decideMerchantApplication(
  prisma: ReturnType<typeof getPrismaWs>,
  applicationId: string,
  status: "APPROVED" | "REJECTED",
  reviewer: { id: string; name: string },
) {
  return prisma.$transaction(async (tx) => {
    const updated = await tx.merchantApplication.updateMany({
      where: { id: applicationId, status: "PENDING" },
      data: { status },
    });
    if (updated.count !== 1) return false;
    await tx.merchantApplicationDecision.create({
      data: { applicationId, status, reviewerId: reviewer.id, reviewerName: reviewer.name },
    });
    return true;
  });
}

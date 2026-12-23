import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";
import { expect, it } from "vitest";
import { setReferralOffer } from "@/lib/repositories/referral-offer";

/**
 * #1902 R2 / R9 — `setReferralOffer` against a real database on the WebSocket adapter
 * (`PrismaNeon`, the one `getPrismaWs()` builds): the interactive transaction and the `updateMany`
 * run for real, this store's referral codes change, and a non-referral code and another store's
 * referral codes do not.
 *
 * Needs a DISPOSABLE or dev database with the #1902 migration applied and two vendors, each with
 * at least one referral code, plus one non-referral code on the first:
 *   REFERRAL_OFFER_TEST_DATABASE_URL=<pooled dev URL>
 *   REFERRAL_OFFER_TEST_VENDOR_SLUG=aheed-food-centre REFERRAL_OFFER_OTHER_VENDOR_SLUG=srimart
 * It restores every value it changed. Skipped when the variables are not set (CI sets none).
 */

const connectionString = process.env.REFERRAL_OFFER_TEST_DATABASE_URL;
const vendorSlug = process.env.REFERRAL_OFFER_TEST_VENDOR_SLUG;
const otherSlug = process.env.REFERRAL_OFFER_OTHER_VENDOR_SLUG;

it.skipIf(!connectionString || !vendorSlug || !otherSlug)(
  "updates this store's referral codes only, in one transaction on the WebSocket client",
  async () => {
    const prisma = new PrismaClient({ adapter: new PrismaNeon({ connectionString }) });
    const vendor = await prisma.vendor.findFirstOrThrow({
      where: { slug: vendorSlug },
      select: { id: true },
    });
    const other = await prisma.vendor.findFirstOrThrow({
      where: { slug: otherSlug },
      select: { id: true },
    });
    const configBefore = await prisma.vendorConfig.findUniqueOrThrow({
      where: { vendorId: vendor.id },
      select: {
        referralDiscountPence: true,
        referralMinOrderPence: true,
        referralRewardPoints: true,
      },
    });
    const codesBefore = await prisma.discountCode.findMany({
      where: { vendorId: { in: [vendor.id, other.id] } },
      select: {
        id: true,
        vendorId: true,
        referrerUserId: true,
        value: true,
        minSubtotalPence: true,
      },
    });
    const ownReferral = codesBefore.filter((c) => c.vendorId === vendor.id && c.referrerUserId);
    const ownOther = codesBefore.filter((c) => c.vendorId === vendor.id && !c.referrerUserId);
    const otherReferral = codesBefore.filter((c) => c.vendorId === other.id && c.referrerUserId);
    expect(ownReferral.length, "the test store needs a referral code").toBeGreaterThan(0);
    expect(ownOther.length, "the test store needs a non-referral code").toBeGreaterThan(0);
    expect(otherReferral.length, "the other store needs a referral code").toBeGreaterThan(0);

    try {
      const result = await setReferralOffer(prisma, vendor.id, {
        discountPence: 300,
        minOrderPence: 1500,
        rewardPoints: 50,
      });
      expect(result).toEqual({ ok: true, codesUpdated: ownReferral.length });

      const after = new Map(
        (
          await prisma.discountCode.findMany({
            where: { id: { in: codesBefore.map((c) => c.id) } },
            select: { id: true, value: true, minSubtotalPence: true },
          })
        ).map((c) => [c.id, c]),
      );
      for (const code of ownReferral) {
        expect(after.get(code.id)).toMatchObject({ value: 300, minSubtotalPence: 1500 });
      }
      for (const code of [...ownOther, ...otherReferral]) {
        expect(after.get(code.id)).toMatchObject({
          value: code.value,
          minSubtotalPence: code.minSubtotalPence,
        });
      }
      await expect(
        prisma.vendorConfig.findUniqueOrThrow({
          where: { vendorId: vendor.id },
          select: {
            referralDiscountPence: true,
            referralMinOrderPence: true,
            referralRewardPoints: true,
          },
        }),
      ).resolves.toEqual({
        referralDiscountPence: 300,
        referralMinOrderPence: 1500,
        referralRewardPoints: 50,
      });

      await expect(
        setReferralOffer(prisma, crypto.randomUUID(), {
          discountPence: 300,
          minOrderPence: 1500,
          rewardPoints: 50,
        }),
      ).resolves.toEqual({ ok: false, reason: "NO_CONFIG" });
    } finally {
      await prisma.vendorConfig.update({ where: { vendorId: vendor.id }, data: configBefore });
      for (const code of ownReferral) {
        await prisma.discountCode.update({
          where: { id: code.id },
          data: { value: code.value, minSubtotalPence: code.minSubtotalPence },
        });
      }
      await prisma.$disconnect();
    }
  },
  60000,
);

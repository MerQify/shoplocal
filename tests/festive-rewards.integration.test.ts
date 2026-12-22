import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";
import { expect, it } from "vitest";
import {
  addBonusPeriod,
  listBonusPeriods,
  listExampleAmounts,
  removeBonusPeriod,
  replaceExampleAmounts,
} from "@/lib/repositories/loyalty-bonus";

/**
 * #1908 R6 — the bonus-period and example-amount writes against a real database on the WebSocket
 * adapter (`PrismaNeon`, the one `getPrismaWs()` builds): one store's rows change, the other's do
 * not, and a remove with another store's id matches nothing. Needs a DISPOSABLE or dev database with
 * the #1908 migration and two vendors:
 *   FESTIVE_REWARDS_TEST_DATABASE_URL=<pooled URL>
 *   FESTIVE_REWARDS_TEST_VENDOR_SLUG=aheed-food-centre FESTIVE_REWARDS_OTHER_VENDOR_SLUG=srimart
 * It restores both stores' rows. Skipped when the variables are not set (CI sets none).
 */

const connectionString = process.env.FESTIVE_REWARDS_TEST_DATABASE_URL;
const vendorSlug = process.env.FESTIVE_REWARDS_TEST_VENDOR_SLUG;
const otherSlug = process.env.FESTIVE_REWARDS_OTHER_VENDOR_SLUG;

it.skipIf(!connectionString || !vendorSlug || !otherSlug)(
  "writes one store's bonus periods and example amounts only",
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
    const ownAmountsBefore = await listExampleAmounts(prisma, vendor.id);
    const otherAmountsBefore = await listExampleAmounts(prisma, other.id);
    const otherPeriodsBefore = await listBonusPeriods(prisma, other.id);
    const NAME = `[TEST 1908] ${crypto.randomUUID()}`;
    try {
      await addBonusPeriod(prisma, vendor.id, {
        name: NAME,
        startDay: "2026-12-01",
        endDay: "2027-01-06",
      });
      const added = (await listBonusPeriods(prisma, vendor.id)).find((p) => p.name === NAME);
      expect(added).toMatchObject({ startDay: "2026-12-01", endDay: "2027-01-06" });
      expect(await listBonusPeriods(prisma, other.id)).toEqual(otherPeriodsBefore);

      // Another store's id cannot remove it.
      expect(await removeBonusPeriod(prisma, other.id, added!.id)).toBe(0);
      expect(await removeBonusPeriod(prisma, vendor.id, added!.id)).toBe(1);

      await replaceExampleAmounts(prisma, vendor.id, [2500, 5000, 10000]);
      expect(await listExampleAmounts(prisma, vendor.id)).toEqual([2500, 5000, 10000]);
      expect(await listExampleAmounts(prisma, other.id)).toEqual(otherAmountsBefore);
    } finally {
      await prisma.loyaltyBonusPeriod.deleteMany({ where: { vendorId: vendor.id, name: NAME } });
      if (ownAmountsBefore.length > 0)
        await replaceExampleAmounts(prisma, vendor.id, ownAmountsBefore);
      else await prisma.loyaltyExampleAmount.deleteMany({ where: { vendorId: vendor.id } });
      await prisma.$disconnect();
    }
  },
  60000,
);

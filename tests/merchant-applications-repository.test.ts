import { expect, it, vi } from "vitest";
import {
  createMerchantApplication,
  decideMerchantApplication,
} from "@/lib/repositories/merchant-applications";

const reviewer = { id: "platform-admin-id", name: "Platform Admin" };

it("records a terminal decision with its reviewer inside the same transaction", async () => {
  const updateMany = vi
    .fn()
    .mockResolvedValueOnce({ count: 1 })
    .mockResolvedValueOnce({ count: 0 });
  const create = vi.fn();
  const tx = { merchantApplication: { updateMany }, merchantApplicationDecision: { create } };
  const transaction = vi.fn(async (operation: (client: typeof tx) => unknown) => operation(tx));
  const prisma = { $transaction: transaction } as unknown as Parameters<
    typeof decideMerchantApplication
  >[0];

  await expect(
    decideMerchantApplication(prisma, "application", "APPROVED", reviewer),
  ).resolves.toBe(true);
  await expect(
    decideMerchantApplication(prisma, "application", "REJECTED", reviewer),
  ).resolves.toBe(false);
  expect(updateMany).toHaveBeenCalledWith({
    where: { id: "application", status: "PENDING" },
    data: { status: "APPROVED" },
  });
  expect(create).toHaveBeenCalledExactlyOnceWith({
    data: {
      applicationId: "application",
      status: "APPROVED",
      reviewerId: reviewer.id,
      reviewerName: reviewer.name,
    },
  });
});

it("only treats a unique-constraint failure as a duplicate when the matching application exists", async () => {
  const violation = { code: "23505" };
  const create = vi.fn().mockRejectedValue(violation);
  const findUnique = vi.fn().mockResolvedValueOnce({ id: "existing" }).mockResolvedValueOnce(null);
  const prisma = { merchantApplication: { create, findUnique } } as unknown as Parameters<
    typeof createMerchantApplication
  >[0];
  const input = {
    businessName: "Example Grocer",
    applicant: "Example Applicant",
    email: "owner@example.com",
    phone: null,
    category: "Grocery",
    description: "We sell groceries.",
    website: null,
  };
  await expect(createMerchantApplication(prisma, "same-key", input)).resolves.toBeUndefined();
  await expect(createMerchantApplication(prisma, "different-key", input)).rejects.toEqual(
    violation,
  );
});

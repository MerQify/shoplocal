// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { ReferralCard } from "@/components/rewards/ReferralCard";
import { WaysToEarnAccordion } from "@/components/rewards/WaysToEarnAccordion";
import { buildShareLinks } from "@/lib/referrals";

/**
 * #1902 R8 — every referral figure a shopper reads comes from the store's offer (props), never from
 * the old constants: the card, the "Ways to earn" accordion and the share messages. A store paying
 * no referrer bonus (0 points) does not promise one.
 */

afterEach(cleanup);

function card(rewardPoints: number) {
  return render(
    <ReferralCard
      referralUrl="https://store.example/?ref=REF-ABCDEFGH"
      referralCode="REF-ABCDEFGH"
      discountOffPence={300}
      minOrderPence={1500}
      rewardPoints={rewardPoints}
      storeName="Example Store"
    />,
  );
}

describe("ReferralCard — the store's offer (R8)", () => {
  it("states the store's discount, minimum and points, and the terms use the minimum", () => {
    const { container } = card(50);
    const text = container.textContent ?? "";
    expect(text).toContain("give a friend £3.00 off an order of £15.00 or more");
    expect(text).toContain("50 bonus points");
    expect(container.querySelector("[data-referral-terms]")?.textContent).toContain(
      "towards the £15.00 minimum",
    );
    expect(text).not.toContain("£5.00");
    expect(text).not.toContain("£20.00");
  });

  it("leaves out the bonus sentence when the store pays 0 points", () => {
    const { container } = card(0);
    const text = container.textContent ?? "";
    expect(text).toContain("Each friend can use it once.");
    expect(text).not.toContain("bonus points");
  });
});

describe("WaysToEarnAccordion — the store's offer (R8)", () => {
  it("uses the store's figures, and drops the bonus at 0 points", () => {
    const { container, rerender } = render(
      <WaysToEarnAccordion
        pointsPerPoundEarned={1}
        rewardPoints={50}
        discountOffPence={300}
        minOrderPence={1500}
      />,
    );
    // The accordion is closed until its header is pressed; its body holds the referral line.
    fireEvent.click(container.querySelector("button")!);
    const open = container.textContent ?? "";
    expect(open).toContain("Give a friend £3.00 off an order of £15.00 or more");
    expect(open).toContain("you earn 50 bonus points");

    rerender(
      <WaysToEarnAccordion
        pointsPerPoundEarned={1}
        rewardPoints={0}
        discountOffPence={300}
        minOrderPence={1500}
      />,
    );
    expect(container.textContent).toContain("Each friend can use it once.");
    expect(container.textContent).not.toContain("bonus points");
  });
});

describe("buildShareLinks — the store's minimum (R8)", () => {
  it("states the store's discount and minimum in every message", () => {
    const share = buildShareLinks("https://store.example/?ref=REF-1", "Example Store", 300, 1500);
    const whatsapp = decodeURIComponent(share.whatsapp);
    const email = decodeURIComponent(share.email);
    expect(whatsapp).toContain("£3.00 off an order of £15.00 or more");
    expect(email).toContain("£3.00 off an order of £15.00 or more");
    expect(email).toContain("towards the £15.00 minimum");
    expect(email).not.toContain("£20.00");
  });
});

// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { PLATFORM_LEGAL_PROVIDER } from "@/lib/platform-defaults";

/**
 * #1844 — `/privacy` carries what UK GDPR Articles 13 and 14 require: the controller and how to
 * reach it (from vendor data only), lawful bases, recipients, transfers, the remaining rights and the
 * ICO complaint route. The page serves every vendor, so the assertions use a neutral test vendor and
 * a second, bare profile to prove an unset field hides its sentence instead of rendering a gap.
 */

type Profile = Record<string, unknown>;
const FULL: Profile = {
  name: "Test Store",
  contactEmail: "privacy@test-store.example",
  companyNumber: "01234567",
  registeredOffice: "1 Office Road, Testtown, TT1 1TT",
  location: {
    addressLine1: "9 Shop Street",
    addressLine2: null,
    city: "Testtown",
    postcode: "TT9 9TT",
  },
  marketingConsentEnabled: false,
  loyaltyEnabled: false,
};
let profile: Profile = FULL;

vi.mock("@/lib/vendor-service", () => ({
  getCurrentVendorProfile: vi.fn(async () => profile),
}));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("@/lib/auth-rbac", () => ({ getUserId: vi.fn() }));

const squash = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim();

async function renderPrivacy(next: Profile): Promise<HTMLElement> {
  profile = next;
  const { default: PrivacyPage } = await import("@/app/(storefront)/privacy/page");
  return render(await PrivacyPage()).container;
}

function section(container: HTMLElement, heading: string): string {
  const h2 = [...container.querySelectorAll("h2")].find((h) => h.textContent === heading);
  if (!h2?.parentElement) throw new Error(`no section "${heading}"`);
  return squash(h2.parentElement.textContent);
}

afterEach(() => {
  cleanup();
  profile = FULL;
});

describe("/privacy disclosures (#1844)", () => {
  it("R1–R3: section 1 names the controller, its details and the platform provider", async () => {
    const container = await renderPrivacy(FULL);
    const text = section(container, "1. Who We Are and How to Contact Us");
    expect(text).toContain("Test Store is the controller of the personal data");
    expect(text).toContain("Company number 01234567.");
    expect(text).toContain("Registered office: 1 Office Road, Testtown, TT1 1TT.");
    expect(text).toContain("email privacy@test-store.example");
    expect(text).toContain(`ordering software provided by ${PLATFORM_LEGAL_PROVIDER}`);
    expect(PLATFORM_LEGAL_PROVIDER).toBe("Srikanth Gedela, trading as MerQify");
    const mail = container.querySelector('a[href="mailto:privacy@test-store.example"]');
    expect(mail).not.toBeNull();
  });

  it("R2: falls back to the store address, and hides every unset detail", async () => {
    const withAddress = await renderPrivacy({
      ...FULL,
      registeredOffice: null,
      companyNumber: null,
      contactEmail: null,
    });
    const text = section(withAddress, "1. Who We Are and How to Contact Us");
    expect(text).toContain("Address: 9 Shop Street, Testtown, TT9 9TT.");
    expect(text).not.toMatch(/Company number|Registered office|undefined|null|mailto/);
    cleanup();

    const bare = await renderPrivacy({ name: "Test Store" });
    const bareText = section(bare, "1. Who We Are and How to Contact Us");
    expect(bareText).not.toMatch(/Company number|Address:|Registered office|undefined|null/);
    expect(bare.querySelector('a[href^="mailto:"]')).toBeNull();
  });

  it("R4: lawful bases, with marketing named only where the store asks for consent", async () => {
    const off = section(await renderPrivacy(FULL), "3. How We Use Your Data");
    expect(off).toContain("carry out our contract with you");
    expect(off).toContain("because the law requires it");
    expect(off).toContain("legitimate interest");
    expect(off).toContain("the optional referral cookie only with your consent");
    expect(off).not.toContain("for marketing, and the optional referral cookie");
    cleanup();

    const on = section(
      await renderPrivacy({ ...FULL, marketingConsentEnabled: true }),
      "3. How We Use Your Data",
    );
    expect(on).toContain(
      "your details for marketing, and the optional referral cookie, only with your consent",
    );
  });

  it("R5–R6: the remaining rights, how to ask, and the ICO complaint route", async () => {
    const container = await renderPrivacy(FULL);
    const text = section(container, "6. Your Data Rights");
    expect(text).toMatch(/restrict how we use your data/);
    expect(text).toMatch(/object to our using it/);
    expect(text).toMatch(/portable format/);
    expect(text).toMatch(/withdraw any consent/);
    expect(text).toContain("email privacy@test-store.example");
    expect(text).toContain("We reply within one month.");
    expect(text).toContain("Information Commissioner's Office (ICO)");
    expect(text).toContain("0303 123 1113");
    expect(
      container.querySelector('a[href="https://ico.org.uk/make-a-complaint/"]'),
    ).not.toBeNull();
    cleanup();

    const noEmail = section(
      await renderPrivacy({ ...FULL, contactEmail: null }),
      "6. Your Data Rights",
    );
    expect(noEmail).toContain("To make any of these requests use your data in your account.");
  });

  it("R7: section 7 names every recipient and the transfer safeguards", async () => {
    const text = section(await renderPrivacy(FULL), "7. Who Receives Your Data");
    for (const name of [
      "Stripe",
      "Cloudflare",
      "Neon",
      "messaging service",
      PLATFORM_LEGAL_PROVIDER,
    ]) {
      expect(text).toContain(name);
    }
    expect(text).toContain("United States");
    expect(text).toContain("safeguards UK law requires");
  });

  it("R8: the policy is dated 12 December 2026", async () => {
    const container = await renderPrivacy(FULL);
    expect(squash(container.querySelector("header")?.textContent)).toContain(
      "Last updated: 12 December 2026",
    );
  });
});

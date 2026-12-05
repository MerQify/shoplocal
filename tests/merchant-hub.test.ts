import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { demoStores, merchantApplicationInput } from "@/lib/merchant-hub";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  host: vi.fn(),
  request: vi.fn(),
  decide: vi.fn(),
  list: vi.fn(),
  create: vi.fn(),
  reserve: vi.fn(),
}));

vi.mock("@/lib/auth-rbac", () => ({ requirePlatformAdmin: mocks.auth }));
vi.mock("@/lib/merchant-hub-host", () => ({
  merchantHubHost: mocks.host,
  isMerchantHubRequest: mocks.request,
}));
vi.mock("@/lib/db", () => ({ getPrisma: () => ({}), getPrismaWs: () => ({}) }));
vi.mock("@/lib/config", () => ({ getEnv: () => ({ BETTER_AUTH_SECRET: "fixture-secret" }) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not found");
  },
  redirect: (url: string) => {
    throw new Error(url);
  },
}));
vi.mock("@/lib/repositories/merchant-applications", () => ({
  listMerchantApplications: mocks.list,
  decideMerchantApplication: mocks.decide,
  createMerchantApplication: mocks.create,
  reserveMerchantApplication: mocks.reserve,
}));

import { submitMerchantApplication } from "@/app/merchant-hub/actions";
import MerchantApplicationsPage from "@/app/(admin)/staff/platform/merchant-applications/page";
import { reviewMerchantApplication } from "@/app/(admin)/staff/platform/merchant-applications/actions";

function application() {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    businessName: "Corner Shop",
    applicant: "Example Applicant",
    email: "OWNER@example.com",
    category: "Groceries",
    description: "We sell food and household goods.",
  }))
    form.set(key, value);
  return form;
}

const id = "93c2935d-e727-4e12-b448-15b61d3f453c";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.host.mockReturnValue("shoplocal.merqify.com");
  mocks.request.mockResolvedValue(true);
  mocks.reserve.mockResolvedValue(true);
  mocks.decide.mockResolvedValue(true);
});

describe("public merchant intake", () => {
  it("maps each demo entry to its distinct storefront", () => {
    expect(demoStores.map((demo) => demo.name)).toEqual(["FoodsLocal", "MartLocal"]);
    expect(demoStores.map((demo) => demo.url)).toEqual([
      "https://aheed.merqify.com/",
      "https://srimart.merqify.com/",
    ]);
  });

  it("rejects missing required fields and non-web URLs", () => {
    expect(merchantApplicationInput(new FormData()).success).toBe(false);
    const form = application();
    form.set("website", "javascript:alert(1)");
    expect(merchantApplicationInput(form).success).toBe(false);
  });

  it("uses the same deduplication key for a repeat application", async () => {
    const form = application();
    await expect(submitMerchantApplication(form)).rejects.toThrow("result=received");
    form.set("email", "owner@example.com");
    form.set("businessName", "corner   shop");
    await expect(submitMerchantApplication(form)).rejects.toThrow("result=received");
    expect(mocks.create.mock.calls[0][1]).toBe(mocks.create.mock.calls[1][1]);
  });

  it("refuses other hosts and rate-limited submissions before storage", async () => {
    mocks.request.mockResolvedValueOnce(false);
    await expect(submitMerchantApplication(application())).rejects.toThrow("not found");
    mocks.reserve.mockResolvedValueOnce(false);
    await expect(submitMerchantApplication(application())).rejects.toThrow("result=limited");
    expect(mocks.create).not.toHaveBeenCalled();
  });
});

describe("platform review action", () => {
  it.each([401, 403])("refuses a denied caller (%s)", async (status) => {
    mocks.auth.mockResolvedValue({ ok: false, status });
    await expect(reviewMerchantApplication(new FormData())).rejects.toThrow("not found");
    expect(mocks.decide).not.toHaveBeenCalled();
  });

  it.each(["APPROVED", "REJECTED"])("uses the signed-in reviewer for %s", async (status) => {
    const user = { id: "admin-id", name: "Platform Admin" };
    mocks.auth.mockResolvedValue({ ok: true, user });
    const form = new FormData();
    form.set("applicationId", id);
    form.set("status", status);
    form.set("reviewerId", "untrusted");
    await expect(reviewMerchantApplication(form)).rejects.toThrow("result=saved");
    expect(mocks.decide).toHaveBeenCalledWith({}, id, status, user);
  });

  it("refuses an invalid status and reports a competing decision", async () => {
    mocks.auth.mockResolvedValue({ ok: true, user: { id: "admin-id", name: "Admin" } });
    const form = new FormData();
    form.set("applicationId", id);
    form.set("status", "PENDING");
    await expect(reviewMerchantApplication(form)).rejects.toThrow("result=invalid");
    expect(mocks.decide).not.toHaveBeenCalled();
    form.set("status", "APPROVED");
    mocks.decide.mockResolvedValueOnce(false);
    await expect(reviewMerchantApplication(form)).rejects.toThrow("result=unchanged");
  });
});

describe("platform review page", () => {
  const searchParams = Promise.resolve({});

  it("only queries private applications after platform authorisation", async () => {
    mocks.auth.mockResolvedValueOnce({ ok: false, status: 401 });
    await expect(MerchantApplicationsPage({ searchParams })).rejects.toThrow("/login");
    mocks.auth.mockResolvedValueOnce({ ok: false, status: 403 });
    await expect(MerchantApplicationsPage({ searchParams })).resolves.toBeDefined();
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it("allows a platform admin to open the queue", async () => {
    mocks.auth.mockResolvedValue({ ok: true });
    mocks.list.mockResolvedValue([]);
    const page = await MerchantApplicationsPage({ searchParams });
    expect(renderToStaticMarkup(page)).toContain("No applications to show.");
    expect(mocks.list).toHaveBeenCalledOnce();
  });
});

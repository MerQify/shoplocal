// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { FloatingContact } from "@/components/layout/FloatingContact";

vi.mock("@/lib/db", () => ({ getPrisma: vi.fn(), getPrismaWs: vi.fn() }));

afterEach(cleanup);

/**
 * #1872 R19 — while the contact menu is open, `<html>` carries `data-contact-open`, which the
 * Flash Deals tab hides on (the open menu's buttons would otherwise cover the tab).
 */
describe("FloatingContact data-contact-open (#1872 R19)", () => {
  it("is set while the menu is open and removed when it closes or unmounts", () => {
    const { unmount } = render(
      <FloatingContact
        vendorName="Example Store"
        facebookUrl="https://facebook.com/example"
        instagramUrl={null}
        whatsappNumber={null}
        assistantAvailable={false}
      />,
    );
    const html = document.documentElement;
    const toggle = screen.getByRole("button", { name: /contact and follow/i });
    expect(html.hasAttribute("data-contact-open")).toBe(false);

    fireEvent.click(toggle);
    expect(html.hasAttribute("data-contact-open")).toBe(true);

    fireEvent.click(toggle);
    expect(html.hasAttribute("data-contact-open")).toBe(false);

    fireEvent.click(toggle);
    unmount();
    expect(html.hasAttribute("data-contact-open")).toBe(false);
  });
});

// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { FilterToggleBtn, ProductCatalogLayout } from "@/components/staff/ProductCatalogLayout";

/** #1788 R2–R5 — the staff products filters open in a modal, not a sidebar. */

afterEach(cleanup);

function renderLayout(activeFilterCount = 0, isFiltered = false) {
  return render(
    <ProductCatalogLayout
      activeFilterCount={activeFilterCount}
      isFiltered={isFiltered}
      sidebar={
        <form method="get" action="/staff/products">
          <select name="category" aria-label="Category" defaultValue="all">
            <option value="all">All categories</option>
            <option value="rice">Rice</option>
          </select>
          <button type="submit">Apply filters</button>
        </form>
      }
    >
      <p>Product table</p>
      <FilterToggleBtn />
    </ProductCatalogLayout>,
  );
}

describe("staff products filters dialog (#1788)", () => {
  it("shows the table with no filter form until Filters is pressed", () => {
    renderLayout();
    expect(screen.getByText("Product table")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(screen.queryByLabelText("Category")).toBeNull();
  });

  it("shows the applied-filter count on the button only when above 0", () => {
    renderLayout(2, true);
    expect(screen.getByRole("button", { name: /Filters/ }).textContent).toContain("2");
    cleanup();
    renderLayout(0);
    expect(screen.getByRole("button", { name: "Filters" }).textContent).toBe("Filters");
  });

  it("opens a named modal with the form, and Escape returns focus to the button", () => {
    renderLayout(1, true);
    const trigger = screen.getByRole("button", { name: /Filters/ });
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: /Filters/ });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(screen.getByRole("button", { name: "Apply filters" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Clear all" }).getAttribute("href")).toBe(
      "/staff/products",
    );
    expect(document.activeElement?.textContent).toBe("Close");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("Cancel discards unapplied choices: reopening shows the URL's values again", () => {
    renderLayout();
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    const select = screen.getByLabelText("Category") as unknown as HTMLSelectElement;
    fireEvent.change(select, { target: { value: "rice" } });
    expect(select.value).toBe("rice");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    expect((screen.getByLabelText("Category") as unknown as HTMLSelectElement).value).toBe("all");
  });

  it("hides Clear all when nothing is filtered", () => {
    renderLayout();
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    expect(screen.queryByRole("link", { name: "Clear all" })).toBeNull();
  });
});

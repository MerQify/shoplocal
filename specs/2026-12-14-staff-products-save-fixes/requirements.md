# Staff products save fixes: requirements

Tracking issue #1857.

## Bulk category move

- R1. Run the bulk **Move to Active** action with a destination category. A selected active,
  unrestricted product whose category differs from the destination is planned as `MOVE_CATEGORY`
  and counts towards "will change".
- R2. An active product already in the destination category, or any active product when no
  destination is chosen, stays `NO_CHANGE`.
- R3. On apply, a `MOVE_CATEGORY` product gets `categoryId` = destination. Its `isActive` and
  restriction are untouched. It is reported as updated.
- R4. Apply writes no move in these cases:
  - the destination is not one of this vendor's categories: no move is planned at all;
  - the product changed since it was selected (no longer active, or now restricted): it is reported
    as failed, "changed since you selected it".
- R5. Inactive products keep today's behaviour:
  - `ENABLE` activates them and moves them to the destination;
  - `ENABLE_CLEARING` does the same while clearing a restriction.
- R6. With at least one `MOVE_CATEGORY` entry, the preview's **Confirm & Apply** is enabled.

## Product form

- R7. When `saveProduct` refuses a save, the form re-renders the values that were submitted, not
  the stored product:
  - text, number and select fields;
  - the label checkboxes.
- R8. After a successful save, the form shows the stored (now updated) product, as today.

## Net content

- R9. A blank amount with unit `KILOGRAM`, `LITRE` or `EACH` parses as amount 1 with that unit.
- R10. A blank amount with `GRAM` or `MILLILITRE` is refused on `netContentAmount`, with a message
  saying grams and millilitres need an amount.
- R11. Both blank still means "no net content". A unit-less amount, a non-whole amount and an amount
  below 1 are still refused as before.

## Unit label

- R12. A blank unit label is accepted and stored as an empty string. The input is no longer
  `required`.

## Everything else

- R13. No other bulk action (`DISABLE`, `MARK_UNTRACKED`), restriction rule or product field
  changes behaviour. Existing tests pass unmodified, except those asserting the old
  required-unit-label and unit-without-amount refusals. Those change with R9 and R12.

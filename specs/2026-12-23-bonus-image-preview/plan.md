---
id: bonus-image-preview
title: "Bonus period pictures, 'special occasions' wording, and a shopper preview on /staff/loyalty (plan)"
audience: [dev]
type: spec
status: approved
version: "1.0.0"
updated: 2026-12-23
visibility: internal
summary: "#1913: each bonus period gets an optional picture (upload or Generate with AI, flagged for review like Promotions banners) shown on the Ending Soon bonus card; shopper copy says 'special occasions' instead of 'festive'; /staff/loyalty previews the rewards card and the bonus card from saved settings."
tags: [loyalty, rewards, promotions, staff, images]
related: []
---

# Bonus period pictures, "special occasions" wording, and a shopper preview (plan)

Issue `#1913`. Owner request, 23 Dec 2026, building on `#1908` (bonus periods) and `#1910` (the bonus
card in Ending Soon). Proposal approved the same day with the owner's adjustments: one picture per
period, with both an upload and a Generate with AI option, consistent with the other image fields;
joins the current staging → production release.

## Owner decisions (23 Dec)

- **Wording:** "Silver and Gold bonus rates return during **special occasions**." The same word
  replaces "festive" wherever shoppers or staff read it.
- **Picture:** optional, **one per bonus period**, added on `/staff/loyalty` by **Upload** or
  **Generate with AI**, the way Promotions banners work. An AI picture is flagged for review until
  it is approved, replaced or removed (`#1535`). As with banners, **the flag is for staff only:
  shoppers see the picture as soon as it is saved**, so check it straight away.
- **Admin clarity:** `/staff/loyalty` shows what shoppers see, built from the saved settings.
- **Timing:** this release. It carries a migration, so the staging merge needs owner approval.

## What changes

### Picture per period

- `LoyaltyBonusPeriod` gains `imageKey` (nullable, a relative key, ADR-003) and `imageNeedsReview`
  (default false). Additive migration.
- On `/staff/loyalty`, each listed period shows its picture (or "No picture") and:
  - **Upload picture** (or **Replace picture**): the file is converted to WebP in the browser and
    uploaded with a presigned URL, as Promotions banners are. Saved straight away; not flagged.
  - **Generate with AI**: a picture built from the period's name, saved straight away and flagged
    "AI picture, check it". Uses the store's AI budget for campaign images, with the same refusal
    messages as banners.
  - **Approve picture** (only while flagged) and **Remove picture**.
  - Store admins only, as every other bonus-period control.
- The Ending Soon bonus card, in the panel and in the Shop row, shows the picture in its picture
  box, fitted and never cropped. With no picture, the rewards medallion, as today. A picture change
  changes the card's fingerprint, so a shopper who hid the card sees it again.

### Wording

| Where | Before | After |
| --- | --- | --- |
| Rewards card, off-season | "… bonus rates return during festive periods." | "… bonus rates return during special occasions." |
| Ways to earn (Rewards panel) | "Festive bonus" / "Festive bonus: up to N× points on bigger orders." | "Special occasions" / "Special occasions: up to N× points on bigger orders." |
| `/staff/loyalty` heading | "Festive bonus periods" | "Bonus periods (special occasions)" |
| `/staff/loyalty` tier help | "… during a festive bonus period …" | "… during a bonus period (special occasion) …" |
| Guides | "festive bonus period(s)" | "bonus period(s) (special occasions)" |

Code identifiers (`FestiveBonusCard`, `festiveBonusCard`, CSS hooks) and table names do not change.

### "What shoppers see" on `/staff/loyalty`

A read-only section at the top of the page, shown while loyalty is on:

- **Right now:** the shoppers' rewards card exactly as the Rewards panel renders it today (same
  component, same data).
- **During a bonus period** (only for a store with tiers): the same card as it reads on a bonus day,
  using the active period, else the next one, else a neutral "Special occasion" name.
- **Ending Soon card** (only when a period is active or upcoming): the bonus card as shoppers will
  see it, picture included, its See rewards button shown but inert.

It re-reads saved settings on every load, so it changes after each save. No new settings.

## Deliberately excluded

- A picture anywhere other than the Ending Soon bonus card.
- Previewing unsaved edits.
- Deleting an old picture's object from storage when it is replaced or removed (keys are immutable
  and nothing else references them; the same as Promotions banners today).
- Renaming code identifiers or database tables.

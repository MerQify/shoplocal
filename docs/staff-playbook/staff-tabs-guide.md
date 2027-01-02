---
id: staff-tabs-guide
title: "Staff Daily Operations Playbook"
audience: [staff]
type: runbook
status: approved
version: "2.39.0"
updated: "2027-01-01"
visibility: internal
summary: "How to use every page in the Staff Panel: picking and dispatching orders, managing catalogue products, categories, brands, filters, bundles, promotions, inventory, search dictionary, customer feedback, enquiries & inbox, and runbooks. One section per menu item."
tags: ["staff", "guide", "ui", "fulfillment", "inventory", "catalogue", "synonyms", "feedback", "enquiries", "inbox"]
---

# Staff Daily Operations Playbook

Welcome to the **Staff Panel**. This guide covers every page you can open, one section per menu
item. If a page is not listed here, your account cannot open it — the Store Admin Management Guide
covers the owner-only pages.

The panel's menu is grouped, and you see five groups beside **Overview**:

- **Orders & Fulfilment** — Orders. (Fulfilment and Payment Issues belong to a store admin.)
- **Catalogue** — Products, Live Inventory & Availability, Categories, Brands, Product filters,
  Net content review.
- **Offers & Loyalty** — Promotions, Bundles. (Loyalty and Discount codes belong to a store admin.)
- **Customers & Content** — Customer Feedback, Enquiries & Inbox, Search dictionary. (Customers, Help Centre Answers
  and Help Assistant belong to a store admin.)
- **Insights & Help** — this **Runbook**. (Reports belong to a store admin.)

A sixth group, **Store setup**, is entirely a store admin's: storefront settings, delivery areas,
team access and the AI allowance. You will not see it at all.

## Overview

The **Overview** is the panel's front door. It tells you how many orders are waiting for someone to
act on them, and gives you a card for each page you can reach.

If a card is missing that a colleague has, that is because their account is a store admin and yours
is staff. That is normal and not a fault.

## What the customer is told, and when

So you know what a customer has already heard before you speak to them (`#1554`). The full table is
the [notification matrix](../developer-portal/notification-matrix.md).

| What happened | What the customer gets |
| --- | --- |
| They paid | A confirmation email, with their slot |
| You mark an order **Out for delivery** or **Ready for collection** | An email for each |
| You mark it **Delivered** or **Collected** | A final email, with any points earned |
| You cancel it | A cancellation email whose wording follows the two choices you make when cancelling (see below) |
| Their payment failed | An email saying no money was taken |
| They sent a **Contact us** message | An automatic "we've received your message" email, which promises only that someone will reply |
| They didn't pay for their checkout | Nothing automatic; a store admin may send one from **Abandoned checkouts** |

**Cancelling a paid order** (store admins, at the bottom of the order's page, `#1691`). The
**Reason** you type is for your records only and is not shown to the customer. Two more
choices decide what the customer is told, in the email and on their order page:

- **Who asked for this?** — **Customer asked**, **We couldn't fulfil it** or **Other**.
- **What should we tell the customer?** — **Refunded in full**, **Not refunded yet** or
  **Write my own message**. The last one opens a **Message to the customer** box (up to 1,000
  characters) whose text is sent instead of the standard wording. If you leave it blank, the
  customer gets a short neutral message asking them to reply with any questions.

**Refunded in full** does not refund anything: refund the payment in Stripe first, then choose
it.

Every status change you make also tells the store owner, by email and on Telegram, so there is no
need to message them separately. **Changing many orders at once** sends each customer their own
email and the owner one summary.

## Live Inventory & Availability — `/staff/inventory`

**Purpose:** Keep what the website says is in stock matching what is actually on the shelf. This is
the page you use most, and the one that most directly stops a customer ordering something you cannot
pick.

**Who can access:** Staff and store admins

**What you can do:** Adjust a product's stock quantity, and switch a product on or off for
shoppers. You cannot change a price, a name, a photo or which department a product sits in from
this page — those changes are made under Catalogue (`/staff/products`).

**Typical workflow:** You spot a gap on the shelf during a shift. Search for the product by name,
correct its quantity to what is really there, and carry on. If the item has gone and you know when
it is coming back, set it to zero and give it an **expected restock date** on its Catalogue page
(`/staff/products`), so shoppers see "Back in stock" with that date instead of just "Out of stock".
If you do not expect it back at all, switch it off rather than setting it to zero — a switched-off
product disappears from the shop instead of showing as unavailable.

**Important fields and filters:** There is a single search box that matches on the product name. The
page loads the first 100 products and does not paginate, so **use the search box rather than
scrolling** if you cannot see what you need — a large catalogue will not all be on screen.

**Common mistakes and limitations:** The system already reduces stock automatically when a customer
orders. You do not need to deduct picked items by hand, and doing so will take the count too low.
Only correct a figure when you have physically checked it. Setting a quantity to zero still leaves
the product listed as out of stock; switching it off removes it from the shop entirely.

**Stock tracking and restricted products:** The quantity buttons appear only for products whose stock
is **Tracked**. A product marked **Not tracked** or **Unknown — not for sale** shows that label
instead, because its count means nothing; change how a product is tracked on its Catalogue page. A
**restricted** product shows its restriction under the switch, and switching it on is refused with a
message saying why. The switch goes back to Hidden. Restricted products are reviewed on the
Catalogue page (see "Restricted products" there).

**What happens after changes are saved:** The change is live for shoppers immediately — the
storefront and the product's own page both refresh. There is no separate publish step and no undo,
so re-check a figure before you leave the row.

## Fulfillment & Orders — `/staff/orders`

**Purpose:** Your work queue. This is where paid orders are picked, dispatched and marked delivered,
and where you look up an order when a customer calls.

**Who can access:** Staff and store admins

**What you can do:** Move an order to its next status, move several at once, search past orders, and
open any order for its full history.

**Typical workflow:** Open the page and you land on the **action queue** — only orders that need
someone to do something, newest first. Pick an order, then move it from *Confirmed* to *Out for
delivery*, and to *Delivered* once it arrives. When several orders go out on the same run, tick them
and use the bulk control rather than advancing each one.

**Important fields and filters:** With no filters set, the page deliberately shows **only orders
awaiting action** — delivered and cancelled orders are hidden so the queue stays a worklist. To see
anything else you must choose a status explicitly, including "All statuses". The search box matches
an order number or a customer email. Results are paged 20 at a time, and the page link carries your
current filter with it.

**Unpaid checkouts are hidden (`#1730`):** when a shopper goes to pay and then presses back, changes
their basket or lets the payment link expire, the order is cancelled to give the stock back. Those
**unpaid checkouts** were never paid, so they are hidden from this page by default, even when you
filter by *Cancelled*. Tick **Show unpaid checkouts** and press **Apply** to see them (the address
gains `unpaid=1`). Shoppers no longer see them in *My orders* either.

**Why an order was cancelled:** every cancelled order shows one of these labels, on the list and on
the order's page, and the order page also says whether money was ever taken:

| Label | What happened |
|---|---|
| **Changed at checkout** | The shopper pressed back from the payment page and chose *Change my order* |
| **Payment link expired** | The shopper never finished on the payment page and it timed out |
| **Payment failed** | A bank or other delayed payment failed, or never settled |
| **Checkout abandoned** | No payment page was ever opened for the order |
| **Payment service unavailable** | The payment provider couldn't be reached when the order was placed |
| **Cancelled by store** | A store admin cancelled a paid order (see *Cancelling a paid order*) |
| **Reason not recorded** | An older cancellation from before reasons were recorded |

**Checking it still works (post-ship sanity check, `#1730`).** Last run: 2026-11-22, on staging.
1. Health: `curl -s https://<store-host>/api/health` → `db.ok` is `true` and `commit` is the
   deployed merge.
2. Guest lookup of an unpaid checkout (`/orders/lookup?orderNumber=<number>&email=<email>`) → the
   status reads **Payment not completed** with "Payment not completed. You haven't been charged.",
   and the word "Cancelled" does not appear.
3. As a store admin, `/staff/orders?status=CANCELLED` → unpaid checkouts are absent.
4. Tick **Show unpaid checkouts** → **Apply** → they appear, each labelled with its reason and
   "· not paid" (for example **Payment link expired · not paid**).
5. As a signed-in shopper, **My orders** → no unpaid checkout is listed.

**New orders appear by themselves (`#1435`):**
- **Refreshing:** while the page is open and on screen, it refreshes every 30 seconds, so you do not need to reload it.
- **The notice:** when a paid order arrives after you opened the page, a notice says **"1 new order since you opened this page"** (or "N new orders"). It counts every new *Confirmed* order, whatever filter you are looking at. Press **Dismiss** to clear the count.
- **Sound:** tick **Sound for new orders** to hear a short tone when the count goes up. It is off until you turn it on, and the setting is remembered in this browser only.
- **Customer emails:** each status you set still emails the customer, and the store owner is told too. Bulk changes send the owner one summary, not a message per order.

**Common mistakes and limitations:** An order sitting in *Pending payment* is not yours to advance —
the customer's payment never completed, and there is no control to push it forward. Those are
handled on the Payment Issues page. If a customer says they left the payment page before paying,
they can finish paying themselves: the page they were returned to, and their order's page if they are
signed in, both offer **Continue to payment**. If you filter to a status and then think the store has lost
orders, check the filter first: leaving the queue is an explicit act, so it is easy to forget you are
still in a filtered view. The banner at the top tells you which view you are in.

**What happens after changes are saved:** The status change is recorded immediately with your name
against it and appears in the order's history. The customer sees the new status on their own order
page. Status moves cannot be undone from this page, so read the order number before you act on a bulk
selection.

> **Note on operational rules:** For authoritative guidance on cancellations, payment exceptions, and how fulfilment slots interact with order states, see the canonical [Order & Fulfilment Operations](/staff/runbook/order-fulfilment-core) guide.


## Internal Operational Runbook — `/staff/runbook`

**Purpose:** The guides for running the shop, including this one. Read-only.

**Who can access:** Staff and store admins

**What you can do:** Read the operational guides for your role. Choose a document from the list on
the left and it opens on the right.

**Typical workflow:** You hit something you have not done before — an unusual order, a stock
question — and check the relevant guide here before asking.

**Important fields and filters:** The tabs above the list filter by who a document is written for.
**All** shows everything available to you; **Staff** shows this playbook; **Store admin** shows the
owner's guide, which you can read even though you cannot open all the pages it describes. A tab only
appears when there is at least one document behind it, so the set of tabs you see is the set that
actually has content.

**Common mistakes and limitations:** These documents are guidance, not a live view of the shop —
nothing here shows current stock or orders. If a guide and the actual page disagree, trust the page
and report the guide so it can be corrected.

**What happens after changes are saved:** Nothing is editable here. Documents change when someone
updates them and the site is redeployed.

## Customer data and loyalty

- **Loyalty points** are earned and deducted automatically at checkout. You do not manage them by
  hand, and there is no control on any staff page to adjust a customer's balance.
- **Security.** Customer names, addresses and emails are confidential. Look up a customer's order
  only when you are actively helping them with it.
- **Refunds are not issued from this panel.** If a customer needs money back, escalate to a store
  admin — there is no refund control anywhere in the staff or admin pages.


## Categories — `/staff/categories`

**Purpose:** The departments shoppers browse by, and the subcategories under them.

**Who can access:** Staff and store admins

**What you can do:** Create a department, create a subcategory under a department, rename either,
change its web address, reorder it, and hide it from shoppers.

**Typical workflow:** You reorganise a section of the shop. Create the new department first, then its
subcategories, then move products into them from the Catalogue page.

**Important fields and filters:** The New Category creation form is positioned at the top of the
page above the category list. The tree is **exactly two levels deep** — a department, and
subcategories under it. You cannot nest a subcategory inside another subcategory, and that limit is
deliberate rather than an oversight. Each category's web address must be unique across the shop. The
category list features individual expand/collapse toggle arrows for each department with subcategories,
as well as global **Expand All** and **Collapse All** controls at the top of the list.

**Hiding and showing a department:** Untick **Visible in the shop** on a category's edit page and
save. Shoppers then stop seeing that category everywhere: its page, its subcategories, its
products in search and on their own pages, its slide in the homepage carousel, and its entry in the
header's department list. Nothing is deleted or changed — the products, subcategories and the
promotion stay exactly as they were. Tick the box again and save, and all of it comes back. You do
not have to hide or move the products first: the edit page tells you, beside the checkbox, how many
products and subcategories will be hidden with it.

**Common mistakes and limitations:** Subcategories are grouped hierarchically under their parent
departments, so use the toggle arrows to show or hide nested children. A product that a shopper
already had in their basket before you hid its department stays in that basket. While a department
is hidden, it is still listed on the Promotions page and you can still edit its promotion, but
shoppers do not see that promotion until the department is shown again.

**What happens after changes are saved:** The shop's navigation updates immediately, including the
department list in the header search bar. Products already assigned to a category stay assigned to
it through a rename.


## Icon & Visual Asset Gallery — `/staff/icons`

**Purpose:** Unified visual library to browse, generate, preview, select, and delete category imagery and UI system icons across the store.

**Who can access:** Staff and store admins

**Read-only for staff:** Staff see the gallery read-only, with the note "Only an admin can generate or change visual assets." Only a store admin can generate, activate, deactivate or delete.

**What you can do:** View all generated candidate images for departments and system slots, generate new candidates with AI, inspect high-resolution previews, set active candidates, **deactivate** the active one, and permanently delete obsolete assets. Every preview is shown in the same circle shoppers see.

**Typical workflow:** When refreshing department visuals or system touchpoints, navigate to `/staff/icons`, generate candidate styles, preview them in high resolution, activate the best image, and delete redundant candidates.

**Important fields and filters:** Filter tabs permit switching between All Assets, Category Imagery, System Icons (the 3D icons) and **Flat icons** (the smaller emoji-style icons, stored as `icon:<name>`). Search filters by department name or slot key. The Quick Generator allows picking between Category or System Icon, choosing the target department or slot (grouped under "3D icons" and "Flat icons"; the full list and where each appears is the "Replaceable icon inventory" in the Icon & Visual Asset Standards Guide), and choosing between Studio Photography and 3D Rendered Icon presets.

**Deactivate:** On the active card, or in its preview, **Deactivate** switches the image off without deleting it. The storefront goes back to the built-in artwork (for a department, its icon or illustration), and you can activate the image again later.

**Common mistakes and limitations:** A flat icon replacement only shows where that icon is drawn at 32 px or larger; smaller uses keep the built-in glyph. Deleting an active candidate automatically selects the next most recent candidate or clears the active slot. System slot assignments update touchpoint renders across the storefront instantly.

**What happens after changes are saved:** Selected active images immediately update category cards, navigation scrollers, and touchpoints across the storefront with zero cache staleness.


## Image library — `/staff/image-library`

**Purpose:** A shared library of images for your products and categories. Images in it have been
checked for the right to use them, and stay available for reuse across your catalogue.

**Who can access:** Staff and store admins

**What you can do:** Search the library and filter it by status, preview images, and upload new
ones. A search lists the best matches first: an image whose title holds your words comes before
one that only mentions them in its keywords or description. Only store admins approve or reject an image. A store admin can also reject an image after approving it, with **Reject…** on its card, unless it is in use on a product or category; remove it there first. Anyone with access can assign an approved image
to a product, as its main image or an extra one. Only store admins assign an image to a category.

**Typical workflow:** Upload an image you took or a supplier sent you, giving it a clear title and
saying who owns the rights. It waits as "Pending review". A store admin approves it (or rejects it
with a reason). Then open **Assign…** on the approved image, find the product or category, and
assign it. The image is copied into your store, so the product or category shows it straight away.

**Important fields and filters:** **Title** and **Alt text** describe the image; alt text is what
screen readers announce. **Who owns the rights** is either "We took it or own it" or "A supplier
gave written permission", and you must tick the confirmation before uploading. The **Status** filter
shows all images, or only pending, approved or rejected ones. **Main image** replaces the product's
current main image; **Extra image** adds one after the existing images.

**Common mistakes and limitations:** Only approved images can be assigned, so ask a store admin to
review new uploads. Do not upload photos copied from other websites: you need to own the image or
have written permission. An image already in the library is refused as a duplicate. Images are
resized and converted to WebP in your browser before uploading, and must be under 2 MB after
conversion. An image the library holds in another format is converted in your browser when you
assign it, which can take a few seconds. You cannot delete a library image from here. If the page
says the library isn't set up, this store has no connection to it yet.

**What happens after changes are saved:** An assigned image appears on the product or category
immediately, like any other image you upload. The library records where each image is used. If you
remove that image from the product page or the category's images, the library stops listing it as
used there. A rejected image cannot be assigned.


## Brands — `/staff/brands`

**Purpose:** The brands shoppers can filter by, such as Shan or TRS.

**Who can access:** Staff and store admins

**What you can do:** Add a brand, rename it, and remove one.

**Typical workflow:** You start stocking a new brand. Add it here first, then set it on each of that
brand's products from the Catalogue page. Until at least one product carries a brand, the brand
filter has nothing to show and does not appear to shoppers.

**Important fields and filters:** A brand has a name shoppers see and a web address used in filter
links. Both must be unique within your shop.

**Common mistakes and limitations:** Creating a brand does nothing visible on its own — a brand with
no products behind it is invisible in the shop. The work that makes it appear is setting the brand on
products. Avoid creating near-duplicates ("TRS" and "T.R.S."), because shoppers will see both as
separate filter options. Removing a brand that products use asks you to tick **Also remove it from N
products** first. Those products stay in the shop, with no brand; set a new brand on them from the
Catalogue page if they need one.

**What happens after changes are saved:** The brand becomes available in the Catalogue product form
straight away, and appears as a shopper-facing filter once a product carries it. A removed brand
disappears from the product form, the shop's brand filter, and every product that carried it.


## Product filters — `/staff/attributes`

**Purpose:** Your shop's own filters. A **list** filter, such as Colour, has values (Black, White)
that shoppers tick to narrow the catalogue. A **number** filter, such as Power in watts, holds a
number on each product, and shoppers give a from/to range.

**Who can access:** Staff and store admins

**What you can do:** Add a filter, choosing its type: **Pick from a list** or **Number**, with an
optional unit for a number filter. Rename a filter or change its position, change a number filter's
unit, and choose whether the filter shows on product cards. Add values to a list filter, and rename
a value or change its position. Delete a value or a whole filter.

**Typical workflow:** You want shoppers to filter headphones by colour. Add a filter called Colour,
then add the values Black and White to it. Open each product on the Catalogue page and pick its
colour under **Product filters**. The Colour filter appears in the shop once at least one product
carries a value. For chargers, add a **Number** filter called Power with the unit `W`, then type each
charger's wattage on its product page.

**Important fields and filters:** A filter or value name can be up to 40 characters, and a unit up to
10. A shop can have up to 20 filters, and each list filter up to 50 values. A number can have up to
8 digits and 2 decimal places, and cannot be negative. **Position** sets the order: lower numbers
show first, in the shop and on this page. The short code under each name (for example
`attr_colour`) is the web address shoppers' filter links use. It is fixed when you create the filter
and does not change when you rename it, so links shoppers have shared keep working. **Show on
product cards** puts the filter's value on each product's card in the shop, not only on its product
page.

**Common mistakes and limitations:** A filter's type is chosen when you add it and cannot be changed
later; delete it and add it again as the other type. A number filter has no values list. A filter
shows in the shop only where a product in view carries a value for it, so a new filter with no
products behind it is invisible to shoppers. Each product holds one value per filter, so a product
cannot be both Black and White; list the two colours as separate products instead. Shoppers can
tick several values of one list filter to see products with any of them. **Show on product cards**
is saved with the name and position, so saving with it unticked turns it off. Deleting a value or
filter that products use asks you to tick **Also remove it from N products** first. The products stay
in the shop; they lose only that value.

**What happens after changes are saved:** Changes show on the Catalogue product form straight away.
In the shop, the filter lists, applied-filter chips, product cards and each product's
**Specifications** list follow on their next page load.


## Promotions — `/staff/promotions`

**Purpose:** Department campaign banners — the headline, image and link that front a department.

**Who can access:** Staff and store admins

**What you can do:** Write a campaign headline and subtitle for a department, upload a banner image,
set a link, and schedule when it runs.

**Typical workflow:** You are running a seasonal push on a department. Pick the department, write the
headline, upload the banner, set the dates, and save.

**Important fields and filters:** **Only top-level departments can carry a campaign.** A campaign is
rendered on the department hero, and that only ever displays top-level departments, so there is
nowhere for a subcategory campaign to appear.

**Only Website Storefront promotions appear on the storefront (#1871).** The **Marketing Channel**
field decides it: a promotion saved for **WhatsApp Broadcast**, **Facebook Post** or **Instagram
Promo** is a preview and is not shown anywhere on your site. A discount code it promotes still works
at checkout.

**Common mistakes and limitations:** A campaign's headline and subtitle are free text, so a typo goes
live exactly as typed — read it back before saving. Scheduling a campaign does not switch anything
else off; if two departments both run campaigns, both display on their own pages. The real product
price callout is always shown alongside your campaign copy and cannot be suppressed by it.
**Auto-Generate** (the AI banner button) is reserved for store admins and counts against the store's
daily AI allowance: once that is used up it is refused until 00:00 UTC, and uploading a banner still
works.

**Promotion banners (#1535):** in a promotion's **4. Promotional Banner & Creative** section you can
upload a photo, **Replace photo** or **Remove photo**. **Generate banner with AI** makes a new photo
from what the promotion is for (the product, the bundle's contents or the department) and leaves
your headline and text as they are. **Generate Message and Banner Using AI** rewrites both. An AI
banner is marked **needs review** until you press **Approve banner**, or replace or remove it; then
press **Save changes**, because nothing in this section is kept until you save. Both AI buttons are
for store admins and count against the daily AI allowance.

**Where a promotion appears (#1872, #1896).** Each promotion goes to exactly one of two places. The
shop decides automatically from the promotion's code and dates; there is no switch for it.

- **Ending Soon.** A vertical **Ending Soon** tab sits in the middle of the right edge of the
  **home page only** (#1906), and the panel slides out from it. The same deals also show as an
  **Ending Soon** row on the Shop page (`/categories`), after the WhatsApp banner. Other pages
  (departments, search, products, bundles) show neither the tab nor the panel.
  A promotion is an Ending Soon deal when **all** of these are true:
  - it has a discount code;
  - it has a start date and an end date;
  - its code starts no later than the promotion and **ends no later than it**;
  - it has **14 days or less** left.

  Each deal carries a badge for how soon it ends, counted in whole days (23 hours left counts as
  1 day), and states its exact end in UK time:

  | Days left | Badge |
  | --- | --- |
  | 1 | 🔥 **Last Chance!** (red) |
  | 2-3, and the whole deal runs 72 hours or less | ⚡ **Flash Deal!** (yellow) |
  | 2-3, a longer deal | ⚡ **Hurry, Ends Soon!** (yellow) |
  | 4-7 | 🕒 **Ends Within a Week!** (orange) |
  | 8-14 | ⏳ **Don't Miss Out!** (purple) |

  A deal disappears as soon as its code is switched off, has expired or has no uses left. The
  badges are the same colours for every store.
- **The homepage carousel** shows everything else: promotions without a code, without both dates,
  whose code does not match the dates, or with more than 14 days left (until their last 14 days).
  A carousel promotion that started in the last 3 days carries a **New** badge.

Any target can be an Ending Soon deal: store-wide, a department, a product or a bundle.

**Checking where yours will show.** The list on this page has a **Shows as** line under each
promotion:

| It says | What it means |
| --- | --- |
| **Ending Soon · Last Chance!** (or another badge) | It is in Ending Soon now, with that badge. |
| **Carousel · no discount code** | Attach a code if it is meant to be a deal. |
| **Carousel · no start and end date** | Set both dates. |
| **Carousel · its code stays valid after the deal ends** | The code would outlive the deal, so the time limit would not be true. End the code with the deal. |
| **Carousel · its code starts after the deal** | The deal would show before it can be used. |
| **Carousel · moves to Ending Soon on …** | It qualifies, and joins Ending Soon at that date and time (14 days before it ends). |

**How many deals show, and where (#1896).**

- **Homepage carousel:** at most **12** promotions at a time. Those 12 are your store's 12
  highest-priority live website promotions. Any of them that is in Ending Soon, or is not for that
  customer, is left out, so a customer may see fewer than 12. A **More Deals** card always comes
  last and is not counted in the 12.
- **More Deals card:** shows whenever the carousel shows at least one promotion. Its **See all
  deals** button takes the customer to the Shop page (`/categories`), straight to its **All deals**
  section. That section sits after the WhatsApp banner and the Ending Soon row, and lists every
  other live deal the customer can use, with no limit: first any Ending Soon deals beyond your
  limit (with their badges), then all the rest.
- **Ending Soon (the panel and the Shop page row):** up to your store's **Most Ending Soon deals
  shown** (Storefront settings), **10** unless you change it, anything from **1 to 20**, soonest
  ending first. **Flash Deal!** deals are not counted separately: they are Ending Soon deals with
  that badge, inside the same limit.
- Nothing is lost: a deal beyond the Ending Soon limit, or beyond the carousel's 12, still appears
  in **All deals** on the Shop page.

**What a deal card shows (#1904):** deal cards on the Shop page look and work like product and
bundle cards:
- **Picture:** the same picture box, with your promotion picture fitted inside it, never cropped, so
  text on it stays readable. A deal without a picture shows an offer icon in the same box.
- **Text:** the badges, the headline and summary (two lines each), and the end date if it has one.
- **Button:** at the bottom, with your promotion's own wording, in the same style everywhere.

Everything else is in **Quick View**: the full summary, "Add £X more" and "Excludes items already
on offer and bundles." Shoppers open it like a product's Quick View: the **Quick View** button over
the picture on a computer, the eye button on a phone, or a click on the headline. The deal shown in
the **Ending Soon** panel opens in Quick View too, from its eye button or its headline. Keep the
headline and the first line of the summary meaningful on their own, because that is all the card
shows.

**Checking it still works (post-ship sanity check, `#1904`).** Last run: 2026-12-22 on staging after
PR #1905 (`734e5b9`): steps 1-3 passed on AFC staging (8 deal cards; the ShopLocal hosts have no live
deals); steps 4-7 not yet run.
Quick checks (no browser) first, on a store with live website deals:
1. `curl -s https://<store-host>/categories | grep -c 'data-deal-card'` → at least `1`.
2. `curl -s https://<store-host>/categories | grep -o 'aria-label="Quick view [^"]*"' | head` →
   lines for deals as well as products (a deal's headline after "Quick view").
3. `curl -s https://<store-host>/categories | grep -o 'data-product-grid="" data-density="[A-Z]*"'`
   → the All deals grid uses the store's density, like product listings.

Then in a browser:
4. On a computer, on `/categories`, compare **All deals** with a product row → same card shape,
   picture box and button position; no picture cut off.
5. Point at a deal's picture and press **Quick View** → the same side panel as a product's opens,
   with the deal's full description, end date (if any), terms and its button.
6. On a phone, tap a deal's eye button, then its title → the same panel opens both times.
7. On the home page, open the **Ending Soon** tab and tap the deal's eye button → its Quick View
   opens; press **×** and the Ending Soon panel is still open.

The panel opens by itself once per browser session, on the home page, the only page that shows it
(#1906). Every other page, including the Shop page with its own Ending Soon row, shows no tab.

**Checking it still works (post-ship sanity check, `#1906`).** Last run: 2026-12-22 on staging after PR
#1907 (`e23b110`): health on all three hosts and the AFC Shop row checked; steps 1-3 not yet run. With
at least one live Ending Soon deal, in a new private window:
1. Open the home page and answer the cookie banner → the **Ending Soon** panel slides out by itself,
   with its tab on the right edge.
2. Open the Shop page, a department, a search and a product page → no Ending Soon tab or panel.
3. On the Shop page, scroll past the WhatsApp banner → the **Ending Soon** row (and **All deals**,
   when there are other deals) is still there. A shopper
can hide a deal for the rest of their session. It comes back if you change its headline,
description, picture, badge, button text, link or the code's offer. Changing only its priority,
dates or the active switch does not bring it back.

**What Audience Segment does (#1876).** It decides who sees the promotion, in the carousel and in the
widget alike:

- **All Customers:** everyone, including guests.
- **New Customers Only:** a signed-in customer with no order at this store yet (an unpaid or cancelled
  order does not count).
- **Returning Customers:** a signed-in customer with at least one order here.
- **Loyalty Club Members:** a signed-in customer with a rewards account here, while rewards are switched
  on.

A guest, or anyone the shop cannot recognise, sees **All Customers** promotions only. They are never
treated as a new customer, so a new-customer offer needs them to sign in.

**Codes applied automatically at checkout.** Checkout fills in a promotion's discount code by itself
only for a **Website Storefront** promotion the customer qualifies for under the rules above. A code
the shopper types in, or one from a referral link, works exactly as before, whatever the
promotion's channel or customer type.

**Discount codes never stack on items already on offer (`#1889`).** A percentage or fixed-amount
code takes money off only the basket lines that are not already discounted. A line is skipped when:

- the product shows a **was-price** (its original price is above its current price);
- the line is charged a **multi-buy price** (for example "4 for £18"). Bundles add their products
  one by one at their multi-buy prices, so this is how a bundle's saving is recognised;
- another live promotion **with its own code** targets that product, its department or its bundle.
  A code still works on its own promotion's target, so "20% off Rice" applies to full-price rice.

Skipped lines don't count towards the code's minimum spend either. At checkout the shopper sees
what the code applied to ("on £24.50 of eligible items"), or, when everything in the basket is
already discounted, "This code doesn't apply to items already on offer, multi-buy prices or items
in another promotion." Every code-backed promotion in the carousel and in Ending Soon says
"Excludes items already on offer and bundles." Free-delivery codes are not affected. Checkout fills
in a code by itself only when checkout would accept it for that customer and basket, so a code
below its minimum, already used up by them or out of date is never filled in (`#1891`). Don't
attach a code to a bundle promotion: its products are usually multi-buy priced, so the code would
take nothing off.

The VAT on the order follows the items the code applied to (`#1893`). A code that took money off
only zero-rated food leaves the VAT on a 20% item untouched. Checkout-recovery emails, the
Discount Codes screen and the promotion form all state the rule too (`#1894`): the email adds
"Excludes items already on offer and bundles." and gives its minimum as "£X or more of full-price
items".

**Checking discount codes skip offers (post-ship sanity check, `#1889`, `#1893`, `#1891`,
`#1894`).** Last run: 2026-12-21 on staging after PR #1895 (`7e830db`): steps 1-3 passed on all
three staging hosts (only `staging.aheedfoodcentre.co.uk` had a code-backed deal, and no
code-backed promotion was in any carousel, so step 3 read 0); steps 4-12 have not run. Any other
result: stop and reopen the issue named in that step.

Quick checks (no sign-in):

1. `curl -s https://<store-host>/api/health` → `commit` is the deployed merge, `db.ok` is `true`.
2. `curl -s https://<store-host>/api/promotions/widget` → each code-backed deal has
   `"excludesOffers":true`, and the body has no `"code"` key.
3. `curl -s https://<store-host>/ | grep -c "Excludes items already on offer and bundles."` → at
   least 1 while a code-backed promotion is in the carousel, otherwise 0.

In a browser (a staff login, then the demo customer with Stripe test cards):

4. Make a live store-wide 10% code. As the customer, put a full-price item, an item with a
   was-price, a multi-buy quantity and an item in another coded promotion in the basket, then enter
   the code → only the full-price item is discounted, and the status reads "Code X applied: −£…
   (on £… of eligible items)."
5. Pay with the test card `4242 4242 4242 4242` → the order's discount equals what step 4 showed.
6. A basket of only the was-price item and the multi-buy quantity, with the same code → "This code
   doesn't apply to items already on offer, multi-buy prices or items in another promotion." No
   discount.
7. A basket of full-price items only → 10% of the whole basket, with no "(on … )" text.
8. Open the Rewards panel → the referral terms ("Referral discounts apply to full-price items
   only. …") sit under the "Refer your friends" offer, and again in "Ways to earn".
9. VAT (`#1893`): give the 10% code a £30.00 minimum and put it on a live store-wide Ending Soon deal.
   Fill the basket with zero-rated full-price food worth more than £30.00, plus one 20% item with
   a was-price → the code is applied to the food only, and checkout's "Standard-rated (20%)" VAT
   equals the 20% item's price ÷ 6, untouched by the discount.
10. Pay with `4242 4242 4242 4242` → the staff order page shows the same VAT as step 9.
11. Auto-apply (`#1891`): a new basket worth less than £30.00 of full-price items → checkout shows
    no "Promotion applied" banner, and the code field is empty. Add full-price items until they
    pass £30.00 → the code is filled in and accepted.
12. Stated terms (`#1894`): Discount Codes (`/staff/discounts`) shows the rule under "New
    code", and a promotion's discount-code picker shows "Excludes items already on offer and
    bundles." under it.

Afterwards, set the test codes and promotions inactive and refund the test payments.

**Checking it still works (post-ship sanity check, `#1872`, `#1876`, `#1896`).** Last run:
2026-12-21 on staging after PR #1898 (`01e5771`, Ending Soon): steps 1-3 passed on all three staging
hosts. Only AFC staging had a live coded deal (`TESTFLASH10`, shown as **Last Chance!**, with the
More Deals card, the Ending Soon row and All deals present). The two ShopLocal hosts had no live
promotions, so none of those appeared, as expected. Steps 4-10 have not run. Any other result: stop
and reopen the issue named in that step.

Quick checks (no sign-in):

1. Health: `curl -s https://<store-host>/api/health` → `commit` is the deployed merge, `db.ok` is
   `true`.
2. `curl -s -i https://<store-host>/api/promotions/widget` → `200`, `Cache-Control: private,
   no-cache, no-store, must-revalidate`, and a body `{"promotions":[…]}` (empty when no Ending
   Soon deal is live). Each deal has an `urgency` and an `urgencyLabel`, and no `"code"` key.
3. `curl -s https://<store-host>/ | grep -c "Ending soon deals"` → `0`: the panel is never part of
   the page the server sends.

In a browser (a staff login, then a new private window as the shopper):

4. Make one store-wide **Website Storefront** promotion live for **All Customers**: a code, a start
   and an end 20 hours from now, with the code's dates the same. Its **Shows as** line reads
   **Ending Soon · Last Chance!**. In a new private window on the home page → the cookie banner
   shows and the panel does not. Answer the banner → the **Ending Soon** panel slides out by
   itself, and the deal shows a red **Last Chance!** badge and its end time. Close it and open a
   department, search or product page → no **Ending Soon** tab or panel (home page only, `#1906`).
5. Open the basket, checkout, account and sign-in pages → no tab and no panel.
6. With the panel open, open the basket drawer → the drawer covers the panel. On a phone, the
   basket button stays visible below the panel.
7. As a guest, put an item in the basket and go to checkout → that promotion's code is filled in.
8. Open the Shop page (`/categories`) in a new private window → no tab or panel, and after the
   WhatsApp banner come the **Ending Soon** row (the same deal) and then **All deals** (`#1896`).
9. Set **Most Ending Soon deals shown** to 1 with two deals live → the panel and the row show the
   sooner one, and the other is first in **All deals** with its badge. Set it back to 10.
10. On the home page, go to the last carousel slide → **More Deals**; **See all deals** opens the Shop
    page at **All deals**. Set the test promotions inactive afterwards.

**What happens after changes are saved:** The banner appears on that department's page as soon as its
schedule allows.


### Ending Soon and UK consumer law

**Why the rules above exist.** Every Ending Soon badge ("Last Chance!", "Flash Deal!", "Hurry, Ends
Soon!", "Ends Within a Week!", "Don't Miss Out!") is a claim that the saving is real and **will
end**. If that is not true, the claim is unlawful.

- The [Digital Markets, Competition and Consumers Act 2024, Schedule 20 paragraph 7](https://www.legislation.gov.uk/ukpga/2024/13/schedule/20/paragraph/7)
  bans outright falsely stating that a product, or particular terms, will only be available for a
  limited time. This has applied since 6 April 2025, and the CMA can fine a business directly.
- The CMA's guidance,
  [Unfair commercial practices (CMA207)](https://www.gov.uk/government/publications/unfair-commercial-practices-cma207)
  and
  [Using urgency and price reduction claims online](https://www.gov.uk/government/publications/using-urgency-and-price-reduction-claims-online),
  names the usual ways a time limit becomes false.

The shop enforces the parts the data can prove: every Ending Soon deal has a real code, a real end
date, and a code that stops working at that end date. **"Flash Deal!"** only ever appears on a deal
that runs 72 hours or less in total, because "flash" tells shoppers the whole sale is short; a
longer deal in its last days says **"Hurry, Ends Soon!"** instead. The rest is up to you.

**Never do these with a deal that has shown an Ending Soon badge:**

1. **Extend it, re-date it or move its end later** once it has shown a badge. The end you stated
   must be the real end.
2. **Re-run it, or a deal that is substantially the same, straight after it ends.** Its "Last
   Chance!" would then have been false. Leave a clear gap, and change the offer.
3. **Reissue a code**, or create a new code with the same terms, to keep a "limited" offer going.
4. **Put "flash", "ends soon", "last chance" or "today only" in a carousel promotion's headline,
   description or badge.** Carousel promotions make no time claim, so their text must not either.
5. **Quote a "was" price, or "x% off", against a price that was not genuinely charged** for a
   reasonable time beforehand.
6. **Hide the code's conditions.** A code never applies to items already on offer, multi-buy
   prices or bundles (`#1889`), and the shop says so under every code-backed promotion. Don't
   word a headline or description as if it did ("10% off everything").

**The New badge** is shown automatically for the first 3 days after a carousel promotion starts.
It only says the promotion is new, which is true, so it makes no time claim.

**If you are unsure,** for example about a deal that repeats every week or one tied to stock
running out, ask the store owner before running it. This section is guidance on the shop's own
rules, not legal advice.

## Bundles — `/staff/bundles`

**Purpose:** Curated multi-product deals, such as a weekly meat box or a breakfast set.

**Who can access:** Staff and store admins

**What you can do:** Create a bundle, give it a name and tagline, choose the products and quantities
inside it, upload an image, and control the order bundles appear in.

**Typical workflow:** You decide to promote a weekly box. Create the bundle, add each product with
the quantity a customer receives, add an image, and save.

**Important fields and filters:** Every product in a bundle must already exist in your catalogue. The
quantity is how many of that product the customer gets, not a stock figure. **There is no price field
to set** — the price shown to a shopper is always the live sum of the products' own current prices,
recalculated on every view.

**Common mistakes and limitations:** Because the price is always live, changing a product's own price
changes every bundle containing it immediately, with nothing to review or re-save on the bundle
itself. Removing a product from the catalogue that a bundle still references will leave that bundle
incomplete, and a product going out of stock drops it from the bundle until it returns.

**Bundle photos (#1535):** the **Bundle photo** box on a bundle's page has the same options as a
product's photo. **Upload** (or **Replace photo**) takes your own picture; **Remove photo** takes it
off, and the bundle shows a plain card. Store admins also see **Auto-Generate with AI**: the picture is
described from what is in the bundle (for example "4 × Medium Chicken"). An AI photo is marked
**needs review** until someone presses **Approve photo**, or replaces or removes it. The Bundles list
shows **No photo** and **Photo needs review** against each bundle. Store admins also have **Fill
missing bundle photos** there, which fills up to 10 bundles per click, live ones first. Every AI photo
counts against the store's daily AI allowance, and once that is used up it is refused until 00:00 UTC.
Check each AI photo before approving it: it is a guess by something that has never seen your products.

**What happens after changes are saved:** The bundle appears in the shop's bundle listing
immediately.

**How shoppers see a bundle (#1897):** a bundle card opens in **Quick View** exactly like a product
card: a click on the name, the **Quick View** button over the picture on a computer, or the eye button
in its corner on a phone. The panel shows the bundle's photo, name and tagline, what is in it, its
price and any saving, the same add-to-basket button as the card, and **View full details** for the
bundle's page. Its price is the card's, so it is what checkout charges. Ctrl-click (Cmd-click on a
Mac) or middle-click on the name still opens the bundle's page in a new tab. On the bundle's own page
the card has no Quick View.

**Checking it still works (post-ship sanity check, `#1897`).** Last run: 2026-12-22 on staging after
PR #1901 (`0d27844`): steps 1-3 passed (no bundle on sale on aheed-staging); steps 4-7 not yet run.
Quick checks (no browser) first:
1. Health: `curl -s https://<store-host>/api/health` → `db.ok` is `true` and `commit` is the
   deployed merge.
2. `curl -s https://<store-host>/bundles | grep -o 'aria-label="Quick view [^"]*"'` → one line per
   bundle shown on the page (none if the store has no bundle with stock).
3. `curl -s https://<store-host>/bundles/<slug> | grep -c 'aria-label="Quick view'` → `0`: the
   bundle's own page has no Quick View.

Then in a browser, on a store with at least one bundle on sale:
4. On a computer, point at a bundle's picture on `/bundles` and press **Quick View** → the panel
   shows the bundle's contents, the same price as the card, and its add-to-basket button.
5. Press that button → the basket count rises by the bundle's number of items.
6. On a phone, tap the eye button on a bundle card, and then tap a bundle's name → the same panel
   opens both times; **View full details** opens the bundle's page.
7. Remove the test items from the basket → the basket is back to its count before step 5.






## Catalogue — `/staff/products`

**Purpose:** The list of everything your shop sells, and the place where products are created and
edited. This is the record of the product; the day-to-day stock figure lives under Inventory.

**Who can access:** Staff and store admins

**What you can do:** Add a product, edit its name, description, price and unit label, record its net
content so the shop can work out a real price per kilo or litre, set its department, choose its
brand, mark dietary and provenance flags, feature it on the homepage, and manage its photographs.
Where the image library is set up, a product's page also has **Choose from library**: it lists
approved library images with the closest matches to the product's name, brand and department first,
and you can search again, pick one, and use it as the main image or an extra one.

**Typical workflow:** A new line arrives. Create the product, fill in name, price and unit label,
add the net content if the item is sold by weight or volume, choose the department it belongs in,
upload a photo, then set its opening stock. After that, staff keep the stock figure current from the
Inventory page and you only return here when something about the product itself changes.

**When shoppers see a change:** You see a change straight away, and so does any signed-in shopper.
Someone who is **not signed in** and has not used the cart may see the previous price, stock or
photo for **up to 10 minutes**, because those pages are kept briefly at Cloudflare so search engines
don't keep the database awake. Adding to the cart and checking out always use the live price and
stock. To check a change as a new visitor would see it, wait 10 minutes before opening it in a
private window.

**Important fields and filters:** Price is entered in pounds and pence. The unit label is what the
shopper sees next to the price, so make it match how you actually sell the item. **Net content
amount** and **Net content unit** are the pair that matter for pricing law: fill both in — for
example `500` and `Grams` — and the shop works out the price per kilogram itself and shows that
instead of your unit label, so it can never drift from the price you charge. Leave them empty and
nothing changes: the product goes on showing the unit label you typed. The amount is a whole number
in the unit you pick, so enter half a kilo as `500` grams rather than `0.5` kilograms. For loose
produce priced by weight, choose `Kilograms` and leave the amount empty: an empty amount with
kilograms, litres or each counts as 1, so "per kg" is exactly what the shop shows. Grams and
millilitres always need an amount. The unit label itself is optional. If a save is refused, the
message says which field to fix and everything you typed stays on the form. **Expected
restock date** is optional: give the day you expect an out-of-stock product back, and shoppers see
"Back in stock" with that date on the product card, the quick view and the product page. It shows
only while stock is zero, and only until that date has passed, so a date you forget to clear never
tells a shopper something stale. Clearing the field removes it. **Unlike the
shop itself, this list shows switched-off products too** — that is deliberate, because otherwise you
could never find a product to switch back on.

**Common mistakes and limitations:** A product must be assigned to a department, and it can sit in a
top-level department or in one of its subcategories. Both are valid, so check you have picked the one
shoppers will browse. Marking a product as HMC certified requires the certificate reference and
verification date; the flag cannot be set without them, and that is intentional. Net content is
all-or-nothing — an amount with no unit, or a unit with no amount, is refused with the field marked,
because neither half prices anything on its own. It also describes **one** pack: a 1kg bag and a 5kg
bag are two separate products here, not two sizes of one. Switching a product off hides it from
shoppers but does not delete it or affect orders already placed. **Auto-fill Missing Images** and
the product photo's AI generate button count against the store's daily AI allowance. Once it is used
up, generation is refused until 00:00 UTC, and the products it skipped stay in line for the next
run. Uploading a photo yourself is never affected.

**A product that arrives switched off:** Some products are added in bulk with no stock and switched
off, for example the Fish range or a catalogue imported from a spreadsheet. They appear in this
list, but shoppers cannot see them. To put one on sale:

1. Check its price is what you will charge, and add a photograph.
2. Choose its **Stock tracking** on its page here, and set a quantity if it is Tracked.
3. Tick **Visible in the shop**.

Until you do, it stays hidden, so nothing is offered at a price you have not confirmed. An imported
product's stock starts as **Unknown — not for sale**, and stays unbuyable until someone chooses
Tracked or Not tracked.

**Stock tracking:** Every product has one of three settings, on its page under Price & stock.

- **Tracked:** it sells while its stock count is above zero, and orders reduce the count.
- **Not tracked:** it sells without any count, and orders leave the count alone. Use this when the
  shop does not keep stock figures in this system.
- **Unknown — not for sale:** shoppers see it as out of stock.

Changing the setting never changes the stored count, so switching back to Tracked restores the last
figure. The **Stock** filter above the list finds each group.

**A price of £0.00 makes the product out of stock.** A product can't be sold for nothing, so saving
it with a price of 0.00 sets its stock tracking to Tracked and its stock count to 0, whatever you
entered. The save message says so. To sell it again, set a price and a stock count, then save.

**Restricted products:** A product can carry a restriction, shown as a red label in the list and in
the **Restriction** section at the foot of its page. A restricted product is always hidden. The
**Restriction** filter above the list finds them.

- **Prohibited — cannot be sold** and **Age-restricted — cannot be sold online yet:** these cannot
  be made available by anyone, on any page. The page explains why and offers no switch.
- **Not deliverable** and **Needs review:** only a store admin can make these available. They tick
  the confirmation that the product is legally sellable and can be fulfilled, and give a reason,
  then press **Clear restriction and make available**. The product goes on sale immediately.
  Staff accounts see the restriction but no control.
- **Restricting a product:** a store admin can restrict a product, or make an existing restriction
  stricter, from the same section. It hides the product immediately. A restriction can never be
  made less strict there; the only way back is the confirmed clear above.
- **History:** every restriction change is listed under **Restriction history** on the product's
  page, with the time, who made it (or "Import"), where it was made and the reason given. Entries
  cannot be edited or removed.

**Changing many products at once:** Tick products in the list (or **Select all on this page**;
choose 50 or 100 under **Per page** to work through a large catalogue faster), choose an action under
**With selected**, and press **Preview**. The actions are:

- **Make available**
- **Hide**
- **Mark stock as not tracked**

The preview says how many will change, and **lists every restricted product by name**. Those that
**will be skipped** are hard-blocked, or restricted products in a staff account. Those made
available **only if you confirm** are a store admin's Not deliverable and Needs review products,
which need the same confirmation and a reason as on a product's page. Press **Apply** to go ahead,
or **Cancel**. Apply re-checks every product at that moment, so nothing a single change would refuse
gets through in bulk. Afterwards a summary lists what was updated, what was skipped and why, and
anything that failed because it changed after you selected it. Hiding or marking stock as not
tracked never removes a restriction or makes a product visible.

**Moving products to another category:** choose **Move to Active**, pick the category in the
destination list next to it, and press **Apply action**. Products that are already live move to that
category and count as a change in the preview; products already in that category are left alone,
and switched-off products are switched on and moved.

**Finding products in a large catalogue:** The search box has its own row at the top. It finds a
product by any part of its **name**, its **PLU** (the till number on a shelf label or POS printout),
or its **barcode**. Press **Filters** (at the end of the Quick views row) to open the filters in a
window over the list, so the table keeps the whole width of the page. The filters narrow the list by
status, category, **brand**, restriction, stock and **Needs attention**, and **Sort** orders it by
newest (the default), name, **brand**, or price either way. The brand filter has a **No brand**
choice for products that still need one, and the brand sort puts products with no brand last. Press
**Apply filters** to use them, **Cancel** (or Escape) to close the window without changing anything,
or **Clear all** to start again. The Filters button shows how many filters are on, and a line beside
it says which, for example "Category: Rice & Grains · Brand: Tilda", with its own **Clear all**. The
**Quick views** under the search box open the five worklists in one click, and a second click turns
one off:

- **Price needed (£0):** products with no price yet. They cannot go on sale until they have one.
- **Ready to switch on:** hidden products that have a price and no restriction.
- **No photo:** products shoppers would see without a picture.
- **Image needs review:** products whose photo was found or generated automatically and has not been
  checked yet. Work through it with the quick view below.
- **Low stock:** tracked products with at least one left but no more than their low-stock number.
  A product with none left is out of stock, not low.

**What each row shows:** the name, any labels (Hidden, Price needed, restriction, **Out of stock**,
**Low stock**, Stock unknown), the category, brand, pack size and PLU, the price with any offer, the
**price per kg, litre or 100 g** when the pack size is known, and how stock is kept. A tracked product
also shows its low-stock number ("Tracked · Low at 3").

**Low-stock alert (store admins):** The box above the list sets the store-wide low-stock number. A
new product, an import and a first stock count all start at it. Change it and press **Save default**:
every product still on the old number moves to the new one, and the message says how many moved. A
product you gave its own number on its page keeps it. Staff accounts see the number but cannot
change it.

The page bar sits **above and below** the list. It shows the page you are on, how many pages there
are, and which products are showing out of how many ("Page 3 of 63 · Showing 51–75 of 1,560
products"). Use the page numbers or Previous/Next; on a list longer than seven pages you can also type a page
number and press **Go**. Every page keeps your
search, filters and sort. **Per page** offers 25, 50 or 100. A product carrying **Price needed** in
red has a price of £0.

**Updating stock counts for many products:** Every row has a **Qty** box on the right. It is blank
for a product whose stock is not tracked. Either type a new count into any rows, or tick rows, enter
a number under **Set selected to** and press **Apply to selected**. Changed boxes are highlighted,
and the button counts them ("Save 3 quantities"). Press it to save them all at once, or press
**Discard changes**. Entering a count, including 0, switches the product to **Tracked**, the same as
on the Inventory page. Counts must be whole numbers from 0 to 100,000. If any box is not, nothing is
saved and the message names the value to fix. A row whose count is already that number is left
alone. Every change is written to the stock audit log.

**Checking and fixing photos from the list:** The **Image** column shows each product's main photo.
A product with no photo shows **No photo**, and one still to be checked carries a **Needs review**
strip. Click or tap a photo (or tab to it and press Enter) to open the **quick view**: the photo
large, with the product's name, category and where the photo came from. From there:

- **Approve image** marks the photo as checked, and the Needs review strip goes.
- **Choose from library** searches the approved photos in the image library, starting with the
  product's name. Pick one to make it the main photo.
- **Generate with AI** makes a new picture and shows it before anything changes. It counts towards
  the store's daily AI allowance; when that is used up, the message says so and nothing is made. A
  store admin can press **Use this image** to make it the main photo. In a staff account the picture
  is saved to the image library for a store admin to approve, and the product keeps its photo.

Press **Close** or Escape to go back to the list.

**Checking before you save:** Every change from the bar at the bottom of the list now shows a
**confirmation** first: how many products, and each product's current value and new value
("3 → 10", "Halal: No → Yes"). Press **Apply** to save exactly that, or **Cancel** to change
nothing. Your ticks and typed values stay as they were. This covers stock counts, the low-stock
alert, labels and visibility, and prices. **With selected** keeps its own preview, described above.
A long list shows the first 50 products and how many more; all of them are saved.

**Changing prices for many products:** Press **Change prices** above the list, or **Change price**
in the bar after ticking products. Choose how to change the price:

- **Set price to (£)**, for example 2.49.
- **Increase by (£)** or **Decrease by (£)**, for example 0.50.
- **Increase by (%)** or **Decrease by (%)**, for example 10. A percentage is rounded to the nearest
  penny: £2.49 plus 10% is £2.74.

Then choose what it applies to: **Selected items** (the ticked rows), or **All items matching the
current filters**, which uses the same search and filters as the list and shows how many that is.
It works on up to 2,000 products at once; narrow the filters if there are more. Press **Preview
changes** to see every product's current and new price. Nothing changes until you press **Apply**.

The preview warns about products that need a second look, and the **Apply** button counts them
("Apply to 40 items (6 with offers or promotions)"):

- **On offer, was £X:** the product shows a was-price. If the new price is the same as or higher
  than the was-price, it says **offer ends** and the was-price is removed, because the offer would
  no longer be true.
- **Multibuy:** the product has a deal such as "3 for £5". It says **no longer a saving** when three
  at the new price would cost no more than the deal.
- **In promotion** or **In bundle:** the product appears in a promotion banner or a bundle that is
  running now.

Multibuy deals, promotions and bundles themselves are not changed. A product whose new price would
be £0.00 or less is listed under **Will be skipped**, and the rest are still changed. If any price
changed after you pressed Preview (someone else saved it), nothing is saved and you are asked to
preview again.

**What happens after changes are saved:** The change is live immediately — the storefront, the
department listing and the product's own page all update. Existing orders are unaffected: they keep
the price and details captured when the customer ordered.

**Checking it still works (post-ship sanity check, `#1786`, `#1788`).** Last run: 2026-11-30, on
production (commit `73acb07`).
1. Health: `curl -s https://<store-host>/api/health` → `db.ok` is `true` and `commit` is the
   deployed merge.
2. Open `/staff/products` → the table fills the width, with no filter sidebar and no "Show filter
   sidebar" bar, and the photo column is headed **Image**.
3. Press **Filters** → a window opens with every filter. Change one and press **Apply filters** →
   the list narrows, the button shows a count, and the applied filters are named beside it. Press
   **Filters** again, change something and press **Cancel** → nothing changes.
4. Click a photo → the quick view opens with **Approve image**, **Choose from library** and
   **Generate with AI**. Escape closes it.
5. Choose **Needs attention → Image needs review** in Filters → only products with a Needs review
   strip are listed.
6. Tick two products → **Change price** → **Increase by (%)** 10 → **Preview changes** → each row
   shows current and new price, rounded to the penny. Press **Cancel**: nothing is saved.
7. Tick a product, type a new count in **Set selected to**, press **Apply to selected**, then
   **Save 1 quantity** → a confirmation lists "old → new" before anything saves. Press **Cancel**.
8. On a phone (or a 390px-wide browser), repeat steps 3 and 4 → the windows open as sheets from the
   bottom, fully on screen, and the page does not scroll sideways.





## Search dictionary — `/staff/search-synonyms`

**Purpose:** Teach the shop's search that two words mean the same thing, so a shopper typing
*bhindi* reaches okra.

**Who can access:** Staff and store admins

**What you can do:** Add a synonym by hand, edit or remove one, and approve or reject the entries the
system proposes from searches that found nothing. Generating new AI proposals from recent searches
is reserved for store admins.

**Typical workflow:** You notice customers searching for a word your product names do not use. Add
that word as an alias pointing at the term your catalogue actually uses. Periodically, review the
proposed entries and approve the ones that make sense.

**Important fields and filters:** An entry maps an **alias** (what the shopper types) to a
**canonical** term (what your catalogue calls it). Approved entries **widen** a search: the shopper's
own word always stays in the query, so an entry can add results but can never silently replace what
they asked for.

**Common mistakes and limitations:** A synonym pointing at a word that appears in no product name
does nothing. Proposals come from real failed searches and are suggestions, not facts — read each one
before approving, because an incorrect mapping will surface products a shopper did not ask for.
Generating AI proposals counts against the store's daily AI allowance; once it is used up the button
is refused until 00:00 UTC, while adding entries by hand keeps working.

**What happens after changes are saved:** Approved entries affect shopper searches immediately;
rejected proposals are removed from the queue.




## Net content review — `/staff/net-content`

**Purpose:** Check the pack size (net content) an AI suggested for a product before it is saved.
The shop works out the price per kg, per litre or per item that shoppers see from this value, so a
wrong one shows a wrong price.

**Who can access:** Staff and store admins

**What you can do:** For each suggestion, accept it as it stands, correct the amount or unit and
save your corrected value, or reject it. The page also shows a pilot summary: how many suggestions
were accepted, corrected, rejected or unanswered, how often the suggestion agreed with the
product's unit label, how long the AI took and which AI model made them.

**Typical workflow:** A store admin presses **Suggest net content** at the top of the page. Only
store admins see this button; staff see a note instead. One click asks the AI about at most 10
products that have no pack size and have never been asked about before, and a line under the
button says how many got a suggestion, how many got no answer and how many failed. Click again for
the next 10. Then, for each suggestion, read it and the text the AI quoted as its evidence, compare
it with the packaging if you can, and accept, correct or reject it. If it quoted a photo, the photo
is shown beside it.

**Before the AI, fixed rules (#697):** each click first reads every pack size that is certain,
free and without AI. That means a single fixed size in the product name ("Squid Block – 2kg"), or a
unit label pricing the product per kg at exactly its price ("£6.49 / kg", read as 1 kg). These rows
show the model **rules (no AI)** and still wait for your Accept. The rules deliberately skip a weight
range ("500–800g"), a minimum ("800g+") and "Pack of 2" beside a single weight; those go to the AI
or to you, because the real pack size is not certain.

**Important fields and filters:** **Suggested** is the pack size, with the price shoppers would
see. **Confidence** is the AI's own estimate, not a guarantee. **From the product name / unit
label / description / photo** shows where it found the value, with the exact text it quoted. The
AI also reads the start of the product's description, so a size written only there can be
suggested; when it quotes the description, check the quoted text really is this product's pack
size. The coloured badge
compares the suggestion with the price written in the unit label: **Matches** is reassuring,
**Does NOT match** means look carefully, and **can't be checked** means the label states no size or
price per kg.

**Common mistakes and limitations:** The AI never changes a product by itself, and it is not given
a pack size for products where one does not apply (such as an electrical item sold singly): those
get no suggestion and stay without a value. Accept and Save refuse if the product already has a
net content — change it on the product's own page instead. The AI only reads photos that staff
uploaded or confirmed as a real photo of the pack (**Confirm real photo** on the product page);
AI-generated and automatically matched images are never used. **Suggest net content** counts
against the store's daily AI allowance; once it is used up the button is refused until 00:00 UTC, and
reviewing the suggestions already waiting keeps working.

**What happens after changes are saved:** Accepting or saving writes the net content to the
product straight away, and shoppers see the derived unit price and the product appears under the
pack-size filter. Rejecting changes nothing on the product; the suggestion leaves the queue either
way.




## Customer feedback — `/staff/feedback`

**Purpose:** Read and approve the feedback customers leave about the shop, so the approved ones
appear on the shop's home page.

**Who can access:** Staff and store admins

**What you can do:** Read every piece of feedback, approve one so it appears on the home page,
reject one so it does not, un-approve one you approved earlier, approve everything waiting in a
single click, and write an internal note against any of them.

**Typical workflow:** Feedback waiting to be checked is listed first. Read it, then approve it or
reject it. If you later change your mind about one you approved, un-approve it and it disappears
from the home page again.

**Important fields and filters:** Each entry shows the star rating, the customer's first name and
surname initial, what they wrote, and when. **Verified customer** means that person had an order
marked delivered or collected when they wrote it — it is added automatically and cannot be set by
hand. The status is **PENDING** (waiting for you), **APPROVED** (on the home page) or **REJECTED**
(not shown). The internal note is for your team only and is never shown to the customer or on the
shop.

**Common mistakes and limitations:** You cannot write feedback for a customer, and you cannot edit
what one of them wrote — you can only decide whether it appears. That is deliberate: publishing
words a customer did not write would be inventing a review.

**Reject spam, abuse, anything containing someone's personal details, and anything unrelated to the
shop — but not simply because it is critical.** A one-star review that describes a real experience
is honest feedback and belongs on the site. Publishing only the flattering ones makes the whole
section misleading, which is worse for trust than a low rating.

**What happens after changes are saved:** Approving publishes it to the home page and rejecting or
un-approving removes it, both straight away. If a customer edits feedback you already approved, it
comes back to you as **PENDING** and disappears from the home page until you check it again — so
what is published is always something a person has read.


## Enquiries & Inbox — `/staff/enquiries`

**Purpose:** Read, reply to and resolve customer messages in one place: messages sent through the
storefront **Contact us** form (`/contact`), and emails sent to the store's own receiving addresses
(the ORDERS and SUPPORT addresses set up in Client Setup).

- **Situation:** Customers reach the store through the Contact us form and by emailing the store's
  addresses. Both normally land in a shared mailbox outside the platform.
- **Complication:** In a shared mailbox, staff cannot see whether a colleague has already answered,
  and a reply from a personal address does not come from the store.
- **Question:** How do staff see every message, avoid answering twice, and reply as the store?
- **Answer:** **Enquiries & Inbox** keeps a record of each message, the replies sent from it, and
  whether it is still open. Replies go out from the store's sender address.

**Who can access:** Staff and store admins.

**What you can do:**

1. **Filter and search:** switch between **All Messages**, **OPEN**, **REPLIED** and **RESOLVED**,
   and search by customer name, email, order number, subject or message text. The counter at the top
   shows how many messages are open and how many are listed in total. The page lists the 100 newest
   messages.
2. **Read a message:** each card shows its status, where it came from (**Contact Form** or
   **Inbound Email**) and its type, the sender's name, email and phone (if given), the store
   address it was sent to (inbound email only), any order number, and the full message.
3. **Reply:** click **Reply to Customer**, write your answer, and click **Send Email Reply**. The
   email goes only to the customer who sent the message, from the address shown at the top of the
   page ("Outgoing replies are sent as ..."). Every reply you send is listed on the card with who
   sent it and when; a second reply is added below the first and never replaces it.
4. **Resolve or reopen:** click **Mark Resolved** when nothing more is needed, or **Reopen** to
   put a resolved message back in the OPEN list.

**Typical workflow:**

1. Open the **OPEN** tab. Handle **COMPLAINT** and **ORDERS** messages first, then **SUPPORT** and
   **ENQUIRY**.
2. If the card shows an **Order #** badge, look the order up in **Orders** (`/staff/orders`) before
   you reply. On a contact-form message the order number is the one the customer typed; check it
   belongs to them.
3. Reply from the card. If you need to send an attachment or copy someone in, reply from the
   store's shared mailbox instead, then come back and click **Mark Resolved**.
4. Click **Mark Resolved** once nothing more is needed.

**Important fields and filters:**

| Badge | Comes from | Types you will see |
| --- | --- | --- |
| **Contact Form** | A shopper submits `/contact`. Recorded once the form has been accepted; spam caught by the form's hidden trap is not recorded. | **COMPLAINT** or **ENQUIRY**: whichever the shopper chose. |
| **Inbound Email** | Someone emails one of the store's receiving addresses. The store's email Worker forwards it as usual, then records it here. | **ORDERS** or **SUPPORT**: the purpose of the address it was sent to. |

| Status | Meaning | What you can do next |
| --- | --- | --- |
| **OPEN** | New, not yet answered. | Reply (it becomes **REPLIED**) or **Mark Resolved**. |
| **REPLIED** | At least one reply has been sent from this page. | Send another reply, or **Mark Resolved**. |
| **RESOLVED** | Closed. | **Reopen** (back to **OPEN**), or send another reply. |

**Common mistakes and limitations:**

- **A sent email cannot be recalled.** Check the customer's details and order before you send.
- **"Email not sent: ..." means nothing was sent and nothing was recorded.** Two cases:
  - On the staging site, mail only goes to an approved list of test addresses, so a reply to anyone
    else is refused with this message.
  - Outside staging, it can mean email sending is not set up yet.

  The message stays as it was; nothing is lost.
- **Inbound email only appears once the store's addresses are routed to the email Worker.** Until
  the platform team adds that routing in Cloudflare, emails still reach the shared mailbox but do not
  appear here. Contact-form messages appear either way.
- **Only the text of an inbound email is shown**, up to 4,000 characters, with formatting removed.
  Attachments are not shown here. Open the shared mailbox to see them.
- **Replies from the customer** go to the store address they first wrote to (or to the store's
  sender address for a contact-form message). They appear here as a new **Inbound Email** message
  only when that address is routed to the email Worker.
- **The same email can occasionally appear twice** if the mail system delivers it twice. Resolve
  the duplicate.
- **Resolve without replying** only when the message was handled another way (phone, the shared
  mailbox) or is spam or an automatic message.
- **Replying from personal Gmail:** If staff prefer replying directly from their personal Gmail inbox rather
  than the Staff Panel, they must configure Gmail's "Send mail as" once (see the *Replying and sending as your
  store from personal Gmail* guide in the Store Admin Guide). Each staff member needs their own Google App
  Password, as Google Groups does not provide shared SMTP sending.

**What happens after changes are saved:**

- **Send Email Reply:** the email is sent first. Only if it was actually sent is your reply saved
  on the card (text, your email address, the time) and the status set to **REPLIED**.
- **Mark Resolved / Reopen:** the status changes straight away and the open counter updates.

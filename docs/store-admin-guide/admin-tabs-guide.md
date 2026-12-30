---
id: store-admin-tabs-guide
title: "Store Admin Management Guide"
audience: [store-admin]
type: runbook
status: approved
version: "2.37.0"
updated: 2026-12-23
visibility: internal
summary: "How to use every owner-only page in the Store Admin Panel: discounts, loyalty, storefront configuration, delivery areas, reports, customers, payment issues, and team access."
tags: ["admin", "guide", "ui", "configuration", "vendor", "payments", "team"]
---

# Store Admin Management Guide

This guide covers every page reserved strictly for a **store admin**, one section per menu item.
Pages accessible to both staff and admins — such as Products, Categories, Brands, Bundles,
Promotions, Live Inventory & Availability, Orders, Enquiries & Inbox, Search dictionary moderation,
and the Runbook — are described in the Staff Daily Operations Playbook rather than repeated here.
You can open all of those as well (generating new AI proposals within Search dictionary remains an
admin-only capability). On **Products**, only a store admin can press **Use this image** to make a picture generated in the photo quick view the main photo; a staff account's picture waits in the image library for you to approve.

The menu is grouped. You see six groups beside **Overview**: **Orders & Fulfilment**,
**Catalogue**, **Offers & Loyalty**, **Customers & Content**, **Store setup** and
**Insights & Help**. Staff see five of them — **Store setup** is entirely yours.

**Two things this panel does not do, so you are not looking for a control that is not there:**

- **There is no refund control anywhere in this panel.** Refunding a customer is done directly in
  your payment provider's own dashboard, outside this application. Nothing here will move money back
  to a customer, and nothing here records that you did.
- **Role grants do not send an invitation email.** You can pre-provision a colleague by entering their
  email address on the Team & Access page even before they have signed in, and their role takes effect
  immediately when they sign in with Google or email — but the system does not send them an automatic
  onboarding email, so let them know directly once you have granted access.



## Which emails and alerts are sent, and when

The full table, with duplicate guards and code locations, is the
[notification matrix](../developer-portal/notification-matrix.md). In short:

| When this happens | The customer gets | You get (email) | You get (Telegram) |
| --- | --- | --- | --- |
| An order is paid | Confirmation | "New order" | "New order" |
| Out for delivery, ready to collect, delivered, collected | An update for each | Yes | Yes |
| You cancel an order | Cancellation (charge not yet refunded) | Yes | Yes |
| A payment fails | "No money has been taken" | "Payment failed" | Yes |
| A checkout expires | Nothing automatic | No | No |
| You press **Send reminder** on an abandoned checkout | "Your basket is waiting" (marketing, opted-in only) | No | No |
| A Contact us message arrives | "We've received your message" | Yes | "Enquiry" or "Complaint" |
| Someone creates an account | Verification email | No | "New account" |
| Someone signs up with an email that already has an account | "You already have an account" (sign in or reset password); the screen never says the account exists | No | No |

**How the customer emails look.** Every customer email uses your store's mark, name and brand
colour, shows the key facts (order number, slot) in a highlighted panel, has one clear button, and
ends with your address and a small "Powered by MerQify" line. Each one also has a plain-text
version for mail apps that prefer it. Your mark and colours come from your branding settings, so
updating them updates the emails too.

**Your email** goes to the forward-to of your **Orders** receiving address (else **Support**).
**Telegram** goes to the chats in **Order alerts**. Both are set by your platform admin in Client
Setup. Without them you get nothing, even though the customer still gets their emails.

### Replying and sending as your store from personal Gmail

Staff can reply to customer messages directly from the Staff Panel at **Enquiries & Inbox** (`/staff/enquiries`), which sends from the store's verified address automatically. If staff or store users also need to send or reply to emails as `info@...` directly from their personal Gmail account or a shared Google Group, they can configure Gmail's built-in **Send mail as**:

#### Step 1: Create a Google App Password (1 minute)
1. Go to your [Google Account Security Settings](https://myaccount.google.com/security).
2. Ensure **2-Step Verification** is turned ON.
3. Search for **App Passwords** (under 2-Step Verification).
4. Create a new App Password:
   - **App name:** `Store Email`
   - Click **Create**.
5. Copy the 16-character password displayed (e.g. `abcd efgh ijkl mnop`).

#### Step 2: Add your store address to Gmail ("Send mail as")
1. Open [Gmail](https://mail.google.com/) on desktop.
2. Click the **Gear icon** (top right) → **See all settings** → **Accounts and Import**.
3. Under the **Send mail as** section, click **Add another email address**.
4. In the pop-up window:
   - **Name:** Your store name (e.g. `Aheed Food Centre`) or staff member name
   - **Email address:** Your store address (e.g. `info@aheedfoodcentre.co.uk`)
   - **Treat as an alias:** **Uncheck** this box.
   - Click **Next Step**.
5. Enter the SMTP settings:
   - **SMTP Server:** `smtp.gmail.com`
   - **Port:** `587`
   - **Username:** Your personal Gmail address (e.g. `sgedela04@gmail.com`)
   - **Password:** The 16-character App Password from Step 1.
   - **Secured connection using TLS:** Checked.
   - Click **Add Account**.
6. Gmail sends a verification code to the store address. Because Cloudflare Email Routing forwards it to your inbox or Google Group, retrieve the code and enter it to verify.

> [!NOTE]
> **Can this be configured once for a Google Group?**
> - **Inbound (receiving):** **Yes.** Forwarding your store address (e.g. `info@aheedfoodcentre.co.uk`) to a Google Group (e.g. `info-afc@googlegroups.com`) automatically delivers incoming emails to **everyone** invited to that group.
> - **Outbound (sending from Gmail):** **No.** Google Groups is a distribution list, not a mailbox with SMTP credentials. When staff reply from their personal Gmail inbox, Google's SMTP server requires authentication for that specific sender. Each staff member who wants to send as the store from their personal Gmail must complete Step 1 & Step 2 in their own Google account. (Alternatively, staff can reply directly inside the Staff Panel at `/staff/enquiries`, which requires zero local email configuration).


## Discount codes — `/staff/discounts`

**Purpose:** Money-off codes customers type at checkout.

**Who can access:** Store admins only

**What you can do:** Create a code, review the codes you have, and deactivate one.

**Typical workflow:** You decide on an offer. Create the code with either a percentage or a fixed
amount off, set a minimum basket value if you want one, set the dates it runs, cap how many times it
can be used, and save. When the offer ends, deactivate it.

**Important fields and filters:** A code is either a percentage or a fixed amount, not both. You can
set a minimum basket, a start and end date, an overall usage cap and a per-customer cap.

**Common mistakes and limitations:** A code that is deactivated stops working for new orders but does
not affect orders already placed with it. Set a usage cap on anything you share publicly — a code
with no cap can be shared far beyond the audience you intended. Percentage discounts apply to the
basket, so check the interaction with a low minimum before publishing a large percentage.

**What happens after changes are saved:** The code works at checkout immediately, and deactivating
one stops it immediately.

## Loyalty — `/staff/loyalty`

**Purpose:** How customers earn points, what points are worth, and the tiers that reward your best
customers.

**Who can access:** Store admins only

**What you can do:** Switch your loyalty scheme on or off, set the earn rate, set the redemption
value, define tiers with order thresholds and point multipliers, set **Bonus periods (special
occasions)** with an optional picture each and the **Example order amounts** shoppers see, and set
your **Referral offer**. **What shoppers see** at the top of the page previews it all (`#1913`).

**Typical workflow:** You set this up once and revisit it rarely. Decide how many points a pound
earns, what a point is worth when spent, then add tiers such as Silver and Gold with the spend needed
to reach each and the multiplier it grants.

**Important fields and filters:** The earn rate and redemption value are the two figures that decide
what the scheme costs you.

**Tiers are per order, and only in bonus periods (special occasions) (#1908).** A tier's threshold is measured on
**one order**: its goods after discounts, not counting delivery. For example, Silver at £50 means an
order with £50 or more of goods earns the Silver multiplier. That only happens for orders **placed
during a bonus period**. On every other day, every order earns the base rate (the
**Earn** field), whatever its size. There is no longer a "qualifying window": a customer does not
build up to a tier over several orders. Points are whole numbers, rounded down, so a £50 Silver
order at 1.25× earns 62 points.

- **Bonus periods (special occasions):** add one with a name (for example "Christmas" or "Eid"), a
  first day and a last day. Both days count, in UK time. Add as many as you like; **Remove** takes one
  away. With no period set, tier rates are off. A period that has ended can stay listed or be removed.
- **A picture for each period (`#1913`):** shown on the period's card in your Ending Soon panel and
  row, fitted, never cropped. Without one the card shows a gold rewards coin. Beside each period:
  - **Upload picture** (or **Replace picture**): any image file up to 2 MB, saved straight away.
  - **Generate with AI:** a picture made from the period's name, with no text in it, using your
    store's AI allowance like a Promotions banner. It is saved straight away and marked "AI picture,
    shoppers can already see it". **Shoppers see it at once, so check it:** **Approve picture**
    clears the mark, or replace or remove it.
  - **Remove picture:** back to the rewards coin.
  A shopper who hid the card for their session sees it again after its picture changes.
- **Example order amounts:** the order values in the shoppers' "Examples of how it works" table, as
  a comma-separated list of pounds (1 to 10 amounts, £1 to £1,000). The table works out each row's
  rate, points and value from your own settings, as they would be during a bonus period.

Shoppers see your rates, whether a bonus period is on (and the next one), and the examples in the
**Rewards** panel and on **Loyalty & Rewards** in their account. **Outside a bonus period, that card
shows the Standard rate only** (`#1910`): your tier rows and the examples table are hidden, and a line
says "`<Silver and Gold>` bonus rates return during special occasions.", with the next period's dates
when one is set.
**During a bonus period, a bonus card also leads your Ending Soon panel and Ending Soon row** (see
[Ending Soon deals](#ending-soon-deals)). The wording uses your store's name
from its settings. If your store has a "Rewards" promotion whose text describes the old 30-day
tiers, update it in **Promotions**.

**What shoppers see (`#1913`).** The top of the page shows, from your saved settings, the rewards
card exactly as shoppers get it **right now**, the same card **during a bonus period** (using your
running or next period), and the **Ending Soon card** with its picture when a period is running or
coming up. It changes after each save, and is not shown while loyalty is off.

**Checking it still works (post-ship sanity check, `#1908`).** Last run: 2026-12-22 on staging after
PR #1909 (`3c1c5eb`): step 1 passed on all three staging hosts; steps 2-5 not yet run. Step 6
(`#1910`): 2026-12-23 after PR #1911 (`32c5e01`), `/api/promotions/widget` only: `bonus` null on the
two hosts with no period, and AFC staging's "X'Mas" card returned; the browser part not yet run.
Steps 7-8 (`#1913`): 2026-12-23 after PR #1914 (`42194f2`), `/api/promotions/widget` only: AFC
staging's card carries `imageUrl` (null, no picture yet), so the migration ran; the browser part not
yet run.
1. `curl -s https://<store-host>/api/rewards` (signed out, loyalty on) → a `rates` object with your
   tiers, `periods` and `today`, and no `tier` key.
2. As a store admin, open `/staff/loyalty` → **What shoppers see**, **Bonus periods (special
   occasions)** and **Example order amounts** sections, and no "Tier qualifying window" field.
3. Add a period from today to a week ahead → it is listed, and the Rewards panel says
   `<name> bonus on until <last day>.`
4. As a customer, pay a test order with £50–£60 of goods (`4242 4242 4242 4242`) → the points earned
   match the Silver row (e.g. £50 → 62).
5. Remove the period and pay another £50 order → it earns 50, and the panel shows the Standard row
   only, saying the tier "bonus rates return during special occasions" (`#1910`, `#1913`). Re-add a period if
   you want the bonus live.
6. With a period running (`#1910`), open the home page → the **Ending Soon** tab appears even with no
   deals, and its first entry is `<name> bonus` with one line per tier, "Ends `<last day>`" and
   **See rewards**, which opens the shopper's **Loyalty & Rewards** page (`/account/loyalty`,
   `#1915`; signed-out shoppers sign in first). The Shop page's Ending Soon
   row starts with the same card, and the number of deals shown is unchanged.
7. With a period running (`#1913`), **Generate with AI** on it → a picture appears, marked as an AI
   picture; **Approve picture** clears the mark. Reload the home page in a private window → the
   Ending Soon card shows the picture. **Remove picture** → the rewards coin returns.
8. The top of `/staff/loyalty` (`#1913`) → **What shoppers see** matches the Rewards panel shoppers
   get, and the Ending Soon card matches the home page's.

**Switching loyalty off hides it from shoppers.** With loyalty off, every Rewards link, setting
and help entry disappears from your storefront: the Rewards button, the footer's Rewards link, the
Loyalty & Rewards tab and card in a shopper's account, the loyalty section of the Help Centre, the
loyalty wording in your privacy policy and on a shopper's "Your data" page, and points at checkout.
Switching it back on restores all of them.

**Common mistakes and limitations:** Referrals are part of your loyalty scheme. Switching loyalty
off also switches off referrals: shoppers' referral links stop working at checkout and no referral
bonus is paid. Existing balances and referral codes are kept, not deleted, so switching loyalty back
on makes those links work again. Changing the redemption value changes what **already-earned**
points are worth, not just future ones — customers holding a balance are affected immediately, so
treat a reduction carefully. The Reports page shows your outstanding points liability, which is worth
reading before you raise the earn rate.

**What happens after changes are saved:** New settings apply to checkouts from that point onward, and
the redemption value applies to every existing balance.

**Referral offer (#1902):** the **Referral offer** section, below the loyalty settings, has its own
**Save referral offer** button. It sets three things:

- **Friend's discount:** what a friend gets off their order through a customer's referral link,
  from £1 to £20. It starts at £5.
- **Friend's minimum order:** how much the friend must spend on full-price items to use it, up to
  £100. It starts at £20. It can't be lower than the discount: £10 off a £5 minimum is refused with
  "The discount can't be more than the minimum order."
- **Referrer's bonus:** the points the customer who shared the link earns when the friend's order
  is paid, from 0 to 1,000. It starts at 100. **0 means no bonus**, and the Rewards panel then stops
  promising one.

Saving **also updates every referral code your customers already hold**, so a link shared last
month gives the new discount and asks for the new minimum. The message says how many codes were
updated. The Rewards panel, the share messages and the referral terms show the new figures straight
away. An order already placed keeps the discount it was charged. A bonus is paid at the amount set
when the friend's order is paid, not when the link was shared. Switching loyalty off still switches
referrals off.

**Checking it still works (post-ship sanity check, `#1902`).** Last run: 2026-12-22 on staging after
PR #1903 (`0e00fb7`): steps 1-2 passed on all three staging hosts; steps 3-7 not yet run.
Quick checks (no sign-in) first:
1. Health: `curl -s https://<store-host>/api/health` → `db.ok` is `true` and `commit` is the
   deployed merge.
2. `curl -s https://<store-host>/api/rewards` (signed out) → `discountOffPence`, `minOrderPence`
   and `rewardPoints` are present: 500, 2000 and 100 until an admin changes them. A store with
   loyalty off shows the same defaults.

Then signed in, on a store with loyalty on:
3. As a store admin, open `/staff/loyalty` → a **Referral offer** section showing £5.00, £20.00 and
   100.
4. Enter £10.00 and £5.00, then **Save referral offer** → "The discount can't be more than the
   minimum order." and nothing changes.
5. Enter £3.00, £15.00 and 50, then save → "Saved. N referral codes updated."
6. As a customer, open the Rewards panel → the referral card says £3.00 off an order of £15.00 and
   50 bonus points; the terms say £15.00.
7. Put it back to £5.00, £20.00 and 100 → "Saved." again, and the card shows £5.00 / £20.00 / 100
   after a reload.

## Themes — `/staff/themes`

**Purpose:** Choose how your storefront looks: its header bar, its homepage design and its font.
Your products, categories, prices, promotions, delivery rules, customer accounts and checkout stay
exactly the same whichever theme you pick.

**Who can access:** Store admins only

**What you can do:** See every available theme, preview a theme's homepage with your own store's
data and colours, apply a theme in one click, switch back at any time, choose a font, and change the
settings the active theme uses. The three themes are:

- **Classic Grocery**: the storefront every store starts with.
- **Modern Grocery**: a bar of category links under the header. The homepage has a large
  hero, your dietary badges, a deals strip built from your live promotions, a shop-by-category
  grid and a trust strip.
- **Restaurant & Takeaway**: a bar of menu-section links under the header. The homepage has a compact
  ordering hero, your dietary badges, a meal-deal strip from your live promotions, your categories
  as large menu-section cards, and a service strip.

**Typical workflow:** Click **Preview** on a theme to see its homepage with your store's own
categories, promotions and colours, then click **Apply theme**. Then choose the font and any
settings below the gallery and click **Save theme settings**. To go back, apply the previous theme.

**Important fields and filters:** **Industry filter** (`All themes`, `Grocery`, `Restaurant`)
narrows the gallery. **Font preset** chooses the storefront typeface (`Poppins`, `Plus Jakarta
Sans`, `Inter`, `DM Sans`, or `Playfair Display` headings with `DM Sans`). **Hero style**
(Modern Grocery only) chooses the homepage banner: your headline beside a carousel of your live
promotions, one full-width banner, or a compact one. With the split hero the separate deals strip
is not shown, because the carousel already carries those promotions. **Homepage sections** (Modern Grocery and
Restaurant only) show or hide the deals strip, the dietary badges and the trust or service strip.
The form shows only the settings your active theme uses.

**Common mistakes and limitations:** The preview shows the homepage only, not the header and footer.
To see the phone layout, open the preview link on your phone while signed in. Product cards,
category pages and product pages look the same in every theme. The Restaurant theme is a layout:
it does not add item options (such as size or extras), "as soon as possible" ordering or a pause
button. Brand colours, logo and square mark are edited on `/staff/storefront`, and applying a theme
keeps them.

**What happens after changes are saved:** Shoppers see the new theme or settings straight away.
Switching theme keeps your font and settings: the font applies to whichever theme is active, and
a setting the new theme does not use is kept for when you switch back.

**Checking it still works (post-ship sanity check, `#1925`).** Last run: 2026-12-25 on staging after
PR #1930 (`6a4b0f6`): steps 1-3 passed on all three staging hosts. Steps 4-12 were run on
2026-12-29 on `f9a960d`, in Chrome, with the owner signing in:
- **Aheed and SriMart:** every step passed.
- **The Meal deals strip** didn't appear, because neither staging store has live promotions, and
  the strip only shows when there are some.
- **Step 9** was measured in headless Chrome at 360 px with `scripts/verify-mobile-layout.ts`.
- **One bug,** `#1952`: right after **Save theme settings**, the dropdowns showed the old values,
  even though the save worked. It is fixed by `#1952`: the form now keeps the saved values on
  screen.
- **Both stores were put back** on Classic Grocery with Poppins.
Quick checks (no sign-in) first:
1. Health: `curl -s https://<store-host>/api/health` → `db.ok` is `true`, `reference.reachable` is
   `true` and `commit` is the deployed merge.
2. `curl -s https://<store-host>/ | grep -oE 'data-(theme|font)="[A-Za-z_-]*"' | sort -u` →
   `data-font="POPPINS"` and `data-theme="classic-grocery"` until an admin changes them. This also
   proves the theme migration ran on that host's database.
3. `curl -sS -i https://<store-host>/staff/themes | head -1` signed out → `307`, with
   `Location: /login`.

Then signed in as a store admin:
4. Open `/staff/themes` → three cards (Classic Grocery, Modern Grocery, Restaurant & Takeaway).
   Classic shows **Active** and no **Apply theme** button, the industry filter narrows the cards,
   and the settings form shows **Font preset** only.
5. **Preview** Modern Grocery → its homepage with your categories, promotions and colours, plus the
   preview toolbar. `/staff/themes/preview/not-a-theme` → 404.
6. **Apply theme** on Modern Grocery → in a private window the homepage has a category bar under the
   header (**All categories** plus every category), the hero, a shop-by-category grid and the trust
   strip. The form now shows Hero style and three section toggles.
7. Set Hero style to **Compact**, untick **Deals strip**, choose **Inter**, **Save theme settings** →
   straight away, without a reload, "Theme settings saved." and the dropdowns still show
   **Compact** and **Inter** (`#1952`). The storefront then has a compact banner, no deals strip,
   and body text in Inter.
8. **Apply theme** on Restaurant & Takeaway → a menu-section bar (**Full menu** plus sections),
   large menu-section cards and a **Meal deals** strip. Add an in-stock product to the basket and
   open checkout → it loads as normal (stop before paying, or use a Stripe test card).
9. At 360px wide → no sideways page scroll; the category or menu bar scrolls sideways on its own.
10. Signed in as staff (not admin), open `/staff/themes` → the refusal panel, not a blank page.
11. Repeat 6 and 8 on a second store with different colours → its own colours, and no wording it
    has not configured.
12. **Put it back:** apply Classic Grocery and choose Poppins on every store you changed → step 2
    shows `classic-grocery` and `POPPINS` again.

## Storefront — `/staff/storefront`

**Purpose:** Your shop's own identity — its branding colours, logo and homepage copy — the delivery
rules every order is charged by, the social and contact links shoppers use to reach you, which
product labels your staff can set, a short description of what you sell, and what your storefront
footer shows.

**Who can access:** Store admins only

**What you can do:** Pick a ready-made colour theme, set all eight of your brand colours
individually, upload your logo and your square mark, edit the homepage hero subtitle, the header banner's headline and notice, and
the search box text shown in the header's search box, set your delivery fee, your free delivery threshold, your minimum delivery order and, if you offer Click & Collect, your collection minimum order, and enter your
Facebook page address, your Instagram profile address, your WhatsApp number, your WhatsApp community group invite link, and your WhatsApp group QR code image. In the **Product
labels & store description** form at the bottom of the page, choose which of the six product labels
(Halal, Fresh, Organic, Vegetarian, Gluten free, HMC certification) your staff see on the product
form, switch the shopper allergen notice on or off, and write what your store sells. In the **Product grid layout** form below that, choose how
many product cards sit side by side on your category, search and bundle pages. A shopper who hides the
filter sidebar on a category or search page sees one more card per row on wide screens. Three footer forms
follow: in **Footer contact & legal**, enter your phone number, email address (shown in the footer only
when your store is on its own web address; on a shared platform address shoppers use the **Contact
us** form instead), company number, VAT number, registered office, a one-line note under your opening hours, and whether to show "Secure
checkout powered by Stripe". In **Opening hours & payment badges**, set your usual opening and
closing time for each day of the week (or tick **Closed all day**) and tick which payment-method
badges (Visa, Mastercard, American Express, Apple Pay, Google Pay) appear in the footer. In
**Holiday & closure dates**, add a date, a name for it and either different hours or **Closed all
day** — for a bank holiday, a stocktake or a staff day off.

**Typical workflow:** You do the branding at setup and when it changes. The quickest start is to
choose a theme from the **Select a theme** list and press **Apply Theme** — that fills all eight
colour fields for you, and you can then adjust any of them before saving. Otherwise set the colours
yourself, upload the logo, write the banner note, and check the shop's homepage afterwards.
Your logo looks best at about 9:5 (for example 900 × 500 pixels). The header shows it in a small
box, so a very wide logo comes out with tiny text.

**Square mark.** Below the logo, **Square mark** takes a square version of your symbol: an
initial, an emblem or a monogram. The image must be at least 512 pixels wide or tall. A
rectangular image is fitted inside the square with space around it, not cropped. Press **Upload
image** once. From that one upload your shop gets its browser-tab icon, the icon used when a
shopper adds your shop to their phone's home screen, the picture shown when someone shares a link
to your shop (for example in WhatsApp), and the logo in the header on phones. On a computer screen
the header keeps showing your full logo. The link-preview picture uses your saved **Surface Brand Color (Cream)** as it is when you
upload, so **after changing your colours, upload the mark again** to update it.
There is no button to remove a mark; upload a new one to replace it.
Delivery rules are their own form lower down the page with its own Save button — changing your
delivery fee does not require touching your branding, and saving one does not save the other. Social
and contact links are a third form below that, again with its own Save button, so you can add a
Facebook page months after setting your colours without touching anything else.

**Important fields and filters:** Colours are applied across the whole shop, so change one and check
a product page as well as the homepage. There are eight of them and they do different jobs: the two
**primary** colours carry headings and text, **accent** and **danger** carry buttons and alerts,
**cream** is the page background, and the three **tint** colours are the pale backgrounds behind
badges and notices. Applying a theme overwrites all eight at once. The **banner headline** is the
first line of the banner at the top of every page, up to 120 characters; leave it blank and the
banner shows your store name and delivery area (and "click and collect" if you offer it). The
banner note is a second short line in the site header — a good place for opening hours over a bank
holiday. The search box text is the
hint inside the header's search box, up to 80 characters — name a few things you sell, such as
"Search chargers, earbuds, lamps…"; leaving it empty shows "Search products…". The delivery amounts
are entered in pounds:
**Delivery fee** is what a shopper pays for delivery; **Free delivery over** is the basket value at
which that fee is waived, and leaving it **blank** means free delivery is never offered — which is
not the same as entering `0`, because `0` would make every order qualify; **Minimum delivery
order** is the basket value below which a delivery order cannot check out, so enter `0.00` if you do
not want one. It does not apply to Click & Collect: with **Offer Click & Collect** ticked, a separate
**Collection minimum order** field appears, and `0.00` there (the starting value) means a
collection order has no minimum at all. Unticking collection keeps whatever collection minimum you
had set, for when you turn it back on.
The three social and contact fields work differently from everything else on this page: **leaving
one blank hides that link entirely** rather than showing a default, so a shop with no Instagram
account simply has no Instagram icon anywhere on the storefront. All three links live together in
one expandable button fixed to the bottom-right corner of every storefront page, above the floating
cart button — tapping it reveals whichever of Facebook, Instagram and WhatsApp the shop has
configured. The page footer also shows a Facebook icon when a Facebook page address is set;
Instagram and WhatsApp appear only in the floating button.
When the help assistant is switched on (Help Assistant page), the button shows the help assistant
in place of the WhatsApp icon: shoppers reach your WhatsApp through the assistant, after it has had
the chance to answer their question. Your Help Centre page has a **Still need help?** card that follows the same
rule: it opens the help assistant while it is on, links straight to your WhatsApp while it is off,
and does not appear at all without a WhatsApp number.
**Facebook page address** and **Instagram profile address** must both be full web addresses
starting with `https://`. **WhatsApp number** is entered as digits only in international format —
`447700900123`, not `+44 7700 900123`. **WhatsApp community group link** must be a WhatsApp group
invite link starting with `https://chat.whatsapp.com/` followed by the invite code; when set, your
storefront's **Offers & Deals** page (`/whatsapp-offers`) shows a prominent **Join Our WhatsApp
Group** banner at the top and a secondary join card at the bottom, and leaving it blank hides both
cards so only your product offers appear. Below the social & contact form, **WhatsApp Group QR
Code** lets you upload the official WhatsApp group QR code image (PNG, JPEG, or WebP) so desktop
shoppers can scan to join from the banner on `/whatsapp-offers`, or press **Remove QR code** to
clear it.
**Product labels** decide what the product form offers your staff, nothing more. Switching a label
off hides its tick box on the product form, but **every product keeps the value it already has** —
saving a product afterwards does not clear it — and your storefront is unchanged: a label still
shows on exactly the products that carry it. A shop that sells no food can switch all six off.
**HMC certification needs Halal**: saving it switched on while Halal is off is refused with the
field marked. When this page was first introduced, each label started switched on only if at least
one of your products already carried it, so switch on any you need that are off. **Show allergen
notice** is for shops that sell food: when ticked, every product page, the basket and checkout show an
"Allergy information" box asking shoppers with a food allergy or intolerance to ask you before they
order, followed by the phone number and email address from your **Footer contact & legal** form.
It is off by default, and saved with the same **Save Product Labels & Description** button. **What this store
sells** is one or two sentences, up to 200 characters, such as "Consumer electronics and
accessories". It is given to the shop's AI features — shopping-list matching, search-word
suggestions and pack-size suggestions — so they understand what you sell. Leave it blank and they
use neutral wording.
**Product grid layout** has three options, each saved with its own **Save Product Grid Layout**
button. **Standard** is what every shop starts with: 2 cards per row on phones and tablets, 4 on
laptops and wider screens. **Compact** fits more, smaller cards: 2 per row on phones and tablets, 4
on laptops and 6 on the widest screens. **Spacious** shows fewer, larger cards: 1 per row on phones,
2 on tablets and laptops, and 4 on the widest screens. It applies to your category pages, your
search results and your Value Bundles page, and it changes the layout only: every product still
shows, and nothing about a product changes. Saving any other form on this page leaves your choice
alone.
**The storefront footer** appears at the bottom of every storefront page. Its first column shows
your shop name and address — taken from the **Collection Location** in the delivery rules form, not
entered again here — with a **Get directions** link that opens Google Maps, then your phone number
and email address. Its second column shows your opening hours, Monday to Sunday, with today's day in
bold; its third column links shoppers to your Help Centre, the delivery and refunds sections of your
help and terms pages, your loyalty page (only when loyalty is on), and your feedback page, followed
by round buttons for the same ways to contact you as the floating contact button (Facebook,
Instagram, WhatsApp, or the help assistant — only the ones that button shows). The bottom bar shows your company number, VAT
number and registered office, the Terms, Privacy and Cookies links, the Stripe line and the payment
badges. Like the social links, **leaving a footer field blank hides it** rather than showing a
default, and a column with nothing in it disappears. A phone number becomes a tap-to-call link and
an email becomes a link that opens the shopper's email app — but only when it is a real number or
address. Placeholder text in square brackets, such as `[YOUR EMAIL]`, is shown exactly as typed and
never as a link, so you can save the form before you have every detail. **Opening hours** are real
times: each day has an opening and a closing time (closing must be later than opening), or **Closed
all day**. Leave both times empty to leave a day out of the footer. **Holiday & closure dates**
change one date only. A date in the next 14 days appears under **Holiday hours**, below the weekly
hours, for example "Fri 25 Dec · Christmas Day · Closed"; on the day itself it replaces that day's
usual hours instead. There is one entry per date: saving a date that already has one replaces it,
which is how you change it. Each upcoming date has a **Delete** button, past dates are tidied away
automatically, and you can hold up to 50 upcoming dates. Each footer form has its own Save button and
leaves every other form alone.

**Holiday & closure dates also control checkout slots.** On a date marked **Closed all day**,
customers cannot book any delivery or Click & Collect slot, and Express collection is not offered;
checkout shows that day as **Closed** with the name you gave it, so customers pick the next open day.
On a date with **different hours**, Click & Collect slots that start before the new opening time or
end after the new closing time are not offered, and Express collection runs only inside those hours.
Delivery slots on that date stay as scheduled, because deliveries can go out after the shop closes.
Orders already booked before you add a closure are not moved or cancelled, so review any orders
already booked for that date and contact those customers yourself.

**Your usual Opening hours control checkout slots the same way.** A weekday ticked **Closed all
day** takes no delivery or Click & Collect bookings, and checkout shows it as **Closed every
Wednesday** (or whichever day it is). On an open weekday, Click & Collect slots must fit inside that
day's opening and closing times — for example, a shop that closes at 19:00 on Sunday offers no
18:00–20:00 Sunday collection slot — while delivery slots stay as scheduled. A weekday left with no
times and not ticked closed limits nothing. A **Holiday & closure date** always takes priority over
the usual hours for its date, so you can open on a normally closed day by adding that date with its
hours.

**Common mistakes and limitations:** Colour choices affect the readability of text sitting on them.
After changing a brand colour, look at a real page rather than only the colour swatch. Because your
branding is applied on top of the site's defaults, a very light or very dark choice can reduce
contrast for shoppers. Two things about themes are worth knowing: **Apply Theme** replaces all
eight colours immediately, so anything you had typed in those fields is lost — apply the theme
first, then adjust. And a theme is only a starting point: once applied, your colours are your own
and editing one does not "break" the theme or switch you back to it. For delivery, the two mistakes
worth naming are entering `0` in the free
delivery field when you meant to leave it blank, and setting a minimum order above what a typical
basket comes to — that refuses shoppers at checkout rather than warning them earlier. Amounts are
pounds and pence with at most two decimal places; anything else is refused with the field marked,
and nothing is saved until every value is valid. For the social and contact fields, the four
mistakes worth naming are pasting a Facebook or Instagram address that starts with `http://`
instead of `https://`, which is refused with the field marked; pasting a WhatsApp number or personal
`wa.me` link into **WhatsApp community group link** instead of a `https://chat.whatsapp.com/...`
group invite link, which is also refused; typing a WhatsApp number with a plus
sign, spaces or dashes, which is also refused; and expecting a blank field to fall back to
something — it does not, it removes the link (and clearing the WhatsApp community group link hides
the WhatsApp banner on `/whatsapp-offers`, even if a QR code image is still uploaded). As with delivery, nothing in this form is saved until
every value in it is valid.

**What happens after changes are saved:** Applied across the shop immediately. An uploaded logo may
take a short time to appear everywhere because images are cached. New delivery rules apply to the
next basket calculated — a shopper already partway through checkout may still see the previous fee
until their basket recalculates. Social and contact links appear inside the floating contact button
on every storefront page as soon as they are saved; clearing a field removes that link from it just
as quickly. Saving or clearing the WhatsApp community group link or uploading/removing the WhatsApp
group QR code updates your `/whatsapp-offers` page immediately.

### Marketing consent

**Marketing consent** is a separate section near the bottom of the page, with one checkbox, **Ask
shoppers for marketing consent**, and a **Save** button. It is off until you switch it on.

When it is on, three things change on your storefront. Account sign-up shows an unticked, optional
checkbox reading "Email me marketing and promotional offers from" followed by your store's name,
and "You can change this at any time in your account." Each shopper's **Your data** page gains a
**Marketing emails** section where they can opt in or withdraw. And your privacy policy says that,
if a shopper opts in, you may use their details for marketing and promotional purposes, and that
they can withdraw at any time. Every choice is recorded with when it was made, where (sign-up or
their account) and the exact wording they saw, and it is included when a shopper downloads or erases
their data. A choice made before the shopper has verified their email address is recorded but does
not count as consent until they verify it.

**Nothing sends marketing emails yet.** This section only collects consent; sending will be a later
change, and it will email only shoppers whose consent counts. **Have the wording reviewed by someone
with legal knowledge before you switch it on.** Switching it off later hides the sign-up checkbox,
the privacy wording and the opt-in, but a shopper who is currently opted in can still withdraw from
their **Your data** page.

### Ending Soon deals

**Ending Soon deals** is a separate section after **Marketing consent**, with one number, **Most
Ending Soon deals shown**, and a **Save** button (`#1896`). It is **10** until you change it, and
it takes any whole number from **1 to 20**; anything else is refused with "Enter a whole number
from 1 to 20." and nothing is saved.

It sets how many deals ending in the next 14 days your **Ending Soon** panel (the tab on the right
edge) and the **Ending Soon** row on your Shop page show, soonest ending first. Deals beyond the
number are not lost: they appear first in **All deals** on the Shop page, with their badges, and
move up into Ending Soon as earlier deals end. Which promotions count as Ending Soon deals, and the
badges they carry, are explained in the staff guide's Promotions section.

**While a bonus period (special occasion) runs, a bonus card comes first** (`#1910`). It shows when loyalty is
on, at least one tier earns more than the standard rate, and today falls in one of your bonus
periods (see **Loyalty** above). It names the period, shows its picture if it has one (`#1913`, see
**Loyalty** above), lists each tier's rate and order value from your settings, says when the bonus ends, and carries the same countdown badges as a deal once it has
14 days or fewer left (never **Flash Deal!**). Its **See rewards** button opens the shopper's **Loyalty & Rewards** page
(`/account/loyalty`; signed-out shoppers are asked to sign in first, `#1915`).
**It is extra to this number**: it never takes a deal's place, and with no deals the tab still
appears for the card alone. Shoppers can hide it for their session in the panel; it comes back if you
change the period, its picture or the rates. To stop showing it, remove the period.

## Help Centre Answers — `/staff/faqs`

**Purpose:** Your own answers to the questions shoppers ask you, in your own words, shown on your
Help Centre page. Nothing here is written for you, and nothing is filled in by default — the
platform does not put words in your shop's mouth.

**Who can access:** Store admins only

**What you can do:** Add a question and its answer, edit either afterwards, set the order they
appear in, hide one without deleting it, and delete one outright.

**Typical workflow:** You will not need this for delivery charges, your minimum order, free
delivery, collection or loyalty — your Help Centre already answers all of those from your own
settings, exactly as they are, and repeating them here is how the two end up disagreeing. Use this
for everything else shoppers ask: how you handle a missing item, what to do about a damaged product,
whether you can put something aside, how long a refund takes. Add them as they come up, newest at
the bottom, then reorder once you can see which are asked most.

**Important fields and filters:** **Question** is one line, up to 200 characters. **Answer** is
plain text up to 1,200 characters — line breaks are kept, but styling and links are not shown, so
write a web address out in full if you need one. **Order** is a whole number from 0 upwards,
lowest first; two answers sharing a number fall back to alphabetical order by question.
**Show this on the Help Centre** is ticked by default; unticking it keeps the answer but hides it
from shoppers. You cannot have the same question twice — saving a question you already use is
refused, and the fix is to edit the existing one.

**Common mistakes and limitations:** The biggest one is answering a question your settings already
answer, because your settings change and your typed answer does not. The second is promising
something the shop cannot deliver through this site: a shopper cannot swap an item for another after
paying, and cannot cancel a paid order themselves, so an answer saying otherwise sends them to a
button that does not exist. Hiding an answer is not the same as deleting it — a hidden answer is
still stored and comes back when you show it again. Deleting is immediate and cannot be undone.
Answers are per shop: what you write here is never shown on another store on this platform.

**What happens after changes are saved:** The answer appears on, or disappears from, your Help
Centre page immediately. Hiding the last active answer removes the whole questions section from
that page rather than leaving an empty heading. Active answers also appear in the help assistant
when it is switched on (see **Help Assistant** below), from the next time a shopper opens it.

## Help Assistant — `/staff/assistant`

**Purpose:** A guided help assistant on your storefront, and a report of what shoppers ask it. A
shopper picks a topic and sees the answer, or taps through to message you on WhatsApp with a short
summary of what they picked. It answers from your own settings and your Help Centre answers only;
it does not make anything up, and shoppers cannot type into it.

**Who can access:** Store admins only

**What you can do:** Switch the help assistant on or off for your storefront with **Show the help
assistant** and **Save**. Read how many conversations it had in the last 90 days, how many were
answered, handed off to WhatsApp or left without an answer, the same split for each topic, and the
ten questions most often handed off.

**Typical workflow:** Make sure your WhatsApp number is set on the Storefront page, then switch the
assistant on. After a few weeks, read the report: a question that keeps being handed off is one
shoppers want answered, so add an answer for it on **Help Centre Answers**. The assistant picks it up
the next time a shopper opens it.

**Important fields and filters:** The assistant offers delivery charges and minimums, discount
codes, where an order is, swapping an item, cancelling a paid order and "something else" in every
store. It adds Click & Collect only if you offer collection, rewards only if your loyalty scheme is
on, and one entry for each of your active Help Centre answers. Swapping an item and cancelling a paid
order always go to WhatsApp, because neither can be done through this site. A signed-in shopper can
pick one of their own recent orders to mention; its order number is the only order detail sent.

**Common mistakes and limitations:** With no WhatsApp number, the assistant stays hidden even when
switched on, and this page says so. The WhatsApp message is a starting point the shopper can edit,
not a copy of the conversation. The report shows topics and outcomes, never who asked: no
conversation is linked to a shopper's name or account, and each is deleted after 90 days.

**What happens after changes are saved:** The help assistant appears on, or disappears from, your
storefront's contact button on the next page a shopper loads. While it is on, the button's direct
WhatsApp icon is hidden, because the assistant hands shoppers to WhatsApp itself; switch the
assistant off and the WhatsApp icon returns. The Help Centre's **Still need help?** card switches the same way, between
**Open the help assistant** and a direct WhatsApp link. The report updates as conversations
happen.

## AI Allowance — `/staff/ai-usage`

**Purpose:** How much of today's AI allowance your store has used. Several features use AI: Shop
your list, search dictionary suggestions, net content suggestions, and product and department
campaign images. Each draws on a daily budget measured in neurons (Cloudflare's unit). This page
shows where the budget has gone, so you can tell before pressing an AI button whether it will run.

**Who can access:** Store admins only

**What you can do:** Read today's neurons used against your store's daily budget and how many are
left; a table of each AI feature's use today and over the last seven days; and which Workers plan
the platform runs on. You cannot change the budget here: a platform admin sets it, because it limits
spend the platform pays for.

**Typical workflow:** Before a large image backfill or a net content run, open this page and check
how much budget is left. If a feature keeps running out, ask your platform admin to raise the
budget.

**Important fields and filters:** **Today** is your store's use since 00:00 UTC against its daily
budget. **Plan** is Free or Paid. On Free, the page also shows the shared allowance every store
draws on (10,000 neurons a day); when it runs out, AI pauses for every store until 00:00 UTC, even
one with budget left. **By feature** lists every AI feature, including ones that used nothing.
"Last 7 days" means today and the six days before it, in UTC.

**Common mistakes and limitations:** All figures reset at 00:00 UTC, which is 1 am in UK summer
time. A budget of 0 switches AI off for your store; the features keep working without it (for
example, Shop your list falls back to its plain matcher). Some figures are estimates where
Cloudflare does not report an exact cost, so treat them as close, not exact. The page has no filters
and no history beyond seven days.

**What happens after changes are saved:** You cannot change anything here. The figures update as
AI features run; reload to see the latest.

## Delivery areas — `/staff/delivery-areas`

**Purpose:** The postcode areas and districts your shop delivers to, what delivery costs in each,
and which districts outside them customers have tried. The list is a hard gate on checkout, not a
guideline.

**Who can access:** Store admins only

**What you can do:** Add postcode areas or districts — one at a time, as a comma-separated list, or
as a range; give any area or district its own delivery charge, minimum order and free-delivery
threshold; remove an area; and see the districts you turned away in the last 30 days.

**Typical workflow:** You extend delivery to part of a new town. Add its districts here (for example
`MK1-MK10`), and customers in them can immediately check out. The examples shown on the page itself
use your own shop's postcode area — your store postcode's area, or else the first area you already
deliver to. If the outlying ones cost more to
reach, open **Edit charges** on those rows and set a higher delivery charge. Check the
**Districts you turned away** table now and then to see where customers are asking for delivery.

**Important fields and filters:**

- **Area or district.** An area is the letters at the start of a postcode, such as `MK`, and covers
  every district in it. A district is an area plus its number, such as `MK9`, and covers only that
  one — `MK9` does not include `MK91` or `MK17`. If both an area and one of its districts are
  listed, the district's charges apply to it.
- **Lists and ranges.** Separate several entries with commas (`MK1, MK3, MK5`), or give a range with
  both ends written in full (`MK1-MK10`). A range covers every numbered district between the two,
  inclusive. You can add at most 100 in one go. Districts ending in a letter, such as `EC1A`, must be
  added one at a time.
- **Leaving a district out.** There is no "exclude" setting. To deliver to all of an area except one
  district, list the districts you do serve instead of the area itself — `MK1-MK16, MK18, MK19`
  rather than `MK`.
- **Charges per area (optional).** Delivery charge, minimum order and "free delivery over". Leave a
  field blank to use the store's defaults from **Storefront** — each field falls back on its own, so
  you can raise just the delivery charge. `£0` means: free delivery (charge), no minimum (minimum),
  or free delivery **not offered** in that area (free-delivery threshold). Charges apply to
  delivery orders only. Click & Collect is never priced per area: it has no delivery charge, and its
minimum is the **Collection minimum order** set on **Storefront**, not the delivery minimum. When you add several areas
  at once, the charges you enter apply to every new one; any that were already listed keep their
  existing charges, and the confirmation says so.

**Common mistakes and limitations:** **A customer whose postcode matches nothing here cannot complete
a delivery order at all** — they can browse and fill a basket but will be refused at the end.
Removing an area is therefore an immediate loss of trade in it, not a soft change. You cannot remove
your last remaining area: with none left, every postcode would be undeliverable and no customer could
order. Replacing `MK` with a list of districts is safest done by adding the districts first and
removing `MK` last. If a customer's checkout address is in an area with different charges from the
postcode they entered earlier, checkout stops and asks them to review the updated total before
placing the order.

**Districts you turned away:** Counts, per district, of postcodes outside your list that customers
entered — in the header postcode box or at checkout — over the last 30 days. Every correctly
written postcode outside your list counts, including ones in parts of the country the platform's
postcode data does not cover yet (such as `SW1A` for central London); checkout refuses delivery to
all of them. Mistyped postcodes are not counted. It holds **no personal data**: only the district (such as
`MK17`) and the day, never a full postcode, a name, an account or an IP address, so it does not
appear in customer data exports or erasure requests.

**What happens after changes are saved:** Effective immediately for every shopper, including ones
already mid-basket.

## Fulfilment — `/staff/fulfilment`

**Purpose:** When customers can receive their orders — the delivery and collection time windows they
choose between at checkout, and the hours express collection is offered.

**Who can access:** Store admins only

**What you can do:** Switch delivery time slots on or off; switch 60-minute express collection on or
off; set how far ahead customers can book and how long an unpaid order holds its slot; set your
store's time zone; add and remove weekly delivery and collection slots; add and remove express
windows.

**Typical workflow:** You decide to start offering Saturday morning delivery. Add a slot for Saturday
from 09:00 to 12:00 with a capacity of 12, and it appears at checkout for the next Saturday inside
your booking window.

**Important fields and filters:** **Capacity is the number of orders you can fulfil in that window**,
and once it is full the slot stops being offered — it is the only thing preventing a day taking more
orders than you can physically deliver. Slots repeat every week; there is no one-off slot. To close
a day, or shorten collection hours on it, add it under **Holiday & closure dates** on the Storefront
page: a closed day takes no bookings, and shortened hours hide the collection slots outside them.
Times are 24-hour, so afternoon slots start at 13:00 rather than 1:00. **The booking window** is how
many days ahead a customer may book. **The slot hold** is how long an unpaid order keeps its space
before it is released for someone else. **The booking cut-off** is how close to a slot's start
time customers can still book it. The default is 60 minutes, so a 13:00 slot can be booked until
11:59, and a slot that has already started is never offered. Set it to 0 to allow booking right up
to the start. **The time zone** is your store's own clock: it decides
which calendar day a slot falls on for a customer booking from anywhere in the world, and how the
start and end times you type on campaigns and discount codes are read. Leave it at `Europe/London`
unless your shop is genuinely in another zone.

**Common mistakes and limitations:** **If delivery time slots are switched on but no delivery slots
exist, customers see "No slots available" and cannot choose a time** — switching the feature on is
only half the job. **Collection is the same trap with no switch to catch it**: whenever Click &
Collect is on, a customer choosing Collection always sees the time picker — there is no
"offer collection slots" toggle the way there is for delivery — so a store that offers collection
but hasn't added any Collection-method weekly slots shows every collection customer "No slots
available" until slots are added here. Add at least one slot of each method you offer before
turning a fulfilment method on for customers. Express collection also needs Click & Collect switched
on in **Storefront** under delivery rules; without it the express control here is disabled, because
express is only ever offered to collection customers. An express window only shows a customer
express collection while the current time is inside it — a window that has passed today shows
nothing until it comes round again next week. Removing a slot does not move orders already booked
into it. **Changing the time zone does not move slots or orders already booked** — the times you
typed stay the numbers you typed, and they are simply read as that new zone's clock from then on,
so a store that genuinely moves zone should check its weekly slots still say what it means.

**What happens after changes are saved:** Effective immediately at checkout, for shoppers already
mid-basket as well as new ones. Orders already placed against a slot keep it.

> **Note on operational rules:** For details on how time slots interact with order states and cancellations, see the canonical [Order & Fulfilment Operations](/staff/runbook/order-fulfilment-core) guide.

## Reports — `/staff/reports`

**Purpose:** The numbers for your shop — sales, catalogue health and loyalty liability.

**Who can access:** Store admins only

**What you can do:** Read the figures. This page has no controls and nothing to edit.

**Typical workflow:** A weekly read. Check revenue and average basket, then look at the out-of-stock
and low-stock counts to see what needs reordering.

**Important fields and filters:** **Total revenue and total orders count only orders that were
actually paid for** — confirmed, out for delivery, and delivered. Abandoned checkouts and cancelled
orders are deliberately excluded, because including them once overstated revenue substantially.
Average basket value is derived from those same two figures. Low stock counts products at or below
their own threshold, and out-of-stock products are counted once rather than in both figures.

**Common mistakes and limitations:** These totals are for all time, not a selected period — there is
no date range on this page. The figures cannot currently be clicked through to the underlying orders,
so to see the orders behind a number, use the Orders page's own status filter. Note that the Orders
page's default view is narrower than the revenue figure here, so the two will not match unless you
filter deliberately.

**What happens after changes are saved:** Nothing is editable. Figures reflect the database at the
moment you loaded the page; refresh for current numbers.

## Customers — `/staff/customers`

**Purpose:** Who buys from your shop, what they have spent, and where they stand in the loyalty
scheme.

**Who can access:** Store admins only

**What you can do:** Browse the customer list and open a customer to see their detail.

**Typical workflow:** You want to understand your regulars, or check a specific customer's history
before a conversation with them.

**Important fields and filters:** The list carries contact details alongside spend and loyalty
standing, which is why it is restricted to store admins rather than being visible to staff.

**Common mistakes and limitations:** This is personal data. Open a customer's record when you have a
reason to, not out of curiosity, and do not export or forward it. Pages in this panel are marked as
not cacheable so they are not stored by browsers or proxies, but that protects the data in transit,
not what you do with it once you have read it. There is no control here to edit a customer's details
or adjust their points.

**What happens after changes are saved:** Nothing is editable from this page.


## Abandoned checkouts — `/staff/abandoned-checkouts`

**Purpose:** See every checkout a customer didn't pay for, decide who to approach and with what, and
win some of them back with one honest, personal recovery email (`#1554`, rebuilt by `#1732`/`#1733`).
Nothing on this page happens automatically: you review, you choose, you send.

**Who can access:** Store admins only

**What you see for each checkout (last 30 days):**
- the order number (links to the order), the customer or "Guest", their email and whether they agreed
  to marketing;
- **why** it wasn't paid: *Changed at checkout*, *Payment link expired*, *Payment failed*, *Checkout
  abandoned* or *Payment service unavailable* (orders the store cancelled never appear here);
- every item with its quantity, whether it can still be bought (**Available**, **Only N left**,
  **No longer available**) and its price then and now;
- bundles the basket already qualifies for (information only);
- a **status**: **Pending** (nobody has looked yet), **Reviewed**, **Email sent**, **Recovered** (the
  customer paid within 14 days of your email; the new order number is shown), **Expired** (past the
  7-day window unsent, or the email's restore link has run out) or **Don't contact**;
- **Bought later** with the order number, when the customer paid another order afterwards, emailed or not.

**What you can do:**
1. **Mark reviewed** once you have looked at a checkout.
2. **Don't contact** (with an optional reason) for anyone you shouldn't email; **Allow contact** undoes
   it. A "Don't contact" checkout can't be emailed and its restore link stops working.
3. **Allocate** an incentive, for signed-in customers only: **% off** (1-50%), **£ off** (from £0.50 up
   to the basket value) or **Free delivery** (delivery orders with a fee). It creates a personal code
   (`BACK-…`) that only this customer can use, once, for the days you choose (14 by default), with an
   optional minimum spend. **Remove** switches it off. You can still pick one of your store's existing
   codes when you send instead.
4. **Preview email** shows exactly what will be sent — recipient, subject, items with pictures, today's
   prices, the incentive — and why it couldn't be sent, if it couldn't. The real restore link is made
   only when you send.
5. **Send email**. If one has already gone, **Send again** appears only with a tick-box confirmation;
   use it sparingly.

**Important fields and filters:** the email is **marketing** (PECR), so it can be sent only when all
of these hold — the row says why not otherwise:
- the customer was **signed in** (guests never agreed to marketing);
- their newest marketing choice is **yes** and their email is **verified**;
- it is **within 7 days** of the checkout ending;
- it isn't marked **Don't contact** or already **Recovered**.

**What happens after changes are saved:** every action is recorded with who did it and when. A sent
email goes straight away from your store's sender (retried for up to 24 hours if the provider is
down) and the row shows **Email sent**. The customer gets their own items with pictures and today's prices (anything no longer
available is marked), today's total, any incentive, the sentence "Your payment wasn't completed, so
you haven't been charged.", one **Return to your basket** button and a **Stop marketing emails** link.
No countdowns, invented deadlines or "only 2 left" claims — UK law bans them. The button opens a page
showing the basket; **Restore my basket** puts what's available back in their basket at today's prices,
says what couldn't go back, and reminds them of their code. The link works for 14 days. Nothing is held
for them: stock was released when the checkout ended.

**Common mistakes and limitations:**
- Don't try to reach guests or non-opted-in customers some other way: the consent rule is the law,
  not a preference.
- An incentive code works only for that customer, once; a forwarded link restores the items for
  someone else but the code won't apply for them.
- Prices shown are each product's current price; offers and multi-buys still apply at checkout.
- Stock isn't held for a recovery, so items can sell out before the customer comes back.

**Typical workflow:** Look in once a day. Review the new rows, mark anyone you shouldn't approach as
**Don't contact**, and email the opted-in customers from the last few days. Add an incentive only when
the basket is worth it: an incentive on every email teaches customers to abandon checkouts to get one.
Check back for **Recovered** and **Bought later** to see what worked.

## Email templates — `/staff/email-templates`

**Purpose:** Make the emails your customers receive sound like your store, without risking a broken
email (`#1564`).

**Who can access:** Store admins only

**What you can do:** Open any of the 14 customer emails (order updates, account emails, contact
replies, the basket reminder). For each, change the **Subject**, **Preview line** (the grey text
inboxes show after the subject), **Heading**, **Introduction**, **Button label**, **Reassurance
line** and **Sign-off**. The preview beside the form updates as you type, using sample order
details. **Save** applies your wording to every email sent from then on. **Send test to …** emails
the sample to your own address. **Reset to default** (press it twice) goes back to the platform's
wording.

**Typical workflow:** Read the default first: it is already written to be clear and reassuring.
Change only what should sound more like you, such as the sign-off or the heading, then send
yourself a test and check it on your phone.

**Important fields and filters:**
- A blank field uses the default, shown in grey inside the box.
- Placeholders such as `{{orderNumber}}` and `{{storeName}}` are filled in for each customer. Each
  email lists the ones it accepts; a misspelt or unavailable one is refused when you save.
- Wrap words in `**double asterisks**` to make them bold in the introduction, reassurance and
  sign-off.
- The list shows **Default** or **Edited**, with who edited it and when.

**Common mistakes and limitations:**
- The layout, your logo and colours, the order items and totals, "what happens next", every link
  and the legal lines (why the email was sent, the marketing opt-out) cannot be changed, so no edit
  can break a sign-in, reset or order link.
- Text only: HTML is shown exactly as typed, never run.
- A staff reply is the message staff write in Enquiries & Inbox; here you can only change its
  reassurance line and sign-off.
- Keep transactional emails (orders, account, contact) free of offers and sales talk: the law
  (PECR) allows marketing only to customers who agreed to it. The basket reminder is the one
  marketing email.
- An edit changes future emails only; an email already waiting to retry keeps its wording.

**What happens after changes are saved:** Every email of that kind sent from then on uses your
wording, filled in for each customer, in your store's design. The list shows the email as **Edited**
with your name and the date. If your wording can't be read for any reason, the email still goes out
with the default wording rather than not at all.

## Team & Access — `/staff/team`

**Purpose:** Give colleagues access to the store panel, change their role, or take it away.

- **Situation:** Staff handle daily picking, catalogue and customer messages; store settings and
  commercial controls stay with admins.
- **Complication:** Waiting for a colleague to register before you can add them slows onboarding,
  and a careless change can leave a store or the platform without an administrator.
- **Question:** How do you add a colleague by email straight away, give them only the access they
  need, and keep a record of every change?
- **Answer:** **Team & Access** finds the person by email (capital letters do not matter), creates
  the account if they have none yet, refuses changes that would lock out the last administrator,
  and records every change in an audit log.

**Who can access:** Store admins only

**What you can do:**

1. **Grant access:** under **Grant Access**, enter the colleague's email, choose a role and click
   **Apply**. A store admin can choose **Staff**. A platform admin can also choose **Store Admin**
   or **Platform Admin**.
2. **Change or revoke access:** enter the email of someone who already has access, choose the new
   role or **Revoke Access (Demote)**, and click **Apply**.
3. **See who has access:** the **Current Members** table lists each member's name, email, store
   role, platform role and when they were added.

**Typical workflow:**

1. Enter the colleague's email, choose **Staff** (or a higher role if you are a platform admin) and
   click **Apply**.
2. If they had no account, one is created for that email. Ask them to sign in at `/login` with
   **Continue with Google** using exactly that address; that links to the account and takes them to
   `/staff`. No invitation email is sent.
3. When they leave or change duties, enter their email, choose **Revoke Access (Demote)** and click
   **Apply**.

**Important fields and filters:**

| Role | Applies to | What it opens |
| --- | --- | --- |
| **Staff** | This store only | The panel pages marked for staff: orders, catalogue, inventory, customer feedback, Enquiries & Inbox and similar daily work. |
| **Store Admin** | This store only | Everything Staff can open, plus this store's settings, reports, customers and Team & Access. |
| **Platform Admin** | **Every store** | Every store's panel plus the platform pages. Granting it also makes the person a Store Admin of this store. |
| **Revoke Access (Demote)** | This store; for a platform admin, every store | Removes this store's access. For a platform admin it also removes Platform Admin everywhere. |

| You are | Can grant Staff | Can grant Store Admin | Can grant Platform Admin | Can change a platform admin's role |
| --- | --- | --- | --- | --- |
| **Store admin** | Yes | No | No | No |
| **Platform admin** | Yes | Yes | Yes, to someone who already has an account | Yes, unless they are the last platform admin |

**Common mistakes and limitations:**

- **Check the spelling of the email before you click Apply.** For Staff and Store Admin, an address
  with no account gets a new account, so a typo gives access to whoever owns the mistyped address.
- **Platform Admin can only go to someone who already has an account.** Ask them to sign up first.
  This stops a typo from handing a stranger access to every store.
- **Any change to a platform admin's role here applies to every store**, not only this one. That
  includes choosing Staff, Store Admin or Revoke for them: they stop being a platform admin
  everywhere.
- **The last platform admin cannot be demoted**, by themselves or by anyone else.
- **A store admin cannot remove their own admin access if they are this store's last store admin.**
  A platform admin is not stopped by that check, so take care not to remove a store's only admin.
- **No invitation email is sent.** Tell your colleague which address you used.
- **Signing in to a newly created account:** Continue with Google using the same address is the
  supported route. Email-and-password sign-up does not work for an address that already has an
  account.

**What happens after changes are saved:**

- **Access changes on their next page load.** Every `/staff` page checks the role on the server.
- **Every change is recorded** in the role audit log with who made it, whose role changed, the old
  role and the new one. The log is kept in the database; it is not shown on this page.

## Payment Issues — `/staff/payments`

**Purpose:** Find orders where the payment did not complete cleanly, and get them unstuck. Without
this page an affected order sits in *Pending payment* forever, quietly holding its stock.

**Who can access:** Store admins only

**What you can do:** See each payment event the system refused, re-check it against the payment
provider, and recover the order it left stranded. See the orders the scheduled payment check stopped
retrying, and retry them.

**Typical workflow:** A customer says they paid but their order still shows as awaiting payment.
Open this page, find their order, and use the reconcile control to ask the payment provider what
really happened. If the payment did go through, recover the order so it moves on to *Confirmed* and
reaches your picking queue.

**Important fields and filters:** The page lists the 50 most recent refusals for this store. Each row
shows the order it relates to and the amount, so you can match a customer's phone enquiry to a row
quickly.

**Orders the payment sweep stopped retrying:** A second list, below the refusals. A scheduled check
asks the payment provider about orders that are still awaiting payment. If the provider keeps failing,
or rejects the lookup outright, the check stops asking and the order appears here with the reason, the
provider's error code, how many times it tried, and when it stopped. Nothing has been charged or
cancelled because of this. Check the order at the payment provider first, then press **Retry** to make
the scheduled check ask again on its next run (within about 15 minutes). The order number links to the
order's own page.

**Common mistakes and limitations:** This page shows payments the system actively **refused**, not
every order stuck in *Pending payment*. An order whose payment notification simply never arrived is
picked up automatically by a scheduled check instead, so a missing row does not mean nothing is
wrong. Escalate rather than cancelling an order the customer insists they paid for. Refusals that
could not be matched to any order do not appear here at all — they are kept for investigation and are
not something you can action.

**Checking one order from its own page:** You do not need to wait for the scheduled check. Open the
order from Fulfillment & Orders. While it is still *Pending payment*, the order page shows a **Check
payment now** button, which asks the payment provider about that order straight away. If the payment
went through, the order moves to *Confirmed* and the customer is sent their confirmation email. If it
did not, the page tells you what the provider reported, and nothing is changed: this button never
cancels an order or refunds a payment. Once an order is paid, the same page instead shows **Resend
confirmation email**, for a customer who says the email never arrived. It sends the confirmation to
the email address on the order. Check that address first if they still do not receive it. Both buttons
are for store admins only; staff accounts do not see them. Customers coming back from the payment
page are checked automatically, so most "I paid but it still says pending" cases resolve themselves
within seconds.

**A customer who left the payment page without paying:** they are shown **Continue to payment**,
which reopens the same payment for the same order, and **Change my order**, which cancels the order
and puts their items back in their basket. Signed-in customers see the same choices on the order's
page in their account. A customer can no longer cancel an order the payment provider reports as
paid: the system checks first and confirms the order instead. If the provider cannot be reached,
nothing is cancelled, and the customer is asked to try again. An order a customer cancels this way
shows as *Cancelled* and is not an abandoned checkout.

**What happens after changes are saved:** Reconciling asks the payment provider and updates the order
to match reality — it never assumes. Recovering a genuinely paid order moves it into the normal flow,
where it shows up in Fulfillment & Orders like any other confirmed order. Running the same action
twice is safe and will not double-charge or double-confirm anything.

> **Note on operational rules:** For details on how recovered payments enter the order lifecycle, see the canonical [Order & Fulfilment Operations](/staff/runbook/order-fulfilment-core) guide.



## Import stock file — `/staff/products/import`

**Purpose:** Load or refresh products from your own price or stock list (`.xlsx`, `.xls`, `.csv`): new
products, new prices and sizes, and clean product names, without typing each one in (#1578).

**Who can access:** Store admins only

**What you can do:** Upload a file of up to 2,000 rows. Every row is checked against your products
and becomes a line on a review screen (`/staff/products/import/<import>`), grouped as **Needs a
decision**, **New products**, **Updates**, **Unchanged**, **Skipped**, **Applied** and **Failed**.
For each line you see the clean name, size and price from your file next to the product in your shop
it matches (PLU, price, size, live or hidden), the next-closest product and other sizes. Press
**Decide** (or **Change**) to choose **Update a product** (a suggested one, or any product found by
name, PLU or barcode), **Create new (hidden)** or **Skip**, with a note. **Apply** writes the lines
decided as Update or Create; **Undo this import** removes the products it created that nobody has
touched since and puts back fields it changed. **Import settings**
(`/staff/products/import/settings`) holds which column is which, the default category, the naming and
filter rules (general grocery, spices, rice, fish), brand spellings, spelling fixes, words that mean
the same product, section headings, category-column text and file-name rules.

**Typical workflow:** Choose the file. The first time, pick which column holds the name (required),
size, price, PLU, barcode, brand and category, the category for rows that don't say, and the rules
that fit what you sell; this is saved as your import settings. Open **Needs a decision** and decide
each line (held lines show the question). Check **New products** and **Updates**, then press
**Apply**. Switch new products on in `/staff/products` once they have images and stock.

**Important fields and filters:** Only lines decided as Update or Create are written. Lines that
still need a decision wait, and the import stays open: decide them later and press Apply again.

**Common mistakes and limitations:** A line is only suggested as an update when the brand, size and
name clearly match; anything uncertain needs your decision, and a different size is never the same
product. New products are created **hidden**, stock unknown. A live product's price is not changed,
fields staff edited by hand and blank cells in the file are kept, and existing PLUs are never
replaced. After you save import settings, an open import needs **Refresh plan** before it can be
applied. Uploading the same file again after applying creates nothing new. Images are not imported.

**What happens after changes are saved:** Each line is written in its own transaction, so one bad
line does not stop the rest, and a line is never applied twice even if Apply is pressed in two tabs.
Results show per line. New products appear in `/staff/products` under the Hidden filter.



## Onboarding Readiness — `/staff/onboarding`

**Purpose:** Comprehensive audit dashboard tracking all required storefront configuration, benchmarked against `https://aheedfoodcentre.nocaped.com/`, with completion percentage and launch readiness status.

**Who can access:** Store admins only

**What you can do:** Audit store configuration across 8 key operational domains, track completion progress toward launch readiness, review validation rules for missing fields, and deep-link directly to administrative screens to configure outstanding items.

**Typical workflow:** When onboarding a new vendor or reviewing store configuration before public launch, open this dashboard. Check the overall completion percentage and readiness status (`LAUNCH_READY`, `NEEDS_ATTENTION`, `IN_PROGRESS`). Filter by "Action Required (Missing)" to identify unconfigured essential settings. Click "Configure →" beside any item to navigate directly to its configuration tab. Revisit the dashboard to verify 100% completion before marketing the store.

**Important fields and filters:** Filters allow viewing All Items, Action Required (Missing), Configured, or Planned/External. Audited categories cover Storefront Identity & Chrome, Visual Theme & Brand Primitives, Storefront Copy & Badges, Fulfilment & Delivery, Footer Location & Legal Compliance, Customer Communication, Catalogue & ADR-007 Inventory Safeguards, and Platform Infrastructure.

**Common mistakes and limitations:** This dashboard is a read-only audit and benchmarking view; it displays live data and direct links to editing forms, but does not edit records directly. Planned features (such as Cloudflare Email Sending #1217, live Stripe keys #113, and external apex DNS) are clearly marked and do not block in-app configuration.

**What happens after changes are saved:** After configuring settings on their respective tabs (such as Storefront, Delivery areas, Fulfilment, or Team & Access), returning to the Onboarding Readiness dashboard automatically recalculates the completion percentage and updates the readiness status in real time.

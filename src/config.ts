// Everything a launch-day change is likely to touch lives here: name, prices, limits.

export const BRAND = process.env.BRAND_NAME ?? "Sendpaper";
export const BASE_URL = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
// Mintlify docs site (https://sendpaper.mintlify.site, later docs.sendmypaper.com); unset = built-in /docs page.
export const DOCS_URL = (process.env.DOCS_URL ?? "").replace(/\/$/, "");
// Public "write a review" page on Trustpilot (shown after checkout). Reviews from this link are NOT marked Verified;
// those come only from Trustpilot's own invitations (env.trustpilotBcc).
export const TRUSTPILOT_REVIEW_URL = "https://www.trustpilot.com/evaluate/sendmypaper.com";
// Shown next to every way to pay (order form, order page, group page, pay page, order links; 2026-12-25).
export const AGREE_HTML = `By paying you agree to our <a href="/terms" target="_blank">Terms</a> and <a href="/content-policy" target="_blank">content policy</a>.`;
export const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL ?? "support@sendmypaper.com";
// Sendpaper's own social profiles: linked in every page footer and listed as the Organization's sameAs (homepage
// JSON-LD). Semrush (2026-11-09) flags a site with no X or LinkedIn link. X and LinkedIn from Ryan 2026-11-09.
// Only add accounts that are Sendpaper's own (not Ryan's personal one). `name` is the footer link text.
export const SOCIAL: { name: string; url: string }[] = [
  { name: "@sendpaperapp on X", url: "https://x.com/sendpaperapp" },
  { name: "LinkedIn", url: "https://www.linkedin.com/company/143959257" },
];

function parseReturnAddress(raw: string | undefined): { name: string; company?: string; line1: string; line2?: string; city: string; state: string; zip: string } | null {
  if (!raw?.trim()) return null;
  try {
    const a = JSON.parse(raw);
    return a && a.name && a.line1 && a.city && a.state && a.zip ? a : null;
  } catch {
    return null;
  }
}

export const env = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: process.env.DATABASE_URL ?? "postgres://localhost:5432/sendpaper",
  stripeSecret: process.env.STRIPE_SECRET_KEY ?? "",
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET ?? "",
  // Public pk_live_… / pk_test_… key from the SAME Stripe account and mode as STRIPE_SECRET_KEY (2026-12-06). Set: the
  // pay links show Stripe's Embedded Checkout on our own page. Unset: they redirect to Stripe's hosted page as before.
  stripePublishableKey: process.env.STRIPE_PUBLISHABLE_KEY ?? "",
  // Optional coupon-only restricted key (Ryan, 2026-10-05): creates the first-order discount coupons, so the main
  // checkout key never needs Coupons: Write. Falls back to the main key when unset.
  stripeCouponKey: process.env.STRIPE_COUPON_KEY ?? "",
  adminToken: process.env.ADMIN_TOKEN ?? "",
  // Signs unsubscribe links (subscribers.ts); falls back to a value derived from ADMIN_TOKEN.
  unsubscribeSecret: process.env.UNSUBSCRIBE_SECRET ?? "",
  // Optional: email the operator when an order is paid. Without it, paid orders only show in /admin.
  resendKey: process.env.RESEND_API_KEY ?? "",
  notifyEmail: process.env.NOTIFY_EMAIL ?? "",
  notifyFrom: process.env.NOTIFY_FROM ?? "Sendpaper <onboarding@resend.dev>",
  // Status emails to customers (paid, mailed, refunded) go out through Resend from this address once
  // RESEND_API_KEY is set; the domain must be verified in Resend first. Replies go to SUPPORT_EMAIL.
  customerEmailFrom: process.env.CUSTOMER_EMAIL_FROM ?? "Sendpaper <orders@sendmypaper.com>",
  // Optional blind copy of every customer email, so the operator can see they're going out (Ryan, 2026-10-31).
  customerEmailBcc: process.env.CUSTOMER_EMAIL_BCC ?? "",
  // Trustpilot Automatic Feedback Service (Ryan, 2026-12-13): the private BCC address from Trustpilot Business
  // (Get reviews > Automatic Feedback Service). Copied on a customer's FIRST "mailed" email, so Trustpilot sends them
  // its own invitation and the review is marked Verified. Unset = no invitations.
  trustpilotBcc: process.env.TRUSTPILOT_BCC ?? "",
  // USPS Tracking 3.2 (developers.usps.com app's Consumer Key / Secret): checks certified letters for delivery and
  // sends the "delivered" email (usps.ts). Unset = no delivery checks.
  uspsClientId: process.env.USPS_CLIENT_ID ?? "",
  uspsClientSecret: process.env.USPS_CLIENT_SECRET ?? "",
  // "on" = also send the "delivered" email. Anything else: deliveries are only recorded (usps.ts).
  deliveredEmails: process.env.DELIVERED_EMAILS === "on",
  // Our Stripe business profile network id (profile_…). Agents scope shared payment tokens to it.
  stripeNetworkId: process.env.STRIPE_NETWORK_ID ?? "",
  // PostGrid print & mail. test_sk_… renders proofs but never mails; live_sk_… PRINTS AND MAILS FOR REAL.
  postgridKey: process.env.POSTGRID_API_KEY ?? "",
  // Live key used ONLY to check addresses before an order is created (addresscheck.ts); prod falls back to
  // POSTGRID_API_KEY when that one is live. Set it locally to test the check while POSTGRID_API_KEY stays test.
  postgridVerifyKey: process.env.POSTGRID_VERIFY_KEY ?? "",
  // PostHog project key (public, phc_…). Unset locally so dev traffic never pollutes the numbers.
  posthogKey: process.env.POSTHOG_KEY ?? "",
  // Personal API key with Query: Read, so /admin/stats can show PostHog's website numbers. Never sent to browsers.
  posthogPersonalKey: process.env.POSTHOG_PERSONAL_API_KEY ?? "",
  // Optional; looked up from the key when unset.
  posthogProjectId: process.env.POSTHOG_PROJECT_ID ?? "",
  // OpenAI (ChatGPT) ads measurement pixel, public by design (Ryan's Ads Manager, 2026-11-22). Only on the live
  // domain by default so local testing never sends events to the real pixel; set OPENAI_PIXEL_ID to override.
  // Sendpaper as the return address (Ryan, 2026-12-20): a US address as JSON {name, company?, line1, line2?, city,
  // state, zip}. Set = certified + return receipt letters can use it (+RETURN_SERVICE_CENTS) and the green card comes
  // to us; Ryan emails the customer a copy. Unset = the option is hidden everywhere.
  returnAddress: parseReturnAddress(process.env.SENDPAPER_RETURN_ADDRESS),
  // Cold outreach from the Workspace mailboxes (outreach.ts, gmail.ts; 2027-01-01). The JSON key of a Google service
  // account with domain-wide delegation for gmail.send + gmail.readonly, raw or base64. Unset = nothing is sent.
  outreachGoogleSa: process.env.OUTREACH_GOOGLE_SA ?? "",
  // Where the open pixel and tracked links in outreach emails point; unset = BASE_URL.
  outreachTrackUrl: (process.env.OUTREACH_TRACK_URL ?? "").replace(/\/$/, ""),
  openaiPixelId: process.env.OPENAI_PIXEL_ID ?? (BASE_URL === "https://sendmypaper.com" ? "7Si9qE3hxPE7iMjevdmcHa" : ""),
};

export type ProductId = "postcard_4x6" | "postcard_6x9" | "postcard_6x11" | "letter" | "letter_certified" | "letter_certified_rr";

// Prices include printing, postage (USPS First-Class) and the envelope. US addresses only.
// Prices (Ryan, 2026-12-06): undercut every no-account rival (research/2026-12-06-pricing-undercut.md in the content
// repo). Certified + return receipt at $10.99 is BELOW cost (PostGrid ~$10.91 + Stripe ~$0.62) on purpose, for share.
export const PRODUCTS: Record<ProductId, { name: string; cents: number; blurb: string; size: string }> = {
  postcard_4x6: { name: "Postcard 4×6", cents: 169, size: "4 × 6 in", blurb: "Full-color front, your message on the back." },
  postcard_6x9: { name: "Postcard 6×9", cents: 179, size: "6 × 9 in", blurb: "Bigger card, more room for a photo and a note." },
  // 6×11 (Ryan, 2026-10-04): PostGrid's largest postcard ("11x6").
  postcard_6x11: { name: "Postcard 6×11", cents: 249, size: "6 × 11 in", blurb: "Our biggest card: a big photo and a longer note." },
  // $1.39 (Ryan, 2026-12-28; was $1.99). About break-even for ONE one-page letter paid alone by card: PostGrid $1.059
  // + Stripe $0.34 = $1.40. Each extra PDF page costs us $0.10 more, so longer letters lose money (Ryan: "fine if we
  // lose on longer letters for right now"). He turned down $1.29 (about $0.11 lost per letter).
  letter: { name: "Letter", cents: 139, size: "8.5 × 11 in", blurb: "Up to 3 printed pages, folded into a #10 envelope." },
  // Certified Mail (Ryan, 2026-10-04): same letter, sent via USPS Certified Mail through PostGrid's extraService.
  letter_certified: { name: "Certified letter", cents: 999, size: "8.5 × 11 in", blurb: "USPS Certified Mail: a tracking number and a USPS record of delivery." },
  letter_certified_rr: { name: "Certified letter + return receipt", cents: 1099, size: "8.5 × 11 in", blurb: "USPS Certified Mail with a return receipt: who signed for it, and when." },
};

// Postcard sizes in one place: the API/MCP size name, our product, PostGrid's size name and the trim size in inches
// (landscape, width × height). Print sheets add a 0.125in bleed on every side.
export const POSTCARD_SIZES = {
  "4x6": { product: "postcard_4x6", postgrid: "6x4", w: 6, h: 4 },
  "6x9": { product: "postcard_6x9", postgrid: "9x6", w: 9, h: 6 },
  "6x11": { product: "postcard_6x11", postgrid: "11x6", w: 11, h: 6 },
} as const satisfies Record<string, { product: ProductId; postgrid: string; w: number; h: number }>;
export type PostcardSize = keyof typeof POSTCARD_SIZES;
export const POSTCARD_SIZE_NAMES = Object.keys(POSTCARD_SIZES) as [PostcardSize, ...PostcardSize[]];
export const postcardProduct = (size: string | undefined): ProductId => (POSTCARD_SIZES[size as PostcardSize] ?? POSTCARD_SIZES["4x6"]).product;
export const postcardSpec = (p: ProductId) => Object.values(POSTCARD_SIZES).find((s) => s.product === p) ?? POSTCARD_SIZES["4x6"];

// First-order discount (Ryan): "First postcard free" (10-04) -> "$1 off" (10-04) -> 20% off as a temporary promo
// (10-05), shown in a site-wide banner. Any product, once per return address. Set to 0 to end the promotion: the
// discount, the banner and every mention of it switch off together. Ended 2026-12-06 with the price cut (Ryan).
export const FIRST_ORDER_DISCOUNT_PCT = 0;
export const OFFER_ACTIVE = FIRST_ORDER_DISCOUNT_PCT > 0;
export const OFFER_LINE = `${FIRST_ORDER_DISCOUNT_PCT}% off your first order`;
export const firstOrderDiscount = (listCents: number) => Math.round((listCents * FIRST_ORDER_DISCOUNT_PCT) / 100);

// Business accounts (Ryan, 2026-12-28, accounts.ts): $25 a month adds $25 to the account's balance, which pays for 20
// letters at $1.25. More letters cost the same $1.25, paid from balance the account tops up. Only a plain letter has
// the plan rate; every other product and add-on is paid from the balance at its list price.
export const ACCOUNT_PLAN = { name: "Business", monthlyCents: 2500, letters: 20, letterCents: 125, topUps: [2500, 5000, 10000] };

// Express delivery (Ryan, 2026-10-05): PostGrid mailingClass "express" = USPS Priority Mail, 1–3 days, tracked.
// Postcards and letters; NOT with Certified Mail (PostGrid rejects express + extraService). Priced at cost (Ryan,
// 2026-12-06): PostGrid Starter lists express at $19.00 (+$19.59 would be break-even with Stripe); rounded up to
// +$21.99 (Ryan, 2026-12-06).
export const EXPRESS_CENTS = 2199;

// Letters can carry one photo (Ryan, 2026-10-04); a letter with a photo prints in color for this surcharge.
export const COLOR_LETTER_CENTS = 100;
// "Use Sendpaper as the return address" on certified + return receipt letters (Ryan, 2026-12-20): +$9.99. A return
// receipt can't go to a return address outside the US (Ryan's rule), so senders abroad need this or plain certified.
export const RETURN_SERVICE_CENTS = 999;
export const returnServiceOn = () => Boolean(env.returnAddress);
type Sender = { name: string; company?: string; line1: string; line2?: string; city: string; state?: string; zip?: string; country?: string };
// Return address on the envelope. With "Sendpaper as return address" (2026-12-20) it's our US address, with the
// customer's name on top ("<name> c/o Sendpaper") so the returned green card can be matched to the order.
export function envelopeFrom<A extends Sender>(o: { from_address: A; return_to_sendpaper?: boolean }): A {
  const us = env.returnAddress;
  // Without the setting the customer's own address is shown; sendToPrint refuses such an order instead.
  if (!o.return_to_sendpaper || !us) return o.from_address;
  return { name: o.from_address.name.slice(0, 40), company: `c/o ${us.name}`, line1: us.line1, ...(us.line2 ? { line2: us.line2 } : {}), city: us.city, state: us.state, zip: us.zip } as unknown as A;
}


// Every letter product shares the letter layout and limits; certified ones add a USPS extra service.
export const isLetter = (p: ProductId) => p === "letter" || p === "letter_certified" || p === "letter_certified_rr";
export const EXTRA_SERVICE: Partial<Record<ProductId, "certified" | "certified_return_receipt">> = {
  letter_certified: "certified",
  letter_certified_rr: "certified_return_receipt",
};
export type Certified = "none" | "certified" | "certified_return_receipt";
export const letterProduct = (c: Certified | undefined): ProductId =>
  c === "certified" ? "letter_certified" : c === "certified_return_receipt" ? "letter_certified_rr" : "letter";

export const LIMITS = {
  // The ceiling for any card; what actually fits depends on the size and font (msgfit.ts): about 680 characters of
  // handwriting on a 4×6, far more on the bigger cards.
  postcardMessage: 2000,
  postcardHeadline: 60,
  postcardCaption: 80,
  letterBody: 9000, // roughly 3 single-spaced pages
  imageBytes: 6 * 1024 * 1024,
  // Letters from a customer's own PDF: normalized to 8.5×11, plus the blank address page PostGrid adds.
  pdfPages: 6,
  pdfBytes: 15 * 1024 * 1024,
};

export const US_STATES = [
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "DC", "FL", "GA", "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA",
  "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM", "NY", "NC", "ND", "OH", "OK", "OR",
  "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY", "PR", "VI", "GU", "AS", "MP",
  "AA", "AE", "AP",
];

// Return addresses may be outside the US; recipients stay US-only (Ryan, 2026-10-31). A London sender had to fake
// "London, CA 93654" to get past the form and PostGrid's live address check refused it; real UK senders verified
// live, and test mode accepted them on letters, certified letters and postcards. Names come from ICU; the excluded
// codes are retired, non-country or pseudo regions, plus US territories (those are US addresses with a state code).
const NOT_COUNTRIES = new Set(
  "AC AN BU CP CQ CS DD DG EA EU EZ FX IC QO SU TA TP UN XA XB YD YU ZR ZZ US PR VI GU AS MP UM".split(" "),
);
const REGION_NAMES = new Intl.DisplayNames(["en"], { type: "region" });
export const COUNTRIES: { code: string; name: string }[] = Array.from({ length: 26 * 26 }, (_, i) =>
  String.fromCharCode(65 + Math.floor(i / 26), 65 + (i % 26)),
)
  .flatMap((code) => {
    const name = NOT_COUNTRIES.has(code) ? undefined : REGION_NAMES.of(code);
    return name && name !== code && name !== "Unknown Region" ? [{ code, name }] : [];
  })
  .sort((a, b) => a.name.localeCompare(b.name));
const COUNTRY_CODES = new Set(COUNTRIES.map((c) => c.code));
export const isSenderCountry = (code: string) => code === "US" || COUNTRY_CODES.has(code);
export const countryName = (code: string | undefined) => (!code || code === "US" ? "United States" : (REGION_NAMES.of(code) ?? code));

import { templateOf } from "./templates.ts";
import { fitFor } from "./msgfit.ts";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { envelopeFrom } from "./config.ts";
import { ACCOUNT_PLAN, BASE_URL, COLOR_LETTER_CENTS, EXPRESS_CENTS, EXTRA_SERVICE, RETURN_SERVICE_CENTS, returnServiceOn, firstOrderDiscount, LIMITS, POSTCARD_SIZE_NAMES, POSTCARD_SIZES, PRODUCTS, US_STATES, isLetter, isSenderCountry, type ProductId } from "./config.ts";
import { pool } from "./db.ts";
import { postcardLayout, THEME_NAMES } from "./render.ts";
import { PREVIEW_IMAGES } from "./preview-image.ts";
import { track } from "./analytics.ts";
import { emailCustomer } from "./email.ts";
import { assertDeliverable, type AddressFailure, type CheckContext } from "./addresscheck.ts";

export const STATUSES = ["awaiting_payment", "paid", "printing", "mailed", "cancelled", "refunded"] as const;
export type Status = (typeof STATUSES)[number];

const STATUS_COPY: Record<Status, string> = {
  awaiting_payment: "Waiting for payment. Nothing is printed until the checkout link is paid.",
  paid: "Paid. In the print queue; it usually goes out within 1 business day.",
  printing: "Being printed.",
  mailed: "Mailed via USPS First-Class. Delivery usually takes 1–5 business days.",
  cancelled: "Cancelled. Nothing was mailed.",
  refunded: "Refunded. Nothing was mailed.",
};

export function newId(prefix: string) {
  // 80 bits, Crockford-ish base32: unguessable, since the order page is reachable by id alone.
  const alphabet = "0123456789abcdefghjkmnpqrstvwxyz";
  return prefix + "_" + Array.from(randomBytes(16), (b) => alphabet[b & 31]).join("");
}

export const AddressSchema = z.object({
  name: z.string().trim().min(1, "Add a name").max(60, "Keep the name to 60 characters").describe("Recipient or sender full name"),
  company: z.string().trim().max(60).optional().describe("Company name, printed under the person's name"),
  line1: z.string().trim().min(3, "Add the street address (at least 3 characters)").max(64, "Keep the street address to 64 characters; put the apartment or suite in line 2").describe("Street address"),
  line2: z.string().trim().max(64, "Keep the apartment or suite to 64 characters").optional().describe("Apartment, suite, unit"),
  city: z.string().trim().min(2, "Add the city").max(40, "Keep the city to 40 characters").describe("City"),
  state: z
    .string()
    .trim()
    .transform((s) => s.toUpperCase())
    .refine((s) => US_STATES.includes(s), "Use a two-letter US state code, e.g. CA")
    .describe("Two-letter US state code, e.g. NY"),
  zip: z
    .string()
    .trim()
    .regex(/^\d{5}(-\d{4})?$/, "Use a 5-digit US ZIP code (or ZIP+4)")
    .describe("5-digit US ZIP code, or ZIP+4"),
});
export type Address = z.infer<typeof AddressSchema>;

// The return address may be outside the US (Ryan, 2026-10-31); recipients stay US-only (AddressSchema). A US sender,
// with or without `country`, keeps every US rule and is stored without `country`, so existing orders, senderKey and
// API responses are unchanged. Abroad, state and postcode are optional (PostGrid filled in a missing UK postcode).
const POSTCODE = /^[A-Za-z0-9][A-Za-z0-9 -]{1,10}$/;
export const SenderAddressSchema = z
  .object({
    name: z.string().trim().min(1, "Add a name").max(60, "Keep the name to 60 characters").describe("Sender full name"),
    company: z.string().trim().max(60).optional().describe("Company name, printed under the person's name"),
    line1: z.string().trim().min(3, "Add the street address (at least 3 characters)").max(64, "Keep the street address to 64 characters; put the apartment or suite in line 2").describe("Street address"),
    line2: z.string().trim().max(64, "Keep the apartment or suite to 64 characters").optional().describe("Apartment, suite, unit"),
    city: z.string().trim().min(2, "Add the city").max(40, "Keep the city to 40 characters").describe("City or town"),
    state: z.string().trim().max(40).optional().describe("US: two-letter state code, e.g. NY (required). Elsewhere: region, county or province, if the address uses one"),
    zip: z.string().trim().max(12).optional().describe("US: 5-digit ZIP code or ZIP+4 (required). Elsewhere: postcode"),
    country: z
      .string()
      .trim()
      .transform((s) => s.toUpperCase())
      .optional()
      .describe("Two-letter country code (ISO 3166-1), e.g. GB. Defaults to US. The return address can be outside the US; the recipient must be in the US."),
  })
  .superRefine((a, ctx) => {
    const country = a.country || "US";
    if (!isSenderCountry(country)) {
      ctx.addIssue({ code: "custom", path: ["country"], message: "Use a two-letter country code, e.g. GB (US territories use country US with their state code, e.g. PR)" });
    } else if (country === "US") {
      if (!US_STATES.includes((a.state ?? "").toUpperCase())) ctx.addIssue({ code: "custom", path: ["state"], message: "Use a two-letter US state code, e.g. CA" });
      if (!/^\d{5}(-\d{4})?$/.test(a.zip ?? "")) ctx.addIssue({ code: "custom", path: ["zip"], message: "Use a 5-digit US ZIP code (or ZIP+4)" });
    } else if (a.zip && !POSTCODE.test(a.zip)) {
      ctx.addIssue({ code: "custom", path: ["zip"], message: "Use the postcode as written locally, letters, digits and spaces" });
    }
  })
  .transform(({ country, state, zip, ...rest }) => {
    const c = country || "US";
    if (c === "US") return { ...rest, state: state!.toUpperCase(), zip: zip! };
    return { ...rest, ...(state ? { state } : {}), ...(zip ? { zip: zip.toUpperCase() } : {}), country: c };
  });
// Older code paths and every stored order before 2026-10-31 have no `country`: that means US.
export type SenderAddress = Address | { name: string; company?: string; line1: string; line2?: string; city: string; state?: string; zip?: string; country: string };
export { envelopeFrom };
export const isAbroad = (a: SenderAddress) => "country" in a && Boolean(a.country) && a.country !== "US";

const imageUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((u) => /^https:\/\//.test(u) || /^\/images\/img_[a-z0-9]+$/.test(u) || templateOf(u) !== null, "Image must be an https:// URL");

export const PostcardContentSchema = z
  .object({
    layout: z
      .enum(["headline", "photo", "photo_caption", "collage"])
      .optional()
      .describe("Front layout: headline (big text on a color), photo (one full-bleed photo), photo_caption (photo with a caption band), collage (2-4 photos). Inferred from the fields when omitted."),
    front_image_url: imageUrl.optional().describe("https URL of a photo or design for the front (JPG or PNG); for photo and photo_caption"),
    front_images: z.array(imageUrl).min(2).max(4).optional().describe("Collage: 2 to 4 https photo URLs, laid out in a grid"),
    caption: z.string().trim().min(1).max(LIMITS.postcardCaption).optional().describe("photo_caption: short text over a band at the bottom of the photo"),
    front_headline: z
      .string()
      .trim()
      .max(LIMITS.postcardHeadline)
      .optional()
      .describe("headline layout: big text for the front, e.g. 'Happy birthday, Sam!'"),
    front_theme: z.enum(THEME_NAMES).default("ink").describe("headline layout: color theme (ink, sky, sunset, forest, rose, sand, night, mint)"),
    headline_font: z.enum(["serif", "sans", "script"]).default("serif").describe("Font for the headline or caption: serif, sans or script (handwritten)"),
    message: z.string().trim().min(1).max(LIMITS.postcardMessage).describe("The message on the back. It prints as large as fits: about 600 characters fit a 4x6 in handwriting, more on bigger cards; a message too long for the card is refused"),
    message_font: z.enum(["handwriting", "serif", "sans"]).default("handwriting").describe("Font for the message on the back"),
  })
  .superRefine((c, ctx) => {
    const layout = postcardLayout(c);
    const need = (ok: unknown, path: string, message: string) => { if (!ok) ctx.addIssue({ code: "custom", path: [path], message }); };
    if (layout === "headline") need(c.front_headline, "front_headline", "Give the front a headline (or choose a photo layout)");
    if (layout === "photo" || layout === "photo_caption") need(c.front_image_url, "front_image_url", "Add a front photo (front_image_url)");
    if (layout === "photo_caption") need(c.caption, "caption", "Add a caption for the photo_caption layout");
    if (layout === "collage") need((c.front_images ?? []).length >= 2, "front_images", "A collage needs 2 to 4 photos (front_images)");
  });

// A letter is either text we lay out (body, optional photo) or the customer's own PDF (pdf_url).
const pdfUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((u) => /^https:\/\//.test(u) || /^\/files\/file_[a-z0-9]+$/.test(u), "PDF must be an https:// URL");

export const LetterContentSchema = z
  .object({
    body: z
      .string()
      .trim()
      .min(1)
      .max(LIMITS.letterBody)
      .optional()
      .describe("Full letter text. Plain text; blank lines separate paragraphs. Use this OR pdf_url."),
    pdf_url: pdfUrl
      .optional()
      .describe(`Mail your own document instead of body text: a public https link to a PDF (up to ${LIMITS.pdfPages} pages). Pages are fitted to 8.5×11 and a blank address page is added in front.`),
    color: z.boolean().optional().describe("PDF letters only: print in color (costs a little more; see get_pricing). Text letters print in color automatically when they include image_url."),
    font: z.enum(["serif", "sans"]).default("serif").describe("Typeface for the letter body (text letters)"),
    image_url: imageUrl
      .optional()
      .describe("Text letters only: optional photo printed at the top (https JPG or PNG). A letter with a photo prints in color, for a small surcharge (see get_pricing)."),
    // Set by the server after it fetches and normalizes the PDF; agents don't send it.
    pdf_pages: z.number().int().optional().describe("Set by Sendpaper: page count of the PDF"),
  })
  .refine((c) => Boolean(c.body) !== Boolean(c.pdf_url), "Give the letter either body text or a pdf_url, not both")
  .refine((c) => !(c.pdf_url && c.image_url), "A PDF letter can't also have image_url; put the image inside the PDF");


const common = {
  to: AddressSchema.describe("Recipient's US mailing address"),
  from: SenderAddressSchema.describe("Return address; printed on the mail piece. May be outside the US (set country)"),
  customer_email: z.string().trim().email("Enter your full email address, like name@example.com").optional().describe("Where to send the receipt and status updates"),
  idempotency_key: z
    .string()
    .trim()
    .max(120)
    .optional()
    .describe("A random unique string, e.g. a UUID; retrying the same request with the same key returns the original order instead of creating a duplicate. A key already used for a different request is refused"),
};

// Express: USPS Priority Mail (1–3 days, tracked) instead of First-Class. Not combinable with Certified Mail.
const express = z.boolean().default(false).describe("Send by express (USPS Priority Mail, usually 1–3 days, with tracking) for an extra charge; see get_pricing. Not available with certified, or with a return address (from) outside the US.");

export const CreatePostcardSchema = z.object({
  size: z.enum(POSTCARD_SIZE_NAMES).default("4x6").describe("Postcard size: 4x6, 6x9 or 6x11 (see get_pricing for prices)"),
  ...common,
  express,
  content: PostcardContentSchema.describe("Front (an image URL or a headline) and the message on the back"),
}).superRefine((p, ctx) => {
  // Ryan, 2026-12-25: no Express with a return address outside the US (same PostGrid limit as Certified, unconfirmed
  // for Priority, so we don't take the order).
  if (p.express && isAbroad(p.from)) ctx.addIssue({ code: "custom", path: ["express"], message: "Express (USPS Priority Mail) can't be sent with a return address outside the US. Send it First-Class (express: false)." });
  // The message is sized to fit the back (msgfit.ts); one that wouldn't fit at the smallest size is refused, not cut off.
  const card = POSTCARD_SIZES[p.size];
  if (p.content.message && !fitFor(p.content.message, p.content.message_font, card.w, card.h).fits)
    ctx.addIssue({ code: "custom", path: ["content", "message"], message: `This message is too long for a ${p.size} postcard. Shorten it, choose a bigger size${p.content.message_font === "serif" ? "" : ", or use message_font serif (it fits the most text)"}.` });
});
export const CreateLetterSchema = z.object({
  ...common,
  content: LetterContentSchema.describe("The letter: body text (optionally with a photo) or your own PDF"),
  certified: z
    .enum(["none", "certified", "certified_return_receipt"])
    .default("none")
    .describe(
      "USPS Certified Mail. \"certified\": a USPS tracking number and a record of delivery. \"certified_return_receipt\": adds a return receipt with the recipient's signature. \"none\": regular First-Class. Certified needs a return address (from) in the US. Prices: get_pricing.",
    ),
  express,
  return_to_sendpaper: z
    .boolean()
    .default(false)
    .describe(
      "Certified + return receipt only, for an extra charge (see get_pricing): Sendpaper's US address goes on the envelope as the return address, the signed return receipt comes to Sendpaper, and we email the customer a copy. Required for certified mail when the return address (from) is outside the US.",
    ),
})
  .refine((l) => !(l.express && l.certified !== "none"), "Choose either certified or express, not both (certified letters already include tracking)")
  .superRefine((l, ctx) => {
    if (l.return_to_sendpaper && !returnServiceOn())
      ctx.addIssue({ code: "custom", path: ["return_to_sendpaper"], message: "Using Sendpaper as the return address isn't available right now." });
    else if (l.return_to_sendpaper && l.certified !== "certified_return_receipt")
      ctx.addIssue({ code: "custom", path: ["return_to_sendpaper"], message: "Sendpaper as the return address is only for certified letters with a return receipt." });
    // Ryan, 2026-12-21 (was return receipt only, 2026-12-20): no Certified Mail with a return address outside the US.
    // PostGrid refused a paid certified letter from abroad ("usps_first_class_certified" needs the return address in
    // the recipient's country). Only Sendpaper as the return address (a US one) gets around it.
    if (l.express && isAbroad(l.from)) ctx.addIssue({ code: "custom", path: ["express"], message: "Express (USPS Priority Mail) can't be sent with a return address outside the US. Send it First-Class (express: false)." });
    if (l.certified !== "none" && isAbroad(l.from) && !l.return_to_sendpaper)
      ctx.addIssue({
        code: "custom",
        path: ["certified"],
        message: returnServiceOn()
          ? "Certified Mail can't be sent with a return address outside the US. Send it as a regular letter (certified: none), or choose certified_return_receipt with Sendpaper as the return address (return_to_sendpaper, extra charge)."
          : "Certified Mail can't be sent with a return address outside the US. Send it as a regular letter (certified: none).",
      });
  });

export type OrderRow = {
  id: string;
  product: ProductId;
  status: Status;
  to_address: Address;
  from_address: SenderAddress;
  content: Record<string, string>;
  price_cents: number;
  customer_email: string | null;
  source: string;
  client: string | null;
  idempotency_key: string | null;
  request_hash?: string | null;
  stripe_session: string | null;
  stripe_payment: string | null;
  operator_note: string | null;
  events: { at: string; status: string; note?: string }[];
  created_at: Date;
  paid_at: Date | null;
  mailed_at: Date | null;
  print_provider: string | null;
  print_id: string | null;
  print_status: string | null;
  print_error: string | null;
  free_offer: boolean;
  discount_cents: number;
  express: boolean;
  // Certified + return receipt mailed with Sendpaper's US address as the return address (+RETURN_SERVICE_CENTS);
  // the return receipt comes to us and Ryan emails the customer a copy (2026-12-20).
  return_to_sendpaper?: boolean;
  batch_id: string | null;
  analytics_id: string | null;
  utm: string | null;
  is_test: boolean;
  tracking_number: string | null;
  delivered_at?: Date | null;
  delivery_summary?: string | null;
  // What PostGrid last reported about the mailed piece (fulfill.ts syncMailed): status, imbStatus, carrierTracking.
  print_tracking?: Record<string, unknown> | null;
  // The person chose "Send anyway" past these USPS check failures (field, country, PostGrid's codes, what we showed).
  address_override?: AddressFailure[] | null;
  // Last time the pay link made a Stripe Checkout session for this order, and how many times (2026-12-14).
  checkout_opened_at?: Date | null;
  checkout_opens?: number;
  // A business account's mail (accounts.ts): priced at the account's rates and paid from its balance, never by card.
  account_id?: string | null;
};

type CreateInput = {
  product: ProductId;
  to: Address;
  from: SenderAddress;
  content: object;
  // The content as the caller sent it, when `content` was changed since (a linked PDF gets a new stored copy each time).
  request_content?: object;
  customer_email?: string;
  idempotency_key?: string;
  source: "web" | "api" | "mcp";
  client?: string;
  // The website visitor's PostHog id, so the order's events join their browsing funnel.
  analytics_id?: string;
  // First-touch campaign "<utm_source>/<utm_campaign>" of the website visitor, e.g. "twitter/x_reply".
  utm?: string;
  // The person saw the USPS warning on /send and chose "Send anyway" (2026-12-06, Ryan: a typo is on them).
  send_anyway?: boolean;
  express?: boolean;
  return_to_sendpaper?: boolean;
  batch_id?: string;
  // A cart on the website (2026-12-27): this order joins the cart's group, and `to` is still checked (in a group made
  // from one request, batch_id, the recipients were checked together beforehand).
  cart_id?: string;
  account_id?: string;
};

// Idempotency keys are shared by every caller (there are no accounts), so a key alone must never open an order: it
// holds names, addresses and the letter. Only a repeat of the SAME request gets the order back (2026-12-25).
export class IdempotencyConflict extends Error {
  constructor() {
    super("This idempotency key was already used for a different request. Use a new random key, e.g. a UUID.");
  }
}
type RequestParts = Pick<CreateInput, "product" | "to" | "from" | "content" | "customer_email" | "express" | "return_to_sendpaper">;
// Keys sorted, because jsonb doesn't keep the order they were written in.
const canonical = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canonical)
  : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, canonical(x)]))
  : v;
export function requestHash(r: RequestParts) {
  const parts = [r.product, r.to, r.from, r.content, r.customer_email ?? null, Boolean(r.express), Boolean(r.return_to_sendpaper)];
  return createHash("sha256").update(JSON.stringify(canonical(parts))).digest("hex");
}
const inputHash = (i: CreateInput) => requestHash({ ...i, content: i.request_content ?? i.content });
export function isSameRequest(o: OrderRow, i: CreateInput) {
  // A group member's order links to the whole group, so a single request never gets one back (or the reverse).
  if (Boolean(o.batch_id) !== Boolean(i.batch_id)) return false;
  if (o.request_hash) return o.request_hash === inputHash(i);
  // Orders from before request_hash: compare what was stored. The email is left out (Stripe may have filled it in).
  const old = { product: o.product, to: o.to_address as Address, from: o.from_address, content: o.content, express: o.express, return_to_sendpaper: o.return_to_sendpaper };
  return requestHash(old) === requestHash({ ...i, customer_email: undefined });
}

// A letter printed in color (a photo, or a PDF with color on) and express delivery cost extra; everything else is
// the product's list price.
export const printsInColor = (product: ProductId, content: Record<string, any>) => isLetter(product) && Boolean(content?.image_url || (content?.pdf_url && content?.color));
export const orderPrice = (product: ProductId, content: Record<string, any>, express = false, returnToUs = false) =>
  PRODUCTS[product].cents + (printsInColor(product, content) ? COLOR_LETTER_CENTS : 0) + (express ? EXPRESS_CENTS : 0) + (returnToUs ? RETURN_SERVICE_CENTS : 0);

// The receipt for an order: what was ordered, each add-on, the discount, and a total that always equals
// price_cents (what we charge). Used by the order page and Stripe Checkout (Ryan, 2026-10-05: show the amount off).
// Older orders whose parts don't add up (e.g. the retired free first postcard) get one line at the charged price.
// A business account pays the plan rate for a plain letter; everything else is the list price (config ACCOUNT_PLAN).
export const accountPrice = (product: ProductId, content: Record<string, any>, express = false, returnToUs = false) =>
  orderPrice(product, content, express, returnToUs) - (product === "letter" ? PRODUCTS.letter.cents - ACCOUNT_PLAN.letterCents : 0);

export type PriceLine = { label: string; cents: number; kind: "product" | "addon" | "discount" };
export function priceLines(o: Pick<OrderRow, "product" | "content" | "express" | "discount_cents" | "price_cents" | "return_to_sendpaper"> & { account_id?: string | null }): PriceLine[] {
  const planRate = Boolean(o.account_id) && o.product === "letter";
  const lines: PriceLine[] = [planRate
    ? { label: `${PRODUCTS[o.product].name} (${ACCOUNT_PLAN.name} rate)`, cents: ACCOUNT_PLAN.letterCents, kind: "product" }
    : { label: PRODUCTS[o.product].name, cents: PRODUCTS[o.product].cents, kind: "product" }];
  if (printsInColor(o.product, o.content)) lines.push({ label: "Color printing", cents: COLOR_LETTER_CENTS, kind: "addon" });
  if (o.express) lines.push({ label: "Express delivery (USPS Priority Mail)", cents: EXPRESS_CENTS, kind: "addon" });
  if (o.return_to_sendpaper) lines.push({ label: "Sendpaper as return address (we email you the signed receipt)", cents: RETURN_SERVICE_CENTS, kind: "addon" });
  if (o.discount_cents) lines.push({ label: "First-order discount", cents: -o.discount_cents, kind: "discount" });
  const sum = lines.reduce((t, l) => t + l.cents, 0);
  return sum === o.price_cents ? lines : [{ label: PRODUCTS[o.product].name, cents: o.price_cents, kind: "product" }];
}

// One first-order discount per return address (normalized street + unit + ZIP5), so a new name on the same
// address doesn't qualify again.
export function senderKey(a: SenderAddress) {
  const norm = (s: string | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  // US keys are unchanged from before international senders; abroad, the whole postcode and the country count.
  if (isAbroad(a)) return `${norm(a.line1)}|${norm(a.line2)}|${norm(a.zip)}|${(a as { country: string }).country}`;
  return `${norm(a.line1)}|${norm(a.line2)}|${(a.zip ?? "").slice(0, 5)}`;
}

// Has this return address ever paid for an order (including the old free first postcards)? Test orders don't count.
async function senderHasPaid(from: SenderAddress, excludeId?: string) {
  const { rows } = await pool.query<{ from_address: SenderAddress }>(
    `SELECT from_address FROM orders WHERE status IN ('paid','printing','mailed') AND NOT is_test AND id <> $1`,
    [excludeId ?? ""],
  );
  const key = senderKey(from);
  return rows.some((r) => senderKey(r.from_address) === key);
}

// Re-check the discount right before charging: if this address paid for another order since this one was created,
// the discount moves to that one and this order goes back to full price.
export async function confirmDiscount(o: OrderRow): Promise<OrderRow> {
  if (!o.discount_cents || o.status !== "awaiting_payment" || !(await senderHasPaid(o.from_address, o.id))) return o;
  const { rows } = await pool.query<OrderRow>(
    "UPDATE orders SET price_cents = price_cents + discount_cents, discount_cents = 0 WHERE id = $1 AND discount_cents > 0 RETURNING *",
    [o.id],
  );
  return rows[0] ?? o;
}

// A group's receipt: identical lines across its orders combined with a quantity, discounts summed into one line.
export type GroupLine = PriceLine & { qty: number };
export function groupLines(orders: OrderRow[]): GroupLine[] {
  const items = new Map<string, GroupLine>();
  let off = 0;
  for (const o of orders) for (const l of priceLines(o)) {
    if (l.kind === "discount") { off += -l.cents; continue; }
    const k = `${l.kind}|${l.label}|${l.cents}`;
    const cur = items.get(k);
    if (cur) cur.qty++; else items.set(k, { ...l, qty: 1 });
  }
  const out = [...items.values()];
  if (off) out.push({ label: "First-order discount", cents: -off, kind: "discount", qty: 1 });
  return out;
}

// A group of orders paid together (one design to many people). Recipients are capped so one checkout stays reviewable.
// 25 → 200 (Ryan, 2026-12-26: "upload a list of addresses"): the website's CSV upload and the REST API take up to 200.
// Typed address blocks on the form and the MCP tools stay at 25 (MAX_TYPED_RECIPIENTS), so the agent tool text that
// OpenAI approved is unchanged.
export const MAX_RECIPIENTS = 200;
export const MAX_TYPED_RECIPIENTS = 25;
export async function getBatch(batchId: string): Promise<OrderRow[]> {
  const { rows } = await pool.query<OrderRow>("SELECT * FROM orders WHERE batch_id = $1 ORDER BY created_at, id", [batchId]);
  return rows;
}

// `recipients` (2–200 addresses) instead of `to`: one order per recipient, grouped by a batch id, ONE checkout (/b/<batch>/pay).
export const RecipientsSchema = z.object({
  recipients: z.array(AddressSchema).min(2, "Give at least 2 recipients, or use `to` for one.").max(MAX_RECIPIENTS, `Up to ${MAX_RECIPIENTS} recipients per order.`),
});

// Creates the group; each recipient's order reuses the idempotency key with its index, so a retry returns the same group.
export async function createGroupOrders(
  recipients: Address[],
  make: (to: Address, key: string | undefined, batchId: string) => Promise<{ order: OrderRow; existing: boolean }>,
  key?: string,
  sendAnyway = false,
  ctx: CheckContext = {},
  cartId?: string, // the website's cart: the new orders join this group instead of starting one
): Promise<{ batchId: string; orders: OrderRow[]; existing: boolean }> {
  // A reused key: the earlier group must fit inside this one, or its page would show this caller other recipients.
  // (Each order's details are compared in createOrder, earlier ones first, before anything new is written.)
  if (key) {
    const keys = Array.from({ length: MAX_RECIPIENTS }, (_, i) => `${key}:${i}`);
    const { rows } = await pool.query<OrderRow>("SELECT * FROM orders WHERE idempotency_key = ANY($1)", [keys]);
    const batch = rows[0]?.batch_id;
    if (rows.length && (!batch || rows.length > recipients.length || rows.some((r) => r.batch_id !== batch))) throw new IdempotencyConflict();
  }
  // Every recipient is checked before the first order is written, so a bad address never leaves half a group behind.
  const overrides = await assertDeliverable(recipients.map((address, i) => ({ field: `recipients.${i}`, address })), { ctx, sentAnyway: sendAnyway });
  let batchId = cartId ?? newId("batch"), existing = false;
  const orders: OrderRow[] = [];
  for (const [i, to] of recipients.entries()) {
    const r = await make(to, key ? `${key}:${i}` : undefined, batchId);
    if (i === 0 && r.existing && r.order.batch_id) { batchId = r.order.batch_id; existing = true; }
    orders.push(r.order);
  }
  if (!existing) for (const f of overrides) {
    const o = orders[Number(f.field.split(".")[1])];
    if (o) await saveOverride(o.id, [f]);
  }
  return { batchId, orders: existing ? await getBatch(batchId) : orders, existing };
}

// The website's cart (Ryan, 2026-12-27: "add a letter to a cart", so several different pieces are paid in one
// checkout). A cart IS a group (batch_id): the first order gets a group id when a second piece is added. Unlike a
// group made from one request, its orders can differ, so anything that says "one design" must ask sameDesign() first.
// Several pieces in words: "3 letters", or "2 letters and 1 postcard" for a mixed cart (Ryan, 2026-12-28: no "pieces of
// mail"). Emails and the one-line Stripe item for a long list use it.
export function mailCount(orders: Pick<OrderRow, "product">[]) {
  const letters = orders.filter((o) => isLetter(o.product)).length, cards = orders.length - letters;
  const say = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  return [letters ? say(letters, "letter") : "", cards ? say(cards, "postcard") : ""].filter(Boolean).join(" and ");
}
export const sameDesign = (orders: Pick<OrderRow, "product" | "express" | "content">[]) =>
  orders.every((o) => o.product === orders[0].product && Boolean(o.express) === Boolean(orders[0].express) && JSON.stringify(canonical(o.content)) === JSON.stringify(canonical(orders[0].content)));

const ID_RE = /^(ord|batch)_[0-9a-z]{16}$/;
export type CartPlan = { batchId?: string; adopt?: string; replace?: string; size: number };
// Where a new website order goes. `cartRef` is the cart's group id, or the id of an unpaid order to start a cart with.
// `replacesRef` is the unpaid order this one is an edit of (Back to the form, change it, submit again): the new order
// takes its place. Anything that is unknown or already paid is ignored, and the order is made on its own.
export async function planCart(cartRef?: string, replacesRef?: string): Promise<CartPlan> {
  const ok = (s?: string) => (s && ID_RE.test(s) ? s : undefined);
  const old = ok(replacesRef)?.startsWith("ord_") ? await getOrder(replacesRef!) : null;
  const replace = old && old.status === "awaiting_payment" ? old : null;
  const ref = ok(cartRef) ?? replace?.batch_id ?? undefined;
  const plan: CartPlan = { replace: replace?.id, size: 0 };
  if (!ref) return plan;
  if (ref.startsWith("batch_")) {
    const orders = await getBatch(ref);
    if (orders.some((o) => o.status === "awaiting_payment")) { plan.batchId = ref; plan.size = orders.length; }
    return plan;
  }
  const first = await getOrder(ref);
  if (!first || first.status !== "awaiting_payment" || first.id === replace?.id) return plan;
  if (first.batch_id) { plan.batchId = first.batch_id; plan.size = (await getBatch(first.batch_id)).length; }
  else { plan.batchId = newId("batch"); plan.adopt = first.id; plan.size = 1; }
  return plan;
}

// After the new order exists: the cart's first order joins the group, and a replaced order leaves it.
export async function settleCart(plan: CartPlan) {
  if (plan.adopt && plan.batchId)
    await pool.query("UPDATE orders SET batch_id = $2 WHERE id = $1 AND batch_id IS NULL AND status = 'awaiting_payment'", [plan.adopt, plan.batchId]);
  if (plan.replace) await removeFromCart(plan.replace, "replaced by an edited order");
}

// Takes an unpaid order out of its cart: cancelled (never mailed, never charged) and no longer listed in the group.
export async function removeFromCart(id: string, note = "removed from the cart by the customer") {
  // One statement, only while still unpaid: a piece being paid for at the same moment is never cancelled.
  const { rows } = await pool.query<OrderRow>(
    `UPDATE orders SET status = 'cancelled', batch_id = NULL, operator_note = $3, events = events || $2::jsonb
     WHERE id = $1 AND status = 'awaiting_payment' RETURNING *`,
    [id, JSON.stringify([{ at: new Date().toISOString(), status: "cancelled", note }]), note],
  );
  const o = rows[0];
  if (o) track("order_cancelled", analyticsId(o), { order_id: o.id, product: o.product, source: o.source, client: o.client, free: o.free_offer, price_cents: o.price_cents });
  return o ?? null;
}

export function batchSummary(batchId: string, orders: OrderRow[]) {
  const unpaid = orders.filter((o) => o.status === "awaiting_payment");
  const cents = orders.reduce((t, o) => t + o.price_cents, 0), off = orders.reduce((t, o) => t + o.discount_cents, 0);
  return {
    id: batchId,
    count: orders.length,
    url: `${BASE_URL}/b/${batchId}`,
    checkout_url: unpaid.length ? `${BASE_URL}/b/${batchId}/pay` : null,
    price: { amount_cents: cents, currency: "usd", display: `$${(cents / 100).toFixed(2)}` },
    discount: off ? { amount_cents: off, display: `$${(off / 100).toFixed(2)} off`, reason: "First order from this return address" } : null,
  };
}

export const publicBatch = (batchId: string, orders: OrderRow[]) => ({ batch: batchSummary(batchId, orders), orders: orders.map((o) => publicOrder(o)) });

export async function createOrder(input: CreateInput): Promise<{ order: OrderRow; existing: boolean }> {
  if (input.idempotency_key) {
    const prior = await pool.query<OrderRow>("SELECT * FROM orders WHERE idempotency_key = $1", [input.idempotency_key]);
    if (prior.rows[0]) {
      if (!isSameRequest(prior.rows[0], input)) throw new IdempotencyConflict();
      return { order: prior.rows[0], existing: true };
    }
  }
  // USPS check through PostGrid before anything is saved or charged (addresscheck.ts). In a group the recipients
  // were already checked by createGroupOrders, so this is a cache hit for `to`.
  // A group member's `to` was already checked (and recorded) by createGroupOrders.
  const ctx = { source: input.source, client: input.client, analyticsId: input.analytics_id };
  const overrides = await assertDeliverable(
    [...(input.batch_id ? [] : [{ field: "to", address: input.to }]), { field: "from", address: input.from }],
    { ctx, sentAnyway: !!input.send_anyway },
  );
  const id = newId("ord");
  const returnToUs = Boolean(input.return_to_sendpaper) && input.product === "letter_certified_rr";
  const list = (input.account_id ? accountPrice : orderPrice)(input.product, input.content as Record<string, any>, input.express, returnToUs);
  // An account already has its own rates: no first-order discount on top.
  const discount = input.account_id || (await senderHasPaid(input.from)) ? 0 : Math.min(firstOrderDiscount(list), list);
  const events = [{ at: new Date().toISOString(), status: "awaiting_payment" }];
  const { rows } = await pool.query<OrderRow>(
    `INSERT INTO orders (id, product, to_address, from_address, content, price_cents, customer_email,
                         source, client, idempotency_key, events, analytics_id, discount_cents, express, batch_id, utm, return_to_sendpaper, request_hash, account_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING *`,
    [
      id,
      input.product,
      input.to,
      input.from,
      input.content,
      list - discount,
      input.customer_email ?? null,
      input.source,
      input.client?.slice(0, 120) ?? null,
      input.idempotency_key ?? null,
      JSON.stringify(events),
      input.analytics_id?.slice(0, 120) ?? null,
      discount,
      Boolean(input.express),
      input.batch_id ?? input.cart_id ?? null,
      input.utm ?? null,
      returnToUs,
      input.idempotency_key ? inputHash(input) : null,
      input.account_id ?? null,
    ],
  );
  let o = rows[0];
  if (overrides.length) o = (await saveOverride(o.id, overrides)) ?? o;
  track("order_created", analyticsId(o), { order_id: o.id, product: o.product, source: o.source, client: o.client, sent_anyway: overrides.length > 0 });
  return { order: o, existing: false };
}

async function saveOverride(id: string, f: AddressFailure[]) {
  const { rows } = await pool.query<OrderRow>(
    "UPDATE orders SET address_override = COALESCE(address_override, '[]'::jsonb) || $2::jsonb WHERE id = $1 RETURNING *",
    [id, JSON.stringify(f)],
  );
  return rows[0];
}

export async function getOrder(id: string) {
  const { rows } = await pool.query<OrderRow>("SELECT * FROM orders WHERE id = $1", [id]);
  return rows[0] ?? null;
}

// Test orders are hidden from every tab except "tests".
export async function listOrders(status?: string) {
  const { rows } =
    status === "tests"
      ? await pool.query<OrderRow>("SELECT * FROM orders WHERE is_test ORDER BY created_at DESC LIMIT 500")
      : status
        ? await pool.query<OrderRow>("SELECT * FROM orders WHERE status = $1 AND NOT is_test ORDER BY created_at DESC LIMIT 500", [status])
        : await pool.query<OrderRow>("SELECT * FROM orders WHERE NOT is_test ORDER BY created_at DESC LIMIT 500");
  return rows;
}

export async function setTest(id: string, isTest: boolean) {
  await pool.query("UPDATE orders SET is_test = $2 WHERE id = $1", [id, isTest]);
}

export async function setStatus(id: string, status: Status, note?: string, extra: Partial<OrderRow> = {}) {
  const event = { at: new Date().toISOString(), status, ...(note ? { note } : {}) };
  const { rows } = await pool.query<OrderRow>(
    `UPDATE orders SET status = $2,
       events = events || $3::jsonb,
       operator_note = COALESCE($4, operator_note),
       paid_at = CASE WHEN $2 = 'paid' AND paid_at IS NULL THEN now() ELSE paid_at END,
       mailed_at = CASE WHEN $2 = 'mailed' THEN now() ELSE mailed_at END,
       stripe_payment = COALESCE($5, stripe_payment),
       customer_email = COALESCE(customer_email, $6)
     WHERE id = $1 RETURNING *`,
    [id, status, JSON.stringify([event]), note ?? null, extra.stripe_payment ?? null, extra.customer_email ?? null],
  );
  const o = rows[0];
  if (o) track(`order_${status}`, analyticsId(o), { order_id: o.id, product: o.product, source: o.source, client: o.client, free: o.free_offer, price_cents: o.free_offer ? 0 : o.price_cents });
  // Tell the customer (never blocks or fails the status change; see email.ts).
  if (o && (status === "paid" || status === "mailed" || status === "refunded")) void emailCustomer(status, o);
  return o ?? null;
}

// Admin (Ryan, 2026-12-22): a PostGrid job cancelled in PostGrid's dashboard (e.g. to change the address) puts the
// order back to Paid with no print job, so addresses can be edited and it can be approved again. Only when PostGrid
// reports the job cancelled. No email or analytics event: the customer already got "paid".
export const PRINT_RESET_NOTE = "PostGrid job cancelled; back to Paid";
export async function resetCancelledPrint(id: string) {
  const old = await getOrder(id);
  if (!old || old.print_status !== "cancelled" || (old.status !== "printing" && old.status !== "paid")) return null;
  const { rows } = await pool.query<OrderRow>(
    `UPDATE orders SET status = 'paid', print_provider = NULL, print_id = NULL, print_status = NULL, print_error = NULL, tracking_number = NULL,
       events = events || jsonb_build_array(jsonb_build_object('at', $2::text, 'status', 'paid', 'note', $3::text))
     WHERE id = $1 AND print_status = 'cancelled' AND status IN ('printing', 'paid') RETURNING *`,
    [id, new Date().toISOString(), `${PRINT_RESET_NOTE} (was ${old.print_id})`],
  );
  return rows[0] ?? null;
}

// The operator corrects an address before printing (2026-10-31: PostGrid refused a London return address that the
// old US-only form had forced into "London, CA 93654"). Refused once the order is with PostGrid or closed. The old
// addresses go into the event log, which get_order shows; they're the customer's own details.
export async function setAddresses(id: string, to: Address, from: SenderAddress) {
  const old = await getOrder(id);
  if (!old) return null;
  // Fixed field order: addresses read back from jsonb don't keep the order they were written in.
  const flat = (a: SenderAddress) =>
    (["name", "company", "line1", "line2", "city", "state", "zip", "country"] as const).map((k) => (a as Record<string, string | undefined>)[k]).filter(Boolean).join(", ");
  const changed = [
    flat(old.to_address) !== flat(to) ? `to was: ${flat(old.to_address)}` : "",
    flat(old.from_address) !== flat(from) ? `from was: ${flat(old.from_address)}` : "",
  ].filter(Boolean);
  if (!changed.length) return old;
  const { rows } = await pool.query<OrderRow>(
    `UPDATE orders SET
       events = events || jsonb_build_array(jsonb_build_object('at', $4::text, 'status', status, 'note', $5::text)),
       to_address = $2, from_address = $3
     WHERE id = $1 AND print_id IS NULL AND status IN ('awaiting_payment', 'paid') RETURNING *`,
    [id, JSON.stringify(to), JSON.stringify(from), new Date().toISOString(), `address corrected before printing; ${changed.join("; ")}`],
  );
  return rows[0] ?? null;
}

/** Admin: switch a certified letter to plain certified, certified + return receipt, or a regular First-Class
 * letter before printing (Ryan, 2026-12-21: a paid return-receipt letter from abroad that PostGrid refused,
 * since it won't do Certified Mail when the return address's country differs from the recipient's). Price paid is
 * unchanged; any refund of the difference is done by hand in Stripe. Anything but return receipt drops
 * "Sendpaper as return address". */
export async function setService(id: string, product: "letter" | "letter_certified" | "letter_certified_rr") {
  const old = await getOrder(id);
  if (!old || !EXTRA_SERVICE[old.product]) return null;
  if (old.product === product) return old;
  const { rows } = await pool.query<OrderRow>(
    `UPDATE orders SET
       events = events || jsonb_build_array(jsonb_build_object('at', $3::text, 'status', status, 'note', $4::text)),
       product = $2, return_to_sendpaper = CASE WHEN $2 = 'letter_certified_rr' THEN return_to_sendpaper ELSE false END
     WHERE id = $1 AND print_id IS NULL AND status IN ('awaiting_payment', 'paid') RETURNING *`,
    [id, product, new Date().toISOString(), `service changed before printing: ${old.product} → ${product}${old.return_to_sendpaper && product !== "letter_certified_rr" ? " (Sendpaper return address removed)" : ""}`],
  );
  return rows[0] ?? null;
}

export const analyticsId =(o: OrderRow) => o.analytics_id ?? (o.client ? `agent:${o.client}` : `order:${o.id}`);

export async function attachSession(id: string, sessionId: string) {
  await pool.query("UPDATE orders SET stripe_session = $2, checkout_opened_at = now(), checkout_opens = checkout_opens + 1 WHERE id = $1", [id, sessionId]);
}

export function orderUrl(id: string) {
  return `${BASE_URL}/o/${id}`;
}

// The shape every API/MCP response uses. Addresses are echoed so an agent can confirm them with the user.
export function publicOrder(o: OrderRow, checkoutUrl?: string | null) {
  return {
    id: o.id,
    object: isLetter(o.product) ? "letter" : "postcard",
    certified: EXTRA_SERVICE[o.product] ?? "none",
    express: Boolean(o.express),
    return_to_sendpaper: Boolean(o.return_to_sendpaper),
    product: o.product,
    product_name: PRODUCTS[o.product].name,
    status: o.status,
    status_detail: STATUS_COPY[o.status],
    price: { amount_cents: o.price_cents, currency: "usd", display: `$${(o.price_cents / 100).toFixed(2)}` },
    // Present when the first-order discount is applied; price.amount_cents already has it taken off.
    discount: o.discount_cents ? { amount_cents: o.discount_cents, display: `$${(o.discount_cents / 100).toFixed(2)} off`, reason: "First order from this return address" } : null,
    to: o.to_address,
    from: o.from_address,
    content: o.content,
    // A group member is paid with its group's single checkout link.
    // An account's mail is paid from its balance on the order (or cart) page, not at a card checkout.
    checkout_url: o.status !== "awaiting_payment" ? null : o.account_id ? `${BASE_URL}/${o.batch_id ? `b/${o.batch_id}` : `o/${o.id}`}` : (checkoutUrl ?? (o.batch_id ? `${BASE_URL}/b/${o.batch_id}/pay` : `${BASE_URL}/o/${o.id}/pay`)),
    batch_id: o.batch_id ?? null,
    order_url: orderUrl(o.id),
    preview_url: `${BASE_URL}/o/${o.id}/preview`,
    ...(PREVIEW_IMAGES ? { preview_image_url: `${BASE_URL}/o/${o.id}/preview.png` } : {}),
    created_at: o.created_at,
    paid_at: o.paid_at,
    mailed_at: o.mailed_at,
    tracking: o.tracking_number ? { number: o.tracking_number, url: `https://tools.usps.com/go/TrackConfirmAction?tLabels=${o.tracking_number}` } : null,
    events: o.events,
  };
}

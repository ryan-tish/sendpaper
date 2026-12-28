import express, { Router, type Request, type Response } from "express";
import { ZodError } from "zod";
import { PdfError, normalizePdf, prepareLetterContent, storePdf } from "./pdf.ts";
import { AddressCheckError, type CheckContext } from "./addresscheck.ts";
import { BASE_URL, LIMITS, PRODUCTS, SUPPORT_EMAIL, RETURN_SERVICE_CENTS, returnServiceOn, letterProduct, postcardProduct } from "./config.ts";
import { InquirySchema, allowInquiry, createInquiry } from "./enterprise.ts";
import { pool } from "./db.ts";
import { accountForApiKey, accountFromRequest, type Account } from "./accounts.ts";
import { BalanceError, payFromBalance, syncIfStale } from "./account-billing.ts";
import { PaymentError, expireCheckout, payWithSharedToken } from "./payments.ts";
import {
  CreateLetterSchema,
  CreatePostcardSchema,
  IdempotencyConflict,
  RecipientsSchema,
  MAX_RECIPIENTS,
  createGroupOrders,
  createOrder,
  getBatch,
  getOrder,
  planCart,
  publicBatch,
  settleCart,
  type CartPlan,
  type Address,
  type OrderRow,
  newId,
  publicOrder,
  setStatus,
} from "./orders.ts";

export function apiError(res: Response, status: number, type: string, message: string, fields?: unknown) {
  return res.status(status).json({ error: { type, message, ...(fields ? { fields } : {}) } });
}

function zodFields(e: ZodError) {
  return e.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
}

// Wraps a handler so validation errors become 422s with per-field messages agents can act on.
const handle = (fn: (req: Request, res: Response) => Promise<unknown>) => async (req: Request, res: Response) => {
  try {
    await fn(req, res);
  } catch (e) {
    if (e instanceof ZodError) return apiError(res, 422, "invalid_request", "Some fields are invalid.", zodFields(e));
    if (e instanceof PdfError) return apiError(res, 422, "invalid_request", e.message, [{ field: "content.pdf_url", message: e.message }]);
    if (e instanceof IdempotencyConflict) return apiError(res, 409, "idempotency_conflict", e.message);
    if (e instanceof BadApiKey) return apiError(res, 401, "invalid_api_key", "That API key is not valid. Create a new one in your account settings.");
    if (e instanceof CartFull) return apiError(res, 422, "invalid_request", `One checkout holds up to ${MAX_RECIPIENTS} pieces. Pay for this cart, then start another.`);
    // USPS can't confirm an address (PostGrid's check, addresscheck.ts); `field` is the whole address: to, from or recipients.<i>.
    if (e instanceof AddressCheckError) return apiError(res, 422, "invalid_request", "USPS can't confirm an address. Fix it and send the request again.", e.fields);
    if ((e as { type?: string })?.type === "entity.too.large") return apiError(res, 413, "too_large", "That file is too large.");
    console.error(e);
    apiError(res, 500, "server_error", "Something went wrong on our side. Retry with the same Idempotency-Key.");
  }
};

const client = (req: Request) => req.get("x-client") ?? req.get("user-agent")?.split(" ")[0];
// Our own /send page posts here with X-Client: web; count those orders as the website, not the API.
const source = (req: Request) => (req.get("x-client") === "web" ? "web" : "api");
// The website visitor's PostHog id and first-touch campaign (our /send page sends X-Utm: "<source>/<campaign>",
// read from localStorage; see layout.ts). Analytics only: both are spoofable and never affect price or review.
const visitorTracking = (req: Request) => ({
  analytics_id: req.get("x-analytics-id") || undefined,
  utm: /^[a-z0-9_.-]{1,40}\/[a-z0-9_.-]{0,40}$/i.test(req.get("x-utm") ?? "") ? req.get("x-utm")!.toLowerCase() : undefined,
  // "Send anyway" after the USPS address warning on /send (X-Send-Anyway: 1). Skips only that check; the address
  // still has to pass the schema, and a person still reviews the order before it prints.
  send_anyway: req.get("x-send-anyway") === "1" || undefined,
});
const groupCtx = (req: Request): CheckContext => ({ source: source(req), client: client(req), analyticsId: visitorTracking(req).analytics_id });
const idem = (req: Request, body: { idempotency_key?: string }) => req.get("idempotency-key") ?? body.idempotency_key;

// One design to many people: see createGroupOrders / publicBatch in orders.ts.
async function createGroup(res: Response, recipients: Address[], make: (to: Address, key: string | undefined, batchId: string) => Promise<{ order: OrderRow; existing: boolean }>, key?: string, sendAnyway = false, ctx: CheckContext = {}, cart?: CartPlan, b: Buyer | null = null) {
  const g = await createGroupOrders(recipients, make, key, sendAnyway, ctx, cart?.batchId);
  if (cart) await finishCart(cart);
  const orders = await settle(res, b, g.orders);
  if (!orders) return;
  res.status(g.existing ? 200 : 201).json(publicBatch(g.batchId, cart?.batchId ? await getBatch(g.batchId) : orders));
}

// The website's cart (orders.ts planCart): our /send form sends X-Cart (the cart to add to) and X-Replaces (the unpaid
// order this one is an edit of). Website only, and never with an idempotency key, so API and agent orders are unchanged.
class CartFull extends Error {}

// Business accounts (accounts.ts). An order belongs to an account when the request carries the account's API key
// (Authorization: Bearer sp_live_…), or comes from our own /send form in a browser that is signed in. With a key
// there is no person to press Pay, so the order is paid from the balance at once; from the form it is paid on its
// order page. Without either, nothing changes for anyone.
class BadApiKey extends Error {}
type Buyer = { account: Account; viaKey: boolean };
// What an account's order carries: the account, and its email for the order's emails unless the request names one.
const owned = (b: Buyer | null, input: { customer_email?: string }) => (b ? { account_id: b.account.id, customer_email: input.customer_email ?? b.account.email } : {});
async function buyer(req: Request): Promise<Buyer | null> {
  const key = /^Bearer\s+(sp_live_\S+)$/.exec(req.get("authorization") ?? "");
  if (key) {
    const account = await accountForApiKey(key[1]);
    if (!account) throw new BadApiKey();
    return { account, viaKey: true };
  }
  if (source(req) !== "web") return null;
  const account = await accountFromRequest(req);
  return account ? { account, viaKey: false } : null;
}
// With a key: pay now. If the balance can't cover it, the orders are cancelled and the caller is told what to add.
async function settle(res: Response, b: Buyer | null, orders: OrderRow[]): Promise<OrderRow[] | null> {
  if (!b?.viaKey) return orders;
  const unpaid = orders.filter((o) => o.status === "awaiting_payment");
  if (!unpaid.length) return orders;
  try {
    await payFromBalance(b.account, unpaid).catch(async (e) => {
      // Too low? A plan renewal may have been paid at Stripe and not counted yet: ask Stripe once, then try again.
      if (!(e instanceof BalanceError) || e.code !== "insufficient_balance") throw e;
      await syncIfStale(b.account, true);
      await payFromBalance(b.account, unpaid);
    });
  } catch (e) {
    if (!(e instanceof BalanceError)) throw e;
    for (const o of unpaid) await setStatus(o.id, "cancelled", "not paid: account balance too low");
    apiError(res, 402, e.code, e.message);
    return null;
  }
  return Promise.all(orders.map(async (o) => (await getOrder(o.id)) ?? o));
}
async function finishCart(cart: CartPlan) {
  const old = cart.replace ? await getOrder(cart.replace) : null;
  if (old) await expireCheckout(old);
  await settleCart(cart);
}
async function webCart(req: Request, adding: number, b: Buyer | null = null): Promise<CartPlan | undefined> {
  if (source(req) !== "web" || req.get("idempotency-key") || req.body?.idempotency_key) return undefined;
  if (!req.get("x-cart") && !req.get("x-replaces")) return undefined;
  const plan = await planCart(req.get("x-cart"), req.get("x-replaces"));
  // A cart is paid one way: every piece in it belongs to the same account, or none does. Otherwise this piece
  // starts on its own.
  const mine = b?.account.id ?? null;
  const others = [...(plan.adopt ? [await getOrder(plan.adopt)] : plan.batchId ? await getBatch(plan.batchId) : []), ...(plan.replace ? [await getOrder(plan.replace)] : [])];
  if (others.some((o) => o && (o.account_id ?? null) !== mine)) return undefined;
  if (plan.batchId && plan.size + adding > MAX_RECIPIENTS) throw new CartFull();
  return plan;
}

export const api = Router();
api.use(express.json({ limit: "200kb" }));

// /pricing is an alias (2026-10-09): agents guessed it twice, matching the MCP tool name get_pricing.
api.get(["/products", "/pricing"], (_req, res) => {
  res.json({
    data: Object.entries(PRODUCTS).map(([id, p]) => ({ id, ...p, currency: "usd", amount_cents: p.cents })),
    ...(returnServiceOn() ? { add_ons: [{ id: "return_to_sendpaper", name: "Sendpaper as return address", amount_cents: RETURN_SERVICE_CENTS, currency: "usd", applies_to: "letter_certified_rr", description: "Sendpaper's US address is the return address; the signed return receipt comes to us and we email you a copy. Required for certified mail when your return address is outside the US." }] } : {}),
  });
});

// Volume / enterprise inquiries (2026-11-08): same schema as the /enterprise form. A person replies by email with rates;
// nothing is priced or charged here. Rate-limited per IP like the form.
api.post(
  "/enterprise-inquiries",
  handle(async (req, res) => {
    const inquiry = InquirySchema.parse(req.body ?? {});
    if (!allowInquiry(req.ip ?? "unknown")) return apiError(res, 429, "rate_limited", `Too many inquiries from here in the last hour. Email ${SUPPORT_EMAIL} instead.`);
    const row = await createInquiry(inquiry, { source: "api", client: client(req) });
    res.status(201).json({ id: row.id, status: "received", message: "Thanks. A person at Sendpaper will reply by email with rates." });
  }),
);

api.post(
  "/postcards",
  handle(async (req, res) => {
    const b = await buyer(req);
    if (req.body?.recipients !== undefined) {
      const { recipients } = RecipientsSchema.parse(req.body);
      const { size, content, ...rest } = CreatePostcardSchema.parse({ ...req.body, recipients: undefined, to: recipients[0] });
      return createGroup(res, recipients, (to, key, batch_id) => createOrder({
        ...rest, ...owned(b, rest), to, content, idempotency_key: key, batch_id, product: postcardProduct(size), source: source(req), client: client(req), ...visitorTracking(req),
      }), idem(req, rest), !!visitorTracking(req).send_anyway, groupCtx(req), await webCart(req, recipients.length, b), b);
    }
    const { size, content, ...rest } = CreatePostcardSchema.parse(req.body);
    const cart = await webCart(req, 1, b);
    const { order, existing } = await createOrder({
      ...rest,
      ...owned(b, rest),
      content,
      idempotency_key: idem(req, rest),
      product: postcardProduct(size),
      source: source(req),
      client: client(req),
      cart_id: cart?.batchId,
      ...visitorTracking(req),
    });
    if (cart) await finishCart(cart);
    const done = await settle(res, b, [order]);
    if (!done) return;
    res.status(existing ? 200 : 201).json(publicOrder(done[0]));
  }),
);

api.post(
  "/letters",
  handle(async (req, res) => {
    const b = await buyer(req);
    if (req.body?.recipients !== undefined) {
      const { recipients } = RecipientsSchema.parse(req.body);
      const { certified, ...input } = CreateLetterSchema.parse({ ...req.body, recipients: undefined, to: recipients[0] });
      const content = await prepareLetterContent(input.content); // a PDF is fetched and stored once for the whole group
      return createGroup(res, recipients, (to, key, batch_id) => createOrder({
        ...input, ...owned(b, input), to, content, request_content: input.content, idempotency_key: key, batch_id, product: letterProduct(certified), source: source(req), client: client(req), ...visitorTracking(req),
      }), idem(req, input), !!visitorTracking(req).send_anyway, groupCtx(req), await webCart(req, recipients.length, b), b);
    }
    const { certified, ...input } = CreateLetterSchema.parse(req.body);
    const cart = await webCart(req, 1, b);
    const { order, existing } = await createOrder({
      ...input,
      ...owned(b, input),
      content: await prepareLetterContent(input.content),
      request_content: input.content,
      idempotency_key: idem(req, input),
      product: letterProduct(certified),
      source: source(req),
      client: client(req),
      cart_id: cart?.batchId,
      ...visitorTracking(req),
    });
    if (cart) await finishCart(cart);
    const done = await settle(res, b, [order]);
    if (!done) return;
    res.status(existing ? 200 : 201).json(publicOrder(done[0]));
  }),
);

api.get(
  "/orders/:id",
  handle(async (req, res) => {
    const o = await getOrder(String(req.params.id));
    if (!o) return apiError(res, 404, "not_found", `No order ${req.params.id}`);
    res.json(publicOrder(o));
  }),
);

api.post(
  "/orders/:id/cancel",
  handle(async (req, res) => {
    const o = await getOrder(String(req.params.id));
    if (!o) return apiError(res, 404, "not_found", `No order ${req.params.id}`);
    if (o.status !== "awaiting_payment")
      return apiError(res, 409, "not_cancellable", `Order is ${o.status}. Paid orders: email support before printing.`);
    res.json(publicOrder((await setStatus(o.id, "cancelled", "cancelled by customer via API"))!));
  }),
);

// Agent payment: charge a Stripe shared payment token (spt_…) for an unpaid order. No browser needed.
api.post(
  "/orders/:id/pay",
  handle(async (req, res) => {
    const o = await getOrder(String(req.params.id));
    if (!o) return apiError(res, 404, "not_found", `No order ${req.params.id}`);
    const token = String(req.body?.shared_payment_token ?? "");
    try {
      res.json(publicOrder(await payWithSharedToken(o, token)));
    } catch (e) {
      if (e instanceof PaymentError) return apiError(res, e.code === "not_payable" ? 409 : 402, e.code, e.message);
      throw e;
    }
  }),
);

// PDF upload for letters from the customer's own document. Normalized to 8.5×11 right away, so the response can
// report the page count (and any problem) before the order is created. Returns a URL usable as content.pdf_url.
api.post(
  "/files",
  express.raw({ type: ["application/pdf"], limit: LIMITS.pdfBytes }),
  handle(async (req, res) => {
    if (!Buffer.isBuffer(req.body) || req.get("content-type") !== "application/pdf")
      return apiError(res, 415, "unsupported_media", `Upload a PDF (max ${LIMITS.pdfBytes / 1024 / 1024} MB, ${LIMITS.pdfPages} pages).`);
    const { bytes, pages } = await normalizePdf(req.body);
    const url = await storePdf(bytes);
    res.status(201).json({ id: url.split("/").pop(), url, pages });
  }),
);

// Photo upload for the web form's postcard front. Returns a URL usable as content.front_image_url.
api.post(
  "/images",
  express.raw({ type: ["image/jpeg", "image/png", "image/webp"], limit: LIMITS.imageBytes }),
  handle(async (req, res) => {
    const mime = req.get("content-type") ?? "";
    if (!Buffer.isBuffer(req.body) || !/^image\/(jpeg|png|webp)$/.test(mime))
      return apiError(res, 415, "unsupported_media", "Upload a JPG, PNG or WebP image (max 6 MB).");
    const id = newId("img");
    await pool.query("INSERT INTO images (id, mime, bytes) VALUES ($1,$2,$3)", [id, mime, req.body]);
    res.status(201).json({ id, url: `/images/${id}` });
  }),
);

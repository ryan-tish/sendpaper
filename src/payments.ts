import Stripe from "stripe";
import { BASE_URL, BRAND, EXTRA_SERVICE, PRODUCTS, env, isLetter } from "./config.ts";
import { attachSession, confirmDiscount, getBatch, getOrder, groupLines, setStatus, type OrderRow } from "./orders.ts";
import { notifyPaid } from "./notify.ts";

export const stripe = env.stripeSecret ? new Stripe(env.stripeSecret) : null;

// Called by /o/:id/pay. A fresh session each time, so the stable /pay link never expires
// even though Stripe Checkout sessions do (24h).
// Catalog products (scripts/stripe-catalog.ts creates `sendpaper_<product id>`). Checkout references them so Stripe
// reports group sales by product; the amount still comes from the order. Until a product exists, fall back to
// inline product_data (remembered per process so we don't retry a missing product on every checkout).
const missingCatalog = new Set<string>();

const couponStripe = env.stripeCouponKey ? new Stripe(env.stripeCouponKey) : stripe;

export const checkoutUrlFor = (o: OrderRow) => checkoutFor([o], { kind: "order", id: o.id });

export type CheckoutRef = { kind: "order" | "batch"; id: string };
export type CheckoutTheme = "light" | "dark";

// Embedded Checkout (2026-12-06): with STRIPE_PUBLISHABLE_KEY set, /o/:id/pay and /b/:id/pay render our own page with
// Stripe's checkout mounted in it, so customers pay on sendmypaper.com. Without the key everything stays on Stripe's
// hosted page (a redirect), exactly as before.
export const embeddedCheckout = () => Boolean(env.stripePublishableKey && stripe);

// Where Stripe sends the customer afterwards. Both modes land on the order or group page with ?session_id=, which
// confirms the payment (confirmFromRedirect) and drives the ad-conversion frame. Stripe rejects success_url/cancel_url
// in embedded mode and requires return_url; there is no cancel button there (our page links back to the order).
export function sessionModeParams(ref: CheckoutRef, embedded: boolean) {
  const back = `${BASE_URL}/${ref.kind === "batch" ? "b" : "o"}/${ref.id}`;
  return embedded
    ? { ui_mode: "embedded_page" as const, return_url: `${back}?session_id={CHECKOUT_SESSION_ID}` }
    : { success_url: `${back}?session_id={CHECKOUT_SESSION_ID}`, cancel_url: back };
}

// Stripe's branding for the page. The embedded form follows the visitor's light/dark choice on our site; the hosted
// page is always light. Dark values are layout.ts's dark tokens (--card, --green).
// Embedded: no logo or icon. Stripe refuses `logo` with ui_mode embedded_page (seen live 2026-12-06), and our own
// page already carries the brand around the form.
export function brandingFor(theme: CheckoutTheme = "light", embedded = false) {
  return {
    display_name: BRAND,
    background_color: theme === "dark" ? "#121a16" : "#ffffff",
    button_color: theme === "dark" ? "#4fd1a1" : "#0f7a52",
    border_style: "rounded",
    font_family: "inter",
    ...(embedded
      ? {}
      : {
          icon: { type: "url", url: "https://docs.sendmypaper.com/logo/stripe-icon.png" },
          logo: { type: "url", url: "https://docs.sendmypaper.com/logo/wordmark.png" },
        }),
  };
}

// One Checkout session for one order, or for every unpaid order in a group (one design to many people).
// Hosted: returns the Stripe URL to redirect to.
export async function checkoutFor(input: OrderRow[], ref: CheckoutRef): Promise<string> {
  return (await createSession(input, ref, false)).url!;
}

// Embedded: returns the client secret Stripe.js mounts. A fresh session per page load, as with the hosted redirect.
export async function embeddedSecretFor(input: OrderRow[], ref: CheckoutRef, theme: CheckoutTheme = "light"): Promise<string> {
  return (await createSession(input, ref, true, theme)).client_secret!;
}

// Which orders a group's Checkout session charges for, kept in the session's metadata (ids_0, ids_1, …; Stripe allows
// 500 characters a value). A cart can gain or lose orders after a session is opened, so payment marks exactly these
// orders paid and never one that was added later (2026-12-27).
const IDS_PER_KEY = 23;
export function orderIdsMeta(ids: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < ids.length; i += IDS_PER_KEY) out[`ids_${i / IDS_PER_KEY}`] = ids.slice(i, i + IDS_PER_KEY).join(",");
  return out;
}
export const orderIdsFromMeta = (meta: Record<string, string> | null | undefined) =>
  Object.entries(meta ?? {}).filter(([k]) => /^ids_\d+$/.test(k)).flatMap(([, v]) => v.split(",").filter(Boolean));

async function createSession(input: OrderRow[], ref: CheckoutRef, embedded: boolean, theme: CheckoutTheme = "light"): Promise<Stripe.Checkout.Session> {
  if (!stripe) throw new Error("Payments are not configured (STRIPE_SECRET_KEY missing).");
  const orders: OrderRow[] = [];
  for (const x of input) if (x.status === "awaiting_payment") orders.push(await confirmDiscount(x));
  if (!orders.length) throw new Error("Nothing to pay.");
  // A business account's mail has the account's prices: it is paid from the balance (account-billing.ts), never here.
  if (orders.some((x) => x.account_id)) throw new Error("This order is paid from an account balance, not by card.");
  const o = orders[0];
  const many = orders.length > 1;
  const p = PRODUCTS[o.product];
  const via = EXTRA_SERVICE[o.product] === "certified_return_receipt" ? "USPS Certified Mail with a return receipt" : EXTRA_SERVICE[o.product] ? "USPS Certified Mail" : "USPS First-Class";
  const inline = { name: many ? p.name : `${p.name} to ${o.to_address.name}`, description: EXTRA_SERVICE[o.product] ? `${p.blurb} Printed and mailed by ${BRAND}.` : `${p.blurb} Printed and mailed by ${BRAND} via ${via}.` };
  const catalogId = `sendpaper_${o.product}`;
  const certified = EXTRA_SERVICE[o.product];
  // Brand the page (Stripe allows this per session; receipts use the Dashboard's account branding instead).
  const branding = brandingFor(embedded ? theme : "light", embedded);
  const each = many ? "every piece" : "every piece";
  // A cart can mix kinds of mail (a letter, a certified letter, a postcard): then nothing here may speak for all of it.
  const mixed = orders.some((x) => x.product !== o.product || x.express !== o.express);
  const note = mixed
    ? `A person reviews every piece before it's printed. Each one goes out by the service you chose for it, and any tracking numbers appear on your order page.`
    : certified
    ? `A person reviews ${each} before it's printed. ${many ? "They go" : "It goes"} out by USPS Certified Mail${certified === "certified_return_receipt" ? " with a return receipt" : ""}, and tracking numbers appear on your order page.`
    : o.express
      ? `A person reviews ${each} before it's printed. ${many ? "They go" : "It goes"} out by express (USPS Priority Mail, usually 1–3 days) with tracking.`
      : `A person reviews ${each} before it's printed. ${many ? "They're" : "It's"} usually mailed within one business day via USPS First-Class.`;
  const discountTotal = orders.reduce((t, x) => t + x.discount_cents, 0);
  const total = orders.reduce((t, x) => t + x.price_cents, 0);
  const offNote = discountTotal ? ` Includes $${(discountTotal / 100).toFixed(2)} off your first order.` : "";
  // Itemized checkout (Ryan, 2026-10-05): the product, each add-on (identical lines across a group are combined with
  // a quantity), and the first-order discount as a one-off Stripe coupon, so Checkout and the receipt email show
  // subtotal, discount and total. Coupons are created with STRIPE_COUPON_KEY (a coupon-only key) when set; without a
  // usable coupon key we fall back to one net line per order at the discounted price.
  const items = new Map(groupLines(orders).filter((l) => l.kind !== "discount").map((l, n) => [n, l]));
  const itemSum = [...items.values()].reduce((t, l) => t + l.cents * l.qty, 0);
  let coupon: string | null = null;
  if (discountTotal && couponStripe) {
    const id = `sp_first_${ref.id}_${discountTotal}`;
    try {
      coupon = (await couponStripe.coupons.retrieve(id).catch(() => couponStripe.coupons.create({ id, amount_off: discountTotal, currency: "usd", duration: "once", max_redemptions: 1, name: "First-order discount" }))).id;
    } catch (e) {
      console.warn(`checkout: no coupon for ${ref.id}, using net lines (${(e as Error).message})`);
    }
  }
  // Only itemize when the parts provably add up to what we charge.
  const itemized = itemSum - (coupon ? discountTotal : 0) === total && (!discountTotal || coupon);
  const create = (useCatalog: boolean) =>
    stripe!.checkout.sessions.create({
    mode: "payment",
    line_items: itemized
      ? [...items.values()].map((l) => ({
          quantity: l.qty,
          price_data: l.kind === "product" && l.label === p.name
            ? useCatalog
              ? { currency: "usd", unit_amount: l.cents, product: catalogId }
              : { currency: "usd", unit_amount: l.cents, product_data: inline }
            : { currency: "usd", unit_amount: l.cents, product_data: { name: l.label } },
        }))
      : orders.length > 100 // Stripe Checkout takes at most 100 line items: a big uploaded list is one line for the whole group.
        ? [{ quantity: 1, price_data: { currency: "usd", unit_amount: total, product_data: mixed ? { name: `${orders.length} pieces of mail` } : { name: `${orders.length} × ${PRODUCTS[o.product].name}`, description: inline.description } } }]
        : orders.map((x) => ({
          quantity: 1,
          price_data: { currency: "usd", unit_amount: x.price_cents, product_data: { name: `${PRODUCTS[x.product].name} to ${x.to_address.name}`, ...(mixed ? {} : { description: inline.description }) } },
        })),
    ...(coupon && itemized ? { discounts: [{ coupon }] } : {}),
    customer_email: o.customer_email ?? undefined,
    // Typed loosely: branding_settings is newer than some SDK typings.
    ...({ branding_settings: branding } as object),
    custom_text: { submit: { message: note + (coupon && itemized ? "" : offNote) } },
    // A fresh session is made on every /pay visit, so a short expiry costs nothing and avoids stale sessions.
    expires_at: Math.floor(Date.now() / 1000) + 60 * 60,
    client_reference_id: ref.id,
    metadata: ref.kind === "batch" ? { batch_id: ref.id, orders: String(orders.length), ...orderIdsMeta(orders.map((x) => x.id)) } : { order_id: o.id, product: o.product },
    // Card statements read SENDPAPER* POSTCARD / LETTER / CERTIFIED.
    payment_intent_data: {
      metadata: ref.kind === "batch" ? { batch_id: ref.id } : { order_id: o.id, product: o.product },
      statement_descriptor_suffix: mixed ? "MAIL" : certified ? "CERTIFIED" : isLetter(o.product) ? "LETTER" : "POSTCARD",
    },
    ...sessionModeParams(ref, embedded),
  });
  let session: Stripe.Checkout.Session;
  if (!itemized || missingCatalog.has(catalogId)) session = await create(false);
  else {
    try {
      session = await create(true);
    } catch (e) {
      if (!(e instanceof Stripe.errors.StripeInvalidRequestError) || !/product/i.test(e.message)) throw e;
      missingCatalog.add(catalogId);
      session = await create(false);
    }
  }
  for (const x of orders) await attachSession(x.id, session.id);
  return session;
}

async function markPaid(session: Stripe.Checkout.Session) {
  if (session.metadata?.batch_id) {
    if (session.payment_status !== "paid") return null;
    // Every still-unpaid order in the group (one paid separately, e.g. by an agent token, is already paid and skipped).
    // A fresh session is made per /pay visit, so we can't match on stripe_session: an older tab may be the one paid.
    // The session lists the orders it charged for; a session from before 2026-12-27 doesn't, and pays the whole group.
    const listed = orderIdsFromMeta(session.metadata);
    const unpaid = (await getBatch(session.metadata.batch_id)).filter((x) => x.status === "awaiting_payment" && (!listed.length || listed.includes(x.id)));
    const due = unpaid.reduce((t, x) => t + x.price_cents, 0);
    if (due !== session.amount_total) console.warn(`batch ${session.metadata.batch_id}: paid ${session.amount_total}, unpaid orders total ${due}; check in /admin`);
    if (!unpaid.length) return null;
    for (const x of unpaid) {
      const paid = await setStatus(x.id, "paid", undefined, {
        stripe_payment: typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id,
        customer_email: session.customer_details?.email ?? undefined,
      });
      if (paid) await notifyPaid(paid).catch((e) => console.error("notify failed", e));
    }
    return null;
  }
  const id = session.metadata?.order_id ?? session.client_reference_id;
  if (!id || session.payment_status !== "paid") return null;
  const o = await getOrder(id);
  if (!o || o.status !== "awaiting_payment") return o; // already handled (webhook + redirect both race here)
  const paid = await setStatus(id, "paid", undefined, {
    stripe_payment: typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id,
    customer_email: session.customer_details?.email ?? undefined,
  });
  if (paid) await notifyPaid(paid).catch((e) => console.error("notify failed", e));
  return paid;
}

export async function handleWebhook(raw: Buffer, signature: string | undefined) {
  if (!stripe || !env.stripeWebhookSecret) throw new Error("Webhook not configured");
  const event = stripe.webhooks.constructEvent(raw, signature ?? "", env.stripeWebhookSecret);
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    // A business account's plan or top-up checkout has no order: account-billing.ts handles it (server.ts).
    if (!(event.data.object as Stripe.Checkout.Session).metadata?.account_id) await markPaid(event.data.object as Stripe.Checkout.Session);
  }
  return event;
}

// Belt and braces for when the webhook is missing or slow: the success redirect verifies the session itself.
// A piece taken out of a cart: close the checkout that was opened with it (the latest one is all we keep), so an open
// tab can't pay for something that is no longer in the cart. Best effort; an older tab's session lasts up to an hour.
export async function expireCheckout(o: Pick<OrderRow, "id" | "stripe_session">) {
  if (!stripe || !o.stripe_session) return;
  await stripe.checkout.sessions.expire(o.stripe_session).catch((e) => console.warn(`expire checkout for ${o.id}: ${(e as Error).message}`));
}

export async function confirmBatchFromRedirect(batchId: string, sessionId: string) {
  if (!stripe) return;
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  if (session.metadata?.batch_id !== batchId) return;
  await markPaid(session);
}

export async function confirmFromRedirect(orderId: string, sessionId: string) {
  if (!stripe) return;
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  if ((session.metadata?.order_id ?? session.client_reference_id) !== orderId) return;
  await markPaid(session);
}

// ---------------------------------------------------------------------------------------------
// Agent payments with Stripe Shared Payment Tokens (SPTs), added 2026-10-02.
// The agent (e.g. via Stripe Link / link-cli) grants us an `spt_…` scoped to this order's amount;
// we charge it with one PaymentIntent. No browser and no card details ever reach us.
// Docs: `stripe docs "/agentic-commerce/concepts/shared-payment-tokens?agent-seller=seller"`.
const SPT_VERSION = "2026-04-22.preview";

async function stripeForm(path: string, params: Record<string, string>, idempotencyKey?: string, method = "POST") {
  const res = await fetch(`https://api.stripe.com/v1${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${env.stripeSecret}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "Stripe-Version": SPT_VERSION,
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: method === "GET" ? undefined : new URLSearchParams(params),
  });
  return { ok: res.ok, status: res.status, body: (await res.json()) as any };
}

export class PaymentError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

// Only card declines and missing tokens are the agent's business; anything else (permissions, our config,
// Stripe outages) is logged and replaced with a generic message so account details never leak to agents.
function stripeFailure(where: string, body: any, status: number): PaymentError {
  const e = body?.error ?? {};
  if (e.type === "card_error") return new PaymentError(e.decline_code ?? e.code ?? "card_declined", e.message ?? "The card was declined.");
  if (e.code === "resource_missing" || status === 404) return new PaymentError("invalid_token", "That shared payment token was not found.");
  console.error(`stripe ${where} failed`, status, e.type, e.code, e.message);
  return new PaymentError("payments_unavailable", "Agent payments are temporarily unavailable. Use the order's checkout link instead.");
}

export async function payWithSharedToken(o: OrderRow, token: string): Promise<OrderRow> {
  if (!env.stripeSecret) throw new PaymentError("payments_unavailable", "Payments are not configured.");
  if (o.status !== "awaiting_payment") throw new PaymentError("not_payable", `Order is ${o.status}; nothing to pay.`);
  if (o.account_id) throw new PaymentError("not_payable", "This order belongs to a business account and is paid from its balance.");
  if (!/^spt_[A-Za-z0-9_]+$/.test(token)) throw new PaymentError("invalid_token", "shared_payment_token must look like spt_…");
  // A group member pays for its whole group (every still-unpaid order) with one token: one design to many people.
  const group = o.batch_id ? (await getBatch(o.batch_id)).filter((x) => x.status === "awaiting_payment") : [o];
  if (group.some((x) => x.account_id)) throw new PaymentError("not_payable", "This order belongs to a business account and is paid from its balance.");
  const orders: OrderRow[] = [];
  for (const x of group) orders.push(await confirmDiscount(x));
  const amount = orders.reduce((t, x) => t + x.price_cents, 0);
  const label = orders.length > 1 ? `these ${orders.length} orders (group ${o.batch_id})` : "this order";

  // Check the grant before charging so the agent gets a precise reason instead of a generic decline.
  const grant = await stripeForm(`/shared_payment/granted_tokens/${token}`, {}, undefined, "GET");
  if (!grant.ok) throw stripeFailure("grant lookup", grant.body, grant.status);
  const limits = grant.body.usage_limits ?? {};
  if (grant.body.deactivated_at) throw new PaymentError("token_inactive", `Token is ${grant.body.deactivated_reason ?? "deactivated"}. Ask the user to approve a new one.`);
  if (limits.currency && limits.currency !== "usd") throw new PaymentError("token_currency", "Token must be scoped to USD.");
  if (limits.max_amount != null && limits.max_amount < amount)
    throw new PaymentError("token_amount", `Token allows ${limits.max_amount} cents but ${label} cost ${amount}. Request a token for at least ${amount} cents.`);

  const pi = await stripeForm(
    "/payment_intents",
    {
      amount: String(amount),
      currency: "usd",
      "payment_method_data[shared_payment_granted_token]": token,
      confirm: "true",
      ...(orders.length > 1 ? { "metadata[batch_id]": o.batch_id! } : { "metadata[order_id]": o.id }),
      "metadata[paid_via]": "shared_payment_token",
      description: orders.length > 1 ? `${BRAND} ${orders.length} × ${PRODUCTS[o.product].name}` : `${BRAND} ${PRODUCTS[o.product].name} to ${o.to_address.name}`,
    },
    orders.length > 1 ? `spt-pay-${o.batch_id}-${token}` : `spt-pay-${o.id}-${token}`, // retrying the same token never double-charges; a new token after a decline gets a fresh attempt
  );
  if (!pi.ok) throw stripeFailure("payment", pi.body, pi.status);
  if (pi.body.status !== "succeeded")
    throw new PaymentError("requires_action", `Payment is ${pi.body.status}. Send the user to the checkout link instead.`);

  let mine: OrderRow | null = null;
  for (const x of orders) {
    const paid = await setStatus(x.id, "paid", "paid by agent with a shared payment token", { stripe_payment: pi.body.id });
    if (paid) await notifyPaid(paid).catch((e) => console.error("notify failed", e));
    if (x.id === o.id) mine = paid;
  }
  return mine ?? (await getOrder(o.id))!;
}

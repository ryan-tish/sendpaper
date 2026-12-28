// Stripe for business accounts (accounts.ts): the monthly plan, balance top-ups, and paying for mail from the balance.
//
// Money reaches the balance in two ways, each exactly once (creditWallet's `ref`):
//   - every paid invoice of the plan's subscription adds PLAN.monthlyCents      (ref = the invoice id)
//   - every paid top-up Checkout adds the amount that was bought                (ref = the Checkout session id)
// Three things can report the same payment: Stripe's webhook, the redirect back from Checkout, and syncBilling(),
// which asks Stripe directly. syncBilling is the one that must work: it needs no webhook events to be switched on in
// the Stripe dashboard, so a renewal is credited the next time the account is looked at even if no event arrives.
import type Stripe from "stripe";
import { BASE_URL, BRAND, PRODUCTS } from "./config.ts";
import { pool } from "./db.ts";
import { PLAN, accountByCustomer, creditWallet, debitForOrder, getAccount, orderCharged, usd, type Account } from "./accounts.ts";
import { notifyPaid } from "./notify.ts";
import { getBatch, getOrder, setStatus, type OrderRow } from "./orders.ts";
import { stripe } from "./payments.ts";

export const billingOn = () => Boolean(stripe);
const need = () => {
  if (!stripe) throw new Error("Payments are not configured (STRIPE_SECRET_KEY missing).");
  return stripe;
};

async function customerFor(a: Account): Promise<string> {
  if (a.stripe_customer) return a.stripe_customer;
  const c = await need().customers.create({ email: a.email, name: a.company, metadata: { account_id: a.id } }, { idempotencyKey: `acct-customer-${a.id}` });
  await pool.query("UPDATE accounts SET stripe_customer = $2 WHERE id = $1 AND stripe_customer IS NULL", [a.id, c.id]);
  return c.id;
}

// Checkout for the monthly plan. The first invoice is paid in Checkout; Stripe then renews it every month.
export async function planCheckoutUrl(a: Account): Promise<string> {
  const session = await need().checkout.sessions.create({
    mode: "subscription",
    customer: await customerFor(a),
    line_items: [{
      quantity: 1,
      price_data: {
        currency: "usd",
        unit_amount: PLAN.monthlyCents,
        recurring: { interval: "month" },
        product_data: { name: `${BRAND} ${PLAN.name}`, description: `${usd(PLAN.monthlyCents)} of mail credit every month: ${PLAN.letters} letters at ${usd(PLAN.letterCents)} each.` },
      },
    }],
    metadata: { account_id: a.id, purpose: "plan" },
    subscription_data: { metadata: { account_id: a.id } },
    success_url: `${BASE_URL}/account/billing?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${BASE_URL}/account/billing`,
  });
  return session.url!;
}

// Checkout for a one-off top-up of the balance (only the amounts in PLAN.topUps).
export async function topUpCheckoutUrl(a: Account, cents: number): Promise<string> {
  if (!PLAN.topUps.includes(cents)) throw new Error("Unknown top-up amount.");
  const session = await need().checkout.sessions.create({
    mode: "payment",
    customer: await customerFor(a),
    line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: cents, product_data: { name: `${BRAND} mail credit`, description: `Adds ${usd(cents)} to your balance.` } } }],
    metadata: { account_id: a.id, purpose: "topup", cents: String(cents) },
    payment_intent_data: { metadata: { account_id: a.id, purpose: "topup" }, statement_descriptor_suffix: "CREDIT" },
    success_url: `${BASE_URL}/account/billing?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${BASE_URL}/account/billing`,
  });
  return session.url!;
}

async function creditTopUp(a: Account, session: Stripe.Checkout.Session) {
  const id = session.metadata?.account_id;
  if (id !== a.id || session.mode !== "payment" || session.metadata?.purpose !== "topup" || session.payment_status !== "paid" || !session.amount_total) return;
  // What Stripe says was paid, never the amount named in the metadata.
  await creditWallet(id, session.amount_total, "topup", session.id, "Top-up by card");
}

const invoiceSubscription = (inv: Stripe.Invoice) => {
  const loose = inv as unknown as { subscription?: string | { id: string } | null; parent?: { subscription_details?: { subscription?: string | { id: string } | null } | null } | null };
  const sub = loose.parent?.subscription_details?.subscription ?? loose.subscription;
  return typeof sub === "string" ? sub : sub?.id ?? null;
};

// Asks Stripe for this account's subscription, paid invoices and paid top-ups, and brings our copy up to date.
// Safe to call as often as we like: every credit is keyed by its Stripe id.
export async function syncBilling(a: Account): Promise<Account> {
  if (!stripe || !a.stripe_customer) return a;
  const customer = a.stripe_customer;
  const subs = await stripe.subscriptions.list({ customer, status: "all", limit: 10 });
  // The newest one that is still running, else the newest of any state.
  const live = subs.data.find((s) => ["active", "trialing", "past_due", "unpaid"].includes(s.status)) ?? subs.data[0];
  const invoices = await stripe.invoices.list({ customer, status: "paid", limit: 100 });
  for (const inv of invoices.data) {
    if (!invoiceSubscription(inv) || inv.amount_paid < PLAN.monthlyCents) continue;
    await creditWallet(a.id, PLAN.monthlyCents, "plan", inv.id!, `${PLAN.name} plan: ${PLAN.letters} letters`);
  }
  const sessions = await stripe.checkout.sessions.list({ customer, limit: 100 });
  for (const s of sessions.data) await creditTopUp(a, s);
  if (live) {
    const end = (live as unknown as { current_period_end?: number }).current_period_end ?? live.items.data[0]?.current_period_end;
    await pool.query(
      "UPDATE accounts SET stripe_subscription = $2, plan_status = $3, plan_renews_at = $4, plan_cancels = $5, billing_synced_at = now() WHERE id = $1",
      [a.id, live.id, live.status === "trialing" ? "active" : live.status, end ? new Date(end * 1000) : null, Boolean(live.cancel_at_period_end)],
    );
  } else await pool.query("UPDATE accounts SET billing_synced_at = now() WHERE id = $1", [a.id]);
  return (await getAccount(a.id)) ?? a;
}

// Pages call this: sync at most every 10 minutes, or right away when `force` (back from Checkout, or the Refresh button).
export async function syncIfStale(a: Account, force = false): Promise<Account> {
  const fresh = a.billing_synced_at && Date.now() - new Date(a.billing_synced_at).getTime() < 10 * 60 * 1000;
  if (!force && fresh) return a;
  try {
    return await syncBilling(a);
  } catch (e) {
    console.error(`billing sync ${a.id}:`, (e as Error).message);
    return a;
  }
}

// Stripe events (server.ts passes every verified event here). Only a speed-up: syncBilling would find the same things.
export async function billingWebhook(event: Stripe.Event) {
  const object = event.data.object as { customer?: string | { id: string } | null; metadata?: Record<string, string> | null };
  const watched = ["checkout.session.completed", "checkout.session.async_payment_succeeded", "invoice.paid", "invoice.payment_succeeded", "invoice.payment_failed",
    "customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"];
  if (!watched.includes(event.type)) return;
  const customer = typeof object.customer === "string" ? object.customer : object.customer?.id;
  const a = object.metadata?.account_id ? await getAccount(object.metadata.account_id) : customer ? await accountByCustomer(customer) : null;
  if (a) await syncBilling(a);
}

// Stop renewing: the plan stays until the end of the month already paid for, and the balance stays usable.
// Every running subscription of the customer, not only the one we recorded: two Checkout tabs can make two.
export async function cancelPlan(a: Account, cancel = true): Promise<Account> {
  if (a.stripe_customer) {
    const subs = await need().subscriptions.list({ customer: a.stripe_customer, status: "all", limit: 10 });
    for (const s of subs.data) if (["active", "trialing", "past_due", "unpaid"].includes(s.status)) await need().subscriptions.update(s.id, { cancel_at_period_end: cancel });
  }
  return syncBilling(a);
}

// For account deletion: end the subscription now, so nothing is charged again.
export async function endPlanNow(a: Account) {
  if (!stripe || !a.stripe_customer) return;
  const subs = await stripe.subscriptions.list({ customer: a.stripe_customer, status: "all", limit: 10 });
  for (const s of subs.data) if (!["canceled", "incomplete_expired"].includes(s.status)) await stripe.subscriptions.cancel(s.id);
}

// ---------------------------------------------------------------------------------------------
// Paying for mail from the balance.
export class BalanceError extends Error {
  code: "insufficient_balance" | "not_payable";
  constructor(code: BalanceError["code"], message: string) {
    super(message);
    this.code = code;
  }
}

// The account's unpaid orders behind an order id or a cart/group id.
export async function payableOrders(a: Account, ref: string): Promise<OrderRow[]> {
  const orders = ref.startsWith("batch_") ? await getBatch(ref) : [await getOrder(ref)].filter((o): o is OrderRow => Boolean(o));
  return orders.filter((o) => o.account_id === a.id && o.status === "awaiting_payment");
}

// Pays every order from the balance, or none: the total is checked first, then each order is charged on its own
// ledger line and marked paid (which sends the usual emails and puts it in the approval queue).
export async function payFromBalance(a: Account, orders: OrderRow[]): Promise<OrderRow[]> {
  if (!orders.length) throw new BalanceError("not_payable", "Nothing here is waiting to be paid.");
  if (orders.some((o) => o.account_id !== a.id || o.status !== "awaiting_payment")) throw new BalanceError("not_payable", "This can't be paid from your balance.");
  const total = orders.reduce((t, o) => t + o.price_cents, 0);
  const now = (await getAccount(a.id))?.balance_cents ?? 0;
  if (now < total) throw new BalanceError("insufficient_balance", `Your balance is ${usd(now)} and this costs ${usd(total)}. Add ${usd(total - now)} or more to your balance, then pay.`);
  const paid: OrderRow[] = [];
  for (const o of orders) {
    const charged = await debitForOrder(a.id, o.id, o.price_cents, `${PRODUCTS[o.product].name} to ${o.to_address.name}`);
    // Not charged = the balance ran out in between (leave it unpaid), or it was charged before. Charged before and
    // still unpaid means an earlier payment stopped half-way (a restart between the two steps): finish it now.
    if (!charged && !(await orderCharged(a.id, o.id))) continue;
    const done = await setStatus(o.id, "paid", "paid from the account balance", { customer_email: a.email });
    if (done) {
      paid.push(done);
      await notifyPaid(done).catch((e) => console.error("notify failed", e));
    }
  }
  if (!paid.length) throw new BalanceError("not_payable", "This was already paid, or your balance changed. Reload the page.");
  return paid;
}

// Admin refunds an order that was paid from a balance: the money goes back to the balance, once.
export async function refundToBalance(o: OrderRow): Promise<boolean> {
  if (!o.account_id) return false;
  return creditWallet(o.account_id, o.price_cents, "refund", o.id, `Refund: ${PRODUCTS[o.product].name} to ${o.to_address.name}`);
}

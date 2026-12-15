// Ordering telemetry (Ryan, 2026-12-14, after a customer abroad created two certified orders past USPS address
// warnings and never paid, and we couldn't tell why): every failed USPS address check is stored with PostGrid's raw
// reason, and the admin can see, per order, the address warnings that came before it and what happened at Stripe
// Checkout (never opened, opened, or a payment attempt Stripe declined, and why).
import { onAddressFailure, type AddressFailure } from "./addresscheck.ts";
import { pool } from "./db.ts";
import { track } from "./analytics.ts";
import { stripe } from "./payments.ts";
import type { OrderRow } from "./orders.ts";

export function startTelemetry() {
  onAddressFailure((rows, ctx) => {
    for (const f of rows) {
      pool
        .query(
          `INSERT INTO address_failures (source, client, analytics_id, field, country, region, status, errors, shown, sent_anyway)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [ctx.source ?? null, ctx.client?.slice(0, 120) ?? null, ctx.analyticsId?.slice(0, 120) ?? null, f.field, f.country, f.region?.slice(0, 60) ?? null, f.status, f.errors.slice(0, 500), f.shown.slice(0, 800), f.sentAnyway],
        )
        .catch((e) => console.error("address_failures insert:", e.message));
      if (ctx.analyticsId || ctx.client) {
        track("address_check_failed", ctx.analyticsId ?? `agent:${ctx.client}`, { field: f.field, country: f.country, status: f.status, reason: f.errors, sent_anyway: f.sentAnyway, source: ctx.source });
      }
    }
  });
}

export type AddressFailureRow = { at: Date; source: string | null; client: string | null; field: string; country: string; region: string | null; status: string; errors: string | null; shown: string | null; sent_anyway: boolean };

// The same visitor's failed checks in the two hours before the order (web orders carry the visitor's PostHog id).
export async function failuresBefore(o: OrderRow): Promise<AddressFailureRow[]> {
  if (!o.analytics_id) return [];
  const { rows } = await pool.query<AddressFailureRow>(
    `SELECT * FROM address_failures WHERE analytics_id = $1 AND at BETWEEN $2::timestamptz - interval '2 hours' AND $2::timestamptz + interval '1 minute' ORDER BY at`,
    [o.analytics_id, o.created_at],
  );
  return rows;
}

export async function recentFailures(since: Date, limit = 25) {
  const recent = await pool.query<AddressFailureRow>(`SELECT * FROM address_failures WHERE at >= $1 ORDER BY at DESC LIMIT $2`, [since, limit]);
  // Grouped by PostGrid's reason, so the most common fixes show first.
  const reasons = await pool.query<{ errors: string; status: string; n: number; abroad: number; anyway: number }>(
    `SELECT COALESCE(errors, '') AS errors, status, count(*)::int AS n,
            count(*) FILTER (WHERE country <> 'US')::int AS abroad, count(*) FILTER (WHERE sent_anyway)::int AS anyway
       FROM address_failures WHERE at >= $1 GROUP BY 1, 2 ORDER BY n DESC LIMIT 15`,
    [since],
  );
  return { recent: recent.rows, reasons: reasons.rows };
}

export type CheckoutStatus = { summary: string; detail?: string; ok: boolean };

// Asks Stripe what happened to the order's latest Checkout session. Read-only; never blocks the page for long.
export async function checkoutStatus(o: OrderRow): Promise<CheckoutStatus> {
  if (!o.stripe_session) return { ok: false, summary: "Checkout never opened (the pay link was never visited)." };
  if (!stripe) return { ok: false, summary: "Checkout opened; Stripe isn't configured here, so no details." };
  try {
    const s = await stripe.checkout.sessions.retrieve(o.stripe_session, { expand: ["payment_intent.payment_method", "payment_intent.latest_charge"] }, { timeout: 5000 });
    const pi = typeof s.payment_intent === "object" ? s.payment_intent : null;
    const err = pi?.last_payment_error;
    const pm = (err?.payment_method ?? (typeof pi?.payment_method === "object" ? pi?.payment_method : null)) as { type?: string; card?: { brand?: string; country?: string | null } } | null;
    const card = pm?.card ? `${pm.card.brand ?? "card"}${pm.card.country ? ` issued in ${pm.card.country}` : ""}` : pm?.type;
    if (s.payment_status === "paid") return { ok: true, summary: "Paid at Stripe Checkout." };
    if (err) {
      const why = [err.decline_code ?? err.code, err.message].filter(Boolean).join(": ");
      return { ok: false, summary: `A payment was attempted and failed${card ? ` (${card})` : ""}.`, detail: why };
    }
    if (pi && pi.status !== "requires_payment_method") return { ok: false, summary: `Payment ${pi.status.replace(/_/g, " ")}${card ? ` (${card})` : ""}.` };
    const when = s.status === "expired" ? "expired without a payment attempt" : s.status === "open" ? "is open; no payment attempt yet" : s.status;
    return { ok: false, summary: `Checkout opened ${o.checkout_opens ?? 1}× (last session ${when}).` };
  } catch (e) {
    return { ok: false, summary: "Checkout opened; couldn't read the session from Stripe.", detail: (e as Error).message };
  }
}

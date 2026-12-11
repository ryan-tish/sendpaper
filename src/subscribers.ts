// Email list for reminder campaigns (Ryan, 2026-12-10: "collect email addresses … for future email campaigns, alerts
// in front of future holidays, quarterly tax deadlines"). Ryan's call: everyone who ordered with an email is on the
// list (no opt-in box), including earlier customers. What keeps it lawful (CAN-SPAM) and deliverable (Gmail/Yahoo
// bulk-sender rules): a notice where the email is collected (/send form, privacy policy), and every campaign email
// MUST carry `unsubscribeUrl(email)` plus the `List-Unsubscribe` headers from `unsubscribeHeaders(email)` and a
// physical postal address. Unsubscribes are honoured forever, across every order from that address.
//
// Nothing here sends email. Campaigns go out from Resend (Broadcasts) or a later script, using the admin CSV export,
// which already leaves unsubscribed and test-order addresses out.
import { createHmac, timingSafeEqual } from "node:crypto";
import express, { Router } from "express";
import { BASE_URL, BRAND, SUPPORT_EMAIL, env } from "./config.ts";
import { pool } from "./db.ts";
import { page } from "./layout.ts";
import { esc } from "./render.ts";

export const normEmail = (e: string) => e.trim().toLowerCase();

// Links are signed so nobody can unsubscribe someone else by guessing. Secret: UNSUBSCRIBE_SECRET, else derived from
// ADMIN_TOKEN (rotating that would void links already sent; set UNSUBSCRIBE_SECRET before the first campaign).
const secret = () => env.unsubscribeSecret || `unsubscribe:${env.adminToken}`;
export const unsubscribeToken = (email: string) => createHmac("sha256", secret()).update(normEmail(email)).digest("base64url").slice(0, 32);
export function validToken(email: string, token: string) {
  const want = Buffer.from(unsubscribeToken(email));
  const got = Buffer.from(String(token));
  return got.length === want.length && timingSafeEqual(got, want);
}
export const unsubscribeUrl = (email: string) =>
  `${BASE_URL}/unsubscribe?e=${encodeURIComponent(normEmail(email))}&t=${unsubscribeToken(email)}`;
// RFC 8058 one-click: mail apps POST "List-Unsubscribe=One-Click" to this URL.
export const unsubscribeHeaders = (email: string) => ({
  "List-Unsubscribe": `<${unsubscribeUrl(email)}>, <mailto:${SUPPORT_EMAIL}?subject=Unsubscribe>`,
  "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
});

export async function unsubscribe(email: string, source: string) {
  await pool.query(
    "INSERT INTO email_unsubscribes (email, source) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING",
    [normEmail(email), source],
  );
}

export type Subscriber = {
  email: string; first_order: Date; last_order: Date; orders: number; paid_orders: number;
  sender_country: string; last_product: string;
};

// One row per address, from every non-test order that has an email (Stripe Checkout's email is saved back onto the
// order, so agent orders are included). Unsubscribed addresses are left out.
export async function listSubscribers(): Promise<Subscriber[]> {
  const { rows } = await pool.query(
    `SELECT lower(customer_email) AS email, min(created_at) AS first_order, max(created_at) AS last_order,
            count(*)::int AS orders, count(*) FILTER (WHERE paid_at IS NOT NULL)::int AS paid_orders,
            (array_agg(COALESCE(from_address->>'country', 'US') ORDER BY created_at DESC))[1] AS sender_country,
            (array_agg(product ORDER BY created_at DESC))[1] AS last_product
     FROM orders
     WHERE customer_email IS NOT NULL AND customer_email <> '' AND NOT is_test
       AND lower(customer_email) NOT IN (SELECT email FROM email_unsubscribes)
     GROUP BY lower(customer_email)
     ORDER BY max(created_at) DESC`,
  );
  return rows;
}

export async function subscriberCounts() {
  const { rows: [r] } = await pool.query(
    `SELECT count(DISTINCT lower(customer_email)) FILTER (WHERE lower(customer_email) NOT IN (SELECT email FROM email_unsubscribes))::int AS subscribed,
            count(DISTINCT lower(customer_email)) FILTER (WHERE paid_at IS NOT NULL AND lower(customer_email) NOT IN (SELECT email FROM email_unsubscribes))::int AS paid,
            (SELECT count(*)::int FROM email_unsubscribes) AS unsubscribed
     FROM orders WHERE customer_email IS NOT NULL AND customer_email <> '' AND NOT is_test`,
  );
  return r as { subscribed: number; paid: number; unsubscribed: number };
}

const csvCell = (v: unknown) => {
  const s = v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? "");
  // Quote everything; a leading = + - @ is neutralised so a spreadsheet never runs it as a formula.
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};
export function subscribersCsv(list: Subscriber[]) {
  const head = ["email", "first_order", "last_order", "orders", "paid_orders", "sender_country", "last_product", "unsubscribe_url"];
  const lines = list.map((s) => [s.email, s.first_order, s.last_order, s.orders, s.paid_orders, s.sender_country, s.last_product, unsubscribeUrl(s.email)].map(csvCell).join(","));
  return [head.join(","), ...lines].join("\r\n") + "\r\n";
}

// Public unsubscribe page. GET only shows a button: link scanners and mail previews fetch GET, and must not unsubscribe
// anyone. POST does it (the button, and mail apps' one-click requests).
export const subscribers = Router();
const shell = (title: string, body: string) =>
  page(title, `<section style="max-width:560px;margin:48px auto;padding:0 16px;display:grid;gap:14px">${body}</section>`, { noindex: true });
const badLink = () =>
  shell("Unsubscribe", `<h1>This link doesn't work</h1><p>It may have been cut off. Email <a href="mailto:${esc(SUPPORT_EMAIL)}?subject=Unsubscribe">${esc(SUPPORT_EMAIL)}</a> and we'll take you off the list.</p>`);

subscribers.get("/unsubscribe", (req, res) => {
  const e = String(req.query.e ?? ""), t = String(req.query.t ?? "");
  if (!e || !validToken(e, t)) return res.status(400).send(badLink());
  res.send(shell("Unsubscribe", `<h1>Unsubscribe from ${esc(BRAND)} emails?</h1>
    <p>We'll stop sending reminders and news to <b>${esc(normEmail(e))}</b>. You'll still get emails about orders you place, like receipts and mailing updates.</p>
    <form method="post" action="/unsubscribe?e=${encodeURIComponent(normEmail(e))}&t=${esc(t)}"><button class="btn">Unsubscribe</button></form>`));
});

subscribers.post("/unsubscribe", express.urlencoded({ extended: false, limit: "2kb" }), async (req, res) => {
  const e = String(req.query.e ?? ""), t = String(req.query.t ?? "");
  if (!e || !validToken(e, t)) return res.status(400).send(badLink());
  await unsubscribe(e, req.body?.["List-Unsubscribe"] === "One-Click" ? "one-click" : "page");
  res.send(shell("Unsubscribed", `<h1>You're unsubscribed</h1><p><b>${esc(normEmail(e))}</b> won't get reminders or news from ${esc(BRAND)} any more. Emails about orders you place still arrive.</p><p><a href="/">Back to ${esc(BRAND)}</a></p>`));
});

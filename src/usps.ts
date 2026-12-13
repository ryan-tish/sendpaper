// USPS delivery check for certified letters (Ryan, 2026-12-13: "your letter was delivered" email, certified only).
// Regular First-Class postcards and letters have no USPS tracking number, so they never get a delivered email.
//
// API: USPS Tracking 3.2 (developers.usps.com, spec tracking-v3r2_7.yaml, version 3.2.9). Tracking is in the default
// free product of a new USPS developer app; Tracking 3.0 is closed to new users. Auth is OAuth client credentials:
// POST https://apis.usps.com/oauth2/v3/token {client_id, client_secret, grant_type}. Then
// POST https://apis.usps.com/tracking/v3r2/tracking with [{trackingNumber}, …] (up to 35 a request).
// Env: USPS_CLIENT_ID / USPS_CLIENT_SECRET (the app's Consumer Key / Secret). Unset = the check is off.
import { EXTRA_SERVICE, env } from "./config.ts";
import { pool } from "./db.ts";
import { emailCustomer } from "./email.ts";
import { getOrder, type OrderRow } from "./orders.ts";

const API = "https://apis.usps.com";
const BATCH = 35;

export type Delivery = { trackingNumber: string; delivered: boolean; at: string | null; summary: string | null };

// One item of the tracking response. Delivered = statusCategory "Delivered" or a delivery scan (event code 01,
// USPS Pub 199 Appendix G). Events come newest first. Returns null for an item USPS couldn't find (FailureResponse).
export function parseTracking(item: any): Delivery | null {
  const trackingNumber = typeof item?.trackingNumber === "string" ? item.trackingNumber : null;
  if (!trackingNumber || (item.statusCode && item.statusCode !== "200")) return null;
  const events: any[] = Array.isArray(item.trackingEvents) ? item.trackingEvents : [];
  const scan = events.find((e) => e?.eventCode === "01" || /^delivered\b/i.test(String(e?.eventType ?? "")));
  const delivered = /^delivered$/i.test(String(item.statusCategory ?? "")) || Boolean(scan);
  const at = scan ? String(scan.eventTimestamp ?? scan.GMTTimestamp ?? "") || null : null;
  const summary = typeof item.statusSummary === "string" && item.statusSummary.trim() ? item.statusSummary.trim().slice(0, 300) : null;
  return { trackingNumber, delivered, at, summary };
}

let token: { value: string; until: number } | null = null;

async function accessToken() {
  if (token && Date.now() < token.until) return token.value;
  const r = await fetch(`${API}/oauth2/v3/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: env.uspsClientId, client_secret: env.uspsClientSecret, grant_type: "client_credentials" }),
  });
  if (!r.ok) throw new Error(`USPS token ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j: any = await r.json();
  // The docs don't state the lifetime; trust expires_in (seconds) with a margin, else assume 30 minutes.
  const secs = Number(j.expires_in) > 120 ? Number(j.expires_in) - 60 : 1800;
  token = { value: String(j.access_token), until: Date.now() + secs * 1000 };
  return token.value;
}

export async function track(numbers: string[]): Promise<Delivery[]> {
  if (!numbers.length) return [];
  const r = await fetch(`${API}/tracking/v3r2/tracking`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `Bearer ${await accessToken()}` },
    body: JSON.stringify(numbers.map((trackingNumber) => ({ trackingNumber }))),
  });
  if (r.status === 401) token = null;
  // 200 = every number found; 207 = some found, some failed (each item carries its own statusCode).
  if (r.status !== 200 && r.status !== 207) throw new Error(`USPS tracking ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const body: any = await r.json();
  return (Array.isArray(body) ? body : [body]).map(parseTracking).filter((d): d is Delivery => !!d);
}

// Certified letters that are mailed, have a tracking number, and aren't known delivered yet. 45 days covers slow
// deliveries and unclaimed letters (USPS holds certified mail about 15 days before returning it).
async function pending(): Promise<OrderRow[]> {
  const certified = Object.keys(EXTRA_SERVICE);
  const { rows } = await pool.query<OrderRow>(
    `SELECT * FROM orders WHERE status = 'mailed' AND tracking_number IS NOT NULL AND delivered_at IS NULL
       AND product = ANY($1) AND NOT is_test AND COALESCE(mailed_at, created_at) > now() - interval '45 days'
     ORDER BY mailed_at LIMIT 350`,
    [certified],
  );
  return rows;
}

export async function checkDeliveries() {
  const orders = await pending();
  for (let i = 0; i < orders.length; i += BATCH) {
    const chunk = orders.slice(i, i + BATCH);
    const results = await track(chunk.map((o) => o.tracking_number!));
    for (const d of results) {
      if (!d.delivered) continue;
      const o = chunk.find((x) => x.tracking_number?.toUpperCase() === d.trackingNumber.toUpperCase());
      if (!o) continue;
      const at = d.at && !Number.isNaN(Date.parse(d.at)) ? new Date(d.at) : new Date();
      const upd = await pool.query(
        `UPDATE orders SET delivered_at = $2, delivery_summary = $3 WHERE id = $1 AND delivered_at IS NULL RETURNING id`,
        [o.id, at, d.summary],
      );
      if (!upd.rowCount) continue;
      console.log(`usps delivered ${o.id} ${d.trackingNumber}`);
      // Record every delivery, but only email recent ones: turning the check on must not mail people about letters
      // that arrived weeks ago.
      if (Date.now() - at.getTime() > 7 * 86_400_000) continue;
      const fresh = await getOrder(o.id);
      if (fresh) await emailCustomer("delivered", fresh);
    }
  }
}

// Every 3 hours while the server is up (and a minute after boot). Off without USPS credentials or without Resend,
// so a local run never marks letters delivered without the email going out.
export function startDeliveryChecks() {
  if (!env.uspsClientId || !env.uspsClientSecret || !env.resendKey) return;
  const tick = () => checkDeliveries().catch((e) => console.error("usps delivery check", e instanceof Error ? e.message : e));
  setTimeout(tick, 60 * 1000).unref();
  setInterval(tick, 3 * 60 * 60 * 1000).unref();
}

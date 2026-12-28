// "Track my order" (Ryan, 2026-12-25): no accounts, so a customer who lost their order email types their email address
// and we email them the links to their orders. The page always gives the same answer, whether or not we have orders
// for that address, so it can't be used to find out who ordered; it shows nothing private. Rate-limited in memory
// (resets on deploy, fine for this): 5 requests an hour per IP, 3 emails an hour per address.
import express, { Router } from "express";
import { BRAND, SUPPORT_EMAIL } from "./config.ts";
import { pool } from "./db.ts";
import { sendOrderLinks } from "./email.ts";
import { page } from "./layout.ts";
import { esc } from "./render.ts";
import type { OrderRow } from "./orders.ts";

export const track = Router();

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s.]{2,}$/;
const MAX_ORDERS = 25;

const windows = new Map<string, number[]>();
export function allow(key: string, max: number, now = Date.now()) {
  const recent = (windows.get(key) ?? []).filter((t) => now - t < 3_600_000);
  const ok = recent.length < max;
  if (ok) recent.push(now);
  // Full: drop keys with nothing recent, then the oldest keys. Never clear everything: that would hand anyone who can
  // create 10,000 keys a reset of every limit, including sign-in attempts (2026-12-28).
  if (windows.size > 10_000) {
    for (const [k, v] of windows) if (!v.some((t) => now - t < 3_600_000)) windows.delete(k);
    for (const k of windows.keys()) { if (windows.size <= 9_000) break; if (k !== key) windows.delete(k); }
  }
  windows.delete(key); // re-insert, so the keys used most recently are the last to be dropped
  windows.set(key, recent);
  return ok;
}

const CSS = `<style>.trk { max-width: 520px; } .trk form { display: grid; gap: 10px; margin: 22px 0 14px; }
.trk label { font-weight: 600; } .trk input[type=email] { font: inherit; font-size: 16px; padding: 12px 14px; border: 1px solid var(--rule); border-radius: 10px; background: var(--card); color: var(--ink); }
.trk input[type=email]:focus { outline: 2px solid var(--green, #0f7a52); outline-offset: 1px; } .trk .btn { justify-content: center; } .trk .done { padding: 18px 20px; }</style>`;

function trackPage(opts: { sent?: boolean; error?: string; email?: string } = {}) {
  const body = opts.sent
    ? `<div class="card done"><b>Check your inbox.</b><p style="margin:.5em 0 0">If there are orders for that email address, we've just sent the links to them. It can take a minute; check your spam folder too. Still nothing? Email ${esc(SUPPORT_EMAIL)}.</p></div>
       <p class="soft"><a href="/track">Try a different email address</a></p>`
    : `<form method="post" action="/track" novalidate>
        <label for="email">Email address you ordered with</label>
        <input id="email" name="email" type="email" autocomplete="email" required value="${esc(opts.email ?? "")}"${opts.error ? ' aria-invalid="true" aria-describedby="err"' : ""}>
        ${opts.error ? `<span id="err" class="err">${esc(opts.error)}</span>` : ""}
        <button class="btn green" type="submit">Email me my order links</button>
      </form>
      <p class="soft">We'll email you a link to each order's page, with its status and tracking. Nothing about your orders is shown here. Ordered through an AI agent without an email? Ask the agent for the order link, or email ${esc(SUPPORT_EMAIL)}.</p>`;
  return page(
    `Track my order — ${BRAND}`,
    `${CSS}<section class="trk"><span class="eyebrow">Track my order</span><h1>Find your order</h1>${body}</section>`,
    { description: `Lost your ${BRAND} order email? Enter the email address you ordered with and we'll email you the links to your orders, with status and tracking.`, noindex: false },
  );
}

track.get("/track", (req, res) => res.send(trackPage({ sent: req.query.sent === "1" })));

track.post("/track", express.urlencoded({ extended: false, limit: "4kb" }), async (req, res) => {
  const email = String(req.body?.email ?? "").trim().toLowerCase().slice(0, 254);
  if (!EMAIL_RE.test(email)) return res.status(422).send(trackPage({ email, error: "Enter the full email address, like name@example.com." }));
  if (!allow(`ip:${req.ip ?? "unknown"}`, 5))
    return res.status(429).send(trackPage({ email, error: `Too many tries. Wait an hour, or email ${SUPPORT_EMAIL}.` }));
  // Same answer either way, sent before the lookup so the response time doesn't tell whether orders exist.
  res.redirect(303, "/track?sent=1");
  if (allow(`email:${email}`, 3)) {
    try {
      const { rows } = await pool.query<OrderRow>(
        `SELECT * FROM orders WHERE lower(trim(customer_email)) = $1 AND NOT is_test AND created_at > now() - interval '2 years'
         ORDER BY created_at DESC LIMIT ${MAX_ORDERS}`,
        [email],
      );
      if (rows.length) {
        const r = await sendOrderLinks(email, rows);
        console.log(`track: sent links for ${rows.length} order(s)${r.skipped ? " (skipped, no RESEND_API_KEY)" : ""}`);
      }
    } catch (e) {
      console.error("track: lookup failed", e instanceof Error ? e.message : e);
    }
  }
});


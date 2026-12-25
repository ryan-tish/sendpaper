import { fileURLToPath } from "node:url";
import express, { Router } from "express";
import { readFileSync } from "node:fs";
import { AGREE_HTML, BASE_URL, BRAND, FIRST_ORDER_DISCOUNT_PCT, OFFER_ACTIVE, OFFER_LINE, COLOR_LETTER_CENTS, DOCS_URL, EXPRESS_CENTS, LIMITS, PRODUCTS, SUPPORT_EMAIL, env, EXTRA_SERVICE, isLetter, postcardSpec, POSTCARD_SIZES, TRUSTPILOT_REVIEW_URL } from "./config.ts";
import { pool } from "./db.ts";
import { landing } from "./landing.ts";
import { SEND_KINDS, type SendKind, kindFromQuery, sendChooser, sendPage, STEPPER_CSS, stepNav } from "./send.ts";
import { useCasesPage } from "./usecases.ts";
import { GUIDES, guidePage, guidesIndexPage, RETIRED_PATHS } from "./guides.ts";
import { ARTICLES, articleList, articlePage } from "./articles.ts";
import { COMPARES, compareList, comparePage } from "./compare.ts";
import { QUICK_EXAMPLE, QUICK_PARAMS } from "./quick.ts";
import { page, setFooterLinks } from "./layout.ts";
import { WEBMCP_JS } from "./webmcp.ts";
import { PREVIEW_IMAGES, previewPng } from "./preview-image.ts";
import { getBatch, getOrder, groupLines, MAX_RECIPIENTS, priceLines, publicOrder, type OrderRow } from "./orders.ts";
import { checkoutFor, checkoutUrlFor, confirmBatchFromRedirect, confirmFromRedirect, embeddedCheckout, embeddedSecretFor, type CheckoutTheme } from "./payments.ts";
import { deliveredDate } from "./email.ts";
import { addressBlock, esc, printSheet, THEMES } from "./render.ts";
import { adConversionFrame, adConversionPage } from "./analytics.ts";

export const web = Router();

// Every guide and comparison in the site footer (layout.ts), so Google can reach them from any page it crawls.
setFooterLinks(
  ARTICLES.map((a) => ({ href: `/${a.slug}`, label: a.navLabel })),
  COMPARES.map((c) => ({ href: `/compare/${c.slug}`, label: c.title })),
);
const MCP_URL = `${BASE_URL}/mcp`;
const usd = (c: number) => `$${(c / 100).toFixed(2)}`;

const installSnippets = () => `
<div class="grid">
  <div class="card"><h3>Codex</h3><pre><code>codex mcp add ${esc(BRAND.toLowerCase())} --url ${esc(MCP_URL)}</code></pre>
    <p class="soft">Or install the plugin: <code>codex plugin marketplace add ryan-tish/sendpaper-plugin</code></p></div>
  <div class="card"><h3>Muse Code</h3><pre><code>"mcp_servers": {
  "${esc(BRAND.toLowerCase())}": {
    "transport": "streamable_http",
    "url": "${esc(MCP_URL)}"
  }
}</code></pre><p class="soft">Add to your Muse Code settings.</p></div>
  <div class="card"><h3>Claude Code</h3><pre><code>claude mcp add --transport http ${esc(BRAND.toLowerCase())} ${esc(MCP_URL)}</code></pre>
    <p class="soft">In Claude or ChatGPT apps, add <code>${esc(MCP_URL)}</code> as a custom connector.</p></div>
</div>`;

web.get("/", async (_req, res) => {
  res.send(landing());
});

web.get("/agents", (_req, res) => {
  // Setup instructions live in the docs now; keep this URL working for links already out there (plugin supportURL).
  if (DOCS_URL) return res.redirect(301, `${DOCS_URL}/quickstart`);
  res.send(
    page(
      `Connect your agent — ${BRAND}`,
      `<section><span class="eyebrow">MCP · Streamable HTTP · no API key</span><h1>Let your agent mail things.</h1>
      <p class="soft">Endpoint: <code>${esc(MCP_URL)}</code>. No sign-up: each order returns a checkout link the person pays, so an agent can never spend money on its own.</p>
      ${installSnippets()}</section>
      <section><h2>Tools</h2><div class="scroll"><table>
        <tr><th>Tool</th><th>What it does</th></tr>
        <tr><td><code>get_pricing</code></td><td>Products and prices.</td></tr>
        <tr><td><code>create_postcard</code></td><td>4×6, 6×9 or 6×11 postcard. Front: image URL or headline. Back: message. Returns preview and checkout links.</td></tr>
        <tr><td><code>create_letter</code></td><td>Up to 3 printed pages in a #10 envelope. Returns preview and checkout links.</td></tr>
        <tr><td><code>get_order</code></td><td>Status of an order.</td></tr>
        <tr><td><code>cancel_order</code></td><td>Cancel an unpaid order.</td></tr>
      </table></div></section>
      <section><h2>Try these prompts</h2><div class="grid">
        <div class="card"><p>“Send a 6×9 postcard to my mom at 12 Oak St, Austin TX 78701 with this photo and a happy-birthday note from me.”</p></div>
        <div class="card"><p>“Write a thank-you letter to the contractor who fixed our roof and mail it to their office.”</p></div>
        <div class="card"><p>“Mail my landlord a printed copy of this lease-termination notice.”</p></div>
      </div></section>`,
    ),
  );
});

web.get("/use-cases", (_req, res) => {
  res.send(useCasesPage());
});

// Search pages for professional, proof-of-delivery mail (src/guides.ts).
web.get("/guides", (_req, res) => res.send(guidesIndexPage([...articleList(), ...compareList()])));
for (const a of ARTICLES) web.get(`/${a.slug}`, (_req, res) => res.send(articlePage(a.slug)));
for (const c of COMPARES) web.get(`/compare/${c.slug}`, (_req, res) => res.send(comparePage(c.slug)));
for (const g of GUIDES) web.get(`/${g.slug}`, (_req, res) => res.send(guidePage(g.slug)));
// Retired guides (2026-10-08) redirect permanently, so old links and search results land somewhere useful.
// A retired slug that a live article has taken back (/certified-mail-online, 2026-12-06) serves the article, not the 301.
for (const [p, to] of RETIRED_PATHS) if (!ARTICLES.some((a) => `/${a.slug}` === p)) web.get(p, (_req, res) => res.redirect(301, to));

web.get("/send", async (req, res) => {
  // Links that already name a product go straight to that kind's form, keeping their prefill parameters.
  const kind = kindFromQuery(req.query as Record<string, unknown>);
  if (kind) {
    const qs = req.originalUrl.split("?")[1];
    return res.redirect(302, `/send/${kind}${qs ? `?${qs}` : ""}`);
  }
  res.send(sendChooser());
});

web.get("/send/:kind", async (req, res, next) => {
  const kind = req.params.kind as SendKind;
  if (!SEND_KINDS.includes(kind)) return next();
  res.send(sendPage(String(req.query.product ?? ""), kind));
});

// "Go back and edit" on an unpaid order (2026-11-21, the Back-button fix): the order's form page, prefilled from the
// order. The page's script first tries the browser's Back (when the form is the previous page) and then this tab's
// saved draft, both of which also keep photos or extra recipients; this link is the fallback for another tab or device.
// A long letter is left out of the link (Node refuses request lines over ~16 KB), and photos and PDFs can't travel in it.
function editHref(o: OrderRow) {
  const letter = isLetter(o.product);
  const kind = letter ? (EXTRA_SERVICE[o.product] ? "certified" : "letter") : "postcard";
  const q = new URLSearchParams();
  const c = o.content ?? {};
  if (letter) {
    const cert = EXTRA_SERVICE[o.product];
    if (cert) q.set("certified", cert);
    if (c.pdf_url) q.set("source", "pdf");
    else if (c.body && encodeURIComponent(c.body).length <= 6000) q.set("body", c.body);
    if (c.font) q.set("font", c.font);
  } else {
    const size = Object.entries(POSTCARD_SIZES).find(([, s]) => s.product === o.product)?.[0];
    if (size) q.set("size", size);
    if (c.front_headline) q.set("headline", c.front_headline);
    if (c.front_theme) q.set("theme", c.front_theme);
    if (c.message) q.set("message", c.message);
  }
  if (o.express) q.set("express", "1");
  for (const [p, a] of [["to", o.to_address], ["from", o.from_address]] as const)
    for (const k of ["name", "line1", "line2", "city", "state", "zip"] as const) if (a[k]) q.set(`${p}_${k}`, String(a[k]));
  const country = (o.from_address as { country?: string }).country;
  if (country) q.set("from_country", country);
  if (o.customer_email) q.set("email", o.customer_email);
  return `/send/${kind}?${q}`;
}

// Same tab as the form: Back returns to it (restored from memory or from the saved draft); otherwise the draft, if this
// tab has one, beats the link. Once an order is paid, this tab's drafts are cleared so the next order starts empty.
const EDIT_JS = `<script>(function () {
  var links = document.querySelectorAll("a.editOrder");
  if (!links.length) { try { Object.keys(sessionStorage).forEach(function (k) { if (k.indexOf("sp_draft:") === 0) sessionStorage.removeItem(k); }); } catch (e) {} return; }
  links.forEach(function (a) { a.addEventListener("click", function (e) {
    var path = new URL(a.href).pathname;
    try { var r = new URL(document.referrer); if (r.origin === location.origin && r.pathname === path && history.length > 1) { e.preventDefault(); history.back(); return; } } catch (x) {}
    try { if (sessionStorage.getItem("sp_draft:" + path)) { e.preventDefault(); location.href = path; } } catch (x) {}
  }); });
})();</script>`;
const kindOf = (o: OrderRow): "letter" | "postcard" => (isLetter(o.product) ? "letter" : "postcard");
const formPath = (o: OrderRow) => `/send/${isLetter(o.product) ? (EXTRA_SERVICE[o.product] ? "certified" : "letter") : "postcard"}`;

// Order tracker on a paid order's page (Ryan, 2026-12-25): Received → Printed → Mailed → Delivered, top to bottom with
// arrows between; done steps green with a check, the current one a filled green dot, later ones grey; cancelled or
// refunded shows one red step. "Delivered" is only known from USPS tracking (`delivered_at`, certified letters).
export const TRACK_CSS = `.track { list-style: none; margin: 18px 0 22px; padding: 0; max-width: 520px; }
.track li { display: grid; grid-template-columns: 30px 1fr; column-gap: 14px; }
.track .dot { width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; border: 2px solid var(--rule); color: var(--soft); background: var(--paper); font-size: 15px; font-weight: 700; }
.track .done .dot { background: var(--ok); border-color: var(--ok); color: var(--btn-fg); }
.track .now .dot { border-color: var(--ok); box-shadow: 0 0 0 4px var(--ok-bg); }
.track .now .dot::after { content: ""; width: 12px; height: 12px; border-radius: 50%; background: var(--ok); }
.track .bad .dot { background: var(--bad); border-color: var(--bad); color: #fff; }
.track .arrow { grid-column: 1; justify-self: center; display: flex; flex-direction: column; align-items: center; padding: 3px 0; color: var(--rule); }
.track .arrow::before { content: ""; width: 2px; height: 16px; background: currentColor; }
.track .arrow::after { content: ""; border: 6px solid transparent; border-top: 7px solid currentColor; border-bottom: 0; }
.track .arrow.on { color: var(--ok); }
.track b { display: block; line-height: 30px; }
.track .todo b { color: var(--soft); font-weight: 500; }
.track .bad b { color: var(--bad); }
.track small { grid-column: 2; display: block; color: var(--soft); font-size: .9rem; margin-top: -4px; }`;
export function orderTracker(o: OrderRow): string {
  if (o.status === "cancelled" || o.status === "refunded")
    return `<ol class="track" aria-label="Order status"><li class="bad"><span class="dot" aria-hidden="true">✕</span><b>${o.status === "refunded" ? "Refunded" : "Cancelled"}</b><small>Nothing was mailed.</small></li></ol>`;
  const delivered = Boolean(o.delivered_at);
  // Steps finished: paid = Received; printing = Received (Printed is underway); mailed = up to Mailed; delivered = all.
  const done = delivered ? 4 : ({ paid: 1, printing: 1, mailed: 3 } as Record<string, number>)[o.status] ?? 0;
  const tracked = Boolean(EXTRA_SERVICE[o.product]) || o.express;
  const steps: [string, string][] = [
    ["Received", "Paid. A person checks every piece before it prints."],
    ["Printed", o.status === "printing" ? "Being printed now." : done >= 2 ? "Printed and put in its envelope." : "Usually within 1 business day."],
    ["Mailed", o.express ? "By USPS Priority Mail. Usually delivered 2–3 days after mailing." : "By USPS First-Class. Usually delivered in 1–5 business days."],
    ["Delivered", delivered ? `Delivered ${deliveredDate(o.delivered_at!)}, per USPS tracking.` : tracked ? (done === 3 ? "On its way. Shown here once USPS tracking confirms delivery." : "Shown here once USPS tracking confirms it.") : done === 3 ? "On its way. USPS doesn't track regular mail, so we can't confirm delivery." : "USPS doesn't track regular mail, so we can't confirm delivery."],
  ];
  return `<ol class="track" aria-label="Order status">${steps
    .map(([name, note], i) => {
      const n = i + 1;
      const cls = n <= done ? "done" : n === done + 1 ? "now" : "todo";
      const arrow = n < steps.length ? `<span class="arrow${n <= done ? " on" : ""}" aria-hidden="true"></span>` : "";
      return `<li class="${cls}"${cls === "now" ? ' aria-current="step"' : ""}><span class="dot" aria-hidden="true">${cls === "done" ? "✓" : ""}</span><b>${name}</b><small>${esc(note)}</small>${arrow}</li>`;
    })
    .join("")}</ol>`;
}

web.get("/o/:id", async (req, res) => {
  const id = String(req.params.id);
  if (req.query.session_id) await confirmFromRedirect(id, String(req.query.session_id)).catch(console.error);
  const o = await getOrder(id);
  if (!o) return res.status(404).send(page("Not found", `<section><h1>No such order</h1></section>`, { noindex: true }));
  const p = publicOrder(o);
  const paid = o.status !== "awaiting_payment";
  // Back from Stripe Checkout and paid: report it to OpenAI ads if this visitor came from one (analytics.ts).
  const adFrame = req.query.session_id && PAID_STATES.has(o.status) ? adConversionFrame(req.headers.cookie, o.id, o.price_cents) : "";
  res.send(
    page(
      `Order ${o.id} — ${BRAND}`,
      `<style>${STEPPER_CSS}${TRACK_CSS}</style><style>.receipt { display: grid; gap: 10px; max-width: 420px; padding: 22px 24px; } .receipt .rl { display: flex; justify-content: space-between; gap: 16px; font-size: .95rem; } .receipt .rl span:last-child { font-variant-numeric: tabular-nums; } .receipt .off { color: var(--green); } .receipt .rt { border-top: 1px solid var(--rule); padding-top: 10px; font-weight: 600; font-size: 1.05rem; }</style>
      <section${paid ? "" : ' class="flow"'}>${o.status === "awaiting_payment" ? `<div class="toprow">${o.batch_id ? "" : `<a class="back-link editOrder" href="${esc(editHref(o))}">← Back to edit</a>`}${stepNav(kindOf(o), 3)}</div>` : `<span class="eyebrow">Order ${esc(o.id)}</span>`}
        <h1>${esc(p.product_name)} to ${esc(o.to_address.name)}</h1>
        ${paid ? orderTracker(o) : ""}
        ${o.free_offer ? `<p><span class="pill ok">Free</span> Your first postcard is on us.</p>` : ""}
        ${o.express && !paid ? `<p><span class="pill ok">Express · USPS Priority Mail</span> Usually delivered 2–3 days after mailing, with tracking.</p>` : ""}
        ${EXTRA_SERVICE[o.product] ? `<p><span class="pill ok">USPS Certified Mail${EXTRA_SERVICE[o.product] === "certified_return_receipt" ? " · return receipt" : ""}</span> ${o.tracking_number ? `Tracking: <a href="https://tools.usps.com/go/TrackConfirmAction?tLabels=${esc(o.tracking_number)}" target="_blank" rel="noopener">${esc(o.tracking_number)}</a>` : "You'll get a USPS tracking number here once it's accepted for mailing."}${o.return_to_sendpaper ? ` <span class="soft">The signed return receipt goes to ${BRAND}. We'll email you a copy of it once the letter is signed for.</span>` : ""}${EXTRA_SERVICE[o.product] === "certified_return_receipt" && o.tracking_number && !o.return_to_sendpaper ? ` <span class="soft">Return receipt: once the letter is delivered, open USPS Tracking with this number, choose Return Receipt (Electronic) and enter your email; USPS emails you the signed receipt as a PDF. Can't get it? Email us with your order number.</span>` : ""}</p>` : ""}
        <div class="card receipt"><span class="eyebrow">${paid ? "Receipt" : `Order summary · ${esc(o.id)}`}</span>
          ${priceLines(o).map((l) => `<div class="rl${l.kind === "discount" ? " off" : ""}"><span>${esc(l.label)}</span><span>${l.cents < 0 ? "−" : ""}$${(Math.abs(l.cents) / 100).toFixed(2)}</span></div>`).join("")}
          <div class="rl rt"><span>Total${paid ? " paid" : ""}</span><span>${esc(p.price.display)}</span></div>
          ${o.status === "awaiting_payment" && o.batch_id
            ? `<a class="btn" href="/b/${esc(o.batch_id)}" style="justify-content:center">Pay for the whole group</a><span class="soft" style="font-size:.85rem;text-align:center">This piece is part of a group sent to several people, paid together in one checkout.</span>`
            : o.status === "awaiting_payment"
            ? `<a class="btn" href="/o/${esc(o.id)}/pay" style="justify-content:center">Pay ${esc(p.price.display)}</a><span class="soft" style="font-size:.85rem;text-align:center">Printing and postage included. Nothing is printed until you pay. Secure checkout by Stripe. ${AGREE_HTML}</span>`
            : ""}</div>
        ${PAID_STATES.has(o.status) ? trustpilotCard() : ""}
        <div class="grid">
          <div class="card"><span class="eyebrow">To</span><div>${addressBlock(o.to_address)}</div></div>
          <div class="card"><span class="eyebrow">From</span><div>${addressBlock(o.from_address)}</div>${o.return_to_sendpaper ? `<p class="soft" style="margin:.6em 0 0;font-size:.9rem">On the envelope, the return address is ${BRAND}'s US address, with your name on it.</p>` : ""}</div>
        </div>
        ${paid ? "" : `<h2>Print preview</h2>
        <iframe src="/o/${esc(o.id)}/preview${paid ? "" : "?fit=1"}" title="Print preview" style="width:100%;height:${Math.round((isLetter(o.product) ? 1150 : postcardSpec(o.product).h >= 6 ? 1250 : 900) * (paid ? 1 : Math.min(1, 680 / ((isLetter(o.product) ? 8.5 : postcardSpec(o.product).w + 0.25) * 96 + 40))))}px;border:1px solid var(--rule);border-radius:10px;background:#e9e7e2"></iframe>`}
        <p class="soft">Something wrong? ${o.status === "awaiting_payment" ? (o.batch_id ? `<a href="/send">Start a new order</a>. Unpaid orders are never mailed.` : `<a class="editOrder" href="${esc(editHref(o))}">Go back and edit</a>. Unpaid orders are never mailed.`) : `Email ${esc(SUPPORT_EMAIL)} with your order id before it's printed.`}</p>
        ${o.batch_id && o.status === "awaiting_payment" ? "" : EDIT_JS}${adFrame}
      </section>`,
      { noindex: true },
    ),
  );
});

web.get("/o/:id/pay", async (req, res) => {
  const o = await getOrder(String(req.params.id));
  if (!o) return res.status(404).send("No such order");
  if (o.status !== "awaiting_payment") return res.redirect(`/o/${o.id}`);
  if (o.batch_id) return res.redirect(303, `/b/${o.batch_id}/pay`);
  // Embedded Checkout on our own page when STRIPE_PUBLISHABLE_KEY is set; ?hosted=1 (the page's fallback link, e.g.
  // when an ad blocker stops Stripe.js) and an unset key keep the hosted redirect.
  if (embeddedCheckout() && req.query.hosted === undefined) {
    const p = publicOrder(o);
    return res.send(
      payPage({
        kind: kindOf(o),
        title: `Pay for order ${o.id} — ${BRAND}`,
        eyebrow: `Order ${o.id}`,
        heading: `${p.product_name} to ${o.to_address.name}`,
        lines: priceLines(o).map((l) => ({ label: l.label, cents: l.cents, off: l.kind === "discount" })),
        total: o.price_cents,
        back: `/o/${o.id}`,
        backLabel: "Back to preview",
      }),
    );
  }
  try {
    res.redirect(303, await checkoutUrlFor(o));
  } catch (e) {
    console.error(e);
    res.status(503).send(page("Checkout unavailable", `<section><h1>Checkout is unavailable right now</h1><p>Your order ${esc(o.id)} is saved. Try again in a few minutes, or email ${esc(SUPPORT_EMAIL)}.</p></section>`, { noindex: true }));
  }
});

// The embedded page asks for a fresh Checkout Session on every load (as the hosted /pay redirect does), so a stale tab
// never holds an expired one. ?theme=dark matches Stripe's form to our dark mode.
const checkoutTheme = (req: express.Request): CheckoutTheme => (req.query.theme === "dark" ? "dark" : "light");
const UNAVAILABLE = { error: "Checkout is unavailable right now. Try again in a few minutes." };

web.post("/o/:id/pay/session", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const o = await getOrder(String(req.params.id));
  if (!o) return res.status(404).json({ error: "No such order" });
  if (o.status !== "awaiting_payment") return res.json({ redirect: `/o/${o.id}` });
  if (o.batch_id) return res.json({ redirect: `/b/${o.batch_id}/pay` });
  if (!embeddedCheckout()) return res.json({ redirect: `/o/${o.id}/pay` });
  try {
    res.json({ clientSecret: await embeddedSecretFor([o], { kind: "order", id: o.id }, checkoutTheme(req)) });
  } catch (e) {
    console.error(e);
    res.status(503).json(UNAVAILABLE);
  }
});

// A group: one design sent to several people, paid in one checkout (2026-10-05).
const RECEIPT_CSS = `.receipt { display: grid; gap: 10px; max-width: 460px; padding: 22px 24px; } .receipt .rl { display: flex; justify-content: space-between; gap: 16px; font-size: .95rem; } .receipt .rl span:last-child { font-variant-numeric: tabular-nums; } .receipt .off { color: var(--green); } .receipt .rt { border-top: 1px solid var(--rule); padding-top: 10px; font-weight: 600; font-size: 1.05rem; }`;
const money = (c: number) => `${c < 0 ? "−" : ""}$${(Math.abs(c) / 100).toFixed(2)}`;

// Embedded Stripe Checkout on sendmypaper.com (2026-12-06): our summary beside (wide) or above (phone) Stripe's form.
// Stripe.js is pinned to the API version of the installed SDK (stripe 22 = 2026-08-26.dahlia). Stripe renamed
// initEmbeddedCheckout to createEmbeddedCheckoutPage; both exist in that build, so use whichever is there.
// Stripe returns to `/o/:id` or `/b/:id` with ?session_id= (sessionModeParams), as the hosted page does.
// The inline script lives in a template literal: no backslash escapes in it (CLAUDE.md Traps).
const STRIPE_JS = "https://js.stripe.com/dahlia/stripe.js";
const PAY_CSS = `.pay { display: grid; gap: 24px; grid-template-columns: minmax(0, 1fr); align-items: start; }
.pay .receipt { max-width: none; }
.pay-top { max-width: 824px; width: 100%; margin-inline: auto; }
.pay .note { font-size: .85rem; }
.co { background: var(--card); border: 1px solid var(--rule); border-radius: 12px; min-height: 560px; overflow: hidden; padding-block: 8px; }
.co .wait { display: grid; place-items: center; min-height: 540px; color: var(--soft); font-size: .95rem; }
#payMsg { gap: 10px; }
@media (min-width: 960px) { .pay { grid-template-columns: 320px minmax(0, 480px); justify-content: center; } .pay aside { position: sticky; top: 96px; display: grid; gap: 14px; } }
@media (max-width: 959px) { .pay aside { display: grid; gap: 14px; } }
@media (max-width: 720px) { .co { margin-inline: -24px; border-inline: 0; border-radius: 0; } }`;

function payPage(o: { kind: "letter" | "postcard"; title: string; eyebrow: string; heading: string; lines: { label: string; cents: number; off?: boolean }[]; total: number; back: string; backLabel: string }) {
  const session = `${o.back}/pay/session`;
  const hosted = `${o.back}/pay?hosted=1`;
  return page(
    o.title,
    `<style>${RECEIPT_CSS} ${PAY_CSS} ${STEPPER_CSS}</style>
    <section style="padding-top:40px;gap:20px">
      <div class="toprow pay-top"><a class="back-link" href="${esc(o.back)}">← ${esc(o.backLabel)}</a>${stepNav(o.kind, 4)}</div>
      <div class="pay">
        <aside>
          <div class="card receipt"><span class="eyebrow">${esc(o.eyebrow)}</span>
            <h2 style="font-size:1.15rem">${esc(o.heading)}</h2>
            ${o.lines.map((l) => `<div class="rl${l.off ? " off" : ""}"><span>${esc(l.label)}</span><span>${money(l.cents)}</span></div>`).join("")}
            <div class="rl rt"><span>Total</span><span>${money(o.total)}</span></div>
          </div>
          <p class="soft note">Printing and postage included. A person checks every piece before it prints, and nothing is printed until you pay. Payment is handled securely by Stripe. ${AGREE_HTML}</p>
        </aside>
        <div>
          <div id="checkout" class="co" aria-live="polite"><div class="wait">Loading secure checkout…</div></div>
          <div id="payMsg" class="card" hidden><b>Checkout didn't load here.</b><p class="soft">Reload to try again. If it keeps happening, a browser extension may be blocking Stripe: you can pay on Stripe's own checkout page instead.</p><div><a class="btn" href="${esc(hosted)}">Continue to Stripe checkout</a></div></div>
        </div>
      </div>
    </section>
    <script src="${STRIPE_JS}"></script>
    <script>(function () {
      var box = document.getElementById("checkout"), msg = document.getElementById("payMsg");
      function fail(e) { if (e) console.error(e); box.hidden = true; msg.hidden = false; }
      if (!window.Stripe) return fail();
      var stripe = window.Stripe(${JSON.stringify(env.stripePublishableKey)});
      var dark = document.documentElement.dataset.theme === "dark";
      function fetchClientSecret() {
        return fetch(${JSON.stringify(session)} + (dark ? "?theme=dark" : ""), { method: "POST", headers: { Accept: "application/json" } })
          .then(function (r) { return r.json(); })
          .then(function (d) {
            if (d.redirect) { location.href = d.redirect; return new Promise(function () {}); }
            if (!d.clientSecret) throw new Error(d.error || "No checkout session");
            return d.clientSecret;
          })
          // Stripe mounts its loading skeleton before the secret arrives, so a failed fetch must show our fallback here.
          .catch(function (e) { fail(e); throw e; });
      }
      var make = stripe.createEmbeddedCheckoutPage || stripe.initEmbeddedCheckout;
      if (!make) return fail();
      var current = null;
      function start() {
        return Promise.resolve(make.call(stripe, { fetchClientSecret: fetchClientSecret }))
          .then(function (checkout) { current = checkout; box.textContent = ""; checkout.mount(box); })
          .catch(fail);
      }
      start();
      // The nav's dark-mode toggle: Stripe's colors are fixed per session, so swap in a fresh one (only one embedded
      // checkout may exist at a time, hence destroy first).
      addEventListener("themechange", function () {
        var now = document.documentElement.dataset.theme === "dark";
        if (now === dark || !current) return;
        dark = now;
        try { current.destroy(); } catch (e) {}
        current = null;
        start();
      });
    })();</script>`,
    { noindex: true },
  );
}
const STATUS_WORD: Record<string, string> = { awaiting_payment: "Not paid", paid: "Paid", printing: "Printing", mailed: "Mailed", cancelled: "Cancelled", refunded: "Refunded" };

const PAID_STATES = new Set(["paid", "printing", "mailed"]);

// Right after checkout (status "paid") the page shows only the receipt, then this card: no status pill or line
// (Ryan, 2026-12-13); they return once it is printing or mailed. Green button (Ryan).
// After checkout (Ryan, 2026-12-13): ask for a Trustpilot review on the paid order and group pages. Worded neutrally on
// purpose: Trustpilot's guidelines forbid asking only for positive reviews. Reviews from this public link aren't marked
// Verified; the Verified ones come from Trustpilot's own email invitation (email.ts claimTrustpilotInvite).
const TRUSTPILOT_CSS = `.tp-card { display: grid; gap: 8px; max-width: 420px; } .tp-card p { margin: 0; }`;
function trustpilotCard(heading = `Like using ${BRAND}?`) {
  return `<style>${TRUSTPILOT_CSS}</style><div class="card tp-card"><b>${esc(heading)}</b>
    <p class="soft">We're a small team, and a quick review on Trustpilot helps other people find us. Tell them how it went.</p>
    <div><a class="btn green" href="${TRUSTPILOT_REVIEW_URL}" target="_blank" rel="noopener">Review us on Trustpilot</a></div></div>`;
}

function batchPage(id: string, orders: OrderRow[], adFrame = "") {
  const first = orders[0], n = orders.length, unpaid = orders.filter((o) => o.status === "awaiting_payment");
  const name = PRODUCTS[first.product].name;
  const due = unpaid.reduce((t, o) => t + o.price_cents, 0);
  const lines = groupLines(unpaid.length ? unpaid : orders);
  const total = (unpaid.length ? unpaid : orders).reduce((t, o) => t + o.price_cents, 0);
  return page(
    `${n} × ${name} — ${BRAND}`,
    `<style>${RECEIPT_CSS} .who { display: grid; gap: 0; max-width: 760px; } .who a { display: flex; justify-content: space-between; gap: 16px; padding: 12px 0; border-bottom: 1px solid var(--rule); color: var(--ink); text-decoration: none; } .who a:hover b { color: var(--green); } .who small { color: var(--soft); } .who .st { font: 500 .78rem var(--f-mono); color: var(--faint); white-space: nowrap; }</style>
    <section${unpaid.length ? ' class="flow"' : ""}>${unpaid.length ? `<style>${STEPPER_CSS}</style><div class="toprow"><a class="back-link editOrder" href="${formPath(first)}">← Back to edit</a>${stepNav(kindOf(first), 3)}</div>` : ""}<span class="eyebrow">Group ${esc(id)}</span>
      <h1>${n} × ${esc(name)}</h1>
      <p class="soft">One design, mailed separately to each person below${first.express ? " by express" : ""}. Every piece gets its own order page and tracking.</p>
      <div class="card receipt"><span class="eyebrow">${unpaid.length ? "Order summary" : "Receipt"}</span>
        ${lines.map((l) => `<div class="rl${l.kind === "discount" ? " off" : ""}"><span>${esc(l.label)}${l.qty > 1 ? ` × ${l.qty}` : ""}</span><span>${money(l.cents * l.qty)}</span></div>`).join("")}
        <div class="rl rt"><span>Total${unpaid.length ? "" : " paid"}</span><span>${money(total)}</span></div>
        ${unpaid.length ? `<a class="btn" href="/b/${esc(id)}/pay" style="justify-content:center">Pay ${money(due)} for ${unpaid.length === n ? `all ${n}` : `${unpaid.length} of ${n}`}</a><span class="soft" style="font-size:.85rem;text-align:center">Printing and postage included. Nothing is printed until you pay. Secure checkout by Stripe. ${AGREE_HTML}</span>` : ""}
      </div>
      ${unpaid.length === 0 && orders.some((o) => PAID_STATES.has(o.status)) ? `<div style="margin-top:20px">${trustpilotCard()}</div>` : ""}
      <h2 style="margin-top:28px">Recipients</h2>
      ${EDIT_JS}
      <div class="who">${orders.map((o) => `<a href="/o/${esc(o.id)}"><span><b>${esc(o.to_address.name)}</b><br><small>${esc([o.to_address.city, o.to_address.state].filter(Boolean).join(", "))}</small></span><span class="st">${STATUS_WORD[o.status] ?? esc(o.status)} · see preview →</span></a>`).join("")}</div>${adFrame}
    </section>`,
    { noindex: true },
  );
}

web.get("/b/:id", async (req, res) => {
  const id = String(req.params.id);
  if (req.query.session_id) await confirmBatchFromRedirect(id, String(req.query.session_id)).catch(console.error);
  const orders = await getBatch(id);
  if (!orders.length) return res.status(404).send(page("Not found", `<section><h1>No such group</h1></section>`, { noindex: true }));
  const paidCents = orders.filter((o) => PAID_STATES.has(o.status)).reduce((t, o) => t + o.price_cents, 0);
  res.send(batchPage(id, orders, req.query.session_id && paidCents > 0 ? adConversionFrame(req.headers.cookie, `batch:${id}`, paidCents) : ""));
});

web.get("/b/:id/pay", async (req, res) => {
  const id = String(req.params.id);
  const orders = await getBatch(id);
  if (!orders.length) return res.status(404).send("No such group");
  const unpaid = orders.filter((o) => o.status === "awaiting_payment");
  if (!unpaid.length) return res.redirect(`/b/${id}`);
  if (embeddedCheckout() && req.query.hosted === undefined) {
    const name = PRODUCTS[unpaid[0].product].name;
    return res.send(
      payPage({
        kind: kindOf(unpaid[0]),
        title: `Pay for group ${id} — ${BRAND}`,
        eyebrow: `Group ${id}`,
        heading: `${unpaid.length === orders.length ? orders.length : `${unpaid.length} of ${orders.length}`} × ${name}`,
        lines: groupLines(unpaid).map((l) => ({ label: `${l.label}${l.qty > 1 ? ` × ${l.qty}` : ""}`, cents: l.cents * l.qty, off: l.kind === "discount" })),
        total: unpaid.reduce((t, o) => t + o.price_cents, 0),
        back: `/b/${id}`,
        backLabel: "Back to preview",
      }),
    );
  }
  try {
    res.redirect(303, await checkoutFor(orders, { kind: "batch", id }));
  } catch (e) {
    console.error(e);
    res.status(503).send(page("Checkout unavailable", `<section><h1>Checkout is unavailable right now</h1><p>Your orders are saved. Try again in a few minutes, or email ${esc(SUPPORT_EMAIL)}.</p></section>`, { noindex: true }));
  }
});

web.post("/b/:id/pay/session", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const id = String(req.params.id);
  const orders = await getBatch(id);
  if (!orders.length) return res.status(404).json({ error: "No such group" });
  if (!orders.some((o) => o.status === "awaiting_payment")) return res.json({ redirect: `/b/${id}` });
  if (!embeddedCheckout()) return res.json({ redirect: `/b/${id}/pay` });
  try {
    res.json({ clientSecret: await embeddedSecretFor(orders, { kind: "batch", id }, checkoutTheme(req)) });
  } catch (e) {
    console.error(e);
    res.status(503).json(UNAVAILABLE);
  }
});

// A PNG of the piece (preview-image.ts) for agents to show the person; ?w= sets the width (400–2000 px).
web.get("/o/:id/preview.png", async (req, res) => {
  const o = PREVIEW_IMAGES ? await getOrder(String(req.params.id)) : null;
  if (!o) return res.status(404).send("No such order");
  const w = Math.min(2000, Math.max(400, Number(req.query.w) || 1200));
  res.set({ "Cache-Control": "private, max-age=300", "X-Robots-Tag": "noindex" }).type("image/png").send(await previewPng(o, w));
});

web.get("/o/:id/preview", async (req, res) => {
  const o = await getOrder(String(req.params.id));
  if (!o) return res.status(404).send("No such order");
  const fit = req.query.fit
    ? `<script>(function () { function f() { var d = document.documentElement; d.style.zoom = ""; var w = d.scrollWidth, v = window.innerWidth; if (w > v) d.style.zoom = String(v / w); } addEventListener("load", f); addEventListener("resize", f); f(); })();</script>`
    : "";
  res.send(fit ? printSheet(o).replace("</body>", `${fit}</body>`) : printSheet(o));
});

web.get("/files/:id", async (req, res) => {
  const { rows } = await pool.query("SELECT bytes FROM images WHERE id = $1 AND mime = 'application/pdf'", [req.params.id]);
  if (!rows[0]) return res.status(404).end();
  // Unguessable ids (like order ids); PostGrid fetches these to print. Not indexed.
  res.set({ "Cache-Control": "private, max-age=31536000, immutable", "X-Robots-Tag": "noindex" }).type("application/pdf").send(rows[0].bytes);
});

web.get("/images/:id", async (req, res) => {
  const { rows } = await pool.query("SELECT mime, bytes FROM images WHERE id = $1", [req.params.id]);
  if (!rows[0]) return res.status(404).end();
  res.set("Cache-Control", "public, max-age=31536000, immutable").type(rows[0].mime).send(rows[0].bytes);
});

// One spec for the Mintlify API reference and for agents that read OpenAPI; servers[] is rewritten to this deployment.
const OPENAPI = JSON.parse(readFileSync(new URL("../docs/openapi.json", import.meta.url), "utf8"));
OPENAPI.servers = [{ url: `${BASE_URL}/v1` }];
web.get("/openapi.json", (_req, res) => {
  res.set("Access-Control-Allow-Origin", "*").json(OPENAPI);
});

// Demo walkthrough for the OpenAI plugin review (silent, captioned; built 2026-10-04 from a real Codex run).
web.get("/review/demo.mp4", (_req, res) => {
  res.set("Cache-Control", "public, max-age=3600").sendFile(fileURLToPath(new URL("../assets/review/demo.mp4", import.meta.url)));
});

// Guide screenshots (2026-10-08): only files in assets/guides with a plain name, so no path can escape the folder.
web.get("/guides/img/:name", (req, res) => {
  if (!/^[a-z0-9-]+\.png$/.test(req.params.name)) return res.status(404).send("Not found");
  res.set("Cache-Control", "public, max-age=86400").sendFile(fileURLToPath(new URL(`../assets/guides/${req.params.name}`, import.meta.url)), (err) => {
    if (err && !res.headersSent) res.status(404).send("Not found");
  });
});

// Hidden iframe target for the OpenAI ads purchase event (analytics.ts adConversionFrame). Never indexed.
web.get("/ad-conversion", (_req, res) => {
  res.set({ "Cache-Control": "public, max-age=3600", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" }).type("html").send(adConversionPage());
});

web.get("/webmcp.js", (_req, res) => {
  res.type("text/javascript").set("Cache-Control", "public, max-age=3600").send(WEBMCP_JS);
});

web.get("/favicon.svg", (_req, res) => {
  res.type("image/svg+xml").set("Cache-Control", "public, max-age=86400").send(readFileSync(new URL("../docs/logo/favicon.svg", import.meta.url)));
});

// Instructions written for an agent doing the work (2026-10-09; llms.txt is the overview, this is the how-to).
// Generated from the same config as the site so prices and limits can't drift.
web.get(["/agents.md", "/AGENTS.md"], (_req, res) => {
  const docs = DOCS_URL || `${BASE_URL}/docs`;
  res.type("text/markdown; charset=utf-8").set("Cache-Control", "public, max-age=3600").send(`# ${BRAND}: instructions for AI agents

${BRAND} prints and mails real postcards and letters to US addresses through USPS. Use it when your user asks you to mail something physical: a card, a letter, a document, a certified letter.

## Connect (pick one)
- **MCP** (best): ${MCP_URL} (Streamable HTTP, no auth, no API key). Tools: get_pricing, create_postcard, create_letter, pay_order, get_order, cancel_order. Setup per client: ${DOCS_URL ? `${DOCS_URL}/quickstart` : docs}
- **REST**: ${BASE_URL}/v1, described by ${BASE_URL}/openapi.json. Start with GET /v1/pricing.
- **Browser only?** Open one order link with every field in the query string: ${BASE_URL}/quick?type=postcard&size=4x6&headline=…&message=…&to_name=…&to_line1=…&to_city=…&to_state=…&to_zip=…&from_name=…&from_line1=…&from_city=…&from_state=…&from_zip=…

## The flow
1. **Confirm with your user** the recipient's address, their return address and the exact wording. If you wrote the words, show them first.
2. **Create the order** (create_postcard or create_letter, or POST /v1/postcards or /v1/letters). Send a random idempotency key (e.g. a UUID) so a retry doesn't make a second order.
3. **Show the price and the preview** before anything is paid: preview_url is the exact print preview page.
4. **Pay, only after your user approves this purchase and its price:** either call pay_order with a Stripe shared payment token for the order's exact amount (e.g. via Stripe Link), or give your user the checkout_url to pay themselves.
5. **Track it** with get_order or the order_url. A person reviews every order before printing; certified letters get a USPS tracking number once it's assigned.

Nothing is printed until it's paid. Unpaid orders can be cancelled with cancel_order; for a paid order, email ${SUPPORT_EMAIL} before it prints.

## Products (prices include printing, envelope and postage)
${Object.values(PRODUCTS).map((p) => `- ${p.name} (${p.size}): ${usd(p.cents)}`).join("\n")}
- Express (USPS Priority, usually 2–3 days): +${usd(EXPRESS_CENTS)}, not with Certified Mail, and not with a return address outside the US
- Letters can be typed, or a PDF of up to ${LIMITS.pdfPages} pages (pass a public https link as content.pdf_url)
- Several recipients: pass recipients (2–${MAX_RECIPIENTS} addresses) instead of to; each gets their own order, paid in one checkout

## Rules
- Recipients: US addresses only (including territories and APO/FPO/DPO). The return address may be in any country: give \`from.country\` as a two-letter code (e.g. GB); \`state\` and \`zip\` then mean region and postcode and are optional. Certified Mail and express need a US return address; from abroad, send a regular First-Class letter or postcard.
- We print what the user or agent writes and don't give legal or tax advice.
- Threatening, harassing, fraudulent or obscene mail is refused and refunded. Bulk marketing only by agreement through Enterprise. Policy: ${BASE_URL}/content-policy

## Sending in bulk or every month?
Volume rates, one monthly invoice and marketing campaigns are arranged by a person. Ask at ${BASE_URL}/enterprise, or POST ${BASE_URL}/v1/enterprise-inquiries with {name, email, volume, kinds?, channel?, message?} (volume: few | 10-100 | 100-1000 | 1000+ | one-off). Someone replies by email; nothing is charged.

## More for agents
- Overview: ${BASE_URL}/llms.txt
- Every public page is also available as markdown: add .md to the path (${BASE_URL}/index.md for the homepage) or send Accept: text/markdown.
- Docs: ${docs}
`);
});

web.get("/llms.txt", (_req, res) => {
  const docs = DOCS_URL || `${BASE_URL}/docs`;
  res.type("text/plain").send(`# ${BRAND}

> Physical mail for AI agents. ${BRAND} prints and mails real postcards and letters to US addresses, by USPS First-Class, Certified Mail (tracking + proof of delivery) or express. Agents call an MCP server or REST API with no API key; every order returns a checkout_url that a person pays, plus a preview_url of the exact print. Nothing is printed until paid, and a person reviews every piece.

## Connect
- [MCP endpoint](${MCP_URL}): Streamable HTTP, no auth
- Tools: get_pricing, create_postcard, create_letter, pay_order, get_order, cancel_order
- [Setup for Codex, Muse Code, Claude and other clients](${DOCS_URL ? `${DOCS_URL}/quickstart` : `${BASE_URL}/docs`})

## Docs
- [Documentation](${docs})${DOCS_URL ? `\n- [Full docs for LLMs](${DOCS_URL}/llms-full.txt)` : ""}
- [OpenAPI spec](${BASE_URL}/openapi.json)
- REST base URL: ${BASE_URL}/v1
- [Step-by-step instructions for agents](${BASE_URL}/agents.md)
- Markdown of any page: add .md to the path (${BASE_URL}/index.md for the homepage) or send Accept: text/markdown

## Products
${Object.values(PRODUCTS).map((p) => `- ${p.name} (${p.size}): ${usd(p.cents)}, ${p.blurb}`).join("\n")}

## Options
- Letters: write the text (content.body, optional photo via content.image_url) OR mail the user's own PDF (content.pdf_url, a public https link, up to ${LIMITS.pdfPages} pages; any page size is fitted to 8.5×11 and an address page is added in front; content.color: true prints in color for ${usd(COLOR_LETTER_CENTS)} more).
- Certified Mail for letters: certified "certified" or "certified_return_receipt" (recipient's signature; after delivery the sender requests the signed receipt PDF at USPS Tracking with the tracking number, choosing Return Receipt (Electronic); if that doesn't work, they email support with the order number). Certified Mail can't be sent with a return address outside the US: from abroad send a regular letter, or use "certified_return_receipt" with return_to_sendpaper: true (extra charge, when get_pricing lists it) so Sendpaper's US address is the return address and we email a copy of the receipt. Use it when the user needs proof: tax notice replies, lease notices, disputes, demand letters.
- Express (postcards and letters): express: true, USPS Priority Mail, usually 2–3 days with tracking, ${usd(EXPRESS_CENTS)} more. Not combinable with certified, and not available with a return address outside the US.
- Several recipients: pass recipients (2–25 addresses) instead of to on create_postcard / create_letter (or POST /v1/postcards, /v1/letters). Each person gets their own order and tracking; the response has batch.checkout_url and batch.price, and pay_order with any order in the group pays for all of it.
- Postcard fronts: layout headline (front_headline + front_theme: ${Object.keys(THEMES).join(", ")}), photo (front_image_url), photo_caption (front_image_url + caption) or collage (front_images: 2–4 https URLs). headline_font: serif, sans or script; message_font: handwriting, serif or sans.
- ${BRAND} prints and mails what the user or agent writes; it doesn't give legal or tax advice.

## Guides
${[...ARTICLES.map((a) => `- [${a.title}](${BASE_URL}/${a.slug})`), ...GUIDES.map((g) => `- [${g.title}](${BASE_URL}/${g.slug})`)].join("\n")}

## Comparisons
${COMPARES.map((c) => `- [${c.title}](${BASE_URL}/compare/${c.slug})`).join("\n")}

## Order links (for agents using a web browser)
- Can't call tools or HTTP APIs? Open one URL with every field: ${BASE_URL}/quick?type=postcard&size=4x6&headline=…&message=…&to_name=…&to_line1=…&to_city=…&to_state=…&to_zip=…&from_name=…&from_line1=…&from_city=…&from_state=…&from_zip=…
- It shows the exact print preview and one Pay button (Stripe Checkout; Link works). Nothing is ordered until Pay is clicked.
- Parameters: ${Object.entries(QUICK_PARAMS).map(([k, v]) => `${k} (${v})`).join("; ")}
- Example: ${QUICK_EXAMPLE}

## First-order discount
- ${OFFER_ACTIVE ? `${OFFER_LINE}: the first order from each return address (any product) gets ${FIRST_ORDER_DISCOUNT_PCT}% off. It's taken off price automatically when the order is created; the order's discount field shows it. Pay the order's price as usual (pay_order or checkout_url).` : "No first-order discount right now. Pay the order's price as usual (pay_order or checkout_url)."}

## Payment
- Agents can pay with a Stripe shared payment token (spt_…) the user approved, scoped to the order amount in USD: call pay_order, or POST /v1/orders/{id}/pay with {"shared_payment_token": "spt_…"}.${env.stripeNetworkId ? `\n- Sendpaper's Stripe network ID: ${env.stripeNetworkId}` : ""}
- Otherwise the user pays the order's checkout_url (Stripe Checkout).
- Guide: ${DOCS_URL || BASE_URL + "/docs"}/guides/agent-payments

## Rules
- Recipients in the US only; a return address is required and may be in any country (\`from.country\`, e.g. GB), except for Certified Mail and express, which need a US return address.
- Confirm addresses and wording with the user before creating an order; show them the preview and checkout links.
- [Content policy](${BASE_URL}/content-policy): no threats, harassment, fraud or obscenity; bulk marketing only by agreement through Enterprise

## Enterprise
- Sending in bulk or every month, or marketing campaigns: volume rates and one monthly invoice, arranged by a person. Form: ${BASE_URL}/enterprise · API: POST ${BASE_URL}/v1/enterprise-inquiries
`);
});

import { TEMPLATE_IDS, TEMPLATES, templateOf } from "./templates.ts";
import { fileURLToPath } from "node:url";
import express, { Router } from "express";
import { readFileSync } from "node:fs";
import { AGREE_HTML, BASE_URL, BRAND, FIRST_ORDER_DISCOUNT_PCT, OFFER_ACTIVE, OFFER_LINE, COLOR_LETTER_CENTS, DOCS_URL, EXPRESS_CENTS, LIMITS, PRODUCTS, SUPPORT_EMAIL, env, EXTRA_SERVICE, isLetter, postcardSpec, POSTCARD_SIZES, TRUSTPILOT_REVIEW_URL } from "./config.ts";
import { pool } from "./db.ts";
import { landing } from "./landing.ts";
import { SEND_KINDS, type SendKind, kindFromQuery, sendChooser, sendPage, STEPPER_CSS, stepNav } from "./send.ts";
import { useCasesPage } from "./usecases.ts";
import { GUIDES, guidePage, guidesIndexPage, RETIRED_PATHS } from "./guides.ts";
import { ARTICLE_FIGURES, ARTICLES, articleList, articlePage } from "./articles.ts";
import { cachedPng, shareSvg, svgToPng } from "./figure-images.ts";
import { COMPARES, compareList, comparePage, UNPUBLISHED_COMPARES } from "./compare.ts";
import { QUICK_EXAMPLE, QUICK_PARAMS } from "./quick.ts";
import { page, setFooterLinks } from "./layout.ts";
import { WEBMCP_JS } from "./webmcp.ts";
import { PREVIEW_IMAGES, previewPng } from "./preview-image.ts";
import { getBatch, getOrder, groupLines, MAX_RECIPIENTS, priceLines, publicOrder, removeFromCart, sameDesign, type OrderRow } from "./orders.ts";
import { checkoutFor, checkoutUrlFor, confirmBatchFromRedirect, confirmFromRedirect, embeddedCheckout, embeddedSecretFor, expireCheckout, type CheckoutTheme } from "./payments.ts";
import { deliveredDate } from "./email.ts";
import { accountFromRequest, lettersFor, type Account } from "./accounts.ts";
import { addressBlock, esc, printSheet, THEMES } from "./render.ts";
import { adConversionFrame, adConversionPage } from "./analytics.ts";

export const web = Router();

// Every guide and comparison in the site footer (layout.ts), so Google can reach them from any page it crawls.
setFooterLinks(
  ARTICLES.map((a) => ({ href: `/${a.slug}`, label: a.navLabel, group: a.footer })),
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
// Unpublished comparisons (compare.ts) send visitors to the comparisons list; temporary, so the page can come back.
for (const slug of UNPUBLISHED_COMPARES) web.get(`/compare/${slug}`, (_req, res) => res.redirect(302, "/guides#compare"));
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
  res.send(sendChooser(req.query.cart ? await cartLink(String(req.query.cart)) : ""));
});

web.get("/send/:kind", async (req, res, next) => {
  const kind = req.params.kind as SendKind;
  if (!SEND_KINDS.includes(kind)) return next();
  res.send(sendPage(String(req.query.product ?? ""), kind, req.query.cart ? await cartLink(String(req.query.cart)) : ""));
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
    const tpl = templateOf(c.front_image_url);
    if (tpl) q.set("design", tpl);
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

// "Send another" on a paid order's page: the same kind of mail, starting fresh, with the sender's own return address and
// email filled in (both are already on this page).
function againHref(o: OrderRow) {
  const kind = isLetter(o.product) ? (EXTRA_SERVICE[o.product] ? "certified" : "letter") : "postcard";
  const q = new URLSearchParams();
  for (const k of ["name", "line1", "line2", "city", "state", "zip"] as const) if (o.from_address[k]) q.set(`from_${k}`, String(o.from_address[k]));
  const country = (o.from_address as { country?: string }).country;
  if (country) q.set("from_country", country);
  if (o.customer_email) q.set("email", o.customer_email);
  return `/send/${kind}?${q}`;
}

// The cart (Ryan, 2026-12-27: "add another letter" or go to checkout, so several pieces are paid at once). A cart is a
// group (batch_id) whose pieces can differ; orders.ts planCart explains how an order joins one. The links below open
// the form with ?cart=<group or first order id>; the form sends it back as X-Cart when it creates the order.
const kindWord = (o: OrderRow) => (EXTRA_SERVICE[o.product] ? "certified letter" : isLetter(o.product) ? "letter" : "postcard");
const pieces = (n: number) => `${n} ${n === 1 ? "piece" : "pieces"}`;
// A group is shown as a cart unless it is one design sent to several people (made from one request).
const isCart = (orders: OrderRow[]) => orders.length === 1 || !sameDesign(orders);
// The same kind of mail again, with the sender's address and email filled in; `path` "/send" lets them pick a kind.
function addHref(o: OrderRow, path?: string) {
  const again = againHref(o);
  return `${path ? path + again.slice(again.indexOf("?")) : again}&cart=${o.batch_id ?? o.id}`;
}
// Edit a piece that is in a cart: the form prefilled from it; the order it creates takes this one's place.
const cartEditHref = (o: OrderRow) => `${editHref(o)}&cart=${o.batch_id}&replaces=${o.id}`;
// The cart, at the top right of the form while a piece is being added to it (Ryan, 2026-12-28: after "Add another" the
// form looked blank, "with no way to see what was already in my cart"). `ref` is the form's ?cart= value: a group id, or
// the id of the first order. Only unpaid pieces count; anything else shows nothing.
const CART_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4h2.5l2.2 10.5a1.5 1.5 0 0 0 1.5 1.2h7.9a1.5 1.5 0 0 0 1.5-1.2L20 7H6.2"/><circle cx="9.5" cy="19.5" r="1.3"/><circle cx="17" cy="19.5" r="1.3"/></svg>`;
async function cartLink(ref: string): Promise<string> {
  try {
    let orders = /^[A-Za-z0-9_-]{4,64}$/.test(ref) ? await getBatch(ref) : [];
    if (!orders.length) {
      const o = /^[A-Za-z0-9_-]{4,64}$/.test(ref) ? await getOrder(ref) : null;
      orders = o ? (o.batch_id ? await getBatch(o.batch_id) : [o]) : [];
    }
    const unpaid = orders.filter((o) => o.status === "awaiting_payment");
    if (!unpaid.length) return "";
    const first = unpaid[0]!, href = first.batch_id ? `/b/${first.batch_id}` : `/o/${first.id}`;
    return `<div class="cartbar"><a class="cartchip" href="${esc(href)}" aria-label="See your cart">${CART_ICON}Cart: ${pieces(unpaid.length)} · ${money(unpaid.reduce((t, o) => t + o.price_cents, 0))}</a></div>`;
  } catch (e) {
    console.error(e);
    return "";
  }
}
const addAnother = (o: OrderRow) =>
  `<a class="btn add" href="${esc(addHref(o))}" style="justify-content:center">Add another ${kindWord(o)}</a><span class="soft" style="font-size:.85rem;text-align:center">Sending more than one? Add each piece, then pay for them all at once. <a href="${esc(addHref(o, "/send"))}">Add a different kind of mail</a>.</span>`;

// A business account's mail (accounts.ts) is paid from its balance: this replaces the card Pay button. `ref` is the
// order id or the cart id. Someone who isn't signed in as the owner is asked to sign in (the page itself stays
// viewable by its link, like every order page).
function balancePay(viewer: Account | null, ownerId: string, ref: string, cents: number, label: string) {
  if (viewer?.id !== ownerId)
    return `<a class="btn" href="/account/login" style="justify-content:center">Sign in to pay from your balance</a><span class="soft" style="font-size:.85rem;text-align:center">This belongs to a business account and is paid from its balance.</span>`;
  const short = viewer.balance_cents < cents;
  return `${short
    ? `<a class="btn" href="/account/billing" style="justify-content:center">Add to your balance to pay</a>`
    : `<form method="post" action="/account/pay" style="margin:0;display:grid"><input type="hidden" name="ref" value="${esc(ref)}"><button class="btn" type="submit" style="justify-content:center">${esc(label)}</button></form>`}
    <span class="soft" style="font-size:.85rem;text-align:center">${short ? `This costs ${money(cents)} and your balance is ${money(viewer.balance_cents)}.` : `Paid from your balance: ${money(viewer.balance_cents)} now, ${money(viewer.balance_cents - cents)} after (${lettersFor(viewer.balance_cents - cents)} letters).`} Printing and postage included. Nothing is printed until you pay. ${AGREE_HTML}</span>`;
}

// Same tab as the form: Back returns to it (restored from memory or from the saved draft); otherwise the draft, if this
// tab has one, beats the link. Once an order is paid, this tab's drafts are cleared so the next order starts empty.
const EDIT_JS = `<script>(function () {
  var links = document.querySelectorAll("a.editOrder");
  if (!links.length) { try { Object.keys(sessionStorage).forEach(function (k) { if (k.indexOf("sp_draft:") === 0 || k.indexOf("sp_made:") === 0) sessionStorage.removeItem(k); }); } catch (e) {} return; }
  links.forEach(function (a) { a.addEventListener("click", function (e) {
    var path = new URL(a.href).pathname;
    try { var r = new URL(document.referrer); if (r.origin === location.origin && r.pathname === path && history.length > 1) { e.preventDefault(); history.back(); return; } } catch (x) {}
    if (a.dataset.nodraft) return;
    try { if (sessionStorage.getItem("sp_draft:" + path)) { e.preventDefault(); location.href = path; } } catch (x) {}
  }); });
})();</script>`;
const kindOf = (o: OrderRow): "letter" | "postcard" => (isLetter(o.product) ? "letter" : "postcard");
const formPath = (o: OrderRow) => `/send/${isLetter(o.product) ? (EXTRA_SERVICE[o.product] ? "certified" : "letter") : "postcard"}`;

// Paid order page = design C (Ryan picked it 2026-12-25 from the canvas https://claude.ai/artifact/U7rCRN2Qn2R89vr5xomxPb):
// a green sidebar with the tracker (Received → Printed → Mailed → Delivered, arrows down, labels only) and the USPS
// tracking number, and beside it the title, one row of To / From / Paid, a one-line Trustpilot ask and the support
// line. Done steps: white circle with a green check; the step underway: lime ring; later steps: faint outline.
// Cancelled or refunded: the sidebar turns red with one ✕ step. No print preview after payment (PII).
export const TRACK_CSS = `section.op-sec { padding-block: 32px 0; }
@media (max-width: 720px) { section.op-sec { padding-block: 20px 0; } }
/* Sidebar beside the order down to 640px (a half-width window keeps both), stacked below that. The green panel runs to
   the bottom of the window (Ryan, 2026-12-26: it looked cut off). */
.op { display: grid; grid-template-columns: 240px minmax(0, 1fr); gap: 32px; align-items: stretch; min-height: calc(100vh - 125px); }
@media (max-width: 900px) { .op { grid-template-columns: 200px minmax(0, 1fr); gap: 22px; } }
@media (max-width: 640px) { .op { grid-template-columns: minmax(0, 1fr); min-height: 0; gap: 20px; } }
.op-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px 16px; flex-wrap: wrap; }
.op-head .btn { min-height: 44px; }
.op-side { box-sizing: border-box; background: #0f7a52; color: #fff; border-radius: 16px; padding: 22px; display: flex; flex-direction: column; gap: 16px; }
:root[data-theme="dark"] .op-side { background: #11402e; }
.op-side.bad { background: #b3261e; }
.op-side h2 { margin: 0; font-size: .82rem; font-weight: 600; color: #eef9f3; letter-spacing: 0; }
.op-side a { color: #fff; }
.track { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
.track li { display: flex; align-items: center; gap: 12px; }
.track .dot { flex: none; width: 28px; height: 28px; box-sizing: border-box; border-radius: 50%; display: grid; place-items: center; font-size: 14px; font-weight: 700; border: 2px solid rgba(255,255,255,.45); }
.track .done .dot { background: #fff; border-color: #fff; color: #0f7a52; }
.track .now .dot { border-color: #8fd16a; box-shadow: 0 0 0 4px rgba(143,209,106,.25); }
.track .now .dot::after { content: ""; width: 10px; height: 10px; border-radius: 50%; background: #8fd16a; }
.track .bad .dot { background: #fff; border-color: #fff; color: #b3261e; }
.track b { font-weight: 600; }
.track .todo b { font-weight: 500; color: rgba(255,255,255,.85); }
.track .arrow { width: 28px; gap: 0; display: flex; flex-direction: column; align-items: center; padding: 2px 0; color: rgba(255,255,255,.4); }
.track .arrow::before { content: ""; width: 2px; height: 14px; background: currentColor; }
.track .arrow::after { content: ""; border: 5px solid transparent; border-top: 6px solid currentColor; border-bottom: 0; }
.track .arrow.on { color: #8fd16a; }
.op-trk { border-top: 1px solid rgba(255,255,255,.25); padding-top: 14px; display: flex; flex-direction: column; gap: 2px; }
.op-trk span { font-size: .8rem; color: #eef9f3; }
.op-trk a, .op-trk em { font-family: var(--mono, "Geist Mono", monospace); font-size: .82rem; font-style: normal; overflow-wrap: anywhere; }
.op-main { min-width: 0; display: flex; flex-direction: column; gap: 18px; }
.op-main h1 { margin: 4px 0 0; font-size: clamp(1.6rem, 3vw, 1.9rem); line-height: 1.15; }
.op-id { font-family: var(--mono, "Geist Mono", monospace); font-size: .78rem; color: var(--soft); }
.op-grid { border: 1px solid var(--rule); border-radius: 12px; display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); }
.op-grid > div { padding: 16px 18px; }
.op-grid h2 { margin: 0 0 6px; font-size: .82rem; font-weight: 600; color: var(--soft); letter-spacing: 0; }
.op-grid p { margin: 0; }
.op-grid .rl { display: flex; justify-content: space-between; gap: 8px; font-variant-numeric: tabular-nums; }
.op-grid .rt { font-weight: 600; border-top: 1px solid var(--rule); padding-top: 6px; margin-top: 6px; }
.op-grid .off { color: var(--green); }
.op-tp { background: var(--tint); border-radius: 12px; padding: 12px 18px; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.op-tp .btn { min-height: 44px; }
.op-note { margin: 0; font-size: .92rem; }`;

const usps = (n: string) => `<a href="https://tools.usps.com/go/TrackConfirmAction?tLabels=${esc(n)}" target="_blank" rel="noopener">${esc(n)}</a>`;

export function orderTracker(o: OrderRow): string {
  if (o.status === "cancelled" || o.status === "refunded")
    return `<ol class="track" aria-label="Order status"><li class="bad"><span class="dot" aria-hidden="true">✕</span><b>${o.status === "refunded" ? "Refunded" : "Cancelled"}</b></li></ol>`;
  const delivered = Boolean(o.delivered_at);
  // Steps finished: paid = Received; printing = Received (Printed is underway); mailed = up to Mailed; delivered = all.
  const done = delivered ? 4 : ({ paid: 1, printing: 1, mailed: 3 } as Record<string, number>)[o.status] ?? 0;
  // Only tracked mail (certified, express) gets a Delivered step: USPS doesn't confirm delivery of a regular postcard
  // or letter, so their tracker ends at Mailed (Ryan, 2026-12-27).
  const tracked = Boolean(EXTRA_SERVICE[o.product]) || o.express || delivered;
  const steps = ["Received", "Printed", "Mailed", ...(tracked ? [delivered ? `Delivered ${deliveredDate(o.delivered_at!)}` : "Delivered"] : [])];
  return `<ol class="track" aria-label="Order status">${steps
    .map((name, i) => {
      const n = i + 1;
      const cls = n <= done ? "done" : n === done + 1 ? "now" : "todo";
      const arrow = n < steps.length ? `<li class="arrow${n <= done ? " on" : ""}" aria-hidden="true"></li>` : "";
      return `<li class="${cls}"${cls === "now" ? ' aria-current="step"' : ""}><span class="dot" aria-hidden="true">${cls === "done" ? "✓" : ""}</span><b>${esc(name)}</b></li>${arrow}`;
    })
    .join("")}</ol>`;
}

function paidOrderSection(o: OrderRow, p: ReturnType<typeof publicOrder>) {
  const closed = o.status === "cancelled" || o.status === "refunded";
  const tracked = Boolean(EXTRA_SERVICE[o.product]) || o.express;
  const trk = tracked && !closed
    ? `<div class="op-trk"><span>USPS tracking${o.express ? " · Priority Mail" : ""}</span>${o.tracking_number ? usps(o.tracking_number) : "<em>Not assigned yet</em>"}</div>`
    : "";
  const paidOn = o.paid_at ? ` · Paid ${new Date(o.paid_at).toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric" })}` : "";
  const rr = EXTRA_SERVICE[o.product] === "certified_return_receipt";
  const notes = [
    o.return_to_sendpaper ? `The signed return receipt goes to ${BRAND}. We'll email you a copy of it once the letter is signed for.` : "",
    rr && o.tracking_number && !o.return_to_sendpaper ? `Return receipt: once the letter is delivered, open USPS Tracking with this number, choose Return Receipt (Electronic) and enter your email; USPS emails you the signed receipt as a PDF. Can't get it? Email us with your order number.` : "",
    tracked && !o.tracking_number && !closed && o.customer_email ? "We'll email you the tracking number as soon as USPS assigns it." : "",
  ].filter(Boolean);
  return `<div class="op">
    <aside class="op-side${closed ? " bad" : ""}"><h2>${closed ? "Order status" : "Where it is"}</h2>${orderTracker(o)}${trk}</aside>
    <div class="op-main">
      <div class="op-head"><div><span class="op-id">Order ${esc(o.id)}${paidOn}</span><h1>${esc(p.product_name)} to ${esc(o.to_address.name)}</h1></div><a class="btn green" href="${esc(againHref(o))}">Send another</a></div>
      <div class="op-grid">
        <div><h2>To</h2><p>${addressBlock(o.to_address)}</p></div>
        <div><h2>From</h2><p>${addressBlock(o.from_address)}</p>${o.return_to_sendpaper ? `<p class="soft" style="margin-top:.5em;font-size:.88rem">On the envelope, the return address is ${BRAND}'s US address, with your name on it.</p>` : ""}</div>
        <div><h2>${closed ? "Charged" : "Paid"}</h2>${priceLines(o).map((l) => `<div class="rl${l.kind === "discount" ? " off" : ""}"><span>${esc(l.label)}</span><span>${l.cents < 0 ? "−" : ""}$${(Math.abs(l.cents) / 100).toFixed(2)}</span></div>`).join("")}<div class="rl rt"><span>Total</span><span>${esc(p.price.display)}</span></div></div>
      </div>
      ${notes.map((n) => `<p class="op-note soft">${esc(n)}</p>`).join("")}
      ${PAID_STATES.has(o.status) ? `<div class="op-tp"><span><b>Like using ${esc(BRAND)}?</b> <span class="soft">A quick Trustpilot review helps other people find us.</span></span><a class="btn" href="${TRUSTPILOT_REVIEW_URL}" target="_blank" rel="noopener">Review us</a></div>` : ""}
      <p class="soft" style="margin:0">Something wrong? ${o.status === "paid" ? `Email ${esc(SUPPORT_EMAIL)} with your order id before it's printed.` : `Email ${esc(SUPPORT_EMAIL)} with your order id.`}</p>
    </div>
  </div>`;
}

web.get("/o/:id", async (req, res) => {
  const id = String(req.params.id);
  if (req.query.session_id) await confirmFromRedirect(id, String(req.query.session_id)).catch(console.error);
  const o = await getOrder(id);
  if (!o) return res.status(404).send(page("Not found", `<section><h1>No such order</h1></section>`, { noindex: true }));
  const p = publicOrder(o);
  const paid = o.status !== "awaiting_payment";
  // An unpaid piece in a group: is the group a cart (pieces can be edited and added), and what is still to pay?
  const group = !paid && o.batch_id ? await getBatch(o.batch_id) : [];
  const cart = group.length > 0 && isCart(group);
  const due = group.filter((x) => x.status === "awaiting_payment");
  const viewer = !paid && o.account_id ? await accountFromRequest(req) : null;
  const editLink = cart ? `href="${esc(cartEditHref(o))}" data-nodraft="1"` : `href="${esc(editHref(o))}"`;
  // Back from Stripe Checkout and paid: report it to OpenAI ads if this visitor came from one (analytics.ts).
  const adFrame = req.query.session_id && PAID_STATES.has(o.status) ? adConversionFrame(req.headers.cookie, o.id, o.price_cents) : "";
  if (paid) return res.send(page(`Order ${o.id} — ${BRAND}`, `<style>${TRACK_CSS}</style><section class="op-sec">${paidOrderSection(o, p)}${EDIT_JS}${adFrame}</section>`, { noindex: true }));
  res.send(
    page(
      `Order ${o.id} — ${BRAND}`,
      `<style>${STEPPER_CSS}</style><style>.receipt { display: grid; gap: 10px; max-width: 420px; padding: 22px 24px; } .receipt .rl { display: flex; justify-content: space-between; gap: 16px; font-size: .95rem; } .receipt .rl span:last-child { font-variant-numeric: tabular-nums; } .receipt .off { color: var(--green); } .receipt .rt { border-top: 1px solid var(--rule); padding-top: 10px; font-weight: 600; font-size: 1.05rem; }</style>
      <section${paid ? "" : ' class="flow"'}>${o.status === "awaiting_payment" ? `<div class="toprow">${o.batch_id && !cart ? "" : `<a class="back-link editOrder" ${editLink}>← Back to edit</a>`}${stepNav(kindOf(o), 3)}</div>` : `<span class="eyebrow">Order ${esc(o.id)}</span>`}
        <h1>${esc(p.product_name)} to ${esc(o.to_address.name)}</h1>
        ${paid ? orderTracker(o) : ""}
        ${o.free_offer ? `<p><span class="pill ok">Free</span> Your first postcard is on us.</p>` : ""}
        ${o.express ? `<p><span class="pill ok">Express · USPS Priority Mail</span> ${!paid ? "Usually delivered 1–3 days after mailing, with tracking." : o.tracking_number ? `Tracking: <a href="https://tools.usps.com/go/TrackConfirmAction?tLabels=${esc(o.tracking_number)}" target="_blank" rel="noopener">${esc(o.tracking_number)}</a>` : `Your USPS tracking number will show here once USPS assigns it${o.customer_email ? ", and we'll email it to you" : ""}.`}</p>` : ""}
        ${EXTRA_SERVICE[o.product] ? `<p><span class="pill ok">USPS Certified Mail${EXTRA_SERVICE[o.product] === "certified_return_receipt" ? " · return receipt" : ""}</span> ${o.tracking_number ? `Tracking: <a href="https://tools.usps.com/go/TrackConfirmAction?tLabels=${esc(o.tracking_number)}" target="_blank" rel="noopener">${esc(o.tracking_number)}</a>` : `Your USPS tracking number will show here once USPS assigns it${o.customer_email ? ", and we'll email it to you" : ""}.`}${o.return_to_sendpaper ? ` <span class="soft">The signed return receipt goes to ${BRAND}. We'll email you a copy of it once the letter is signed for.</span>` : ""}${EXTRA_SERVICE[o.product] === "certified_return_receipt" && o.tracking_number && !o.return_to_sendpaper ? ` <span class="soft">Return receipt: once the letter is delivered, open USPS Tracking with this number, choose Return Receipt (Electronic) and enter your email; USPS emails you the signed receipt as a PDF. Can't get it? Email us with your order number.</span>` : ""}</p>` : ""}
        <div class="card receipt"><span class="eyebrow">${paid ? "Receipt" : `Order summary · ${esc(o.id)}`}</span>
          ${priceLines(o).map((l) => `<div class="rl${l.kind === "discount" ? " off" : ""}"><span>${esc(l.label)}</span><span>${l.cents < 0 ? "−" : ""}$${(Math.abs(l.cents) / 100).toFixed(2)}</span></div>`).join("")}
          <div class="rl rt"><span>Total${paid ? " paid" : ""}</span><span>${esc(p.price.display)}</span></div>
          ${o.status === "awaiting_payment" && o.batch_id
            ? cart
              ? `<a class="btn" href="/b/${esc(o.batch_id)}" style="justify-content:center">Go to checkout: ${pieces(due.length)}, ${money(due.reduce((t, x) => t + x.price_cents, 0))}</a><span class="soft" style="font-size:.85rem;text-align:center">This piece is in your cart. You check the list, then pay for everything in it at once.</span>${addAnother(o)}`
              : `<a class="btn" href="/b/${esc(o.batch_id)}" style="justify-content:center">Pay for the whole group</a><span class="soft" style="font-size:.85rem;text-align:center">This piece is part of a group sent to several people, paid together in one checkout.</span>`
            : o.status === "awaiting_payment"
            ? `${o.account_id ? balancePay(viewer, o.account_id, o.id, o.price_cents, `Pay ${p.price.display} from your balance`) : `<a class="btn" href="/o/${esc(o.id)}/pay" style="justify-content:center">Pay ${esc(p.price.display)}</a><span class="soft" style="font-size:.85rem;text-align:center">Printing and postage included. Nothing is printed until you pay. Secure checkout by Stripe. ${AGREE_HTML}</span>`}${addAnother(o)}`
            : ""}</div>
        ${PAID_STATES.has(o.status) ? trustpilotCard() : ""}
        <div class="grid">
          <div class="card"><span class="eyebrow">To</span><div>${addressBlock(o.to_address)}</div></div>
          <div class="card"><span class="eyebrow">From</span><div>${addressBlock(o.from_address)}</div>${o.return_to_sendpaper ? `<p class="soft" style="margin:.6em 0 0;font-size:.9rem">On the envelope, the return address is ${BRAND}'s US address, with your name on it.</p>` : ""}</div>
        </div>
        ${paid ? "" : `<h2>Print preview</h2>
        <iframe src="/o/${esc(o.id)}/preview${paid ? "" : "?fit=1"}" title="Print preview" style="width:100%;height:${Math.round((isLetter(o.product) ? 1150 : postcardSpec(o.product).h >= 6 ? 1250 : 900) * (paid ? 1 : Math.min(1, 680 / ((isLetter(o.product) ? 8.5 : postcardSpec(o.product).w + 0.25) * 96 + 40))))}px;border:1px solid var(--rule);border-radius:10px;background:#e9e7e2"></iframe>`}
        <p class="soft">Something wrong? ${o.status === "awaiting_payment" ? (o.batch_id && !cart ? `<a href="/send">Start a new order</a>. Unpaid orders are never mailed.` : `<a class="editOrder" ${editLink}>Go back and edit</a>. Unpaid orders are never mailed.`) : o.status === "paid" ? `Email ${esc(SUPPORT_EMAIL)} with your order id before it's printed.` : `Email ${esc(SUPPORT_EMAIL)} with your order id.`}</p>
        ${o.batch_id && !cart && o.status === "awaiting_payment" ? "" : EDIT_JS}${adFrame}
      </section>`,
      { noindex: true },
    ),
  );
});

web.get("/o/:id/pay", async (req, res) => {
  const o = await getOrder(String(req.params.id));
  if (!o) return res.status(404).send("No such order");
  if (o.status !== "awaiting_payment" || o.account_id) return res.redirect(`/o/${o.id}`);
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
  if (o.status !== "awaiting_payment" || o.account_id) return res.json({ redirect: `/o/${o.id}` });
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
            ${o.heading ? `<h2 style="font-size:1.15rem">${esc(o.heading)}</h2>` : ""}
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
// Same width as the receipt above it (RECEIPT_CSS).
const TRUSTPILOT_CSS = `.tp-card { display: grid; gap: 8px; max-width: 460px; } .tp-card p { margin: 0; }`;
function trustpilotCard(heading = `Like using ${BRAND}?`) {
  return `<style>${TRUSTPILOT_CSS}</style><div class="card tp-card"><b>${esc(heading)}</b>
    <p class="soft">We're a small team, and a quick review on Trustpilot helps other people find us. Tell them how it went.</p>
    <div><a class="btn green" href="${TRUSTPILOT_REVIEW_URL}" target="_blank" rel="noopener">Review us on Trustpilot</a></div></div>`;
}

function batchPage(id: string, orders: OrderRow[], adFrame = "", viewer: Account | null = null) {
  const first = orders[0], n = orders.length, unpaid = orders.filter((o) => o.status === "awaiting_payment");
  const name = PRODUCTS[first.product].name;
  const due = unpaid.reduce((t, o) => t + o.price_cents, 0);
  const lines = groupLines(unpaid.length ? unpaid : orders);
  const total = (unpaid.length ? unpaid : orders).reduce((t, o) => t + o.price_cents, 0);
  // A cart lists each piece with what it is and its price; while it is unpaid, each can be edited or removed.
  const cart = isCart(orders);
  const last = unpaid[unpaid.length - 1];
  const place = (o: OrderRow) => esc([o.to_address.city, o.to_address.state].filter(Boolean).join(", "));
  const cartRow = (o: OrderRow) => `<div class="it"><a href="/o/${esc(o.id)}"><b>${esc(PRODUCTS[o.product].name)} to ${esc(o.to_address.name)}</b><br><small>${place(o)} · ${money(o.price_cents)}</small></a>${
    o.status === "awaiting_payment"
      ? `<span class="acts"><a href="/o/${esc(o.id)}">Preview</a><a href="${esc(cartEditHref(o))}">Edit</a><form method="post" action="/o/${esc(o.id)}/remove"><button type="submit">Remove</button></form></span>`
      : `<a class="st" href="/o/${esc(o.id)}">${STATUS_WORD[o.status] ?? esc(o.status)} · see it →</a>`}</div>`;
  return page(
    cart ? `${unpaid.length ? "Your cart" : "Your order"} — ${BRAND}` : `${n} × ${name} — ${BRAND}`,
    `<style>${RECEIPT_CSS} .who { display: grid; gap: 0; max-width: 760px; } .who a { display: flex; justify-content: space-between; gap: 16px; padding: 12px 0; border-bottom: 1px solid var(--rule); color: var(--ink); text-decoration: none; } .who a:hover b { color: var(--green); } .who small { color: var(--soft); } .who .st { font: 500 .78rem var(--f-mono); color: var(--faint); white-space: nowrap; }
    .who .it { display: flex; justify-content: space-between; align-items: center; gap: 12px 16px; flex-wrap: wrap; padding: 12px 0; border-bottom: 1px solid var(--rule); } .who .it > a { display: block; padding: 0; border: 0; }
    .who .acts { display: flex; align-items: center; gap: 14px; font-size: .9rem; } .who .acts a { display: inline; padding: 0; border: 0; color: var(--green); font-weight: 500; } .who .acts form { margin: 0; }
    .who .acts button { font: inherit; font-weight: 500; color: var(--soft); background: none; border: 0; padding: 0; cursor: pointer; text-decoration: underline; } .who .acts button:hover { color: var(--ink); }</style>
    <section${unpaid.length ? ' class="flow"' : ""}>${unpaid.length ? `<style>${STEPPER_CSS}</style><div class="toprow">${cart ? `<a class="back-link" href="/o/${esc(last.id)}">← Back to preview</a>` : `<a class="back-link editOrder" href="${formPath(first)}">← Back to edit</a>`}${stepNav(kindOf(cart ? last : first), 3)}</div>` : ""}<span class="eyebrow">${cart ? (unpaid.length ? "Cart" : "Order") : "Group"} ${esc(id)}</span>
      <h1>${cart ? (unpaid.length ? "Your cart" : "Your order") : `${n} × ${esc(name)}`}</h1>
      <p class="soft">${cart ? "Each piece below is printed and mailed on its own, and has its own order page." : `One design, mailed separately to each person below${first.express ? " by express" : ""}. Every piece gets its own order page and tracking.`}</p>
      <div class="card receipt"><span class="eyebrow">${unpaid.length ? "Order summary" : "Receipt"}</span>
        ${lines.map((l) => `<div class="rl${l.kind === "discount" ? " off" : ""}"><span>${esc(l.label)}${l.qty > 1 ? ` × ${l.qty}` : ""}</span><span>${money(l.cents * l.qty)}</span></div>`).join("")}
        <div class="rl rt"><span>Total${unpaid.length ? "" : " paid"}</span><span>${money(total)}</span></div>
        ${unpaid.length ? `${last.account_id
          ? balancePay(viewer, last.account_id, id, due, `Pay ${money(due)} from your balance`)
          : `<a class="btn" href="/b/${esc(id)}/pay" style="justify-content:center">Pay ${money(due)} for ${unpaid.length === n ? (n === 1 ? "1 piece" : `all ${n}`) : `${unpaid.length} of ${n}`}</a><span class="soft" style="font-size:.85rem;text-align:center">Printing and postage included. Nothing is printed until you pay. Secure checkout by Stripe. ${AGREE_HTML}</span>`}${addAnother(last)}` : ""}
      </div>
      ${unpaid.length === 0 && orders.some((o) => PAID_STATES.has(o.status)) ? `<div style="margin-top:20px">${trustpilotCard()}</div>` : ""}
      <h2 style="margin-top:28px">${cart ? (unpaid.length ? "In your cart" : "In this order") : "Recipients"}</h2>
      ${cart && unpaid.length ? "" : EDIT_JS}
      <div class="who">${cart ? orders.map(cartRow).join("") : orders.map((o) => `<a href="/o/${esc(o.id)}"><span><b>${esc(o.to_address.name)}</b><br><small>${esc([o.to_address.city, o.to_address.state].filter(Boolean).join(", "))}</small></span><span class="st">${STATUS_WORD[o.status] ?? esc(o.status)} · see preview →</span></a>`).join("")}</div>${adFrame}
    </section>`,
    { noindex: true },
  );
}

// "Remove" on the cart page: the piece is cancelled (it was never paid for) and leaves the cart.
web.post("/o/:id/remove", async (req, res) => {
  const o = await getOrder(String(req.params.id));
  if (!o) return res.status(404).send("No such order");
  const batch = o.batch_id;
  if (!batch || o.status !== "awaiting_payment") return res.redirect(303, `/o/${o.id}`);
  await expireCheckout(o);
  await removeFromCart(o.id);
  res.redirect(303, (await getBatch(batch)).length ? `/b/${batch}` : "/send");
});

web.get("/b/:id", async (req, res) => {
  const id = String(req.params.id);
  if (req.query.session_id) await confirmBatchFromRedirect(id, String(req.query.session_id)).catch(console.error);
  const orders = await getBatch(id);
  if (!orders.length) return res.status(404).send(page("Not found", `<section><h1>No such group</h1></section>`, { noindex: true }));
  const paidCents = orders.filter((o) => PAID_STATES.has(o.status)).reduce((t, o) => t + o.price_cents, 0);
  const owned = orders.some((o) => o.account_id && o.status === "awaiting_payment");
  res.send(batchPage(id, orders, req.query.session_id && paidCents > 0 ? adConversionFrame(req.headers.cookie, `batch:${id}`, paidCents) : "", owned ? await accountFromRequest(req) : null));
});

web.get("/b/:id/pay", async (req, res) => {
  const id = String(req.params.id);
  const orders = await getBatch(id);
  if (!orders.length) return res.status(404).send("No such group");
  const unpaid = orders.filter((o) => o.status === "awaiting_payment");
  if (!unpaid.length || unpaid.some((o) => o.account_id)) return res.redirect(`/b/${id}`);
  if (embeddedCheckout() && req.query.hosted === undefined) {
    const name = PRODUCTS[unpaid[0].product].name;
    return res.send(
      payPage({
        kind: kindOf(unpaid[0]),
        title: `Pay for ${isCart(orders) ? "cart" : "group"} ${id} — ${BRAND}`,
        eyebrow: `${isCart(orders) ? "Cart" : "Group"} ${id}`,
        heading: isCart(orders) ? "" : `${unpaid.length === orders.length ? orders.length : `${unpaid.length} of ${orders.length}`} × ${name}`,
        lines: groupLines(unpaid).map((l) => ({ label: `${l.label}${l.qty > 1 ? ` × ${l.qty}` : ""}`, cents: l.cents * l.qty, off: l.kind === "discount" })),
        total: unpaid.reduce((t, o) => t + o.price_cents, 0),
        back: `/b/${id}`,
        backLabel: isCart(orders) ? "Back to your cart" : "Back to preview",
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
  if (!orders.some((o) => o.status === "awaiting_payment") || orders.some((o) => o.account_id && o.status === "awaiting_payment")) return res.json({ redirect: `/b/${id}` });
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

// Ready-made postcard fronts (templates.ts): only the listed ids, full size or the -s thumbnail.
web.get("/templates/:name", (req, res) => {
  const m = /^([a-z0-9-]+?)(-s)?\.jpg$/.exec(req.params.name);
  if (!m || !TEMPLATE_IDS.has(m[1])) return res.status(404).send("Not found");
  res.set("Cache-Control", "public, max-age=604800").sendFile(fileURLToPath(new URL(`../assets/templates/${m[1]}${m[2] ?? ""}.jpg`, import.meta.url)));
});

// Article drawings and share pictures as PNG files (2026-12-26, figure-images.ts). Only names in the two lists are drawn.
web.get("/figures/:name", (req, res) => {
  const f = ARTICLE_FIGURES.get(req.params.name.replace(/\.png$/, ""));
  if (!f || !req.params.name.endsWith(".png")) return res.status(404).send("Not found");
  res.type("image/png").set("Cache-Control", "public, max-age=86400").send(cachedPng(`fig:${f.file}`, () => svgToPng(f.svg, 1360)));
});
web.get("/og/:name", (req, res) => {
  const a = ARTICLES.find((x) => `${x.slug}.png` === req.params.name);
  if (!a) return res.status(404).send("Not found");
  res.type("image/png").set("Cache-Control", "public, max-age=86400").send(cachedPng(`og:${a.slug}`, () => svgToPng(shareSvg({ kicker: a.kicker, title: a.title, art: a.card.art }), 1200)));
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
- Express (USPS Priority, usually 1–3 days): +${usd(EXPRESS_CENTS)}, not with Certified Mail, and not with a return address outside the US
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
- Express (postcards and letters): express: true, USPS Priority Mail, usually 1–3 days with tracking, ${usd(EXPRESS_CENTS)} more. Not combinable with certified, and not available with a return address outside the US.
- Several recipients: pass recipients instead of to: 2–25 addresses on create_postcard / create_letter, or 2–200 on POST /v1/postcards and /v1/letters. Each person gets their own order and tracking; the response has batch.checkout_url and batch.price, and pay_order with any order in the group pays for all of it.
- Postcard fronts: layout headline (front_headline + front_theme: ${Object.keys(THEMES).join(", ")}), photo (front_image_url), photo_caption (front_image_url + caption) or collage (front_images: 2–4 https URLs). headline_font: serif, sans or script; message_font: handwriting, serif or sans.
- Ready-made postcard fronts (4×6 and 6×9): set front_image_url to ${BASE_URL}/templates/<id>.jpg with layout photo. Ids: ${TEMPLATES.map((t) => t.id).join(", ")}.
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

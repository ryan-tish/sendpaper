import { timingSafeEqual } from "node:crypto";
import express, { Router, type NextFunction, type Request, type Response } from "express";
import { COUNTRIES, EXTRA_SERVICE, PRODUCTS, RETURN_SERVICE_CENTS, env, envelopeFrom } from "./config.ts";
import { pool } from "./db.ts";
import { listSubscribers, subscriberCounts, subscribersCsv } from "./subscribers.ts";
import { page } from "./layout.ts";
import { refundToBalance } from "./account-billing.ts";
import { AddressSchema, getBatch, getOrder, listOrders, SenderAddressSchema, resetCancelledPrint, sameDesign, setAddresses, setService, setStatus, setTest, STATUSES, type OrderRow, type SenderAddress, type Status } from "./orders.ts";
import { stripe } from "./payments.ts";
import { postgridMode, printProofUrl, sendToPrint, syncPrint } from "./fulfill.ts";
import { AddressCheckError, assertDeliverable, describeField, explainPrintRefusal } from "./addresscheck.ts";
import { checkoutStatus, failuresBefore } from "./telemetry.ts";
import { addressBlock, esc, printSheet } from "./render.ts";
import { resetStats, statsPage, STATS_WINDOWS } from "./stats.ts";
import { contentView, gridFromSnapshot, loadSnapshot, saveSnapshot, type WeekGrid } from "./searchconsole.ts";
import { ARTICLE_PATHS } from "./articles.ts";
import { COMPARE_PATHS } from "./compare.ts";
import { deliveredDate, emailCustomer, emailsFor, sendTestEmail } from "./email.ts";
import { CHANNELS, KINDS, VOLUMES, listInquiries, setInquiryHandled } from "./enterprise.ts";
import { buyerStats, type BuyerRow } from "./buyers.ts";
import { mountOutreach } from "./outreach-admin.ts";

// The operator's queue: paid orders get reviewed, printed (or sent to a print partner), then marked mailed.
export const admin = Router();

function auth(req: Request, res: Response, next: NextFunction) {
  const [, b64] = (req.get("authorization") ?? "").split(" ");
  const pass = Buffer.from(b64 ?? "", "base64").toString().split(":").slice(1).join(":");
  const ok =
    env.adminToken.length >= 12 &&
    pass.length === env.adminToken.length &&
    timingSafeEqual(Buffer.from(pass), Buffer.from(env.adminToken));
  if (ok) return next();
  res.set("WWW-Authenticate", 'Basic realm="admin"').status(401).send("Admin login required (any username, ADMIN_TOKEN as password).");
}
admin.use(auth);
// Mark the operator's browser so their own visits aren't counted (stats.ts skips it; the PostHog snippet opts out).
// Only someone who passed admin auth ever gets this cookie.
admin.use((_req, res, next) => {
  res.cookie("sp_owner", "1", { maxAge: 365 * 24 * 3600 * 1000, httpOnly: false, sameSite: "lax", secure: true, path: "/" });
  next();
});
admin.use(express.urlencoded({ extended: false }));

// Revenue on the admin home page (Ryan, 2026-12-09): by month, YTD and run-rate. Counts what customers paid us (gross,
// before Stripe and PostGrid costs) for orders that are paid, printing or mailed, dated by payment. Refunded and
// cancelled orders, test orders and old free postcards are left out. Months and the year are Eastern time.
const TZ = "America/New_York";
const REVENUE_WHERE = `paid_at IS NOT NULL AND NOT is_test AND NOT free_offer AND status IN ('paid','printing','mailed')`;
const usd = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export async function revenueSummary() {
  const [{ rows: months }, { rows: [t] }, { rows: buyerRows }] = await Promise.all([
    pool.query<{ month: string; orders: string; cents: string }>(
      `SELECT to_char(date_trunc('month', paid_at AT TIME ZONE '${TZ}'), 'YYYY-MM') AS month, count(*) AS orders, COALESCE(sum(price_cents), 0) AS cents
       FROM orders WHERE ${REVENUE_WHERE} GROUP BY 1 ORDER BY 1 DESC LIMIT 12`,
    ),
    pool.query<Record<string, string>>(
      `SELECT
         COALESCE(sum(price_cents) FILTER (WHERE paid_at AT TIME ZONE '${TZ}' >= date_trunc('month', now() AT TIME ZONE '${TZ}')), 0) AS mtd,
         COALESCE(sum(price_cents) FILTER (WHERE paid_at AT TIME ZONE '${TZ}' >= date_trunc('year', now() AT TIME ZONE '${TZ}')), 0) AS ytd,
         count(*) FILTER (WHERE paid_at AT TIME ZONE '${TZ}' >= date_trunc('year', now() AT TIME ZONE '${TZ}')) AS ytd_orders,
         COALESCE(sum(price_cents) FILTER (WHERE paid_at >= now() - interval '30 days'), 0) AS last30,
         count(*) FILTER (WHERE paid_at >= now() - interval '30 days') AS last30_orders,
         COALESCE(sum(price_cents) FILTER (WHERE paid_at >= now() - interval '60 days' AND paid_at < now() - interval '30 days'), 0) AS prev30
       FROM orders WHERE ${REVENUE_WHERE}`,
    ),
    pool.query<BuyerRow>(`SELECT paid_at, customer_email AS email, from_address, COALESCE(batch_id, id) AS checkout FROM orders WHERE ${REVENUE_WHERE}`),
  ]);
  const n = (k: string) => Number(t?.[k] ?? 0);
  const buyers = buyerStats(buyerRows);
  return {
    buyers,
    months: months.map((m) => ({ month: m.month, orders: Number(m.orders), cents: Number(m.cents), buyers: buyers.months.get(m.month) ?? { buyers: 0, newBuyers: 0 } })),
    mtd: n("mtd"), ytd: n("ytd"), ytdOrders: n("ytd_orders"), last30: n("last30"), last30Orders: n("last30_orders"), prev30: n("prev30"),
    // Run-rate = the last 30 days, annualized.
    annualRunRate: Math.round((n("last30") * 365) / 30),
  };
}

// A "← Back" link at the top of every admin page but the home page (Ryan, 2026-12-09). It goes to the page's parent,
// not browser history, so it still works after a form post redirected back to the same page.
const backLink = (href: string, label: string) => `<p style="margin:0 0 8px"><a href="${href}" class="soft" style="text-decoration:none">← ${label}</a></p>`;

// The admin's top tabs (Ryan, 2026-12-20: "only SEO, Enterprise, and the home page", plus API Stats). Reviews are
// gone; the email list page still exists at /admin/subscribers but isn't a tab. No "new" badge on Enterprise (Ryan: the open one is our own test).
type NavKey = "home" | "stats" | "seo" | "enterprise" | "outreach";
const NAV_CSS = `
.anav { display: flex; flex-wrap: wrap; gap: 6px; padding-top: 24px; }
.anav a { font-size: .86rem; text-decoration: none; color: var(--soft); border: 1px solid var(--rule); border-radius: 999px; padding: 5px 13px; background: var(--card); }
.anav a:hover { color: var(--ink); border-color: var(--faint); }
.anav a.on { background: var(--ink); border-color: var(--ink); color: var(--paper); }
.anav + section { padding-top: 22px; }
`;
async function adminNav(active: NavKey) {
  const tabs: [NavKey, string, string][] = [["home", "Home", "/admin"], ["stats", "API Stats", "/admin/stats"], ["seo", "SEO", "/admin/seo"], ["enterprise", "Enterprise", "/admin/inquiries"], ["outreach", "Outreach", "/admin/outreach"]];
  return `<style>${NAV_CSS}</style><nav class="anav" aria-label="Admin">${tabs
    .map(([k, label, href]) => `<a href="${href}"${k === active ? ' class="on" aria-current="page"' : ""}>${label}</a>`)
    .join("")}</nav>`;
}

// Admin home styling (Ryan, 2026-12-20: "clean up … especially the paid, printing, shipped columns"): stat tiles,
// status tabs with counts, a coloured status pill per order. Scoped to .adm so no public page changes.
const ADMIN_CSS = `
section.adm { display: block; padding-block: 28px 0; }
.adm .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(150px, 100%), 1fr)); gap: 12px; }
.adm .kpi { background: var(--card); border: 1px solid var(--rule); border-radius: 12px; padding: 14px 16px; display: grid; gap: 2px; }
.adm .kpi .l { color: var(--soft); font-size: .8rem; }
.adm .kpi .v { font-size: 1.55rem; font-weight: 600; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.adm .kpi .s { color: var(--faint); font-size: .78rem; }
.adm .kpi .s .up { color: var(--ok); } .adm .kpi .s .down { color: var(--bad); }
.adm .grp { display: flex; align-items: baseline; gap: 10px; margin: 22px 0 10px; }
.adm .grp h2 { margin: 0; font-size: 1.05rem; }
.adm .links { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 18px; }
.adm .links a { font-size: .84rem; text-decoration: none; color: var(--ink); border: 1px solid var(--rule); border-radius: 8px; padding: 5px 11px; background: var(--card); }
.adm .links a:hover { border-color: var(--faint); }
.adm .tabs { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 14px; }
.adm .tabs a { display: inline-flex; align-items: center; gap: 7px; font-size: .86rem; text-decoration: none; color: var(--soft); border: 1px solid var(--rule); border-radius: 999px; padding: 5px 12px; background: var(--card); }
.adm .tabs a:hover { color: var(--ink); border-color: var(--faint); }
.adm .tabs a.on { background: var(--ink); border-color: var(--ink); color: var(--paper); }
.adm .tabs .n { font: 500 .74rem var(--f-mono); min-width: 1.6em; text-align: center; padding: 1px 6px; border-radius: 999px; background: var(--grey); color: var(--soft); }
.adm .tabs a.on .n { background: color-mix(in srgb, var(--paper) 22%, transparent); color: var(--paper); }
.adm .tabs a.hot .n { background: var(--warn-bg); color: var(--warn); }
.adm .tabs .sep { width: 1px; background: var(--rule); margin: 4px 4px; }
.adm table.ord td, .adm table.ord th { padding: 10px 14px 10px 0; vertical-align: middle; }
.adm table.ord tr:hover td { background: var(--tint); }
.adm table.ord .id { font: .8rem var(--f-mono); }
.adm .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.adm .sub { display: block; color: var(--faint); font-size: .78rem; }
.adm .st { display: inline-flex; align-items: center; gap: 6px; font-size: .78rem; font-weight: 500; padding: 3px 10px; border-radius: 999px; white-space: nowrap; background: var(--grey); color: var(--soft); }
.adm .st::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.adm .st.paid { background: var(--warn-bg); color: var(--warn); }
.adm .st.printing { background: var(--green-soft); color: var(--green); }
.adm .st.mailed { background: var(--ok-bg); color: var(--ok); }
.adm .st.cancelled, .adm .st.refunded { color: var(--faint); }
`;
const STATUS_LABEL: Record<Status, string> = { paid: "Paid", printing: "Printing", mailed: "Mailed", awaiting_payment: "Unpaid", cancelled: "Cancelled", refunded: "Refunded" };
const statusPill = (s: Status) => `<span class="st ${s}">${STATUS_LABEL[s] ?? esc(s)}</span>`;
const kpi = (label: string, value: string, sub: string) => `<div class="kpi"><span class="l">${label}</span><span class="v">${value}</span><span class="s">${sub}</span></div>`;
// "+12% vs the 30 days before", coloured; `unit` names the thing when there was nothing before.
const vsPrev = (now: number, prev: number, unit: string) =>
  prev
    ? `<span class="${now >= prev ? "up" : "down"}">${now >= prev ? "+" : "−"}${Math.abs(Math.round(((now - prev) / prev) * 100))}%</span> vs the 30 days before`
    : now ? `no ${unit} in the 30 days before` : "none in the 30 days before either";
const ago = (d: Date) => {
  const m = Math.round((Date.now() - d.getTime()) / 60000);
  return m < 60 ? `${Math.max(m, 0)}m ago` : m < 48 * 60 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};

function revenuePanel(r: Awaited<ReturnType<typeof revenueSummary>>) {
  const b = r.buyers;
  const plural = (k: number, w: string) => `${k} ${w}${k === 1 ? "" : "s"}`;
  const monthName = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  const rows = r.months.map((m) => `<tr><td>${monthName(m.month)}</td><td class="num">${m.orders}</td><td class="num">${m.buyers.buyers}</td><td class="num">${m.buyers.newBuyers}</td><td class="num">${usd(m.cents)}</td><td class="num">${usd(Math.round(m.cents / m.orders))}</td></tr>`).join("");
  return `<div class="grp"><h2>Revenue</h2></div>
    <div class="kpis">
      ${kpi("This month", usd(r.mtd), "month to date")}
      ${kpi("Year to date", usd(r.ytd), plural(r.ytdOrders, "order"))}
      ${kpi("Last 30 days", usd(r.last30), vsPrev(r.last30, r.prev30, "sales"))}
      ${kpi("Annual run-rate", usd(r.annualRunRate), "last 30 days × 12.2")}
    </div>
    <div class="grp"><h2>Unique buyers</h2></div>
    <div class="kpis">
      ${kpi("This month", String(b.mtd), "paid at least once")}
      ${kpi("Year to date", String(b.ytd), `${plural(b.allTime, "buyer")} all time`)}
      ${kpi("Last 30 days", String(b.last30), vsPrev(b.last30, b.prev30, "buyers"))}
      ${kpi("Repeat buyers", String(b.repeat), b.allTime ? `${Math.round((b.repeat / b.allTime) * 100)}% of all buyers · ${b.newLast30} new in 30 days` : "no buyers yet")}
    </div>
    <details style="margin-top:14px"${r.months.length ? " open" : ""}><summary><b>By month</b> <span class="soft">(last 12 with sales)</span></summary><div class="scroll"><table>
      <tr><th>Month</th><th class="num">Orders</th><th class="num">Buyers</th><th class="num">New buyers</th><th class="num">Revenue</th><th class="num">Avg order</th></tr>
      ${rows || `<tr><td colspan="6" class="soft">No paid orders yet.</td></tr>`}</table></div></details>
    <p class="soft" style="font-size:.8rem;margin-top:8px">What customers paid, before Stripe and PostGrid costs, for paid, printing and mailed orders by payment date (Eastern time); refunded, cancelled and test orders are left out. A buyer is one person, matched by email or return address. Repeat = paid at two or more separate checkouts.</p>`;
}

const ORDER_TABS: { key: string; label: string }[] = [
  { key: "paid", label: "Paid" }, { key: "printing", label: "Printing" }, { key: "mailed", label: "Mailed" },
  { key: "awaiting_payment", label: "Unpaid" }, { key: "cancelled", label: "Cancelled" }, { key: "refunded", label: "Refunded" },
  { key: "all", label: "All" }, { key: "tests", label: "Tests" },
];
const channel = (o: OrderRow) =>
  `${o.source === "mcp" ? "Agent" : o.source === "api" ? "API" : "Website"}${o.client && o.client !== "web" ? `<span class="sub">${esc(o.client)}</span>` : ""}`;

admin.get("/", async (req, res) => {
  const status = typeof req.query.status === "string" && ORDER_TABS.some((t) => t.key === req.query.status) ? req.query.status : "paid";
  const [orders, revenue, { rows: counts }] = await Promise.all([
    listOrders(status === "all" ? undefined : status),
    revenueSummary().catch((e) => (console.error("revenue summary", e), null)),
    pool.query<{ status: string; n: string }>(`SELECT CASE WHEN is_test THEN 'tests' ELSE status END AS status, count(*) AS n FROM orders GROUP BY 1`),
  ]);
  const count = (k: string) => (k === "all" ? counts.filter((c) => c.status !== "tests").reduce((a, c) => a + Number(c.n), 0) : Number(counts.find((c) => c.status === k)?.n ?? 0));
  const tabs = ORDER_TABS.map((t) => `${t.key === "all" ? '<span class="sep"></span>' : ""}<a href="?status=${t.key}" class="${t.key === status ? "on" : ""}${t.key === "paid" && count("paid") ? " hot" : ""}">${t.label}<span class="n">${count(t.key)}</span></a>`).join("");
  const rows = orders
    .map((o) => {
      const price = o.free_offer ? "<b>FREE</b>" : `${usd(o.price_cents)}${o.discount_cents ? `<span class="sub">−${usd(o.discount_cents)} discount</span>` : ""}`;
      return `<tr><td><a class="id" href="/admin/orders/${o.id}">${o.id}</a></td><td>${statusPill(o.status)}</td><td>${esc(PRODUCTS[o.product].name)}</td>
      <td>${esc(o.to_address.name)}<span class="sub">${esc(o.to_address.city)}, ${esc(o.to_address.state)}</span></td>
      <td>${channel(o)}</td><td class="num">${price}</td>
      <td class="num">${o.created_at.toISOString().slice(0, 16).replace("T", " ")}<span class="sub">${ago(o.created_at)}</span></td></tr>`;
    })
    .join("");
  const label = ORDER_TABS.find((t) => t.key === status)!.label.toLowerCase();
  res.send(
    page(
      "Admin",
      `${await adminNav("home")}<style>${ADMIN_CSS}</style><section class="adm">
      ${revenue ? revenuePanel(revenue) : `<p class="err">Revenue couldn't be loaded (see the server log).</p>`}
      <div class="grp" style="margin-top:34px"><h2>Orders</h2>${status === "paid" && count("paid") ? `<span class="soft" style="font-size:.84rem">${count("paid")} waiting for your review</span>` : ""}</div>
      <nav class="tabs">${tabs}</nav>
      <div class="scroll"><table class="ord">
      <tr><th>Order</th><th>Status</th><th>Product</th><th>To</th><th>Channel</th><th class="num">Price</th><th class="num">Created (UTC)</th></tr>
      ${rows || `<tr><td colspan="7" class="soft">No ${esc(label)} orders.</td></tr>`}</table></div>
      <details style="margin-top:40px"><summary class="soft">Tools: test emails, email list</summary>
        <form method="post" action="/admin/test-email" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
          <button class="btn alt">Send me a test payment email</button>
          <button class="btn alt" name="kind" value="delivered">Send me a test "delivered" email</button>
          <a class="btn alt" href="/admin/subscribers">Email list</a>
          <a class="btn alt" href="/admin/accounts">Business accounts</a>
        </form></details></section>
`,
      { noindex: true },
    ),
  );
});

// Fix an address before printing, e.g. one PostGrid's live check refused. Validated by the same schemas as new orders.
const editable = (o: OrderRow) => !o.print_id && (o.status === "paid" || o.status === "awaiting_payment");
const FIELDS = ["name", "company", "line1", "line2", "city", "state", "zip"] as const;
function addressForm(o: OrderRow, open = false) {
  const inputs = (p: "to" | "from", a: SenderAddress) =>
    FIELDS.map((k) => `<label>${k}<input name="${p}_${k}" value="${esc((a as Record<string, string | undefined>)[k] ?? "")}"></label>`).join("") +
    (p === "from"
      ? `<label>country<select name="from_country">${[{ code: "US", name: "United States" }, ...COUNTRIES]
          .map((c) => `<option value="${c.code}"${c.code === ("country" in a && a.country ? a.country : "US") ? " selected" : ""}>${esc(c.name)}</option>`)
          .join("")}</select></label>`
      : "");
  return `<details class="card" id="edit"${open ? " open" : ""}><summary><b>Edit addresses</b> <span class="soft">(before printing only; the old ones are kept in History)</span></summary>
    <form method="post" action="/admin/orders/${o.id}/address" style="display:grid;gap:12px;margin-top:10px">
      <div class="grid"><fieldset style="display:grid;gap:6px"><legend>To (US only)</legend>${inputs("to", o.to_address)}</fieldset>
      <fieldset style="display:grid;gap:6px"><legend>From (any country; outside the US, state = region and zip = postcode, both optional)</legend>${inputs("from", o.from_address)}</fieldset></div>
      <button class="btn">Save addresses</button></form></details>`;
}

admin.post("/orders/:id/address", async (req, res) => {
  const o = await getOrder(String(req.params.id));
  if (!o) return res.status(404).send("No such order");
  const read = (p: string, keys: readonly string[]) =>
    Object.fromEntries(keys.flatMap((k) => (typeof req.body[`${p}_${k}`] === "string" && req.body[`${p}_${k}`].trim() ? [[k, req.body[`${p}_${k}`].trim()]] : [])));
  const to = AddressSchema.safeParse(read("to", FIELDS));
  const from = SenderAddressSchema.safeParse(read("from", [...FIELDS, "country"]));
  const problems = [
    ...(to.success ? [] : to.error.issues.map((i) => `To ${i.path.join(".")}: ${i.message}`)),
    ...(from.success ? [] : from.error.issues.map((i) => `From ${i.path.join(".")}: ${i.message}`)),
    ...(editable(o) ? [] : [`This order is ${o.status}${o.print_id ? " and already with PostGrid" : ""}; addresses can only change before printing.`]),
  ];
  // Same USPS check as new orders (addresscheck.ts): a fix that PostGrid would still refuse isn't saved, unless the
  // admin says "Save anyway" (2027-01-01: USPS headquarters, 475 L'Enfant Plaza SW, fails the check with every room
  // number and without one, so a real address could never be saved). Approve then needs "Send anyway" too.
  const force = req.body.force === "1";
  let canForce = false;
  if (!problems.length && to.success && from.success && !force) {
    try {
      await assertDeliverable([{ field: "to", address: to.data }, { field: "from", address: from.data }]);
    } catch (e) {
      if (!(e instanceof AddressCheckError)) throw e;
      problems.push(...e.fields.map((f) => `${f.field === "to" ? "To" : "From"}: ${f.message}`));
      canForce = true;
    }
  }
  const saved = !problems.length && to.success && from.success ? await setAddresses(o.id, to.data, from.data) : null;
  if (!saved) {
    const again = canForce
      ? `<div class="card" style="gap:8px;margin-top:12px"><b>Sure the address is right?</b>
         <p class="soft">Saves it as you typed it, without the USPS check. PostGrid will probably refuse it at Approve; use "Send anyway with this address" there (recipient address only: PostGrid can't skip its check on a return address).</p>
         <form method="post" action="/admin/orders/${o.id}/address">${Object.entries(req.body as Record<string, unknown>).filter(([k, v]) => typeof v === "string" && /^(to|from)_[a-z0-9]+$/.test(k)).map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(String(v))}">`).join("")}<input type="hidden" name="force" value="1"><button class="btn">Save anyway</button></form></div>`
      : "";
    return res.status(422).send(page("Not saved", `<section><h1>Addresses not saved</h1>${(problems.length ? problems : ["The order changed meanwhile; reload it."]).map((p) => `<p class="err">${esc(p)}</p>`).join("")}${again}<p><a href="/admin/orders/${o.id}">Back to order</a></p></section>`, { noindex: true }));
  }
  res.redirect(303, `/admin/orders/${o.id}`);
});

admin.post("/orders/:id/service", async (req, res) => {
  const o = await getOrder(String(req.params.id));
  if (!o) return res.status(404).send("No such order");
  const want = req.body.product;
  if ((want !== "letter" && want !== "letter_certified" && want !== "letter_certified_rr") || !EXTRA_SERVICE[o.product] || !editable(o) || !(await setService(o.id, want))) {
    return res.status(422).send(page("Not changed", `<section><h1>Mail service not changed</h1><p class="err">Only a certified letter that hasn't gone to PostGrid yet can change its mail service.</p><p><a href="/admin/orders/${o.id}">Back to order</a></p></section>`, { noindex: true }));
  }
  res.redirect(303, `/admin/orders/${o.id}`);
});

admin.get("/orders/:id", async (req, res) => {
  let o = await getOrder(String(req.params.id));
  if (!o) return res.status(404).send("No such order");
  if (o.print_id) o = (await syncPrint(o.id).catch(() => o)) ?? o;
  const mode = postgridMode();
  const proof = o.print_id ? await printProofUrl(o) : null;
  // A group from an uploaded list can hold up to 200 orders with one design: approve them together (2026-12-26).
  // A cart (2026-12-27) is a group too, but its pieces differ: each is checked and approved on its own page.
  const groupOrders = o.batch_id ? await getBatch(o.batch_id) : [];
  const groupPaid = sameDesign(groupOrders) ? groupOrders.filter((x) => x.status === "paid" && !x.print_id).length : 0;
  const cartNote = o.batch_id && groupOrders.length > 1 && !sameDesign(groupOrders)
    ? `<p class="soft">Paid in one checkout with ${groupOrders.length - 1} other ${groupOrders.length === 2 ? "piece" : "pieces"} (cart <a href="/b/${esc(o.batch_id)}" target="_blank" rel="noopener"><code>${esc(o.batch_id)}</code></a>). They differ, so check and approve each one on its own page.</p>`
    : "";
  const emails = await emailsFor(o);
  const printPanel = `<div class="card" style="gap:10px">
    <b>Print with PostGrid <span class="pill${mode === "live" ? "" : " ok"}">${mode === "live" ? "LIVE · mails for real" : mode === "test" ? "test mode · never mailed" : "not configured"}</span></b>
    ${o.print_id
      ? `<p>Job <code>${esc(o.print_id)}</code> · status <b>${esc(o.print_status ?? "?")}</b>${proof ? ` · <a href="${esc(proof)}" target="_blank" rel="noopener">PDF proof</a>` : ""}</p>
         ${o.print_error ? `<p class="err">PostGrid cancelled it: ${esc(o.print_error)}</p>` : ""}
         <form method="post" action="/admin/orders/${o.id}/print-sync"><button class="btn alt">Refresh status</button></form>
         ${o.print_status === "cancelled" && (o.status === "printing" || o.status === "paid") ? `<form method="post" action="/admin/orders/${o.id}/print-reset"><button class="btn">Back to Paid (drop this cancelled job)</button></form>
         <p class="soft">Puts the order back to Paid with no print job, so you can edit the addresses and Approve it again. No email to the customer.</p>` : ""}`
      : o.status === "paid" && mode !== "off"
        ? `<p class="soft">Check the print sheet first. This sends the order to PostGrid${mode === "live" ? " and it will be printed and mailed" : " in test mode (a PDF proof, nothing mailed)"}.</p>
           <form method="post" action="/admin/orders/${o.id}/print-send"><button class="btn">Approve &amp; send to print</button></form>
           ${groupPaid > 1 ? `<form method="post" action="/admin/batches/${esc(o.batch_id!)}/print-send" onsubmit="return confirm('Send all ${groupPaid} paid orders in this group to print?')"><button class="btn alt">Approve all ${groupPaid} paid orders in this group</button></form>
           <p class="soft">Same design to every address (group <code>${esc(o.batch_id!)}</code>). Check this print sheet, then send the whole group at once.</p>` : ""}${cartNote}`
        : `<p class="soft">${o.status === "paid" ? "Set POSTGRID_API_KEY to enable." : `Available once the order is paid (now ${esc(o.status)}).`}</p>`}
  </div>`;
  // What happened before payment (2026-12-14): USPS warnings this visitor hit, "Send anyway", and Stripe Checkout.
  const [checkout, before] = await Promise.all([
    o.status === "awaiting_payment" || o.status === "cancelled" ? checkoutStatus(o) : Promise.resolve(null),
    failuresBefore(o),
  ]);
  const failLine = (f: { field: string; country: string; errors: string | null; shown?: string | null }) =>
    `${esc(describeField(f.field))} (${esc(f.country)}): <code>${esc(f.errors ?? "")}</code>${f.shown ? `<br><span class="soft">Shown: ${esc(f.shown)}</span>` : ""}`;
  const TELEMETRY_START = new Date("2026-12-15T01:00:00Z");
  const telemetry = `<h2>What happened before payment</h2>
      ${o.address_override?.length ? `<p class="err">Sent anyway past the USPS address check. PostGrid may refuse to print these addresses at Approve:</p><ul>${o.address_override.map((f) => `<li>${failLine(f)}</li>`).join("")}</ul>` : new Date(o.created_at) < TELEMETRY_START ? `<p class="soft">USPS check results weren't recorded before Dec 15, 2026 01:00 UTC.</p>` : `<p class="soft">Addresses passed the USPS check, or the checker was unavailable.</p>`}
      ${before.length ? `<p>USPS warnings this visitor hit first (UTC):</p><ul>${before.map((f) => `<li>${esc(new Date(f.at).toISOString().slice(11, 16))} · ${failLine(f)}${f.sent_anyway ? " · <b>sent anyway</b>" : ""}</li>`).join("")}</ul>` : ""}
      <p>Checkout: ${o.checkout_opened_at ? `opened ${o.checkout_opens ?? 1}×, last ${esc(new Date(o.checkout_opened_at).toISOString().slice(0, 16).replace("T", " "))} UTC` : o.stripe_session ? "opened (before 2026-12-14, time not recorded)" : "never opened"}${checkout ? ` · <b>${esc(checkout.summary)}</b>${checkout.detail ? ` <code>${esc(checkout.detail)}</code>` : ""}` : ""}</p>`;
  const btn = (s: Status, label: string, extra = "") =>
    `<form method="post" action="/admin/orders/${o.id}/status" style="display:flex;gap:8px;flex-wrap:wrap;align-items:end">
      <input type="hidden" name="status" value="${s}">${extra}<button class="btn${s === "refunded" || s === "cancelled" ? " alt" : ""}">${label}</button></form>`;
  res.send(
    page(
      `Admin · ${o.id}`,
      `<section>${backLink(`/admin?status=${o.is_test ? "tests" : o.status}`, `${o.is_test ? "Test" : o.status === "awaiting_payment" ? "Unpaid" : o.status[0].toUpperCase() + o.status.slice(1)} orders`)}<h1>${esc(o.id)}</h1>
      <p><b>${esc(PRODUCTS[o.product].name)}</b> · ${esc(o.status)} · ${o.free_offer ? `<span class="pill ok">FREE · first postcard</span> (reject with "Cancel without refund")` : `$${(o.price_cents / 100).toFixed(2)}${o.discount_cents ? ` (after $${(o.discount_cents / 100).toFixed(2)} first-order discount)` : ""}`} · ${esc(o.customer_email ?? "no email")} · via ${esc(o.source)} ${esc(o.client ?? "")}</p>
      ${EXTRA_SERVICE[o.product] ? `<p><span class="pill ok">USPS ${EXTRA_SERVICE[o.product] === "certified_return_receipt" ? "Certified + return receipt" : "Certified"}</span> ${o.delivered_at ? `<b>Delivered ${esc(deliveredDate(o.delivered_at))}</b> (USPS)${o.delivery_summary ? ` · ${esc(o.delivery_summary)}` : ""} · ` : ""}${o.tracking_number ? `Tracking <a href="https://tools.usps.com/go/TrackConfirmAction?tLabels=${esc(o.tracking_number)}" target="_blank" rel="noopener">${esc(o.tracking_number)}</a>` : "Tracking number appears after PostGrid hands it to USPS."}</p>` : ""}
      ${o.print_tracking ? `<p class="soft" style="font-size:.88rem">PostGrid's latest on this piece: <code style="overflow-wrap:anywhere">${esc(JSON.stringify(o.print_tracking))}</code></p>` : ""}
      ${editable(o) && EXTRA_SERVICE[o.product] ? `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        ${(o.product === "letter_certified_rr" ? [["letter_certified", "Switch to plain Certified (no return receipt)"], ["letter", "Switch to a regular First-Class letter"]] : [["letter_certified_rr", "Switch to Certified + return receipt"], ["letter", "Switch to a regular First-Class letter"]])
          .map(([p, label]) => `<form method="post" action="/admin/orders/${o.id}/service"><input type="hidden" name="product" value="${p}"><button class="btn alt">${label}</button></form>`).join("")}
        <span class="soft">Before printing only. The price paid doesn't change; refund any difference in Stripe. A regular letter has no tracking number.${o.return_to_sendpaper ? " Anything but return receipt removes Sendpaper as the return address." : ""}</span></div>` : ""}
      ${o.return_to_sendpaper ? `<p><span class="pill ok">Sendpaper as return address · +$${(RETURN_SERVICE_CENTS / 100).toFixed(2)}</span> The envelope's return address is ours (${esc(env.returnAddress ? [env.returnAddress.line1, env.returnAddress.city, env.returnAddress.state].join(", ") : "SENDPAPER_RETURN_ADDRESS NOT SET: Approve will fail")}). Get the signed return receipt (a green card in our mail, or the electronic one at USPS Tracking with the tracking number) and email a copy to ${esc(o.customer_email ?? "the customer (no email on the order)")}.</p>` : ""}
      <div class="grid"><div class="card"><b>To</b>${addressBlock(o.to_address)}</div><div class="card"><b>From</b>${addressBlock(o.from_address)}${o.return_to_sendpaper && env.returnAddress ? `<p style="margin:.5em 0 0"><b>On the envelope:</b></p>${addressBlock(envelopeFrom(o))}` : ""}</div></div>
      ${editable(o) ? addressForm(o, req.query.edit === "1") : ""}
      <p><a class="btn alt" href="/admin/orders/${o.id}/print" target="_blank">Open print sheet</a></p>
      ${printPanel}
      <div style="display:grid;gap:12px">
        ${btn("printing", "Mark printing")}
        ${btn("mailed", "Mark mailed", `<label style="flex:1">Note (e.g. partner job id)<input name="note"></label>`)}
        ${btn("refunded", "Reject & refund via Stripe", `<label style="flex:1">Reason (emailed to the customer; keep it neutral)<input name="note" required></label>`)}
        ${btn("cancelled", "Cancel without refund")}
      </div>
      ${!o.print_id && (o.status === "paid" || o.status === "awaiting_payment") ? `<div class="card" style="gap:8px"><b>Payment failed</b>
        <p class="soft">Only when Stripe did NOT take the money (blocked or failed). Emails the customer that the payment didn't go through (order number only, no names) and cancels the order. If Stripe did charge, use "Reject &amp; refund" instead.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <form method="post" action="/admin/orders/${o.id}/payment-failed"><button class="btn alt"${o.customer_email ? "" : " disabled"}>Email "payment failed" &amp; cancel</button></form>
          <form method="post" action="/admin/test-email"><input type="hidden" name="kind" value="payment_failed"><button class="btn alt">Send me a test of this email</button></form>
        </div></div>` : ""}
      <form method="post" action="/admin/orders/${o.id}/test"><input type="hidden" name="is_test" value="${o.is_test ? "0" : "1"}">
        <button class="btn alt">${o.is_test ? "Unmark as test (show in lists and stats)" : "Mark as test (hide from lists and stats)"}</button></form>
      ${telemetry}
      <h2>Emails to the customer</h2>${emails.length
        ? `<ul>${emails.map((m) => `<li>${esc(m.kind)} → ${esc(m.to_email)} · ${esc(new Date(m.sent_at).toISOString().slice(0, 16).replace("T", " "))} UTC · ${m.error ? `<span class="err">${esc(m.error)}</span>` : `sent (${esc(m.resend_id ?? "?")})`}</li>`).join("")}</ul>`
        : `<p class="soft">${o.customer_email ? "None yet. Paid, mailed and refunded each send one." : "No email address on this order, so none are sent."}</p>`}
      <h2>History</h2><pre><code>${esc(JSON.stringify(o.events, null, 2))}</code></pre>
      <h2>Content</h2><pre><code>${esc(JSON.stringify(o.content, null, 2))}</code></pre></section>`,
      { noindex: true },
    ),
  );
});

// Email list for campaigns (2026-12-10, subscribers.ts): counts, the newest addresses, and a CSV for Resend.
admin.get("/subscribers", async (_req, res) => {
  const [c, list] = await Promise.all([subscriberCounts(), listSubscribers()]);
  const rows = list.slice(0, 50).map((s) => `<tr><td>${esc(s.email)}</td><td>${s.orders}</td><td>${s.paid_orders}</td><td>${esc(s.sender_country)}</td><td>${s.last_order.toISOString().slice(0, 10)}</td></tr>`).join("");
  res.send(page("Admin · Email list", `<section>${backLink("/admin", "Orders")}<h1>Email list</h1>
    <p><b>${c.subscribed}</b> addresses (${c.paid} have paid for an order) · ${c.unsubscribed} unsubscribed</p>
    <p><a class="btn" href="/admin/subscribers.csv">Download CSV</a></p>
    <p class="soft">Everyone who ordered with an email, minus test orders and unsubscribes. Each row has its own unsubscribe link: every campaign email must include it (plus a postal address), or Gmail and Yahoo will send it to spam. Senders outside the US (sender_country) have stricter rules; consider leaving them out.</p>
    <div class="scroll"><table><tr><th>Email</th><th>Orders</th><th>Paid</th><th>Sender country</th><th>Last order</th></tr>
    ${rows || `<tr><td colspan="5" class="soft">No addresses yet.</td></tr>`}</table></div>
    ${list.length > 50 ? `<p class="soft">Showing the newest 50; the CSV has all ${list.length}.</p>` : ""}</section>`, { noindex: true }));
});

// Business accounts (accounts.ts): who signed up, their plan, their balance and how much mail they've paid for.
// An order paid from a balance has no Stripe payment; "Refund" on it puts the money back in the balance.
admin.get("/accounts", async (_req, res) => {
  const { rows } = await pool.query<{ id: string; email: string; company: string; plan_status: string; plan_cancels: boolean; plan_renews_at: Date | null; balance_cents: number; created_at: Date; deleted_at: Date | null; orders: string; spent: string; added: string }>(
    `SELECT a.id, a.email, a.company, a.plan_status, a.plan_cancels, a.plan_renews_at, a.balance_cents, a.created_at, a.deleted_at,
       (SELECT count(*) FROM orders o WHERE o.account_id = a.id AND o.status IN ('paid','printing','mailed')) AS orders,
       (SELECT COALESCE(sum(-w.cents), 0) FROM wallet_entries w WHERE w.account_id = a.id AND w.kind = 'order') AS spent,
       (SELECT COALESCE(sum(w.cents), 0) FROM wallet_entries w WHERE w.account_id = a.id AND w.kind IN ('plan','topup')) AS added
     FROM accounts a ORDER BY a.created_at DESC LIMIT 500`,
  );
  const usd = (c: number | string) => `$${(Number(c) / 100).toFixed(2)}`;
  const body = rows.map((a) => `<tr><td>${esc(a.company)}<br><span class="soft">${a.deleted_at ? "deleted" : `<a href="mailto:${esc(a.email)}">${esc(a.email)}</a>`}</span></td>
    <td>${esc(a.plan_status)}${a.plan_cancels ? " (ends" : a.plan_status === "active" ? " (renews" : ""}${a.plan_renews_at && a.plan_status === "active" ? ` ${a.plan_renews_at.toISOString().slice(0, 10)})` : ""}</td>
    <td>${usd(a.balance_cents)}</td><td>${usd(a.added)}</td><td>${usd(a.spent)}</td><td>${Number(a.orders)}</td><td>${a.created_at.toISOString().slice(0, 10)}</td></tr>`).join("");
  res.send(page("Admin · Business accounts", `<section>${backLink("/admin", "Orders")}<h1>Business accounts</h1>
    <p class="soft">Accounts created at <a href="/account/signup">/account/signup</a>. "Paid in" is what reached us through Stripe (plan months and top-ups); "Spent" is mail paid from the balance. Their mail shows in the normal order lists and is approved the same way.</p>
    <div class="scroll"><table><tr><th>Company</th><th>Plan</th><th>Balance</th><th>Paid in</th><th>Spent</th><th>Paid orders</th><th>Created</th></tr>
    ${body || `<tr><td colspan="7" class="soft">No accounts yet.</td></tr>`}</table></div></section>`, { noindex: true }));
});

admin.get("/subscribers.csv", async (_req, res) => {
  res.set("Content-Type", "text/csv; charset=utf-8");
  res.set("Content-Disposition", `attachment; filename="sendpaper-email-list-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.set("Cache-Control", "no-store");
  res.send(subscribersCsv(await listSubscribers()));
});

admin.get("/stats", async (req, res) => {
  const days = (STATS_WINDOWS as readonly number[]).includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  res.send(page("Admin · API Stats", (await adminNav("stats")) + (await statsPage(days, { page: Number(req.query.log_page), kind: String(req.query.log_kind ?? "") })), { noindex: true }));
});

// Search Console by page and week (Ryan, 2026-12-15): impressions and average position, pages down, weeks across.
const SEO_CSS = `
.seo-wrap { overflow-x: auto; border: 1px solid var(--rule); border-radius: 12px; margin: 10px 0 28px; }
.seo { border-collapse: collapse; font-size: .84rem; font-variant-numeric: tabular-nums; min-width: 100%; }
.seo th, .seo td { padding: 6px 9px; border-bottom: 1px solid var(--rule); text-align: right; white-space: nowrap; }
.seo th { color: var(--faint); font-weight: 500; background: var(--paper); position: sticky; top: 0; }
.seo th:first-child, .seo td:first-child { text-align: left; position: sticky; left: 0; background: var(--paper); max-width: 320px; overflow: hidden; text-overflow: ellipsis; border-right: 1px solid var(--rule); z-index: 1; }
.seo td.none { color: var(--faint); }
.seo td.tot { font-weight: 600; border-left: 1px solid var(--rule); }
.seo .part { color: var(--faint); font-weight: 400; }
.seo tr.sum td { font-weight: 600; background: var(--tint); }
.seo tr.sum.first td { border-top: 2px solid var(--rule); }
`;
const seoPath = (u: string) => { try { const x = new URL(u); return (x.hostname.startsWith("docs.") ? "docs " : "") + (x.pathname || "/"); } catch { return u; } };
const weekLabel = (w: string) => new Date(`${w}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
type SeoRows = ReturnType<typeof contentView>;
function seoTable(g: WeekGrid, v: SeoRows, kind: "impressions" | "position") {
  const max = Math.max(1, ...v.articles.flatMap((p) => p.impressions));
  const head = `<tr><th>Page</th>${g.weeks.map((w, i) => `<th>${esc(weekLabel(w))}${i === g.weeks.length - 1 || w > g.partialFrom ? '<span class="part">*</span>' : ""}</th>`).join("")}${kind === "impressions" ? "<th>Total</th>" : ""}</tr>`;
  const cell = (p: WeekGrid["pages"][number], i: number) => {
    if (kind === "impressions") {
      const n = p.impressions[i];
      return n ? `<td style="background:color-mix(in srgb, var(--green) ${Math.round(6 + 44 * Math.sqrt(n / max))}%, transparent)">${n.toLocaleString("en-US")}</td>` : `<td class="none">0</td>`;
    }
    const v = p.position[i];
    if (v === null) return `<td class="none">–</td>`;
    // Page 1 (≤10) strongest, page 2 lighter, beyond that faint; lower is better.
    const pct = v <= 10 ? 50 : v <= 20 ? 30 : v <= 50 ? 14 : 5;
    return `<td style="background:color-mix(in srgb, var(--green) ${pct}%, transparent)">${v.toFixed(1)}</td>`;
  };
  const totCell = (t: SeoRows["totals"][number], i: number) => kind === "impressions" ? `<td>${t.impressions[i].toLocaleString("en-US")}</td>` : `<td>${t.position[i] === null ? "–" : t.position[i]!.toFixed(1)}</td>`;
  const totals = v.totals.map((t, k) => `<tr class="sum${k === 0 ? " first" : ""}"><td>${esc(t.page)}</td>${g.weeks.map((_, i) => totCell(t, i)).join("")}${kind === "impressions" ? `<td class="tot">${t.total.toLocaleString("en-US")}</td>` : ""}</tr>`).join("");
  return `<div class="seo-wrap"><table class="seo">${head}${v.articles.map((p) => `<tr><td title="${esc(p.page)}"><a href="${esc(p.page)}" target="_blank" rel="noopener">${esc(seoPath(p.page))}</a></td>${g.weeks.map((_, i) => cell(p, i)).join("")}${kind === "impressions" ? `<td class="tot">${p.total.toLocaleString("en-US")}</td>` : ""}</tr>`).join("")}${totals}</table></div>`;
}
admin.get("/seo", async (req, res) => {
  const n = [8, 12, 16, 26].includes(Number(req.query.weeks)) ? Number(req.query.weeks) : 12;
  const top = `${await adminNav("seo")}<section style="padding-bottom:0"><h1 style="font-size:clamp(1.7rem,3.2vw,2.3rem)">Search: pages by week</h1>`;
  const snap = await loadSnapshot();
  if (!snap) {
    return res.send(page("Admin · SEO", `${top}<p>No Search Console data yet. Ask Claude (with OpenSEO) to "refresh the Sendpaper SEO page": it pulls Search Console through OpenSEO and sends it here.</p></section>`, { noindex: true }));
  }
  const g = gridFromSnapshot(snap, n);
  const v = contentView(g, [...ARTICLE_PATHS, ...COMPARE_PATHS]);
  const picks = [8, 12, 16, 26].map((w) => (w === n ? `<b>${w} weeks</b>` : `<a href="/admin/seo?weeks=${w}">${w} weeks</a>`)).join(" · ");
  const ageH = Math.round((Date.now() - g.fetchedAt.getTime()) / 3_600_000);
  res.send(page("Admin · SEO", `<style>${SEO_CSS}</style>${top}
    <p class="soft">Google Search Console (via OpenSEO), web search, weeks starting Monday (Pacific Time). ${picks}. * = week not over yet, or includes the last 3 days, which Search Console hasn't finished counting.</p>
    <p class="soft">Last refreshed <b${ageH > 48 ? ' class="err"' : ""}>${esc(g.fetchedAt.toISOString().slice(0, 16).replace("T", " "))} UTC</b> (${ageH < 1 ? "under an hour" : ageH < 48 ? `${ageH} hours` : `${Math.round(ageH / 24)} days`} ago). To update it, ask Claude to "refresh the Sendpaper SEO page".</p>
    ${g.pages.length ? `<p class="soft">One row per article and comparison. The bottom rows total all articles, the rest of the site (homepage, /send, docs, policy pages) and the whole site.</p><h2>Impressions</h2>${seoTable(g, v, "impressions")}<h2>Average position</h2><p class="soft">Lower is better; 1–10 is page one of Google. Averaged by impressions; – = no impressions that week.</p>${seoTable(g, v, "position")}` : "<p>No Search Console data for these weeks.</p>"}
  </section>`, { noindex: true }));
});

// OpenSEO snapshot upload (2026-12-20): JSON {source, rows:[{page, date, impressions, position}]} from an agent that
// pulled get_search_console_performance (dimensions page + date). Admin auth like every /admin route.
admin.post("/seo/snapshot", express.json({ limit: "8mb" }), async (req, res) => {
  try {
    const s = await saveSnapshot(req.body);
    res.json({ ok: true, rows: s.rows.length, fetchedAt: s.fetchedAt });
  } catch (e) {
    res.status(422).json({ ok: false, error: e instanceof Error ? e.message.slice(0, 500) : String(e) });
  }
});

// Cold outreach console (2027-01-01): /admin/outreach, in outreach-admin.ts.
mountOutreach(admin, () => adminNav("outreach"));

admin.post("/stats/reset", async (req, res) => {
  await resetStats(req.body.action === "clear");
  res.redirect(303, "/admin/stats");
});

admin.post("/test-email", async (req, res) => {
  try {
    const kind = req.body?.kind === "payment_failed" || req.body?.kind === "delivered" ? req.body.kind : "paid";
    const r = await sendTestEmail(kind);
    const msg = r.skipped ? "Not sent: RESEND_API_KEY isn't set on this server." : `Sent a test "${{ payment_failed: "Payment failed", delivered: "Delivered", paid: "Payment received" }[kind as "paid"]}" email to ${r.to} (Resend id ${r.id ?? "?"}).`;
    res.send(page("Admin · Test email", `<section style="max-width:640px;margin:40px auto;padding:0 16px"><p>${esc(msg)}</p><p><a href="/admin">Back to admin</a></p></section>`, { noindex: true }));
  } catch (e) {
    console.error("test email", e);
    res.status(500).send(page("Admin · Test email", `<section style="max-width:640px;margin:40px auto;padding:0 16px"><p>Test email failed: ${esc(String((e as Error).message))}</p><p><a href="/admin">Back to admin</a></p></section>`, { noindex: true }));
  }
});

// Enterprise / volume inquiries (2026-11-08): reply from your inbox (the alert email's Reply-To is the inquirer),
// then mark them handled here.
admin.get("/inquiries", async (_req, res) => {
  const list = await listInquiries();
  const rows = list
    .map(
      (i) => `<tr><td>${i.created_at.toISOString().slice(0, 16).replace("T", " ")}</td>
      <td>${esc(i.name)}<br><a href="mailto:${esc(i.email)}">${esc(i.email)}</a>${i.company ? `<br>${esc(i.company)}` : ""}</td>
      <td>${esc(VOLUMES[i.volume] ?? i.volume)}</td><td>${esc(i.kinds.map((k) => KINDS[k] ?? k).join(", ") || "Not said")}</td>
      <td>${esc(i.channel ? (CHANNELS[i.channel] ?? i.channel) : "Not said")}<br><span class="soft">${esc(i.source)}${i.client && i.client !== "web" ? ` / ${esc(i.client)}` : ""}</span></td>
      <td style="white-space:pre-wrap;max-width:360px">${esc(i.message ?? "")}</td>
      <td><form method="post" action="/admin/inquiries/${esc(i.id)}"><input type="hidden" name="handled" value="${i.handled_at ? "0" : "1"}"><button class="btn${i.handled_at ? " alt" : ""}">${i.handled_at ? "Reopen" : "Mark handled"}</button></form></td></tr>`,
    )
    .join("");
  res.send(
    page(
      "Admin · Enterprise inquiries",
      `${await adminNav("enterprise")}<section><h1>Enterprise inquiries</h1><p class="soft">From the /enterprise form and <code>POST /v1/enterprise-inquiries</code>. Each one is also emailed to NOTIFY_EMAIL with Reply-To set to the sender.</p>
      <div class="scroll"><table><tr><th>When (UTC)</th><th>Who</th><th>Volume</th><th>Sends</th><th>How</th><th>Message</th><th></th></tr>
      ${rows || `<tr><td colspan="7" class="soft">No inquiries yet.</td></tr>`}</table></div></section>`,
      { noindex: true },
    ),
  );
});

admin.post("/inquiries/:id", async (req, res) => {
  await setInquiryHandled(String(req.params.id), req.body.handled === "1");
  res.redirect(303, "/admin/inquiries");
});

admin.post("/orders/:id/print-send", async (req, res) => {
  const o = await getOrder(String(req.params.id));
  if (!o) return res.status(404).send("No such order");
  const force = req.body.force === "1";
  try {
    await sendToPrint(o, { forceAddress: force });
    res.redirect(303, `/admin/orders/${o.id}`);
  } catch (e) {
    const raw = e instanceof Error ? e.message : String(e);
    console.error("print send", o.id, raw);
    // An address refusal names the address and says what to fix, in plain words (2026-12-09, Ryan: the raw PostGrid
    // text was unclear). Anything else shows PostGrid's own message as before.
    const addr = explainPrintRefusal(raw, o.to_address, o.from_address);
    const body = addr
      ? `<p class="err"><b>${addr.field === "to" ? "Recipient address" : "Return address"} problem.</b> ${esc(addr.message)}</p>
         <p>Nothing was printed or charged by PostGrid. Fix the ${addr.field === "to" ? "<b>To</b>" : "<b>From</b>"} address under <b>Edit addresses</b> on the order (it's re-checked with USPS when you save), then click Approve again.</p>
         <details><summary class="soft">PostGrid's exact words (for support)</summary><p class="soft"><code>${esc(raw)}</code></p></details>
         ${addr.field === "to" && !force ? `<div class="card" style="gap:8px;margin-top:12px"><b>Sure the address is right?</b>
           <p class="soft">For example, USPS's own ZIP lookup accepts it without a unit. This tells PostGrid to treat the recipient address as verified and mail it as written. If USPS can't deliver it, it comes back to the return address and the money isn't recovered.</p>
           <form method="post" action="/admin/orders/${o.id}/print-send"><input type="hidden" name="force" value="1"><button class="btn">Send anyway with this address</button></form></div>` : ""}`
      : force && /not enabled for this organization/i.test(raw)
        ? `<p class="err">PostGrid won't skip its address check on this account: <code>${esc(raw)}</code></p><p>Nothing was printed or charged. Ask support@postgrid.com to enable it, or add the unit number under <b>Edit addresses</b>.</p>`
        : `<p class="err">${esc(raw)}</p>`;
    res.status(409).send(page("Not sent", `<section><h1>Not sent to print</h1>${body}<p><a href="/admin/orders/${o.id}${addr ? "?edit=1#edit" : ""}">${addr ? "Fix the address" : "Back to order"}</a></p></section>`, { noindex: true }));
  }
});

// Approve every paid, not-yet-sent order in a group (one design, many addresses). One at a time, so a refused address
// only stops that order; the page lists what went and what didn't, each with a link to fix it.
admin.post("/batches/:id/print-send", async (req, res) => {
  const orders = (await getBatch(String(req.params.id))).filter((x) => x.status === "paid" && !x.print_id);
  if (!orders.length) return res.redirect(303, "/admin");
  const failed: { o: OrderRow; why: string }[] = [];
  let sent = 0;
  for (const o of orders) {
    try { await sendToPrint(o, {}); sent++; } catch (e) {
      const raw = e instanceof Error ? e.message : String(e);
      console.error("print send (group)", o.id, raw);
      failed.push({ o, why: explainPrintRefusal(raw, o.to_address, o.from_address)?.message ?? raw });
    }
  }
  res.send(page("Group sent", `<section><h1>Sent ${sent} of ${orders.length} to print</h1>
    ${failed.length ? `<p class="err">${failed.length} not sent. Fix each one and approve it on its own page:</p><ul>${failed.map((f) => `<li><a href="/admin/orders/${f.o.id}">${esc(f.o.to_address.name)}</a>: ${esc(f.why)}</li>`).join("")}</ul>` : "<p>All of them went to PostGrid.</p>"}
    <p><a href="/admin/orders/${orders[0].id}">Back to the first order</a> · <a href="/admin">Admin home</a></p></section>`, { noindex: true }));
});

admin.post("/orders/:id/print-reset", async (req, res) => {
  const o = await resetCancelledPrint(String(req.params.id));
  if (!o) return res.status(409).send(page("Not changed", `<section><h1>Not changed</h1><p class="err">Only an order whose PostGrid job is cancelled can go back to Paid. Click Refresh status first if you just cancelled it in PostGrid.</p><p><a href="/admin/orders/${esc(String(req.params.id))}">Back to order</a></p></section>`, { noindex: true }));
  res.redirect(303, `/admin/orders/${o.id}`);
});

admin.post("/orders/:id/print-sync", async (req, res) => {
  await syncPrint(String(req.params.id)).catch((e) => console.error("print sync", e));
  res.redirect(303, `/admin/orders/${req.params.id}`);
});

admin.get("/orders/:id/print", async (req, res) => {
  const o = await getOrder(String(req.params.id));
  if (!o) return res.status(404).send("No such order");
  res.send(printSheet(o, { operator: true }));
});

admin.post("/orders/:id/test", async (req, res) => {
  await setTest(String(req.params.id), req.body.is_test === "1");
  res.redirect(303, `/admin/orders/${req.params.id}`);
});

// "Payment failed" (Ryan, 2026-11-07): Stripe blocked/failed the payment but the order still looks open. Emails the customer
// once (customer_emails key payment_failed:<id>) and cancels. Refused once the order is with PostGrid or closed.
admin.post("/orders/:id/payment-failed", async (req, res) => {
  const o = await getOrder(String(req.params.id));
  if (!o) return res.status(404).send("Not found");
  if (o.print_id || !(o.status === "paid" || o.status === "awaiting_payment")) return res.status(409).send("This order is already with PostGrid or closed.");
  if (!o.customer_email) return res.status(400).send("No email address on this order.");
  await emailCustomer("payment_failed", o);
  await setStatus(o.id, "cancelled", "Payment failed (Stripe); customer emailed");
  res.redirect(303, `/admin/orders/${o.id}`);
});

admin.post("/orders/:id/status", async (req, res) => {
  const o = await getOrder(String(req.params.id));
  const status = req.body.status as Status;
  if (!o || !STATUSES.includes(status)) return res.status(400).send("Bad request");
  // Paid from a business account's balance (account-billing.ts): the money goes back to the balance, not to a card.
  if (status === "refunded" && o.account_id && !o.stripe_payment) {
    if (!["paid", "printing", "mailed"].includes(o.status)) return res.status(400).send("Only a paid order can be refunded.");
    await refundToBalance(o);
  } else if (status === "refunded") {
    if (!stripe || !o.stripe_payment) return res.status(400).send("No Stripe payment on this order to refund.");
    try {
      // A refund approved in the Stripe dashboard (or a retry) already exists: just record it.
      // A group (one design to many people) shares one payment, so refunds are per order: this order's amount only,
      // and only a refund tagged with this order counts as done. A lone order's dashboard refund has no tag but is its own.
      const prior = await stripe.refunds.list({ payment_intent: o.stripe_payment, limit: 100 });
      const done = prior.data.some((r) => (r.status === "succeeded" || r.status === "pending") && (r.metadata?.order_id === o.id || !o.batch_id));
      // Same key per order, so a double-click or retry can never refund twice.
      if (!done) await stripe.refunds.create(
        { payment_intent: o.stripe_payment, amount: o.price_cents, metadata: { order_id: o.id } },
        { idempotencyKey: `refund-${o.id}` },
      );
    } catch (e) {
      // Stripe can hold API refunds for dashboard approval; show its reason and leave the order unchanged.
      const message = e instanceof Error ? e.message : String(e);
      return res.status(409).send(
        page(`Refund not done · ${o.id}`, `<section><h1>Refund not done</h1><p>Stripe said: <b>${esc(message)}</b></p>
        <p>The order is unchanged. If Stripe is waiting for approval, approve the refund in the Stripe dashboard, then mark this order refunded again.</p>
        <p><a href="/admin/orders/${o.id}">Back to order</a></p></section>`, { noindex: true }),
      );
    }
  }
  await setStatus(o.id, status, req.body.note || undefined);
  res.redirect(303, `/admin/orders/${o.id}`);
});

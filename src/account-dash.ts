// The business account's dashboard tabs: Overview, Mail (the board) and History (totals, search, CSV export).
// Pure functions: orders and balance entries in, HTML (or CSV) text out. No database, no Express. The router
// fetches the data and wraps what these return in accountShell() (account-ui.ts).
// Every value that comes from an order or an account goes through esc() before it reaches the page.
import { EXTRA_SERVICE, PRODUCTS, isLetter } from "./config.ts";
import { esc } from "./render.ts";
import { PLAN, lettersFor, usd, type Account, type WalletEntry } from "./accounts.ts";
import type { OrderRow } from "./orders.ts";

const TZ = "America/New_York";
export const HISTORY_PAGE_SIZE = 50;
export const BOARD_COLUMN_MAX = 50; // cards shown per board column; the rest are one click away in History
const MAILED_WINDOW_DAYS = 30;
const LOW_BALANCE_LETTERS = 5;

export const DASH_CSS = `
.dash-sec { display: grid; gap: 12px; min-width: 0; }
.dash-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 6px 16px; }
.dash-head a, .dash-more a, .dash-item .acts a, .dash-pager a, .dash-tools a.lnk { color: var(--green); font-weight: 600; font-size: .9rem; text-decoration: none; }
.dash-head a:hover, .dash-more a:hover, .dash-item .acts a:hover, .dash-pager a:hover, .dash-tools a.lnk:hover { text-decoration: underline; }
.dash-cta { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 14px 24px; border: 1px solid var(--green-line); background: var(--green-soft); border-radius: 12px; padding: 18px 20px; }
.dash-cta p { margin: 0; max-width: 62ch; } .dash-cta .t { font-weight: 600; font-size: 1.05rem; }
.dash-note { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 20px; border: 1px solid var(--rule); background: var(--warn-bg); border-radius: 12px; padding: 14px 18px; font-size: .95rem; }
.dash-note a { color: var(--ink); font-weight: 600; }
.dash-sub { display: block; color: var(--soft); font-size: .85rem; font-weight: 400; }
.dash-add { color: var(--ok); font-weight: 600; }
.dash-lede { margin: 0; color: var(--soft); max-width: 78ch; }
.dash-board { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; align-items: start; }
.dash-col { border: 1px solid var(--rule); border-radius: 12px; background: var(--tint); display: grid; min-width: 0; }
.dash-col h2 { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 13px 14px; border-bottom: 1px solid var(--rule); font-size: .95rem; }
.dash-count { font: 500 .78rem var(--f-mono); padding: 2px 9px; border-radius: 999px; background: var(--card); border: 1px solid var(--rule); color: var(--soft); }
.dash-list { list-style: none; margin: 0; padding: 10px; display: grid; gap: 8px; align-content: start; max-height: 640px; overflow-y: auto; }
.dash-item { border: 1px solid var(--rule); border-radius: 10px; background: var(--card); padding: 11px 12px; display: grid; gap: 3px; font-size: .9rem; min-width: 0; overflow-wrap: anywhere; }
.dash-item .t { color: var(--ink); font-weight: 600; text-decoration: none; } .dash-item .t:hover { color: var(--green); }
.dash-item .m { color: var(--soft); font-size: .85rem; }
.dash-item .acts { display: flex; flex-wrap: wrap; gap: 4px 14px; margin-top: 3px; }
.dash-none { margin: 0; padding: 16px 14px; color: var(--soft); font-size: .9rem; }
.dash-more { margin: 0; padding: 10px 14px; border-top: 1px solid var(--rule); font-size: .9rem; }
.dash-an { display: grid; grid-template-columns: minmax(0, 1fr) minmax(300px, 400px); gap: 12px; }
.dash-an .ac-stats { grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); }
.dash-an .ac-stat { align-content: center; }
.dash-chart { border: 1px solid var(--rule); border-radius: 12px; background: var(--card); padding: 16px 18px; display: grid; gap: 12px; min-width: 0; }
.dash-chart .k { font: 500 .74rem var(--f-mono); letter-spacing: .06em; text-transform: uppercase; color: var(--soft); }
.dash-bars { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px; align-items: end; }
.dash-bars li { display: grid; gap: 4px; justify-items: center; }
.dash-bars .n { font-size: .85rem; font-weight: 600; font-variant-numeric: tabular-nums; }
.dash-bars .bar { width: 100%; max-width: 44px; border-radius: 4px 4px 0 0; background: var(--green); }
.dash-bars .bar.zero { background: var(--rule); }
.dash-bars .mo { font: 500 .74rem var(--f-mono); color: var(--soft); border-top: 1px solid var(--rule); width: 100%; text-align: center; padding-top: 5px; }
.dash-filter { display: grid; grid-template-columns: minmax(180px, 2fr) repeat(4, minmax(120px, 1fr)); gap: 10px 12px; align-items: end; border: 1px solid var(--rule); border-radius: 12px; background: var(--card); padding: 14px 16px; }
.dash-filter label { display: grid; gap: 5px; font-weight: 600; font-size: .82rem; min-width: 0; }
.dash-filter input, .dash-filter select { font: inherit; font-size: 16px; padding: 9px 11px; border: 1px solid var(--rule); border-radius: 10px; background: var(--card); color: var(--ink); width: 100%; min-width: 0; height: 44px; box-sizing: border-box; }
.dash-filter .go { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; }
.dash-filter .go a { color: var(--soft); font-size: .9rem; }
.dash-tools { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; color: var(--soft); font-size: .9rem; }
.dash-ex { color: var(--soft); min-width: 200px; }
.dash-ex span { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; }
.dash-tn { font: 500 .78rem var(--f-mono); white-space: nowrap; font-weight: 500 !important; }
.dash-nw { white-space: nowrap; }
.dash-to { min-width: 170px; }
.ac-table.dash-w1 { min-width: 600px; } .ac-table.dash-w2 { min-width: 920px; }
.dash-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.dash-pager { display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: .9rem; color: var(--soft); }
.dash-pager .off { color: var(--faint); }
@media (max-width: 980px) { .dash-board { grid-template-columns: repeat(2, minmax(0, 1fr)); } .dash-an { grid-template-columns: 1fr; } .dash-filter { grid-template-columns: repeat(2, minmax(0, 1fr)); } .dash-filter .wide { grid-column: 1 / -1; } }
@media (max-width: 600px) { .dash-board { grid-template-columns: 1fr; } .dash-list { max-height: 420px; } }`;

const STYLE = `<style>${DASH_CSS}</style>`;

// ---------------------------------------------------------------------------------------------
// Dates. Rows come from Postgres as Date objects; strings (JSON, tests) are accepted too.
type When = Date | string | null | undefined;
function asDate(v: When): Date | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}
const DAY_FMT = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const SHOW_FMT = new Intl.DateTimeFormat("en-US", { timeZone: TZ, year: "numeric", month: "short", day: "numeric" });
/** The New York calendar day as YYYY-MM-DD, or "" when there is no date. */
export function nyDay(v: When): string {
  const d = asDate(v);
  if (!d) return "";
  const p = Object.fromEntries(DAY_FMT.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
const nyMonth = (v: When) => nyDay(v).slice(0, 7);
/** "Dec 28, 2026" in New York time, or a dash. */
export function showDate(v: When): string {
  const d = asDate(v);
  return d ? SHOW_FMT.format(d) : "—";
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// ---------------------------------------------------------------------------------------------
// What an order is, in the customer's words.
export type DashStatus = "unpaid" | "waiting" | "printing" | "mailed" | "delivered" | "refunded" | "cancelled";
const STATUS_WORDS: Record<DashStatus, string> = {
  unpaid: "Not paid yet",
  waiting: "Waiting for approval",
  printing: "Printing",
  mailed: "Mailed",
  delivered: "Delivered",
  refunded: "Refunded",
  cancelled: "Cancelled",
};
const STATUS_PILL: Record<DashStatus, string> = { unpaid: "", waiting: " review", printing: " printing", mailed: " mailed", delivered: " delivered", refunded: " bad", cancelled: " bad" };

export function dashStatus(o: Pick<OrderRow, "status" | "delivered_at">): DashStatus {
  switch (o.status) {
    case "awaiting_payment": return "unpaid";
    case "paid": return "waiting";
    case "printing": return "printing";
    case "mailed": return o.delivered_at ? "delivered" : "mailed";
    case "refunded": return "refunded";
    default: return "cancelled";
  }
}
export const statusWords = (o: Pick<OrderRow, "status" | "delivered_at">) => STATUS_WORDS[dashStatus(o)];
const pill = (o: OrderRow) => `<span class="ac-pill${STATUS_PILL[dashStatus(o)]}">${STATUS_WORDS[dashStatus(o)]}</span>`;

const productName = (o: OrderRow) => PRODUCTS[o.product]?.name ?? "Mail";
const what = (o: OrderRow) => `${productName(o)}${o.express ? " · Express" : ""}`;
const toName = (o: OrderRow) => String(o.to_address?.name ?? "").trim() || "No name";
const cityState = (o: OrderRow) => [o.to_address?.city, o.to_address?.state].map((s) => String(s ?? "").trim()).filter(Boolean).join(", ");
const orderHref = (o: OrderRow) => `/o/${encodeURIComponent(o.id)}`;
const trackHref = (n: string) => `https://tools.usps.com/go/TrackConfirmAction?tLabels=${encodeURIComponent(n)}`;
// Money that counts as spent: paid at some point and not given back.
const spent = (o: OrderRow) => Boolean(o.paid_at) && o.status !== "refunded" && o.status !== "cancelled";
const sum = (list: OrderRow[]) => list.reduce((n, o) => n + (Number(o.price_cents) || 0), 0);
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
// "$25" for whole dollars, "$1.25" otherwise.
const usdShort = (cents: number) => (cents % 100 === 0 ? `$${cents / 100}` : usd(cents));

/** The words of the piece: the letter's text, the postcard's message, or its headline. Formatting tags removed. */
export function orderText(o: Pick<OrderRow, "content">): string {
  const c = (o.content ?? {}) as Record<string, unknown>;
  if (c.pdf_url) return "PDF letter";
  const raw = [c.body, c.message, c.front_headline].find((v) => typeof v === "string" && v.trim()) as string | undefined;
  return (raw ?? "").replace(/<\/?[biu]>/g, "").replace(/\s+/g, " ").trim();
}
function excerpt(o: Pick<OrderRow, "content">, max: number): string {
  const t = orderText(o);
  return t.length > max ? `${t.slice(0, max).trimEnd()}…` : t;
}

// ---------------------------------------------------------------------------------------------
// Overview
export function overviewTab(a: Account, orders: OrderRow[], entries: WalletEntry[], now: Date = new Date()): string {
  const month = nyMonth(now);
  const waiting = orders.filter((o) => o.status === "paid").length;
  const printing = orders.filter((o) => o.status === "printing").length;
  const mailedMonth = orders.filter((o) => o.status === "mailed" && nyMonth(o.mailed_at) === month).length;
  const spentMonth = sum(orders.filter((o) => spent(o) && nyMonth(o.paid_at) === month));
  const letters = lettersFor(a.balance_cents);
  const monthName = MONTHS[Number(month.slice(5, 7)) - 1] ?? "";

  let notice = "";
  if (a.plan_status === "past_due") {
    notice = `<div class="dash-note" role="status"><span><b>Your last plan payment didn't go through.</b> Update your card so your balance keeps topping up each month.</span><a class="btn" href="/account/billing">Go to Billing</a></div>`;
  } else if (a.plan_status !== "active") {
    notice = `<div class="dash-cta">
      <p><span class="t">Start the ${esc(PLAN.name)} plan</span><br><span class="soft">${usdShort(PLAN.monthlyCents)} a month adds ${usdShort(PLAN.monthlyCents)} to your balance, enough for ${PLAN.letters} letters at ${usd(PLAN.letterCents)} each.</span></p>
      <a class="btn green" href="/account/billing">Start the ${esc(PLAN.name)} plan</a>
    </div>`;
  } else if (a.balance_cents < LOW_BALANCE_LETTERS * PLAN.letterCents) {
    notice = `<div class="dash-note" role="status"><span><b>Your balance is low.</b> ${usd(a.balance_cents)} pays for ${plural(letters, "more letter")}.</span><a href="/account/billing">Add to your balance in Billing</a></div>`;
  }

  const stats = `<div class="ac-stats">
    <div class="ac-stat"><span class="k">Balance</span><span class="v">${usd(a.balance_cents)}</span><span class="s">${plural(letters, "letter")} at ${usd(PLAN.letterCents)}</span></div>
    <div class="ac-stat"><span class="k">Waiting for approval</span><span class="v">${waiting}</span><span class="s">Paid, being checked</span></div>
    <div class="ac-stat"><span class="k">Printing</span><span class="v">${printing}</span><span class="s">Approved</span></div>
    <div class="ac-stat"><span class="k">Mailed this month</span><span class="v">${mailedMonth}</span><span class="s">${monthName ? `In ${monthName}` : ""}</span></div>
    <div class="ac-stat"><span class="k">Spent this month</span><span class="v">${usd(spentMonth)}</span><span class="s">From your balance</span></div>
  </div>`;

  const recent = orders.slice(0, 8);
  const mail = recent.length
    ? `<div class="ac-table-wrap"><table class="ac-table dash-w1">
        <thead><tr><th scope="col">To</th><th scope="col">What</th><th scope="col">Status</th><th scope="col">Date</th><th scope="col" class="num">Cost</th></tr></thead>
        <tbody>${recent
          .map(
            (o) => `<tr><td class="dash-to"><a href="${esc(orderHref(o))}">${esc(toName(o))}</a><span class="dash-sub">${esc(cityState(o))}</span></td>
          <td>${esc(what(o))}</td><td>${pill(o)}</td><td class="dash-nw">${showDate(o.created_at)}</td><td class="num">${usd(o.price_cents)}</td></tr>`,
          )
          .join("")}</tbody>
      </table></div>`
    : `<div class="ac-empty"><span>You haven't sent any mail yet.</span><a class="btn green" href="/account/send">Send your first letter</a></div>`;

  const lastEntries = entries.slice(0, 6);
  const activity = lastEntries.length
    ? `<div class="ac-table-wrap"><table class="ac-table">
        <thead><tr><th scope="col">Date</th><th scope="col">What</th><th scope="col" class="num">Amount</th></tr></thead>
        <tbody>${lastEntries
          .map((e) => `<tr><td class="dash-nw">${showDate(e.at)}</td><td>${esc(e.note || ENTRY_WORDS[e.kind] || "Balance change")}</td><td class="num">${e.cents > 0 ? `<span class="dash-add">+${usd(e.cents)}</span>` : usd(e.cents)}</td></tr>`)
          .join("")}</tbody>
      </table></div>`
    : `<div class="ac-empty"><span>Nothing has been added to or paid from your balance yet.</span></div>`;

  return `${STYLE}${notice}${stats}
  <div class="dash-sec"><div class="dash-head"><h2>Recent mail</h2>${orders.length ? `<a href="/account/history">See all mail in History</a>` : ""}</div>${mail}</div>
  <div class="dash-sec"><div class="dash-head"><h2>Recent balance activity</h2><a href="/account/billing">See all in Billing</a></div>${activity}</div>`;
}
const ENTRY_WORDS: Record<string, string> = { plan: "Monthly plan", topup: "Added to balance", order: "Mail paid", refund: "Refund", adjust: "Adjustment" };

// ---------------------------------------------------------------------------------------------
// Mail: the board
function boardItem(o: OrderRow, dateLine: string, links: string): string {
  const place = cityState(o);
  return `<li class="dash-item"><a class="t" href="${esc(orderHref(o))}">${esc(toName(o))}</a>
    ${place ? `<span class="m">${esc(place)}</span>` : ""}<span class="m">${esc(what(o))}</span><span class="m">${dateLine}</span>${links ? `<span class="acts">${links}</span>` : ""}</li>`;
}
function boardColumn(title: string, count: number, items: string[], none: string, more = ""): string {
  const shown = items.slice(0, BOARD_COLUMN_MAX);
  const extra = more || (items.length > shown.length ? `<a href="/account/history">See all in History</a>` : "");
  return `<div class="dash-col"><h2>${title}<span class="dash-count" aria-label="${count} ${count === 1 ? "piece" : "pieces"}">${count}</span></h2>
    ${shown.length ? `<ul class="dash-list">${shown.join("")}</ul>` : `<p class="dash-none">${none}</p>`}${extra ? `<p class="dash-more">${extra}</p>` : ""}</div>`;
}

export function mailTab(a: Account, orders: OrderRow[], now: Date = new Date()): string {
  void a;
  const unpaid = orders.filter((o) => o.status === "awaiting_payment");
  const waiting = orders.filter((o) => o.status === "paid");
  const printing = orders.filter((o) => o.status === "printing");
  const allMailed = orders.filter((o) => o.status === "mailed");
  const since = now.getTime() - MAILED_WINDOW_DAYS * 24 * 3600 * 1000;
  const mailed = allMailed
    .filter((o) => (asDate(o.mailed_at)?.getTime() ?? 0) >= since)
    .sort((x, y) => (asDate(y.mailed_at)?.getTime() ?? 0) - (asDate(x.mailed_at)?.getTime() ?? 0));

  // Unpaid pieces that share a cart become one card, placed where the cart's newest piece would be.
  const carts = new Map<string, OrderRow[]>();
  for (const o of unpaid) if (o.batch_id) carts.set(o.batch_id, [...(carts.get(o.batch_id) ?? []), o]);
  const done = new Set<string>();
  const unpaidItems: string[] = [];
  for (const o of unpaid) {
    const cart = o.batch_id ? carts.get(o.batch_id)! : [o];
    if (cart.length < 2) {
      unpaidItems.push(boardItem(o, `Created ${showDate(o.created_at)}`, `<a href="${esc(orderHref(o))}">Review and pay</a>`));
      continue;
    }
    if (done.has(o.batch_id!)) continue;
    done.add(o.batch_id!);
    const names = cart.slice(0, 2).map(toName).join(", ") + (cart.length > 2 ? ` and ${cart.length - 2} more` : "");
    const href = esc(`/b/${encodeURIComponent(o.batch_id!)}`);
    unpaidItems.push(`<li class="dash-item"><a class="t" href="${href}">Cart: ${cart.length} pieces</a>
      <span class="m">To ${esc(names)}</span><span class="m">${usd(sum(cart))} in all</span><span class="m">Created ${showDate(o.created_at)}</span>
      <span class="acts"><a href="${href}">Review and pay for the cart</a></span></li>`);
  }

  const paidLine = (o: OrderRow) => `Paid ${showDate(o.paid_at ?? o.created_at)}`;
  const mailedItems = mailed.map((o) =>
    boardItem(
      o,
      o.delivered_at ? `Delivered ${showDate(o.delivered_at)}` : `Mailed ${showDate(o.mailed_at)}`,
      o.tracking_number ? `<a href="${esc(trackHref(o.tracking_number))}" target="_blank" rel="noopener">Track<span class="m"> with USPS</span></a>` : "",
    ),
  );
  const mailedMore = allMailed.length > Math.min(mailed.length, BOARD_COLUMN_MAX) ? `<a href="/account/history?status=mailed">See all in History</a>` : "";

  return `${STYLE}<p class="dash-lede">Mail you pay for waits here until a person at Sendpaper checks it, usually within one business day. Then it prints and goes in the mail.</p>
  <div class="dash-board">
    ${boardColumn("Not paid yet", unpaid.length, unpaidItems, `Nothing is waiting to be paid. <a href="/account/send">Send mail</a>`)}
    ${boardColumn("Waiting for approval", waiting.length, waiting.map((o) => boardItem(o, paidLine(o), "")), "Nothing is waiting for a check right now.")}
    ${boardColumn("Printing", printing.length, printing.map((o) => boardItem(o, paidLine(o), "")), "Nothing is printing right now.")}
    ${boardColumn("Mailed", mailed.length, mailedItems, `Nothing was mailed in the last ${MAILED_WINDOW_DAYS} days.`, mailedMore)}
  </div>
  <p class="dash-lede">Mailed shows the last ${MAILED_WINDOW_DAYS} days. Everything you've sent is in <a href="/account/history">History</a>.</p>`;
}

// ---------------------------------------------------------------------------------------------
// History: filters
export type HistoryQuery = { q?: string; status?: string; kind?: string; from?: string; to?: string; page?: string };

const STATUS_OPTIONS: [string, string][] = [["", "All"], ["unpaid", "Not paid yet"], ["waiting", "Waiting for approval"], ["printing", "Printing"], ["mailed", "Mailed"], ["delivered", "Delivered"], ["refunded", "Refunded"]];
const KIND_OPTIONS: [string, string][] = [["", "All"], ["letter", "Letters"], ["certified", "Certified letters"], ["postcard", "Postcards"]];
const str = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 200) : "");
function day(v: unknown): string {
  const s = str(v);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return "";
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s ? s : "";
}
/** The query with every unusable value dropped, so the form, the links and the filter all agree. */
export function cleanHistoryQuery(q: HistoryQuery | null | undefined): { q: string; status: string; kind: string; from: string; to: string } {
  const src = (q ?? {}) as Record<string, unknown>;
  const status = str(src.status), kind = str(src.kind);
  let from = day(src.from), to = day(src.to);
  if (from && to && from > to) [from, to] = [to, from];
  return {
    q: str(src.q),
    status: STATUS_OPTIONS.some(([v]) => v && v === status) ? status : "",
    kind: KIND_OPTIONS.some(([v]) => v && v === kind) ? kind : "",
    from,
    to,
  };
}
function matchesStatus(o: OrderRow, status: string) {
  const s = dashStatus(o);
  return status === "mailed" ? s === "mailed" || s === "delivered" : s === status; // delivered mail was mailed too
}
function matchesKind(o: OrderRow, kind: string) {
  if (kind === "certified") return Boolean(EXTRA_SERVICE[o.product]);
  if (kind === "letter") return isLetter(o.product) && !EXTRA_SERVICE[o.product];
  return !isLetter(o.product);
}
function haystack(o: OrderRow) {
  const t = o.to_address ?? ({} as OrderRow["to_address"]);
  const c = (o.content ?? {}) as Record<string, unknown>;
  return [t.name, t.city, t.state, t.zip, o.id, o.tracking_number, c.body, c.message, c.front_headline]
    .filter((v) => typeof v === "string")
    .join(" ")
    .toLowerCase();
}

export function filterHistory(orders: OrderRow[], q: HistoryQuery): OrderRow[] {
  const f = cleanHistoryQuery(q);
  const words = f.q.toLowerCase().split(/\s+/).filter(Boolean);
  return orders.filter((o) => {
    if (f.status && !matchesStatus(o, f.status)) return false;
    if (f.kind && !matchesKind(o, f.kind)) return false;
    if (f.from || f.to) {
      const d = nyDay(o.created_at);
      if (!d || (f.from && d < f.from) || (f.to && d > f.to)) return false;
    }
    if (words.length) {
      const hay = haystack(o);
      if (!words.every((w) => hay.includes(w))) return false;
    }
    return true;
  });
}

/** Which rows a page shows. `page` is 1-based; junk means 1, and a page past the end means the last page. */
export function pageOf(total: number, page: unknown, size = HISTORY_PAGE_SIZE) {
  const pages = Math.max(1, Math.ceil(total / size));
  const s = str(page);
  const n = /^\d{1,6}$/.test(s) ? Number(s) : 1;
  const current = Math.min(Math.max(1, n), pages);
  const start = (current - 1) * size;
  return { page: current, pages, start, end: Math.min(start + size, total) };
}

/** Pieces paid for in each of the last six New York calendar months, oldest first. Refunded pieces don't count. */
export function monthlyCounts(orders: OrderRow[], now: Date = new Date()): { key: string; label: string; year: number; count: number }[] {
  const [y, m] = nyDay(now).split("-").map(Number);
  const out: { key: string; label: string; year: number; count: number }[] = [];
  for (let i = 5; i >= 0; i--) {
    const idx = y * 12 + (m - 1) - i;
    const year = Math.floor(idx / 12), mon = idx % 12;
    out.push({ key: `${year}-${String(mon + 1).padStart(2, "0")}`, label: MONTHS[mon], year, count: 0 });
  }
  const by = new Map(out.map((b) => [b.key, b]));
  for (const o of orders) if (spent(o)) { const b = by.get(nyMonth(o.paid_at)); if (b) b.count++; }
  return out;
}

function historyLink(path: string, f: ReturnType<typeof cleanHistoryQuery>, page?: number) {
  const p = new URLSearchParams();
  for (const k of ["q", "status", "kind", "from", "to"] as const) if (f[k]) p.set(k, f[k]);
  if (page && page > 1) p.set("page", String(page));
  const qs = p.toString();
  return esc(qs ? `${path}?${qs}` : path);
}

export function historyTab(a: Account, orders: OrderRow[], q: HistoryQuery, now: Date = new Date()): string {
  void a;
  if (!orders.length) {
    return `${STYLE}<div class="ac-empty"><span>You haven't sent any mail yet. Everything you send will be listed here.</span><a class="btn green" href="/account/send">Send your first letter</a></div>`;
  }
  const f = cleanHistoryQuery(q);
  const filtered = Boolean(f.q || f.status || f.kind || f.from || f.to);

  // Totals and the chart always cover every order, not the filtered list.
  const paid = orders.filter(spent);
  const sent = orders.filter((o) => o.status === "mailed").length;
  const total = sum(paid);
  const months = monthlyCounts(orders, now);
  const peak = Math.max(1, ...months.map((b) => b.count));
  const chartWords = months.map((b) => `${b.label} ${b.year}: ${b.count}`).join(", ");
  const analytics = `<div class="dash-sec" role="group" aria-label="Totals">
    <div class="dash-an">
      <div class="ac-stats">
        <div class="ac-stat"><span class="k">Pieces sent</span><span class="v">${sent.toLocaleString("en-US")}</span><span class="s">All time, mailed</span></div>
        <div class="ac-stat"><span class="k">Total spend</span><span class="v">${usd(total)}</span><span class="s">All time, ${plural(paid.length, "piece")} paid</span></div>
        <div class="ac-stat"><span class="k">Average cost</span><span class="v">${paid.length ? usd(Math.round(total / paid.length)) : "—"}</span><span class="s">Per piece paid</span></div>
      </div>
      <div class="dash-chart"><span class="k" id="dash-chart-t">Pieces paid for each month</span>
        <ol class="dash-bars" aria-labelledby="dash-chart-t" title="${esc(chartWords)}">${months
          .map((b) => `<li><span class="n">${b.count}</span><span class="bar${b.count ? "" : " zero"}" style="height:${b.count ? Math.max(4, Math.round((b.count / peak) * 84)) : 2}px" aria-hidden="true"></span><span class="mo">${b.label}<span class="dash-sr"> ${b.year}</span></span></li>`)
          .join("")}</ol>
      </div>
    </div>
    ${filtered ? `<p class="dash-lede">These totals cover all of your mail, not only the filtered list below.</p>` : ""}
  </div>`;

  const opt = (list: [string, string][], cur: string) => list.map(([v, l]) => `<option value="${v}"${v === cur ? " selected" : ""}>${l}</option>`).join("");
  const form = `<form class="dash-filter" method="get" action="/account/history" role="search" aria-label="Filter your mail">
    <label class="wide">Search<input type="search" name="q" value="${esc(f.q)}" placeholder="Name, city, ZIP, tracking number or words" maxlength="200"></label>
    <label>Status<select name="status">${opt(STATUS_OPTIONS, f.status)}</select></label>
    <label>Kind<select name="kind">${opt(KIND_OPTIONS, f.kind)}</select></label>
    <label>Created from<input type="date" name="from" value="${esc(f.from)}"></label>
    <label>Created to<input type="date" name="to" value="${esc(f.to)}"></label>
    <div class="go"><button class="btn" type="submit">Show</button>${filtered ? `<a href="/account/history">Clear filters</a>` : ""}</div>
  </form>`;

  const rows = filterHistory(orders, f);
  const pg = pageOf(rows.length, (q as Record<string, unknown> | null | undefined)?.page);
  const shown = rows.slice(pg.start, pg.end);
  const csv = `<a class="lnk" href="${historyLink("/account/history.csv", f)}">Export CSV${filtered ? " of this list" : ""}</a>`;

  if (!rows.length) {
    return `${STYLE}${analytics}<div class="dash-sec"><div class="dash-head"><h2>All mail</h2></div>${form}
      <div class="ac-empty"><span>No mail matches these filters.</span><a class="btn alt" href="/account/history">Clear filters</a></div></div>`;
  }

  const table = `<div class="ac-table-wrap"><table class="ac-table dash-w2">
    <thead><tr><th scope="col">Date</th><th scope="col">To</th><th scope="col">What</th><th scope="col">Text</th><th scope="col">Status</th><th scope="col">Tracking</th><th scope="col" class="num">Cost</th></tr></thead>
    <tbody>${shown
      .map((o) => {
        const text = excerpt(o, 80);
        return `<tr><td class="dash-nw">${showDate(o.created_at)}</td>
        <td class="dash-to"><a href="${esc(orderHref(o))}">${esc(toName(o))}</a><span class="dash-sub">${esc(cityState(o))}</span></td>
        <td>${esc(what(o))}</td><td class="dash-ex"><span>${text ? esc(text) : "—"}</span></td><td>${pill(o)}</td>
        <td>${o.tracking_number ? `<a class="dash-tn" href="${esc(trackHref(o.tracking_number))}" target="_blank" rel="noopener" title="Track at USPS">${esc(o.tracking_number)}</a>` : "—"}</td>
        <td class="num">${usd(o.price_cents)}</td></tr>`;
      })
      .join("")}</tbody>
  </table></div>`;

  const pager =
    pg.pages > 1
      ? `<nav class="dash-pager" aria-label="Pages">
      ${pg.page > 1 ? `<a href="${historyLink("/account/history", f, pg.page - 1)}" rel="prev">← Previous page</a>` : `<span class="off">← Previous page</span>`}
      <span>Page ${pg.page} of ${pg.pages}</span>
      ${pg.page < pg.pages ? `<a href="${historyLink("/account/history", f, pg.page + 1)}" rel="next">Next page →</a>` : `<span class="off">Next page →</span>`}
    </nav>`
      : "";

  return `${STYLE}${analytics}<div class="dash-sec"><div class="dash-head"><h2>All mail</h2></div>${form}
    <div class="dash-tools"><span>Showing ${(pg.start + 1).toLocaleString("en-US")}–${pg.end.toLocaleString("en-US")} of ${rows.length.toLocaleString("en-US")}</span>${csv}</div>
    ${table}${pager}</div>`;
}

// ---------------------------------------------------------------------------------------------
// CSV export (RFC 4180). A cell a spreadsheet would run as a formula gets a leading apostrophe.
export function csvCell(v: unknown): string {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const CSV_HEAD = ["order_id", "created", "status", "product", "recipient_name", "line1", "line2", "city", "state", "zip", "express", "tracking_number", "paid", "mailed", "delivered", "cost_usd", "text_excerpt"];

export function historyCsv(orders: OrderRow[]): string {
  const lines = [CSV_HEAD.join(",")];
  for (const o of orders) {
    const t = (o.to_address ?? {}) as Record<string, unknown>;
    lines.push(
      [
        o.id, nyDay(o.created_at), statusWords(o), productName(o), t.name, t.line1, t.line2, t.city, t.state, t.zip,
        o.express ? "yes" : "no", o.tracking_number, nyDay(o.paid_at), nyDay(o.mailed_at), nyDay(o.delivered_at),
        ((Number(o.price_cents) || 0) / 100).toFixed(2), orderText(o).slice(0, 200),
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return lines.join("\r\n") + "\r\n";
}

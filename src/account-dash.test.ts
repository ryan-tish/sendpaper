// Tests for the business dashboard tabs (account-dash.ts). Every name and address here is invented.
import assert from "node:assert/strict";
import { test } from "node:test";
import { PLAN, type Account, type WalletEntry } from "./accounts.ts";
import type { OrderRow } from "./orders.ts";
import {
  BOARD_COLUMN_MAX, cleanHistoryQuery, csvCell, dashStatus, filterHistory, historyCsv, historyTab, mailTab, monthlyCounts, nyDay, orderText,
  overviewTab, pageOf, showDate, statusWords,
} from "./account-dash.ts";

const NOW = new Date("2026-12-28T17:00:00Z"); // noon in New York
const HOSTILE = "<script>alert(1)</script>";

function account(over: Partial<Account> = {}): Account {
  return {
    id: "acct_test1", email: "owner@example.com", company: "Oak Street Dental", password_hash: "", balance_cents: 2500, from_address: null,
    stripe_customer: null, stripe_subscription: null, plan_status: "active", plan_renews_at: null, plan_cancels: false, api_key_hint: null,
    billing_synced_at: null, created_at: new Date("2026-11-01T15:00:00Z"), deleted_at: null, ...over,
  };
}
let seq = 0;
function order(over: Partial<OrderRow> = {}): OrderRow {
  seq++;
  return {
    id: `ord_test${seq}`, product: "letter", status: "paid",
    to_address: { name: "Sam Rivera", line1: "12 Oak St", city: "Austin", state: "TX", zip: "78701" } as OrderRow["to_address"],
    from_address: { name: "Oak Street Dental", line1: "400 Elm Ave", city: "Denver", state: "CO", zip: "80202" } as OrderRow["from_address"],
    content: { body: "Dear Sam, your next cleaning is due." }, price_cents: 125, customer_email: null, source: "web", client: null, idempotency_key: null,
    stripe_session: null, stripe_payment: null, operator_note: null, events: [], created_at: new Date("2026-12-20T15:00:00Z"),
    paid_at: new Date("2026-12-20T15:05:00Z"), mailed_at: null, print_provider: null, print_id: null, print_status: null, print_error: null,
    free_offer: false, discount_cents: 0, express: false, batch_id: null, analytics_id: null, utm: null, is_test: false, tracking_number: null,
    delivered_at: null, ...over,
  };
}
const entry = (over: Partial<WalletEntry> = {}): WalletEntry => ({ id: "1", account_id: "acct_test1", at: new Date("2026-12-01T15:00:00Z"), cents: 2500, kind: "plan", ref: "in_1", note: "Business plan, December", ...over });
const count = (html: string, needle: string) => html.split(needle).length - 1;
// The part of the board that belongs to one column.
function column(html: string, title: string) {
  const start = html.indexOf(`<h2>${title}<`);
  assert.ok(start >= 0, `column ${title} exists`);
  const end = html.indexOf('<div class="dash-col">', start);
  return html.slice(start, end < 0 ? undefined : end);
}

test("dates are New York calendar days", () => {
  assert.equal(nyDay(new Date("2026-12-01T03:30:00Z")), "2026-11-30"); // 10:30pm on Nov 30 in New York
  assert.equal(nyDay("2026-12-01T05:00:00Z"), "2026-12-01");
  assert.equal(nyDay(null), "");
  assert.equal(nyDay("not a date"), "");
  assert.equal(showDate(new Date("2026-12-28T17:00:00Z")), "Dec 28, 2026");
  assert.equal(showDate(new Date("2027-01-01T02:00:00Z")), "Dec 31, 2026");
  assert.equal(showDate(null), "—");
});

test("statuses use the customer's words", () => {
  assert.equal(statusWords(order({ status: "awaiting_payment" })), "Not paid yet");
  assert.equal(statusWords(order({ status: "paid" })), "Waiting for approval");
  assert.equal(statusWords(order({ status: "printing" })), "Printing");
  assert.equal(statusWords(order({ status: "mailed" })), "Mailed");
  assert.equal(statusWords(order({ status: "mailed", delivered_at: new Date() })), "Delivered");
  assert.equal(statusWords(order({ status: "refunded" })), "Refunded");
  assert.equal(statusWords(order({ status: "cancelled" })), "Cancelled");
  assert.equal(dashStatus(order({ status: "paid", delivered_at: new Date() })), "waiting"); // delivered only counts once mailed
});

test("a hostile name is escaped in every tab", () => {
  const a = account({ company: HOSTILE });
  const evil = { name: HOSTILE, line1: "1 <b>Main</b>", city: '"><img src=x onerror=alert(1)>', state: "TX", zip: "78701" } as OrderRow["to_address"];
  const orders = [
    order({ status: "awaiting_payment", to_address: evil, content: { body: HOSTILE }, id: 'ord_"x<y' }),
    order({ status: "awaiting_payment", to_address: evil, batch_id: "bat_<1>" }),
    order({ status: "awaiting_payment", to_address: evil, batch_id: "bat_<1>" }),
    order({ status: "paid", to_address: evil, content: { message: HOSTILE }, product: "postcard_4x6" }),
    order({ status: "printing", to_address: evil }),
    order({ status: "mailed", to_address: evil, mailed_at: new Date("2026-12-22T15:00:00Z"), tracking_number: '9407"><script>x</script>' }),
  ];
  const pages = [
    overviewTab(a, orders, [entry({ note: HOSTILE })], NOW),
    mailTab(a, orders, NOW),
    historyTab(a, orders, {}, NOW),
    historyTab(a, orders, { q: HOSTILE, from: '"><script>', status: "<script>", page: "<script>" }, NOW),
    historyTab(a, orders, { q: '"><script>alert(2)</script>' }, NOW),
  ];
  for (const html of pages) {
    assert.ok(!/<script/i.test(html), "no script tag reaches the page");
    assert.ok(!/<img/i.test(html), "no injected tag reaches the page");
  }
  assert.ok(pages[0].includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(pages[1].includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(pages[2].includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(pages[1].includes("/b/bat_%3C1%3E"), "the cart link is encoded");
  assert.ok(pages[4].includes('value="&quot;&gt;&lt;script&gt;alert(2)&lt;/script&gt;"'), "the search box keeps what was typed, escaped");
  assert.ok(pages[2].includes('href="/o/ord_%22x%3Cy"'), "the order link is encoded");
});

test("overview: tiles count this month in New York", () => {
  const orders = [
    order({ status: "paid" }),
    order({ status: "paid" }),
    order({ status: "printing" }),
    order({ status: "mailed", mailed_at: new Date("2026-12-03T15:00:00Z"), paid_at: new Date("2026-12-02T15:00:00Z"), price_cents: 999 }),
    // Mailed at 11pm New York time on Nov 30: UTC says December, New York says November.
    order({ status: "mailed", mailed_at: new Date("2026-12-01T04:00:00Z"), paid_at: new Date("2026-11-29T15:00:00Z"), price_cents: 5000 }),
    order({ status: "refunded", paid_at: new Date("2026-12-05T15:00:00Z"), price_cents: 7000 }),
    order({ status: "awaiting_payment", paid_at: null, price_cents: 3000 }),
  ];
  const html = overviewTab(account(), orders, [entry()], NOW);
  const tile = (k: string) => new RegExp(`<span class="k">${k}</span><span class="v">([^<]*)</span>`).exec(html)?.[1];
  assert.equal(tile("Balance"), "$25.00");
  assert.ok(html.includes("20 letters at $1.25"));
  assert.equal(tile("Waiting for approval"), "2");
  assert.equal(tile("Printing"), "1");
  assert.equal(tile("Mailed this month"), "1");
  assert.equal(tile("Spent this month"), "$13.74"); // 3 × $1.25 + $9.99; the refund, the draft and November are left out
  assert.ok(html.includes('<span class="dash-add">+$25.00</span>'));
  assert.ok(html.includes('href="/account/history"') && html.includes('href="/account/billing"'));
});

test("overview: plan call-to-action, low balance and empty states", () => {
  const none = overviewTab(account({ plan_status: "none", balance_cents: 0 }), [], [], NOW);
  assert.ok(none.includes(`Start the ${PLAN.name} plan`));
  assert.ok(none.includes(`$25 a month adds $25 to your balance, enough for ${PLAN.letters} letters at $1.25 each`));
  assert.ok(none.indexOf("dash-cta") < none.indexOf("ac-stats"), "the call-to-action comes first");
  assert.ok(none.includes("Send your first letter") && none.includes('href="/account/send"'));
  assert.ok(none.includes("0 letters at $1.25"));
  assert.ok(!none.includes("See all mail in History"));

  const low = DASH_ONLY(overviewTab(account({ balance_cents: 500 }), [order()], [], NOW));
  assert.ok(low.includes("Your balance is low") && low.includes("4 more letters"));
  assert.ok(!low.includes("dash-cta"));
  const one = overviewTab(account({ balance_cents: 125 }), [order()], [], NOW);
  assert.ok(one.includes("1 more letter.") && one.includes("1 letter at $1.25"));

  const fine = DASH_ONLY(overviewTab(account({ balance_cents: 625 }), [order()], [], NOW));
  assert.ok(!fine.includes("Your balance is low") && !fine.includes("dash-cta"));

  const due = overviewTab(account({ plan_status: "past_due" }), [order()], [], NOW);
  assert.ok(due.includes("payment didn't go through") && due.includes('href="/account/billing"'));
});

test("overview: shows the 8 newest pieces and the 6 newest balance entries", () => {
  const orders = Array.from({ length: 12 }, (_, i) => order({ to_address: { name: `Person ${i}`, line1: "1 A St", city: "Reno", state: "NV", zip: "89501" } as OrderRow["to_address"] }));
  const entries = Array.from({ length: 9 }, (_, i) => entry({ id: String(i), note: `Entry ${i}`, cents: i % 2 ? -125 : 2500 }));
  const html = overviewTab(account(), orders, entries, NOW);
  assert.ok(html.includes("Person 7") && !html.includes("Person 8"));
  assert.ok(html.includes("Entry 5") && !html.includes("Entry 6"));
  assert.ok(html.includes("−$1.25"));
});

test("board: each status lands in its own column", () => {
  const to = (name: string) => ({ name, line1: "1 A St", city: "Boise", state: "ID", zip: "83702" }) as OrderRow["to_address"];
  const orders = [
    order({ status: "awaiting_payment", paid_at: null, to_address: to("Una Unpaid") }),
    order({ status: "paid", to_address: to("Wes Waiting"), express: true }),
    order({ status: "printing", to_address: to("Pia Printing") }),
    order({ status: "mailed", to_address: to("Max Mailed"), mailed_at: new Date("2026-12-20T15:00:00Z"), tracking_number: "9407100000000000000001", product: "letter_certified" }),
    order({ status: "mailed", to_address: to("Dee Delivered"), mailed_at: new Date("2026-12-10T15:00:00Z"), delivered_at: new Date("2026-12-14T15:00:00Z"), product: "letter_certified" }),
    order({ status: "mailed", to_address: to("Old Mailed"), mailed_at: new Date("2026-10-01T15:00:00Z") }),
    order({ status: "refunded", to_address: to("Rae Refunded") }),
    order({ status: "cancelled", to_address: to("Cal Cancelled") }),
  ];
  const html = mailTab(account(), orders, NOW);
  const cols = { unpaid: column(html, "Not paid yet"), waiting: column(html, "Waiting for approval"), printing: column(html, "Printing"), mailed: column(html, "Mailed") };
  assert.ok(html.indexOf("Not paid yet<") < html.indexOf("Waiting for approval<") && html.indexOf("Waiting for approval<") < html.indexOf("Printing<") && html.indexOf("Printing<") < html.indexOf("Mailed<"));
  assert.ok(cols.unpaid.includes("Una Unpaid") && cols.unpaid.includes("Review and pay") && cols.unpaid.includes("Created Dec 20, 2026"));
  assert.ok(cols.waiting.includes("Wes Waiting") && cols.waiting.includes("Letter · Express") && cols.waiting.includes("Paid Dec 20, 2026") && cols.waiting.includes("Boise, ID"));
  assert.ok(cols.printing.includes("Pia Printing"));
  assert.ok(cols.mailed.includes("Max Mailed") && cols.mailed.includes("Mailed Dec 20, 2026") && cols.mailed.includes("Certified letter"));
  assert.ok(cols.mailed.includes('href="https://tools.usps.com/go/TrackConfirmAction?tLabels=9407100000000000000001" target="_blank" rel="noopener"'));
  assert.ok(cols.mailed.includes("Dee Delivered") && cols.mailed.includes("Delivered Dec 14, 2026"));
  assert.ok(cols.mailed.indexOf("Max Mailed") < cols.mailed.indexOf("Dee Delivered"), "newest mailed first");
  assert.ok(!html.includes("Old Mailed"), "mail older than 30 days is left to History");
  assert.ok(cols.mailed.includes("See all in History"));
  assert.ok(!html.includes("Rae Refunded") && !html.includes("Cal Cancelled"));
  for (const [k, n] of [["unpaid", 1], ["waiting", 1], ["printing", 1], ["mailed", 2]] as const) assert.ok(cols[k].includes(`>${n}</span></h2>`), `${k} count`);
  for (const k of ["unpaid", "waiting", "printing", "mailed"] as const) for (const other of ["Una Unpaid", "Wes Waiting", "Pia Printing", "Max Mailed"]) {
    const own = { unpaid: "Una Unpaid", waiting: "Wes Waiting", printing: "Pia Printing", mailed: "Max Mailed" }[k];
    if (other !== own) assert.ok(!cols[k].includes(other), `${other} is not under ${k}`);
  }
  assert.ok(html.includes("usually within one business day"));
});

test("board: unpaid pieces in one cart become one card", () => {
  const to = (name: string) => ({ name, line1: "1 A St", city: "Tulsa", state: "OK", zip: "74103" }) as OrderRow["to_address"];
  const orders = [
    order({ status: "awaiting_payment", paid_at: null, batch_id: "bat_cart1", to_address: to("Ana Ortiz"), price_cents: 125 }),
    order({ status: "awaiting_payment", paid_at: null, batch_id: "bat_cart1", to_address: to("Ben Cho"), price_cents: 125 }),
    order({ status: "awaiting_payment", paid_at: null, batch_id: "bat_cart1", to_address: to("Cy Dunn"), price_cents: 999 }),
    order({ status: "awaiting_payment", paid_at: null, batch_id: "bat_alone", to_address: to("Lone Batch") }),
    order({ status: "awaiting_payment", paid_at: null, to_address: to("Solo Draft") }),
    order({ status: "paid", batch_id: "bat_cart1", to_address: to("Paid Already") }),
  ];
  const html = mailTab(account(), orders, NOW);
  const col = column(html, "Not paid yet");
  assert.equal(count(col, "Cart: 3 pieces"), 1);
  assert.equal(count(col, 'class="dash-item"'), 3, "one cart card and two single cards");
  assert.ok(col.includes('href="/b/bat_cart1"') && col.includes("Ana Ortiz, Ben Cho and 1 more") && col.includes("$12.49 in all"));
  assert.ok(col.includes("Lone Batch") && col.includes("Solo Draft") && !col.includes('href="/b/bat_alone"'));
  assert.equal(count(col, ">Review and pay<"), 2);
  assert.ok(col.includes(">5</span></h2>"), "the header counts pieces, not cards");
  assert.ok(column(html, "Waiting for approval").includes("Paid Already"));
});

test("board: empty columns say so, long columns are capped", () => {
  const empty = mailTab(account(), [], NOW);
  assert.ok(empty.includes("Nothing is waiting to be paid") && empty.includes("Nothing is waiting for a check") && empty.includes("Nothing is printing") && empty.includes("Nothing was mailed in the last 30 days"));
  assert.equal(count(DASH_ONLY(empty), "dash-list"), 0);
  const many = Array.from({ length: BOARD_COLUMN_MAX + 5 }, () => order({ status: "printing" }));
  const col = column(mailTab(account(), many, NOW), "Printing");
  assert.equal(count(col, 'class="dash-item"'), BOARD_COLUMN_MAX);
  assert.ok(col.includes(`>${BOARD_COLUMN_MAX + 5}</span></h2>`) && col.includes("See all in History"));
});
// The page without its <style> block (class names in the CSS would be counted otherwise).
function DASH_ONLY(html: string) {
  return html.replace(/<style>[^]*?<\/style>/, "");
}

test("filterHistory: search", () => {
  const a = order({ id: "ord_aaa111", to_address: { name: "Sam Rivera", line1: "12 Oak St", city: "Austin", state: "TX", zip: "78701" } as OrderRow["to_address"], content: { body: "Your invoice is <b>overdue</b>." } });
  const b = order({ id: "ord_bbb222", product: "postcard_4x6", to_address: { name: "Dana Lee", line1: "9 Pine Rd", city: "Salem", state: "OR", zip: "97301" } as OrderRow["to_address"], content: { message: "Happy birthday!", front_headline: "Cheers" }, tracking_number: "9407111122223333444455" });
  const all = [a, b];
  const ids = (q: Record<string, string>) => filterHistory(all, q).map((o) => o.id);
  assert.deepEqual(ids({ q: "sam" }), ["ord_aaa111"]);
  assert.deepEqual(ids({ q: "SALEM" }), ["ord_bbb222"]);
  assert.deepEqual(ids({ q: "tx" }), ["ord_aaa111"]);
  assert.deepEqual(ids({ q: "97301" }), ["ord_bbb222"]);
  assert.deepEqual(ids({ q: "ord_bbb" }), ["ord_bbb222"]);
  assert.deepEqual(ids({ q: "2222333" }), ["ord_bbb222"]);
  assert.deepEqual(ids({ q: "overdue" }), ["ord_aaa111"]);
  assert.deepEqual(ids({ q: "birthday" }), ["ord_bbb222"]);
  assert.deepEqual(ids({ q: "cheers" }), ["ord_bbb222"]);
  assert.deepEqual(ids({ q: "rivera austin" }), ["ord_aaa111"], "every word must match");
  assert.deepEqual(ids({ q: "rivera salem" }), []);
  assert.deepEqual(ids({ q: "   " }), ["ord_aaa111", "ord_bbb222"]);
  assert.deepEqual(ids({ q: "12 Oak" }), [], "the street line is not searched");
});

test("filterHistory: status and kind", () => {
  const all = [
    order({ id: "u", status: "awaiting_payment" }),
    order({ id: "w", status: "paid", product: "letter_certified" }),
    order({ id: "p", status: "printing", product: "postcard_6x9" }),
    order({ id: "m", status: "mailed", product: "letter_certified_rr" }),
    order({ id: "d", status: "mailed", delivered_at: new Date("2026-12-22T15:00:00Z"), product: "letter_certified" }),
    order({ id: "r", status: "refunded", product: "postcard_4x6" }),
  ];
  const ids = (q: Record<string, string>) => filterHistory(all, q).map((o) => o.id).join("");
  assert.equal(ids({ status: "unpaid" }), "u");
  assert.equal(ids({ status: "waiting" }), "w");
  assert.equal(ids({ status: "printing" }), "p");
  assert.equal(ids({ status: "mailed" }), "md");
  assert.equal(ids({ status: "delivered" }), "d");
  assert.equal(ids({ status: "refunded" }), "r");
  assert.equal(ids({ kind: "letter" }), "u");
  assert.equal(ids({ kind: "certified" }), "wmd");
  assert.equal(ids({ kind: "postcard" }), "pr");
  assert.equal(ids({ kind: "certified", status: "mailed" }), "md");
});

test("filterHistory: date range is inclusive, in New York days", () => {
  const all = [
    order({ id: "a", created_at: new Date("2026-12-01T04:30:00Z") }), // Nov 30, 11:30pm in New York
    order({ id: "b", created_at: new Date("2026-12-01T05:00:00Z") }), // Dec 1, midnight
    order({ id: "c", created_at: new Date("2026-12-11T04:59:00Z") }), // Dec 10, 11:59pm
    order({ id: "e", created_at: new Date("2026-12-11T05:00:00Z") }), // Dec 11
  ];
  const ids = (q: Record<string, string>) => filterHistory(all, q).map((o) => o.id).join("");
  assert.equal(ids({ from: "2026-12-01" }), "bce");
  assert.equal(ids({ to: "2026-11-30" }), "a");
  assert.equal(ids({ from: "2026-12-01", to: "2026-12-10" }), "bc");
  assert.equal(ids({ from: "2026-12-10", to: "2026-12-01" }), "bc", "a reversed range is read the right way round");
  assert.equal(ids({ from: "2026-12-10", to: "2026-12-10" }), "c");
});

test("filterHistory: junk input is ignored, never thrown on", () => {
  const all = [order({ id: "a" }), order({ id: "b", status: "mailed" })];
  const junk: unknown[] = [
    {}, null, undefined, { status: "nope" }, { kind: "parcel" }, { from: "yesterday", to: "2026-13-45" }, { from: "2026-02-30" }, { page: "-3" },
    { q: ["a", "b"], status: { x: 1 }, kind: 7, from: [], to: null }, { status: "__proto__" }, { status: "" },
  ];
  for (const q of junk) assert.equal(filterHistory(all, q as never).length, 2, JSON.stringify(q));
  assert.deepEqual(cleanHistoryQuery({ status: "nope", kind: "certified", from: "2026-02-30", to: "2026-12-01", q: "  hi  " }), { q: "hi", status: "", kind: "certified", from: "", to: "2026-12-01" });
  const broken = order({ id: "x", to_address: undefined as never, content: null as never, created_at: "garbage" as never });
  assert.equal(filterHistory([broken], { q: "x" }).length, 1);
  assert.equal(filterHistory([broken], { from: "2026-01-01" }).length, 0);
  assert.doesNotThrow(() => historyTab(account(), [broken], {}, NOW));
  assert.doesNotThrow(() => mailTab(account(), [broken], NOW));
  assert.doesNotThrow(() => overviewTab(account(), [broken], [], NOW));
  assert.doesNotThrow(() => historyCsv([broken]));
});

test("pagination math", () => {
  assert.deepEqual(pageOf(132, "1"), { page: 1, pages: 3, start: 0, end: 50 });
  assert.deepEqual(pageOf(132, "3"), { page: 3, pages: 3, start: 100, end: 132 });
  assert.deepEqual(pageOf(132, "99"), { page: 3, pages: 3, start: 100, end: 132 });
  for (const junk of ["0", "-1", "abc", "1.5", "", undefined, null, ["2"], "2; drop"]) assert.equal(pageOf(132, junk).page, 1, String(junk));
  assert.deepEqual(pageOf(0, "1"), { page: 1, pages: 1, start: 0, end: 0 });
  assert.deepEqual(pageOf(50, "2"), { page: 1, pages: 1, start: 0, end: 50 });
  assert.deepEqual(pageOf(51, "2"), { page: 2, pages: 2, start: 50, end: 51 });
});

test("history: table pages keep the filters, and the CSV link too", () => {
  const orders = Array.from({ length: 132 }, (_, i) => order({ id: `ord_n${i}`, to_address: { name: `Pat ${i}`, line1: "1 A St", city: "Mesa & Co", state: "AZ", zip: "85201" } as OrderRow["to_address"] }));
  const p1 = DASH_ONLY(historyTab(account(), orders, {}, NOW));
  assert.ok(p1.includes("Showing 1–50 of 132"));
  assert.equal(count(p1, "<tr><td"), 50);
  assert.ok(p1.includes('href="/account/history?page=2"') && p1.includes('<span class="off">← Previous page</span>'));
  assert.ok(p1.includes('href="/account/history.csv"'));
  assert.ok(p1.includes(">Pat 0<") && p1.includes(">Pat 49<") && !p1.includes(">Pat 50<"));
  assert.ok(!p1.includes("Clear filters"));

  const p3 = DASH_ONLY(historyTab(account(), orders, { q: "mesa & co", kind: "letter", page: "3" }, NOW));
  assert.ok(p3.includes("Showing 101–132 of 132"));
  assert.equal(count(p3, "<tr><td"), 32);
  assert.ok(p3.includes('href="/account/history?q=mesa+%26+co&amp;kind=letter&amp;page=2"'));
  assert.ok(p3.includes('<span class="off">Next page →</span>'));
  assert.ok(p3.includes('href="/account/history.csv?q=mesa+%26+co&amp;kind=letter"'), "the export keeps the filters and drops the page");
  assert.ok(p3.includes('value="mesa &amp; co"') && p3.includes('<option value="letter" selected>'));
  assert.ok(p3.includes("Clear filters") && p3.includes("not only the filtered list"));

  const small = DASH_ONLY(historyTab(account(), orders.slice(0, 3), { page: "junk" }, NOW));
  assert.ok(small.includes("Showing 1–3 of 3") && !small.includes("dash-pager"));
});

test("history: rows, excerpts and tracking", () => {
  const long = "Thank you for visiting us. ".repeat(10);
  const orders = [
    order({ content: { body: long }, status: "mailed", mailed_at: new Date("2026-12-21T15:00:00Z"), tracking_number: "9407100000000000000002", product: "letter_certified", price_cents: 999 }),
    order({ content: { pdf_url: "https://example.com/a.pdf", body: "" } }),
    order({ product: "postcard_6x9", content: { message: "See you <i>soon</i>\nat the shop" } }),
    order({ product: "postcard_4x6", content: { front_headline: "Grand opening" } }),
  ];
  const html = DASH_ONLY(historyTab(account(), orders, {}, NOW));
  for (const h of ["Date", "To", "What", "Text", "Status", "Tracking"]) assert.ok(html.includes(`<th scope="col">${h}</th>`), h);
  assert.ok(html.includes(`${long.slice(0, 80).trimEnd()}…`) && !html.includes(long.slice(0, 90)));
  assert.ok(html.includes(">PDF letter<") && html.includes(">See you soon at the shop<") && html.includes(">Grand opening<"));
  assert.ok(html.includes('href="https://tools.usps.com/go/TrackConfirmAction?tLabels=9407100000000000000002" target="_blank" rel="noopener"'));
  assert.ok(html.includes('<span class="ac-pill mailed">Mailed</span>') && html.includes('<span class="ac-pill review">Waiting for approval</span>'));
  assert.ok(html.includes('<td class="num">$9.99</td>'));
  assert.equal(orderText({ content: { body: "<b>Hi</b>  there" } }), "Hi there");
});

test("history: totals cover all mail, and the empty states differ", () => {
  const orders = [
    order({ status: "mailed", mailed_at: new Date("2026-12-21T15:00:00Z"), price_cents: 125 }),
    order({ status: "mailed", mailed_at: new Date("2026-12-21T15:00:00Z"), price_cents: 999 }),
    order({ status: "printing", price_cents: 125 }),
    order({ status: "refunded", price_cents: 5000 }),
    order({ status: "awaiting_payment", paid_at: null, price_cents: 3000 }),
  ];
  const tile = (html: string, k: string) => new RegExp(`<span class="k">${k}</span><span class="v">([^<]*)</span>`).exec(html)?.[1];
  for (const q of [{}, { q: "no such person anywhere" }]) {
    const html = historyTab(account(), orders, q, NOW);
    assert.equal(tile(html, "Pieces sent"), "2");
    assert.equal(tile(html, "Total spend"), "$12.49");
    assert.equal(tile(html, "Average cost"), "$4.16");
  }
  const noMatch = historyTab(account(), orders, { q: "no such person anywhere" }, NOW);
  assert.ok(noMatch.includes("No mail matches these filters") && noMatch.includes("Clear filters") && !noMatch.includes("<table"));
  assert.ok(noMatch.includes('action="/account/history"') && noMatch.includes('method="get"'));
  const none = historyTab(account(), [], { q: "x" }, NOW);
  assert.ok(none.includes("haven't sent any mail yet") && none.includes('href="/account/send"') && !none.includes("<form"));
  const unpaidOnly = historyTab(account(), [order({ status: "awaiting_payment", paid_at: null })], {}, NOW);
  assert.equal(tile(unpaidOnly, "Average cost"), "—");
});

test("monthly buckets: last six New York months, oldest first", () => {
  const orders = [
    order({ paid_at: new Date("2026-12-28T16:00:00Z") }),
    order({ paid_at: new Date("2026-12-01T05:00:00Z") }), // Dec 1, midnight in New York
    order({ paid_at: new Date("2026-12-01T04:59:00Z") }), // Nov 30
    order({ paid_at: new Date("2026-09-15T15:00:00Z") }),
    order({ paid_at: new Date("2026-07-01T04:00:00Z") }), // Jul 1, midnight (daylight time)
    order({ paid_at: new Date("2026-07-01T03:59:00Z") }), // Jun 30: before the window
    order({ paid_at: new Date("2026-12-10T15:00:00Z"), status: "refunded" }),
    order({ paid_at: null, status: "awaiting_payment" }),
  ];
  const got = monthlyCounts(orders, NOW);
  assert.deepEqual(got.map((b) => `${b.key}:${b.count}`), ["2026-07:1", "2026-08:0", "2026-09:1", "2026-10:0", "2026-11:1", "2026-12:2"]);
  assert.deepEqual(got.map((b) => b.label), ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]);
  // Across a new year, and at 11pm on Jan 31 in New York (already February in UTC).
  assert.deepEqual(monthlyCounts([], new Date("2027-02-01T04:00:00Z")).map((b) => b.key), ["2026-08", "2026-09", "2026-10", "2026-11", "2026-12", "2027-01"]);
  const html = historyTab(account(), orders, {}, NOW);
  assert.ok(html.includes('<span class="n">2</span>') && html.includes("Jul 2026: 1, Aug 2026: 0"));
  assert.equal(count(DASH_ONLY(html), 'class="mo"'), 6);
});

test("csv: header, rows, quoting and formula protection", () => {
  assert.equal(csvCell("plain"), "plain");
  assert.equal(csvCell('say "hi", ok'), '"say ""hi"", ok"');
  assert.equal(csvCell("two\nlines"), '"two\nlines"');
  assert.equal(csvCell('=HYPERLINK("http://evil.example","x")'), `"'=HYPERLINK(""http://evil.example"",""x"")"`);
  for (const bad of ["=1+1", "+1", "-1", "@SUM(A1)", "\tx", "\rx"]) assert.ok(csvCell(bad).replace(/^"/, "").startsWith("'"), JSON.stringify(bad));
  assert.equal(csvCell(null), "");

  const orders = [
    order({
      id: "ord_csv1", status: "mailed", product: "letter_certified", express: false, price_cents: 999, tracking_number: "9407100000000000000003",
      to_address: { name: '=HYPERLINK("http://evil.example","Click")', line1: "12 Oak St", line2: "Suite 4, Rear", city: "Austin", state: "TX", zip: "78701" } as OrderRow["to_address"],
      created_at: new Date("2026-12-01T04:30:00Z"), paid_at: new Date("2026-12-01T05:30:00Z"), mailed_at: new Date("2026-12-03T15:00:00Z"), delivered_at: new Date("2026-12-07T15:00:00Z"),
      content: { body: `Line one\r\nLine "two"\n${"x".repeat(300)}` },
    }),
    order({ id: "ord_csv2", status: "awaiting_payment", paid_at: null, express: true, price_cents: 125, content: { message: "-5 off, +1 free" }, product: "postcard_4x6", created_at: new Date("2026-12-20T15:00:00Z") }),
  ];
  const csv = historyCsv(orders);
  assert.ok(csv.endsWith("\r\n"));
  const lines = csv.split("\r\n");
  assert.equal(lines.length, 4, "header, two rows, and the empty piece after the last line end");
  assert.equal(lines[0], "order_id,created,status,product,recipient_name,line1,line2,city,state,zip,express,tracking_number,paid,mailed,delivered,cost_usd,text_excerpt");
  const text = `Line one Line "two" ${"x".repeat(300)}`.slice(0, 200);
  assert.equal(
    lines[1],
    `ord_csv1,2026-11-30,Delivered,Certified letter,"'=HYPERLINK(""http://evil.example"",""Click"")",12 Oak St,"Suite 4, Rear",Austin,TX,78701,no,9407100000000000000003,2026-12-01,2026-12-03,2026-12-07,9.99,"${text.replace(/"/g, '""')}"`,
  );
  assert.equal(lines[2], `ord_csv2,2026-12-20,Not paid yet,Postcard 4×6,Sam Rivera,12 Oak St,,Austin,TX,78701,yes,,,,,1.25,"'-5 off, +1 free"`);
  assert.ok(!/(^|,)"?=/m.test(csv), "no cell starts with =");
  assert.equal(historyCsv([]), `${lines[0]}\r\n`);
});

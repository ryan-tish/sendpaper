// Print fulfilment through PostGrid (https://api.postgrid.com/print-mail/v1), added 2026-10-02.
// The operator approves a paid order in /admin; we send PostGrid print-ready HTML and the addresses,
// then poll PostGrid's status to move the order from printing to mailed.
//
// Layout rules learned by probing the API (test mode):
// - Postcards: PostGrid prints the return address, recipient and postage on the RIGHT half of the back.
//   Our back HTML may only use the left half. Pages include a 0.125in bleed (6.25x4.25 / 9.25x6.25 / 11.25x6.25).
// - Letters: PostGrid prints both addresses in the top ~2.75in of page 1 (addressPlacement top_first_page)
//   and adds no margins. Anything overlapping that area is auto-cancelled with
//   cancellation.reason = "invalid_content".
import { BASE_URL, BRAND, env, EXTRA_SERVICE, isLetter, postcardSpec } from "./config.ts";
import { pool } from "./db.ts";
import { emailCustomer } from "./email.ts";
import { envelopeFrom, getOrder, PRINT_RESET_NOTE, printsInColor, setStatus, type OrderRow, type SenderAddress } from "./orders.ts";
import { esc, frontMarkup, letterParagraphs, messageMarkup } from "./render.ts";

const API = "https://api.postgrid.com/print-mail/v1";
export const postgridMode = () => (env.postgridKey.startsWith("live_") ? "live" : env.postgridKey ? "test" : "off");

const FONTS = `<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Caveat:wght@500;600&family=Source+Serif+4:opsz,wght@8..60,400;8..60,600&family=Inter:wght@400;600&display=swap" rel="stylesheet">`;

// Recipients are always US; a return address may carry `country` (absent = US, as on every order before 2026-10-31).
function contact(a: SenderAddress) {
  return {
    firstName: a.name,
    ...(a.company ? { companyName: a.company } : {}),
    addressLine1: a.line1,
    ...(a.line2 ? { addressLine2: a.line2 } : {}),
    city: a.city,
    ...(a.state ? { provinceOrState: a.state } : {}),
    ...(a.zip ? { postalOrZip: a.zip } : {}),
    countryCode: "country" in a && a.country ? a.country : "US",
  };
}

const absolute = (url: string) => (url.startsWith("/") ? `${BASE_URL}${url}` : url);

export function postcardHtml(o: OrderRow) {
  const spec = postcardSpec(o.product);
  const [w, h] = [spec.w + 0.25, spec.h + 0.25];
  const c = o.content;
  const page = `margin:0;padding:0;width:${w}in;height:${h}in;overflow:hidden;`;
  // Same layout code as the customer's preview, drawn at print size (trim + bleed) with absolute image URLs.
  const frontHTML = `<html><head>${FONTS}</head><body style="${page}">${frontMarkup(c, w, h, absolute)}</body></html>`;
  // Left half only; PostGrid owns the right half (addresses + postage).
  // The text is as large as fits (msgfit.ts), the same size the order page's preview shows.
  const backHTML = `<html><head>${FONTS}</head><body style="${page}">${messageMarkup(c, spec.w, spec.h, 0.125)}</body></html>`;
  return { frontHTML, backHTML };
}

export function letterHtml(o: OrderRow) {
  const family = o.content.font === "sans" ? "Inter, Helvetica, Arial, sans-serif" : "'Source Serif 4', Georgia, serif";
  const date = new Date(o.created_at ?? Date.now()).toLocaleDateString("en-US", { dateStyle: "long" });
  const paras = letterParagraphs(String(o.content.body ?? ""), "margin:0 0 1em");
  // An optional photo sits under the date, at most 3in tall, inside the 6.5in text column (it prints in color).
  const photo = o.content.image_url
    ? `<img src="${esc(absolute(o.content.image_url))}" style="display:block;max-width:6.5in;max-height:3in;margin:0 auto 1.4em;object-fit:contain">`
    : "";
  // The 3.1in spacer keeps page 1 clear of PostGrid's address block; @page margins apply to later pages.
  return `<html><head>${FONTS}<style>@page{size:8.5in 11in;margin:0.75in 1in}body{margin:0;font:11.5pt/1.5 ${family};color:#1b1b1b}</style></head><body><div style="height:2.35in"></div><p style="margin:0 0 1.4em">${esc(date)}</p>${photo}${paras}</body></html>`;
}

async function pg(path: string, init: { method?: string; body?: unknown; idempotencyKey?: string } = {}) {
  const res = await fetch(`${API}${path}`, {
    method: init.method ?? "GET",
    headers: {
      "x-api-key": env.postgridKey,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.idempotencyKey ? { "Idempotency-Key": init.idempotencyKey } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const body = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) throw new Error(body?.error?.message ?? body?.message ?? `PostGrid ${res.status}`);
  return body;
}

const kind = (o: OrderRow) => (isLetter(o.product) ? "letters" : "postcards");

async function recordPrint(id: string, fields: { print_id?: string; print_status?: string; print_error?: string | null }) {
  await pool.query(
    `UPDATE orders SET print_provider = 'postgrid', print_id = COALESCE($2, print_id), print_status = COALESCE($3, print_status), print_error = $4 WHERE id = $1`,
    [id, fields.print_id ?? null, fields.print_status ?? null, fields.print_error ?? null],
  );
}

// Operator-approved: create the PostGrid job. Idempotent per order, so a double click never prints twice.
/** `forceAddress` (admin "Send anyway", Ryan 2026-12-21): PostGrid's `skipVerification` on the RECIPIENT, so a US
 * address its verifier refuses (e.g. "Missing Value: Suite identifier" on a building USPS itself accepts) still mails.
 * (`forceVerifiedStatus` was tried first: "not enabled for this organization".) Own idempotency key, since PostGrid
 * may replay an earlier refused request under the normal one. */
export async function sendToPrint(o: OrderRow, opts: { forceAddress?: boolean } = {}) {
  if (postgridMode() === "off") throw new Error("PostGrid isn't configured (POSTGRID_API_KEY).");
  if (o.status !== "paid") throw new Error(`Order is ${o.status}; only paid orders can be sent to print.`);
  if (o.return_to_sendpaper && !env.returnAddress) throw new Error("This order uses Sendpaper as the return address, but SENDPAPER_RETURN_ADDRESS isn't set in Render.");
  const base = {
    to: { ...contact(o.to_address), ...(opts.forceAddress ? { skipVerification: true } : {}) },
    from: contact(envelopeFrom(o)),
    description: `${BRAND} ${o.id}`,
    metadata: { order_id: o.id },
    // Express = USPS Priority Mail through PostGrid; certified letters always go First-Class (validated at order time).
    mailingClass: o.express && !EXTRA_SERVICE[o.product] ? "express" : "first_class",
  };
  const body =
    isLetter(o.product)
      ? {
          ...base,
          // A PDF letter prints the customer's own (normalized 8.5×11) document after a blank address page.
          ...(o.content.pdf_url
            ? { pdf: absolute(o.content.pdf_url), addressPlacement: "insert_blank_page" }
            : { html: letterHtml(o), addressPlacement: "top_first_page" }),
          // Only letters with a photo print in color (and carry the color surcharge).
          color: printsInColor(o.product, o.content),
          doubleSided: false,
          // USPS Certified Mail (with or without return receipt) for the certified letter products.
          ...(EXTRA_SERVICE[o.product] ? { extraService: EXTRA_SERVICE[o.product] } : {}),
        }
      : { ...base, size: postcardSpec(o.product).postgrid, ...postcardHtml(o) };
  // After a reset (resetCancelledPrint), a new key: PostGrid would otherwise replay the cancelled job.
  const resets = (o.events ?? []).filter((e) => e.note?.startsWith(PRINT_RESET_NOTE)).length;
  const job = await pg(`/${kind(o)}`, { method: "POST", body, idempotencyKey: `sendpaper-${o.id}${resets ? `-r${resets}` : ""}${opts.forceAddress ? "-skip" : ""}` });
  await recordPrint(o.id, { print_id: job.id, print_status: job.status, print_error: null });
  return setStatus(o.id, "printing", `sent to PostGrid (${postgridMode()}) ${job.id}${opts.forceAddress ? " with PostGrid's recipient address check skipped (admin)" : ""}`);
}

const MAILED = new Set(["processed_for_delivery", "completed"]);

// PostGrid's carrierTracking shape isn't documented in what we've seen (it's null in test mode), so accept the
// likely field names and fall back to the job's own trackingNumber.
function trackingNumber(job: any): string | null {
  const t = job?.carrierTracking;
  const v = (t && (t.trackingNumber ?? t.tracking_number ?? t.number ?? t.id)) ?? job?.trackingNumber ?? job?.tracking_number;
  return typeof v === "string" && /^[A-Z0-9]{10,40}$/i.test(v) ? v : null;
}

// Pull PostGrid's latest status. Moves printing → mailed, and surfaces cancellations (bad content, bad address).
export async function syncPrint(orderId: string) {
  const o = await getOrder(orderId);
  const printId = o?.print_id;
  if (!o || !printId || postgridMode() === "off") return o;
  const job = await pg(`/${kind(o)}/${printId}`);
  const err = job.status === "cancelled" ? `${job.cancellation?.reason ?? "cancelled"}: ${job.cancellation?.note ?? ""}`.trim() : null;
  await recordPrint(o.id, { print_status: job.status, print_error: err });
  // USPS tracking appears once the piece is accepted (certified letters always get one).
  const tracking = trackingNumber(job);
  const newTracking = Boolean(tracking && tracking !== o.tracking_number);
  if (newTracking) await pool.query("UPDATE orders SET tracking_number = $2 WHERE id = $1", [o.id, tracking]);
  if (o.status === "printing" && MAILED.has(job.status)) return setStatus(o.id, "mailed", `PostGrid ${job.status}`);
  // The number came after the "mailed" email (which then said it was coming): email it once (key tracking:<id>).
  // Only when that email went out with no number, so nobody gets a number they already have.
  if (newTracking && !o.tracking_number && o.status === "mailed") {
    const fresh = await getOrder(o.id);
    if (fresh) await emailCustomer("tracking", fresh);
    return fresh;
  }
  return getOrder(o.id);
}

// The PDF proof PostGrid rendered (signed URL, short-lived, so fetch it fresh each time).
export async function printProofUrl(o: OrderRow): Promise<string | null> {
  const printId = o.print_id;
  if (!printId || postgridMode() === "off") return null;
  const job = await pg(`/${kind(o)}/${printId}`).catch(() => null);
  return job?.url ?? null;
}

// PostGrid often adds the USPS tracking number after the piece is already marked mailed, when the 15-minute sync below
// has stopped looking at it (2026-12-25). So tracked mail (certified, express) without a number keeps being checked,
// for 45 days after mailing.
export async function syncMissingTracking() {
  const { rows } = await pool.query<{ id: string }>(
    `SELECT id FROM orders WHERE status = 'mailed' AND print_id IS NOT NULL AND tracking_number IS NULL AND NOT is_test
       AND (product = ANY($1) OR express) AND COALESCE(mailed_at, created_at) > now() - interval '45 days'
     ORDER BY mailed_at LIMIT 200`,
    [Object.keys(EXTRA_SERVICE)],
  );
  let found = 0;
  for (const r of rows) {
    const o = await syncPrint(r.id).catch((e) => void console.error("tracking sync", r.id, e.message));
    if (o?.tracking_number) found++;
  }
  if (rows.length) console.log(`tracking sync: ${rows.length} without a number, ${found} found`);
  return { checked: rows.length, found };
}

// What PostGrid knows about a piece AFTER it was mailed (Ryan, 2026-12-27: USPS refuses our own tracking calls, so
// see what PostGrid has). Its docs say: `status` can become "completed" (a guess from elapsed time) and, per its FAQ,
// "delivered" (certified: from USPS's carrierTracking; regular mail: two days after an out_for_delivery scan);
// `imbStatus` = entered_mail_stream | out_for_delivery | returned_to_sender (USPS scans only part of regular mail).
// The docs disagree with each other, so step 1 only SAVES what comes back (orders.print_tracking) and logs each
// change; nothing customer-facing reads it yet. Mailed orders are checked for 45 days.
export function trackingSnapshot(job: any) {
  const pick: Record<string, unknown> = {};
  for (const k of ["status", "imbStatus", "imbDate", "imbZIPCode", "carrierTracking", "trackingNumber", "sendDate"]) if (job?.[k] != null) pick[k] = job[k];
  return pick;
}
export async function syncMailed() {
  const { rows } = await pool.query<{ id: string; product: string; print_id: string; print_tracking: Record<string, unknown> | null }>(
    `SELECT id, product, print_id, print_tracking FROM orders WHERE status = 'mailed' AND print_id IS NOT NULL AND NOT is_test
       AND COALESCE(mailed_at, created_at) > now() - interval '45 days' ORDER BY mailed_at LIMIT 300`,
  );
  let changed = 0;
  for (const r of rows) {
    try {
      const job = await pg(`/${r.product.startsWith("postcard") ? "postcards" : "letters"}/${r.print_id}`);
      const snap = trackingSnapshot(job);
      if (JSON.stringify(snap) === JSON.stringify(r.print_tracking ?? null)) continue;
      await pool.query("UPDATE orders SET print_tracking = $2 WHERE id = $1", [r.id, JSON.stringify(snap)]);
      changed++;
      console.log(`postgrid tracking ${r.id} ${r.product} ${JSON.stringify(snap).slice(0, 700)}`);
    } catch (e) {
      console.error("postgrid tracking", r.id, (e as Error).message);
    }
  }
  console.log(`postgrid tracking: checked ${rows.length}, changed ${changed}`);
  return { checked: rows.length, changed };
}

// Free Render instances sleep, so this only runs while awake; opening /admin also syncs.
export function startPrintSync() {
  if (postgridMode() === "off") return;
  const tick = async () => {
    const { rows } = await pool.query("SELECT id FROM orders WHERE status = 'printing' AND print_id IS NOT NULL LIMIT 100");
    for (const r of rows) await syncPrint(r.id).catch((e) => console.error("print sync", r.id, e.message));
  };
  setInterval(() => tick().catch(console.error), 15 * 60 * 1000).unref();
  // Every 3 hours, and a minute after boot (each deploy restarts the clock).
  const tracking = () => syncMissingTracking().catch((e) => console.error("tracking sync", e.message));
  setTimeout(tracking, 60 * 1000).unref();
  setInterval(tracking, 3 * 60 * 60 * 1000).unref();
  const mailed = () => syncMailed().catch((e) => console.error("postgrid tracking", e.message));
  setTimeout(mailed, 90 * 1000).unref();
  setInterval(mailed, 6 * 60 * 60 * 1000).unref();
}

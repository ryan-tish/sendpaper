// Cold outreach (Ryan, 2027-01-01: "we have been on Instantly … I'd like to do this through Claude now"). The server
// sends a campaign's email sequence from the Workspace mailboxes through Gmail (gmail.ts), a few dozen a day per
// mailbox, spread over the working day, and records what comes back: opens (a 1px image), clicks (links that pass
// through /e/c), replies, bounces and unsubscribes. /admin/outreach shows it (outreach-admin.ts). Claude's part is the
// copy, the lead list (with per-person fields such as {{opener}}) and reading the replies, through the same admin
// routes as JSON.
//
// Rules the code keeps:
// - A step goes to a person AT MOST ONCE. The outreach_sends row is written before Gmail is called and is unique per
//   (lead, step); if the outcome of a send is unknown (no answer from Gmail), the lead stops with status 'error'
//   instead of being tried again.
// - A reply, a bounce or an unsubscribe ends the sequence for that person. Before a follow-up goes out, the
//   conversation is read once more, so someone who answered a minute ago doesn't get "just following up".
// - Nobody in email_unsubscribes (subscribers.ts: the unsubscribe link, a "remove me" reply, or the admin's
//   do-not-contact list) is ever emailed, in any campaign.
// - A template field with no value and no fallback ({{first_name}} for a lead without one) stops that lead; it never
//   sends "Hi ,".
import { randomBytes } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { BASE_URL, env } from "./config.ts";
import { pool } from "./db.ts";
import { GmailError, buildMime, gmailReady, listMessages, messageMeta, sendMessage, threadInbound, type MessageMeta } from "./gmail.ts";
import { normEmail, unsubscribe, unsubscribeUrl } from "./subscribers.ts";

// The day a mailbox's daily limit counts over, and the default sending hours.
export const OUTREACH_TZ = "America/New_York";

export type Step = { delay_days: number; subject: string; body: string };
export type Settings = {
  timezone: string; days: number[]; start_hour: number; end_hour: number; // sending window: weekdays (0 = Sunday) and hours
  track_opens: boolean; track_clicks: boolean; list_unsubscribe: boolean;
  footer: string; // added under every email; may use the same {{fields}}
};
export const DEFAULT_SETTINGS: Settings = { timezone: OUTREACH_TZ, days: [1, 2, 3, 4, 5], start_hour: 9, end_hour: 17, track_opens: true, track_clicks: true, list_unsubscribe: true, footer: "" };
export const settingsOf = (c: { settings: Partial<Settings> | null }): Settings => ({ ...DEFAULT_SETTINGS, ...(c.settings ?? {}) });

export type Campaign = { id: string; name: string; status: "draft" | "active" | "paused"; steps: Step[]; settings: Partial<Settings>; created_at: Date };
export type Lead = {
  id: string; campaign_id: string; email: string; first_name: string | null; last_name: string | null; company: string | null;
  vars: Record<string, string>; status: LeadStatus; step: number; mailbox: string | null; next_at: Date | null;
  thread_id: string | null; message_id: string | null; errors: number; note: string | null; replied_at: Date | null; created_at: Date;
};
// queued = not emailed yet; active = in the sequence; finished = got every step, no reply; stopped = taken out by hand.
export const LEAD_STATUSES = ["queued", "active", "finished", "replied", "bounced", "unsubscribed", "stopped", "error"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export type Mailbox = { email: string; name: string; daily_limit: number; active: boolean; next_at: Date | null; last_error: string | null; last_error_at: Date | null; checked_at: Date | null };

// ---- Templates --------------------------------------------------------------------------------------------------

const FIELD = /\{\{\s*([a-z0-9_]+)\s*(?:\|([^}]*))?\}\}/gi;
// {{first_name}} or, with a fallback, {{first_name|there}}.
export function renderTemplate(tpl: string, vars: Record<string, string | null | undefined>) {
  return tpl.replace(FIELD, (_m, k: string, fb?: string) => (vars[k.toLowerCase()] ?? "").trim() || (fb ?? "").trim());
}
// Fields the template uses that this person has no value for, and that have no fallback.
export function missingFields(tpl: string, vars: Record<string, string | null | undefined>) {
  const out = new Set<string>();
  for (const m of tpl.matchAll(FIELD)) if (m[2] === undefined && !(vars[m[1].toLowerCase()] ?? "").trim()) out.add(m[1].toLowerCase());
  return [...out];
}
export function leadVars(l: Pick<Lead, "email" | "first_name" | "last_name" | "company" | "vars">, mb: Pick<Mailbox, "email" | "name">): Record<string, string> {
  return {
    ...Object.fromEntries(Object.entries(l.vars ?? {}).map(([k, v]) => [k.toLowerCase(), String(v ?? "")])),
    email: l.email, first_name: l.first_name ?? "", last_name: l.last_name ?? "", company: l.company ?? "",
    sender_name: mb.name, sender_first_name: mb.name.split(/\s+/)[0] ?? "", sender_email: mb.email,
    unsubscribe_url: unsubscribeUrl(l.email),
  };
}

const escHtml = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const LINK = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]])/g;
// One plain-text body becomes the two parts of the email. Links are written as a bare address or as [words](address).
// The text part keeps real addresses; the HTML part looks like a message typed in Gmail (no styling), with each link
// passed through `track` when click tracking is on, and the open pixel at the end.
export function renderBodies(body: string, opts: { track?: (i: number) => string; pixel?: string } = {}) {
  const links: string[] = [];
  let html = "", text = "", last = 0;
  for (const m of body.matchAll(LINK)) {
    const between = body.slice(last, m.index);
    const url = m[2] ?? m[3];
    const label = m[1] ?? url.replace(/^https?:\/\/(www\.)?/, "").replace(/\?.*$/, "").replace(/\/$/, "");
    links.push(url);
    html += `${escHtml(between)}<a href="${escHtml(opts.track ? opts.track(links.length - 1) : url)}">${escHtml(label)}</a>`;
    text += between + (m[1] ? `${m[1]} (${url})` : url);
    last = m.index + m[0].length;
  }
  html += escHtml(body.slice(last));
  text += body.slice(last);
  return {
    text, links,
    html: `<div dir="ltr">${html.replace(/\r?\n/g, "<br>\r\n")}</div>${opts.pixel ? `<img src="${escHtml(opts.pixel)}" width="1" height="1" alt="" style="border:0">` : ""}`,
  };
}

// ---- Sending window ---------------------------------------------------------------------------------------------

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export function localTime(now: Date, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "2-digit", hourCycle: "h23" }).formatToParts(now).map((x) => [x.type, x.value]));
  return { day: DAYS.indexOf(p.weekday), hour: Number(p.hour) };
}
export function inWindow(s: Settings, now = new Date()) {
  const t = localTime(now, s.timezone);
  return s.days.includes(t.day) && t.hour >= s.start_hour && t.hour < s.end_hour;
}
// Minutes to wait after a send so a day's limit is spread over the window instead of going out in one burst:
// the even gap, varied by half either way, never under 3 minutes.
export function gapMinutes(s: Settings, dailyLimit: number, rand = Math.random()) {
  const even = (Math.max(1, s.end_hour - s.start_hour) * 60) / Math.max(1, dailyLimit);
  return Math.max(3, even * (0.5 + rand));
}

// ---- Leads ------------------------------------------------------------------------------------------------------

// A small CSV reader: quoted cells, doubled quotes, commas/semicolons/tabs, CRLF, a BOM.
export function parseCsv(input: string): string[][] {
  const s = input.replace(/^\uFEFF/, "");
  const first = s.split(/\r?\n/, 1)[0] ?? "";
  const sep = [",", ";", "\t"].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

export type LeadInput = { email: string; first_name?: string; last_name?: string; company?: string; vars?: Record<string, string> };
const HEADER_ALIASES: Record<string, string> = {
  email_address: "email", e_mail: "email", work_email: "email", firstname: "first_name", first: "first_name", given_name: "first_name",
  lastname: "last_name", last: "last_name", surname: "last_name", family_name: "last_name", company_name: "company", organization: "company", organisation: "company", account: "company",
};
const headerKey = (h: string) => {
  const k = h.trim().replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  return HEADER_ALIASES[k] ?? k;
};
// Rows (from a CSV with a header line, or JSON objects) to leads. Unknown columns become the person's own fields, usable
// as {{column_name}}. A "name" column fills first and last name when those are missing.
export function leadsFromRows(rows: Record<string, unknown>[]): { leads: LeadInput[]; invalid: string[]; duplicates: number } {
  const leads: LeadInput[] = [], invalid: string[] = [], seen = new Set<string>();
  let duplicates = 0;
  for (const raw of rows) {
    const r: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw)) {
      if (k === "vars" && v && typeof v === "object") for (const [vk, vv] of Object.entries(v)) r[headerKey(vk)] = String(vv ?? "").trim();
      else if (v !== null && v !== undefined && typeof v !== "object") r[headerKey(k)] = String(v).trim();
    }
    const email = normEmail(r.email ?? "");
    if (!/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[a-z]{2,}$/i.test(email) || email.length > 254) { invalid.push((r.email ?? "").slice(0, 80) || "(no email)"); continue; }
    if (seen.has(email)) { duplicates++; continue; }
    seen.add(email);
    const { email: _e, first_name, last_name, company, name, ...rest } = r;
    const parts = (name ?? "").split(/\s+/).filter(Boolean);
    leads.push({
      email, first_name: first_name || parts[0] || undefined, last_name: last_name || parts.slice(1).join(" ") || undefined, company: company || undefined,
      vars: Object.fromEntries(Object.entries({ ...rest, ...(name ? { name } : {}) }).filter(([k, v]) => k && v).map(([k, v]) => [k, v.slice(0, 2000)])),
    });
  }
  return { leads, invalid, duplicates };
}
export function leadsFromCsv(csv: string) {
  const [head, ...body] = parseCsv(csv);
  if (!head) return { leads: [], invalid: [], duplicates: 0 };
  return leadsFromRows(body.map((cells) => Object.fromEntries(head.map((h, i) => [h, cells[i] ?? ""]))));
}

// Adds people to a campaign. Left out, and counted: anyone on the do-not-contact list, and (unless `allowRepeat`)
// anyone who is already in ANY campaign, so a new list never re-mails someone an older campaign reached.
export async function addLeads(campaignId: string, leads: LeadInput[], opts: { allowRepeat?: boolean } = {}) {
  const emails = leads.map((l) => l.email);
  const [{ rows: unsub }, { rows: known }] = await Promise.all([
    pool.query<{ email: string }>(`SELECT email FROM email_unsubscribes WHERE email = ANY($1)`, [emails]),
    pool.query<{ email: string; campaign_id: string }>(`SELECT lower(email) AS email, campaign_id FROM outreach_leads WHERE lower(email) = ANY($1)`, [emails]),
  ]);
  const blocked = new Set(unsub.map((r) => r.email));
  const here = new Set(known.filter((r) => r.campaign_id === campaignId).map((r) => r.email));
  const elsewhere = new Set(known.filter((r) => r.campaign_id !== campaignId).map((r) => r.email));
  const out = { added: 0, unsubscribed: 0, already_in_campaign: 0, in_other_campaign: 0 };
  for (const l of leads) {
    if (blocked.has(l.email)) { out.unsubscribed++; continue; }
    if (here.has(l.email)) { out.already_in_campaign++; continue; }
    if (elsewhere.has(l.email) && !opts.allowRepeat) { out.in_other_campaign++; continue; }
    const r = await pool.query(
      `INSERT INTO outreach_leads (campaign_id, email, first_name, last_name, company, vars) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
      [campaignId, l.email, l.first_name ?? null, l.last_name ?? null, l.company ?? null, JSON.stringify(l.vars ?? {})],
    );
    if (r.rowCount) out.added++; else out.already_in_campaign++;
  }
  return out;
}

// ---- Composing one step -----------------------------------------------------------------------------------------

const trackBase = () => env.outreachTrackUrl || BASE_URL;
export const newSendId = () => randomBytes(12).toString("base64url");

// `firstSubject` is the subject the first email went out with: a later step with an empty subject is sent as
// "Re: <that>", inside the same Gmail conversation.
export function composeStep(c: Pick<Campaign, "steps" | "settings">, lead: Lead, mb: Pick<Mailbox, "email" | "name">, sendId: string, firstSubject?: string | null) {
  const s = settingsOf(c);
  const step = c.steps[lead.step];
  const vars = leadVars(lead, mb);
  const source = [step.subject, step.body, s.footer].join("\n");
  const missing = missingFields(source, vars);
  const subject = renderTemplate(step.subject, vars).trim() || (firstSubject ? `Re: ${firstSubject.replace(/^re:\s*/i, "")}` : "");
  const body = renderTemplate(step.body, vars).trim() + (s.footer.trim() ? `\n\n${renderTemplate(s.footer, vars).trim()}` : "");
  const tracked = sendId !== "test";
  const { text, html, links } = renderBodies(body, {
    track: s.track_clicks && tracked ? (i) => `${trackBase()}/e/c/${sendId}/${i}` : undefined,
    pixel: s.track_opens && tracked ? `${trackBase()}/e/o/${sendId}.gif` : undefined,
  });
  const headers: Record<string, string> = s.list_unsubscribe
    ? { "List-Unsubscribe": `<${unsubscribeUrl(lead.email)}>, <mailto:${mb.email}?subject=unsubscribe>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }
    : {};
  // Plain text only when nothing needs HTML (no tracking, no worded links): the closest thing to a hand-typed email.
  const needsHtml = s.track_opens || (s.track_clicks && links.length > 0) || /\[[^\]\n]+\]\(https?:/.test(body);
  return { subject, text, html: needsHtml ? html : undefined, links, headers, missing: !subject ? [...missing, "subject"] : missing };
}

// ---- The sender -------------------------------------------------------------------------------------------------

const log = (...a: unknown[]) => console.log("outreach", ...a);
const setLead = (id: string, status: LeadStatus, note: string | null) =>
  pool.query(`UPDATE outreach_leads SET status = $2, note = $3, next_at = NULL WHERE id = $1`, [id, status, note]);

const SENT_TODAY = `(SELECT count(*) FROM outreach_sends s WHERE s.mailbox = m.email AND s.sent_at >= date_trunc('day', now() AT TIME ZONE '${OUTREACH_TZ}') AT TIME ZONE '${OUTREACH_TZ}')`;

// Takes the next person this mailbox should email: a follow-up that is due first, else someone new. The row is held
// for an hour (next_at) so a failure can't make the same person come up again on the next tick.
async function claimLead(mailbox: string, campaignIds: string[]): Promise<Lead | null> {
  const due = await pool.query<Lead>(
    `UPDATE outreach_leads SET next_at = now() + interval '1 hour'
      WHERE id = (SELECT id FROM outreach_leads WHERE status = 'active' AND mailbox = $1 AND next_at <= now() AND campaign_id = ANY($2)
                  ORDER BY next_at LIMIT 1 FOR UPDATE SKIP LOCKED)
      RETURNING *`, [mailbox, campaignIds]);
  if (due.rows[0]) return due.rows[0];
  const fresh = await pool.query<Lead>(
    `UPDATE outreach_leads SET status = 'active', mailbox = $1, next_at = now() + interval '1 hour'
      WHERE id = (SELECT id FROM outreach_leads WHERE status = 'queued' AND campaign_id = ANY($2)
                  ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED)
      RETURNING *`, [mailbox, campaignIds]);
  return fresh.rows[0] ?? null;
}

// Sends the lead's current step. Returns true when an email went out.
export async function sendStep(c: Campaign, lead: Lead, mb: Mailbox): Promise<boolean> {
  if (!c.steps[lead.step]) { await setLead(lead.id, "finished", null); return false; }
  if ((await pool.query(`SELECT 1 FROM email_unsubscribes WHERE email = $1`, [normEmail(lead.email)])).rowCount) {
    await setLead(lead.id, "unsubscribed", null);
    return false;
  }
  // A follow-up: look at the conversation first. Anything in it that we didn't send is a reply or a bounce.
  if (lead.step > 0 && lead.thread_id) {
    const inbound = await threadInbound(mb.email, lead.thread_id);
    for (const id of inbound) await ingestMessage(mb.email, id);
    const now = (await pool.query<{ status: LeadStatus }>(`SELECT status FROM outreach_leads WHERE id = $1`, [lead.id])).rows[0];
    if (now?.status !== "active") return false;
  }
  const first = lead.step > 0
    ? (await pool.query<{ subject: string }>(`SELECT subject FROM outreach_sends WHERE lead_id = $1 AND step = 0`, [lead.id])).rows[0]?.subject
    : null;
  const id = newSendId();
  const mail = composeStep(c, lead, mb, id, first);
  if (mail.missing.length) {
    await setLead(lead.id, "error", `Not sent: no value for ${mail.missing.map((k) => `{{${k}}}`).join(", ")}`);
    return false;
  }
  const claim = await pool.query(
    `INSERT INTO outreach_sends (id, lead_id, campaign_id, step, mailbox, to_email, subject, links) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (lead_id, step) DO NOTHING`,
    [id, lead.id, c.id, lead.step, mb.email, lead.email, mail.subject, JSON.stringify(mail.links)],
  );
  if (!claim.rowCount) {
    await setLead(lead.id, "error", `Step ${lead.step + 1} was already started for this person and its outcome is unknown. Check the mailbox's Sent folder.`);
    return false;
  }
  const mime = buildMime({
    from: mb.email, fromName: mb.name, to: lead.email, toName: [lead.first_name, lead.last_name].filter(Boolean).join(" "),
    subject: mail.subject, text: mail.text, html: mail.html, inReplyTo: lead.step > 0 ? lead.message_id ?? undefined : undefined, headers: mail.headers,
  });
  let sent: { id: string; threadId: string };
  try {
    sent = await sendMessage(mb.email, mime, lead.step > 0 ? lead.thread_id : null);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (e instanceof GmailError && e.status > 0 && e.status < 500) {
      // Gmail said no, so nothing went out: forget the attempt and try this person again later (three tries).
      await pool.query(`DELETE FROM outreach_sends WHERE id = $1`, [id]);
      await pool.query(`UPDATE outreach_leads SET errors = errors + 1, note = $2, status = CASE WHEN errors >= 2 THEN 'error' ELSE status END WHERE id = $1`, [lead.id, message.slice(0, 500)]);
    } else {
      // No answer, or a server error after the request was made: it may have gone out. Never send it twice.
      await pool.query(`UPDATE outreach_sends SET error = $2 WHERE id = $1`, [id, message.slice(0, 500)]);
      await setLead(lead.id, "error", `Gmail didn't confirm step ${lead.step + 1}; it may or may not have been sent. Check the Sent folder. (${message.slice(0, 200)})`);
    }
    throw e;
  }
  // The Message-ID Gmail gave it, which the follow-ups refer to. Not having it only costs threading in other mail apps.
  const messageId = lead.message_id ?? (await messageMeta(mb.email, sent.id, ["Message-ID"]).then((m) => m.headers["message-id"] ?? null, () => null));
  await pool.query(`UPDATE outreach_sends SET gmail_id = $2, thread_id = $3, message_id = $4, sent_at = now() WHERE id = $1`, [id, sent.id, sent.threadId, messageId]);
  const next = c.steps[lead.step + 1];
  await pool.query(
    `UPDATE outreach_leads SET step = step + 1, thread_id = COALESCE(thread_id, $2), message_id = COALESCE(message_id, $3), errors = 0, note = NULL,
            status = $4, next_at = CASE WHEN $5::numeric IS NULL THEN NULL ELSE now() + ($5::numeric * interval '1 day') - interval '1 hour' END
      WHERE id = $1`,
    [lead.id, sent.threadId, messageId, next ? "active" : "finished", next ? Math.max(1, Number(next.delay_days) || 1) : null],
  );
  log(`sent ${c.id} step ${lead.step + 1} lead ${lead.id} from ${mb.email}`);
  return true;
}

let sending = false;
// One pass: each mailbox that is due, under its daily limit and has a campaign inside its sending hours sends one email.
export async function sendTick(now = new Date()) {
  if (sending || !gmailReady()) return 0;
  sending = true;
  let count = 0;
  try {
    const { rows: campaigns } = await pool.query<Campaign>(`SELECT * FROM outreach_campaigns WHERE status = 'active' ORDER BY created_at`);
    const open = campaigns.filter((c) => inWindow(settingsOf(c), now));
    if (!open.length) return 0;
    const { rows: mailboxes } = await pool.query<Mailbox & { sent_today: string }>(
      `SELECT m.*, ${SENT_TODAY} AS sent_today FROM outreach_mailboxes m WHERE m.active AND (m.next_at IS NULL OR m.next_at <= now()) ORDER BY m.email`);
    for (const mb of mailboxes) {
      if (Number(mb.sent_today) >= mb.daily_limit) continue;
      // Up to three people per pass, so one who turns out to be unsubscribed or already answered doesn't cost the slot.
      for (let tries = 0; tries < 3; tries++) {
        const lead = await claimLead(mb.email, open.map((c) => c.id));
        if (!lead) break;
        const c = open.find((x) => x.id === lead.campaign_id)!;
        try {
          if (!(await sendStep(c, lead, mb))) continue;
          count++;
          await pool.query(`UPDATE outreach_mailboxes SET next_at = now() + ($2::numeric * interval '1 minute'), last_error = NULL, last_error_at = NULL WHERE email = $1`, [mb.email, gapMinutes(settingsOf(c), mb.daily_limit)]);
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e);
          console.error("outreach send", mb.email, lead.id, message);
          // Back off this mailbox for 15 minutes: a sign-in or quota problem would fail for everyone.
          await pool.query(`UPDATE outreach_mailboxes SET last_error = $2, last_error_at = now(), next_at = now() + interval '15 minutes' WHERE email = $1`, [mb.email, message.slice(0, 500)]);
        }
        break;
      }
    }
  } finally {
    sending = false;
  }
  return count;
}

// ---- Replies and bounces ----------------------------------------------------------------------------------------

export type ReplyKind = "reply" | "auto" | "bounce";
const addr = (from: string) => normEmail((/<([^>]+)>/.exec(from)?.[1] ?? from).replace(/^.*\s/, ""));
export function classifyReply(h: Record<string, string>): ReplyKind {
  const from = h.from ?? "", subject = h.subject ?? "";
  if (/mailer-daemon|postmaster@|mail delivery (sub)?system/i.test(from) || h["x-failed-recipients"]) return "bounce";
  const auto = (h["auto-submitted"] ?? "no").trim().toLowerCase();
  if ((auto !== "no" && auto !== "") || h["x-autoreply"] || h["x-autorespond"] || /auto[-_ ]?repl/i.test(h.precedence ?? "") ||
      /^(auto(matic)?[- ]?(reply|response)|out of (the )?office|ooo\b|autoreply|on (annual |parental )?leave|away from)/i.test(subject.trim())) return "auto";
  return "reply";
}
// A person asking to be left alone, in the first lines of their reply.
export const asksToStop = (snippet: string) => /\b(unsubscribe|remove me|take me off|stop (emailing|contacting|sending)|do not (email|contact)|don'?t (email|contact) me|opt(?:ing)? out)\b/i.test(snippet);

const seen = new Set<string>(); // messages already looked at that aren't ours to record (other mail in the inbox)
const META = ["From", "Subject", "Auto-Submitted", "X-Autoreply", "X-Autorespond", "Precedence", "X-Failed-Recipients"];

// Reads one inbound message and, if it belongs to a person we emailed, records it and ends their sequence.
export async function ingestMessage(mailbox: string, gmailId: string): Promise<ReplyKind | null> {
  const key = `${mailbox}:${gmailId}`;
  if (seen.has(key)) return null;
  if ((await pool.query(`SELECT 1 FROM outreach_replies WHERE id = $1`, [key])).rowCount) { seen.add(key); return null; }
  const m: MessageMeta = await messageMeta(mailbox, gmailId, META);
  seen.add(key);
  if (seen.size > 20000) seen.clear();
  if (m.labelIds.includes("SENT") || m.labelIds.includes("DRAFT")) return null;
  const kind = classifyReply(m.headers);
  const from = addr(m.headers.from ?? "");
  const failed = addr((m.headers["x-failed-recipients"] ?? "").split(",")[0] ?? "");
  // Whose is it? The conversation we started, else the sender's (or the bounced) address among this mailbox's leads.
  const { rows: [lead] } = await pool.query<Lead>(
    `SELECT l.* FROM outreach_leads l
      WHERE l.mailbox = $1 AND (l.thread_id = $2 OR lower(l.email) = $3 OR lower(l.email) = $4)
      ORDER BY (l.thread_id = $2) DESC NULLS LAST, l.id DESC LIMIT 1`, [mailbox, m.threadId, from, failed || from]);
  if (!lead) return null;
  const ins = await pool.query(
    `INSERT INTO outreach_replies (id, mailbox, lead_id, campaign_id, step, kind, from_email, subject, snippet, at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (id) DO NOTHING`,
    [key, mailbox, lead.id, lead.campaign_id, Math.max(0, lead.step - 1), kind, from, (m.headers.subject ?? "").slice(0, 300), m.snippet.slice(0, 500), m.at],
  );
  if (!ins.rowCount) return null;
  if (kind === "bounce") await pool.query(`UPDATE outreach_leads SET status = 'bounced', next_at = NULL WHERE id = $1 AND status IN ('queued', 'active', 'finished')`, [lead.id]);
  if (kind === "reply") {
    await pool.query(`UPDATE outreach_leads SET status = 'replied', replied_at = COALESCE(replied_at, $2), next_at = NULL WHERE id = $1 AND status NOT IN ('unsubscribed', 'bounced')`, [lead.id, m.at]);
    if (asksToStop(m.snippet)) {
      await unsubscribe(lead.email, "outreach-reply");
      await pool.query(`UPDATE outreach_leads SET status = 'unsubscribed', next_at = NULL WHERE lower(email) = $1 AND status IN ('queued', 'active', 'finished', 'replied')`, [normEmail(lead.email)]);
    }
  }
  log(`${kind} from ${from} (lead ${lead.id}, ${mailbox})`);
  return kind;
}

let polling = false;
// Reads the last two days of incoming mail in every mailbox that has emailed someone.
export async function replyTick() {
  if (polling || !gmailReady()) return 0;
  polling = true;
  let found = 0;
  try {
    const { rows } = await pool.query<{ email: string }>(`SELECT email FROM outreach_mailboxes m WHERE EXISTS (SELECT 1 FROM outreach_leads l WHERE l.mailbox = m.email)`);
    for (const { email } of rows) {
      try {
        for (const msg of await listMessages(email, "newer_than:2d -in:sent -in:drafts -in:chats")) if (await ingestMessage(email, msg.id)) found++;
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        console.error("outreach replies", email, message);
        await pool.query(`UPDATE outreach_mailboxes SET last_error = $2, last_error_at = now() WHERE email = $1`, [email, `Reading replies: ${message}`.slice(0, 500)]);
      }
    }
    // People who used the unsubscribe link leave their sequence now, not when their next step comes up.
    await pool.query(`UPDATE outreach_leads SET status = 'unsubscribed', next_at = NULL WHERE status IN ('queued', 'active', 'finished') AND lower(email) IN (SELECT email FROM email_unsubscribes)`);
  } finally {
    polling = false;
  }
  return found;
}

export function startOutreach() {
  if (!gmailReady()) return;
  setInterval(() => sendTick().catch((e) => console.error("outreach send tick", e)), 2 * 60 * 1000).unref();
  setTimeout(() => replyTick().catch((e) => console.error("outreach reply tick", e)), 45 * 1000).unref();
  setInterval(() => replyTick().catch((e) => console.error("outreach reply tick", e)), 5 * 60 * 1000).unref();
}

// ---- Opens and clicks (public) ----------------------------------------------------------------------------------

// Mail security scanners fetch every image and link the moment a message arrives (seen on the Instantly campaign,
// 2026-11-24), so anything in the first 45 seconds after sending isn't a person. Apple Mail's privacy feature also
// loads images by itself, which no sender can tell apart: open rates run high, replies are the number to trust.
const SCANNER_SECONDS = 45;
const BOT = /bot|crawl|spider|scan|preview|curl|wget|python|headless|monitor|safelinks|proofpoint|mimecast|barracuda/i;
const GIF = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
const validId = (s: unknown) => typeof s === "string" && /^[A-Za-z0-9_-]{16}$/.test(s);

export const outreachPublic = Router();
outreachPublic.get("/e/o/:id.gif", (req: Request, res: Response) => {
  res.set({ "Content-Type": "image/gif", "Cache-Control": "no-store, max-age=0", "X-Robots-Tag": "noindex" }).send(GIF);
  const id = String(req.params.id);
  if (!validId(id) || req.method !== "GET") return;
  pool.query(
    `UPDATE outreach_sends SET opens = opens + 1, first_open_at = COALESCE(first_open_at, now()), last_open_at = now()
      WHERE id = $1 AND sent_at < now() - interval '${SCANNER_SECONDS} seconds'`, [id],
  ).catch((e) => console.error("outreach open", e));
});
outreachPublic.get("/e/c/:id/:n", async (req: Request, res: Response) => {
  const id = String(req.params.id), n = Number(req.params.n);
  res.set({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex" });
  if (!validId(id) || !Number.isInteger(n) || n < 0 || n > 50) return res.redirect(302, BASE_URL);
  const { rows: [s] } = await pool.query<{ url: string | null }>(`SELECT links->>$2::int AS url FROM outreach_sends WHERE id = $1`, [id, n]);
  // Only ever to an address that was in the email we sent: this can't be used to bounce people to other sites.
  if (!s?.url || !/^https?:\/\//.test(s.url)) return res.redirect(302, BASE_URL);
  res.redirect(302, s.url);
  if (BOT.test(req.get("user-agent") ?? "")) return;
  pool.query(
    `UPDATE outreach_sends SET clicks = clicks + 1, first_click_at = COALESCE(first_click_at, now()) WHERE id = $1 AND sent_at < now() - interval '${SCANNER_SECONDS} seconds'`, [id],
  ).catch((e) => console.error("outreach click", e));
});

// ---- Numbers for the admin page ---------------------------------------------------------------------------------

export type Totals = { leads: number; queued: number; active: number; finished: number; replied: number; bounced: number; unsubscribed: number; stopped: number; error: number; contacted: number; sent: number; opened: number; clicked: number };
const n = (v: unknown) => Number(v ?? 0);

// Per campaign. Rates are over PEOPLE emailed (contacted), not emails: someone who opened two of three steps counts once.
export async function campaignTotals(): Promise<Map<string, Totals>> {
  const [{ rows: leads }, { rows: sends }] = await Promise.all([
    pool.query<Record<string, string>>(
      `SELECT campaign_id, count(*) AS leads, ${LEAD_STATUSES.map((s) => `count(*) FILTER (WHERE status = '${s}') AS ${s}`).join(", ")} FROM outreach_leads GROUP BY 1`),
    pool.query<Record<string, string>>(
      `SELECT campaign_id, count(*) AS sent, count(DISTINCT lead_id) AS contacted, count(DISTINCT lead_id) FILTER (WHERE opens > 0) AS opened,
              count(DISTINCT lead_id) FILTER (WHERE clicks > 0) AS clicked FROM outreach_sends WHERE sent_at IS NOT NULL GROUP BY 1`),
  ]);
  const out = new Map<string, Totals>();
  const blank = (): Totals => ({ leads: 0, queued: 0, active: 0, finished: 0, replied: 0, bounced: 0, unsubscribed: 0, stopped: 0, error: 0, contacted: 0, sent: 0, opened: 0, clicked: 0 });
  for (const r of leads) out.set(r.campaign_id, { ...blank(), leads: n(r.leads), ...Object.fromEntries(LEAD_STATUSES.map((s) => [s, n(r[s])])) });
  for (const r of sends) out.set(r.campaign_id, { ...(out.get(r.campaign_id) ?? blank()), sent: n(r.sent), contacted: n(r.contacted), opened: n(r.opened), clicked: n(r.clicked) });
  return out;
}
export const sumTotals = (all: Iterable<Totals>) => {
  const t: Record<string, number> = {};
  for (const x of all) for (const [k, v] of Object.entries(x)) t[k] = (t[k] ?? 0) + v;
  return t as unknown as Totals;
};

export async function stepStats(campaignId: string) {
  const { rows } = await pool.query<Record<string, string>>(
    `SELECT s.step, count(*) AS sent, count(*) FILTER (WHERE s.opens > 0) AS opened, count(*) FILTER (WHERE s.clicks > 0) AS clicked,
            (SELECT count(*) FROM outreach_replies r WHERE r.campaign_id = $1 AND r.step = s.step AND r.kind = 'reply') AS replied,
            (SELECT count(*) FROM outreach_replies r WHERE r.campaign_id = $1 AND r.step = s.step AND r.kind = 'bounce') AS bounced
       FROM outreach_sends s WHERE s.campaign_id = $1 AND s.sent_at IS NOT NULL GROUP BY s.step ORDER BY s.step`, [campaignId]);
  return rows.map((r) => ({ step: n(r.step), sent: n(r.sent), opened: n(r.opened), clicked: n(r.clicked), replied: n(r.replied), bounced: n(r.bounced) }));
}

export async function mailboxStats() {
  const { rows } = await pool.query<Mailbox & Record<string, string>>(
    `SELECT m.*, ${SENT_TODAY} AS sent_today,
            (SELECT count(*) FROM outreach_sends s WHERE s.mailbox = m.email AND s.sent_at > now() - interval '7 days') AS sent_7d,
            (SELECT count(*) FROM outreach_sends s WHERE s.mailbox = m.email AND s.sent_at IS NOT NULL) AS sent_all,
            (SELECT count(*) FROM outreach_replies r WHERE r.mailbox = m.email AND r.kind = 'reply') AS replies,
            (SELECT count(*) FROM outreach_replies r WHERE r.mailbox = m.email AND r.kind = 'bounce') AS bounces
       FROM outreach_mailboxes m ORDER BY m.email`);
  return rows.map((r) => ({ ...(r as Mailbox), sent_today: n(r.sent_today), sent_7d: n(r.sent_7d), sent_all: n(r.sent_all), replies: n(r.replies), bounces: n(r.bounces) }));
}

// The last `days` days, oldest first, in OUTREACH_TZ.
export async function dailyStats(days = 14, campaignId: string | null = null) {
  const { rows } = await pool.query<Record<string, string>>(
    `WITH d AS (SELECT generate_series((now() AT TIME ZONE '${OUTREACH_TZ}')::date - ($1::int - 1), (now() AT TIME ZONE '${OUTREACH_TZ}')::date, interval '1 day')::date AS day)
     SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
       (SELECT count(*) FROM outreach_sends s WHERE (s.sent_at AT TIME ZONE '${OUTREACH_TZ}')::date = d.day AND ($2::text IS NULL OR s.campaign_id = $2)) AS sent,
       (SELECT count(*) FROM outreach_sends s WHERE (s.first_open_at AT TIME ZONE '${OUTREACH_TZ}')::date = d.day AND ($2::text IS NULL OR s.campaign_id = $2)) AS opened,
       (SELECT count(*) FROM outreach_replies r WHERE (r.at AT TIME ZONE '${OUTREACH_TZ}')::date = d.day AND r.kind = 'reply' AND ($2::text IS NULL OR r.campaign_id = $2)) AS replied
     FROM d ORDER BY d.day`, [days, campaignId]);
  return rows.map((r) => ({ day: r.day, sent: n(r.sent), opened: n(r.opened), replied: n(r.replied) }));
}

export type ReplyRow = { id: string; mailbox: string; lead_id: string; campaign_id: string; step: number; kind: ReplyKind; from_email: string; subject: string; snippet: string; at: Date; first_name: string | null; last_name: string | null; company: string | null; campaign: string };
export async function recentReplies(opts: { campaignId?: string | null; kinds?: ReplyKind[]; limit?: number; since?: Date | null } = {}) {
  const { rows } = await pool.query<ReplyRow>(
    `SELECT r.*, l.first_name, l.last_name, l.company, c.name AS campaign FROM outreach_replies r
       JOIN outreach_leads l ON l.id = r.lead_id JOIN outreach_campaigns c ON c.id = r.campaign_id
      WHERE ($1::text IS NULL OR r.campaign_id = $1) AND r.kind = ANY($2) AND ($4::timestamptz IS NULL OR r.at > $4)
      ORDER BY r.at DESC LIMIT $3`, [opts.campaignId ?? null, opts.kinds ?? ["reply"], opts.limit ?? 50, opts.since ?? null]);
  return rows;
}

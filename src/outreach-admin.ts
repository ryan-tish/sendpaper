// /admin/outreach: the cold outreach console (outreach.ts). Mailboxes, campaigns, each campaign's sequence, leads and
// numbers, and the replies. Every POST also takes JSON and every page has a .json twin, so Claude can load leads,
// write copy and read results with the admin password, the same way it refreshes /admin/seo.
import express, { type Request, type Response, type Router } from "express";
import { z } from "zod";
import { env } from "./config.ts";
import { pool } from "./db.ts";
import { buildMime, gmailReady, mailboxProfile, sendMessage, serviceAccount } from "./gmail.ts";
import { page } from "./layout.ts";
import { esc } from "./render.ts";
import { normEmail, unsubscribe } from "./subscribers.ts";
import {
  DEFAULT_SETTINGS, LEAD_STATUSES, OUTREACH_TZ, addLeads, campaignTotals, composeStep, dailyStats, inWindow, leadsFromCsv, leadsFromRows, mailboxStats,
  recentReplies, replyTick, settingsOf, stepStats, sumTotals, type Campaign, type Lead, type LeadStatus, type Mailbox, type ReplyRow, type Totals,
} from "./outreach.ts";

const CSS = `
section.out { display: block; padding-block: 28px 0; }
.out h2 { font-size: 1.05rem; margin: 26px 0 10px; }
.out .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(140px, 100%), 1fr)); gap: 12px; }
.out .kpi { background: var(--card); border: 1px solid var(--rule); border-radius: 12px; padding: 14px 16px; display: grid; gap: 2px; }
.out .kpi .l { color: var(--soft); font-size: .8rem; }
.out .kpi .v { font-size: 1.55rem; font-weight: 600; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.out .kpi .s { color: var(--faint); font-size: .78rem; }
.out table { font-size: .88rem; }
.out td, .out th { padding: 8px 14px 8px 0; vertical-align: top; }
.out .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.out .sub { display: block; color: var(--faint); font-size: .78rem; }
.out .st { display: inline-flex; align-items: center; gap: 6px; font-size: .78rem; font-weight: 500; padding: 3px 10px; border-radius: 999px; white-space: nowrap; background: var(--grey); color: var(--soft); }
.out .st::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.out .st.active, .out .st.replied { background: var(--ok-bg); color: var(--ok); }
.out .st.paused, .out .st.error, .out .st.bounced { background: var(--warn-bg); color: var(--warn); }
.out .row { display: flex; flex-wrap: wrap; gap: 10px; align-items: end; }
.out .row label { flex: 1 1 160px; }
.out .row .narrow { flex: 0 1 110px; }
.out form.inline { display: inline; }
.out .btn.sm { padding: 5px 11px; font-size: .82rem; }
.out .step { border: 1px solid var(--rule); border-radius: 12px; padding: 14px 16px; display: grid; gap: 10px; background: var(--card); }
.out .step textarea { min-height: 170px; font-size: .9rem; }
.out .bars { display: flex; align-items: end; gap: 4px; height: 90px; margin: 6px 0 4px; }
.out .bars div { flex: 1; background: var(--green); border-radius: 3px 3px 0 0; min-height: 1px; opacity: .85; }
.out .bars div.zero { background: var(--rule); }
.out .axis { display: flex; justify-content: space-between; color: var(--faint); font-size: .74rem; }
.out .note { background: var(--warn-bg); color: var(--warn); border-radius: 10px; padding: 10px 14px; font-size: .88rem; }
.out .snip { max-width: 520px; color: var(--soft); }
.out code { font-size: .82rem; }
`;

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 1000) / 10}%` : "–");
const kpi = (label: string, value: string, sub = "") => `<div class="kpi"><span class="l">${label}</span><span class="v">${value}</span><span class="s">${sub}</span></div>`;
const pill = (s: string) => `<span class="st ${esc(s)}">${esc(s.charAt(0).toUpperCase() + s.slice(1))}</span>`;
const when = (d: Date | null | undefined) => (d ? new Date(d).toLocaleString("en-US", { timeZone: OUTREACH_TZ, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");
const wantsJson = (req: Request) => Boolean(req.is("application/json")) || req.path.endsWith(".json");
const newId = () => `cmp_${Math.random().toString(36).slice(2, 10)}`;

const StepSchema = z.object({ delay_days: z.coerce.number().int().min(0).max(60).default(3), subject: z.string().max(300).default(""), body: z.string().min(1).max(10000) });
const SettingsSchema = z.object({
  timezone: z.string().max(60).refine((tz) => { try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; } }, "Unknown timezone"),
  days: z.array(z.number().int().min(0).max(6)).min(1), start_hour: z.number().int().min(0).max(23), end_hour: z.number().int().min(1).max(24),
  track_opens: z.boolean(), track_clicks: z.boolean(), list_unsubscribe: z.boolean(), footer: z.string().max(2000),
}).partial();
const CampaignSchema = z.object({ name: z.string().trim().min(1).max(120), steps: z.array(StepSchema).max(8).optional(), settings: SettingsSchema.optional() });

function kpiRow(t: Totals) {
  return `<div class="kpis">
    ${kpi("People emailed", t.contacted.toLocaleString("en-US"), `${t.sent.toLocaleString("en-US")} emails · ${t.queued.toLocaleString("en-US")} still waiting`)}
    ${kpi("Opened", pct(t.opened, t.contacted), `${t.opened.toLocaleString("en-US")} people`)}
    ${kpi("Clicked", pct(t.clicked, t.contacted), `${t.clicked.toLocaleString("en-US")} people`)}
    ${kpi("Replied", pct(t.replied, t.contacted), `${t.replied.toLocaleString("en-US")} people`)}
    ${kpi("Bounced", pct(t.bounced, t.contacted), `${t.bounced.toLocaleString("en-US")} address${t.bounced === 1 ? "" : "es"}`)}
    ${kpi("Unsubscribed", pct(t.unsubscribed, t.contacted), `${t.unsubscribed.toLocaleString("en-US")} people`)}
  </div>`;
}
function dayBars(days: { day: string; sent: number }[]) {
  const max = Math.max(1, ...days.map((d) => d.sent));
  const label = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  return `<div class="bars" role="img" aria-label="Emails sent per day">${days.map((d) => `<div class="${d.sent ? "" : "zero"}" style="height:${Math.max(1, Math.round((d.sent / max) * 100))}%" title="${label(d.day)}: ${d.sent} sent"></div>`).join("")}</div>
    <div class="axis"><span>${label(days[0].day)}</span><span>Emails sent per day (most: ${max})</span><span>${label(days[days.length - 1].day)}</span></div>`;
}
function repliesTable(list: ReplyRow[], showCampaign: boolean) {
  if (!list.length) return `<p class="soft">No replies yet.</p>`;
  return `<div class="scroll"><table><tr><th>When</th><th>Who</th>${showCampaign ? "<th>Campaign</th>" : ""}<th>After</th><th>First lines</th><th>Mailbox</th></tr>${list.map((r) => `<tr>
    <td style="white-space:nowrap">${esc(when(r.at))}</td>
    <td>${esc([r.first_name, r.last_name].filter(Boolean).join(" ") || r.from_email)}<span class="sub">${esc(r.from_email)}${r.company ? ` · ${esc(r.company)}` : ""}</span></td>
    ${showCampaign ? `<td><a href="/admin/outreach/c/${esc(r.campaign_id)}">${esc(r.campaign)}</a></td>` : ""}
    <td style="white-space:nowrap">Email ${r.step + 1}${r.kind === "auto" ? '<span class="sub">auto-reply</span>' : r.kind === "bounce" ? '<span class="sub">bounce</span>' : ""}</td>
    <td class="snip">${esc(r.snippet)}</td>
    <td>${esc(r.mailbox)}</td></tr>`).join("")}</table></div>`;
}

// What still has to be done before anything can send, in order.
function setupNote(mailboxes: unknown[]) {
  const sa = serviceAccount();
  if (!sa) return `<p class="note"><b>Not connected to Google yet.</b> Sending starts once the <code>OUTREACH_GOOGLE_SA</code> setting holds a Google service account key that the Workspace admin has authorized for the mailboxes. Nothing is sent until then.</p>`;
  if (!mailboxes.length) return `<p class="note">Connected as <code>${esc(sa.client_email)}</code>. Add the mailboxes to send from below, then press <b>Check</b> on each.</p>`;
  return "";
}

export function mountOutreach(admin: Router, nav: () => Promise<string>) {
  const shell = async (title: string, body: string) => page(`Admin · ${title}`, `${await nav()}<style>${CSS}</style><section class="out">${body}</section>`, { noindex: true });
  const fail = async (res: Response, req: Request, status: number, message: string, back = "/admin/outreach") =>
    wantsJson(req) ? res.status(status).json({ ok: false, error: message }) : res.status(status).send(await shell("Outreach", `<h1>Not done</h1><p class="err">${esc(message)}</p><p><a href="${back}">Back</a></p>`));
  const getCampaign = async (id: string) => (await pool.query<Campaign>(`SELECT * FROM outreach_campaigns WHERE id = $1`, [id])).rows[0];
  const json = express.json({ limit: "8mb" });

  // ---- Overview ----
  async function overview() {
    const [{ rows: campaigns }, totals, mailboxes, days, replies] = await Promise.all([
      pool.query<Campaign>(`SELECT * FROM outreach_campaigns ORDER BY created_at DESC`), campaignTotals(), mailboxStats(), dailyStats(14), recentReplies({ limit: 15 }),
    ]);
    return { campaigns, totals, mailboxes, days, replies, all: { ...blank(), ...sumTotals(totals.values()) } };
  }
  const blank = (): Totals => ({ leads: 0, queued: 0, active: 0, finished: 0, replied: 0, bounced: 0, unsubscribed: 0, stopped: 0, error: 0, contacted: 0, sent: 0, opened: 0, clicked: 0 });

  admin.get("/outreach/summary.json", async (_req, res) => {
    const o = await overview();
    res.json({
      connected: gmailReady(), totals: o.all, days: o.days, mailboxes: o.mailboxes,
      campaigns: o.campaigns.map((c) => ({ id: c.id, name: c.name, status: c.status, steps: c.steps, settings: settingsOf(c), sending_now: c.status === "active" && inWindow(settingsOf(c)), totals: o.totals.get(c.id) ?? blank() })),
    });
  });
  admin.get("/outreach/replies.json", async (req, res) => {
    const since = req.query.since ? new Date(String(req.query.since)) : null;
    res.json({ replies: await recentReplies({ campaignId: req.query.campaign ? String(req.query.campaign) : null, kinds: ["reply", "auto", "bounce"], limit: 500, since: since && !Number.isNaN(since.getTime()) ? since : null }) });
  });

  admin.get("/outreach", async (_req, res) => {
    const o = await overview();
    const campaignRows = o.campaigns.map((c) => {
      const t = o.totals.get(c.id) ?? blank();
      return `<tr><td><a href="/admin/outreach/c/${esc(c.id)}"><b>${esc(c.name)}</b></a><span class="sub">${c.steps.length} email${c.steps.length === 1 ? "" : "s"} in the sequence</span></td>
        <td>${pill(c.status)}${c.status === "active" && !inWindow(settingsOf(c)) ? '<span class="sub">outside sending hours</span>' : ""}</td>
        <td class="num">${t.leads}</td><td class="num">${t.contacted}</td><td class="num">${pct(t.opened, t.contacted)}</td><td class="num">${pct(t.clicked, t.contacted)}</td>
        <td class="num">${pct(t.replied, t.contacted)}<span class="sub">${t.replied}</span></td><td class="num">${pct(t.bounced, t.contacted)}</td></tr>`;
    }).join("");
    const mailboxRows = o.mailboxes.map((m) => `<tr>
      <td><b>${esc(m.email)}</b><span class="sub">${esc(m.name)}</span></td>
      <td>${m.active ? pill("active") : pill("paused")}${m.last_error ? `<span class="sub err" title="${esc(when(m.last_error_at))}">${esc(m.last_error)}</span>` : m.checked_at ? `<span class="sub">Checked ${esc(when(m.checked_at))}</span>` : ""}</td>
      <td class="num">${m.sent_today} / ${m.daily_limit}</td><td class="num">${m.sent_7d}</td><td class="num">${m.replies}</td><td class="num">${m.bounces}</td>
      <td><form class="row" method="post" action="/admin/outreach/mailboxes/${encodeURIComponent(m.email)}" style="gap:6px;flex-wrap:nowrap">
        <input name="daily_limit" type="number" min="1" max="200" value="${m.daily_limit}" style="width:76px;padding:5px 8px" aria-label="Emails a day">
        <button class="btn alt sm" name="action" value="save">Save</button>
        <button class="btn alt sm" name="action" value="${m.active ? "pause" : "resume"}">${m.active ? "Pause" : "Resume"}</button>
        <button class="btn alt sm" name="action" value="check">Check</button></form></td></tr>`).join("");
    res.send(await shell("Outreach", `<h1 style="font-size:clamp(1.7rem,3.2vw,2.3rem)">Outreach</h1>
      <p class="soft">Cold email sequences sent from the Workspace mailboxes. Rates count people, not emails. Opens run high (mail apps load images by themselves), so judge a campaign by replies.</p>
      ${setupNote(o.mailboxes)}
      ${kpiRow(o.all)}
      ${dayBars(o.days)}
      <h2>Campaigns</h2>
      <div class="scroll"><table><tr><th>Campaign</th><th>Status</th><th class="num">People</th><th class="num">Emailed</th><th class="num">Opened</th><th class="num">Clicked</th><th class="num">Replied</th><th class="num">Bounced</th></tr>
      ${campaignRows || `<tr><td colspan="8" class="soft">No campaigns yet.</td></tr>`}</table></div>
      <form class="row" method="post" action="/admin/outreach/campaigns" style="margin-top:12px;max-width:520px"><label>New campaign<input name="name" required maxlength="120" placeholder="Law firms, January"></label><button class="btn">Create</button></form>
      <h2>Mailboxes</h2>
      <div class="scroll"><table><tr><th>Mailbox</th><th>Status</th><th class="num">Sent today</th><th class="num">Last 7 days</th><th class="num">Replies</th><th class="num">Bounces</th><th>Emails a day</th></tr>
      ${mailboxRows || `<tr><td colspan="7" class="soft">No mailboxes yet.</td></tr>`}</table></div>
      <form class="row" method="post" action="/admin/outreach/mailboxes" style="margin-top:12px;max-width:760px">
        <label>Mailbox address<input name="email" type="email" required placeholder="ryan@sendthepaper.com"></label>
        <label>Name people see<input name="name" required maxlength="80" placeholder="Ryan Tish"></label>
        <label class="narrow">Emails a day<input name="daily_limit" type="number" min="1" max="200" value="25"></label>
        <button class="btn">Add mailbox</button></form>
      <h2>Latest replies</h2>
      ${repliesTable(o.replies, true)}
      <h2>Do not contact</h2>
      <p class="soft">Addresses here are never emailed by any campaign (for example everyone the Instantly campaigns already reached, replied or unsubscribed). One address per line.</p>
      <form method="post" action="/admin/outreach/suppress" style="display:grid;gap:10px;max-width:520px"><textarea name="emails" style="min-height:90px" placeholder="someone@example.com"></textarea><div><button class="btn alt">Add to the do-not-contact list</button></div></form>`));
  });

  // ---- Mailboxes ----
  admin.post("/outreach/mailboxes", json, async (req, res) => {
    const p = z.object({ email: z.string().trim().email().max(254), name: z.string().trim().min(1).max(80), daily_limit: z.coerce.number().int().min(1).max(200).default(25) }).safeParse(req.body);
    if (!p.success) return fail(res, req, 422, p.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    await pool.query(`INSERT INTO outreach_mailboxes (email, name, daily_limit) VALUES ($1, $2, $3) ON CONFLICT (email) DO UPDATE SET name = $2, daily_limit = $3`, [normEmail(p.data.email), p.data.name, p.data.daily_limit]);
    wantsJson(req) ? res.json({ ok: true }) : res.redirect(303, "/admin/outreach");
  });
  admin.post("/outreach/mailboxes/:email", json, async (req, res) => {
    const email = normEmail(String(req.params.email));
    const action = String(req.body?.action ?? "save");
    if (action === "check") {
      // Signs in as the mailbox and reads its profile: proves the key, the delegation and the address in one go.
      const r = await mailboxProfile(email).then((x) => ({ ok: true, text: `Connected: ${x.emailAddress}` }), (e) => ({ ok: false, text: e instanceof Error ? e.message : String(e) }));
      await pool.query(`UPDATE outreach_mailboxes SET checked_at = CASE WHEN $2 THEN now() ELSE checked_at END, last_error = CASE WHEN $2 THEN NULL ELSE $3 END, last_error_at = CASE WHEN $2 THEN NULL ELSE now() END WHERE email = $1`, [email, r.ok, r.text.slice(0, 500)]);
      return wantsJson(req) ? res.status(r.ok ? 200 : 502).json(r) : res.redirect(303, "/admin/outreach");
    }
    if (action === "pause" || action === "resume") await pool.query(`UPDATE outreach_mailboxes SET active = $2 WHERE email = $1`, [email, action === "resume"]);
    else {
      const limit = Number(req.body?.daily_limit);
      if (!Number.isInteger(limit) || limit < 1 || limit > 200) return fail(res, req, 422, "Emails a day must be a whole number from 1 to 200.");
      await pool.query(`UPDATE outreach_mailboxes SET daily_limit = $2 WHERE email = $1`, [email, limit]);
    }
    wantsJson(req) ? res.json({ ok: true }) : res.redirect(303, "/admin/outreach");
  });

  admin.post("/outreach/suppress", json, async (req, res) => {
    const raw: string[] = Array.isArray(req.body?.emails) ? req.body.emails.map(String) : String(req.body?.emails ?? "").split(/[\s,;]+/);
    const emails = [...new Set(raw.map(normEmail).filter((e) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(e)))];
    for (const e of emails) await unsubscribe(e, "outreach-suppressed");
    if (emails.length) await pool.query(`UPDATE outreach_leads SET status = 'unsubscribed', next_at = NULL WHERE status IN ('queued', 'active') AND lower(email) = ANY($1)`, [emails]);
    wantsJson(req) ? res.json({ ok: true, added: emails.length }) : res.send(await shell("Outreach", `<h1>Added ${emails.length} address${emails.length === 1 ? "" : "es"}</h1><p>They won't be emailed by any campaign.</p><p><a href="/admin/outreach">Back to Outreach</a></p>`));
  });

  // ---- Campaigns ----
  admin.post("/outreach/campaigns", json, async (req, res) => {
    const p = CampaignSchema.safeParse(req.body);
    if (!p.success) return fail(res, req, 422, p.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    const id = newId();
    await pool.query(`INSERT INTO outreach_campaigns (id, name, steps, settings) VALUES ($1, $2, $3, $4)`, [id, p.data.name, JSON.stringify(p.data.steps ?? []), JSON.stringify(p.data.settings ?? {})]);
    wantsJson(req) ? res.json({ ok: true, id }) : res.redirect(303, `/admin/outreach/c/${id}`);
  });

  admin.get("/outreach/c/:id.json", async (req, res) => {
    const c = await getCampaign(String(req.params.id));
    if (!c) return res.status(404).json({ ok: false, error: "No such campaign" });
    const [totals, steps, { rows: leads }] = await Promise.all([campaignTotals(), stepStats(c.id), pool.query(`SELECT id, email, first_name, last_name, company, vars, status, step, mailbox, next_at, note, replied_at FROM outreach_leads WHERE campaign_id = $1 ORDER BY id`, [c.id])]);
    res.json({ id: c.id, name: c.name, status: c.status, steps: c.steps, settings: settingsOf(c), totals: totals.get(c.id) ?? blank(), step_stats: steps, leads });
  });

  admin.get("/outreach/c/:id", async (req, res) => {
    const c = await getCampaign(String(req.params.id));
    if (!c) return fail(res, req, 404, "No such campaign.");
    const s = settingsOf(c);
    const filter = (LEAD_STATUSES as readonly string[]).includes(String(req.query.status)) ? (String(req.query.status) as LeadStatus) : null;
    const [totals, steps, days, replies, { rows: leads }, { rows: mailboxes }] = await Promise.all([
      campaignTotals(), stepStats(c.id), dailyStats(14, c.id), recentReplies({ campaignId: c.id, kinds: ["reply", "auto", "bounce"], limit: 30 }),
      pool.query<Lead & { sent: string; opens: string; clicks: string; last_sent: Date | null }>(
        `SELECT l.*, x.sent, x.opens, x.clicks, x.last_sent FROM outreach_leads l
           LEFT JOIN LATERAL (SELECT count(*) AS sent, COALESCE(sum(opens), 0) AS opens, COALESCE(sum(clicks), 0) AS clicks, max(sent_at) AS last_sent FROM outreach_sends s WHERE s.lead_id = l.id AND s.sent_at IS NOT NULL) x ON true
          WHERE l.campaign_id = $1 AND ($2::text IS NULL OR l.status = $2)
          ORDER BY (l.status = 'error') DESC, x.last_sent DESC NULLS LAST, l.id LIMIT 300`, [c.id, filter]),
      pool.query<Mailbox>(`SELECT * FROM outreach_mailboxes WHERE active ORDER BY email`),
    ]);
    const t = totals.get(c.id) ?? blank();
    const stepRows = c.steps.map((st, i) => {
      const x = steps.find((r) => r.step === i) ?? { sent: 0, opened: 0, clicked: 0, replied: 0, bounced: 0 };
      return `<tr><td>Email ${i + 1}<span class="sub">${i ? `${st.delay_days} day${st.delay_days === 1 ? "" : "s"} after email ${i}` : "first email"}</span></td><td>${esc(st.subject || "(reply in the same conversation)")}</td>
        <td class="num">${x.sent}</td><td class="num">${pct(x.opened, x.sent)}</td><td class="num">${pct(x.clicked, x.sent)}</td><td class="num">${x.replied}</td><td class="num">${x.bounced}</td></tr>`;
    }).join("");
    const stepForms = [...c.steps, { delay_days: c.steps.length ? 3 : 0, subject: "", body: "" }].map((st, i) => `<div class="step">
      <div class="row"><b style="flex:0 0 auto;align-self:center">${i < c.steps.length ? `Email ${i + 1}` : `Add email ${i + 1}`}</b>
        ${i ? `<label class="narrow">Days after email ${i}<input name="delay_${i}" type="number" min="1" max="60" value="${st.delay_days || 3}"></label>` : ""}
        <label>Subject${i ? ' <span class="soft">(leave empty to reply in the same conversation)</span>' : ""}<input name="subject_${i}" maxlength="300" value="${esc(st.subject)}"></label></div>
      <label>Message<textarea name="body_${i}" maxlength="10000" placeholder="${i < c.steps.length ? "" : "Leave empty if the sequence ends here."}">${esc(st.body)}</textarea></label></div>`).join("");
    const dayBoxes = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d, i) => `<label style="display:inline-flex;gap:5px;align-items:center;font-weight:400"><input type="checkbox" name="day_${i}" value="1" style="width:auto"${s.days.includes(i) ? " checked" : ""}>${d}</label>`).join(" ");
    const tick = (name: string, label: string, on: boolean) => `<label style="display:flex;gap:8px;align-items:center;font-weight:400"><input type="checkbox" name="${name}" value="1" style="width:auto"${on ? " checked" : ""}>${label}</label>`;
    const leadRows = leads.map((l) => `<tr>
      <td>${esc([l.first_name, l.last_name].filter(Boolean).join(" ") || "–")}<span class="sub">${esc(l.email)}${l.company ? ` · ${esc(l.company)}` : ""}</span></td>
      <td>${pill(l.status)}${l.note ? `<span class="sub err">${esc(l.note)}</span>` : ""}</td>
      <td class="num">${Number(l.sent)} / ${c.steps.length}</td><td class="num">${Number(l.opens)}</td><td class="num">${Number(l.clicks)}</td>
      <td style="white-space:nowrap">${esc(when(l.last_sent))}<span class="sub">${l.status === "active" && l.next_at ? `next ${esc(when(l.next_at))}` : esc(l.mailbox ?? "")}</span></td>
      <td><form class="inline" method="post" action="/admin/outreach/leads/${l.id}"><input type="hidden" name="back" value="${esc(c.id)}">${l.status === "queued" || l.status === "active"
        ? `<button class="btn alt sm" name="action" value="stop">Stop</button>` : l.status === "stopped" || l.status === "error" ? `<button class="btn alt sm" name="action" value="resume">Resume</button>` : ""}</form></td></tr>`).join("");
    const statusTabs = [["", `All ${t.leads}`], ...LEAD_STATUSES.filter((x) => t[x]).map((x) => [x, `${x.charAt(0).toUpperCase() + x.slice(1)} ${t[x]}`])]
      .map(([k, label]) => (k === (filter ?? "") ? `<b>${esc(label)}</b>` : `<a href="/admin/outreach/c/${esc(c.id)}${k ? `?status=${k}` : ""}#people">${esc(label)}</a>`)).join(" · ");
    const canStart = c.steps.length > 0;
    res.send(await shell(c.name, `<p style="margin:0 0 8px"><a href="/admin/outreach" class="soft" style="text-decoration:none">← Outreach</a></p>
      <div class="row" style="align-items:center"><h1 style="font-size:clamp(1.5rem,3vw,2rem);margin:0;flex:1 1 auto">${esc(c.name)}</h1>${pill(c.status)}
        <form class="inline" method="post" action="/admin/outreach/c/${esc(c.id)}/status">${c.status === "active"
          ? `<button class="btn alt" name="status" value="paused">Pause sending</button>`
          : `<button class="btn green" name="status" value="active"${canStart ? "" : " disabled"}>${c.status === "paused" ? "Resume sending" : "Start sending"}</button>`}</form></div>
      <p class="soft">${c.status === "active" ? (inWindow(s) ? "Sending now." : "Active, and outside its sending hours right now.") : canStart ? "Nothing is sent until you press Start." : "Write the first email below before starting."} ${t.queued} waiting for their first email, ${t.active} part-way through.</p>
      ${!mailboxes.length ? `<p class="note">No active mailbox to send from. Add one on the <a href="/admin/outreach">Outreach page</a>.</p>` : ""}
      ${kpiRow(t)}
      ${dayBars(days)}
      <h2>By email</h2>
      <div class="scroll"><table><tr><th>Step</th><th>Subject</th><th class="num">Sent</th><th class="num">Opened</th><th class="num">Clicked</th><th class="num">Replies</th><th class="num">Bounces</th></tr>${stepRows || `<tr><td colspan="7" class="soft">No emails in the sequence yet.</td></tr>`}</table></div>
      <h2>Replies, auto-replies and bounces</h2>
      ${repliesTable(replies, false)}

      <h2 id="sequence">Sequence</h2>
      <p class="soft">Fields: <code>{{first_name}}</code> <code>{{last_name}}</code> <code>{{company}}</code> <code>{{sender_first_name}}</code> <code>{{sender_name}}</code> <code>{{unsubscribe_url}}</code>, and any other column of the lead list. <code>{{first_name|there}}</code> uses "there" when the person has no first name; without a fallback, a person missing the field is not emailed. Links: paste the address, or write <code>[words](https://…)</code>.</p>
      <form method="post" action="/admin/outreach/c/${esc(c.id)}" style="display:grid;gap:14px">
        <label style="max-width:520px">Campaign name<input name="name" required maxlength="120" value="${esc(c.name)}"></label>
        ${stepForms}
        <div class="step">
          <b>Sending hours and tracking</b>
          <div class="row"><label class="narrow">From (hour)<input name="start_hour" type="number" min="0" max="23" value="${s.start_hour}"></label><label class="narrow">Until (hour)<input name="end_hour" type="number" min="1" max="24" value="${s.end_hour}"></label><label>Timezone<input name="timezone" value="${esc(s.timezone)}"></label></div>
          <div style="display:flex;flex-wrap:wrap;gap:12px">${dayBoxes}</div>
          ${tick("track_opens", "Track opens (adds an invisible image; emails go out as HTML)", s.track_opens)}
          ${tick("track_clicks", "Track clicks (links pass through sendmypaper.com)", s.track_clicks)}
          ${tick("list_unsubscribe", "Add the one-click unsubscribe header mail apps show as an Unsubscribe button", s.list_unsubscribe)}
          <label>Footer under every email <span class="soft">(US law asks for a postal address and a way to opt out in commercial email)</span><textarea name="footer" maxlength="2000" style="min-height:70px">${esc(s.footer)}</textarea></label>
        </div>
        <div><button class="btn">Save sequence and settings</button></div>
      </form>

      <h2>Send yourself a test</h2>
      <form class="row" method="post" action="/admin/outreach/c/${esc(c.id)}/test" style="max-width:860px">
        <label class="narrow">Email<select name="step">${c.steps.map((_, i) => `<option value="${i}">${i + 1}</option>`).join("")}</select></label>
        <label>From<select name="mailbox">${mailboxes.map((m) => `<option>${esc(m.email)}</option>`).join("")}</select></label>
        <label>To<input name="to" type="email" required value="${esc(env.notifyEmail)}"></label>
        <button class="btn alt"${c.steps.length && mailboxes.length ? "" : " disabled"}>Send test</button></form>
      <p class="soft">Uses the first person on the list for the fields (or sample values), with "[TEST]" in the subject. Not counted anywhere.</p>

      <h2 id="people">People</h2>
      <p>${statusTabs} · <a href="/admin/outreach/c/${esc(c.id)}/leads.csv">Download CSV</a></p>
      <div class="scroll"><table><tr><th>Who</th><th>Status</th><th class="num">Emails</th><th class="num">Opens</th><th class="num">Clicks</th><th>Last email</th><th></th></tr>
      ${leadRows || `<tr><td colspan="7" class="soft">Nobody here yet.</td></tr>`}</table></div>
      ${leads.length === 300 ? `<p class="soft">Showing the first 300. The CSV has everyone.</p>` : ""}
      <h2>Add people</h2>
      <p class="soft">A CSV with a header row. It needs an <code>email</code> column; <code>first_name</code>, <code>last_name</code> and <code>company</code> are recognised, and every other column becomes a field you can use in the emails. People on the do-not-contact list or already in another campaign are left out.</p>
      <div style="display:grid;gap:10px;max-width:720px"><input type="file" id="csvfile" accept=".csv,text/csv,text/plain">
        <textarea id="csvtext" style="min-height:110px" placeholder="email,first_name,company&#10;dana@example.com,Dana,Acme Legal"></textarea>
        <div><button class="btn" id="csvgo" type="button">Add people</button> <span id="csvmsg" class="soft"></span></div></div>
      <script>
      (() => {
        const file = document.getElementById("csvfile"), text = document.getElementById("csvtext"), msg = document.getElementById("csvmsg");
        file.addEventListener("change", async () => { if (file.files[0]) text.value = await file.files[0].text(); });
        document.getElementById("csvgo").addEventListener("click", async () => {
          if (!text.value.trim()) { msg.textContent = "Choose a file or paste the list first."; return; }
          msg.textContent = "Adding…";
          const r = await fetch(${JSON.stringify(`/admin/outreach/c/${c.id}/leads`)}, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csv: text.value }) });
          const j = await r.json().catch(() => ({}));
          if (!r.ok) { msg.textContent = j.error || "That didn't work."; return; }
          msg.textContent = "Added " + j.added + ". Left out: " + j.unsubscribed + " on the do-not-contact list, " + j.in_other_campaign + " already in another campaign, " + j.already_in_campaign + " already here, " + j.duplicates + " repeated in the file, " + j.invalid.length + " without a valid email.";
          if (j.added) setTimeout(() => location.reload(), 2500);
        });
      })();
      </script>`));
  });

  admin.post("/outreach/c/:id", json, async (req, res) => {
    const c = await getCampaign(String(req.params.id));
    if (!c) return fail(res, req, 404, "No such campaign.");
    const back = `/admin/outreach/c/${c.id}`;
    let input: unknown = req.body;
    if (!req.is("application/json")) {
      // The form: steps are numbered fields; a step with an empty message ends the sequence.
      const b = req.body as Record<string, string>;
      const steps = [];
      for (let i = 0; i < 8 && typeof b[`body_${i}`] === "string"; i++) {
        if (!b[`body_${i}`].trim()) break;
        steps.push({ delay_days: i ? b[`delay_${i}`] || 3 : 0, subject: (b[`subject_${i}`] ?? "").trim(), body: b[`body_${i}`].replace(/\r\n/g, "\n") });
      }
      input = {
        name: b.name, steps,
        settings: {
          timezone: (b.timezone ?? "").trim() || DEFAULT_SETTINGS.timezone, days: [0, 1, 2, 3, 4, 5, 6].filter((d) => b[`day_${d}`] === "1"),
          start_hour: Number(b.start_hour), end_hour: Number(b.end_hour), track_opens: b.track_opens === "1", track_clicks: b.track_clicks === "1", list_unsubscribe: b.list_unsubscribe === "1",
          footer: (b.footer ?? "").replace(/\r\n/g, "\n"),
        },
      };
    }
    const p = CampaignSchema.partial().safeParse(input);
    if (!p.success) return fail(res, req, 422, p.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "), back);
    const settings = { ...c.settings, ...(p.data.settings ?? {}) };
    const merged = settingsOf({ settings });
    if (merged.end_hour <= merged.start_hour) return fail(res, req, 422, "The sending hours must end after they start.", back);
    if (p.data.steps?.length && !p.data.steps[0].subject.trim()) return fail(res, req, 422, "The first email needs a subject.", back);
    await pool.query(`UPDATE outreach_campaigns SET name = $2, steps = $3, settings = $4 WHERE id = $1`, [c.id, p.data.name ?? c.name, JSON.stringify(p.data.steps ?? c.steps), JSON.stringify(settings)]);
    wantsJson(req) ? res.json({ ok: true }) : res.redirect(303, `${back}#sequence`);
  });

  admin.post("/outreach/c/:id/status", json, async (req, res) => {
    const c = await getCampaign(String(req.params.id));
    const status = String(req.body?.status);
    if (!c || (status !== "active" && status !== "paused")) return fail(res, req, 400, "Bad request.");
    if (status === "active" && !c.steps.length) return fail(res, req, 422, "Write the first email before starting.", `/admin/outreach/c/${c.id}`);
    await pool.query(`UPDATE outreach_campaigns SET status = $2 WHERE id = $1`, [c.id, status]);
    wantsJson(req) ? res.json({ ok: true, status }) : res.redirect(303, `/admin/outreach/c/${c.id}`);
  });

  admin.post("/outreach/c/:id/leads", json, async (req, res) => {
    const c = await getCampaign(String(req.params.id));
    if (!c) return res.status(404).json({ ok: false, error: "No such campaign" });
    const parsed = typeof req.body?.csv === "string" ? leadsFromCsv(req.body.csv) : Array.isArray(req.body?.leads) ? leadsFromRows(req.body.leads) : null;
    if (!parsed) return res.status(422).json({ ok: false, error: 'Send {"csv": "…"} or {"leads": [{"email": "…", …}]}.' });
    if (parsed.leads.length > 20000) return res.status(422).json({ ok: false, error: "At most 20,000 people at a time." });
    const r = await addLeads(c.id, parsed.leads, { allowRepeat: req.body?.allow_repeat === true });
    res.json({ ok: true, ...r, duplicates: parsed.duplicates, invalid: parsed.invalid.slice(0, 200) });
  });

  admin.get("/outreach/c/:id/leads.csv", async (req, res) => {
    const id = String(req.params.id);
    const { rows } = await pool.query<Record<string, unknown>>(
      `SELECT l.email, l.first_name, l.last_name, l.company, l.status, l.mailbox, l.step AS emails_sent, l.replied_at, l.note,
              (SELECT COALESCE(sum(opens), 0) FROM outreach_sends s WHERE s.lead_id = l.id) AS opens, (SELECT COALESCE(sum(clicks), 0) FROM outreach_sends s WHERE s.lead_id = l.id) AS clicks
         FROM outreach_leads l WHERE l.campaign_id = $1 ORDER BY l.id`, [id]);
    const cell = (v: unknown) => { const s = v instanceof Date ? v.toISOString() : String(v ?? ""); return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
    const head = ["email", "first_name", "last_name", "company", "status", "mailbox", "emails_sent", "opens", "clicks", "replied_at", "note"];
    res.set({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="outreach-${id}.csv"`, "Cache-Control": "no-store" });
    res.send([head.join(","), ...rows.map((r) => head.map((h) => cell(r[h])).join(","))].join("\r\n") + "\r\n");
  });

  admin.post("/outreach/c/:id/test", json, async (req, res) => {
    const c = await getCampaign(String(req.params.id));
    if (!c) return fail(res, req, 404, "No such campaign.");
    const back = `/admin/outreach/c/${c.id}`;
    const step = Number(req.body?.step ?? 0), to = normEmail(String(req.body?.to ?? ""));
    const { rows: [mb] } = await pool.query<Mailbox>(`SELECT * FROM outreach_mailboxes WHERE email = $1`, [normEmail(String(req.body?.mailbox ?? ""))]);
    if (!c.steps[step] || !mb || !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(to)) return fail(res, req, 422, "Pick an email of the sequence, a mailbox and an address to send the test to.", back);
    const { rows: [first] } = await pool.query<Lead>(`SELECT * FROM outreach_leads WHERE campaign_id = $1 ORDER BY id LIMIT 1`, [c.id]);
    const sample = { ...(first ?? { email: to, first_name: "Dana", last_name: "Kim", company: "Acme Legal", vars: {} }), step } as Lead;
    const mail = composeStep(c, sample, mb, "test", step > 0 ? composeStep(c, { ...sample, step: 0 }, mb, "test").subject : null);
    try {
      const r = await sendMessage(mb.email, buildMime({ from: mb.email, fromName: mb.name, to, subject: `[TEST] ${mail.subject}`, text: mail.text, html: mail.html }));
      const note = mail.missing.length ? ` This person has no value for ${mail.missing.map((k) => `{{${k}}}`).join(", ")}, so the real email to them would not be sent.` : "";
      wantsJson(req) ? res.json({ ok: true, id: r.id, missing: mail.missing }) : res.send(await shell(c.name, `<h1>Test sent</h1><p>Email ${step + 1} went from ${esc(mb.email)} to ${esc(to)}.${esc(note)}</p><p><a href="${back}">Back to the campaign</a></p>`));
    } catch (e) {
      await fail(res, req, 502, e instanceof Error ? e.message : String(e), back);
    }
  });

  admin.post("/outreach/leads/:id", json, async (req, res) => {
    const id = String(req.params.id), action = String(req.body?.action);
    if (!/^\d+$/.test(id)) return fail(res, req, 400, "Bad request.");
    if (action === "stop") await pool.query(`UPDATE outreach_leads SET status = 'stopped', next_at = NULL WHERE id = $1 AND status IN ('queued', 'active')`, [id]);
    // Resume: back into the sequence where it left off. A step whose send is on record is never repeated (sendStep).
    else if (action === "resume") await pool.query(`UPDATE outreach_leads SET status = CASE WHEN mailbox IS NULL THEN 'queued' ELSE 'active' END, next_at = CASE WHEN mailbox IS NULL THEN NULL ELSE now() END, errors = 0, note = NULL WHERE id = $1 AND status IN ('stopped', 'error')`, [id]);
    else return fail(res, req, 400, "Bad request.");
    wantsJson(req) ? res.json({ ok: true }) : res.redirect(303, `/admin/outreach/c/${encodeURIComponent(String(req.body?.back ?? ""))}#people`);
  });

  // "Check for replies now", for an agent that wants fresh numbers before it reads them.
  admin.post("/outreach/sync", json, async (_req, res) => {
    res.json({ ok: true, new_replies: await replyTick() });
  });
}

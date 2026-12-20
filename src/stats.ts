// First-party usage logging: API requests and agent tool calls (shown on /admin/stats, "API Stats"), plus the cookieless
// page-view counter and the /x and /go short links.
// Privacy: no cookies and no stored IPs. A visitor is a hash of IP + user agent + a salt that changes daily, so the
// same person counts once per day and can't be followed across days (the approach Plausible uses).
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { pool } from "./db.ts";
import { esc } from "./render.ts";
import { env } from "./config.ts";
import { track } from "./analytics.ts";

const BOT = /bot|crawl|spider|slurp|preview|fetch|headless|python|curl|wget|httpx|axios|node|go-http|java|monitor|uptime|lighthouse|scan|facebookexternalhit|whatsapp|telegram|discord|slack|skype|embedly|vkshare|pinterest|redditbot|applebot|bingpreview|google-read-aloud|mediapartners|ia_archiver|semrush|ahrefs|gptbot|claude|perplexity|chatgpt|ccbot|bytespider/i;
const SKIP = /^\/(admin|v1|mcp|webhooks|images|files|healthz|ingest|\.well-known)(\/|$)|\.(svg|png|jpg|ico|js|css|json|txt|xml|mp4|webmanifest)$|\/preview$/;

// The salt lives in the database (one row per UTC day), so a deploy or restart doesn't make every returning visitor
// count again; it was in memory until 2026-10-05, which inflated counts on days with many deploys.
let salt = { day: "", value: "" };
async function dailySalt() {
  const day = new Date().toISOString().slice(0, 10);
  if (salt.day === day) return salt.value;
  await pool.query("INSERT INTO stats_salts (day, salt) VALUES ($1, $2) ON CONFLICT (day) DO NOTHING", [day, randomBytes(16).toString("hex")]);
  const { rows } = await pool.query<{ salt: string }>("SELECT salt FROM stats_salts WHERE day = $1", [day]);
  await pool.query("DELETE FROM stats_salts WHERE day < $1::date - 1", [day]);
  salt = { day, value: rows[0].salt };
  return salt.value;
}

// Order pages carry an id; group them so "top pages" isn't a list of order ids.
const normalize = (path: string) => path.replace(/^\/([ob])\/[^/]+(\/pay)?$/, (_m, k, pay) => `/${k}/:id${pay ?? ""}`).slice(0, 200);

function referrerHost(req: Request) {
  const ref = req.get("referer");
  if (!ref) return null;
  try {
    const host = new URL(ref).hostname.replace(/^www\./, "");
    return host === req.hostname.replace(/^www\./, "") ? null : host.slice(0, 120);
  } catch {
    return null;
  }
}

const utmParam = (v: unknown) => (typeof v === "string" && /^[a-z0-9_.-]{1,40}$/i.test(v) ? v.toLowerCase() : null);

// Short tracked links for X/Twitter (2026-11-07): sendmypaper.com/x/<code> logs a click (same cookieless visitor hash
// as page_views, no IP) and 302s to the page with UTM tags, so replies and the bio can be measured end to end
// (click → visit → order, via orders.utm). Unknown codes still land on the homepage, never a 404 on a posted tweet.
export const SHORT_LINKS: Record<string, { to: string; campaign: string }> = {
  bio: { to: "/", campaign: "x_bio" },
  p: { to: "/", campaign: "x_post" },
  psend: { to: "/send", campaign: "x_post" },
  r: { to: "/", campaign: "x_reply" },
  cm: { to: "/send/certified", campaign: "x_reply" },
  letter: { to: "/send/letter", campaign: "x_reply" },
  pc: { to: "/send/postcard", campaign: "x_reply" },
  ai: { to: "/can-ai-send-mail", campaign: "x_reply" },
  wcm: { to: "/what-is-certified-mail", campaign: "x_reply" },
  cancel: { to: "/cancellation-letter-by-mail", campaign: "x_reply" },
};
// Directory / partner listings (2026-11-07, Ryan: "a specific url for TrustRadius"): sendmypaper.com/go/<name> works
// like /x but carries its own utm_source, so each listing's traffic and orders are counted separately. Clicks are
// stored as code "go/<name>" so they never mix into the X/Twitter panel. Add a listing here and deploy before using it.
export const GO_LINKS: Record<string, { to: string; source: string; medium: string; campaign: string }> = {
  trustradius: { to: "/", source: "trustradius", medium: "directory", campaign: "listing" },
};

function logClick(req: Request, code: string) {
  const ua = req.get("user-agent") ?? "";
  const owner = /(?:^|;\s*)sp_owner=1/.test(req.get("cookie") ?? "");
  if (owner || !ua || BOT.test(ua)) return;
  dailySalt()
    .then((salt) => pool.query("INSERT INTO link_clicks (code, visitor, referrer_host) VALUES ($1, $2, $3)", [code, createHash("sha256").update(`${salt}|${req.ip}|${ua}`).digest("hex").slice(0, 16), referrerHost(req)]))
    .catch((e) => console.error("link_clicks", e));
}

export function shortLink(req: Request, res: Response) {
  const raw = String(req.params.code ?? "bio");
  const code = /^[a-z0-9-]{1,24}$/i.test(raw) ? raw.toLowerCase() : "bio";
  const link = SHORT_LINKS[code] ?? { to: "/", campaign: "x_reply" };
  logClick(req, code);
  const q = new URLSearchParams({ utm_source: "twitter", utm_medium: "social", utm_campaign: link.campaign, utm_content: code });
  res.set("Cache-Control", "no-store").redirect(302, `${link.to}?${q}`);
}

export function goLink(req: Request, res: Response) {
  const raw = String(req.params.name ?? "");
  const name = /^[a-z0-9-]{1,40}$/i.test(raw) ? raw.toLowerCase() : "";
  const link = GO_LINKS[name];
  if (!link) return res.redirect(302, "/"); // never a dead link on someone else's site
  logClick(req, `go/${name}`);
  const q = new URLSearchParams({ utm_source: link.source, utm_medium: link.medium, utm_campaign: link.campaign });
  res.set("Cache-Control", "no-store").redirect(302, `${link.to}?${q}`);
}

export function trackViews(req: Request, res: Response, next: NextFunction) {
  const ua = req.get("user-agent") ?? "";
  const owner = /(?:^|;\s*)sp_owner=1/.test(req.get("cookie") ?? "");
  // Real browsers mark a page visit with Sec-Fetch-Dest: document; scanners, link previews and scripts usually don't.
  const navigation = req.get("sec-fetch-dest") === "document";
  if (!owner && req.method === "GET" && navigation && !SKIP.test(req.path) && ua && !BOT.test(ua) && (req.get("accept") ?? "").includes("text/html")) {
    // Only pages that actually rendered (no 404s or redirects).
    res.on("finish", () => {
      if (res.statusCode !== 200) return;
      dailySalt()
        .then((s) => {
          const visitor = createHash("sha256").update(`${s}|${req.ip}|${ua}`).digest("hex").slice(0, 16);
          return pool.query("INSERT INTO page_views (path, referrer_host, visitor, utm_source, utm_campaign) VALUES ($1, $2, $3, $4, $5)", [normalize(req.path), referrerHost(req), visitor, utmParam(req.query.utm_source), utmParam(req.query.utm_campaign)]);
        })
        .catch((e) => console.error("page_views", e));
    });
  }
  next();
}

// API requests and agent tool calls never load the website, so PostHog's browser snippet can't see them: every one
// is logged here (and mirrored to PostHog as `api_request` / `mcp_tool_called`).
export type ApiCall = { channel: "api" | "mcp"; endpoint: string; status: number; ms: number; client: string; error?: string | null; order_id?: string | null; owner?: boolean };

// Ryan's own API / agent calls send `X-Sendpaper-Owner: <ADMIN_TOKEN>` (set once in his agent's MCP config or curl).
export function isOwnerRequest(req: Request) {
  const v = req.get("x-sendpaper-owner") ?? "";
  return env.adminToken.length >= 12 && v.length === env.adminToken.length && timingSafeEqual(Buffer.from(v), Buffer.from(env.adminToken));
}
export function recordApiCall(c: ApiCall) {
  const client = (c.client || "unknown").slice(0, 120);
  pool
    .query("INSERT INTO api_calls (channel, endpoint, status, ok, ms, client, error, order_id, owner) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)", [
      c.channel, c.endpoint.slice(0, 120), c.status, c.status < 400, Math.round(c.ms), client, c.error?.slice(0, 300) ?? null, c.order_id ?? null, Boolean(c.owner),
    ])
    .catch((e) => console.error("api_calls", e));
  if (c.owner) return;
  track(c.channel === "mcp" ? "mcp_tool_called" : "api_request", `${c.channel === "mcp" ? "agent" : "api"}:${client.split("/")[0]}`, {
    endpoint: c.endpoint, tool: c.channel === "mcp" ? c.endpoint : undefined, status: c.status, ok: c.status < 400, ms: Math.round(c.ms), client, error: c.error ?? undefined, order_id: c.order_id ?? undefined,
  });
}

// "/v1/orders/ord_abc/pay" -> "/v1/orders/:id/pay", so endpoints group in the stats.
export const apiEndpoint = (method: string, path: string) => `${method} ${path.replace(/\/(ord|batch|file|img)_[A-Za-z0-9]+/g, "/:id").replace(/\/$/, "") || "/"}`;

// REST: one row per /v1 request, written when the response finishes. The error is read from our own JSON error body.
export function trackApi(req: Request, res: Response, next: NextFunction) {
  if (req.method === "OPTIONS") return next();
  const start = performance.now();
  let body: any = null;
  const json = res.json.bind(res);
  res.json = (b: any) => { body = b; return json(b); };
  res.on("finish", () => {
    const err = body?.error;
    const fields = Array.isArray(err?.fields) ? err.fields.map((f: { field?: string }) => f.field).filter(Boolean).join(", ") : "";
    recordApiCall({
      channel: "api",
      endpoint: apiEndpoint(req.method, req.baseUrl + req.path),
      status: res.statusCode,
      ms: performance.now() - start,
      client: req.get("x-client") ?? req.get("user-agent")?.split(" ")[0] ?? "unknown",
      error: err ? `${err.type ?? "error"}${fields ? `: ${fields}` : err.message ? `: ${String(err.message).slice(0, 160)}` : ""}` : null,
      order_id: body?.batch?.id ?? (typeof body?.id === "string" ? body.id : null),
      owner: isOwnerRequest(req),
    });
  });
  next();
}

async function q<T>(sql: string, params: unknown[] = []) {
  return (await pool.query(sql, params)).rows as T[];
}

// "Reset stats" (2026-10-14): every number on the page counts from the later of the window start and the reset time.
// Nothing is deleted; clearing the reset brings the full window back.
const RESET = "(SELECT coalesce(max(since), '-infinity'::timestamptz) FROM stats_reset)";

export async function statsResetAt(): Promise<Date | null> {
  return (await q<{ since: Date }>("SELECT since FROM stats_reset"))[0]?.since ?? null;
}
export async function resetStats(clear = false) {
  if (clear) await pool.query("DELETE FROM stats_reset");
  else await pool.query("INSERT INTO stats_reset (id, since) VALUES (1, now()) ON CONFLICT (id) DO UPDATE SET since = now()");
}

const n = (v: unknown) => Number(v ?? 0);
const fmt = (v: number) => v.toLocaleString("en-US");
const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : "–");
export const STATS_WINDOWS = [7, 30, 90] as const;

type Day = { day: string; real: number; bot: number; probe: number; api: number; mcp: number };

// Each call is sorted into one of three kinds (Ryan, 2026-12-20: "real calls vs. likely fraudulent"). A guess from the
// URL, status and app name, not proof:
// - probe: a REST call to a URL we don't have (404 "No such endpoint") or one that looks for secrets or config files
//   (.env, .git, config, .php, wp-…, .aws, backups). Scanners do this to every site.
// - bot: directory and uptime checkers, crawlers and data-enrichment bots (their app name says so), and agents calling
//   a tool that doesn't exist (MCP directories probing whether we answer).
// - real: everything else, including real people's validation errors.
export const CALL_KINDS = ["real", "bot", "probe"] as const;
export type CallKind = (typeof CALL_KINDS)[number];
export const KIND_LABEL: Record<CallKind, string> = { real: "Real use", bot: "Bots and directory checkers", probe: "Probing (unknown URLs, secret files)" };
const PROBE_PATH = String.raw`(\.env|\.git|\.aws|\.ssh|config|\.php|wp-|phpinfo|actuator|backup|\.sql|\.bak|secret|credential|\.ds_store|server-status)`;
const BOT_APP = "(bot|probe|check|crawl|collector|index|scout|enrich|monitor|spider|scan|sync|go-http-client|uptime|health)";
export const KIND_SQL = `CASE
  WHEN channel = 'api' AND ((status = 404 AND coalesce(error, '') LIKE 'not_found:%') OR endpoint ~* '${PROBE_PATH}') THEN 'probe'
  WHEN endpoint LIKE '\\_\\_%' OR split_part(client, '/', 1) ~* '${BOT_APP}' THEN 'bot'
  ELSE 'real' END`;

// Stacked column chart: real use (green) under bots (lime) under probing (red), a tooltip per day with the channel
// split, weekly date labels.
function dailyChart(days: Day[]) {
  const W = 960, H = 220, top = 16, bottom = 28, left = 36, right = 8;
  const max = Math.max(1, ...days.map((d) => d.real + d.bot + d.probe));
  const step = (W - left - right) / days.length;
  const bw = Math.max(2, step - 2);
  const y = (v: number) => top + (H - top - bottom) * (1 - v / max);
  const ticks = [...new Set([0, Math.ceil(max / 2), max])];
  const grid = ticks.map((t) => `<line x1="${left}" x2="${W - right}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${left - 6}" y="${y(t) + 4}" class="tick" text-anchor="end">${t}</text>`).join("");
  const every = Math.max(1, Math.round(days.length / 5));
  const bars = days.map((d, i) => {
    const x = left + i * step + 1;
    const label = new Date(d.day + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
    const hr = H - bottom - y(d.real), hb = H - bottom - y(d.bot), hp = H - bottom - y(d.probe);
    return `<g class="col"><rect x="${x}" y="${top}" width="${bw}" height="${H - top - bottom}" class="hit"><title>${label}: ${d.real} real, ${d.bot} bots and checkers, ${d.probe} probing (${d.mcp} agent tool calls, ${d.api} API calls)</title></rect>
      ${d.real ? `<rect x="${x}" y="${H - bottom - hr}" width="${bw}" height="${hr}" class="bar real"/>` : ""}
      ${d.bot ? `<rect x="${x}" y="${H - bottom - hr - hb}" width="${bw}" height="${hb}" class="bar bot"/>` : ""}
      ${d.probe ? `<rect x="${x}" y="${H - bottom - hr - hb - hp}" width="${bw}" height="${hp}" class="bar probe"/>` : ""}
      ${i % every === 0 ? `<text x="${x + bw / 2}" y="${H - 8}" class="tick" text-anchor="middle">${label}</text>` : ""}</g>`;
  }).join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="API and agent calls per day" class="chart">${grid}${bars}</svg>`;
}

// /admin/stats = "API Stats" (Ryan, 2026-12-20: "only look at MCP and API usage, which PostHog doesn't have insight
// into"). Website traffic, X/listing links, address checks and the discount panel were removed; PostHog covers the website.
export type LogOpts = { page?: number; kind?: string };
const LOG_PAGE = 50;
export async function statsPage(windowDays: number, log: LogOpts = {}) {
  const SINCE = `greatest(now() - interval '${windowDays} days', ${RESET})`;
  const logKind = (CALL_KINDS as readonly string[]).includes(log.kind ?? "") ? (log.kind as CallKind) : null;
  const logPage = Math.max(1, Math.floor(Number(log.page) || 1));
  const [daysRaw, totals, endpoints, clients, orders, errors, kinds, logRows, logCount] = await Promise.all([
    q<{ day: string; api: string; mcp: string; real: string; bot: string; probe: string }>(`
      SELECT to_char(d, 'YYYY-MM-DD') AS day, count(c.id) FILTER (WHERE c.channel = 'api') AS api, count(c.id) FILTER (WHERE c.channel = 'mcp') AS mcp,
             count(c.id) FILTER (WHERE c.kind = 'real') AS real, count(c.id) FILTER (WHERE c.kind = 'bot') AS bot, count(c.id) FILTER (WHERE c.kind = 'probe') AS probe
      FROM generate_series((now() AT TIME ZONE 'UTC')::date - ${windowDays - 1}, (now() AT TIME ZONE 'UTC')::date, '1 day') d
      LEFT JOIN (SELECT id, at, channel, ${KIND_SQL} AS kind FROM api_calls WHERE NOT owner AND at >= ${RESET}) c ON (c.at AT TIME ZONE 'UTC')::date = d
      GROUP BY d ORDER BY d`),
    q<{ channel: string; calls: string; errors: string; clients: string; p50: string; p95: string; today: string }>(`
      SELECT channel, count(*) AS calls, count(*) FILTER (WHERE NOT ok) AS errors, count(DISTINCT split_part(client, '/', 1)) AS clients,
             percentile_disc(0.5) WITHIN GROUP (ORDER BY ms) AS p50, percentile_disc(0.95) WITHIN GROUP (ORDER BY ms) AS p95,
             count(*) FILTER (WHERE (at AT TIME ZONE 'UTC')::date = (now() AT TIME ZONE 'UTC')::date) AS today
      FROM api_calls WHERE NOT owner AND at > ${SINCE} GROUP BY channel`),
    q<{ endpoint: string; channel: string; calls: string; errors: string; p50: string }>(`
      SELECT endpoint, channel, count(*) AS calls, count(*) FILTER (WHERE NOT ok) AS errors, percentile_disc(0.5) WITHIN GROUP (ORDER BY ms) AS p50
      FROM api_calls WHERE NOT owner AND at > ${SINCE} GROUP BY endpoint, channel ORDER BY calls DESC LIMIT 20`),
    q<{ client: string; channel: string; calls: string; errors: string; orders: string; days: string; last: string }>(`
      SELECT split_part(client, '/', 1) AS client, channel, count(*) AS calls, count(*) FILTER (WHERE NOT ok) AS errors,
             count(DISTINCT order_id) AS orders, count(DISTINCT (at AT TIME ZONE 'UTC')::date) AS days,
             to_char(max(at) AT TIME ZONE 'UTC', 'Mon DD HH24:MI') AS last
      FROM api_calls WHERE NOT owner AND at > ${SINCE} GROUP BY 1, 2 ORDER BY calls DESC LIMIT 20`),
    q<{ source: string; created: string; checkout: string; paid: string; mailed: string; cents: string }>(`
      SELECT source, count(*) AS created,
             count(*) FILTER (WHERE stripe_session IS NOT NULL OR status IN ('paid','printing','mailed')) AS checkout,
             count(*) FILTER (WHERE status IN ('paid','printing','mailed')) AS paid,
             count(*) FILTER (WHERE status = 'mailed') AS mailed,
             coalesce(sum(price_cents) FILTER (WHERE status IN ('paid','printing','mailed') AND NOT free_offer), 0) AS cents
      FROM orders WHERE created_at > ${SINCE} AND NOT is_test AND source IN ('mcp', 'api') GROUP BY source`),
    q<{ at: string; channel: string; endpoint: string; status: string; client: string; error: string }>(`
      SELECT to_char(at AT TIME ZONE 'UTC', 'Mon DD HH24:MI') AS at, channel, endpoint, status, split_part(client, '/', 1) AS client, coalesce(error, '') AS error
      FROM api_calls WHERE NOT ok AND NOT owner AND at > ${SINCE} ORDER BY api_calls.at DESC LIMIT 20`),
    q<{ kind: CallKind; calls: string; apps: string; top: string }>(`
      SELECT kind, count(*) AS calls, count(DISTINCT split_part(client, '/', 1)) AS apps,
             (array_agg(split_part(client, '/', 1) ORDER BY client))[1] AS top
      FROM (SELECT client, ${KIND_SQL} AS kind FROM api_calls WHERE NOT owner AND at > ${SINCE}) k GROUP BY kind`),
    // Every call ever logged (not just this window or since a reset), newest first, LOG_PAGE at a time.
    q<{ at: string; channel: string; endpoint: string; status: string; client: string; ms: string; error: string; order_id: string; kind: CallKind }>(`
      SELECT * FROM (SELECT to_char(at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') AS at, at AS ts, channel, endpoint, status, client, ms, coalesce(error, '') AS error, coalesce(order_id, '') AS order_id, ${KIND_SQL} AS kind
        FROM api_calls WHERE NOT owner) h ${logKind ? "WHERE kind = $1" : ""} ORDER BY ts DESC LIMIT ${LOG_PAGE} OFFSET ${(logPage - 1) * LOG_PAGE}`, logKind ? [logKind] : []),
    q<{ total: string }>(`SELECT count(*) AS total FROM (SELECT ${KIND_SQL} AS kind FROM api_calls WHERE NOT owner) h ${logKind ? "WHERE kind = $1" : ""}`, logKind ? [logKind] : []),
  ]);
  const resetAt = await statsResetAt();
  const ch = (c: string) => totals.find((t) => t.channel === c);
  const all = totals.reduce((a, t) => a + n(t.calls), 0), failed = totals.reduce((a, t) => a + n(t.errors), 0);
  const chanName = (c: string) => (c === "mcp" ? "Agent tools (MCP)" : "REST API");
  const od = (s: string) => orders.find((o) => o.source === s);
  const oSum = (k: "created" | "paid" | "cents") => orders.reduce((a, o) => a + n(o[k]), 0);
  const appCount = new Set(clients.map((c) => c.client)).size;
  const days: Day[] = daysRaw.map((d) => ({ day: d.day, api: n(d.api), mcp: n(d.mcp), real: n(d.real), bot: n(d.bot), probe: n(d.probe) }));
  const kindN = (k: CallKind) => n(kinds.find((x) => x.kind === k)?.calls);
  const logTotal = n(logCount[0]?.total), logPages = Math.max(1, Math.ceil(logTotal / LOG_PAGE));
  const logHref = (p: number, k: CallKind | null = logKind) => `/admin/stats?days=${windowDays}${k ? `&log_kind=${k}` : ""}${p > 1 ? `&log_page=${p}` : ""}#history`;
  const kindPill = (k: CallKind) => `<span class="kind k-${k}">${k === "real" ? "Real" : k === "bot" ? "Bot" : "Probe"}</span>`;
  const kpi = (label: string, value: string, sub: string) => `<div class="kpi"><span class="l">${label}</span><span class="v">${value}</span><span class="s">${sub}</span></div>`;
  const windowNote = resetAt && resetAt.getTime() > Date.now() - windowDays * 86_400_000 ? `period since the reset on ${esc(resetAt.toISOString().slice(0, 16).replace("T", " "))} UTC` : `last ${windowDays} days (UTC)`;
  const picks = STATS_WINDOWS.map((w) => (w === windowDays ? `<b>${w} days</b>` : `<a href="/admin/stats?days=${w}">${w} days</a>`)).join(" · ");
  const card = (title: string, body: string, note = "") => `<div class="card st"><h3>${title}</h3>${note ? `<p class="soft note">${note}</p>` : ""}${body}</div>`;

  return `<style>
    .apistats { display: grid; gap: 18px; }
    .apistats .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(150px, 100%), 1fr)); gap: 12px; }
    .apistats .kpi { background: var(--card); border: 1px solid var(--rule); border-radius: 12px; padding: 14px 16px; display: grid; gap: 2px; }
    .apistats .kpi .l { color: var(--soft); font-size: .8rem; } .apistats .kpi .s { color: var(--faint); font-size: .78rem; }
    .apistats .kpi .v { font-size: 1.55rem; font-weight: 600; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
    .apistats h3 { margin: 0; font-size: 1rem; } .apistats .note { font-size: .82rem; margin: 0; }
    .apistats .chart { width: 100%; height: auto; display: block; }
    .apistats .chart .grid { stroke: var(--rule); } .apistats .chart .tick { fill: var(--faint); font: 11px var(--f-mono); }
    .apistats .chart .real { fill: var(--green); } .apistats .chart .bot { fill: var(--lime); } .apistats .chart .probe { fill: var(--bad); } .apistats .chart .hit { fill: transparent; }
    .apistats .kind { font: 500 .72rem var(--f-mono); padding: 2px 8px; border-radius: 999px; white-space: nowrap; }
    .apistats .k-real { background: var(--ok-bg); color: var(--ok); } .apistats .k-bot { background: var(--warn-bg); color: var(--warn); } .apistats .k-probe { background: var(--warn-bg); color: var(--bad); }
    .apistats .filters { display: flex; gap: 12px; flex-wrap: wrap; font-size: .86rem; } .apistats .pager { display: flex; gap: 14px; align-items: center; font-size: .86rem; }
    .apistats .hist td { font-size: .82rem; } .apistats .hist code { font-size: .8rem; word-break: break-all; }
    .apistats .chart .col:hover .hit { fill: var(--tint); }
    .apistats .legend { display: flex; gap: 16px; font-size: .8rem; color: var(--soft); } .apistats .legend i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 6px; vertical-align: -1px; }
    .apistats .two { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(420px, 100%), 1fr)); gap: 16px; }
    .apistats .st table { width: 100%; border-collapse: collapse; }
    .apistats .st td, .apistats .st th { padding: 7px 10px 7px 0; border-bottom: 1px solid var(--rule); font-size: .88rem; vertical-align: top; }
    .apistats .st th { color: var(--faint); font-weight: 500; }
    .apistats .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .apistats .tag { font-size: .74rem; color: var(--faint); }
    .apistats .why { font-size: .82rem; }
  </style>
  <section class="apistats" style="padding-top:20px">
    <div><h1 style="font-size:clamp(1.7rem,3.2vw,2.3rem);margin:0">API Stats</h1>
      <p class="soft" style="margin:6px 0 0">Agent tool calls (MCP) and REST API requests, logged by our server: they never load the website, so PostHog can't see them. Your own calls (X-Sendpaper-Owner header) are left out.</p>
      <p style="margin:6px 0 0">Showing the ${windowNote} · ${picks}</p>
      <form method="post" action="/admin/stats/reset" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
        <button class="btn alt" name="action" value="reset">Reset stats to now</button>
        ${resetAt ? `<button class="btn alt" name="action" value="clear">Undo reset</button>` : ""}
      </form></div>
    <div class="kpis">
      ${kpi("Calls", fmt(all), `${fmt(n(ch("api")?.today) + n(ch("mcp")?.today))} today`)}
      ${kpi("Real use", fmt(kindN("real")), `${fmt(kindN("bot"))} bots · ${fmt(kindN("probe"))} probing`)}
      ${kpi("Agent tool calls", fmt(n(ch("mcp")?.calls)), `${fmt(n(ch("mcp")?.clients))} agent app${n(ch("mcp")?.clients) === 1 ? "" : "s"}`)}
      ${kpi("REST API calls", fmt(n(ch("api")?.calls)), `${fmt(n(ch("api")?.clients))} app${n(ch("api")?.clients) === 1 ? "" : "s"}`)}
      ${kpi("Failed", pct(failed, all) === "–" ? "0%" : pct(failed, all), `${fmt(failed)} call${failed === 1 ? "" : "s"}`)}
      ${kpi("Orders via agents + API", fmt(oSum("created")), `${fmt(oSum("paid"))} paid · $${(oSum("cents") / 100).toFixed(2)}`)}
    </div>
    ${card("Calls per day", `${dailyChart(days)}<div class="legend"><span><i style="background:var(--green)"></i>${KIND_LABEL.real}</span><span><i style="background:var(--lime)"></i>${KIND_LABEL.bot}</span><span><i style="background:var(--bad)"></i>${KIND_LABEL.probe}</span></div>`, "A best guess from the URL, the status and the app's name. Probing = REST calls to URLs we don't have, or looking for secret files like .env. Bots = directory and uptime checkers, crawlers, and agents calling tools that don't exist. Hover a day for the agent / API split.")}
    <div class="two">
      ${card("By channel", `<table><tr><th>Channel</th><th class="num">Calls</th><th class="num">Failed</th><th class="num">Apps</th><th class="num">Median</th><th class="num">95th %</th></tr>
        ${["mcp", "api"].map((c) => { const t = ch(c); return `<tr><td>${chanName(c)}</td><td class="num">${fmt(n(t?.calls))}</td><td class="num">${fmt(n(t?.errors))} <span class="tag">${pct(n(t?.errors), n(t?.calls))}</span></td><td class="num">${fmt(n(t?.clients))}</td><td class="num">${t ? `${fmt(n(t.p50))} ms` : "–"}</td><td class="num">${t ? `${fmt(n(t.p95))} ms` : "–"}</td></tr>`; }).join("")}</table>`, "Failed = HTTP 4xx/5xx, or a tool that returned an error.")}
      ${card("Orders from agents and the API", `<table><tr><th>Channel</th><th class="num">Created</th><th class="num">Opened checkout</th><th class="num">Paid</th><th class="num">Mailed</th></tr>
        ${["mcp", "api"].map((s) => { const o = od(s); return `<tr><td>${s === "mcp" ? "Agents (MCP)" : "REST API"}</td><td class="num">${fmt(n(o?.created))}</td><td class="num">${fmt(n(o?.checkout))} <span class="tag">${pct(n(o?.checkout), n(o?.created))}</span></td><td class="num">${fmt(n(o?.paid))} <span class="tag">${pct(n(o?.paid), n(o?.checkout))}</span></td><td class="num">${fmt(n(o?.mailed))}</td></tr>`; }).join("")}</table>`, "Opened checkout = the pay link was visited or an agent paid with a Stripe token. Percentages are of the previous column. Orders from the website form are not here.")}
    </div>
    ${card(`Apps calling us <span class="tag">${appCount}</span>`, clients.length ? `<table><tr><th>App</th><th>Channel</th><th class="num">Calls</th><th class="num">Failed</th><th class="num">Orders</th><th class="num">Days active</th><th class="num">Last seen (UTC)</th></tr>
      ${clients.map((c) => `<tr><td>${esc(c.client)}</td><td class="soft">${c.channel === "mcp" ? "Agent" : "API"}</td><td class="num">${fmt(n(c.calls))}</td><td class="num">${fmt(n(c.errors))}</td><td class="num">${fmt(n(c.orders))}</td><td class="num">${fmt(n(c.days))}</td><td class="num soft">${esc(c.last)}</td></tr>`).join("")}</table>` : `<p class="soft">No calls yet.</p>`, "The app is the X-Client header or the first word of the user agent.")}
    ${card("Tools and endpoints", endpoints.length ? `<table><tr><th>Tool / endpoint</th><th>Channel</th><th class="num">Calls</th><th class="num">Failed</th><th class="num">Median</th></tr>
      ${endpoints.map((e) => `<tr><td><code>${esc(e.endpoint)}</code></td><td class="soft">${e.channel === "mcp" ? "Agent" : "API"}</td><td class="num">${fmt(n(e.calls))}</td><td class="num">${fmt(n(e.errors))} <span class="tag">${pct(n(e.errors), n(e.calls))}</span></td><td class="num">${fmt(n(e.p50))} ms</td></tr>`).join("")}</table>` : `<p class="soft">No calls yet.</p>`)}
    ${card("Recent failures", errors.length ? `<table><tr><th>When (UTC)</th><th>Call</th><th class="num">Status</th><th>App</th><th>Reason</th></tr>
      ${errors.map((e) => `<tr><td class="soft" style="white-space:nowrap">${esc(e.at)}</td><td><code>${esc(e.endpoint)}</code></td><td class="num">${esc(e.status)}</td><td>${esc(e.client)}</td><td class="why">${esc(e.error)}</td></tr>`).join("")}</table>` : `<p class="soft">No failures in this window.</p>`, "The last 20. Only field names and our own error messages are stored, never addresses or what the customer wrote.")}
    <div id="history">${card(`Every call <span class="tag">${fmt(logTotal)}</span>`, `<div class="filters">${[null, ...CALL_KINDS].map((k) => (k === logKind ? `<b>${k ? KIND_LABEL[k] : "All"}</b>` : `<a href="${logHref(1, k)}">${k ? KIND_LABEL[k] : "All"}</a>`)).join(" · ")}</div>
      ${logRows.length ? `<table class="hist"><tr><th>When (UTC)</th><th>Kind</th><th>Channel</th><th>Call</th><th class="num">Status</th><th>App</th><th class="num">ms</th><th>Order / reason</th></tr>
      ${logRows.map((r) => `<tr><td class="soft" style="white-space:nowrap">${esc(r.at)}</td><td>${kindPill(r.kind)}</td><td class="soft">${r.channel === "mcp" ? "Agent" : "API"}</td><td><code>${esc(r.endpoint)}</code></td><td class="num">${esc(r.status)}</td><td>${esc(r.client)}</td><td class="num">${fmt(n(r.ms))}</td><td class="why">${r.order_id ? `<a href="/admin/orders/${esc(r.order_id)}">${esc(r.order_id)}</a> ` : ""}${esc(r.error)}</td></tr>`).join("")}</table>
      <div class="pager">${logPage > 1 ? `<a href="${logHref(logPage - 1)}">← Newer</a>` : ""}<span class="soft">Page ${fmt(logPage)} of ${fmt(logPages)}</span>${logPage < logPages ? `<a href="${logHref(logPage + 1)}">Older →</a>` : ""}</div>` : `<p class="soft">No calls.</p>`}`, "Every API and agent call ever logged, newest first, whatever the window or reset above. Your own calls are left out. The app is the full X-Client or user agent.")}</div>
  </section>`;
}

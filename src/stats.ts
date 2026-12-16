// First-party analytics for the private /admin/stats dashboard (Ryan, 2026-10-04). PostHog still runs for deeper
// digging; this is the day-to-day view and needs no third party.
// Privacy: no cookies and no stored IPs. A visitor is a hash of IP + user agent + a salt that changes daily, so the
// same person counts once per day and can't be followed across days (the approach Plausible uses).
import { recentFailures } from "./telemetry.ts";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { pool } from "./db.ts";
import { esc } from "./render.ts";
import { webTraffic } from "./posthogStats.ts";
import { env } from "./config.ts";
import { track } from "./analytics.ts";

const BOT = /bot|crawl|spider|slurp|preview|fetch|headless|python|curl|wget|httpx|axios|node|go-http|java|monitor|uptime|lighthouse|scan|facebookexternalhit|whatsapp|telegram|discord|slack|skype|embedly|vkshare|pinterest|redditbot|applebot|bingpreview|google-read-aloud|mediapartners|ia_archiver|semrush|ahrefs|gptbot|claude|perplexity|chatgpt|ccbot|bytespider/i;
const SKIP = /^\/(admin|v1|mcp|webhooks|images|files|healthz|ingest|\.well-known|review)(\/|$)|\.(svg|png|jpg|ico|js|css|json|txt|xml|mp4|webmanifest)$|\/preview$/;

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

type Day = { day: string; visitors: number; views: number };

async function q<T>(sql: string, params: unknown[] = []) {
  return (await pool.query(sql, params)).rows as T[];
}

// "Reset stats" (2026-10-14): every number on the page counts from the later of 30 days ago and the reset time.
// Nothing is deleted; clearing the reset brings the full 30 days back.
const RESET = "(SELECT coalesce(max(since), '-infinity'::timestamptz) FROM stats_reset)";
const SINCE = `greatest(now() - interval '30 days', ${RESET})`;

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

// Single-series column chart: one green, 2px gaps, rounded tops anchored to the baseline, a hover tooltip per bar
// (SVG <title>) plus a table view underneath for exact numbers.
function dailyChart(days: Day[]) {
  const W = 960, H = 220, top = 16, bottom = 28, left = 36, right = 8;
  const max = Math.max(1, ...days.map((d) => d.visitors));
  const step = (W - left - right) / days.length;
  const bw = Math.max(2, step - 2);
  const y = (v: number) => top + (H - top - bottom) * (1 - v / max);
  const ticks = [0, Math.ceil(max / 2), max];
  const grid = ticks
    .map((t) => `<line x1="${left}" x2="${W - right}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${left - 6}" y="${y(t) + 4}" class="tick" text-anchor="end">${t}</text>`)
    .join("");
  const bars = days
    .map((d, i) => {
      const x = left + i * step + 1, h = H - bottom - y(d.visitors);
      const label = new Date(d.day + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
      // Weekly labels, plus the last day when it isn't crowding the previous label.
      const showX = i % 7 === 0 || (i === days.length - 1 && i % 7 >= 3);
      return `<g class="col"><rect x="${x}" y="${top}" width="${bw}" height="${H - top - bottom}" class="hit"><title>${label}: ${d.visitors} visitors, ${d.views} page views</title></rect>
        ${d.visitors ? `<path d="M${x},${H - bottom} v${-(h - 4)} q0,-4 4,-4 h${bw - 8} q4,0 4,4 v${h - 4} z" class="bar"/>` : ""}
        ${showX ? `<text x="${x + bw / 2}" y="${H - 8}" class="tick" text-anchor="middle">${label}</text>` : ""}</g>`;
    })
    .join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Daily unique visitors, last 30 days" class="chart">${grid}${bars}</svg>`;
}

// Horizontal bars inside a table row, scaled to the largest value in the table.
function barTable(title: string, head: [string, string], rows: { label: string; value: number }[], empty: string) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return `<div class="card stat-table"><h3>${title}</h3>${
    rows.length
      ? `<table><tr><th>${head[0]}</th><th class="num">${head[1]}</th></tr>${rows
          .map((r) => `<tr><td><div class="hbar" style="--w:${(r.value / max) * 100}%"></div><span>${esc(r.label)}</span></td><td class="num">${fmt(r.value)}</td></tr>`)
          .join("")}</table>`
      : `<p class="soft">${empty}</p>`
  }</div>`;
}

export async function statsPage() {
  // Address check failures and unpaid orders (2026-12-14): what went wrong before people paid.
  const resetAt0 = await statsResetAt();
  const since30 = new Date(Math.max(Date.now() - 30 * 864e5, resetAt0?.getTime() ?? 0));
  const [addr, unpaid] = await Promise.all([
    recentFailures(since30),
    q<{ id: string; at: string; product: string; anyway: boolean; opens: number; opened: boolean; country: string | null }>(`
      SELECT id, to_char(created_at AT TIME ZONE 'UTC', 'Mon DD HH24:MI') AS at, product, address_override IS NOT NULL AS anyway,
             checkout_opens AS opens, stripe_session IS NOT NULL AS opened, from_address->>'country' AS country
        FROM orders WHERE status = 'awaiting_payment' AND NOT is_test AND created_at > now() - interval '7 days' AND created_at >= ${RESET}
       ORDER BY created_at DESC LIMIT 20`),
  ]);
  const [daysRaw, totals, pages, refs, orders, discounts, agents, tools, reviews] = await Promise.all([
    q<{ day: string; visitors: string; views: string }>(`
      SELECT to_char(d, 'YYYY-MM-DD') AS day,
             count(DISTINCT pv.visitor) AS visitors, count(pv.id) AS views
      FROM generate_series((now() AT TIME ZONE 'UTC')::date - 29, (now() AT TIME ZONE 'UTC')::date, '1 day') d
      LEFT JOIN page_views pv ON (pv.at AT TIME ZONE 'UTC')::date = d AND pv.at >= ${RESET}
      GROUP BY d ORDER BY d`),
    q<{ span: string; visitors: string; views: string }>(`
      SELECT s.span, count(DISTINCT pv.visitor) AS visitors, count(pv.id) AS views
      FROM (VALUES ('today', interval '0 day'), ('7d', interval '6 days'), ('30d', interval '29 days')) s(span, back)
      LEFT JOIN page_views pv ON (pv.at AT TIME ZONE 'UTC')::date >= (now() AT TIME ZONE 'UTC')::date - s.back AND pv.at >= ${RESET}
      GROUP BY s.span`),
    q<{ path: string; views: string }>(`SELECT path, count(*) AS views FROM page_views WHERE at > ${SINCE} GROUP BY path ORDER BY views DESC LIMIT 10`),
    q<{ host: string; visitors: string }>(`SELECT referrer_host AS host, count(DISTINCT visitor) AS visitors FROM page_views WHERE at > ${SINCE} AND referrer_host IS NOT NULL GROUP BY host ORDER BY visitors DESC LIMIT 10`),
    q<{ source: string; created: string; checkout: string; paid: string; free: string; mailed: string }>(`
      SELECT source, count(*) AS created,
             count(*) FILTER (WHERE stripe_session IS NOT NULL OR status IN ('paid','printing','mailed')) AS checkout,
             count(*) FILTER (WHERE status IN ('paid','printing','mailed')) AS paid,
             count(*) FILTER (WHERE free_offer AND status IN ('paid','printing','mailed')) AS free,
             count(*) FILTER (WHERE status = 'mailed') AS mailed
      FROM orders WHERE created_at > ${SINCE} AND NOT is_test GROUP BY source`),
    q<{ used: string; cents: string; pending: string }>(`SELECT count(*) FILTER (WHERE status IN ('paid','printing','mailed')) AS used, coalesce(sum(discount_cents) FILTER (WHERE status IN ('paid','printing','mailed')), 0) AS cents, count(*) FILTER (WHERE status = 'awaiting_payment') AS pending FROM orders WHERE discount_cents > 0 AND NOT is_test AND created_at >= ${RESET}`),
    q<{ client: string; calls: string; days: string }>(`SELECT split_part(client, '/', 1) AS client, count(*) AS calls, count(DISTINCT (at AT TIME ZONE 'UTC')::date) AS days FROM (SELECT at, tool, client FROM mcp_calls UNION ALL SELECT at, endpoint AS tool, client FROM api_calls WHERE channel = 'mcp' AND NOT owner) c WHERE at > ${SINCE} GROUP BY 1 ORDER BY calls DESC LIMIT 10`),
    q<{ tool: string; calls: string }>(`SELECT tool, count(*) AS calls FROM (SELECT at, tool, client FROM mcp_calls UNION ALL SELECT at, endpoint AS tool, client FROM api_calls WHERE channel = 'mcp' AND NOT owner) c WHERE at > ${SINCE} GROUP BY tool ORDER BY calls DESC`),
    q<{ total: string; pending: string; avg: string }>(`SELECT count(*) AS total, count(*) FILTER (WHERE NOT approved) AS pending, round(avg(rating), 1) AS avg FROM reviews`),
  ]);

  // API requests and agent tool calls (first-party, api_calls; agent calls before 2026-10-05 only exist in mcp_calls).
  const [callTotals, endpoints, clients, errors] = await Promise.all([
    q<{ channel: string; calls: string; errors: string; clients: string; p50: string; p95: string; today: string }>(`
      SELECT channel, count(*) AS calls, count(*) FILTER (WHERE NOT ok) AS errors, count(DISTINCT split_part(client, '/', 1)) AS clients,
             percentile_disc(0.5) WITHIN GROUP (ORDER BY ms) AS p50, percentile_disc(0.95) WITHIN GROUP (ORDER BY ms) AS p95,
             count(*) FILTER (WHERE (at AT TIME ZONE 'UTC')::date = (now() AT TIME ZONE 'UTC')::date) AS today
      FROM api_calls WHERE NOT owner AND at > ${SINCE} GROUP BY channel`),
    q<{ endpoint: string; channel: string; calls: string; errors: string; p50: string }>(`
      SELECT endpoint, channel, count(*) AS calls, count(*) FILTER (WHERE NOT ok) AS errors, percentile_disc(0.5) WITHIN GROUP (ORDER BY ms) AS p50
      FROM api_calls WHERE NOT owner AND at > ${SINCE} GROUP BY endpoint, channel ORDER BY calls DESC LIMIT 15`),
    q<{ client: string; channel: string; calls: string; errors: string; orders: string; last: string }>(`
      SELECT split_part(client, '/', 1) AS client, channel, count(*) AS calls, count(*) FILTER (WHERE NOT ok) AS errors,
             count(DISTINCT order_id) AS orders, to_char(max(at) AT TIME ZONE 'UTC', 'Mon DD HH24:MI') AS last
      FROM api_calls WHERE NOT owner AND at > ${SINCE} GROUP BY 1, 2 ORDER BY calls DESC LIMIT 15`),
    q<{ at: string; channel: string; endpoint: string; status: string; client: string; error: string }>(`
      SELECT to_char(at AT TIME ZONE 'UTC', 'Mon DD HH24:MI') AS at, channel, endpoint, status, split_part(client, '/', 1) AS client, coalesce(error, '') AS error
      FROM api_calls WHERE NOT ok AND NOT owner AND at >= ${RESET} ORDER BY api_calls.at DESC LIMIT 20`),
  ]);
  // X/Twitter test (2026-11-07): short-link clicks → visits tagged utm_source=twitter (or from t.co/x.com) → orders with orders.utm "twitter/…".
  const [xClicks, xVisits, xOrders] = await Promise.all([
    q<{ code: string; clicks: string; people: string }>(`SELECT code, count(*) AS clicks, count(DISTINCT visitor) AS people FROM link_clicks WHERE at > ${SINCE} AND code NOT LIKE 'go/%' GROUP BY code ORDER BY clicks DESC`),
    q<{ tagged: string; referred: string }>(`SELECT count(DISTINCT visitor) FILTER (WHERE utm_source = 'twitter') AS tagged,
      count(DISTINCT visitor) FILTER (WHERE referrer_host IN ('t.co', 'x.com', 'twitter.com', 'mobile.twitter.com', 'mobile.x.com')) AS referred FROM page_views WHERE at > ${SINCE}`),
    q<{ created: string; paid: string; cents: string }>(`SELECT count(*) AS created, count(*) FILTER (WHERE status IN ('paid','printing','mailed')) AS paid,
      coalesce(sum(price_cents) FILTER (WHERE status IN ('paid','printing','mailed')), 0) AS cents FROM orders WHERE utm LIKE 'twitter/%' AND created_at > ${SINCE} AND NOT is_test`),
  ]);
  const xc = xClicks.reduce((a, c) => a + n(c.clicks), 0);
  const goRows = await q<{ name: string; clicks: string; visitors: string; orders: string; paid: string }>(`
    SELECT g.name, coalesce(c.clicks, 0) AS clicks, coalesce(v.visitors, 0) AS visitors, coalesce(o.orders, 0) AS orders, coalesce(o.paid, 0) AS paid
    FROM unnest($1::text[], $2::text[]) AS g(name, source)
    LEFT JOIN (SELECT code, count(*) AS clicks FROM link_clicks WHERE at > ${SINCE} GROUP BY code) c ON c.code = 'go/' || g.name
    LEFT JOIN (SELECT utm_source, count(DISTINCT visitor) AS visitors FROM page_views WHERE at > ${SINCE} GROUP BY utm_source) v ON v.utm_source = g.source
    LEFT JOIN (SELECT split_part(utm, '/', 1) AS src, count(*) AS orders, count(*) FILTER (WHERE status IN ('paid','printing','mailed')) AS paid
               FROM orders WHERE created_at > ${SINCE} AND NOT is_test AND utm IS NOT NULL GROUP BY 1) o ON o.src = g.source
    ORDER BY clicks DESC`, [Object.keys(GO_LINKS), Object.values(GO_LINKS).map((l) => l.source)]);

  const ch = (c: string) => callTotals.find((t) => t.channel === c);
  const callsAll = callTotals.reduce((a, t) => a + n(t.calls), 0), errAll = callTotals.reduce((a, t) => a + n(t.errors), 0);
  const chanName = (c: string) => (c === "mcp" ? "Agent tools" : "REST API");

  const days: Day[] = daysRaw.map((d) => ({ day: d.day, visitors: n(d.visitors), views: n(d.views) }));
  const span = (s: string) => totals.find((t) => t.span === s) ?? { visitors: 0, views: 0 };
  const sendVisitors = n((await q<{ v: string }>(`SELECT count(DISTINCT visitor) AS v FROM page_views WHERE path = '/send' AND at > ${SINCE}`))[0]?.v);
  const sum = (k: "created" | "paid" | "free" | "mailed") => orders.reduce((a, o) => a + n(o[k]), 0);
  const web = orders.find((o) => o.source === "web");
  const d = discounts[0];
  const r = reviews[0];

  // Website traffic: PostHog when its API is configured and answering, else our own page_views counter.
  const resetAt = await statsResetAt();
  const ph = await webTraffic(resetAt);
  const own = { today: [n(span("today").visitors), n(span("today").views)], d7: [n(span("7d").visitors), n(span("7d").views)], d30: [n(span("30d").visitors), n(span("30d").views)] };
  const W = ph
    ? { days: ph.days, ...ph.totals, pages: ph.pages, refs: ph.refs, send: ph.sendVisitors }
    : { days, ...own, pages: pages.map((p) => ({ label: p.path, value: n(p.views) })), refs: refs.map((x) => ({ label: x.host, value: n(x.visitors) })), send: sendVisitors };
  const source = ph
    ? `Website numbers come from <b>PostHog</b> (sent through our own domain, so most ad blockers don't drop them). Backup server counter: ${fmt(own.today[0])} visitors today, ${fmt(own.d30[0])} in 30 days.`
    : `Website numbers come from our <b>own server counter</b>${env.posthogPersonalKey ? " because PostHog's API didn't answer (see logs)" : " (set POSTHOG_PERSONAL_API_KEY to use PostHog's numbers)"}.`;

  const tile = (label: string, value: string, sub = "") =>
    `<div class="card tile"><span class="eyebrow">${label}</span><b>${value}</b>${sub ? `<span class="soft">${sub}</span>` : ""}</div>`;

  const funnelRow = (label: string, v: number, base: number, note = "") =>
    `<tr><td>${label}</td><td class="num">${fmt(v)}</td><td class="num soft">${note || pct(v, base)}</td></tr>`;

  return `<style>
    .stats { display: grid; gap: 20px; }
    .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; }
    .tile { gap: 4px; } .tile b { font-size: 1.9rem; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
    .chart { width: 100%; height: auto; display: block; }
    .chart .grid { stroke: var(--rule); stroke-width: 1; }
    .chart .tick { fill: var(--faint); font: 11px var(--f-mono); }
    .chart .bar { fill: var(--green); }
    .chart .hit { fill: transparent; }
    .chart .col:hover .bar { fill: var(--ink); }
    .chart .col:hover .hit { fill: var(--tint); }
    .two { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px; }
    .stat-table table { width: 100%; border-collapse: collapse; }
    .stat-table td, .stat-table th { padding: 7px 0; border-bottom: 1px solid var(--rule); text-align: left; font-size: .9rem; }
    .stat-table th { color: var(--faint); font-weight: 500; }
    .stat-table td:first-child { position: relative; }
    .stat-table td span { position: relative; padding-left: 8px; }
    .hbar { position: absolute; left: 0; top: 4px; bottom: 4px; width: var(--w); background: var(--green-soft); border-radius: 0 4px 4px 0; }
    .num { text-align: right !important; font-variant-numeric: tabular-nums; }
    .fails td, .fails th { padding-right: 14px !important; vertical-align: top; } .fails td:not(.why) { white-space: nowrap; } .fails .why { font-size: .84rem; padding-right: 0 !important; }
    .meter { height: 12px; border-radius: 6px; background: var(--tint); border: 1px solid var(--rule); overflow: hidden; }
    .meter i { display: block; height: 100%; width: var(--w); background: var(--green); border-radius: 6px; }
  </style>
  <section class="stats">
    <div><span class="eyebrow">Admin · ${resetAt && resetAt.getTime() > Date.now() - 30 * 86_400_000 ? `since reset ${esc(resetAt.toISOString().slice(0, 16).replace("T", " "))} UTC` : "last 30 days (UTC)"}</span><h1 style="font-size:clamp(1.9rem,3.6vw,2.6rem)">Stats</h1><p class="soft" style="margin:4px 0 0"><a href="/admin/seo">Search Console: impressions and position by page and week →</a></p>
      <p class="soft">${source} Agent orders never visit the website, so they're under Agents and Orders. <a href="/admin">Orders</a> · <a href="/admin/reviews">Reviews</a></p>
      <form method="post" action="/admin/stats/reset" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
        <button class="btn alt" name="action" value="reset">Reset stats to now</button>
        <button class="btn alt" formaction="/admin/test-email">Send me a test payment email</button>
        <button class="btn alt" formaction="/admin/test-email" name="kind" value="delivered">Send me a test "delivered" email</button>
        ${resetAt ? `<button class="btn alt" name="action" value="clear">Undo reset (show full 30 days)</button>` : ""}
      </form>
      <p class="soft" style="font-size:.82rem;margin:6px 0 0">Reset only changes where counting starts. No data is deleted; reviews and the orders list are unaffected.</p></div>
    <div class="tiles">
      ${tile("Visitors today", fmt(W.today[0]), `${fmt(W.today[1])} page views`)}
      ${tile("Visitors, 7 days", fmt(W.d7[0]), `${fmt(W.d7[1])} page views`)}
      ${tile("Visitors, 30 days", fmt(W.d30[0]), `${fmt(W.d30[1])} page views`)}
      ${tile("Orders, 30 days", fmt(sum("created")), `${fmt(sum("paid"))} paid or free · ${fmt(sum("mailed"))} mailed`)}
      ${tile("Agent tool calls", fmt(tools.reduce((a, t) => a + n(t.calls), 0)), `${agents.length} agent${agents.length === 1 ? "" : "s"}`)}
      ${tile("API + agent calls", fmt(callsAll), `${fmt(errAll)} failed (${pct(errAll, callsAll) || "0%"}) · ${fmt(n(ch("api")?.today) + n(ch("mcp")?.today))} today`)}
    </div>
    <div class="card"><h3>Daily visitors</h3>${dailyChart(W.days)}
      <details><summary class="soft">Table view</summary><table class="stat-table" style="width:100%">${W.days.slice().reverse().map((d) => `<tr><td>${d.day}</td><td class="num">${d.visitors} visitors</td><td class="num">${d.views} views</td></tr>`).join("")}</table></details></div>
    <div class="two">
      ${barTable("Top pages", ["Page", "Views"], W.pages, "No page views yet.")}
      ${barTable("Where visitors come from", ["Site", "Visitors"], W.refs, "No referrals yet; direct visits don't show here.")}
    </div>
    ${ph ? `<div class="two">
      ${barTable("Devices", ["Device", "Visitors"], ph.devices, "No data yet.")}
      ${barTable("Countries", ["Country", "Visitors"], ph.countries, "No data yet.")}
    </div>` : ""}
    <div class="two">
      <div class="card stat-table"><h3>X / Twitter (test)</h3><table><tr><th>Step</th><th class="num">Count</th><th class="num">Of previous</th></tr>
        ${funnelRow("Short-link clicks (sendmypaper.com/x/…)", xc, 0, "")}
        ${funnelRow("Visitors tagged utm_source=twitter", n(xVisits[0]?.tagged), xc)}
        ${funnelRow("Orders from those visitors", n(xOrders[0]?.created), n(xVisits[0]?.tagged))}
        ${funnelRow("Paid", n(xOrders[0]?.paid), n(xOrders[0]?.created))}</table>
        <p class="soft" style="font-size:.82rem;margin:8px 0 0">Paid revenue $${(n(xOrders[0]?.cents) / 100).toFixed(2)} · ${fmt(n(xVisits[0]?.referred))} visitors arrived from t.co/x.com (any link) · orders count a visitor's first campaign in the last 30 days.</p></div>
      ${barTable("Short links clicked", ["Code", "Clicks"], xClicks.map((c) => ({ label: `/x/${c.code} · ${c.people} people`, value: n(c.clicks) })), "No clicks yet.")}
    </div>
    <div class="card stat-table"><h3>Listing links (sendmypaper.com/go/…)</h3><table><tr><th>Link</th><th class="num">Clicks</th><th class="num">Tagged visitors</th><th class="num">Orders</th><th class="num">Paid</th></tr>
      ${goRows.map((g) => `<tr><td>/go/${esc(g.name)}</td><td class="num">${fmt(n(g.clicks))}</td><td class="num">${fmt(n(g.visitors))}</td><td class="num">${fmt(n(g.orders))}</td><td class="num">${fmt(n(g.paid))}</td></tr>`).join("")}</table>
      <p class="soft" style="font-size:.82rem;margin:8px 0 0">One link per directory listing; each tags visitors with its own utm_source. Add listings in GO_LINKS (stats.ts).</p></div>
    <div class="two">
      <div class="card stat-table"><h3>Website funnel</h3><table><tr><th>Step</th><th class="num">Count</th><th class="num">Of previous</th></tr>
        ${funnelRow("Visitors", W.d30[0], 0, "")}
        ${funnelRow("Opened /send", W.send, W.d30[0])}
        ${funnelRow("Created an order", n(web?.created), W.send)}
        ${funnelRow("Paid or claimed free", n(web?.paid), n(web?.created))}
        ${funnelRow("Mailed", n(web?.mailed), n(web?.paid))}</table></div>
      <div class="card stat-table"><h3>Orders by channel</h3><table><tr><th>Channel</th><th class="num">Created</th><th class="num">Opened checkout</th><th class="num">Paid</th><th class="num">Mailed</th></tr>
        ${["web", "mcp", "api"].map((s) => { const o = orders.find((x) => x.source === s); return `<tr><td>${s === "mcp" ? "Agents (MCP)" : s === "api" ? "API" : "Website"}</td><td class="num">${fmt(n(o?.created))}</td><td class="num">${fmt(n(o?.checkout))} <span class="soft">${pct(n(o?.checkout), n(o?.created))}</span></td><td class="num">${fmt(n(o?.paid))} <span class="soft">${pct(n(o?.paid), n(o?.checkout))}</span></td><td class="num">${fmt(n(o?.mailed))}</td></tr>`; }).join("")}</table>
        <p class="soft" style="font-size:.82rem;margin:8px 0 0">Opened checkout = the pay link was visited (or it was paid by an agent token). Percentages are of the previous column.</p></div>
    </div>
    <div class="two">
      ${barTable("Agents (tool calls)", ["Agent", "Calls"], agents.map((a) => ({ label: `${a.client} · ${a.days} day${n(a.days) === 1 ? "" : "s"} active`, value: n(a.calls) })), "No agent calls yet.")}
      ${barTable("Tools used", ["Tool", "Calls"], tools.map((t) => ({ label: t.tool, value: n(t.calls) })), "No tool calls yet.")}
    </div>
    <div class="card stat-table"><h3>API and agent traffic</h3>
      <p class="soft" style="margin:0 0 8px">Every REST API request and agent tool call, logged by our server (the website snippet can't see them). Failed = HTTP 4xx/5xx, or a tool that returned an error.</p>
      <table><tr><th>Channel</th><th class="num">Calls</th><th class="num">Failed</th><th class="num">Apps</th><th class="num">Median</th><th class="num">95th %</th></tr>
        ${["api", "mcp"].map((c) => { const t = ch(c); return `<tr><td>${chanName(c)}</td><td class="num">${fmt(n(t?.calls))}</td><td class="num">${fmt(n(t?.errors))} <span class="soft">${pct(n(t?.errors), n(t?.calls))}</span></td><td class="num">${fmt(n(t?.clients))}</td><td class="num">${t ? `${fmt(n(t.p50))} ms` : "–"}</td><td class="num">${t ? `${fmt(n(t.p95))} ms` : "–"}</td></tr>`; }).join("")}</table></div>
    <div class="two">
      <div class="card stat-table"><h3>Endpoints and tools</h3>${endpoints.length ? `<table><tr><th>Endpoint / tool</th><th class="num">Calls</th><th class="num">Failed</th><th class="num">Median</th></tr>
        ${endpoints.map((e) => `<tr><td><code>${esc(e.endpoint)}</code></td><td class="num">${fmt(n(e.calls))}</td><td class="num">${fmt(n(e.errors))}</td><td class="num">${fmt(n(e.p50))} ms</td></tr>`).join("")}</table>` : `<p class="soft">No calls yet.</p>`}</div>
      <div class="card stat-table"><h3>Apps calling us</h3>${clients.length ? `<table><tr><th>App</th><th class="num">Calls</th><th class="num">Failed</th><th class="num">Orders</th><th class="num">Last seen</th></tr>
        ${clients.map((c) => `<tr><td>${esc(c.client)} <span class="soft">${chanName(c.channel)}</span></td><td class="num">${fmt(n(c.calls))}</td><td class="num">${fmt(n(c.errors))}</td><td class="num">${fmt(n(c.orders))}</td><td class="num soft">${esc(c.last)}</td></tr>`).join("")}</table>` : `<p class="soft">No calls yet.</p>`}</div>
    </div>
    <div class="card stat-table"><h3>Recent failures</h3>${errors.length ? `<p class="soft" style="margin:0 0 8px">The last 20 failed calls (UTC). Only field names and our own error messages are stored, never addresses or what the customer wrote.</p><table class="fails"><tr><th>When</th><th>Call</th><th class="num">Status</th><th>App</th><th>Reason</th></tr>
      ${errors.map((e) => `<tr><td class="soft">${esc(e.at)}</td><td><code>${esc(e.endpoint)}</code></td><td class="num">${esc(e.status)}</td><td>${esc(e.client)}</td><td class="why">${esc(e.error)}</td></tr>`).join("")}</table>` : `<p class="soft">No failures in the log.</p>`}</div>
    <div class="card stat-table"><h3>Address check failures</h3>${addr.recent.length ? `<p class="soft" style="margin:0 0 8px">USPS's checker (through PostGrid) refusing an address on the form, the API or an agent, last 30 days. Only the country, region and the checker's reason are stored, never the street or name. "Sent anyway" = the person went ahead on /send.</p>
      <table class="fails"><tr><th>Reason (PostGrid)</th><th class="num">Times</th><th class="num">Abroad</th><th class="num">Sent anyway</th></tr>
      ${addr.reasons.map((r) => `<tr><td class="why"><code>${esc(r.errors || "(none)")}</code>${r.status === "unchecked" ? " <span class=\"soft\">checker error, order allowed</span>" : ""}</td><td class="num">${fmt(r.n)}</td><td class="num">${fmt(r.abroad)}</td><td class="num">${fmt(r.anyway)}</td></tr>`).join("")}</table>
      <table class="fails" style="margin-top:12px"><tr><th>When (UTC)</th><th>Where</th><th>Address</th><th>Country</th><th>Reason</th></tr>
      ${addr.recent.map((f) => `<tr><td class="soft">${esc(new Date(f.at).toISOString().slice(5, 16).replace("T", " "))}</td><td>${esc(f.source ?? "?")}${f.client && f.client !== "web" ? ` <span class="soft">${esc(f.client)}</span>` : ""}</td><td>${esc(f.field)}${f.sent_anyway ? " <b>sent anyway</b>" : ""}</td><td>${esc(f.country)}${f.region ? ` <span class="soft">${esc(f.region)}</span>` : ""}</td><td class="why"><code>${esc(f.errors ?? "")}</code></td></tr>`).join("")}</table>` : `<p class="soft">No address check failures recorded yet (tracking started 2026-12-14).</p>`}</div>
    <div class="card stat-table"><h3>Unpaid orders, last 7 days</h3>${unpaid.length ? `<p class="soft" style="margin:0 0 8px">Open one to see the USPS warnings before it and what Stripe says about the checkout.</p><table class="fails"><tr><th>Order</th><th>Created (UTC)</th><th>Product</th><th>Sender</th><th>Address</th><th class="num">Checkout opened</th></tr>
      ${unpaid.map((u) => `<tr><td><a href="/admin/orders/${esc(u.id)}">${esc(u.id)}</a></td><td class="soft">${esc(u.at)}</td><td>${esc(u.product)}</td><td>${esc(u.country ?? "US")}</td><td>${u.anyway ? "<b>sent anyway</b>" : "passed"}</td><td class="num">${u.opens ? `${fmt(u.opens)}×` : u.opened ? "yes" : "no"}</td></tr>`).join("")}</table>` : `<p class="soft">None.</p>`}</div>
    <div class="two">
      <div class="card" style="gap:6px"><h3>First-order discount</h3><p><b>${fmt(n(d?.used))}</b> paid orders used it · $${(n(d?.cents) / 100).toFixed(2)} given · ${fmt(n(d?.pending))} unpaid orders carry it</p></div>
      <div class="card" style="gap:6px"><h3>Reviews</h3><p><b>${fmt(n(r?.total))}</b> total${n(r?.total) ? ` · average ${r.avg} ★` : ""} · ${fmt(n(r?.pending))} waiting for approval</p><p><a href="/admin/reviews">Review queue →</a></p></div>
    </div>
  </section>`;
}

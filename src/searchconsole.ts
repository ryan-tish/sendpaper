// Search Console by page and week for /admin/seo (Ryan, 2026-12-15: "per page, impressions by week … and average
// position by week", after /how-to-send-certified-mail dropped to zero impressions on 2026-12-10).
// Auth: a Google service account (GSC_SERVICE_ACCOUNT = its JSON key, raw or base64) added as a user on the property
// GSC_SITE (default sc-domain:sendmypaper.com). We sign the OAuth JWT ourselves (RS256, node:crypto), so no Google
// SDK. Read-only scope. One API call per load (dimensions page + date), cached for 6 hours.
// Weeks start Monday (Pacific Time dates, as Search Console reports them). Average position for a week is weighted by
// impressions, the way Search Console averages it.
import { createSign } from "node:crypto";
import { randomBytes } from "node:crypto";
import { BASE_URL, env } from "./config.ts";
import { pool } from "./db.ts";

type Key = { client_email: string; private_key: string; token_uri?: string };
export type WeekGrid = { weeks: string[]; pages: { page: string; impressions: number[]; position: (number | null)[]; total: number }[]; partialFrom: string; fetchedAt: Date };

const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
let token: { value: string; exp: number } | null = null;
const cache = new Map<number, { at: number; data: WeekGrid }>();
const TTL = 6 * 60 * 60 * 1000;

// Two ways in: a service account key, or Ryan's own Google sign-in ("Connect Google" on /admin/seo), whose refresh
// token is kept in app_settings (key gsc_refresh_token).
export type GscMode = "service" | "oauth" | "oauth-unconnected" | "none";
export async function gscMode(): Promise<GscMode> {
  if (env.gscServiceAccount) return "service";
  if (!env.gscClientId || !env.gscClientSecret) return "none";
  return (await refreshToken()) ? "oauth" : "oauth-unconnected";
}
const TOKEN_URL = "https://oauth2.googleapis.com/token";
export const OAUTH_REDIRECT = `${BASE_URL}/admin/seo/callback`;
async function refreshToken() {
  const { rows } = await pool.query<{ value: string }>("SELECT value FROM app_settings WHERE key = 'gsc_refresh_token'");
  return rows[0]?.value ?? "";
}
// Sign-in state: one random value per click, good for 10 minutes, so the callback can't be forged.
const states = new Map<string, number>();
export function oauthStartUrl() {
  const state = randomBytes(16).toString("hex");
  for (const [k, t] of states) if (t < Date.now()) states.delete(k);
  states.set(state, Date.now() + 10 * 60 * 1000);
  return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: env.gscClientId, redirect_uri: OAUTH_REDIRECT, response_type: "code", scope: `${SCOPE} openid email`,
    access_type: "offline", prompt: "consent", include_granted_scopes: "true", state,
  })}`;
}
export async function oauthFinish(code: string, state: string) {
  const exp = states.get(state);
  states.delete(state);
  if (!exp || exp < Date.now()) throw new Error("The sign-in link expired. Click Connect Google again.");
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: env.gscClientId, client_secret: env.gscClientSecret, redirect_uri: OAUTH_REDIRECT, grant_type: "authorization_code" }),
    signal: AbortSignal.timeout(10000),
  });
  const j = (await res.json().catch(() => ({}))) as { refresh_token?: string; access_token?: string; expires_in?: number; id_token?: string; error_description?: string; error?: string };
  if (!j.refresh_token) throw new Error(`Google didn't return a refresh token: ${j.error_description ?? j.error ?? "remove Sendpaper's access at myaccount.google.com/permissions and connect again"}`);
  await pool.query("INSERT INTO app_settings (key, value) VALUES ('gsc_refresh_token', $1) ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = now()", [j.refresh_token]);
  // The id_token comes straight from Google's token endpoint over TLS, so its claims can be read without checking a signature.
  const email = idTokenEmail(j.id_token);
  if (email) await pool.query("INSERT INTO app_settings (key, value) VALUES ('gsc_account', $1) ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = now()", [email]);
  else await pool.query("DELETE FROM app_settings WHERE key = 'gsc_account'");
  token = j.access_token ? { value: j.access_token, exp: Math.floor(Date.now() / 1000) + (j.expires_in ?? 3600) } : null;
  site = null; cache.clear();
}
export function idTokenEmail(idToken?: string) {
  try { return (JSON.parse(Buffer.from(idToken?.split(".")[1] ?? "", "base64url").toString("utf8")) as { email?: string }).email ?? null; } catch { return null; }
}
// Which Google account "Connect Google" signed in with (not known for connections made before 2026-12-20).
export async function connectedAccount() {
  const { rows } = await pool.query<{ value: string }>("SELECT value FROM app_settings WHERE key = 'gsc_account'");
  return rows[0]?.value ?? null;
}
export async function oauthDisconnect() {
  await pool.query("DELETE FROM app_settings WHERE key IN ('gsc_refresh_token', 'gsc_account')");
  token = null; site = null; cache.clear();
}

// 2026-12-20: /admin/seo failed with Google's 403 "User does not have sufficient permission for site
// 'sc-domain:sendmypaper.com'": the signed-in account can't read that property. Then we look at the properties it CAN
// read and use a sendmypaper.com one if there is one (a URL-prefix property gives the same numbers for these pages);
// otherwise GscAccessError lists what the account can see, so the page can say to connect the right account.
export class GscAccessError extends Error {
  tried: string;
  sites: string[];
  constructor(tried: string, sites: string[]) {
    super(`The connected Google account can't read Search Console for ${tried}.`);
    this.tried = tried;
    this.sites = sites;
  }
}
let site: string | null = null;
const hostOf = (s: string) => s.replace(/^sc-domain:/, "").replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "").toLowerCase();
export function pickSite(wanted: string, sites: { siteUrl: string; permissionLevel: string }[]) {
  const rank = (u: string) => (u.startsWith("sc-domain:") ? 0 : u.startsWith("https://") ? 1 : 2);
  return sites
    .filter((x) => x.permissionLevel !== "siteUnverifiedUser" && hostOf(x.siteUrl) === hostOf(wanted))
    .sort((a, b) => rank(a.siteUrl) - rank(b.siteUrl))[0]?.siteUrl ?? null;
}
async function listSites(t: string) {
  const res = await fetch("https://www.googleapis.com/webmasters/v3/sites", { headers: { Authorization: `Bearer ${t}` }, signal: AbortSignal.timeout(10000) });
  const j = (await res.json().catch(() => ({}))) as { siteEntry?: { siteUrl: string; permissionLevel: string }[] };
  return j.siteEntry ?? [];
}

function readKey(): Key {
  const raw = env.gscServiceAccount.trim();
  const json = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
  const k = JSON.parse(json) as Key;
  if (!k.client_email || !k.private_key) throw new Error("GSC_SERVICE_ACCOUNT is not a service account key (client_email / private_key missing)");
  return k;
}

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");

async function accessToken(): Promise<string> {
  if (token && token.exp - 60 > Date.now() / 1000) return token.value;
  if (!env.gscServiceAccount) {
    const rt = await refreshToken();
    if (!rt) throw new Error("Google isn't connected. Click Connect Google.");
    const res = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ refresh_token: rt, client_id: env.gscClientId, client_secret: env.gscClientSecret, grant_type: "refresh_token" }),
      signal: AbortSignal.timeout(10000),
    });
    const j = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string; error?: string };
    if (!j.access_token) throw new Error(`Google sign-in no longer works (${j.error_description ?? j.error ?? res.status}). Click Connect Google again.`);
    token = { value: j.access_token, exp: Math.floor(Date.now() / 1000) + (j.expires_in ?? 3600) };
    return token.value;
  }
  const k = readKey();
  const now = Math.floor(Date.now() / 1000);
  const aud = k.token_uri ?? "https://oauth2.googleapis.com/token";
  const unsigned = `${b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64url(JSON.stringify({ iss: k.client_email, scope: SCOPE, aud, iat: now, exp: now + 3600 }))}`;
  const sig = createSign("RSA-SHA256").update(unsigned).sign(k.private_key);
  const res = await fetch(aud, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${b64url(sig)}` }),
    signal: AbortSignal.timeout(10000),
  });
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string; error?: string };
  if (!j.access_token) throw new Error(`Google token: ${j.error_description ?? j.error ?? res.status}`);
  token = { value: j.access_token, exp: now + (j.expires_in ?? 3600) };
  return token.value;
}

const day = (d: Date) => d.toISOString().slice(0, 10);
// Monday of the week containing `ymd` (dates are plain calendar days, so do the math in UTC).
export function weekOf(ymd: string) {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return day(d);
}

// Rows of {page, date, impressions, position} → one row per page, one column per week (newest last).
export function toGrid(rows: { page: string; date: string; impressions: number; position: number }[], weeks: string[], partialFrom: string): WeekGrid {
  const idx = new Map(weeks.map((w, i) => [w, i]));
  const by = new Map<string, { imp: number[]; posSum: number[] }>();
  for (const r of rows) {
    const i = idx.get(weekOf(r.date));
    if (i === undefined) continue;
    const e = by.get(r.page) ?? { imp: weeks.map(() => 0), posSum: weeks.map(() => 0) };
    e.imp[i] += r.impressions;
    e.posSum[i] += r.position * r.impressions;
    by.set(r.page, e);
  }
  const pages = [...by.entries()].map(([page, e]) => ({
    page,
    impressions: e.imp,
    position: e.imp.map((n, i) => (n ? Math.round((e.posSum[i] / n) * 10) / 10 : null)),
    total: e.imp.reduce((a, b) => a + b, 0),
  }));
  pages.sort((a, b) => b.total - a.total || a.page.localeCompare(b.page));
  return { weeks, pages, partialFrom, fetchedAt: new Date() };
}

export async function weeklyByPage(nWeeks = 12): Promise<WeekGrid> {
  const hit = cache.get(nWeeks);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  const end = new Date();
  const thisWeek = weekOf(day(end));
  const start = new Date(`${thisWeek}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - 7 * (nWeeks - 1));
  const weeks = Array.from({ length: nWeeks }, (_, i) => { const d = new Date(start); d.setUTCDate(d.getUTCDate() + 7 * i); return day(d); });
  const rows: { page: string; date: string; impressions: number; position: number }[] = [];
  const t = await accessToken();
  const query = (startRow: number) =>
    fetch(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site ?? env.gscSite)}/searchAnalytics/query`, {
      method: "POST",
      headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
      body: JSON.stringify({ startDate: day(start), endDate: day(end), dimensions: ["page", "date"], type: "web", dataState: "all", rowLimit: 25000, startRow }),
      signal: AbortSignal.timeout(20000),
    });
  for (let startRow = 0; startRow < 100000; startRow += 25000) {
    let res = await query(startRow);
    if (res.status === 403 && startRow === 0) {
      const sites = await listSites(t);
      const other = pickSite(env.gscSite, sites);
      if (!other || other === (site ?? env.gscSite)) throw new GscAccessError(site ?? env.gscSite, sites.map((x) => `${x.siteUrl} (${x.permissionLevel})`));
      site = other;
      res = await query(startRow);
    }
    const j = (await res.json().catch(() => ({}))) as { rows?: { keys: string[]; impressions: number; position: number }[]; error?: { message?: string } };
    if (!res.ok) throw new Error(`Search Console ${res.status}: ${j.error?.message ?? "error"}`);
    for (const r of j.rows ?? []) rows.push({ page: r.keys[0], date: r.keys[1], impressions: r.impressions, position: r.position });
    if ((j.rows ?? []).length < 25000) break;
  }
  // Search Console's last ~3 days are incomplete.
  const partial = new Date(end); partial.setUTCDate(partial.getUTCDate() - 3);
  const data = toGrid(rows, weeks, day(partial));
  cache.set(nWeeks, { at: Date.now(), data });
  return data;
}

export const _resetGscCache = () => { cache.clear(); token = null; };

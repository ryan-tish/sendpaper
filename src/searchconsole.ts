// Search Console by page and week for /admin/seo (Ryan, 2026-12-15: "per page, impressions by week … and average
// position by week"). Weeks start Monday (Pacific Time dates, as Search Console reports them). Average position for a
// week is weighted by impressions, the way Search Console averages it.
//
// Data source since 2026-12-20: OpenSEO (Ryan: "can't we just do this with OpenSEO?"). The direct Google sign-in kept
// losing access (403 for sc-domain:sendmypaper.com), while OpenSEO already reads the property. OpenSEO has no API key
// (agents sign in with OAuth), so the server can't call it itself: an agent with OpenSEO pulls
// get_search_console_performance (dimensions page + date, type web) and POSTs the rows to /admin/seo/snapshot, and the
// page draws the latest snapshot. Stored in app_settings (key seo_snapshot) as JSON.
import { z } from "zod";
import { pool } from "./db.ts";

export type SeoRow = { page: string; date: string; impressions: number; position: number };
export type WeekGrid = { weeks: string[]; pages: { page: string; impressions: number[]; position: (number | null)[]; total: number }[]; partialFrom: string; fetchedAt: Date };

export const SnapshotSchema = z.object({
  source: z.string().max(80).default("openseo"),
  rows: z.array(z.object({
    page: z.string().url().max(500),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    impressions: z.number().int().min(0),
    position: z.number().min(0),
  })).max(50000),
});
export type Snapshot = { source: string; rows: SeoRow[]; fetchedAt: string };

export async function saveSnapshot(input: unknown): Promise<Snapshot> {
  const p = SnapshotSchema.parse(input);
  const snap: Snapshot = { source: p.source, rows: p.rows, fetchedAt: new Date().toISOString() };
  await pool.query("INSERT INTO app_settings (key, value) VALUES ('seo_snapshot', $1) ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = now()", [JSON.stringify(snap)]);
  return snap;
}
export async function loadSnapshot(): Promise<Snapshot | null> {
  const { rows } = await pool.query<{ value: string }>("SELECT value FROM app_settings WHERE key = 'seo_snapshot'");
  return rows[0] ? (JSON.parse(rows[0].value) as Snapshot) : null;
}

const day = (d: Date) => d.toISOString().slice(0, 10);
// Monday of the week containing `ymd` (dates are plain calendar days, so do the math in UTC).
export function weekOf(ymd: string) {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return day(d);
}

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

// The last nWeeks weeks up to the snapshot's date (the newest week is usually unfinished), drawn from the snapshot.
export function gridFromSnapshot(snap: Snapshot, nWeeks = 12): WeekGrid {
  const at = new Date(snap.fetchedAt);
  const start = new Date(`${weekOf(day(at))}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - 7 * (nWeeks - 1));
  const weeks = Array.from({ length: nWeeks }, (_, i) => { const d = new Date(start); d.setUTCDate(d.getUTCDate() + 7 * i); return day(d); });
  // Search Console's last ~3 days are incomplete.
  const partial = new Date(at); partial.setUTCDate(partial.getUTCDate() - 3);
  return { ...toGrid(snap.rows, weeks, day(partial)), fetchedAt: at };
}

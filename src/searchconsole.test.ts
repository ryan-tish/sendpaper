import { test } from "node:test";
import assert from "node:assert/strict";
import { toGrid, weekOf } from "./searchconsole.ts";

test("weeks start on Monday", () => {
  assert.equal(weekOf("2026-12-14"), "2026-12-14"); // Monday
  assert.equal(weekOf("2026-12-20"), "2026-12-14"); // Sunday
  assert.equal(weekOf("2026-12-13"), "2026-12-07");
});

test("grid sums impressions per week and weights position by impressions", () => {
  const P = "https://sendmypaper.com/how-to-send-certified-mail", Q = "https://sendmypaper.com/";
  const g = toGrid([
    { page: P, date: "2026-12-08", impressions: 25, position: 60 },
    { page: P, date: "2026-12-09", impressions: 75, position: 80 },
    { page: Q, date: "2026-12-15", impressions: 10, position: 9 },
    { page: Q, date: "2026-11-01", impressions: 999, position: 1 }, // outside the weeks: ignored
  ], ["2026-12-07", "2026-12-14"], "2026-12-12");
  assert.deepEqual(g.pages.map((p) => p.page), [P, Q]); // most impressions first
  assert.deepEqual(g.pages[0].impressions, [100, 0]);
  assert.deepEqual(g.pages[0].position, [75, null]); // (25×60 + 75×80) / 100
  assert.deepEqual(g.pages[1].impressions, [0, 10]);
  assert.equal(g.pages[1].total, 10);
});

test("OpenSEO snapshots: bad rows are refused, good ones are drawn by week up to the snapshot date", async () => {
  const { SnapshotSchema, gridFromSnapshot } = await import("./searchconsole.ts");
  assert.throws(() => SnapshotSchema.parse({ rows: [{ page: "not a url", date: "2026-12-01", impressions: 1, position: 3 }] }));
  assert.throws(() => SnapshotSchema.parse({ rows: [{ page: "https://sendmypaper.com/", date: "12/01/2026", impressions: 1, position: 3 }] }));
  const ok = SnapshotSchema.parse({ rows: [{ page: "https://sendmypaper.com/", date: "2026-12-15", impressions: 10, position: 4 }] });
  assert.equal(ok.source, "openseo");
  const g = gridFromSnapshot({ source: "openseo", fetchedAt: "2026-12-20T18:00:00Z", rows: [
    { page: "https://sendmypaper.com/", date: "2026-12-15", impressions: 10, position: 4 },
    { page: "https://sendmypaper.com/", date: "2026-12-16", impressions: 30, position: 8 },
    { page: "https://sendmypaper.com/a", date: "2026-12-01", impressions: 5, position: 20 },
  ] }, 4);
  assert.deepEqual(g.weeks, ["2026-11-23", "2026-11-30", "2026-12-07", "2026-12-14"]); // Mondays
  assert.deepEqual(g.pages[0].impressions, [0, 0, 0, 40]);
  assert.equal(g.pages[0].position[3], 7); // (10×4 + 30×8) / 40
  assert.equal(g.partialFrom, "2026-12-17");
});

test("content view: only articles, variants merged, totals for articles / rest / whole site", async () => {
  const { contentView } = await import("./searchconsole.ts");
  const row = (page: string, impressions: number[], position: (number | null)[]) => ({ page, impressions, position, total: impressions.reduce((a, b) => a + b, 0) });
  const g = { weeks: ["2026-12-07", "2026-12-14"], partialFrom: "2026-12-17", fetchedAt: new Date(), pages: [
    row("https://sendmypaper.com/", [50, 60], [8, 6]),
    row("https://sendmypaper.com/what-is-certified-mail", [10, 30], [40, 20]),
    row("http://www.sendmypaper.com/what-is-certified-mail/", [10, 0], [60, null]),
    row("https://docs.sendmypaper.com/what-is-certified-mail", [5, 5], [3, 3]),
    row("https://sendmypaper.com/compare/lob", [0, 4], [null, 9]),
  ] };
  const v = contentView(g, ["/what-is-certified-mail", "/compare/lob"]);
  assert.deepEqual(v.articles.map((a) => a.page), ["https://sendmypaper.com/what-is-certified-mail", "https://sendmypaper.com/compare/lob"]);
  assert.deepEqual(v.articles[0].impressions, [20, 30]);
  assert.deepEqual(v.articles[0].position, [50, 20]); // (10×40 + 10×60) / 20
  const [arts, rest, site] = v.totals;
  assert.deepEqual(arts.impressions, [20, 34]);
  assert.deepEqual(rest.impressions, [55, 65], "homepage + docs page count as the rest");
  assert.equal(site.total, arts.total + rest.total);
});

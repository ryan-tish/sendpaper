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

test("403 fallback picks the account's own property for the same site, domain property first", async () => {
  const { pickSite } = await import("./searchconsole.ts");
  const sites = [
    { siteUrl: "https://example.org/", permissionLevel: "siteOwner" },
    { siteUrl: "https://sendmypaper.com/", permissionLevel: "siteFullUser" },
    { siteUrl: "sc-domain:sendmypaper.com", permissionLevel: "siteUnverifiedUser" },
  ];
  assert.equal(pickSite("sc-domain:sendmypaper.com", sites), "https://sendmypaper.com/", "an unverified domain property can't be read");
  assert.equal(pickSite("sc-domain:sendmypaper.com", [...sites, { siteUrl: "sc-domain:sendmypaper.com", permissionLevel: "siteOwner" }]), "sc-domain:sendmypaper.com");
  assert.equal(pickSite("sc-domain:sendmypaper.com", [{ siteUrl: "https://example.org/", permissionLevel: "siteOwner" }]), null);
});

test("the connected account's email is read from Google's id_token", async () => {
  const { idTokenEmail } = await import("./searchconsole.ts");
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  assert.equal(idTokenEmail(`${part({ alg: "RS256" })}.${part({ email: "owner@example.com" })}.sig`), "owner@example.com");
  assert.equal(idTokenEmail(undefined), null);
  assert.equal(idTokenEmail("not-a-token"), null);
});

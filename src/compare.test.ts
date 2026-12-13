import assert from "node:assert/strict";
import { test } from "node:test";
import { calcItems, COMPARES, comparePage, priceWin, usCents } from "./compare.ts";
import { competitorLinks, isCompetitorUrl, sourceItem } from "./render.ts";

test("a competitor dollar figure appears only where Sendpaper is cheaper (comparison override 2)", () => {
  for (const c of COMPARES) for (const p of c.prices) {
    if (p.themCents === undefined) continue;
    const ours = usCents(p);
    assert.ok(ours !== undefined && ours < p.themCents, `${c.slug} "${p.item}": ${ours} vs ${p.themCents}`);
    assert.equal(priceWin(p), "us");
  }
});

test("price rows in words name a winner explicitly; the calculator only uses priced rows", () => {
  for (const c of COMPARES) {
    for (const p of c.prices) if (p.themCents === undefined) assert.ok(p.win !== undefined, `${c.slug} "${p.item}" needs win`);
    for (const x of calcItems(c)) assert.ok(x.us < x.them, `${c.slug} calc ${x.label}`);
  }
});

test("every comparison gives the competitor at least one check (honesty) and renders", () => {
  for (const c of COMPARES) {
    const theirs = c.groups.flatMap((g) => g.rows).filter((r) => r[3] === "them").length + c.prices.filter((p) => priceWin(p) === "them").length;
    assert.ok(theirs >= 1, `${c.slug} shows the competitor winning nowhere`);
    const html = comparePage(c.slug)!;
    assert.ok(!/class="dek"/.test(html), `${c.slug} has no dek`);
    assert.match(html, /The short answer/);
    assert.match(html, /FAQPage/);
  }
});

test("competitor links: nofollow by default, plain text with 'none'; USPS untouched", () => {
  const html = `<a href="https://www.mypostcard.com/en/faq" rel="noopener">FAQ</a> <a href="https://pe.usps.com/x" rel="noopener">USPS</a>`;
  assert.equal(competitorLinks(html), `<a href="https://www.mypostcard.com/en/faq" rel="nofollow noopener">FAQ</a> <a href="https://pe.usps.com/x" rel="noopener">USPS</a>`);
  assert.equal(competitorLinks(html, "none"), `<span class="xlink">FAQ</span> <a href="https://pe.usps.com/x" rel="noopener">USPS</a>`);
  assert.match(sourceItem(["Help", "https://help.mailform.io/en/articles/1"], "none"), /<li>Help: <span class="xlink">help\.mailform\.io\/en\/articles\/1<\/span><\/li>/);
  assert.match(sourceItem(["Help", "https://help.mailform.io/en/articles/1"]), /rel="nofollow noopener"/);
  for (const c of COMPARES) for (const m of comparePage(c.slug)!.matchAll(/<a href="(https:\/\/[^"]+)"([^>]*)>/g))
    if (isCompetitorUrl(m[1].replace(/&amp;/g, "&"))) assert.match(m[2], /nofollow/, `${c.slug}: ${m[1]}`);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { calcItems, COMPARES, comparePage, priceWin, usCents } from "./compare.ts";
import { competitorLinks, isCompetitorUrl, sourceItem } from "./render.ts";

test("the table's price row is the cheapest comparable piece, with real prices; the calculator uses only priced rows", () => {
  for (const c of COMPARES) {
    const lead = c.prices[0];
    assert.ok(lead, `${c.slug} has a price row`);
    if (lead.themCents === undefined) assert.ok(lead.win !== undefined, `${c.slug} lead row in words needs win`);
    else assert.match(lead.them, /\$\d/, `${c.slug} lead row shows their dollar price`);
    for (const x of calcItems(c)) assert.ok(x.us > 0 && x.them > 0, `${c.slug} calc ${x.label}`);
    const html = comparePage(c.slug)!;
    assert.equal((html.match(/<th scope="row">Price<\/th>/g) || []).length, 1, `${c.slug} one price row`);
    if (calcItems(c).length) assert.ok(html.indexOf('class="calc"') > html.indexOf('<table class="cmp"'), `${c.slug} calculator below the table`);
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

test("competitor links: none (Ryan, 2026-12-13), nofollow still available; USPS untouched", () => {
  const html = `<a href="https://www.mypostcard.com/en/faq" rel="noopener">FAQ</a> <a href="https://pe.usps.com/x" rel="noopener">USPS</a>`;
  assert.equal(competitorLinks(html), `<span class="xlink">FAQ</span> <a href="https://pe.usps.com/x" rel="noopener">USPS</a>`);
  assert.equal(competitorLinks(html, "nofollow"), `<a href="https://www.mypostcard.com/en/faq" rel="nofollow noopener">FAQ</a> <a href="https://pe.usps.com/x" rel="noopener">USPS</a>`);
  assert.match(sourceItem(["Help", "https://help.mailform.io/en/articles/1"]), /<li>Help: <span class="xlink">help\.mailform\.io\/en\/articles\/1<\/span><\/li>/);
  for (const c of COMPARES) for (const m of comparePage(c.slug)!.matchAll(/<a href="(https:\/\/[^"]+)"/g))
    assert.ok(!isCompetitorUrl(m[1].replace(/&amp;/g, "&")), `${c.slug} links a competitor: ${m[1]}`);
});

// Drawings are image files, each article has its own share picture, and the gym maps match the article's counts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ARTICLE_FIGURES, ARTICLES, articlePage, shareImagePath } from "./articles.ts";
import { shareSvg, svgToPng, wrapTitle } from "./figure-images.ts";
import { GYM_TILES, gymCount } from "./gym-figures.ts";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

test("every drawing has its own file name and renders as a PNG", () => {
  const all = ARTICLES.flatMap((a) => a.sections.flatMap((s) => [s.figure, s.endFigure])).filter(Boolean);
  assert.equal(ARTICLE_FIGURES.size, all.length, "two drawings share a file name");
  for (const [file, f] of ARTICLE_FIGURES) {
    assert.match(file, /^[a-z0-9-]+$/);
    assert.ok(svgToPng(f.svg, 680).subarray(0, 4).equals(PNG), file);
  }
});

test("articles show drawings as <img> with alt text, never inline SVG, and name a share picture", () => {
  for (const a of ARTICLES) {
    const html = articlePage(a.slug)!;
    const figs = html.match(/<figure class="afig"[\s\S]*?<\/figure>/g) ?? [];
    for (const f of figs) {
      assert.match(f, /<img src="\/figures\/[a-z0-9-]+\.png" alt="[^"]{20,}" width="\d+" height="\d+"/);
      assert.doesNotMatch(f, /<svg/);
    }
    assert.ok(html.includes(`<meta property="og:image" content="`) && html.includes(`${shareImagePath(a.slug)}">`), a.slug);
    assert.ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), a.slug);
  }
});

test("share pictures render for every article and long titles wrap to four lines or fewer", () => {
  for (const a of ARTICLES) {
    assert.ok(wrapTitle(a.title, 640).lines.length <= 4, a.title);
    assert.ok(svgToPng(shareSvg({ kicker: a.kicker, title: a.title, art: a.card.art }), 1200).subarray(0, 4).equals(PNG), a.slug);
  }
});

test("gym maps: one tile per state and DC, and the groups match the article's counts", () => {
  assert.equal(GYM_TILES.length, 51);
  assert.equal(new Set(GYM_TILES.map((t) => t.code)).size, 51);
  assert.equal(gymCount("method", "certified"), 14); // "13 states and DC"
  assert.equal(gymCount("method", "online"), 9);
  assert.equal(gymCount("method", "nolaw"), 11);
  assert.equal(gymCount("method", "nowindow"), 1); // Maine
  assert.equal(gymCount("method", "written"), 16);
  assert.equal(gymCount("window", "3"), 33);
  assert.equal(gymCount("window", "5"), 3);
  assert.equal(GYM_TILES.find((t) => t.code === "DC")!.days, 15);
});

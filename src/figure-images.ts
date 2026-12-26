// Pictures as real image files (2026-12-26, Ryan: "improve existing content … custom graphics"). Two kinds:
// 1. Article drawings: the SVGs in article-figures.ts and gym-figures.ts, served as PNGs at /figures/<file>.png.
//    They used to be inline SVG, which Google Images can't list; an <img> with alt text can be.
// 2. Share pictures: /og/<slug>.png (1200×630), one per article, for link previews and the Article schema.
// Both are drawn with resvg (no headless browser) and cached in memory after the first request.
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import { CARD_GLYPHS, type CardGlyph } from "./card-art.ts";

const FONT_FILES = ["inter-400.ttf", "inter-600.ttf"].map((f) => fileURLToPath(new URL(`../assets/fonts/${f}`, import.meta.url)));

export function svgToPng(svg: string, width: number): Buffer {
  const r = new Resvg(svg, { fitTo: { mode: "width", value: width }, background: "#ffffff", font: { fontFiles: FONT_FILES, loadSystemFonts: false, defaultFontFamily: "Inter" } });
  return Buffer.from(r.render().asPng());
}

// Width and height from the drawing's viewBox, so the <img> can reserve its space.
export function svgSize(svg: string): { w: number; h: number } {
  const m = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
  if (!m) throw new Error("figure has no viewBox");
  return { w: Number(m[1]), h: Number(m[2]) };
}

const cache = new Map<string, Buffer>();
export function cachedPng(key: string, make: () => Buffer): Buffer {
  let b = cache.get(key);
  if (!b) cache.set(key, (b = make()));
  return b;
}

const escXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Greedy wrap by character count: Inter 600 averages about 0.55em a character, which is close enough for a headline.
export function wrapTitle(title: string, maxWidth: number): { size: number; lines: string[] } {
  for (const size of [64, 56, 50, 44, 38]) {
    const max = Math.floor(maxWidth / (size * 0.55));
    const lines: string[] = [];
    for (const word of title.split(/\s+/)) {
      const last = lines[lines.length - 1];
      if (last !== undefined && (last + " " + word).length <= max) lines[lines.length - 1] = last + " " + word;
      else lines.push(word);
    }
    if (lines.length <= 4 && lines.every((l) => l.length <= max)) return { size, lines };
  }
  return { size: 38, lines: [title] };
}

const GREEN = "#0f7a52", INK = "#0d1512", SOFT = "#56625c";

export function shareSvg(a: { kicker: string; title: string; art: string }): string {
  const glyph = CARD_GLYPHS[(a.art in CARD_GLYPHS ? a.art : "certified") as CardGlyph];
  const { size, lines } = wrapTitle(a.title, 640);
  const lh = size * 1.14, top = 315 - ((lines.length - 1) * lh) / 2 + size * 0.35;
  return `<svg viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg" font-family="Inter, Arial, sans-serif">
<style>.w{fill:#fff}.ws{stroke:#fff}.k{fill:${INK}}.ks{stroke:${INK}}</style>
<rect width="1200" height="630" fill="#fff"/>
<rect width="1200" height="14" fill="${GREEN}"/>
<text x="72" y="104" font-size="30" font-weight="600" fill="${GREEN}">Sendpaper</text>
<text x="238" y="104" font-size="24" fill="${SOFT}">${escXml(a.kicker)}</text>
${lines.map((l, i) => `<text x="72" y="${(top + i * lh).toFixed(1)}" font-size="${size}" font-weight="600" fill="${INK}">${escXml(l)}</text>`).join("")}
<text x="72" y="566" font-size="24" fill="${SOFT}">sendmypaper.com</text>
<g transform="translate(790 170) rotate(4 170 145)">
<rect width="340" height="290" rx="14" fill="#eaf5ef" stroke="${GREEN}" stroke-width="3" stroke-dasharray="2 10" stroke-linecap="round"/>
<g transform="translate(26 51) scale(1.8)" color="${GREEN}" fill="none">${glyph}</g>
</g>
</svg>`;
}

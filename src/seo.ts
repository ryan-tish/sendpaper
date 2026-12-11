// Search and answer-engine basics (2026-10-04): robots.txt, sitemap.xml, canonical (Link header + HTML tag) and IndexNow.
// IndexNow tells Bing (which powers ChatGPT search), Yandex and others about our pages right after a deploy,
// instead of waiting for a crawl. The key is public by design: it's served at /<key>.txt to prove we own the host.
import { Router } from "express";
import { BASE_URL, DOCS_URL } from "./config.ts";
import { GUIDE_PATHS } from "./guides.ts";
import { ARTICLE_PATHS, ARTICLES } from "./articles.ts";
import { COMPARE_PATHS, COMPARES } from "./compare.ts";
import { approvedReviewCount, REVIEWS_INDEX_MIN } from "./offer.ts";

// Pages we want indexed. Order pages, admin, order links and the API stay out (they're private or per-order).
export const PUBLIC_PATHS = ["/", "/send", "/send/postcard", "/send/letter", "/send/certified", "/use-cases", "/guides", ...ARTICLE_PATHS, ...GUIDE_PATHS, ...COMPARE_PATHS, "/enterprise", "/reviews", "/privacy", "/terms", "/content-policy"];

const INDEXNOW_KEY = "5a91dadb8889cecc61126822710dc0b0";
const isProd = () => BASE_URL.startsWith("https://") && !BASE_URL.includes("localhost");

export const seo = Router();

seo.get("/robots.txt", (_req, res) => {
  res.type("text/plain").set("Cache-Control", "public, max-age=3600").send(
    [
      // AI crawlers are welcome: being read by them is how answer engines learn what Sendpaper does.
      "User-agent: *",
      "Allow: /",
      "Disallow: /admin",
      "Disallow: /o/",
      "Disallow: /b/",
      "Disallow: /quick",
      "Disallow: /v1/",
      "Disallow: /webhooks/",
      "Disallow: /files/",
      "Disallow: /unsubscribe",
      "",
      `Sitemap: ${BASE_URL}/sitemap.xml`,
      ...(DOCS_URL ? [`Sitemap: ${DOCS_URL}/sitemap.xml`] : []),
      "",
    ].join("\n"),
  );
});

// <lastmod> only where we know the real date of the last substantive change (Google ignores
// lastmod it finds to be inaccurate, so pages without a tracked date get none).
const LASTMOD = new Map<string, string>([
  ...ARTICLES.map((a) => [`/${a.slug}`, a.modified] as [string, string]),
  ...COMPARES.map((c) => [`/compare/${c.slug}`, c.modified] as [string, string]),
]);
LASTMOD.set("/guides", [...LASTMOD.values()].sort().at(-1) ?? "");

seo.get("/sitemap.xml", async (_req, res) => {
  // /reviews is noindex until it has enough reviews (offer.ts); a noindex page doesn't belong in the sitemap.
  const reviewsListed = (await approvedReviewCount().catch(() => 0)) >= REVIEWS_INDEX_MIN;
  const urls = PUBLIC_PATHS.filter((p) => p !== "/reviews" || reviewsListed).map((p) => {
    const mod = LASTMOD.get(p);
    return `  <url><loc>${BASE_URL}${p === "/" ? "/" : p}</loc>${mod ? `<lastmod>${mod}</lastmod>` : ""}</url>`;
  }).join("\n");
  res
    .type("application/xml")
    .set("Cache-Control", "public, max-age=3600")
    .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
});

seo.get(`/${INDEXNOW_KEY}.txt`, (_req, res) => {
  res.type("text/plain").send(INDEXNOW_KEY);
});

// A canonical URL per public page (query-string variants like /send?product=… consolidate onto /send), sent as a
// Link header AND, since 2026-11-09, as <link rel="canonical"> in the HTML head: Semrush and other checkers only read
// the tag and flagged the header-only setup. Both come from here so they can't disagree. hreflang: the site has one
// English version for everyone (senders abroad included), so "en" + x-default both point at the canonical URL.
seo.use((req, res, next) => {
  if ((req.method === "GET" || req.method === "HEAD") && PUBLIC_PATHS.includes(req.path)) {
    const url = `${BASE_URL}${req.path}`;
    res.set("Link", `<${url}>; rel="canonical", <${BASE_URL}${req.path === "/" ? "/index" : req.path}.md>; rel="alternate"; type="text/markdown"`);
    const tags = `<link rel="canonical" href="${url}">\n<link rel="alternate" hreflang="en" href="${url}">\n<link rel="alternate" hreflang="x-default" href="${url}">\n`;
    const send = res.send.bind(res);
    res.send = ((body: unknown) =>
      send(typeof body === "string" && body.startsWith("<!doctype html>") ? body.replace("</head>", () => tags + "</head>") : body)) as typeof res.send;
  }
  next();
});

// Ping IndexNow once per deploy (production only). Failures are logged and ignored: it's a hint, not a dependency.
export function pingIndexNow() {
  if (!isProd()) return;
  setTimeout(async () => {
    try {
      const host = new URL(BASE_URL).host;
      const r = await fetch("https://api.indexnow.org/indexnow", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ host, key: INDEXNOW_KEY, keyLocation: `${BASE_URL}/${INDEXNOW_KEY}.txt`, urlList: PUBLIC_PATHS.map((p) => `${BASE_URL}${p}`) }),
      });
      console.log(`IndexNow ping: ${r.status}`);
    } catch (e) {
      console.error("IndexNow ping failed", e);
    }
  }, 30_000);
}

import { BASE_URL, BRAND, EXPRESS_CENTS, FIRST_ORDER_DISCOUNT_PCT, LIMITS, OFFER_ACTIVE, PRODUCTS, SOCIAL, SUPPORT_EMAIL } from "./config.ts";
import { docsUrl, page } from "./layout.ts";
import { esc } from "./render.ts";
import { KIND_CARDS_CSS, kindCards } from "./send.ts";
import { ARTICLES } from "./articles.ts";

// Homepage Guides row (2026-11-24): the homepage is the page Google crawls most, and it linked to no article, so
// most of them sat "discovered, not indexed" or unknown to Google. The certified-mail hub and its spokes are pinned
// (the SEO focus, see content-ops/seo/), then the newest other articles fill the row, so a new article shows up here
// the day it publishes. Add new certified-mail spokes to PINNED_GUIDES.
const PINNED_GUIDES = ["what-is-certified-mail", "how-to-send-certified-mail", "certified-mail-cost", "certified-mail-online", "certified-mail-labels", "certified-mail-vs-return-receipt", "registered-vs-certified-mail", "certified-mail-to-po-box", "certified-mail-restricted-delivery", "certificate-of-mailing"];
const HOME_GUIDES_MAX = 6; // two rows of 3 (Ryan, 2026-12-15; was 9)
// Kept off the homepage row (Ryan, 2026-12-15); still on /guides, in the footer and in the sitemap.
const HOME_GUIDES_SKIP = ["certified-mail-online", "can-ai-send-mail", "certified-mail-vs-return-receipt"];
function homeGuides() {
  const pinned = PINNED_GUIDES.map((s) => ARTICLES.find((a) => a.slug === s)).filter((a) => !!a);
  const rest = ARTICLES.filter((a) => !PINNED_GUIDES.includes(a.slug)).sort((a, b) => b.published.localeCompare(a.published));
  return [...pinned, ...rest].filter((a) => !HOME_GUIDES_SKIP.includes(a.slug)).slice(0, HOME_GUIDES_MAX);
}

const usd = (c: number) => `$${(c / 100).toFixed(2)}`;

// Setup lives in the docs (one source of truth); the homepage keeps one copyable command and these links.
const CLIENTS: [string, string][] = [
  ["Codex", "/agents/codex"],
  ["Muse Code", "/agents/muse-code"],
  ["Claude", "/agents/claude"],
  ["ChatGPT", "/agents/other-clients"],
  ["Cursor", "/agents/other-clients"],
  ["VS Code", "/agents/other-clients"],
];

// No-account competitors for ONE one-page black-and-white letter with First-Class postage, at each service's posted
// price (research: sendpaper-content/research/2026-12-06-pricing-undercut.md, fetched 2026-12-06). Only services
// that let you send without creating an account. Letter IRL only sells prepaid packs, so it's shown at its smallest
// pack (2 for $5 = $2.50 a letter; Ryan, 2026-12-07); its bigger packs cost less per letter. Re-check these before changing a price or the date; landing.test.ts fails
// if any rival is ever cheaper than our letter, so the chart can't claim "lowest" when it isn't.
export const LETTER_RIVALS_CHECKED = "December 6, 2026";
export const LETTER_RIVALS: { name: string; cents: number; note: string }[] = [
  { name: "Letter IRL", cents: 250, note: "Per letter in its smallest pack (2 for $5)" },
  { name: "Mailform", cents: 299, note: "Posted price; extra pages cost more" },
  { name: "PostalForm", cents: 300, note: "Base price; an address page is added to each letter" },
  { name: "The Letter Pilot", cents: 499, note: "Plus tax" },
];

function priceCompare() {
  const ours = PRODUCTS.letter.cents;
  const rows = [{ name: BRAND, cents: ours, note: "Up to 3 typed pages or a 6-page PDF, postage included", us: true }, ...[...LETTER_RIVALS].sort((a, b) => a.cents - b.cents).map((r) => ({ ...r, us: false }))];
  const max = Math.max(...rows.map((r) => r.cents));
  return `<div class="cmp">
        <div class="cmp-txt"><span class="eyebrow">Compare</span><h2 id="cmp-h">The lowest price for a letter, no account needed</h2><p>One-page letter with postage.</p></div>
        <ol class="bars" aria-labelledby="cmp-h">${rows.map((r, i) => `<li${r.us ? ' class="us"' : ""} style="--i:${i}" tabindex="0"><span class="nm">${esc(r.name)}</span><span class="bar"><i style="--w:${((r.cents / max) * 100).toFixed(1)}%"></i></span><b>${usd(r.cents)}</b><span class="tip" role="tooltip">${esc(r.note)}</span></li>`).join("")}</ol>
      </div>`;
}

// Fourth pricing card on the homepage (Ryan, 2026-12-07: replaces the separate Enterprise band). Same five rows as the
// product cards so the subgrid lines up.
const ENTERPRISE_CARD = `<div class="card pcard ent-card"><div class="kart" aria-hidden="true"><svg viewBox="0 0 160 100" width="168" height="105"><rect class="pp" x="44" y="6" width="96" height="58" rx="5"/><rect class="pp" x="32" y="20" width="96" height="58" rx="5"/><rect class="pp" x="20" y="34" width="96" height="58" rx="5"/><path class="ln" d="M24 38l44 28 44-28"/></svg></div>
          <h3>Enterprise</h3>
          <p class="purpose">For teams that send in bulk or every month</p>
          <p class="ent-more">Volume rates, one monthly invoice and help connecting your app or system.</p>
          <a class="btn" href="/enterprise">Talk to us</a></div>`;

const CSS = `
.hero-wrap { position: relative; margin-inline: -24px; padding-inline: 24px; }
.art { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
.art canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.hero { position: relative; display: grid; grid-template-columns: minmax(0, 640px); padding-block: 136px 144px; }
.hero .stack { display: grid; gap: 24px; min-width: 0; }
.stat { display: inline-flex; align-items: center; gap: 8px; justify-self: start; border: 1px solid var(--rule); background: var(--card); border-radius: 8px; padding: 5px 6px 5px 12px; font-size: .86rem; color: var(--soft); text-decoration: none; }
.stat b { font: 500 .8rem var(--f-mono); color: var(--green); background: var(--green-soft); padding: 3px 8px; border-radius: 5px; }
.lede { font-size: 1.15rem; color: var(--soft); max-width: 46ch; }
.lede b { color: var(--ink); font-weight: 600; }
/* Motion (all of it is added by JS only when the visitor hasn't asked for reduced motion; without JS the page is static and complete) */
.rot { display: inline-grid; vertical-align: top; height: 1.6em; line-height: 1.6; overflow: hidden; clip-path: inset(0); }
.rot b { grid-area: 1 / 1; opacity: 0; transform: translateY(100%); transition: opacity .35s ease, transform .35s ease; }
.rot b.on { opacity: 1; transform: none; }
.rot b.off { opacity: 0; transform: translateY(-100%); }
.reveal { opacity: 0; transform: translateY(14px); transition: opacity .6s ease, transform .6s ease; }
.reveal.in { opacity: 1; transform: none; }
.shot.anim .steps > div, .shot.anim .agent { opacity: 0; transform: translateY(6px); transition: opacity .35s ease, transform .35s ease; }
.shot.anim .steps > div.in, .shot.anim .agent.in { opacity: 1; transform: none; }
.shot.anim .you .rest { visibility: hidden; }
.shot.anim .you .caret { display: inline-block; width: 1px; height: 1em; margin-left: 1px; vertical-align: -2px; background: currentColor; animation: blink 1s steps(1) infinite; }
@keyframes blink { 50% { opacity: 0; } }
.ctas { display: flex; gap: 10px; flex-wrap: wrap; }
.cmd { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; min-width: 0; max-width: 600px; }
@keyframes pop { from { opacity: 0; transform: translateY(-4px) scale(.98); } }
.cmd a { font-size: .85rem; color: var(--green); text-decoration: none; font-weight: 500; }
.cmd a:hover { color: var(--ink); }
.steps { display: grid; gap: 6px; font-size: .84rem; }
.steps div { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.steps .ok { width: 18px; height: 18px; border-radius: 50%; display: grid; place-items: center; background: var(--green-soft); color: var(--green); font-size: .7rem; font-weight: 700; }
.steps code { font-size: .8rem; color: var(--green); background: var(--green-soft); border-color: var(--green-line); }
.steps .muted { color: var(--faint); font-size: .82rem; }
.agent { justify-self: start; background: var(--tint); border: 1px solid var(--rule); padding: 10px 13px; border-radius: 14px 14px 14px 4px; max-width: 86%; }
.showcase { display: grid; grid-template-columns: minmax(0, .8fr) minmax(0, 1fr); gap: 64px; align-items: center; }
.shot { background: var(--card); border: 1px solid var(--rule); border-radius: 16px; box-shadow: 0 24px 48px -30px rgba(12, 80, 50, .38), 0 2px 6px rgba(13, 21, 18, .04); overflow: hidden; min-width: 0; }
.shot .bar { display: flex; align-items: center; gap: 6px; padding: 11px 14px; border-bottom: 1px solid var(--rule); font: .74rem var(--f-mono); color: var(--faint); }
.shot .bar i { width: 9px; height: 9px; border-radius: 50%; background: var(--rule); }
.shot .bar span { margin-left: 8px; }
.shot .body { padding: 20px; display: grid; gap: 14px; font-size: .92rem; }
.you { justify-self: end; background: var(--btn-bg); color: var(--btn-fg); padding: 10px 13px; border-radius: 14px 14px 4px 14px; max-width: 86%; }
.works { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 28px; padding-block: 40px; border-block: 1px solid var(--rule); color: var(--faint); font-size: .9rem; }
.works a { color: var(--soft); text-decoration: none; font-weight: 500; }
.works a:hover { color: var(--ink); }
.section-head { display: grid; gap: 12px; max-width: 640px; }
.section-head .soft { font-size: 1.05rem; }
/* Hero button = "postage stamp" (Ryan, 2026-12-07, option F of the button canvas
   https://claude.ai/artifact/CDbD25fPh8FoioCUj1eLLZ): perforated edge (a dotted border in the page colour over the green),
   a dashed inner frame, and a springy tilt on hover like a stamp being stuck on. The label never moves at rest, and
   there's no glow or lift (the earlier glow + translate made the text look blurry). */
.btn.stamp { position: relative; padding: 15px 26px; border: 6px dotted var(--paper); border-radius: 0; background: var(--green); background-clip: border-box; color: var(--btn-fg); font-size: 1.05rem; gap: 10px; transition: rotate .25s cubic-bezier(.3, 1.6, .5, 1); }
.btn.stamp::before { content: ""; position: absolute; inset: 3px; border: 1.5px dashed color-mix(in srgb, var(--btn-fg) 55%, transparent); pointer-events: none; }
.btn.stamp:hover, .btn.stamp:focus-visible { opacity: 1; rotate: -4deg; }
.btn.stamp svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
@media (prefers-reduced-motion: reduce) { .btn.stamp { transition: none; } }
/* Pricing: four cards on the homepage (three products + Enterprise). Enterprise wears the soft green so it reads as
   a different kind of offer (Ryan, 2026-12-07). */
.pcard.ent-card { background: var(--green-soft); border-color: var(--green-line); }
.pcard .ent-more { margin-top: 2px; color: var(--soft); font-size: .9rem; line-height: 1.45; }
.pcard.ent-card .kart { background: color-mix(in srgb, var(--card) 70%, transparent); }
.prices.three.four { grid-template-columns: repeat(4, minmax(0, 1fr)); }
@media (max-width: 1020px) { .prices.three.four { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 560px) { .prices.three.four { grid-template-columns: minmax(0, 1fr); } }
/* Price comparison (Ryan, 2026-12-07): one series, so no legend; Sendpaper is the green bar, rivals are neutral.
   Bars are anchored at the left, 4px rounded at the data end, and every bar carries its price. */
.cmp { display: grid; grid-template-columns: minmax(0, .8fr) minmax(0, 1.2fr); gap: 20px 48px; align-items: center; }
/* Extra room below the chart: without its box it sat too close to "From prompt to post" (Ryan, 2026-12-07). */
.cmp-sec { padding-bottom: 64px; }
@media (max-width: 720px) { .cmp-sec { padding-bottom: 32px; } }
.cmp-txt { display: grid; gap: 8px; }
.cmp-txt h2 { font-size: clamp(1.5rem, 2.6vw, 2rem); letter-spacing: -0.025em; line-height: 1.2; }
.cmp-txt p { color: var(--soft); font-size: 1.05rem; }
.cmp .bars { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
.cmp .bars li { position: relative; display: grid; grid-template-columns: 128px minmax(0, 1fr) 56px; align-items: center; gap: 14px; font-size: .92rem; color: var(--soft); border-radius: 6px; outline-offset: 4px; }
.cmp .bars li.us { color: var(--ink); font-weight: 600; }
.cmp .bar { height: 16px; }
.cmp .bar i { display: block; height: 100%; width: var(--w); border-radius: 0 4px 4px 0; background: color-mix(in srgb, var(--ink) 16%, transparent); transition: width .9s cubic-bezier(.2, .7, .2, 1); }
.cmp .us .bar i { background: var(--green); }
.cmp .bars b { font: 600 .95rem var(--f-mono); color: var(--ink); text-align: right; }
.cmp .bars li:not(.us) b { font-weight: 500; color: var(--soft); }
.cmp .tip { position: absolute; left: 142px; bottom: calc(100% + 6px); z-index: 2; padding: 6px 10px; border-radius: 8px; background: var(--btn-bg); color: var(--btn-fg); font: 500 .8rem var(--f-ui); white-space: nowrap; opacity: 0; transform: translateY(3px); pointer-events: none; transition: opacity .15s, transform .15s; }
.cmp .bars li:hover .tip, .cmp .bars li:focus-visible .tip { opacity: 1; transform: none; }
.cmp.reveal { transform: translateY(32px) scale(.96); transition: opacity .7s ease, transform .8s cubic-bezier(.2, .8, .2, 1); }
.cmp.reveal.in { transform: none; }
.cmp.reveal .bar i { transition-delay: calc(.35s + var(--i) * .14s); }
.cmp.reveal .bars b { transition: opacity .4s ease calc(.75s + var(--i) * .14s); }
.cmp.reveal:not(.in) .bar i { width: 0; }
.cmp.reveal:not(.in) .bars b { opacity: 0; }
@media (max-width: 860px) { .cmp { grid-template-columns: minmax(0, 1fr); } .cmp .bars li { grid-template-columns: 104px minmax(0, 1fr) 52px; gap: 10px; } .cmp .tip { left: 0; white-space: normal; } }
.faq { max-width: 760px; gap: 20px; }
.guides-home .glist { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
.guides-home .glist a { color: var(--ink); text-decoration: none; transition: border-color .15s; }
.guides-home .glist a:hover { border-color: var(--green); }
.guides-home .glist b { font-weight: 600; font-size: 1.02rem; letter-spacing: -0.01em; line-height: 1.3; }
.guides-home .glist span { color: var(--soft); font-size: .92rem; line-height: 1.45; }
.guides-home .all { font-weight: 500; text-decoration: none; }
@media (max-width: 900px) { .guides-home .glist { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 560px) { .guides-home .glist { grid-template-columns: minmax(0, 1fr); } }
details.q { border-bottom: 1px solid var(--rule); padding-block: 16px; }
details.q summary { font-weight: 500; cursor: pointer; list-style: none; display: flex; justify-content: space-between; gap: 16px; }
details.q summary::-webkit-details-marker { display: none; }
details.q summary::after { content: "+"; color: var(--faint); font-family: var(--f-mono); }
details.q[open] summary::after { content: "−"; }
details.q p { color: var(--soft); margin-top: 10px; }
@media (max-width: 900px) { .hero { grid-template-columns: minmax(0, 1fr); padding-block: 72px 80px; } .showcase { grid-template-columns: minmax(0, 1fr); gap: 24px; } }
`;

// Structured data (schema.org) so search and answer engines know what Sendpaper is and what it costs.
// Prices come from PRODUCTS, so they never drift from the site.
function structuredData() {
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", "@id": `${BASE_URL}/#org`, name: BRAND, url: BASE_URL, logo: "https://docs.sendmypaper.com/logo/icon-512.png", email: SUPPORT_EMAIL, sameAs: [...SOCIAL.map((x) => x.url), "https://github.com/ryan-tish/sendpaper-plugin", "https://docs.sendmypaper.com"] },
      { "@type": "WebSite", "@id": `${BASE_URL}/#site`, name: BRAND, url: BASE_URL, publisher: { "@id": `${BASE_URL}/#org` } },
      {
        "@type": "Service",
        name: `${BRAND}: physical mail for AI agents`,
        serviceType: "Online printing and mailing of postcards and letters",
        provider: { "@id": `${BASE_URL}/#org` },
        areaServed: { "@type": "Country", name: "United States" },
        description: "Send real postcards and letters, including USPS Certified Mail, from an AI agent (MCP server), a REST API, or the web. You preview exactly what prints; a person reviews every piece; it's mailed via USPS.",
        // url + availability (2026-11-09): Google and schema.org already passed these Offers, but Semrush flagged the
        // structured data as having errors, and those are the fields stricter checkers expect on an Offer.
        offers: (Object.keys(PRODUCTS) as (keyof typeof PRODUCTS)[]).map((id) => ({
          "@type": "Offer",
          name: PRODUCTS[id].name,
          price: (PRODUCTS[id].cents / 100).toFixed(2),
          priceCurrency: "USD",
          availability: "https://schema.org/InStock",
          url: `${BASE_URL}/send/${id.startsWith("postcard") ? "postcard" : id.startsWith("letter_certified") ? "certified" : "letter"}`,
          description: PRODUCTS[id].blurb,
        })),
      },
    ],
  };
  // Escape "<" so the JSON can never close the script tag early.
  return `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`;
}

export function landing() {
  const docs = docsUrl();
  return page(
    // 50–60 characters and 100–130 for the description (Semrush, 2026-11-09; it was 38 and 168).
    `Send mail online without the post office | ${BRAND}`,
    `${structuredData()}<style>${CSS}${KIND_CARDS_CSS}</style>
    <div class="hero-wrap">
      <div class="art" aria-hidden="true"><canvas id="lines"></canvas></div>
      <div class="hero">
        <div class="stack">
          ${OFFER_ACTIVE ? `<a class="stat" href="/send"><b>${FIRST_ORDER_DISCOUNT_PCT}% off</b> Your first order, any product →</a>` : ""}
          <h1>Send mail without going to the post office</h1>
          <p class="lede">We print and mail your <b>tax letters</b>, <b>gym cancellations</b> and <b>birthday cards</b>.</p>
          <div class="ctas"><a class="btn stamp" href="/send">Send mail now<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a></div>
        </div>
      </div>
    </div>

    <div class="works"><span>Works with</span>${CLIENTS.map(([n, p]) => `<a href="${esc(docsUrl(p))}">${esc(n)}</a>`).join("")}<span>and anything that speaks MCP or REST</span></div>

    <section id="pricing">
      <div class="section-head"><span class="eyebrow">Pricing</span><h2>Pay per piece</h2><p class="soft">No subscription or account needed. Upload a document and we'll print and mail it for you.</p></div>
      ${kindCards("h3", ENTERPRISE_CARD)}
    </section>

    <section class="cmp-sec">
      ${priceCompare()}
    </section>

    <section class="showcase">
      <div class="section-head"><span class="eyebrow">Use your agent to send mail</span><h2>From prompt to post</h2><p class="soft">Tell your AI agent what to send and where. Review the message, approve the payment, and we'll print and mail it. Ask your agent for the order's status any time, all from your chat.</p></div>
      <div class="shot" aria-label="Example: an agent sending and paying for a postcard">
        <div class="bar"><i></i><i></i><i></i><span>muse · sendpaper</span></div>
        <div class="body">
          <div class="you">Mail my mom, Dana Kim, a birthday postcard. She's at 12 Oak St, Austin TX 78701. Say I'll call Sunday.</div>
          <div class="steps">
            <div><span class="ok">✓</span><code>create_postcard</code><span class="muted">4×6 · "Happy birthday, Mom!" · ${usd(PRODUCTS.postcard_4x6.cents)}</span></div>
            <div><span class="ok">✓</span><code>pay_order</code><span class="muted">Link · Visa •• 4242 · approved by you</span></div>
          </div>
          <div class="agent">Your postcard to Dana Kim is paid and goes out tomorrow. It should arrive in 1–5 business days, and I'll let you know when it ships.</div>
        </div>
      </div>
    </section>

    <section class="guides-home">
      <div class="section-head"><span class="eyebrow">Guides</span><h2>Mail that counts, explained</h2></div>
      <div class="glist">${homeGuides().map((a) => `<a class="card" href="/${esc(a.slug)}"><b>${esc(a.navLabel)}</b> <span>${esc(a.card.blurb)}</span></a>`).join("")}</div>
      <a class="all" href="/guides">All guides and comparisons →</a>
    </section>

    <section class="faq">
      <div class="section-head"><span class="eyebrow">FAQ</span><h2>Questions</h2></div>
      <div>
        ${OFFER_ACTIVE ? `<details class="q"><summary>Is there a first-order discount?</summary><p>Right now, yes: ${FIRST_ORDER_DISCOUNT_PCT}% off your first order, any postcard or letter, one per return address. It's taken off the price automatically when the order is created, so the checkout total already includes it.</p></details>` : "" /* Shown only while a promo runs (Ryan, 2026-12-09: a "no" answer doesn't belong on the homepage). */}
        <details class="q"><summary>What is Sendpaper?</summary><p>An online post office. Write a letter, upload a PDF or design a postcard, and we print it, put it in an envelope with postage and hand it to USPS. You can also ask your AI agent to send it. There's no account or subscription: you pay per piece at checkout.</p></details>
        <details class="q"><summary>How much does it cost?</summary><p>Postcards from ${usd(PRODUCTS.postcard_4x6.cents)}, letters from ${usd(PRODUCTS.letter.cents)}, USPS Certified Mail ${usd(PRODUCTS.letter_certified.cents)} and Certified Mail with a return receipt ${usd(PRODUCTS.letter_certified_rr.cents)}. Printing, the envelope and First-Class postage are included. Express delivery is ${usd(EXPRESS_CENTS)} more.</p></details>
        <details class="q"><summary>How long does it take?</summary><p>A person checks every piece before it prints, and we hand mail to USPS usually within one business day of payment. USPS First-Class then takes 1 to 5 business days. Express (USPS Priority Mail) usually takes 1 to 3 days, with tracking.</p></details>
        <details class="q"><summary>Can you send certified mail?</summary><p>Yes. Letters can go by USPS Certified Mail with a tracking number and proof of delivery, or with a return receipt that adds the recipient's signature (<a href="/what-is-certified-mail">what certified mail proves</a>). Choose it under Mailing on the <a href="/send/certified">certified letter form</a>.</p></details>
        <details class="q"><summary>Can I mail my own document?</summary><p>Yes. Upload a PDF of up to ${LIMITS.pdfPages} pages (any page size is fitted to 8.5×11) and we print and mail it as a letter, by First-Class, Certified Mail or express. We add an address page in front, so your document needs no room for addresses.</p></details>
        <details class="q"><summary>How will I know it was sent?</summary><p>Your order page shows each step, and if you give your email we write when it's paid and when it's mailed. Certified and Express mail get a USPS tracking number, which we email you. Lost the email? <a href="/track">Find your order</a>.</p></details>
        <details class="q"><summary>Where can you mail to?</summary><p>US addresses, including Puerto Rico, US territories and APO/FPO/DPO military addresses. You can send from anywhere: the return address can be in another country. Certified Mail and Express need a return address in the US.</p></details>
        <details class="q"><summary>What won't you print?</summary><p>Threats, harassment, fraud, impersonation and obscene content. If we refuse a piece, we refund it. Bulk marketing only through <a href="/enterprise">Enterprise</a>, by agreement. See the <a href="/content-policy">content policy</a>.</p></details>
        <details class="q"><summary>Do you give legal or tax advice?</summary><p>No. We print and mail what you write. For deadlines and the right address, check the notice itself, the agency, or a professional.</p></details>
      </div>
    </section>

    <script>
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // Hero: cycle what we mail for people ("your tax letters" → "gym cancellations" → …). Screen readers keep the full static sentence.
      const lede = document.querySelector(".lede");
      if (lede) {
        const names = ["tax letters", "gym cancellations", "birthday cards", "landlord notices", "thank-you notes"];
        lede.innerHTML = '<span class="sr-only">We print and mail your tax letters, gym cancellations, birthday cards, landlord notices and thank-you notes.</span><span aria-hidden="true">We print and mail your <span class="rot">' + names.map((n, i) => '<b class="' + (i ? "" : "on") + '">' + n + "</b>").join("") + "</span></span>";
        const words = [...lede.querySelectorAll(".rot b")];
        let k = 0;
        setInterval(() => {
          const prev = words[k]; k = (k + 1) % words.length;
          prev.classList.replace("on", "off"); setTimeout(() => prev.classList.remove("off"), 400);
          words[k].classList.add("on");
        }, 2200);
      }
      // Sections fade up once as they scroll in.
      const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -10% 0px" });
      document.querySelectorAll(".wrap > section, .works, .cmp").forEach((el) => { el.classList.add("reveal"); io.observe(el); });
      // The chat demo plays itself while it's on screen: type the ask, tick the two tool calls, then the agent's reply. Loops.
      const shot = document.querySelector(".shot");
      if (shot) {
        const you = shot.querySelector(".you"), text = you.textContent, steps = [...shot.querySelectorAll(".steps > div")], reply = shot.querySelector(".agent");
        shot.classList.add("anim");
        let timers = [], visible = false, running = false;
        const later = (ms, f) => timers.push(setTimeout(f, ms));
        function reset() { timers.forEach(clearTimeout); timers = []; steps.concat(reply).forEach((el) => el.classList.remove("in")); you.innerHTML = '<span class="typed"></span><span class="caret"></span><span class="rest"></span>'; you.lastChild.textContent = text; }
        function play() {
          running = true; reset();
          const typed = you.querySelector(".typed"), rest = you.querySelector(".rest");
          let i = 0;
          (function type() { typed.textContent = text.slice(0, i); rest.textContent = text.slice(i); if (i++ < text.length) later(22, type); else { you.querySelector(".caret").remove();
            later(500, () => steps[0].classList.add("in"));
            later(1300, () => steps[1].classList.add("in"));
            later(2300, () => reply.classList.add("in"));
            later(7500, () => (visible ? play() : (running = false)));
          } })();
        }
        new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible && !running) play(); }, { threshold: 0.4 }).observe(shot);
      }
    }
    // Hairline curves fanning across the hero. They drift slowly (the fan opens, closes and twists) while the hero is on
    // screen; reduced-motion visitors get one still frame.
    (function () {
      const c = document.getElementById("lines");
      if (!c) return;
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const dark = () => document.documentElement.dataset.theme === "dark";
      let W = 0, H = 0, x = null, raf = 0, onScreen = true;
      function size() {
        const r = c.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
        W = r.width; H = r.height; c.width = W * dpr; c.height = H * dpr;
        x = c.getContext("2d"); x.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      function draw(ms) {
        const p = ms / 1000, a = dark() ? 0.5 : 0.75;
        const open = 1 + 0.42 * Math.sin(p * 0.7), twist = 0.16 * Math.sin(p * 0.5 + 1), sway = 0.06 * Math.sin(p * 0.37);
        x.clearRect(0, 0, W, H);
        for (let i = 0; i < 64; i++) {
          const t = i / 63;
          x.beginPath();
          x.moveTo(W * (0.38 + sway) + t * W * 0.12, H + 10);
          x.bezierCurveTo(W * (0.6 + twist * (t - 0.5)), H * (0.8 - t * 0.35 * open), W * (0.76 - twist * (t - 0.5)), H * (0.28 + t * 0.22 * open), W + 30, -30 + t * H * 0.3 * (2 - open));
          const g = x.createLinearGradient(W * 0.38, H, W, 0);
          g.addColorStop(0, "rgba(16,150,100,0)");
          g.addColorStop(0.3, "rgba(" + Math.round(30 + t * 120) + "," + Math.round(160 + t * 50) + "," + Math.round(100 - t * 50) + "," + a + ")");
          g.addColorStop(1, "rgba(170,230,80," + a * 0.5 + ")");
          x.strokeStyle = g; x.lineWidth = 1; x.stroke();
        }
      }
      function loop(ms) { draw(ms); raf = onScreen ? requestAnimationFrame(loop) : 0; }
      size();
      if (still) { draw(0); addEventListener("resize", () => { size(); draw(0); }); addEventListener("themechange", () => draw(0)); return; }
      addEventListener("resize", size);
      new IntersectionObserver((es) => { onScreen = es[0].isIntersecting; if (onScreen && !raf) raf = requestAnimationFrame(loop); }).observe(c);
      raf = requestAnimationFrame(loop);
    })();
    </script>`,
    {
      description: "Send real letters, postcards and certified mail online. Pay per piece, no account needed. We print it and mail it via USPS.",
    },
  );
}

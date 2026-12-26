// Comparison pages (content plan, 2026-10-08; redesigned 2026-12-13). Rules (Ryan): be honest, including where the
// other service is better or cheaper. Every competitor fact needs a primary source with an access date; say "not found
// in the documentation we reviewed" rather than "doesn't support". Competitor prices expire: re-check on each source's
// expiry trigger (research ledger: the private ryan-tish/sendpaper-content repo, sources/compare-<slug>.md).
// We don't use the compared service: our printing partner is PostGrid. Say so on the page.
//
// Redesign (Ryan, 2026-12-13): a verdict box with a coloured tab, no dek or top byline, side-by-side tables by
// category with a check next to the better side of each row, a price calculator, short "when to choose" lists, an
// "About <rival>" block, and a collapsed sources line with competitor links nofollowed (render.ts COMPETITOR_LINKS).
// The check goes to whoever is better on that row, including the competitor: never tilt a row. A competitor dollar
// figure appears ONLY where Sendpaper is cheaper (comparison override 2; compare.test.ts enforces it); where they're
// cheaper, say so in words.
import { BASE_URL, BRAND, LIMITS, PRODUCTS, type ProductId } from "./config.ts";
import { ARTICLE_CSS, INDEX_CSS, type IndexCard } from "./guides.ts";
import { docsUrl, LOGO_FULL, page } from "./layout.ts";
import { competitorLinks, esc, plain, rich, sourceItem } from "./render.ts";

const usd = (c: number) => `$${(c / 100).toFixed(2)}`;

export type Win = "us" | "them" | "";
// [row label, rival, us, who's better]. "" = no winner (different, not better).
export type Row = [string, string, string, Win];
// One price row. `us` is our product (its live price is shown) or words. A dollar figure for the rival (themCents)
// is allowed only where we're cheaper; the winner is then computed. Otherwise give `win` and say it in words.
export type Price = { item: string; them: string; us: ProductId | { text: string }; themCents?: number; win?: Win; calc?: boolean };
type Group = { id: string; h: string; rows: Row[] };

type Compare = {
  slug: string; // served at /compare/<slug>
  rival: string;
  title: string; // visible h1, kept short
  metaTitle: string; // <title> / og:title, aim for 50–65 chars
  description: string;
  checked: string; // when the competitor facts were last checked
  pricesChecked: string; // when the competitor prices were last checked
  published: string; // ISO date, for Article JSON-LD
  modified: string; // ISO date of the last substantive change (JSON-LD, "Updated" line, sitemap)
  bestFor: [string, string]; // the summary: the 1–2 things each side is better for (shown once, at the top)
  about: string; // 2–3 sentences on the rival
  prices: Price[];
  priceNote?: string;
  groups: Group[];
  rivalFits: string[]; // short bullets
  usFits: string[]; // short bullets
  faqs: [string, string][];
  sources: [string, string][];
  card: { date: string; label: string; blurb: string }; // the /guides index card (date = facts last checked, ISO)
};

const CONNECT = `[How to connect Claude](https://docs.sendmypaper.com/agents/claude)`;
const REVIEW_ROW: (them: string) => Row = (them) => ["Checked before printing", them, "A person checks every piece before it prints", "us"];
const AGENT_US = "Built-in MCP server for Claude, Codex, Muse and any MCP client. No key needed";
const START_US = "No account for anything: web, API, agent or up to 200 recipients";
const PAY_US = "Per order: card checkout, or your agent pays with Stripe Link once you approve";
const REACH_US = "US addresses only, including territories and military; you can send from anywhere (Certified Mail and Express need a US return address)";

const ALL_COMPARES: Compare[] = [
  {
    slug: "lob",
    rival: "Lob",
    title: "Sendpaper vs. Lob",
    metaTitle: "Sendpaper vs. Lob: Setup, AI Agents and Which Fits",
    description: `Compare ${BRAND} and Lob on setup, payment, AI-agent support and mail formats. See which fits one-off letters and which fits business mail at scale.`,
    checked: "October 8, 2026",
    pricesChecked: "December 13, 2026",
    published: "2026-10-08",
    modified: "2026-12-13",
    card: { date: "2026-10-08", label: "Sendpaper vs. Lob", blurb: "An honest look at when Lob fits better, and when we do." },
    bestFor: ["Business mail at volume, with developer tools and mail abroad", "One-off mail with no account, plan or prepaid credits, and AI agents"],
    about: "Lob is a print-and-mail API for businesses. Companies use it for marketing mail, statements and notices at volume, often triggered from a CRM, in the US and abroad.",
    prices: [
      { item: "Letter", them: "$1.066 for a 1-page letter, First-Class (free Developer plan)", themCents: 106.6, us: "letter", calc: true },
      { item: "4×6 postcard", them: "$0.909 (Developer plan)", themCents: 90.9, us: "postcard_4x6", calc: true },
      { item: "Certified letter", them: "$8.016 ($1.066 letter + $6.95 Certified Mail)", themCents: 801.6, us: "letter_certified", calc: true },
      { item: "Certified letter + return receipt", them: "$10.926 ($1.066 letter + $9.86 Certified Mail with electronic return receipt)", themCents: 1092.6, us: "letter_certified_rr", calc: true },
    ],
    priceNote: "Lob's prices include printing, postage and the envelope. Paid plans start at $260 a month ($225 billed yearly) and lower the price per piece.",
    groups: [
      { id: "send", h: "What you can send", rows: [
        ["Formats", "Postcards, letters, self-mailers, checks and more", `Postcards (4×6, 6×9, 6×11), letters and PDFs up to ${LIMITS.pdfPages} pages`, "them"],
        ["Certified mail", "Add-on, with an optional electronic return receipt", "Certified letters, with an optional return receipt", ""],
      ] },
      { id: "agents", h: "AI agents and developers", rows: [
        ["AI agents", "No official MCP server; third-party connectors use your Lob API key", AGENT_US, "us"],
        ["Developers", "API, SDKs, templates, webhooks and a test environment", "REST API and MCP, no keys", "them"],
      ] },
      { id: "start", h: "Getting started", rows: [
        ["Sign-up", "Create an account, verify your email, add a payment method and prepay Lob Credits", "Nothing to set up. No account, no API key", "us"],
        ["How you pay", "Prepaid Lob Credits (cards add 3%), ACH, wire or check", PAY_US, "us"],
      ] },
      { id: "reach", h: "Delivery and reach", rows: [
        ["Where it mails", "US and international", REACH_US, "them"],
        ["Volume", "Built for large volumes", "Up to 200 recipients per order (upload a list); bulk through Enterprise", "them"],
      ] },
      { id: "trust", h: "Review", rows: [REVIEW_ROW("You proof your own mail; Lob doesn't review content")] },
    ],
    rivalFits: [
      "**You mail at volume**: hundreds or thousands of pieces, often triggered from a CRM.",
      "**You need more formats or mail abroad**: self-mailers, checks or international letters.",
      "**You want the lowest price per piece** and are happy to set up an account and connect your systems.",
    ],
    usFits: [
      "**You're sending one or a few**: no account, plan or credits to set up.",
      `**Your AI agent is sending it**: Claude, Codex or any MCP client connects with no key. ${CONNECT}.`,
      "**You want a person to check it** before it prints.",
    ],
    faqs: [
      [`Is ${BRAND} built on Lob?`, `No. ${BRAND}'s printing and mailing partner is PostGrid. We don't use Lob.`],
      ["Is Lob cheaper?", `Per piece, yes. On its free Developer plan, Lob lists a 1-page First-Class letter at $1.066 and a 4×6 postcard at $0.909, with postage included (checked December 13, 2026), against our ${usd(PRODUCTS.letter.cents)} and ${usd(PRODUCTS.postcard_4x6.cents)}. Lob is built for businesses: you set up an account and connect it to your systems first. ${BRAND} charges per order with no account.`],
      ["Can an AI agent send mail through Lob?", "Yes, through third-party MCP connectors such as Zapier's or Pipedream's, using your own Lob account and API key. We found no first-party Lob MCP server on Lob's GitHub or in its documentation as of October 8, 2026."],
      ["Can I use both?", `Yes. You can use Lob for high-volume business mail and ${BRAND} for occasional letters sent from an AI agent. ${BRAND} keeps no templates or contact lists, so there's nothing to migrate either way.`],
    ],
    sources: [
      ["Lob: print and mail pricing", "https://www.lob.com/pricing/print-mail"],
      ["Lob: pricing details (per-piece rates, including November 1, 2026 changes)", "https://help.lob.com/print-and-mail/ready-to-get-started/pricing-details"],
      ["Lob: getting started (payment information and Lob Credits)", "https://help.lob.com/print-and-mail/ready-to-get-started/fast-track-guide"],
      ["Lob: payment methods", "https://help.lob.com/account-management/billing/lob-payment-methods"],
      ["Lob: API keys, test and live mode (email verification, proofs)", "https://help.lob.com/account-management/api-keys"],
      ["Lob: mail settings and cancellation window", "https://help.lob.com/print-and-mail/building-a-mail-strategy/managing-mail-settings"],
      ["Lob: certified and registered mail", "https://help.lob.com/print-and-mail/building-a-mail-strategy/mailing-classes-and-postage/certified-mail-or-registered-mail"],
      ["Lob: international mail", "https://help.lob.com/print-and-mail/building-a-mail-strategy/international-mail"],
      ["Lob: service-specific terms (content review)", "https://www.lob.com/service-specific-terms"],
      ["Lob on GitHub (no MCP server found)", "https://github.com/lob"],
      ["Zapier MCP: Lob", "https://zapier.com/mcp/lob"],
      ["Pipedream MCP: Lob", "https://mcp.pipedream.com/app/lob"],
      ["Composio: Lob toolkit", "https://composio.dev/toolkits/lob"],
      ["lob-mcp (open source, third party)", "https://github.com/optimize-overseas/lob-mcp"],
      [`${BRAND} pricing`, "https://sendmypaper.com/#pricing"],
      [`${BRAND} content policy`, "https://sendmypaper.com/content-policy"],
    ],
  },
  {
    slug: "mailform",
    rival: "Mailform",
    title: "Sendpaper vs. Mailform",
    metaTitle: "Sendpaper vs. Mailform: AI Agents, Setup and Which Fits",
    description: `Compare ${BRAND} and Mailform on AI-agent support, setup, certified mail and range. See which fits a letter from your agent and which fits office mail.`,
    checked: "October 12, 2026",
    pricesChecked: "December 13, 2026",
    published: "2026-10-11",
    modified: "2026-12-25",
    card: { date: "2026-10-11", label: "Sendpaper vs. Mailform", blurb: "When Mailform's wider range fits better, and when an agent-first service does." },
    bestFor: ["More document types, plus overnight and international delivery", "Lower prices, AI agents, and a person checking every piece"],
    about: "Mailform is a web mailroom for offices: you upload a PDF or Word file and it prints and mails it, in the US or abroad, including bulk mailings and overnight delivery. It mails through Lob.",
    prices: [
      { item: "Letter, 1 page", them: "$2.99 for a 1-page letter ($0.49 for each extra page)", themCents: 299, us: "letter", calc: true },
      { item: "4×6 postcard", them: "$1.75", themCents: 175, us: "postcard_4x6", calc: true },
      { item: "Certified letter", them: "$11.98", themCents: 1198, us: "letter_certified", calc: true },
      { item: "Certified letter + return receipt", them: "$14.23 with an electronic return receipt", themCents: 1423, us: "letter_certified_rr", calc: true },
    ],
    priceNote: `Our letter price covers up to about 3 typed pages or a PDF of up to ${LIMITS.pdfPages} pages; Mailform charges for each extra page. Mailform's two price pages list different return receipt fees ($2.25 and $3.02); we use the lower one.`,
    groups: [
      { id: "send", h: "What you can send", rows: [
        ["Documents", "PDF or Word, long documents, checks, return envelopes", `Letters from text or a PDF up to ${LIMITS.pdfPages} pages`, "them"],
        ["Postcards", "One size, 4×6", "4×6, 6×9 and 6×11", "us"],
        ["Certified mail", "Certified, with an electronic or green-card return receipt", "Certified letters, with an optional return receipt", "them"],
      ] },
      { id: "agents", h: "AI agents and developers", rows: [
        ["AI agents", "No official MCP server; a Microsoft connector for Copilot Studio", AGENT_US, "us"],
        ["Developers", "REST API with keys, test mode and webhooks", "REST API and MCP, no keys", ""],
      ] },
      { id: "start", h: "Getting started", rows: [
        ["Sign-up", "One letter needs no sign-up; bulk, credits and the API need an account", START_US, "us"],
        ["How you pay", "Card, Link or PayPal per order, or prepaid credits; optional monthly plans", PAY_US, "them"],
      ] },
      { id: "reach", h: "Delivery and reach", rows: [
        ["Where it mails", "US and international", REACH_US, "them"],
        ["Speed", "First-Class, Priority, Priority Express, FedEx and UPS overnight", "First-Class, or Express by USPS Priority", "them"],
      ] },
      { id: "trust", h: "Review and trust", rows: [
        REVIEW_ROW("Mostly automated; we found no content review before printing"),
        ["Printing partner", "Lob", "PostGrid", ""],
        ["Trustpilot rating", "2.3 out of 5 from 23 reviews (December 2026)", "No reviews yet", ""],
      ] },
    ],
    rivalFits: [
      "**You're mailing long documents or checks**, or need return envelopes.",
      "**You need it overnight or abroad**: FedEx, UPS or international mail.",
      "**Your team mails from a spreadsheet**, with shared accounts.",
    ],
    usFits: [
      "**You want it cheaper**: First-Class letters, postcards and certified letters all cost less with us.",
      "**You're sending to a group or through an API**: no account needed for those either.",
      `**Your AI agent is sending it**: Claude, Codex or any MCP client connects with no key. ${CONNECT}.`,
      "**You want a person to check it** before it prints, like a [certified letter](/send/certified) to a landlord.",
    ],
    faqs: [
      [`Is ${BRAND} built on Mailform?`, `No. ${BRAND}'s printing and mailing partner is PostGrid. We don't use Mailform.`],
      ["Is Mailform cheaper?", `Not for First-Class letters, postcards or certified mail. At Mailform's listed prices (checked December 13, 2026), a letter ($2.99), a 4×6 postcard ($1.75), a certified letter ($11.98) and a certified letter with a return receipt each cost less with ${BRAND}, and the gap grows with every extra page because Mailform charges for each one. Its Priority Mail letter costs less than our Express letter. Mailform mails things we don't, like long documents, FedEx overnight and international mail.`],
      ["Can an AI agent send mail through Mailform?", "Not through an MCP server. We found no Mailform MCP server, ChatGPT app or Claude connector on its site, its GitHub, the official MCP Registry, Smithery or Glama as of October 11, 2026. Mailform does publish a [Microsoft connector](https://learn.microsoft.com/en-us/connectors/mailform/) for Power Automate and Copilot Studio, which needs an account with prepaid credit, and a developer could build their own integration with [Mailform's API](https://www.mailform.io/docs/api/), which needs an account and an API key."],
      ["Do I need an account for Mailform?", "Not for a single letter or postcard from its website. You do for bulk mail, prepaid credits and the API."],
    ],
    sources: [
      ["Mailform: pricing", "https://www.mailform.io/pricing/"],
      ["Mailform help: how much Mailform costs (checked December 6, 2026)", "https://help.mailform.io/en/articles/528768"],
      ["Mailform: FAQ (services, turnaround, payment, mails through Lob)", "https://www.mailform.io/faq"],
      ["Mailform: homepage (no sign-up for single letters and postcards)", "https://www.mailform.io/"],
      ["Mailform: API documentation", "https://www.mailform.io/docs/api/"],
      ["Mailform help: tracking, return receipts and Priority signatures", "https://help.mailform.io/en/articles/528128"],
      ["Mailform help: return receipt options", "https://help.mailform.io/en/articles/3133632"],
      ["Mailform help: uploading Word documents", "https://help.mailform.io/en/articles/3331264"],
      ["Mailform help: long documents", "https://help.mailform.io/en/articles/528640"],
      ["Mailform help: how orders are fulfilled (mostly automated)", "https://help.mailform.io/en/articles/529856"],
      ["Microsoft: Mailform connector (Power Automate, Copilot Studio)", "https://learn.microsoft.com/en-us/connectors/mailform/"],
      ["Trustpilot: Mailform reviews (2.3 from 23, checked December 25, 2026)", "https://www.trustpilot.com/review/mailform.io"],
      ["Mailform: terms of service (content rules)", "https://www.mailform.io/terms"],
      ["Mailform: privacy policy", "https://www.mailform.io/privacy"],
      ["Official MCP registry (no Mailform server found)", "https://registry.modelcontextprotocol.io/"],
      [`${BRAND} pricing`, "https://sendmypaper.com/#pricing"],
      [`${BRAND} content policy`, "https://sendmypaper.com/content-policy"],
    ],
  },
  {
    slug: "letterstream",
    rival: "LetterStream",
    title: "Sendpaper vs. LetterStream",
    metaTitle: "Sendpaper vs. LetterStream: AI Agents, Setup and Which Fits",
    description: `Compare ${BRAND} and LetterStream on AI-agent support, setup, certified mail and range. See which fits a letter from your agent and which fits office mail.`,
    checked: "November 9, 2026",
    pricesChecked: "December 13, 2026",
    published: "2026-11-09",
    modified: "2026-12-13",
    card: { date: "2026-11-09", label: "Sendpaper vs. LetterStream", blurb: "When LetterStream's low prices and office tools fit better, and when an agent-first service does." },
    bestFor: ["The lowest price per piece for regular office mail", "No account needed, a person checking every piece, and AI agents"],
    about: "LetterStream is a low-cost online mailroom for businesses and individuals. People use it for HOA notices, legal and healthcare paperwork and collection letters, uploaded or typed in its web portal or sent by API.",
    prices: [
      { item: "Letter", them: "$1.27 for a 1-page letter, postage included", themCents: 127, us: "letter", calc: true },
      { item: "Certified letter", them: "$8.63", themCents: 863, us: "letter_certified", calc: true },
      { item: "Certified letter + return receipt", them: "$11.54 ($8.63 certified letter + $2.91 electronic return receipt)", themCents: 1154, us: "letter_certified_rr", calc: true },
    ],
    priceNote: "LetterStream lists these as \"as low as\" prices and needs a free account. It's cheaper for a letter and a certified letter; a certified letter with a return receipt costs less with us.",
    groups: [
      { id: "send", h: "What you can send", rows: [
        ["Documents", "Letters up to 14 sheets (PDF, Word or typed), 9×12 flats up to 75 sheets", `Typed letters (about 3 pages) or a PDF up to ${LIMITS.pdfPages} pages`, "them"],
        ["Postcards", "5.5×4.25 and 8.5×5.5", "4×6, 6×9 and 6×11", ""],
        ["Certified mail", "Certified letters and flats, with an optional electronic return receipt", "Certified letters, with an optional return receipt", "them"],
      ] },
      { id: "agents", h: "AI agents and developers", rows: [
        ["AI agents", "No official MCP server (an unofficial one needs your API credentials); AI drafting help in its portal", AGENT_US, "us"],
        ["Developers", "API after review, with PDF and CSV uploads and webhooks", "REST API and MCP, no keys or review", ""],
      ] },
      { id: "start", h: "Getting started", rows: [
        ["Sign-up", "Free account (no monthly fee); log in to send", START_US, "us"],
        ["How you pay", "Card per job, a prepaid balance after your first mailing, checks; ACH or wire for approved large orders", PAY_US, "them"],
      ] },
      { id: "reach", h: "Delivery and reach", rows: [
        ["Where it mails", "US, plus Registered Mail abroad", REACH_US, "them"],
        ["Speed", "First-Class and Certified, optional next-day or same-day mailout; FedEx 2Day for approved businesses", "First-Class, or Express by USPS Priority (not with Certified)", "them"],
        ["Volume", "1 to 1,000,000-piece mailings; bulk discounts case by case", "Up to 200 recipients per order (upload a list); bulk through Enterprise", "them"],
      ] },
      { id: "trust", h: "Review", rows: [REVIEW_ROW("You approve proofs, then production is automated; we found no routine check before printing")] },
    ],
    rivalFits: [
      "**You want the lowest price per piece** for letters and certified letters.",
      "**You send office mail every week**, with multi-user accounts and scheduled mailings.",
      "**You mail big documents or abroad**: flats up to 75 sheets, FedEx 2Day or Registered Mail.",
    ],
    usFits: [
      "**You want a certified letter with a return receipt** for less.",
      "**You want it quick**: no account to set up.",
      `**Your AI agent is sending it**: Claude, Codex or any MCP client connects with no key. ${CONNECT}.`,
      "**You want a person to check it** before it prints.",
    ],
    faqs: [
      [`Is ${BRAND} built on LetterStream?`, `No. ${BRAND}'s printing and mailing partner is PostGrid. We don't use LetterStream.`],
      ["Is LetterStream cheaper?", `For a letter and a certified letter, yes: LetterStream lists a 1-page letter from $1.27 and a certified letter from $8.63 (checked December 13, 2026), against our ${usd(PRODUCTS.letter.cents)} and ${usd(PRODUCTS.letter_certified.cents)}. A certified letter with a return receipt costs less with ${BRAND}: ${usd(PRODUCTS.letter_certified_rr.cents)}, against LetterStream's $11.54. LetterStream needs a free account first; ${BRAND} needs no account, works with AI agents and has a person check every piece.`],
      ["Can an AI agent send mail through LetterStream?", "Not through an official MCP server: we found none on LetterStream's site or in the official MCP Registry as of November 9, 2026. An [unofficial, open-source MCP server](https://github.com/ajplotkin/letterstream-mcp) exists. It isn't made or endorsed by LetterStream, and it needs your own LetterStream account and API credentials, which LetterStream grants after reviewing a request. Its web portal does offer AI help with drafting a letter."],
      ["Do I need an account for LetterStream?", "Yes. You create a free account with no monthly fee and log in to send. API access is requested by email after you sign up and turned on once LetterStream approves it, and a prepaid balance becomes available once your first mailing has gone out."],
    ],
    sources: [
      ["LetterStream: pricing (checked December 6, 2026)", "https://www.letterstream.com/pricing/"],
      ["LetterStream: homepage (industries, free account, FedEx 2Day for pre-approved businesses)", "https://www.letterstream.com/"],
      ["LetterStream: web portal (proofs, file types, typed and AI-drafted letters, scheduling, Expedite and Rush)", "https://www.letterstream.com/webportal/"],
      ["LetterStream: API (account first, access on request)", "https://www.letterstream.com/api/"],
      ["LetterStream: apps and integrations (webhooks, software partners)", "https://www.letterstream.com/apps-integrations/"],
      ["LetterStream help: forms of payment, prepaid balance, ACH and wire for pre-approved companies", "https://help.letterstream.com/article/39-forms-of-payment"],
      ["LetterStream help: types of documents it mails", "https://help.letterstream.com/article/1021-types-of-documents-we-can-mail"],
      ["LetterStream help: postcard options", "https://help.letterstream.com/article/1074-postcard-options"],
      ["LetterStream help: sending certified mail", "https://help.letterstream.com/article/645-sending-certified-mail"],
      ["LetterStream help: bulk and quantity discounts", "https://help.letterstream.com/article/718-bulk-quantity-discounts"],
      ["LetterStream: terms of service (billing, document review)", "https://www.letterstream.com/terms"],
      ["letterstream-mcp (unofficial, third party)", "https://github.com/ajplotkin/letterstream-mcp"],
      ["Official MCP registry: search for LetterStream (no results)", "https://registry.modelcontextprotocol.io/v0/servers?search=letterstream"],
      [`${BRAND} pricing`, "https://sendmypaper.com/#pricing"],
      [`${BRAND} content policy`, "https://sendmypaper.com/content-policy"],
    ],
  },
  {
    slug: "stamps-com",
    rival: "Stamps.com",
    title: "Sendpaper vs. Stamps.com",
    metaTitle: "Sendpaper vs. Stamps.com for Certified Mail: Which Fits",
    description: `Compare ${BRAND} and Stamps.com for sending a certified letter: printing, setup, cost and AI agents. See which fits one letter and which fits frequent mail.`,
    checked: "November 9, 2026",
    pricesChecked: "November 9, 2026",
    published: "2026-11-09",
    modified: "2026-12-25",
    card: { date: "2026-11-09", label: "Sendpaper vs. Stamps.com", blurb: "Sending a certified letter: when printing it yourself fits better, and when we should mail it for you." },
    bestFor: ["Frequent certified mail, printed at your own desk", "One certified letter printed and mailed for you, with no account, and AI agents"],
    about: "Stamps.com sells postage you print yourself, for letters and packages, with USPS and other carriers. For certified mail, you print the Certified Mail label at your desk and mail the letter yourself.",
    prices: [
      { item: "Certified letter", them: "A monthly plan (Professional or higher), plus $6.33 in USPS postage (metered) and Certified Mail fee for a 1 oz letter. You print and mail it", us: "letter_certified", win: "" },
    ],
    priceNote: "For a few certified letters a month, the plan makes Stamps.com cost more; at about eight or nine a month or more, it usually costs less per letter. USPS fees are from USPS's price list effective October 4, 2026.",
    groups: [
      { id: "send", h: "What you can send", rows: [
        ["Certified options", "Green-card or electronic return receipt, Restricted Delivery, Registered Mail", "Certified letters, with an optional return receipt", "them"],
        ["Beyond letters", "Stamps, packages, international shipping, UPS, FedEx and more", "Letters and postcards to US addresses", "them"],
      ] },
      { id: "agents", h: "AI agents", rows: [
        ["AI agents", "No official MCP server; third-party tools use your own API key, and labels still need printing", AGENT_US, "us"],
      ] },
      { id: "start", h: "Getting started", rows: [
        ["What you do", "Print the letter and label, put it in an envelope, then mail it or schedule a USPS pickup", "Type the letter or upload a PDF. We print it, put it in an envelope and mail it", "us"],
        ["What you need", "An account and a printer", "A browser or an AI agent", "us"],
        ["Plans", "Monthly plan; Certified Mail on Professional and up, with a 30-day free trial", "No plan, no subscription", "us"],
      ] },
      { id: "trust", h: "Records and review", rows: [
        ["Records", "Proof of mailing, tracking and delivery records in your account", "A USPS tracking number on your order page once it's assigned", "them"],
        REVIEW_ROW("You check your own letter and label"),
      ] },
    ],
    rivalFits: [
      "**You send certified mail often**, about twice a week or more, and have a printer and envelopes.",
      "**You need more options**: green cards, Restricted Delivery, Registered Mail or packages.",
    ],
    usFits: [
      "**You're sending one or two**: no plan, printer or envelopes. We print and mail it.",
      `**Your AI agent is sending it**: Claude, Codex or any MCP client connects with no key. ${CONNECT}.`,
      "**You want a person to check it** before it prints.",
    ],
    faqs: [
      [`Is ${BRAND} built on Stamps.com?`, `No. ${BRAND}'s printing and mailing partner is PostGrid. We don't use Stamps.com.`],
      ["Is Stamps.com cheaper for certified mail?", `If you send certified mail about twice a week or more, usually yes. You pay USPS postage and fees for each letter plus a monthly plan (see [Stamps.com's pricing](https://www.stamps.com/pricing/)), and you supply the printer, paper and envelopes and do the mailing. ${BRAND} charges one price per letter that includes printing, the envelope and USPS fees, with no plan.`],
      ["Do I need a printer for Stamps.com?", "Its Certified Mail steps say yes: you print the Certified Mail label with any standard printer, print your letter, and drop it in a mailbox or schedule a free USPS pickup."],
      ["Can an AI agent send certified mail through Stamps.com?", "Not through an official MCP server: we found none in Stamps.com's developer pages or the official MCP Registry as of November 9, 2026. Third-party tools such as [Jentic](https://jentic.com/apis/stamps.com/stamps) let an agent call Stamps.com's API with your own API key, and the labels it creates still have to be printed and put on the envelope."],
      [`Do I get a mailing receipt from ${BRAND}?`, "You get a USPS tracking number on your order page once it's assigned, and the optional return receipt shows who signed. You don't get a USPS mailing receipt from us, because our print partner hands the letter to USPS. If you need one, hand the letter to a post office clerk for a postmarked receipt, or use a postage service like Stamps.com, which keeps mailing receipts in your account."],
    ],
    sources: [
      ["Stamps.com: Certified Mail (how it works, return receipts, Restricted Delivery, discounted rates)", "https://www.stamps.com/mail/certified-mail/"],
      ["Stamps.com: pricing and plans (Certified Mail on Professional and up, 30-day trial)", "https://www.stamps.com/pricing/"],
      ["Stamps.com: how to print certified mail", "https://www.stamps.com/faq/how-can-i-print-certified-mail-on-stamps-com/"],
      ["Stamps.com: developer account", "https://developer.stamps.com/register/"],
      ["Stamps.com: REST API reference (certified mail and return receipt options)", "https://developer.stamps.com/rest-api/reference/serav1.html"],
      ["Jentic: Stamps.com API for agents (third party)", "https://jentic.com/apis/stamps.com/stamps"],
      ["Official MCP registry: search for Stamps (no results)", "https://registry.modelcontextprotocol.io/v0/servers?search=stamps"],
      [`${BRAND} pricing`, "https://sendmypaper.com/#pricing"],
      [`${BRAND} content policy`, "https://sendmypaper.com/content-policy"],
    ],
  },
  {
    slug: "touchnote",
    rival: "Touchnote",
    title: "Sendpaper vs. Touchnote",
    metaTitle: "Sendpaper vs. Touchnote: AI Agents, Price and Which Fits",
    description: `Compare ${BRAND} and Touchnote on AI agents, setup, price and where they mail. See which fits photo cards abroad and which fits a postcard from your agent.`,
    checked: "November 13, 2026",
    pricesChecked: "December 13, 2026",
    published: "2026-11-19",
    modified: "2026-12-13",
    card: { date: "2026-11-13", label: "Sendpaper vs. Touchnote", blurb: "When Touchnote's photo cards and worldwide delivery fit better, and when an agent-first service does." },
    bestFor: ["More card types, and cards to other countries", "Lower prices, no account needed, and AI agents"],
    about: "Touchnote is a photo card app for sending postcards and greeting cards to family and friends in almost any country. Cards are printed near the recipient, and postage is included in the price.",
    prices: [
      { item: "Postcard", them: "$4.99 for a 6×4 postcard, postage to any country included", themCents: 499, us: "postcard_4x6", calc: true },
    ],
    priceNote: "Touchnote also sells memberships with prepaid credits (24 credits for $89.91 a year, or 2 a month for $8.79); its pages don't say how many credits a postcard takes.",
    groups: [
      { id: "send", h: "What you can send", rows: [
        ["Cards", "Photo postcards and folded greeting cards, with stickers, frames and stamps", "Postcards in 4×6, 6×9 and 6×11: text, photo, caption or a 2–4 photo collage", "them"],
        ["Letters", "None found: cards only (plus gifts in the UK)", `Typed letters, PDFs up to ${LIMITS.pdfPages} pages and USPS Certified Mail`, "us"],
      ] },
      { id: "agents", h: "AI agents", rows: [["AI agents", "No official MCP server or public API found", AGENT_US, "us"]] },
      { id: "start", h: "Getting started", rows: [
        ["Sign-up", "Apps or website; orders, credits and address book live in a Touchnote account", START_US, "us"],
        ["How you pay", "Per card, credit packs or a membership; credits expire after a year", PAY_US, "us"],
      ] },
      { id: "reach", h: "Delivery and reach", rows: [
        ["Where it mails", "Any country with a working postal system", REACH_US, "them"],
        ["Speed", "Posted by the next working day; 5–10 days in the US (Touchnote's estimate); no express", "First-Class (1–5 business days), or Express by USPS Priority, usually 2–3 days", "us"],
        ["Many recipients", "One design, a message for each person; CSV upload on the website", "Up to 200 recipients in one checkout, by CSV upload on the website; bulk through Enterprise", ""],
      ] },
      { id: "trust", h: "Review", rows: [REVIEW_ROW("You see a preview and it prints 30 minutes after checkout; we found no step where a person checks each card")] },
    ],
    rivalFits: [
      "**You're sending abroad**: any country, postage included.",
      "**You want more card types**: folded greeting cards with stickers, frames and stamps.",
      "**You send cards often** and want an address book and scheduled cards in the app.",
    ],
    usFits: [
      "**You want it cheaper**: our postcard costs less than Touchnote's list price.",
      "**You want it quick**: no account, app or membership, and Express usually arrives in 2–3 days.",
      `**Your AI agent is sending it**: Claude, Codex or any MCP client connects with no key. ${CONNECT}.`,
      "**It's a letter**: typed, a PDF or [certified mail](/what-is-certified-mail).",
    ],
    faqs: [
      [`Is ${BRAND} built on Touchnote?`, `No. ${BRAND}'s printing and mailing partner is PostGrid. We don't use Touchnote.`],
      ["Is Touchnote cheaper?", `Not for one US postcard at list price. Touchnote lists its postcard at $4.99 with postage to any country included (checked December 13, 2026); our 4×6 postcard is ${usd(PRODUCTS.postcard_4x6.cents)} with US postage included. Touchnote memberships come with prepaid credits (24 for $89.91 a year), which may lower its price per postcard, and people who send a lot may pay less there.`],
      ["Can Touchnote mail outside the US?", `Yes, to any country with a working postal system, and that's its biggest edge: ${BRAND} mails only to US addresses. You can send to a US address from anywhere with ${BRAND}, though; here's [how to send a letter to the US from another country](/send-a-letter-to-the-us-from-abroad).`],
      ["Can an AI agent send a Touchnote card?", "Not through anything official we could find. Touchnote's site lists no MCP server or public API, and the official MCP Registry had no Touchnote server as of November 19, 2026. You make cards in its app or on its website."],
      ["Can Touchnote send letters or certified mail?", `Not that we found: its site and help center list only postcards and greeting cards (plus gifts in the UK). ${BRAND} also mails typed letters, PDFs and USPS Certified Mail.`],
    ],
    sources: [
      ["Touchnote: US homepage (products, app and website)", "https://www.touchnote.com/us/"],
      ["Touchnote: Send to many (US postcard and greeting card prices, worldwide delivery included)", "https://www.touchnote.com/us/personalized-cards/p/multi-send/"],
      ["Touchnote: birthday cards (\"from $4.99\", free worldwide delivery)", "https://www.touchnote.com/us/personalized-cards/birthday/"],
      ["Touchnote: postcards", "https://www.touchnote.com/us/postcards/"],
      ["Touchnote: delivery (printing partners, US by First-Class mail)", "https://www.touchnote.com/us/delivery/"],
      ["Touchnote help: postcards and greeting cards", "https://touchnote-support.freshdesk.com/support/solutions/articles/103000353440-postcards-greeting-cards"],
      ["Touchnote help: which countries you can send to", "https://touchnote-support.freshdesk.com/support/solutions/articles/103000353038-which-countries-can-i-send-cards-to-"],
      ["Touchnote help: when your card will arrive (no express, no tracking)", "https://touchnote-support.freshdesk.com/support/solutions/articles/103000353046-when-will-my-card-arrive-"],
      ["Touchnote help: choosing a target delivery date (app only)", "https://touchnote-support.freshdesk.com/support/solutions/articles/103000353113-can-i-choose-a-specific-delivery-date-"],
      ["Touchnote help: my orders (sent to print 30 minutes after checkout)", "https://touchnote-support.freshdesk.com/support/solutions/articles/103000349774-my-orders"],
      ["Touchnote help: address book (CSV upload)", "https://touchnote-support.freshdesk.com/support/solutions/articles/103000349777-my-address-book"],
      ["Touchnote help: payments and credits", "https://touchnote-support.freshdesk.com/support/solutions/articles/103000349801-payments-credits"],
      ["Touchnote help: what a membership includes", "https://touchnote-support.freshdesk.com/support/solutions/articles/103000353187-what-is-a-touchnote-membership-"],
      ["Touchnote help: membership prices", "https://touchnote-support.freshdesk.com/support/solutions/articles/103000353205-how-much-is-a-touchnote-membership-"],
      ["Touchnote help: Touchnote for Business", "https://touchnote-support.freshdesk.com/support/solutions/articles/103000353447-touchnote-for-business"],
      ["Touchnote help: gifts (UK only)", "https://touchnote-support.freshdesk.com/support/solutions/articles/103000353459-touchnote-gifts"],
      ["Touchnote: US terms and conditions", "https://www.touchnote.com/us/terms-and-conditions/"],
      ["Touchnote: US sitemap", "https://www.touchnote.com/us/sitemap/"],
      ["Official MCP registry: search for Touchnote (no results)", "https://registry.modelcontextprotocol.io/v0/servers?search=touchnote"],
      [`${BRAND} pricing`, "https://sendmypaper.com/#pricing"],
      [`${BRAND} content policy`, "https://sendmypaper.com/content-policy"],
    ],
  },
  {
    slug: "mypostcard",
    rival: "MyPostcard",
    title: "Sendpaper vs. MyPostcard",
    metaTitle: "Sendpaper vs. MyPostcard: AI Agents, Price and Which Fits",
    description: `Compare ${BRAND} and MyPostcard on price, formats, AI agents and where they mail. See which fits cards sent worldwide and which fits mail from your agent.`,
    checked: "November 21, 2026",
    pricesChecked: "December 13, 2026",
    published: "2026-11-21",
    modified: "2026-12-13",
    card: { date: "2026-11-21", label: "Sendpaper vs. MyPostcard", blurb: "When MyPostcard's worldwide cards and app extras fit better, and when an agent-first service does." },
    bestFor: ["More variety: more card types and ways to customize them", "Lower prices, no account needed, and AI agents"],
    about: "MyPostcard is a photo card app from Berlin (MyPostcard.com GmbH) for postcards and greeting cards sent anywhere in the world, with postage included. Cards for US addresses are printed in the US.",
    prices: [
      { item: "Postcard", them: "From $2.99 for a 4×6 postcard (ready-made designs), postage to anywhere included", themCents: 299, us: "postcard_4x6", calc: true },
      { item: "Photo postcard", them: "$3.49 with your own photo", themCents: 349, us: "postcard_4x6", calc: true },
    ],
    priceNote: "MyPostcard's XL and XXL cards cost extra; we don't sell anything quite like them.",
    groups: [
      { id: "send", h: "What you can send", rows: [
        ["Cards", "Postcards (4×6, Premium, in an envelope, XL, XXL), greeting cards and audio cards; up to nine photos", "Postcards in 4×6, 6×9 and 6×11: text, photo, caption or a 2–4 photo collage", "them"],
        ["Letters", "None for individuals; letters for businesses through its sales team", `Typed letters, PDFs up to ${LIMITS.pdfPages} pages and USPS Certified Mail`, "us"],
      ] },
      { id: "agents", h: "AI agents", rows: [["AI agents", "No official MCP server; a print API for businesses, on request", AGENT_US, "us"]] },
      { id: "start", h: "Getting started", rows: [
        ["Sign-up", "Apps or website; the app starts with sign-up, and drafts and credits live in an account", START_US, "us"],
        ["How you pay", "Card, PayPal or bank transfer per order, or a prepaid credit balance", PAY_US, "them"],
      ] },
      { id: "reach", h: "Delivery and reach", rows: [
        ["Where it mails", "Any country, postage included; US cards are printed in the US", REACH_US, "them"],
        ["Speed", "Printed within 24 hours; 3–5 business days in the US (MyPostcard's estimate); no express or tracking found", "First-Class (1–5 business days), or Express by USPS Priority, usually 2–3 days", "us"],
        ["Many recipients", "Pick several saved contacts; imports your phone's contacts", "Up to 200 recipients in one checkout, by CSV upload on the website; bulk through Enterprise", ""],
      ] },
      { id: "trust", h: "Review", rows: [REVIEW_ROW("You check a preview; its quality check comes after printing. We found no step where a person checks each card first")] },
    ],
    rivalFits: [
      "**You want to schedule cards ahead**, like birthdays, with reminders in the app.",
      "**You want more variety**: greeting cards, cards in an envelope, XL, XXL and audio cards, and lots of designs.",
      "**You're sending abroad**: any country, postage included.",
    ],
    usFits: [
      "**You want it cheaper**: our postcards cost less than MyPostcard's at list price.",
      "**You want it quick**: no account or app to set up, and Express usually arrives in 2–3 days.",
      `**Your AI agent is sending it**: Claude, Codex or any MCP client connects with no key. ${CONNECT}.`,
      "**It's a letter**: typed, a PDF or [certified mail](/what-is-certified-mail), which MyPostcard doesn't send for individuals.",
    ],
    faqs: [
      [`Is ${BRAND} built on MyPostcard?`, `No. ${BRAND}'s printing and mailing partner is PostGrid. We don't use MyPostcard.`],
      ["Is MyPostcard cheaper?", `No, not at list price. MyPostcard's postcards start at $2.99 for ready-made designs and $3.49 with your own photo, with printing and postage included (checked December 13, 2026). Our 4×6 postcard is ${usd(PRODUCTS.postcard_4x6.cents)} with US postage included. Its envelope, XL and XXL cards cost more, and we sell nothing quite like them.`],
      ["Can MyPostcard mail outside the US?", `Yes, to any country, with postage included in its card prices, and that's its biggest edge: ${BRAND} mails only to US addresses. You can send to a US address from anywhere with ${BRAND}, though; here's [how to send a letter to the US from another country](/send-a-letter-to-the-us-from-abroad).`],
      ["Can an AI agent send a MyPostcard card?", "Not through anything official we could find. The official MCP Registry had no MyPostcard server as of November 21, 2026, and we found no AI-agent connection on its site. MyPostcard does offer a [print API for businesses](https://www.mypostcard.com/en/print-api), on request, which a developer could build on with their own credentials."],
      ["Can MyPostcard send letters or certified mail?", `Not for individual senders, as far as we found: its site and help center list cards, prints and gifts, and searches for letters and certified mail came up empty. Its [Customer Mailing](https://www.mypostcard.com/en/customer-mailing) service for businesses offers letters in envelopes through its sales team. ${BRAND} mails typed letters, PDFs and USPS Certified Mail, with no account.`],
    ],
    sources: [
      ["MyPostcard: homepage (products, app and website, printed within 24 hours)", "https://www.mypostcard.com/en/"],
      ["MyPostcard: FAQ (postcard from $3.49, postage included, US delivery, where it prints)", "https://www.mypostcard.com/en/faq"],
      ["MyPostcard: prices", "https://www.mypostcard.com/en/prices"],
      ["MyPostcard: send postcards online (photo postcard $3.49, ready-made designs from $2.99)", "https://www.mypostcard.com/en/send-postcards-online"],
      ["MyPostcard: XXL cards ($8.49 postcard, A4, in an envelope)", "https://www.mypostcard.com/en/send-custom-xxl-photo-cards-online"],
      ["MyPostcard help: card sizes", "https://support.mypostcard.com/en/support/solutions/articles/75000054660-what-are-the-dimensions-of-the-products-"],
      ["MyPostcard help: kinds of cards", "https://support.mypostcard.com/en/support/solutions/articles/75000054711-what-kind-of-different-mypostcard-cards-are-there-"],
      ["MyPostcard help: price list in euros", "https://support.mypostcard.com/en/support/solutions/articles/75000054648-how-much-do-your-products-cost-including-shipping-"],
      ["MyPostcard help: delivery times and print locations", "https://support.mypostcard.com/en/support/solutions/articles/75000054632-how-long-will-mypostcard-take-to-arrive-"],
      ["MyPostcard help: delivery confirmation (none)", "https://support.mypostcard.com/en/support/solutions/articles/75000054646-will-i-receive-delivery-confirmation-"],
      ["MyPostcard help: scheduling an order (app)", "https://support.mypostcard.com/en/support/solutions/articles/75000054659-how-can-i-schedule-my-order-"],
      ["MyPostcard help: sending several cards at once", "https://support.mypostcard.com/en/support/solutions/articles/75000054710-how-to-send-several-cards-at-once-"],
      ["MyPostcard help: payment methods", "https://support.mypostcard.com/en/support/solutions/articles/75000054650-what-payment-methods-do-you-accept-"],
      ["MyPostcard help: paying by account balance", "https://support.mypostcard.com/en/support/solutions/articles/75000054651-how-does-paying-by-account-balance-work-"],
      ["MyPostcard help: saving a draft (needs an account)", "https://support.mypostcard.com/en/support/solutions/articles/75000054709-how-can-i-save-a-draft-in-the-mypostcard-app-"],
      ["MyPostcard on the App Store (sign-up steps, audio cards, print partners)", "https://apps.apple.com/us/app/mypostcard-postcard-app/id858686797"],
      ["MyPostcard: print API for businesses", "https://www.mypostcard.com/en/print-api"],
      ["MyPostcard: Customer Mailing for businesses (letters through sales)", "https://www.mypostcard.com/en/customer-mailing"],
      ["MyPostcard: terms and conditions (content refusal)", "https://www.mypostcard.com/en/terms"],
      ["MyPostcard: imprint (MyPostcard.com GmbH, Berlin)", "https://www.mypostcard.com/en/imprint"],
      ["MyPostcard: privacy policy (address book, phone contacts, birthday reminders)", "https://www.mypostcard.com/en/privacy"],
      ["Official MCP registry: search for MyPostcard (no results)", "https://registry.modelcontextprotocol.io/v0/servers?search=mypostcard"],
      [`${BRAND} pricing`, "https://sendmypaper.com/#pricing"],
      [`${BRAND} content policy`, "https://sendmypaper.com/content-policy"],
    ],
  },
];

// Taken down for now (Ryan, 2026-12-26: "take down the Lob comparison article for now", since we may partner with Lob
// for Registered Mail and international mail). The content stays here; its URL redirects to the comparisons list
// (web.ts) and it is left out of every list, link, the sitemap and llms.txt. Remove the slug to republish.
export const UNPUBLISHED_COMPARES = new Set(["lob"]);
export const COMPARES = ALL_COMPARES.filter((c) => !UNPUBLISHED_COMPARES.has(c.slug));
export const COMPARE_PATHS = COMPARES.map((c) => `/compare/${c.slug}`);

// Price helpers (single source for the price table, the calculator and the tests).
export const usCents = (p: Price) => (typeof p.us === "string" ? PRODUCTS[p.us].cents : undefined);
export function priceWin(p: Price): Win {
  const ours = usCents(p);
  if (p.themCents !== undefined && ours !== undefined) return ours < p.themCents ? "us" : ours > p.themCents ? "them" : "";
  return p.win ?? "";
}
export const calcItems = (c: Compare) =>
  c.prices.filter((p) => p.calc && p.themCents !== undefined && usCents(p) !== undefined).map((p) => ({ label: p.item, them: p.themCents!, us: usCents(p)! }));

const fmtDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

const CSS = `
.verdict { position: relative; margin: 26px 0 30px; padding: 30px 26px 22px; border: 1px solid var(--green-line); border-radius: 14px; background: var(--green-soft); }
.verdict .tab { position: absolute; top: -13px; left: 20px; background: var(--green); color: var(--btn-fg); font: 600 .82rem var(--f-ui); padding: 4px 12px; border-radius: 999px; }
.verdict .best { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr)); gap: 12px; }
.verdict .best div { background: var(--card); border: 1px solid var(--rule); border-radius: 10px; padding: 14px 16px; font-size: 1.08rem; font-weight: 500; }
.verdict .best div.us { border-color: var(--green-line); }
.verdict .best b { display: block; font: 600 .82rem var(--f-ui); color: var(--soft); margin-bottom: 4px; }
.prose .about { color: var(--soft); }
.cmp { width: 100%; table-layout: fixed; border-collapse: separate; border-spacing: 0; font-size: .97rem; line-height: 1.5; margin: 6px 0 18px; }
.cmp col.k { width: 22%; } .cmp col.v { width: 39%; }
.cmp th, .cmp td { text-align: left; vertical-align: top; padding: 12px 14px; border-bottom: 1px solid var(--rule); overflow-wrap: anywhere; }
.cmp thead th { font: 600 1rem var(--f-ui); border-bottom: 2px solid var(--rule); vertical-align: middle; height: 50px; }
.cmp tbody th { font: 600 .9rem var(--f-ui); color: var(--soft); }
.cmp .us { background: var(--green-soft); }
.cmp thead th.us svg { height: 22px; width: auto; display: block; }
.cmp td.win { font-weight: 500; }
.cmp .ck { display: inline-grid; place-items: center; width: 20px; height: 20px; margin-right: 6px; border-radius: 50%; background: var(--green); color: var(--btn-fg); font: 700 .75rem/1 var(--f-ui); vertical-align: 1px; }
.cmp-wrap { overflow-x: auto; }
.art.wide { grid-template-columns: minmax(0, 1040px); }
.art.wide .prose > :not(.cmp-wrap):not(.cta-box):not(.verdict):not(.fits):not(.calc) { max-width: 720px; }
@media (max-width: 640px) { .cmp { font-size: .88rem; table-layout: auto; } .cmp th, .cmp td { padding: 9px 7px; } .cmp thead th.us svg { height: 16px; } }
.calc { border: 1px solid var(--rule); border-radius: 14px; padding: 18px 20px; margin: 4px 0 26px; display: grid; gap: 12px; max-width: 720px; }
.calc .row { display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: end; }
.calc label { display: grid; gap: 4px; font-size: .88rem; color: var(--soft); }
.calc select, .calc input { font: 1rem var(--f-ui); padding: 9px 10px; min-height: 44px; border: 1px solid var(--rule); border-radius: 8px; background: var(--card); color: var(--ink); }
.calc input { width: 6.5em; }
.calc .out { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
.calc .out div { background: var(--grey); border-radius: 10px; padding: 10px 14px; }
.calc .out div.save { background: var(--green-soft); }
.calc .out span { display: block; font-size: .82rem; color: var(--soft); }
.calc .out b { font: 600 1.3rem var(--f-ui); font-variant-numeric: tabular-nums; }
.fits { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); gap: 14px; margin: 8px 0; }
.fits > div { border: 1px solid var(--rule); border-radius: 14px; padding: 16px 20px; }
.fits > div.us { border-color: var(--green-line); background: var(--green-soft); }
.fits h3 { margin: 0 0 6px !important; }
.fits ul { margin: 0; padding-left: 18px; } .fits li { margin: 6px 0; }
.prose .note { font-size: .88rem; color: var(--faint); }
.srcbox { margin-top: 36px; border-top: 1px solid var(--rule); }
.srcbox summary { list-style: none; cursor: pointer; display: flex; align-items: center; gap: 12px; padding: 16px 0 6px; }
.srcbox summary::-webkit-details-marker { display: none; }
.srcbox summary span { color: var(--soft); font-size: .95rem; }
.srcbox summary::after { content: ""; width: 9px; height: 9px; border-right: 2px solid var(--soft); border-bottom: 2px solid var(--soft); transform: rotate(45deg); margin: -4px 0 0 auto; transition: transform .2s; flex: none; }
.srcbox[open] summary::after { transform: rotate(-135deg); margin-top: 4px; }
.xlink { overflow-wrap: anywhere; }
.others { display: flex; flex-wrap: wrap; gap: 6px 14px; }
`;

// Price calculator: data rides in a data attribute; the script fills in totals. Without JS the price table above
// still shows every figure, and the calculator stays hidden.
const CALC_JS = `(()=>{for(const el of document.querySelectorAll(".calc[data-items]")){const items=JSON.parse(el.dataset.items),s=el.querySelector("select"),q=el.querySelector("input"),o=el.querySelectorAll(".out b"),f=c=>"$"+(c/100).toFixed(2);const go=()=>{const it=items[+s.value]||items[0],n=Math.min(500,Math.max(1,Math.round(+q.value||1)));const t=it.them*n,u=it.us*n;o[0].textContent=f(t);o[1].textContent=f(u);const d=o[2].parentElement;d.querySelector("span").textContent=t>=u?"You save with Sendpaper":"Costs more with Sendpaper";d.classList.toggle("save",t>=u);o[2].textContent=f(Math.abs(t-u))+(t>u?" ("+Math.round((t-u)/t*100)+"%)":"");};s.addEventListener("change",go);q.addEventListener("input",go);el.hidden=false;go();}})();`;

function priceTable(c: Compare) {
  const cell = (side: "them" | "us", text: string, win: Win) =>
    `<td class="${side === "us" ? "us" : ""}${win === side ? " win" : ""}">${win === side ? `<span class="ck" aria-hidden="true">✓</span><span class="sr-only">Better: </span>` : ""}${esc(text)}</td>`;
  return c.prices.slice(0, 1).map((p) => {
    const w = priceWin(p), ours = usCents(p);
    const usText = ours !== undefined ? `${usd(ours)}${typeof p.us === "string" ? ` (${PRODUCTS[p.us].name})` : ""}` : (p.us as { text: string }).text;
    return `<tr><th scope="row">Price</th>${cell("them", p.them, w)}${cell("us", usText, w)}</tr>`;
  }).join("");
}

function table(c: Compare, body: string) {
  return `<div class="cmp-wrap"><table class="cmp"><colgroup><col class="k"><col class="v"><col class="v"></colgroup>
    <thead><tr><th scope="col"><span class="sr-only">Feature</span></th><th scope="col">${esc(c.rival)}</th><th scope="col" class="us">${LOGO_FULL}<span class="sr-only">${esc(BRAND)}</span></th></tr></thead>
    <tbody>${body}</tbody></table></div>`;
}

const rowsHtml = (rows: Row[]) => rows.map(([k, a, b, w]) =>
  `<tr><th scope="row">${esc(k)}</th>${[["them", a], ["us", b]].map(([side, t]) =>
    `<td class="${side === "us" ? "us" : ""}${w === side ? " win" : ""}">${w === side ? `<span class="ck" aria-hidden="true">✓</span><span class="sr-only">Better: </span>` : ""}${esc(t)}</td>`).join("")}</tr>`).join("");

export function comparePage(slug: string) {
  const c = COMPARES.find((x) => x.slug === slug);
  if (!c) return null;
  const url = `${BASE_URL}/compare/${c.slug}`;
  const org = { "@type": "Organization", name: BRAND, url: BASE_URL };
  const ld = [
    { "@context": "https://schema.org", "@type": "Article", headline: c.metaTitle, description: c.description, datePublished: c.published, dateModified: c.modified, author: org, publisher: org, mainEntityOfPage: url },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Guides", item: `${BASE_URL}/guides` },
      { "@type": "ListItem", position: 2, name: "Comparisons", item: `${BASE_URL}/guides#compare` },
      { "@type": "ListItem", position: 3, name: c.title, item: url },
    ] },
    { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: c.faqs.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: plain(a) } })) },
  ];
  const calc = calcItems(c);
  const others = COMPARES.filter((x) => x.slug !== c.slug);
  const usesUsps = c.sources.some(([, u]) => /usps\.com/.test(u));
  return page(
    c.metaTitle,
    competitorLinks(`<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script><style>${ARTICLE_CSS}${INDEX_CSS}${CSS}</style>
    <div class="art wide">
      <article>
        <header><div class="crumbs"><a href="/guides">Guides</a> › Comparisons</div><h1>${esc(c.title)}</h1></header>
        <div class="prose">
          <section class="verdict" id="answer" aria-label="Summary"><span class="tab">The short answer</span>
            <div class="best"><div><b>${esc(c.rival)} is better for</b>${esc(c.bestFor[0])}</div><div class="us"><b>${esc(BRAND)} is better for</b>${esc(c.bestFor[1])}</div></div>
          </section>
          <h2 id="about">About ${esc(c.rival)}</h2>
          <p class="about">${rich(c.about)} We're not affiliated with ${esc(c.rival)}; our printing partner is PostGrid.</p>
          <h2 id="side">Side by side</h2>
          ${table(c, priceTable(c) + rowsHtml(c.groups.flatMap((g) => g.rows)))}
          <p class="note">Prices from ${esc(c.rival)}'s website, checked ${esc(c.pricesChecked)}, for the cheapest comparable piece. ${BRAND} prices include printing, the envelope and USPS postage.${c.priceNote ? ` ${esc(c.priceNote)}` : ""}</p>
          ${calc.length ? `<div class="calc" hidden data-items="${esc(JSON.stringify(calc))}"><b>Price calculator</b>
            <div class="row"><label>What you're sending<select>${calc.map((x, i) => `<option value="${i}">${esc(x.label)}</option>`).join("")}</select></label>
            <label>How many<input type="number" inputmode="numeric" min="1" max="500" value="10"></label></div>
            <div class="out" aria-live="polite"><div><span>${esc(c.rival)}</span><b></b></div><div><span>${esc(BRAND)}</span><b></b></div><div class="save"><span>Difference</span><b></b></div></div>
            <p class="note" style="margin:0">List prices for single pieces, from each website. Discounts, credits and memberships aren't included unless listed.</p></div>
            <script>${CALC_JS}</script>` : ""}
          <h2 id="fit">Which fits</h2>
          <div class="fits"><div><h3>Choose ${esc(c.rival)} if</h3><ul>${c.rivalFits.map((p) => `<li>${rich(p)}</li>`).join("")}</ul></div>
            <div class="us"><h3>Choose ${esc(BRAND)} if</h3><ul>${c.usFits.map((p) => `<li>${rich(p)}</li>`).join("")}</ul></div></div>
          <div class="cta-box"><div><b>Need to send one now?</b></div>
            <div class="ctas"><a class="btn green" href="/send">Send from the web</a><a class="btn alt" href="${esc(docsUrl("/quickstart"))}">Connect your AI agent</a></div></div>
          <h2 id="questions">Common questions</h2>
          ${c.faqs.map(([q, a]) => `<details class="faq"><summary><h3>${esc(q)}</h3></summary><p>${rich(a)}</p></details>`).join("")}
          <h2 id="more">Other comparisons</h2>
          <p class="others">${others.map((x) => `<a href="/compare/${x.slug}">${esc(x.title)}</a>`).join("")}</p>
          <details class="srcbox" id="sources"><summary><span>Information from ${esc(c.rival)}'s website${usesUsps ? " and USPS" : ""}, checked ${esc(c.checked)}${c.pricesChecked !== c.checked ? ` (prices ${esc(c.pricesChecked)})` : ""}</span></summary>
          <ul class="srcs">${c.sources.map((x) => sourceItem(x)).join("")}</ul></details>
          <p class="note">Updated ${esc(fmtDate(c.modified))}. Written by ${esc(BRAND)}.</p>
        </div>
      </article>
    </div>`),
    { description: c.description },
  );
}

export const compareList = (): IndexCard[] =>
  COMPARES.map((c) => ({ href: `/compare/${c.slug}`, title: c.title, blurb: c.card.blurb, tag: "Comparison", cat: "compare", date: c.card.date, art: "compare", label: c.card.label, vs: c.rival }));

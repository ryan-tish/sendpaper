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
  answer: string[]; // the verdict, as short paragraphs
  bestFor: [string, string]; // one line each: who the rival is for, who we're for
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
const START_US = "No account for anything: web, API, agent or up to 25 recipients";
const PAY_US = "Per order: card checkout, or your agent pays with Stripe Link once you approve";
const REACH_US = "US addresses only, including territories and military; you can send from anywhere";

export const COMPARES: Compare[] = [
  {
    slug: "lob",
    rival: "Lob",
    title: "Sendpaper vs. Lob",
    metaTitle: "Sendpaper vs. Lob: Setup, AI Agents and Which Fits",
    description: `Compare ${BRAND} and Lob on setup, payment, AI-agent support and mail formats. See which fits one-off letters and which fits business mail at scale.`,
    checked: "October 8, 2026",
    pricesChecked: "October 8, 2026",
    published: "2026-10-08",
    modified: "2026-12-13",
    card: { date: "2026-10-08", label: "Sendpaper vs. Lob", blurb: "An honest look at when Lob fits better, and when we do." },
    answer: [
      "Sending thousands of pieces, from a CRM, or abroad? **Use Lob.**",
      `Want your AI agent to send a letter, a certified letter or a few postcards right now, with no account or prepaid credits? **Use ${BRAND}.**`,
    ],
    bestFor: ["Business mail at volume, from a CRM or abroad", "One letter or a few postcards, sent by you or your AI agent"],
    about: "Lob is a print-and-mail API for businesses. Companies use it for marketing mail, statements and notices at volume, often triggered from a CRM, in the US and abroad.",
    prices: [
      { item: "Letter", them: "Less per piece, especially at volume", us: "letter", win: "them" },
      { item: "4×6 postcard", them: "Less per piece", us: "postcard_4x6", win: "them" },
      { item: "Certified letter", them: "Less: the Certified Mail fee is added to the letter price", us: "letter_certified", win: "them" },
      { item: "Plans and fees", them: "Free Developer plan, paid monthly plans for volume; cards add 3% to prepaid credits", us: { text: "No plan, no prepaid credits, no card fee" }, win: "us" },
    ],
    priceNote: "Lob's per-piece prices are lower, but you prepay credits first.",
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
        ["Volume", "Built for large volumes", "Up to 25 recipients per order; bulk through Enterprise", "them"],
      ] },
      { id: "trust", h: "Review", rows: [REVIEW_ROW("You proof your own mail; Lob doesn't review content")] },
    ],
    rivalFits: [
      "You send hundreds or thousands of pieces, often from a CRM or marketing tool.",
      "You need international mail, self-mailers, checks or legal-size letters.",
      "You want templates, webhooks and a test environment, and don't mind an account and prepaid credits.",
    ],
    usFits: [
      `**An AI agent is doing the work**: Claude, Codex, Muse or any MCP client connects with no key. ${CONNECT}.`,
      "One-off US mail: a letter, a [certified letter](/send/certified) or a [PDF you already have](/send/letter?source=pdf), with no account or credits.",
      "**A person checks every piece** before it prints.",
    ],
    faqs: [
      [`Is ${BRAND} built on Lob?`, `No. ${BRAND}'s printing and mailing partner is PostGrid. We don't use Lob.`],
      ["Is Lob cheaper?", `Per piece, yes, especially at volume (see [Lob's pricing details](https://help.lob.com/print-and-mail/ready-to-get-started/pricing-details)). Lob asks you to set up an account and prepay credits first; ${BRAND} charges per order with no account.`],
      ["Can an AI agent send mail through Lob?", "Yes, through third-party MCP connectors such as Zapier's or Pipedream's, using your own Lob account and API key. We found no first-party Lob MCP server on [Lob's GitHub](https://github.com/lob) or in its documentation as of October 8, 2026."],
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
    pricesChecked: "December 6, 2026",
    published: "2026-10-11",
    modified: "2026-12-13",
    card: { date: "2026-10-11", label: "Sendpaper vs. Mailform", blurb: "When Mailform's wider range fits better, and when an agent-first service does." },
    answer: [
      "Mailing long documents, overnight by FedEx, abroad, or in bulk from your office? **Use Mailform.**",
      `Want your AI agent to write and send a letter, a certified letter or a few postcards, for less and with a person checking it before it prints? **Use ${BRAND}.**`,
    ],
    bestFor: ["Office documents: long, overnight or abroad", "A letter or postcard from you or your AI agent, for less"],
    about: "Mailform is a web mailroom for offices: you upload a PDF or Word file and it prints and mails it, in the US or abroad, including bulk mailings and overnight delivery. It mails through Lob.",
    prices: [
      { item: "Letter, 1 page", them: "$2.99 ($0.49 for each extra page)", themCents: 299, us: "letter", calc: true },
      { item: "4×6 postcard", them: "$1.75", themCents: 175, us: "postcard_4x6", calc: true },
      { item: "Certified letter", them: "$11.98", themCents: 1198, us: "letter_certified", calc: true },
      { item: "Certified letter + return receipt", them: "$14.23", themCents: 1423, us: "letter_certified_rr", calc: true },
    ],
    priceNote: `Our letter price covers up to about 3 typed pages or a PDF of up to ${LIMITS.pdfPages} pages; Mailform charges for each extra page.`,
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
        ["Trustpilot rating", "1.6 out of 5 from 22 reviews (October 2026)", "No reviews yet", ""],
      ] },
    ],
    rivalFits: [
      "Long documents, Word files, checks or return envelopes.",
      "Overnight delivery by FedEx or UPS, or mail abroad.",
      "Bulk mail from a spreadsheet, shared team accounts and an API with test keys.",
    ],
    usFits: [
      `**An AI agent is doing the work**: no account, API key or prepaid credits, even through the API. ${CONNECT}.`,
      "**It costs less for every piece we both mail** (see the prices above).",
      "Mail where the wording matters, like a [certified letter](/send/certified) to a landlord, **checked by a person** before it prints.",
    ],
    faqs: [
      [`Is ${BRAND} built on Mailform?`, `No. ${BRAND}'s printing and mailing partner is PostGrid. We don't use Mailform.`],
      ["Is Mailform cheaper?", `No, not for the pieces we both mail. At [Mailform's listed prices](https://help.mailform.io/en/articles/528768) (checked December 6, 2026), a letter, a certified letter, a certified letter with a return receipt and a 4×6 postcard each cost less with ${BRAND}, and the gap grows with every extra page because Mailform charges for each one. Mailform mails things we don't, like long documents, FedEx overnight and international mail. ${BRAND} adds a first-party agent connection, no account for API or group sends, and a person reviewing every piece.`],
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
      ["Trustpilot: Mailform reviews (1.6 from 22, checked October 12, 2026)", "https://www.trustpilot.com/review/mailform.io"],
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
    pricesChecked: "December 6, 2026",
    published: "2026-11-09",
    modified: "2026-12-13",
    card: { date: "2026-11-09", label: "Sendpaper vs. LetterStream", blurb: "When LetterStream's low prices and office tools fit better, and when an agent-first service does." },
    answer: [
      "Mailing from your office every week, in bulk or abroad, or want the lowest price per piece? **Use LetterStream.**",
      `Want your AI agent to write and send a letter, a certified letter or a few postcards, with no account and a person checking it before it prints? **Use ${BRAND}.**`,
    ],
    bestFor: ["Routine office mail at the lowest price per piece", "No-account mail from you or your AI agent, checked by a person"],
    about: "LetterStream is a low-cost online mailroom for businesses and individuals. People use it for HOA notices, legal and healthcare paperwork and collection letters, uploaded or typed in its web portal or sent by API.",
    prices: [
      { item: "Letter", them: "Less, even for one letter", us: "letter", win: "them" },
      { item: "Postcard", them: "Less per postcard", us: "postcard_4x6", win: "them" },
      { item: "Certified letter", them: "Less", us: "letter_certified", win: "them" },
      { item: "Certified letter + return receipt", them: "$11.54 ($8.63 certified letter + $2.91 electronic return receipt)", themCents: 1154, us: "letter_certified_rr" },
    ],
    priceNote: "LetterStream is cheaper for most pieces; a certified letter with a return receipt costs less here.",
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
        ["Volume", "1 to 1,000,000-piece mailings; bulk discounts case by case", "Up to 25 recipients per order; bulk through Enterprise", "them"],
      ] },
      { id: "trust", h: "Review", rows: [REVIEW_ROW("You approve proofs, then production is automated; we found no routine check before printing")] },
    ],
    rivalFits: [
      "The lowest price per piece for letters, certified letters and postcards.",
      "Weekly office mail: multi-user accounts, a prepaid balance and scheduled mailings.",
      "Big documents (flats up to 75 sheets), FedEx 2Day or Registered Mail abroad.",
    ],
    usFits: [
      `**An AI agent is doing the work**: no account, API key or prepaid balance. ${CONNECT}.`,
      "A [certified letter](/send/certified) with a return receipt, for less.",
      "**A person checks every piece** before it prints.",
    ],
    faqs: [
      [`Is ${BRAND} built on LetterStream?`, `No. ${BRAND}'s printing and mailing partner is PostGrid. We don't use LetterStream.`],
      ["Is LetterStream cheaper?", `For letters, certified letters without a return receipt and postcards, yes, even a single letter (see [LetterStream's pricing](https://www.letterstream.com/pricing/), checked December 6, 2026). A certified letter with a return receipt costs less with ${BRAND}: ${usd(PRODUCTS.letter_certified_rr.cents)}, against LetterStream's $8.63 certified letter plus $2.91 for its electronic return receipt. It needs a free account first; ${BRAND} adds a first-party agent connection, no account for anything, and a person reviewing every piece.`],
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
    modified: "2026-12-13",
    card: { date: "2026-11-09", label: "Sendpaper vs. Stamps.com", blurb: "Sending a certified letter: when printing it yourself fits better, and when we should mail it for you." },
    answer: [
      "Sending certified mail several times a week from an office with a printer? **Use Stamps.com.**",
      `Need one certified letter mailed without a printer, envelopes or a monthly plan, or want your AI agent to send it? **Use ${BRAND}.**`,
    ],
    bestFor: ["Offices sending certified mail several times a week", "One certified letter, printed and mailed for you"],
    about: "Stamps.com sells postage you print yourself, for letters and packages, with USPS and other carriers. For certified mail, you print the Certified Mail label at your desk and mail the letter yourself.",
    prices: [
      { item: "A certified letter or two a month", them: "Monthly plan, plus USPS postage and fees for each letter", us: "letter_certified", win: "us" },
      { item: "Certified mail about twice a week or more", them: "Usually less per letter, even counting the plan", us: "letter_certified", win: "them" },
      { item: "Printing and envelope", them: "You supply the printer, paper and envelopes", us: { text: "Included" }, win: "us" },
    ],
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
      "Certified mail is routine (about twice a week or more) and you have a printer and envelopes.",
      "You need green cards, Restricted Delivery, Registered Mail or packages.",
      "One letter during the 30-day free trial, if you cancel in time (postage and USPS fees still apply).",
    ],
    usFits: [
      "No printer, envelopes or monthly plan: **we print and mail it.**",
      `**An AI agent is doing the work**: it connects with no key. ${CONNECT}.`,
      "**A person checks every piece** before it prints.",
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
    pricesChecked: "November 13, 2026",
    published: "2026-11-19",
    modified: "2026-12-13",
    card: { date: "2026-11-13", label: "Sendpaper vs. Touchnote", blurb: "When Touchnote's photo cards and worldwide delivery fit better, and when an agent-first service does." },
    answer: [
      "Sending photo cards to family and friends, in other countries as well as at home, or want folded greeting cards from an app on your phone? **Use Touchnote.**",
      `Want your AI agent to send a postcard or a letter to a US address, with no account and a person checking it before it prints? **Use ${BRAND}.**`,
    ],
    bestFor: ["Photo and greeting cards to family, anywhere", "A postcard or letter to a US address, from you or your AI agent"],
    about: "Touchnote is a photo card app for sending postcards and greeting cards to family and friends in almost any country. Cards are printed near the recipient, and postage is included in the price.",
    prices: [
      { item: "Postcard", them: "$4.99, postage to any country included", themCents: 499, us: "postcard_4x6", calc: true },
      { item: "Postcard with a yearly membership", them: "About $3.75 (24 credits for $89.91 a year)", themCents: 375, us: "postcard_4x6", calc: true },
    ],
    priceNote: "Touchnote's credit packs and business prices aren't published, so frequent senders may pay less there.",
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
        ["Many recipients", "One design, a message for each person; CSV upload on the website", "Up to 25 recipients in one checkout; bulk through Enterprise", ""],
      ] },
      { id: "trust", h: "Review", rows: [REVIEW_ROW("You see a preview and it prints 30 minutes after checkout; we found no step where a person checks each card")] },
    ],
    rivalFits: [
      "Cards to family and friends in other countries, with postage included.",
      "Folded greeting cards in an envelope, with stickers, frames and stamps.",
      "You send cards often and want an address book and scheduled cards in the app.",
    ],
    usFits: [
      `**An AI agent is doing the work**: no account, app or membership. ${CONNECT}.`,
      "**Our postcard costs less** than Touchnote's list price, and Express usually takes 2–3 days.",
      "Letters, PDFs and [certified mail](/what-is-certified-mail) from the same place, **checked by a person** before printing.",
    ],
    faqs: [
      [`Is ${BRAND} built on Touchnote?`, `No. ${BRAND}'s printing and mailing partner is PostGrid. We don't use Touchnote.`],
      ["Is Touchnote cheaper?", `Not for one US postcard at list price. Touchnote lists its postcard at $4.99 with postage to any country included ([Send to many](https://www.touchnote.com/us/personalized-cards/p/multi-send/), [birthday cards](https://www.touchnote.com/us/personalized-cards/birthday/), checked November 13, 2026), and our 4×6 postcard is ${usd(PRODUCTS.postcard_4x6.cents)} with US postage included. A [Touchnote membership](https://touchnote-support.freshdesk.com/support/solutions/articles/103000353205-how-much-is-a-touchnote-membership-) lowers its price per postcard, though at its published rates still not below ours. Its credit packs and business prices aren't published, so people who send a lot may pay less.`],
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
    pricesChecked: "November 21, 2026",
    published: "2026-11-21",
    modified: "2026-12-13",
    card: { date: "2026-11-21", label: "Sendpaper vs. MyPostcard", blurb: "When MyPostcard's worldwide cards and app extras fit better, and when an agent-first service does." },
    answer: [
      "Sending photo cards to family and friends abroad as well as at home, or want greeting cards, extra-large cards or audio cards from an app on your phone? **Use MyPostcard.**",
      `Want your AI agent to send a postcard or a letter to a US address, with no account and a person checking it before it prints? **Use ${BRAND}.**`,
    ],
    bestFor: ["Photo, greeting and extra-large cards to anyone, anywhere", "A postcard or letter to a US address, from you or your AI agent"],
    about: "MyPostcard is a photo card app from Berlin (MyPostcard.com GmbH) for postcards and greeting cards sent anywhere in the world, with postage included. Cards for US addresses are printed in the US.",
    prices: [
      { item: "Standard postcard", them: "From $3.49 (A6, about 4.1×5.8 in), postage to anywhere included", themCents: 349, us: "postcard_4x6", calc: true },
      { item: "Biggest postcard", them: "XXL $8.49 (A4, in an envelope)", themCents: 849, us: "postcard_6x11", calc: true },
    ],
    priceNote: "Sizes differ a little: MyPostcard's standard card is A6, ours is 4×6; its XXL card is A4 in an envelope, ours is 6×11.",
    groups: [
      { id: "send", h: "What you can send", rows: [
        ["Cards", "Postcards (A6, Premium, in an envelope, XL, XXL), greeting cards and audio cards; up to nine photos", "Postcards in 4×6, 6×9 and 6×11: text, photo, caption or a 2–4 photo collage", "them"],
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
        ["Many recipients", "Pick several saved contacts; imports your phone's contacts", "Up to 25 recipients in one checkout; bulk through Enterprise", ""],
      ] },
      { id: "trust", h: "Review", rows: [REVIEW_ROW("You check a preview; its quality check comes after printing. We found no step where a person checks each card first")] },
    ],
    rivalFits: [
      "Cards to family and friends abroad, postage included.",
      "Greeting cards, cards in an envelope, XL, XXL and audio cards, with lots of ready-made designs.",
      "Birthday reminders, phone-contact import and cards scheduled ahead in the app.",
    ],
    usFits: [
      `**An AI agent is doing the work**: no account, app or prepaid credit. ${CONNECT}.`,
      "**Our postcards cost less** than MyPostcard's at list price, and Express usually takes 2–3 days.",
      "Letters, PDFs and [certified mail](/what-is-certified-mail), **checked by a person** before printing.",
    ],
    faqs: [
      [`Is ${BRAND} built on MyPostcard?`, `No. ${BRAND}'s printing and mailing partner is PostGrid. We don't use MyPostcard.`],
      ["Is MyPostcard cheaper?", `Not for one standard postcard to a US address at list price. MyPostcard's [FAQ](https://www.mypostcard.com/en/faq) lists its postcard from $3.49 with printing, taxes and postage to anywhere included (checked November 21, 2026); its [standard size](https://support.mypostcard.com/en/support/solutions/articles/75000054660-what-are-the-dimensions-of-the-products-) is A6, about 4.1×5.8 in. Our 4×6 postcard is ${usd(PRODUCTS.postcard_4x6.cents)} with US postage included. One of its pages lists [ready-made designs from $2.99](https://www.mypostcard.com/en/send-postcards-online), still more than ours. Its envelope and extra-large cards cost more, and we sell nothing quite like them.`],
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
.verdict p { font-size: 1.08rem; margin: 0 0 8px; }
.verdict .best { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr)); gap: 10px; margin-top: 14px; }
.verdict .best div { background: var(--card); border: 1px solid var(--rule); border-radius: 10px; padding: 10px 14px; font-size: .95rem; }
.verdict .best b { display: block; font: 600 .8rem var(--f-ui); color: var(--soft); margin-bottom: 2px; }
.prose .about { color: var(--soft); }
.jump { display: flex; flex-wrap: wrap; gap: 6px 8px; margin: 4px 0 6px; }
.jump a { font-size: .88rem; padding: 4px 10px; border: 1px solid var(--rule); border-radius: 999px; text-decoration: none; color: var(--ink); }
.jump a:hover { border-color: var(--green); }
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
const CALC_JS = `(()=>{for(const el of document.querySelectorAll(".calc[data-items]")){const items=JSON.parse(el.dataset.items),s=el.querySelector("select"),q=el.querySelector("input"),o=el.querySelectorAll(".out b"),f=c=>"$"+(c/100).toFixed(2);const go=()=>{const it=items[+s.value]||items[0],n=Math.min(500,Math.max(1,Math.round(+q.value||1)));const t=it.them*n,u=it.us*n;o[0].textContent=f(t);o[1].textContent=f(u);o[2].textContent=f(Math.max(0,t-u))+(t>u?" ("+Math.round((t-u)/t*100)+"%)":"");};s.addEventListener("change",go);q.addEventListener("input",go);el.hidden=false;go();}})();`;

function priceTable(c: Compare) {
  const cell = (side: "them" | "us", text: string, win: Win) =>
    `<td class="${side === "us" ? "us" : ""}${win === side ? " win" : ""}">${win === side ? `<span class="ck" aria-hidden="true">✓</span><span class="sr-only">Better: </span>` : ""}${esc(text)}</td>`;
  return c.prices.map((p) => {
    const w = priceWin(p), ours = usCents(p);
    const usText = ours !== undefined ? `${usd(ours)}${typeof p.us === "string" ? ` (${PRODUCTS[p.us].name})` : ""}` : (p.us as { text: string }).text;
    return `<tr><th scope="row">${esc(p.item)}</th>${cell("them", p.them, w)}${cell("us", usText, w)}</tr>`;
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
  const groups = [{ id: "price", h: "Price" }, ...c.groups];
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
            ${c.answer.map((p) => `<p>${rich(p)}</p>`).join("")}
            <div class="best"><div><b>${esc(c.rival)} is best for</b>${esc(c.bestFor[0])}</div><div><b>${esc(BRAND)} is best for</b>${esc(c.bestFor[1])}</div></div>
          </section>
          <h2 id="about">About ${esc(c.rival)}</h2>
          <p class="about">${rich(c.about)} We're not affiliated with ${esc(c.rival)}; our printing partner is PostGrid.</p>
          <h2 id="side">Side by side</h2>
          <nav class="jump" aria-label="Categories">${groups.map((g) => `<a href="#${g.id}">${esc(g.h)}</a>`).join("")}</nav>
          <h3 id="price">Price</h3>
          ${table(c, priceTable(c))}
          <p class="note">Prices from ${esc(c.rival)}'s website, checked ${esc(c.pricesChecked)}. ${BRAND} prices include printing, the envelope and USPS postage.${c.priceNote ? ` ${esc(c.priceNote)}` : ""}</p>
          ${calc.length ? `<div class="calc" hidden data-items="${esc(JSON.stringify(calc))}"><b>Price calculator</b>
            <div class="row"><label>What you're sending<select>${calc.map((x, i) => `<option value="${i}">${esc(x.label)}</option>`).join("")}</select></label>
            <label>How many<input type="number" inputmode="numeric" min="1" max="500" value="10"></label></div>
            <div class="out" aria-live="polite"><div><span>${esc(c.rival)}</span><b></b></div><div><span>${esc(BRAND)}</span><b></b></div><div class="save"><span>You save with ${esc(BRAND)}</span><b></b></div></div>
            <p class="note" style="margin:0">List prices for single pieces, from the table above. Discounts, credits and memberships aren't included unless listed.</p></div>
            <script>${CALC_JS}</script>` : ""}
          ${c.groups.map((g) => `<h3 id="${g.id}">${esc(g.h)}</h3>${table(c, rowsHtml(g.rows))}`).join("")}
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

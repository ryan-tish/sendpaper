// Topic articles (content-ops playbook topic-articles.md, 2026-10-08): explainers built from headed sections of short
// paragraphs, with an optional table per section. Unlike src/guides.ts (step-by-step "send it" pages), an article
// answers a question first and sends readers to the right sending option second. Paragraphs use rich() markup:
// **bold** for the one key distinction, [text](/path) for our pages, [text](https://…) for a source next to a claim.
// Claim ledger: the private ryan-tish/sendpaper-content repo, sources/<slug>.md. Never state a fact that isn't in it.
import { BASE_URL, BRAND, EXPRESS_CENTS, LIMITS, PRODUCTS, RETURN_SERVICE_CENTS, returnServiceOn } from "./config.ts";
import { ARTICLE_CSS, INDEX_CSS, type CardArt, type CardCat, type IndexCard } from "./guides.ts";
import { docsUrl, page, type FooterGroup } from "./layout.ts";
import { competitorLinks, esc, plain, rich, sourceItem } from "./render.ts";
import { CERTIFIED_LETTER_SVG, ENVELOPE_SVG, LETTER_WEIGHT_SVG, PS3800_SVG, PS3817_SVG, SUNDAY_RULE_SVG, US_ADDRESS_SVG, letterOz } from "./article-figures.ts";
import { svgSize } from "./figure-images.ts";
import { GYM_METHOD_MAP_SVG, GYM_WINDOW_MAP_SVG, gymCount } from "./gym-figures.ts";
import { GYM_SOURCES, GYM_STATE_ROWS } from "./gym-laws.ts";

const usd = (c: number) => `$${(c / 100).toFixed(2)}`;
const LETTER = usd(PRODUCTS.letter.cents), CERT = usd(PRODUCTS.letter_certified.cents), RR = usd(PRODUCTS.letter_certified_rr.cents);
const POSTCARD = usd(PRODUCTS.postcard_4x6.cents), EXPRESS = usd(EXPRESS_CENTS);

// template: a plain-text letter shown as a preformatted block under the paragraphs (escaped, no markup).
// figure: an inline SVG drawing (src/article-figures.ts) shown after the paragraphs; `alt` also becomes a line of
// text in the page's markdown, since the converter drops SVGs. endFigure: the same, at the end of the section.
// numbered: render `after` as a numbered list whose numbers match a figure's callouts (2026-11-24).
// file: the drawing is served as /figures/<file>.png (figure-images.ts), so name it for what it shows.
type Figure = { svg: string; file: string; alt: string; caption: string };
type Section = { id: string; h: string; ps: string[]; template?: string; table?: { head: string[]; rows: string[][] }; after?: string[]; numbered?: boolean; figure?: Figure; endFigure?: Figure };
type Article = {
  slug: string; // served at /<slug>, like the guides
  kicker: string;
  title: string; // visible h1
  navLabel: string; // short sentence-case link text for the site footer and the homepage Guides row
  footer: FooterGroup; // which footer column lists it (layout.ts FOOTER_GROUPS); required, so a new article always lands in one
  metaTitle: string; // <title> / og:title, aim for 50–65 chars
  description: string; // meta description, aim for 140–160 chars
  lede: string; // one-line deck
  checked: string; // facts last checked, shown in the byline
  published: string; // ISO
  modified: string; // ISO, bump only on substantive change
  answer: string[]; // short answer, 2–3 self-contained sentences
  sections: Section[];
  cta: { title: string; primary: [string, string]; secondary?: [string, string] }; // one bold line + buttons in a grey box (Ryan, 2026-11-24: no subtext)
  faqs: [string, string][];
  sources: [string, string][];
  sourceNote?: string; // replaces the default USPS line under the sources
  card: { cat: CardCat; date: string; art: Exclude<CardArt, "compare">; label: string; blurb: string; caption?: string };
};

// One cell of the sheets-per-stamp table: the letter's weight and the postage it needs. "Weigh it" when our estimate is
// within 0.05 oz of the next ounce, since the envelope weight is an estimate.
function stampCell(sheets: number, lb: 20 | 24 | 32) {
  const w = letterOz(sheets, lb), oz = Math.max(1, Math.ceil(w - 1e-9));
  const close = oz - w < 0.05;
  return `${w.toFixed(2)} oz: ${close ? `at the ${oz}-ounce limit, weigh it` : oz === 1 ? "one stamp" : `postage for ${oz} ounces`}`;
}

export const ARTICLES: Article[] = [
  {
    slug: "what-is-certified-mail",
    navLabel: "What is certified mail?",
    footer: "certified",
    kicker: "Certified mail",
    title: "What is certified mail? Proof your letter was delivered",
    metaTitle: "What Is Certified Mail? Proof Your Letter Was Delivered",
    description: "Certified mail gives you USPS's record that your letter was delivered, plus proof you sent it. When to use it, with examples, and when to add a return receipt.",
    lede: "The one thing it's for: knowing your letter got there.",
    checked: "November 24, 2026",
    published: "2026-10-08",
    modified: "2026-12-25",
    card: { cat: "proof", date: "2026-11-24", art: "certified", label: "Certified Mail", blurb: "Proof your letter was delivered: what it shows, when to use it, and when to add a return receipt." },
    answer: [
      "**Certified Mail is how you know whether your letter was delivered.** It's a USPS add-on that gives you a tracking record of when the letter was delivered, or when delivery was attempted, plus proof that you mailed it. Add a **return receipt** to get the signature of whoever accepted it.",
      "Use it for letters you may later need to show arrived: notices, disputes, demands and replies to agencies. For everyday letters, regular First-Class Mail is enough.",
    ],
    sections: [
      {
        id: "what",
        h: "What certified mail is",
        ps: [
          "Certified Mail is an extra service you add to a First-Class Mail or Priority Mail letter. USPS gives the sender [a mailing receipt and a delivery record](https://pe.usps.com/text/dmm300/503.htm): the letter gets a tracking number, printed on the [green Certified Mail label](/certified-mail-labels), and USPS records the date and time it was delivered or that delivery was attempted.",
          "Delivery normally requires a signature from the recipient or someone accepting it for them. USPS keeps that signature with its delivery record; a return receipt is the way to have it sent to you. Ready to send one? Here's [how to send certified mail, step by step](/how-to-send-certified-mail).",
        ],
      },
      {
        id: "proves",
        h: "What it proves, and what it doesn't",
        ps: [
          "Certified Mail's main job is **confirming delivery:** it shows that you sent something, when USPS accepted it, and when it was delivered or delivery was attempted. That's why rules, contracts and agencies often ask for it.",
          "It doesn't prove what was inside the envelope, so keep a copy of exactly what you sent. It doesn't guarantee the named person read it: anyone at the address can usually sign. An attempted delivery isn't a completed one. Certified Mail adds no insurance, and it's a domestic service only (US addresses, including territories and APO/FPO).",
        ],
      },
      {
        id: "vs-regular",
        h: "Certified mail vs. regular mail, with examples",
        ps: ["The difference is the paper trail. Regular First-Class Mail is cheaper and needs no signature, but it gives you no record that it was sent or delivered."],
        table: {
          head: ["", "Regular First-Class", "Certified", "Certified + return receipt"],
          rows: [
            ["Record of USPS acceptance", "No", "Yes", "Yes"],
            ["Tracking number", "No", "Yes", "Yes"],
            ["Delivery or attempt date and time", "No", "Yes", "Yes"],
            ["A return receipt showing who signed", "No", "No (USPS keeps the signature)", "Yes"],
            ["Common uses", "Personal letters, thank-you notes, routine updates", "Payment demands, records requests, complaints, signed documents to an office", "Landlord notices, security deposit and debt validation letters, cancellations, replies to the IRS"],
            [`Price with ${BRAND}`, LETTER, CERT, RR],
          ],
        },
        after: [
          "These are common choices, not rules: if a lease, contract or notice says how to send it, do that. Browse [ready-made certified letters by situation](/use-cases), from tax replies to landlord notices.",
          "**From our research:** we checked gym-contract law in all 50 states and DC. In 13 states and DC, the law only guarantees certified or registered mail, or delivering it in person, as a way to cancel during the cooling-off window ([see the state-by-state table](/gym-cancellation-laws-by-state)).",
        ],
      },
      {
        id: "receipt",
        h: "Do you need a return receipt?",
        ps: [
          "A [return receipt](https://www.usps.com/ship/insurance-extra-services.htm) sends you the signature of whoever accepted the letter, as a green card in the mail or electronically. Add one when you may need to show who received it, or when a lease, contract or notice says \"return receipt requested\". **You can't add one to a regular stamped letter:** USPS sells it only together with another service, and for an everyday letter that's Certified Mail ([DMM 503, Exhibit 1.4.1](https://pe.usps.com/text/dmm300/503.htm)). More on [choosing, with examples](/certified-mail-vs-return-receipt).",
        ],
      },
    ],
    cta: {
      title: "Send a certified letter without the post office",
      primary: ["Send a certified letter", "/send?product=letter_certified"],
      secondary: ["Ask your AI agent to send it", docsUrl("/quickstart")],
    },
    faqs: [
      ["Does certified mail need a signature?", "Normally, yes: the recipient or someone accepting it for them signs, and USPS keeps the signature with its delivery record. To have a copy sent to you, add a return receipt."],
      ["What happens if no one is home?", "USPS records a delivery attempt and leaves a notice. The recipient can pick it up at the post office or request redelivery; if it isn't claimed within 15 days, it's returned to the sender. Tracking shows the attempt, which isn't the same as delivery."],
      ["Is certified mail the same as registered mail?", "No. Registered Mail is a separate, more secure and more expensive USPS service for valuables, with insurance up to $50,000 included based on declared value. Certified Mail is for proof of mailing and delivery, not for protecting what's inside. See [registered vs. certified mail, side by side](/registered-vs-certified-mail)."],
      [`Can I send certified mail online with ${BRAND}?`, `Yes. Type a letter or [upload a PDF](/send/letter?source=pdf), choose Certified, and we print it and mail it by USPS Certified Mail, or have an AI agent like Claude send it for you. More on [sending certified mail online](/certified-mail-online).`],
    ],
    sources: [
      ["USPS Domestic Mail Manual 503: Certified Mail, Return Receipt and extra-service eligibility (Exhibit 1.4.1)", "https://pe.usps.com/text/dmm300/503.htm"],
      ["USPS: insurance and extra services (Certified Mail, Return Receipt, Registered Mail)", "https://www.usps.com/ship/insurance-extra-services.htm"],
      ["USPS Domestic Mail Manual 508: recipient signatures and unclaimed mail", "https://pe.usps.com/text/dmm300/508.htm"],
      ["USPS: adding extra services", "https://pe.usps.com/text/dmm100/extra-services.htm"],
    ],
  },
  {
    slug: "how-to-send-certified-mail",
    navLabel: "How to send certified mail",
    footer: "certified",
    kicker: "Certified mail",
    title: "How to send certified mail, step by step",
    metaTitle: "How to Send Certified Mail: At the Post Office or Online",
    description: "How to send USPS Certified Mail step by step: fill out PS Form 3800, add a return receipt, pay at the counter or send it online, then track delivery.",
    lede: "Seven steps at the post office, or skip the trip and send it online.",
    checked: "November 28, 2026",
    published: "2026-11-28",
    modified: "2026-12-06",
    card: { cat: "proof", date: "2026-11-28", art: "steps", label: "Send Certified", blurb: "Step by step at the post office or online: the forms, the return receipt, and what happens after you mail it." },
    answer: [
      "**To send certified mail, stick the green sticker from USPS's Certified Mail form (PS Form 3800) on your envelope, pay the fee plus postage at a post office counter, and keep the form's receipt.** The number on the receipt lets you track the letter until it's delivered or delivery is attempted.",
      `Add a return receipt if you want the signature of whoever accepts it. No time for the post office? Print a label at home with an online postage service, or have a service like ${BRAND} print and mail the letter for you.`,
    ],
    sections: [
      {
        id: "need",
        h: "What you'll need",
        ps: [
          "Three things: what you bring, what you pick up at the post office, and what you pay. New to certified mail? Start with [what it is and what it proves](/what-is-certified-mail).",
        ],
        after: [
          "**What you bring:** the letter in its envelope, plus a copy for your records, since Certified Mail doesn't prove what was inside. You also need the recipient's full address: any US address works, including PO boxes, US territories and APO/FPO/DPO, but not addresses abroad ([USPS](https://faq.usps.com/s/article/Certified-Mail-The-Basics)).",
          "**What you pick up at the post office:** PS Form 3800, the green Certified Mail form ([what each part is for](/certified-mail-labels#what)). Add PS Form 3811, the green card, only if you want a return receipt mailed back to you ([do you need one?](/certified-mail-vs-return-receipt)). Both are free from the USPS Postal Store ([PS 3800](https://www.usps.com/store/product/certified-mail-receipt-forms-P_FORM_3800), [PS 3811](https://store.usps.com/store/product/domestic-return-receipt-forms-P_FORM_3811)).",
          "**What you pay:** postage plus the Certified Mail fee, and the return receipt fee if you add one. Pay at the counter, or with stamps if you mail it yourself ([DMM 503, 1.3](https://pe.usps.com/text/dmm300/503.htm)). Current fees are on USPS's [price list](https://pe.usps.com/text/dmm300/Notice123.htm); here's [what certified mail costs, fee by fee](/certified-mail-cost).",
        ],
      },
      {
        id: "ways",
        h: "Three ways to send certified mail",
        ps: ["The post office is the classic route. The other two skip the trip."],
        table: {
          head: ["", "At the post office", "Print a label at home", "Print-and-mail online"],
          rows: [
            ["How it works", "Fill out PS Form 3800, stick it on and pay at the counter", "Buy Certified Mail from an online postage service, print the label and mail the letter", "Type or upload the letter; the service prints it and mails it by Certified Mail"],
            ["You need", "The letter, an envelope and the forms", "A printer, an account and envelopes", `The letter as text or a PDF; no account with ${BRAND}`],
            ["Return receipt", "Green card or electronic", "Depends on the service", "Depends on the service"],
            ["What you keep", "A receipt postmarked by the clerk", "The service's online record and USPS tracking", "USPS tracking and the service's order record"],
            ["Best for", "A deadline, or when a post office is on your way", "Regular senders with a printer", "No printer, no trip, or sending from an AI agent"],
          ],
        },
      },
      {
        id: "post-office",
        h: "How to send certified mail at the post office",
        ps: ["Seven steps. The numbers on the drawing below match them."],
        numbered: true,
        after: [
          "**Address the envelope.** Your return address at the top left, the recipient's full address in the middle.",
          "**Fill out PS Form 3800.** Write the recipient's name and full address in \"Sent To\" ([DMM 503, 3.2.1](https://pe.usps.com/text/dmm300/503.htm)), and tick the boxes for any extra services you want, like a return receipt.",
          "**Want a return receipt?** For the green card, fill in the sender's side of PS Form 3811, attach it to the envelope, and write \"Return Receipt Requested\" on the front. For an electronic one, just ask at the counter ([DMM 503, 6.1–6.2](https://pe.usps.com/text/dmm300/503.htm)). Here's [how to fill out the green card, item by item](/certified-mail-vs-return-receipt#green-card).",
          "**Stick on the Certified Mail sticker** at the top of the envelope, to the right of your return address and above the recipient's address ([DMM 503, 3.2.1](https://pe.usps.com/text/dmm300/503.htm)).",
          "**Hand it to the clerk with the receipt still attached, and pay** the postage plus the Certified Mail fee, and the return receipt fee if you added one. Ask the clerk to postmark your receipt with the date ([DMM 503, 3.2.1](https://pe.usps.com/text/dmm300/503.htm)).",
          "**Keep the receipt** with a copy of the letter. The postmarked date is your proof of when you mailed it.",
          "**Track it** with the number on your receipt at [USPS Tracking](https://tools.usps.com/go/TrackConfirmAction_input), or by phone ([USPS](https://faq.usps.com/s/article/Certified-Mail-The-Basics)).",
        ],
        endFigure: {
          svg: CERTIFIED_LETTER_SVG,
          file: "certified-letter-with-return-receipt-front-and-back",
          alt: "Drawing of the front and back of a certified letter with a return receipt. Front: the return address at top left, the green CERTIFIED MAIL sticker at the top to its right, the words RETURN RECEIPT REQUESTED just below the sticker, postage at top right, and the recipient's address in the middle. Back: a green return receipt card, PS Form 3811, attached to the envelope.",
          caption: "Our drawing of a certified letter with a return receipt. The numbers match the steps: 1 the recipient's address, 3 the return receipt (the words on the front, the green card on the back), 4 the Certified Mail sticker, 5 postage.",
        },
      },
      {
        id: "online",
        h: "How to send certified mail without going to the post office",
        ps: [
          "Print a label at home through an online postage service, or have a print-and-mail service print and mail the letter for you. Our guide to [sending certified mail online](/certified-mail-online) covers both and what to check before you pick a service.",
          "Either way, your proof is the service's record and USPS tracking, not a receipt postmarked by a clerk ([DMM 503, 1.10](https://pe.usps.com/text/dmm300/503.htm)). A letter ordered online is reviewed and printed before it's mailed, so the day you order isn't the day it's mailed. **If a deadline is tight, use the counter** and keep the postmarked receipt. A manual postmark is free there too, but it goes on the envelope, not on anything you keep ([Taxpayer Advocate Service](https://www.taxpayeradvocate.irs.gov/news/nta-blog/new-u-s-postal-service-rules-could-affect-whether-your-tax-filing-is-considered-on-time/2026/04/)).",
        ],
      },
      {
        id: "after",
        h: "What happens after you mail it",
        ps: ["From the counter to the recipient's door, and what you'll see at each stage:"],
        table: {
          head: ["", "What happens", "What you'll see"],
          rows: [
            ["At the counter", "The clerk postmarks your receipt", "A receipt with the date and the Certified Mail number"],
            ["On the way", "It travels at the speed of its mail class: usually 1–5 business days for First-Class Mail, 2–3 for Priority Mail", "Tracking updates at usps.com"],
            ["At the door", "Someone at the address signs for it", "Tracking shows the delivery date and time. A return receipt, if you bought one, gets you the signature"],
            ["No one home", "The carrier leaves a notice (PS Form 3849); the recipient picks it up or schedules a redelivery and signs", "Tracking shows a delivery attempt"],
            ["After 15 days", "If no one claims it, it's sent back to you on the 16th day", "The letter comes back to your return address"],
          ],
        },
        after: [
          "The notice, redelivery and 15-day rules are USPS's ([Certified Mail basics](https://faq.usps.com/s/article/Certified-Mail-The-Basics), [mail requiring a signature](https://faq.usps.com/s/article/USPS-Mail-Requiring-a-Signature-Accountable-Mail)). USPS keeps tracking history for items that need a signature for 2 years ([USPS](https://faq.usps.com/s/article/Mailing-Your-Tax-Return)). Keep your receipt and your copy of the letter. If you need the signature later and didn't buy a return receipt, USPS can email a proof of delivery letter, with the signature when one is available ([DMM 503, 1.8](https://pe.usps.com/text/dmm300/503.htm)).",
          "Not sure what to write? Browse [ready-made certified letters by situation](/use-cases).",
        ],
      },
    ],
    cta: {
      title: "Send certified mail without the post office",
      primary: ["Send a certified letter", "/send/certified"],
      secondary: ["Ask your AI agent to send it", docsUrl("/quickstart")],
    },
    faqs: [
      ["Can I drop certified mail in a mailbox?", "Yes, if the postage and fees are already on it in stamps. Stick on the sticker, tear off the receipt, write the date on it, and put the letter in (not on) a mailbox, or give it to your carrier ([DMM 503, 1.5.1 and 3.2.1](https://pe.usps.com/text/dmm300/503.htm)). You won't get a postmarked receipt, and USPS may not postmark the letter until it reaches a processing plant, which can be days after you drop it off ([Taxpayer Advocate Service](https://www.taxpayeradvocate.irs.gov/news/nta-blog/new-u-s-postal-service-rules-could-affect-whether-your-tax-filing-is-considered-on-time/2026/04/)). For a deadline, use the counter."],
      ["Can I send certified mail to a PO box?", "Yes. The box holder signs for it at the counter. Here's [what happens when certified mail goes to a PO box](/certified-mail-to-po-box), and who can sign for it."],
      ["Is a certificate of mailing the same as certified mail?", "No. A certificate of mailing (PS Form 3817) is a receipt the clerk postmarks to show the day you mailed a letter. It has no tracking and no delivery record. Certified Mail has both. Here's [what a certificate of mailing proves](/certificate-of-mailing)."],
      ["How do I send certified mail to the IRS?", "The same way as any certified letter, to the address in your notice or your form's instructions. The IRS treats a mailed return as on time if it's properly addressed, has enough postage and is postmarked by the due date ([IRS](https://www.irs.gov/taxtopics/tc301)). Near a deadline, the Taxpayer Advocate Service suggests getting Certified Mail at a post office counter, because it gives you proof of the mailing ([Taxpayer Advocate Service](https://www.taxpayeradvocate.irs.gov/news/nta-blog/new-u-s-postal-service-rules-could-affect-whether-your-tax-filing-is-considered-on-time/2026/04/))."],
      ["Does certified mail arrive faster?", "No. It travels at the speed of the mail class you choose ([USPS](https://faq.usps.com/s/article/Certified-Mail-The-Basics)): First-Class Mail usually takes 1–5 business days and Priority Mail 2–3 ([USPS](https://faq.usps.com/s/article/Mailing-Your-Tax-Return)). Certified Mail adds proof, not speed."],
      ["Can I send a large envelope by certified mail?", "Yes. Certified Mail works with First-Class Mail and Priority Mail, including large envelopes. The sticker goes in the same place, and a green card goes on the front of a large envelope, as long as it doesn't cover the address ([DMM 503, 3.2.1](https://pe.usps.com/text/dmm300/503.htm)). Postage costs more than for a standard letter."],
    ],
    sources: [
      ["USPS FAQ: Certified Mail, the basics", "https://faq.usps.com/s/article/Certified-Mail-The-Basics"],
      ["USPS FAQ: Mailing your tax return (postmarks, delivery times, proof of mailing)", "https://faq.usps.com/s/article/Mailing-Your-Tax-Return"],
      ["USPS FAQ: Mail requiring a signature (accountable mail, PS Form 3849)", "https://faq.usps.com/s/article/USPS-Mail-Requiring-a-Signature-Accountable-Mail"],
      ["USPS FAQ: PO Box, the basics (items that must be signed for)", "https://faq.usps.com/s/article/PO-Box-The-Basics"],
      ["USPS Postal Store: Domestic Return Receipt (PS Form 3811, July 2020)", "https://store.usps.com/store/product/domestic-return-receipt-forms-P_FORM_3811"],
      ["USPS Domestic Mail Manual 503: fees (1.3), where to mail (1.5.1), delivery records (1.8), Certified Mail (3.2.1), Return Receipt (6.1)", "https://pe.usps.com/text/dmm300/503.htm"],
      ["USPS Tracking", "https://tools.usps.com/go/TrackConfirmAction_input"],
      ["IRS Topic 301: when, how and where to file", "https://www.irs.gov/taxtopics/tc301"],
      ["Taxpayer Advocate Service: new USPS postmark rules (April 2026)", "https://www.taxpayeradvocate.irs.gov/news/nta-blog/new-u-s-postal-service-rules-could-affect-whether-your-tax-filing-is-considered-on-time/2026/04/"],
      ["USPS Notice 123: price list", "https://pe.usps.com/text/dmm300/Notice123.htm"],
    ],
    sourceNote: "USPS rules checked November 28, 2026. The envelope drawing is our own illustration. Fees change; check USPS's price list before you mail.",
  },
  {
    slug: "certified-mail-vs-return-receipt",
    navLabel: "Certified mail return receipt",
    footer: "certified",
    kicker: "Certified mail",
    title: "Certified mail return receipt: how it works and how to send one",
    metaTitle: "Certified Mail Return Receipt: How It Works, How to Send",
    description: "A return receipt adds the signature to Certified Mail. How to send one, fill out the green card (PS Form 3811), and what to do if it doesn't come back.",
    lede: "Certified Mail tracks delivery. A return receipt sends you the signature. Here's how to get one.",
    checked: "December 14, 2026",
    published: "2026-10-08",
    modified: "2026-12-25",
    card: { cat: "proof", date: "2026-12-14", art: "receipt", label: "Return Receipt", blurb: "How to send one, fill out the green card, and what to do if it never comes back." },
    answer: [
      "Certified Mail and a return receipt aren't alternatives: **a return receipt is an add-on** to a service like Certified Mail, not a separate way to send. Certified Mail gives you a tracking number and a USPS record of delivery.",
      "Adding a return receipt sends you **a record of who signed for it:** their signature, the delivery date and the address where it was actually delivered. You can't get one on a regular stamped letter, which is one of the reasons to send it certified.",
    ],
    sections: [
      {
        id: "side",
        h: "What each one gives you",
        ps: [
          "[Certified Mail](/what-is-certified-mail) is the service; the return receipt is added to it.",
        ],
        table: {
          head: ["", "Certified Mail", "Certified + return receipt"],
          rows: [
            ["Tracking number", "Yes", "Yes"],
            ["Delivery or attempt date", "Yes", "Yes"],
            ["Signature taken at delivery", "Yes, kept by USPS", "Yes"],
            ["A return receipt showing who signed", "No", "Yes"],
            ["Address where it was actually delivered", "No", "Yes"],
            [`Price with ${BRAND}`, CERT, RR],
          ],
        },
        after: [
          "In short: Certified Mail tells you when it arrived. A return receipt tells you **who** took it.",
        ],
      },
      {
        id: "needs-certified",
        h: "Want a return receipt on a letter? Send it certified",
        ps: [
          "**This is the part people miss: you can't add a return receipt to a regular stamped letter.** USPS sells it only together with another service ([DMM 503, Exhibit 1.4.1](https://pe.usps.com/text/dmm300/503.htm)), and for an everyday letter that service is Certified Mail. Others, such as Registered Mail, COD or insurance over $500, or sending by Priority Mail Express, can carry one too, but they cost more and are built for valuables or speed.",
          "So if you might want the signature, send the letter certified with a return receipt from the start: USPS sells a return receipt only at the time of mailing ([DMM 503, 6.1.1](https://pe.usps.com/text/dmm300/503.htm)).",
        ],
      },
      {
        id: "how",
        h: "How to send certified mail with a return receipt",
        ps: ["At the post office, in five steps. Our guide to [sending certified mail](/how-to-send-certified-mail) covers the rest of the trip."],
        numbered: true,
        after: [
          "**Decide before you mail it.** You can only buy a return receipt when you mail the letter, as a green card by mail or electronically by email ([DMM 503, 3.1.1 and 6.1.1](https://pe.usps.com/text/dmm300/503.htm)).",
          "**Put your full return address on the envelope.** USPS requires one whenever a return receipt is requested ([DMM 503, 6.1.1](https://pe.usps.com/text/dmm300/503.htm)).",
          "**Fill out the Certified Mail form** (PS Form 3800) and stick its label on the envelope. Here's [what each part of the form is for](/certified-mail-labels#what).",
          "**For the green card:** fill it out and attach it (see [the next section](/certified-mail-vs-return-receipt#green-card)), then write \"Return Receipt Requested\" on the front, above the recipient's address and to the right of your return address. **For an electronic one:** there's no card and nothing to write on the envelope ([DMM 503, 6.1.3](https://pe.usps.com/text/dmm300/503.htm)). Just tell the clerk you want it.",
          "**Pay, and keep both receipts:** the sales receipt and the Certified Mail receipt the clerk postmarks. You'll need them if the green card never comes back ([DMM 503, 1.10 and 6.3](https://pe.usps.com/text/dmm300/503.htm)).",
        ],
      },
      {
        id: "green-card",
        h: "How to fill out the green card (PS Form 3811)",
        ps: [
          "The green card is PS Form 3811, the Domestic Return Receipt. USPS gives it out free: post offices have it, and the USPS Postal Store lists it at $0.00. You fill in the sender's side; the person who receives the letter signs the other part at delivery.",
        ],
        numbered: true,
        after: [
          "**Item 1, \"Article Addressed to\":** the recipient's name and address, as on the envelope.",
          "**Item 2, \"Article Number\":** copy the Certified Mail number from your PS Form 3800 label. USPS links the two numbers ([DMM 503, 6.1.1 and 6.2](https://pe.usps.com/text/dmm300/503.htm)).",
          "**Item 3, \"Service Type\":** tick Certified Mail.",
          "**On the back, your own name and address,** so the card comes back to you. It must be the sender's address, or the sender's agent's ([DMM 503, 6.2](https://pe.usps.com/text/dmm300/503.htm)).",
          "**Attach it** to the back of the envelope, or to the front if there's room and it doesn't cover the address (PS Form 3811; [DMM 503, 3.2.1](https://pe.usps.com/text/dmm300/503.htm)).",
        ],
      },
      {
        id: "kinds",
        h: "Green card or electronic",
        ps: [
          "USPS offers [two kinds of return receipt](https://pe.usps.com/text/dmm300/503.htm). The **green card** (PS Form 3811) is attached to the envelope, signed at delivery and mailed back to the address on the card. The **electronic** version arrives by email. Both show who it was delivered to, the delivery date and the delivery address ([DMM 503, 6.1.1](https://pe.usps.com/text/dmm300/503.htm)); on the green card, that's the recipient's own signature.",
          "The electronic version isn't available for mail to APO or FPO addresses, US territories and possessions, or the Freely Associated States ([DMM 503, 6.1.1](https://pe.usps.com/text/dmm300/503.htm)).",
        ],
        table: {
          head: ["", "Green card (PS Form 3811)", "Electronic"],
          rows: [
            ["How you get it", "Mailed back to you", "By email"],
            ["What you do at mailing", "Fill out and attach the card, and write \"Return Receipt Requested\" on the front", "Nothing to attach or write: ask for it at the counter"],
            ["What it shows", "The recipient's signature, the delivery date and the delivery address", "Who it was delivered to, the delivery date and the delivery address"],
          ],
        },
      },
      {
        id: "missing",
        h: "If the green card doesn't come back",
        ps: [
          "**Look it up first.** Enter the Certified Mail number in USPS Tracking on usps.com, or call USPS at 1-800-222-1811. USPS can also email a proof of delivery letter, with the signature when it has one ([DMM 503, 1.8](https://pe.usps.com/text/dmm300/503.htm)).",
          "**Then ask USPS for the record.** Within 90 days of buying the return receipt (the day you mailed it), fill out PS Form 3811-A at any post office and show your receipt proving you paid the return receipt fee ([DMM 503, 6.3](https://pe.usps.com/text/dmm300/503.htm)). That's why the postmarked receipt is worth keeping.",
        ],
      },
      {
        id: "when",
        h: "When to add a return receipt",
        ps: ["A rule of thumb, with the letters people most often send each way:"],
        table: {
          head: ["", "Certified Mail alone", "Certified + return receipt"],
          rows: [
            ["Choose it when", "You need proof you sent it and when it was delivered", "The signature matters: you may need to show who received it, or the lease, contract or rule says \"return receipt requested\""],
            ["What you'll have", "The tracking record: when USPS accepted it and when it was delivered or delivery was attempted. USPS can email a proof of delivery letter with the signature, when one is available", "All of that, plus a return receipt with the signature, delivery date and address"],
            ["Common uses", "Payment demands, public records requests, complaints to a company, signed documents to a government office", "Landlord notices, security deposit and debt validation letters, cancelling a gym membership or contract, replies to the IRS"],
            [`Price with ${BRAND}`, CERT, RR],
          ],
        },
        after: [
          "**From our research:** in 7 states, gym-contract law calls for a return receipt if you cancel by certified or registered mail during the cooling-off days after you sign ([see the state-by-state table](/gym-cancellation-laws-by-state)). Rules like that are why it's worth checking before you send.",
          "USPS's [proof of delivery letter](https://pe.usps.com/text/dmm300/503.htm) isn't the same thing as a return receipt, so if a rule asks for a return receipt, buy one. These are common choices, not rules: if you're not sure what a lease, contract or notice requires, check it or ask a professional. We print and mail letters and don't give legal advice. See [ready-made prompts for each](/use-cases).",
        ],
      },
    ],
    cta: {
      title: "Send a certified letter with a return receipt",
      primary: ["Send with a return receipt", "/send?product=letter_certified_rr"],
      secondary: ["Ask your AI agent to send it", docsUrl("/quickstart")],
    },
    faqs: [
      ["Can I add a return receipt after mailing?", "No. USPS sells a return receipt only at the time of mailing, so decide before you send. With Certified Mail alone, you can still look up the delivery record with the tracking number."],
      ["Is a return receipt the same as restricted delivery?", "No. [Restricted delivery](/certified-mail-restricted-delivery) limits who can sign for the letter. A return receipt tells you who did sign."],
      ["What does \"Return Receipt Requested\" mean on an envelope?", "The sender bought a green card return receipt. Whoever accepts the letter signs the card, and USPS mails it back to the sender as a record of who received it and when ([DMM 503, 6.1.1 and 6.1.3](https://pe.usps.com/text/dmm300/503.htm))."],
      [`I sent my letter with ${BRAND}. How do I get the delivery record?`, `Your order page shows the USPS tracking number once it's assigned, and you can look up delivery with it. For anything more, contact our support with your order number and we'll help you get the delivery record.`],
      ["Does a return receipt prove what was in the envelope?", "No. It records delivery and who signed, not the contents. Keep a copy of exactly what you sent."],
      ["What if no one signs for it?", `USPS leaves a notice, and the recipient can pick it up or request redelivery. If it isn't claimed within 15 days, it goes back to the sender, and there's no signature to report ([USPS](https://faq.usps.com/s/article/Certified-Mail-The-Basics)). See [what certified mail is](/what-is-certified-mail) for more.`],
    ],
    sources: [
      ["USPS Domestic Mail Manual 503: extra-service eligibility (Exhibit 1.4.1), delivery records (1.8), receipts (1.10), Certified Mail (3.0), Return Receipt: description and endorsement (6.1), obtaining service (6.2), Form 3811-A requests (6.3)", "https://pe.usps.com/text/dmm300/503.htm"],
      ["USPS Postal Store: Domestic Return Receipt (PS Form 3811, July 2020)", "https://store.usps.com/store/product/domestic-return-receipt-forms-P_FORM_3811"],
      ["USPS Domestic Mail Manual 508: recipient signatures and unclaimed mail", "https://pe.usps.com/text/dmm300/508.htm"],
      ["USPS: insurance and extra services (Return Receipt, Restricted Delivery)", "https://www.usps.com/ship/insurance-extra-services.htm"],
    ],
  },
  {
    slug: "small-claims-evidence-packet",
    navLabel: "Small claims evidence packet",
    footer: "letters",
    kicker: "Small claims",
    title: "What is an evidence packet for small claims court?",
    metaTitle: "Small Claims Evidence Packet: What to Include and Bring",
    description: "An evidence packet is the organized set of documents you bring to a small claims hearing. See what to include, how to copy it and how to record your demand.",
    lede: "Your case on paper, in order, with a copy for the judge and the other side.",
    checked: "October 17, 2026",
    published: "2026-10-17",
    modified: "2026-10-17",
    card: { cat: "proof", date: "2026-10-17", art: "claims", label: "Small Claims", blurb: "What to put in your evidence packet, and how to keep a record of your demand letter." },
    answer: [
      "An evidence packet is **the organized set of documents you bring to a small claims hearing** to back up what you tell the judge: the agreement, receipts, photos, messages, estimates and any letters you sent. It isn't an official form; it's how you make sure you can hand over the right page when the judge asks.",
      "California's courts, for example, tell you to bring **the original for yourself, a copy for the judge and a copy for the other side.** Rules vary by state and by court, so check your court's small claims self-help page before your hearing.",
    ],
    sections: [
      {
        id: "include",
        h: "What to put in it",
        ps: ["Include anything that shows what was agreed, what went wrong and what it cost you. One California court's self-help center lists [evidence like this](https://www.santacruz.courts.ca.gov/system/files/general/preparing-small-claims-trial.pdf):"],
        after: [
          "**The agreement:** a contract, lease, invoice, quote or the messages where you agreed on the deal.",
          "**Proof of what you paid or lost:** receipts, bank or card statements, canceled checks.",
          "**Estimates:** written repair or replacement estimates if you're claiming those costs.",
          "**Photos:** of the damage or the problem, printed, with when you took them.",
          "**Messages:** printed emails and texts, showing the dates.",
          "**Your demand letter** and your mailing records (more on that below).",
          "**Witness statements:** a witness who can't come may be able to give a signed written statement. In California it must be signed under penalty of perjury; check your court's rules.",
        ],
      },
      {
        id: "organize",
        h: "How to put it together",
        ps: [
          "California's court self-help guide puts it plainly: [organize the papers](https://selfhelp.courts.ca.gov/small-claims/trial?rdeLocaleAttr=en) so you can find something quickly, because you won't have time to dig through a stack at your hearing.",
        ],
        after: [
          "**Start with a one-page timeline:** dates, what happened and the amount you're asking for.",
          "**Number every document** (Exhibit 1, 2, 3…) in the order your timeline mentions them.",
          "**Make two copies of everything, including photos,** one for the judge and one for the other side, and bring your originals. Check your court's instructions in case it asks for more.",
          "**Keep originals clean.** Write notes on your own copy, not on the evidence.",
          "**Remote hearing?** In California you need to get your evidence to the court and send it to the other side before the court date; ask your court's clerk how.",
        ],
      },
      {
        id: "demand",
        h: "Your demand letter",
        ps: [
          "In California, asking the other side to pay is [a step you must take before filing](https://selfhelp.courts.ca.gov/small-claims/ask-for-money), unless there's a restraining order between you or you think asking would be dangerous. You can ask in person, by letter or by email. Other states set their own rules, so check your court's self-help page.",
          "**A letter or email leaves a dated record you can bring to court.** California's guide says to tell them how much they owe and why; many people also give a date to pay by and say they plan to file in small claims court. Keep it factual and calm; the judge may read it.",
        ],
      },
      {
        id: "proof",
        h: "Keeping a record of the letter",
        ps: [
          "If you mail the demand, the packet should show what you sent and what USPS recorded about its delivery. [Certified Mail](/what-is-certified-mail) gives the letter a USPS tracking number that records [when it was delivered or delivery was attempted](https://pe.usps.com/text/dmm300/503.htm). A [return receipt](/certified-mail-vs-return-receipt) adds who signed for it. When you send with Sendpaper, our print partner hands the letter to USPS, so you don't get a USPS mailing receipt; the tracking number is your USPS record.",
          "Certified Mail doesn't prove what was inside the envelope, so keep an exact copy of the letter with the mailing record. Here's what each record shows and where it comes from when you send with Sendpaper:",
        ],
        table: {
          head: ["Record for your packet", "What it shows", `Where you get it with ${BRAND}`],
          rows: [
            ["Copy of the letter", "What you wrote, as you approved it", "The print preview on your order page; save or print it when you order"],
            ["USPS tracking number", "When it was delivered, or when delivery was attempted", `Your order page, once it's assigned (Certified, ${CERT})`],
            ["Return receipt", "Who signed, and where it was delivered", `Certified with return receipt, ${RR}; email support@sendmypaper.com if you need help getting it`],
          ],
        },
        after: [
          "Print the tracking history once it shows a final status (delivered, or attempted and unclaimed), and put the letter copy, tracking and any return receipt together as one exhibit.",
        ],
      },
      {
        id: "limits",
        h: "A demand letter isn't serving your case",
        ps: [
          "Mailing a demand letter is different from **serving the court papers** after you file. Service follows your court's rules. In California, [you can't serve the forms yourself](https://selfhelp.courts.ca.gov/small-claims/start-case/serve): someone 18 or older who isn't part of the case does it, and only the court can serve by certified mail, in courts that offer it. Don't use a letter you mail yourself, through us or anyone else, as service.",
          "We print and mail what you write; we don't give legal advice. If you're unsure what your court requires, ask its small claims advisor or self-help center.",
        ],
      },
    ],
    cta: {
      title: "Send your demand letter by certified mail",
      primary: ["Send a certified letter", "/send?product=letter_certified"],
      secondary: ["Ask your AI agent to send it", docsUrl("/quickstart")],
    },
    faqs: [
      ["Does a demand letter have to go by certified mail?", "Not always. California, for example, lets you ask in person, by letter or by email. Certified Mail is useful because its tracking gives your packet a USPS record of delivery or attempted delivery. Check your court's rules."],
      ["How many copies should I bring?", "California's self-help guide says the original for yourself, a copy for the judge and a copy for the other side. Some county courts, like Santa Cruz, say three copies of everything, including photos. Check your court's instructions."],
      [`Can I use ${BRAND} to serve my small claims papers?`, "No. Serving court papers follows your court's rules; in California you can't serve them yourself, and certified-mail service is done by the court clerk, in courts that offer it. Use your court's service options."],
      [`Does ${BRAND} put the evidence packet together for me?`, "No. We print and mail your letter, and your order page shows the print preview and, for certified letters, the USPS tracking number. You add those to the packet you put together."],
    ],
    sources: [
      ["California Courts self-help: ask for the money before you file", "https://selfhelp.courts.ca.gov/small-claims/ask-for-money"],
      ["California Courts self-help: get ready for your court date", "https://selfhelp.courts.ca.gov/small-claims/trial?rdeLocaleAttr=en"],
      ["California Courts self-help: serve your small claims forms", "https://selfhelp.courts.ca.gov/small-claims/start-case/serve"],
      ["Santa Cruz Superior Court Self Help Center: preparing for a small claims trial (PDF)", "https://www.santacruz.courts.ca.gov/system/files/general/preparing-small-claims-trial.pdf"],
      ["USPS Domestic Mail Manual 503: Certified Mail and Return Receipt", "https://pe.usps.com/text/dmm300/503.htm"],
    ],
    sourceNote: "Court rules differ by state and county, and USPS rules change; check your court and USPS before relying on a detail.",
  },  {
    slug: "send-a-letter-to-the-us-from-abroad",
    navLabel: "Send a letter to the US from abroad",
    footer: "basics",
    kicker: "Mail from abroad",
    title: "How to send a letter to the USA from another country",
    metaTitle: "How to Send a Letter to the USA From Another Country",
    description: "Two ways to send a letter to the USA from abroad: post it yourself or have it printed there. Postage by country, how to write a US address, and returned mail.",
    lede: "Post it from where you are, or have it printed and mailed inside the US. Here's how to choose.",
    checked: "December 26, 2026",
    published: "2026-10-31",
    modified: "2026-12-30",
    card: { cat: "documents", date: "2026-10-31", art: "abroad", label: "From Abroad", blurb: "Two ways to get a letter to a US address when you live somewhere else, and when each one fits." },
    answer: [
      "You can send a letter to a US address from anywhere. **Either post it from your country with international postage, or have it printed and mailed inside the US** by an online service, so it travels as ordinary US mail.",
      `Posting it yourself means your local postal service's international times: Canada Post, for example, estimates [4 to 6 business days to the US](https://www.canadapost-postescanada.ca/cpc/en/support/articles/letter-post/delivery-standards.page). Printed in the US, it goes by USPS First-Class Mail, which takes about [1 to 5 business days](/how-long-does-first-class-mail-take) once it's mailed, after review and printing. With ${BRAND}, **the recipient has to be in the US, but your return address can be in any country.**`,
      "**Think about the return address before you choose.** If a letter posted inside the US can't be delivered and its return address is in another country, [USPS won't send it back](https://pe.usps.com/text/dmm300/602.htm). [More on returned letters](/send-a-letter-to-the-us-from-abroad#returns).",
    ],
    sections: [
      {
        id: "choose",
        h: "Post it yourself or print it in the US?",
        ps: ["Both get a letter to a US address. They differ in what arrives and how long it takes:"],
        table: {
          head: ["", "Post it from your country", "Print and mail inside the US"],
          rows: [
            ["What arrives", "Your own paper, signed in ink if you signed it", "A printed copy of what you typed or uploaded"],
            ["Postage", "International postage from your postal service", "US postage, included in the price"],
            ["Delivery time", "Your postal service's international estimate", "About 1 to 5 business days by USPS First-Class Mail once mailed, plus review and printing time"],
            ["Tracking", "Whatever your postal service offers abroad", returnServiceOn() ? `None with your own return address: we can't send Certified Mail or Express with a return address outside the US. ${BRAND} can be yours for ${usd(RETURN_SERVICE_CENTS)} on a certified letter with a return receipt, and we email you a copy of the receipt` : "None: we can't send Certified Mail or Express with a return address outside the US"],
            ["If it can't be delivered", "Ask your postal service how it handles returned letters", "Goes back only to a US return address"],
          ],
        },
        after: [
          "**Post it yourself** when the recipient needs your original document or an ink signature. A printing service can only send a printed copy, so check whether the recipient accepts one.",
          "**Print it in the US** when you'd rather it travel as US mail, or when you don't have a printer or stamps handy.",
        ],
      },
      {
        id: "postage",
        h: "How much is postage to the USA?",
        ps: ["If you post it yourself, you pay your own country's international rate. These are the prices for one light standard letter:"],
        table: {
          head: ["Posting from", "Letter to the USA", "Delivery estimate"],
          rows: [
            ["Canada", "C$1.75 up to 30 g, before tax", "4 to 6 business days"],
            ["Germany", "€1.45 up to 20 g (2027 price)", "8 to 11 working days"],
            ["France", "€2.45 up to 20 g (2027 price)", "A few days to several weeks outside the EU"],
            ["UK", "Check Royal Mail (link below)", "Check Royal Mail"],
          ],
        },
        after: [
          `**Posting it yourself can cost less.** A letter printed and mailed in the US with ${BRAND} is ${LETTER}, with paper, printing, envelope and US postage included. It saves you finding a printer, an envelope and the right stamp.`,
          "Prices change, often in January, so check before you buy a stamp: [Canada Post](https://www.canadapost-postescanada.ca/cpc/en/personal/sending/letters-mail/postage-rates.page), [Deutsche Post](https://www.deutschepost.de/de/b/briefe-ins-ausland.html), [La Poste](https://www.laposte.fr/tarifs-postaux-etranger) or [Royal Mail](https://www.royalmail.com/sending/international/country-guides/united-states-of-america).",
        ],
      },
      {
        id: "address",
        h: "How to write a US address",
        ps: ["Write it in this order, which may differ from the order at home:"],
        figure: {
          svg: US_ADDRESS_SVG, file: "how-to-address-an-envelope-to-the-usa-from-another-country",
          alt: "Drawing of an envelope to the USA. The sender's address is in the top left corner and the stamp is in the top right. The recipient's address is in the lower middle on four lines: 1, name; 2, street number, street and apartment; 3, city, two-letter state and ZIP Code; 4, USA.",
          caption: "Where each line goes when you post a letter from another country. Illustration with a made-up address.",
        },
        numbered: true,
        after: [
          "**The recipient's full name.**",
          "**Street number first, then the street, then the apartment or unit,** all on one line: 123 MAIN ST APT 4.",
          "**City, state, then ZIP Code.** The state is two letters, such as NY or CA. The [ZIP Code](https://tools.usps.com/zip-code-lookup.htm) is five digits, sometimes with four more after a hyphen.",
          "**The country, USA, on the last line,** if you're posting from another country. Leave it off when the letter is printed and mailed inside the US.",
        ],
      },
      {
        id: "how",
        h: `How to send it with ${BRAND}`,
        ps: [`You don't need a US address, a US phone number or an account, just an email address for your order. On the [letter form](/send/letter):`],
        after: [
          "**Type the letter (up to about 3 pages) or upload a PDF** of up to 6 pages.",
          "**Enter the recipient's US address.** Puerto Rico, US territories and APO/FPO/DPO military addresses count.",
          "**Enter your return address.** Use a US address if you have permission to use one, because an undeliverable letter can only come back to a US address. Otherwise pick your country, and the state and ZIP boxes become an optional region and postcode.",
          `**Pay by card** in US dollars: ${LETTER} for a letter. Black-and-white printing, envelope and US postage are included. We can't send [Certified Mail](/what-is-certified-mail) or Express with a return address outside the US, so letters from abroad go First-Class.`,
          "**A person reviews it, then our print partner prints it and hands it to USPS** inside the US. After you pay, you land on your order page: bookmark it. It shows the status.",
        ],
      },
      {
        id: "paying",
        h: "Paying from outside the US",
        ps: [
          "Checkout charges in **US dollars**. Stripe runs our checkout, which takes major credit and debit cards. If your card is in another currency, Stripe notes that [your bank or card issuer might charge you a foreign exchange fee](https://docs.stripe.com/currencies), and some banks charge for any payment to a business in another country. Your bank, and Stripe's fraud checks, decide whether the payment goes through, and your bank decides what it costs you.",
        ],
      },
      {
        id: "returns",
        h: "If the letter can't be delivered",
        ps: [
          "**A letter posted inside the US only comes back to a US return address.** USPS rules call for a [US return address on mail sent within the US](https://pe.usps.com/text/dmm300/602.htm). If the letter can't be delivered and the return address is in another country, USPS handles it as dead mail instead of returning it.",
          "That means USPS may [open it to look for an address](https://pe.usps.com/text/dmm300/507.htm) it can use. You may never hear what happened to it.",
          "**If getting it back matters,** for example for a legal or time-sensitive letter, use the US address of a friend, relative or office as the return address, with their permission.",
          "Double-check the recipient's address before you pay, including the apartment or unit number and the ZIP code.",
        ],
      },
    ],
    cta: {
      title: "Send a letter to the US from anywhere",
      primary: ["Send a letter", "/send/letter"],
    },
    faqs: [
      ["Do I need a US address to send a letter to the US?", `No. The recipient must have a US address, and the ${BRAND} form accepts a return address in another country. But if the letter can't be delivered, USPS won't return it to an address outside the US. If you can, use the US address of someone you trust, with their permission.`],
      ["Is it cheaper to post it from my own country?", `Often, for a single light letter. Canada Post charges C$1.75 and Deutsche Post €1.45 (2027 price), plus your own paper, printing and envelope. ${BRAND} charges ${LETTER} with all of that included.`],
      ["How long does it take?", "Posted from abroad, it depends on your postal service; Canada Post, for example, estimates 4 to 6 business days to the US. Printed and mailed in the US, First-Class Mail takes about 1 to 5 business days once it's mailed, after the order is reviewed and printed."],
      ["Can I send certified mail to the US from abroad?", returnServiceOn() ? `Not with your own return address: we can't send Certified Mail with a return address outside the US. You can use ${BRAND} as the return address on a certified letter with a return receipt (${usd(RETURN_SERVICE_CENTS)} extra); the receipt comes to us and we email you a copy. Otherwise send it as a regular letter.` : "Not with a return address outside the US: we can't send Certified Mail from one, so send it as a regular letter. If you need proof of delivery, use the US address of someone you trust as the return address, with their permission."],
      [`Can I send mail from the US to another country with ${BRAND}?`, "No. We only deliver to US addresses, including Puerto Rico, US territories and APO/FPO/DPO military addresses."],
      ["Can I pay with a card from outside the US?", "Checkout takes major credit and debit cards, in US dollars. Your bank, and Stripe's fraud checks, decide whether the payment goes through, and your bank may add a foreign exchange or cross-border fee."],
      ["Will the recipient get my original document?", "No. We print and mail what you type or upload, so they get a printed copy. If they need the original or an ink signature, post it yourself from your country."],
    ],
    sources: [
      ["USPS: Mail & Shipping Services (First-Class Mail)", "https://www.usps.com/ship/mail-shipping-services.htm"],
      ["USPS Domestic Mail Manual 602: return addresses (1.5.4)", "https://pe.usps.com/text/dmm300/602.htm"],
      ["USPS Publication 28: address format", "https://pe.usps.com/text/pub28/28c2_009.htm"],
      ["Canada Post: postage rates", "https://www.canadapost-postescanada.ca/cpc/en/personal/sending/letters-mail/postage-rates.page"],
      ["Deutsche Post: international letter prices 2027", "https://www.deutschepost.de/dam/jcr:468e94fe-ef2d-4d18-8df7-1115bf274b51/dp-preise-brief-international-2027.pdf"],
      ["La Poste: international letter prices 2026 and 2027", "https://www.laposte.fr/tarifs-postaux-etranger"],
      ["Canada Post: Letter-post delivery standards", "https://www.canadapost-postescanada.ca/cpc/en/support/articles/letter-post/delivery-standards.page"],
      ["USPS Domestic Mail Manual 507: undeliverable mail", "https://pe.usps.com/text/dmm300/507.htm"],
      ["Stripe: supported currencies and card brands", "https://docs.stripe.com/currencies"],
      ["USPS Domestic Mail Manual 503: Certified Mail and Return Receipt", "https://pe.usps.com/text/dmm300/503.htm"],
    ],
    sourceNote: "Postal times and fees change and vary by country; check your postal service and USPS before relying on a detail.",
  },
  {
    slug: "cancellation-letter-by-mail",
    navLabel: "Cancellation letter by mail",
    footer: "letters",
    kicker: "Cancellation letters",
    title: "How to cancel a membership or contract by mail",
    metaTitle: "Cancel a Gym Membership or Contract by Mail: Letter Template",
    description: "Some gyms and contracts only accept cancellation in writing. What to include in the letter, a copyable template, and which kind of mail to send it by.",
    lede: "When a business wants it in writing, send a letter that leaves a USPS tracking record.",
    checked: "November 3, 2026",
    published: "2026-11-03",
    modified: "2026-11-03",
    card: { cat: "proof", date: "2026-11-03", art: "cancel", label: "Cancel by Mail", blurb: "Which services want cancellation in writing, what the letter should say, and how to mail it." },
    answer: [
      "When a contract says you must cancel **in writing**, a mailed letter is the safest way to do it. Gyms and health clubs are the most common case, along with cooling-off cancellations for door-to-door sales and timeshares, and any contract that names a mailing address for notices.",
      "Include your name, your account or member number, a plain statement that you're cancelling, the date it should take effect, a request for written confirmation, and your signature. **Send it by Certified Mail, adding a return receipt if you want the signature record,** and keep a copy of exactly what you sent.",
    ],
    sections: [
      {
        id: "who",
        h: "Which services want a letter",
        ps: ["Most online subscriptions can be cancelled in your account settings. A letter matters when the contract, or a state law, says notice must be in writing or names a mailing address. The usual cases:"],
        after: [
          "**Gyms and health clubs.** Many membership agreements ask for written notice, and several states set the method for the short cancellation window right after you sign. Massachusetts requires notice [delivered in person or postmarked by certified or registered mail](https://malegislature.gov/Laws/GeneralLaws/PartI/TitleXV/Chapter93/Section81) within three business days. Maryland requires notice [in person or by certified mail, return receipt requested](https://codes.findlaw.com/md/commercial-law/md-code-coml-sect-14-12b-06/), postmarked by midnight of the third business day. California's health studio law, as amended in 2016, lets members send a signed, dated notice [by first-class mail, by email from an address on file, or in person](https://www.leginfo.ca.gov/pub/15-16/bill/asm/ab_2801-2850/ab_2810_bill_20160816_enrolled.html) within five business days. **These windows are only a few days long:** if yours is about to close, see the deadline note under [which kind of mail to send](/cancellation-letter-by-mail#mail). For Planet Fitness, LA Fitness and three other large chains, see [what each one publishes about cancelling by mail](/gym-cancellation-laws-by-state#by-mail).",
          "**Door-to-door and pop-up sales.** The FTC's [Cooling-Off Rule](https://consumer.ftc.gov/articles/buyers-remorse-ftcs-cooling-rule-may-help) gives you until midnight of the third business day to cancel many sales made at your home or at a seller's temporary location. You mail the cancellation form, or your own letter, postmarked in time, and the FTC suggests certified mail.",
          "**Timeshares.** The FTC says the cancellation period comes from [state law or your contract](https://consumer.ftc.gov/articles/timeshares-vacation-clubs-and-related-scams), and suggests a letter to the seller by certified mail with a return receipt.",
          "**Any contract with a notices clause.** Look in your agreement for a section called Notices, Cancellation or Termination. If it says notice must be in writing, sent to a mailing address or given by a date before renewal, that's the method to follow.",
        ],
      },
      {
        id: "online",
        h: "Doesn't a law let me cancel online?",
        ps: [
          "Not exactly. A federal law, [ROSCA](https://www.law.cornell.edu/uscode/text/15/8403), requires businesses that sell subscriptions online to provide \"simple mechanisms\" to stop recurring charges. But the FTC's 2024 \"click-to-cancel\" rule, which spelled out what that means, was vacated, and in March 2026 the FTC [asked for public comment](https://www.ftc.gov/news-events/news/press-releases/2026/03/ftc-seeks-public-comment-response-advance-notice-proposed-rulemaking-regarding-negative-option) on whether to write a new one. Some states have their own automatic-renewal laws, and some businesses offer online cancellation anyway.",
          "So use the easiest method your contract allows. When it names mail, or you want a record the business can't easily dispute, send a letter.",
        ],
      },
      {
        id: "before",
        h: "Before you write",
        ps: ["Gather four things first:"],
        after: [
          "**The cancellation clause.** Note the required method, the notice period (for example, 30 days before the next billing date) and whether the notice has to be signed.",
          "**Your account details:** member or account number, the name on the account and the address the business has on file.",
          "**The effective date** you're asking for, allowing for any notice period.",
          "**The right address.** Use the one your contract names for notices, which may be a head office rather than your local club. If it doesn't name one, ask the business or check its website.",
        ],
      },
      {
        id: "template",
        h: "Cancellation letter template",
        ps: ["Replace everything in brackets and delete what doesn't apply. Keep it short, and only give a reason if your contract asks for one."],
        template: `[Your full name]
[Your street address]
[City, State ZIP]
[Email or phone]

[Date]

[Business name]
Attn: [Membership services / Cancellations]
[Address from your contract's notice clause]

Re: Cancellation of [membership / agreement], account [number]

To whom it may concern:

I am cancelling my [membership / agreement / subscription] with [business name], account [number], under the name [name on the account].

Please end it effective [date] and stop all recurring charges to my [card / bank account] ending in [last four digits] after that date.

[Optional: I am cancelling within the [number]-day cancellation period in my contract dated [date], and ask for the refund the contract provides.]

Please confirm the cancellation in writing to [email or mailing address], including the date it takes effect and any final balance.

Sincerely,

[Signature]
[Printed name]`,
        after: [
          "**A specific effective date** avoids back-and-forth about which billing cycle counts.",
          "**Only the last four digits** of a card or bank account. Never put a full card number in a letter.",
          "**If the notice must be signed:** print the letter, sign it, scan it and [upload it as a PDF](/send/certified). If the business insists on an original ink signature, mail it yourself, since a printing service sends a printed copy.",
        ],
      },
      {
        id: "mail",
        h: "Which kind of mail to send",
        ps: ["A letter by regular mail still counts as written notice, but it leaves you with no record. Pick by how much you may need to prove later:"],
        table: {
          head: ["", "First-Class Mail", "Certified Mail", "Certified + return receipt"],
          rows: [
            ["What you get", "Mailing by USPS, with no tracking", "A USPS tracking number and a record of delivery or attempted delivery", "All of that, plus a record of the recipient's signature"],
            ["Use it when", "The contract only says \"in writing\" and you're also cancelling another way", "A law or contract says certified mail, or you may need to show you sent it", "You want a signature record, or a law or contract asks for a return receipt (check what form it accepts)"],
            [`${BRAND} price`, LETTER, CERT, RR],
          ],
        },
        after: [
          "**Certified Mail gives you a USPS record of the letter's mailing and its delivery or attempted delivery, but not of what was inside** ([USPS rules](https://pe.usps.com/text/dmm300/503.htm)). Keep a copy of the exact letter. With us, your order page keeps the print preview. More on that in [what certified mail is](/what-is-certified-mail) and [certified mail vs. return receipt](/certified-mail-vs-return-receipt).",
          "**Watch the deadline.** Cooling-off cancellations are usually judged by the postmark. A letter ordered online is reviewed and printed before it's mailed, and you don't get a USPS mailing receipt, so the day you pay isn't the postmark date. If the deadline is a day or two away, take the letter to a post office yourself.",
          "**Registered mail** also satisfies some state laws. It's a separate USPS service that we don't offer.",
        ],
      },
      {
        id: "after",
        h: "After you send it",
        ps: ["Cancelling isn't finished until the charges stop:"],
        after: [
          "**Track it.** A certified letter's USPS tracking number appears on your order page once it's assigned.",
          "**Check your next statement.** If the business keeps charging you after you cancelled, the FTC says to [dispute the charges with your card company](https://consumer.ftc.gov/consumer-alerts/2025/08/la-fitness-made-it-difficult-people-cancel-gym-memberships-ftc-says), and that just changing your card number often isn't enough.",
          "**Keep everything together:** your copy of the letter, the tracking record, any return receipt, the business's confirmation and your statements.",
          "**Report it** if they won't stop: the FTC takes reports at ReportFraud.ftc.gov.",
        ],
      },
    ],
    cta: {
      title: "Send your cancellation letter by Certified Mail",
      primary: ["Send a certified letter", "/send/certified"],
      secondary: ["Send a regular letter", "/send/letter"],
    },
    faqs: [
      ["Can I cancel a gym membership by email instead?", "Sometimes. California's health studio law, for example, allows email from an address on file as well as mail or delivery in person. Other states, and many contracts, name only mail or in-person delivery. Use a method your contract and your state allow, and keep proof."],
      ["Do I need to give a reason?", "Usually not. The FTC says you don't need a reason to cancel under its Cooling-Off Rule. If your contract asks for one, give it briefly."],
      ["Does certified mail prove I cancelled?", "Its tracking record shows a letter was mailed to that address and when it was delivered or delivery was attempted. It doesn't prove what was inside, so keep a copy. Whether the letter ends the contract depends on your contract and your state's law."],
      ["What if the business says it never got my letter?", "Send them the tracking record and, if you bought one, the return receipt, with a copy of your letter. If charges continue, dispute them with your card company."],
      ["Can my AI assistant write and send it?", `Yes, if it's connected to ${BRAND}, as Claude and Codex can be. Ask it to write the cancellation letter and send it by Certified Mail; you check the preview and pay before anything is printed. There's a [ready-made prompt](/use-cases#cancel-notice) to start from.`],
    ],
    sources: [
      ["FTC: Buyer's remorse: the FTC's Cooling-Off Rule may help", "https://consumer.ftc.gov/articles/buyers-remorse-ftcs-cooling-rule-may-help"],
      ["FTC: Timeshares, vacation clubs and related scams", "https://consumer.ftc.gov/articles/timeshares-vacation-clubs-and-related-scams"],
      ["FTC consumer alert: LA Fitness made it difficult for people to cancel gym memberships (August 2025)", "https://consumer.ftc.gov/consumer-alerts/2025/08/la-fitness-made-it-difficult-people-cancel-gym-memberships-ftc-says"],
      ["15 U.S.C. §8403 (ROSCA): requirements for online negative option sales", "https://www.law.cornell.edu/uscode/text/15/8403"],
      ["FTC: Advance notice of proposed rulemaking on negative option marketing (March 2026)", "https://www.ftc.gov/news-events/news/press-releases/2026/03/ftc-seeks-public-comment-response-advance-notice-proposed-rulemaking-regarding-negative-option"],
      ["Massachusetts General Laws ch. 93, §81: health club contracts", "https://malegislature.gov/Laws/GeneralLaws/PartI/TitleXV/Chapter93/Section81"],
      ["Maryland Commercial Law §14-12B-06 (via FindLaw)", "https://codes.findlaw.com/md/commercial-law/md-code-coml-sect-14-12b-06/"],
      ["California AB 2810 (2016), amending Civil Code §1812.85", "https://www.leginfo.ca.gov/pub/15-16/bill/asm/ab_2801-2850/ab_2810_bill_20160816_enrolled.html"],
      ["USPS Domestic Mail Manual 503: Certified Mail and Return Receipt", "https://pe.usps.com/text/dmm300/503.htm"],
    ],
    sourceNote: "State laws and contracts differ, and laws change; check your contract and your state's current law before relying on a detail. This is general information, not legal advice.",
  },
  {
    slug: "gym-cancellation-laws-by-state",
    navLabel: "Gym cancellation laws by state",
    footer: "letters",
    kicker: "Research",
    title: "How you're allowed to cancel a gym membership, state by state",
    metaTitle: "Gym Cancellation Laws by State: How You Can Cancel (2026)",
    description: "We read gym contract law in all 50 states and DC, plus 15 big chains' cancellation terms. Here's how each lets you cancel, and where it takes certified mail.",
    lede: "We read the law in all 50 states and DC, and the terms of 15 big chains, so you don't have to.",
    checked: "November 3, 2026",
    published: "2026-11-03",
    modified: "2026-12-26",
    card: { cat: "proof", date: "2026-11-03", art: "gym", label: "Gym Laws", blurb: "Original research: how each state and 15 big chains let you cancel a gym membership." },
    answer: [
      "**38 states and DC have a law covering gym contracts,** and almost all of them give you a short cooling-off window after you sign, usually 3 business days, to cancel for a refund. **In 13 of those states and DC, the law only guarantees certified or registered mail, or delivering it in person.** In Texas, South Carolina, Tennessee and DC, it has to go by mail.",
      "Outside that window, your contract decides. **None of the 9 big chains with published terms requires certified mail,** and all 9 offer some online route; we couldn't fully verify the other 6.",
    ],
    sections: [
      {
        id: "findings",
        h: "What we found",
        ps: ["We read each state's statute, mostly on the legislature's own site, and each chain's own help pages and terms, all checked on November 3, 2026. The counts below use only rows we verified:"],
        figure: {
          svg: GYM_METHOD_MAP_SVG,
          file: "gym-cancellation-laws-by-state-map",
          alt: `Map of the United States as a grid of squares, one per state and DC, colour-coded by how the law lets you cancel a gym contract in the cooling-off window. ${gymCount("method", "certified")} are marked certified or registered mail, or in person; ${gymCount("method", "online")} allow email or online; ${gymCount("method", "written")} allow mail, in person or other written notice; ${gymCount("method", "nowindow")} has a law but no cooling-off window; ${gymCount("method", "nolaw")} have no gym law.`,
          caption: "How each state's law lets you cancel in the cooling-off window. The lists below name the states in each group.",
        },
        after: [
          "**Certified or registered mail, or in person (13 states and DC):** Delaware, DC, Indiana, Iowa, Louisiana, Maryland, Massachusetts, Missouri, Oklahoma, Pennsylvania, South Carolina, Tennessee, Texas and Virginia. In these, the law guarantees no other way to cancel in the cooling-off window. **Louisiana and Tennessee name registered mail, not certified;** Texas, South Carolina, Tennessee and DC allow mail only, with no in-person option. West Virginia's rule counts mailed notice, and the contract wording it requires says certified mail.",
          "**Only certified or registered mail (3 states and DC):** Texas and South Carolina (certified mail), Tennessee (registered mail) and DC (certified or registered mail).",
          "**A return receipt is required in 7 states:** Maryland, Missouri, Ohio, Oklahoma, Pennsylvania and Virginia for the mailed option, and New Jersey when you use certified or registered mail.",
          "**Email or online cancellation is allowed in 9 states:** Arizona, California, Illinois, Minnesota, New Jersey (online only if you joined online), New York, Ohio, Rhode Island and Utah. Connecticut's required notice lists an email address, but the law itself asks for delivery with tracking, so we didn't count it.",
          "**The rules are loosening:** 8 states changed how you can cancel between 2021 and 2026 (Arizona, Connecticut, Illinois, Maine, Minnesota, New Jersey, New York and Utah), mostly adding email or online options. Connecticut replaced its certified-mail requirement with delivery tracking in 2024.",
          "**Windows are short:** 3 business days in most states (3 days in Arizona and Wisconsin, 3 operating days in New Jersey); 5 in California, Hawaii and Mississippi; 7 in Georgia; 10 in Rhode Island; 15 days in DC. Maine has no cooling-off window but, since 2026, requires auto-renewing memberships to let you cancel the same way you signed up.",
          "**11 states have no gym-specific law,** based on searches of each state's official code: Alaska, Idaho, Kansas, Michigan, Montana, Nebraska, New Mexico, North Dakota, South Dakota, Vermont and Wyoming. There, your contract (and general consumer or auto-renewal laws) applies. Alaska, Nebraska and Wyoming do let servicemembers on long military orders end a gym membership.",
        ],
      },
      {
        id: "states",
        h: "State by state",
        ps: [
          "This table covers the **cooling-off window right after you sign.** After it closes, your contract's terms apply, along with any other rights your state gives (many of these laws also let you cancel if you move far away, often 25 miles, become disabled or die, or if the club closes; the details differ). \"Not stated\" means the law doesn't mention a return receipt.",
        ],
        figure: {
          svg: GYM_WINDOW_MAP_SVG,
          file: "gym-cooling-off-period-by-state-map",
          alt: `Map of the United States as a grid of squares, one per state and DC, shaded by the length of the gym contract cooling-off window. ${gymCount("window", "3")} states give 3 days, ${gymCount("window", "5")} give 5, and one each gives 7, 10 and 15; ${gymCount("window", "nowindow")} has a law but no window and ${gymCount("window", "nolaw")} have no gym law.`,
          caption: "The number in each square is the cooling-off window in days (business days in most states). The table has each state's exact wording.",
        },
        table: { head: ["State", "Law", "Cooling-off window", "How you can cancel in the window", "Return receipt"], rows: GYM_STATE_ROWS },
      },
      {
        id: "chains",
        h: "The 15 biggest chains",
        ps: ["We picked the largest US chains by number of locations and read what their own help pages and terms say. Most are franchises, so **your location's agreement can differ;** check yours."],
        table: {
          head: ["Chain", "How to cancel", "Notice", "Fee"],
          rows: [
            ["Planet Fitness", "Online (member portal), in person or by mail to your home club", "At least 7 days before the next billing date", "$58 buyout fee if you end a minimum-term membership early"],
            ["LA Fitness (incl. Esporta, Club Studio)", "Mail to its Irvine, CA P.O. box (certified or registered recommended, not required), in person, online; email in some states", "Mailed notice postmarked 5+ business days before the next billing date", "Termination fee within an initial term of 3+ months"],
            ["Orangetheory Fitness", "Online cancellation form", "30 days, unless your agreement says otherwise", "None stated; term memberships pay out the initial term"],
            ["24 Hour Fitness", "Online for monthly memberships; in club or contact form for term or prepaid", "30 days (except New York)", "\"Cancellation fee may apply\""],
            ["EoS Fitness", "Online member portal; phone if no online option shows", "30 days", "No cancellation fee"],
            ["Snap Fitness", "Your gym by phone, email or in person; online in some states", "Usually 30 days", "Not stated"],
            ["Crunch Fitness", "Online at some clubs, phone or in person", "Not stated", "Not stated"],
            ["Gold's Gym", "Online request form, then your gym finishes it", "Set by each gym", "Set by each gym"],
            ["9Round", "Online cancellation form", "30 days, unless your agreement says otherwise", "None stated"],
            ["Anytime Fitness", "Set by each location's agreement", "Not published centrally", "Not published centrally"],
            ["Club Pilates", "Online account page, studio or email (per its terms; not verified)", "Not published centrally", "No refunds; no fee stated"],
            ["Pure Barre", "Per state agreement or studio (not verified)", "Not published centrally", "No refunds; no fee stated"],
            ["F45 Training", "Contact your studio (not verified)", "Not published", "Not published"],
            ["Workout Anytime", "In the app (not verified)", "Not published", "Not published"],
            ["Life Time", "Online, app, email or in club (not verified)", "\"A notice period is required\"", "Not published"],
          ],
        },
        after: [
          "**None of the 9 chains with published terms requires certified mail.** All 9 offer an online route, 7 of them everywhere and Crunch and Snap Fitness at some locations. LA Fitness still accepts mailed notice and recommends certified or registered mail for it. In August 2025 the FTC sued LA Fitness, alleging it made cancelling exceedingly difficult; as of December 2026 the case was still pending, with no final ruling or settlement.",
        ],
      },
      {
        id: "notice",
        h: "Chains ranked by how much notice they ask for",
        ps: ["Shortest notice first, among the 9 chains with published terms. A short notice period means less time between deciding to leave and your last payment. The six chains we couldn't fully verify aren't ranked."],
        numbered: true,
        after: [
          "**LA Fitness: 5 business days.** Mailed notice has to be postmarked at least 5 business days before your next billing date.",
          "**Planet Fitness: 7 days.** At least 7 days before your next billing date.",
          "**Orangetheory, 24 Hour Fitness, EoS Fitness and 9Round: 30 days.** Orangetheory and 9Round say 30 days unless your agreement says otherwise. 24 Hour Fitness says 30 days except in New York.",
          "**Snap Fitness: usually 30 days.** Its help page says \"usually\", so check your agreement.",
          "**Gold's Gym and Crunch Fitness: no published figure.** Gold's leaves it to each gym. Crunch's help pages don't state one.",
        ],
      },
      {
        id: "by-mail",
        h: "Can you cancel these chains by mail?",
        ps: ["Here is what five of the largest chains publish about cancelling by mail. Your own agreement comes first: if it names a way to cancel, use that."],
        after: [
          "**Planet Fitness: yes.** Its help page lists a letter to your home club, in person, or the online member portal. It doesn't ask for certified mail. Send the letter to your home club's address, at least 7 days before your next billing date.",
          "**LA Fitness: yes.** It takes mailed notice at its P.O. box in Irvine, California, and recommends certified or registered mail without requiring it. The postmark has to be at least 5 business days before your next billing date. [Certified mail can go to a P.O. box](/certified-mail-to-po-box).",
          "**24 Hour Fitness: mail isn't listed.** Monthly memberships cancel online. Term and prepaid memberships cancel in the club or through its contact form.",
          "**Crunch Fitness: mail isn't listed.** Its help pages list online at some clubs, by phone or in person.",
          "**Anytime Fitness: it depends on your location.** Each location's agreement sets the method, and nothing is published centrally.",
          "If your agreement asks for written notice, our guide to [cancelling a membership or contract by mail](/cancellation-letter-by-mail) has a letter you can copy.",
        ],
      },
      {
        id: "cancel",
        h: "What this means if you're cancelling",
        ps: [
          "**In the cooling-off window,** use the exact method your state's row names. In Louisiana and Tennessee that's registered mail, which we don't offer, so use the post office. Check whether your state counts the postmark or the day it arrives (New Jersey counts arrival). If the deadline is a day or two away, go in person where that's allowed, or mail it at a post office: a letter ordered online is reviewed and printed first, so the day you pay isn't the day it's mailed.",
          "**After the window,** follow your contract's cancellation clause. If it says in writing or by mail, send a short letter and keep proof. Our guide to [cancelling a membership or contract by mail](/cancellation-letter-by-mail) has a template and explains which kind of mail to use.",
        ],
      },
      {
        id: "method",
        h: "How we built this",
        ps: [
          "For each state we searched the legislature's own code for health club, health spa, health studio and physical fitness laws, and read the cancellation sections. Where the official site blocked us, we read the statute on FindLaw, Justia or Cornell's LII and say so in the sources. For chains we used only each company's own help pages, terms and forms.",
          "Every state row rests on the statute text or an official code search we ran ourselves. Six chains we couldn't fully verify are marked \"not verified\". Found a mistake or a newer rule? Email support@sendmypaper.com and we'll correct it.",
        ],
      },
    ],
    cta: {
      title: "Cancel by Certified Mail without a post office trip",
      primary: ["Send a certified letter", "/send/certified"],
      secondary: ["Get the letter template", "/cancellation-letter-by-mail"],
    },
    faqs: [
      ["Can I cancel a gym membership within 3 days in any state?", "No. 38 states and DC have a gym contract law, and most of those give a cooling-off window of about 3 days or more. 11 states have no gym-specific law, and Maine uses a different rule. Check your state's row above and your contract."],
      ["Which states require certified mail to cancel a gym membership?", "In the cooling-off window, the law in Delaware, DC, Indiana, Iowa, Maryland, Massachusetts, Missouri, Oklahoma, Pennsylvania, South Carolina, Texas and Virginia guarantees certified (or in some, registered) mail or in-person delivery. Louisiana and Tennessee name registered mail instead. In Texas, South Carolina, Tennessee and DC, it has to go by mail."],
      ["Do these rules apply after the first few days?", "Mostly no. The method rules in this table are for the cooling-off window. After it, your contract's terms apply, plus any rights your state gives for moving, disability, death or a club closing."],
      ["Can I cancel a gym membership by email?", "In the cooling-off window, 9 states clearly allow email or online cancellation (New Jersey only online, and only if you joined online). After it, it depends on your contract; all 9 chains with published terms offer an online route."],
      ["Can I cancel Planet Fitness by mail?", "Yes. Planet Fitness's help page lists a letter mailed to your home club, alongside cancelling in person or in the online member portal. It doesn't ask for certified mail. Send it at least 7 days before your next billing date, and check your own agreement first."],
      ["Is this legal advice?", "No. It's a summary of what the laws and chains' terms say as of November 3, 2026. Laws change, and your contract and situation matter, so check the source for your state."],
    ],
    sources: [
      ...GYM_SOURCES,
      ["FTC: LA Fitness made it difficult for people to cancel gym memberships (August 2025)", "https://consumer.ftc.gov/consumer-alerts/2025/08/la-fitness-made-it-difficult-people-cancel-gym-memberships-ftc-says"],
    ],
    sourceNote: "Laws and gym terms change; check your state's current law and your own contract before relying on a detail. This is general information, not legal advice.",
  },
  {
    slug: "can-ai-send-mail",
    navLabel: "Can AI send physical mail?",
    footer: "basics",
    kicker: "AI agents",
    title: "Can AI send physical mail? ChatGPT, Claude and Codex",
    metaTitle: "Can AI Send Physical Mail? ChatGPT, Claude and Codex",
    description: "AI assistants can't mail a letter on their own. Connected to a print-and-mail service, ChatGPT, Claude or Codex can draft one and set up the order for you.",
    lede: "Not on their own. With a mail connector, your assistant writes the letter and sets up the order, and you approve it.",
    checked: "November 6, 2026",
    published: "2026-11-06",
    modified: "2026-12-25",
    card: { cat: "agents", date: "2026-11-06", art: "agent", label: "Can AI Mail?", blurb: "What it takes for ChatGPT, Claude or Codex to mail a real letter or postcard, and what stays in your hands." },
    answer: [
      "**No AI assistant can mail a letter or postcard by itself.** ChatGPT, Claude and Codex produce text. Getting it onto paper and into the mail takes a print-and-mail service the assistant can call, usually through a connector built on the [Model Context Protocol](https://modelcontextprotocol.io/docs/getting-started/intro) (MCP).",
      `With ${BRAND} connected, the assistant drafts the piece and creates the order, and you get a preview and a checkout link. **Nothing is printed until the order is paid, and a person reviews every piece first.** Recipients must have a US address.`,
    ],
    sections: [
      {
        id: "why",
        h: "Why an assistant needs a connector",
        ps: [
          "An assistant can only act through the tools it's given. MCP is the open standard most assistants use for that: the MCP project describes it as a way for AI applications to [connect to external systems](https://modelcontextprotocol.io/docs/getting-started/intro), such as a calendar, a database or, here, a printing service.",
          "Each assistant calls these add-ons something slightly different: Claude has connectors, ChatGPT and Codex have plugins, and all three can also add an MCP server directly. The idea is the same. You add the service once, and the assistant can then call its tools when you ask.",
          `Only add connectors you trust. Anthropic notes that custom connectors [aren't verified by Anthropic](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) and suggests choosing "Allow always" only for tools you trust to run unsupervised. A mail connector is a good one to keep on manual approval.`,
        ],
      },
      {
        id: "how",
        h: `How it works with ${BRAND}`,
        ps: ["Once the connector is added, sending mail is a conversation:"],
        after: [
          "**Ask in plain words.** Give the recipient's US address, your return address and what to say, or ask the assistant to draft it. A good assistant reads the addresses and wording back before it goes further.",
          `**The assistant creates the order** with ${BRAND}'s create_postcard or create_letter tool. To mail your own document, give it a public link to a PDF of up to ${LIMITS.pdfPages} pages.`,
          "**You check the preview.** The order comes back with a preview link showing exactly what will print, and a checkout link.",
          "**You pay, or approve a payment.** Either pay at the checkout link yourself, or, if your assistant can use Stripe Link, it can pay with a one-time payment token that you approve for that order's price. It should only do that with your explicit go-ahead.",
          "**A person reviews it, then it's printed and mailed.** Our print partner prints it and hands it to USPS. If the order has your email address (checkout asks for one, or the assistant can add it when it creates the order), we email you when it's paid, when it's mailed and if it's refunded. You can also ask the assistant to check the order's status.",
        ],
      },
      {
        id: "limits",
        h: "What it can and can't do",
        ps: [`What an assistant can send through ${BRAND}, and where it stops. Prices include printing, USPS First-Class postage and, for letters, the envelope.`],
        table: {
          head: ["", `Through ${BRAND}`],
          rows: [
            ["Postcards", `Yes: 4×6, 6×9 or 6×11, from ${usd(PRODUCTS.postcard_4x6.cents)}`],
            ["Letters", `Yes: typed (up to about 3 pages) or your own PDF (up to ${LIMITS.pdfPages} pages), ${LETTER}`],
            ["Certified Mail", `Yes, for letters: ${CERT} with a USPS tracking number, or ${RR} with a return receipt`],
            ["Where it can mail", "US addresses only, including Puerto Rico, US territories and APO/FPO/DPO. Your return address can be in any country, except for Certified Mail and Express, which need a US return address."],
            ["Mail on a future date", "No. There's no scheduling: a paid order goes to review and printing."],
            ["Legal or tax advice", "No. We print and mail what you and your assistant write."],
            ["Spend money without you", "No. You pay at the checkout link, or approve a one-time payment for that order."],
          ],
        },
        after: [
          "Some mail is refused at review and refunded, such as threats, harassment, fraud or impersonation; see the [content policy](/content-policy). If the recipient needs proof it was sent and delivered, read [what Certified Mail gives you](/what-is-certified-mail) before choosing it.",
        ],
      },
      {
        id: "setup",
        h: "Connect your assistant",
        ps: [
          `Every assistant connects to the same server, https://sendmypaper.com/mcp, with no account or API key. Menus change often, so the exact steps live in our docs and in each company's own help pages:`,
        ],
        after: [
          `**Claude:** in Claude Code it's one command; in claude.ai and Claude Desktop you add ${BRAND} as a custom connector, which Anthropic says works on every plan (the Free plan allows one; on Team and Enterprise an Owner adds it). [Claude setup](${docsUrl("/agents/claude")}).`,
          `**ChatGPT:** open Plugins in the sidebar, search for ${BRAND} in the plugin directory and install it. OpenAI says [what you can install depends on your plan and workspace](https://help.openai.com/en/articles/20001256-plugins), so on a work account an admin may need to allow it. [ChatGPT and other assistants](${docsUrl("/agents/other-clients")}).`,
          `**Codex:** install the ${BRAND} plugin, or add the MCP server with one codex mcp add command. OpenAI says the [Codex CLI and IDE extension share that configuration](https://learn.chatgpt.com/docs/extend/mcp?surface=cli). [Codex setup](${docsUrl("/agents/codex")}).`,
          "**Anything else that supports remote MCP servers**, such as Cursor or VS Code, uses the same address.",
        ],
      },
    ],
    cta: {
      title: "Let your assistant send real mail",
      primary: ["Connect your assistant", docsUrl("/quickstart")],
      secondary: ["Send from the web instead", "/send"],
    },
    faqs: [
      ["Can ChatGPT or Claude send a letter by itself?", `No. On its own an assistant can only write the letter. It needs a connector to a print-and-mail service, such as ${BRAND}, to put it on paper and into the mail.`],
      ["Can the assistant spend my money without asking?", "No. Nothing is paid until you pay at the checkout link or approve a one-time payment for that order's exact price through Stripe Link. Keep the connector's payment tool on manual approval if you want to confirm each payment yourself."],
      ["Can it mail to another country?", "No. Recipients must have a US address, including Puerto Rico, US territories and APO/FPO/DPO military addresses. The return address can be in any country, except for Certified Mail and Express, which need a US return address."],
      ["Can I schedule a card to arrive on a birthday?", "Not yet. There's no scheduling: a paid order goes to review and then to print, so order when you want it sent."],
      [`Does anyone at ${BRAND} see my letter?`, "Yes. A person reviews every piece before it's printed, and we refuse and refund mail that breaks our content policy."],
    ],
    sources: [
      ["Model Context Protocol: What is MCP?", "https://modelcontextprotocol.io/docs/getting-started/intro"],
      ["Anthropic: Get started with custom connectors using remote MCP", "https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp"],
      ["Claude Code docs: Connect Claude Code to tools via MCP", "https://code.claude.com/docs/en/mcp"],
      ["OpenAI Help: Plugins in ChatGPT and Codex", "https://help.openai.com/en/articles/20001256-plugins"],
      ["OpenAI: Model Context Protocol in Codex", "https://learn.chatgpt.com/docs/extend/mcp?surface=cli"],
    ],
    sourceNote: "Assistant menus, plans and features change often; check Anthropic's and OpenAI's current help pages before relying on a step.",
  },
  {
    slug: "certified-mail-labels",
    navLabel: "Certified mail labels",
    footer: "certified",
    kicker: "Certified mail",
    title: "Certified mail labels: what they are and how to print one at home",
    metaTitle: "USPS Certified Mail Labels: What They Are, How to Print One",
    description: "What a USPS Certified Mail label is, with the parts of PS Form 3800 labeled, how it differs from Label 3800-N, and how to print one at home or skip it.",
    lede: "What the green label is, where it comes from, and how to print one yourself or skip it.",
    checked: "November 24, 2026",
    published: "2026-11-24",
    modified: "2026-12-25",
    card: { cat: "proof", date: "2026-11-24", art: "label", label: "Certified Labels", blurb: "What a Certified Mail label is, its parts labeled, and how to print one at home or skip it." },
    answer: [
      "**Certified Mail** is a USPS add-on for a letter that gives you proof you mailed it and a record of its delivery. Its **label** is the green sticker with a barcode: that barcode is the letter's tracking number.",
      `You can't download a label and print it, because the barcode has to be a unique number from USPS or a USPS-approved postage service. To print one at home, use an online postage service that sells Certified Mail, such as Stamps.com or SimpleCertifiedMail. Or use the green PS Form 3800 from the post office, or have the whole letter printed and mailed for you by a service like ${BRAND}.`,
    ],
    sections: [
      {
        id: "certified",
        h: "First, what certified mail is",
        ps: [
          "Certified Mail is a USPS extra service you add to a letter. USPS sums it up as \"prove you sent it\" ([USPS](https://www.usps.com/ship/insurance-extra-services.htm)): you get a mailing receipt and a tracking number that shows delivery or an attempted delivery, and USPS keeps a record of the signature ([DMM 503, 3.1.1](https://pe.usps.com/text/dmm300/503.htm)).",
          "People use it when they may later need to show they sent something and when it arrived, such as a cancellation or a notice to a landlord. For an everyday letter, a stamp is enough. More on [what it proves, with examples](/what-is-certified-mail).",
        ],
      },
      {
        id: "what",
        h: "What a certified mail label looks like",
        ps: [
          "The label is the green sticker that goes on the envelope. At the post office it comes as part of **PS Form 3800**, the Certified Mail Receipt: a barcoded sticker for the envelope, joined to a receipt you keep. Here's the form with each part numbered:",
        ],
        figure: {
          svg: PS3800_SVG,
          file: "ps-form-3800-certified-mail-receipt-parts",
          alt: "Drawing of PS Form 3800. On the left, a tall green sticker reading CERTIFIED MAIL with a barcode beside it, and a perforated line where the receipt tears off. On the right, the Certified Mail Receipt: lines for the Certified Mail fee, extra services such as a return receipt, postage and the total, a Postmark Here box, and lines for the recipient's name and address.",
          caption: "Our simplified drawing of PS Form 3800 (the January 2023 version). It's an illustration, not a usable form.",
        },
        numbered: true,
        after: [
          "**The sticker.** This is what people mean by a \"certified mail label.\" It goes at the top of the envelope, to the right of your return address and above the recipient's address ([DMM 503, 3.2.1](https://pe.usps.com/text/dmm300/503.htm)).",
          "**The barcode and Certified Mail number.** That long number is the letter's tracking number. The same number is printed on the receipt half, so you can look the letter up later.",
          "**The receipt.** Tear it off along the perforation and keep it. Once a clerk postmarks it, it's your proof of the date you mailed the letter ([DMM 503, 1.10](https://pe.usps.com/text/dmm300/503.htm)).",
          "**Fees and extra services.** The Certified Mail fee, boxes for a return receipt (a mailed green card or an electronic copy), restricted delivery and adult signature, then the postage and the total.",
          "**Postmark Here.** Where the clerk stamps the date when you hand the letter in at the counter. Mail it from a box instead and the receipt has no postmark: USPS says to write the date on it yourself ([DMM 503, 3.2.1](https://pe.usps.com/text/dmm300/503.htm)).",
          "**Sent To.** The recipient's name and full address. USPS asks you to fill this in before you mail it ([DMM 503, 3.2.1](https://pe.usps.com/text/dmm300/503.htm)).",
        ],
        endFigure: {
          svg: ENVELOPE_SVG,
          file: "where-the-certified-mail-sticker-goes-on-an-envelope",
          alt: "Drawing of a letter envelope: the return address at top left, the green CERTIFIED MAIL sticker with its barcode at the top to the right of it, postage in the top-right corner, and the recipient's address in the middle, below the sticker.",
          caption: "Where the sticker goes: at the top, right of your return address and above the recipient's address ([USPS DMM 503, 3.2.1](https://pe.usps.com/text/dmm300/503.htm)).",
        },
      },
      {
        id: "forms",
        h: "PS Form 3800, Label 3800-N or a printed label?",
        ps: [
          "Three different things get called a certified mail label. **For a letter you need just one:** PS Form 3800 if you mail it at the post office, or a printed label from an online postage service if you print at home.",
        ],
        table: {
          head: ["", "PS Form 3800", "Label 3800-N", "Printed label or form"],
          rows: [
            ["What it is", "Green-and-white form: a barcoded sticker plus a receipt", "A plain green \"Certified Mail\" sticker with no barcode", "A label, form or cover sheet from an online postage service"],
            ["Has the barcode?", "Yes", "No", "Yes"],
            ["Postage included?", "No: pay at the counter or add stamps", "No", "Yes, paid when you print it"],
            ["Who it's for", "Anyone: hand it in at the counter, or add stamps and mail it", "Shippers whose prepaid shipping label already has the barcode, mostly packages", "Anyone printing postage at home"],
            ["Where to get it", "Post offices, or the USPS Postal Store at no charge (packs of 10)", "The USPS Postal Store at no charge (rolls of 600)", "The postage service's website or app"],
            ["Use it for a letter?", "Yes", "Only next to a printed shipping label with the barcode", "Yes"],
          ],
        },
        after: [
          "**Label 3800-N in one line:** it's only used on a piece that also carries a printed shipping label whose barcode already includes Certified Mail ([DMM 503, 3.2.1](https://pe.usps.com/text/dmm300/503.htm)). If your letter has the green PS Form 3800, you can ignore it.",
        ],
      },
      {
        id: "ways",
        h: "Three ways to get a certified mail label",
        ps: [
          "Fill out PS Form 3800 at the post office, print a label at home through an online postage service, or skip the label and have a print-and-mail service send the letter. Our how-to [compares the three side by side](/how-to-send-certified-mail#ways).",
          "Printing at home? There's no USPS form to download: [the steps below](/certified-mail-labels#print) show how it works and two services that do it.",
        ],
      },
      {
        id: "why",
        h: "Why you can't just print a label yourself",
        ps: [
          "It looks like a sticker with a barcode, so why not print one? Because the barcode isn't decoration. It's a **unique tracking number that has to come from USPS**, printed on its own form, or from a USPS-approved postage service that reports it to USPS. Every label carries its own number, so a copy of someone else's label, a photo or scan of a form, or a template you find online won't work.",
          "USPS's rules say that when you buy an extra service like Certified Mail, you use USPS's own forms and labels or privately printed ones that USPS has approved. A company that prints its own has to send samples to USPS for approval and send USPS an electronic file for the barcodes it prints ([DMM 503, 1.7.1–1.7.2](https://pe.usps.com/text/dmm300/503.htm)).",
          "Online postage services are set up to do that part for you. When you buy Certified Mail through one, it **creates the tracking number, charges the postage and fee, and gives you the label to print** on your own printer ([SimpleCertifiedMail](https://www.simplecertifiedmail.com/), [Stamps.com](https://www.stamps.com/mail/certified-mail/)). That's what printing a certified mail label at home means in practice.",
        ],
      },
      {
        id: "print",
        h: "How to print a certified mail label at home",
        ps: ["Step by step, with any service that sells Certified Mail:"],
        after: [
          "**Pick an online postage service that sells Certified Mail.** [Stamps.com](https://www.stamps.com/mail/certified-mail/) prints postage onto Certified Mail forms from its [supply store](https://supplies.stamps.com/), or a label on any standard printer; you need its Professional plan or higher. [SimpleCertifiedMail](https://www.simplecertifiedmail.com/how-it-works/) charges per letter and prints a label or cover sheet on plain paper or adhesive labels, with free envelopes. Not every postage service does it: [Pirate Ship](https://support.pirateship.com/en/articles/5261628-how-to-ship-government-documents) doesn't offer Certified Mail.",
          "**Make an account and enter both addresses.** Choose Certified Mail, and add a return receipt if you want a copy of the signature.",
          "**Pay, then print.** The service charges the postage and the Certified Mail fee (a bigger or heavier envelope costs more than a standard letter) and gives you the label, form or cover sheet to print.",
          "**Attach it.** Stick the label at the top of the envelope, right of your return address and above the recipient's address, or put the cover sheet in a window envelope so the addresses and barcode show through.",
          "**Mail it.** With postage and fees paid, you can put it in (not on) a mailbox or street collection box, or give it to your carrier ([DMM 503, 1.5.1](https://pe.usps.com/text/dmm300/503.htm)). Or hand it to a clerk at the counter, so USPS has it that day.",
          "**Keep the record.** Save the online receipt and the tracking number, and keep a copy of exactly what you sent.",
        ],
      },
      {
        id: "proof",
        h: "What proof you keep when you print at home",
        ps: [
          "At the counter you leave with a **postmarked receipt.** When you print at home, your proof is the service's online record and USPS tracking instead ([DMM 503, 1.10](https://pe.usps.com/text/dmm300/503.htm)). More on [what that record shows](/certified-mail-online#proof).",
          "**If a deadline matters,** hand the letter to a clerk instead of using a mailbox, since a mailbox letter may be postmarked days later ([Taxpayer Advocate Service](https://www.taxpayeradvocate.irs.gov/news/nta-blog/new-u-s-postal-service-rules-could-affect-whether-your-tax-filing-is-considered-on-time/2026/04/)). More on [when to use the counter instead](/how-to-send-certified-mail#online).",
          "Certified Mail doesn't prove what was inside the envelope, so keep a copy.",
        ],
      },
      {
        id: "skip",
        h: "Or skip the label",
        ps: [
          `No printer, or no time? ${BRAND} prints your letter and mails it by USPS Certified Mail, postage included. Type the letter or [upload a PDF](/send/letter?source=pdf), no account needed. More on [sending certified mail online](/certified-mail-online).`,
        ],
      },
    ],
    cta: {
      title: "Skip the label and the trip to the post office",
      primary: ["Send a certified letter", "/send/certified"],
      secondary: ["Ask your AI agent to send it", docsUrl("/quickstart")],
    },
    faqs: [
      ["Can I download PS Form 3800 and print it myself?", "No. A Certified Mail label only works with a unique number from USPS or an approved postage service, so a printout or photo of a form won't do. Pick up PS Form 3800 at a post office or order it from the USPS Postal Store at no charge, or print a label through an online postage service."],
      ["Do I need Label 3800-N for a letter?", "Not if the letter has the green PS Form 3800. Label 3800-N has no barcode and goes with a printed shipping label that already carries the Certified Mail barcode, mostly on packages. If your label service prints that kind of shipping label for a letter, add a 3800-N next to it."],
      ["Do I need a special printer or labels?", "You don't need a label printer. SimpleCertifiedMail prints on plain paper or adhesive labels from your own printer and supplies envelopes; Stamps.com prints onto Certified Mail forms it sells, or a label on any standard printer."],
      ["Is a printed label as good as PS Form 3800?", "As Certified Mail, yes: USPS accepts the approved forms and labels that online postage services print. The proof is different: you get the service's online record instead of a receipt postmarked by a clerk. A label you design yourself or copy from a template isn't allowed."],
      ["How much does a certified mail label cost?", `PS Form 3800 is free at post offices and from the USPS Postal Store; USPS charges the Certified Mail fee on top of postage (see [the USPS fees and what a letter costs in total](/certified-mail-cost)). Online services charge for their part: Stamps.com adds a monthly plan and sells its Certified Mail forms, and SimpleCertifiedMail charges one price per letter. With ${BRAND}, ${CERT} covers printing, the envelope, postage and the Certified Mail fee.`],
    ],
    sources: [
      ["USPS Domestic Mail Manual 503: Certified Mail (3.0), where to mail (1.5.1), forms and privately printed labels (1.7), receipts (1.10)", "https://pe.usps.com/text/dmm300/503.htm"],
      ["Taxpayer Advocate Service: new USPS postmark rules (April 2026)", "https://www.taxpayeradvocate.irs.gov/news/nta-blog/new-u-s-postal-service-rules-could-affect-whether-your-tax-filing-is-considered-on-time/2026/04/"],
      ["USPS: insurance and extra services (Certified Mail, Return Receipt)", "https://www.usps.com/ship/insurance-extra-services.htm"],
      ["USPS Postal Store: Certified Mail Receipt Forms (PS Form 3800)", "https://www.usps.com/store/product/certified-mail-receipt-forms-P_FORM_3800"],
      ["USPS Postal Store: Certified Mail Labels (Label 3800-N)", "https://www.usps.com/store/product/certified-mail-labels-P_FORM3800N"],
      ["USPS Notice 123: price list", "https://pe.usps.com/text/dmm300/Notice123.htm"],
      ["Stamps.com: USPS Certified Mail", "https://www.stamps.com/mail/certified-mail/"],
      ["Stamps.com: plans and pricing", "https://www.stamps.com/pricing/"],
      ["SimpleCertifiedMail: how it works", "https://www.simplecertifiedmail.com/how-it-works/"],
      ["Pirate Ship Support: How to ship government documents", "https://support.pirateship.com/en/articles/5261628-how-to-ship-government-documents"],
    ],
    sourceNote: "USPS rules checked November 24, 2026. The form drawings are our own simplified illustrations. Postage services change their features and prices; check each one's own page before you buy.",
  },
  {
    slug: "certified-mail-online",
    navLabel: "Send certified mail online",
    footer: "certified",
    kicker: "Certified mail",
    title: "Send certified mail online: two ways to skip the post office",
    metaTitle: "Send Certified Mail Online: Two Ways to Skip the Post Office",
    description: "How to send USPS Certified Mail online: print a label at home, or have a service print and mail your letter. What to check, what proof you keep, step by step.",
    lede: "Print the label yourself, or have the whole letter printed and mailed for you.",
    checked: "December 6, 2026",
    published: "2026-12-06",
    modified: "2026-12-25",
    card: { cat: "proof", date: "2026-12-06", art: "online", label: "Certified Online", blurb: "Two ways to send it without the post office, what to check before you pick a service, and what proof you keep." },
    answer: [
      "**Yes, you can send USPS Certified Mail online, without a trip to the post office.** There are two ways. Print the label at home through an online postage service, then mail the letter yourself. Or have a print-and-mail service print your letter and mail it by Certified Mail for you.",
      "Either way, the tracking number is USPS's, so you follow delivery at USPS Tracking. What changes is your proof of mailing: an online record instead of a receipt postmarked by a clerk.",
    ],
    sections: [
      {
        id: "certified",
        h: "First, what certified mail is",
        ps: [
          "Certified Mail is a USPS add-on for a letter. It gives you proof that you mailed it and a record of when it was delivered, or when delivery was attempted ([DMM 503, 3.1.1](https://pe.usps.com/text/dmm300/503.htm)). Add a return receipt to get the signature of whoever accepted it.",
          "People use it when they may later need to show a letter arrived, such as a cancellation, a notice to a landlord or a reply to the IRS. More on [what it proves, with examples](/what-is-certified-mail).",
        ],
      },
      {
        id: "usps",
        h: "Can you send certified mail on USPS.com?",
        ps: [
          "USPS's own extra-services page lists Certified Mail with the note \"Purchase at your Post Office\" ([USPS](https://www.usps.com/ship/insurance-extra-services.htm)). Its Click-N-Ship page, for printing postage online, doesn't mention Certified Mail ([USPS](https://www.usps.com/ship/online-shipping.htm)).",
          "USPS's rules do let you buy some extra services online ([DMM 503, 1.5.1](https://pe.usps.com/text/dmm300/503.htm)). Online, you buy it through an approved postage service that prints the barcode for you, or through a service that prints and mails the whole letter. **There's no USPS form to download and print yourself:** here's [why a homemade label won't work](/certified-mail-labels#why).",
        ],
      },
      {
        id: "ways",
        h: "The two ways to send it online",
        ps: [
          "**Print the label at home.** Online postage services such as [Stamps.com](https://www.stamps.com/pricing/) and [SimpleCertifiedMail](https://www.simplecertifiedmail.com/how-it-works/) sell Certified Mail. They charge the postage and the Certified Mail fee, then give you a label or form to print. You print the letter, put it in an envelope and drop it in a mailbox or give it to your carrier. Our [label guide](/certified-mail-labels#print) walks through it.",
          `**Have it printed and mailed for you.** You type or upload the letter, and a print-and-mail service prints it and mails it by Certified Mail. [LetterStream](https://www.letterstream.com/certified-mail/), for example, does this with a free account and keeps proof of mailing and delivery in it. ${BRAND} does it with no account.`,
          "Printing at home suits regular senders with a printer and envelopes. Print-and-mail suits a one-off letter, no printer, or sending from an AI agent. Our how-to [compares both with the post office](/how-to-send-certified-mail#ways).",
        ],
      },
      {
        id: "check",
        h: "What to check before you pick a service",
        ps: ["Online services differ in ways that matter for a letter you may need to prove. Ask these questions, whichever service you use:"],
        table: {
          head: ["Question", "Why it matters", BRAND],
          rows: [
            ["Do I print anything?", "Label services need a printer and paper, and often your own envelopes. Print-and-mail services do that part.", "No. We print the letter and mail it in a window envelope."],
            ["Do I need an account?", "Many services ask you to sign up before your first letter.", "No account, on the web or from an AI agent."],
            ["How do I give them the letter?", "Some services take typed text, some a file, some both.", `Type it (about 3 pages) or upload a PDF of up to ${LIMITS.pdfPages} pages.`],
            ["What does the price cover?", "Some label services add a monthly plan, and you may need your own paper and envelopes.", `${CERT} covers printing, the envelope, postage and the Certified Mail fee.`],
            ["Can I add a return receipt?", "It's the simple way to get the signature of whoever accepted it, if you may have to show who signed.", `Yes: ${RR} in total.`],
            ["When is it mailed?", "With a label, it's mailed when you drop it off. A print-and-mail service mails it after printing it.", "After a person reviews it and it's printed, so don't count on it going out the day you order."],
            ["What proof do I keep?", "Online, your proof is the service's record and USPS tracking, not a receipt postmarked by a clerk.", "USPS tracking on your order page, and our order record."],
            ["Can I add other USPS options?", "Restricted Delivery, Registered Mail and Adult Signature are separate USPS options. Some services sell them.", "No. Certified Mail, with or without a return receipt."],
          ],
        },
        after: [
          "These are questions, not a ranking. A label service can cost less per letter, and some offer more USPS options. If a lease, contract or notice says how to send it, do that.",
          "Not sure what to write? Browse [ready-made certified letters by situation](/use-cases).",
        ],
      },
      {
        id: "steps",
        h: `How to send certified mail online with ${BRAND}`,
        ps: ["Five steps on the web, with no account:"],
        numbered: true,
        after: [
          `**Write it or upload it.** On the [certified letter form](/send/certified), type the letter or upload a PDF of up to ${LIMITS.pdfPages} pages. A PDF of any page size is fitted to letter paper, with an address page added in front.`,
          `**Choose Certified, or Certified + return receipt.** Certified (${CERT}) gets you tracking and a delivery record. A return receipt (${RR}) adds the signature of whoever accepts it ([do you need one?](/certified-mail-vs-return-receipt)).`,
          "**Add both addresses.** The recipient has to be in the US, including US territories and APO/FPO/DPO. For Certified Mail, your return address has to be in the US too.",
          "**Check the print, then pay.** You see a preview of your letter as it will print before you pay. Add your email to hear from us when it's paid and when it's mailed.",
          "**A person reviews it, then it's mailed.** We print it and mail it by USPS Certified Mail. The tracking number appears on your order page once it's assigned; follow it at [USPS Tracking](https://tools.usps.com/go/TrackConfirmAction_input).",
        ],
      },
      {
        id: "proof",
        h: "What proof you get when you send it online",
        ps: [
          "At a post office counter, you leave with a receipt the clerk postmarks. Buy the postage online and, under USPS's rules, your record is an online printout from the service. It shows the Certified Mail number, the postage, both ZIP Codes and the mailing date you declared ([DMM 503, 1.10](https://pe.usps.com/text/dmm300/503.htm)).",
          `A print-and-mail service gives you its order record rather than a USPS mailing receipt; that's the case with ${BRAND}. Either way, USPS tracking shows its scans, usually including when the letter was accepted, and when it was delivered or delivery was attempted.`,
          "Certified Mail doesn't prove what was inside the envelope, so keep a copy of exactly what you sent.",
          "**Mailing on a deadline?** A letter ordered online is reviewed and printed before it's mailed, so don't count on it going out the day you order. If the date matters, here's [when to use the counter instead](/how-to-send-certified-mail#online).",
        ],
      },
    ],
    cta: {
      title: "Send a certified letter online, no account needed",
      primary: ["Send a certified letter", "/send/certified"],
      secondary: ["Ask your AI agent to send it", docsUrl("/quickstart")],
    },
    faqs: [
      ["Is it legit to send certified mail online?", "Yes, if the service sells real USPS Certified Mail. USPS's rules allow extra services to be bought online, and they describe the online receipt a postage service gives you ([DMM 503, 1.5.1 and 1.10](https://pe.usps.com/text/dmm300/503.htm)). Check that you get a USPS tracking number you can look up at [USPS Tracking](https://tools.usps.com/go/TrackConfirmAction_input)."],
      ["Do I need PS Form 3800 to send certified mail online?", "No. A label service creates the barcode and gives you a label to print. With a print-and-mail service, you don't handle a form or label at all. PS Form 3800 is what you use at the post office ([what it looks like](/certified-mail-labels#what))."],
      ["How much does it cost to send certified mail online?", `It depends on the service. Label services charge the USPS postage and Certified Mail fee, plus their own per-letter price or monthly plan; here's [what certified mail costs at the post office](/certified-mail-cost). With ${BRAND}, ${CERT} covers printing, the envelope, postage and the Certified Mail fee, or ${RR} with a return receipt.`],
      ["Can I send certified mail online to another country?", `No. USPS sells Certified Mail for domestic mail, which includes US territories and APO/FPO/DPO addresses ([DMM 503, 1.4](https://pe.usps.com/text/dmm300/503.htm)). With ${BRAND}, the recipient and the return address both have to be in the US for Certified Mail. From abroad, you can [send a regular letter](/send-a-letter-to-the-us-from-abroad).`],
      ["Can my AI agent send certified mail for me?", `Yes. AI agents like Claude can create a certified letter through ${BRAND}, and you approve and pay before anything is printed. See [how AI agents send mail](/can-ai-send-mail).`],
      ["Is certified mail sent online slower?", `Not in transit: Certified Mail travels like ordinary mail ([DMM 503, 3.1.1](https://pe.usps.com/text/dmm300/503.htm)), and First-Class Mail takes about [1 to 5 business days](/how-long-does-first-class-mail-take). The difference is the start: a letter printed for you is mailed after it's printed. ${BRAND} doesn't offer Express with Certified Mail.`],
    ],
    sources: [
      ["USPS Domestic Mail Manual 503: eligibility (1.4), buying extra services online (1.5.1), receipts (1.10), Certified Mail (3.1.1)", "https://pe.usps.com/text/dmm300/503.htm"],
      ["USPS: insurance and extra services (Certified Mail, Restricted Delivery, Adult Signature)", "https://www.usps.com/ship/insurance-extra-services.htm"],
      ["USPS: online shipping with Click-N-Ship", "https://www.usps.com/ship/online-shipping.htm"],
      ["USPS: mail and shipping services (First-Class Mail delivery times)", "https://www.usps.com/ship/mail-shipping-services.htm"],
      ["USPS Tracking", "https://tools.usps.com/go/TrackConfirmAction_input"],
      ["USPS Notice 123: price list", "https://pe.usps.com/text/dmm300/Notice123.htm"],
      ["Stamps.com: plans and pricing (Certified Mail)", "https://www.stamps.com/pricing/"],
      ["SimpleCertifiedMail: how it works", "https://www.simplecertifiedmail.com/how-it-works/"],
      ["SimpleCertifiedMail: pricing", "https://www.simplecertifiedmail.com/pricing/"],
      ["LetterStream: Certified Mail", "https://www.letterstream.com/certified-mail/"],
    ],
    sourceNote: "USPS rules checked December 6, 2026. Online services change their features and prices; check each one's own page before you buy.",
  },
  {
    // Certified-mail slate #5 (content-ops seo/2026-11-24-certified-mail-slate.md): "registered mail vs certified
    // mail" 3,600/mo at difficulty 0, "registered mail" 5,400/mo. Ledger: sources/registered-vs-certified-mail.md.
    // No USPS dollar fees on the page (Ryan's 2026-10-08 call for the hub); the price gap is stated as a ratio.
    slug: "registered-vs-certified-mail",
    navLabel: "Registered vs. certified mail",
    footer: "certified",
    kicker: "Certified mail",
    title: "Registered mail vs. certified mail: proof of delivery, or maximum security?",
    metaTitle: "Registered Mail vs. Certified Mail: Which One Do You Need?",
    description: "Certified Mail proves you sent a letter and whether it was delivered. Registered Mail is USPS's most secure, insured service for valuables. Compare the two.",
    lede: "Certified Mail is for proof. Registered Mail is for valuables.",
    checked: "December 8, 2026",
    published: "2026-12-08",
    modified: "2026-12-08",
    card: { cat: "proof", date: "2026-12-08", art: "regcert", label: "Registered vs Certified", blurb: "Proof of delivery or maximum security: what each one gives you, what it costs, and which one your letter needs." },
    answer: [
      "**For an ordinary letter you need proof of, send it certified. Use Registered Mail when what's inside is valuable.** Certified Mail gives you a mailing receipt and a USPS record of delivery.",
      "Registered Mail is USPS's most secure service. It's tracked with receipts from the counter to delivery and insured up to $50,000. But it costs at least about four times as much, and you have to hand it to a postal employee.",
    ],
    sections: [
      {
        id: "what",
        h: "First, what each one is",
        ps: [
          "Both are **extra services** you add to a letter or package sent by First-Class Mail or Priority Mail. Neither is a separate kind of mail, and neither changes the mail class. Certified Mail adds a record. Registered Mail adds records, insurance and secure handling.",
          "**Certified Mail** is about proof. You get [a mailing receipt and a record of delivery](https://pe.usps.com/text/dmm300/503.htm), so you can show you sent the letter and whether it was delivered. People use it for notices, disputes and letters to agencies. More on [what certified mail proves, with examples](/what-is-certified-mail).",
          "**Registered Mail** is about security. USPS calls it [the most secure service it offers](https://pe.usps.com/text/dmm300/503.htm): it uses a system of receipts to monitor the item from acceptance to delivery, and it includes insurance for items with a value. People use it for valuables and documents that would be costly to lose.",
        ],
      },
      {
        id: "side",
        h: "Registered vs. certified mail, side by side",
        ps: ["The same questions for each, from USPS's rules:"],
        table: {
          head: ["", "Certified Mail", "Registered Mail"],
          rows: [
            ["What it's for", "Proof you mailed it and whether it was delivered", "Protecting something valuable in transit"],
            ["How it's handled", "Like ordinary mail, with a delivery record", "Receipts at each step; kept apart from other mail in a secure area"],
            ["Insurance", "None (except what Priority Mail already includes)", "Included, up to $50,000. You must declare the full value"],
            ["Mailing receipt and delivery record", "Yes", "Yes"],
            ["Return receipt (the signature, sent to you)", "Can be added", "Can be added"],
            ["Where you mail it", "At a post office counter, or a mailbox if you don't need a postmarked receipt", "Handed to a postal employee, or a rural carrier (no collection box)"],
            ["Packaging rules", "None beyond the usual", "Sealed envelope; no padded, plastic or Tyvek mailers; strict tape rules"],
            ["To other countries", "No, domestic mail only (includes APO/FPO and US territories)", "Yes, for documents sent by First-Class Mail International"],
            ["USPS fee", "The lower of the two", "At least about 4 times the Certified Mail fee, more for higher declared values"],
            ["Common uses", "Landlord notices, cancellations, payment demands, replies to the IRS", "Jewelry, coins, stock certificates, original documents with a cash value"],
          ],
        },
        after: [
          "**In one line:** if you need proof a letter was delivered, send it certified. If you need what's inside to be protected and insured, send it registered.",
          "These are common choices, not rules: if a lease, contract, law or notice names the method, use that one. Browse [ready-made certified letters by situation](/use-cases).",
        ],
      },
      {
        id: "secure",
        h: "Why Registered Mail is the most secure",
        ps: [
          "USPS's mail manual says registered items are [handled separately](https://pe.usps.com/text/imm/immc3_007.htm) from all other mail and kept in a secure area with restricted access. Each item carries a red **Label 200**, and receipts follow it from acceptance to delivery ([DMM 503, 2.1](https://pe.usps.com/text/dmm300/503.htm)).",
          "That security comes with rules. You must hand it to a postal employee at a post office, or to your carrier on a rural route. It can't go in a collection box or a street mailbox. The envelope must be securely sealed, and tape must be the kind that visibly damages the envelope if removed. Padded envelopes and plastic, glossy or Tyvek mailers aren't accepted, and clerks aren't allowed to help you seal it ([DMM 503, 2.1.1 and 2.3](https://pe.usps.com/text/dmm300/503.htm)).",
          "You also declare the item's **full value**. The insurance and the fee are based on it, up to $50,000. Something with no value can still be registered, but without insurance.",
        ],
      },
      {
        id: "when",
        h: "When Registered Mail is worth it",
        ps: [
          "**It's worth it when losing the item would cost you money.** Jewelry, coins, bonds and other originals with a cash value are the classic cases. It's also the one of the two that works abroad: USPS sells Registered Mail for documents sent by First-Class Mail International ([IMM 332](https://pe.usps.com/text/imm/immc3_008.htm)). Certified Mail is for domestic mail only, which includes military (APO/FPO) addresses and US territories ([DMM 503, Exhibit 1.4.2](https://pe.usps.com/text/dmm300/503.htm)).",
          "**For a letter, Certified Mail usually does the job.** A notice, a cancellation or a reply to an agency has no cash value to insure. What matters is showing it was delivered. Certified Mail gives you that for a fraction of the price, and you can [add a return receipt](/certified-mail-vs-return-receipt) to get the signature.",
          "**From our research:** we checked gym-contract law in all 50 states and DC. For cancelling in the cooling-off window, Tennessee's law names only registered mail, and Louisiana's names registered mail or delivering it in person ([see the state-by-state table](/gym-cancellation-laws-by-state)). When a law names the method like that, use it.",
        ],
      },
      {
        id: "how",
        h: "How to send each one",
        ps: [
          "**Registered Mail:** take the sealed letter or package to a post office counter. Tell the clerk you want Registered Mail and declare the full value. Keep the receipt: its number tracks the item.",
          `**Certified Mail:** buy it at the counter with PS Form 3800, print a label through an online postage service and mail it yourself, or have a service print and mail the letter for you. Here's [how to send certified mail, step by step](/how-to-send-certified-mail). ${BRAND} mails certified letters for ${CERT}, or ${RR} with a return receipt. We don't offer Registered Mail.`,
        ],
      },
    ],
    cta: {
      title: "Send a certified letter without the post office",
      primary: ["Send a certified letter", "/send/certified"],
      secondary: ["Ask your AI agent to send it", docsUrl("/quickstart")],
    },
    faqs: [
      ["Is registered mail faster than certified mail?", "No. Neither service is meant to speed up delivery, and USPS doesn't publish a separate delivery time for either. Both are added to a mail class like First-Class Mail or Priority Mail. If speed matters, choose a faster mail class."],
      ["Can I put registered mail in a mailbox?", "No. Registered Mail has to be handed to a postal employee at a post office, or to a rural carrier on a rural route ([DMM 503, 2.1.3](https://pe.usps.com/text/dmm300/503.htm)). Certified Mail can go in a mailbox with the postage and fees on it, but then you don't get a receipt postmarked by a clerk."],
      ["Does registered mail come with a return receipt?", "Not automatically. You can add a return receipt to either Registered Mail or Certified Mail at the time of mailing, to get the recipient's signature sent to you."],
      ["Is registered mail more legally valid than certified mail?", "Neither is more valid in general. What counts is the method a law, contract or notice names. Some name certified mail, some registered, some accept either. We print and mail letters and don't give legal advice; if you're not sure, check the document or ask a professional."],
      [`Can I send registered mail with ${BRAND}?`, `No. We send letters by USPS Certified Mail, with or without a return receipt. For Registered Mail, go to a post office counter.`],
    ],
    sources: [
      ["USPS Domestic Mail Manual 503: domestic eligibility (Exhibit 1.4.2), delivery options (1.5.1), Registered Mail (2.0), Certified Mail (3.0)", "https://pe.usps.com/text/dmm300/503.htm"],
      ["USPS International Mail Manual 331: Registered Mail description and handling", "https://pe.usps.com/text/imm/immc3_007.htm"],
      ["USPS International Mail Manual 332: Registered Mail availability", "https://pe.usps.com/text/imm/immc3_008.htm"],
      ["USPS: insurance and extra services (Registered Mail, Certified Mail)", "https://www.usps.com/ship/insurance-extra-services.htm"],
      ["USPS Notice 123: price list (effective October 4, 2026)", "https://pe.usps.com/text/dmm300/Notice123.htm"],
    ],
  },
  {
    // USPS dollar fees ARE on this page (Ryan lifted the hub's 2026-10-08 rule for it on 2026-12-13). Every fee is
    // from Notice 123 effective 2026-10-04; recheck it when USPS changes prices and bump `checked` (ledger:
    // sources/certified-mail-cost.md).
    slug: "certified-mail-cost",
    navLabel: "Certified mail cost",
    footer: "certified",
    kicker: "Certified mail",
    title: "How much does certified mail cost in 2026? $6.37 for a one-ounce letter",
    metaTitle: "How Much Does Certified Mail Cost? USPS Fees for 2026",
    description: "Certified Mail costs $5.55 plus postage: $6.37 for a 1-ounce letter. A return receipt adds $2.91 or $4.65. The USPS fees, and what changes the total.",
    lede: "The USPS fees, what a letter costs in total by weight, and what makes it cost more.",
    checked: "December 25, 2026",
    published: "2026-12-13",
    modified: "2026-12-25",
    card: { cat: "proof", date: "2026-12-13", art: "cost", label: "Certified Mail Cost", blurb: "The USPS fees for a certified letter, what a typical one costs in total, and what pushes the price up." },
    answer: [
      "**A one-ounce certified letter costs $6.37 at the post office: $0.82 First-Class postage plus the $5.55 Certified Mail fee.** That's USPS's price list effective October 4, 2026.",
      "A return receipt adds $2.91 for an emailed copy or $4.65 for the green card by mail, so $9.28 or $11.02 in total. That's before printing, the envelope and, for a postmarked receipt, a trip to the counter.",
    ],
    sections: [
      {
        id: "what",
        h: "First, what you're paying for",
        ps: [
          "Certified Mail is an add-on to an ordinary letter. You pay normal postage for the letter, then the Certified Mail fee on top ([DMM 503, 3.1.1](https://pe.usps.com/text/dmm300/503.htm)).",
          "The fee buys proof. You get a mailing receipt and a tracking number. USPS keeps a record of when the letter was delivered, or when delivery was attempted. It doesn't make the letter faster, and it doesn't insure it. More on [what certified mail proves, with examples](/what-is-certified-mail).",
        ],
      },
      {
        id: "fees",
        h: "USPS certified mail fees for 2026",
        ps: ["From USPS's price list, [Notice 123](https://pe.usps.com/text/dmm300/Notice123.htm), effective October 4, 2026. Each fee is per letter and is added to postage."],
        table: {
          head: ["What you pay for", "USPS price", "What it is"],
          rows: [
            ["First-Class postage, 1 oz letter", "$0.82 with a stamp ($0.78 metered)", "The letter itself. Required for every certified letter"],
            ["Each extra ounce", "About $0.29 more ($1.11 for 2 oz, $1.40 for 3 oz, $1.69 for 3.5 oz)", "A heavier letter. Over 3.5 oz, it pays large-envelope prices"],
            ["Certified Mail fee", "$5.55", "Mailing receipt, tracking and a delivery record"],
            ["Return receipt, emailed", "$2.91", "Who signed and when, sent to you by email"],
            ["Return receipt, green card (PS Form 3811)", "$4.65", "The same, signed on a card mailed back to you"],
            ["Certified Mail Restricted Delivery", "$14.35, in place of the $5.55 fee", "Delivered only to the person named, or their authorized agent"],
            ["Certified Mail Adult Signature Required", "$14.35, in place of the $5.55 fee", "Delivered only to someone 21 or older. Priority Mail only, not First-Class"],
          ],
        },
        after: [
          "**The Certified Mail fee is the same everywhere.** USPS lists one $5.55 fee, with no lower price for businesses. What differs from one way of sending to another is the postage, the printing and any service fee on top.",
          "PS Form 3800, the green sticker and receipt you fill in at the counter, is free. Here's [what each part of the form is for](/certified-mail-labels).",
        ],
      },
      {
        id: "totals",
        h: "What a certified letter costs in total",
        ps: [`A one-ounce letter, sent each way. ${BRAND}'s price includes printing (up to about 3 typed pages, or a PDF of up to ${LIMITS.pdfPages} pages), the envelope, postage and every USPS fee.`],
        table: {
          head: ["", "At the post office", BRAND],
          rows: [
            ["Certified Mail", "$6.37 ($0.82 + $5.55)", CERT],
            ["Certified Mail + return receipt", "$9.28 emailed ($0.82 + $5.55 + $2.91), or $11.02 for the green card", RR],
            ["Also on you", "Printing, the envelope, and a trip to the counter if you want a postmarked receipt", "Nothing: we print and mail it"],
            ["What you keep", "A receipt the clerk postmarks, and USPS tracking", "USPS tracking on your order page, and our order record"],
            ["Common uses", "Any certified letter, if you have a printer and a post office nearby", "A one-off notice, cancellation or reply to the IRS when you'd rather not go"],
          ],
        },
        after: [
          "**In one line:** the post office is cheapest if you already have a printer and a counter nearby. You pay more with a service, and in return you skip the printing, the envelope and the trip.",
          "These are common choices, not rules: if a lease, contract or notice names a method, use it. Browse [ready-made certified letters by situation](/use-cases).",
        ],
      },
      {
        id: "by-weight",
        h: "Certified mail cost by weight",
        ps: ["Find your letter's weight and the options you want. Each total is USPS postage plus the $5.55 Certified Mail fee, and the return receipt fee where shown, from [Notice 123](https://pe.usps.com/text/dmm300/Notice123.htm), effective October 4, 2026."],
        table: {
          head: ["What you're mailing", "Certified Mail", "+ emailed return receipt", "+ green card return receipt"],
          rows: [
            ["Letter, 1 oz", "$6.37", "$9.28", "$11.02"],
            ["Letter, 2 oz", "$6.66", "$9.57", "$11.31"],
            ["Letter, 3 oz", "$6.95", "$9.86", "$11.60"],
            ["Letter, 3.5 oz (the letter limit)", "$7.24", "$10.15", "$11.89"],
            ["Large envelope, 1 oz", "$7.24", "$10.15", "$11.89"],
            ["Large envelope, 4 oz", "$8.11", "$11.02", "$12.76"],
            ["Priority Mail Flat Rate Envelope", "$19.45", "$22.36", "$24.10"],
          ],
        },
        after: [
          "**Large envelopes** (flats, like an unfolded 9×12 envelope) pay more postage than letters: $1.69 for the first ounce and about $0.29 for each ounce after. **Priority Mail** uses the retail Flat Rate Envelope price, $13.90. Any envelope works for Certified Mail; you don't need a special one.",
        ],
      },
      {
        id: "more",
        h: "What makes certified mail cost more",
        ps: [
          "**Weight.** Postage goes up by about $0.29 with each ounce, up to 3.5 oz for a letter. Weigh it at home, or let the clerk do it. A letter over 3.5 oz pays large-envelope prices ([DMM 101, 1.1](https://pe.usps.com/text/dmm300/101.htm)), which start at $1.69 for the first ounce ([Notice 123](https://pe.usps.com/text/dmm300/Notice123.htm)).",
          "**A return receipt.** It adds $2.91 or $4.65, and you have to buy it when you mail the letter ([DMM 503, 6.1.1](https://pe.usps.com/text/dmm300/503.htm)). Here's [when a return receipt is worth it](/certified-mail-vs-return-receipt).",
          "**Restricted delivery or an adult signature.** USPS lists each as its own Certified Mail price, $14.35, in place of the $5.55 fee: about two and a half times the regular fee. Here's [how restricted delivery works](/certified-mail-restricted-delivery). Adult Signature works only with Priority Mail ([DMM 503, Exhibit 1.4.1](https://pe.usps.com/text/dmm300/503.htm)).",
          "**A faster mail class.** Certified Mail also works with Priority Mail, but not with Priority Mail Express ([DMM 503, Exhibit 1.4.1](https://pe.usps.com/text/dmm300/503.htm)). A Priority Mail Flat Rate Envelope costs $13.90 at retail, so $19.45 with Certified Mail. Certified Mail itself doesn't speed anything up.",
        ],
      },
      {
        id: "pay",
        h: "How you pay the fees",
        ps: [
          "At a post office counter, the clerk weighs the letter and you pay the postage and fees together. You can also pay with stamps, including Forever stamps, and drop the letter in a mailbox ([DMM 503, 1.3 and 1.5.1](https://pe.usps.com/text/dmm300/503.htm)). Then you don't get a receipt postmarked by a clerk.",
          "Online label services charge the postage and the fee for you, plus their own price or monthly plan. Our step-by-step guide covers [the three ways to send it](/how-to-send-certified-mail#ways).",
        ],
      },
    ],
    cta: {
      title: `Send a certified letter for ${CERT}, all in`,
      primary: ["Send a certified letter", "/send/certified"],
      secondary: ["Ask your AI agent to send it", docsUrl("/quickstart")],
    },
    faqs: [
      ["How much is certified mail with a return receipt?", "At the post office, a one-ounce letter costs $9.28 with an emailed return receipt, or $11.02 with the green card: $0.82 postage, the $5.55 Certified Mail fee and the return receipt fee ($2.91 or $4.65). Prices are from USPS's list effective October 4, 2026."],
      ["Can I pay for certified mail with Forever stamps?", "Yes. USPS lets you pay extra service fees with ordinary postage stamps ([DMM 503, 1.3](https://pe.usps.com/text/dmm300/503.htm)). Add enough stamps for the postage and the fees, then put the letter in (not on) a mailbox or give it to your carrier. You won't get a postmarked receipt that way."],
      ["How much is a certificate of mailing?", "$2.45 per letter for PS Form 3817, on top of postage, so $3.27 for a one-ounce stamped letter. For three or more pieces at once, the firm sheet (PS Form 3665) costs $0.75 per piece listed. It proves the day you mailed the letter, not delivery. Certified Mail, at $5.55, also records delivery. Here's [how a certificate of mailing works](/certificate-of-mailing)."],
      ["Is certified mail cheaper online?", "The Certified Mail fee is the same: USPS lists one $5.55 fee. Metered postage is a little lower ($0.78 for one ounce instead of $0.82 with a stamp), but online services add their own price or plan. A print-and-mail service also covers printing and the envelope."],
      ["Does a longer letter cost more?", `At the post office, only if it weighs more: postage goes up by about $0.29 an ounce. With ${BRAND}, the price is the same for a typed letter of up to about 3 pages, or a PDF of up to ${LIMITS.pdfPages} pages.`],
      ["Does certified mail cost more than regular mail?", "Yes, $5.55 more per letter. A one-ounce First-Class letter costs $0.82 with a stamp; sent certified, it costs $6.37. A return receipt adds $2.91 or $4.65 on top."],
      ["Can you send certified mail with UPS or FedEx?", "No. Certified Mail is a USPS service, so UPS and FedEx don't sell it. They offer their own signature options, which aren't the same thing: some laws on mailing legal notices call for Certified Mail or Registered Mail by name ([DMM 503, 7.1.1](https://pe.usps.com/text/dmm300/503.htm)). If a law, lease or contract says certified mail, send it through USPS."],
      ["Is there overnight certified mail?", "No. Certified Mail can't be added to Priority Mail Express, USPS's fastest service. The fastest way to send it certified is Priority Mail: $13.90 for a Flat Rate Envelope plus the $5.55 fee, $19.45 in total ([DMM 503, Exhibit 1.4.1](https://pe.usps.com/text/dmm300/503.htm); [Notice 123](https://pe.usps.com/text/dmm300/Notice123.htm))."],
      ["How much does it cost to send a large envelope certified?", "A large envelope (a flat) costs $1.69 in postage for the first ounce, plus about $0.29 for each extra ounce, then the $5.55 Certified Mail fee: $7.24 for one ounce, or $8.11 for four ounces. PS Form 3800 is free."],
      ["When do USPS prices change?", "USPS changes its prices from time to time and publishes the current list as Notice 123. The fees on this page are from the list effective October 4, 2026. Check the current list before you mail."],
    ],
    sources: [
      ["USPS Notice 123: price list (effective October 4, 2026): First-Class Mail letters and flats, Priority Mail Flat Rate Envelope, Extra Services and Fees (including Certificate of Mailing)", "https://pe.usps.com/text/dmm300/Notice123.htm"],
      ["USPS Domestic Mail Manual 101: letter-size weight limit (1.1)", "https://pe.usps.com/text/dmm300/101.htm"],
      ["USPS Domestic Mail Manual 503: paying fees (1.3), where to mail (1.5.1), eligibility (Exhibit 1.4.1), Certified Mail (3.1.1), Return Receipt (6.1.1), USPS Tracking and laws that name Certified Mail (7.1.1), Adult Signature (8.1)", "https://pe.usps.com/text/dmm300/503.htm"],
    ],
    sourceNote: "USPS fees checked December 25, 2026, against the price list effective October 4, 2026. USPS changes its prices from time to time; check its current list before you mail.",
  },
  {
    // Slate #8 (sendpaper-content seo/2026-11-24-certified-mail-slate.md, 3b). Ledger: sources/certified-mail-to-po-box.md;
    // QA qa/certified-mail-to-po-box.md. This page owns the PO box answer and who signs at a box; the how-to's PO box
    // FAQ is a sentence + link here (rule 14). The 15-day hold, counter steps and deadline advice live in the hub and
    // how-to: here they're one line + a link.
    slug: "certified-mail-to-po-box",
    navLabel: "Certified mail to a PO box",
    footer: "certified",
    kicker: "Certified mail",
    title: "Can you send certified mail to a PO box? Yes, and here's who signs for it",
    metaTitle: "Can You Send Certified Mail to a PO Box? Yes. Here's How",
    description: "Yes, Certified Mail can go to a PO box. USPS usually leaves a notice in the box, and whoever collects the box's mail signs for it at the counter.",
    lede: "It works like any certified letter. The signature usually happens at the counter.",
    checked: "December 19, 2026",
    published: "2026-12-19",
    modified: "2026-12-19",
    card: { cat: "proof", date: "2026-12-19", art: "pobox", label: "Certified to a PO Box", blurb: "Yes, it works. What USPS leaves in the box, who can sign for the letter, and how to address it." },
    answer: [
      "**Yes. Certified Mail can go to a PO box, the same as to a street address.** The difference is where it's signed for, because USPS doesn't leave a certified letter in the box unsigned.",
      "Instead, USPS usually leaves a notice in the box. Whoever collects the box's mail brings it to the counter and signs for the letter.",
    ],
    sections: [
      {
        id: "why",
        h: "First, why a PO box works differently",
        ps: [
          "**Certified Mail** gives you a USPS record of delivery that includes the recipient's signature ([DMM 503, 3.1.1](https://pe.usps.com/text/dmm300/503.htm)). More on [what certified mail proves, with examples](/what-is-certified-mail).",
          "USPS's rule is that the recipient signs and prints their name **before** the letter is handed over ([DMM 508, 1.1.7](https://pe.usps.com/text/dmm300/508.htm)). A PO box is a locked box inside a post office, with nobody standing there to sign. So the signature happens at the counter instead.",
        ],
      },
      {
        id: "happens",
        h: "What happens after you mail it",
        ps: ["Here's the path a certified letter takes to a PO box:"],
        numbered: true,
        after: [
          "**The letter reaches the post office that holds the box.** You address it like any other letter (see [how to address it](/certified-mail-to-po-box#address) below).",
          "**USPS puts a notice in the box instead of the letter.** For mail that needs a signature, USPS says it leaves a delivery notice in the box, and the box holder goes to the counter to sign ([USPS](https://www.usps.com/manage/po-boxes.htm)).",
          "**Someone collects it and signs** (see [who can sign](/certified-mail-to-po-box#who)). That signature is USPS's delivery record, and it's what a [return receipt](/certified-mail-vs-return-receipt) sends you.",
          "**If nobody collects it, it comes back to you**, like any unclaimed certified letter. Here's [what happens after you mail one](/how-to-send-certified-mail#after).",
        ],
      },
      {
        id: "who",
        h: "Who can sign for certified mail at a PO box",
        ps: [
          "The box belongs to the person who signed the box application, or to the company or group they signed for ([DMM 508, 4.1.2](https://pe.usps.com/text/dmm300/508.htm)). Anyone else allowed to pick up its mail must be listed on that application, **PS Form 1093** ([DMM 508, 4.2.1](https://pe.usps.com/text/dmm300/508.htm)).",
          "**Restricted Delivery** narrows this to one person. It's an add-on you buy when you mail the letter, and the letter must be addressed to a person by name, not a company ([DMM 503, 3.2.2](https://pe.usps.com/text/dmm300/503.htm)). Then only that person, or an agent they authorized in writing, can sign ([DMM 508, 1.1.8](https://pe.usps.com/text/dmm300/508.htm)). More on [how restricted delivery works](/certified-mail-restricted-delivery).",
        ],
        table: {
          head: ["", "Certified Mail", "Certified Mail with Restricted Delivery"],
          rows: [
            ["Who usually signs", "The box holder or someone listed on the box application. At a company box, often whoever collects its mail", "Only the named person, or an agent they authorized in writing"],
            ["Who it can be addressed to", "A person or a business", "A person, by name"],
            ["How others are allowed", "Listed on the box application (PS Form 1093)", "The recipient files PS Form 3801 or a letter with the post office"],
            ["Common uses", "A debt validation request, a complaint or a cancellation sent to a company's PO box", "A notice that must reach one specific person"],
            [`With ${BRAND}`, `Yes: ${CERT}, or ${RR} with a return receipt`, "Not offered"],
          ],
        },
        after: [
          "**In one line:** an ordinary certified letter is usually signed for by whoever collects the box's mail, which may not be the person you named. Add Restricted Delivery when one named person must sign.",
          "These are common choices, not rules: if a contract, law or notice says how to send it, do that. Browse [ready-made certified letters by situation](/use-cases).",
        ],
      },
      {
        id: "address",
        h: "How to address certified mail to a PO box",
        ps: [
          "Put the box number on the line right above the city, state and ZIP Code ([DMM 508, 4.1.4](https://pe.usps.com/text/dmm300/508.htm)). USPS's format for that line is **PO BOX** and the number ([Publication 28, 281](https://pe.usps.com/text/pub28/28c2_036.htm)). Use the PO box or a street address, not both ([USPS](https://pe.usps.com/text/dmm100/addressing-mail.htm)). Here's a made-up example:",
        ],
        template: "EXAMPLE COLLECTIONS LLC\nATTN DISPUTES DEPARTMENT\nPO BOX 1234\nSPRINGFIELD IL 62705-1234",
        after: [
          "**Use exactly the address the recipient gave you.** A company may list different PO boxes for payments, disputes and legal notices. Send it to the one for your purpose, or it may reach the wrong department.",
          "**An address like \"123 Main St #456\" may be a PO box too.** Some post offices let box holders use the post office's street address, with the box number after a # sign ([DMM 508, 4.5.4](https://pe.usps.com/text/dmm300/508.htm)). Send it exactly as written.",
          "**Check your return address.** If nobody collects the letter, that's where it comes back to.",
        ],
      },
      {
        id: "deadline",
        h: "If you're up against a deadline",
        ps: [
          "**You control when you mail it, not when someone checks the box.** The letter can wait at the counter for days before anyone signs. So check whether your deadline counts the day you mail it or the day it's received; the contract, law or notice usually says.",
          "Either way, mail early and keep your proof of mailing. Here's [how to get a postmarked receipt, and how online services compare](/how-to-send-certified-mail#online).",
          "**From our orders:** as of December 19, 2026, more than 60% of the certified letters our customers had sent went to a PO box.",
        ],
      },
      {
        id: "send",
        h: "How to send it",
        ps: [
          "Send it the way you'd send any certified letter, with the PO box as the address. Here's [how to send certified mail, step by step](/how-to-send-certified-mail).",
          `**With ${BRAND}:** type the PO box on the street address line, like "PO Box 1234". We check the address against USPS address data before you pay, then print your letter and mail it by Certified Mail for ${CERT}, or ${RR} with a return receipt.`,
        ],
      },
    ],
    cta: {
      title: "Send a certified letter to a PO box",
      primary: ["Send a certified letter", "/send/certified"],
      secondary: ["Ask your AI agent to send it", docsUrl("/quickstart")],
    },
    faqs: [
      ["What kind of mail can't go to a PO box?", "Almost anything sent through USPS, including Certified Mail, can be addressed to a PO box. Packages from other carriers like UPS or FedEx are the usual problem. Some post offices let box holders get them using the post office's street address and the box number ([USPS](https://www.usps.com/manage/po-boxes.htm))."],
      ["Does certified mail to a PO box take longer?", "Getting it to the post office takes the same time as any certified letter. What can add days is the wait for someone to check the box and sign for it at the counter."],
      ["Can I add a return receipt when I send to a PO box?", "Yes. You buy it when you mail the letter, the same as for a street address. It sends you the signature collected at pickup. More on [how return receipts work](/certified-mail-vs-return-receipt)."],
      ["What if nobody ever picks it up?", "USPS holds it, then sends it back to your return address ([DMM 508, 1.1.7](https://pe.usps.com/text/dmm300/508.htm)). Whether an unclaimed letter still counts as notice depends on the contract or law, not on USPS. Keep the returned envelope unopened with your records."],
      ["Is a PO box a valid address for a legal notice?", "It depends on what the contract, law or notice says. If it names an address, use that one, even if it's a PO box. We print and mail letters and don't give legal advice; if you're not sure, check the document or ask a professional."],
      [`Can I send certified mail to a PO box with ${BRAND}?`, `Yes. Enter the PO box as the street address. We check the address before you pay, for ${CERT}, or ${RR} with a return receipt.`],
    ],
    sources: [
      ["USPS Domestic Mail Manual 503: Certified Mail (3.1.1), Restricted Delivery addressee (3.2.2)", "https://pe.usps.com/text/dmm300/503.htm"],
      ["USPS Domestic Mail Manual 508: accountable mail delivery (1.1.7), Restricted Delivery agents (1.1.8), PO Box customers and PS Form 1093 (4.1.2, 4.2.1), PO box addressing (4.1.4), street addressing (4.5.4)", "https://pe.usps.com/text/dmm300/508.htm"],
      ["USPS: PO Boxes (signature deliveries, street addressing, other carriers)", "https://www.usps.com/manage/po-boxes.htm"],
      ["USPS Publication 28, 281: Post Office box addresses", "https://pe.usps.com/text/pub28/28c2_036.htm"],
      ["USPS: addressing mail", "https://pe.usps.com/text/dmm100/addressing-mail.htm"],
    ],
    sourceNote: "USPS rules checked December 19, 2026. USPS changes its rules from time to time; check its current pages before you mail.",
  },
  {
    // Slate #10b (Ryan, 2026-12-19: "let's make restricted delivery the next article"). Ledger
    // sources/certified-mail-restricted-delivery.md, QA qa/certified-mail-restricted-delivery.md. This page owns
    // Restricted Delivery; the PO box page keeps its short RD paragraph + table and links here (rule 14). USPS fees
    // stay on /certified-mail-cost (link only). We don't sell Restricted Delivery: the page says so.
    slug: "certified-mail-restricted-delivery",
    navLabel: "Certified mail restricted delivery",
    footer: "certified",
    kicker: "Certified mail",
    title: "Certified mail restricted delivery: only the person you name, or their agent, can sign",
    metaTitle: "Certified Mail Restricted Delivery: Who Can Sign for It",
    description: "Restricted Delivery means only the person named on a certified letter, or their authorized agent, can sign for it. Who counts, how to buy it, when to use it.",
    lede: "Ordinary certified mail can usually be signed by whoever answers. This add-on narrows it to one person.",
    checked: "December 22, 2026",
    published: "2026-12-22",
    modified: "2026-12-25",
    card: { cat: "proof", date: "2026-12-22", art: "restricted", label: "Restricted Delivery", blurb: "Only the person you name, or their agent, can sign. Who counts, how to buy it, and when it's worth it." },
    answer: [
      "**With Restricted Delivery, only the person you name on a certified letter can sign for it, or an agent they authorized** ([DMM 503, 3.2.2](https://pe.usps.com/text/dmm300/503.htm)). Without it, a family member, a coworker or a front desk can usually sign.",
      "It's a USPS add-on you buy when you mail the letter, at a post office or from some online postage services. The letter must be addressed to a person by name, not a company.",
    ],
    sections: [
      {
        id: "first",
        h: "First, who signs for ordinary certified mail",
        ps: [
          "**Certified Mail** gives you a USPS record of when your letter was delivered, including the signature of whoever accepted it ([DMM 503, 3.1.1](https://pe.usps.com/text/dmm300/503.htm)). More on [what certified mail proves, with examples](/what-is-certified-mail).",
          "That signature doesn't have to be the addressee's. USPS's general rule is that mail can go to an employee, a competent family member, or anyone authorized to represent the addressee ([DMM 508, 1.4.1](https://pe.usps.com/text/dmm300/508.htm)). At an office, a receptionist or the mailroom may sign. At home, it may be another family member.",
          "**Restricted Delivery** is how you take that choice away. You decide who may sign, and USPS delivers only to them or someone they authorized.",
        ],
      },
      {
        id: "compare",
        h: "Certified Mail vs. Certified Mail Restricted Delivery",
        ps: ["Same letter, same tracking. The difference is who may sign:"],
        table: {
          head: ["", "Certified Mail", "Certified Mail Restricted Delivery"],
          rows: [
            ["Who can sign", "Usually anyone at the address who accepts mail: a family member, an employee, a front desk", "Only the named person, or an agent they authorized in writing"],
            ["Who it can be addressed to", "A person or a company", "A person, by name"],
            ["If they're not there", "Someone else may sign; otherwise USPS leaves a notice", "USPS leaves a notice; the named person or their agent picks it up"],
            ["Where to buy it", "A post office, or an online service", "When you mail it: at a post office, or from some online postage services"],
            ["Common uses", "Disputes, cancellations, notices to a company, replies to an agency", "A notice that one specific person must receive, such as a personal notice sent to a shared address or a busy office"],
          ],
        },
        after: [
          "**In one line:** use plain Certified Mail when anyone at the address can accept the letter for the person or company you're writing to. Add Restricted Delivery when one named person must sign.",
          "These are common choices, not rules: if a contract, law or notice says how to send it, do that. Browse [ready-made certified letters by situation](/use-cases).",
        ],
      },
      {
        id: "who",
        h: "Who can sign for a restricted delivery letter",
        ps: ["USPS delivers a restricted letter only to the addressee or someone the addressee authorized in writing. It may ask for ID ([DMM 508, 1.1.8](https://pe.usps.com/text/dmm300/508.htm)). The same section lists who else counts:"],
        after: [
          "**An agent the addressee authorized.** Someone who often gets restricted mail can file **PS Form 3801**, or a letter to the postmaster, naming an agent ([DMM 508, 1.1.8](https://pe.usps.com/text/dmm300/508.htm)). The authorization must say it covers restricted delivery mail. If no standing authorization is on file, the addressee can authorize an agent on the delivery notice, **PS Form 3849**, and the agent signs on its back.",
          "**A parent or guardian**, for a minor or a person under guardianship.",
          "**An authorized person at a government office**, for officials of the executive, legislative and judicial branches, under the agency's own procedures.",
          "**An authorized agent at a large organization.** USPS says mail for executives and famous people normally goes to an agent authorized to sign for it.",
          "**The unit's mail clerk**, for a military commander addressed by name and title, if the clerk is named on DD Form 285.",
          "**The warden or a designee**, for an inmate, when the inmate's own signature can't be obtained.",
          "**Everyone named, together**, when a letter is addressed to two or more people. And for a letter to one person \"in care of\" another, either of them may sign.",
        ],
      },
      {
        id: "notthere",
        h: "What happens if the person isn't there",
        ps: [
          "**Nobody outside that list can take it for them.** In an apartment building or a hotel, a certified letter without Restricted Delivery can go to whoever receives mail for the building. That shortcut doesn't apply when the sender restricted delivery ([DMM 508, 1.1.7](https://pe.usps.com/text/dmm300/508.htm)).",
          "Instead, USPS leaves a notice. If nobody picks the letter up or asks for redelivery, it goes back to the sender after 15 days ([DMM 508, 1.1.7](https://pe.usps.com/text/dmm300/508.htm)). Here's [what happens after you mail a certified letter](/how-to-send-certified-mail#after).",
          "**Sending to a PO box?** It works the same way: only the named person or their agent can sign at the counter. More on [who signs at a PO box](/certified-mail-to-po-box#who).",
        ],
      },
      {
        id: "buy",
        h: "How to send a letter with Restricted Delivery",
        ps: ["Buy Restricted Delivery **when you mail the letter**: USPS's rules offer it at the time of mailing, not afterwards ([DMM 503, 1.4.1 and 3.2.2](https://pe.usps.com/text/dmm300/503.htm)). Some online postage services let you add it to a Certified Mail label. At a post office:"],
        numbered: true,
        after: [
          "**Address the letter to a person by name.** USPS requires the addressee to be \"an individual (natural person) specified by name\" ([DMM 503, 3.2.2](https://pe.usps.com/text/dmm300/503.htm)). You can add the company on the next line.",
          "**Fill in the Certified Mail form, PS Form 3800, and tick its Restricted Delivery box.** The form is free at the counter. Here's [what each part of the form is for](/certified-mail-labels).",
          "**Tell the clerk you want Restricted Delivery,** or write \"Restricted Delivery\" on the envelope above the address and to the right of the return address ([DMM 503, 3.2.2](https://pe.usps.com/text/dmm300/503.htm)).",
          "**Adding a return receipt? Tick the restricted delivery box on that form too.** On the green card, PS Form 3811, that box tells USPS restricted delivery applies ([DMM 503, 3.2.2](https://pe.usps.com/text/dmm300/503.htm)). The receipt then shows you who signed.",
          "**Pay the fee and keep your receipt.** USPS lists Certified Mail Restricted Delivery as its own price, which takes the place of the regular Certified Mail fee; you still pay postage. The current fees are on our [certified mail cost](/certified-mail-cost) page.",
        ],
      },
      {
        id: "adult",
        h: "Adult Signature Restricted Delivery is a different service",
        ps: [
          "The names are close, but it isn't the same thing. **Adult Signature Restricted Delivery** limits delivery to the named person or their agent, who must also be 21 or older. If they aren't 21, USPS returns it ([DMM 503, 8.1.1](https://pe.usps.com/text/dmm300/503.htm)).",
          "USPS says it isn't sold at post office counters. You add it to a qualifying shipping label bought online ([USPS](https://www.usps.com/ship/insurance-extra-services.htm)). With Certified Mail it only works on Priority Mail ([DMM 503, Exhibit 1.4.1](https://pe.usps.com/text/dmm300/503.htm)), so for an everyday letter, Certified Mail Restricted Delivery is the one you want.",
          "Restricted Delivery also comes with a few other USPS services, such as Registered Mail and insurance over $500 ([USPS](https://www.usps.com/ship/insurance-extra-services.htm)). Here's [how registered and certified mail differ](/registered-vs-certified-mail).",
        ],
      },
      {
        id: "sendpaper",
        h: `Can you get Restricted Delivery with ${BRAND}?`,
        ps: [
          `**No. ${BRAND} doesn't offer Restricted Delivery.** We print your letter and mail it by Certified Mail for ${CERT}, or ${RR} with a return receipt. Anyone who usually accepts mail at the address can sign.`,
          "If one named person must sign, buy Restricted Delivery at a post office, using the steps above, or from an online postage service that offers it.",
        ],
      },
    ],
    cta: {
      title: "Send a certified letter without the post office",
      primary: ["Send a certified letter", "/send/certified"],
      secondary: ["Ask your AI agent to send it", docsUrl("/quickstart")],
    },
    faqs: [
      ["What does restricted delivery mean on certified mail?", "Only the person named on the letter, or an agent they authorized in writing, can sign for it. Without it, someone else at the address, such as a family member or an employee, can usually sign."],
      ["Can someone else sign for restricted delivery mail?", "Only people USPS allows. The main one is an agent the addressee authorized in writing, on PS Form 3801, a letter to the postmaster or the delivery notice. A parent or guardian can sign for a minor. A few others can too, such as an authorized person at a government office or a military unit."],
      ["Can I send restricted delivery to a company?", "Not to the company itself. The letter must be addressed to a person by name. You can add the company on the next line. At a large organization, an agent the person authorized may still sign."],
      ["Do I need a return receipt with restricted delivery?", "No, they're separate. Restricted Delivery controls who signs, and a [return receipt](/certified-mail-vs-return-receipt) shows you who did. If you buy both, tick the restricted delivery box on the return receipt form too."],
      ["Can I add restricted delivery after I mail the letter?", "USPS's rules offer it at the time of mailing, not afterwards. So decide before you mail it."],
      ["How much does restricted delivery cost?", "USPS lists Certified Mail Restricted Delivery as its own price, higher than the regular Certified Mail fee, plus postage. We list the current fee on our [certified mail cost](/certified-mail-cost) page."],
      [`Can ${BRAND} send certified mail with restricted delivery?`, `No. We send Certified Mail, with or without a return receipt, but not Restricted Delivery. For that, mail it at a post office, or use an online postage service that offers it.`],
    ],
    sources: [
      ["USPS Domestic Mail Manual 503: extra services at mailing (1.4.1), Certified Mail (3.1.1), Certified Mail Restricted Delivery (3.2.2), Adult Signature (8.1.1)", "https://pe.usps.com/text/dmm300/503.htm"],
      ["USPS Domestic Mail Manual 508: accountable mail delivery (1.1.7), Restricted Delivery (1.1.8), delivery to others (1.4.1)", "https://pe.usps.com/text/dmm300/508.htm"],
      ["USPS: insurance and extra services (Restricted Delivery, Adult Signature Restricted Delivery)", "https://www.usps.com/ship/insurance-extra-services.htm"],
    ],
    sourceNote: "USPS rules checked December 22, 2026. USPS changes its rules from time to time; check its current pages before you mail.",
  },
  {
    // Certified slate #11 (sendpaper-content seo/2026-11-24-certified-mail-slate.md, 3b). Ledger:
    // sources/certificate-of-mailing.md; QA qa/certificate-of-mailing.md. Owns the certificate of mailing (PS 3817)
    // topic. No USPS dollar fee here (the fees live on /certified-mail-cost, which got a FAQ with the $2.45);
    // Certified Mail details are a line + link to the hub and how-to (rule 14).
    slug: "certificate-of-mailing",
    navLabel: "Certificate of mailing",
    footer: "certified",
    kicker: "Proof of mailing",
    title: "Certificate of mailing: USPS proof you mailed it, not that it arrived",
    metaTitle: "Certificate of Mailing (PS Form 3817): How to Get One",
    description: "A USPS certificate of mailing (PS Form 3817) proves the day you mailed a letter, not delivery. What the form shows, how to get one, and when to send certified.",
    lede: "A postmarked slip from the post office counter. It proves the day you mailed it, and nothing after that.",
    checked: "December 25, 2026",
    published: "2026-12-25",
    modified: "2026-12-25",
    card: { cat: "proof", date: "2026-12-25", art: "postmark", label: "Proof of Mailing", blurb: "What a certificate of mailing proves, how to get one at the counter, and when certified mail is the better choice." },
    answer: [
      "**A certificate of mailing proves the day you handed a letter to USPS. It doesn't prove the letter arrived.** It's a small form, PS Form 3817, that a post office clerk postmarks and hands back to you ([DMM 503, 5.1.1](https://pe.usps.com/text/dmm300/503.htm)).",
      "You get it at a post office counter when you mail the letter, for a small fee on top of postage. There's no tracking and no delivery record. If you need to show the letter was delivered, send it by [certified mail](/what-is-certified-mail) instead.",
    ],
    sections: [
      {
        id: "first",
        h: "First, what a certificate of mailing proves",
        ps: [
          "**An ordinary stamped letter leaves you with no record.** Its postmark goes on the envelope, and the recipient has the envelope. Nothing you keep shows when you sent it, or that you sent it at all.",
          "A certificate of mailing gives you that record. You fill in the sender's and recipient's names and addresses on PS Form 3817. You hand it to the clerk with the letter, and the clerk postmarks the form with the date and hands it back. That postmarked form is your receipt ([DMM 503, 5.1.1](https://pe.usps.com/text/dmm300/503.htm)).",
          "USPS sums it up as \"show that you sent the item when you say you did\" ([USPS](https://www.usps.com/ship/insurance-extra-services.htm)). It shows that a letter addressed to that person was mailed on that date. It doesn't show what was inside, and it doesn't follow the letter after that.",
          "**USPS doesn't keep a copy.** If you lose the form, there's nothing to look up ([DMM 503, 5.1.1](https://pe.usps.com/text/dmm300/503.htm)). Keep it with your copy of the letter.",
        ],
      },
      {
        id: "form",
        h: "PS Form 3817, part by part",
        ps: [
          "The form is one small page. You can pick one up at the counter, or print a blank one from USPS: [PS Form 3817 (PDF)](https://about.usps.com/forms/ps3817.pdf). Fill it in with a typewriter, a computer or a ballpoint pen in ink ([DMM 503, 5.1.3](https://pe.usps.com/text/dmm300/503.htm)). The same form works for international mail.",
        ],
        figure: {
          svg: PS3817_SVG,
          file: "ps-form-3817-certificate-of-mailing-parts",
          alt: "Drawing of PS Form 3817, Certificate of Mailing. On the left: the title, a line saying the certificate provides evidence that mail has been presented to USPS for mailing, four lines under From for the sender's name and address (1), and four lines under To for the recipient's name and address (2). On the right: a box where you put stamps or meter postage to pay the fee (3), and a Postmark Here area where the clerk postmarks the form with the date (4).",
          caption: "PS Form 3817, simplified (illustration, not a usable form). Numbers match the list below.",
        },
        numbered: true,
        after: [
          "**From:** your name and address, the same as the return address on your envelope.",
          "**To:** the recipient's name and address, exactly as they appear on the envelope. You can also add a reference, such as an invoice or order number ([DMM 503, 5.1.3](https://pe.usps.com/text/dmm300/503.htm)).",
          "**The fee box.** You pay the certificate's fee by putting stamps or meter postage here. The fee is per letter and comes on top of the letter's postage ([DMM 503, 5.1.2](https://pe.usps.com/text/dmm300/503.htm)).",
          "**Postmark Here.** The clerk postmarks the form with the date you mailed the letter. That postmark is what makes it proof, so don't leave the counter without it.",
        ],
      },
      {
        id: "how",
        h: "How to get a certificate of mailing",
        ps: ["**You have to get it when you mail the letter, at the post office.** USPS says it's \"only available at your Post Office\" and \"only at the time of mailing\" ([USPS](https://www.usps.com/ship/insurance-extra-services.htm)). On a rural route, your carrier can take the letter and the fee and bring the postmarked form back on the next trip ([DMM 503, 5.1.5](https://pe.usps.com/text/dmm300/503.htm)). At the counter:"],
        numbered: true,
        after: [
          "**Address and stamp your letter as usual.** A certificate of mailing works with First-Class Mail and Priority Mail, among others ([DMM 503, Exhibit 1.4.1](https://pe.usps.com/text/dmm300/503.htm)). An ordinary letter with a stamp is fine.",
          "**Fill in one PS Form 3817 per letter.** Put your address under From and the recipient's under To. You can get up to two certificates at a time this way ([DMM 503, 5.1.1](https://pe.usps.com/text/dmm300/503.htm)).",
          "**Hand the letter and the form to the clerk, and pay the fee.** Don't drop the letter in a mailbox: the certificate is only issued when you present the letter.",
          "**Get the form back, postmarked.** Check that the date is on it before you leave.",
          "**Keep it somewhere safe.** It's your only copy. If you need another one later, bring the original back to a post office with a second form marked \"Duplicate\" and pay the copy fee ([DMM 503, 5.1.4](https://pe.usps.com/text/dmm300/503.htm)).",
        ],
      },
      {
        id: "many",
        h: "Mailing three or more letters at once",
        ps: [
          "For three or more pieces at one time, USPS uses a firm sheet, **PS Form 3665**, instead of separate 3817s. You list every piece on the sheet, the clerk postmarks it ([DMM 503, 5.1.1–5.1.3](https://pe.usps.com/text/dmm300/503.htm)), and you pay a smaller fee per piece listed ([Notice 123](https://pe.usps.com/text/dmm300/Notice123.htm)). Under 50 pieces and 50 pounds, take it to a post office counter. Bigger or electronic batches go to a Business Mail Entry Unit ([DMM 503, 5.1.6](https://pe.usps.com/text/dmm300/503.htm)).",
          "**A Certificate of Bulk Mailing (PS Form 3606-D) is different.** It only shows how many pieces of the same weight you mailed. It doesn't show that any piece went to a particular address ([DMM 503, 5.2.1](https://pe.usps.com/text/dmm300/503.htm)). If you need proof for each recipient, use 3817 or 3665.",
          "The fees for PS Form 3817 and PS Form 3665 are on our [certified mail cost](/certified-mail-cost) page.",
        ],
      },
      {
        id: "vs",
        h: "Certificate of mailing vs. certified mail",
        ps: ["These two get mixed up all the time. Both give you a postmarked receipt. Only one follows the letter to the door:"],
        table: {
          head: ["", "Certificate of mailing", "Certified Mail"],
          rows: [
            ["What it proves", "The date you handed USPS a letter addressed to that person", "The date you mailed it, and when it was delivered or delivery was attempted"],
            ["Tracking number", "No", "Yes"],
            ["Delivery record and signature", "No", "Yes. USPS records the delivery, and you can add a return receipt to see who signed"],
            ["Your receipt", "PS Form 3817, postmarked by the clerk", "The PS Form 3800 receipt, postmarked by the clerk, or an online record"],
            ["Where to get it", "At the post office, when you mail it", "A post office, an online label service, or a print-and-mail service"],
            ["USPS fee", "Less than half the Certified Mail fee", "The higher of the two"],
            ["Common uses", "When a contract or agency asks only for proof of mailing, a routine reply, your own record of the day you mailed something", "Disputes, cancellations, notices to a landlord or company, replies to the IRS"],
          ],
        },
        after: [
          "Current USPS fees for both are on our [certified mail cost](/certified-mail-cost) page.", "**In one line:** a certificate of mailing proves you sent it; certified mail proves you sent it and whether it arrived. If the other side could say \"we never got it\", send it certified.",
          "These are common choices, not rules: if a lease, contract, court or agency tells you how to send something, do that. Browse [ready-made certified letters by situation](/use-cases).",
        ],
      },
      {
        id: "enough",
        h: "When a certificate of mailing isn't enough",
        ps: [
          "**When you'll need to show the letter arrived.** A certificate of mailing has no delivery record at all ([DMM 503, 5.1.1](https://pe.usps.com/text/dmm300/503.htm)). Certified Mail gives you one. Here's [what certified mail proves, with examples](/what-is-certified-mail).",
          "**With the IRS.** Say the IRS says it never got a tax document you mailed. Unless you have direct proof it arrived, the regulation gives you a presumption of delivery in three cases. One is registered mail. Another is certified mail with a postmarked sender's receipt. The third is a private delivery service the IRS has designated. \"No other evidence of a postmark or of mailing\" raises that presumption ([26 CFR 301.7502-1(e)(2)](https://www.law.cornell.edu/cfr/text/26/301.7502-1)). So a certificate of mailing doesn't. The rule covers documents, not payments.",
          "**When a deadline is close.** A certificate of mailing does show the date you mailed it, which helps if only the mailing date matters. If you also need a record of whether it arrived, here's [what to do when a deadline is tight](/how-to-send-certified-mail#online).",
        ],
      },
      {
        id: "sendpaper",
        h: `Can you get a certificate of mailing with ${BRAND}?`,
        ps: [
          `**No. ${BRAND} doesn't offer certificates of mailing.** USPS issues them at the Post Office, when you hand over the letter. We print your letter and mail it by First-Class Mail for ${LETTER}.`,
          `If you need proof, send it by Certified Mail for ${CERT}, or ${RR} with a return receipt. Your order page shows the USPS tracking number. USPS Tracking shows the letter's scans, usually including when USPS accepted it and when it was delivered or delivery was attempted. You don't get a USPS mailing receipt from us, so if you need a receipt postmarked by a clerk, for example for the IRS, mail it at a post office counter.`,
        ],
      },
    ],
    cta: {
      title: "Need a record of delivery? Send it certified, no trip to the post office",
      primary: ["Send a certified letter", "/send/certified"],
      secondary: ["Ask your AI agent to send it", docsUrl("/quickstart")],
    },
    faqs: [
      ["What is a certificate of mailing?", "A USPS receipt that proves you mailed a letter on a certain date. You fill in PS Form 3817 with the sender's and recipient's addresses, and a post office clerk postmarks it when you mail the letter. It doesn't track the letter or prove delivery."],
      ["Does a certificate of mailing prove delivery?", "No. It only proves USPS received the letter from you on that date. USPS keeps no delivery record for it. For a delivery record, use [certified mail](/what-is-certified-mail)."],
      ["Can I get a certificate of mailing online?", "No. USPS says it's only available at your Post Office, at the time of mailing. You can print a blank PS Form 3817 from USPS's website, but a postal employee still has to postmark it when you mail the letter."],
      ["Can I get a certificate of mailing after I mail the letter?", "No. USPS only issues it at the time of mailing, so decide before you drop the letter off. Once you have one, you can get a duplicate later by bringing the original back to a post office."],
      ["How much is a certificate of mailing?", "A small USPS fee per letter, on top of postage, less than half the Certified Mail fee. The current fee is on our [certified mail cost](/certified-mail-cost) page."],
      ["Is a certificate of mailing the same as certified mail?", "No. Both give you a postmarked receipt, but only Certified Mail has a tracking number and a record of delivery. A certificate of mailing proves you sent it; certified mail also shows whether it arrived."],
      ["Do I need a certificate of mailing with certified mail?", "No. Certified Mail already comes with a mailing receipt: the PS Form 3800 receipt the clerk postmarks ([DMM 503, 3.1.1](https://pe.usps.com/text/dmm300/503.htm))."],
      ["What if I lose my certificate of mailing?", "USPS doesn't keep a copy, so it can't be replaced from USPS's records. A duplicate needs the original. Keep the form with your copy of the letter."],
      ["Does a certificate of mailing work for the IRS?", "It shows when you mailed a document. But under the IRS regulation it isn't evidence that the document arrived. Short of direct proof of delivery, that presumption comes only with registered mail, certified mail with a postmarked sender's receipt, or a designated private delivery service ([26 CFR 301.7502-1(e)(2)](https://www.law.cornell.edu/cfr/text/26/301.7502-1)). This isn't tax advice: follow the instructions on your notice or form."],
      [`Can ${BRAND} send a letter with a certificate of mailing?`, `No. USPS issues certificates at the Post Office, when you hand over the letter. ${BRAND} can send your letter by Certified Mail instead, with USPS tracking.`],
    ],
    sources: [
      ["USPS Domestic Mail Manual 503: eligibility (Exhibit 1.4.1), Certified Mail (3.1.1), Certificates of Mailing (5.1), Certificate of Bulk Mailing (5.2)", "https://pe.usps.com/text/dmm300/503.htm"],
      ["USPS: insurance and extra services (Certificate of Mailing)", "https://www.usps.com/ship/insurance-extra-services.htm"],
      ["USPS: PS Form 3817, Certificate of Mailing (PDF)", "https://about.usps.com/forms/ps3817.pdf"],
      ["USPS Notice 123: price list (effective October 4, 2026), Certificate of Mailing fees", "https://pe.usps.com/text/dmm300/Notice123.htm"],
      ["26 CFR 301.7502-1: timely mailing treated as timely filing (IRS), paragraph (e)(2)", "https://www.law.cornell.edu/cfr/text/26/301.7502-1"],
    ],
    sourceNote: "USPS rules checked December 25, 2026. USPS changes its rules from time to time; check its current pages before you mail. This page isn't legal or tax advice.",
  },
  {
    // Plan after certified mail, #2 (content-ops seo/2026-12-26-content-plan-after-certified.md): "how long does a
    // letter take to mail" 6,600/mo, "how long does first class mail take" 2,900/mo. Owns the delivery-time question.
    // Every time is USPS's own figure, never a Sendpaper measurement. Postmark and deadline advice stays on the
    // how-to (rule 14): one sentence + link. The Sunday-rule drawing uses only USPS's two published examples.
    slug: "how-long-does-first-class-mail-take",
    navLabel: "How long First-Class Mail takes",
    footer: "basics",
    kicker: "Delivery times",
    title: "How long does a letter take to arrive? 1 to 5 business days by First-Class Mail",
    metaTitle: "How Long Does First-Class Mail Take? 1 to 5 Business Days",
    description: "USPS First-Class Mail takes about 1 to 5 business days. See what decides the time, how Sundays and holidays count, and how to look up your own ZIP Codes.",
    lede: "USPS's own range for a stamped letter, what moves it from one day to five, and how to check yours.",
    checked: "December 27, 2026",
    published: "2026-12-27",
    modified: "2026-12-27",
    card: { cat: "documents", date: "2026-12-27", art: "clock", label: "Delivery Times", blurb: "About 1 to 5 business days for a letter. What decides the number, how Sundays and holidays count, and how to look up your own." },
    answer: [
      "**A letter sent by USPS First-Class Mail takes about 1 to 5 business days to arrive.** USPS's published range for letters and postcards is \"1–5 days\" ([USPS](https://www.usps.com/ship/mail-shipping-services.htm)). It's an estimate: USPS says delivery time is not guaranteed ([USPS](https://www.usps.com/service-standards/)).",
      "Most mail is aimed at the short end. USPS says almost 70 percent of First-Class Mail has a delivery target of three days or less, and none has a target of more than five ([USPS fact sheet](https://about.usps.com/what/strategic-plans/service-standard-changes/assets/service-standard-changes-fact-sheet.pdf)).",
      "**Why business days?** USPS's five days are counted days, not always calendar days: it delivers on Saturdays, but leaves some Sundays and holidays out of the count. For a letter going coast to coast, USPS's lookup tool can show a date 6 or 7 days after you mail it.",
    ],
    sections: [
      {
        id: "first",
        h: "First, what First-Class Mail is",
        ps: [
          "**First-Class Mail is ordinary mail: a letter with a stamp on it.** It covers postcards, letters in small envelopes up to 3.5 ounces, and large envelopes up to 13 ounces ([USPS](https://www.usps.com/ship/mail-shipping-services.htm)). A birthday card, a bill payment and a letter to your landlord all travel this way. One stamp covers about 4 sheets of paper: see [how many pages you can mail with one stamp](/how-many-pages-can-you-mail-with-one-stamp).",
          "**It has no tracking.** USPS says most of its services include tracking, except First-Class Mail. You can get a delivery record by adding a service such as [Certified Mail](/what-is-certified-mail) ([USPS](https://www.usps.com/ship/mail-shipping-services.htm)).",
          "So when people ask how long the mail takes, they usually mean First-Class Mail. The faster USPS services cost more and are built around packages.",
        ],
      },
      {
        id: "compare",
        h: "First-Class Mail vs. the faster USPS services",
        ps: ["Three USPS services are commonly used for a letter. Here's how long each one takes:"],
        table: {
          head: ["", "First-Class Mail", "Priority Mail", "Priority Mail Express"],
          rows: [
            ["What it is", "Ordinary stamped mail", "A faster service, sold mainly for packages. A letter can go in a Flat Rate Envelope", "USPS's fastest domestic service"],
            ["Delivery time", "About 1 to 5 business days", "2 to 3 days in most cases", "1 to 3 days"],
            ["Guaranteed?", "No", "No money-back guarantee", "Money-back guarantee to most US addresses, with exceptions"],
            ["USPS tracking", "No, unless you add a service such as Certified Mail", "Included", "Included"],
            ["Common uses", "Personal letters, cards, thank-you notes, routine paperwork", "A document that should arrive within a few days, with tracking", "Something urgent that has to arrive by a set date"],
            [`With ${BRAND}`, `Letters ${LETTER}, postcards from ${POSTCARD}`, `Called Express: add ${EXPRESS} to a letter or postcard`, "Not offered"],
          ],
        },
        after: [
          "Sources: USPS's [mail services comparison](https://www.usps.com/ship/mail-shipping-services.htm), [Priority Mail](https://www.usps.com/ship/priority-mail.htm) and [Priority Mail Express](https://www.usps.com/ship/priority-mail-express.htm) pages.",
          "**Certified Mail doesn't make a letter faster.** It's an add-on that gives you a tracking number and a delivery record. USPS handles a certified letter in transit as ordinary mail ([DMM 503, 3.1.1](https://pe.usps.com/text/dmm300/503.htm)), so it travels on the same delivery targets. It has to be signed for, so the delivery itself can take longer if nobody is there. Here's [what certified mail proves](/what-is-certified-mail).",
          "These are common choices, not rules: if a lease, contract, court or agency tells you how to send something, do that.",
        ],
      },
      {
        id: "decides",
        h: "What decides whether it's 2 days or 5",
        ps: [
          "**Distance, measured between ZIP Codes.** USPS sets a delivery target, which it calls a service standard, for pairs of 5-digit ZIP Codes. It's the expected number of days after USPS accepts the letter ([USPS FAQ](https://about.usps.com/what/strategic-plans/service-standard-changes/assets/service-standard-changes-faqs.pdf)). USPS describes its targets for a stamped letter this way:",
        ],
        after: [
          "**Same USPS processing region, mailed within 50 miles of the facility that postmarks it: a 2-day target.**",
          "**Same region, mailed from farther out: a 3-day target.** USPS adds a day for mail that enters its network far from a regional processing facility.",
          "**Anywhere else in the US: a target of up to 5 days.** No First-Class Mail has a target of more than five.",
          "**These are targets, not dates.** USPS's range starts at 1 day, but the shortest target it describes for a stamped letter is 2 days. Its lookup tool can show a day more than the target, and the time of day you mail matters. Go by the tool.",
          "**Town or country doesn't change it.** USPS says the targets \"do not depend on whether an area is urban or rural\". What counts is how far the place you mail from is from a processing facility ([USPS fact sheet](https://about.usps.com/what/strategic-plans/service-standard-changes/assets/service-standard-changes-fact-sheet.pdf)).",
        ],
      },
      {
        id: "lookup",
        h: "How to look up your own letter",
        ps: [
          "**USPS goes by ZIP Codes and processing regions, not state lines, so you can't tell from a map.** Look it up instead:",
        ],
        numbered: true,
        after: [
          "**Open USPS's [Service Commitments](https://postcalc.usps.com/ServiceCommitments) tool.** It's free and needs no account.",
          "**Enter the ZIP Code you're mailing from, the ZIP Code you're mailing to, and the date and time you'll mail it.**",
          "**Find the First-Class Mail letters line in the results**, or the cards line for a postcard. Each line shows an expected delivery date. If you see two dates, plan on the later one. The tool already allows for Sundays and holidays.",
        ],
      },
      {
        id: "weekend",
        h: "Sundays and holidays: when they don't count",
        ps: [
          "**Mail a letter on a Saturday and the Sunday isn't counted.** USPS's rule: \"If you send mail on a Saturday or the day before a holiday, the Sunday or holiday is not included in the expected delivery time\" ([USPS](https://www.usps.com/service-standards/)). USPS gives this example for a letter with a 3-day target:",
        ],
        figure: {
          svg: SUNDAY_RULE_SVG,
          file: "first-class-mail-delivery-time-sunday-rule",
          alt: "Chart of USPS's example for a letter with a 3-day delivery standard. Top row: mailed Friday, Saturday is day 1, Sunday is day 2, and the letter is expected Monday, day 3. Bottom row: mailed Saturday, Sunday is not counted, Monday is day 1, Tuesday is day 2, and the letter is expected Wednesday, day 3. The same applies to a holiday when you mail the day before it.",
          caption: "USPS's example of the Sunday rule, drawn as a calendar (our illustration).",
        },
        after: [
          "**Mailed Friday: expected Monday.** Saturday and Sunday both count.",
          "**Mailed Saturday: expected Wednesday.** Sunday is skipped, so the three days are Monday, Tuesday and Wednesday.",
          "**Mailed the day before a holiday: the holiday is skipped the same way.** USPS lists the holidays it observes on its [holiday calendar](https://about.usps.com/newsroom/events/).",
          "**On the holiday itself, regular mail isn't delivered.** On Labor Day 2026, for example, USPS closed its Post Offices and resumed regular mail delivery the next day ([USPS](https://about.usps.com/newsroom/national-releases/2026/0824-usps-to-close-for-labor-day-on-sept-7.htm)).",
          "**If the last day lands on a Sunday or a holiday, expect it the next delivery day.** From our lookups on December 27, 2026: USPS's tool never gave a Sunday date for a letter. New York to San Francisco, mailed on a Tuesday, came back as the following Monday, six days later.",
        ],
      },
      {
        id: "clock",
        h: "When the clock starts",
        ps: [
          "**The days are counted from when USPS accepts the letter, not from when you seal the envelope.** A letter dropped in a blue box after the last pickup waits there until the next one.",
          "The postmark can be later still. USPS says some mail no longer reaches a processing facility on the day it's mailed, so the postmark date \"will not necessarily match\" the day you dropped it off ([USPS](https://about.usps.com/what/strategic-plans/service-standard-changes/)). If a deadline depends on the date, here's [what to do when a deadline is tight](/how-to-send-certified-mail#online).",
        ],
      },
      {
        id: "track",
        h: "Can you see where a letter is?",
        ps: [
          "**Not with a regular stamped letter.** First-Class Mail has no tracking number, so there's nothing to look up.",
          "**The person receiving it may get a preview.** If they've signed up for USPS's free [Informed Delivery](https://www.usps.com/manage/informed-delivery.htm) service, USPS emails them grayscale pictures of the address side of letters on their way. It only covers letters that go through USPS's sorting machines, and USPS says a letter may not arrive the same day as its picture.",
          "**If you need to know it arrived, send it certified.** You get a tracking number, and USPS keeps a record of the delivery. Compare [certified mail with and without a return receipt](/certified-mail-vs-return-receipt), or browse [ready-made letters by situation](/use-cases).",
        ],
      },
      {
        id: "sendpaper",
        h: `How long a letter takes with ${BRAND}`,
        ps: [
          `**Add the time to print it.** ${BRAND} prints your letter or postcard and mails it for you, so the count starts when we hand it to USPS, not when you pay. A person checks every piece before it prints, and we usually hand mail to USPS within one business day of payment.`,
          `From there it's USPS's time: about 1 to 5 business days by First-Class Mail, which is how a ${LETTER} letter travels. Express sends it by USPS Priority Mail instead, which USPS says takes 2 to 3 days in most cases, and it comes with a USPS tracking number. Express can't be combined with Certified Mail.`,
          "Your order page shows each step. If you give us your email, we write when the order is paid and again when it's mailed. USPS can't confirm the delivery of a regular letter, so for that, send it certified.",
        ],
      },
    ],
    cta: {
      title: "Skip the trip to the mailbox: we print and mail your letter",
      primary: ["Send a letter", "/send/letter"],
      secondary: ["Send a postcard", "/send/postcard"],
    },
    faqs: [
      ["How long does a letter take to mail?", "About 1 to 5 business days by USPS First-Class Mail, counted from when USPS accepts it. USPS says almost 70 percent of all First-Class Mail has a target of three days or less. The time is an estimate, not a guarantee."],
      ["How long does a letter take within the same city or state?", "USPS's target is 2 or 3 days when both addresses are in the same USPS processing region: 2 if you mail within 50 miles of the processing facility, 3 from farther out. USPS goes by ZIP Codes and regions, not city or state lines. Its tool can show a day more, so check [Service Commitments](https://postcalc.usps.com/ServiceCommitments)."],
      ["How long does a letter take to cross the country?", "USPS's target is up to 5 days: it says no First-Class Mail has a target of more than five. On the calendar it can be longer. When we looked up New York to San Francisco in USPS's [Service Commitments](https://postcalc.usps.com/ServiceCommitments) tool on December 27, 2026, the expected date was 6 days after a Tuesday or Friday mailing and 7 days after a Saturday mailing. Look up your own ZIP Codes there."],
      ["Does mail get delivered on Saturday?", "Yes. USPS says customers get delivery \"6 and sometimes 7 days per week\" ([USPS fact sheet](https://about.usps.com/what/strategic-plans/service-standard-changes/assets/service-standard-changes-fact-sheet.pdf)), and its Service Commitments tool gives Saturday dates for letters. Sunday is the day USPS leaves out when you mail on a Saturday."],
      ["Is First-Class Mail delivery guaranteed?", "No. USPS says delivery time is not guaranteed. Priority Mail Express comes with a money-back guarantee, to most US addresses and with exceptions."],
      ["Does First-Class Mail have tracking?", "No. USPS says most of its services include tracking, except First-Class Mail. To get a tracking number and a delivery record on a letter, add a service such as [Certified Mail](/what-is-certified-mail)."],
      ["Is Priority Mail faster than First-Class Mail?", "Often, mostly over long distances. USPS says Priority Mail takes 2 to 3 days in most cases, against about 1 to 5 business days for First-Class Mail, and it includes tracking. For a nearby address the two can have the same expected date. Neither comes with a money-back guarantee."],
      ["How long does certified mail take?", "The same as the mail it's added to: about 1 to 5 business days on a First-Class letter. USPS handles Certified Mail in transit as ordinary mail ([DMM 503, 3.1.1](https://pe.usps.com/text/dmm300/503.htm)). What it adds is tracking and a delivery record, not speed."],
      ["Do postcards take longer than letters?", "No. Postcards are First-Class Mail too, and USPS lists the same delivery time for postcards and letters: about 1 to 5 business days."],
      ["What if my letter hasn't arrived?", "First look up the expected date for your two ZIP Codes in USPS's [Service Commitments](https://postcalc.usps.com/ServiceCommitments) tool, using the day it was mailed. It can be a day or two past five days once Sundays and holidays are left out. If that date has passed, USPS takes Missing Mail search requests starting 7 days from mailing ([USPS](https://www.usps.com/help/missing-mail.htm)). A regular letter has no tracking number, so there's nothing to look up before then."],
      [`How long does a letter take with ${BRAND}?`, "A person checks every piece before it prints, and we usually hand mail to USPS within one business day of payment. After that it's USPS First-Class Mail, about 1 to 5 business days. Express goes by USPS Priority Mail, which USPS says takes 2 to 3 days in most cases."],
    ],
    sources: [
      ["USPS: mail and shipping services compared (First-Class Mail 1–5 days, tracking, Priority Mail, Priority Mail Express)", "https://www.usps.com/ship/mail-shipping-services.htm"],
      ["USPS: Transit Time Map and the Sundays and holidays rule", "https://www.usps.com/service-standards/"],
      ["USPS: Service Standard Changes fact sheet (updated April 25, 2025; PDF)", "https://about.usps.com/what/strategic-plans/service-standard-changes/assets/service-standard-changes-fact-sheet.pdf"],
      ["USPS: Changes in Service Standards FAQs (updated February 9, 2026; PDF)", "https://about.usps.com/what/strategic-plans/service-standard-changes/assets/service-standard-changes-faqs.pdf"],
      ["USPS: Service Standard Changes (postmarks and postal possession)", "https://about.usps.com/what/strategic-plans/service-standard-changes/"],
      ["USPS: Service Commitments tool", "https://postcalc.usps.com/ServiceCommitments"],
      ["USPS: Priority Mail", "https://www.usps.com/ship/priority-mail.htm"],
      ["USPS: Priority Mail Express", "https://www.usps.com/ship/priority-mail-express.htm"],
      ["USPS Domestic Mail Manual 503: Certified Mail (3.1.1)", "https://pe.usps.com/text/dmm300/503.htm"],
      ["USPS: Informed Delivery", "https://www.usps.com/manage/informed-delivery.htm"],
      ["USPS: holidays and events calendar", "https://about.usps.com/newsroom/events/"],
      ["USPS news release, August 24, 2026: closed in observance of Labor Day", "https://about.usps.com/newsroom/national-releases/2026/0824-usps-to-close-for-labor-day-on-sept-7.htm"],
      ["USPS: Missing Mail", "https://www.usps.com/help/missing-mail.htm"],
    ],
    sourceNote: "Every delivery time on this page is USPS's own estimate, not a measurement of ours. USPS changes its delivery targets from time to time; check its current pages before relying on a date.",
  },
  {
    slug: "how-many-pages-can-you-mail-with-one-stamp",
    navLabel: "How many pages one stamp covers",
    footer: "basics",
    kicker: "Postage",
    title: "How many pages can you mail with one stamp? About 4 sheets",
    metaTitle: "How Many Pages Can You Mail With One Stamp? About 4 Sheets",
    description: "One Forever stamp covers a 1-ounce letter: about 4 sheets of printer paper in a business envelope. See the weight by page count and when to add postage.",
    lede: "A stamp pays for weight, not pages. Here's what an ounce of paper looks like, and what to do when your letter is over.",
    checked: "December 30, 2026",
    published: "2026-12-30",
    modified: "2026-12-30",
    card: { cat: "documents", date: "2026-12-30", art: "stamp", label: "One Stamp", blurb: "One stamp covers an ounce: about 4 sheets of printer paper in a business envelope. A weight table by page count, and what to do when you're over." },
    answer: [
      "**One Forever stamp covers a letter that weighs up to 1 ounce: about 4 sheets of ordinary printer paper in a business envelope.** That's USPS's own rule of thumb ([USPS](https://www.usps.com/ship/letters.htm)).",
      "**A stamp pays for weight, not pages.** Print on both sides and 4 sheets carry 8 pages. A fifth sheet, heavier paper, or a square or stiff envelope can each push a letter past what one stamp covers.",
    ],
    sections: [
      {
        id: "first",
        h: "First, what one stamp pays for",
        ps: [
          "**A Forever stamp is worth the price of mailing a 1-ounce letter, whatever you paid for it.** USPS's rule is that each Forever stamp has the value of \"the current First-Class Mail single-piece 1-ounce letter price\" ([DMM 604, 1.10](https://pe.usps.com/text/dmm300/604.htm)). A stamp you bought years ago still covers a 1-ounce letter today.",
          "**USPS charges a letter by the ounce.** Its price list goes by \"weight not over\" 1, 2, 3 and 3.5 ounces ([USPS price list](https://pe.usps.com/text/dmm300/Notice123.htm)). So a letter that weighs 1.1 ounces pays the 2-ounce price.",
          "**A letter means a normal envelope.** For USPS that's a rectangle no more than 6-1/8 inches high, 11-1/2 inches long and 1/4 inch thick, weighing no more than 3.5 ounces ([DMM 101, 1.1](https://pe.usps.com/text/dmm300/101.htm)). A business envelope with folded pages in it fits easily.",
        ],
      },
      {
        id: "weights",
        h: "How many sheets fit in an ounce",
        ps: [
          "**From our calculation:** we worked out what a letter weighs for each number of sheets, using the standard weight of printer paper and a business (#10) envelope. With ordinary 20 lb paper, 4 sheets come to 0.84 ounce. A fifth sheet lands right on 1 ounce.",
        ],
        figure: {
          svg: LETTER_WEIGHT_SVG,
          file: "how-many-sheets-of-paper-per-stamp-weight-chart",
          alt: `Bar chart of how much a letter weighs by number of sheets of 20 lb printer paper in a business envelope. 1 sheet ${letterOz(1).toFixed(2)} ounce, 2 sheets ${letterOz(2).toFixed(2)}, 3 sheets ${letterOz(3).toFixed(2)}, 4 sheets ${letterOz(4).toFixed(2)}, 5 sheets ${letterOz(5).toFixed(2)}, 6 sheets ${letterOz(6).toFixed(2)}, 7 sheets ${letterOz(7).toFixed(2)}, 8 sheets ${letterOz(8).toFixed(2)}. A line at 1 ounce marks what one stamp covers: 1 to 4 sheets are under it and 5 sheets sit on it.`,
          caption: "Our calculation, not a USPS table. The envelope is the grey part of each bar.",
        },
        table: {
          head: ["Sheets in the envelope", "20 lb paper (ordinary printer paper)", "24 lb paper", "32 lb paper (thick, premium)"],
          rows: [1, 2, 3, 4, 5, 6, 7, 8, 10].map((n) => [String(n), stampCell(n, 20), stampCell(n, 24), stampCell(n, 32)]),
        },
        after: [
          "**How we got these numbers.** Paper is sold by weight: a ream of 500 letter-size sheets of 20 lb paper weighs 5 pounds, which makes one sheet 0.16 ounce ([how paper weight is defined](https://en.wikipedia.org/wiki/Grammage)). By the same arithmetic, a sheet of 24 lb paper is 0.19 ounce and a sheet of 32 lb paper is 0.26 ounce. The weight is printed on the ream's wrapper.",
          "**The envelope is our estimate.** We counted a #10 envelope as 0.2 ounce, based on its size and the 24 lb paper envelopes are commonly made of. Yours may differ a little, which is why the table says \"weigh it\" for anything right on a limit or less than 0.05 ounce under it.",
          "**Sheets, not pages.** A sheet printed on both sides is two pages and weighs the same as a sheet printed on one. Printing double-sided is the easiest way to stay under an ounce.",
          "**Extras count.** A return envelope, a check, photos, a paper clip or a staple all add weight. The stamp and the ink add almost nothing.",
          "**When it's close, weigh it.** A kitchen scale that shows ounces is enough. A post office will also weigh a letter at the counter.",
        ],
      },
      {
        id: "over",
        h: "What to do when your letter is over an ounce",
        ps: ["You add postage for the extra weight. You don't need a different kind of mail until the letter passes 3.5 ounces."],
        after: [
          "**Each extra ounce costs less than the first.** At current prices, USPS charges less for each additional ounce of a letter than for the first, and its list of Forever stamps includes one valued at \"the current FCM additional-ounce price\" ([USPS](https://www.usps.com/ship/letters.htm); [DMM 604, 1.1](https://pe.usps.com/text/dmm300/604.htm)). At a post office, ask for stamps at the additional-ounce price.",
          "**Two Forever stamps also work for a 2-ounce letter.** The rule is that the postage on a letter \"must equal at least\" the charge ([DMM 604, 1.2](https://pe.usps.com/text/dmm300/604.htm)). A second Forever stamp pays more than the extra ounce costs, so you overpay a little.",
          "**You can mix stamps.** USPS says you can use any combination of stamps that adds up to the price ([USPS](https://www.usps.com/ship/letters.htm)).",
          "**Over 3.5 ounces, it's priced as a large envelope.** USPS charges letter-size mail over 3.5 ounces at its large-envelope prices, up to 13 ounces ([DMM 101, 1.1 and 6.1](https://pe.usps.com/text/dmm300/101.htm)). With 20 lb paper that's about 20 sheets by weight. A stack that thick is also close to the 1/4-inch thickness limit for a letter.",
          "For today's prices, see [USPS's letter page](https://www.usps.com/ship/letters.htm).",
        ],
      },
      {
        id: "shape",
        h: "When one stamp isn't enough even under an ounce",
        ps: ["Weight isn't the only thing USPS charges for. The envelope's shape and size matter too."],
        table: {
          head: ["What you're mailing", "One stamp enough?", "Why"],
          rows: [
            ["Up to 4 sheets folded into a business envelope", "Yes", "Under 1 ounce, and a standard letter shape"],
            ["A square card, or an envelope taller than it is wide", "No", "USPS charges extra for square and vertical envelopes"],
            ["A stiff envelope that doesn't bend", "No", "Too rigid for USPS's sorting machines, so it pays a surcharge"],
            ["An envelope with a clasp, string or button", "No", "Closures like these also make it nonmachinable"],
            ["A lumpy envelope, such as one with a key or coin inside", "No", "Uneven thickness makes it nonmachinable"],
            ["Unfolded pages in a 9 × 12 envelope", "No", "That's a large envelope, which has its own, higher price even at 1 ounce"],
          ],
        },
        after: [
          "USPS calls all of these except the large envelope **nonmachinable**: its machines can't sort them, so it adds a surcharge to the letter price ([DMM 101, 1.2](https://pe.usps.com/text/dmm300/101.htm); [USPS](https://www.usps.com/ship/letters.htm)).",
          "**One rule to remember:** fold the pages into a business envelope and keep it flat and bendable. Then weight is almost always the one thing that decides how many stamps you need.",
        ],
      },
      {
        id: "short",
        h: "What happens if you don't use enough postage",
        ps: ["USPS's rules say what happens when a letter is short on postage. It depends on the letter ([DMM 604, 8.1 and 8.2](https://pe.usps.com/text/dmm300/604.htm)):"],
        after: [
          "**An ordinary letter that's short is marked with the amount owed, and delivered if the person receiving it pays the difference.**",
          "**If they refuse to pay, it comes back to you** marked \"Returned for Additional Postage\", as long as it has a return address. Without one, USPS treats it as dead mail.",
          "**A square, stiff or lumpy letter that's short comes back to you** for more postage, without being delivered.",
          "**A letter with no stamp at all comes back** marked \"Returned for Postage\", with no delivery attempt. This also needs a return address.",
          "So for anything with a deadline, such as a bill, a notice or a form, weigh it first. A returned letter can cost you days.",
        ],
      },
      {
        id: "skip",
        h: "Or skip the stamp math",
        ps: [
          `**With ${BRAND}, postage is part of the price.** A letter costs ${LETTER} whether it's one page or the most we take: up to 3 pages you type, or your own PDF of up to 6 pages. We print it, put it in an envelope and mail it by USPS First-Class Mail.`,
          "There's nothing to weigh and no stamp to buy. A person checks every letter before it's printed.",
          "Related guides: [how long First-Class Mail takes](/how-long-does-first-class-mail-take), [what Certified Mail is](/what-is-certified-mail) for letters that need a delivery record, and [ready-made letters by situation](/use-cases).",
        ],
      },
    ],
    cta: {
      title: "Mail a letter without counting stamps",
      primary: ["Send a letter", "/send/letter"],
    },
    faqs: [
      ["Can I mail 3 pages with one stamp?", `Yes. Three sheets of ordinary 20 lb printer paper in a business envelope weigh about ${letterOz(3).toFixed(2)} ounce, under the 1 ounce one Forever stamp covers.`],
      ["How many stamps do I need for 2 pages?", `One. Two sheets in a business envelope weigh about ${letterOz(2).toFixed(2)} ounce.`],
      ["Can I mail 5 pages with one stamp?", `Maybe. Five sheets of 20 lb paper in a business envelope come to about ${letterOz(5).toFixed(2)} ounce by our calculation, right at the limit. Weigh it, print double-sided to use fewer sheets, or add postage for a second ounce.`],
      ["Can I mail 10 sheets of paper with one stamp?", `No. Ten sheets of 20 lb paper in a business envelope weigh about ${letterOz(10).toFixed(2)} ounces, so the letter needs postage for 2 ounces.`],
      ["Can I use two Forever stamps for a 2-ounce letter?", "Yes. Postage has to equal at least the price, and two Forever stamps are worth more than a 2-ounce letter costs. A stamp at the additional-ounce price is the cheaper way to cover the second ounce."],
      ["How do I know if I need two stamps?", "Weigh the sealed letter. Over 1 ounce, it needs postage for a second ounce. A square, stiff or lumpy envelope needs extra postage at any weight."],
      ["Do old Forever stamps still work?", "Yes. A Forever stamp is always worth the current price of mailing a 1-ounce letter, no matter when you bought it."],
      ["Does one Forever stamp cover a letter to another country?", "No. Mail leaving the US needs international postage. USPS sells a Global Forever stamp for a 1-ounce letter to any other country ([USPS](https://www.usps.com/international/letters.htm))."],
      ["Does a card envelope count as a letter?", "Yes, if it's a rectangle no more than 6-1/8 inches high and 11-1/2 inches long, wider than it is tall. Common invitation and card envelopes such as A7 and 6 × 9 fit."],
      ["Does a greeting card need more than one stamp?", "A rectangular, bendable card of up to 1 ounce needs one. A square card, a stiff card, a card with a button or anything else that makes it lumpy, or a card over 1 ounce needs more."],
      [`How many pages can I send with ${BRAND}?`, `Up to 3 pages when you type the letter, or up to 6 pages when you upload your own PDF. The price is ${LETTER} either way, postage included.`],
    ],
    sources: [
      ["USPS: How to send a letter or postcard (1 ounce is about 4 sheets; additional ounces; square and vertical envelopes)", "https://www.usps.com/ship/letters.htm"],
      ["USPS Domestic Mail Manual 604: postage payment (1.1 and 1.10 Forever stamps, 1.2 postage must equal at least the charge, 8.1 and 8.2 short and missing postage)", "https://pe.usps.com/text/dmm300/604.htm"],
      ["USPS Domestic Mail Manual 101: physical standards (1.1 letter sizes and the 3.5-ounce limit, 1.2 nonmachinable letters, 6.1 13-ounce limit)", "https://pe.usps.com/text/dmm300/101.htm"],
      ["USPS price list, Notice 123 (letter weight steps)", "https://pe.usps.com/text/dmm300/Notice123.htm"],
      ["USPS: How to send a letter or postcard, international (Global Forever stamp)", "https://www.usps.com/international/letters.htm"],
      ["Wikipedia: Grammage (how US paper weight is defined: 500 sheets of 17 × 22 inch paper)", "https://en.wikipedia.org/wiki/Grammage"],
    ],
    sourceNote: "The weights in our table and chart are calculated from standard paper weights and an estimated envelope weight, not measured letter by letter. USPS rules and prices change; weigh your letter or ask at a post office when it matters.",
  },
  {
    slug: "30-day-notice-to-landlord",
    navLabel: "30-day notice to landlord",
    footer: "letters",
    kicker: "Landlord notices",
    title: "30-day notice to landlord: a letter template and how to send it",
    metaTitle: "30-Day Notice to Landlord: Letter Template + How to Send It",
    description: "Moving out? Copy our 30-day notice letter to your landlord, see how much notice the law asks for in 11 states, and how to deliver it so you can prove the date.",
    lede: "Put it in writing, send it early, and keep proof of the day your landlord got it.",
    checked: "January 1, 2027",
    published: "2027-01-01",
    modified: "2027-01-01",
    card: { cat: "proof", date: "2027-01-01", art: "notice", label: "Notice to Landlord", blurb: "A move-out notice you can copy, how much notice 11 states ask for, and how to deliver it with proof of the date." },
    answer: [
      "**A 30-day notice is a short, dated letter telling your landlord the day you're moving out.** Give it in writing, and give it early enough that the full notice period passes before that day.",
      "**Thirty days is common, but it isn't the rule everywhere.** Start with your lease, then check your state's law, which can limit what a lease asks for. In the 11 states we checked, the period for a month-to-month rental runs from 7 days to a month. Deliver the letter in a way that leaves proof of the date, such as a copy your landlord signs or Certified Mail.",
    ],
    sections: [
      {
        id: "first",
        h: "First, what a 30-day notice is",
        ps: [
          "**It's how a renter ends a rental that has no end date.** If you rent month to month, the rental keeps going until you or the landlord gives notice. The letter sets your last day. People also call it a notice to vacate, a move-out notice or a notice of intent to vacate.",
          "**If your lease has an end date, it's a non-renewal letter instead.** It says you'll leave when the lease ends. Whether you have to send one depends on your lease and your state. See [not renewing a lease](/30-day-notice-to-landlord#fixed) below.",
          "**It isn't an eviction notice.** That's a different document, sent by a landlord, with its own rules. This page is for renters who have decided to move. It doesn't cover breaking a lease before its end date, which has its own rules and costs.",
        ],
      },
      {
        id: "how-much",
        h: "How much notice you have to give",
        ps: [
          "**Read your lease first.** Look for a section called Notice, Termination or Move-out. Note how many days it asks for, whether the notice has to be written, and where it says to send it. If you have no written lease, or it says nothing, your state's law fills the gap.",
          "**From our research:** we read the law on ending a month-to-month rental in 11 states, on January 1, 2027. The table shows what a renter has to give, and each law is linked under Sources at the end. It leaves out city rules, mobile home spaces and subsidized housing, which can differ.",
        ],
        table: {
          head: ["State", "Notice a renter gives to end a month-to-month rental", "What the law says about delivering it", "Law"],
          rows: [
            ["Arizona", "At least 30 days before the rent date named in the notice", "In writing. If you mail it by registered or certified mail, it counts as received when it actually arrives or 5 days after mailing, whichever is first", "A.R.S. §33-1375, §33-1313"],
            ["California", "At least 30 days, given at any time in the month", "In writing. The law lets you send a copy by certified or registered mail", "Civil Code §1946.1, §1946; read on FindLaw"],
            ["Florida", "At least 30 days before the end of a monthly period (15 days until July 2023)", "In writing, by mail or hand delivery. Email counts only if you and the landlord signed an addendum allowing it", "Fla. Stat. §83.57, §83.56, §83.505"],
            ["Georgia", "30 days", "Doesn't say", "O.C.G.A. §44-7-7; read on FindLaw, text as of March 2024"],
            ["Massachusetts", "One full rental period or 30 days, whichever is longer. Give it before a rent day to be safe", "In writing. No method named", "M.G.L. ch. 186, §12"],
            ["Michigan", "One month, when rent is paid monthly", "Doesn't say", "MCL 554.134"],
            ["New York, outside New York City", "At least one month before the rental month ends", "Doesn't say", "Real Property Law §232-b"],
            ["North Carolina", "7 days or more before the end of the month", "Doesn't say", "G.S. §42-14"],
            ["Ohio", "At least 30 days before the rent date", "Doesn't say", "R.C. §5321.17"],
            ["Texas", "At least one month, unless a lease you both signed sets a different period or none", "Doesn't say", "Property Code §91.001"],
            ["Washington", "20 days or more before the end of the rental month", "In writing. No method named", "RCW 59.18.200"],
          ],
        },
        after: [
          "**5 of the 11 laws say the notice has to be in writing:** Arizona, California, Florida, Massachusetts and Washington. The other six don't say. Your lease may ask for writing anyway, and a dated letter is far easier to prove later than a conversation.",
          "**None of the 11 requires Certified Mail for a renter's notice.** Arizona and California name it as one way to send it. Your lease can still require it, so check.",
          "**Six count backwards from a rent date:** Arizona, Florida, New York, North Carolina, Ohio and Washington. There, a notice given in the middle of a month may not end the rental until the end of the next one. California lets you give notice at any time in the month. Michigan's and Texas's laws also let a notice end in the middle of a rental period. Georgia's doesn't say. Massachusetts measures the notice by your rental period, and tenant guides there say to give it a full rental period ahead, so don't count on a mid-month date.",
          "**Two big states have no such law that we found.** In Illinois and Pennsylvania, the notice laws we read set the landlord's notice, not the renter's, so start with your lease. Illinois Legal Aid Online says a month-to-month renter usually has to give notice [at least one rental period before moving out](https://www.illinoislegalaid.org/legal-information/ending-lease).",
          "New York City isn't in the table: the state law we read for the city covers a landlord's notice only. If your state isn't here, look up your state's landlord-tenant law or ask a local tenant organization.",
        ],
      },
      {
        id: "fixed",
        h: "Not renewing a lease that has an end date",
        ps: ["Here the lease matters most. It may ask for written notice 30 or 60 days before the end date. Some leases renew by themselves if you don't send one. State laws differ on what a lease can ask for:"],
        after: [
          "**New York, outside New York City:** the law says no notice is needed to end a rental for a definite term ([Real Property Law §232-b](https://www.nysenate.gov/legislation/laws/RPP/232-B)).",
          "**Washington:** a renter can end a rental for a set time with written notice at least 20 days before its end date. Without that, it usually turns into a month-to-month rental ([RCW 59.18.650](https://app.leg.wa.gov/RCW/default.aspx?cite=59.18.650)).",
          "**Florida:** a lease can require notice before you leave at the end, but not less than 30 days and not more than 60 ([Fla. Stat. §83.575](https://www.flsenate.gov/Laws/Statutes/2026/83.575)).",
          "**Texas:** the law doesn't set a period for a lease that isn't month to month, so it depends on what your lease says ([Texas State Law Library](https://guides.sll.texas.gov/landlord-tenant-law/ending-the-lease)).",
          "The template below works for both cases. Use the non-renewal sentence in place of the move-out one.",
        ],
      },
      {
        id: "before",
        h: "Before you write",
        ps: ["Gather these first:"],
        after: [
          "**Your move-out date.** Count the notice period forward from the day the landlord will get the letter, not the day you write it. Then check whether your state or lease counts to the end of a rental month.",
          "**The address for notices.** Use the one your lease names. That may be a management company's office, not the place you pay rent or the owner's home.",
          "**Every renter's name.** If more than one person signed the lease, put every name on the notice and have everyone sign it.",
          "**A forwarding address.** Your landlord needs somewhere to send your security deposit. In Texas, a landlord doesn't have to return the deposit until you give a forwarding address in writing, though you keep the right to it either way ([Texas State Law Library](https://guides.sll.texas.gov/landlord-tenant-law/security-deposits)). In Michigan, you have 4 days after moving out to give one in writing ([MCL 554.611](https://www.legislature.mi.gov/Laws/MCL?objectName=mcl-554-611)).",
          "**In Florida, give your new address at least 7 days before you move out.** The law covers a renter who leaves a month-to-month rental, or leaves before a lease ends. Unless your written lease says otherwise, give the landlord written notice at least 7 days before you go, by certified mail or in person, with an address where you can be reached. Skipping it doesn't cost you the deposit, but the landlord no longer has to send you notice of a claim on it ([Fla. Stat. §83.49](https://www.flsenate.gov/Laws/Statutes/2026/83.49)).",
        ],
      },
      {
        id: "template",
        h: "30-day notice letter template",
        ps: ["Replace everything in brackets and delete what doesn't apply. Keep it short. You don't have to give a reason for moving."],
        template: `[Your full name, and the name of every other renter on the lease]
[Rental address, including unit number]
[City, State ZIP]
[Email or phone]

[Date]

[Landlord or property manager's name]
[Address your lease names for notices]

Re: Notice that I am moving out of [rental address, unit]

Dear [name]:

This letter is my written notice that I am ending my tenancy at [rental address, unit]. I will move out and return the keys on or before [move-out date].

[For a lease with an end date, use this instead: I will not renew my lease, which ends on [lease end date]. I will move out and return the keys on or before that date.]

Please contact me at [email or phone] to set a time for a move-out inspection.

Please send my security deposit of $[amount], and any statement of deductions, to my forwarding address:

[Forwarding address]

Sincerely,

[Signature of every renter on the lease]
[Printed names]`,
        after: [
          "**The date on the letter and the move-out date** are the two things a later disagreement turns on. Write both out in full, like \"March 31, 2027\".",
          "**Count the days before you write \"30-day\" anywhere.** The template gives a date, not a number of days, so it still works where the period is 20 days, a month or 60 days.",
          "**Keep a copy of exactly what you sent.** California's Department of Real Estate tells renters to date the notice, state the move-out date and [always make a copy](https://dre.ca.gov/publications/ResourceGuidebook/gb10_movingout.html).",
          "**If you send it through us and it needs a signature:** print the letter, sign it, scan it and [upload it as a PDF](/send/certified). A printing service mails a printed copy, so if your lease asks for an original ink signature, mail or hand over the letter yourself.",
        ],
      },
      {
        id: "send",
        h: "How to send it so you can prove the date",
        ps: ["Your lease may name the method. If it does, use it. If it doesn't, these are the four usual ways, with what each leaves you holding:"],
        table: {
          head: ["", "Hand it over", "First-Class Mail with a Certificate of Mailing", "Certified Mail", "Certified Mail + return receipt"],
          rows: [
            ["What you keep", "A copy your landlord signed and dated as received", "A post office receipt showing the day you mailed it", "A USPS tracking number and a record of delivery or attempted delivery", "All of that, plus a record of who signed for it"],
            ["Good to know", "Bring two copies, and a witness in case nobody will sign", "Shows mailing only, not delivery. Nobody has to sign for the letter", "Someone has to sign for it. If nobody is there, USPS leaves a slip and holds the letter", "The signature shows who at the landlord's address accepted it"],
            ["Who suggests it", "California's Department of Real Estate; Montana's court self-help form", "Montana's court self-help form", "Named in Arizona's and California's laws", "California's Department of Real Estate; Los Angeles County's consumer office"],
            [`${BRAND} price`, "Not something we do", "Not offered: a certificate is sold only at a post office", CERT, RR],
          ],
        },
        after: [
          "**Mail it early, because states count mailed notice differently.** Minnesota's Attorney General says a notice takes effect [the day it's received](https://www.ag.state.mn.us/Consumer/Handbooks/LT/CH3.asp). Its example: a notice mailed May 31 and received June 1 is too late to end the rental on June 30. In Montana, the court's form says the period starts on [the third day after mailing](https://courts.mt.gov/Forms/landlord). Arizona's law counts certified mail as received when it arrives or 5 days after mailing, whichever is first.",
          "**Why Montana's court form suggests a Certificate of Mailing:** it points out that with one, the landlord doesn't have to sign anything and can't refuse delivery. It's a receipt you buy at the counter. More on [what a certificate of mailing proves](/certificate-of-mailing).",
          `**The day you order isn't the day it's mailed.** A letter ordered from ${BRAND} is checked by a person and printed before it goes to USPS. After that, First-Class Mail takes [about 1 to 5 business days](/how-long-does-first-class-mail-take). You don't get a USPS mailing receipt from us. If your deadline is less than two weeks away, hand the notice over or mail it at a post office yourself.`,
          "**Certified Mail shows when a letter was delivered, or that delivery was attempted. It doesn't show what the letter said.** That's why the copy matters. More in [what certified mail is](/what-is-certified-mail) and [certified mail vs. return receipt](/certified-mail-vs-return-receipt). If the notice address is a P.O. box, [certified mail can go there too](/certified-mail-to-po-box).",
          "**Email, text or the tenant portal:** use them as well if you like, but don't rely on them alone unless your lease says that's how notice is given.",
        ],
      },
      {
        id: "after",
        h: "After you send it",
        ps: ["The notice starts the clock. A few things finish the job:"],
        after: [
          "**Check that it arrived.** A certified letter's USPS tracking number appears on your order page once it's assigned.",
          "**Keep paying rent through the move-out date in your notice,** even if you leave earlier. Texas's law says a renter owes rent only up to the date the rental ends, and California's says rent is due up to and including that date.",
          "**Keep everything together:** your copy of the notice, the tracking record or signed copy, photos from move-out day and a receipt for the keys if you get one.",
          "Browse [ready-made certified letters by situation](/use-cases), including a notice to your landlord and a request for your deposit.",
        ],
      },
    ],
    cta: {
      title: "Send your notice to your landlord by Certified Mail",
      primary: ["Send a certified letter", "/send/certified"],
      secondary: ["Send a regular letter", "/send/letter"],
    },
    faqs: [
      ["Does a text message count as a 30-day notice?", "It depends on your lease and your state. Five of the 11 state laws we read ask for written notice, and none of them mentions a text. Florida's allows email only when you and your landlord signed an addendum agreeing to it. A text is fine as a heads-up, but send a letter too."],
      ["Can a 30-day notice be handwritten?", "None of the 11 laws we read says the notice has to be typed. What matters is that it's readable, dated and signed, and that it gives your address and your move-out date. Keep a copy or a clear photo before you hand it over or mail it."],
      ["Do I have to send my notice by certified mail?", "Not under any of the 11 state laws we read. Arizona's and California's name certified mail as one way to send it, and your lease may require it. People choose it because it leaves a dated USPS record."],
      ["What if my landlord won't sign for the certified letter?", "USPS tracking will still show when delivery was attempted. Whether an unclaimed letter counts as notice depends on your state and your lease, so don't wait to find out. Also hand over a copy, or mail one by First-Class Mail with a Certificate of Mailing, which needs no signature."],
      ["When does the notice period start?", "It varies. Minnesota's Attorney General says on the day the landlord receives it. Arizona's law says when certified mail arrives or 5 days after mailing, whichever is first. In Montana, the court's form says the third day after mailing. Mail early, and count from the later date if you aren't sure."],
      ["Can I give notice in the middle of the month?", "In California, yes: the 30 days can start at any time. Michigan's and Texas's laws also let a notice end mid-period. Six states count back from the end of a rental month or from a rent date: Arizona, Florida, New York, North Carolina, Ohio and Washington. There, a mid-month notice may run to the end of the next month. In Massachusetts, tenant guides say to give notice a full rental period ahead."],
      ["My lease asks for 60 days. Which applies?", "Often the lease, but a state law can limit it. Texas's law, for example, lets a lease you both signed set a different period, and Florida lets a lease with an end date require up to 60 days. If your lease and your state's law seem to disagree, ask a local tenant organization before you pick a date."],
      ["Can my AI assistant write and send it?", `Yes, if it's connected to ${BRAND}, as Claude and Codex can be. Ask it to write the notice and send it by Certified Mail; you check the preview and pay before anything is printed. There's a [ready-made prompt](/use-cases#landlord) to start from.`],
      ["Is this legal advice?", "No. It's a summary of what 11 state laws and a few official guides said on January 1, 2027. Laws change and cities add their own rules, and your lease matters most. For advice about your situation, contact a tenant organization or an attorney."],
    ],
    sources: [
      ["Arizona Revised Statutes §33-1375: periodic tenancy", "https://www.azleg.gov/ars/33/01375.htm"],
      ["Arizona Revised Statutes §33-1313: notice", "https://www.azleg.gov/ars/33/01313.htm"],
      ["California Civil Code §1946.1 (via FindLaw; the legislature's site blocks automated reads)", "https://codes.findlaw.com/ca/civil-code/civ-sect-1946-1/"],
      ["California Civil Code §1946 (via FindLaw)", "https://codes.findlaw.com/ca/civil-code/civ-sect-1946/"],
      ["California Department of Real Estate: California Tenants guide, Moving Out", "https://dre.ca.gov/publications/ResourceGuidebook/gb10_movingout.html"],
      ["Los Angeles County Department of Consumer and Business Affairs: Moving Out", "https://dcba.lacounty.gov/portfolio/moving-out/"],
      ["Florida Statutes §83.57: termination of tenancy without specific term", "https://www.flsenate.gov/Laws/Statutes/2026/83.57"],
      ["Florida Statutes §83.56(4): how notices are delivered", "https://www.flsenate.gov/Laws/Statutes/2026/83.56"],
      ["Florida Statutes §83.505: notices by email", "https://www.flsenate.gov/Laws/Statutes/2026/83.505"],
      ["Florida Statutes §83.575: termination of tenancy with specific duration", "https://www.flsenate.gov/Laws/Statutes/2026/83.575"],
      ["Florida Statutes §83.49(5): deposit; notice before vacating", "https://www.flsenate.gov/Laws/Statutes/2026/83.49"],
      ["Laws of Florida ch. 2023-314 (15 days became 30, effective July 1, 2023)", "https://laws.flrules.org/2023/314"],
      ["Georgia Code §44-7-7 (via FindLaw, current as of March 28, 2024)", "https://codes.findlaw.com/ga/title-44-property/ga-code-sect-44-7-7/"],
      ["Massachusetts General Laws ch. 186, §12", "https://malegislature.gov/Laws/GeneralLaws/PartII/TitleI/Chapter186/Section12"],
      ["Michigan Compiled Laws 554.134", "https://www.legislature.mi.gov/Laws/MCL?objectName=mcl-554-134"],
      ["Michigan Compiled Laws 554.611: forwarding address", "https://www.legislature.mi.gov/Laws/MCL?objectName=mcl-554-611"],
      ["New York Real Property Law §232-b", "https://www.nysenate.gov/legislation/laws/RPP/232-B"],
      ["New York Real Property Law §232-a (New York City; landlord's notice)", "https://www.nysenate.gov/legislation/laws/RPP/232-A"],
      ["North Carolina General Statutes §42-14", "https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_42/GS_42-14.html"],
      ["Ohio Revised Code §5321.17", "https://codes.ohio.gov/ohio-revised-code/section-5321.17"],
      ["Texas Property Code §91.001", "https://tcss.legis.texas.gov/resources/PR/htm/PR.91.htm"],
      ["Texas State Law Library: Ending the lease", "https://guides.sll.texas.gov/landlord-tenant-law/ending-the-lease"],
      ["Texas State Law Library: Security deposits", "https://guides.sll.texas.gov/landlord-tenant-law/security-deposits"],
      ["Revised Code of Washington 59.18.200", "https://app.leg.wa.gov/RCW/default.aspx?cite=59.18.200"],
      ["Revised Code of Washington 59.18.650", "https://app.leg.wa.gov/RCW/default.aspx?cite=59.18.650"],
      ["Illinois Legal Aid Online: Ending a lease", "https://www.illinoislegalaid.org/legal-information/ending-lease"],
      ["735 ILCS 5/9-207 (Illinois; landlord's notice; via FindLaw)", "https://codes.findlaw.com/il/chapter-735-civil-procedure/il-st-sect-735-5-9-207/"],
      ["68 P.S. §250.501 (Pennsylvania; landlord's notice to quit; via FindLaw)", "https://codes.findlaw.com/pa/title-68-ps-real-and-personal-property/pa-st-sect-68-250-501/"],
      ["Montana courts self-help forms: Notice of Moving Out", "https://courts.mt.gov/Forms/landlord"],
      ["MassLegalHelp: Moving Out handout (January 2025)", "https://www.masslegalhelp.org/sites/default/files/2025-03/Handout%2011%20Moving%20Out%202025.pdf"],
      ["Minnesota Attorney General: Landlords and Tenants handbook, ending the tenancy", "https://www.ag.state.mn.us/Consumer/Handbooks/LT/CH3.asp"],
      ["USPS Domestic Mail Manual 503: Certified Mail, Return Receipt and Certificate of Mailing", "https://pe.usps.com/text/dmm300/503.htm"],
    ],
    sourceNote: "We read these laws on January 1, 2027. State laws change, cities add their own rules, and your lease matters most; check all three before relying on a detail. This is general information, not legal advice.",
  },
];

export const ARTICLE_PATHS = ARTICLES.map((a) => `/${a.slug}`);
// Every drawing by its file name, for /figures/<file>.png (web.ts).
export const ARTICLE_FIGURES = new Map<string, Figure>(ARTICLES.flatMap((a) => a.sections.flatMap((s) => [s.figure, s.endFigure])).filter((f): f is Figure => !!f).map((f) => [f.file, f]));
const articleFigures = (a: Article) => a.sections.flatMap((s) => [s.figure, s.endFigure]).filter((f): f is Figure => !!f);
export const shareImagePath = (slug: string) => `/og/${slug}.png`;

const CSS = `
.prose .short p { font-size: 1.08rem; margin: 0 0 8px; }
.prose ul.pts { padding-left: 20px; margin: 0 0 14px; } .prose ul.pts li { margin-bottom: 8px; }
.atbl { width: 100%; border-collapse: collapse; font-size: .95rem; line-height: 1.5; margin: 8px 0 18px; }
.atbl th, .atbl td { text-align: left; vertical-align: top; padding: 10px 12px; border-bottom: 1px solid var(--rule); }
.atbl thead th { font: 600 .9rem var(--f-ui); border-bottom: 2px solid var(--rule); }
.atbl tbody th { font-weight: 500; color: var(--soft); }
.atbl-wrap { overflow-x: auto; }
@media (max-width: 640px) { .atbl { font-size: .86rem; } .atbl th, .atbl td { padding: 8px 6px; } }
.srcbox { margin-top: 36px; border-top: 1px solid var(--rule); }
.srcbox summary { list-style: none; cursor: pointer; display: flex; align-items: center; gap: 12px; padding: 18px 0 6px; }
.srcbox summary::-webkit-details-marker { display: none; }
.srcbox summary h2 { margin: 0 !important; }
.srcbox summary::after { content: ""; width: 9px; height: 9px; border-right: 2px solid var(--soft); border-bottom: 2px solid var(--soft); transform: rotate(45deg); margin: -4px 0 0 auto; transition: transform .2s; }
.srcbox[open] summary::after { transform: rotate(-135deg); margin-top: 4px; }
.prose .note { font-size: .88rem; color: var(--faint); }
.prose pre.tpl { white-space: pre-wrap; overflow-wrap: anywhere; font: .88rem/1.6 var(--f-mono); background: var(--card); border: 1px solid var(--rule); border-radius: 12px; padding: 18px 20px; margin: 8px 0 18px; }
.prose figure.afig { margin: 18px 0 18px; } .prose figure.afig img { width: 100%; height: auto; display: block; border-radius: 8px; }
.prose ol.parts { padding-left: 0; margin: 4px 0 16px; list-style: none; counter-reset: part; }
.prose ol.parts li { counter-increment: part; position: relative; padding-left: 36px; margin-bottom: 10px; }
.prose ol.parts li::before { content: counter(part); position: absolute; left: 0; top: 1px; width: 24px; height: 24px; border-radius: 50%; background: var(--ink); color: var(--paper); font: 700 .8rem/24px var(--f-ui); text-align: center; }
`;

export function articlePage(slug: string) {
  const a = ARTICLES.find((x) => x.slug === slug);
  if (!a) return null;
  const url = `${BASE_URL}/${a.slug}`;
  const org = { "@type": "Organization", name: BRAND, url: BASE_URL };
  const ld = [
    { "@context": "https://schema.org", "@type": "Article", headline: a.metaTitle, description: a.description, datePublished: a.published, dateModified: a.modified, author: org, publisher: org, mainEntityOfPage: url, image: [`${BASE_URL}${shareImagePath(a.slug)}`, ...articleFigures(a).map((f) => `${BASE_URL}/figures/${f.file}.png`)] },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Guides", item: `${BASE_URL}/guides` },
      { "@type": "ListItem", position: 2, name: a.title, item: url },
    ] },
    { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: a.faqs.map(([q, ans]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: plain(ans) } })) },
  ];
  const ps = (xs: string[]) => xs.map((p) => `<p>${rich(p)}</p>`).join("");
  const table = (t: NonNullable<Section["table"]>) =>
    `<div class="atbl-wrap"><table class="atbl"><thead><tr>${t.head.map((h) => `<th scope="col">${esc(h)}</th>`).join("")}</tr></thead>
      <tbody>${t.rows.map(([k, ...vs]) => `<tr><th scope="row">${esc(k)}</th>${vs.map((v) => `<td>${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  // An <img>, not inline SVG, so image search can list the drawing. The PNG is twice the drawing's width, for sharp screens.
  const fig = (f: Figure) => { const { w, h } = svgSize(f.svg); return `<figure class="afig" data-alt="${esc(f.alt)}"><img src="/figures/${f.file}.png" alt="${esc(f.alt)}" width="${w}" height="${h}" loading="lazy" decoding="async"><figcaption>${rich(f.caption)}</figcaption></figure>`; };
  const toc = [["answer", "Short answer"], ...a.sections.map((s) => [s.id, s.h]), ["questions", "Common questions"]];
  return page(
    a.metaTitle,
    // competitorLinks: links to competitors' sites pass no ranking credit (render.ts COMPETITOR_LINKS).
    competitorLinks(`<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script><style>${ARTICLE_CSS}${INDEX_CSS}${CSS}</style>
    <div class="art">
      <article>
        <header><div class="crumbs"><a href="/guides">Guides</a> › ${esc(a.kicker)}</div><h1>${esc(a.title)}</h1><p class="dek">${esc(a.lede)}</p>
          <div class="meta"><span>Written by ${esc(BRAND)}</span><span>Facts checked ${esc(a.checked)}</span></div></header>
        <div class="prose">
          <h2 id="answer">Short answer</h2>
          <div class="short">${ps(a.answer)}</div>
          ${a.sections.map((s) => `<h2 id="${s.id}">${esc(s.h)}</h2>${ps(s.ps)}${s.figure ? fig(s.figure) : ""}${s.template ? `<pre class="tpl">${esc(s.template)}</pre>` : ""}${s.table ? table(s.table) : ""}${s.after ? (s.table ? ps(s.after) : s.numbered ? `<ol class="parts">${s.after.map((x) => `<li>${rich(x)}</li>`).join("")}</ol>` : `<ul class="pts">${s.after.map((x) => `<li>${rich(x)}</li>`).join("")}</ul>`) : ""}${s.endFigure ? fig(s.endFigure) : ""}`).join("")}
          <div class="cta-box"><div><b>${esc(a.cta.title)}</b></div>
            <div class="ctas"><a class="btn green" href="${esc(a.cta.primary[1])}">${esc(a.cta.primary[0])}</a>${a.cta.secondary ? `<a class="btn alt" href="${esc(a.cta.secondary[1])}">${esc(a.cta.secondary[0])}</a>` : ""}</div></div>
          <h2 id="questions">Common questions</h2>
          ${a.faqs.map(([q, ans]) => `<details class="faq"><summary><h3>${esc(q)}</h3></summary><p>${rich(ans)}</p></details>`).join("")}
          <details class="srcbox" id="sources"><summary><h2>Sources</h2><span class="note">${a.sources.length} links</span></summary>
          <ul class="srcs">${a.sources.map((x) => sourceItem(x)).join("")}</ul>
          <p class="note">Accessed ${esc(a.checked)}. ${esc(a.sourceNote ?? "USPS rules and fees change; check USPS before relying on a detail.")}</p></details>
        </div>
      </article>
      <nav class="toc" aria-label="On this page"><span>On this page</span>${toc.map(([id, t]) => `<a href="#${id}">${esc(t)}</a>`).join("")}</nav>
    </div>`),
    { description: a.description, image: `${BASE_URL}${shareImagePath(a.slug)}` },
  );
}

export const articleList = (): IndexCard[] =>
  ARTICLES.map((a) => ({ href: `/${a.slug}`, title: a.title, blurb: a.card.blurb, tag: a.kicker, cat: a.card.cat, date: a.card.date, art: a.card.art, label: a.card.label, caption: a.card.caption }));

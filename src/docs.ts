import { Router } from "express";
import { BASE_URL, BRAND, DOCS_URL, PRODUCTS, SUPPORT_EMAIL } from "./config.ts";
import { page } from "./layout.ts";
import { esc } from "./render.ts";

export const docs = Router();

const example = `curl ${BASE_URL}/v1/postcards \\
  -H "Content-Type: application/json" \\
  -H "Idempotency-Key: 5f0c9a52-7d3e-4b1a-9c64-2e8b7f1d0a36" \\
  -d '{
    "size": "4x6",
    "to":   { "name": "Sam Rivera", "line1": "12 Oak St", "city": "Austin", "state": "TX", "zip": "78701" },
    "from": { "name": "Alex Kim", "line1": "88 Pine Ave", "city": "Denver", "state": "CO", "zip": "80202" },
    "content": {
      "front_headline": "Happy birthday, Sam!",
      "front_theme": "sunset",
      "message": "Thirty looks great on you. Dinner's on me next time I'm in town."
    },
    "customer_email": "alex@example.com"
  }'`;

const response = `{
  "id": "ord_8k2m4q...",
  "object": "postcard",
  "status": "awaiting_payment",
  "price": { "amount_cents": ${PRODUCTS.postcard_4x6.cents}, "currency": "usd", "display": "$${(PRODUCTS.postcard_4x6.cents / 100).toFixed(2)}" },
  "checkout_url": "${BASE_URL}/o/ord_8k2m4q.../pay",
  "preview_url":  "${BASE_URL}/o/ord_8k2m4q.../preview",
  "order_url":    "${BASE_URL}/o/ord_8k2m4q...",
  ...
}`;

docs.get("/docs", (_req, res) => {
  // Once the Mintlify site is live, send people (and search engines) there so there is one canonical copy.
  if (DOCS_URL) return res.redirect(301, DOCS_URL);
  res.send(
    page(
      `API — ${BRAND}`,
      `<section><span class="eyebrow">REST · JSON · no API key</span><h1>API reference</h1>
      <p class="soft">Base URL <code>${esc(BASE_URL)}/v1</code>. Create an order, send the person to <code>checkout_url</code>, and we mail it once they pay. Agents can use the same thing over MCP at <code>${esc(BASE_URL)}/mcp</code> (<a href="/agents">setup</a>).</p></section>
      <section><h2>Create a postcard</h2><p><code>POST /v1/postcards</code></p><pre><code>${esc(example)}</code></pre>
        <p class="soft">Response <code>201</code> (or <code>200</code> when you repeat the same request with the same <code>Idempotency-Key</code>: you get the original order back, never a duplicate; a key already used for a different request gets <code>409</code>):</p><pre><code>${esc(response)}</code></pre></section>
      <section><h2>Fields</h2><div class="scroll"><table>
        <tr><th>Field</th><th>Notes</th></tr>
        <tr><td><code>size</code></td><td>Postcards only: <code>4x6</code> (default), <code>6x9</code> or <code>6x11</code>.</td></tr>
        <tr><td><code>to</code>, <code>from</code></td><td><code>name</code>, optional <code>company</code>, <code>line1</code>, optional <code>line2</code>, <code>city</code>, <code>state</code> (2-letter), <code>zip</code>. US only. Return address is required.</td></tr>
        <tr><td><code>content.front_image_url</code></td><td>Postcard front photo, https URL (JPG/PNG). Or use <code>front_headline</code> (≤60 chars) with <code>front_theme</code>: ink, sky, sunset, forest.</td></tr>
        <tr><td><code>content.message</code></td><td>Postcard back, sized to fit: about 600 characters on a 4×6, more on bigger cards.</td></tr>
        <tr><td><code>content.body</code></td><td>Letters (<code>POST /v1/letters</code>): plain text, blank lines between paragraphs, up to ~3 pages. <code>content.font</code>: serif or sans. Optional <code>content.image_url</code>: a photo printed under the date, in color (+$1.00).</td></tr>
        <tr><td><code>customer_email</code></td><td>Optional; Stripe asks at checkout otherwise.</td></tr>
      </table></div></section>
      <section><h2>Other endpoints</h2><div class="scroll"><table>
        <tr><td><code>GET /v1/products</code></td><td>Products and prices.</td></tr>
        <tr><td><code>POST /v1/letters</code></td><td>Same shape as postcards, with <code>content.body</code>.</td></tr>
        <tr><td><code>GET /v1/orders/:id</code></td><td>Order status: awaiting_payment → paid → printing → mailed (or cancelled / refunded).</td></tr>
        <tr><td><code>POST /v1/orders/:id/cancel</code></td><td>Cancel an unpaid order.</td></tr>
      </table></div>
      <p class="soft">Errors are <code>{"error": {"type", "message", "fields": [{"field", "message"}]}}</code> with status 422 for validation problems.</p></section>`,
    ),
  );
});

// Each page's own meta description (OpenSEO audit 2026-11-23: these shared the site default). 70–160 chars; meta.test.ts.
export const POLICY_DESCRIPTIONS = {
  contentPolicy: `What ${BRAND} won't mail: threats, harassment, fraud, impersonation, obscene content and unsolicited ads. A person reviews every piece before printing.`,
  terms: `${BRAND}'s terms: you pay before anything is printed, mail goes to USPS usually within a business day, and paid orders can be cancelled until printed.`,
  privacy: `What ${BRAND} collects for your order, who gets it (Stripe, PostGrid, Resend, USPS, Trustpilot), how we count visits and measure ads, and how long we keep it.`,
};
// Bump when the Terms or the privacy policy change.
const LEGAL_UPDATED = "December 25, 2026";
const updated = `<p class="soft">Last updated ${LEGAL_UPDATED}</p>`;
const policy = (title: string, body: string, description: string) => page(`${title} — ${BRAND}`, `<section style="max-width:720px">${body}</section>`, { description });

docs.get("/content-policy", (_req, res) => {
  res.send(
    policy(
      "Content policy",
      `<h1>Content policy</h1>
      <p>A person reviews every piece before it is printed. We refuse, and fully refund, mail that:</p>
      <ul><li>threatens, harasses, stalks or intimidates anyone, or that the recipient has asked not to receive;</li>
      <li>is fraudulent, impersonates a person, business or government agency, or looks like a bill without saying it is not one;</li>
      <li>is obscene, sexually explicit, or puts offensive text on the outside of a postcard;</li>
      <li>advertises to people who did not agree to hear from you. Bulk marketing and campaigns are accepted only from <a href="/enterprise">Enterprise</a> customers, by agreement.</li></ul>
      <p>The sender's name and return address are printed on every piece. We keep order records and cooperate with law enforcement on valid legal requests.</p>`,
      POLICY_DESCRIPTIONS.contentPolicy,
    ),
  );
});

docs.get("/terms", (_req, res) => {
  res.send(
    policy(
      "Terms",
      `<h1>Terms of service</h1>
      ${updated}
      <p>${esc(BRAND)} prints and mails the content you provide to the address you provide, within the United States, via USPS First-Class Mail. You pay before anything is printed.</p>
      <p><b>Your content.</b> You are responsible for the content and addresses you submit, and for having permission to use them. We may refuse any order under our <a href="/content-policy">content policy</a> and will refund it in full.</p>
      <p><b>Your order page.</b> Your order page opens for anyone who has its link. It shows the names, addresses and contents of your mail, so share it only with people you trust. If a link was shared by mistake, email ${esc(SUPPORT_EMAIL)}.</p>
      <p><b>Delivery.</b> We hand mail to USPS, usually within one business day of payment. We do not control USPS delivery times and cannot guarantee delivery. If a piece is returned as undeliverable because of an address error on our side, we will reprint it for free.</p>
      <p><b>Cancellations and refunds.</b> Unpaid orders are never mailed. Paid orders can be cancelled for a full refund until they are printed; email ${esc(SUPPORT_EMAIL)} with your order id.</p>
      <p><b>Agents.</b> Orders placed by AI agents on your behalf are your orders once you pay for them.</p>
      <p><b>No warranties.</b> EXCEPT FOR THE PROMISES WE MAKE IN THESE TERMS, THE SERVICE IS PROVIDED "AS IS" AND "AS AVAILABLE". TO THE FULLEST EXTENT THE LAW ALLOWS, WE DISCLAIM ALL OTHER WARRANTIES, EXPRESS OR IMPLIED, INCLUDING MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NON-INFRINGEMENT.</p>
      <p><b>Limit of liability.</b> TO THE FULLEST EXTENT THE LAW ALLOWS, ${esc(BRAND.toUpperCase())} IS NOT LIABLE FOR INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL OR PUNITIVE DAMAGES, OR FOR LOST PROFITS, DATA OR GOODWILL. THIS INCLUDES LOSSES FROM MAIL THAT IS LATE, LOST OR NOT DELIVERED, SUCH AS A MISSED DEADLINE. OUR TOTAL LIABILITY FOR ANY CLAIM ABOUT AN ORDER IS LIMITED TO THE AMOUNT YOU PAID FOR THAT ORDER.</p>
      <p><b>Claims from other people.</b> If someone else, such as a recipient, brings a claim against ${esc(BRAND)} because of the content or addresses you submitted, or because you broke these terms or the law, you agree to defend us and cover the resulting losses and reasonable legal costs. This does not apply to the extent we caused the problem.</p>
      <p>Some states do not allow some of these limits, so parts of them may not apply to you. Nothing in these terms limits rights or liability that the law does not allow us to limit.</p>
      <p>Questions: ${esc(SUPPORT_EMAIL)}.</p>`,
      POLICY_DESCRIPTIONS.terms,
    ),
  );
});

docs.get("/privacy", (_req, res) => {
  res.send(
    policy(
      "Privacy",
      `<h1>Privacy policy</h1>
      ${updated}
      <p>We collect what we need to mail your order: sender and recipient names and addresses, the content of the mail, any photo you upload, and your email address. Payments are handled by Stripe; we never see your card number.</p>
      <p>An order page has no sign-in, so it opens for anyone who has its link. It shows the names, addresses and contents of your mail, so share it only with people you trust. If a link was shared by mistake, email ${esc(SUPPORT_EMAIL)}.</p>
      <p>We use this information only to print, mail and support your order, and to prevent abuse. A person at ${esc(BRAND)} reviews each piece before it is printed.</p>
      <p>Who receives it: Stripe (payments), PostGrid, our print-and-mail partner (only what is needed to print and address the piece; when you create an order, the street addresses alone, without names, are also checked with PostGrid so USPS can deliver it; an address that fails that check is also looked up with USPS, again without names, to tell you which part is wrong; when an address fails that check we keep only its country, state or region and the reason given, never the street or name, to improve the form), Resend, which delivers our emails (your email address and, for order emails, the order status, never the content of your mail), the US Postal Service (the printed piece itself), and Trustpilot (once your mail has been sent, your name, email address and order number, so Trustpilot can invite you to review us; never the content of your mail or anyone's address). When you order through an AI agent such as ChatGPT, Codex or Claude, that agent's provider handles your conversation under its own privacy policy; we receive only the order details the agent sends us. We do not sell personal information, and we never give names, addresses, messages or email addresses to advertisers.</p>
      <p>Analytics: we use PostHog to count page views and order steps (for example "order created" or "paid") so we can improve the service. Its data is sent through our own domain (sendmypaper.com/ingest) and passed on to PostHog. It uses your browser's local storage, not cookies, and it doesn't include addresses, messages or payment details. To find confusing parts of the site, PostHog also records how pages are used (page layout, clicks and scrolling). Anything you type is hidden from these recordings, all text on the order forms is hidden, and order and payment pages are never recorded. Orders placed by AI agents are counted by which agent placed them. We also count page views on our own server: instead of cookies or stored IP addresses, a visitor is an anonymous code that changes every day, so we can count unique visitors without following anyone. If you arrive through a tagged link (for example from one of our posts on X), your browser's local storage keeps the name of that campaign for 30 days, and an order you place records it, so we can tell which channels bring customers. Apart from the ad cookies below, the only cookie we set is on our own operator's browser, to leave our visits out of the counts.</p>
      <p>Ads: we advertise in ChatGPT. If you reach us by clicking one of those ads, the link carries a click code from OpenAI, and only then does OpenAI's measurement pixel load. It keeps that code in a cookie on our site (<code>__oppref</code>, 30 days) along with a random browser code (<code>__obref</code>, up to a year), and tells OpenAI the page was viewed. If you then pay for an order, it tells OpenAI that an order was paid and the total, so we can see which ads lead to orders. OpenAI doesn't receive your name, addresses, message, email or order number, and OpenAI handles what it receives under its own privacy policy. If you didn't arrive from one of our ads, the pixel never loads.</p>
      <p>Emails: we use your email address to send your receipt and updates about your order. We also send occasional reminders and news, such as before holidays and tax deadlines, to people who have ordered from us. Every one of those has an unsubscribe link, and unsubscribing stops them for good without affecting emails about your orders. You can also email ${esc(SUPPORT_EMAIL)} to be taken off the list.</p>
      <p>Business accounts: if you create one, we keep your company name, email address, return address, a scrambled form of your password (we can't read it), and a record of what was added to and spent from your balance. While you are signed in, your browser holds one cookie (<code>sp_acct</code>, up to 30 days) that only keeps you signed in. Stripe handles the plan's card payments; we never see card numbers. Deleting the account in its settings removes your sign-in details; records of mail and payments are kept as described below.</p>
      <p>If you ask about volume rates through our <a href="/enterprise">Enterprise</a> form or API, we keep your name, email, company and message to reply to you, and email them to our own inbox through Resend.</p>
      <p>We keep order records for up to 2 years for support, refunds and abuse investigations. To delete your data sooner, email ${esc(SUPPORT_EMAIL)}.</p>`,
      POLICY_DESCRIPTIONS.privacy,
    ),
  );
});

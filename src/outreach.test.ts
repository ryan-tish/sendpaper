import assert from "node:assert/strict";
import { test } from "node:test";
import { buildMime } from "./gmail.ts";
import {
  DEFAULT_SETTINGS, asksToStop, classifyReply, composeStep, gapMinutes, inWindow, leadsFromCsv, leadsFromRows, missingFields, parseCsv, renderBodies, renderTemplate,
  type Lead,
} from "./outreach.ts";

const lead = (over: Partial<Lead> = {}) => ({
  id: "1", campaign_id: "cmp_1", email: "dana@example.com", first_name: "Dana", last_name: "Kim", company: "Acme Legal", vars: { opener: "Saw your post on certified mail." },
  status: "active", step: 0, mailbox: null, next_at: null, thread_id: null, message_id: null, errors: 0, note: null, replied_at: null, created_at: new Date(), ...over,
}) as Lead;
const mailbox = { email: "ryan@sendthepaper.com", name: "Ryan Tish" };

test("templates: fields, fallbacks, and what is missing", () => {
  assert.equal(renderTemplate("Hi {{first_name|there}}, {{ Company }}", { first_name: "", company: "Acme" }), "Hi there, Acme");
  assert.deepEqual(missingFields("Hi {{first_name}} {{company|your firm}} {{opener}}", { first_name: " ", opener: "x" }), ["first_name"]);
});

test("bodies: the text part keeps real links, the HTML part tracks them and ends with the pixel", () => {
  const b = renderBodies("Hi <Dana> & co,\nSee https://sendmypaper.com/send?utm_source=outbound. Or [our prices](https://sendmypaper.com/#pricing)\nRyan", { track: (i) => `https://t.example/e/c/ID/${i}`, pixel: "https://t.example/e/o/ID.gif" });
  assert.deepEqual(b.links, ["https://sendmypaper.com/send?utm_source=outbound", "https://sendmypaper.com/#pricing"]);
  assert.match(b.text, /See https:\/\/sendmypaper\.com\/send\?utm_source=outbound\. Or our prices \(https:\/\/sendmypaper\.com\/#pricing\)/);
  assert.match(b.html, /Hi &#60;Dana&#62; &#38; co,<br>/);
  assert.match(b.html, /<a href="https:\/\/t\.example\/e\/c\/ID\/0">sendmypaper\.com\/send<\/a>\. Or <a href="https:\/\/t\.example\/e\/c\/ID\/1">our prices<\/a>/);
  assert.ok(b.html.endsWith('<img src="https://t.example/e/o/ID.gif" width="1" height="1" alt="" style="border:0">'));
  const plain = renderBodies("See https://sendmypaper.com/send");
  assert.match(plain.html, /<a href="https:\/\/sendmypaper\.com\/send">sendmypaper\.com\/send<\/a>/);
  assert.ok(!plain.html.includes("<img"));
});

test("composeStep: a follow-up without a subject replies to the first; a missing field is reported, not sent blank", () => {
  const c = { steps: [{ delay_days: 0, subject: "Mail for {{company}}", body: "Hi {{first_name}},\n{{opener}}\n{{sender_first_name}}" }, { delay_days: 3, subject: "", body: "Any thoughts, {{first_name}}?" }], settings: { footer: "Reply \"no\" and I won't write again." } };
  const a = composeStep(c, lead(), mailbox, "abcdefghijklmnop");
  assert.equal(a.subject, "Mail for Acme Legal");
  assert.match(a.text, /^Hi Dana,\nSaw your post on certified mail\.\nRyan\n\nReply "no" and I won't write again\.$/);
  assert.match(a.html!, /\/e\/o\/abcdefghijklmnop\.gif/);
  assert.match(a.headers["List-Unsubscribe"], /^<http.*\/unsubscribe\?e=dana%40example\.com&t=.+>, <mailto:ryan@sendthepaper\.com\?subject=unsubscribe>$/);
  assert.deepEqual(a.missing, []);
  assert.equal(composeStep(c, lead({ step: 1 }), mailbox, "abcdefghijklmnop", "Mail for Acme Legal").subject, "Re: Mail for Acme Legal");
  assert.deepEqual(composeStep(c, lead({ first_name: null, vars: {} }), mailbox, "x").missing, ["first_name", "opener"]);
  // Tracking off and no worded links: plain text only, no pixel, no header.
  const bare = composeStep({ ...c, settings: { track_opens: false, track_clicks: false, list_unsubscribe: false } }, lead(), mailbox, "abcdefghijklmnop");
  assert.equal(bare.html, undefined);
  assert.deepEqual(bare.headers, {});
  // A test send is never tracked.
  assert.ok(!composeStep(c, lead(), mailbox, "test").html!.includes("/e/o/"));
});

test("sending window and spacing", () => {
  const s = DEFAULT_SETTINGS; // weekdays 9 to 17, New York
  assert.equal(inWindow(s, new Date("2027-01-04T14:00:00Z")), true); // Monday 9:00
  assert.equal(inWindow(s, new Date("2027-01-04T13:59:00Z")), false); // Monday 8:59
  assert.equal(inWindow(s, new Date("2027-01-04T22:00:00Z")), false); // Monday 17:00
  assert.equal(inWindow(s, new Date("2027-01-03T16:00:00Z")), false); // Sunday
  assert.equal(inWindow(s, new Date("2027-07-06T13:00:00Z")), true); // summer time: Tuesday 9:00
  assert.equal(gapMinutes(s, 24, 0.5), 20);
  assert.equal(gapMinutes(s, 24, 0), 10);
  assert.equal(gapMinutes(s, 200, 0), 3);
});

test("lead lists: CSV quirks, header names, extra columns, bad and repeated rows", () => {
  assert.deepEqual(parseCsv('\uFEFFa,b\r\n"x, ""y""",2\r\n\r\n3,"line\nbreak"\n'), [["a", "b"], ['x, "y"', "2"], ["3", "line\nbreak"]]);
  const r = leadsFromCsv('Email Address;First Name;companyName;Opener;Name\r\n Dana@Example.com ;Dana;Acme;"Hi; there";\r\nbad-address;X;;;\r\ndana@example.com;Again;;;\r\npat@example.org;;;;Pat Lee Jones\r\n');
  assert.deepEqual(r.leads, [
    { email: "dana@example.com", first_name: "Dana", last_name: undefined, company: "Acme", vars: { opener: "Hi; there" } },
    { email: "pat@example.org", first_name: "Pat", last_name: "Lee Jones", company: undefined, vars: { name: "Pat Lee Jones" } },
  ]);
  assert.deepEqual(r.invalid, ["bad-address"]);
  assert.equal(r.duplicates, 1);
  assert.deepEqual(leadsFromRows([{ email: "a@b.co", firstName: "A", vars: { Opener: "yo" } }]).leads, [{ email: "a@b.co", first_name: "A", last_name: undefined, company: undefined, vars: { opener: "yo" } }]);
});

test("replies: a person, an auto-reply, a bounce, and a request to stop", () => {
  assert.equal(classifyReply({ from: "Dana <dana@example.com>", subject: "Re: Mail for Acme" }), "reply");
  assert.equal(classifyReply({ from: "dana@example.com", subject: "Re: Mail", "auto-submitted": "auto-replied" }), "auto");
  assert.equal(classifyReply({ from: "dana@example.com", subject: "Automatic reply: Mail for Acme" }), "auto");
  assert.equal(classifyReply({ from: "dana@example.com", subject: "Out of office" }), "auto");
  assert.equal(classifyReply({ from: "Mail Delivery Subsystem <mailer-daemon@googlemail.com>", subject: "Delivery Status Notification (Failure)" }), "bounce");
  assert.equal(classifyReply({ from: "x@y.com", subject: "Undeliverable", "x-failed-recipients": "dana@example.com" }), "bounce");
  assert.equal(asksToStop("Please remove me from your list"), true);
  assert.equal(asksToStop("Sure, send me the prices"), false);
});

test("mime: headers can't be injected, non-ASCII is encoded, follow-ups reference the first email", () => {
  const m = buildMime({ from: "ryan@sendthepaper.com", fromName: "Ryan Tish", to: "dana@example.com", toName: 'Dana "D" Kim', subject: "Hello\r\nBcc: evil@example.com", text: "Hi", html: "<div>Hi</div>", inReplyTo: "<abc@mail.gmail.com>", headers: { "X-Test": "a\r\nb" } }, "BOUND");
  const [head] = m.split("\r\n\r\n");
  assert.ok(!/^Bcc:/m.test(head));
  assert.match(head, /^From: "Ryan Tish" <ryan@sendthepaper\.com>$/m);
  assert.match(head, /^To: "Dana D Kim" <dana@example\.com>$/m);
  assert.match(head, /^In-Reply-To: <abc@mail\.gmail\.com>\r?$/m);
  assert.match(head, /^References: <abc@mail\.gmail\.com>\r?$/m);
  assert.match(head, /^Content-Type: multipart\/alternative; boundary="BOUND"$/m);
  assert.equal(m.split("--BOUND").length, 4);
  assert.ok(m.includes(Buffer.from("<div>Hi</div>").toString("base64")));
  const plain = buildMime({ from: "a@b.co", to: "c@d.co", subject: "Café ☕", text: "x".repeat(200) });
  assert.match(plain, /^Subject: =\?UTF-8\?B\?.+\?=$/m);
  assert.match(plain, /Content-Type: text\/plain; charset=UTF-8/);
  assert.ok(plain.split("\r\n").every((line) => line.length <= 78));
});

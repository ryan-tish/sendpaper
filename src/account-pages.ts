// Business account pages (accounts.ts): create an account, sign in and out, reset a password, and the signed-in
// tabs. Overview, Mail and History come from account-dash.ts; Billing and Settings are here.
//
// Safety rules for this file:
//   - every POST must come from our own pages (sameOrigin), on top of the SameSite=Lax session cookie;
//   - messages shown after a redirect are picked from FLASH by a short code, never echoed from the URL;
//   - sign-in, sign-up and reset are rate-limited, and never say whether an email has an account.
import express, { Router, type NextFunction, type Request, type Response } from "express";
import {
  AccountError, EMAIL_RE, PASSWORD_MIN, PLAN, accountByEmail, accountForResetToken, accountFromRequest, accountOrders, checkPassword,
  createAccount, createApiKey, createResetToken, deleteAccount, endSession, lettersFor, revokeApiKey, setPassword, signIn, startSession,
  updateProfile, usd, walletEntries, type Account, type WalletEntry,
} from "./accounts.ts";
import { BalanceError, billingOn, cancelPlan, endPlanNow, payFromBalance, payableOrders, planCheckoutUrl, syncIfStale, topUpCheckoutUrl } from "./account-billing.ts";
import { filterHistory, historyCsv, historyTab, mailTab, overviewTab, type HistoryQuery } from "./account-dash.ts";
import { accountShell, authPage } from "./account-ui.ts";
import { BASE_URL, BRAND, COLOR_LETTER_CENTS, EXPRESS_CENTS, PRODUCTS, SUPPORT_EMAIL } from "./config.ts";
import { sendAccountEmail } from "./email.ts";
import { AddressSchema } from "./orders.ts";
import { docsUrl } from "./layout.ts";
import { esc } from "./render.ts";
import { allow } from "./track.ts";

export const accountPages = Router();
accountPages.use("/account", express.urlencoded({ extended: false, limit: "20kb" }));
// Nothing under /account is for a shared cache or a search engine.
accountPages.use("/account", (_req, res, next) => {
  res.set({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "same-origin" });
  next();
});

// A form post must come from a page on this site. Browsers send Origin on every cross-site POST.
const ORIGIN = new URL(BASE_URL).origin;
function sameOrigin(req: Request, res: Response, next: NextFunction) {
  if (req.method !== "POST") return next();
  const origin = req.get("origin") ?? (req.get("referer") ? new URL(req.get("referer")!).origin : "");
  if (origin !== ORIGIN) return void res.status(403).type("text/plain").send("This form must be sent from sendmypaper.com. Go back, reload the page and try again.");
  next();
}
accountPages.use("/account", (req, res, next) => {
  try {
    sameOrigin(req, res, next);
  } catch {
    res.status(403).type("text/plain").send("Bad request.");
  }
});

const str = (v: unknown) => (typeof v === "string" ? v : "");
const ip = (req: Request) => req.ip ?? "unknown";
type Authed = Request & { account: Account };
// Signed-in pages: no session sends the browser to the sign-in page.
const authed = (fn: (req: Authed, res: Response) => Promise<unknown>) => async (req: Request, res: Response, next: NextFunction) => {
  try {
    const a = await accountFromRequest(req);
    if (!a) return res.redirect(303, "/account/login");
    (req as Authed).account = a;
    await fn(req as Authed, res);
  } catch (e) {
    next(e);
  }
};
const open = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => fn(req, res).catch(next);

// Messages after a redirect, by code (?ok=…, ?err=…).
const FLASH: Record<string, string> = {
  welcome: "Your account is ready. Start the plan below to add your first letters.",
  profile: "Saved.",
  password: "Your password was changed. Other browsers were signed out.",
  key_revoked: "The API key was revoked. It no longer works.",
  cancelled: "Your plan won't renew. It stays active until the end of the month you've paid for, and your balance stays yours to use.",
  resumed: "Your plan will renew as usual.",
  refreshed: "Billing is up to date.",
  paid: "Payment received. Your balance is updated.",
  pending: "Stripe is still confirming the payment. Refresh in a minute.",
};
const ERRORS: Record<string, string> = {
  billing: "Billing is unavailable right now. Try again in a few minutes.",
  amount: "Choose one of the amounts shown.",
  password: "That password is not right.",
  plan: "Start the plan first, then you can add to your balance.",
};
const flash = (req: Request) => ({ flash: FLASH[str(req.query.ok)], error: ERRORS[str(req.query.err)] });

// ---------------------------------------------------------------------------------------------
// Signed-out pages
const field = (label: string, name: string, type: string, attrs = "", hint = "") =>
  `<label>${label}<input name="${name}" type="${type}" ${attrs}>${hint ? `<span class="hint">${hint}</span>` : ""}</label>`;
const errBox = (msg?: string) => (msg ? `<div class="ac-msg err" role="alert">${esc(msg)}</div>` : "");

function signupPage(v: { email?: string; company?: string } = {}, error?: string) {
  return authPage("Create a business account", `
    <div style="display:grid;gap:10px"><span class="eyebrow">${esc(BRAND)} ${esc(PLAN.name)}</span><h1>Create a business account</h1>
      <p class="soft">${usd(PLAN.monthlyCents)} a month adds ${usd(PLAN.monthlyCents)} to your balance: ${PLAN.letters} letters at ${usd(PLAN.letterCents)} each. Need more? Add to your balance and every letter is still ${usd(PLAN.letterCents)}.</p></div>
    ${errBox(error)}
    <form class="ac-form" method="post" action="/account/signup">
      ${field("Company name", "company", "text", `required maxlength="120" autocomplete="organization" value="${esc(v.company ?? "")}"`)}
      ${field("Work email", "email", "email", `required maxlength="200" autocomplete="email" value="${esc(v.email ?? "")}"`)}
      ${field("Password", "password", "password", `required minlength="${PASSWORD_MIN}" maxlength="200" autocomplete="new-password"`, `At least ${PASSWORD_MIN} characters.`)}
      <button class="btn green" type="submit" style="justify-content:center">Create account</button>
      <span class="hint">You pay nothing until you start the plan. By creating an account you agree to our <a href="/terms" target="_blank">Terms</a> and <a href="/privacy" target="_blank">Privacy policy</a>.</span>
    </form>
    <p class="soft">Already have an account? <a href="/account/login">Sign in</a></p>`);
}

function loginPage(email = "", error?: string, note?: string) {
  return authPage("Sign in", `
    <h1>Sign in</h1>
    ${note ? `<div class="ac-msg" role="status">${esc(note)}</div>` : ""}${errBox(error)}
    <form class="ac-form" method="post" action="/account/login">
      ${field("Email", "email", "email", `required autocomplete="email" value="${esc(email)}"`)}
      ${field("Password", "password", "password", `required autocomplete="current-password"`)}
      <button class="btn green" type="submit" style="justify-content:center">Sign in</button>
    </form>
    <p class="soft"><a href="/account/forgot">Forgot your password?</a> · New here? <a href="/account/signup">Create a business account</a></p>`);
}

accountPages.get("/account/signup", open(async (req, res) => {
  if (await accountFromRequest(req)) return res.redirect(303, "/account");
  res.send(signupPage());
}));

accountPages.post("/account/signup", open(async (req, res) => {
  const v = { email: str(req.body.email), company: str(req.body.company) };
  if (!allow(`acct-signup:${ip(req)}`, 5)) return res.status(429).send(signupPage(v, `Too many accounts created from here in the last hour. Try again later, or email ${SUPPORT_EMAIL}.`));
  try {
    const a = await createAccount({ ...v, password: str(req.body.password) });
    await startSession(res, a.id);
    res.redirect(303, "/account/billing?ok=welcome");
  } catch (e) {
    if (e instanceof AccountError) return res.status(422).send(signupPage(v, e.message));
    throw e;
  }
}));

accountPages.get("/account/login", open(async (req, res) => {
  if (await accountFromRequest(req)) return res.redirect(303, "/account");
  res.send(loginPage("", undefined, req.query.reset === "1" ? "Your password was changed. Sign in with the new one." : req.query.deleted === "1" ? "Your account was deleted." : undefined));
}));

accountPages.post("/account/login", open(async (req, res) => {
  const email = str(req.body.email).trim().toLowerCase();
  // The connection first (so a blocked one adds nothing more), then this address from this connection, then the
  // address from anywhere. The last is loose on purpose: a stranger typing wrong passwords must not lock the owner out.
  if (!allow(`acct-login-ip:${ip(req)}`, 40) || !allow(`acct-login:${email}|${ip(req)}`, 10) || !allow(`acct-login:${email}`, 200))
    return res.status(429).send(loginPage(email, "Too many sign-in attempts. Wait an hour, or reset your password."));
  const a = await signIn(email, str(req.body.password));
  if (!a) return res.status(401).send(loginPage(email, "That email and password don't match an account."));
  await startSession(res, a.id);
  res.redirect(303, "/account");
}));

accountPages.post("/account/logout", open(async (req, res) => {
  await endSession(req, res);
  res.redirect(303, "/account/login");
}));

const FORGOT_DONE = "If that email has an account, we've sent it a link to choose a new password. The link works for one hour.";
function forgotPage(done = false, error?: string) {
  return authPage("Reset your password", `
    <h1>Reset your password</h1>
    ${done ? `<div class="ac-msg" role="status">${esc(FORGOT_DONE)}</div><p class="soft">Nothing in your inbox? Check spam, or email ${esc(SUPPORT_EMAIL)}.</p>` : `${errBox(error)}
    <p class="soft">Enter your account's email and we'll send a link to choose a new password.</p>
    <form class="ac-form" method="post" action="/account/forgot">
      ${field("Email", "email", "email", `required autocomplete="email"`)}
      <button class="btn green" type="submit" style="justify-content:center">Email me a reset link</button>
    </form>`}
    <p class="soft"><a href="/account/login">Back to sign in</a></p>`);
}

accountPages.get("/account/forgot", open(async (_req, res) => void res.send(forgotPage())));

accountPages.post("/account/forgot", open(async (req, res) => {
  const email = str(req.body.email).trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return res.status(422).send(forgotPage(false, "Enter a valid email address."));
  // The answer is the same whether or not the address has an account, and whether or not a limit was hit.
  if (allow(`acct-forgot-ip:${ip(req)}`, 8) && allow(`acct-forgot:${email}`, 3)) {
    const a = await accountByEmail(email);
    if (a) {
      const link = `${BASE_URL}/account/reset?token=${await createResetToken(a.id)}`;
      // Not awaited: the answer takes the same time whether or not the address has an account.
      void sendAccountEmail(a.email, `Reset your ${BRAND} password`, "Choose a new password", [
        `Someone asked to reset the password for the ${esc(BRAND)} account of <b>${esc(a.company)}</b>.`,
        "The button below works once, for one hour. If you didn't ask for this, ignore this email: your password stays as it is.",
      ], { href: link, label: "Choose a new password" }).catch((e) => console.error("reset email failed:", (e as Error).message));
    }
  }
  res.send(forgotPage(true));
}));

function resetPage(token: string, error?: string) {
  return authPage("Choose a new password", `
    <h1>Choose a new password</h1>${errBox(error)}
    <form class="ac-form" method="post" action="/account/reset">
      <input type="hidden" name="token" value="${esc(token)}">
      ${field("New password", "password", "password", `required minlength="${PASSWORD_MIN}" maxlength="200" autocomplete="new-password"`, `At least ${PASSWORD_MIN} characters.`)}
      <button class="btn green" type="submit" style="justify-content:center">Save new password</button>
    </form>`);
}
const BAD_LINK = () => authPage("Link expired", `<h1>This link has expired</h1><p class="soft">Reset links work once, for one hour.</p><div><a class="btn" href="/account/forgot">Send me a new link</a></div>`);

accountPages.get("/account/reset", open(async (req, res) => {
  const token = str(req.query.token);
  if (!(await accountForResetToken(token))) return res.status(410).send(BAD_LINK());
  res.send(resetPage(token));
}));

accountPages.post("/account/reset", open(async (req, res) => {
  const token = str(req.body.token);
  if (!allow(`acct-reset-ip:${ip(req)}`, 20)) return res.status(429).send(BAD_LINK());
  const a = await accountForResetToken(token);
  if (!a) return res.status(410).send(BAD_LINK());
  try {
    await setPassword(a.id, str(req.body.password), { revokeKey: true }); // also ends every session, the link and the API key
  } catch (e) {
    if (e instanceof AccountError) return res.status(422).send(resetPage(token, e.message));
    throw e;
  }
  await sendAccountEmail(a.email, `Your ${BRAND} password was changed`, "Your password was changed", [
    `The password for the ${esc(BRAND)} account of <b>${esc(a.company)}</b> was just changed.`,
    `If this wasn't you, reset it again right away and email ${esc(SUPPORT_EMAIL)}.`,
  ], { href: `${BASE_URL}/account/forgot`, label: "Reset password" }).catch((e) => console.error("password notice failed:", (e as Error).message));
  res.redirect(303, "/account/login?reset=1");
}));

// ---------------------------------------------------------------------------------------------
// Signed-in tabs
accountPages.get("/account", authed(async (req, res) => {
  const a = await syncIfStale(req.account);
  res.send(accountShell(a, "overview", overviewTab(a, await accountOrders(a.id), await walletEntries(a.id, 6)), flash(req)));
}));

accountPages.get("/account/mail", authed(async (req, res) => {
  res.send(accountShell(req.account, "mail", mailTab(req.account, await accountOrders(req.account.id)), flash(req)));
}));

const historyQuery = (req: Request): HistoryQuery => ({
  q: str(req.query.q).slice(0, 100), status: str(req.query.status), kind: str(req.query.kind), from: str(req.query.from), to: str(req.query.to), page: str(req.query.page),
});

accountPages.get("/account/history", authed(async (req, res) => {
  res.send(accountShell(req.account, "history", historyTab(req.account, await accountOrders(req.account.id), historyQuery(req)), flash(req)));
}));

accountPages.get("/account/history.csv", authed(async (req, res) => {
  const rows = filterHistory(await accountOrders(req.account.id), historyQuery(req));
  res.set({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="sendpaper-mail-${new Date().toISOString().slice(0, 10)}.csv"` });
  res.send("\uFEFF" + historyCsv(rows));
}));

// "Send mail": the normal form, with the account's return address and email filled in. The form's order is tied to
// the account because the browser is signed in (api.ts), and is then paid from the balance on its order page.
accountPages.get("/account/send", authed(async (req, res) => {
  const a = req.account, q = new URLSearchParams();
  const f = a.from_address as Record<string, unknown> | null;
  if (f) for (const k of ["name", "line1", "line2", "city", "state", "zip"]) if (f[k]) q.set(`from_${k}`, String(f[k]));
  q.set("email", a.email);
  const kind = ["letter", "certified", "postcard"].find((k) => k === req.query.kind);
  res.redirect(303, `/send${kind ? `/${kind}` : ""}?${q}`);
}));

// Pay for an unpaid order, or a whole cart, from the balance. `ref` is the order id or the cart id.
accountPages.post("/account/pay", authed(async (req, res) => {
  const ref = str(req.body.ref);
  if (!/^(ord|batch)_[0-9a-z]{16}$/.test(ref)) return res.status(400).type("text/plain").send("Bad request.");
  const back = ref.startsWith("batch_") ? `/b/${ref}` : `/o/${ref}`;
  try {
    await payFromBalance(req.account, await payableOrders(req.account, ref));
    res.redirect(303, back);
  } catch (e) {
    if (!(e instanceof BalanceError)) throw e;
    res.status(e.code === "insufficient_balance" ? 402 : 409).send(accountShell(req.account, "billing", `
      <div class="ac-msg err" role="alert">${esc(e.message)}</div>
      <div style="display:flex;gap:10px;flex-wrap:wrap"><a class="btn green" href="/account/billing">Add to your balance</a><a class="btn alt" href="${back}">Back to your mail</a></div>`, { title: "Not paid" }));
  }
}));

// ---------------------------------------------------------------------------------------------
// Billing
const day = (d: Date | string | null) => (d ? new Date(d).toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric" }) : "");
const post = (action: string, label: string, cls = "btn", extra = "") => `<form method="post" action="${action}" style="margin:0">${extra}<button class="${cls}" type="submit">${label}</button></form>`;
const ENTRY_KIND: Record<WalletEntry["kind"], string> = { plan: "Monthly plan", topup: "Top-up", order: "Mail", refund: "Refund", adjust: "Adjustment" };

function billingTab(a: Account, entries: WalletEntry[]) {
  const active = a.plan_status === "active";
  const plan = active
    ? `<p><b>${esc(PLAN.name)} plan · ${usd(PLAN.monthlyCents)} a month.</b> ${a.plan_cancels
        ? `It ends on ${esc(day(a.plan_renews_at))} and won't renew. Your balance stays yours to use.`
        : `On ${esc(day(a.plan_renews_at))} it renews and adds ${usd(PLAN.monthlyCents)} to your balance (${PLAN.letters} letters).`}</p>
       <div style="display:flex;gap:10px;flex-wrap:wrap">${a.plan_cancels ? post("/account/billing/resume", "Keep my plan") : post("/account/billing/cancel", "Cancel plan", "btn alt")}</div>`
    : a.plan_status === "past_due" || a.plan_status === "unpaid"
      ? `<p><b>Your last payment didn't go through.</b> Stripe will try the card again. Your balance still works; nothing is added to it until the payment succeeds.</p>`
      : `<p><b>${esc(PLAN.name)} plan · ${usd(PLAN.monthlyCents)} a month.</b> Each month adds ${usd(PLAN.monthlyCents)} to your balance: ${PLAN.letters} letters at ${usd(PLAN.letterCents)} each (a single letter is ${usd(PRODUCTS.letter.cents)} without a plan). What you don't use stays in your balance.</p>
         <div>${billingOn() ? post("/account/billing/subscribe", `Start the plan · ${usd(PLAN.monthlyCents)} a month`, "btn green") : `<span class="soft">Billing isn't switched on here.</span>`}</div>
         <p class="soft" style="font-size:.88rem">You pay on Stripe's secure page. Cancel any time: the plan then runs to the end of the month you've paid for.</p>`;
  const rates: [string, number][] = [
    ["Letter", PLAN.letterCents],
    ...(["letter_certified", "letter_certified_rr", "postcard_4x6"] as const).map((p): [string, number] => [PRODUCTS[p].name, PRODUCTS[p].cents]),
    ["Add color printing to a letter", COLOR_LETTER_CENTS],
    ["Add express delivery (USPS Priority Mail)", EXPRESS_CENTS],
  ];
  return `
    <div class="ac-stats">
      <div class="ac-stat"><span class="k">Balance</span><span class="v">${usd(a.balance_cents)}</span><span class="s">${lettersFor(a.balance_cents)} letters at ${usd(PLAN.letterCents)}</span></div>
      <div class="ac-stat"><span class="k">Plan</span><span class="v">${active ? esc(PLAN.name) : "None"}</span><span class="s">${active ? (a.plan_cancels ? `Ends ${esc(day(a.plan_renews_at))}` : `Renews ${esc(day(a.plan_renews_at))}`) : "Not started"}</span></div>
    </div>
    <div class="card" style="gap:12px"><h2>Plan</h2>${plan}</div>
    <div class="card" style="gap:12px"><h2>Add to your balance</h2>
      <p class="soft">Sending more than ${PLAN.letters} letters this month? Add to your balance. Every letter still costs ${usd(PLAN.letterCents)}.</p>
      ${active && billingOn()
        ? `<div style="display:flex;gap:10px;flex-wrap:wrap">${PLAN.topUps.map((c) => post("/account/billing/topup", `Add ${usd(c)} · ${lettersFor(c)} letters`, "btn alt", `<input type="hidden" name="cents" value="${c}">`)).join("")}</div>`
        : `<p class="soft">${active ? "Billing isn't switched on here." : "Start the plan first; then you can add more at any time."}</p>`}
    </div>
    <div class="card" style="gap:12px"><h2>What mail costs from your balance</h2>
      <div class="ac-table-wrap"><table class="ac-table"><thead><tr><th scope="col">What</th><th scope="col" class="num">Each</th></tr></thead><tbody>
      ${rates.map(([n, c]) => `<tr><td>${esc(n)}</td><td class="num">${usd(c)}</td></tr>`).join("")}</tbody></table></div>
      <p class="soft" style="font-size:.88rem">Printing and postage are included. Only a regular letter has the plan price; everything else is the same price as on the website.</p>
    </div>
    <div style="display:grid;gap:12px"><div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><h2>Balance history</h2>${post("/account/billing/refresh", "Refresh from Stripe", "ac-linkbtn")}</div>
      ${entries.length ? `<div class="ac-table-wrap"><table class="ac-table"><thead><tr><th scope="col">Date</th><th scope="col">Type</th><th scope="col">Details</th><th scope="col" class="num">Amount</th></tr></thead><tbody>
        ${entries.map((e) => `<tr><td style="white-space:nowrap">${esc(day(e.at))}</td><td>${ENTRY_KIND[e.kind] ?? esc(e.kind)}</td><td>${e.kind === "order" ? `<a href="/o/${esc(e.ref ?? "")}">${esc(e.note ?? "Mail")}</a>` : esc(e.note ?? "")}</td><td class="num"${e.cents > 0 ? ' style="color:var(--ok)"' : ""}>${e.cents > 0 ? "+" : ""}${usd(e.cents)}</td></tr>`).join("")}
        </tbody></table></div>` : `<div class="ac-empty">Nothing yet. Your plan payments, top-ups and mail will be listed here.</div>`}
    </div>`;
}

accountPages.get("/account/billing", authed(async (req, res) => {
  // Back from Stripe Checkout: ask Stripe now, so the balance is right on the page they land on.
  const back = Boolean(req.query.session_id);
  const before = req.account.balance_cents;
  const a = await syncIfStale(req.account, back);
  if (back) return res.redirect(303, `/account/billing?ok=${a.balance_cents > before || a.plan_status === "active" ? "paid" : "pending"}`);
  res.send(accountShell(a, "billing", billingTab(a, await walletEntries(a.id)), flash(req)));
}));

async function toStripe(res: Response, url: Promise<string>) {
  try {
    res.redirect(303, await url);
  } catch (e) {
    console.error("account billing:", (e as Error).message);
    res.redirect(303, "/account/billing?err=billing");
  }
}
accountPages.post("/account/billing/subscribe", authed(async (req, res) => {
  // Never a second subscription: check with Stripe first.
  const a = await syncIfStale(req.account, true);
  if (a.plan_status === "active") return res.redirect(303, "/account/billing");
  await toStripe(res, planCheckoutUrl(a));
}));
accountPages.post("/account/billing/topup", authed(async (req, res) => {
  const cents = Number(str(req.body.cents));
  if (!PLAN.topUps.includes(cents)) return res.redirect(303, "/account/billing?err=amount");
  if (req.account.plan_status !== "active") return res.redirect(303, "/account/billing?err=plan");
  await toStripe(res, topUpCheckoutUrl(req.account, cents));
}));
const planChange = (cancel: boolean) => authed(async (req, res) => {
  try {
    await cancelPlan(req.account, cancel);
    res.redirect(303, `/account/billing?ok=${cancel ? "cancelled" : "resumed"}`);
  } catch (e) {
    console.error("account plan change:", (e as Error).message);
    res.redirect(303, "/account/billing?err=billing");
  }
});
accountPages.post("/account/billing/cancel", planChange(true));
accountPages.post("/account/billing/resume", planChange(false));
accountPages.post("/account/billing/refresh", authed(async (req, res) => {
  await syncIfStale(req.account, true);
  res.redirect(303, "/account/billing?ok=refreshed");
}));

// ---------------------------------------------------------------------------------------------
// Settings
function settingsTab(a: Account, newKey?: string) {
  const f = (a.from_address ?? {}) as Record<string, string | undefined>;
  const v = (k: string) => esc(f[k] ?? "");
  return `
    <div class="card" style="gap:14px"><h2>Company and return address</h2>
      <p class="soft">The return address is filled in for you each time you send mail. You can still change it on a single piece.</p>
      <form class="ac-form" method="post" action="/account/settings/profile">
        ${field("Company name", "company", "text", `required maxlength="120" value="${esc(a.company)}"`)}
        ${field("Name on the return address", "name", "text", `maxlength="60" value="${v("name")}"`, "A person's name or the company's.")}
        ${field("Street address", "line1", "text", `maxlength="64" autocomplete="address-line1" value="${v("line1")}"`)}
        ${field("Apartment, suite or unit (optional)", "line2", "text", `maxlength="64" autocomplete="address-line2" value="${v("line2")}"`)}
        <div class="row">${field("City", "city", "text", `maxlength="40" value="${v("city")}"`)}${field("State", "state", "text", `maxlength="2" placeholder="TX" value="${v("state")}"`)}</div>
        ${field("ZIP code", "zip", "text", `maxlength="10" inputmode="numeric" value="${v("zip")}"`)}
        <div><button class="btn" type="submit">Save</button></div>
      </form>
    </div>
    <div class="card" style="gap:14px"><h2>Sign-in</h2>
      <p class="soft">You sign in as <b>${esc(a.email)}</b>.</p>
      <form class="ac-form" method="post" action="/account/settings/password">
        ${field("Current password", "current", "password", `required autocomplete="current-password"`)}
        ${field("New password", "password", "password", `required minlength="${PASSWORD_MIN}" maxlength="200" autocomplete="new-password"`, `At least ${PASSWORD_MIN} characters. Changing it signs out every other browser.`)}
        <div><button class="btn" type="submit">Change password</button></div>
      </form>
      ${post("/account/logout", "Sign out", "btn alt")}
    </div>
    <div class="card" style="gap:14px"><h2>API key</h2>
      <p class="soft">For sending mail from your own software. Mail created with the key is paid from your balance right away, with no checkout. <a href="${esc(docsUrl("/api/introduction"))}" target="_blank" rel="noopener">API docs</a></p>
      ${newKey
        ? `<div class="ac-msg" role="status"><b>Your new key. Copy it now: we can't show it again.</b><br><code style="word-break:break-all">${esc(newKey)}</code></div>
           <pre><code>curl ${esc(BASE_URL)}/v1/letters \\
  -H "Authorization: Bearer ${esc(newKey)}" \\
  -H "Content-Type: application/json" \\
  -d '{"to": {…}, "from": {…}, "content": {"body": "Hello"}}'</code></pre>`
        : a.api_key_hint ? `<p>Your key ends in <code>…${esc(a.api_key_hint)}</code>.</p>` : `<p class="soft">No key yet.</p>`}
      <form class="ac-form" method="post" action="/account/settings/api-key">
        ${field("Your password, to confirm", "current", "password", `required autocomplete="current-password"`, a.api_key_hint ? "Replacing the key stops the old one working straight away." : "A key can spend your balance, so we ask for your password first.")}
        <div><button class="btn" type="submit">${a.api_key_hint ? "Replace the key" : "Create an API key"}</button></div>
      </form>
      ${a.api_key_hint ? post("/account/settings/api-key/revoke", "Revoke the key", "btn alt") : ""}
      <p class="soft" style="font-size:.88rem">Resetting your password by email also revokes the key.</p>
    </div>
    <div class="card" style="gap:14px"><h2>Delete account</h2>
      <p class="soft">This ends your plan now, signs you out everywhere and removes your sign-in. Mail that is already paid for is still printed and mailed. ${a.balance_cents > 0 ? `You have ${usd(a.balance_cents)} of balance left: email ${esc(SUPPORT_EMAIL)} before deleting if you want to ask about it.` : ""}</p>
      <form class="ac-form" method="post" action="/account/settings/delete" onsubmit="return confirm('Delete this account? This cannot be undone.')">
        ${field("Your password, to confirm", "current", "password", `required autocomplete="current-password"`)}
        <div><button class="btn alt" type="submit" style="color:var(--bad)">Delete this account</button></div>
      </form>
    </div>`;
}

const settings = (req: Authed, res: Response, opts: { error?: string; flash?: string; newKey?: string; status?: number } = {}) =>
  res.status(opts.status ?? 200).send(accountShell(req.account, "settings", settingsTab(req.account, opts.newKey), { ...flash(req), ...(opts.error ? { error: opts.error } : {}), ...(opts.flash ? { flash: opts.flash } : {}) }));

accountPages.get("/account/settings", authed(async (req, res) => void settings(req, res)));

accountPages.post("/account/settings/profile", authed(async (req, res) => {
  const b = req.body as Record<string, unknown>;
  const typed = ["name", "line1", "line2", "city", "state", "zip"].some((k) => str(b[k]).trim());
  try {
    let from = null;
    if (typed) {
      const p = AddressSchema.safeParse({ name: str(b.name) || str(b.company), line1: str(b.line1), line2: str(b.line2) || undefined, city: str(b.city), state: str(b.state), zip: str(b.zip) });
      if (!p.success) return settings(req, res, { status: 422, error: `Return address: ${p.error.issues[0].message}.` });
      from = p.data;
    }
    await updateProfile(req.account.id, { company: str(b.company), from_address: from });
    res.redirect(303, "/account/settings?ok=profile");
  } catch (e) {
    if (e instanceof AccountError) return settings(req, res, { status: 422, error: e.message });
    throw e;
  }
}));

// Changing the password, replacing the API key and deleting the account each ask for the current password again:
// a browser left signed in is not enough.
const passwordOk = async (req: Authed) => allow(`acct-reauth:${req.account.id}`, 15) && (await checkPassword(str(req.body.current), req.account.password_hash));

accountPages.post("/account/settings/password", authed(async (req, res) => {
  if (!(await passwordOk(req))) return settings(req, res, { status: 403, error: "Your current password is not right." });
  try {
    await setPassword(req.account.id, str(req.body.password));
  } catch (e) {
    if (e instanceof AccountError) return settings(req, res, { status: 422, error: e.message });
    throw e;
  }
  await startSession(res, req.account.id); // this browser stays signed in
  await sendAccountEmail(req.account.email, `Your ${BRAND} password was changed`, "Your password was changed", [
    `The password for the ${esc(BRAND)} account of <b>${esc(req.account.company)}</b> was just changed.`,
    `If this wasn't you, reset it right away and email ${esc(SUPPORT_EMAIL)}.`,
  ], { href: `${BASE_URL}/account/forgot`, label: "Reset password" }).catch((e) => console.error("password notice failed:", (e as Error).message));
  res.redirect(303, "/account/settings?ok=password");
}));

accountPages.post("/account/settings/api-key", authed(async (req, res) => {
  if (!(await passwordOk(req))) return settings(req, res, { status: 403, error: "Your password is not right, so no key was created." });
  const key = await createApiKey(req.account.id);
  req.account = { ...req.account, api_key_hint: key.slice(-4) };
  settings(req, res, { newKey: key });
}));
accountPages.post("/account/settings/api-key/revoke", authed(async (req, res) => {
  await revokeApiKey(req.account.id);
  res.redirect(303, "/account/settings?ok=key_revoked");
}));

accountPages.post("/account/settings/delete", authed(async (req, res) => {
  if (!(await passwordOk(req))) return settings(req, res, { status: 403, error: "Your password is not right, so the account was not deleted." });
  // Stop the plan first: if Stripe can't be reached, the account stays, so nothing keeps charging an account that is gone.
  try {
    await endPlanNow(req.account);
  } catch (e) {
    console.error("account delete, ending the plan:", (e as Error).message);
    return settings(req, res, { status: 503, error: `We couldn't end your plan just now, so the account was not deleted. Try again in a few minutes, or email ${SUPPORT_EMAIL}.` });
  }
  const { email, company } = req.account;
  await deleteAccount(req.account.id);
  res.clearCookie("sp_acct", { path: "/" });
  await sendAccountEmail(email, `Your ${BRAND} account was deleted`, "Your account was deleted", [
    `The ${esc(BRAND)} account of <b>${esc(company)}</b> was deleted and its plan has ended. Nothing more will be charged.`,
    `If this wasn't you, email ${esc(SUPPORT_EMAIL)}.`,
  ]).catch((e) => console.error("delete notice failed:", (e as Error).message));
  res.redirect(303, "/account/login?deleted=1");
}));

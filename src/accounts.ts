// Business accounts (Ryan, 2026-12-28: "enterprise accounts" MVP). One login per company (no roles yet), a monthly
// plan paid through Stripe, and a prepaid balance that mail is paid from, so Stripe's fee is paid once a month and
// not on every letter. This file is the data layer: accounts, passwords, sessions, reset links, API keys and the
// balance. Pages are in account-pages.ts, the dashboard tabs in account-dash.ts, Stripe in account-billing.ts.
//
// Money: accounts.balance_cents is the balance; wallet_entries is its ledger (every change is one row). Both change
// in ONE SQL statement each time, so they cannot drift apart and two requests cannot spend the same cents.
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";
import { ACCOUNT_PLAN, BASE_URL } from "./config.ts";
import { pool } from "./db.ts";
import { newId, type OrderRow, type SenderAddress } from "./orders.ts";

export type Account = {
  id: string;
  email: string;
  company: string;
  password_hash: string;
  balance_cents: number;
  from_address: SenderAddress | null;
  stripe_customer: string | null;
  stripe_subscription: string | null;
  // "none" (never subscribed), "active", "past_due", "canceled" (Stripe's words, kept as they are).
  plan_status: string;
  plan_renews_at: Date | null;
  plan_cancels: boolean; // the plan ends at plan_renews_at instead of renewing
  api_key_hint: string | null; // last 4 characters, shown in settings; the key itself is never stored
  billing_synced_at: Date | null;
  created_at: Date;
  deleted_at: Date | null;
};

export type WalletEntry = {
  id: string;
  account_id: string;
  at: Date;
  cents: number; // positive = added, negative = spent
  kind: "plan" | "topup" | "order" | "refund" | "adjust";
  ref: string | null; // Stripe invoice or session id, or the order id
  note: string | null;
};

export const PLAN = ACCOUNT_PLAN;
export const usd = (cents: number) => `${cents < 0 ? "−" : ""}$${(Math.abs(cents) / 100).toFixed(2)}`;
// How many plan-rate letters a balance pays for.
export const lettersFor = (cents: number) => Math.max(0, Math.floor(cents / PLAN.letterCents));

// ---------------------------------------------------------------------------------------------
// Passwords: scrypt with a random salt per password. Stored as "scrypt$<salt>$<hash>" (hex).
export const PASSWORD_MIN = 10;
const scryptHex = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) => scrypt(password.normalize("NFKC"), salt, 64, (e, key) => (e ? reject(e) : resolve(key))));
export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("hex")}$${(await scryptHex(password, salt)).toString("hex")}`;
}
export async function checkPassword(password: string, stored: string) {
  const [scheme, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const want = Buffer.from(hash, "hex");
  const got = await scryptHex(password, Buffer.from(salt, "hex"));
  return want.length === got.length && timingSafeEqual(want, got);
}
// A wrong email costs the same time as a wrong password, so timing doesn't show which emails have accounts.
const DUMMY_HASH = "scrypt$00000000000000000000000000000000$" + "0".repeat(128);

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const token = () => randomBytes(32).toString("base64url");
export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s.]{2,}$/;
const cleanEmail = (e: string) => e.trim().toLowerCase();

// ---------------------------------------------------------------------------------------------
// Accounts
export async function getAccount(id: string): Promise<Account | null> {
  const { rows } = await pool.query<Account>("SELECT * FROM accounts WHERE id = $1 AND deleted_at IS NULL", [id]);
  return rows[0] ?? null;
}
export async function accountByEmail(email: string): Promise<Account | null> {
  const { rows } = await pool.query<Account>("SELECT * FROM accounts WHERE lower(email) = $1 AND deleted_at IS NULL", [cleanEmail(email)]);
  return rows[0] ?? null;
}
export async function accountByCustomer(customer: string): Promise<Account | null> {
  const { rows } = await pool.query<Account>("SELECT * FROM accounts WHERE stripe_customer = $1 AND deleted_at IS NULL", [customer]);
  return rows[0] ?? null;
}

export class AccountError extends Error {
  field: string;
  constructor(field: string, message: string) {
    super(message);
    this.field = field;
  }
}

export function passwordProblem(password: string) {
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (password.length > 200) return "Use 200 characters or fewer.";
  return null;
}

export async function createAccount(input: { email: string; company: string; password: string }): Promise<Account> {
  const email = cleanEmail(input.email), company = input.company.trim().slice(0, 120);
  if (!EMAIL_RE.test(email) || email.length > 200) throw new AccountError("email", "Enter a valid email address.");
  if (!company) throw new AccountError("company", "Enter your company name.");
  const bad = passwordProblem(input.password);
  if (bad) throw new AccountError("password", bad);
  if (await accountByEmail(email)) throw new AccountError("email", "An account with this email already exists. Sign in, or reset your password.");
  const { rows } = await pool.query<Account>(
    "INSERT INTO accounts (id, email, company, password_hash) VALUES ($1, $2, $3, $4) RETURNING *",
    [newId("acct"), email, company, await hashPassword(input.password)],
  );
  return rows[0];
}

export async function signIn(email: string, password: string): Promise<Account | null> {
  const a = await accountByEmail(email);
  const ok = await checkPassword(password, a?.password_hash ?? DUMMY_HASH);
  return a && ok ? a : null;
}

// `revokeKey`: a reset by email link also ends the API key. Whoever held the account before (someone who signed up
// with an address that wasn't theirs, or who got into it) must not keep a key that spends the balance.
export async function setPassword(accountId: string, password: string, opts: { revokeKey?: boolean } = {}) {
  const bad = passwordProblem(password);
  if (bad) throw new AccountError("password", bad);
  await pool.query("UPDATE accounts SET password_hash = $2 WHERE id = $1", [accountId, await hashPassword(password)]);
  if (opts.revokeKey) await revokeApiKey(accountId);
  // Every other browser is signed out and every reset link stops working.
  await pool.query("DELETE FROM account_sessions WHERE account_id = $1", [accountId]);
  await pool.query("DELETE FROM account_tokens WHERE account_id = $1", [accountId]);
}

export async function updateProfile(accountId: string, p: { company?: string; from_address?: SenderAddress | null }) {
  if (p.company !== undefined) {
    const company = p.company.trim().slice(0, 120);
    if (!company) throw new AccountError("company", "Enter your company name.");
    await pool.query("UPDATE accounts SET company = $2 WHERE id = $1", [accountId, company]);
  }
  if (p.from_address !== undefined) await pool.query("UPDATE accounts SET from_address = $2 WHERE id = $1", [accountId, p.from_address ? JSON.stringify(p.from_address) : null]);
}

// Deleting keeps the row (orders and the ledger still point at it) but removes what identifies the login: the email,
// the password, the API key and every session. The email can be used for a new account afterwards.
export async function deleteAccount(accountId: string) {
  await pool.query("DELETE FROM account_sessions WHERE account_id = $1", [accountId]);
  await pool.query("DELETE FROM account_tokens WHERE account_id = $1", [accountId]);
  await pool.query(
    "UPDATE accounts SET deleted_at = now(), email = 'deleted:' || id, password_hash = '', api_key_hash = NULL, api_key_hint = NULL, from_address = NULL WHERE id = $1",
    [accountId],
  );
}

// ---------------------------------------------------------------------------------------------
// Sessions: a random token in an HttpOnly cookie; only its SHA-256 is stored. 30 days, renewed by signing in again.
export const SESSION_COOKIE = "sp_acct";
const SESSION_DAYS = 30;
const secure = BASE_URL.startsWith("https://");

export function readCookie(req: Request, name: string) {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) {
      try { return decodeURIComponent(part.slice(i + 1).trim()); } catch { return undefined; }
    }
  }
  return undefined;
}

export async function startSession(res: Response, accountId: string) {
  const t = token();
  await pool.query(`INSERT INTO account_sessions (token_hash, account_id, expires_at) VALUES ($1, $2, now() + interval '${SESSION_DAYS} days')`, [sha(t), accountId]);
  res.cookie(SESSION_COOKIE, t, { maxAge: SESSION_DAYS * 24 * 3600 * 1000, httpOnly: true, sameSite: "lax", secure, path: "/" });
}

export async function endSession(req: Request, res: Response) {
  const t = readCookie(req, SESSION_COOKIE);
  if (t) await pool.query("DELETE FROM account_sessions WHERE token_hash = $1", [sha(t)]);
  res.clearCookie(SESSION_COOKIE, { path: "/" });
}

// The signed-in account for this request, or null. Never throws: a database hiccup reads as signed out.
export async function accountFromRequest(req: Request): Promise<Account | null> {
  const t = readCookie(req, SESSION_COOKIE);
  if (!t || t.length > 100) return null;
  try {
    const { rows } = await pool.query<Account>(
      `SELECT a.* FROM account_sessions s JOIN accounts a ON a.id = s.account_id
       WHERE s.token_hash = $1 AND s.expires_at > now() AND a.deleted_at IS NULL`,
      [sha(t)],
    );
    return rows[0] ?? null;
  } catch (e) {
    console.error("account session lookup", e);
    return null;
  }
}

// ---------------------------------------------------------------------------------------------
// Password reset links: single use, one hour. Only the token's hash is stored.
export async function createResetToken(accountId: string) {
  const t = token();
  await pool.query("DELETE FROM account_tokens WHERE account_id = $1 OR expires_at < now()", [accountId]);
  await pool.query("INSERT INTO account_tokens (token_hash, account_id, kind, expires_at) VALUES ($1, $2, 'reset', now() + interval '1 hour')", [sha(t), accountId]);
  return t;
}
export async function accountForResetToken(t: string): Promise<Account | null> {
  if (!t || t.length > 100) return null;
  const { rows } = await pool.query<{ account_id: string }>("SELECT account_id FROM account_tokens WHERE token_hash = $1 AND kind = 'reset' AND expires_at > now()", [sha(t)]);
  return rows[0] ? getAccount(rows[0].account_id) : null;
}

// ---------------------------------------------------------------------------------------------
// API keys: "sp_live_<random>", shown once. Mail created with the key is paid from the balance right away.
export async function createApiKey(accountId: string) {
  const key = `sp_live_${randomBytes(24).toString("base64url")}`;
  await pool.query("UPDATE accounts SET api_key_hash = $2, api_key_hint = $3 WHERE id = $1", [accountId, sha(key), key.slice(-4)]);
  return key;
}
export async function revokeApiKey(accountId: string) {
  await pool.query("UPDATE accounts SET api_key_hash = NULL, api_key_hint = NULL WHERE id = $1", [accountId]);
}
export async function accountForApiKey(key: string): Promise<Account | null> {
  if (!/^sp_live_[A-Za-z0-9_-]{20,60}$/.test(key)) return null;
  const { rows } = await pool.query<Account>("SELECT * FROM accounts WHERE api_key_hash = $1 AND deleted_at IS NULL", [sha(key)]);
  return rows[0] ?? null;
}

// ---------------------------------------------------------------------------------------------
// The balance. `ref` makes a credit happen once: the same Stripe invoice or checkout can be reported by the webhook,
// by the redirect back from Stripe and by the periodic sync, and only the first one adds money.
export async function creditWallet(accountId: string, cents: number, kind: WalletEntry["kind"], ref: string, note: string): Promise<boolean> {
  if (!Number.isInteger(cents) || cents <= 0) throw new Error("credit must be a positive whole number of cents");
  const { rowCount } = await pool.query(
    `WITH ins AS (
       INSERT INTO wallet_entries (account_id, cents, kind, ref, note) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (account_id, kind, ref) DO NOTHING RETURNING cents)
     UPDATE accounts SET balance_cents = balance_cents + (SELECT cents FROM ins) WHERE id = $1 AND EXISTS (SELECT 1 FROM ins)`,
    [accountId, cents, kind, ref, note],
  );
  return Boolean(rowCount);
}

// Takes `cents` for one order, only if the balance covers it and the order was not charged before. True = charged.
export async function debitForOrder(accountId: string, orderId: string, cents: number, note: string): Promise<boolean> {
  if (!Number.isInteger(cents) || cents < 0) throw new Error("debit must be a whole number of cents");
  try {
    const { rowCount } = await pool.query(
      `WITH upd AS (
         UPDATE accounts SET balance_cents = balance_cents - $2
         WHERE id = $1 AND deleted_at IS NULL AND balance_cents >= $2
           AND NOT EXISTS (SELECT 1 FROM wallet_entries WHERE account_id = $1 AND kind = 'order' AND ref = $3)
         RETURNING id)
       INSERT INTO wallet_entries (account_id, cents, kind, ref, note) SELECT $1, -$2::int, 'order', $3, $4 FROM upd`,
      [accountId, cents, orderId, note],
    );
    return Boolean(rowCount);
  } catch (e) {
    // Two requests for the same order at once: the unique index stops the second, and its whole statement is undone.
    if ((e as { code?: string }).code === "23505") return false;
    throw e;
  }
}

// Was this order charged to the balance and not refunded? Used to finish a payment that was interrupted between the
// charge and marking the order paid.
export async function orderCharged(accountId: string, orderId: string): Promise<boolean> {
  const { rows } = await pool.query<{ kind: string }>("SELECT kind FROM wallet_entries WHERE account_id = $1 AND ref = $2 AND kind IN ('order', 'refund')", [accountId, orderId]);
  return rows.some((r) => r.kind === "order") && !rows.some((r) => r.kind === "refund");
}

export async function walletEntries(accountId: string, limit = 200): Promise<WalletEntry[]> {
  const { rows } = await pool.query<WalletEntry>("SELECT * FROM wallet_entries WHERE account_id = $1 ORDER BY at DESC, id DESC LIMIT $2", [accountId, limit]);
  return rows;
}

// ---------------------------------------------------------------------------------------------
// The account's mail. Cancelled pieces (removed from a cart, or replaced by an edit) are left out unless asked for.
export async function accountOrders(accountId: string, opts: { includeCancelled?: boolean; limit?: number } = {}): Promise<OrderRow[]> {
  const { rows } = await pool.query<OrderRow>(
    `SELECT * FROM orders WHERE account_id = $1 ${opts.includeCancelled ? "" : "AND status <> 'cancelled'"} ORDER BY created_at DESC LIMIT $2`,
    [accountId, opts.limit ?? 2000],
  );
  return rows;
}

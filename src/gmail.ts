// Gmail for the outreach mailboxes (outreach.ts). One Google service account with domain-wide delegation acts as each
// mailbox of the outreach Workspace domain: the Workspace admin authorizes the account's client ID for the two scopes
// below (admin.google.com > Security > API controls > Domain-wide delegation), and no mailbox signs in by itself.
// OUTREACH_GOOGLE_SA holds the account's JSON key (raw or base64). Unset = outreach never sends or reads anything.
import { createSign } from "node:crypto";
import { env } from "./config.ts";

export const GMAIL_SCOPES = ["https://www.googleapis.com/auth/gmail.send", "https://www.googleapis.com/auth/gmail.readonly"];

type ServiceAccount = { client_email: string; private_key: string; client_id?: string };
export function serviceAccount(raw = env.outreachGoogleSa): ServiceAccount | null {
  if (!raw.trim()) return null;
  for (const text of [raw, Buffer.from(raw, "base64").toString("utf8")]) {
    try {
      const j = JSON.parse(text);
      if (j?.client_email && j?.private_key) return j;
    } catch { /* try the next form */ }
  }
  return null;
}
export const gmailReady = () => Boolean(serviceAccount());

// A response from Google that says no. `status` 0 = no response at all (network), so the outcome is unknown.
export class GmailError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");
const tokens = new Map<string, { token: string; exp: number }>();

export async function gmailToken(mailbox: string): Promise<string> {
  const sa = serviceAccount();
  if (!sa) throw new GmailError(401, "OUTREACH_GOOGLE_SA is not set");
  const hit = tokens.get(mailbox);
  if (hit && hit.exp > Date.now() + 60_000) return hit.token;
  const iat = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({ iss: sa.client_email, sub: mailbox, scope: GMAIL_SCOPES.join(" "), aud: "https://oauth2.googleapis.com/token", iat, exp: iat + 3600 }));
  const sig = createSign("RSA-SHA256").update(`${head}.${claims}`).sign(sa.private_key, "base64url");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${claims}.${sig}` }),
  });
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!res.ok || !body.access_token) {
    const why = `${body.error ?? res.status}${body.error_description ? `: ${body.error_description}` : ""}`;
    const hint = /unauthorized_client|access_denied/.test(why) ? " (is domain-wide delegation set for this client ID with both Gmail scopes, and is this a real mailbox?)" : "";
    throw new GmailError(res.status || 401, `Google sign-in for ${mailbox} failed: ${why}${hint}`);
  }
  tokens.set(mailbox, { token: body.access_token, exp: Date.now() + (body.expires_in ?? 3600) * 1000 });
  return body.access_token;
}

async function gmail<T>(mailbox: string, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = await gmailToken(mailbox);
  let res: Response;
  try {
    res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`, {
      method: init.method ?? "GET",
      headers: { Authorization: `Bearer ${token}`, ...(init.body ? { "Content-Type": "application/json" } : {}) },
      ...(init.body ? { body: JSON.stringify(init.body) } : {}),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (e) {
    throw new GmailError(0, `No answer from Gmail: ${e instanceof Error ? e.message : String(e)}`);
  }
  const body = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) {
    if (res.status === 401) tokens.delete(mailbox);
    throw new GmailError(res.status, `Gmail ${res.status}: ${body.error?.message ?? "unknown error"}`);
  }
  return body;
}

// ---- Building the message -------------------------------------------------------------------------------------

const clean = (s: string) => s.replace(/[\r\n]+/g, " ").trim();
// RFC 2047 for a header value that isn't plain ASCII (a subject or a display name).
const encodeWord = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, "utf8").toString("base64")}?=`);
const address = (email: string, name?: string) => {
  const n = clean(name ?? "").replace(/["\\<>]/g, "");
  return n ? `${/^[\x20-\x7e]*$/.test(n) ? `"${n}"` : encodeWord(n)} <${clean(email)}>` : clean(email);
};
const part = (type: string, content: string) =>
  `Content-Type: ${type}; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${Buffer.from(content, "utf8").toString("base64").replace(/.{76}/g, "$&\r\n")}\r\n`;

export type Mail = {
  from: string; fromName?: string; to: string; toName?: string; subject: string; text: string;
  html?: string; // with it the message is multipart/alternative; without, plain text only
  inReplyTo?: string; // the first email's Message-ID, so a follow-up lands in the same conversation
  headers?: Record<string, string>;
};
export function buildMime(m: Mail, boundary = `sp_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`) {
  const head = [
    `From: ${address(m.from, m.fromName)}`,
    `To: ${address(m.to, m.toName)}`,
    `Subject: ${encodeWord(clean(m.subject))}`,
    "MIME-Version: 1.0",
    ...(m.inReplyTo ? [`In-Reply-To: ${clean(m.inReplyTo)}`, `References: ${clean(m.inReplyTo)}`] : []),
    ...Object.entries(m.headers ?? {}).map(([k, v]) => `${k}: ${clean(v)}`),
  ];
  if (!m.html) return `${head.join("\r\n")}\r\n${part("text/plain", m.text)}`;
  return `${head.join("\r\n")}\r\nContent-Type: multipart/alternative; boundary="${boundary}"\r\n\r\n--${boundary}\r\n${part("text/plain", m.text)}--${boundary}\r\n${part("text/html", m.html)}--${boundary}--\r\n`;
}

// ---- Calls ----------------------------------------------------------------------------------------------------

export async function sendMessage(mailbox: string, mime: string, threadId?: string | null) {
  return gmail<{ id: string; threadId: string }>(mailbox, "messages/send", { method: "POST", body: { raw: b64url(mime), ...(threadId ? { threadId } : {}) } });
}

export type MessageMeta = { id: string; threadId: string; labelIds: string[]; snippet: string; at: Date; headers: Record<string, string> };
export async function messageMeta(mailbox: string, id: string, names: string[]): Promise<MessageMeta> {
  const q = new URLSearchParams({ format: "metadata" });
  for (const n of names) q.append("metadataHeaders", n);
  const m = await gmail<{ id: string; threadId: string; labelIds?: string[]; snippet?: string; internalDate?: string; payload?: { headers?: { name: string; value: string }[] } }>(mailbox, `messages/${encodeURIComponent(id)}?${q}`);
  return {
    id: m.id, threadId: m.threadId, labelIds: m.labelIds ?? [], snippet: m.snippet ?? "", at: new Date(Number(m.internalDate ?? Date.now())),
    headers: Object.fromEntries((m.payload?.headers ?? []).map((h) => [h.name.toLowerCase(), h.value])),
  };
}

// Newest first; one page is plenty for a mailbox that sends a few dozen emails a day.
export async function listMessages(mailbox: string, query: string, max = 100): Promise<{ id: string; threadId: string }[]> {
  const q = new URLSearchParams({ q: query, maxResults: String(max), includeSpamTrash: "true" });
  return (await gmail<{ messages?: { id: string; threadId: string }[] }>(mailbox, `messages?${q}`)).messages ?? [];
}

// Messages in a conversation that we didn't send (replies, bounces).
export async function threadInbound(mailbox: string, threadId: string): Promise<string[]> {
  const t = await gmail<{ messages?: { id: string; labelIds?: string[] }[] }>(mailbox, `threads/${encodeURIComponent(threadId)}?format=minimal`);
  return (t.messages ?? []).filter((m) => !(m.labelIds ?? []).includes("SENT")).map((m) => m.id);
}

export async function mailboxProfile(mailbox: string) {
  return gmail<{ emailAddress: string; messagesTotal: number }>(mailbox, "profile");
}

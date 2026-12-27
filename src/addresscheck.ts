// Address check BEFORE an order is created (Ryan, 2026-11-20). Why: a paid letter (2026-11-19) was refused by PostGrid
// when it was approved. Its address had this shape (made up here): "350 Example Street / Harbor Tower, Springfield IL
// 62701", which fails with
// "generic: Missing Value: Complete Street Information" (without "Harbor Tower": "line1: Missing Value: Suite identifier";
// the building needs a suite or apartment number and "Harbor Tower" is only its name). Our PostGrid account's address
// strictness only sends to addresses it can verify or correct, for the recipient AND the return address, so we ask the
// same verifier while the customer is still on the form (or the agent still has the user), not after they've paid.
//
// How: creating a PostGrid contact with a LIVE key verifies its address and returns addressStatus
// (verified | corrected | failed) plus addressErrors. Free with Print & Mail (PostGrid's FAQ); about 0.5 s. Test keys
// mark every address verified, so the check needs a live key: POSTGRID_VERIFY_KEY, else POSTGRID_API_KEY when it is
// live (prod). Locally, set POSTGRID_VERIFY_KEY to the live key and keep POSTGRID_API_KEY on test: nothing can mail.
// Only the address goes to PostGrid (never the name or company), and the contact is deleted straight after, so unpaid
// orders don't pile up there. Only "failed" blocks; "corrected" passes (PostGrid corrects it again at print). If
// PostGrid is slow, down or refuses the call, the order goes through (fail open) and the print-time error stays the
// backstop: a checker outage must never stop people ordering.
import { countryName, env } from "./config.ts";
import { uspsCodes, uspsMessage, uspsOpinion, type UspsOpinion } from "./uspsaddress.ts";

const API = "https://api.postgrid.com/print-mail/v1";
const TIMEOUT_MS = 6000;
const TTL_MS = 60 * 60 * 1000;

type Addr = { line1: string; line2?: string; city: string; state?: string; zip?: string; country?: string };
export type FieldError = { field: string; message: string; check?: "usps" };
// `usps`: what USPS itself said about an address PostGrid refused (uspsaddress.ts); only set on a failure.
type Result = { status: "verified" | "corrected" | "failed" | "unchecked"; errors: string; checkerError?: string; usps?: UspsOpinion | null };

// Every failed check (and every checker error) is reported here, with PostGrid's raw reason, so we can see later
// what people actually hit (2026-12-14, Ryan: track each address error so we can fix them). telemetry.ts installs the
// sink at startup; tests and scripts leave it a no-op. Only the country, region and PostGrid's codes are kept,
// never the street, name or company.
export type AddressFailure = { field: string; country: string; region?: string; status: "failed" | "unchecked"; errors: string; shown: string; sentAnyway: boolean };
export type CheckContext = { source?: string; client?: string; analyticsId?: string };
let sink: (f: AddressFailure[], ctx: CheckContext) => void = () => {};
export const onAddressFailure = (fn: typeof sink) => { sink = fn; };

// `fields` uses the API's paths: "to", "from" or "recipients.<i>" (the whole address, not one input).
export class AddressCheckError extends Error {
  fields: FieldError[];
  constructor(fields: FieldError[]) {
    super(fields.map((f) => `${describeField(f.field)}: ${f.message}`).join(" "));
    this.name = "AddressCheckError";
    this.fields = fields;
  }
}

export function describeField(field: string) {
  if (field === "to") return "Recipient address";
  if (field === "from") return "Return address";
  const m = /^recipients\.(\d+)$/.exec(field);
  return m ? `Recipient ${Number(m[1]) + 1}` : field;
}

export const verifyKey = () => env.postgridVerifyKey || (env.postgridKey.startsWith("live_") ? env.postgridKey : "");

// Exactly what looks wrong, in plain words, and nothing else: PostGrid's raw codes ("line1: Missing Value: Suite
// identifier") are logged for support but never shown (2026-12-06, Ryan: no error codes; say what's wrong). Each
// known code becomes one sentence; anything unrecognised gets the general check-the-address sentence.
// Order matters: the more specific rules come first, and at most two sentences are shown.
const RULES: [RegExp, string][] = [
  // "Incorrect Value: Suite identifier" = a unit was given but USPS doesn't list it here (not a missing one).
  [/incorrect value: (suite identifier|secondary)/i, "USPS doesn't list that apartment or suite number at this address. Check the unit number, or leave it out if the building has none."],
  [/missing value: (suite identifier|secondary)|apartment|unit number/i, "This building needs an apartment or suite number. Add it in the Apt, suite box, e.g. Apt 4B or Suite 1200."],
  // Grid addresses (Utah and elsewhere: "9400 S 700 E") need their N/S/E/W; USPS fails them without it.
  [/street direction|directional/i, "The street is missing its direction (N, S, E or W). Grid addresses need both, e.g. 9400 S 700 E or 123 W Main St."],
  [/street type|suffix/i, "The street type looks wrong (St, Ave, Rd, Dr, Way…). Check it against the real address, or for a grid address like 700 E, leave it out."],
  [/primary number|house number|street number|range/i, "USPS couldn't find that house number on this street. Check the number."],
  [/complete street|street information|street name|street not found|address not found/i, "USPS couldn't find this street address. Check the house number and the street name."],
  [/zip|postal/i, "The ZIP code doesn't match this street and city. Check the ZIP code."],
  [/city|state|province|municipality/i, "The city and state don't match this ZIP code. Check the city, state and ZIP code."],
];

// PostGrid's refusal when a print job is created, e.g. "You cannot send to '350 EXAMPLE STREET' …
// ['generic: Missing Value: Complete Street Information']". Returns which address it means and the plain-words
// reason (same sentences as the pre-checkout check), or null if it isn't an address refusal.
export function explainPrintRefusal(raw: string, to: Addr, from: Addr): { field: "to" | "from"; message: string } | null {
  const m = /cannot send (to|from)\b/i.exec(raw);
  if (!m) return null;
  const field = m[1].toLowerCase() === "to" ? "to" : "from";
  const codes = /\[(.*)\]/s.exec(raw)?.[1] ?? raw;
  return { field, message: messageFor(field === "to" ? to : from, codes) };
}
export function messageFor(a: Addr, errors: string, field?: string) {
  const raw = errors.trim();
  const abroad = !!a.country && a.country !== "US";
  // Outside the US the US-specific sentences (ZIP, state, suite) don't fit; say it plainly instead.
  if (abroad) return `We couldn't confirm this address in ${countryName(a.country)}. Check the street, city and postcode, and that the country is right.`;
  const hits = [...new Set(RULES.filter(([re]) => re.test(raw)).map(([, m]) => m))];
  // The suite sentence is the most useful one; a "complete street" code often comes with it for the same cause.
  const said = hits.length ? hits.slice(0, 2).join(" ") : "USPS couldn't confirm this address. Check the street, city, state and ZIP code.";
  // A second line with no number is usually a building or company name, which USPS can't use (the Harbor Tower case).
  // An "Attn:" or "c/o" line isn't part of the street address (the Meta legal department case, 2026-12-14).
  const attn = a.line2 && /^\s*(attn\b|attention\b|c\/o\b|care of\b)/i.test(a.line2);
  const named = attn
    ? ` "${a.line2}" is an attention line, not part of the street address. Put it with the name instead, e.g. "Legal Department, Acme Inc", and keep only the street and apt or suite number in the address lines.`
    : a.line2 && !/\d/.test(a.line2) ? ` "${a.line2}" looks like a building name; USPS needs the apartment or suite number there instead.` : "";
  // A return address abroad typed with the Country still on United States fails as a US address.
  const country = field === "from" ? " If this address is outside the US, choose your country in the Country box." : "";
  return said + named + country;
}

// USPS's sentence when it has one (it names the part that's wrong); otherwise the one built from PostGrid's reason.
function shownFor(a: Addr, r: Result, field?: string) {
  const fromUsps = r.usps ? uspsMessage(r.usps, a) : "";
  if (!fromUsps) return messageFor(a, r.errors, field);
  return fromUsps + (field === "from" ? " If this address is outside the US, choose your country in the Country box." : "");
}

const cache = new Map<string, { at: number; r: Result }>();
const norm = (s?: string) => (s ?? "").trim().toUpperCase().replace(/\s+/g, " ");
const cacheKey = (a: Addr) => [a.line1, a.line2, a.city, a.state, a.zip, a.country || "US"].map(norm).join("|");

export async function verifyAddress(a: Addr): Promise<Result> {
  const key = verifyKey();
  if (!key) return { status: "unchecked", errors: "" };
  const k = cacheKey(a);
  const hit = cache.get(k);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.r;
  try {
    const res = await fetch(`${API}/contacts`, {
      method: "POST",
      headers: { "x-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        firstName: "Sendpaper address check",
        addressLine1: a.line1,
        ...(a.line2 ? { addressLine2: a.line2 } : {}),
        city: a.city,
        ...(a.state ? { provinceOrState: a.state } : {}),
        ...(a.zip ? { postalOrZip: a.zip } : {}),
        countryCode: a.country || "US",
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const c = (await res.json().catch(() => ({}))) as { id?: string; addressStatus?: string; addressErrors?: string; error?: { message?: string } };
    if (c.id) {
      fetch(`${API}/contacts/${c.id}`, { method: "DELETE", headers: { "x-api-key": key }, signal: AbortSignal.timeout(TIMEOUT_MS) }).catch(() => {});
    }
    if (!res.ok || !["verified", "corrected", "failed"].includes(c.addressStatus ?? "")) {
      console.error("address check: PostGrid", res.status, c.error?.message ?? "no addressStatus");
      return { status: "unchecked", errors: "", checkerError: `PostGrid ${res.status}: ${c.error?.message ?? "no addressStatus"}` };
    }
    const r: Result = { status: c.addressStatus as Result["status"], errors: String(c.addressErrors ?? "") };
    // PostGrid refused it: ask USPS which part is wrong (off without USPS keys; never blocks or throws).
    if (r.status === "failed") r.usps = await uspsOpinion(a);
    if (cache.size > 2000) cache.clear();
    cache.set(k, { at: Date.now(), r });
    return r;
  } catch (e) {
    console.error("address check failed (order allowed):", (e as Error).message);
    return { status: "unchecked", errors: "", checkerError: (e as Error).message };
  }
}

// Checks every address at once; throws AddressCheckError naming each one PostGrid would refuse. With
// `sentAnyway` (the person chose "Send anyway" after the warning) it still checks, records and returns the failures
// instead of throwing, so the order can carry what USPS said (cache hit: the warning was the same check).
export async function assertDeliverable(items: { field: string; address: Addr }[], opts: { ctx?: CheckContext; sentAnyway?: boolean } = {}) {
  // At most 8 checks at a time: an uploaded list can hold 200 addresses, and PostGrid shouldn't get 200 at once.
  const results: (typeof items[number] & { r: Result })[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(8, items.length) }, async () => {
    while (next < items.length) { const n = next++; results[n] = { ...items[n], r: await verifyAddress(items[n].address) }; }
  }));
  const report: AddressFailure[] = results
    .filter((x) => x.r.status === "failed" || x.r.checkerError)
    .map((x) => ({
      field: x.field,
      country: x.address.country || "US",
      region: x.address.state || undefined,
      status: x.r.status === "failed" ? "failed" : "unchecked",
      errors: x.r.status === "failed" ? (x.r.errors || "no detail") + (x.r.usps ? ` | ${uspsCodes(x.r.usps)}` : "") : x.r.checkerError ?? "",
      shown: x.r.status === "failed" ? shownFor(x.address, x.r, x.field) : "",
      sentAnyway: !!opts.sentAnyway,
    }));
  if (report.length) {
    for (const f of report) console.log(`address check: ${f.field} ${f.status} (${f.errors})${f.sentAnyway ? " [sent anyway]" : ""}`);
    try { sink(report, opts.ctx ?? {}); } catch (e) { console.error("address failure sink:", (e as Error).message); }
  }
  const failed = report.filter((f) => f.status === "failed");
  if (failed.length && !opts.sentAnyway) throw new AddressCheckError(failed.map((f) => ({ field: f.field, message: f.shown, check: "usps" as const })));
  return failed;
}

export const _resetAddressCache = () => cache.clear();

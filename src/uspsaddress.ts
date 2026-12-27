// USPS's own answer about a US address, asked ONLY after PostGrid has refused it (Ryan, 2026-12-27: "USPS as a second
// opinion"; an address failed only because the unit was typed "N3", not "Unit N3"). PostGrid still decides what is
// accepted (it prints and mails); USPS tells us, and the customer, which part is wrong.
//
// API: USPS Addresses 3.2 (developers.usps.com, spec addresses-v3r2_5.yaml), in the default free product of a USPS
// developer app, so it uses the same USPS_CLIENT_ID / USPS_CLIENT_SECRET as the delivery check (usps.ts). Unset = off.
// GET https://apis.usps.com/addresses/v3/address?streetAddress=&secondaryAddress=&city=&state=&ZIPCode=
// The default quota is 60 calls an hour; only failed checks come here, cached by addresscheck.ts.
import { env } from "./config.ts";

const API = "https://apis.usps.com";
const TIMEOUT_MS = 5000;

let token: { value: string; until: number } | null = null;
export const forgetUspsToken = () => { token = null; };
export async function uspsToken() {
  if (token && Date.now() < token.until) return token.value;
  const r = await fetch(`${API}/oauth2/v3/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: env.uspsClientId, client_secret: env.uspsClientSecret, grant_type: "client_credentials" }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!r.ok) throw new Error(`USPS token ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j: any = await r.json();
  // The docs don't state the lifetime; trust expires_in (seconds) with a margin, else assume 30 minutes.
  const secs = Number(j.expires_in) > 120 ? Number(j.expires_in) - 60 : 1800;
  token = { value: String(j.access_token), until: Date.now() + secs * 1000 };
  return token.value;
}

type Addr = { line1: string; line2?: string; city: string; state?: string; zip?: string; country?: string };
// dpv (the spec's DPVConfirmation): Y = street and unit confirmed; D = street confirmed, unit missing; S = street
// confirmed, the unit given isn't one USPS knows; N = not confirmed. "none" = USPS found no such address (4xx).
// corrections: 32 = found, but needs an apartment/suite/box number; 22 = several matches and no default.
export type UspsOpinion = { dpv: "Y" | "D" | "S" | "N" | "none"; corrections: string[]; standard?: { line1: string; line2?: string; city: string; state: string; zip: string } };

export const uspsOn = () => Boolean(env.uspsClientId && env.uspsClientSecret);

// Never throws: null when it's off, the address is abroad, or USPS is slow, down or over quota.
export async function uspsOpinion(a: Addr): Promise<UspsOpinion | null> {
  if (!uspsOn() || (a.country && a.country !== "US") || !a.state) return null;
  try {
    const q = new URLSearchParams({ streetAddress: a.line1, state: a.state.toUpperCase() });
    if (a.line2) q.set("secondaryAddress", a.line2);
    if (a.city) q.set("city", a.city);
    const zip = (a.zip ?? "").match(/^\d{5}/)?.[0];
    if (zip) q.set("ZIPCode", zip);
    const r = await fetch(`${API}/addresses/v3/address?${q}`, { headers: { Accept: "application/json", Authorization: `Bearer ${await uspsToken()}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (r.status === 401) forgetUspsToken();
    if (r.status === 400 || r.status === 404) return { dpv: "none", corrections: [] };
    if (!r.ok) { console.error("usps address check:", r.status, (await r.text()).slice(0, 200)); return null; }
    const j: any = await r.json();
    const dpv = String(j?.additionalInfo?.DPVConfirmation ?? "");
    const ad = j?.address ?? {};
    return {
      dpv: (["Y", "D", "S", "N"].includes(dpv) ? dpv : "N") as UspsOpinion["dpv"],
      corrections: (Array.isArray(j?.corrections) ? j.corrections : []).map((c: any) => String(c?.code ?? "")).filter(Boolean),
      standard: ad.streetAddress ? { line1: String(ad.streetAddress), line2: ad.secondaryAddress ? String(ad.secondaryAddress) : undefined, city: String(ad.city ?? ""), state: String(ad.state ?? ""), zip: String(ad.ZIPCode ?? "") } : undefined,
    };
  } catch (e) {
    console.error("usps address check:", (e as Error).message);
    return null;
  }
}

// What goes in the failure log: codes only, never the address.
export const uspsCodes = (o: UspsOpinion) => `USPS: DPV=${o.dpv}${o.corrections.length ? ` corrections=${o.corrections.join(",")}` : ""}`;

// The sentence for the customer, or "" when USPS adds nothing to PostGrid's reason.
export function uspsMessage(o: UspsOpinion, a: Addr) {
  const s = o.standard;
  const written = s ? [s.line1, s.line2].filter(Boolean).join(", ") + `, ${s.city}, ${s.state} ${s.zip}` : "";
  if (o.dpv === "D" || (o.dpv !== "Y" && o.corrections.includes("32"))) return "USPS found this building but needs an apartment, suite or unit number. Add it on the second address line, like \"Unit N3\" or \"Apt 4B\".";
  if (o.dpv === "S") return `USPS found this building but doesn't recognize ${a.line2 ? `"${a.line2}"` : "the unit"}. Check the unit number, and write it with its label, like "Unit N3" or "Apt 4B".`;
  if (o.corrections.includes("22")) return "USPS found more than one address that matches. Add the detail that tells them apart, such as N, S, E or W, or St versus Ave.";
  if (o.dpv === "Y" && written) return `USPS knows this address as "${written}". Enter it exactly that way.`;
  return "";
}

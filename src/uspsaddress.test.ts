import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { env } from "./config.ts";
import { AddressCheckError, _resetAddressCache, assertDeliverable, onAddressFailure, type AddressFailure } from "./addresscheck.ts";
import { uspsMessage, uspsOpinion } from "./uspsaddress.ts";

// Made-up addresses. PostGrid refuses both; USPS says why.
const bareUnit = { line1: "20 Example Ave", line2: "N3", city: "Brooklyn", state: "NY", zip: "11201" };
const noUnit = { line1: "30 Example Ave", city: "Brooklyn", state: "NY", zip: "11201" };
const good = { line1: "1600 Pennsylvania Ave NW", city: "Washington", state: "DC", zip: "20500" };

const realFetch = globalThis.fetch;
const saved = { verify: env.postgridVerifyKey, id: env.uspsClientId, secret: env.uspsClientSecret };
afterEach(() => {
  globalThis.fetch = realFetch;
  Object.assign(env, { postgridVerifyKey: saved.verify, uspsClientId: saved.id, uspsClientSecret: saved.secret });
  _resetAddressCache();
  onAddressFailure(() => {});
});

// PostGrid fails every address but `good`; USPS answers per street. Records every USPS address call.
function fake(usps: Record<string, any>) {
  const asked: URL[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    const u = new URL(url);
    if (u.host === "apis.usps.com" && u.pathname.endsWith("/token")) return new Response(JSON.stringify({ access_token: "t", expires_in: 3600 }));
    if (u.host === "apis.usps.com") {
      asked.push(u);
      const a = usps[u.searchParams.get("streetAddress")!];
      if (a === "down") throw new TypeError("fetch failed");
      if (typeof a === "number") return new Response(JSON.stringify({ error: { message: "Address Not Found." } }), { status: a });
      return new Response(JSON.stringify(a));
    }
    if (init.method === "DELETE") return new Response("{}");
    const body = JSON.parse(String(init.body));
    return new Response(JSON.stringify({ id: "contact_1", addressStatus: body.addressLine1 === good.line1 ? "verified" : "failed", addressErrors: "generic: Missing Value: Complete Street Information" }));
  }) as typeof fetch;
  return asked;
}
const on = () => Object.assign(env, { postgridVerifyKey: "live_sk_test", uspsClientId: "id", uspsClientSecret: "secret" });
const refusal = async (address: typeof noUnit, field = "to") => {
  try { await assertDeliverable([{ field, address }]); } catch (e) { return e as AddressCheckError; }
  throw new Error("accepted");
};

test("USPS is asked only about an address PostGrid refused, and its reason reaches the customer and the log", async () => {
  on();
  const asked = fake({ [noUnit.line1]: { address: { streetAddress: "30 EXAMPLE AVE", city: "BROOKLYN", state: "NY", ZIPCode: "11201" }, additionalInfo: { DPVConfirmation: "D" }, corrections: [{ code: "32", text: "Default address" }] } });
  const logged: AddressFailure[] = [];
  onAddressFailure((f) => logged.push(...f));
  await assertDeliverable([{ field: "to", address: good }]);
  assert.equal(asked.length, 0);
  const e = await refusal(noUnit);
  assert.match(e.fields[0].message, /found this building but needs an apartment, suite or unit number/);
  assert.equal(asked.length, 1);
  assert.equal(asked[0].searchParams.get("ZIPCode"), "11201");
  assert.match(logged[0].errors, /Complete Street Information \| USPS: DPV=D corrections=32$/);
  assert.ok(!logged[0].errors.includes("EXAMPLE"), "the log keeps codes, never the street");
});

test("a unit USPS doesn't recognize is named, with how to write it", async () => {
  on();
  fake({ [bareUnit.line1]: { address: { streetAddress: "20 EXAMPLE AVE", secondaryAddress: "N3", city: "BROOKLYN", state: "NY", ZIPCode: "11201" }, additionalInfo: { DPVConfirmation: "S" } } });
  const e = await refusal(bareUnit, "from");
  assert.match(e.fields[0].message, /doesn't recognize "N3".*like "Unit N3"/);
  assert.match(e.fields[0].message, /choose your country in the Country box/);
});

test("when USPS confirms an address PostGrid refused, the customer is shown USPS's spelling of it", async () => {
  const o = { dpv: "Y" as const, corrections: [], standard: { line1: "20 EXAMPLE AVE", line2: "UNIT N3", city: "BROOKLYN", state: "NY", zip: "11201" } };
  assert.equal(uspsMessage(o, bareUnit), 'USPS knows this address as "20 EXAMPLE AVE, UNIT N3, BROOKLYN, NY 11201". Enter it exactly that way.');
});

test("USPS down, not found, off, or an address abroad: PostGrid's own message is used and nothing breaks", async () => {
  on();
  fake({ [noUnit.line1]: "down", [bareUnit.line1]: 404 });
  assert.match((await refusal(noUnit)).fields[0].message, /USPS|address/);
  assert.equal((await uspsOpinion(bareUnit))?.dpv, "none");
  assert.equal(uspsMessage({ dpv: "none", corrections: [] }, bareUnit), "");
  assert.equal(await uspsOpinion({ line1: "1 High St", city: "London", country: "GB" }), null);
  env.uspsClientId = "";
  assert.equal(await uspsOpinion(noUnit), null);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { BASE_URL } from "./config.ts";
import { brandingFor, sessionModeParams } from "./payments.ts";

test("hosted checkout keeps success_url and cancel_url and no ui_mode", () => {
  const p = sessionModeParams({ kind: "order", id: "ord_abc" }, false) as Record<string, unknown>;
  assert.deepEqual(p, { success_url: `${BASE_URL}/o/ord_abc?session_id={CHECKOUT_SESSION_ID}`, cancel_url: `${BASE_URL}/o/ord_abc` });
});

test("embedded checkout uses ui_mode embedded_page and returns to the same page with session_id", () => {
  const p = sessionModeParams({ kind: "batch", id: "bat_xyz" }, true) as Record<string, unknown>;
  assert.deepEqual(p, { ui_mode: "embedded_page", return_url: `${BASE_URL}/b/bat_xyz?session_id={CHECKOUT_SESSION_ID}` });
  // Stripe rejects these two in embedded mode.
  assert.equal("success_url" in p, false);
  assert.equal("cancel_url" in p, false);
});

test("branding follows the theme for embedded checkout", () => {
  assert.equal(brandingFor().background_color, "#ffffff");
  assert.equal(brandingFor("dark").background_color, "#121a16");
  assert.equal(brandingFor("dark").display_name, brandingFor("light").display_name);
});

test("embedded branding has no logo or icon (Stripe refuses logo in embedded_page); hosted keeps both", () => {
  const e = brandingFor("dark", true) as Record<string, unknown>;
  assert.equal("logo" in e, false);
  assert.equal("icon" in e, false);
  const h = brandingFor("light") as Record<string, unknown>;
  assert.ok("logo" in h && "icon" in h);
});

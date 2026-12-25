import assert from "node:assert/strict";
import { test } from "node:test";
import { allow } from "./track.ts";

// 2026-12-25: /track is rate-limited per IP and per email address, in a rolling hour.
test("track: rate limit allows max per hour, then refuses, then recovers", () => {
  const t0 = 1_000_000;
  for (let i = 0; i < 3; i++) assert.equal(allow("email:a@example.com", 3, t0 + i), true);
  assert.equal(allow("email:a@example.com", 3, t0 + 10), false);
  assert.equal(allow("email:b@example.com", 3, t0 + 10), true, "keys are separate");
  assert.equal(allow("email:a@example.com", 3, t0 + 3_600_100), true, "an hour later it's allowed again");
});

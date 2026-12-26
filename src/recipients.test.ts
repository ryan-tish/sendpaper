import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_RECIPIENTS, MAX_TYPED_RECIPIENTS, RecipientsSchema } from "./orders.ts";

const a = { name: "Pat Lee", line1: "1 Main St", city: "Austin", state: "TX", zip: "78701" };

test("an uploaded list takes up to 200 recipients; agent tools stay at 25", () => {
  assert.equal(MAX_RECIPIENTS, 200);
  assert.equal(MAX_TYPED_RECIPIENTS, 25);
  assert.ok(RecipientsSchema.safeParse({ recipients: Array(200).fill(a) }).success);
  assert.ok(!RecipientsSchema.safeParse({ recipients: Array(201).fill(a) }).success);
  assert.ok(!RecipientsSchema.safeParse({ recipients: [a] }).success);
});

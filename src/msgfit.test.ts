import { test } from "node:test";
import assert from "node:assert/strict";
import { CreatePostcardSchema } from "./orders.ts";
import { FIT_CHARS, FIT_WIDTHS, fitFor, fitMessage } from "./msgfit.ts";

const addr = { name: "Sam Example", line1: "1600 Pennsylvania Ave NW", city: "Washington", state: "DC", zip: "20500" };
const words = "Thank you so much for having us over last weekend, it was lovely. ";

test("a short note prints big, a long one smaller, and neither is cut off", () => {
  const short = fitFor("Thank you!", "handwriting", 6, 4), long = fitFor(words.repeat(9), "handwriting", 6, 4);
  assert.equal(short.px, 30);
  assert.ok(long.px < short.px && long.px >= 15 && long.fits);
  assert.ok(long.lines * long.lineHeight * long.px <= long.boxH * 96);
});

test("600 characters always fit a 4×6; a bigger card holds more", () => {
  for (const font of ["handwriting", "serif", "sans"]) assert.ok(fitFor(words.repeat(10).slice(0, 600), font, 6, 4).fits, font);
  const lots = words.repeat(23).slice(0, 1500);
  assert.ok(!fitFor(lots, "handwriting", 6, 4).fits);
  assert.ok(fitFor(lots, "handwriting", 9, 6).fits);
});

test("an order whose message can't fit its card is refused, naming the message", () => {
  const order = (size: string, message: string) => CreatePostcardSchema.safeParse({ size, to: addr, from: addr, content: { front_headline: "Hi", message } });
  const bad = order("4x6", words.repeat(23).slice(0, 1500));
  assert.ok(!bad.success);
  assert.deepEqual(bad.error!.issues[0].path, ["content", "message"]);
  assert.ok(order("6x9", words.repeat(23).slice(0, 1500)).success);
  assert.ok(order("4x6", "Thank you!").success);
});

test("the copy the send page runs (toString) gives the same answer", () => {
  const copy = new Function("return " + fitMessage.toString())();
  for (const text of ["Hi", words.repeat(6), "A-very-long-unbroken-word-".repeat(12)])
    assert.deepEqual(copy(text, "sans", 9, 6, FIT_CHARS, FIT_WIDTHS), fitFor(text, "sans", 9, 6));
});

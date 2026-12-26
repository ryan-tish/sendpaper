import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PostcardContentSchema } from "./orders.ts";
import { TEMPLATES, templateOf, templatePath } from "./templates.ts";

test("every template has its print picture and its thumbnail", () => {
  assert.equal(new Set(TEMPLATES.map((t) => t.id)).size, TEMPLATES.length);
  for (const t of TEMPLATES) {
    for (const suffix of ["", "-s"]) assert.ok(existsSync(fileURLToPath(new URL(`../assets/templates/${t.id}${suffix}.jpg`, import.meta.url))), `${t.id}${suffix}.jpg`);
    assert.ok(t.message.length > 0 && t.message.length <= 600);
  }
});

test("a template is a photo front; unknown template paths are refused", () => {
  const ok = PostcardContentSchema.safeParse({ message: "Thanks!", layout: "photo", front_image_url: templatePath("thanks-eucalyptus") });
  assert.ok(ok.success);
  assert.equal(templateOf("/templates/thanks-eucalyptus.jpg"), "thanks-eucalyptus");
  assert.equal(templateOf("/templates/../secrets.jpg"), null);
  assert.ok(!PostcardContentSchema.safeParse({ message: "Thanks!", front_image_url: "/templates/not-a-card.jpg" }).success);
});

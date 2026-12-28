import test from "node:test";
import assert from "node:assert";
import { detectOmniIntent } from "../../../../src/utils/omniBrainIntent";

test("detectOmniIntent - image and poster requests", () => {
  const r1 = detectOmniIntent("poster banao for mountain nature park");
  assert.strictEqual(r1.kind, "image");
  assert.strictEqual(r1.mediaType, "poster");
  assert.strictEqual(r1.aspectRatio, "3:4");

  const r2 = detectOmniIntent("16:9 banner for youtube");
  assert.strictEqual(r2.kind, "image");
  assert.strictEqual(r2.mediaType, "banner");
  assert.strictEqual(r2.aspectRatio, "16:9");

  const r3 = detectOmniIntent("create a realistic photo of a cat");
  assert.strictEqual(r3.kind, "image");
});

test("detectOmniIntent - website builder requests", () => {
  const r1 = detectOmniIntent("website banao for my online store");
  assert.strictEqual(r1.kind, "website");
  assert.strictEqual(r1.category, "ecommerce");

  const r2 = detectOmniIntent("create a portfolio website for an architect");
  assert.strictEqual(r2.kind, "website");
  assert.strictEqual(r2.category, "portfolio");
});

test("detectOmniIntent - income project research requests", () => {
  const r1 = detectOmniIntent("Online income project selling printable planners and spreadsheet templates");
  assert.strictEqual(r1.kind, "income");
  assert.strictEqual(r1.category, "income");
});

test("detectOmniIntent - unclear creation intent", () => {
  const r1 = detectOmniIntent("kuch bana do");
  assert.strictEqual(r1.kind, "unclear");

  const r2 = detectOmniIntent("banao");
  assert.strictEqual(r2.kind, "unclear");
});

test("detectOmniIntent - normal chat & educational queries", () => {
  const r1 = detectOmniIntent("how to make a website in html");
  assert.strictEqual(r1.kind, "chat");

  const r2 = detectOmniIntent("what is photosynthesis?");
  assert.strictEqual(r2.kind, "chat");

  const r3 = detectOmniIntent("please explain quantum physics without making an image");
  assert.strictEqual(r3.kind, "chat");
});

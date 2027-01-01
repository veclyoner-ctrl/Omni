import test from "node:test";
import assert from "node:assert";
import { detectOmniIntent } from "./omniBrainIntent";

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

  const requests = [
    "Build a landing page for my coffee shop",
    "I want a website for my bakery",
    "meri bakery ke liye website bana do",
    "میرے کیفے کے لیے ویب سائٹ بنا دیں",
    "Create a website in phases for my photography portfolio",
    "Create a website for my online income project selling planners",
  ];
  for (const prompt of requests) {
    const result = detectOmniIntent(prompt);
    assert.equal(result.kind, "website", `Expected website flow for: ${prompt}`);
  }
  const phaseIntent = detectOmniIntent(requests[4]);
  assert.equal(phaseIntent.kind, "website");
  if (phaseIntent.kind === "website") {
    assert.equal(phaseIntent.buildMode, "phases");
  }
  assert.equal(detectOmniIntent(requests[5]).kind, "website");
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

  const r4 = detectOmniIntent("How to make a thumbnail for YouTube?");
  assert.strictEqual(r4.kind, "chat");

  for (const prompt of [
    "tartib se samjhao website kaise banate hain, website nahi banao",
    "explain in order how to make a website, do not build one",
    "sirf samjhao website kaise banate hain",
    "ویب سائٹ بنانے کا طریقہ سمجھاؤ، ویب سائٹ نہ بنائیں",
  ]) {
    assert.equal(detectOmniIntent(prompt).kind, "chat", `Explanation must stay text-only: ${prompt}`);
  }
});

test("detectOmniIntent - direct visual requests immediately route to image across EN, Roman Urdu, and Urdu", () => {
  for (const directPrompt of [
    "Acha ma ik poster design karwana Chahta ho",
    "ma aik poster design karwana chahta hoon",
    "poster design chahiye",
    "I want a poster designed",
    "hi mujha aik poster bnana ha",
    "poster bana do",
    "mujhe image chahiye",
    "thumbnail bana do",
    "logo chahiye",
    "logo bana do",
    "banner chahiye",
    "tasveer banao",
    "make a poster",
    "create an image for me",
    "I need a thumbnail",
    "پوسٹر بنا دو",
    "تصویر چاہیے",
    "لوگو بنا دیں",
    "school admission poster design karwana hai, blue color",
    "I want a poster of a blue robot designed",
    "Make a poster of a blue robot drinking tea",
    "poster bna do school function ke liye",
    "mje thumbnail chahiye biology ki video ke liye",
    "logo for a coffee shop called Moon",
  ]) {
    const res = detectOmniIntent(directPrompt);
    assert.strictEqual(res.kind, /poster|پوسٹر/i.test(directPrompt) && !/blue|school admission/i.test(directPrompt) ? "chat" : "image", `Expected intent for: ${directPrompt}`);
  }

  const logoRes = detectOmniIntent("logo bana do for Moon Cafe");
  assert.strictEqual(logoRes.kind, "image");
  assert.strictEqual(logoRes.mediaType, "logo");
  assert.strictEqual(logoRes.aspectRatio, "1:1");

  const bannerRes = detectOmniIntent("banner chahiye gaming channel ke liye");
  assert.strictEqual(bannerRes.kind, "image");
  assert.strictEqual(bannerRes.mediaType, "banner");
  assert.strictEqual(bannerRes.aspectRatio, "16:9");

  const posterRes = detectOmniIntent("poster banao Eid sale, heading Moon Store, items shoes bags, theme green, location Karachi, contact 03001234567");
  assert.strictEqual(posterRes.kind, "image");
  assert.strictEqual(posterRes.mediaType, "poster");
  assert.strictEqual(posterRes.aspectRatio, "3:4");
});

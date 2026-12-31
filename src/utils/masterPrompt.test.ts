import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildMasterPrompt, detectExactMediaIntent, estimatePromptTokens } from "./masterPrompt.ts";

describe("exact media intent", () => {
  it("understands a Roman Urdu image request", () => {
    assert.equal(detectExactMediaIntent("ek billi ki tasveer banao").kind, "image");
  });
  it("understands image-to-video conversion", () => {
    assert.equal(detectExactMediaIntent("is tasveer ko video mein convert karo", { hasImage: true }).kind, "image-to-video");
  });
  it("does not generate when the user only wants a written prompt", () => {
    assert.equal(detectExactMediaIntent("image ke liye prompt likho").kind, "prompt-only");
  });
  it("does not generate for an explanation question", () => {
    assert.equal(detectExactMediaIntent("explain what a video prompt is").kind, "chat");
  });
});

describe("master prompt and token report", () => {
  it("keeps the original request exact and adds video structure", () => {
    const result = buildMasterPrompt('Make a 8 seconds vertical video of a cat saying "Hello Omni" 9:16');
    assert.equal(result.intent.kind, "video");
    assert.ok(result.masterPrompt.includes("source of truth"));
    assert.ok(result.masterPrompt.includes("Hello Omni"));
    assert.equal(result.aspectRatio, "9:16");
    assert.equal(result.durationSeconds, 8);
    assert.deepEqual(result.exactText, ["Hello Omni"]);
    assert.ok(result.tokens.masterTokens > result.tokens.inputTokens);
    assert.ok(result.easySummary.includes("Omni understood"));
  });
  it("estimates tokens for English and Urdu", () => {
    assert.equal(estimatePromptTokens(""), 0);
    assert.ok(estimatePromptTokens("make an image of a cat") > 3);
    assert.ok(estimatePromptTokens("ایک بلی کی تصویر بناؤ") > 3);
  });
});
describe("Adversarial image prompt audit fixes", () => {
  it("honours negation", () => {
    assert.equal(detectExactMediaIntent("do not make an image, just explain it").kind, "chat");
    assert.equal(detectExactMediaIntent("tasveer mat banao, sirf batao").kind, "chat");
  });
  it("video as subject is not video generation", () => {
    assert.equal(detectExactMediaIntent("video ka matlab batao").kind, "chat");
    assert.equal(detectExactMediaIntent("make a poster for a film").kind, "image");
    assert.equal(detectExactMediaIntent("make a video about image editing").kind, "video");
  });
  it("plurals tasveer draw paint", () => {
    assert.equal(detectExactMediaIntent("make 2 photos of a cat").kind, "image");
    assert.equal(detectExactMediaIntent("mujhe ek tasveer chahiye").kind, "image");
    assert.equal(detectExactMediaIntent("draw a cat").kind, "image");
    assert.equal(detectExactMediaIntent("paint a sunset").kind, "image");
  });
  it("negative prompt does not ban requested crowd blur", () => {
    const built = buildMasterPrompt("make an image of a crowd with blurry bokeh background");
    assert.ok(!built.negativePrompt.includes("no extra people"));
    assert.ok(!built.negativePrompt.includes("no blurry"));
  });
});

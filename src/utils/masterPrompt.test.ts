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

import { describe, expect, it } from "bun:test";
import {
  buildMasterPrompt,
  detectExactMediaIntent,
  estimatePromptTokens,
} from "./masterPrompt";

describe("exact media intent", () => {
  it("understands a Roman Urdu image request", () => {
    expect(detectExactMediaIntent("ek billi ki tasveer banao").kind).toBe("image");
  });

  it("understands image-to-video conversion", () => {
    expect(
      detectExactMediaIntent("is tasveer ko video mein convert karo", { hasImage: true }).kind,
    ).toBe("image-to-video");
  });

  it("does not generate when the user only wants a written prompt", () => {
    expect(detectExactMediaIntent("image ke liye prompt likho").kind).toBe("prompt-only");
  });

  it("does not generate for an explanation question", () => {
    expect(detectExactMediaIntent("explain what a video prompt is").kind).toBe("chat");
  });
});

describe("master prompt and token report", () => {
  it("keeps the original request exact and adds video structure", () => {
    const result = buildMasterPrompt(
      'Make a 8 seconds vertical video of a cat saying "Hello Omni" 9:16',
    );
    expect(result.intent.kind).toBe("video");
    expect(result.masterPrompt).toContain("source of truth");
    expect(result.masterPrompt).toContain("Hello Omni");
    expect(result.aspectRatio).toBe("9:16");
    expect(result.durationSeconds).toBe(8);
    expect(result.exactText).toEqual(["Hello Omni"]);
    expect(result.tokens.masterTokens).toBeGreaterThan(result.tokens.inputTokens);
    expect(result.easySummary).toContain("Omni understood");
  });

  it("estimates tokens for English and Urdu", () => {
    expect(estimatePromptTokens("")).toBe(0);
    expect(estimatePromptTokens("make an image of a cat")).toBeGreaterThan(3);
    expect(estimatePromptTokens("ایک بلی کی تصویر بناؤ")).toBeGreaterThan(3);
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { requestImageWithAutoRetry } from "./imageRequestClient.ts";

describe("CV poster client behavior", () => {
  it("does not substitute a generic local image when CV vision extraction fails", async () => {
    let imageFallbackEmitted = false;
    const result = await requestImageWithAutoRetry({
      prompt: "Create a professional CV poster from my uploaded profile",
      isSignedIn: true,
      idToken: "test-token",
      maxAttempts: 1,
      attemptTimeoutMs: 1_500,
      totalBudgetMs: 1_500,
      baseDelayMs: 0,
      fetchFn: async () =>
        new Response(
          JSON.stringify({
            error: "I couldn't verify the CV details.",
            code: "CV_VISION_UNAVAILABLE",
            retryable: true,
          }),
          { status: 502, headers: { "Content-Type": "application/json" } },
        ),
      onInterimImage: () => {
        imageFallbackEmitted = true;
      },
    });

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.error, "I couldn't verify the CV details.");
      assert.equal(result.errorCode, "CV_VISION_UNAVAILABLE");
    }
    assert.equal(imageFallbackEmitted, false);
  });

  it("preserves the server-rendered CV SVG without retrying it through image generation", async () => {
    const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="500"><text>Ayesha Noor</text></svg>',
    )}`;
    let requests = 0;
    const result = await requestImageWithAutoRetry({
      prompt: "Create a CV profile poster. Name: Ayesha Noor",
      isSignedIn: true,
      idToken: "test-token",
      maxAttempts: 3,
      attemptTimeoutMs: 1_500,
      totalBudgetMs: 4_500,
      baseDelayMs: 0,
      fetchFn: async () => {
        requests += 1;
        return new Response(
          JSON.stringify({
            dataUrl: svgDataUrl,
            mimeType: "image/svg+xml",
            provider: "cv-poster",
            model: "deterministic-cv-poster",
            aspectRatio: "1080:500",
            width: 1080,
            height: 500,
            edited: false,
            canRegenerateWithAi: false,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    });

    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.dataUrl, svgDataUrl);
      assert.equal(result.provider, "cv-poster");
      assert.equal(result.canRegenerateWithAi, false);
    }
    assert.equal(requests, 1);
  });
});

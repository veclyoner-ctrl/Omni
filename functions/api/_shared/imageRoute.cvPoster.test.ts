import assert from "node:assert/strict";
import { it } from "node:test";
import {
  clearImageRouteIdempotencyCache,
  executeOmniImageRequest,
} from "./imageRoute.ts";

it("routes CV image requests through vision extraction and deterministic SVG without calling image generation", async () => {
  clearImageRouteIdempotencyCache();
  let imageGenerationCalled = false;
  let visionBody: Record<string, unknown> | undefined;
  const result = await executeOmniImageRequest(
    {
      userId: "test-user",
      apiKey: "test-key",
      env: { GEMINI_API_KEY: "test-key" },
      body: {
        prompt: "Create a CV profile poster. Name: Ayesha Noor",
        originalPrompt: "Create a CV profile poster. Name: Ayesha Noor",
        sourceImageDataUrl: "data:image/png;base64,aGVsbG8=",
        idempotencyKey: "cv-profile-poster-test",
      },
    },
    {
      reserveAllowance: async () => ({
        ok: true,
        reservation: {
          userId: "test-user",
          pool: "images",
          idempotencyKey: "test-cv-reservation",
          remaining: 1,
          limit: 1,
          nextRefillAt: null,
        },
      }),
      refundAllowance: async () => true,
      generateImage: async () => {
        imageGenerationCalled = true;
        return {
          ok: false,
          status: 503,
          errorStatus: "UNAVAILABLE",
          rawText: "",
          retryAfterHeader: null,
          quotaHit: false,
        };
      },
      fetchFn: async (_input, init) => {
        visionBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        name: "Ayesha Noor",
                        title: "UX Designer",
                        email: "Ayesha.Noor@example.com",
                        photoCrop: { x: 0.2, y: 0.1, width: 0.5, height: 0.6 },
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        );
      },
    },
  );

  assert.equal(result.status, 200);
  assert.equal(imageGenerationCalled, false);
  assert.equal(result.body.provider, "cv-poster");
  assert.equal(result.body.model, "deterministic-cv-poster");
  assert.equal(result.body.canRegenerateWithAi, false);
  const parts = (
    (visionBody?.contents as Array<{ parts: Array<Record<string, unknown>> }>)?.[0]?.parts || []
  );
  assert.deepEqual(parts[0], {
    inlineData: { mimeType: "image/png", data: "aGVsbG8=" },
  });
  const dataUrl = String(result.body.dataUrl);
  assert.match(dataUrl, /^data:image\/svg\+xml;charset=utf-8,/);
  const svg = decodeURIComponent(dataUrl.split(",", 2)[1] || "");
  assert.match(svg, /Ayesha Noor/);
  assert.match(svg, /Ayesha\.Noor@example\.com/);
  assert.match(svg, /data:image\/png;base64,aGVsbG8=/);
});

it("returns an explicit vision error rather than generic image fallback when CV extraction fails", async () => {
  clearImageRouteIdempotencyCache();
  let imageGenerationCalled = false;
  const result = await executeOmniImageRequest(
    {
      userId: "test-user",
      apiKey: "",
      env: {},
      body: {
        prompt: "Create a resume profile card for my details",
        originalPrompt: "Create a resume profile card for my details",
      },
    },
    {
      reserveAllowance: async () => ({
        ok: true,
        reservation: {
          userId: "test-user",
          pool: "images",
          idempotencyKey: "test-cv-error-reservation",
          remaining: 1,
          limit: 1,
          nextRefillAt: null,
        },
      }),
      refundAllowance: async () => true,
      generateImage: async () => {
        imageGenerationCalled = true;
        return {
          ok: false,
          status: 503,
          errorStatus: "UNAVAILABLE",
          rawText: "",
          retryAfterHeader: null,
          quotaHit: false,
        };
      },
    },
  );

  assert.equal(result.status, 502);
  assert.equal(result.body.code, "CV_VISION_UNAVAILABLE");
  assert.equal(typeof result.body.dataUrl, "undefined");
  assert.equal(imageGenerationCalled, false);
});

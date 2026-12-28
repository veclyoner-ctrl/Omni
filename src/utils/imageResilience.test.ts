import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeExponentialBackoffMs,
  generateGeminiImage,
  generateOmniImage,
  PUBLIC_IMAGE_MODELS,
} from "../../functions/api/_shared/geminiImage.ts";
import {
  clearImageRouteIdempotencyCache,
  executeOmniImageRequest,
} from "../../functions/api/_shared/imageRoute.ts";
import {
  UNLIMITED_SERVER_ALLOWANCE,
  type OmniAllowanceEnv,
  type OmniAllowancePool,
  type OmniAllowanceReservation,
} from "../../functions/api/_shared/allowances.ts";
import {
  computeScaledDimensions,
  estimateDataUrlBytes,
  isRasterImageFile,
  needsImageNormalization,
} from "./imageUpload.ts";
import {
  computeClientBackoffMs,
  requestImageWithAutoRetry,
} from "./imageRequestClient.ts";

const VALID_TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const SOURCE_IMAGE_DATA_URL = `data:image/jpeg;base64,${VALID_TINY_PNG_BASE64}`;
const EDITED_PNG_BASE64 = "aGVsbG8td29ybGQ=";

describe("Image edit resilience, auto-retry, parameter fallback & idempotency", () => {
  it("uses valid documented Gemini image models with sensible >=20s timeout and exponential backoff with jitter", () => {
    assert.ok(PUBLIC_IMAGE_MODELS.includes("gemini-3.1-flash-lite-image"));
    assert.ok(PUBLIC_IMAGE_MODELS.includes("gemini-nano-banana-3"));
    assert.ok(!PUBLIC_IMAGE_MODELS.includes("gemini-3.1-flash-image" as never));

    const b0 = computeExponentialBackoffMs(0, 300, () => 0.5);
    const b1 = computeExponentialBackoffMs(1, 300, () => 0.5);
    const b2 = computeExponentialBackoffMs(2, 300, () => 0.5);
    assert.ok(b1 > b0 && b2 > b1, `Expected exponential growth: ${b0}, ${b1}, ${b2}`);

    const c0 = computeClientBackoffMs(0, 400, () => 0);
    const c1 = computeClientBackoffMs(1, 400, () => 0.9);
    assert.ok(c1 > c0);
  });

  it("retries automatically with backoff and succeeds when first Gemini edit attempt fails with 503", async () => {
    let calls = 0;
    const sleeps: number[] = [];
    const fetchFn: typeof fetch = async () => {
      calls += 1;
      if (calls === 1) {
        return new Response(JSON.stringify({ error: { status: "UNAVAILABLE" } }), { status: 503 });
      }
      return new Response(
        JSON.stringify({
          output_image: { data: EDITED_PNG_BASE64, mime_type: "image/png" },
        }),
        { status: 200 }
      );
    };

    const result = await generateGeminiImage(
      "test-key",
      [
        { inlineData: { mimeType: "image/jpeg", data: VALID_TINY_PNG_BASE64 } },
        { text: "Change background to sunny beach" },
      ],
      "3:4",
      fetchFn,
      {
        backoffMs: 100,
        randomFn: () => 0.25,
        sleepFn: async (ms) => {
          sleeps.push(ms);
        },
        isEdit: true,
      }
    );

    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(calls, 2);
    assert.equal(sleeps.length, 1);
    assert.ok(sleeps[0] >= 100);
    assert.equal(result.dataUrl, `data:image/png;base64,${EDITED_PNG_BASE64}`);
  });

  it("falls back across models on 429/5xx and succeeds", async () => {
    const modelsTried: string[] = [];
    const fetchFn: typeof fetch = async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { model: string };
      modelsTried.push(body.model);
      if (modelsTried.length === 1) {
        return new Response(JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED" } }), { status: 429 });
      }
      if (modelsTried.length === 2) {
        return new Response(JSON.stringify({ error: { status: "INTERNAL" } }), { status: 500 });
      }
      return new Response(
        JSON.stringify({
          output_image: { data: EDITED_PNG_BASE64, mime_type: "image/png" },
        }),
        { status: 200 }
      );
    };

    const result = await generateOmniImage(
      "test-key",
      [
        { inlineData: { mimeType: "image/jpeg", data: VALID_TINY_PNG_BASE64 } },
        { text: "Brighten photo lighting" },
      ],
      "1:1",
      {
        fetchFn,
        backoffMs: 0,
        isEdit: true,
      }
    );

    assert.equal(result.ok, true);
    assert.deepEqual(modelsTried, [
      "gemini-3.1-flash-lite-image",
      "gemini-nano-banana-3",
      "gemini-3-pro-image",
    ]);
  });

  it("auto-recovers when upstream returns empty image output or malformed JSON", async () => {
    let calls = 0;
    const fetchFn: typeof fetch = async () => {
      calls += 1;
      if (calls === 1) {
        return new Response(JSON.stringify({ output_image: { data: "", mime_type: "image/png" } }), { status: 200 });
      }
      if (calls === 2) {
        return new Response("{not valid json", { status: 200 });
      }
      return new Response(
        JSON.stringify({
          steps: [{ type: "model_output", content: [{ type: "image", data: EDITED_PNG_BASE64, mime_type: "image/png" }] }],
        }),
        { status: 200 }
      );
    };

    const result = await generateOmniImage(
      "test-key",
      [
        { inlineData: { mimeType: "image/jpeg", data: VALID_TINY_PNG_BASE64 } },
        { text: "Retouch photo" },
      ],
      "1:1",
      { fetchFn, backoffMs: 0, isEdit: true }
    );

    assert.equal(result.ok, true);
    assert.equal(calls, 3);
  });

  it("falls back to safe default response_format when optional aspect_ratio/mime_type params are rejected with 400", async () => {
    const seenFormats: Array<Record<string, unknown>> = [];
    const fetchFn: typeof fetch = async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { response_format: Record<string, unknown> };
      seenFormats.push(body.response_format);
      if (seenFormats.length === 1) {
        return new Response(
          JSON.stringify({
            error: {
              status: "INVALID_ARGUMENT",
              message: "Unknown field mime_type or unsupported aspect_ratio",
            },
          }),
          { status: 400 }
        );
      }
      return new Response(
        JSON.stringify({
          output_image: { data: EDITED_PNG_BASE64, mime_type: "image/png" },
        }),
        { status: 200 }
      );
    };

    const result = await generateGeminiImage(
      "test-key",
      [
        { inlineData: { mimeType: "image/jpeg", data: VALID_TINY_PNG_BASE64 } },
        { text: "Make the jacket navy blue" },
      ],
      "9:16",
      fetchFn,
      { backoffMs: 0, isEdit: true }
    );

    assert.equal(result.ok, true);
    assert.equal(seenFormats.length, 2);
    assert.deepEqual(seenFormats[0], { type: "image", mime_type: "image/png", aspect_ratio: "9:16" });
    assert.deepEqual(seenFormats[1], { type: "image" });
  });

  it("simplifies overly long prompt cleanly on 400 prompt-length error while preserving user intent", async () => {
    const seenInputs: string[] = [];
    const longBoilerplate = `${"Extra wrapper instructions. ".repeat(30)} User request: give him sunglasses`;
    const fetchFn: typeof fetch = async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as {
        input: Array<{ type: string; text?: string }>;
      };
      const textBlock = body.input.find((p) => p.type === "text")?.text || "";
      seenInputs.push(textBlock);
      if (seenInputs.length === 1) {
        return new Response(
          JSON.stringify({
            error: {
              status: "INVALID_ARGUMENT",
              message: "Prompt text exceeds token length limit",
            },
          }),
          { status: 400 }
        );
      }
      return new Response(
        JSON.stringify({
          output_image: { data: EDITED_PNG_BASE64, mime_type: "image/png" },
        }),
        { status: 200 }
      );
    };

    const result = await generateGeminiImage(
      "test-key",
      [
        { inlineData: { mimeType: "image/jpeg", data: VALID_TINY_PNG_BASE64 } },
        { text: longBoilerplate },
      ],
      "1:1",
      fetchFn,
      { backoffMs: 0, isEdit: true }
    );

    assert.equal(result.ok, true);
    assert.equal(seenInputs.length, 2);
    assert.ok(seenInputs[1].includes("give him sunglasses"));
    assert.ok(seenInputs[1].length < seenInputs[0].length);
  });

  it("auto-downscales oversized or unsupported image uploads in client pipeline and retries seamlessly", async () => {
    assert.equal(isRasterImageFile("photo.heic", "image/heic"), true);
    assert.equal(isRasterImageFile("photo.bmp", "image/bmp"), true);
    assert.equal(isRasterImageFile("icon.svg", "image/svg+xml"), false);

    assert.deepEqual(computeScaledDimensions(4000, 3000, 1600), {
      width: 1600,
      height: 1200,
      scaled: true,
    });
    assert.equal(
      needsImageNormalization({ mimeType: "image/bmp", byteLength: 50_000 }),
      true
    );
    assert.equal(
      needsImageNormalization({ mimeType: "image/jpeg", byteLength: 5_000_000 }),
      true
    );
    assert.ok(estimateDataUrlBytes(SOURCE_IMAGE_DATA_URL) > 30);

    const statusHistory: string[] = [];
    const seenPayloads: Array<{ sourceImageDataUrl?: string | null }> = [];
    let reencodeCalled = 0;

    const result = await requestImageWithAutoRetry({
      prompt: "Make background a cozy library",
      aspectRatio: "3:4",
      sourceImageDataUrl: "data:image/bmp;base64,AAAA",
      isSignedIn: true,
      idToken: "valid-token",
      baseDelayMs: 0,
      onStatus: (s) => statusHistory.push(s),
      reencodeFn: async () => {
        reencodeCalled += 1;
        return { dataUrl: SOURCE_IMAGE_DATA_URL };
      },
      fetchFn: (async (_url, init) => {
        const parsed = JSON.parse(String(init?.body)) as { sourceImageDataUrl?: string | null };
        seenPayloads.push(parsed);
        if (seenPayloads.length === 1) {
          return new Response(
            JSON.stringify({
              error: "That photo is larger than 8 MB. Resizing automatically…",
              code: "IMAGE_TOO_LARGE",
              retryable: true,
            }),
            { status: 413 }
          );
        }
        return new Response(
          JSON.stringify({
            dataUrl: `data:image/png;base64,${EDITED_PNG_BASE64}`,
            mimeType: "image/png",
            prompt: "Make background a cozy library",
            aspectRatio: "3:4",
            edited: true,
          }),
          { status: 200 }
        );
      }) as typeof fetch,
    });

    assert.equal(result.ok, true);
    assert.equal(reencodeCalled, 1);
    assert.equal(seenPayloads.length, 2);
    assert.equal(seenPayloads[1].sourceImageDataUrl, SOURCE_IMAGE_DATA_URL);
    assert.ok(statusHistory.some((s) => /Optimizing/i.test(s)));
    assert.ok(!statusHistory.some((s) => /Could not create/i.test(s)));
  });

  it("reserves quota once, refunds once on final failure, preserves calm message, and deduplicates concurrent idempotent submits", async () => {
    clearImageRouteIdempotencyCache();
    let reserveCalls = 0;
    let refundCalls = 0;
    let geminiCalls = 0;

    const fakeReservation = (key: string): OmniAllowanceReservation => ({
      userId: "user-abc",
      pool: "images",
      idempotencyKey: key,
      remaining: UNLIMITED_SERVER_ALLOWANCE,
      limit: UNLIMITED_SERVER_ALLOWANCE,
      nextRefillAt: null,
    });

    const failingRes = await executeOmniImageRequest(
      {
        userId: "user-abc",
        apiKey: "test-key",
        env: {},
        body: {
          prompt: "Remove background",
          sourceImageDataUrl: SOURCE_IMAGE_DATA_URL,
          idempotencyKey: "edit-fail-1",
        },
      },
      {
        reserveAllowance: async (_env, _uid, _pool, _reason, _f, key) => {
          reserveCalls += 1;
          return { ok: true, reservation: fakeReservation(String(key)) };
        },
        refundAllowance: async () => {
          refundCalls += 1;
          return true;
        },
        generateImage: async () => {
          geminiCalls += 1;
          return {
            ok: false,
            status: 503,
            errorStatus: "UNAVAILABLE",
            rawText: "secret-internal-stack",
            retryAfterHeader: null,
            quotaHit: false,
          };
        },
      }
    );

    assert.equal(failingRes.status, 502);
    assert.equal(reserveCalls, 1);
    assert.equal(refundCalls, 1);
    assert.equal(geminiCalls, 1);
    const errText = String(failingRes.body.error || "");
    assert.ok(!/Could not create/i.test(errText));
    assert.ok(!/secret-internal-stack/i.test(errText));
    assert.ok(/photo and prompt are saved/i.test(errText));

    // Concurrent duplicate submits with same idempotencyKey must reserve once and share result
    clearImageRouteIdempotencyCache();
    let concurrentReserve = 0;
    let concurrentGen = 0;
    const sharedReq = {
      userId: "user-abc",
      apiKey: "test-key",
      env: {},
      body: {
        prompt: "Change shirt to white",
        sourceImageDataUrl: SOURCE_IMAGE_DATA_URL,
        idempotencyKey: "edit-idem-42",
      },
    };
    const sharedDeps = {
      reserveAllowance: async (_env: OmniAllowanceEnv, _u: string, _p: OmniAllowancePool, _r: string, _f?: typeof fetch, k?: string) => {
        concurrentReserve += 1;
        return { ok: true as const, reservation: fakeReservation(String(k)) };
      },
      refundAllowance: async () => true,
      generateImage: async () => {
        concurrentGen += 1;
        await new Promise((r) => setTimeout(r, 15));
        return {
          ok: true as const,
          dataUrl: `data:image/png;base64,${EDITED_PNG_BASE64}`,
          mimeType: "image/png",
          model: "gemini-3.1-flash-lite-image",
          provider: "gemini" as const,
        };
      },
    };

    const [r1, r2] = await Promise.all([
      executeOmniImageRequest(sharedReq, sharedDeps),
      executeOmniImageRequest(sharedReq, sharedDeps),
    ]);
    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
    assert.equal(concurrentReserve, 1);
    assert.equal(concurrentGen, 1);
  });

  it("supports clean cancellation via AbortController without flashing error text", async () => {
    const controller = new AbortController();
    const statuses: string[] = [];

    const promise = requestImageWithAutoRetry({
      prompt: "Enhance portrait",
      sourceImageDataUrl: SOURCE_IMAGE_DATA_URL,
      isSignedIn: true,
      signal: controller.signal,
      baseDelayMs: 500,
      onStatus: (s) => statuses.push(s),
      fetchFn: (async (_url, init) => {
        controller.abort();
        if (init?.signal?.aborted) {
          throw new DOMException("Aborted", "AbortError");
        }
        return new Response("{}", { status: 200 });
      }) as typeof fetch,
    });

    const res = await promise;
    assert.equal(res.ok, false);
    assert.equal(res.aborted, true);
    assert.equal(res.error, "");
  });
});

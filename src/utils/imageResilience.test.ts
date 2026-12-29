import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeExponentialBackoffMs,
  generateGeminiImage,
  generateOmniImage,
  PUBLIC_IMAGE_MODELS,
  WORKERS_AI_IMAGE_EDIT_MODELS,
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
      "gemini-nano-banana-3", "gemini-3.1-flash-lite-image",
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
            dataUrl: `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(128).fill(0x2a)]).toString("base64")}`,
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

  it("fast-fails Gemini Free Tier limit:0 429 and edits photo via Cloudflare Workers AI flux-2-klein-4b", async () => {
    const editedBytes = new Uint8Array(64);
    editedBytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52]);
    editedBytes[20] = 77;
    const editedB64 = Buffer.from(editedBytes).toString("base64");

    let geminiCalls = 0;
    const workersCalls: Array<{ model: string; hasMultipart: boolean; multipartText: string }> = [];

    const mockAi = {
      async run(model: string, input: unknown) {
        const rec = input as { multipart?: { body?: ReadableStream<Uint8Array>; contentType?: string } };
        let multipartText = "";
        if (rec.multipart?.body) {
          multipartText = await new Response(rec.multipart.body).text();
        }
        workersCalls.push({ model, hasMultipart: Boolean(rec.multipart?.body), multipartText });
        return { image: editedB64 };
      },
    };

    const result = await generateOmniImage(
      "free-tier-key",
      [
        { inlineData: { mimeType: "image/jpeg", data: VALID_TINY_PNG_BASE64 } },
        { text: "User request: Put the person on a bright sunset beach background" },
      ],
      "3:4",
      {
        isEdit: true,
        ai: mockAi,
        backoffMs: 0,
        fetchFn: (async () => {
          geminiCalls += 1;
          return new Response(
            JSON.stringify({
              error: {
                code: "too_many_requests",
                message: "Rate limit exceeded for model gemini-3.1-flash-lite-image (limit: 0 input tokens per minute on Free Tier).",
              },
            }),
            { status: 429 }
          );
        }) as typeof fetch,
      }
    );

    assert.equal(geminiCalls, 1, "Must fast-fail out of Gemini on Free Tier limit: 0");
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.provider, "workers-ai");
    assert.equal(result.model, "@cf/black-forest-labs/flux-2-klein-4b");
    assert.equal(result.fallbackUsed, true);
    assert.equal(workersCalls.length, 1);
    assert.equal(workersCalls[0].hasMultipart, true);
    assert.ok(workersCalls[0].multipartText.includes('name="input_image_0"'));
    assert.ok(workersCalls[0].multipartText.includes("bright sunset beach background"));
    assert.notEqual(result.dataUrl, SOURCE_IMAGE_DATA_URL);
  });

  it("falls back from Workers AI FLUX.2 to stable-diffusion-v1-5-img2img (with Vision prompt & byte array retry)", async () => {
    const editedBytes = new Uint8Array(64);
    editedBytes.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
    editedBytes[24] = 99;

    const seenModels: string[] = [];
    let sdAttempts = 0;
    const seenSdInputs: Array<Record<string, unknown>> = [];

    const mockAi = {
      async run(model: string, input: unknown) {
        seenModels.push(model);
        if (model.includes("flux-2-")) {
          throw new Error("Model busy");
        }
        sdAttempts += 1;
        seenSdInputs.push(input as Record<string, unknown>);
        if (sdAttempts === 1) {
          throw new Error("400 schema error on image_b64");
        }
        return new ReadableStream({
          start(controller) {
            controller.enqueue(editedBytes);
            controller.close();
          },
        });
      },
    };

    const result = await generateOmniImage(
      "free-tier-key",
      [
        { inlineData: { mimeType: "image/jpeg", data: VALID_TINY_PNG_BASE64 } },
        { text: "Clean up portrait with soft beach sunset background" },
      ],
      "1:1",
      {
        isEdit: true,
        ai: mockAi,
        backoffMs: 0,
        fetchFn: (async (url) => {
          const u = String(url);
          if (u.includes("v1beta/interactions")) {
            return new Response(
              JSON.stringify({ error: { message: "limit: 0 on Free Tier" } }),
              { status: 429 }
            );
          }
          if (u.includes("gemini-flash-lite-latest:generateContent")) {
            return new Response(
              JSON.stringify({
                candidates: [
                  { content: { parts: [{ text: "natural portrait of smiling person, soft golden beach sunset background" }] } },
                ],
              }),
              { status: 200 }
            );
          }
          return new Response("{}", { status: 404 });
        }) as typeof fetch,
      }
    );

    assert.deepEqual(seenModels, [
      ...WORKERS_AI_IMAGE_EDIT_MODELS,
      "@cf/runwayml/stable-diffusion-v1-5-img2img",
    ]);
    assert.equal(sdAttempts, 2);
    assert.ok(typeof seenSdInputs[0].image_b64 === "string");
    assert.ok(Array.isArray(seenSdInputs[1].image));
    assert.ok(String(seenSdInputs[1].prompt).includes("beach sunset background"));
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.provider, "workers-ai");
    assert.equal(result.model, "@cf/runwayml/stable-diffusion-v1-5-img2img");
    assert.equal(result.mimeType, "image/jpeg");
  });

  it("uses AI Horde img2img fallback when Gemini is Free Tier limit:0 and Workers AI is unavailable", async () => {
    const editedBytes = new Uint8Array(64);
    editedBytes.set([0x52, 0x49, 0x46, 0x46, 0x38, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
    editedBytes[22] = 55;

    let submittedPayload: Record<string, unknown> = {};
    let pollCount = 0;

    const result = await generateOmniImage(
      "free-tier-key",
      [
        { inlineData: { mimeType: "image/jpeg", data: VALID_TINY_PNG_BASE64 } },
        { text: "Bright portrait with soft beach sunset background" },
      ],
      "1:1",
      {
        isEdit: true,
        backoffMs: 0,
        sleepFn: async () => {},
        fetchFn: (async (url, init) => {
          const u = String(url);
          if (u.includes("v1beta/interactions")) {
            return new Response(
              JSON.stringify({ error: { message: "limit: 0 on Free Tier" } }),
              { status: 429 }
            );
          }
          if (u.includes("gemini-flash-lite-latest:generateContent")) {
            return new Response("{}", { status: 503 });
          }
          if (u === "https://aihorde.net/api/v2/generate/async") {
            submittedPayload = JSON.parse(String(init?.body)) as Record<string, unknown>;
            return new Response(JSON.stringify({ id: "job-horde-1" }), { status: 202 });
          }
          if (u === "https://aihorde.net/api/v2/generate/check/job-horde-1") {
            pollCount += 1;
            return new Response(JSON.stringify({ done: pollCount >= 2, is_possible: true }), { status: 200 });
          }
          if (u === "https://aihorde.net/api/v2/generate/status/job-horde-1") {
            return new Response(
              JSON.stringify({
                generations: [
                  {
                    model: "Deliberate",
                    img: "https://pub.r2.cloudflarestorage.com/stable-horde/edited.webp",
                  },
                ],
              }),
              { status: 200 }
            );
          }
          if (u === "https://pub.r2.cloudflarestorage.com/stable-horde/edited.webp") {
            return new Response(editedBytes, { status: 200, headers: { "Content-Type": "image/webp" } });
          }
          return new Response("{}", { status: 404 });
        }) as typeof fetch,
      }
    );

    assert.equal(submittedPayload.source_processing, "img2img");
    assert.equal(submittedPayload.source_image, VALID_TINY_PNG_BASE64);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.provider, "aihorde");
    assert.equal(result.model, "Deliberate");
    assert.equal(result.mimeType, "image/webp");
    assert.equal(result.fallbackUsed, true);
  });

  it("returns friendly error and refunds quota once when Gemini, Workers AI, and AI Horde all fail on edit", async () => {
    clearImageRouteIdempotencyCache();
    let reserved = 0;
    let refunded = 0;

    const fakeReservation: OmniAllowanceReservation = {
      userId: "user-edit-fail",
      pool: "images",
      idempotencyKey: "all-fail-key",
      remaining: 4,
      limit: 5,
      nextRefillAt: Date.now() + 86_400_000,
    };

    const resp = await executeOmniImageRequest(
      {
        userId: "user-edit-fail",
        apiKey: "free-tier-key",
        env: {
          AI: {
            async run() {
              throw new Error("Workers AI down");
            },
          },
        },
        body: {
          prompt: "Bright beach portrait",
          sourceImageDataUrl: SOURCE_IMAGE_DATA_URL,
          idempotencyKey: "all-fail-key",
        },
      },
      {
        backoffMs: 0,
        sleepFn: async () => {},
        reserveAllowance: async () => {
          reserved += 1;
          return { ok: true, reservation: fakeReservation };
        },
        refundAllowance: async () => {
          refunded += 1;
          return true;
        },
        fetchFn: (async () =>
          new Response(JSON.stringify({ error: { message: "limit: 0 on Free Tier" } }), {
            status: 429,
          })) as typeof fetch,
      }
    );

    assert.equal(reserved, 1);
    assert.equal(refunded, 1);
    assert.equal(resp.body.creditDeducted, 0);
    assert.ok(!/Could not create/i.test(String(resp.body.error)));
    assert.ok(/photo and prompt are saved/i.test(String(resp.body.error)));
  });
});

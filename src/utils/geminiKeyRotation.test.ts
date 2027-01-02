import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  createGeminiRotatingFetch,
  getGeminiKeySlots,
  INTERNAL_SKIP_KEY_ROTATION_HEADER,
  nextGeminiQuotaReset,
  resetGeminiKeyCooldownsForTest,
} from "../../functions/api/_shared/geminiKeyRotation.ts";
import {
  generateGeminiImage,
  generateOmniImage,
} from "../../functions/api/_shared/geminiImage.ts";
import { executeOmniImageRequest } from "../../functions/api/_shared/imageRoute.ts";
import { onRequestPost as chatOnRequestPost } from "../../functions/api/chat.ts";
import { onRequestGet as healthGet } from "../../functions/api/health.ts";
import { requestImageWithAutoRetry } from "./imageRequestClient.ts";
import { POSTER_BACKGROUND_MARKER } from "./posterTextOverlay.ts";

const ENV = {
  GEMINI_API_KEY: "slot-one-key",
  GEMINI_API_KEY_2: "slot-two-key",
  GEMINI_API_KEY_3: "slot-three-key",
  GEMINI_API_KEY_4: "slot-four-key",
};
const GEMINI_URL =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent";

function keyOf(url: string): string | null {
  return new URL(url).searchParams.get("key");
}

describe("backend Gemini API key rotation", () => {
  beforeEach(() => resetGeminiKeyCooldownsForTest());

  it("reads 4 secret slots in order, legacy name is slot 1", () => {
    const slots = getGeminiKeySlots(ENV);
    assert.deepEqual(slots.map((s) => s.slot), [1, 2, 3, 4]);
    assert.equal(slots[0].name, "GEMINI_API_KEY");
    assert.equal(getGeminiKeySlots({ GEMINI_API_KEY_1: "a", GEMINI_API_KEY: "b" })[0].key, "a");
    assert.equal(getGeminiKeySlots({ GEMINI_API_KEY: "x", GEMINI_API_KEY_2: "x" }).length, 1);
  });

  it("tries slot 1 first and auto-switches to slot 2 on daily quota limit", async () => {
    const tried: Array<string | null> = [];
    const rotating = createGeminiRotatingFetch(ENV, async (input: any) => {
      tried.push(keyOf(String(input)));
      if (tried.length === 1) {
        return new Response(
          JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED", message: "quota GenerateRequestsPerDay" } }),
          { status: 429 },
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    const res = await rotating(`${GEMINI_URL}?key=slot-one-key`, { method: "POST", body: "{}" });
    assert.equal(res.status, 200);
    assert.deepEqual(tried, ["slot-one-key", "slot-two-key"]);

    // Next request skips the daily-exhausted slot 1 until tomorrow's reset.
    const tried2: Array<string | null> = [];
    const rotating2 = createGeminiRotatingFetch(ENV, async (input: any) => {
      tried2.push(keyOf(String(input)));
      return new Response("{}", { status: 200 });
    });
    await rotating2(`${GEMINI_URL}?key=slot-one-key`, { method: "POST", body: "{}" });
    assert.deepEqual(tried2, ["slot-two-key"]);
  });

  it("does not rotate on non-quota errors or non-Gemini hosts", async () => {
    let calls = 0;
    const rotating = createGeminiRotatingFetch(ENV, async () => {
      calls++;
      return new Response(JSON.stringify({ error: { message: "bad request" } }), { status: 400 });
    });
    const res = await rotating(`${GEMINI_URL}?key=slot-one-key`, { method: "POST", body: "{}" });
    assert.equal(res.status, 400);
    assert.equal(calls, 1);
    await rotating("https://example.com/api", {});
    assert.equal(calls, 2);
  });

  it("skips middleware double-rotation when explicit image rotation header is present", async () => {
    let calls = 0;
    let sawInternalHeader = false;
    const rotating = createGeminiRotatingFetch(ENV, async (_input: any, init?: any) => {
      calls++;
      const headers = new Headers(init?.headers);
      sawInternalHeader = headers.has(INTERNAL_SKIP_KEY_ROTATION_HEADER);
      return new Response(JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED" } }), { status: 429 });
    });
    const res = await rotating(GEMINI_URL, {
      method: "POST",
      headers: {
        "x-goog-api-key": "slot-two-key",
        [INTERNAL_SKIP_KEY_ROTATION_HEADER]: "explicit",
      },
      body: "{}",
    });
    assert.equal(res.status, 429);
    assert.equal(calls, 1);
    assert.equal(sawInternalHeader, false);
  });

  it("rotates across all 4 Gemini key slots in generateGeminiImage on 429/403/billing and reports keySlot", async () => {
    const slots = getGeminiKeySlots(ENV);
    const seenKeys: string[] = [];
    const fetchFn: typeof fetch = async (_input, init) => {
      const key = new Headers(init?.headers).get("x-goog-api-key") || "";
      seenKeys.push(key);
      if (key === "slot-one-key") {
        return new Response(
          JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED", message: "limit: 0 on Free Tier" } }),
          { status: 429 },
        );
      }
      if (key === "slot-two-key") {
        return new Response(
          JSON.stringify({ error: { status: "PERMISSION_DENIED", message: "billing disabled" } }),
          { status: 403 },
        );
      }
      if (key === "slot-three-key") {
        return new Response(
          JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED", message: "quota exceeded" } }),
          { status: 429 },
        );
      }
      return new Response(
        JSON.stringify({ output_image: { data: "aGVsbG8=", mime_type: "image/png" } }),
        { status: 200 },
      );
    };

    const result = await generateGeminiImage(
      "",
      [{ text: "Create a poster background" }],
      "4:5",
      fetchFn,
      { keySlots: slots, backoffMs: 0 },
    );

    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.keySlot, 4);
    assert.deepEqual(seenKeys, [
      "slot-one-key",
      "slot-two-key",
      "slot-three-key",
      "slot-four-key",
    ]);
  });

  it("NEVER calls Pollinations, Workers AI, Flux, or AI Horde when poster mode fails across all Gemini keys", async () => {
    const slots = getGeminiKeySlots(ENV);
    const seenUrls: string[] = [];
    let workersCalled = false;

    const result = await generateOmniImage(
      "",
      [{ text: `deep navy background ${POSTER_BACKGROUND_MARKER}` }],
      "4:5",
      {
        posterMode: true,
        keySlots: slots,
        backoffMs: 0,
        ai: {
          async run() {
            workersCalled = true;
            throw new Error("Workers AI must NEVER be called for posters");
          },
        },
        fetchFn: (async (input) => {
          const url = String(input);
          seenUrls.push(url);
          return new Response(
            JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED", message: "quota exceeded" } }),
            { status: 429 },
          );
        }) as typeof fetch,
      },
    );

    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.posterFallbackDisabled, true);
    assert.equal(workersCalled, false);
    assert.ok(seenUrls.every((u) => u.includes("generativelanguage.googleapis.com")));
    assert.ok(!seenUrls.some((u) => u.includes("pollinations")));
    assert.ok(!seenUrls.some((u) => u.includes("aihorde")));
    assert.ok(!seenUrls.some((u) => u.includes("cloudflare")));
  });

  it("executeOmniImageRequest rotates all 4 keys and returns keySlot metadata + blocks free poster fallback", async () => {
    const seenKeys: string[] = [];
    const seenHosts: string[] = [];
    const refPrompt =
      "Brand: THE INSPIRE BUSINESS & ACADEMY. " +
      "Tagline: Learn Today, Design Tomorrow, Be Professional. " +
      "Headline: GRAPHIC DESIGNING. " +
      "Ribbon: COMPLETE COURSE. " +
      "Sub: Learn Creative Skills for Better Future. " +
      "Checklist: Learn from Basic to Advanced / Work on Real Projects / 100% Practical Training / Certificate Provided. " +
      "TOOLS YOU WILL LEARN: Adobe Photoshop, Illustrator (Ai), Gemini — show Ps and Ai chips plus Gemini. " +
      "DURATION: 02 MONTHS. Join Now. CONTACT: 03093534289. ADDRESS: Near NGS School, Mehrabad, Sadiqabad.";

    const respOk = await executeOmniImageRequest(
      {
        userId: "user-poster-1",
        apiKey: "",
        env: { ...ENV },
        body: { prompt: refPrompt, aspectRatio: "4:5", idempotencyKey: "poster-rot-1" },
      },
      {
        backoffMs: 0,
        sleepFn: async () => {},
        reserveAllowance: async () => ({
          ok: true,
          reservation: {
            userId: "user-poster-1",
            pool: "images",
            idempotencyKey: "poster-rot-1",
            remaining: 4,
            limit: 5,
            nextRefillAt: Date.now() + 86_400_000,
          },
        }),
        refundAllowance: async () => true,
        fetchFn: (async (input, init) => {
          seenHosts.push(new URL(String(input)).hostname);
          const key = new Headers(init?.headers).get("x-goog-api-key") || "";
          seenKeys.push(key);
          const bodyStr = String(init?.body || "");
          assert.match(bodyStr, new RegExp(POSTER_BACKGROUND_MARKER));
          assert.doesNotMatch(bodyStr, /03093534289/);
          if (key === "slot-one-key") {
            return new Response(JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED" } }), { status: 429 });
          }
          return new Response(
            JSON.stringify({ output_image: { data: "aGVsbG8=", mime_type: "image/png" } }),
            { status: 200 },
          );
        }) as typeof fetch,
      },
    );

    assert.equal(respOk.status, 200);
    assert.equal(respOk.body.provider, "gemini");
    assert.equal(respOk.body.keySlot, 2);
    assert.equal(respOk.body.keySlotsConfigured, 4);
    assert.equal(respOk.body.posterMode, true);
    assert.deepEqual(seenKeys, ["", "", "", "slot-one-key", "slot-two-key"]);
    assert.ok(seenHosts.includes("generativelanguage.googleapis.com"));
  });

  it("reports imageKeySlotsConfigured, imageKeyRotation, and posterFallback: none in /api/health", async () => {
    const resp = await healthGet({
      request: new Request("https://omni-98f.pages.dev/api/health"),
      env: { ...ENV, GOOGLE_CLIENT_ID: "c" },
    });
    const data = (await resp.json()) as { checks: Record<string, unknown> };
    assert.equal(data.checks.geminiKeySlotsConfigured, undefined);
    assert.equal(data.checks.imageKeySlotsConfigured, undefined); assert.equal(data.checks.imageGeneration, "configured");
    assert.equal(data.checks.imageKeyRotation, undefined);
    assert.equal(data.checks.posterFallback, undefined);
  });

  it("silently skips missing optional keys and rotates on 5xx provider errors", async () => {
    const partialEnv = {
      GEMINI_API_KEY: "only-slot-one",
      GEMINI_API_KEY_2: "   ",
      GEMINI_API_KEY_3: undefined,
      GEMINI_API_KEY_4: "slot-four-active",
    };
    const slots = getGeminiKeySlots(partialEnv);
    assert.deepEqual(slots.map((s) => s.slot), [1, 4]);

    const seenKeys: string[] = [];
    const result = await generateGeminiImage(
      "",
      [{ text: "clean abstract studio background" }],
      "4:5",
      (async (_input, init) => {
        const key = new Headers(init?.headers).get("x-goog-api-key") || "";
        seenKeys.push(key);
        if (key === "only-slot-one") {
          return new Response(JSON.stringify({ error: { status: "INTERNAL" } }), { status: 503 });
        }
        return new Response(
          JSON.stringify({ output_image: { data: "aGVsbG8=", mime_type: "image/png" } }),
          { status: 200 },
        );
      }) as typeof fetch,
      { keySlots: slots, backoffMs: 0 },
    );

    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.keySlot, 4);
    assert.deepEqual(seenKeys, ["only-slot-one", "slot-four-active"]);
  });

  it("returns deterministic fast-food poster HTTP 200 from /api/image even with zero working API keys", async () => {
    const fastFoodPrompt = [
      "Create a fast food poster image with exactly this text:",
      "BURGER PIZZA FRIES",
      "SPECIAL COMBO DEAL",
      "ORDER NOW",
    ].join("\n");

    let refunded = false;
    const seenUrls: string[] = [];
    const resp = await executeOmniImageRequest(
      {
        userId: "user-ff-zero",
        apiKey: "",
        env: {}, // zero API keys configured!
        body: { prompt: fastFoodPrompt, aspectRatio: "4:5", idempotencyKey: "ff-zero-1" },
      },
      {
        backoffMs: 0,
        sleepFn: async () => {},
        reserveAllowance: async () => ({
          ok: true,
          reservation: {
            userId: "user-ff-zero",
            pool: "images",
            idempotencyKey: "ff-zero-1",
            remaining: 4,
            limit: 5,
            nextRefillAt: Date.now() + 86_400_000,
          },
        }),
        refundAllowance: async () => {
          refunded = true;
          return true;
        },
        fetchFn: (async (input) => {
          seenUrls.push(String(input));
          return new Response("upstream down", { status: 503 });
        }) as typeof fetch,
      },
    );

    assert.equal(resp.status, 200);
    assert.equal(refunded, true);
    assert.equal(resp.body.provider, "poster-template");
    assert.equal(resp.body.model, "deterministic-poster-template");
    assert.equal(resp.body.posterMode, true);
    assert.equal(resp.body.posterFallbackDisabled, true);
    // Free Pollinations background-only retries Flux with rotated seed, then falls through to sana/turbo (zero user exact text)
    assert.equal(seenUrls.length, 7);
    assert.deepEqual(
      seenUrls.map((u) => new URL(u).searchParams.get("model")),
      ["sana", "turbo", "flux", "flux", "flux", "sana", "turbo"],
    );
    assert.ok(seenUrls.every((u) => u.includes("image.pollinations.ai/prompt/") && u.includes("nologo=true")));
    assert.ok(seenUrls.every((u) => !/BURGER|SPECIAL%20COMBO%20DEAL|ORDER%20NOW/i.test(u)));
    assert.equal(new Set(seenUrls.map((u) => new URL(u).searchParams.get("seed"))).size, 7);

    const dataUrl = String(resp.body.dataUrl || "");
    assert.ok(dataUrl.startsWith("data:image/svg+xml;base64,"));
    const decoded = Buffer.from(dataUrl.split(",")[1], "base64").toString("utf8");
    assert.match(decoded, /BURGER/);
    assert.match(decoded, /PIZZA/);
    assert.match(decoded, /FRIES/);
    assert.match(decoded, /SPECIAL COMBO DEAL/);
    assert.match(decoded, /ORDER NOW/);
    assert.doesNotMatch(decoded, /Create a fast food poster/i);
  });

  it("streams a successful deterministic fast-food poster from /api/chat when all keys fail (no Try again error)", async () => {
    const fastFoodPrompt = [
      "Create a fast food poster image with exactly this text:",
      "BURGER PIZZA FRIES",
      "SPECIAL COMBO DEAL",
      "ORDER NOW",
    ].join("\n");

    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("https://oauth2.googleapis.com/tokeninfo")) {
        return new Response(
          JSON.stringify({
            iss: "https://accounts.google.com",
            aud: "test-client.apps.googleusercontent.com",
            sub: "user-ff-chat",
            email: "ff@example.com",
            email_verified: "true",
            exp: String(Math.floor(Date.now() / 1000) + 3600),
          }),
          { status: 200 },
        );
      }
      throw new Error("Unexpected global fetch: " + url);
    }) as typeof fetch;

    const seenKeys: string[] = [];
    try {
      const resp = await chatOnRequestPost(
        {
          request: new Request("https://example.com/api/chat", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: "Bearer test-token",
            },
            body: JSON.stringify({ prompt: fastFoodPrompt }),
          }),
          env: {
            ...ENV,
            GOOGLE_CLIENT_ID: "test-client.apps.googleusercontent.com",
          },
        },
        {
          sleepFn: async () => {},
          fetchFn: (async (_input, init) => {
            const key = new Headers(init?.headers).get("x-goog-api-key") || "";
            if (key) seenKeys.push(key);
            return new Response(
              JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED", message: "quota exceeded" } }),
              { status: 429 },
            );
          }) as typeof fetch,
        },
      );

      assert.equal(resp.status, 200);
      const rawStream = await resp.text();
      assert.ok(rawStream.includes('"type":"image"'), "Stream must contain image event");
      assert.ok(rawStream.includes('"provider":"poster-template"'));
      assert.ok(!rawStream.includes('"retryImagePrompt"'), "Poster fallback must NOT emit retryImagePrompt");
      assert.ok(!/couldn't finish that image/i.test(rawStream));

      // All 4 configured keys were tried in rotation before falling back
      assert.deepEqual(Array.from(new Set(seenKeys)), [
        "slot-one-key",
        "slot-two-key",
        "slot-three-key",
        "slot-four-key",
      ]);

      const events = rawStream
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as Record<string, unknown>);
      const imgEv = events.find((e) => e.type === "image");
      assert.ok(imgEv && typeof imgEv.dataUrl === "string");
      const decoded = Buffer.from(String(imgEv.dataUrl).split(",")[1], "base64").toString("utf8");
      assert.match(decoded, /BURGER/);
      assert.match(decoded, /PIZZA/);
      assert.match(decoded, /FRIES/);
      assert.match(decoded, /SPECIAL COMBO DEAL/);
      assert.match(decoded, /ORDER NOW/);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("requestImageWithAutoRetry returns deterministic poster ok:true even on network/502 failure", async () => {
    const fastFoodPrompt = [
      "Create a fast food poster image with exactly this text:",
      "BURGER PIZZA FRIES",
      "SPECIAL COMBO DEAL",
      "ORDER NOW",
    ].join("\n");

    const res = await requestImageWithAutoRetry({
      prompt: fastFoodPrompt,
      isSignedIn: true,
      idToken: "tok",
      maxAttempts: 1,
      baseDelayMs: 0,
      sleepFn: async () => {},
      fetchFn: async () => new Response(JSON.stringify({ error: "boom" }), { status: 502 }),
    });

    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.provider, "poster-template");
    assert.equal(res.posterMode, true);
    assert.ok(res.dataUrl.startsWith("data:image/svg+xml;base64,"));
    const decoded = Buffer.from(res.dataUrl.split(",")[1], "base64").toString("utf8");
    assert.match(decoded, /SPECIAL COMBO DEAL/);
    assert.match(decoded, /ORDER NOW/);
  });

  it("daily reset is the next midnight in America/Los_Angeles", () => {
    // 2026-12-29 06:47 UTC = 2026-12-28 22:47 PST -> reset 2026-12-29 08:00 UTC.
    assert.equal(
      nextGeminiQuotaReset(new Date("2026-12-29T06:47:00Z")).toISOString(),
      "2026-12-29T08:00:00.000Z",
    );
    // Summer (PDT, UTC-7): 2026-07-01 12:00 UTC -> reset 2026-07-02 07:00 UTC.
    assert.equal(
      nextGeminiQuotaReset(new Date("2026-07-01T12:00:00Z")).toISOString(),
      "2026-07-02T07:00:00.000Z",
    );
  });
});

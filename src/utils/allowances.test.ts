import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ALLOWANCE_LIMITS,
  ALLOWANCE_SCHEMA_VERSION,
  REFILL_INTERVAL_MS,
  createInitialAllowances,
  applyRefillIfDue,
  consumeAllowance,
  refundAllowance,
  repairAndNormalizeAllowances,
  getActiveLimitPillForPool,
  formatAllowanceCountdown,
  formatAllowanceSummary,
} from "./allowances.ts";
import {
  MAX_IMAGE_COOLDOWN_MS,
  buildImageLimitReply,
  formatCountdown,
  getVisibleLimitPill,
  isClientImageIntent,
  isClientVideoIntent,
  isVideoGenerationIntent,
  isMediaNegationOrExplainOnly,
} from "./imageLimit.ts";
import {
  isImageCreateIntent as backendIsImageCreateIntent,
  isImageEditIntent as backendIsImageEditIntent,
  isVideoIntent as backendIsVideoIntent,
  onRequestPost as chatOnRequestPost,
} from "../../functions/api/chat.ts";

describe("10-hour allowance pools", () => {
  it("grants exact full new-user allowances: 30 images, 4 video, 200 chat and no countdown", () => {
    const start = 1_700_000_000_000;
    const initial = createInitialAllowances(start, "supabase");
    assert.equal(initial.imagesRemaining, 30);
    assert.equal(initial.imagesLimit, ALLOWANCE_LIMITS.images);
    assert.equal(initial.videoRemaining, 4);
    assert.equal(initial.videoLimit, ALLOWANCE_LIMITS.video);
    assert.equal(initial.chatRemaining, 200);
    assert.equal(initial.chatLimit, ALLOWANCE_LIMITS.chat);
    assert.equal(initial.imagesUsed, 0);
    assert.equal(initial.version, ALLOWANCE_SCHEMA_VERSION);
    assert.equal(initial.nextRefillAt - initial.lastRefillAt, REFILL_INTERVAL_MS);
    assert.equal(getActiveLimitPillForPool(initial, "images", start), null);
    assert.equal(
      formatAllowanceSummary(initial),
      "Images 30/30 · Video 4/4 · Chat 200/200"
    );
  });

  it("repairs buggy zero-credit never-used and corrupt/partial records to 30/30 without double-granting", () => {
    const now = 1_700_000_000_000;

    // Legacy untouched record with 0 image credits (buggy new-user state)
    const legacyZero = repairAndNormalizeAllowances(
      {
        imagesRemaining: 0,
        imagesLimit: 10,
        videoRemaining: 4,
        videoLimit: 4,
        chatRemaining: 200,
        chatLimit: 200,
        lastRefillAt: now - 60_000,
        nextRefillAt: now + 23 * 60 * 60 * 1000,
      },
      now,
      "local-store"
    );
    assert.equal(legacyZero.repaired, true);
    assert.equal(legacyZero.state.imagesRemaining, 30);
    assert.equal(legacyZero.state.imagesUsed, 0);
    assert.ok(legacyZero.state.nextRefillAt - now <= REFILL_INTERVAL_MS);
    assert.equal(getActiveLimitPillForPool(legacyZero.state, "images", now), null);

    // Explicit imagesUsed: 0 with imagesRemaining: 0
    const explicitBug = repairAndNormalizeAllowances(
      {
        imagesRemaining: 0,
        imagesUsed: 0,
        videoRemaining: 4,
        chatRemaining: 199,
        nextRefillAt: now + 10 * 60 * 60 * 1000,
        version: ALLOWANCE_SCHEMA_VERSION,
      },
      now,
      "local-store"
    );
    assert.equal(explicitBug.repaired, true);
    assert.equal(explicitBug.state.imagesRemaining, 30);

    // Corrupt / missing record
    const corrupt = repairAndNormalizeAllowances(null, now, "guest-local");
    assert.equal(corrupt.repaired, true);
    assert.equal(corrupt.state.imagesRemaining, 30);
    assert.equal(corrupt.state.videoRemaining, 4);
    assert.equal(corrupt.state.chatRemaining, 200);
  });

  it("upgrades existing 10-image records to 30 without erasing already-used quota", () => {
    const now = 1_700_000_000_000;
    const partiallyUsed = repairAndNormalizeAllowances({
      imagesRemaining: 7,
      imagesLimit: 10,
      videoRemaining: 4,
      videoLimit: 4,
      chatRemaining: 200,
      chatLimit: 200,
      lastRefillAt: now,
      nextRefillAt: now + REFILL_INTERVAL_MS,
      imagesUsed: 3,
      version: 2,
    }, now, "local-store");
    assert.equal(partiallyUsed.state.imagesRemaining, 27);
    assert.equal(partiallyUsed.state.imagesUsed, 3);
    assert.equal(partiallyUsed.state.imagesLimit, 30);

    const exhausted = repairAndNormalizeAllowances({
      imagesRemaining: 0,
      imagesLimit: 10,
      videoRemaining: 4,
      videoLimit: 4,
      chatRemaining: 200,
      chatLimit: 200,
      lastRefillAt: now,
      nextRefillAt: now + REFILL_INTERVAL_MS,
      imagesUsed: 10,
      version: 2,
    }, now, "local-store");
    assert.equal(exhausted.state.imagesRemaining, 20);
    assert.equal(exhausted.state.imagesUsed, 10);
  });

  it("preserves genuinely exhausted user with <=10h countdown and no 24h message", () => {
    const start = 1_700_000_000_000;
    let state = createInitialAllowances(start, "supabase");

    for (let i = 0; i < 30; i++) {
      const res = consumeAllowance(state, "images", 1, start + i * 1000);
      assert.equal(res.ok, true);
      state = res.state;
    }
    assert.equal(state.imagesRemaining, 0);
    assert.equal(state.imagesUsed, 30);

    // Re-normalizing / reloading MUST NOT refill a genuinely exhausted user
    const reloaded = repairAndNormalizeAllowances(state, start + 10_000, "supabase");
    assert.equal(reloaded.repaired, false);
    assert.equal(reloaded.state.imagesRemaining, 0);

    const pill = getActiveLimitPillForPool(reloaded.state, "images", start + 10_000);
    assert.ok(pill);
    assert.ok(pill.limitedUntil - (start + 10_000) <= REFILL_INTERVAL_MS);

    // Capping countdown never exceeds 10:00:00
    assert.equal(formatAllowanceCountdown(24 * 60 * 60 * 1000), "10:00:00");
    assert.equal(formatCountdown(24 * 60 * 60 * 1000).hhmmss, "10:00:00");
    assert.equal(MAX_IMAGE_COOLDOWN_MS, REFILL_INTERVAL_MS);

    // No 24-hour text in replies
    for (const samplePrompt of ["make a poster", "poster banao", "پوسٹر بناؤ"]) {
      const msg = buildImageLimitReply(
        { limitedUntil: start + REFILL_INTERVAL_MS, isEstimated: true, setAt: start },
        samplePrompt
      );
      assert.ok(!/24\s*(hours?|hrs?|h)\b|24\s*گھنٹے/i.test(msg), `Found 24h wording in: ${msg}`);
    }
  });

  it("refunds image credit safely when upstream returns temporary 429", () => {
    const start = 1_700_000_000_000;
    const initial = createInitialAllowances(start, "supabase");
    const consumed = consumeAllowance(initial, "images", 1, start);
    assert.equal(consumed.state.imagesRemaining, 29);
    assert.equal(consumed.state.imagesUsed, 1);
    const refunded = refundAllowance(consumed.state, "images", 1, start + 1000);
    assert.equal(refunded.imagesRemaining, 30);
    assert.equal(refunded.imagesUsed, 0);
  });

  it("consumes pools independently and triggers silent black pill deadline at 0", () => {
    const start = 1_700_000_000_000;
    let state = createInitialAllowances(start, "local-store");

    for (let i = 0; i < 4; i++) {
      const res = consumeAllowance(state, "video", 1, start + i * 1000);
      assert.equal(res.ok, true);
      state = res.state;
    }
    assert.equal(state.videoRemaining, 0);
    assert.equal(state.imagesRemaining, 30);
    assert.equal(state.chatRemaining, 200);

    const blocked = consumeAllowance(state, "video", 1, start + 5000);
    assert.equal(blocked.ok, false);
    assert.equal(blocked.limitedUntil, start + REFILL_INTERVAL_MS);

    const pill = getActiveLimitPillForPool(state, "video", start + 5000);
    assert.ok(pill);
    assert.equal(pill.pool, "video");
    assert.equal(pill.limitedUntil, start + REFILL_INTERVAL_MS);
  });

  it("refills strictly every 10 hours and advances across multiple missed periods without double-granting", () => {
    const start = 1_700_000_000_000;
    let state = createInitialAllowances(start, "supabase");
    state = consumeAllowance(state, "images", 7, start).state;
    state = consumeAllowance(state, "chat", 50, start).state;

    // 9h59m elapsed -> must NOT refill yet
    const almost = applyRefillIfDue(state, start + REFILL_INTERVAL_MS - 60_000);
    assert.equal(almost.refilled, false);
    assert.equal(almost.state.imagesRemaining, 23);
    assert.equal(almost.state.chatRemaining, 150);

    // 3.4 periods elapsed -> refill ONCE to FULL and advance nextRefillAt to period 4
    const later = start + Math.floor(REFILL_INTERVAL_MS * 3.4);
    const refilled = applyRefillIfDue(state, later);
    assert.equal(refilled.refilled, true);
    assert.equal(refilled.periodsPassed, 3);
    assert.equal(refilled.state.imagesRemaining, 30);
    assert.equal(refilled.state.imagesUsed, 0);
    assert.equal(refilled.state.videoRemaining, 4);
    assert.equal(refilled.state.chatRemaining, 200);
    assert.ok(refilled.state.nextRefillAt > later);
    assert.ok(refilled.state.nextRefillAt - later <= REFILL_INTERVAL_MS);

    // Re-checking immediately on re-login must NOT refill again
    const relogin = applyRefillIfDue(refilled.state, later + 10_000);
    assert.equal(relogin.refilled, false);
  });

  it("formats HH:MM:SS countdown cleanly for the silent black pill", () => {
    assert.equal(formatAllowanceCountdown(0), "00:00:00");
    assert.equal(formatAllowanceCountdown(65_000), "00:01:05");
    assert.equal(formatAllowanceCountdown(9 * 3600_000 + 59 * 60_000 + 32_000), "09:59:32");
  });
});

describe("Media intent negation and ordered text explanation", () => {
  it("routes direct video-generation requests separately from editing and explanation", () => {
    assert.equal(isVideoGenerationIntent("Create a video of a rocket launching over the ocean"), true);
    assert.equal(isVideoGenerationIntent("video bna kar do"), true);
    assert.equal(isVideoGenerationIntent("ویڈیو بنا دو"), true);
    assert.equal(isVideoGenerationIntent("Edit this video and blur the background"), false);
    assert.equal(isVideoGenerationIntent("Explain in order how to make a video"), false);
  });

  it("keeps 'Explain in order how to make a poster, do not make an image' as text only", () => {
    const prompt = "Explain in order how to make a poster, do not make an image";
    assert.equal(isMediaNegationOrExplainOnly(prompt), true);
    assert.equal(isClientImageIntent(prompt), false);
    assert.equal(isClientVideoIntent(prompt), false);
  });

  it("keeps Roman Urdu ordered/negation equivalents as text only", () => {
    const p1 = "Tartib se samjhao poster kaise banate hain, image nahi banao";
    assert.equal(isMediaNegationOrExplainOnly(p1), true);
    assert.equal(isClientImageIntent(p1), false);

    const p2 = "Sirf samjhao video edit kaise karein, video mat banao";
    assert.equal(isMediaNegationOrExplainOnly(p2), true);
    assert.equal(isClientVideoIntent(p2), false);
  });

  it("routes common English, Roman Urdu, and Urdu poster/image requests to image generation", () => {
    const prompts = [
      "make a poster",
      "ek sale poster banao",
      "mujhe ek poster chahiye",
      "mujhe image bana kar de do",
      "poster bana kar do",
      "I want a poster for my shop",
      "Please create a banner for my website",
      "مجھے ایک پوسٹر چاہیے",
      "میرے لیے تصویر بنا کر دیں",
      "پوسٹر بنا دیں",
    ];
    for (const prompt of prompts) {
      assert.equal(isClientImageIntent(prompt), true, `Client missed image request: ${prompt}`);
      assert.equal(backendIsImageCreateIntent(prompt), true, `Backend missed image request: ${prompt}`);
    }
  });
});

describe("Text/challenge classification & logged-out non-gating", () => {
  it("routes text, math, challenge, and everyday-noun prompts to TEXT on both client and backend", () => {
    const textPrompts = [
      "Create a math challenge showing roots r1=0.90548 and r2=-0.00548 with V0=1000, V1=900",
      "Challenge: create a proof for the induction inequality and show step-by-step numbers",
      "Create a quiz card for biology students",
      "Make a post about our coding boot camp",
      "Create a cover letter for a frontend role",
      "Design a menu bar icon component in React",
      "Show me a challenge problem with numbers 1 to 10",
      "Create an ad copy and social caption for this product",
      "Label the vertices of this graph step by step",
      "Write a YouTube video script and hook ideas",
      "Solve this math challenge in text only, no picture",
    ];

    for (const p of textPrompts) {
      assert.equal(isClientImageIntent(p, false), false, `Client image misfire on: ${p}`);
      assert.equal(isClientVideoIntent(p, false), false, `Client video misfire on: ${p}`);
      assert.equal(backendIsImageCreateIntent(p), false, `Backend image create misfire on: ${p}`);
      assert.equal(backendIsImageEditIntent(p, false), false, `Backend image edit misfire on: ${p}`);
      assert.equal(backendIsVideoIntent(p), false, `Backend video misfire on: ${p}`);
    }

    // Even with an attached screenshot/photo, plain questions stay text Q&A
    assert.equal(isClientImageIntent("Solve this math problem in the screenshot", true), false);
    assert.equal(backendIsImageEditIntent("Solve this math problem in the screenshot", true), false);
  });

  it("still gates explicit image generation prompts cleanly", () => {
    const imagePrompts = [
      "generate an image of a snowy mountain at sunrise",
      "create a poster for our school science fair",
      "design a minimalist logo for TechNova",
      "ek sale poster banao",
    ];
    for (const p of imagePrompts) {
      assert.equal(isClientImageIntent(p, false), true, `Client missed explicit image prompt: ${p}`);
      assert.equal(backendIsImageCreateIntent(p), true, `Backend missed explicit image prompt: ${p}`);
    }
  });

  it("answers logged-out text follow-ups without login_required even when history mentions poster/image", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: "STOP",
              content: { parts: [{ text: "Challenge solution: 2 + 2 = 4." }] },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )) as typeof fetch;

    try {
      const req = new Request("https://example.com/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: "Create a harder challenge please",
          history: [
            { role: "user", content: "What makes a good poster image or thumbnail?" },
            { role: "assistant", content: "Good posters and images use contrast." },
          ],
        }),
      });

      const resp = await chatOnRequestPost({
        request: req,
        env: { GEMINI_API_KEY: "test-key", GOOGLE_CLIENT_ID: "test-client.apps.googleusercontent.com" },
      });
      const bodyText = await resp.text();
      assert.ok(!bodyText.includes('"type":"login_required"'), `Unexpected login_required in: ${bodyText}`);
      assert.ok(!bodyText.includes('"type":"image_limit"'), `Unexpected image_limit in: ${bodyText}`);
      assert.ok(bodyText.includes('"type":"done"'), `Expected text completion event in: ${bodyText}`);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("still returns login_required when a logged-out user explicitly asks to generate an image", async () => {
    const req = new Request("https://example.com/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: "generate an image of a snowy mountain",
      }),
    });

    const resp = await chatOnRequestPost({
      request: req,
      env: { GEMINI_API_KEY: "test-key", GOOGLE_CLIENT_ID: "test-client.apps.googleusercontent.com" },
    });
    const bodyText = await resp.text();
    assert.ok(bodyText.includes('"type":"login_required"'), `Expected login_required in: ${bodyText}`);
    assert.ok(bodyText.includes('"action":"image"'), `Expected image login action in: ${bodyText}`);
  });
});

describe("Cloudflare Pages chat image allowance accounting", () => {
  const makeImageRequest = () =>
    new Request("https://example.com/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer test-google-token",
      },
      body: JSON.stringify({ prompt: "create a poster for a coffee shop" }),
    });

  const validGoogleTokenInfo = () => ({
    iss: "https://accounts.google.com",
    aud: "test-client.apps.googleusercontent.com",
    sub: "google-user-123",
    email: "user@example.com",
    email_verified: true,
    exp: Math.floor(Date.now() / 1000) + 3600,
  });

  it("reserves an image allowance and returns the updated balance with the generated image", async () => {
    const originalFetch = globalThis.fetch;
    let providerCalls = 0;
    let reserveCalls = 0;
    let refundCalls = 0;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("https://oauth2.googleapis.com/tokeninfo")) {
        return new Response(JSON.stringify(validGoogleTokenInfo()), { status: 200 });
      }
      if (url.endsWith("/rpc/consume_omni_allowance")) {
        reserveCalls++;
        return new Response(JSON.stringify([{
          allowed: true,
          images_remaining: 29,
          images_limit: 30,
          next_refill_at: "2026-12-27T21:00:00.000Z",
        }]), { status: 200 });
      }
      if (url.endsWith("/rpc/refund_omni_allowance")) {
        refundCalls++;
        return new Response("true", { status: 200 });
      }
      throw new Error("Unexpected global fetch: " + url);
    }) as typeof fetch;

    try {
      const response = await chatOnRequestPost(
        {
          request: makeImageRequest(),
          env: {
            GEMINI_API_KEY: "test-gemini-key",
            GOOGLE_CLIENT_ID: "test-client.apps.googleusercontent.com",
            SUPABASE_URL: "https://supabase.example",
            SUPABASE_SERVICE_ROLE_KEY: "test-service-role",
          },
        },
        {
          fetchFn: (async () => {
            providerCalls++;
            return new Response(JSON.stringify({
              output_image: { mime_type: "image/png", data: "aGVsbG8=" },
            }), { status: 200 });
          }) as typeof fetch,
        }
      );
      const events = (await response.text()).trim().split("\n").map((line) => JSON.parse(line));
      const imageEvent = events.find((event) => event.type === "image");
      const doneEvent = events.find((event) => event.type === "done");
      assert.equal(reserveCalls, 1);
      assert.equal(providerCalls, 1);
      assert.equal(refundCalls, 0);
      assert.ok(imageEvent?.dataUrl?.startsWith("data:image/png;base64,"));
      assert.equal(doneEvent?.allowance?.pool, "images");
      assert.equal(doneEvent?.allowance?.remaining, 29);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("refunds the reserved image allowance when every provider returns no image", async () => {
    const originalFetch = globalThis.fetch;
    let refundCalls = 0;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("https://oauth2.googleapis.com/tokeninfo")) {
        return new Response(JSON.stringify(validGoogleTokenInfo()), { status: 200 });
      }
      if (url.endsWith("/rpc/consume_omni_allowance")) {
        return new Response(JSON.stringify([{
          allowed: true,
          images_remaining: 29,
          images_limit: 30,
          next_refill_at: "2026-12-27T21:00:00.000Z",
        }]), { status: 200 });
      }
      if (url.endsWith("/rpc/refund_omni_allowance")) {
        refundCalls++;
        return new Response("true", { status: 200 });
      }
      throw new Error("Unexpected global fetch: " + url);
    }) as typeof fetch;

    try {
      const response = await chatOnRequestPost(
        {
          request: makeImageRequest(),
          env: {
            GEMINI_API_KEY: "test-gemini-key",
            GOOGLE_CLIENT_ID: "test-client.apps.googleusercontent.com",
            SUPABASE_URL: "https://supabase.example",
            SUPABASE_SERVICE_ROLE_KEY: "test-service-role",
          },
        },
        {
          fetchFn: (async () => new Response(JSON.stringify({
            candidates: [{ content: { parts: [{ text: "I could not render an image." }] } }],
          }), { status: 200 })) as typeof fetch,
        }
      );
      const body = await response.text();
      assert.equal(refundCalls, 1);
      assert.ok(body.includes("Image generation"));
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("does not call the image provider when the authoritative image allowance is exhausted", async () => {
    const originalFetch = globalThis.fetch;
    let providerCalls = 0;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("https://oauth2.googleapis.com/tokeninfo")) {
        return new Response(JSON.stringify(validGoogleTokenInfo()), { status: 200 });
      }
      if (url.endsWith("/rpc/consume_omni_allowance")) {
        return new Response(JSON.stringify([{
          allowed: false,
          images_remaining: 0,
          images_limit: 30,
          next_refill_at: "2026-12-27T21:00:00.000Z",
        }]), { status: 200 });
      }
      throw new Error("Unexpected global fetch: " + url);
    }) as typeof fetch;

    try {
      const response = await chatOnRequestPost(
        {
          request: makeImageRequest(),
          env: {
            GEMINI_API_KEY: "test-gemini-key",
            GOOGLE_CLIENT_ID: "test-client.apps.googleusercontent.com",
            SUPABASE_URL: "https://supabase.example",
            SUPABASE_SERVICE_ROLE_KEY: "test-service-role",
          },
        },
        {
          fetchFn: (async () => {
            providerCalls++;
            return new Response("{}", { status: 500 });
          }) as typeof fetch,
        }
      );
      const body = await response.text();
      assert.equal(providerCalls, 0);
      assert.ok(body.includes('"type":"quota_exceeded"'));
      assert.ok(body.includes('"remaining":0'));
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe("Timer pill scoping & independent chat allowance", () => {
  it("never surfaces stale or exhausted image/video timers in plain text chat or while streaming", () => {
    const now = 1_700_000_000_000;
    const staleImageLimit = {
      limitedUntil: now + MAX_IMAGE_COOLDOWN_MS,
      isEstimated: true,
      setAt: now,
    };

    // Stale image limit + exhausted images pill MUST stay hidden on main chat surface when not triggered by an explicit failed media send
    assert.equal(
      getVisibleLimitPill({
        surface: "chat",
        activeLimitPill: { pool: "images", limitedUntil: now + MAX_IMAGE_COOLDOWN_MS },
        imageLimit: staleImageLimit,
        chatRemaining: 200,
        explicitMediaLimitJustHit: false,
        isStreamingText: false,
        now,
      }),
      null
    );

    // Even if an explicit media limit was previously flagged, streaming a text reply hides any timer overlay
    assert.equal(
      getVisibleLimitPill({
        surface: "chat",
        activeLimitPill: { pool: "images", limitedUntil: now + MAX_IMAGE_COOLDOWN_MS },
        imageLimit: staleImageLimit,
        chatRemaining: 200,
        explicitMediaLimitJustHit: true,
        isStreamingText: true,
        now,
      }),
      null
    );

    // Relevant media context (Images view & Video view) DOES display the active media timer
    const imagesViewPill = getVisibleLimitPill({
      surface: "images",
      activeLimitPill: null,
      imageLimit: staleImageLimit,
      chatRemaining: 200,
      now,
    });
    assert.ok(imagesViewPill);
    assert.equal(imagesViewPill.pool, "images");

    const videoViewPill = getVisibleLimitPill({
      surface: "video",
      activeLimitPill: { pool: "video", limitedUntil: now + MAX_IMAGE_COOLDOWN_MS },
      imageLimit: null,
      chatRemaining: 200,
      now,
    });
    assert.ok(videoViewPill);
    assert.equal(videoViewPill.pool, "video");
  });

  it("allows text chat pool consumption normally even when image and video allowances are exhausted", () => {
    const start = 1_700_000_000_000;
    let state = createInitialAllowances(start, "local-store");
    state = consumeAllowance(state, "images", 30, start).state;
    state = consumeAllowance(state, "video", 4, start).state;
    assert.equal(state.imagesRemaining, 0);
    assert.equal(state.videoRemaining, 0);
    assert.equal(state.chatRemaining, 200);

    const chatRes = consumeAllowance(state, "chat", 1, start + 1000);
    assert.equal(chatRes.ok, true);
    assert.equal(chatRes.state.chatRemaining, 199);
    assert.equal(chatRes.limitedUntil, null);
  });
});


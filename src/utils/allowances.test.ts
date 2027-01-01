import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  UNLIMITED_ALLOWANCE_VALUE,
  ALLOWANCE_LIMITS,
  ALLOWANCE_SCHEMA_VERSION,
  createInitialAllowances,
  applyRefillIfDue,
  consumeAllowance,
  refundAllowance,
  repairAndNormalizeAllowances,
  getActiveLimitPillForPool,
  formatAllowanceSummary,
} from "./allowances.ts";
import {
  buildImageLimitReply,
  formatCountdown,
  getVisibleLimitPill,
  inferImageAspectRatio,
  isClientImageIntent,
  isClientVideoIntent,
  isVideoGenerationIntent,
  isMediaNegationOrExplainOnly,
  loadImageLimit,
} from "./imageLimit.ts";
import {
  isImageCreateIntent as backendIsImageCreateIntent,
  isImageEditIntent as backendIsImageEditIntent,
  isVideoIntent as backendIsVideoIntent,
  onRequestPost as chatOnRequestPost,
} from "../../functions/api/chat.ts";
import { onRequestPost as videoReservePost } from "../../functions/api/video/reserve.ts";
import { onRequestPost as videoRefundPost } from "../../functions/api/video/refund.ts";
import { reserveOmniAllowance } from "../../functions/api/_shared/allowances.ts";
import { shouldRenderAuthModal } from "./authSession.ts";
import { buildSystemInstruction } from "./systemPrompt.ts";

describe("Unlimited usage (no app-level limits, caps, or timers)", () => {
  it("always returns unlimited allowance state with no countdown pills", () => {
    const start = 1_700_000_000_000;
    const initial = createInitialAllowances(start, "supabase");
    assert.equal(initial.imagesRemaining, UNLIMITED_ALLOWANCE_VALUE);
    assert.equal(initial.imagesLimit, ALLOWANCE_LIMITS.images);
    assert.equal(initial.videoRemaining, UNLIMITED_ALLOWANCE_VALUE);
    assert.equal(initial.chatRemaining, UNLIMITED_ALLOWANCE_VALUE);
    assert.equal(initial.version, ALLOWANCE_SCHEMA_VERSION);
    assert.equal(getActiveLimitPillForPool(initial, "images", start), null);
    assert.equal(getActiveLimitPillForPool(initial, "video", start), null);
    assert.equal(getActiveLimitPillForPool(initial, "chat", start), null);
    assert.equal(formatAllowanceSummary(initial), "Unlimited");
    assert.equal(loadImageLimit("user@example.com"), null);
    assert.equal(formatCountdown(999_999).hhmmss, "00:00:00");
  });

  it("never exhausts any pool regardless of how many requests are consumed", () => {
    const start = 1_700_000_000_000;
    let state = createInitialAllowances(start, "supabase");
    for (let i = 0; i < 50; i++) {
      for (const pool of ["images", "video", "chat"] as const) {
        const res = consumeAllowance(state, pool, 100, start + i * 1000);
        assert.equal(res.ok, true);
        assert.equal(res.limitedUntil, null);
        assert.equal(res.remaining, UNLIMITED_ALLOWANCE_VALUE);
        state = res.state;
      }
    }
    const refunded = refundAllowance(state, "images", 1, start);
    assert.equal(refunded.imagesRemaining, UNLIMITED_ALLOWANCE_VALUE);
    const repaired = repairAndNormalizeAllowances({ imagesRemaining: 0, imagesUsed: 30 }, start, "supabase");
    assert.equal(repaired.state.imagesRemaining, UNLIMITED_ALLOWANCE_VALUE);
    const refilled = applyRefillIfDue({ ...state, imagesRemaining: 0 }, start);
    assert.equal(refilled.state.imagesRemaining, UNLIMITED_ALLOWANCE_VALUE);
  });

  it("always returns friendly visual messages without limit-full, countdown, or refusal wording", () => {
    const start = 1_700_000_000_000;
    for (const samplePrompt of ["make a poster, heading Coffee Day, items coffee cake, theme brown, location Karachi, contact 0300-1234567", "poster banao", "پوسٹر بناؤ"]) {
      const msg = buildImageLimitReply(
        { limitedUntil: start + 3600_000, isEstimated: true, setAt: start },
        samplePrompt
      );
      assert.ok(!/limit full|24\s*hours?|10\s*hours?|15\s*hours?|exhausted|quota|couldn't finish|cannot create|cannot generate/i.test(msg), `Found disallowed wording: ${msg}`);
      assert.ok(/regenerate|variation|ورژن/i.test(msg), `Expected friendly regenerate/variation text: ${msg}`);
    }
  });

  it("never shows a limit timer pill on any surface", () => {
    const now = 1_700_000_000_000;
    const staleImageLimit = {
      limitedUntil: now + 3_600_000,
      isEstimated: true,
      setAt: now,
    };
    for (const surface of ["chat", "images", "video"] as const) {
      assert.equal(
        getVisibleLimitPill({
          surface,
          activeLimitPill: { pool: surface === "video" ? "video" : "images", limitedUntil: now + 3_600_000 },
          imageLimit: staleImageLimit,
          chatRemaining: 0,
          explicitMediaLimitJustHit: true,
          isStreamingText: false,
          now,
        }),
        null
      );
    }
  });

  it("server reserveOmniAllowance always succeeds without calling Supabase RPC", async () => {
    let called = false;
    const res = await reserveOmniAllowance(
      { SUPABASE_URL: "https://supabase.example", SUPABASE_SERVICE_ROLE_KEY: "test" },
      "user-123",
      "images",
      "test",
      (async () => {
        called = true;
        throw new Error("Should not hit RPC");
      }) as typeof fetch
    );
    assert.equal(called, false);
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.reservation.remaining, UNLIMITED_ALLOWANCE_VALUE);
      assert.equal(res.reservation.nextRefillAt, null);
    }
  });

  it("video reserve and refund endpoints always succeed for signed-in users", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          iss: "https://accounts.google.com",
          aud: "test-client.apps.googleusercontent.com",
          sub: "google-user-123",
          email: "user@example.com",
          email_verified: true,
          exp: Math.floor(Date.now() / 1000) + 3600,
        }),
        { status: 200 }
      )) as typeof fetch;

    try {
      const env = { GEMINI_API_KEY: "k", GOOGLE_CLIENT_ID: "test-client.apps.googleusercontent.com" };
      const reserveResp = await videoReservePost({
        request: new Request("https://example.com/api/video/reserve", {
          method: "POST",
          headers: { Authorization: "Bearer valid" },
        }),
        env,
      });
      assert.equal(reserveResp.status, 200);
      const reserveData = (await reserveResp.json()) as { reservationKey?: string };
      assert.ok(reserveData.reservationKey?.startsWith("omni:video:"));

      const refundResp = await videoRefundPost({
        request: new Request("https://example.com/api/video/refund", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer valid" },
          body: JSON.stringify({ reservationKey: reserveData.reservationKey }),
        }),
        env,
      });
      assert.equal(refundResp.status, 200);
      const refundData = (await refundResp.json()) as { refunded?: boolean };
      assert.equal(refundData.refunded, true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe("Immediate image, poster, logo, icon & photo-edit intent (EN / Roman Urdu / Urdu)", () => {
  it("routes direct video-generation requests separately from editing and explanation", () => {
    assert.equal(isVideoGenerationIntent("Create a video of a rocket launching over the ocean"), true);
    assert.equal(isVideoGenerationIntent("video bna kar do"), true);
    assert.equal(isVideoGenerationIntent("ویڈیو بنا دو"), true);
    assert.equal(isVideoGenerationIntent("Edit this video and blur the background"), false);
    assert.equal(isVideoGenerationIntent("Explain in order how to make a video"), false);
  });

  it("keeps explicit negation / explain-only prompts as text", () => {
    const p1 = "Explain in order how to make a poster, do not make an image";
    assert.equal(isMediaNegationOrExplainOnly(p1), true);
    assert.equal(isClientImageIntent(p1), false);
    assert.equal(isClientVideoIntent(p1), false);

    const p2 = "Tartib se samjhao poster kaise banate hain, image nahi banao";
    assert.equal(isMediaNegationOrExplainOnly(p2), true);
    assert.equal(isClientImageIntent(p2), false);

    const p3 = "Sirf samjhao video edit kaise karein, video mat banao";
    assert.equal(isMediaNegationOrExplainOnly(p3), true);
    assert.equal(isClientVideoIntent(p3), false);
  });

  it("catches specific image, poster, wallpaper, logo, icon, sketch, sticker requests in EN, Roman Urdu, and Urdu", () => {
    const prompts = [
      "ek sale poster banao, heading Big Sale, items shoes bags watches, theme red gold, location Karachi, contact WhatsApp 0300-1234567",
      "poster bna do school function ke liye, heading Annual Day, items stage students, theme festive, location Lahore, contact 0300-1234567",
      "mje thumbnail chahiye biology ki video ke liye",
      "logo for a coffee shop called Moon",
      "Make a poster of a blue robot drinking tea",
      "phone wallpaper banao",
      "create a minimalist app icon",
      "draw a cute cat sticker",
      "make a pencil sketch of mountains",
      "I want a poster for my shop, heading Moon Store, items shoes bags, theme blue, location Karachi, contact 0300-1234567",
      "Please create a banner for my website",
      "سکول فنکشن کا پوسٹر بنا دیں، heading Moon School, items books trophies, theme blue, location Karachi, contact 03001234567",
      "مجھے ایک کافی شاپ کا پوسٹر چاہیے، heading Moon Cafe, items coffee cake, theme brown, location Karachi, contact 0300-1234567",
      "میرے لیے پہاڑ کی تصویر بنا کر دیں",
      "کافی شاپ کا لوگو بنا دو",
    ];
    for (const prompt of prompts) {
      assert.equal(isClientImageIntent(prompt), true, `Client missed image request: ${prompt}`);
      assert.equal(backendIsImageCreateIntent(prompt), true, `Backend missed image request: ${prompt}`);
    }
  });

  it("catches uploaded-image editing requests in EN, Roman Urdu, and Urdu", () => {
    const edits = [
      "make it brighter",
      "add sunglasses",
      "turn into cartoon",
      "convert to anime style",
      "blur the background",
      "is mein topi laga do",
      "thoda roshan kar do",
      "rang badal do",
      "چشمہ لگا دو",
      "پس منظر بلر کر دو",
    ];
    for (const prompt of edits) {
      assert.equal(isClientImageIntent(prompt, true), true, `Client missed image edit: ${prompt}`);
      assert.equal(backendIsImageEditIntent(prompt, true), true, `Backend missed image edit: ${prompt}`);
    }
  });

  it("infers sensible aspect ratios from prompt keywords", () => {
    assert.equal(inferImageAspectRatio("create a YouTube banner"), "16:9");
    assert.equal(inferImageAspectRatio("phone wallpaper banao"), "9:16");
    assert.equal(inferImageAspectRatio("poster banao"), "3:4");
    assert.equal(inferImageAspectRatio("minimalist logo for Cafe"), "1:1");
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

    assert.equal(isClientImageIntent("Solve this math problem in the screenshot", true), false);
    assert.equal(backendIsImageEditIntent("Solve this math problem in the screenshot", true), false);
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
      assert.ok(!bodyText.includes('"type":"login_required"'));
      assert.ok(!bodyText.includes('"type":"image_limit"'));
      assert.ok(!bodyText.includes('"type":"quota_exceeded"'));
      assert.ok(bodyText.includes('"type":"done"'));
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("returns login_required only for first-ever logged-out image creation", async () => {
    const req = new Request("https://example.com/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: "generate an image of a snowy mountain" }),
    });
    const resp = await chatOnRequestPost({
      request: req,
      env: { GEMINI_API_KEY: "test-key", GOOGLE_CLIENT_ID: "test-client.apps.googleusercontent.com" },
    });
    const bodyText = await resp.text();
    assert.ok(bodyText.includes('"type":"login_required"'));
    assert.ok(bodyText.includes('"action":"image"'));
  });
});

describe("Cloudflare Pages chat generates images immediately with no options menu or allowance rejection", () => {
  const validGoogleTokenInfo = () => ({
    iss: "https://accounts.google.com",
    aud: "test-client.apps.googleusercontent.com",
    sub: "google-user-123",
    email: "user@example.com",
    email_verified: true,
    exp: Math.floor(Date.now() / 1000) + 3600,
  });

  it("generates immediately on both short prompts like 'hi mujha aik poster bnana ha' and specific prompts with zero clarification dead-ends", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("https://oauth2.googleapis.com/tokeninfo")) {
        return new Response(JSON.stringify(validGoogleTokenInfo()), { status: 200 });
      }
      throw new Error("Should not call allowance RPC: " + url);
    }) as typeof fetch;

    try {
      for (const directPrompt of [
        "hi mujha aik poster bnana ha, heading Pizza Press, items pizza burger fries, theme red black, location Clifton Karachi, contact WhatsApp 0300-1234567",
        "poster bana do, heading Sale, items shoes bags, theme blue, location Lahore, contact 0300-1234567",
        "logo bana do",
        "banner chahiye",
        "tasveer banao",
        "make a poster, heading Coffee Day, items coffee cake, theme brown, location Karachi, contact 0300-1234567",
        "تصویر بناؤ",
        "Make a poster of a blue robot drinking tea",
        "poster bna do school function ke liye, heading Annual Day, items stage students, theme festive, location Lahore, contact 0300-1234567",
        "mje thumbnail chahiye biology ki video ke liye",
        "برفیلے پہاڑ کی تصویر بناؤ",
      ]) {
        let providerCalls = 0;
        const response = await chatOnRequestPost(
          {
            request: new Request("https://example.com/api/chat", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: "Bearer test-google-token",
              },
              body: JSON.stringify({ prompt: directPrompt }),
            }),
            env: {
              GEMINI_API_KEY: "test-gemini-key",
              GOOGLE_CLIENT_ID: "test-client.apps.googleusercontent.com",
            },
          },
          {
            fetchFn: (async () => {
              providerCalls++;
              return new Response(
                JSON.stringify({ output_image: { mime_type: "image/png", data: "aGVsbG8=" } }),
                { status: 200 }
              );
            }) as typeof fetch,
          }
        );
        const body = await response.text();
        assert.equal(providerCalls, 1, `Expected immediate generation for: ${directPrompt}`);
        assert.ok(body.includes('"type":"image"'), `Missing image event for: ${directPrompt}`);
        assert.ok(!body.includes('"retryImagePrompt"'), `Must NOT show retry error for: ${directPrompt}`);
        assert.ok(!body.includes('"type":"quota_exceeded"'));
        assert.ok(!body.includes('"type":"image_limit"'));
      }
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("delivers an in-app deterministic SVG design (never refusal/retry error or Unsplash) when all remote providers return 429", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("https://oauth2.googleapis.com/tokeninfo")) {
        return new Response(JSON.stringify(validGoogleTokenInfo()), { status: 200 });
      }
      throw new Error("Should not call allowance RPC: " + url);
    }) as typeof fetch;

    try {
      const response = await chatOnRequestPost(
        {
          request: new Request("https://example.com/api/chat", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: "Bearer test-google-token",
            },
            body: JSON.stringify({ prompt: "create a poster for a coffee shop, heading Moon Cafe, items coffee cake sandwich, theme brown gold, location Clifton Karachi, contact WhatsApp 0300-1234567" }),
          }),
          env: {
            GEMINI_API_KEY: "test-gemini-key",
            GOOGLE_CLIENT_ID: "test-client.apps.googleusercontent.com",
          },
        },
        {
          sleepFn: async () => {},
          fetchFn: (async () =>
            new Response(JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED" } }), { status: 429 })) as typeof fetch,
        }
      );
      const body = await response.text();
      assert.ok(!body.includes('"type":"image_limit"'));
      assert.ok(!body.includes('"type":"quota_exceeded"'));
      assert.ok(!/RESOURCE_EXHAUSTED|limit full|10-hour|15h|cannot create|cannot generate|Canva|CapCut/i.test(body));
      assert.ok(!/unsplash\.com/i.test(body));
      assert.ok(body.includes('"type":"image"'));
      assert.ok(body.includes('"provider":"poster-template"'));
      assert.ok(body.includes('"canRegenerateWithAi":true'));
      assert.ok(body.includes("image/svg+xml"));
      assert.ok(!body.includes('"retryImagePrompt"'));
      assert.ok(body.includes('"type":"done"'));
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe("Auth persistence & short answer prompt contract", () => {
  it("never renders auth modal once signed in", () => {
    assert.equal(shouldRenderAuthModal({ authReady: true, authOpen: true, isSignedIn: true }), false);
    assert.equal(shouldRenderAuthModal({ authReady: false, authOpen: true, isSignedIn: false }), false);
    assert.equal(shouldRenderAuthModal({ authReady: true, authOpen: true, isSignedIn: false }), true);
  });

  it("keeps short direct answer rules in shared system prompt", () => {
    const sys = buildSystemInstruction("", "", "What is photosynthesis?", {
      languagePreference: "auto",
    });
    assert.match(sys, /short|1-3 short sentences|80-120 words/i);
  });
});

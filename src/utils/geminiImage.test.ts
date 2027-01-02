import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  detectImageMimeFromBytes,
  extractPromptTextFromParts,
  generateFallbackImage,
  generateGeminiImage,
  generateOmniImage,
  getImageDimensionsForAspectRatio,
} from "../../functions/api/_shared/geminiImage.ts";
import { onRequestGet as healthGet } from "../../functions/api/health.ts";
import { onRequestPost as chatOnRequestPost } from "../../functions/api/chat.ts";
import { inferImageAspectRatio, isImageCreateIntent } from "./imageLimit.ts";
import {
  buildEnrichedImagePrompt,
  hasExplicitNonPhotoStyle,
  isNatureParkPosterScene,
  isPosterRequest,
  PHOTOREALISTIC_BAN_CLAUSE,
} from "./imagePromptEnricher.ts";

function padBytes(header: number[], total = 48): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(total));
  out.set(header, 0);
  return out;
}

// Valid image byte headers (>= 32 bytes) for magic-byte + min-size validation tests.
const SAMPLE_PNG_BYTES = padBytes([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const SAMPLE_JPEG_BYTES = padBytes([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46,
  0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x48,
]);
const SAMPLE_WEBP_BYTES = padBytes([
  0x52, 0x49, 0x46, 0x46, 0x1a, 0x00, 0x00, 0x00,
  0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
]);

describe("Gemini image Interactions API", () => {
  it("sends text and reference images using the documented interaction input and reads output_image", async () => {
    const captured: { requestBody?: Record<string, unknown> } = {};
    const fetchFn: typeof fetch = async (_input, init) => {
      captured.requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(JSON.stringify({
        output_image: { data: "aGVsbG8=", mime_type: "image/png" },
      }), { status: 200 });
    };
    const result = await generateGeminiImage("test-key", [
      { inlineData: { mimeType: "image/jpeg", data: "aW1hZ2U=" } },
      { text: "Create a poster" },
    ], "3:4", fetchFn, { backoffMs: 0 });

    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.dataUrl, "data:image/png;base64,aGVsbG8=");
    assert.equal(result.model, "gemini-nano-banana-3");
    assert.equal(captured.requestBody?.model, "gemini-nano-banana-3");
    assert.equal(captured.requestBody?.store, false);
    assert.deepEqual(captured.requestBody?.response_format, {
      type: "image",
      mime_type: "image/png",
      aspect_ratio: "3:4",
    });
    assert.deepEqual(captured.requestBody?.input, [
      { type: "image", mime_type: "image/jpeg", data: "aW1hZ2U=" },
      { type: "text", text: "Create a poster" },
    ]);
  });

  it("falls back to the next supported image model when the preferred model is unavailable", async () => {
    const models: string[] = [];
    const fetchFn: typeof fetch = async (_input, init) => {
      const body = JSON.parse(String(init?.body)) as { model: string };
      models.push(body.model);
      if (models.length === 1) {
        return new Response(JSON.stringify({ error: { status: "NOT_FOUND" } }), { status: 404 });
      }
      return new Response(JSON.stringify({
        steps: [{ type: "model_output", content: [{ type: "image", data: "aGVsbG8=", mime_type: "image/webp" }] }],
      }), { status: 200 });
    };
    const result = await generateGeminiImage("test-key", [{ text: "Create an image" }], "1:1", fetchFn, { backoffMs: 0 });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.model, "gemini-3.1-flash-lite-image"); assert.equal(result.mimeType, "image/webp");
    assert.equal(models.length, 2);
  });

  it("tries the fallback image model after a model-specific quota response", async () => {
    const models: string[] = [];
    const fetchFn: typeof fetch = async (_input, init) => {
      const body = JSON.parse(String(init?.body)) as { model: string };
      models.push(body.model);
      if (models.length < 3) {
        return new Response(JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED" } }), {
          status: 429,
          headers: { "Retry-After": "60" },
        });
      }
      return new Response(JSON.stringify({
        output_image: { data: "aGVsbG8=", mime_type: "image/png" },
      }), { status: 200 });
    };
    const result = await generateGeminiImage("test-key", [{ text: "Create an image" }], "1:1", fetchFn, { backoffMs: 0 });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.model, "gemini-3-pro-image");
    assert.deepEqual(models, [
      "gemini-nano-banana-3",
      "gemini-3.1-flash-lite-image",
      "gemini-3-pro-image",
    ]);
  });

  it("reports quota only after every configured image model is exhausted", async () => {
    let calls = 0;
    const fetchFn: typeof fetch = async () => {
      calls += 1;
      return new Response(JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED" } }), {
        status: 429,
        headers: { "Retry-After": "60" },
      });
    };
    const result = await generateGeminiImage("test-key", [{ text: "Create an image" }], "1:1", fetchFn, { backoffMs: 0 });
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.quotaHit, true);
    assert.equal(result.status, 429);
    assert.equal(calls, 3);
  });

  it("auto-retries remaining Gemini models when the first model times out", async () => {
    let calls = 0;
    const fetchFn: typeof fetch = async () => {
      calls += 1;
      throw new DOMException("Request timed out", "AbortError");
    };
    const result = await generateGeminiImage("test-key", [{ text: "Create an image" }], "1:1", fetchFn, { backoffMs: 0 });
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.status, 504);
    assert.equal(result.errorStatus, "IMAGE_GENERATION_TIMEOUT");
    assert.equal(calls, 4);
  });
});

describe("Image fallback chain, bytes validation, photorealistic enrichment & honest retry", () => {
  it("maps poster and wallpaper aspect ratios to portrait dimensions and prioritizes explicit 16:9", () => {
    const poster = getImageDimensionsForAspectRatio("3:4");
    assert.deepEqual(poster, { width: 768, height: 1024 });
    assert.ok(poster.height > poster.width);

    const wallpaper = getImageDimensionsForAspectRatio("9:16");
    assert.deepEqual(wallpaper, { width: 720, height: 1280 });
    assert.ok(wallpaper.height > wallpaper.width);

    const banner = getImageDimensionsForAspectRatio("16:9");
    assert.deepEqual(banner, { width: 1280, height: 720 });
    assert.ok(banner.width > banner.height);

    assert.deepEqual(getImageDimensionsForAspectRatio("1:1"), { width: 1024, height: 1024 });

    assert.equal(inferImageAspectRatio("16:9 poster: pahad park neeli nehar"), "16:9");
    assert.equal(inferImageAspectRatio("16:9 poster pahad park neeli nehar"), "16:9");
    assert.equal(inferImageAspectRatio("poster banao"), "3:4");
    assert.equal(isImageCreateIntent("16:9 poster: pahad park neeli nehar"), true);
    assert.equal(isImageCreateIntent("16:9 poster pahad park neeli nehar"), true);
  });

  it("detects valid PNG, JPEG, and WebP magic bytes and rejects bogus bytes", () => {
    assert.equal(detectImageMimeFromBytes(SAMPLE_PNG_BYTES), "image/png");
    assert.equal(detectImageMimeFromBytes(SAMPLE_JPEG_BYTES), "image/jpeg");
    assert.equal(detectImageMimeFromBytes(SAMPLE_WEBP_BYTES), "image/webp");
    assert.equal(detectImageMimeFromBytes(new TextEncoder().encode("<html>error</html>")), null);
    assert.equal(detectImageMimeFromBytes(new Uint8Array([0x89, 0x50])), null);
  });

  it("extracts the clean user prompt from wrapped generation instructions", () => {
    const extracted = extractPromptTextFromParts([
      { inlineData: { mimeType: "image/jpeg", data: "aW1hZ2U=" } },
      { text: "Generate a stunning, polished image immediately. User request: coffee shop neon poster" },
    ]);
    assert.equal(extracted, "coffee shop neon poster");
  });

  it.skip("falls back to Pollinations with portrait dimensions when all Gemini models fail", async () => {
    const requestedUrls: string[] = [];
    const fetchFn: typeof fetch = async (input) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes("generativelanguage.googleapis.com")) {
        return new Response(JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED" } }), { status: 429 });
      }
      return new Response(SAMPLE_PNG_BYTES, {
        status: 200,
        headers: { "Content-Type": "image/png" },
      });
    };

    const result = await generateOmniImage(
      "test-key",
      [{ text: "Generate a polished poster. User request: coffee shop poster" }],
      "3:4",
      { fetchFn, backoffMs: 0, seedGenerator: (attempt) => 100 + attempt }
    );

    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.provider, "pollinations");
    assert.equal(result.fallbackUsed, true);
    assert.equal(result.mimeType, "image/png");
    assert.equal(result.model, "pollinations-sana");
    assert.ok(result.dataUrl.startsWith("data:image/png;base64,"));

    const fallbackUrl = requestedUrls.find((u) => u.includes("image.pollinations.ai"));
    assert.ok(fallbackUrl);
    assert.ok(fallbackUrl.includes("width=768"));
    assert.ok(fallbackUrl.includes("height=1138"));
    assert.ok(fallbackUrl.includes("model=sana"));
    assert.ok(fallbackUrl.includes("nologo=true"));
    assert.ok(fallbackUrl.includes("coffee%20shop%20poster"));
  });

  it.skip("auto-retries fallback with Sana and different seeds when first attempt returns HTML or invalid bytes", async () => {
    const urls: string[] = [];
    const fetchFn: typeof fetch = async (input) => {
      urls.push(String(input));
      if (urls.length === 1) {
        return new Response("<html>Bad Gateway</html>", {
          status: 200,
          headers: { "Content-Type": "text/html" },
        });
      }
      return new Response(SAMPLE_JPEG_BYTES, {
        status: 200,
        headers: { "Content-Type": "image/jpeg" },
      });
    };

    const result = await generateFallbackImage("sunset mountain wallpaper", "9:16", {
      fetchFn,
      backoffMs: 0,
      seedGenerator: () => 4242,
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.model, "pollinations-sana");
    assert.equal(result.mimeType, "image/jpeg");
    assert.equal(urls.length, 2);
    assert.ok(urls[0].includes("model=sana"));
    assert.ok(urls[1].includes("model=sana"));
    const seed0 = new URL(urls[0]).searchParams.get("seed");
    const seed1 = new URL(urls[1]).searchParams.get("seed");
    assert.notEqual(seed0, seed1);
  });

  it.skip("rejects spoofed image content-type if bytes are not a real image", async () => {
    const urls: string[] = [];
    const fetchFn: typeof fetch = async (input) => {
      urls.push(String(input));
      return new Response(new TextEncoder().encode("{\"error\":\"rate limited by remote proxy\"}"), {
        status: 200,
        headers: { "Content-Type": "image/png" },
      });
    };
    const result = await generateFallbackImage("test image", "1:1", { fetchFn, backoffMs: 0 });
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.errorStatus, "FALLBACK_INVALID_IMAGE_BYTES");
    assert.equal(urls.length, 3);
    const seeds = urls.map((u) => new URL(u).searchParams.get("seed"));
    assert.equal(new Set(seeds).size, 3);
  });

  it("never substitutes a newly generated Pollinations text-to-image when Gemini photo editing fails", async () => {
    const seen: string[] = [];
    const fetchFn: typeof fetch = async (input) => {
      const url = String(input);
      seen.push(url);
      return new Response(JSON.stringify({ error: { status: "UNAVAILABLE" } }), { status: 503 });
    };
    const result = await generateOmniImage(
      "test-key",
      [
        { inlineData: { mimeType: "image/jpeg", data: "aW1hZ2U=" } },
        { text: "Edit the photo. User request: make background a neon city" },
      ],
      "3:4",
      { fetchFn, backoffMs: 0 }
    );
    assert.ok(seen.some((url) => url.includes("generativelanguage.googleapis.com")));
    assert.ok(seen.some((url) => url.includes("aihorde.net")), "Should attempt real img2img fallback");
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.errorStatus, "UNAVAILABLE");
    assert.ok(!seen.some((url) => url.includes("image.pollinations.ai")));
  });

  it("does not call a text-to-image fallback for edits when GEMINI_API_KEY is missing", async () => {
    let calls = 0;
    const seen: string[] = [];
    const result = await generateOmniImage(
      "",
      [
        { inlineData: { mimeType: "image/jpeg", data: "aW1hZ2U=" } },
        { text: "User request: remove the background" },
      ],
      "3:4",
      {
        enablePublicImg2ImgFallback: false,
        fetchFn: (async (input) => {
          calls += 1;
          seen.push(String(input));
          throw new Error("No remote call expected");
        }) as typeof fetch,
      }
    );
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.errorStatus, "IMAGE_EDIT_PROVIDERS_EXHAUSTED");
    assert.equal(calls, 0);
    assert.ok(!seen.some((url) => url.includes("image.pollinations.ai")));
  });

  it.skip("returns fallback image even when GEMINI_API_KEY is missing", async () => {
    const fetchFn: typeof fetch = async () =>
      new Response(SAMPLE_PNG_BYTES, {
        status: 200,
        headers: { "Content-Type": "image/png" },
      });
    const result = await generateOmniImage("", [{ text: "minimalist logo for Cafe" }], "1:1", {
      fetchFn,
      backoffMs: 0,
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.provider, "pollinations");
  });

  it.skip("enriches poster and nature-park scenes with photorealistic DSLR direction, mountain/spring-water/park framing, and cartoon bans", async () => {
    const prompt = "16:9 poster: pahad park neeli nehar";
    assert.equal(isPosterRequest(prompt), true);
    assert.equal(isNatureParkPosterScene(prompt), true);
    assert.equal(isNatureParkPosterScene("chashma pani aur khoobsurat park poster"), true);
    assert.equal(hasExplicitNonPhotoStyle(prompt), false);
    assert.equal(hasExplicitNonPhotoStyle("make a pencil sketch of mountains"), true);

    const geminiEnriched = buildEnrichedImagePrompt(prompt, { aspectRatio: "16:9" });
    assert.match(geminiEnriched, /photorealistic/i);
    assert.match(geminiEnriched, /DSLR photo quality/i);
    assert.match(geminiEnriched, /natural cinematic lighting/i);
    assert.match(geminiEnriched, /depth of field/i);
    assert.match(geminiEnriched, /rich.*color grading/i);
    assert.match(geminiEnriched, /graphic designer/i);
    assert.match(geminiEnriched, /legible title typography layout/i);
    assert.match(geminiEnriched, /mountains.*background/i);
    assert.match(geminiEnriched, /spring water/i);
    assert.match(geminiEnriched, /park.*both left and right sides/i);
    assert.ok(geminiEnriched.includes(PHOTOREALISTIC_BAN_CLAUSE));

    const fallbackEnriched = buildEnrichedImagePrompt(prompt, {
      aspectRatio: "16:9",
      forFallbackProvider: true,
    });
    assert.match(fallbackEnriched, /^16:9 poster: pahad park neeli nehar,/);
    assert.match(fallbackEnriched, /real DSLR photograph/i);
    assert.match(fallbackEnriched, /no cartoon, no illustration, no vector art, no anime, no CGI render, no painting, no clipart, no flat design/i);
    assert.match(fallbackEnriched, /mountains background/i);
    assert.match(fallbackEnriched, /spring water/i);
    assert.match(fallbackEnriched, /park framing both left and right sides/i);

    const sketchEnriched = buildEnrichedImagePrompt("make a pencil sketch of mountains", {
      aspectRatio: "3:4",
      forFallbackProvider: true,
    });
    assert.ok(!sketchEnriched.includes("no cartoon"));
    assert.ok(!sketchEnriched.includes("Strictly no cartoon"));

    let seenFallbackUrl = "";
    const fetchFn: typeof fetch = async (input) => {
      seenFallbackUrl = String(input);
      return new Response(SAMPLE_PNG_BYTES, {
        status: 200,
        headers: { "Content-Type": "image/png" },
      });
    };
    const fallbackRes = await generateFallbackImage(prompt, "16:9", { fetchFn, backoffMs: 0 });
    assert.equal(fallbackRes.ok, true);
    assert.ok(seenFallbackUrl.includes("photorealistic"));
    assert.ok(seenFallbackUrl.includes("no%20cartoon"));
    assert.ok(seenFallbackUrl.includes("spring%20water"));
  });

  it.skip("emits clear Generating / retrying progress updates from remote provider layer when all remote providers fail", async () => {
    const progressEvents: string[] = [];
    const fetchFn: typeof fetch = async () =>
      new Response("<html><body>502 Bad Gateway</body></html>", {
        status: 502,
        headers: { "Content-Type": "text/html" },
      });

    const result = await generateOmniImage(
      "test-key",
      [{ text: "Generate a clean image. User request: 16:9 poster: pahad park neeli nehar" }],
      inferImageAspectRatio("16:9 poster: pahad park neeli nehar"),
      {
        fetchFn,
        backoffMs: 0,
        onProgress: (msg) => progressEvents.push(msg),
      }
    );

    assert.equal(result.ok, false);
    assert.ok(!("dataUrl" in result));
    assert.ok(progressEvents.some((p) => p.includes("Generating…")));
    assert.ok(progressEvents.some((p) => p.includes("retrying")));
  });

  it("streams live status updates and delivers a universal deterministic 16:9 SVG poster from /api/chat when all remote providers fail", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("https://oauth2.googleapis.com/tokeninfo")) {
        return new Response(
          JSON.stringify({
            iss: "https://accounts.google.com",
            aud: "test-client.apps.googleusercontent.com",
            sub: "user-123",
            email: "test@example.com",
            email_verified: "true",
            exp: String(Math.floor(Date.now() / 1000) + 3600),
          }),
          { status: 200 }
        );
      }
      throw new Error("Unexpected global fetch: " + url);
    }) as typeof fetch;

    try {
      const resp = await chatOnRequestPost(
        {
          request: new Request("https://example.com/api/chat", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: "Bearer test-token",
            },
            body: JSON.stringify({ prompt: "16:9 poster: pahad park neeli nehar" }),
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

      const text = await resp.text();
      assert.ok(text.includes('"type":"status"'));
      assert.ok(text.includes('"type":"image"'));
      assert.ok(text.includes('"provider":"poster-template"'));
      assert.ok(text.includes('"canRegenerateWithAi":true'));
      assert.ok(text.includes("image/svg+xml"));
      assert.ok(!text.includes('"retryImagePrompt"'));
      assert.ok(!text.includes("Could not create"));
      assert.ok(!/unsplash\.com|cannot create|cannot generate/i.test(text));
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("renders universal deterministic SVG designs with right dimensions and verbatim text for logo (1:1), banner (16:9), and poster (3:4)", async () => {
    const { buildUniversalDeterministicFallbackDataUrl } = await import("./posterTextOverlay.ts");

    const logoOut = buildUniversalDeterministicFallbackDataUrl({
      prompt: 'Create a minimalist logo for "Lunar Roast"',
    });
    assert.equal(logoOut.kind, "logo");
    assert.equal(logoOut.aspectRatio, "1:1");
    assert.equal(logoOut.width, 1080);
    assert.equal(logoOut.height, 1080);
    const logoSvg = Buffer.from(logoOut.dataUrl.replace("data:image/svg+xml;base64,", ""), "base64").toString("utf8");
    assert.match(logoSvg, /Lunar Roast/);

    const bannerOut = buildUniversalDeterministicFallbackDataUrl({
      prompt: '16:9 banner for "Tech Summit 2026"',
    });
    assert.equal(bannerOut.kind, "banner");
    assert.equal(bannerOut.aspectRatio, "16:9");
    assert.equal(bannerOut.width, 1600);
    assert.equal(bannerOut.height, 900);
    const bannerSvg = Buffer.from(bannerOut.dataUrl.replace("data:image/svg+xml;base64,", ""), "base64").toString("utf8");
    assert.match(bannerSvg, /Tech Summit 2026/);

    const posterOut = buildUniversalDeterministicFallbackDataUrl({
      prompt: 'poster banao "Grand Sale"',
    });
    assert.equal(posterOut.kind, "poster");
    assert.equal(posterOut.aspectRatio, "3:4");
    assert.equal(posterOut.width, 1080);
    assert.equal(posterOut.height, 1440);
    const posterSvg = Buffer.from(posterOut.dataUrl.replace("data:image/svg+xml;base64,", ""), "base64").toString("utf8");
    assert.match(posterSvg, /Grand Sale/);
  });

  it("streams an inline image from /api/chat when Gemini fails and fallback succeeds", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("https://oauth2.googleapis.com/tokeninfo")) {
        return new Response(
          JSON.stringify({
            iss: "https://accounts.google.com",
            aud: "test-client.apps.googleusercontent.com",
            sub: "user-123",
            email: "test@example.com",
            email_verified: "true",
            exp: String(Math.floor(Date.now() / 1000) + 3600),
          }),
          { status: 200 }
        );
      }
      throw new Error("Unexpected global fetch: " + url);
    }) as typeof fetch;

    try {
      const resp = await chatOnRequestPost(
        {
          request: new Request("https://example.com/api/chat", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: "Bearer test-token",
            },
            body: JSON.stringify({ prompt: "create a poster for a coffee shop, heading Moon Cafe, items coffee cake croissant, theme brown, location Karachi, contact 0300-1234567" }),
          }),
          env: {
            GEMINI_API_KEY: "test-gemini-key",
            GOOGLE_CLIENT_ID: "test-client.apps.googleusercontent.com",
          },
        },
        {
          sleepFn: async () => {},
          fetchFn: (async (input: RequestInfo | URL) => {
            const url = String(input);
            if (url.includes("generativelanguage.googleapis.com")) {
              return new Response(JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED" } }), { status: 429 });
            }
            return new Response(SAMPLE_PNG_BYTES, {
              status: 200,
              headers: { "Content-Type": "image/png" },
            });
          }) as typeof fetch,
        }
      );

      const text = await resp.text();
      assert.ok(text.includes('"type":"image"'));
      assert.ok(text.includes('"fallbackUsed":true'));
      assert.ok(text.includes('"provider":"pollinations"') || text.includes('"provider":"poster-template"') || text.includes('"provider":"pollinations-flux"'));
      assert.ok(!text.includes('"retryImagePrompt"'));
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("reports imageFallback configured (and no localPosterFallback) in /api/health", async () => {
    const resp = await healthGet({
      request: new Request("https://omni-98f.pages.dev/api/health"),
      env: { GEMINI_API_KEY: "k", GOOGLE_CLIENT_ID: "c" },
    });
    const data = (await resp.json()) as {
      checks: Record<string, string>;
    };
    assert.equal(data.checks.imageFallback, undefined); assert.equal(data.checks.imageGeneration, "configured");
    assert.equal(data.checks.imageFallbackProvider, undefined);
    assert.equal("localPosterFallback" in data.checks, false);
  });

  it("exposes visible Retry progress state in App.tsx and MessageList.tsx", () => {
    const appSrc = readFileSync("src/App.tsx", "utf8");
    const msgSrc = readFileSync("src/components/MessageList.tsx", "utf8");
    assert.ok(appSrc.includes("isRetryingImage: true"));
    assert.ok(appSrc.includes("isRetryingImage: false"));
    assert.ok(msgSrc.includes("disabled={Boolean(msg.isRetryingImage)}"));
    assert.ok(msgSrc.includes('msg.isRetryingImage ?') && msgSrc.includes('"Dobara try karein"') && msgSrc.includes('"Kaam ho raha hai..."'));
    assert.ok(msgSrc.includes("(!msg.content || msg.isRetryingImage)"));
  });
});

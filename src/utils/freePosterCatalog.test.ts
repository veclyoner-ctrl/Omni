import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildPollinationsFluxUrl,
  buildPosterPromptFromTemplateFields,
  FREE_IMAGE_BADGE_LABEL,
  POSTER_SIZE_PRESETS,
  POSTER_TEMPLATES,
  STYLE_PRESETS,
} from "./freePosterCatalog.ts";
import { enhanceLocalPrompt } from "./imagePromptEnricher.ts";
import { extractPosterTextPlan, POSTER_BACKGROUND_MARKER } from "./posterTextOverlay.ts";
import { generatePollinationsFluxBackground } from "../../functions/api/_shared/geminiImage.ts";
import { executeOmniImageRequest } from "../../functions/api/_shared/imageRoute.ts";

const SAMPLE_PNG_BYTES = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ...new Array(128).fill(0x2a),
]);

describe("free Pollinations Flux, Roman Urdu enhancer, and template catalog", () => {
  it("enhances 'pyara pahad khoobsurat manzar poster' into a mountain/lake photorealistic prompt and builds a valid Flux URL", () => {
    const enhanced = enhanceLocalPrompt("pyara pahad khoobsurat manzar poster");
    assert.match(enhanced, /snow-capped mountains/i);
    assert.match(enhanced, /alpine lake reflection/i);
    assert.match(enhanced, /photorealistic/i);
    assert.match(enhanced, /golden light/i);
    assert.match(enhanced, /no watermark/i);

    const fluxUrl = buildPollinationsFluxUrl({
      prompt: enhanced,
      width: 1080,
      height: 1350,
      seed: 987654,
      model: "flux",
      nologo: true,
    });
    const parsed = new URL(fluxUrl);
    assert.equal(parsed.origin, "https://image.pollinations.ai");
    assert.ok(parsed.pathname.startsWith("/prompt/"));
    assert.equal(parsed.searchParams.get("model"), "flux");
    assert.equal(parsed.searchParams.get("nologo"), "true");
    assert.equal(parsed.searchParams.get("width"), "1080");
    assert.equal(parsed.searchParams.get("height"), "1350");
    assert.equal(parsed.searchParams.get("seed"), "987654");
    assert.match(decodeURIComponent(parsed.pathname), /snow-capped mountains/i);
  });

  it("retries free Pollinations Flux background once with a new seed on failure", async () => {
    const urls: string[] = [];
    const res = await generatePollinationsFluxBackground(
      `deep navy background with yellow accents ${POSTER_BACKGROUND_MARKER}`,
      "4:5",
      {
        width: 1080,
        height: 1350,
        seed: 12345,
        backoffMs: 0,
        sleepFn: async () => {},
        fetchFn: (async (input) => {
          urls.push(String(input));
          if (urls.length === 1) {
            return new Response("temporary error", { status: 503 });
          }
          return new Response(SAMPLE_PNG_BYTES, {
            status: 200,
            headers: { "Content-Type": "image/png" },
          });
        }) as typeof fetch,
      },
    );

    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.provider, "pollinations-flux");
    assert.equal(res.model, "flux");
    assert.equal(res.width, 1080);
    assert.equal(res.height, 1350);
    assert.equal(urls.length, 2);
    const seed0 = new URL(urls[0]).searchParams.get("seed");
    const seed1 = new URL(urls[1]).searchParams.get("seed");
    assert.equal(seed0, "12345");
    assert.notEqual(seed0, seed1);
    assert.ok(urls[1].includes("model=flux"));
    assert.ok(urls[1].includes("nologo=true"));
    assert.ok(urls[1].includes("no%20text"));
  });

  it("uses free Flux background-only when Gemini keys are absent and preserves exact-text safety", async () => {
    const fastFoodPrompt = [
      "Create a fast food poster image with exactly this text:",
      "BURGER PIZZA FRIES",
      "SPECIAL COMBO DEAL",
      "ORDER NOW",
    ].join("\n");

    const seenUrls: string[] = [];
    const resp = await executeOmniImageRequest(
      {
        userId: "user-flux-bg",
        apiKey: "",
        env: {},
        body: {
          prompt: fastFoodPrompt,
          aspectRatio: "4:5",
          sizePreset: "poster_default",
          seed: 777111,
          idempotencyKey: "flux-bg-1",
        },
      },
      {
        backoffMs: 0,
        sleepFn: async () => {},
        reserveAllowance: async () => ({
          ok: true,
          reservation: {
            userId: "user-flux-bg",
            pool: "images",
            idempotencyKey: "flux-bg-1",
            remaining: 4,
            limit: 5,
            nextRefillAt: Date.now() + 86_400_000,
          },
        }),
        refundAllowance: async () => true,
        fetchFn: (async (input) => {
          seenUrls.push(String(input));
          return new Response(SAMPLE_PNG_BYTES, {
            status: 200,
            headers: { "Content-Type": "image/png" },
          });
        }) as typeof fetch,
      },
    );

    assert.equal(resp.status, 200);
    assert.equal(resp.body.provider, "pollinations-flux");
    assert.equal(resp.body.model, "flux");
    assert.equal(resp.body.backgroundOnly, true);
    assert.equal(resp.body.width, 1080);
    assert.equal(resp.body.height, 1350);
    assert.equal(resp.body.seed, 777111);
    assert.equal(seenUrls.length, 1);
    assert.ok(seenUrls[0].includes("model=flux"));
    assert.ok(seenUrls[0].includes("nologo=true"));
    assert.doesNotMatch(seenUrls[0], /BURGER|SPECIAL%20COMBO%20DEAL|ORDER%20NOW/i);
  });

  it("ships >=6 Restaurant, >=6 Academy, and >=4 Scenery templates including Pyara Pahad Manzar", () => {
    const rest = POSTER_TEMPLATES.filter((t) => t.category === "restaurant");
    const acad = POSTER_TEMPLATES.filter((t) => t.category === "academy");
    const scene = POSTER_TEMPLATES.filter((t) => t.category === "scenery");
    assert.ok(rest.length >= 6, `Expected >=6 restaurant templates, got ${rest.length}`);
    assert.ok(acad.length >= 6, `Expected >=6 academy templates, got ${acad.length}`);
    assert.ok(scene.length >= 4, `Expected >=4 scenery templates, got ${scene.length}`);

    const pyara = scene.find((t) => /pyara pahad/i.test(t.title));
    assert.ok(pyara, "Missing Pyara Pahad Manzar scenery template");
    assert.ok(STYLE_PRESETS.some((s) => s.label === "Pyara Pahad Manzar"));
    assert.ok(POSTER_SIZE_PRESETS.some((s) => s.width === 1080 && s.height === 1350));
    assert.equal(
      FREE_IMAGE_BADGE_LABEL,
      "100% Free AI Image - No Watermark - No Paid Plan Needed",
    );

    for (const tpl of POSTER_TEMPLATES) {
      assert.ok(tpl.previewUrl.startsWith("https://images.unsplash.com/"), tpl.id);
    }

    // Academy template serializes cleanly into Omni's exact-text parser
    const inspireTpl = acad.find((t) => t.id === "acad-graphic-design");
    assert.ok(inspireTpl);
    const composed = buildPosterPromptFromTemplateFields(
      inspireTpl.prompt,
      inspireTpl.fields,
      inspireTpl.exactTextMode,
    );
    const plan = extractPosterTextPlan(composed);
    assert.ok(plan);
    assert.equal(plan.fields.brand, "THE INSPIRE BUSINESS & ACADEMY");
    assert.equal(plan.fields.headline, "GRAPHIC DESIGNING");
    assert.equal(plan.fields.duration, "02 MONTHS");
    assert.equal(plan.fields.address, "Near NGS School, Mehrabad, Sadiqabad");
    assert.ok(plan.backgroundPrompt.includes(POSTER_BACKGROUND_MARKER));
    assert.doesNotMatch(plan.backgroundPrompt, /03093534289/);
  });
});

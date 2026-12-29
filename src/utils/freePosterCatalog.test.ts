import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildPollinationsFluxUrl,
  buildPosterPromptFromTemplateFields,
  computeWatermarkCropRect,
  computeWatermarkFreeRequestHeight,
  FREE_IMAGE_BADGE_LABEL,
  IMAGES_STATE_STORAGE_KEY,
  IMAGES_STATE_VERSION,
  isPollinationsProvider,
  migrateAndClearLegacyImageState,
  POSTER_SIZE_PRESETS,
  POSTER_TEMPLATES,
  shouldClearTemplateOnCustomInput,
  STYLE_PRESETS,
  VERIFIED_SCENIC_FALLBACK_URLS,
  WATERMARK_CROP_BOTTOM_FRACTION,
} from "./freePosterCatalog.ts";
import {
  cropPollinationsWatermarkOnCanvas,
  ensureWatermarkFreeImageDataUrl,
} from "./watermarkCrop.ts";
import {
  buildEnrichedImagePrompt,
  enhanceLocalPrompt,
} from "./imagePromptEnricher.ts";
import {
  extractPosterTextPlan,
  POSTER_BACKGROUND_MARKER,
  renderDeterministicPosterSvg,
  renderProfessionalPosterToContext,
} from "./posterTextOverlay.ts";
import { translateRomanUrduVisualCommand } from "./romanUrduVisualTranslator.ts";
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

  it("computes watermark-free bottom-10% crop geometry for Poster, A4, Square, Story, and Landscape", () => {
    assert.equal(WATERMARK_CROP_BOTTOM_FRACTION, 0.1);
    for (const preset of POSTER_SIZE_PRESETS) {
      const reqH = computeWatermarkFreeRequestHeight(preset.height);
      assert.ok(
        reqH >= preset.height,
        `requestHeight ${reqH} must be >= target ${preset.height} for ${preset.id}`,
      );
      if (preset.height <= 1800) {
        assert.ok(
          reqH >= Math.ceil(preset.height / 0.9),
          `expected >=10% bottom margin for ${preset.id}, got reqH=${reqH}`,
        );
      }

      const rect = computeWatermarkCropRect(preset.width, reqH, preset.width, preset.height);
      const maxAllowedBottom = Math.floor(reqH * (1 - WATERMARK_CROP_BOTTOM_FRACTION));
      assert.equal(rect.usableHeight, maxAllowedBottom, `${preset.id} usableHeight`);
      assert.ok(
        rect.sy + rect.sh <= maxAllowedBottom,
        `${preset.id} source rect bottom (${rect.sy + rect.sh}) leaked into watermark strip (limit ${maxAllowedBottom})`,
      );
      assert.equal(rect.dx, 0);
      assert.equal(rect.dy, 0);
      assert.equal(rect.dw, preset.width, `${preset.id} output width must be exact`);
      assert.equal(rect.dh, preset.height, `${preset.id} output height must be exact`);
    }

    // Verify Pollinations URL includes extra bottom margin when requested
    const marginedUrl = new URL(
      buildPollinationsFluxUrl({
        prompt: "pyara pahad khoobsurat manzar",
        width: 1080,
        height: 1350,
        seed: 42,
        includeBottomMargin: true,
      }),
    );
    assert.equal(marginedUrl.searchParams.get("width"), "1080");
    assert.equal(marginedUrl.searchParams.get("height"), "1500");

    // Provider detection
    assert.equal(isPollinationsProvider("pollinations", "pollinations-flux", ""), true);
    assert.equal(isPollinationsProvider("pollinations-flux", "flux", ""), true);
    assert.equal(isPollinationsProvider(null, null, "https://image.pollinations.ai/prompt/x"), true);
    assert.equal(isPollinationsProvider("gemini", "gemini-3.1-flash-lite-image", "data:image/png;base64,AA"), false);
    assert.equal(isPollinationsProvider("unsplash-scenic", "unsplash-scenic-fallback", VERIFIED_SCENIC_FALLBACK_URLS.snowPeaksLake), false);
    assert.equal(isPollinationsProvider("poster-template", "deterministic-poster-template", "data:image/svg+xml;base64,AA"), false);
  });

  it("crops Pollinations bottom 10% on canvas and falls back cleanly on CORS/taint failure", async () => {
    let drawArgs: number[] = [];
    let canvasSize = { w: 0, h: 0 };

    const cropped = await cropPollinationsWatermarkOnCanvas(
      "data:image/png;base64,AAAA",
      1080,
      1350,
      {
        createImage: () => {
          const fakeImg: Record<string, unknown> = {
            naturalWidth: 1080,
            naturalHeight: 1500,
            width: 1080,
            height: 1500,
          };
          Object.defineProperty(fakeImg, "src", {
            set() {
              if (typeof fakeImg.onload === "function") (fakeImg.onload as () => void)();
            },
          });
          return fakeImg as unknown as HTMLImageElement;
        },
        createCanvas: (w, h) => {
          canvasSize = { w, h };
          return {
            width: w,
            height: h,
            getContext: () => ({
              drawImage: (...args: unknown[]) => {
                drawArgs = args.slice(1).map((n) => Number(n));
              },
            }),
            toDataURL: () => "data:image/png;base64,CROPPED_CLEAN",
          } as unknown as HTMLCanvasElement;
        },
      },
    );

    assert.equal(cropped, "data:image/png;base64,CROPPED_CLEAN");
    assert.deepEqual(canvasSize, { w: 1080, h: 1350 });
    // Source rect: (0, 0, 1080, 1350) -> bottom 150px (10%) excluded
    assert.deepEqual(drawArgs, [0, 0, 1080, 1350, 0, 0, 1080, 1350]);

    // Simulate CORS taint failure -> MUST fall back to verified Unsplash scenic photo, never watermarked input
    const taintedFallback = await ensureWatermarkFreeImageDataUrl({
      dataUrl: "https://image.pollinations.ai/prompt/mountain?nologo=true",
      provider: "pollinations-flux",
      model: "flux",
      width: 1080,
      height: 1350,
      prompt: "pyara pahad khoobsurat manzar poster",
      cropFn: async () => null,
    });
    assert.equal(taintedFallback.ok, true);
    assert.equal(taintedFallback.provider, "unsplash-scenic");
    assert.equal(taintedFallback.fallbackUsed, true);
    assert.ok(taintedFallback.dataUrl.startsWith("https://images.unsplash.com/"));

    // For exact-text poster when cropping fails -> MUST return deterministic template, never watermarked input
    const fastFoodPlan = extractPosterTextPlan(
      "Create a fast food poster image with exactly this text:\nBURGER PIZZA FRIES\nSPECIAL COMBO DEAL\nORDER NOW",
    );
    const posterFallback = await ensureWatermarkFreeImageDataUrl({
      dataUrl: "data:image/png;base64,WATERMARKED",
      provider: "pollinations-flux",
      model: "flux",
      width: 1080,
      height: 1350,
      prompt: "fast food poster",
      posterPlan: fastFoodPlan,
      cropFn: async () => null,
    });
    assert.equal(posterFallback.ok, true);
    assert.equal(posterFallback.provider, "poster-template");
    assert.equal(posterFallback.fallbackUsed, true);
    assert.ok(posterFallback.dataUrl.startsWith("data:image/svg+xml;base64,"));
  });

  it("(a) preserves Roman Urdu command, exclusions, and exact quoted text without injecting excluded scenery", () => {
    const cmd = 'pyara pahad bina pani sirf sooraj aur "SUBAH" text poster';
    const enhanced = enhanceLocalPrompt(cmd);
    assert.ok(enhanced.includes(cmd), "Original Roman Urdu command must be preserved verbatim");
    assert.match(enhanced, /bina pani/i);
    assert.match(enhanced, /sirf sooraj/i);
    assert.ok(enhanced.includes('"SUBAH"'));
    // Must NEVER inject lake / water / reflection / spring when user said "bina pani"
    assert.doesNotMatch(enhanced, /alpine lake|crystal-clear|neeli|reflection|spring water|river|waterfall/i);
  });

  it("(b) keeps an English poster command's exact quoted headline verbatim with zero invented text", () => {
    const cmd = 'Create a minimalist bakery poster with headline "FRESH WARM BREAD"';
    const plan = extractPosterTextPlan(cmd);
    assert.ok(plan, "Expected exact-text poster plan for single quoted headline");
    assert.deepEqual(plan.lines, ["FRESH WARM BREAD"]);
    assert.equal(plan.fields.headline, "FRESH WARM BREAD");
    assert.equal(plan.fields.brand, undefined);
    assert.equal(plan.fields.tagline, undefined);
    assert.equal(plan.fields.ribbon, undefined);
    assert.equal(plan.fields.subtitle, undefined);
    assert.equal(plan.fields.cta, undefined);
    assert.equal(plan.fields.contact, undefined);
    assert.equal(plan.fields.address, undefined);
    assert.ok(plan.backgroundPrompt.includes(POSTER_BACKGROUND_MARKER));
    assert.match(plan.backgroundPrompt, /follow literally/i);
    assert.doesNotMatch(plan.backgroundPrompt, /FRESH WARM BREAD/i);
  });

  it("(c) honors 'no text / bina logo' with zero overlay text and strict model exclusions", () => {
    const englishNoText = "Create a fast food poster with no text and bina logo";
    assert.equal(extractPosterTextPlan(englishNoText), null);
    const enrichedEnglish = buildEnrichedImagePrompt(englishNoText, {
      aspectRatio: "4:5",
      brief: true,
    });
    assert.match(enrichedEnglish, /STRICT NO-TEXT RULE/i);
    assert.match(enrichedEnglish, /STRICT NO-LOGO RULE/i);
    assert.doesNotMatch(enrichedEnglish, /legible title typography layout/i);
    assert.doesNotMatch(enrichedEnglish, /sensible scenic and editorial defaults/i);

    const romanUrduNoText = "pyara pahad poster bina text bina logo";
    assert.equal(extractPosterTextPlan(romanUrduNoText), null);
    const enrichedUrdu = buildEnrichedImagePrompt(romanUrduNoText, {
      aspectRatio: "4:5",
      brief: true,
    });
    assert.match(enrichedUrdu, /STRICT NO-TEXT RULE/i);
    assert.match(enrichedUrdu, /STRICT NO-LOGO RULE/i);
  });

  it("(d) clears selected template defaults when user types a custom command", () => {
    const graphicTemplate = POSTER_TEMPLATES.find((t) => t.id === "acad-graphic-design");
    assert.ok(graphicTemplate);
    const composed = buildPosterPromptFromTemplateFields(
      graphicTemplate.prompt,
      graphicTemplate.fields,
      true,
    );
    // Exact template unchanged -> keep template active
    assert.equal(
      shouldClearTemplateOnCustomInput(composed, composed, graphicTemplate.fields.headline),
      false,
    );
    // User replaces with custom command -> clear template immediately
    assert.equal(
      shouldClearTemplateOnCustomInput(
        "minimalist watch sale poster",
        composed,
        graphicTemplate.fields.headline,
      ),
      true,
    );
    // User clears prompt completely -> clear template immediately
    assert.equal(
      shouldClearTemplateOnCustomInput("", composed, graphicTemplate.fields.headline),
      true,
    );
    // Custom command produces zero academy template leaks
    const customPlan = extractPosterTextPlan("minimalist watch sale poster");
    assert.equal(customPlan, null);
  });

  it("(e) never injects restaurant, academy, or scenery content into unrelated commands", () => {
    const scenicHint = STYLE_PRESETS.find((s) => s.id === "pyara_pahad")?.promptHint;
    assert.ok(scenicHint);
    const unrelatedPrompts = [
      "modern leather wallet product poster",
      "shoe sale 50% off minimalist poster",
      "pyara birthday cake poster",
    ];
    for (const p of unrelatedPrompts) {
      const enhanced = enhanceLocalPrompt(p, { styleHint: scenicHint });
      assert.ok(enhanced.includes(p), `Original command missing from: ${enhanced}`);
      assert.doesNotMatch(
        enhanced,
        /snow-capped|mountain|alpine lake|pine valley|park|burger|pizza|biryani|academy|photoshop|03093534289/i,
        `Unexpected leaked domain content in enhancement for "${p}": ${enhanced}`,
      );
    }
  });

  it("clears persisted legacy pyara_pahad/style/template state from localStorage on load", () => {
    const map = new Map<string, string>([
      ["omni_images_state_v1", JSON.stringify({ selectedStyleId: "pyara_pahad", activeTemplateId: "scene-pyara-pahad" })],
      ["omni_selected_style", "pyara_pahad"],
      ["omni_images_template", "scene-pyara-pahad"],
      ["selectedStyleId", "pyara_pahad"],
      ["omni_poster_custom", '{"selectedStyleId":"pyara_pahad"}'],
      ["omni_unrelated_key", "keep_me"],
    ]);
    const fakeStorage = {
      get length() {
        return map.size;
      },
      key(index: number) {
        return Array.from(map.keys())[index] ?? null;
      },
      getItem(k: string) {
        return map.get(k) ?? null;
      },
      setItem(k: string, v: string) {
        map.set(k, v);
      },
      removeItem(k: string) {
        map.delete(k);
      },
    };

    const migrated = migrateAndClearLegacyImageState(fakeStorage);
    assert.equal(migrated.version, IMAGES_STATE_VERSION);
    assert.equal(migrated.selectedStyleId, "");
    assert.equal(migrated.activeTemplateId, null);

    // Legacy pyara_pahad keys must be removed
    assert.equal(map.get("omni_images_state_v1"), undefined);
    assert.equal(map.get("omni_selected_style"), undefined);
    assert.equal(map.get("omni_images_template"), undefined);
    assert.equal(map.get("selectedStyleId"), undefined);
    assert.equal(map.get("omni_poster_custom"), undefined);
    // Unrelated app storage stays untouched
    assert.equal(map.get("omni_unrelated_key"), "keep_me");
    // New v2 state explicitly records empty style/template
    const savedV2 = JSON.parse(map.get(IMAGES_STATE_STORAGE_KEY) || "{}");
    assert.equal(savedV2.version, 2);
    assert.equal(savedV2.selectedStyleId, "");
    assert.equal(savedV2.activeTemplateId, null);
  });

  it("translates exact live-test Roman Urdu command to English with exclusions, zero scenery leakage, and verbatim 'Meri Cycle' overlay", () => {
    const cmd =
      'Poster banao: sirf ek lal cycle safed background par, upar sirf ye text "Meri Cycle", bina logo, koi aadmi nahi, koi pahad nahi, koi khana nahi';
    const translated = translateRomanUrduVisualCommand(cmd);
    assert.equal(translated.hasRomanUrdu, true);
    assert.equal(translated.isLightBackground, true);
    assert.equal(translated.backgroundColor, "white");
    assert.equal(translated.textPosition, "top");
    assert.deepEqual(translated.quotedTexts, ["Meri Cycle"]);

    const plan = extractPosterTextPlan(cmd);
    assert.ok(plan);
    assert.deepEqual(plan.lines, ["Meri Cycle"]);
    assert.equal(plan.fields.headline, "Meri Cycle");
    assert.equal(plan.fields.isLightBackground, true);
    assert.equal(plan.fields.backgroundColor, "white");
    assert.equal(plan.fields.textPosition, "top");

    const bg = plan.backgroundPrompt;
    assert.match(bg, /red bicycle/i);
    assert.match(bg, /white background/i);
    assert.match(bg, /centered/i);
    assert.match(bg, /top/i);
    assert.match(bg, /no people/i);
    assert.match(bg, /no mountains/i);
    assert.match(bg, /no food/i);
    assert.match(bg, /no logo/i);
    // Must contain NO valley/lake/scenery/alpine/navy/yellow terms and NO raw Roman Urdu
    assert.doesNotMatch(bg, /\b(valley|lake|scenery|alpine|pine|park|navy|yellow|dark|crimson)\b/i);
    assert.doesNotMatch(bg, /\b(lal|safed|bina|koi|aadmi|pahad|khana|upar|sirf)\b/i);
    // Strip the explicit negative "no mountains" and verify zero mountain terms anywhere else
    const withoutNegMountains = bg.replace(/\bno\s+mountains?\b/gi, "");
    assert.doesNotMatch(withoutNegMountains, /\bmountains?\b/i);

    const enriched = buildEnrichedImagePrompt(bg, { aspectRatio: "4:5", isPoster: true });
    assert.match(enriched, /red bicycle/i);
    assert.match(enriched, /plain white background/i);
    assert.match(enriched, /no people/i);
    assert.match(enriched, /no mountains/i);
    assert.match(enriched, /no food/i);
    assert.match(enriched, /no logo/i);
    assert.doesNotMatch(enriched, /\b(valley|lake|scenery|alpine|pine|park|navy|yellow|golden)\b/i);
    assert.doesNotMatch(enriched.replace(/\bno\s+mountains?\b/gi, ""), /\bmountains?\b/i);
  });

  it("renders white-background overlay with dark text, NO dark scrim, and top position on both Canvas and SVG", () => {
    const cmd =
      'Poster banao: sirf ek lal cycle safed background par, upar sirf ye text "Meri Cycle", bina logo, koi aadmi nahi, koi pahad nahi, koi khana nahi';
    const plan = extractPosterTextPlan(cmd);
    assert.ok(plan);

    // 1) Deterministic SVG check
    const svg = renderDeterministicPosterSvg(plan);
    assert.match(svg, /fill="#FFFFFF"/i);
    assert.match(svg, /fill="#111827"/i);
    assert.match(svg, />Meri Cycle</);
    assert.doesNotMatch(svg, /#061229|#FACC15|linearGradient/i);
    const yMatch = svg.match(/<text[^>]*y="(\d+)"[^>]*>Meri Cycle<\/text>/);
    assert.ok(yMatch, "Expected SVG text node with y coordinate");
    assert.ok(Number(yMatch[1]) <= 200, `Expected top text position (y<=200), got y=${yMatch[1]}`);

    // 2) Canvas mock check with a background image (verifies NO dark scrim is drawn!)
    let gradientCalls = 0;
    const textDraws: Array<{ text: string; x: number; y: number; fillStyle: string }> = [];
    const ctxState: Record<string, unknown> = {
      fillStyle: "",
      strokeStyle: "",
      shadowColor: "",
      shadowBlur: 0,
      shadowOffsetY: 0,
      font: "",
      textAlign: "",
      textBaseline: "",
      lineWidth: 1,
    };
    const mockCtx = new Proxy(ctxState, {
      get(target, prop) {
        if (prop === "save" || prop === "restore" || prop === "beginPath" || prop === "moveTo" || prop === "lineTo" || prop === "arcTo" || prop === "closePath" || prop === "fill" || prop === "stroke" || prop === "fillRect" || prop === "drawImage") {
          return () => {};
        }
        if (prop === "createLinearGradient") {
          return () => {
            gradientCalls++;
            return { addColorStop: () => {} };
          };
        }
        if (prop === "measureText") {
          return (t: string) => ({ width: t.length * 24 });
        }
        if (prop === "fillText") {
          return (text: string, x: number, y: number) => {
            textDraws.push({ text, x, y, fillStyle: String(target.fillStyle) });
          };
        }
        return target[prop as string];
      },
      set(target, prop, value) {
        target[prop as string] = value;
        return true;
      },
    }) as unknown as CanvasRenderingContext2D;

    const fakeImg = { naturalWidth: 1080, naturalHeight: 1350 } as unknown as HTMLImageElement;
    renderProfessionalPosterToContext(mockCtx, plan, fakeImg);

    assert.equal(gradientCalls, 0, "Dark scrim gradient MUST NOT be drawn on white/light background");
    assert.equal(textDraws.length, 1);
    assert.equal(textDraws[0].text, "Meri Cycle");
    assert.equal(textDraws[0].fillStyle, "#111827");
    assert.ok(textDraws[0].y <= 150, `Expected canvas text near top (y<=150), got y=${textDraws[0].y}`);
  });
});


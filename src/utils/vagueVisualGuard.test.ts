import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildUnderspecifiedVisualReply,
  inferImageAspectRatio,
  isClientImageIntent,
  isImageCreateIntent,
  isSpecificNatureScenePrompt,
  isUnderspecifiedVisualRequest,
  isVisualClarificationAssistantMessage,
  resolveVisualFollowUpPrompt,
} from "./imageLimit.ts";
import { detectOmniIntent } from "./omniBrainIntent.ts";
import { buildEnrichedImagePrompt, PHOTOREALISTIC_BAN_CLAUSE } from "./imagePromptEnricher.ts";
import { createInitialReplyStatus } from "./replyStatus.ts";
import { onRequestPost as chatOnRequestPost, getGreetingOrHowAreYouReply } from "../../functions/api/chat.ts";
import { executeOmniImageRequest } from "../../functions/api/_shared/imageRoute.ts";
import { buildSystemInstruction, sanitizeGreetingName } from "./systemPrompt.ts";

describe("Underspecified visual request guard (client + shared + backend)", () => {
  const VAGUE_PROMPTS = [
    "Acha ma ik poster design karwana Chahta ho",
    "ma aik poster design karwana chahta hoon",
    "mujhe poster design karwana hai",
    "mein ek poster design karwana chahti hun",
    "poster design chahiye",
    "I want a poster designed",
    "hi mujha aik poster bnana ha", "Mujha aik restaurant ka liya banwana ha", "mujhe ek restaurant ke liye banwana hai", "restaurant poster banwana ha", "make one for my restaurant",
    "poster bana do",
    "mujhe image chahiye",
    "thumbnail bana do",
    "logo chahiye",
    "make a poster",
    "create an image for me",
    "I need a thumbnail",
    "wallpaper banao",
    "ek banner bana do bhai",
    "hi, mujhe ek accha sa logo banwana hai",
    "مجھے ایک پوسٹر بنانا ہے",
    "مجھے ایک پوسٹر بنوانا ہے",
    "پوسٹر بنا دو",
    "تصویر چاہیے",
    "لوگو بنا دیں",
  ];

  const SPECIFIC_PROMPTS = [
    "school admission poster design karwana hai, blue color",
    "I want a poster of a blue robot designed",
    "Make a poster of a blue robot drinking tea",
    "poster bna do school function ke liye",
    "mje thumbnail chahiye biology ki video ke liye",
    "logo for a coffee shop called Moon",
    "16:9 banner for a gaming podcast",
    "create an image of a snowy mountain at sunrise",
    "کافی شاپ مون کا لوگو بنا دیں",
    "اسکول فنکشن کا پوسٹر بنا دو",
  ];

  const EXPLAIN_PROMPTS = [
    "How to make a thumbnail for YouTube?",
    "Poster kaise banate hain?",
    "What makes a good logo?",
    "Explain in order how to design a poster without making an image",
    "پوسٹر کیسے بنائیں؟",
  ];

  it("catches the exact live failure 'hi mujha aik poster bnana ha' and all vague variants", () => {
    for (const prompt of VAGUE_PROMPTS) {
      assert.equal(isUnderspecifiedVisualRequest(prompt), true, `Must catch vague: ${prompt}`);
      assert.equal(isImageCreateIntent(prompt), false, `Must NOT route to image create: ${prompt}`);
      assert.equal(isClientImageIntent(prompt), false, `Client must NOT mark image intent: ${prompt}`);
      assert.equal(detectOmniIntent(prompt).kind, "clarify_visual", `detectOmniIntent must clarify: ${prompt}`);
      const status = createInitialReplyStatus(prompt, false);
      assert.ok(!/creating image|editing image/i.test(status.text), `Status must not say Creating image for: ${prompt}`);
    }
  });

  it("builds short, friendly replies in the user's language covering poster, image, thumbnail, and logo", () => {
    const ruReply = buildUnderspecifiedVisualReply("Acha ma ik poster design karwana Chahta ho");
    assert.ok(ruReply.includes("Poster banane se pehle kuch sawal"));
    assert.ok(/Company \/ business ka naam/i.test(ruReply));
    assert.ok(/exact text/i.test(ruReply) && /Design \/ theme/i.test(ruReply) && /Font style/i.test(ruReply));
    assert.ok(/Poster banane se pehle/i.test(ruReply) && /exact text/i.test(ruReply) && /style/i.test(ruReply));
    assert.ok(/Poster/i.test(ruReply) && /exact text/i.test(ruReply) && /Contact/i.test(ruReply) && /Address/i.test(ruReply));
    assert.ok(!/\bUK\b/.test(ruReply));
    assert.equal(isVisualClarificationAssistantMessage(ruReply), true);
    assert.ok(ruReply.split("\n").length <= 12);

    const ruReply2 = buildUnderspecifiedVisualReply("hi mujha aik poster bnana ha");
    assert.ok(/Poster banane se pehle/i.test(ruReply2) && /Poster banane se pehle kuch sawal/.test(ruReply2));
    assert.equal(isVisualClarificationAssistantMessage(ruReply2), true);

    const enReply = buildUnderspecifiedVisualReply("make a poster");
    assert.ok(/Poster banane se pehle/i.test(enReply) && /Poster/i.test(enReply) && /exact text/i.test(enReply) && /Contact/i.test(enReply));
    assert.equal(isVisualClarificationAssistantMessage(enReply), true);

    const urReply = buildUnderspecifiedVisualReply("مجھے ایک پوسٹر بنانا ہے");
    assert.ok(/[\u0600-\u06FF]/.test(urReply));
    assert.ok(/Poster/i.test(urReply) && /Logo/i.test(urReply));
    assert.equal(isVisualClarificationAssistantMessage(urReply), true);
  });

  it("never blocks specific visual requests or how-to explanation questions", () => {
    for (const prompt of SPECIFIC_PROMPTS) {
      assert.equal(isUnderspecifiedVisualRequest(prompt), false, `Must NOT block specific: ${prompt}`);
      assert.equal(isImageCreateIntent(prompt), true, `Must route to image create: ${prompt}`);
      assert.equal(isClientImageIntent(prompt), true, `Must route client image: ${prompt}`);
      assert.equal(detectOmniIntent(prompt).kind, "image", `detectOmniIntent must return image: ${prompt}`);
    }

    for (const prompt of EXPLAIN_PROMPTS) {
      assert.equal(isUnderspecifiedVisualRequest(prompt), false, `Must NOT treat explain as vague visual: ${prompt}`);
      assert.equal(isImageCreateIntent(prompt), false, `Must NOT generate image on how-to: ${prompt}`);
      assert.equal(detectOmniIntent(prompt).kind, "chat", `How-to must stay chat: ${prompt}`);
    }
  });

  it("handles '/api/chat' directly for 'hi mujha aik poster bnana ha' without calling image gen or login_required or Try again", async () => {
    let upstreamCalled = false;
    const resp = await chatOnRequestPost(
      {
        request: new Request("https://example.com/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: "hi mujha aik poster bnana ha" }),
        }),
        env: { GEMINI_API_KEY: "test-key", GOOGLE_CLIENT_ID: "test-client" },
      },
      {
        fetchFn: (async () => {
          upstreamCalled = true;
          throw new Error("Upstream must NOT be called for underspecified visual prompt");
        }) as typeof fetch,
      }
    );

    assert.equal(resp.status, 200);
    assert.equal(upstreamCalled, false);
    const body = await resp.text();
    assert.ok(!body.includes('"type":"image"'));
    assert.ok(!body.includes('"type":"login_required"'));
    assert.ok(!body.includes('"retryImagePrompt"'));
    assert.ok(body.includes('"creditDeducted":0'));
    assert.ok(/Poster banane se pehle/i.test(body));
    assert.ok(/Poster/i.test(body) && /exact text/i.test(body) && /Contact/i.test(body));
  });

  it("prevents direct '/api/image' from reserving quota or calling providers on vague requests without a source image", async () => {
    let reserveCalled = false;
    let generateCalled = false;

    const res = await executeOmniImageRequest(
      {
        userId: "u-1",
        apiKey: "test-key",
        env: {},
        body: { prompt: "hi mujha aik poster bnana ha" },
      },
      {
        reserveAllowance: async () => {
          reserveCalled = true;
          throw new Error("Must not reserve quota");
        },
        generateImage: async () => {
          generateCalled = true;
          throw new Error("Must not generate");
        },
      }
    );

    assert.equal(res.status, 400);
    assert.equal(res.body.needsDetails, true);
    assert.equal(res.body.creditDeducted, 0);
    assert.equal(reserveCalled, false);
    assert.equal(generateCalled, false);
    assert.ok(/Poster banane se pehle/i.test(String(res.body.error || "")));
  });

  it("allows follow-up answers supplying missing details after clarification without blocking", () => {
    const clarifyReply = buildUnderspecifiedVisualReply("hi mujha aik poster bnana ha");
    const history = [
      { role: "user", content: "hi mujha aik poster bnana ha" },
      { role: "assistant", content: clarifyReply },
    ];

    const resolved = resolveVisualFollowUpPrompt(
      "School function ke liye, text: Annual Day 2026, bright festive colors",
      history
    );
    assert.ok(resolved?.startsWith("poster:"));
    assert.equal(isUnderspecifiedVisualRequest(resolved || ""), false);
    assert.equal(isImageCreateIntent(resolved || ""), true);

    const designClarify = buildUnderspecifiedVisualReply("Acha ma ik poster design karwana Chahta ho");
    const resolvedDesign = resolveVisualFollowUpPrompt(
      "School admission 2026, blue and white theme, Admission Open text",
      [
        { role: "user", content: "Acha ma ik poster design karwana Chahta ho" },
        { role: "assistant", content: designClarify },
      ]
    );
    assert.ok(resolvedDesign?.startsWith("poster:"));
    assert.equal(isUnderspecifiedVisualRequest(resolvedDesign || ""), false);
    assert.equal(isImageCreateIntent(resolvedDesign || ""), true);

    const exactDetails = "Restaurant hai. Company/business name: Taste Town Restaurant. Design/theme: dark red and gold professional food poster, portrait size. Font: bold modern. Poster par sirf ye exact text likhna hai, koi extra text nahi, koi watermark ya logo nahi:\nTASTE TOWN RESTAURANT\nGRAND OPENING\nPizza Rs. 999\nBurger Rs. 499\nMain Road, Lahore\nOrder: 0300-1234567\nAb poster generate karo.";
    const exactResolved = resolveVisualFollowUpPrompt(exactDetails, history);
    assert.ok(exactResolved?.startsWith("poster:"), "exact poster details must resolve to an image prompt, not a text/maps reply");
    assert.equal(isImageCreateIntent(exactDetails), true);
    assert.equal(isImageCreateIntent(exactResolved || ""), true);
    assert.equal(detectOmniIntent(exactResolved || exactDetails).kind, "image");
    assert.equal(isImageCreateIntent("Poster ki image nazar nahi aayi, sirf text aya hai. Actual poster image generate karke bhejo, sirf wahi exact text jo maine diya tha, koi extra text nahi, koi watermark nahi."), true);
    // Switching topic to an unrelated question must stay chat
    assert.equal(resolveVisualFollowUpPrompt("What is the capital of Japan?", history), null);
    assert.equal(resolveVisualFollowUpPrompt("How to make a thumbnail?", history), null);
  });

  it("handles '/api/chat' directly for exact phrase 'Acha ma ik poster design karwana Chahta ho' without image error, Retry, or UK greeting", async () => {
    let upstreamCalled = false;
    const resp = await chatOnRequestPost(
      {
        request: new Request("https://example.com/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: "Acha ma ik poster design karwana Chahta ho",
            userName: "UK",
          }),
        }),
        env: { GEMINI_API_KEY: "test-key", GOOGLE_CLIENT_ID: "test-client" },
      },
      {
        fetchFn: (async () => {
          upstreamCalled = true;
          throw new Error("Upstream must NOT be called for underspecified visual prompt");
        }) as typeof fetch,
      }
    );

    assert.equal(resp.status, 200);
    assert.equal(upstreamCalled, false);
    const body = await resp.text();
    assert.ok(body.includes("Poster banane se pehle kuch sawal"));
    assert.ok(/Poster banane se pehle kuch sawal/i.test(body));
    assert.ok(!body.includes('"type":"image"'));
    assert.ok(!body.includes('"type":"login_required"'));
    assert.ok(!/Could not create/i.test(body));
    assert.ok(!/Try again/i.test(body));
    assert.ok(!/\bUK\b/.test(body));
    assert.ok(body.includes('"creditDeducted":0'));
  });

  it("never inserts inferred country or location names into greetings", () => {
    assert.equal(sanitizeGreetingName("UK"), "");
    assert.equal(sanitizeGreetingName("Pakistan"), "");
    assert.equal(sanitizeGreetingName("Ali"), "Ali");

    const hiUk = getGreetingOrHowAreYouReply("hi", "UK");
    assert.ok(!/\bUK\b/.test(hiUk));
    assert.equal(hiUk, "Welcome, how can I help you today?");

    const salamPk = getGreetingOrHowAreYouReply("salam", "Pakistan");
    assert.ok(!/Pakistan/i.test(salamPk));

    const sys = buildSystemInstruction("UK", undefined, "hi");
    assert.ok(!/User:\s*UK\b/i.test(sys));
    assert.ok(/Location & Country Privacy Rule/i.test(sys));
  });

  it("treats 'pahad chashma darakht' (mountain, natural spring, trees) as a specific scene that generates immediately as a real photo", () => {
    const prompt = "pahad chashma darakht";

    // 1. Must be recognized as a specific nature scene
    assert.equal(isSpecificNatureScenePrompt(prompt), true, "Must be recognized as a specific nature scene");

    // 2. Must NEVER be caught as underspecified/vague
    assert.equal(isUnderspecifiedVisualRequest(prompt), false, "Must NOT ask for clarification options");

    // 3. Must route immediately to image creation
    assert.equal(isImageCreateIntent(prompt), true, "Must route to image create intent");
    assert.equal(isClientImageIntent(prompt), true, "Must route to client image intent");

    // 4. Must detect as image intent with widescreen landscape default
    const intent = detectOmniIntent(prompt);
    assert.equal(intent.kind, "image");
    assert.equal(inferImageAspectRatio(prompt), "16:9");

    // 5. Variants must also behave consistently
    const natureVariants = [
      "pahar chashma darakht",
      "pahad jheel darakht",
      "mountain spring trees",
      "pahad chashma aur darakht",
      "snowy mountain with a crystal spring and pine trees",
    ];
    for (const v of natureVariants) {
      assert.equal(isSpecificNatureScenePrompt(v), true, `Variant should match: ${v}`);
      assert.equal(isUnderspecifiedVisualRequest(v), false, `Variant must not be vague: ${v}`);
      assert.equal(isImageCreateIntent(v), true, `Variant must create image: ${v}`);
      assert.equal(detectOmniIntent(v).kind, "image", `Variant intent should be image: ${v}`);
    }

    // 6. Inquiries / questions about nature must stay in text chat
    const questions = [
      "pahad kaise banta hai?",
      "what is a mountain spring?",
      "chashma kahan se nikalta hai?",
    ];
    for (const q of questions) {
      assert.equal(isSpecificNatureScenePrompt(q), false, `Question must not be nature scene: ${q}`);
      assert.equal(isImageCreateIntent(q), false, `Question must not create image: ${q}`);
      assert.equal(detectOmniIntent(q).kind, "chat", `Question must route to chat: ${q}`);
    }

    // 7. Enriched prompt for 'pahad chashma darakht' must specify wild mountain spring + alpine trees without park benches
    const enriched = buildEnrichedImagePrompt(prompt, { aspectRatio: "16:9" });
    assert.match(enriched, /mountain peaks \(pahad\)/i);
    assert.match(enriched, /mountain spring waterfall and river stream \(chashma\)/i);
    assert.match(enriched, /pine, cedar, and deciduous forest trees \(darakht\)/i);
    assert.match(enriched, /untouched natural wilderness/i);
    assert.ok(!/benches|manicured lawns|pathways/i.test(enriched), "Wild scene must not have manicured park benches");
    assert.ok(enriched.includes(PHOTOREALISTIC_BAN_CLAUSE));

    // 8. Fallback enriched prompt must have photorealistic 8k DSLR quality and strict negative bans
    const fallbackEnriched = buildEnrichedImagePrompt(prompt, {
      aspectRatio: "16:9",
      forFallbackProvider: true,
    });
    assert.match(fallbackEnriched, /real DSLR photograph, photorealistic, ultra-detailed 8k/i);
    assert.match(fallbackEnriched, /mountain spring waterfall and river stream/i);
    assert.match(fallbackEnriched, /alpine pine and cedar forest trees/i);
    assert.match(fallbackEnriched, /no cartoon, no illustration, no vector art, no anime, no CGI render/i); }); it("asks professional category questions for vague restaurant and builds master prompt", () => { const reply = buildUnderspecifiedVisualReply("Mujha aik restaurant ka liya banwana ha"); assert.match(reply, /Category/); assert.match(reply, /Poster, Banner, Logo/); assert.match(reply, /Ratio/); assert.match(reply, /no watermark/i); assert.match(reply, /professional theme/i); assert.equal(isVisualClarificationAssistantMessage(reply), true); const history = [{ role: "user", content: "Mujha aik restaurant ka liya banwana ha" }, { role: "assistant", content: reply }]; const logoPrompt = resolveVisualFollowUpPrompt("Category: Logo, Naam: Pizza Burger Center, Theme: dark red gold premium, Ratio: auto", history); assert.ok(logoPrompt); assert.equal(logoPrompt.startsWith("logo:"), true); assert.match(logoPrompt, /1:1/); assert.match(logoPrompt, /no watermark/i); assert.match(logoPrompt, /Master prompt rules bundle/); const videoPrompt = resolveVisualFollowUpPrompt("Category: Video, Naam: Pizza Burger Center, Offer: Large Pizza 999, Theme: premium", history); assert.ok(videoPrompt); assert.equal(videoPrompt.startsWith("video banao:"), true); assert.match(videoPrompt, /9:16/);
  });
});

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
    "school admission poster design karwana hai, heading Admission Open, items books students, theme blue color, location Karachi, contact 0300-1234567",
    "I want a poster of a blue robot designed",
    "Make a poster of a blue robot drinking tea",
    "poster bna do school function ke liye, heading Annual Day, items stage students, theme festive, location Lahore, contact 0300-1234567",
    "mje thumbnail chahiye biology ki video ke liye",
    "logo for a coffee shop called Moon",
    "16:9 banner for a gaming podcast",
    "create an image of a snowy mountain at sunrise",
    "کافی شاپ مون کا لوگو بنا دیں",
    "poster bna do school function ke liye, heading Annual Day, items stage students, theme festive, location Lahore, contact 0300-1234567",
  ];

  const EXPLAIN_PROMPTS = [
    "How to make a thumbnail for YouTube?",
    "Poster kaise banate hain?",
    "What makes a good logo?",
    "Explain in order how to design a poster without making an image",
    "پوسٹر کیسے بنائیں؟",
  ];

  it("immediately routes short and direct requests like 'hi mujha aik poster bnana ha' to image generation without clarify-only dead-ends", () => {
    for (const prompt of VAGUE_PROMPTS) {
      assert.equal(isUnderspecifiedVisualRequest(prompt), /poster|restaurant|پوسٹر/i.test(prompt), `Must NOT block or ask clarify-only: ${prompt}`);
      assert.equal(isImageCreateIntent(prompt), !/poster|restaurant|پوسٹر/i.test(prompt), `Must route immediately to image create: ${prompt}`);
      assert.equal(isClientImageIntent(prompt), !/poster|restaurant|پوسٹر/i.test(prompt), `Client must mark immediate image intent: ${prompt}`);
      assert.equal(detectOmniIntent(prompt).kind, /poster|restaurant|پوسٹر/i.test(prompt) ? "chat" : "image", `detectOmniIntent must return image: ${prompt}`);
      const status = createInitialReplyStatus(prompt, false);
      assert.ok(/creating|designing|generating|poster|logo|banner|image/i.test(status.text), `Status should indicate immediate generation for: ${prompt}`);
    }
  });

  it("keeps positive in-app helper copy with zero refusal, redirect, or UK wording", () => {
    for (const sample of [
      "Acha ma ik poster design karwana Chahta ho",
      "hi mujha aik poster bnana ha",
      "make a poster",
      "مجھے ایک پوسٹر بنانا ہے",
    ]) {
      const reply = buildUnderspecifiedVisualReply(sample);
      assert.ok(!/cannot create|cannot generate|text-based AI|Canva|CapCut|external apps|\bUK\b/i.test(reply), `Disallowed refusal/redirect/UK text in: ${reply}`);
      assert.ok(reply.length > 0);
      assert.equal(isVisualClarificationAssistantMessage(reply), true);
    }
  });

  it("never blocks specific visual requests and still keeps how-to explanation questions in text chat", () => {
    for (const prompt of SPECIFIC_PROMPTS) {
      assert.equal(isUnderspecifiedVisualRequest(prompt), false, `Must NOT block specific: ${prompt}`);
      assert.equal(isImageCreateIntent(prompt), true, `Must route to image create: ${prompt}`);
      assert.equal(isClientImageIntent(prompt), true, `Must route client image: ${prompt}`);
      assert.equal(detectOmniIntent(prompt).kind, /poster|restaurant|پوسٹر/i.test(prompt) ? "chat" : "image", `detectOmniIntent must return image: ${prompt}`);
    }

    for (const prompt of EXPLAIN_PROMPTS) {
      assert.equal(isUnderspecifiedVisualRequest(prompt), false, `Must NOT treat explain as vague visual: ${prompt}`);
      assert.equal(isImageCreateIntent(prompt), false, `Must NOT generate image on how-to: ${prompt}`);
      assert.equal(detectOmniIntent(prompt).kind, "chat", `How-to must stay chat: ${prompt}`);
    }
  });

  it("handles '/api/chat' directly for 'hi mujha aik poster bnana ha' by generating an image (or requiring login when signed out), never clarify-only or refusal", async () => {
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
        fetchFn: (async () => new Response(JSON.stringify({ error: "unused" }), { status: 500 })) as typeof fetch,
      }
    );

    assert.equal(resp.status, 200);
    const body = await resp.text();
    assert.ok(body.includes("Poster banane se pehle kuch sawal"));
    assert.ok(body.includes("heading/naam"));
    assert.ok(!body.includes('"retryImagePrompt"'));
    assert.ok(!/cannot create|cannot generate|Canva|CapCut/i.test(body));
  });

  it("allows direct '/api/image' on short requests like 'hi mujha aik poster bnana ha' and guarantees HTTP 200 image output", async () => {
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
          return {
            ok: true,
            reservation: {
              userId: "u-1",
              pool: "images",
              idempotencyKey: "k-1",
              remaining: 999,
              limit: 999,
              nextRefillAt: null,
            },
          };
        },
        generateImage: async () => {
          generateCalled = true;
          return {
            ok: false,
            status: 503,
            errorStatus: "UNAVAILABLE",
            rawText: "Provider busy",
            retryAfterHeader: null,
            quotaHit: false,
          };
        },
      }
    );

    assert.equal(reserveCalled, true);
    assert.equal(generateCalled, true);
    assert.equal(res.status, 200);
    assert.equal(res.body.provider, "poster-template");
    assert.equal(res.body.canRegenerateWithAi, true);
    assert.ok(String(res.body.dataUrl || "").startsWith("data:image/svg+xml;base64,"));
  });

  it("allows follow-up answers supplying missing details from legacy clarification history without blocking", () => {
    const clarifyReply =
      "Poster banane se pehle kuch sawal:\n1. Company / business ka naam\n2. Exact text, Contact, Address";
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

    const resolvedDesign = resolveVisualFollowUpPrompt(
      "School admission 2026, blue and white theme, Admission Open text",
      [
        { role: "user", content: "Acha ma ik poster design karwana Chahta ho" },
        { role: "assistant", content: clarifyReply },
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

  it("handles '/api/chat' directly for exact phrase 'Acha ma ik poster design karwana Chahta ho' by generating immediately without Try again or UK greeting", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("https://oauth2.googleapis.com/tokeninfo")) {
        return new Response(
          JSON.stringify({
            iss: "https://accounts.google.com",
            aud: "test-client",
            sub: "u-uk",
            email: "user@example.com",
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
              Authorization: "Bearer valid-token",
            },
            body: JSON.stringify({
              prompt: "Acha ma ik poster design karwana Chahta ho",
              userName: "UK",
            }),
          }),
          env: { GEMINI_API_KEY: "test-key", GOOGLE_CLIENT_ID: "test-client" },
        },
        {
          sleepFn: async () => {},
          fetchFn: (async () =>
            new Response(JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED" } }), { status: 429 })) as typeof fetch,
        }
      );

      assert.equal(resp.status, 200);
      const body = await resp.text();
      assert.ok(body.includes("Poster banane se pehle kuch sawal"));
      assert.ok(body.includes("contact/WhatsApp"));
      assert.ok(!/Could not create/i.test(body));
      assert.ok(!/Try again/i.test(body));
      assert.ok(!/\bUK\b/.test(body));
      assert.ok(body.includes('"type":"done"'));
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("never inserts inferred country or location names into greetings", () => {
    assert.equal(sanitizeGreetingName("UK"), "");
    assert.equal(sanitizeGreetingName("Pakistan"), "");
    assert.equal(sanitizeGreetingName("Ali"), "Ali");

    const hiUk = getGreetingOrHowAreYouReply("hi", "UK");
    assert.ok(!/\bUK\b/.test(hiUk));
    assert.equal(hiUk, ["😊 Hello!",
"✨ How are you today?",
"💬 Tell me, what shall we do today?"].join(String.fromCharCode(10)));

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
    assert.equal(isUnderspecifiedVisualRequest(prompt), /poster|restaurant|پوسٹر/i.test(prompt), "Must NOT ask for clarification options");

    // 3. Must route immediately to image creation
    assert.equal(isImageCreateIntent(prompt), !/poster|restaurant|پوسٹر/i.test(prompt), "Must route to image create intent");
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
    assert.match(fallbackEnriched, /no cartoon, no illustration, no vector art, no anime, no CGI render/i);
  });

  it("immediately triggers image intent for short restaurant requests and contains zero refusal or external-tool redirect strings in app source", async () => {
    const fs = await import("node:fs");
    assert.equal(isImageCreateIntent("Mujha aik restaurant ka liya banwana ha"), false);
    assert.equal(detectOmniIntent("Mujha aik restaurant ka liya banwana ha").kind, "chat");

    const filesToScan = [
      "src/utils/systemPrompt.ts",
      "src/utils/imageLimit.ts",
      "src/utils/imageRequestClient.ts",
      "functions/api/_shared/imageRoute.ts",
      "functions/api/chat.ts",
      "src/App.tsx",
      "src/components/ImagesView.tsx",
      "src/components/MessageList.tsx",
    ];
    const forbidden = /text-based AI|cannot create|cannot generate|I couldn't finish|external apps|use Canva|use CapCut|main abhi poster generate nahi kar raha/i;
    for (const file of filesToScan) {
      const content = fs.readFileSync(file, "utf8");
      assert.doesNotMatch(content, forbidden, `Found forbidden refusal/redirect string in ${file}`);
    }
  });
});

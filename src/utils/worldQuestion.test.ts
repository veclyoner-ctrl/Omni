import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildSystemInstruction,
  getGracefulFallbackAnswer,
  isWorldKnowledgeQuestion,
} from "./systemPrompt.ts";
import {
  isClientImageIntent,
  isClientVideoIntent,
  isImageCreateIntent,
  isVideoIntent,
  isVideoGenerationIntent,
} from "./imageLimit.ts";
import {
  getLocalizedChatFallback,
  streamChatWithRetry,
} from "./chatStream.ts";
import { onRequestPost } from "../../functions/api/chat.ts";

function createBridgeFetch(
  env: { GEMINI_API_KEY?: string },
  upstreamFetch: typeof fetch
): typeof fetch {
  return async (input, init) => {
    const req = new Request(
      typeof input === "string" ? `https://omni.test${input}` : input,
      init
    );
    return onRequestPost(
      { request: req, env },
      {
        fetchFn: upstreamFetch,
        sleepFn: async () => {},
        attemptTimeoutMs: 5000,
      }
    );
  };
}

describe("World-knowledge ordered answer system prompt", () => {
  it("classifies general/world questions in English, Roman Urdu, and Urdu script", () => {
    assert.equal(isWorldKnowledgeQuestion("How does a solar eclipse happen?"), true);
    assert.equal(isWorldKnowledgeQuestion("Who was the first person on the Moon?"), true);
    assert.equal(isWorldKnowledgeQuestion("What is the capital of Japan?"), true);
    assert.equal(isWorldKnowledgeQuestion("Zameen suraj ke gird kaise ghoomti hai?"), true);
    assert.equal(isWorldKnowledgeQuestion("پاکستان کی تاریخ کیا ہے؟"), true);
    assert.equal(isWorldKnowledgeQuestion("Translate hello to Urdu"), false);
  });

  it("includes ordered answer structure in system instruction across languages", () => {
    const enPrompt = buildSystemInstruction("Ali", "", "How do airplanes stay in the air?");
    const ruPrompt = buildSystemInstruction("Ali", "", "Jahaz hawa mein kaise urta hai?");
    const urPrompt = buildSystemInstruction("Ali", "", "جہاز ہوا میں کیسے اڑتا ہے؟");

    for (const p of [enPrompt, ruPrompt, urPrompt]) {
      assert.match(p, /WORLD & GENERAL KNOWLEDGE ORDERED ANSWER FORMAT/i);
      assert.match(p, /short direct answer/i);
      assert.match(p, /clear Markdown headings/i);
      assert.match(p, /numbered points/i);
      assert.match(p, /brief example/i);
      assert.match(p, /one-line summary\/takeaway/i);
      assert.match(p, /Summary:/);
      assert.match(p, /Khulasa:/);
      assert.match(p, /خلاصہ:/);
    }

    assert.match(enPrompt, /English ONLY/i);
    assert.match(ruPrompt, /Roman Urdu/i);
    assert.match(urPrompt, /Urdu script/i);
  });

  it("never misroutes plain world-knowledge questions into image or video generation", () => {
    const knowledgePrompts = [
      "How does a camera create an image?",
      "Why do mirrors make an image?",
      "Who painted the Mona Lisa portrait?",
      "When was the first video made?",
      "How do computers draw an image on screen?",
      "What is the history of poster art?",
      "Camera tasveer kaise banata hai?",
      "Aaina tasveer kyun banata hai?",
      "تصویر کیسے بنتی ہے؟",
      "پہلی ویڈیو کس نے بنائی؟",
    ];

    for (const q of knowledgePrompts) {
      assert.equal(isImageCreateIntent(q), false, `Must NOT route to image create: ${q}`);
      assert.equal(isClientImageIntent(q, false), false, `Must NOT route to client image: ${q}`);
      assert.equal(isVideoIntent(q, false), false, `Must NOT route to video intent: ${q}`);
      assert.equal(isVideoGenerationIntent(q), false, `Must NOT route to video gen: ${q}`);
      assert.equal(isClientVideoIntent(q, false), false, `Must NOT route to client video: ${q}`);
    }

    // Real media creation requests still route properly
    assert.equal(isImageCreateIntent("create an image of a snowy mountain"), true);
    assert.equal(isImageCreateIntent("poster banao coffee shop ka"), true);
    assert.equal(isImageCreateIntent("تصویر بناؤ"), true);
    assert.equal(isVideoIntent("make a video of ocean waves"), true);
  });
});

describe("Chat fallback & retry on provider failure", () => {
  it("preserves the user's question in friendly retry messages across languages", () => {
    const enQ = "How do volcanoes erupt?";
    const ruQ = "Zameen suraj ke gird kaise ghoomti hai?";
    const urQ = "بارش کیسے ہوتی ہے؟";

    const enFb = getGracefulFallbackAnswer(enQ, "Ali");
    const ruFb = getGracefulFallbackAnswer(ruQ);
    const urFb = getGracefulFallbackAnswer(urQ);

    assert.match(enFb, /How do volcanoes erupt\?/);
    assert.match(enFb, /Retry/i);
    assert.match(ruFb, /Zameen suraj ke gird kaise ghoomti hai\?/);
    assert.match(ruFb, /Retry/i);
    assert.match(urFb, /بارش کیسے ہوتی ہے؟/);
    assert.match(urFb, /Retry/i);

    assert.match(getLocalizedChatFallback(enQ, "auto"), /How do volcanoes erupt\?/);
    assert.match(getLocalizedChatFallback(ruQ, "roman-urdu"), /Retry/i);
    assert.match(getLocalizedChatFallback(urQ, "ur"), /Retry/i);
  });

  it("automatically falls back after provider timeout/network error to deliver an ordered answer", async () => {
    let calls = 0;
    const bridge = createBridgeFetch({ GEMINI_API_KEY: "test-key" }, async () => {
      calls += 1;
      if (calls <= 2) {
        const err = new Error("Upstream timeout");
        err.name = "AbortError";
        throw err;
      }
      const sse = `data: ${JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: "Water evaporates, condenses into clouds, and falls as rain.\n\n## How Rain Forms\n1. **Evaporation** — Sunlight warms oceans.\n2. **Condensation** — Vapor cools into droplets.\n3. **Precipitation** — Heavy drops fall.\n\n**Summary:** Rain is part of Earth's continuous water cycle.",
                },
              ],
            },
            finishReason: "STOP",
          },
        ],
      })}\n\n`;
      return new Response(sse, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      });
    });

    const result = await streamChatWithRetry({
      url: "/api/chat",
      body: { prompt: "How does rain form?" },
      fetchFn: bridge,
      sleepFn: async () => {},
      maxAttempts: 1,
    });

    assert.ok(calls >= 3, `Expected retry/fallback after timeouts, got ${calls}`);
    assert.equal(result.sawTerminalEvent, true);
    assert.notEqual(result.fallback, true);
    assert.match(result.text, /## How Rain Forms/);
    assert.match(result.text, /\*\*Summary:\*\*/);
  });

  it("emits fallback=true and retryPrompt when every model fails so UI can preserve the question", async () => {
    const question = "What causes the seasons on Earth?";
    const bridge = createBridgeFetch({ GEMINI_API_KEY: "test-key" }, async () => {
      return new Response(JSON.stringify({ error: { status: "UNAVAILABLE" } }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      });
    });

    let doneFallback: boolean | undefined;
    let doneRetryPrompt: string | undefined;

    const result = await streamChatWithRetry({
      url: "/api/chat",
      body: { prompt: question },
      fetchFn: bridge,
      sleepFn: async () => {},
      maxAttempts: 1,
      callbacks: {
        onDone: (ev) => {
          doneFallback = ev.fallback;
          doneRetryPrompt = ev.retryPrompt;
        },
      },
    });

    assert.equal(result.sawTerminalEvent, true);
    assert.equal(doneFallback, true);
    assert.equal(doneRetryPrompt, question);
    assert.equal(result.fallback, true);
    assert.equal(result.retryPrompt, question);
    assert.ok(result.text.includes(question));
  });

  it("keeps server.ts fallback parity and never shows login prompt to signed-in users on video requests", () => {
    const serverSrc = fs.readFileSync(path.resolve("server.ts"), "utf8");
    assert.match(serverSrc, /FALLBACK_TIMEOUT/);
    assert.match(serverSrc, /retryPrompt:\s*cleanPrompt/);

    const appSrc = fs.readFileSync(path.resolve("src/App.tsx"), "utf8");
    assert.match(appSrc, /retryChatPrompt/);
    assert.match(appSrc, /onRetryChat=/);
    assert.match(appSrc, /Refreshing your secure session — tap Retry to continue generating your video\./);
  });
});

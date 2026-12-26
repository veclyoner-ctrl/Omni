import test from "node:test";
import assert from "node:assert/strict";
import { onRequestPost } from "../../functions/api/chat.ts";
import { onRequestGet as healthGet } from "../../functions/api/health.ts";
import { streamChatWithRetry } from "./chatStream.ts";

function createBridgeFetch(env: { GEMINI_API_KEY?: string }, upstreamFetch: typeof fetch): typeof fetch {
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

test("instant warm Roman Urdu reply for 'Kya haal ha' without hitting Gemini", async () => {
  let upstreamCalls = 0;
  const bridge = createBridgeFetch({}, async () => {
    upstreamCalls++;
    throw new Error("Should not call upstream model for greeting");
  });

  const result = await streamChatWithRetry({
    url: "/api/chat",
    body: { prompt: "Kya haal ha" },
    fetchFn: bridge,
    sleepFn: async () => {},
    maxAttempts: 1,
  });

  assert.equal(upstreamCalls, 0);
  assert.equal(result.sawTerminalEvent, true);
  assert.match(result.text, /alhamdulillah|theek|haal/i);
  assert.doesNotMatch(result.text, /maazrat|sorry, i couldn't/i);
});

test("falls back across 429/503/empty stream to working model", async () => {
  const seenModels: string[] = [];
  const bridge = createBridgeFetch({ GEMINI_API_KEY: "test-key-not-real" }, async (input) => {
    const url = typeof input === "string" ? input : input.toString();
    const match = url.match(/models\/([^:?]+)/);
    const model = match ? match[1] : "unknown";
    seenModels.push(model);

    if (seenModels.length === 1) {
      return new Response(JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED" } }), {
        status: 429,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (seenModels.length === 2) {
      return new Response(JSON.stringify({ error: { status: "UNAVAILABLE" } }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (seenModels.length === 3) {
      // Empty candidate response
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [] } }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    // 4th attempt succeeds
    return new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [{ text: "Rayleigh scattering makes the daytime sky appear blue." }],
            },
            finishReason: "STOP",
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  });

  const result = await streamChatWithRetry({
    url: "/api/chat",
    body: { prompt: "Why is the sky blue?" },
    fetchFn: bridge,
    sleepFn: async () => {},
    maxAttempts: 2,
  });

  assert.ok(seenModels.length >= 4, `Expected fallback attempts, got ${seenModels.length}`);
  assert.equal(result.sawTerminalEvent, true);
  assert.match(result.text, /rayleigh scattering/i);
  assert.doesNotMatch(result.text, /maazrat|sorry/i);
});

test("returns constructive fallback answer with zero Maazrat/apology if all models fail", async () => {
  const bridge = createBridgeFetch({ GEMINI_API_KEY: "test-key-not-real" }, async () => {
    return new Response(JSON.stringify({ error: { status: "UNAVAILABLE" } }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  });

  const result = await streamChatWithRetry({
    url: "/api/chat",
    body: { prompt: "Explain photosynthesis simply" },
    fetchFn: bridge,
    sleepFn: async () => {},
    maxAttempts: 1,
  });

  assert.equal(result.sawTerminalEvent, true);
  assert.ok(result.text.trim().length > 20);
  assert.doesNotMatch(result.text, /maazrat|sorry, i couldn't|dobara bhej/i);
});

test("health endpoint returns HTTP 200 shape with public model list", async () => {
  const resp = await healthGet({
    request: new Request("https://omni.test/api/health"),
    env: {},
  });
  assert.equal(resp.status, 200);
  const data = (await resp.json()) as {
    ok: boolean;
    service: string;
    checks: { chat: string; models: string[]; googleAuth: string };
  };
  assert.equal(data.ok, true);
  assert.equal(data.service, "omni");
  const expectedChatState = (process.env.GEMINI_API_KEY || "").trim() ? "configured" : "not-configured";
  assert.equal(data.checks.chat, expectedChatState);
  assert.ok(Array.isArray(data.checks.models) && data.checks.models.length >= 3);
  assert.ok(data.checks.models.includes("gemini-flash-lite-latest"));
});

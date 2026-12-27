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
    checks: { chat: string; imageGeneration: string; imageModels: string[]; models: string[]; googleAuth: string };
  };
  assert.equal(data.ok, true);
  assert.equal(data.service, "omni");
  const expectedChatState = (process.env.GEMINI_API_KEY || "").trim() ? "configured" : "not-configured";
  assert.equal(data.checks.chat, expectedChatState);
  assert.equal(data.checks.imageGeneration, expectedChatState);
  assert.ok(Array.isArray(data.checks.imageModels) && data.checks.imageModels.includes("gemini-nano-banana-3"));
  assert.ok(Array.isArray(data.checks.models) && data.checks.models.length >= 3);
  assert.ok(data.checks.models.includes("gemini-flash-lite-latest"));
});

test("auto-continues once server-side on MAX_TOKENS / mid-equation $$ cutoff and completes without repeating overlap", async () => {
  const capturedBodies: Array<Record<string, unknown>> = [];
  let callCount = 0;

  const bridge = createBridgeFetch({ GEMINI_API_KEY: "test-key-not-real" }, async (_input, init) => {
    callCount += 1;
    if (typeof init?.body === "string") {
      capturedBodies.push(JSON.parse(init.body) as Record<string, unknown>);
    }

    if (callCount === 1) {
      const sse = [
        `data: ${JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: "Discriminant $D = 0.829848$.\nThe general solution for the recurrence is: $$V_n = C_1 r_1^n",
                  },
                ],
              },
              finishReason: "MAX_TOKENS",
            },
          ],
        })}\n\n`,
      ].join("");
      return new Response(sse, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      });
    }

    const contSse = [
      `data: ${JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: "The general solution for the recurrence is: $$V_n = C_1 r_1^n + C_2 r_2^n$$\nApplying $V_0 = 1000, V_1 = 900$ gives $C_1 \\approx 993.9844$ and $C_2 \\approx 6.0156$.",
                },
              ],
            },
            finishReason: "STOP",
          },
        ],
      })}\n\n`,
    ].join("");
    return new Response(contSse, {
      status: 200,
      headers: { "Content-Type": "text/event-stream" },
    });
  });

  const result = await streamChatWithRetry({
    url: "/api/chat",
    body: {
      prompt:
        "roots r1=0.90548 r2=-0.00548, V0=1000 V1=900, monotonic? negative root? induction inequality? discriminant + exact C1 C2",
      responseLength: "balanced",
    },
    fetchFn: bridge,
    sleepFn: async () => {},
    maxAttempts: 1,
  });

  assert.equal(callCount, 2);
  const firstGenConfig = capturedBodies[0]?.generationConfig as Record<string, unknown>;
  assert.equal(firstGenConfig?.maxOutputTokens, 8192);
  assert.equal(result.sawTerminalEvent, true);
  assert.notEqual(result.truncated, true);
  assert.match(result.text, /993\.9844/);
  assert.match(result.text, /6\.0156/);
  // Ensure the overlapping sentence was NOT duplicated
  const occ = result.text.match(/The general solution for the recurrence is:/g) || [];
  assert.equal(occ.length, 1);
});

test("flags done.truncated=true when MAX_TOKENS persists after automatic continuation", async () => {
  let callCount = 0;
  const bridge = createBridgeFetch({ GEMINI_API_KEY: "test-key-not-real" }, async () => {
    callCount += 1;
    const sse = `data: ${JSON.stringify({
      candidates: [
        {
          content: {
            parts: [
              {
                text:
                  callCount === 1
                    ? "Step 1: Discriminant D = 0.829848. Next $$V_n = C_1 r_1^n"
                    : " + C_2 r_2^n$$ Step 2: Therefore",
              },
            ],
          },
          finishReason: "MAX_TOKENS",
        },
      ],
    })}\n\n`;
    return new Response(sse, {
      status: 200,
      headers: { "Content-Type": "text/event-stream" },
    });
  });

  let doneTruncated: boolean | undefined;
  let doneFinishReason: string | undefined;

  const result = await streamChatWithRetry({
    url: "/api/chat",
    body: { prompt: "Solve the recurrence with full details and exact C1 C2." },
    fetchFn: bridge,
    sleepFn: async () => {},
    maxAttempts: 1,
    callbacks: {
      onDone: (ev) => {
        doneTruncated = ev.truncated;
        doneFinishReason = ev.finishReason;
      },
    },
  });

  assert.equal(callCount, 2);
  assert.equal(doneTruncated, true);
  assert.equal(doneFinishReason, "MAX_TOKENS");
  assert.equal(result.truncated, true);
  assert.equal(result.finishReason, "MAX_TOKENS");
});



test("authenticated Cloudflare Pages chat reserves one server-side chat allowance", async () => {
  const originalFetch = globalThis.fetch;
  const rpcCalls: Array<{ name: string; body: Record<string, unknown> }> = [];
  let modelCalls = 0;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    assert.match(url, /oauth2\.googleapis\.com\/tokeninfo/);
    return new Response(JSON.stringify({
      iss: "https://accounts.google.com",
      aud: "omni-test-client",
      email_verified: true,
      exp: String(Math.floor(Date.now() / 1000) + 3600),
      sub: "google-subject-123",
      email: "user@example.test",
    }), { status: 200 });
  }) as typeof fetch;

  try {
    const env = {
      GEMINI_API_KEY: "test-gemini-key",
      GOOGLE_CLIENT_ID: "omni-test-client",
      SUPABASE_URL: "https://supabase.test",
      SUPABASE_SERVICE_ROLE_KEY: "test-service-role",
    };
    const upstreamFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.includes("/rest/v1/rpc/")) {
        const name = url.split("/").pop() || "";
        const body = JSON.parse(String(init?.body || "{}")) as Record<string, unknown>;
        rpcCalls.push({ name, body });
        return new Response(JSON.stringify([{
          allowed: true,
          images_remaining: 30,
          images_limit: 30,
          video_remaining: 4,
          video_limit: 4,
          chat_remaining: 199,
          chat_limit: 200,
          next_refill_at: new Date(Date.now() + 10 * 60 * 60 * 1000).toISOString(),
        }]), { status: 200 });
      }
      modelCalls += 1;
      const sse = "data: " + JSON.stringify({
        candidates: [{
          content: { parts: [{ text: "Air molecules scatter shorter blue wavelengths more strongly, so the sky appears blue." }] },
          finishReason: "STOP",
        }],
      }) + "\n\n";
      return new Response(sse, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      });
    };
    const request = new Request("https://omni.test/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer valid-test-id-token",
      },
      body: JSON.stringify({ prompt: "Explain why the sky is blue in two sentences." }),
    });
    const response = await onRequestPost({ request, env }, {
      fetchFn: upstreamFetch,
      sleepFn: async () => {},
      attemptTimeoutMs: 5000,
    });
    const raw = await response.text();
    const events = raw.split("\n").filter(Boolean).map((line) => JSON.parse(line) as Record<string, unknown>);
    const done = events.find((event) => event.type === "done");

    assert.equal(response.status, 200);
    assert.equal(rpcCalls.length, 1);
    assert.equal(rpcCalls[0].name, "consume_omni_allowance");
    assert.equal(rpcCalls[0].body.p_user_id, "google-subject-123");
    assert.equal(rpcCalls[0].body.p_pool, "chat");
    assert.equal(rpcCalls[0].body.p_amount, 1);
    assert.equal(modelCalls, 1);
    assert.equal((done?.allowance as Record<string, unknown>)?.remaining, 199);
    assert.match(String(done?.text), /blue wavelengths/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("authenticated Pages chat refunds its reservation when every Gemini attempt fails", async () => {
  const originalFetch = globalThis.fetch;
  const rpcCalls: Array<{ name: string; body: Record<string, unknown> }> = [];
  globalThis.fetch = (async () => new Response(JSON.stringify({
    iss: "https://accounts.google.com",
    aud: "omni-test-client",
    email_verified: true,
    exp: String(Math.floor(Date.now() / 1000) + 3600),
    sub: "google-subject-refund",
    email: "user@example.test",
  }), { status: 200 })) as typeof fetch;

  try {
    const env = {
      GEMINI_API_KEY: "test-gemini-key",
      GOOGLE_CLIENT_ID: "omni-test-client",
      SUPABASE_URL: "https://supabase.test",
      SUPABASE_SERVICE_ROLE_KEY: "test-service-role",
    };
    const upstreamFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.includes("/rest/v1/rpc/")) {
        const name = url.split("/").pop() || "";
        const body = JSON.parse(String(init?.body || "{}")) as Record<string, unknown>;
        rpcCalls.push({ name, body });
        if (name === "refund_omni_allowance") return new Response("true", { status: 200 });
        return new Response(JSON.stringify([{
          allowed: true,
          images_remaining: 30,
          images_limit: 30,
          video_remaining: 4,
          video_limit: 4,
          chat_remaining: 199,
          chat_limit: 200,
          next_refill_at: new Date(Date.now() + 10 * 60 * 60 * 1000).toISOString(),
        }]), { status: 200 });
      }
      return new Response(JSON.stringify({ error: { status: "UNAVAILABLE" } }), { status: 503 });
    };
    const request = new Request("https://omni.test/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer valid-test-id-token",
      },
      body: JSON.stringify({ prompt: "Explain the difference between weather and climate." }),
    });
    const response = await onRequestPost({ request, env }, {
      fetchFn: upstreamFetch,
      sleepFn: async () => {},
      attemptTimeoutMs: 1000,
    });
    await response.text();

    const debit = rpcCalls.find((call) => call.name === "consume_omni_allowance");
    const refund = rpcCalls.find((call) => call.name === "refund_omni_allowance");
    assert.ok(debit);
    assert.ok(refund);
    assert.equal(debit.body.p_pool, "chat");
    assert.equal(refund.body.p_pool, "chat");
    assert.equal(refund.body.p_user_id, "google-subject-refund");
    assert.equal(refund.body.p_usage_idempotency_key, debit.body.p_idempotency_key);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

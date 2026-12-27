import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { handleGeminiVideoRequest } from "../../functions/api/_shared/geminiVideo.ts";

const env = {
  GEMINI_API_KEY: "test-gemini-api-key",
  SUPABASE_URL: "https://supabase.example",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role",
};

function makeStartRequest() {
  return new Request("https://omni.example/api/video/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "start",
      prompt: "A cinematic aerial shot of a futuristic city at sunset",
      duration: "8s",
      aspectRatio: "16:9",
      resolution: "720p",
    }),
  });
}

describe("Gemini Omni video generation", () => {
  it("reserves one video allowance, starts a background interaction, and retrieves the completed MP4", async () => {
    const originalFetch = globalThis.fetch;
    let reserveCalls = 0;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/rpc/consume_omni_allowance")) {
        reserveCalls++;
        return new Response(JSON.stringify([{
          allowed: true,
          video_remaining: 3,
          video_limit: 4,
          next_refill_at: "2026-12-27T22:00:00.000Z",
        }]), { status: 200 });
      }
      throw new Error("Unexpected Supabase request: " + url);
    }) as typeof fetch;

    try {
      let providerCalls = 0;
      const providerFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        providerCalls++;
        const url = String(input);
        if (init?.method === "POST") {
          const body = JSON.parse(String(init.body)) as Record<string, unknown>;
          assert.equal(body.model, "gemini-omni-1.2-flash");
          assert.equal(body.background, true);
          assert.equal(body.store, true);
          assert.deepEqual(body.response_format, {
            type: "video",
            delivery: "inline",
            duration: "8s",
            resolution: "720p",
            aspect_ratio: "16:9",
          });
          return new Response(JSON.stringify({ id: "interaction-123", status: "in_progress" }), { status: 200 });
        }
        assert.ok(url.endsWith("/v1beta/interactions/interaction-123"));
        return new Response(JSON.stringify({
          id: "interaction-123",
          status: "completed",
          steps: [{
            type: "model_output",
            content: [{ type: "video", mime_type: "video/mp4", data: "bXA0LWJ5dGVz" }],
          }],
        }), { status: 200 });
      }) as typeof fetch;

      const started = await handleGeminiVideoRequest(makeStartRequest(), env, "google-user-1", providerFetch);
      const startBody = await started.json() as { status?: string; jobToken?: string; allowance?: { remaining?: number; limit?: number } };
      assert.equal(started.status, 200);
      assert.equal(startBody.status, "in_progress");
      assert.equal(typeof startBody.jobToken, "string");
      assert.equal(startBody.allowance?.remaining, 3);
      assert.equal(startBody.allowance?.limit, 4);
      assert.equal(reserveCalls, 1);

      const polled = await handleGeminiVideoRequest(
        new Request("https://omni.example/api/video/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "poll", jobToken: startBody.jobToken }),
        }),
        env,
        "google-user-1",
        providerFetch,
      );
      const pollBody = await polled.json() as { status?: string; dataUrl?: string };
      assert.equal(polled.status, 200);
      assert.equal(pollBody.status, "completed");
      assert.equal(pollBody.dataUrl, "data:video/mp4;base64,bXA0LWJ5dGVz");
      assert.equal(providerCalls, 2);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("refunds the Omni video reservation when Gemini returns a provider quota error", async () => {
    const originalFetch = globalThis.fetch;
    let refundCalls = 0;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/rpc/consume_omni_allowance")) {
        return new Response(JSON.stringify([{
          allowed: true,
          video_remaining: 3,
          video_limit: 4,
          next_refill_at: "2026-12-27T22:00:00.000Z",
        }]), { status: 200 });
      }
      if (url.endsWith("/rpc/refund_omni_allowance")) {
        refundCalls++;
        return new Response("true", { status: 200 });
      }
      throw new Error("Unexpected Supabase request: " + url);
    }) as typeof fetch;

    try {
      const response = await handleGeminiVideoRequest(
        makeStartRequest(),
        env,
        "google-user-1",
        (async () => new Response(JSON.stringify({
          error: { status: "RESOURCE_EXHAUSTED", message: "Quota exceeded" },
        }), { status: 429 })) as typeof fetch,
      );
      const body = await response.json() as { providerQuotaLimited?: boolean; creditRefunded?: boolean };
      assert.equal(response.status, 429);
      assert.equal(body.providerQuotaLimited, true);
      assert.equal(body.creditRefunded, true);
      assert.equal(refundCalls, 1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("rejects a signed video job token when it is polled by another user", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      if (String(input).endsWith("/rpc/consume_omni_allowance")) {
        return new Response(JSON.stringify([{
          allowed: true,
          video_remaining: 3,
          video_limit: 4,
          next_refill_at: "2026-12-27T22:00:00.000Z",
        }]), { status: 200 });
      }
      throw new Error("Unexpected Supabase request");
    }) as typeof fetch;

    try {
      const started = await handleGeminiVideoRequest(
        makeStartRequest(),
        env,
        "google-user-1",
        (async () => new Response(JSON.stringify({ id: "interaction-private", status: "in_progress" }), { status: 200 })) as typeof fetch,
      );
      const body = await started.json() as { jobToken?: string };
      const polled = await handleGeminiVideoRequest(
        new Request("https://omni.example/api/video/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "poll", jobToken: body.jobToken }),
        }),
        env,
        "google-user-2",
        (async () => { throw new Error("Provider must not be called for another user"); }) as typeof fetch,
      );
      assert.equal(polled.status, 401);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

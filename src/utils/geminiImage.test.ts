import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { generateGeminiImage } from "../../functions/api/_shared/geminiImage.ts";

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
    ], "3:4", fetchFn);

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
    const result = await generateGeminiImage("test-key", [{ text: "Create an image" }], "1:1", fetchFn);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.model, "gemini-3.1-flash-image");
    assert.equal(result.mimeType, "image/webp");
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
    const result = await generateGeminiImage("test-key", [{ text: "Create an image" }], "1:1", fetchFn);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.model, "gemini-3.1-flash-lite-image");
    assert.deepEqual(models, [
      "gemini-nano-banana-3",
      "gemini-3.1-flash-image",
      "gemini-3.1-flash-lite-image",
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
    const result = await generateGeminiImage("test-key", [{ text: "Create an image" }], "1:1", fetchFn);
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.quotaHit, true);
    assert.equal(result.status, 429);
    assert.equal(calls, 3);
  });
  it("stops on a provider timeout instead of cycling through fallback models", async () => {
    let calls = 0;
    const fetchFn: typeof fetch = async () => {
      calls += 1;
      throw new DOMException("Request timed out", "AbortError");
    };
    const result = await generateGeminiImage("test-key", [{ text: "Create an image" }], "1:1", fetchFn);
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.status, 504);
    assert.equal(result.errorStatus, "IMAGE_GENERATION_TIMEOUT");
    assert.equal(calls, 1);
  });

});

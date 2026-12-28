import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { onRequestPost } from "../../functions/api/transcribe.ts";

describe("Cloudflare Pages voice transcription", () => {
  it("uses Workers AI Whisper when the Gemini API key is absent", async () => {
    let model = "";
    let capturedAudio: number[] = [];
    const response = await onRequestPost({
      request: new Request("https://omni.test/api/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audioDataUrl: "data:audio/webm;base64,AQIDBAUG", languageHint: "auto" }),
      }),
      env: {
        AI: {
          run: async (name, input) => {
            model = name;
            capturedAudio = input.audio as number[];
            return { text: "Hello from Omni voice input." };
          },
        },
      },
    });
    const data = await response.json() as { text?: string; provider?: string };
    assert.equal(response.status, 200);
    assert.equal(model, "@cf/openai/whisper");
    assert.deepEqual(capturedAudio, [1, 2, 3, 4, 5, 6]);
    assert.equal(data.text, "Hello from Omni voice input.");
    assert.equal(data.provider, "cloudflare-workers-ai-whisper");
  });

  it("returns an actionable 503 when neither Gemini nor Workers AI is configured", async () => {
    const response = await onRequestPost({
      request: new Request("https://omni.test/api/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audioDataUrl: "data:audio/webm;base64,AQIDBAUG" }),
      }),
      env: {},
    });
    const data = await response.json() as { error?: string };
    assert.equal(response.status, 503);
    assert.match(data.error || "", /temporarily unavailable/i);
    assert.ok(!/GEMINI_API_KEY/i.test(data.error || ""));
  });

  it("rejects non-audio and oversized payloads before model invocation", async () => {
    let called = false;
    const env = { AI: { run: async () => { called = true; return { text: "bad" }; } } };
    const invalid = await onRequestPost({
      request: new Request("https://omni.test/api/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audioDataUrl: "data:image/png;base64,AQIDBAUG" }),
      }),
      env,
    });
    assert.equal(invalid.status, 400);
    assert.equal(called, false);

    const tooLargeData = "A".repeat(12 * 1024 * 1024 + 4);
    const oversized = await onRequestPost({
      request: new Request("https://omni.test/api/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audioDataUrl: `data:audio/webm;base64,${tooLargeData}` }),
      }),
      env,
    });
    assert.equal(oversized.status, 413);
    assert.equal(called, false);
  });
});

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { streamChatWithRetry } from "./chatStream.ts";

describe("chat image stream parsing", () => {
  it("delivers a final image event even when the stream ends without a newline", async () => {
    const imageEvents: Array<{ dataUrl: string }> = [];
    const payload = JSON.stringify({ type: "image", dataUrl: "data:image/png;base64,aGVsbG8=", mimeType: "image/png" });
    const result = await streamChatWithRetry({
      body: { prompt: "make an image" },
      maxAttempts: 1,
      fetchFn: async () => new Response(payload, {
        status: 200,
        headers: { "Content-Type": "application/x-ndjson" },
      }),
      callbacks: { onImage: (event) => imageEvents.push(event) },
    });
    assert.equal(result.receivedImage, true);
    assert.equal(imageEvents.length, 1);
    assert.equal(imageEvents[0].dataUrl, "data:image/png;base64,aGVsbG8=");
  });
});

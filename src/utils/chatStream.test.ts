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

describe("chat jawab retry fix (#60)", () => {
  it("done-event text is the answer, not an empty Retry fallback", async () => {
    const payload = JSON.stringify({ type: "done", text: "Asal jawab" });
    const result = await streamChatWithRetry({
      body: { prompt: "sawal" },
      maxAttempts: 1,
      fetchFn: async () => new Response(payload, { status: 200 }),
    });
    assert.equal(result.text, "Asal jawab");
    assert.equal(result.sawTerminalEvent, true);
  });

  it("permanent HTTP error is not retried baar baar", async () => {
    let calls = 0;
    const result = await streamChatWithRetry({
      body: { prompt: "sawal" },
      maxAttempts: 3,
      sleepFn: async () => {},
      fetchFn: async () => { calls += 1; return new Response("bad", { status: 400 }); },
    });
    assert.equal(calls, 1);
    assert.equal(result.text, "");
  });

  it("transient 500 then success returns the jawab", async () => {
    let calls = 0;
    const payload = JSON.stringify({ type: "done", text: "Dusri koshish ka jawab" });
    const result = await streamChatWithRetry({
      body: { prompt: "sawal" },
      maxAttempts: 3,
      sleepFn: async () => {},
      fetchFn: async () => { calls += 1; return calls === 1 ? new Response("err", { status: 500 }) : new Response(payload, { status: 200 }); },
    });
    assert.equal(calls, 2);
    assert.equal(result.text, "Dusri koshish ka jawab");
  });
});

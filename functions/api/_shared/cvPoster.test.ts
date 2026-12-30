import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CHAT_MODELS } from "./modelConfig.ts";
import { extractCvProfileWithGemini } from "./cvPoster.ts";

describe("CV vision extraction model routing", () => {
  it("passes uploaded image parts to the configured chat/vision model and preserves typed contact details", async () => {
    let requestedModel = "";
    let requestBody: Record<string, unknown> | undefined;
    const result = await extractCvProfileWithGemini({
      apiKey: "test-key",
      prompt: "Make my CV poster. Email: Exact.Name+cv@example.com",
      imageParts: [{ inlineData: { mimeType: "image/png", data: "aGVsbG8=" } }],
      fetchFn: async (input, init) => {
        requestedModel = String(input).match(/models\/([^:]+)/)?.[1] || "";
        requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        name: "Ayesha Noor",
                        title: "Designer",
                        email: "incorrect@example.com",
                        skills: ["Figma"],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        );
      },
    });

    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(requestedModel, CHAT_MODELS[0]);
    assert.equal(result.profile.name, "Ayesha Noor");
    assert.equal(result.profile.email, "Exact.Name+cv@example.com");
    const contents = requestBody?.contents as Array<{ parts: Array<Record<string, unknown>> }>;
    assert.deepEqual(contents[0]?.parts[0], {
      inlineData: { mimeType: "image/png", data: "aGVsbG8=" },
    });
    assert.match(String((contents[0]?.parts[1] as { text?: string })?.text), /Copy all names/);
  });

  it("uses supported chat model fallbacks and surfaces extraction failure without image-generation fallback", async () => {
    const models: string[] = [];
    const result = await extractCvProfileWithGemini({
      apiKey: "test-key",
      prompt: "Create a resume profile poster",
      imageParts: [],
      fetchFn: async (input) => {
        models.push(String(input).match(/models\/([^:]+)/)?.[1] || "");
        if (models.length === 1) {
          return new Response(JSON.stringify({ error: { status: "NOT_FOUND" } }), { status: 404 });
        }
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: '{"name":"Jordan Lee","skills":[]}' }] } }],
          }),
          { status: 200 },
        );
      },
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.deepEqual(models, CHAT_MODELS.slice(0, 2));

    const unavailable = await extractCvProfileWithGemini({
      apiKey: "",
      prompt: "Create a CV poster",
      imageParts: [],
    });
    assert.equal(unavailable.ok, false);
    if (!unavailable.ok) assert.equal(unavailable.code, "CV_VISION_UNAVAILABLE");
  });
});

import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  createGeminiRotatingFetch,
  getGeminiKeySlots,
  nextGeminiQuotaReset,
  resetGeminiKeyCooldownsForTest,
} from "../../functions/api/_shared/geminiKeyRotation.ts";

const ENV = {
  GEMINI_API_KEY: "slot-one-key",
  GEMINI_API_KEY_2: "slot-two-key",
  GEMINI_API_KEY_3: "slot-three-key",
  GEMINI_API_KEY_4: "slot-four-key",
};
const GEMINI_URL =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent";

function keyOf(url: string): string | null {
  return new URL(url).searchParams.get("key");
}

describe("backend Gemini API key rotation", () => {
  beforeEach(() => resetGeminiKeyCooldownsForTest());

  it("reads 4 secret slots in order, legacy name is slot 1", () => {
    const slots = getGeminiKeySlots(ENV);
    assert.deepEqual(slots.map((s) => s.slot), [1, 2, 3, 4]);
    assert.equal(slots[0].name, "GEMINI_API_KEY");
    assert.equal(getGeminiKeySlots({ GEMINI_API_KEY_1: "a", GEMINI_API_KEY: "b" })[0].key, "a");
    assert.equal(getGeminiKeySlots({ GEMINI_API_KEY: "x", GEMINI_API_KEY_2: "x" }).length, 1);
  });

  it("tries slot 1 first and auto-switches to slot 2 on daily quota limit", async () => {
    const tried: Array<string | null> = [];
    const rotating = createGeminiRotatingFetch(ENV, async (input: any) => {
      tried.push(keyOf(String(input)));
      if (tried.length === 1) {
        return new Response(
          JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED", message: "quota GenerateRequestsPerDay" } }),
          { status: 429 },
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    const res = await rotating(`${GEMINI_URL}?key=slot-one-key`, { method: "POST", body: "{}" });
    assert.equal(res.status, 200);
    assert.deepEqual(tried, ["slot-one-key", "slot-two-key"]);

    // Next request skips the daily-exhausted slot 1 until tomorrow's reset.
    const tried2: Array<string | null> = [];
    const rotating2 = createGeminiRotatingFetch(ENV, async (input: any) => {
      tried2.push(keyOf(String(input)));
      return new Response("{}", { status: 200 });
    });
    await rotating2(`${GEMINI_URL}?key=slot-one-key`, { method: "POST", body: "{}" });
    assert.deepEqual(tried2, ["slot-two-key"]);
  });

  it("does not rotate on non-quota errors or non-Gemini hosts", async () => {
    let calls = 0;
    const rotating = createGeminiRotatingFetch(ENV, async () => {
      calls++;
      return new Response(JSON.stringify({ error: { message: "bad request" } }), { status: 400 });
    });
    const res = await rotating(`${GEMINI_URL}?key=slot-one-key`, { method: "POST", body: "{}" });
    assert.equal(res.status, 400);
    assert.equal(calls, 1);
    await rotating("https://example.com/api", {});
    assert.equal(calls, 2);
  });

  it("daily reset is the next midnight in America/Los_Angeles", () => {
    // 2026-12-29 06:47 UTC = 2026-12-28 22:47 PST -> reset 2026-12-29 08:00 UTC.
    assert.equal(
      nextGeminiQuotaReset(new Date("2026-12-29T06:47:00Z")).toISOString(),
      "2026-12-29T08:00:00.000Z",
    );
    // Summer (PDT, UTC-7): 2026-07-01 12:00 UTC -> reset 2026-07-02 07:00 UTC.
    assert.equal(
      nextGeminiQuotaReset(new Date("2026-07-01T12:00:00Z")).toISOString(),
      "2026-07-02T07:00:00.000Z",
    );
  });
});

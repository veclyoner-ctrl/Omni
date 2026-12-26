import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ALLOWANCE_LIMITS,
  REFILL_INTERVAL_MS,
  createInitialAllowances,
  applyRefillIfDue,
  consumeAllowance,
  getActiveLimitPillForPool,
  formatAllowanceCountdown,
  formatAllowanceSummary,
} from "./allowances.ts";
import {
  isClientImageIntent,
  isClientVideoIntent,
  isMediaNegationOrExplainOnly,
} from "./imageLimit.ts";

describe("15-hour allowance pools", () => {
  it("grants exact full new-user allowances: 10 images, 4 video, 200 chat", () => {
    const start = 1_700_000_000_000;
    const initial = createInitialAllowances(start, "supabase");
    assert.equal(initial.imagesRemaining, 10);
    assert.equal(initial.imagesLimit, ALLOWANCE_LIMITS.images);
    assert.equal(initial.videoRemaining, 4);
    assert.equal(initial.videoLimit, ALLOWANCE_LIMITS.video);
    assert.equal(initial.chatRemaining, 200);
    assert.equal(initial.chatLimit, ALLOWANCE_LIMITS.chat);
    assert.equal(initial.nextRefillAt, start + REFILL_INTERVAL_MS);
    assert.equal(formatAllowanceSummary(initial), "Images 10/10 · Video 4/4 · Chat 200/200");
  });

  it("consumes pools down to 0 and returns silent countdown deadline when exhausted", () => {
    const start = 1_700_000_000_000;
    let state = createInitialAllowances(start, "local-store");
    for (let i = 0; i < 10; i++) {
      const res = consumeAllowance(state, "images", 1, start + 1000 * i);
      assert.equal(res.ok, true);
      state = res.state;
    }
    assert.equal(state.imagesRemaining, 0);
    const blocked = consumeAllowance(state, "images", 1, start + 20_000);
    assert.equal(blocked.ok, false);
    assert.equal(blocked.limitedUntil, start + REFILL_INTERVAL_MS);
    const pill = getActiveLimitPillForPool(state, "images", start + 20_000);
    assert.ok(pill);
    assert.equal(pill.pool, "images");
    assert.equal(pill.limitedUntil, start + REFILL_INTERVAL_MS);
    // Video and chat pools remain independent and full
    assert.equal(state.videoRemaining, 4);
    assert.equal(state.chatRemaining, 200);
  });

  it("refills all pools to FULL exactly at 15 hours and advances cleanly across multiple missed periods", () => {
    const start = 1_700_000_000_000;
    let state = createInitialAllowances(start, "supabase");
    state = consumeAllowance(state, "images", 10, start + 1000).state;
    state = consumeAllowance(state, "video", 4, start + 2000).state;
    state = consumeAllowance(state, "chat", 50, start + 3000).state;

    // 14h59m59s -> NOT refilled yet
    const before = applyRefillIfDue(state, start + REFILL_INTERVAL_MS - 1000);
    assert.equal(before.refilled, false);
    assert.equal(before.state.imagesRemaining, 0);
    assert.equal(before.state.videoRemaining, 0);
    assert.equal(before.state.chatRemaining, 150);

    // Exactly 15h -> refilled ONCE to full, nextRefillAt advances by 1 period
    const atRefill = applyRefillIfDue(state, start + REFILL_INTERVAL_MS);
    assert.equal(atRefill.refilled, true);
    assert.equal(atRefill.periodsPassed, 1);
    assert.equal(atRefill.state.imagesRemaining, 10);
    assert.equal(atRefill.state.videoRemaining, 4);
    assert.equal(atRefill.state.chatRemaining, 200);
    assert.equal(atRefill.state.nextRefillAt, start + 2 * REFILL_INTERVAL_MS);
    assert.equal(getActiveLimitPillForPool(atRefill.state, "images", start + REFILL_INTERVAL_MS), null);

    // Re-login 1 minute later -> NO double refill / NO timestamp drift
    const relogin = applyRefillIfDue(atRefill.state, start + REFILL_INTERVAL_MS + 60_000);
    assert.equal(relogin.refilled, false);
    assert.equal(relogin.state.nextRefillAt, start + 2 * REFILL_INTERVAL_MS);

    // User returns after 3.4 periods (~51h) -> jumps nextRefillAt cleanly to period 4
    const multi = applyRefillIfDue(state, start + Math.floor(3.4 * REFILL_INTERVAL_MS));
    assert.equal(multi.refilled, true);
    assert.equal(multi.periodsPassed, 3);
    assert.equal(multi.state.nextRefillAt, start + 4 * REFILL_INTERVAL_MS);
  });

  it("formats ticking countdown HH:MM:SS cleanly", () => {
    assert.equal(formatAllowanceCountdown((14 * 3600 + 59 * 60 + 32) * 1000), "14:59:32");
    assert.equal(formatAllowanceCountdown(0), "00:00:00");
    assert.equal(formatAllowanceCountdown(5000), "00:00:05");
  });
});

describe("Media intent negation and ordered text explanation", () => {
  it("keeps 'Explain in order how to make a poster, do not make an image' as text only", () => {
    const prompt = "Explain in order how to make a poster, do not make an image";
    assert.equal(isMediaNegationOrExplainOnly(prompt), true);
    assert.equal(isClientImageIntent(prompt), false);
    assert.equal(isClientVideoIntent(prompt), false);
  });

  it("keeps Roman Urdu ordered/negation equivalents as text only", () => {
    const p1 = "Tartib se samjhao poster kaise banate hain, image nahi banao";
    const p2 = "Sirf samjhao video edit kaise karein, video mat banao";
    const p3 = "In order explain thumbnail design, don't generate an image";
    for (const p of [p1, p2, p3]) {
      assert.equal(isMediaNegationOrExplainOnly(p), true, `Expected explain-only for: ${p}`);
      assert.equal(isClientImageIntent(p), false, `Expected no image intent for: ${p}`);
      assert.equal(isClientVideoIntent(p), false, `Expected no video intent for: ${p}`);
    }
  });

  it("still routes direct poster creation requests to image generation", () => {
    assert.equal(isClientImageIntent("make a poster"), true);
    assert.equal(isClientImageIntent("Make a bold blue tech event poster"), true);
    assert.equal(isClientImageIntent("ek khoobsurat poster banao"), true);
    assert.equal(isMediaNegationOrExplainOnly("make a poster"), false);
  });
});

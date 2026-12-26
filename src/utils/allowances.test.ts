import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ALLOWANCE_LIMITS,
  ALLOWANCE_SCHEMA_VERSION,
  REFILL_INTERVAL_MS,
  createInitialAllowances,
  applyRefillIfDue,
  consumeAllowance,
  refundAllowance,
  repairAndNormalizeAllowances,
  getActiveLimitPillForPool,
  formatAllowanceCountdown,
  formatAllowanceSummary,
} from "./allowances.ts";
import {
  MAX_IMAGE_COOLDOWN_MS,
  buildImageLimitReply,
  formatCountdown,
  isClientImageIntent,
  isClientVideoIntent,
  isMediaNegationOrExplainOnly,
} from "./imageLimit.ts";

describe("15-hour allowance pools", () => {
  it("grants exact full new-user allowances: 10 images, 4 video, 200 chat and no countdown", () => {
    const start = 1_700_000_000_000;
    const initial = createInitialAllowances(start, "supabase");
    assert.equal(initial.imagesRemaining, 10);
    assert.equal(initial.imagesLimit, ALLOWANCE_LIMITS.images);
    assert.equal(initial.videoRemaining, 4);
    assert.equal(initial.videoLimit, ALLOWANCE_LIMITS.video);
    assert.equal(initial.chatRemaining, 200);
    assert.equal(initial.chatLimit, ALLOWANCE_LIMITS.chat);
    assert.equal(initial.imagesUsed, 0);
    assert.equal(initial.version, ALLOWANCE_SCHEMA_VERSION);
    assert.equal(initial.nextRefillAt - initial.lastRefillAt, REFILL_INTERVAL_MS);
    assert.equal(getActiveLimitPillForPool(initial, "images", start), null);
    assert.equal(
      formatAllowanceSummary(initial),
      "Images 10/10 · Video 4/4 · Chat 200/200"
    );
  });

  it("repairs buggy zero-credit never-used and corrupt/partial records to 10/10 without double-granting", () => {
    const now = 1_700_000_000_000;

    // Legacy untouched record with 0 image credits (buggy new-user state)
    const legacyZero = repairAndNormalizeAllowances(
      {
        imagesRemaining: 0,
        imagesLimit: 10,
        videoRemaining: 4,
        videoLimit: 4,
        chatRemaining: 200,
        chatLimit: 200,
        lastRefillAt: now - 60_000,
        nextRefillAt: now + 23 * 60 * 60 * 1000,
      },
      now,
      "local-store"
    );
    assert.equal(legacyZero.repaired, true);
    assert.equal(legacyZero.state.imagesRemaining, 10);
    assert.equal(legacyZero.state.imagesUsed, 0);
    assert.ok(legacyZero.state.nextRefillAt - now <= REFILL_INTERVAL_MS);
    assert.equal(getActiveLimitPillForPool(legacyZero.state, "images", now), null);

    // Explicit imagesUsed: 0 with imagesRemaining: 0
    const explicitBug = repairAndNormalizeAllowances(
      {
        imagesRemaining: 0,
        imagesUsed: 0,
        videoRemaining: 4,
        chatRemaining: 199,
        nextRefillAt: now + 10 * 60 * 60 * 1000,
        version: ALLOWANCE_SCHEMA_VERSION,
      },
      now,
      "local-store"
    );
    assert.equal(explicitBug.repaired, true);
    assert.equal(explicitBug.state.imagesRemaining, 10);

    // Corrupt / missing record
    const corrupt = repairAndNormalizeAllowances(null, now, "guest-local");
    assert.equal(corrupt.repaired, true);
    assert.equal(corrupt.state.imagesRemaining, 10);
    assert.equal(corrupt.state.videoRemaining, 4);
    assert.equal(corrupt.state.chatRemaining, 200);
  });

  it("preserves genuinely exhausted user with <=15h countdown and no 24h message", () => {
    const start = 1_700_000_000_000;
    let state = createInitialAllowances(start, "supabase");

    for (let i = 0; i < 10; i++) {
      const res = consumeAllowance(state, "images", 1, start + i * 1000);
      assert.equal(res.ok, true);
      state = res.state;
    }
    assert.equal(state.imagesRemaining, 0);
    assert.equal(state.imagesUsed, 10);

    // Re-normalizing / reloading MUST NOT refill a genuinely exhausted user
    const reloaded = repairAndNormalizeAllowances(state, start + 10_000, "supabase");
    assert.equal(reloaded.repaired, false);
    assert.equal(reloaded.state.imagesRemaining, 0);

    const pill = getActiveLimitPillForPool(reloaded.state, "images", start + 10_000);
    assert.ok(pill);
    assert.ok(pill.limitedUntil - (start + 10_000) <= REFILL_INTERVAL_MS);

    // Capping countdown never exceeds 15:00:00
    assert.equal(formatAllowanceCountdown(24 * 60 * 60 * 1000), "15:00:00");
    assert.equal(formatCountdown(24 * 60 * 60 * 1000).hhmmss, "15:00:00");
    assert.equal(MAX_IMAGE_COOLDOWN_MS, REFILL_INTERVAL_MS);

    // No 24-hour text in replies
    for (const samplePrompt of ["make a poster", "poster banao", "پوسٹر بناؤ"]) {
      const msg = buildImageLimitReply(
        { limitedUntil: start + REFILL_INTERVAL_MS, isEstimated: true, setAt: start },
        samplePrompt
      );
      assert.ok(!/24\s*(hours?|hrs?|h)\b|24\s*گھنٹے/i.test(msg), `Found 24h wording in: ${msg}`);
    }
  });

  it("refunds image credit safely when upstream returns temporary 429", () => {
    const start = 1_700_000_000_000;
    const initial = createInitialAllowances(start, "supabase");
    const consumed = consumeAllowance(initial, "images", 1, start);
    assert.equal(consumed.state.imagesRemaining, 9);
    assert.equal(consumed.state.imagesUsed, 1);
    const refunded = refundAllowance(consumed.state, "images", 1, start + 1000);
    assert.equal(refunded.imagesRemaining, 10);
    assert.equal(refunded.imagesUsed, 0);
  });

  it("consumes pools independently and triggers silent black pill deadline at 0", () => {
    const start = 1_700_000_000_000;
    let state = createInitialAllowances(start, "local-store");

    for (let i = 0; i < 4; i++) {
      const res = consumeAllowance(state, "video", 1, start + i * 1000);
      assert.equal(res.ok, true);
      state = res.state;
    }
    assert.equal(state.videoRemaining, 0);
    assert.equal(state.imagesRemaining, 10);
    assert.equal(state.chatRemaining, 200);

    const blocked = consumeAllowance(state, "video", 1, start + 5000);
    assert.equal(blocked.ok, false);
    assert.equal(blocked.limitedUntil, start + REFILL_INTERVAL_MS);

    const pill = getActiveLimitPillForPool(state, "video", start + 5000);
    assert.ok(pill);
    assert.equal(pill.pool, "video");
    assert.equal(pill.limitedUntil, start + REFILL_INTERVAL_MS);
  });

  it("refills strictly every 15 hours and advances across multiple missed periods without double-granting", () => {
    const start = 1_700_000_000_000;
    let state = createInitialAllowances(start, "supabase");
    state = consumeAllowance(state, "images", 7, start).state;
    state = consumeAllowance(state, "chat", 50, start).state;

    // 14h59m elapsed -> must NOT refill yet
    const almost = applyRefillIfDue(state, start + REFILL_INTERVAL_MS - 60_000);
    assert.equal(almost.refilled, false);
    assert.equal(almost.state.imagesRemaining, 3);
    assert.equal(almost.state.chatRemaining, 150);

    // 3.4 periods elapsed -> refill ONCE to FULL and advance nextRefillAt to period 4
    const later = start + Math.floor(REFILL_INTERVAL_MS * 3.4);
    const refilled = applyRefillIfDue(state, later);
    assert.equal(refilled.refilled, true);
    assert.equal(refilled.periodsPassed, 3);
    assert.equal(refilled.state.imagesRemaining, 10);
    assert.equal(refilled.state.imagesUsed, 0);
    assert.equal(refilled.state.videoRemaining, 4);
    assert.equal(refilled.state.chatRemaining, 200);
    assert.ok(refilled.state.nextRefillAt > later);
    assert.ok(refilled.state.nextRefillAt - later <= REFILL_INTERVAL_MS);

    // Re-checking immediately on re-login must NOT refill again
    const relogin = applyRefillIfDue(refilled.state, later + 10_000);
    assert.equal(relogin.refilled, false);
  });

  it("formats HH:MM:SS countdown cleanly for the silent black pill", () => {
    assert.equal(formatAllowanceCountdown(0), "00:00:00");
    assert.equal(formatAllowanceCountdown(65_000), "00:01:05");
    assert.equal(formatAllowanceCountdown(14 * 3600_000 + 59 * 60_000 + 32_000), "14:59:32");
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
    assert.equal(isMediaNegationOrExplainOnly(p1), true);
    assert.equal(isClientImageIntent(p1), false);

    const p2 = "Sirf samjhao video edit kaise karein, video mat banao";
    assert.equal(isMediaNegationOrExplainOnly(p2), true);
    assert.equal(isClientVideoIntent(p2), false);
  });

  it("still routes direct poster creation requests to image generation", () => {
    assert.equal(isMediaNegationOrExplainOnly("make a poster"), false);
    assert.equal(isClientImageIntent("make a poster"), true);
    assert.equal(isClientImageIntent("ek sale poster banao"), true);
  });
});

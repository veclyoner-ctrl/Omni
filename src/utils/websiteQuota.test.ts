import test from "node:test";
import assert from "node:assert/strict";
import {
  formatWebsiteQuotaLabel,
  getCalendarDayKey,
  getNextCalendarDayMidnightMs,
  getWebsiteQuotaSnapshot,
} from "./websiteQuota.ts";

test("website quota uses the user's local calendar day and midnight reset", () => {
  const now = Date.UTC(2026, 11, 30, 20, 0);
  const pktOffset = -300;
  assert.equal(getCalendarDayKey(now, pktOffset), "2026-12-31");
  assert.equal(
    getNextCalendarDayMidnightMs(now, pktOffset),
    Date.UTC(2026, 11, 31, 19, 0)
  );
  assert.equal(
    formatWebsiteQuotaLabel(3),
    "3 of 10 websites left today · resets at local midnight"
  );
  const exhausted = getWebsiteQuotaSnapshot(
    { dayKey: "2026-12-31", used: 10 },
    now,
    pktOffset
  );
  assert.match(exhausted.exhaustedMessage, /resets at local midnight/);
  assert.match(exhausted.exhaustedMessage, /about 23h/);
});

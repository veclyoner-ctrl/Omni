import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatLocalDateTime, formatReplyTime } from "./formatTime";

describe("formatReplyTime", () => {
  it("formats 19:36 to 7:36 PM", () => {
    const d = new Date(2026, 11, 25, 19, 36, 0);
    assert.equal(formatReplyTime(d), "7:36 PM");
  });

  describe("formatLocalDateTime", () => {
    it("formats valid timestamps in the runtime's local timezone", () => {
      const oldTimezone = process.env.TZ;
      process.env.TZ = "Asia/Karachi";
      try {
        assert.match(
          formatLocalDateTime(Date.UTC(2026, 11, 25, 14, 20)),
          /Dec 25, 2026.*7:20 PM/
        );
      } finally {
        if (oldTimezone === undefined) delete process.env.TZ;
        else process.env.TZ = oldTimezone;
      }
    });

    it("returns an empty string for invalid timestamps", () => {
      assert.equal(formatLocalDateTime("not-a-date"), "");
    });
  });

  it("handles midnight edge case (00:00 to 12:00 AM)", () => {
    const d = new Date(2026, 11, 25, 0, 0, 0);
    assert.equal(formatReplyTime(d), "12:00 AM");
  });

  it("handles noon edge case (12:00 to 12:00 PM)", () => {
    const d = new Date(2026, 11, 25, 12, 0, 0);
    assert.equal(formatReplyTime(d), "12:00 PM");
  });

  it("formats single-digit minute with leading zero (e.g. 1:05 AM)", () => {
    const d = new Date(2026, 11, 25, 1, 5, 0);
    assert.equal(formatReplyTime(d), "1:05 AM");
  });

  it("formats end of day 23:59 to 11:59 PM", () => {
    const d = new Date(2026, 11, 25, 23, 59, 0);
    assert.equal(formatReplyTime(d), "11:59 PM");
  });

  it("formats numeric milliseconds timestamp properly", () => {
    const d = new Date(2026, 11, 25, 14, 20, 0);
    assert.equal(formatReplyTime(d.getTime()), "2:20 PM");
  });

  it("handles null, undefined, 0, negative and invalid dates gracefully without throwing or displaying Invalid Date", () => {
    assert.equal(formatReplyTime(null), "");
    assert.equal(formatReplyTime(undefined), "");
    assert.equal(formatReplyTime(0), "");
    assert.equal(formatReplyTime(-100), "");
    assert.equal(formatReplyTime("invalid-date-string"), "");
    assert.equal(formatReplyTime(Number.NaN), "");
  });
});

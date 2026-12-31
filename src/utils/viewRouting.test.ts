import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isUnknownViewHash, parseViewHash, viewHash, viewTitle } from "./viewRouting";

describe("viewRouting", () => {
  it("round-trips routable views", () => {
    for (const view of ["chat", "images", "websiteBuilder", "library", "plugins", "tools", "settings"] as const) {
      assert.equal(parseViewHash(viewHash(view)), view);
    }
  });
  it("ignores share, auth, and unknown hashes", () => {
    assert.equal(parseViewHash("#share=abc"), null);
    assert.equal(parseViewHash("#access_token=x"), null);
    assert.equal(parseViewHash("#/share"), null);
    assert.equal(parseViewHash(""), null);
  });
  it("flags only genuine unknown view routes as 404", () => {
    assert.equal(isUnknownViewHash("#/nope"), true);
    assert.equal(isUnknownViewHash("#/plugins"), false);
    assert.equal(isUnknownViewHash("#share=abc"), false);
    assert.equal(isUnknownViewHash("#access_token=x"), false);
    assert.equal(isUnknownViewHash("#/"), false);
    assert.equal(isUnknownViewHash(""), false);
  });
  it("builds per-view and per-chat titles", () => {
    assert.equal(viewTitle("chat"), "Omni");
    assert.equal(viewTitle("settings"), "Settings · Omni");
    assert.equal(viewTitle("chat", "Meri chat"), "Meri chat · Omni");
    assert.equal(viewTitle("tools", "ignored"), "Smart Tools · Omni");
  });
});

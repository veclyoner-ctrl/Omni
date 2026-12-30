import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseViewHash, viewHash } from "./viewRouting";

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
});

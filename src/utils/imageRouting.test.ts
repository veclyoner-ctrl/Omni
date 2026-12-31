import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isCvPosterRequest, isProfilePicRequest } from "./cvPoster.ts";
import { inferImageAspectRatio, isImageCreateIntent } from "./imageLimit.ts";
import { buildEnrichedImagePrompt } from "./imagePromptEnricher.ts";

describe("image routing", () => {
  it("profile pic is DP square, not CV poster", () => {
    const p = "acha ab os liya one single islamic profile pic bhi banwani ha tu kya kro";
    assert.equal(isProfilePicRequest(p), true);
    assert.equal(isCvPosterRequest(p), false);
    assert.equal(isImageCreateIntent(p), true);
    assert.equal(inferImageAspectRatio(p), "1:1");
    assert.equal(isCvPosterRequest("mera CV poster banao, naam Ahmed, phone 0300"), true);
  });
  it("3D only when explicitly requested", () => {
    const plain = buildEnrichedImagePrompt("one single islamic profile pic", { aspectRatio: "1:1" });
    assert.doesNotMatch(plain, /3D/i);
    const explicit = buildEnrichedImagePrompt("3D islamic profile pic", { aspectRatio: "1:1" });
    assert.match(explicit, /3D/i);
  });
  it("master prompt never leaks into Composer UI", () => {
    const ui = readFileSync("src/components/ComposerBar.tsx", "utf8");
    assert.equal(ui.includes("{master.masterPrompt}"), false);
  });
});

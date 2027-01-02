import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getGracefulFallbackAnswer } from "../../../src/utils/systemPrompt.ts";
import { FREE_IMAGE_PROVIDER_ORDER } from "../../../src/utils/modelConfig.ts";
import { guardApiRequest } from "./guard.ts";
import { createShareId, validateSharePayload, SHARE_MAX_BYTES } from "./shareStore.ts";
describe("phase2 honest", () => {
 it("fallback is honest Retry, no canned answer", () => { const r = getGracefulFallbackAnswer("mujhe batao photosynthesis kya hai"); assert.match(r, /Retry/); assert.doesNotMatch(r, /tartib se hai|pehle main baat/); });
 it("no pollinations GET provider", () => { assert.ok(!FREE_IMAGE_PROVIDER_ORDER.some((p) => p.includes("pollinations"))); });
 it("share create requires sign-in", () => { const r = guardApiRequest({ path: "/api/share", method: "POST", origin: "https://omni-98f.pages.dev", contentLength: 10, userId: null, ip: "1.2.3.4" }); assert.equal(r?.status, 401); });
 it("share id is long random", () => { const id = createShareId(); assert.ok(id.length >= 32); assert.notEqual(id, createShareId()); });
 it("share payload size and shape limited", () => { assert.equal(validateSharePayload({ title: "t", messages: [{ role: "user", content: "hi" }] }).ok, true); assert.equal(validateSharePayload({ title: "t", messages: "x" }).ok, false); assert.ok(SHARE_MAX_BYTES <= 262144); });
});

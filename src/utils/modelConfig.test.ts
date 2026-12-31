import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CHAT_MODELS,
  FREE_IMAGE_MODELS,
  FREE_IMAGE_PROVIDER_ORDER,
  IMAGE_MODELS,
} from "../../functions/api/_shared/modelConfig.ts";
import { CLIENT_FREE_IMAGE_PROVIDER_ORDER } from "./imageRequestClient.ts";

describe("modelConfig alignment", () => {
  it("keeps the live chat and image chains", () => {
    assert.equal(CHAT_MODELS[0], "gemini-flash-lite-latest");
    assert.equal(IMAGE_MODELS[0], "gemini-nano-banana-3");
  });

  it("keeps free realistic order Workers AI FLUX.2, FLUX.1, then Sana", () => {
    assert.deepEqual([...FREE_IMAGE_MODELS], ["sana"]);
    assert.deepEqual([...FREE_IMAGE_PROVIDER_ORDER], [
      "workers-ai:@cf/black-forest-labs/flux-2-klein-4b",
      "workers-ai:@cf/black-forest-labs/flux-1-schnell",
      "pollinations:sana",
    ]);
    assert.deepEqual(
      [...CLIENT_FREE_IMAGE_PROVIDER_ORDER],
      [...FREE_IMAGE_PROVIDER_ORDER],
    );
  });

  it("chat, health, server and client import modelConfig", () => {
    for (const path of [
      "functions/api/chat.ts",
      "functions/api/health.ts",
      "server.ts",
      "src/utils/imageRequestClient.ts",
    ]) {
      assert.match(readFileSync(path, "utf8"), /modelConfig\.ts/, path);
    }
  });
});

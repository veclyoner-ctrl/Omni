import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { verifyOmniGoogleRequest } from "../../functions/api/_shared/google.ts";

describe("Cloudflare Google bearer-token authentication helper", () => {
  it("accepts a Bearer token with multiple spaces and verifies the Google subject", async () => {
    const originalFetch = globalThis.fetch;
    let requestedUrl = "";
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      requestedUrl = String(input);
      return new Response(JSON.stringify({
        iss: "https://accounts.google.com",
        aud: "omni-google-client-id",
        email_verified: true,
        exp: Math.floor(Date.now() / 1000) + 300,
        sub: "google-subject-123",
        email: "user@example.com",
      }), { status: 200 });
    }) as typeof fetch;

    try {
      const request = new Request("https://omni.example/api/video/generate", {
        method: "POST",
        headers: { Authorization: "bEaReR    test-id-token" },
      });
      const user = await verifyOmniGoogleRequest(request, { GOOGLE_CLIENT_ID: "omni-google-client-id" });
      assert.equal(user?.sub, "google-subject-123");
      assert.match(requestedUrl, /id_token=test-id-token/);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("rejects a missing or malformed Bearer header without contacting Google", async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async () => {
      calls++;
      return new Response("{}", { status: 200 });
    }) as typeof fetch;

    try {
      const request = new Request("https://omni.example/api/video/generate", {
        method: "POST",
        headers: { Authorization: "Token test-id-token" },
      });
      const user = await verifyOmniGoogleRequest(request, { GOOGLE_CLIENT_ID: "omni-google-client-id" });
      assert.equal(user, null);
      assert.equal(calls, 0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

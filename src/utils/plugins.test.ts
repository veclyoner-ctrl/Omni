import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  PLUGIN_CONNECT_URLS,
  CONNECTOR_OFFICIAL_URLS,
  PLUGIN_LOGIN_OPENED_TEXT,
  getPluginConnectUrl,
  isValidOfficialPluginUrl,
  openPluginConnectPage,
} from "./plugins.ts";

const EXPECTED_PLUGIN_IDS = [
  "supabase",
  "github",
  "google-ai-studio",
  "gemini",
  "chatgpt",
  "claude",
  "drive",
  "gmail",
  "calendar",
  "firebase",
  "vercel",
  "notion",
  "youtube",
  "whatsapp",
  "stripe",
];

describe("Plugin official connect URLs and honest non-demo behavior", () => {
  it("defines a valid official https URL for every plugin in the catalog", () => {
    for (const id of EXPECTED_PLUGIN_IDS) {
      const url = getPluginConnectUrl(id);
      assert.ok(url, `Missing official URL for plugin: ${id}`);
      assert.equal(isValidOfficialPluginUrl(url), true, `Invalid URL for ${id}: ${url}`);
      assert.ok(url.startsWith("https://"), `URL must be HTTPS for ${id}: ${url}`);
    }
    assert.equal(Object.keys(PLUGIN_CONNECT_URLS).length, EXPECTED_PLUGIN_IDS.length);
  });

  it("defines valid official https URLs for all built-in Settings connectors", () => {
    for (const [id, url] of Object.entries(CONNECTOR_OFFICIAL_URLS)) {
      assert.equal(isValidOfficialPluginUrl(url), true, `Invalid connector URL for ${id}: ${url}`);
    }
  });

  it("rejects placeholder, fake, local, and non-https URLs", () => {
    assert.equal(isValidOfficialPluginUrl("http://github.com/login"), false);
    assert.equal(isValidOfficialPluginUrl("https://example.com/oauth"), false);
    assert.equal(isValidOfficialPluginUrl("https://localhost:3000/callback"), false);
    assert.equal(isValidOfficialPluginUrl("https://placeholder.example.org"), false);
    assert.equal(isValidOfficialPluginUrl("javascript:alert(1)"), false);
  });

  it("opens the official URL synchronously with noopener,noreferrer and NEVER marks Connected", () => {
    for (const id of EXPECTED_PLUGIN_IDS) {
      const calls: Array<{ url: string; target: string; features: string }> = [];
      const result = openPluginConnectPage(id, (url, target, features) => {
        calls.push({ url, target, features });
        return {};
      });

      assert.equal(result.ok, true);
      assert.equal(result.connected, false, `Plugin ${id} must never become Connected on click`);
      assert.equal(result.openedWindow, true);
      assert.equal(result.statusText, PLUGIN_LOGIN_OPENED_TEXT);
      assert.equal(calls.length, 1);
      assert.equal(calls[0].url, PLUGIN_CONNECT_URLS[id]);
      assert.equal(calls[0].target, "_blank");
      assert.equal(calls[0].features, "noopener,noreferrer");
    }
  });

  it("handles popup-blocked or missing plugin gracefully without faking Connected", () => {
    const blocked = openPluginConnectPage("github", () => null);
    assert.equal(blocked.ok, true);
    assert.equal(blocked.openedWindow, false);
    assert.equal(blocked.connected, false);

    const unknown = openPluginConnectPage("non-existent-plugin");
    assert.equal(unknown.ok, false);
    assert.equal(unknown.connected, false);
    assert.equal(unknown.url, null);
  });
});

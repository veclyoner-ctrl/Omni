import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  PLUGIN_CONNECT_URLS,
  PLUGIN_OPEN_URLS,
  PLUGIN_REGISTRY,
  CONNECTOR_OFFICIAL_URLS,
  PLUGIN_LOGIN_OPENED_TEXT,
  OMNI_PLUGINS_STATE_KEY,
  beginPluginConnect,
  buildConnectAllQueue,
  buildSelectedPluginsPromptAddon,
  cancelPluginPending,
  confirmPluginConnected,
  createEmptyPluginState,
  disconnectPluginState,
  getPluginConnectUrl,
  getPluginOpenUrl,
  isValidOfficialPluginUrl,
  loadPluginConnectionState,
  openPluginConnectPage,
  savePluginConnectionState,
  togglePluginSelectedForChat,  filterPlugins,  getVerifiedConnectedPluginIds,
  type StorageLike,
} from "./plugins.ts";
import { buildSystemInstruction } from "./systemPrompt.ts";

const REQUIRED_PLUGIN_IDS = [
  // Existing 15 preserved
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
  // Added requested plugins
  "google-docs",
  "google-sheets",
  "google-slides",
  "google-meet",
  "google-maps",
  "google-photos",
  "google-contacts",
  "gitlab",
  "bitbucket",
  "slack",
  "discord",
  "telegram",
  "trello",
  "asana",
  "jira",
  "linear",
  "dropbox",
  "onedrive",
  "box",
  "zoom",
  "microsoft-teams",
  "outlook",
  "spotify",
  "x",
  "facebook",
  "instagram",
  "linkedin",
  "reddit",
  "pinterest",
  "shopify",
  "paypal",
  "wordpress",
  "figma",
  "canva",
  "airtable",
  "zapier",
  "ifttt",
  "hubspot",
  "salesforce",
  "mailchimp",
  "twitch",
  "soundcloud",
  "wikipedia",
  "weather",
  "news",
  "translate", "currency", "dictionary", "books", "hacker-news", "countries", "crypto", "tasveer-text", "poster-text", "roman-urdu",
];

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, val) => {
      map.set(key, val);
    },
  };
}

describe("Plugin catalog, official connect/open URLs, and honest state", () => {
  it("contains every existing and requested plugin with zero duplicates", () => {
    const registryIds = PLUGIN_REGISTRY.map((p) => p.id);
    assert.equal(new Set(registryIds).size, registryIds.length, "Duplicate plugin IDs found");

    for (const id of REQUIRED_PLUGIN_IDS) {
      assert.ok(registryIds.includes(id), `Missing required plugin: ${id}`);
    }
    assert.equal(PLUGIN_REGISTRY.length, REQUIRED_PLUGIN_IDS.length);
  });

  it("defines valid official https connect and open URLs for every plugin", () => {
    for (const plugin of PLUGIN_REGISTRY) {
      const connectUrl = getPluginConnectUrl(plugin.id);
      const openUrl = getPluginOpenUrl(plugin.id);
      assert.ok(connectUrl, `Missing connectUrl for plugin: ${plugin.id}`);
      assert.ok(openUrl, `Missing openUrl for plugin: ${plugin.id}`);
      assert.equal(isValidOfficialPluginUrl(connectUrl), true, `Invalid connectUrl for ${plugin.id}: ${connectUrl}`);
      assert.equal(isValidOfficialPluginUrl(openUrl), true, `Invalid openUrl for ${plugin.id}: ${openUrl}`);
      assert.equal(connectUrl, plugin.connectUrl);
      assert.equal(openUrl, plugin.openUrl);
    }
    assert.equal(Object.keys(PLUGIN_CONNECT_URLS).length, PLUGIN_REGISTRY.length);
    assert.equal(Object.keys(PLUGIN_OPEN_URLS).length, PLUGIN_REGISTRY.length);
  });

  it("defines valid official https URLs for all built-in Settings connectors", () => {
    for (const [id, url] of Object.entries(CONNECTOR_OFFICIAL_URLS)) {
      assert.equal(isValidOfficialPluginUrl(url), true, `Invalid connector URL for ${id}: ${url}`);
    }
  });

  it("rejects placeholder, fake, local, and non-https URLs", () => {
    assert.equal(isValidOfficialPluginUrl("http://github.com/login"), false);
    assert.equal(isValidOfficialPluginUrl("https://example.com/oauth"), false);
    assert.equal(isValidOfficialPluginUrl("https://sub.example.org/oauth"), false);
    assert.equal(isValidOfficialPluginUrl("https://localhost:3000/callback"), false);
    assert.equal(isValidOfficialPluginUrl("https://placeholder.example.org"), false);
    assert.equal(isValidOfficialPluginUrl("javascript:alert(1)"), false);
  });

  it("opens official URL with noopener,noreferrer and NEVER marks Connected on click", () => {
    for (const id of REQUIRED_PLUGIN_IDS) {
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
    assert.equal(blocked.ok, false);    assert.match(blocked.statusText, /Popup blocked/);
    assert.equal(blocked.openedWindow, false);
    assert.equal(blocked.connected, false);

    const unknown = openPluginConnectPage("non-existent-plugin");
    assert.equal(unknown.ok, false);
    assert.equal(unknown.connected, false);
    assert.equal(unknown.url, null);
  });
});

describe("Honest connect/confirm/disconnect state, persistence, queue, and chat context", () => {
  it("transitions Not connected -> Connecting… -> Connected -> Toggled -> Disconnected and persists", () => {
    const storage = createMemoryStorage();
    let state = createEmptyPluginState();

    // Opening connect sets pending ONLY (never connected)
    state = beginPluginConnect(state, "github");
    assert.deepEqual(state.pendingIds, ["github"]);
    assert.deepEqual(state.connectedIds, []);
    assert.deepEqual(state.selectedForChatIds, []);

    // Cancelling clears pending without connecting
    state = cancelPluginPending(state, "github");
    assert.deepEqual(state.pendingIds, []);
    assert.deepEqual(state.connectedIds, []);

    // Confirming moves into connectedIds and enables chat chip
    state = beginPluginConnect(state, "github");
    state = confirmPluginConnected(state, "github");
    assert.deepEqual(state.pendingIds, []);
    assert.deepEqual(state.connectedIds, ["github"]);
    assert.deepEqual(state.selectedForChatIds, ["github"]);

    // Persist and reload cleanly
    savePluginConnectionState(state, storage);
    assert.ok(storage.getItem(OMNI_PLUGINS_STATE_KEY));
    const reloaded = loadPluginConnectionState(storage);
    assert.deepEqual(reloaded.connectedIds, ["github"]);
    assert.deepEqual(reloaded.selectedForChatIds, ["github"]);

    // Toggle selected chat context on/off
    const toggledOff = togglePluginSelectedForChat(reloaded, "github");
    assert.deepEqual(toggledOff.selectedForChatIds, []);
    const toggledOn = togglePluginSelectedForChat(toggledOff, "github");
    assert.deepEqual(toggledOn.selectedForChatIds, ["github"]);

    // Cannot select an unconnected plugin for chat
    const ignoredUnconnected = togglePluginSelectedForChat(toggledOn, "slack");
    assert.deepEqual(ignoredUnconnected.selectedForChatIds, ["github"]);

    // Disconnect removes from connected, pending, and chat selection
    const disconnected = disconnectPluginState(toggledOn, "github");
    assert.deepEqual(disconnected.connectedIds, []);
    assert.deepEqual(disconnected.pendingIds, []);
    assert.deepEqual(disconnected.selectedForChatIds, []);
  });

  it("builds a Connect-all queue excluding already connected plugins", () => {
    const queue = buildConnectAllQueue(["github", "notion", "unknown-id"]);
    assert.ok(!queue.includes("github"));
    assert.ok(!queue.includes("notion"));
    assert.ok(queue.includes("slack"));
    assert.equal(queue.length, PLUGIN_REGISTRY.length - 2);
  });

  it("builds honest chat context add-on for selected connected plugins and injects into systemPrompt", () => {
    assert.equal(buildSelectedPluginsPromptAddon([]), "");
    assert.equal(buildSelectedPluginsPromptAddon(["nonexistent"]), "");

    const addon = buildSelectedPluginsPromptAddon(["github", "slack", "google-sheets"]);
    assert.ok(addon.includes("GitHub (Developer)"));
    assert.ok(addon.includes("Slack (Messaging)"));
    assert.ok(addon.includes("Google Sheets (Google)"));
    assert.ok(/do not have live oauth/i.test(addon));

    const sys = buildSystemInstruction("Ali", "", "Draft a release update", {
      pluginContext: addon,
    });
    assert.ok(sys.includes("GitHub (Developer)"));
    assert.ok(sys.includes("Slack (Messaging)"));
  });

  it("wires selectedPlugins and pluginContext across App, ComposerBar, Cloudflare chat, and Express server", () => {
    const appSrc = readFileSync("src/App.tsx", "utf8");
    const composerSrc = readFileSync("src/components/ComposerBar.tsx", "utf8");
    const cfChatSrc = readFileSync("functions/api/chat.ts", "utf8");
    const serverSrc = readFileSync("server.ts", "utf8");

    assert.ok(appSrc.includes("selectedPlugins: pluginState.selectedForChatIds"));
    assert.ok(appSrc.includes("pluginContext: buildSelectedPluginsPromptAddon("));
    assert.ok(composerSrc.includes("connectedPlugins.map"));
    assert.ok(cfChatSrc.includes("buildSelectedPluginsPromptAddon(body.selectedPlugins)"));
    assert.ok(serverSrc.includes("buildSelectedPluginsPromptAddon(selectedPlugins)"));
  });
});
describe("Adversarial plugin audit fixes", () => {
  it("searches plugins by tokens in any order", () => {
    assert.ok(filterPlugins(PLUGIN_REGISTRY, { query: "drive google" }).some((p) => p.id === "drive"));
  });
  it("rejects credentialed and IP plugin URLs", () => {
    assert.equal(isValidOfficialPluginUrl("https://github.com@evil.example/login"), false);
    assert.equal(isValidOfficialPluginUrl("https://127.0.0.1/login"), false);
    assert.equal(isValidOfficialPluginUrl("https://github.com/login"), true);
  });
  it("does not verify spoofed-builtin or expired records", () => {
    const ids = getVerifiedConnectedPluginIds([
      { pluginId: "github", kind: "builtin", status: "connected", available: true },
      { pluginId: "slack", kind: "oauth", status: "connected", available: true, expiresAt: Date.now() - 1000 },
    ] as never, true);
    assert.deepEqual(ids, []);
  });
});

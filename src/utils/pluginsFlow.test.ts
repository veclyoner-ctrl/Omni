import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  BUILTIN_PLUGIN_IDS,
  OMNI_BUILTIN_PLUGINS_KEY,
  OMNI_PLUGINS_STATE_KEY,
  PLUGIN_OAUTH_READY_IDS,
  PLUGIN_REGISTRY,
  buildDefaultPluginRecords,
  buildSelectedPluginsPromptAddon,
  clearLocalPluginState,
  filterPlugins,
  getActiveBuiltInPluginFlags,
  getVerifiedConnectedPluginIds,
  isBuiltInPlugin, isAccountPlugin,
  loadBuiltInPluginIds,
  saveBuiltInPluginIds,
  savePluginConnectionState,
  toggleBuiltInPluginId,
  type PluginRuntimeRecord,
  type StorageWithRemove,
} from "./plugins.ts";
import {
  buildPluginStatusResponse,
  getConfiguredOAuthProviders,
  normalizeStoredConnections,
} from "../../functions/api/_shared/pluginOAuth.ts";
import { onRequestGet as statusGet } from "../../functions/api/plugins/status.ts";
import { onRequestPost as disconnectPost } from "../../functions/api/plugins/disconnect.ts";

function makeMemoryStorage(): StorageWithRemove & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, val) => {
      data.set(key, val);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

describe("Omni Plugins — built-in working plugins + honest OAuth coming-soon", () => {
  it("allows guests to open and browse Plugins without a forced login dialog", () => {
    const appSrc = readFileSync("src/App.tsx", "utf8");
    const gatedMatch = appSrc.match(/const gated: AppView\[\] = \[([^\]]*)\]/);
    assert.ok(gatedMatch, "Expected handleNavigate gated array in src/App.tsx");
    assert.ok(
      !gatedMatch[1].includes('"plugins"'),
      "Plugins must NOT be in handleNavigate gated list so guests can browse directly"
    );
    assert.ok(
      !/\{activeView === "plugins" &&\s*\(user \?/.test(appSrc),
      "PluginsView must NOT be wrapped in a user-only login wall"
    );
    assert.ok(
      !/Sign in with Google to (use|enable and manage) [Pp]lugins/i.test(appSrc),
      "Legacy forced Plugins login wall copy must be removed"
    );
  });

  it("splits plugins cleanly into 5 working built-in plugins and honest coming-soon OAuth plugins", async () => {
    assert.deepEqual(
      [...BUILTIN_PLUGIN_IDS].sort(),
      ["books", "countries", "crypto", "currency", "dictionary", "google-maps", "hacker-news", "news", "poster-text", "roman-urdu", "tasveer-text", "translate", "weather", "wikipedia"]
    );

    const defaults = buildDefaultPluginRecords();
    assert.equal(Object.keys(defaults).length, PLUGIN_REGISTRY.length);
    for (const rec of Object.values(defaults)) {
      if (isBuiltInPlugin(rec.id)) {
        assert.equal(rec.kind, "builtin");
        assert.equal(rec.available, true);
        assert.equal(rec.status, "disconnected");
      } else {
        assert.equal(rec.kind, "oauth");
        assert.equal(rec.available, isAccountPlugin(rec.id));
        assert.equal(rec.status, isAccountPlugin(rec.id) ? "disconnected" : "coming-soon");
      }
    }

    // GET /api/plugins/status returns built-in plugins as available and all unconfigured OAuth as coming-soon
    const req = new Request("https://omni.example/api/plugins/status", { method: "GET" });
    const res = await statusGet({ request: req, env: {} });
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      authenticated: boolean;
      configuredProviders: string[];
      connectedIds: string[];
      plugins: PluginRuntimeRecord[];
    };
    assert.equal(body.authenticated, false);
    assert.deepEqual(body.configuredProviders, ["github", "supabase", "chatgpt", "claude"]);
    assert.deepEqual(body.connectedIds, []);
    assert.equal(body.plugins.length, PLUGIN_REGISTRY.length);
    assert.ok(
      body.plugins
        .filter((p) => isBuiltInPlugin(p.id))
        .every((p) => p.kind === "builtin" && p.available && p.status === "disconnected")
    );
    assert.ok(
      body.plugins
        .filter((p) => !isBuiltInPlugin(p.id) && !isAccountPlugin(p.id))
        .every((p) => p.kind === "oauth" && !p.available && p.status === "coming-soon")
    );

    // Configuring provider credentials activates availability WITHOUT faking connection or leaking secrets
    const configuredEnv = {
      GITHUB_CLIENT_ID: "gh-test-id",
      GITHUB_CLIENT_SECRET: "gh-super-secret-value",
    };
    const configured = getConfiguredOAuthProviders(configuredEnv);
    assert.ok(configured.has("github"));
    assert.ok(!configured.has("slack"));
    const payload = buildPluginStatusResponse(configuredEnv, true, {});
    const jsonStr = JSON.stringify(payload);
    assert.ok(!jsonStr.includes("gh-super-secret-value"), "Must never leak client secret");
    assert.deepEqual(payload.connectedIds, []);
    const githubRec = payload.plugins.find((p) => p.id === "github");
    assert.equal(githubRec?.available, true);
    assert.equal(githubRec?.status, "disconnected");

    // Expired stored tokens downgrade cleanly to "expired" and stay out of connectedIds
    const stored = normalizeStoredConnections({
      github: {
        provider: "github",
        status: "connected",
        connectedAt: Date.now() - 10000,
        expiresAt: Date.now() - 1000,
        accountLabel: "octocat",
      },
    });
    assert.equal(stored.github.status, "expired");
    const expiredPayload = buildPluginStatusResponse(configuredEnv, true, stored);
    assert.deepEqual(expiredPayload.connectedIds, []);
    assert.equal(
      expiredPayload.plugins.find((p) => p.id === "github")?.status,
      "expired"
    );
    assert.ok(PLUGIN_OAUTH_READY_IDS.includes("github"));
  });

  it("persists guest built-in enable/disable, updates Connected list, and really drives chat flags", () => {
    const storage = makeMemoryStorage();
    assert.deepEqual(loadBuiltInPluginIds(storage), []);

    // Guest enables Weather + Translate (ignores coming-soon OAuth IDs)
    let enabled = toggleBuiltInPluginId([], "weather");
    enabled = toggleBuiltInPluginId(enabled, "translate");
    enabled = toggleBuiltInPluginId(enabled, "github"); // OAuth plugin must be ignored
    assert.deepEqual(enabled, ["weather", "translate"]);

    saveBuiltInPluginIds(enabled, storage);
    assert.ok(storage.getItem(OMNI_BUILTIN_PLUGINS_KEY));

    // Reload preserves enabled built-in plugins
    const reloaded = loadBuiltInPluginIds(storage);
    assert.deepEqual(reloaded, ["weather", "translate"]);

    // Verify Connected list includes enabled built-ins for guests, excludes OAuth for guests
    const records: Record<string, PluginRuntimeRecord> = {
      ...buildDefaultPluginRecords(),
      weather: { id: "weather", kind: "builtin", available: true, status: "connected" },
      translate: { id: "translate", kind: "builtin", available: true, status: "connected" },
      github: { id: "github", kind: "oauth", available: true, status: "connected" },
    };
    assert.deepEqual(getVerifiedConnectedPluginIds(records, false), ["weather", "translate"]);
    assert.deepEqual(getVerifiedConnectedPluginIds(records, true), [
      "github",
      "weather",
      "translate",
    ]);

    // Real chat flags & system prompt addon respond to enabled built-in plugins
    const flags = getActiveBuiltInPluginFlags(["weather", "translate", "github"]);
    assert.equal(flags.forceLiveSearch, true);
    assert.equal(flags.forceLowTemp, true);
    assert.equal(flags.forcePlaceGrounding, false);

    const mapsFlags = getActiveBuiltInPluginFlags(["google-maps"]);
    assert.equal(mapsFlags.forcePlaceGrounding, true);
    assert.equal(mapsFlags.forceLiveSearch, true);

    const promptAddon = buildSelectedPluginsPromptAddon(["weather", "translate"]);
    assert.ok(promptAddon.includes("Enabled built-in Omni plugins"));
    assert.ok(promptAddon.includes("Weather"));
    assert.ok(promptAddon.includes("Translate"));

    // Disable removes Weather cleanly
    const afterDisable = toggleBuiltInPluginId(reloaded, "weather");
    saveBuiltInPluginIds(afterDisable, storage);
    assert.deepEqual(loadBuiltInPluginIds(storage), ["translate"]);

    // Both backends consume getActiveBuiltInPluginFlags
    const cfChat = readFileSync("functions/api/chat.ts", "utf8");
    const serverSrc = readFileSync("server.ts", "utf8");
    assert.ok(cfChat.includes("getActiveBuiltInPluginFlags(body.selectedPlugins)"));
    assert.ok(cfChat.includes("builtInFlags.forceLowTemp"));
    assert.ok(serverSrc.includes("getActiveBuiltInPluginFlags(selectedPlugins)"));
    assert.ok(serverSrc.includes("builtInFlags.forcePlaceGrounding"));
  });

  it("prompts sign-in only when a guest clicks Connect on an OAuth plugin and clears account state on logout", () => {
    const appSrc = readFileSync("src/App.tsx", "utf8");
    assert.ok(
      appSrc.includes('handleRequireAuth(`Sign in with Google to connect ${name}.`, "plugins", pluginId)'),
      "Guest Connect must open sign-in modal naming the plugin and preserving return route + pluginId"
    );
    assert.ok(
      appSrc.includes("setPendingConnectPluginId(pending.pluginId)"),
      "Post-login resume must restore pendingConnectPluginId so users never lose their place"
    );

    const storage = makeMemoryStorage();
    savePluginConnectionState(
      {
        connectedIds: ["github"],
        pendingIds: [],
        selectedForChatIds: ["github"],
        updatedAt: Date.now(),
      },
      storage
    );
    assert.ok(storage.getItem(OMNI_PLUGINS_STATE_KEY));
    clearLocalPluginState(storage);
    assert.equal(storage.getItem(OMNI_PLUGINS_STATE_KEY), null);

    const logoutBlock = appSrc.slice(
      appSrc.indexOf("const handleLogout ="),
      appSrc.indexOf("const handleRequireAuth =")
    );
    assert.ok(logoutBlock.includes("clearLocalPluginState()"));
    assert.ok(logoutBlock.includes("setPluginRecords(buildDefaultPluginRecords())"));
    assert.ok(logoutBlock.includes("enabledPlugins: []"));
    assert.ok(logoutBlock.includes("isBuiltInPlugin(id) && enabledBuiltInIds.includes(id)"));
  });

  it("enforces authentication on POST /api/plugins/disconnect", async () => {
    const req = new Request("https://omni.example/api/plugins/disconnect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pluginId: "github" }),
    });
    const res = await disconnectPost({ request: req, env: {} });
    assert.equal(res.status, 401);
  });

  it("filters plugins accurately across All, Connected, Built-in, search, and categories without duplicates", () => {
    const withDup = [PLUGIN_REGISTRY[0], ...PLUGIN_REGISTRY];
    const all = filterPlugins(withDup, { category: "All" });
    assert.equal(all.length, PLUGIN_REGISTRY.length);
    assert.equal(new Set(all.map((p) => p.id)).size, PLUGIN_REGISTRY.length);

    const builtIns = filterPlugins(PLUGIN_REGISTRY, { category: "Built-in" });
    assert.equal(builtIns.length, BUILTIN_PLUGIN_IDS.length);
    assert.ok(builtIns.every((p) => isBuiltInPlugin(p.id)));

    const byName = filterPlugins(PLUGIN_REGISTRY, { query: "weather" });
    assert.ok(byName.some((p) => p.id === "weather"));

    const byCap = filterPlugins(PLUGIN_REGISTRY, { query: "strict-script" });
    assert.ok(byCap.some((p) => p.id === "translate"));

    const byCategory = filterPlugins(PLUGIN_REGISTRY, { category: "Developer" });
    assert.ok(byCategory.length >= 1);
    assert.ok(byCategory.every((p) => p.category === "Developer"));

    const connectedOnly = filterPlugins(PLUGIN_REGISTRY, {
      category: "Connected",
      connectedIds: ["weather"],
    });
    assert.deepEqual(
      connectedOnly.map((p) => p.id),
      ["weather"]
    );

    const noMatch = filterPlugins(PLUGIN_REGISTRY, { query: "zzz-no-such-plugin-999" });
    assert.deepEqual(noMatch, []);
  });

  it("orders Connected -> Works now -> Account integrations cleanly and syncs ComposerBar chips", () => {
    const pluginsViewSrc = readFileSync("src/components/PluginsView.tsx", "utf8");
    const connectedIdx = pluginsViewSrc.indexOf("connected-plugins-heading");
    const worksNowIdx = pluginsViewSrc.indexOf("works-now-plugins-heading");
    const comingSoonIdx = pluginsViewSrc.indexOf("account-integrations-heading");
    assert.ok(connectedIdx > 0 && worksNowIdx > connectedIdx && comingSoonIdx > worksNowIdx);
    assert.ok(!pluginsViewSrc.includes("Coming soon")); assert.ok(pluginsViewSrc.includes("visibleCatalog"));
    assert.ok(pluginsViewSrc.includes("Clear search &amp; filters"));
    assert.ok(!pluginsViewSrc.includes("confirmPluginConnected"));
    assert.ok(!pluginsViewSrc.includes("togglePluginEnabled"));

    const composerSrc = readFileSync("src/components/ComposerBar.tsx", "utf8");
    assert.ok(composerSrc.includes("isLoggedIn && connectedPlugins.length > 0"));
    assert.ok(composerSrc.includes("builtInPlugins.length > 0"));

    const settingsSrc = readFileSync("src/components/SettingsView.tsx", "utf8");
    assert.ok(settingsSrc.includes("CONNECTOR_TO_PLUGIN_ID"));
    assert.ok(settingsSrc.includes("ConnectorPanel")); assert.ok(!settingsSrc.includes("Coming soon"));
    assert.ok(!settingsSrc.includes("onTogglePlugin(c.id)"));
  });
});

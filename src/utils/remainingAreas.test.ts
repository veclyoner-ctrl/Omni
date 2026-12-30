import { test } from "node:test";
import assert from "node:assert/strict";
import { togglePluginEnabled, PLUGIN_REGISTRY, isBuiltInPlugin } from "./plugins.ts";
import { runCustomApiTool } from "./connectors.ts";

test("plugins: enable toggle cannot fabricate an external-account connection", () => {
  const external = PLUGIN_REGISTRY.find((p) => !isBuiltInPlugin(p.id));
  assert.ok(external, "catalog has an external-account plugin");
  const next = togglePluginEnabled({ connectedIds: [], pendingIds: [], selectedForChatIds: [], updatedAt: 0 }, external.id);
  assert.ok(!next.connectedIds.includes(external.id));
  assert.ok(!next.selectedForChatIds.includes(external.id));
});

test("plugins: built-in plugin can still be enabled from the toggle", () => {
  const builtin = PLUGIN_REGISTRY.find((p) => isBuiltInPlugin(p.id));
  assert.ok(builtin);
  const next = togglePluginEnabled({ connectedIds: [], pendingIds: [], selectedForChatIds: [], updatedAt: 0 }, builtin.id);
  assert.ok(next.connectedIds.includes(builtin.id));
  assert.ok(next.selectedForChatIds.includes(builtin.id));
});

test("developer: custom API tool requests carry a timeout signal", async () => {
  const original = globalThis.fetch;
  let seenSignal: unknown;
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    seenSignal = init?.signal;
    return new Response("ok", { status: 200 });
  }) as typeof fetch;
  try {
    const result = await runCustomApiTool({
      id: "t1", name: "T", url: "https://api.example.com/x", method: "GET", headersJson: "", bodyTemplate: "", apiKeyLocal: "",
    } as never, {});
    assert.equal(result.ok, true);
    assert.ok(seenSignal instanceof AbortSignal);
  } finally { globalThis.fetch = original; }
});

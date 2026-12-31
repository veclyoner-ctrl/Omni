import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ACCOUNT_PLUGIN_IDS, buildDefaultPluginRecords, isAccountPlugin, isPluginAvailableInStore } from "./plugins.ts";
import { gatherAccountPluginContext, sanitizeAccountPluginCredentials, verifyAccountPlugin } from "../../functions/api/_shared/accountPlugins.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const seen: string[] = [];
const mockFetch = (async (url: string, init?: RequestInit) => {
  seen.push(`${init?.method || "GET"} ${url}`);
  if (url === "https://api.github.com/user") return json({ login: "veclyoner-ctrl" });
  if (url.includes("api.github.com/repos/")) return json({ full_name: "veclyoner-ctrl/Omni", description: "Ai Assistant", stargazers_count: 3, forks_count: 1, open_issues_count: 2, language: "TypeScript", default_branch: "main", updated_at: "2026-12-31", html_url: "https://github.com/veclyoner-ctrl/Omni" });
  if (url.includes(".supabase.co/rest/v1/profiles")) return json([{ id: 1, name: "Vec" }]);
  if (url.includes(".supabase.co/rest/v1/")) return json({ swagger: "2.0" });
  if (url === "https://api.openai.com/v1/models") return json({ data: [{ id: "gpt-4o-mini" }] });
  if (url === "https://api.openai.com/v1/chat/completions") return json({ choices: [{ message: { content: "ChatGPT real jawab" } }] });
  if (url === "https://api.anthropic.com/v1/models") return json({ data: [{ id: "claude" }] });
  if (url === "https://api.anthropic.com/v1/messages") return json({ content: [{ type: "text", text: "Claude real jawab" }] });
  return json({ error: "no" }, 404);
}) as typeof fetch;

describe("connect account plugins (Supabase, ChatGPT, Claude, GitHub)", () => {
  it("registers the four account plugins as available, disconnected by default", () => {
    assert.deepEqual([...ACCOUNT_PLUGIN_IDS], ["github", "supabase", "chatgpt", "claude"]);
    const records = buildDefaultPluginRecords();
    for (const id of ACCOUNT_PLUGIN_IDS) {
      assert.equal(isAccountPlugin(id), true);
      assert.equal(isPluginAvailableInStore(id, records), true, id);
      assert.equal(records[id].available, true, id);
      assert.equal(records[id].status, "disconnected", id);
    }
  });
  it("verifies each account with a real provider call shape", async () => {
    assert.equal((await verifyAccountPlugin("github", { token: "t" }, {}, mockFetch)).accountLabel, "@veclyoner-ctrl");
    assert.equal((await verifyAccountPlugin("supabase", { projectUrl: "https://abc.supabase.co", anonKey: "anon" }, {}, mockFetch)).ok, true);
    assert.equal((await verifyAccountPlugin("chatgpt", { apiKey: "sk-test" }, {}, mockFetch)).ok, true);
    assert.equal((await verifyAccountPlugin("claude", { apiKey: "sk-ant-test" }, {}, mockFetch)).ok, true);
    assert.equal((await verifyAccountPlugin("chatgpt", {}, {}, mockFetch)).ok, false);
    assert.equal((await verifyAccountPlugin("supabase", { projectUrl: "https://evil.example.com", anonKey: "x" }, {}, mockFetch)).ok, false);
  });
  it("uses connected accounts in chat context", async () => {
    const creds = sanitizeAccountPluginCredentials({ github: { token: "t" }, supabase: { projectUrl: "https://abc.supabase.co", anonKey: "anon" }, chatgpt: { apiKey: "sk" }, claude: { apiKey: "sk-ant" }, gmail: { token: "no" } });
    assert.equal("gmail" in creds, false);
    const ctx = await gatherAccountPluginContext("veclyoner-ctrl/Omni repo aur supabase table profiles", ["github", "supabase", "chatgpt", "claude"], creds, {}, mockFetch);
    assert.match(ctx, /GitHub repo veclyoner-ctrl\/Omni/);
    assert.match(ctx, /Supabase table "profiles"/);
    assert.match(ctx, /ChatGPT \(OpenAI .*real jawab/);
    assert.match(ctx, /Claude \(Anthropic .*real jawab/);
    assert.ok(seen.some((s) => s.includes("api.openai.com/v1/chat/completions")));
    assert.ok(seen.some((s) => s.includes("api.anthropic.com/v1/messages")));
  });
  it("honest not-connected note without credentials", async () => {
    const ctx = await gatherAccountPluginContext("hello", ["chatgpt"], {}, {}, mockFetch);
    assert.match(ctx, /connected nahi hai/);
  });
});

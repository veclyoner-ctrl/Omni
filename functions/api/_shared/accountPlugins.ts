/**
 * Real "connect account, then use in chat" plugins (ChatGPT-connectors style):
 * GitHub, Supabase, ChatGPT (OpenAI) and Claude (Anthropic).
 *
 * Connect = the user's own credential is verified with a real provider API
 * call before anything is marked Connected. Use = when the plugin is
 * selected in chat, the prompt is answered/grounded by that same real API.
 * Credentials are supplied per-request by the signed-in user's browser
 * (or optional server env fallbacks) and are never stored in the repo,
 * never logged, and never returned by any endpoint.
 */
export const ACCOUNT_PLUGIN_IDS = ["github", "supabase", "chatgpt", "claude"] as const;
export type AccountPluginId = (typeof ACCOUNT_PLUGIN_IDS)[number];

export interface AccountPluginCredential {
  apiKey?: string;
  token?: string;
  projectUrl?: string;
  anonKey?: string;
  accountLabel?: string;
}

export interface AccountPluginEnv {
  OPENAI_API_KEY?: string;
  OPENAI_MODEL?: string;
  ANTHROPIC_API_KEY?: string;
  ANTHROPIC_MODEL?: string;
  GITHUB_TOKEN?: string;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string; GOOGLE_CLIENT_ID?: string; VITE_GOOGLE_CLIENT_ID?: string; SESSION_SECRET?: string;
  [key: string]: string | undefined;
}

export function isAccountPluginId(id: string): id is AccountPluginId {
  return (ACCOUNT_PLUGIN_IDS as readonly string[]).includes(id);
}

const clean = (v: unknown, max = 512): string =>
  typeof v === "string" ? v.trim().slice(0, max) : "";

export function sanitizeAccountPluginCredentials(
  raw: unknown
): Partial<Record<AccountPluginId, AccountPluginCredential>> {
  const out: Partial<Record<AccountPluginId, AccountPluginCredential>> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const src = raw as Record<string, unknown>;
  for (const id of ACCOUNT_PLUGIN_IDS) {
    const v = src[id];
    if (!v || typeof v !== "object" || Array.isArray(v)) continue;
    const c = v as Record<string, unknown>;
    const cred: AccountPluginCredential = {
      apiKey: clean(c.apiKey) || undefined,
      token: clean(c.token) || undefined,
      projectUrl: clean(c.projectUrl, 256) || undefined,
      anonKey: clean(c.anonKey) || undefined,
      accountLabel: clean(c.accountLabel, 120) || undefined,
    };
    if (cred.apiKey || cred.token || cred.projectUrl || cred.anonKey) out[id] = cred;
  }
  return out;
}

async function fetchJson(
  fetchFn: typeof fetch,
  url: string,
  init: RequestInit = {}
): Promise<{ ok: boolean; status: number; data: any }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetchFn(url, { ...init, signal: ctrl.signal });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

function supabaseBase(cred: AccountPluginCredential, env: AccountPluginEnv): string {
  const raw = clean(cred.projectUrl || env.SUPABASE_URL, 256).replace(/\/$/, "");
  try {
    const u = new URL(raw);
    // SSRF guard: only real Supabase project hosts.
    if (u.protocol !== "https:" || !u.hostname.endsWith(".supabase.co")) return "";
    return u.origin;
  } catch {
    return "";
  }
}

const ghHeaders = (token: string) => ({
  Accept: "application/vnd.github+json",
  "User-Agent": "Omni-Plugins",
  ...(token ? { Authorization: `Bearer ${token}` } : {}),
});

export interface AccountPluginVerifyResult {
  ok: boolean;
  pluginId: string;
  accountLabel?: string;
  error?: string;
}

export async function verifyAccountPlugin(
  pluginId: string,
  cred: AccountPluginCredential,
  env: AccountPluginEnv = {},
  fetchFn: typeof fetch = fetch
): Promise<AccountPluginVerifyResult> {
  const fail = (error: string): AccountPluginVerifyResult => ({ ok: false, pluginId, error });
  try {
    if (pluginId === "github") {
      const token = clean(cred.token || cred.apiKey || env.GITHUB_TOKEN);
      if (!token) return fail("GitHub token required. Create a token at github.com/settings/tokens, then connect.");
      const r = await fetchJson(fetchFn, "https://api.github.com/user", { headers: ghHeaders(token) });
      if (!r.ok || !r.data?.login) return fail("GitHub ne token accept nahi kiya. Token check karke dobara connect karein.");
      return { ok: true, pluginId, accountLabel: `@${r.data.login}` };
    }
    if (pluginId === "supabase") {
      const base = supabaseBase(cred, env);
      const anon = clean(cred.anonKey || cred.apiKey || env.SUPABASE_ANON_KEY);
      if (!base) return fail("Valid Supabase project URL dein, jaise https://your-project.supabase.co");
      if (!anon) return fail("Supabase anon (publishable) key required hai. Service-role key kabhi na dein.");
      const r = await fetchJson(fetchFn, `${base}/rest/v1/`, {
        headers: { apikey: anon, Authorization: `Bearer ${anon}` },
      });
      if (!r.ok) return fail("Supabase project/anon key verify nahi hua. URL aur anon key check karein.");
      return { ok: true, pluginId, accountLabel: new URL(base).hostname };
    }
    if (pluginId === "chatgpt") {
      const key = clean(cred.apiKey || env.OPENAI_API_KEY);
      if (!key) return fail("OpenAI API key required hai. platform.openai.com/api-keys se key bana kar connect karein.");
      const r = await fetchJson(fetchFn, "https://api.openai.com/v1/models", {
        headers: { Authorization: `Bearer ${key}` },
      });
      if (!r.ok) return fail("OpenAI ne API key accept nahi ki. Key check karke dobara connect karein.");
      const count = Array.isArray(r.data?.data) ? r.data.data.length : 0;
      return { ok: true, pluginId, accountLabel: count ? `OpenAI API (${count} models)` : "OpenAI API" };
    }
    if (pluginId === "claude") {
      const key = clean(cred.apiKey || env.ANTHROPIC_API_KEY);
      if (!key) return fail("Anthropic API key required hai. console.anthropic.com se key bana kar connect karein.");
      const r = await fetchJson(fetchFn, "https://api.anthropic.com/v1/models", {
        headers: { "x-api-key": key, "anthropic-version": "2023-06-01" },
      });
      if (!r.ok) return fail("Anthropic ne API key accept nahi ki. Key check karke dobara connect karein.");
      const count = Array.isArray(r.data?.data) ? r.data.data.length : 0;
      return { ok: true, pluginId, accountLabel: count ? `Claude API (${count} models)` : "Claude API" };
    }
    return fail("Unknown account plugin.");
  } catch {
    return fail("Provider tak pohanch nahi hua. Internet check karke dobara try karein.");
  }
}

async function githubContext(prompt: string, token: string, fetchFn: typeof fetch): Promise<string> {
  const repo = prompt.match(/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/);
  if (repo && !/supabase\.co/i.test(prompt)) {
    const r = await fetchJson(fetchFn, `https://api.github.com/repos/${repo[1]}/${repo[2]}`, { headers: ghHeaders(token) });
    if (!r.ok) return `GitHub: repo ${repo[1]}/${repo[2]} nahi mila ya access nahi hai (HTTP ${r.status}).`;
    const d = r.data;
    return `GitHub repo ${d.full_name}: ${d.description || ""} | stars ${d.stargazers_count}, forks ${d.forks_count}, open issues ${d.open_issues_count}, language ${d.language || "-"}, default branch ${d.default_branch}, updated ${d.updated_at}. URL: ${d.html_url}`;
  }
  if (/my repos|mere repos|meri repos|my repositories/i.test(prompt) && token) {
    const r = await fetchJson(fetchFn, "https://api.github.com/user/repos?per_page=8&sort=updated", { headers: ghHeaders(token) });
    if (!r.ok || !Array.isArray(r.data)) return "GitHub: connected account ke repos load nahi hue.";
    return "GitHub connected account ke recent repos:\n" + r.data.map((d: any) => `- ${d.full_name} (${d.private ? "private" : "public"}, stars ${d.stargazers_count}) ${d.html_url}`).join("\n");
  }
  const q = prompt.replace(/github|repo|search|find|dhundo|dikhao/gi, "").trim().slice(0, 80) || "omni";
  const r = await fetchJson(fetchFn, `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&per_page=5`, { headers: ghHeaders(token) });
  const items = Array.isArray(r.data?.items) ? r.data.items : [];
  if (!items.length) return `GitHub search "${q}" par koi repo nahi mila.`;
  return `GitHub search "${q}" results:\n` + items.map((d: any) => `- ${d.full_name}: ${d.description || ""} (stars ${d.stargazers_count}) ${d.html_url}`).join("\n");
}

async function supabaseContext(prompt: string, cred: AccountPluginCredential, env: AccountPluginEnv, fetchFn: typeof fetch): Promise<string> {
  const base = supabaseBase(cred, env);
  const anon = clean(cred.anonKey || cred.apiKey || env.SUPABASE_ANON_KEY);
  if (!base || !anon) return "Supabase connected nahi hai — pehle Plugins se apna project connect karein.";
  const table = prompt.match(/\btable\s+([A-Za-z_][A-Za-z0-9_]*)/i)?.[1] || prompt.match(/\bfrom\s+([A-Za-z_][A-Za-z0-9_]*)/i)?.[1];
  if (!table) return `Supabase project ${new URL(base).hostname} connected hai. Rows dekhne ke liye table ka naam likhein, jaise: supabase table profiles`;
  const r = await fetchJson(fetchFn, `${base}/rest/v1/${encodeURIComponent(table)}?select=*&limit=5`, {
    headers: { apikey: anon, Authorization: `Bearer ${anon}` },
  });
  if (!r.ok) return `Supabase table "${table}" read nahi hui (HTTP ${r.status}). Table naam aur RLS policy check karein.`;
  return `Supabase table "${table}" ki pehli rows (RLS ke andar, anon key):\n${JSON.stringify(r.data).slice(0, 3000)}`;
}

async function openAiContext(prompt: string, key: string, env: AccountPluginEnv, fetchFn: typeof fetch): Promise<string> {
  if (!key) return "ChatGPT connected nahi hai — pehle Plugins se OpenAI API key connect karein.";
  const model = clean(env.OPENAI_MODEL, 80) || "gpt-4o-mini";
  const r = await fetchJson(fetchFn, "https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model, max_tokens: 700, messages: [{ role: "user", content: prompt.slice(0, 4000) }] }),
  });
  const text = r.data?.choices?.[0]?.message?.content;
  if (!r.ok || typeof text !== "string" || !text.trim()) return "ChatGPT (OpenAI) se jawab nahi aaya. API key/quota check karein.";
  return `ChatGPT (OpenAI ${model}) ka real jawab:\n${text.trim().slice(0, 4000)}`;
}

async function claudeContext(prompt: string, key: string, env: AccountPluginEnv, fetchFn: typeof fetch): Promise<string> {
  if (!key) return "Claude connected nahi hai — pehle Plugins se Anthropic API key connect karein.";
  const model = clean(env.ANTHROPIC_MODEL, 80) || "claude-3-5-haiku-20241022";
  const r = await fetchJson(fetchFn, "https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "Content-Type": "application/json" },
    body: JSON.stringify({ model, max_tokens: 700, messages: [{ role: "user", content: prompt.slice(0, 4000) }] }),
  });
  const text = Array.isArray(r.data?.content) ? r.data.content.map((b: any) => b?.text || "").join("") : "";
  if (!r.ok || !text.trim()) return "Claude (Anthropic) se jawab nahi aaya. API key/quota/model check karein.";
  return `Claude (Anthropic ${model}) ka real jawab:\n${text.trim().slice(0, 4000)}`;
}

/**
 * For every selected account plugin, call its real API and return a labeled
 * context block for the chat model. Empty string when none are selected.
 */
export async function gatherAccountPluginContext(
  prompt: string,
  selectedPlugins: readonly string[] | undefined | null,
  credentials: Partial<Record<AccountPluginId, AccountPluginCredential>>,
  env: AccountPluginEnv = {},
  fetchFn: typeof fetch = fetch
): Promise<string> {
  const selected = new Set(selectedPlugins || []);
  const tasks: Array<Promise<string>> = [];
  if (selected.has("github")) tasks.push(githubContext(prompt, clean(credentials.github?.token || credentials.github?.apiKey || env.GITHUB_TOKEN), fetchFn));
  if (selected.has("supabase")) tasks.push(supabaseContext(prompt, credentials.supabase || {}, env, fetchFn));
  if (selected.has("chatgpt")) tasks.push(openAiContext(prompt, clean(credentials.chatgpt?.apiKey || env.OPENAI_API_KEY), env, fetchFn));
  if (selected.has("claude")) tasks.push(claudeContext(prompt, clean(credentials.claude?.apiKey || env.ANTHROPIC_API_KEY), env, fetchFn));
  if (!tasks.length) return "";
  const parts = await Promise.all(tasks.map((t) => t.catch(() => "")));
  const body = parts.filter(Boolean).join("\n\n");
  return body ? `Connected account plugin results (real API data — cite the source label, never invent beyond it):\n${body}` : "";
}

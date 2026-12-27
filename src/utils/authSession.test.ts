import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  OMNI_PENDING_PROFILE_SYNC_KEY,
  OMNI_SESSION_STORAGE_KEY,
  OMNI_USER_STORAGE_KEY,
  clearPendingProfileSync,
  clearPersistedSession,
  hasPendingProfileSync,
  isTokenUsable,
  loadPersistedSession,
  markPendingProfileSync,
  needsTokenRefresh,
  savePersistedSession,
  shouldClearSessionOnEvent,
  shouldRenderAuthModal,
} from "./authSession.ts";
import { onRequestPost as googleAuthPost } from "../../functions/api/auth/google.ts";
import { onRequestGet as healthGet } from "../../functions/api/health.ts";
import type { UserProfile } from "../types.ts";

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

const sampleUser: UserProfile = {
  id: "google-sub-123",
  name: "Ali Khan",
  email: "ali@example.com",
  avatarUrl: "https://lh3.googleusercontent.com/a/example",
  credits: 10000,
  createdAt: 1700000000000,
};

describe("Persistent login session & silent refresh", () => {
  it("restores signed-in session on boot and keeps it across reload even after 1h ID token expiry", () => {
    const storage = createMemoryStorage();
    const now = 1_700_000_000_000;
    const expiredAt = now - 60_000; // 1 minute past expiry

    savePersistedSession(sampleUser, "expired-google-id-token", expiredAt, storage, now - 3_600_000);

    const restored = loadPersistedSession(storage, now);
    assert.equal(restored.isSignedIn, true);
    assert.equal(restored.session?.profile.email, sampleUser.email);
    assert.equal(restored.hasUsableToken, false);
    assert.equal(restored.needsSilentRefresh, true);

    // Crucial: auth storage MUST NOT be wiped on load!
    assert.ok(storage.getItem(OMNI_SESSION_STORAGE_KEY));
    assert.ok(storage.getItem(OMNI_USER_STORAGE_KEY));
  });

  it("identifies usable token and triggers refresh within buffer window", () => {
    const now = 1_700_000_000_000;
    assert.equal(isTokenUsable("abc", now + 60_000, now), true);
    assert.equal(isTokenUsable("abc", now - 10, now), false);
    assert.equal(isTokenUsable("", now + 60_000, now), false);

    assert.equal(needsTokenRefresh(now + 2 * 60_000, now), true);
    assert.equal(needsTokenRefresh(now + 30 * 60_000, now), false);
  });

  it("falls back to persisted profile if session token entry is missing", () => {
    const storage = createMemoryStorage();
    storage.setItem(OMNI_USER_STORAGE_KEY, JSON.stringify(sampleUser));

    const restored = loadPersistedSession(storage, Date.now());
    assert.equal(restored.isSignedIn, true);
    assert.equal(restored.session?.profile.name, sampleUser.name);
    assert.equal(restored.needsSilentRefresh, true);
  });

  it("clears auth storage ONLY on explicit logout, never on transient errors or expiry", () => {
    assert.equal(shouldClearSessionOnEvent("logout"), true);
    assert.equal(shouldClearSessionOnEvent("token_expired"), false);
    assert.equal(shouldClearSessionOnEvent("network_error"), false);
    assert.equal(shouldClearSessionOnEvent("server_5xx"), false);
    assert.equal(shouldClearSessionOnEvent("auth_401"), false);

    const storage = createMemoryStorage();
    savePersistedSession(sampleUser, "tok", Date.now() + 3600_000, storage);
    clearPersistedSession(storage);
    assert.equal(storage.getItem(OMNI_SESSION_STORAGE_KEY), null);
    assert.equal(storage.getItem(OMNI_USER_STORAGE_KEY), null);
  });

  it("tracks pending background profile sync queue cleanly", () => {
    const storage = createMemoryStorage();
    assert.equal(hasPendingProfileSync("google-sub-123", storage), false);
    markPendingProfileSync("google-sub-123", storage);
    assert.ok(storage.getItem(OMNI_PENDING_PROFILE_SYNC_KEY));
    assert.equal(hasPendingProfileSync("google-sub-123", storage), true);
    assert.equal(hasPendingProfileSync("other-user", storage), false);
    clearPendingProfileSync(storage);
    assert.equal(hasPendingProfileSync("google-sub-123", storage), false);
  });

  it("never renders AuthModal while loading auth state or when already signed in", () => {
    assert.equal(shouldRenderAuthModal({ authReady: false, isSignedIn: false, authOpen: true }), false);
    assert.equal(shouldRenderAuthModal({ authReady: true, isSignedIn: true, authOpen: true }), false);
    assert.equal(shouldRenderAuthModal({ authReady: true, isSignedIn: false, authOpen: false }), false);
    assert.equal(shouldRenderAuthModal({ authReady: true, isSignedIn: false, authOpen: true }), true);
  });
});

describe("Auth UI boundaries (Logout only in Settings; no Login/Continue with Google when signed in)", () => {
  it("Sidebar has NO Logout button and opens Settings directly on signed-in profile click", () => {
    const sidebarSrc = fs.readFileSync(path.resolve("src/components/Sidebar.tsx"), "utf8");
    const codeOnly = sidebarSrc.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "");
    assert.doesNotMatch(codeOnly, /Log\s*out/i);
    assert.doesNotMatch(codeOnly, /onLogoutRequest/);
    assert.doesNotMatch(codeOnly, /profileMenuOpen/);
    assert.match(codeOnly, /onOpenSettings\(\)/);
    assert.match(codeOnly, /Install Omni/);
  });

  it("App header three-dot menu has NO Logout/Login, guards AuthModal, and passes overrideUser on pending image resume", () => {
    const appSrc = fs.readFileSync(path.resolve("src/App.tsx"), "utf8");
    assert.doesNotMatch(appSrc, /logoutConfirmOpen/);
    assert.doesNotMatch(appSrc, /<span>Logout<\/span>/);
    assert.doesNotMatch(appSrc, /<span>Login<\/span>/);
    assert.match(appSrc, /shouldRenderAuthModal\(/);
    assert.match(appSrc, /if \(!authReady\)/);
    assert.match(appSrc, /latestUserRef/);
    assert.match(appSrc, /lastSendRef\.current = "";/);
    assert.match(appSrc, /overrideUser/);
    assert.doesNotMatch(appSrc, /profile could not be synchronized/i);
  });

  it("SettingsView keeps Logout strictly inside the Account tab with user avatar, name, and email", () => {
    const settingsSrc = fs.readFileSync(path.resolve("src/components/SettingsView.tsx"), "utf8");
    const logoutMatches = settingsSrc.match(/<span>Logout<\/span>/g) ?? [];
    assert.equal(logoutMatches.length, 1, "Logout button must appear exactly once, inside Settings → Account");
    assert.match(settingsSrc, /user\.avatarUrl/);
    assert.match(settingsSrc, /user\.name/);
    assert.match(settingsSrc, /user\.email/);
    assert.doesNotMatch(settingsSrc, /tab !== "account"/);
  });

  it("MessageList hides Continue with Google button whenever isSignedIn is true", () => {
    const msgSrc = fs.readFileSync(path.resolve("src/components/MessageList.tsx"), "utf8");
    assert.match(msgSrc, /msg\.loginRequired\s*&&\s*!isSignedIn/);
  });
});

describe("Non-blocking Google Sign-In & Supabase profile sync", () => {
  const validGoogleInfo = () => ({
    iss: "https://accounts.google.com",
    aud: "omni-client-id.apps.googleusercontent.com",
    sub: "google-sub-veclyoner",
    email: "veclyoner@gmail.com",
    email_verified: true,
    name: "Veclyoner",
    picture: "https://lh3.googleusercontent.com/a/avatar",
    exp: String(Math.floor(Date.now() / 1000) + 3600),
  });

  const makeAuthReq = (body: string, contentType = "application/json") =>
    new Request("https://omni-98f.pages.dev/api/auth/google", {
      method: "POST",
      headers: {
        "Content-Type": contentType,
        Origin: "https://omni-98f.pages.dev",
      },
      body,
    });

  const baseEnv = {
    GOOGLE_CLIENT_ID: "omni-client-id.apps.googleusercontent.com",
    SUPABASE_URL: "https://example.supabase.co/rest/v1/",
    SUPABASE_SERVICE_ROLE_KEY: "test-service-role",
  };

  it("establishes signed-in session and reports synced when Supabase RPC succeeds", async () => {
    const resp = await googleAuthPost(
      { request: makeAuthReq(JSON.stringify({ credential: "valid-token" })), env: baseEnv },
      {
        fetchFn: (async (input: RequestInfo | URL) => {
          const url = String(input);
          if (url.includes("oauth2.googleapis.com/tokeninfo")) {
            return new Response(JSON.stringify(validGoogleInfo()), { status: 200 });
          }
          assert.ok(url.startsWith("https://example.supabase.co/rest/v1/rpc/ensure_new_user_allowances"));
          return new Response(JSON.stringify([{ is_new_user: false, created_at: "2026-01-01T00:00:00.000Z" }]), {
            status: 200,
          });
        }) as typeof fetch,
      }
    );
    assert.equal(resp.status, 200);
    const data = (await resp.json()) as Record<string, unknown>;
    const profile = data.profile as Record<string, unknown>;
    assert.equal(profile.email, "veclyoner@gmail.com");
    assert.equal(profile.profileSource, "supabase");
    assert.equal(data.profileSyncPending, false);
    assert.equal(data.profileSyncStatus, "synced");
  });

  it("falls back to direct omni_profiles upsert when RPC is missing (404)", async () => {
    let upsertCalled = false;
    const resp = await googleAuthPost(
      { request: makeAuthReq(JSON.stringify({ credential: "valid-token" })), env: baseEnv },
      {
        fetchFn: (async (input: RequestInfo | URL) => {
          const url = String(input);
          if (url.includes("oauth2.googleapis.com/tokeninfo")) {
            return new Response(JSON.stringify(validGoogleInfo()), { status: 200 });
          }
          if (url.includes("/rpc/ensure_new_user_allowances")) {
            return new Response(JSON.stringify({ message: "function not found" }), { status: 404 });
          }
          if (url.includes("/rest/v1/omni_profiles?on_conflict=user_id")) {
            upsertCalled = true;
            return new Response("", { status: 201 });
          }
          throw new Error("Unexpected URL: " + url);
        }) as typeof fetch,
      }
    );
    assert.equal(upsertCalled, true);
    assert.equal(resp.status, 200);
    const data = (await resp.json()) as Record<string, unknown>;
    assert.equal((data.profile as Record<string, unknown>).profileSource, "supabase");
    assert.equal(data.profileSyncPending, false);
  });

  it("still signs the user in (HTTP 200, NEVER 503 sync error) when Supabase returns 500 or times out", async () => {
    for (const mode of ["http_500", "timeout", "rls_403"] as const) {
      const resp = await googleAuthPost(
        { request: makeAuthReq(JSON.stringify({ credential: "valid-token" })), env: baseEnv },
        {
          fetchFn: (async (input: RequestInfo | URL) => {
            const url = String(input);
            if (url.includes("oauth2.googleapis.com/tokeninfo")) {
              return new Response(JSON.stringify(validGoogleInfo()), { status: 200 });
            }
            if (mode === "timeout") {
              const err = new Error("Aborted");
              err.name = "AbortError";
              throw err;
            }
            return new Response(JSON.stringify({ message: "sync failed" }), {
              status: mode === "rls_403" ? 403 : 500,
            });
          }) as typeof fetch,
        }
      );
      const raw = await resp.text();
      assert.equal(resp.status, 200, `Expected 200 for ${mode}, got ${resp.status}: ${raw}`);
      assert.ok(!/could not be synchronized/i.test(raw));
      const data = JSON.parse(raw) as Record<string, unknown>;
      const profile = data.profile as Record<string, unknown>;
      assert.equal(profile.email, "veclyoner@gmail.com");
      assert.equal(profile.id, "google-sub-veclyoner");
      assert.equal(profile.profileSource, "google-verified");
      assert.equal(data.profileSyncPending, true);
      assert.equal(data.profileSyncStatus, "pending_retry");
    }
  });

  it("still signs the user in when Supabase env is only partially configured", async () => {
    const resp = await googleAuthPost(
      {
        request: makeAuthReq(JSON.stringify({ credential: "valid-token" })),
        env: {
          GOOGLE_CLIENT_ID: "omni-client-id.apps.googleusercontent.com",
          SUPABASE_URL: "https://example.supabase.co",
        },
      },
      {
        fetchFn: (async () => new Response(JSON.stringify(validGoogleInfo()), { status: 200 })) as typeof fetch,
      }
    );
    assert.equal(resp.status, 200);
    const data = (await resp.json()) as Record<string, unknown>;
    assert.equal(data.profileSyncStatus, "skipped_partial_config");
    assert.equal(data.profileSyncPending, false);
  });

  it("rejects invalid Google token audience and accepts form-encoded credential bodies", async () => {
    const badAud = await googleAuthPost(
      { request: makeAuthReq(JSON.stringify({ credential: "bad-aud" })), env: baseEnv },
      {
        fetchFn: (async () =>
          new Response(JSON.stringify({ ...validGoogleInfo(), aud: "wrong-client" }), { status: 200 })) as typeof fetch,
      }
    );
    assert.equal(badAud.status, 401);

    const formOk = await googleAuthPost(
      {
        request: makeAuthReq("credential=valid-form-token", "application/x-www-form-urlencoded"),
        env: { GOOGLE_CLIENT_ID: "omni-client-id.apps.googleusercontent.com" },
      },
      {
        fetchFn: (async () => new Response(JSON.stringify(validGoogleInfo()), { status: 200 })) as typeof fetch,
      }
    );
    assert.equal(formOk.status, 200);
  });

  it("exposes non-secret profile sync diagnostics in /api/health", async () => {
    const resp = await healthGet({
      request: new Request("https://omni-98f.pages.dev/api/health"),
      env: {
        GOOGLE_CLIENT_ID: "omni-client-id.apps.googleusercontent.com",
        SUPABASE_URL: "https://example.supabase.co",
      },
    });
    assert.equal(resp.status, 200);
    const body = (await resp.json()) as { checks: Record<string, unknown> };
    assert.equal(body.checks.profileSyncMode, "non-blocking");
    assert.equal(body.checks.supabaseSync, "partial");
    assert.equal(body.checks.supabaseUrlValid, true);
    assert.ok(!JSON.stringify(body).includes("service-role"));
  });
});


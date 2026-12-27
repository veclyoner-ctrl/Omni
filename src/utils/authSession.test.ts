import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  OMNI_SESSION_STORAGE_KEY,
  OMNI_USER_STORAGE_KEY,
  clearPersistedSession,
  isTokenUsable,
  loadPersistedSession,
  needsTokenRefresh,
  savePersistedSession,
  shouldClearSessionOnEvent,
  shouldRenderAuthModal,
} from "./authSession.ts";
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

  it("App header three-dot menu has NO Logout/Login and AuthModal is guarded by shouldRenderAuthModal", () => {
    const appSrc = fs.readFileSync(path.resolve("src/App.tsx"), "utf8");
    assert.doesNotMatch(appSrc, /logoutConfirmOpen/);
    assert.doesNotMatch(appSrc, /<span>Logout<\/span>/);
    assert.doesNotMatch(appSrc, /<span>Login<\/span>/);
    assert.match(appSrc, /shouldRenderAuthModal\(/);
    assert.match(appSrc, /if \(!authReady\)/);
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

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  OMNI_INSTALLED_STORAGE_KEY,
  shouldShowTopInstallButton,
  shouldShowInstallOption,
  getInstallActionLabel,
  detectIOS,
  getManualInstallInstructions,
  executeInstallPrompt,
  detectStandaloneMode,
  readPersistedInstalledFlag,
  persistInstalledFlag,
  getInitialInstalledState,
} from "./pwaInstall.ts";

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

describe("Top blue Install button visibility (post-login flow)", () => {
  it("shows top blue Install button when logged in and NOT installed", () => {
    assert.equal(
      shouldShowTopInstallButton({ isInstalled: false, isLoggedIn: true }),
      true
    );
  });

  it("hides top blue Install button when installed or running standalone", () => {
    assert.equal(
      shouldShowTopInstallButton({ isInstalled: true, isLoggedIn: true }),
      false
    );
    assert.equal(
      shouldShowTopInstallButton({ isInstalled: true, isLoggedIn: false }),
      false
    );
  });

  it("does NOT show duplicate top Install button while logged out", () => {
    assert.equal(
      shouldShowTopInstallButton({ isInstalled: false, isLoggedIn: false }),
      false
    );
  });
});

describe("Install confirmation dialog prompt execution", () => {
  it("invokes deferred beforeinstallprompt and marks installed when accepted", async () => {
    let promptCalls = 0;
    const res = await executeInstallPrompt({
      prompt: async () => {
        promptCalls += 1;
      },
      userChoice: Promise.resolve({ outcome: "accepted" }),
    });
    assert.equal(promptCalls, 1);
    assert.equal(res.outcome, "accepted");
    assert.equal(res.isInstalled, true);
    // Once installed, top Install button must hide immediately
    assert.equal(
      shouldShowTopInstallButton({ isInstalled: res.isInstalled, isLoggedIn: true }),
      false
    );
  });

  it("keeps top Install button visible and does NOT fake installed when dismissed", async () => {
    let promptCalls = 0;
    const res = await executeInstallPrompt({
      prompt: async () => {
        promptCalls += 1;
      },
      userChoice: Promise.resolve({ outcome: "dismissed" }),
    });
    assert.equal(promptCalls, 1);
    assert.equal(res.outcome, "dismissed");
    assert.equal(res.isInstalled, false);
    assert.equal(
      shouldShowTopInstallButton({ isInstalled: res.isInstalled, isLoggedIn: true }),
      true
    );
  });

  it("returns real manual steps instead of faking success when no prompt is available", async () => {
    const iosUA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1";
    assert.equal(detectIOS(iosUA), true);
    const iosRes = await executeInstallPrompt(null, iosUA);
    assert.equal(iosRes.outcome, "manual");
    assert.equal(iosRes.isInstalled, false);
    assert.ok(iosRes.manualInstructions);
    assert.ok(
      iosRes.manualInstructions.steps.some((s) => /share/i.test(s)) &&
        iosRes.manualInstructions.steps.some((s) => /home screen/i.test(s))
    );

    const desktopUA = "Mozilla/5.0 (X11; Linux x86_64) Chrome/120.0.0.0 Safari/537.36";
    assert.equal(detectIOS(desktopUA), false);
    const deskRes = await executeInstallPrompt(null, desktopUA);
    assert.equal(deskRes.outcome, "manual");
    assert.equal(deskRes.isInstalled, false);
    assert.ok(
      deskRes.manualInstructions?.steps.some((s) => /install app/i.test(s))
    );
  });

  it("falls back to manual steps if deferred prompt throws", async () => {
    const res = await executeInstallPrompt({
      prompt: () => {
        throw new Error("prompt already used");
      },
    });
    assert.equal(res.outcome, "manual");
    assert.equal(res.isInstalled, false);
    assert.deepEqual(res.manualInstructions, getManualInstallInstructions());
  });
});

describe("Secondary Install/Uninstall visibility matrix", () => {
  it("keeps secondary menu visibility consistent with installed/auth state", () => {
    assert.equal(
      shouldShowInstallOption({ isInstalled: true, isLoggedIn: true }),
      false
    );
    assert.equal(
      shouldShowInstallOption({ isInstalled: true, isLoggedIn: false }),
      true
    );
    assert.equal(
      shouldShowInstallOption({ isInstalled: false, isLoggedIn: true }),
      true
    );
    assert.equal(
      shouldShowInstallOption({ isInstalled: false, isLoggedIn: false }),
      true
    );
    assert.equal(getInstallActionLabel(false), "Install Omni");
    assert.equal(getInstallActionLabel(true), "Uninstall Omni");
  });
});

describe("PWA installed state detection and persistence", () => {
  it("detects display-mode: standalone and navigator.standalone", () => {
    assert.equal(
      detectStandaloneMode({
        matchMedia: (q) => ({ matches: q === "(display-mode: standalone)" }),
        navigator: { standalone: false },
      }),
      true
    );
    assert.equal(
      detectStandaloneMode({
        matchMedia: () => ({ matches: false }),
        navigator: { standalone: true },
      }),
      true
    );
    assert.equal(
      detectStandaloneMode({
        matchMedia: () => ({ matches: false }),
        navigator: { standalone: false },
      }),
      false
    );
  });

  it("persists and clears the installed flag cleanly across install/logout transitions", () => {
    const storage = createMemoryStorage();
    assert.equal(
      getInitialInstalledState({
        env: { matchMedia: () => ({ matches: false }), navigator: {} },
        storage,
      }),
      false
    );
    assert.equal(
      shouldShowTopInstallButton({
        isInstalled: readPersistedInstalledFlag(storage),
        isLoggedIn: true,
      }),
      true
    );

    persistInstalledFlag(true, storage);
    assert.equal(storage.getItem(OMNI_INSTALLED_STORAGE_KEY), "1");
    assert.equal(
      shouldShowTopInstallButton({
        isInstalled: readPersistedInstalledFlag(storage),
        isLoggedIn: true,
      }),
      false
    );

    persistInstalledFlag(false, storage);
    assert.equal(storage.getItem(OMNI_INSTALLED_STORAGE_KEY), null);
    assert.equal(
      shouldShowTopInstallButton({
        isInstalled: readPersistedInstalledFlag(storage),
        isLoggedIn: true,
      }),
      true
    );
  });
});

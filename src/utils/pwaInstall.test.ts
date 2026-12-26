import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  OMNI_INSTALLED_STORAGE_KEY,
  shouldShowInstallOption,
  getInstallActionLabel,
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

describe("PWA Install/Uninstall visibility matrix", () => {
  it("hides Install/Uninstall when installed and logged in", () => {
    assert.equal(
      shouldShowInstallOption({ isInstalled: true, isLoggedIn: true }),
      false
    );
  });

  it("shows Install/Uninstall when installed and logged out", () => {
    assert.equal(
      shouldShowInstallOption({ isInstalled: true, isLoggedIn: false }),
      true
    );
  });

  it("shows Install/Uninstall when not installed and logged in", () => {
    assert.equal(
      shouldShowInstallOption({ isInstalled: false, isLoggedIn: true }),
      true
    );
  });

  it("shows Install/Uninstall when not installed and logged out", () => {
    assert.equal(
      shouldShowInstallOption({ isInstalled: false, isLoggedIn: false }),
      true
    );
  });

  it("returns appropriate action label for install state", () => {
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

  it("persists and clears the installed flag cleanly across login/logout transitions", () => {
    const storage = createMemoryStorage();
    assert.equal(
      getInitialInstalledState({
        env: { matchMedia: () => ({ matches: false }), navigator: {} },
        storage,
      }),
      false
    );

    // User is logged in, app not installed -> shown
    assert.equal(
      shouldShowInstallOption({
        isInstalled: readPersistedInstalledFlag(storage),
        isLoggedIn: true,
      }),
      true
    );

    // User accepts install / appinstalled fires -> hidden immediately while logged in
    persistInstalledFlag(true, storage);
    assert.equal(storage.getItem(OMNI_INSTALLED_STORAGE_KEY), "1");
    assert.equal(
      getInitialInstalledState({
        env: { matchMedia: () => ({ matches: false }), navigator: {} },
        storage,
      }),
      true
    );
    assert.equal(
      shouldShowInstallOption({ isInstalled: true, isLoggedIn: true }),
      false
    );

    // User logs out -> reappears
    assert.equal(
      shouldShowInstallOption({
        isInstalled: readPersistedInstalledFlag(storage),
        isLoggedIn: false,
      }),
      true
    );

    // User logs back in while still installed -> hidden again
    assert.equal(
      shouldShowInstallOption({
        isInstalled: readPersistedInstalledFlag(storage),
        isLoggedIn: true,
      }),
      false
    );

    // Uninstall clears persisted flag
    persistInstalledFlag(false, storage);
    assert.equal(storage.getItem(OMNI_INSTALLED_STORAGE_KEY), null);
    assert.equal(readPersistedInstalledFlag(storage), false);
  });
});

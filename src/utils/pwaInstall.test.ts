import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  OMNI_INSTALLED_STORAGE_KEY,
  OMNI_INSTALL_BANNER_DISMISSED_KEY,
  createPWAInstallStore,
  dismissInstallBanner,
  isInstallBannerDismissed,
  shouldShowInstallBanner,
  shouldShowTopInstallButton,
  shouldShowInstallOption,
  getInstallActionLabel,
  detectIOS,
  detectInAppBrowser,
  detectInstallEnvironment,
  getConciseInstallFallbackLine,
  getManualInstallInstructions,
  executeInstallPrompt,
  detectStandaloneMode,
  readPersistedInstalledFlag,
  persistInstalledFlag,
  getInitialInstalledState,
} from "./pwaInstall.ts";
import {
  OMNI_CANONICAL_MANIFEST,
  OMNI_CANONICAL_MANIFEST_JSON,
} from "./pwaManifest.ts";
import { onRequestGet as getManifestJson } from "../../functions/manifest.json.ts";
import { onRequestGet as getManifestWebmanifest } from "../../functions/manifest.webmanifest.ts";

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

describe("Global PWA install store state machine (early capture, OK gesture, installed/dismissed)", () => {
  it("captures early beforeinstallprompt, transitions to prompt_ready, and preserves prompt before OK", async () => {
    const storage = createMemoryStorage();
    const store = createPWAInstallStore({
      env: {
        matchMedia: () => ({ matches: false }),
        navigator: {
          standalone: false,
          userAgent: "Mozilla/5.0 (Linux; Android 14) Chrome/124.0.0.0 Mobile Safari/537.36",
        },
        isTopWindow: true,
      },
      storage,
    });

    assert.equal(store.getSnapshot().status, "idle");
    assert.equal(store.getSnapshot().hasNativePrompt, false);

    let promptCalls = 0;
    let resolveChoice!: (val: { outcome: string }) => void;
    const userChoice = new Promise<{ outcome: string }>((r) => {
      resolveChoice = r;
    });

    store.captureBeforeInstallPrompt({
      prompt: () => {
        promptCalls += 1;
      },
      userChoice,
    });

    assert.equal(store.getSnapshot().status, "prompt_ready");
    assert.equal(store.getSnapshot().hasNativePrompt, true);
    assert.equal(store.getSnapshot().isInstalled, false);

    // Calling prepareSheet keeps captured native prompt ready across auth/re-renders
    store.prepareSheet();
    assert.equal(store.getSnapshot().status, "prompt_ready");
    assert.equal(store.getSnapshot().hasNativePrompt, true);

    // Tapping "OK, Install" calls prompt() once immediately and enters "installing"
    const confirmPromise = store.confirmInstall();
    assert.equal(promptCalls, 1);
    assert.equal(store.getSnapshot().status, "installing");

    // Accepting transitions to "installed", persists flag, and hides Install CTA
    resolveChoice({ outcome: "accepted" });
    const result = await confirmPromise;
    assert.equal(result.outcome, "accepted");
    assert.equal(result.isInstalled, true);
    assert.equal(store.getSnapshot().status, "installed");
    assert.equal(store.getSnapshot().isInstalled, true);
    assert.equal(store.getSnapshot().hasNativePrompt, false);
    assert.equal(storage.getItem(OMNI_INSTALLED_STORAGE_KEY), "1");
    assert.equal(
      shouldShowTopInstallButton({ isInstalled: store.getSnapshot().isInstalled, isLoggedIn: true }),
      false
    );
    assert.equal(
      shouldShowInstallOption({ isInstalled: store.getSnapshot().isInstalled, isLoggedIn: true }),
      false
    );
  });

  it("handles dismissed prompt gracefully without faking installed", async () => {
    const storage = createMemoryStorage();
    const store = createPWAInstallStore({
      env: {
        matchMedia: () => ({ matches: false }),
        navigator: { standalone: false, userAgent: "Chrome/124" },
        isTopWindow: true,
      },
      storage,
    });

    let promptCalls = 0;
    store.captureBeforeInstallPrompt({
      prompt: () => {
        promptCalls += 1;
      },
      userChoice: Promise.resolve({ outcome: "dismissed" }),
    });

    const result = await store.confirmInstall();
    assert.equal(promptCalls, 1);
    assert.equal(result.outcome, "dismissed");
    assert.equal(result.isInstalled, false);
    assert.equal(store.getSnapshot().status, "dismissed");
    assert.equal(store.getSnapshot().isInstalled, false);
    assert.equal(storage.getItem(OMNI_INSTALLED_STORAGE_KEY), null);
    assert.equal(
      shouldShowTopInstallButton({ isInstalled: store.getSnapshot().isInstalled, isLoggedIn: true }),
      true
    );
  });

  it("handles appinstalled event and standalone mode cleanly", () => {
    const storage = createMemoryStorage();
    const store = createPWAInstallStore({
      env: {
        matchMedia: (q) => ({ matches: q === "(display-mode: standalone)" }),
        navigator: { standalone: false },
        isTopWindow: true,
      },
      storage,
    });

    assert.equal(store.getSnapshot().isStandalone, true);
    assert.equal(store.getSnapshot().isInstalled, true);
    assert.equal(store.getSnapshot().status, "installed");
    assert.equal(getInstallActionLabel(true, true), "Installed");
    assert.equal(getInstallActionLabel(true, false), "Open");
    assert.equal(getInstallActionLabel(false), "Install Omni");

    // Non-standalone store responds to appinstalled event transition
    const browserStore = createPWAInstallStore({
      env: {
        matchMedia: () => ({ matches: false }),
        navigator: { standalone: false },
        isTopWindow: true,
      },
      storage: createMemoryStorage(),
    });
    browserStore.captureBeforeInstallPrompt({ prompt: () => {} });
    assert.equal(browserStore.getSnapshot().hasNativePrompt, true);
    browserStore.markAppInstalled();
    assert.equal(browserStore.getSnapshot().isInstalled, true);
    assert.equal(browserStore.getSnapshot().status, "installed");
    assert.equal(browserStore.getSnapshot().hasNativePrompt, false);
  });
});

describe("Concise platform fallback and prompt execution", () => {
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
  });

  it("returns step-by-step Add to Home Screen on iOS Safari and concise fallback elsewhere", async () => {
    const iosUA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1";
    assert.equal(detectIOS(iosUA), true);
    const iosRes = await executeInstallPrompt(null, iosUA, {
      navigator: { userAgent: iosUA },
      isTopWindow: true,
    });
    assert.equal(iosRes.outcome, "manual");
    assert.equal(iosRes.isInstalled, false);
    assert.equal(iosRes.manualInstructions?.title, "Add to Home Screen");
    assert.equal(iosRes.manualInstructions?.steps.length, 3);
    assert.match(iosRes.fallbackMessage ?? "", /Share.*Add to Home Screen/i);

    const previewRes = await executeInstallPrompt(null, "Chrome/124", {
      navigator: { userAgent: "Chrome/124" },
      isTopWindow: false,
    });
    assert.equal(previewRes.outcome, "manual");
    assert.equal(previewRes.manualInstructions?.steps.length, 1);
    assert.match(previewRes.fallbackMessage ?? "", /Preview iframe blocks/i);

    const inAppUA = "Mozilla/5.0 (Linux; Android 13; wv) Instagram 300.0";
    assert.equal(detectInAppBrowser(inAppUA), true);
    assert.equal(
      detectInstallEnvironment({ navigator: { userAgent: inAppUA }, isTopWindow: true }),
      "in_app_browser"
    );
    assert.match(getConciseInstallFallbackLine("in_app_browser"), /Chrome or Safari/i);
  });

  it("remembers dismissible install banner dismissal and hides banner when installed", () => {
    const storage = createMemoryStorage();
    assert.equal(isInstallBannerDismissed(storage), false);
    assert.equal(shouldShowInstallBanner({ isInstalled: false, dismissed: false }), true);
    assert.equal(shouldShowInstallBanner({ isInstalled: true, dismissed: false }), false);

    dismissInstallBanner(storage);
    assert.equal(storage.getItem(OMNI_INSTALL_BANNER_DISMISSED_KEY), "1");
    assert.equal(isInstallBannerDismissed(storage), true);
    assert.equal(shouldShowInstallBanner({ isInstalled: false, dismissed: true }), false);
  });

  it("falls back cleanly if deferred prompt throws", async () => {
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

describe("Secondary Install/Open visibility matrix", () => {
  it("hides Install when installed/standalone and shows when not installed", () => {
    assert.equal(
      shouldShowInstallOption({ isInstalled: true, isLoggedIn: true }),
      false
    );
    assert.equal(
      shouldShowInstallOption({ isInstalled: true, isLoggedIn: false }),
      false
    );
    assert.equal(
      shouldShowInstallOption({ isInstalled: false, isLoggedIn: true }),
      true
    );
    assert.equal(
      shouldShowInstallOption({ isInstalled: false, isLoggedIn: false }),
      true
    );
  });
});

describe("PWA installed state detection, manifest, service worker & early entry setup", () => {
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

  it("persists and clears the installed flag cleanly across install transitions", () => {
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

  it("ships valid manifest, offline-capable SW, early main.tsx init, and unblocked server routes", () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.resolve("public/manifest.json"), "utf8")
    ) as {
      id: string;
      name: string;
      short_name: string;
      start_url: string;
      scope: string;
      display: string;
      icons: Array<{ src: string; sizes: string; purpose?: string }>;
    };
    assert.equal(manifest.name, "Omni");
    assert.ok(manifest.short_name.length <= 12);
    assert.equal(manifest.start_url, "/");
    assert.equal(manifest.scope, "/");
    assert.equal(manifest.display, "standalone");
    assert.ok(manifest.icons.some((i) => i.sizes === "192x192" && i.purpose === "any"));
    assert.ok(manifest.icons.some((i) => i.sizes === "512x512" && i.purpose === "any"));
    assert.ok(manifest.icons.some((i) => i.sizes === "512x512" && i.purpose === "maskable"));
    assert.ok(fs.existsSync(path.resolve("public/pwa-192x192.png")));
    assert.ok(fs.existsSync(path.resolve("public/pwa-512x512.png")));
    assert.ok(fs.existsSync(path.resolve("public/pwa-maskable-512x512.png")));
    assert.ok(fs.existsSync(path.resolve("public/offline.html")));

    const swSrc = fs.readFileSync(path.resolve("public/sw.js"), "utf8");
    assert.match(swSrc, /addEventListener\(["']fetch["']/);
    assert.match(swSrc, /offline\.html/);
    assert.match(swSrc, /CACHE_NAME\s*=\s*["']omni-pwa-v4-20261231["']/);
    assert.match(swSrc, /skipWaiting\(\)/);
    assert.match(swSrc, /clients\.claim\(\)/);
    assert.match(swSrc, /url\.pathname === "\/sw\.js"/);

    const mainSrc = fs.readFileSync(path.resolve("src/main.tsx"), "utf8");
    assert.match(mainSrc, /initPWAInstallGlobals\(\)/);

    const serverSrc = fs.readFileSync(path.resolve("server.ts"), "utf8");
    assert.match(serverSrc, /OMNI_CANONICAL_MANIFEST_JSON/);
    assert.match(serverSrc, /Service-Worker-Allowed/);
  });

  it("uses ONE canonical manifest everywhere, with existing public icons and zero stale icon paths", async () => {
    const html = fs.readFileSync(path.resolve("index.html"), "utf8");

    // 1. Exactly one manifest link in index.html pointing to /manifest.json
    const manifestLinks = html.match(/<link\b[^>]*rel=["']manifest["'][^>]*>/gi) ?? [];
    assert.equal(manifestLinks.length, 1);
    assert.match(manifestLinks[0], /href=["']\/manifest\.json["']/i);

    // 2. index.html icon links exist in public/
    const headIconMatches = [
      ...html.matchAll(/<link\b[^>]*rel=["'](?:icon|apple-touch-icon)["'][^>]*href=["']([^"']+)["'][^>]*>/gi),
    ];
    assert.ok(headIconMatches.length >= 2);
    for (const match of headIconMatches) {
      const assetPath = match[1].replace(/^\/+/, "");
      assert.ok(
        fs.existsSync(path.resolve("public", assetPath)),
        `Missing public icon asset referenced in index.html: ${match[1]}`
      );
    }

    // 3. Static manifests in public/ equal the canonical manifest identically
    const publicJsonRaw = fs.readFileSync(path.resolve("public/manifest.json"), "utf8");
    const publicWebmanifestRaw = fs.readFileSync(
      path.resolve("public/manifest.webmanifest"),
      "utf8"
    );
    assert.equal(publicJsonRaw, OMNI_CANONICAL_MANIFEST_JSON);
    assert.equal(publicWebmanifestRaw, OMNI_CANONICAL_MANIFEST_JSON);

    // 4. Pages Function routes serve identical manifest with application/manifest+json
    const fnJsonRes = await getManifestJson();
    const fnWebmanifestRes = await getManifestWebmanifest();
    assert.equal(fnJsonRes.status, 200);
    assert.equal(fnWebmanifestRes.status, 200);
    assert.match(fnJsonRes.headers.get("Content-Type") ?? "", /application\/manifest\+json/i);
    assert.match(
      fnWebmanifestRes.headers.get("Content-Type") ?? "",
      /application\/manifest\+json/i
    );
    assert.deepEqual(JSON.parse(await fnJsonRes.text()), OMNI_CANONICAL_MANIFEST);
    assert.deepEqual(JSON.parse(await fnWebmanifestRes.text()), OMNI_CANONICAL_MANIFEST);

    // 5. Every icon src in the served manifest exists in public/
    for (const icon of OMNI_CANONICAL_MANIFEST.icons) {
      const rel = icon.src.replace(/^\/+/, "");
      assert.ok(
        fs.existsSync(path.resolve("public", rel)),
        `Missing public icon file for manifest icon src: ${icon.src}`
      );
    }

    // 6. Zero stale icon directory references anywhere in index.html, public/, functions/, server.ts, or src/
    const staleIconPattern = new RegExp("\\/" + "icons\\/", "i");
    const filesToCheck: string[] = [
      path.resolve("index.html"),
      path.resolve("server.ts"),
    ];
    const collectFiles = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          collectFiles(full);
        } else if (/\.(ts|tsx|js|jsx|html|json|webmanifest|css)$/i.test(entry.name) || entry.name === "_headers") {
          filesToCheck.push(full);
        }
      }
    };
    collectFiles(path.resolve("public"));
    collectFiles(path.resolve("functions"));
    collectFiles(path.resolve("src"));

    for (const file of filesToCheck) {
      const content = fs.readFileSync(file, "utf8");
      assert.equal(
        staleIconPattern.test(content),
        false,
        `Found stale icon directory reference in ${path.relative(process.cwd(), file)}`
      );
    }
  });
});

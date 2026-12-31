export const OMNI_INSTALLED_STORAGE_KEY = "omniInstalled";
export const OMNI_INSTALL_BANNER_DISMISSED_KEY = "omni_install_banner_dismissed_v1";

export interface InstallVisibilityState {
  isInstalled: boolean;
  isLoggedIn: boolean;
}

export interface StandaloneEnvLike {
  matchMedia?: (query: string) => { matches: boolean };
  navigator?: { standalone?: boolean; userAgent?: string };
  location?: { protocol?: string; hostname?: string };
  isTopWindow?: boolean;
}

export interface BeforeInstallPromptLike {
  prompt: () => Promise<void> | void;
  userChoice?: Promise<{ outcome: string }>;
}

export interface ManualInstallInstructions {
  title: string;
  line: string;
  steps: string[];
}

export interface InstallPromptResult {
  outcome: "accepted" | "dismissed" | "manual";
  isInstalled: boolean;
  fallbackMessage?: string;
  manualInstructions?: ManualInstallInstructions;
}

export type InstallPromptStatus =
  | "idle"
  | "prompt_ready"
  | "installing"
  | "installed"
  | "dismissed"
  | "unavailable";

export type InstallEnvironment =
  | "standalone"
  | "preview_iframe"
  | "ios_safari"
  | "in_app_browser"
  | "browser";

export interface InstallStateSnapshot {
  status: InstallPromptStatus;
  hasNativePrompt: boolean;
  deferredPrompt: BeforeInstallPromptLike | null;
  isInstalled: boolean;
  isStandalone: boolean;
  environment: InstallEnvironment;
  fallbackMessage: string;
  serviceWorkerReady: boolean;
}

export type StorageReadLike = Pick<Storage, "getItem">;
export type StorageWriteLike = Pick<Storage, "setItem" | "removeItem">;

/**
 * Top blue "Install" button visibility rule:
 * - Hamesha HIDDEN (false): Install sirf sidebar + Settings mein, duplicate top button nahi
 * - Logged-in + installed / standalone => HIDDEN (false)
 * - Logged-out => HIDDEN (false)
 */
export function shouldShowTopInstallButton(state: InstallVisibilityState): boolean {
  void state; return false; // duplicate: Install sidebar + Settings mein hai
}

/**
 * Secondary menu / Settings Install CTA visibility rule:
 * - Installed or running standalone => hide Install (false)
 * - Not installed => show Install (true)
 */
export function shouldShowInstallOption(state: InstallVisibilityState): boolean {
  return !state.isInstalled;
}

export function isInstallBannerDismissed(storage?: StorageReadLike | null): boolean {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== "undefined"
        ? window.localStorage
        : null;
  if (!target) return false;
  try {
    return target.getItem(OMNI_INSTALL_BANNER_DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function dismissInstallBanner(storage?: StorageWriteLike | null): void {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== "undefined"
        ? window.localStorage
        : null;
  if (!target) return;
  try {
    target.setItem(OMNI_INSTALL_BANNER_DISMISSED_KEY, "1");
  } catch {
    // ignore storage errors
  }
}

export function shouldShowInstallBanner(input: {
  isInstalled: boolean;
  dismissed: boolean;
}): boolean {
  return !input.isInstalled && !input.dismissed;
}

export function getInstallActionLabel(
  isInstalled: boolean,
  isStandalone = false
): "Install Omni" | "Installed" | "Open" {
  if (!isInstalled) return "Install Omni";
  return isStandalone ? "Installed" : "Open";
}

export function detectIOS(userAgent?: string): boolean {
  const ua =
    userAgent ??
    (typeof navigator !== "undefined" ? navigator.userAgent : "");
  return /iphone|ipad|ipod/i.test(ua);
}

export function detectInAppBrowser(userAgent?: string): boolean {
  const ua =
    userAgent ??
    (typeof navigator !== "undefined" ? navigator.userAgent : "");
  return /\b(fban|fbav|instagram|micromessenger|whatsapp)\b|line\/|\bwv\b/i.test(ua);
}

export function detectStandaloneMode(env?: StandaloneEnvLike): boolean {
  const target =
    env ??
    (typeof window !== "undefined"
      ? {
          matchMedia:
            typeof window.matchMedia === "function"
              ? (q: string) => window.matchMedia(q)
              : undefined,
          navigator: window.navigator as { standalone?: boolean },
        }
      : undefined);

  if (!target) return false;
  try {
    if (target.matchMedia?.("(display-mode: standalone)").matches) {
      return true;
    }
  } catch {
    // ignore matchMedia errors
  }
  return Boolean(target.navigator?.standalone);
}

export function detectPreviewIframe(env?: StandaloneEnvLike): boolean {
  if (env && typeof env.isTopWindow === "boolean") {
    return !env.isTopWindow;
  }
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function detectInstallEnvironment(env?: StandaloneEnvLike): InstallEnvironment {
  if (detectStandaloneMode(env)) return "standalone";
  if (detectPreviewIframe(env)) return "preview_iframe";
  const ua = env?.navigator?.userAgent;
  if (detectInAppBrowser(ua)) return "in_app_browser";
  if (detectIOS(ua)) return "ios_safari";
  return "browser";
}

export function getConciseInstallFallbackLine(
  environment: InstallEnvironment
): string {
  switch (environment) {
    case "standalone":
      return "Omni is already installed on this device.";
    case "preview_iframe":
      return "Preview iframe blocks browser install prompts — open the live Omni site in a full browser tab to install.";
    case "ios_safari":
      return "Tap Safari's Share icon and choose Add to Home Screen.";
    case "in_app_browser":
      return "Open this page in Chrome or Safari to install Omni.";
    case "browser":
    default:
      return "Choose Install app from your browser's address bar or menu.";
  }
}

export function getManualInstallInstructions(
  userAgent?: string,
  env?: StandaloneEnvLike
): ManualInstallInstructions {
  const detectedEnv =
    env !== undefined
      ? detectInstallEnvironment(env)
      : detectIOS(userAgent)
        ? "ios_safari"
        : detectInAppBrowser(userAgent)
          ? "in_app_browser"
          : detectPreviewIframe()
            ? "preview_iframe"
            : "browser";

  if (detectedEnv === "ios_safari") {
    return {
      title: "Add to Home Screen",
      line: getConciseInstallFallbackLine("ios_safari"),
      steps: [
        "Tap the Share icon at the bottom of Safari.",
        "Scroll down and tap \"Add to Home Screen\".",
        "Tap \"Add\" in the top-right corner to finish.",
      ],
    };
  }

  const line = getConciseInstallFallbackLine(detectedEnv);
  return {
    title: "Install Omni",
    line,
    steps: [line],
  };
}

/**
 * Runs the real browser beforeinstallprompt flow synchronously in the user gesture.
 * Never fakes an "installed" state when dismissed or unavailable.
 */
export async function executeInstallPrompt(
  deferredPrompt: BeforeInstallPromptLike | null,
  userAgent?: string,
  env?: StandaloneEnvLike
): Promise<InstallPromptResult> {
  if (!deferredPrompt || typeof deferredPrompt.prompt !== "function") {
    const manualInstructions = getManualInstallInstructions(userAgent, env);
    return {
      outcome: "manual",
      isInstalled: false,
      fallbackMessage: manualInstructions.line,
      manualInstructions,
    };
  }

  try {
    // Invoke prompt() synchronously on the same user gesture before any await
    const promptCall = deferredPrompt.prompt();
    await promptCall;
    const choice = deferredPrompt.userChoice
      ? await deferredPrompt.userChoice
      : null;
    if (choice && choice.outcome === "accepted") {
      return { outcome: "accepted", isInstalled: true };
    }
    return { outcome: "dismissed", isInstalled: false };
  } catch {
    const manualInstructions = getManualInstallInstructions(userAgent, env);
    return {
      outcome: "manual",
      isInstalled: false,
      fallbackMessage: manualInstructions.line,
      manualInstructions,
    };
  }
}

export function readPersistedInstalledFlag(
  storage?: StorageReadLike | null
): boolean {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== "undefined"
        ? window.localStorage
        : null;
  if (!target) return false;
  try {
    return target.getItem(OMNI_INSTALLED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function persistInstalledFlag(
  installed: boolean,
  storage?: StorageWriteLike | null
): void {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== "undefined"
        ? window.localStorage
        : null;
  if (!target) return;
  try {
    if (installed) {
      target.setItem(OMNI_INSTALLED_STORAGE_KEY, "1");
    } else {
      target.removeItem(OMNI_INSTALLED_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getInitialInstalledState(deps?: {
  env?: StandaloneEnvLike;
  storage?: StorageReadLike | null;
}): boolean {
  return (
    detectStandaloneMode(deps?.env) || readPersistedInstalledFlag(deps?.storage)
  );
}

export interface PWAInstallStoreDeps {
  env?: StandaloneEnvLike;
  storage?: (StorageReadLike & StorageWriteLike) | null;
}

export interface PWAInstallStore {
  init: () => void;
  getSnapshot: () => InstallStateSnapshot;
  getServerSnapshot: () => InstallStateSnapshot;
  subscribe: (listener: () => void) => () => void;
  captureBeforeInstallPrompt: (event: BeforeInstallPromptLike) => void;
  markAppInstalled: () => void;
  prepareSheet: () => void;
  confirmInstall: () => Promise<InstallPromptResult>;
  markUninstalled: () => void;
}

interface EarlyOmniWindowGlobals {
  __omniDeferredInstallPrompt?: BeforeInstallPromptLike | null;
  __omniAppInstalled?: boolean;
}

export function createPWAInstallStore(deps?: PWAInstallStoreDeps): PWAInstallStore {
  const initialStandalone = detectStandaloneMode(deps?.env);
  const initialPersisted = readPersistedInstalledFlag(deps?.storage);
  const initialInstalled = initialStandalone || initialPersisted;
  const initialEnv = detectInstallEnvironment(deps?.env);

  let state: InstallStateSnapshot = {
    status: initialInstalled
      ? "installed"
      : initialEnv === "preview_iframe" ||
          initialEnv === "ios_safari" ||
          initialEnv === "in_app_browser"
        ? "unavailable"
        : "idle",
    hasNativePrompt: false,
    deferredPrompt: null,
    isInstalled: initialInstalled,
    isStandalone: initialStandalone,
    environment: initialEnv,
    fallbackMessage: getConciseInstallFallbackLine(initialEnv),
    serviceWorkerReady: false,
  };

  const serverSnapshot: InstallStateSnapshot = { ...state };
  const listeners = new Set<() => void>();
  let initialized = false;

  const notify = () => {
    listeners.forEach((listener) => {
      try {
        listener();
      } catch {
        // ignore subscriber errors
      }
    });
  };

  const updateState = (patch: Partial<InstallStateSnapshot>) => {
    state = { ...state, ...patch };
    notify();
  };

  const captureBeforeInstallPrompt = (event: BeforeInstallPromptLike) => {
    if (!event || typeof event.prompt !== "function") return;
    const standalone = detectStandaloneMode(deps?.env);
    const environment = detectInstallEnvironment(deps?.env);
    // Browser only fires beforeinstallprompt when app is NOT installed
    if (!standalone) {
      persistInstalledFlag(false, deps?.storage);
    }
    updateState({
      deferredPrompt: event,
      hasNativePrompt: true,
      isInstalled: standalone,
      isStandalone: standalone,
      environment,
      status: standalone ? "installed" : "prompt_ready",
      fallbackMessage: getConciseInstallFallbackLine(environment),
    });
  };

  const markAppInstalled = () => {
    const standalone = detectStandaloneMode(deps?.env);
    persistInstalledFlag(true, deps?.storage);
    if (typeof window !== "undefined") {
      const win = window as unknown as EarlyOmniWindowGlobals;
      win.__omniDeferredInstallPrompt = null;
      win.__omniAppInstalled = true;
    }
    updateState({
      deferredPrompt: null,
      hasNativePrompt: false,
      isInstalled: true,
      isStandalone: standalone,
      status: "installed",
      environment: standalone ? "standalone" : state.environment,
      fallbackMessage: getConciseInstallFallbackLine("standalone"),
    });
  };

  const markUninstalled = () => {
    persistInstalledFlag(false, deps?.storage);
    const standalone = detectStandaloneMode(deps?.env);
    const environment = detectInstallEnvironment(deps?.env);
    updateState({
      isInstalled: standalone,
      isStandalone: standalone,
      environment,
      status: standalone
        ? "installed"
        : state.deferredPrompt
          ? "prompt_ready"
          : "idle",
      fallbackMessage: getConciseInstallFallbackLine(environment),
    });
  };

  const prepareSheet = () => {
    const standalone = detectStandaloneMode(deps?.env);
    const environment = detectInstallEnvironment(deps?.env);
    if (standalone || state.isInstalled) {
      updateState({
        isInstalled: true,
        isStandalone: standalone,
        status: "installed",
        fallbackMessage: getConciseInstallFallbackLine("standalone"),
      });
      return;
    }
    if (state.deferredPrompt) {
      updateState({
        hasNativePrompt: true,
        status: "prompt_ready",
        environment,
        fallbackMessage: getConciseInstallFallbackLine(environment),
      });
      return;
    }
    updateState({
      hasNativePrompt: false,
      status: "unavailable",
      environment,
      fallbackMessage: getConciseInstallFallbackLine(environment),
    });
  };

  const confirmInstall = async (): Promise<InstallPromptResult> => {
    const activePrompt = state.deferredPrompt;
    const ua = deps?.env?.navigator?.userAgent;

    if (!activePrompt || typeof activePrompt.prompt !== "function") {
      const environment = detectInstallEnvironment(deps?.env);
      const fallbackMessage = getConciseInstallFallbackLine(environment);
      updateState({
        deferredPrompt: null,
        hasNativePrompt: false,
        status: "unavailable",
        environment,
        fallbackMessage,
      });
      return {
        outcome: "manual",
        isInstalled: state.isInstalled,
        fallbackMessage,
        manualInstructions: getManualInstallInstructions(ua, deps?.env),
      };
    }

    // IMPORTANT: Call prompt() synchronously inside the same user gesture!
    let promptPromise: Promise<void> | void;
    try {
      promptPromise = activePrompt.prompt();
    } catch {
      const environment = detectInstallEnvironment(deps?.env);
      const fallbackMessage = getConciseInstallFallbackLine(environment);
      updateState({
        deferredPrompt: null,
        hasNativePrompt: false,
        status: "unavailable",
        environment,
        fallbackMessage,
      });
      return {
        outcome: "manual",
        isInstalled: false,
        fallbackMessage,
        manualInstructions: getManualInstallInstructions(ua, deps?.env),
      };
    }

    // Consume this prompt event reference and transition cleanly to installing
    if (typeof window !== "undefined") {
      const win = window as unknown as EarlyOmniWindowGlobals;
      if (win.__omniDeferredInstallPrompt === activePrompt) {
        win.__omniDeferredInstallPrompt = null;
      }
    }
    updateState({
      deferredPrompt: null,
      hasNativePrompt: false,
      status: "installing",
    });

    try {
      await promptPromise;
      const choice = activePrompt.userChoice
        ? await activePrompt.userChoice
        : null;
      if (choice && choice.outcome === "accepted") {
        markAppInstalled();
        return { outcome: "accepted", isInstalled: true };
      }
      persistInstalledFlag(false, deps?.storage);
      updateState({
        isInstalled: false,
        status: "dismissed",
      });
      return { outcome: "dismissed", isInstalled: false };
    } catch {
      const environment = detectInstallEnvironment(deps?.env);
      const fallbackMessage = getConciseInstallFallbackLine(environment);
      updateState({
        isInstalled: false,
        status: "unavailable",
        environment,
        fallbackMessage,
      });
      return {
        outcome: "manual",
        isInstalled: false,
        fallbackMessage,
        manualInstructions: getManualInstallInstructions(ua, deps?.env),
      };
    }
  };

  const init = () => {
    if (initialized || typeof window === "undefined") return;
    initialized = true;

    const win = window as unknown as EarlyOmniWindowGlobals;
    if (win.__omniAppInstalled || detectStandaloneMode(deps?.env)) {
      markAppInstalled();
    } else if (win.__omniDeferredInstallPrompt) {
      captureBeforeInstallPrompt(win.__omniDeferredInstallPrompt);
    }

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const bip = e as unknown as BeforeInstallPromptLike;
      win.__omniDeferredInstallPrompt = bip;
      win.__omniAppInstalled = false;
      captureBeforeInstallPrompt(bip);
    };

    const onAppInstalled = () => {
      markAppInstalled();
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);

    if (typeof window.matchMedia === "function") {
      const mediaQuery = window.matchMedia("(display-mode: standalone)");
      const onDisplayModeChange = (e: MediaQueryListEvent) => {
        if (e.matches) {
          markAppInstalled();
        }
      };
      if (typeof mediaQuery.addEventListener === "function") {
        mediaQuery.addEventListener("change", onDisplayModeChange);
      } else if (typeof mediaQuery.addListener === "function") {
        mediaQuery.addListener(onDisplayModeChange);
      }
    }

    if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
      const hadSwController = !!navigator.serviceWorker.controller; let swReloaded = false; navigator.serviceWorker.addEventListener?.("controllerchange", () => { if (!hadSwController || swReloaded) return; swReloaded = true; window.location.reload(); }); navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .then((reg) => {
          if (reg && typeof reg.update === "function") {
            reg.update().catch(() => {});
          }
          updateState({ serviceWorkerReady: true }); if (typeof document !== "undefined" && typeof document.addEventListener === "function") { document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); }); }
        })
        .catch(() => {
          // ignore SW registration failure in unsupported/restricted environments
        });
    }
  };

  return {
    init,
    getSnapshot: () => state,
    getServerSnapshot: () => serverSnapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    captureBeforeInstallPrompt,
    markAppInstalled,
    prepareSheet,
    confirmInstall,
    markUninstalled,
  };
}

/**
 * Global singleton install store living OUTSIDE React components and auth state,
 * so deferred beforeinstallprompt is preserved across Gmail login and re-renders.
 */
export const pwaInstallStore = createPWAInstallStore();

export function initPWAInstallGlobals(): void {
  pwaInstallStore.init();
}

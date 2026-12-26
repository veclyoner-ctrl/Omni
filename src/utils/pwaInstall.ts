export const OMNI_INSTALLED_STORAGE_KEY = "omniInstalled";

export interface InstallVisibilityState {
  isInstalled: boolean;
  isLoggedIn: boolean;
}

export interface StandaloneEnvLike {
  matchMedia?: (query: string) => { matches: boolean };
  navigator?: { standalone?: boolean };
}

export interface BeforeInstallPromptLike {
  prompt: () => Promise<void> | void;
  userChoice?: Promise<{ outcome: string }>;
}

export interface ManualInstallInstructions {
  title: string;
  steps: string[];
}

export interface InstallPromptResult {
  outcome: "accepted" | "dismissed" | "manual";
  isInstalled: boolean;
  manualInstructions?: ManualInstallInstructions;
}

export type StorageReadLike = Pick<Storage, "getItem">;
export type StorageWriteLike = Pick<Storage, "setItem" | "removeItem">;

/**
 * Top blue "Install" button visibility rule:
 * - Logged-in + NOT installed => VISIBLE (true)
 * - Logged-in + installed / standalone => HIDDEN (false)
 * - Logged-out => HIDDEN (false) — keeps existing logged-out behavior without duplicate top buttons
 */
export function shouldShowTopInstallButton(state: InstallVisibilityState): boolean {
  return state.isLoggedIn && !state.isInstalled;
}

/**
 * Secondary menu/Settings Install/Uninstall visibility rule:
 * - Installed + logged in  => hidden (false)
 * - Installed + logged out => shown  (true)
 * - Not installed + logged in  => shown (true)
 * - Not installed + logged out => shown (true)
 */
export function shouldShowInstallOption(state: InstallVisibilityState): boolean {
  return !state.isInstalled || !state.isLoggedIn;
}

export function getInstallActionLabel(
  isInstalled: boolean
): "Install Omni" | "Uninstall Omni" {
  return isInstalled ? "Uninstall Omni" : "Install Omni";
}

export function detectIOS(userAgent?: string): boolean {
  const ua =
    userAgent ??
    (typeof navigator !== "undefined" ? navigator.userAgent : "");
  return /iphone|ipad|ipod/i.test(ua);
}

export function getManualInstallInstructions(
  userAgent?: string
): ManualInstallInstructions {
  if (detectIOS(userAgent)) {
    return {
      title: "Install Omni on iPhone / iPad",
      steps: [
        "Tap the Share button in Safari's toolbar.",
        "Scroll down and tap Add to Home Screen.",
        "Tap Add in the top-right corner to finish installing Omni.",
      ],
    };
  }
  return {
    title: "Install Omni from your browser",
    steps: [
      "Open your browser menu (⋮) or click the Install icon in the address bar.",
      "Select Install app or Add to Home screen.",
      "Confirm to add Omni to your device.",
    ],
  };
}

/**
 * Runs the real browser beforeinstallprompt flow when available.
 * NEVER fakes an "installed" state when dismissed or when no prompt is available.
 */
export async function executeInstallPrompt(
  deferredPrompt: BeforeInstallPromptLike | null,
  userAgent?: string
): Promise<InstallPromptResult> {
  if (!deferredPrompt || typeof deferredPrompt.prompt !== "function") {
    return {
      outcome: "manual",
      isInstalled: false,
      manualInstructions: getManualInstallInstructions(userAgent),
    };
  }

  try {
    await deferredPrompt.prompt();
    const choice = deferredPrompt.userChoice
      ? await deferredPrompt.userChoice
      : null;
    if (choice && choice.outcome === "accepted") {
      return { outcome: "accepted", isInstalled: true };
    }
    return { outcome: "dismissed", isInstalled: false };
  } catch {
    return {
      outcome: "manual",
      isInstalled: false,
      manualInstructions: getManualInstallInstructions(userAgent),
    };
  }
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

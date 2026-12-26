export const OMNI_INSTALLED_STORAGE_KEY = "omniInstalled";

export interface InstallVisibilityState {
  isInstalled: boolean;
  isLoggedIn: boolean;
}

export interface StandaloneEnvLike {
  matchMedia?: (query: string) => { matches: boolean };
  navigator?: { standalone?: boolean };
}

export type StorageReadLike = Pick<Storage, "getItem">;
export type StorageWriteLike = Pick<Storage, "setItem" | "removeItem">;

/**
 * Visibility rule:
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

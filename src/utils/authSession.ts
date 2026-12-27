import type { UserProfile } from "../types";

export const OMNI_SESSION_STORAGE_KEY = "omni_session_v1";
export const OMNI_USER_STORAGE_KEY = "omni_user_v1";

/** Refresh Google ID token silently when within this window of expiry. */
export const SILENT_REFRESH_BUFFER_MS = 5 * 60 * 1000;

export interface StoredAuthSession {
  profile: UserProfile;
  idToken: string;
  expiresAt: number;
  savedAt?: number;
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export interface RestoredSessionState {
  session: StoredAuthSession | null;
  isSignedIn: boolean;
  needsSilentRefresh: boolean;
  hasUsableToken: boolean;
}

function getDefaultStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function isTokenUsable(
  idToken: string | null | undefined,
  expiresAt: number | null | undefined,
  now = Date.now()
): boolean {
  return Boolean(
    typeof idToken === "string" &&
      idToken.trim().length > 0 &&
      typeof expiresAt === "number" &&
      Number.isFinite(expiresAt) &&
      expiresAt > now
  );
}

export function needsTokenRefresh(
  expiresAt: number | null | undefined,
  now = Date.now(),
  bufferMs = SILENT_REFRESH_BUFFER_MS
): boolean {
  if (typeof expiresAt !== "number" || !Number.isFinite(expiresAt)) return true;
  return expiresAt - now <= bufferMs;
}

/**
 * Restores a persisted session from localStorage WITHOUT ever clearing auth storage
 * on startup, transient errors, or short-lived Google ID token expiration.
 * Auth storage is cleared ONLY when the user explicitly clicks Logout in Settings.
 */
export function loadPersistedSession(
  storage?: StorageLike | null,
  now = Date.now()
): RestoredSessionState {
  const target = storage !== undefined ? storage : getDefaultStorage();
  if (!target) {
    return {
      session: null,
      isSignedIn: false,
      needsSilentRefresh: false,
      hasUsableToken: false,
    };
  }

  try {
    const rawSession = target.getItem(OMNI_SESSION_STORAGE_KEY);
    if (rawSession) {
      const parsed = JSON.parse(rawSession) as Partial<StoredAuthSession> | null;
      if (parsed && parsed.profile && parsed.profile.email) {
        const idToken = typeof parsed.idToken === "string" ? parsed.idToken : "";
        const expiresAt =
          typeof parsed.expiresAt === "number" && Number.isFinite(parsed.expiresAt)
            ? parsed.expiresAt
            : 0;
        const usable = isTokenUsable(idToken, expiresAt, now);
        return {
          session: {
            profile: parsed.profile,
            idToken,
            expiresAt,
            savedAt: typeof parsed.savedAt === "number" ? parsed.savedAt : now,
          },
          isSignedIn: true,
          needsSilentRefresh: !usable || needsTokenRefresh(expiresAt, now),
          hasUsableToken: usable,
        };
      }
    }

    // Fallback: if only profile survived, keep user signed in and silently refresh token
    const rawUser = target.getItem(OMNI_USER_STORAGE_KEY);
    if (rawUser) {
      const profile = JSON.parse(rawUser) as UserProfile | null;
      if (profile && profile.email) {
        return {
          session: {
            profile,
            idToken: "",
            expiresAt: 0,
            savedAt: now,
          },
          isSignedIn: true,
          needsSilentRefresh: true,
          hasUsableToken: false,
        };
      }
    }
  } catch {
    // Never wipe auth storage on JSON/storage read errors
  }

  return {
    session: null,
    isSignedIn: false,
    needsSilentRefresh: false,
    hasUsableToken: false,
  };
}

export function savePersistedSession(
  profile: UserProfile,
  idToken: string,
  expiresAt: number,
  storage?: StorageLike | null,
  now = Date.now()
): void {
  const target = storage !== undefined ? storage : getDefaultStorage();
  if (!target) return;
  try {
    const payload: StoredAuthSession = {
      profile,
      idToken,
      expiresAt,
      savedAt: now,
    };
    target.setItem(OMNI_SESSION_STORAGE_KEY, JSON.stringify(payload));
    target.setItem(OMNI_USER_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Clears auth storage ONLY on explicit user Logout.
 */
export function clearPersistedSession(storage?: StorageLike | null): void {
  const target = storage !== undefined ? storage : getDefaultStorage();
  if (!target) return;
  try {
    target.removeItem(OMNI_SESSION_STORAGE_KEY);
    target.removeItem(OMNI_USER_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Policy guard: never wipe stored session on transient network, 5xx, token expiry,
 * or background refresh failures — only on explicit user logout.
 */
export function shouldClearSessionOnEvent(
  event: "logout" | "token_expired" | "network_error" | "server_5xx" | "auth_401"
): boolean {
  return event === "logout";
}

/**
 * Login modal guard: NEVER show login modal while restoring auth state or when already signed in.
 */
export function shouldRenderAuthModal(input: {
  authReady: boolean;
  isSignedIn: boolean;
  authOpen: boolean;
}): boolean {
  return input.authReady && !input.isSignedIn && input.authOpen;
}

export const OMNI_PENDING_PROFILE_SYNC_KEY = "omni_profile_sync_pending_v1";

export function markPendingProfileSync(userId: string, storage?: StorageLike | null): void {
  const target = storage !== undefined ? storage : getDefaultStorage();
  if (!target || !userId) return;
  try {
    target.setItem(
      OMNI_PENDING_PROFILE_SYNC_KEY,
      JSON.stringify({ userId, queuedAt: Date.now() })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function hasPendingProfileSync(userId?: string | null, storage?: StorageLike | null): boolean {
  const target = storage !== undefined ? storage : getDefaultStorage();
  if (!target) return false;
  try {
    const raw = target.getItem(OMNI_PENDING_PROFILE_SYNC_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { userId?: string } | null;
    if (!parsed?.userId) return false;
    return userId ? parsed.userId === userId : true;
  } catch {
    return false;
  }
}

export function clearPendingProfileSync(storage?: StorageLike | null): void {
  const target = storage !== undefined ? storage : getDefaultStorage();
  if (!target) return;
  try {
    target.removeItem(OMNI_PENDING_PROFILE_SYNC_KEY);
  } catch {
    // Ignore storage errors
  }
}


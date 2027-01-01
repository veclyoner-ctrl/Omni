import React, { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { GoogleGIcon, OmniLogo } from "./OmniLogo";

interface GoogleCredentialResponse {
  credential?: string;
}

interface GoogleIdentityAccountsId {
  initialize: (config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
    context?: "signin" | "signup" | "use";
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      theme?: "outline" | "filled_blue" | "filled_black";
      size?: "large" | "medium" | "small";
      text?: "signin_with" | "signup_with" | "continue_with" | "signin";
      shape?: "rectangular" | "pill" | "circle" | "square";
      logo_alignment?: "left" | "center";
      width?: number | string;
    }
  ) => void;
  disableAutoSelect?: () => void;
  prompt?: () => void;
}

declare global {
  interface Window {
    google?: any;
  }
}

interface AuthModalProps {
  open: boolean;
  reason?: string;
  onClose: () => void;
  onSuccess: (credential: string) => Promise<void>;
  autoPrompt?: boolean;
}

const GOOGLE_CLIENT_ID = (
  import.meta.env.VITE_GOOGLE_CLIENT_ID || ""
).trim();

export function AuthModal({ open, reason, onClose, onSuccess, autoPrompt = false }: AuthModalProps) {
  const buttonContainerRef = useRef<HTMLDivElement>(null);
  const [gsiReady, setGsiReady] = useState(false);
  const [scriptFailed, setScriptFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(""); const [clientId, setClientId] = useState(GOOGLE_CLIENT_ID);
  const onSuccessRef = useRef(onSuccess);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onSuccessRef.current = onSuccess;
    onCloseRef.current = onClose;
  }, [onSuccess, onClose]); useEffect(() => { if (!open || clientId) return; let cancelled = false; fetch("/api/auth/config").then((r) => r.json()).then((d) => { if (!cancelled && d?.googleClientId) setClientId(String(d.googleClientId).trim()); }).catch(() => {}); return () => { cancelled = true; }; }, [open, clientId]);

  useEffect(() => {
    if (!open) {
      setError("");
      setLoading(false);
      return;
    }
    if (!clientId) return;

    let cancelled = false;
    let attempts = 0;

    const tryInit = () => {
      if (cancelled) return true;
      const gsi = window.google?.accounts?.id;
      const container = buttonContainerRef.current;
      if (!gsi || !container) return false;

      try {
        gsi.initialize({
          client_id: clientId,
          callback: async (response: GoogleCredentialResponse) => {
            if (!response.credential) {
              setError("Google did not return a sign-in credential. Please try again.");
              return;
            }
            setError("");
            setLoading(true);
            try {
              await onSuccessRef.current(response.credential);
              onCloseRef.current();
            } catch (err) {
              const message =
                err instanceof Error && err.message
                  ? err.message
                  : "Could not verify Google sign-in right now. Please try again.";
              setError(message);
            } finally {
              setLoading(false);
            }
          },
          auto_select: autoPrompt,
          cancel_on_tap_outside: true,
          context: "signin",
        });

        container.innerHTML = "";
        gsi.renderButton(container, {
          theme: "filled_blue",
          size: "large",
          text: "continue_with",
          shape: "pill",
          logo_alignment: "left",
          width: Math.min(320, Math.max(240, container.clientWidth || 300)),
        });
        if (autoPrompt) gsi.prompt?.();
        setGsiReady(true);
        setScriptFailed(false);
        return true;
      } catch {
        setScriptFailed(true);
        return true;
      }
    };

    if (tryInit()) return;

    const timer = window.setInterval(() => {
      attempts += 1;
      if (tryInit()) {
        window.clearInterval(timer);
      } else if (attempts >= 40) {
        window.clearInterval(timer);
        if (!cancelled) setScriptFailed(true);
      }
    }, 150);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [open, autoPrompt, clientId]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="omni-auth-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 shadow-xl animate-omni-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <OmniLogo className="w-8 h-8 shrink-0" />
            <span className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Omni
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in"
            className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <h2
          id="omni-auth-title"
          className="text-xl font-semibold text-zinc-900 dark:text-zinc-100"
        >
          Continue to Omni
        </h2>
        <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
          {reason || "Sign in with Google to create or edit images, upload files, and use tools."}
        </p>

        <div className="mt-6 space-y-3">
          {!clientId ? (
            <>
              <button
                type="button"
                disabled
                className="w-full flex items-center justify-center gap-2.5 px-4 py-3 rounded-full bg-blue-600/60 text-white text-sm font-medium cursor-not-allowed"
              >
                <GoogleGIcon className="w-4 h-4 bg-white rounded-full p-0.5 shrink-0" />
                <span>Continue with Google</span>
              </button>
              <p className="text-xs text-center text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 rounded-xl px-3 py-2">
                Google sign-in abhi available nahi hai. Thodi der baad dobara try karein; text chat baghair login free chalti rahegi.
              </p>
            </>
          ) : (
            <>
              <div className="flex flex-col items-center justify-center min-h-[44px]">
                <div
                  ref={buttonContainerRef}
                  className="flex justify-center w-full"
                />
                {!gsiReady && !scriptFailed && (
                  <button
                    type="button"
                    disabled
                    className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-full bg-blue-600 text-white text-sm font-medium opacity-80"
                  >
                    <GoogleGIcon className="w-4 h-4 bg-white rounded-full p-0.5 shrink-0" />
                    <span>Loading Google Sign-In...</span>
                  </button>
                )}
                {scriptFailed && (
                  <p className="text-xs text-center text-red-600 dark:text-red-400 mt-2">
                    Could not load Google Sign-In. Please check your connection or disable script blockers and try again.
                  </p>
                )}
              </div>
              {loading && (
                <p className="text-xs text-center text-blue-600 dark:text-blue-400">
                  Verifying your Google account...
                </p>
              )}
            </>
          )}

          {error && (
            <p className="text-xs text-center text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          <p className="text-xs text-center text-zinc-500 dark:text-zinc-400">
            Plain text chat stays free without login. Omni never asks for your password.
          </p>
        </div>
      </div>
    </div>
  );
}

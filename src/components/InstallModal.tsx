import React, { useEffect, useRef } from "react";
import { Check, Loader2, PlusSquare, Share } from "lucide-react";
import { OmniLogo } from "./OmniLogo";
import {
  getManualInstallInstructions,
  type InstallPromptResult,
  type InstallStateSnapshot,
} from "../utils/pwaInstall";

interface InstallModalProps {
  open: boolean;
  installState: InstallStateSnapshot;
  onClose: () => void;
  onConfirmInstall: () => Promise<InstallPromptResult>;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function InstallModal({
  open,
  installState,
  onClose,
  onConfirmInstall,
}: InstallModalProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const primaryBtnRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const isInstalling = installState.status === "installing";
  const isInstalled = installState.status === "installed" || installState.isInstalled;
  const isDismissed = installState.status === "dismissed";
  const hasNativePrompt =
    !isInstalled && !isDismissed && installState.hasNativePrompt;

  useEffect(() => {
    if (!open) {
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === "function") {
        previousFocusRef.current.focus();
      }
      previousFocusRef.current = null;
      return;
    }

    previousFocusRef.current =
      typeof document !== "undefined" && document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const focusTimer = window.setTimeout(() => {
      primaryBtnRef.current?.focus();
    }, 0);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (!isInstalling) {
          e.preventDefault();
          onClose();
        }
        return;
      }
      if (e.key !== "Tab") return;

      const container = sheetRef.current;
      if (!container) return;
      const focusables = Array.from(
        container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter((el) => el.offsetParent !== null || container.contains(el));

      if (focusables.length === 0) {
        e.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;

      if (e.shiftKey) {
        if (active === first || !container.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (active === last || !container.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, isInstalling, onClose]);

  useEffect(() => {
    if (open && (isInstalled || isDismissed)) {
      primaryBtnRef.current?.focus();
    }
  }, [open, isInstalled, isDismissed]);

  if (!open) return null;

  const handleConfirm = () => {
    if (isInstalling) return;
    // Invoke synchronously inside this click gesture so browser preserves user activation
    void onConfirmInstall();
  };

  const isIosManual =
    !isInstalled && !hasNativePrompt && !isInstalling && installState.environment === "ios_safari";
  const iosSteps = isIosManual
    ? getManualInstallInstructions("iPhone Safari", {
        navigator: { userAgent: "iPhone Safari" },
        isTopWindow: true,
      }).steps
    : [];

  let description =
    "Add Omni to your device for faster launch and a clean full-screen experience.";
  if (isInstalled) {
    description = "Omni is installed on this device and ready to launch anytime.";
  } else if (isDismissed) {
    description = "Install canceled. You can install Omni anytime from the menu.";
  } else if (isIosManual) {
    description = "Follow these quick steps in Safari to add Omni to your Home Screen:";
  } else if (!hasNativePrompt && !isInstalling) {
    description = installState.fallbackMessage;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-[2px] sm:p-4"
      onClick={() => {
        if (!isInstalling) onClose();
      }}
    >
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="omni-install-dialog-title"
        aria-describedby="omni-install-dialog-desc"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-[28px] sm:rounded-3xl bg-[#171717] text-zinc-100 border-t sm:border border-zinc-800/90 shadow-2xl px-6 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-6 animate-omni-sheet"
      >
        <div
          aria-hidden="true"
          className="sm:hidden w-10 h-1 rounded-full bg-zinc-700/80 mx-auto mb-5"
        />

        <div className="flex flex-col items-center text-center">
          <div className="relative flex items-center justify-center w-14 h-14 rounded-2xl bg-zinc-900 border border-zinc-800 shadow-lg shadow-blue-600/15">
            <OmniLogo className="w-10 h-10" />
            {isInstalled && (
              <span className="absolute -bottom-1.5 -right-1.5 w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center ring-2 ring-[#171717]">
                <Check className="w-3.5 h-3.5 stroke-[2.75]" />
              </span>
            )}
          </div>

          <h2
            id="omni-install-dialog-title"
            className="mt-4 text-xl font-semibold tracking-tight text-white"
          >
            {isInstalled ? "Omni Installed" : isIosManual ? "Add to Home Screen" : "Install Omni"}
          </h2>

          <p
            id="omni-install-dialog-desc"
            className="mt-2 text-sm text-zinc-400 leading-relaxed max-w-xs"
          >
            {description}
          </p>

          {isIosManual && iosSteps.length > 0 && (
            <ol className="mt-4 w-full space-y-2.5 text-left">
              {iosSteps.map((step, idx) => (
                <li
                  key={step}
                  className="flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900/80 px-3.5 py-2.5 text-[13.5px] text-zinc-200"
                >
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-600/20 text-xs font-semibold text-blue-400 tabular-nums">
                    {idx + 1}
                  </span>
                  <span className="flex-1 leading-snug">{step}</span>
                  {idx === 0 && <Share className="w-4 h-4 text-blue-400 shrink-0" />}
                  {idx === 1 && <PlusSquare className="w-4 h-4 text-blue-400 shrink-0" />}
                </li>
              ))}
            </ol>
          )}
        </div>

        <div className="mt-6 flex flex-col-reverse sm:flex-row items-stretch gap-2.5">
          {isInstalled || isDismissed || (!hasNativePrompt && !isInstalling) ? (
            <button
              ref={primaryBtnRef}
              type="button"
              onClick={onClose}
              className="w-full min-h-[48px] px-5 py-3 rounded-full text-[15px] font-semibold bg-blue-600 text-white hover:bg-blue-500 active:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 transition-colors cursor-pointer"
            >
              {isInstalled || isDismissed ? "Done" : "Got it"}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                disabled={isInstalling}
                className="w-full sm:flex-1 min-h-[48px] px-5 py-3 rounded-full text-[15px] font-medium text-zinc-300 bg-zinc-800/90 hover:bg-zinc-800 active:bg-zinc-700 border border-zinc-700/70 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-400 transition-colors cursor-pointer"
              >
                Not now
              </button>
              <button
                ref={primaryBtnRef}
                type="button"
                onClick={handleConfirm}
                disabled={isInstalling}
                className="w-full sm:flex-1 min-h-[48px] px-5 py-3 rounded-full text-[15px] font-semibold bg-blue-600 text-white hover:bg-blue-500 active:bg-blue-700 disabled:opacity-75 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {isInstalling ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Installing...</span>
                  </>
                ) : (
                  <span>OK, Install</span>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

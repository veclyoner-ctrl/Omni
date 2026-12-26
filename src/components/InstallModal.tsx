import React, { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import type { InstallPromptResult, ManualInstallInstructions } from "../utils/pwaInstall";

interface InstallModalProps {
  open: boolean;
  onClose: () => void;
  onConfirmInstall: () => Promise<InstallPromptResult>;
}

export function InstallModal({
  open,
  onClose,
  onConfirmInstall,
}: InstallModalProps) {
  const [busy, setBusy] = useState(false);
  const [manualInfo, setManualInfo] = useState<ManualInstallInstructions | null>(null);
  const installBtnRef = useRef<HTMLButtonElement>(null);
  const gotItBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) {
      setBusy(false);
      setManualInfo(null);
      return;
    }
    const timer = window.setTimeout(() => {
      installBtnRef.current?.focus();
    }, 0);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (manualInfo) {
      gotItBtnRef.current?.focus();
    }
  }, [manualInfo]);

  if (!open) return null;

  const handleInstallClick = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await onConfirmInstall();
      if (result.outcome === "manual" && result.manualInstructions) {
        setManualInfo(result.manualInstructions);
      } else {
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[1px] px-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="omni-install-dialog-title"
        aria-describedby="omni-install-dialog-desc"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xl p-6 animate-omni-in"
      >
        {manualInfo ? (
          <>
            <h2
              id="omni-install-dialog-title"
              className="text-lg font-semibold text-zinc-900 dark:text-zinc-100"
            >
              {manualInfo.title}
            </h2>
            <p
              id="omni-install-dialog-desc"
              className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400"
            >
              Follow these steps to add Omni as an app on this device:
            </p>
            <ol className="mt-3 space-y-2 text-sm text-zinc-800 dark:text-zinc-200 list-decimal pl-5">
              {manualInfo.steps.map((step, idx) => (
                <li key={idx} className="leading-snug">
                  {step}
                </li>
              ))}
            </ol>
            <div className="mt-6 flex justify-end">
              <button
                ref={gotItBtnRef}
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-full text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 transition-colors cursor-pointer"
              >
                Got it
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <Download className="w-4.5 h-4.5" />
              </div>
              <h2
                id="omni-install-dialog-title"
                className="text-lg font-semibold text-zinc-900 dark:text-zinc-100"
              >
                Install Omni?
              </h2>
            </div>
            <p
              id="omni-install-dialog-desc"
              className="mt-3 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed"
            >
              Install Omni as an app on your device for faster access and a clean standalone window.
            </p>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="px-4 py-2 rounded-full text-sm font-medium text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                ref={installBtnRef}
                type="button"
                onClick={handleInstallClick}
                disabled={busy}
                className="px-4 py-2 rounded-full text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 active:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {busy ? "Installing..." : "Install"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

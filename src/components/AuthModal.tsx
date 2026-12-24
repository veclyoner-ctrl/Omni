import React, { useState } from "react";
import { X } from "lucide-react";
import { GoogleGIcon, OmniLogo } from "./OmniLogo";

interface AuthModalProps {
  open: boolean;
  reason?: string;
  onClose: () => void;
  onSuccess: (email: string, name: string) => Promise<void>;
}

export function AuthModal({ open, reason, onClose, onSuccess }: AuthModalProps) {
  const [step, setStep] = useState<"button" | "account">("button");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      setError("Please enter a valid Google email address.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      await onSuccess(cleanEmail, name.trim());
      setStep("button");
      setEmail("");
      setName("");
      onClose();
    } catch {
      setError("Could not sign in right now. Please try again.");
    } finally {
      setLoading(false);
    }
  };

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
          Sign in to Omni
        </h2>
        <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
          {reason || "Keep your chats, images, library, and 10,000 free credits synced."}
        </p>

        {step === "button" ? (
          <div className="mt-6 space-y-3">
            <button
              type="button"
              onClick={() => setStep("account")}
              className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm font-medium text-zinc-900 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800/70 transition-colors cursor-pointer"
            >
              <GoogleGIcon className="w-5 h-5" />
              <span>Continue with Google</span>
            </button>
            <p className="text-xs text-center text-zinc-500 dark:text-zinc-400">
              Omni never asks for your Gmail password.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
            <div>
              <label
                htmlFor="omni-google-email"
                className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
              >
                Google email
              </label>
              <input
                id="omni-google-email"
                type="email"
                required
                autoFocus
                placeholder="you@gmail.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
            </div>
            <div>
              <label
                htmlFor="omni-google-name"
                className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
              >
                Display name (optional)
              </label>
              <input
                id="omni-google-name"
                type="text"
                placeholder="Your name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
            </div>
            {error && (
              <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
            )}
            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <GoogleGIcon className="w-4 h-4 bg-white rounded-full p-0.5" />
              <span>{loading ? "Connecting..." : "Continue"}</span>
            </button>
            <p className="text-xs text-center text-zinc-500 dark:text-zinc-400">
              No password required. Email only identifies your Omni profile.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}

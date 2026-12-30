import React, { useState } from "react";
import { loadPersistedSession } from "../utils/authSession";

type JazzCashDetails = {
  amount: number;
  currency: string;
  accountName: string;
  accountNumber: string;
};

// The JazzCash number is never in the frontend bundle. It is fetched
// from the private backend env only after a signed-in user starts payment.
export default function JazzCashPayment() {
  const [details, setDetails] = useState<JazzCashDetails | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  async function startPayment() {
    setLoading(true);
    setError("");
    try {
      const token = loadPersistedSession()?.idToken;
      const res = await fetch("/api/jazzcash-payment", {
        method: "POST",
        credentials: "same-origin",
        headers: token ? { Authorization: "Bearer " + token } : {},
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Payment details unavailable.");
      setDetails(data);
    } catch (e: any) {
      setError(e?.message || "Payment details unavailable.");
    } finally {
      setLoading(false);
    }
  }

  if (!details) {
    return (
      <div className="mt-3">
        <button type="button" onClick={startPayment} disabled={loading} className="w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">
          {loading ? "Loading payment details..." : "Pay Rs 500 with JazzCash"}
        </button>
        {error ? <p className="mt-2 text-xs text-red-400">{error}</p> : null}
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm">
      <p className="font-semibold">JazzCash payment</p>
      <p className="mt-1">Send Rs {details.amount} to:</p>
      <p className="mt-1">Name: {details.accountName}</p>
      <p>Number: {details.accountNumber}</p>
      <button type="button" className="mt-2 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white" onClick={async () => { await navigator.clipboard.writeText(details.accountNumber); setCopied(true); }}>
        {copied ? "Copied" : "Copy number"}
      </button>
      <p className="mt-2 text-xs opacity-80">After sending, share the payment screenshot with the Omni team to activate Pro.</p>
    </div>
  );
}

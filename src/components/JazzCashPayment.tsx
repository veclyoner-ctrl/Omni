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
      const token = loadPersistedSession().session?.idToken;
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

  return (
    <div className="mt-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
      <p className="text-sm font-semibold">Omni Pro — Paid Plan</p>
      <p className="mt-1 text-5xl font-extrabold leading-none">Rs 500</p>
      <p className="mt-2 text-sm leading-6 opacity-70">Sirf JazzCash se payment karein. Payment ke baad screenshot bhej dein, Pro activate ho jayega.</p>
      {!details ? (
        <>
          <button type="button" onClick={startPayment} disabled={loading} className="mt-4 w-full rounded-xl bg-emerald-500 px-4 py-3 text-base font-semibold text-white disabled:opacity-60">
            {loading ? "Payment details aa rahi hain..." : "JazzCash number dekhein"}
          </button>
          {error ? <p className="mt-2 text-sm text-red-400">{error}</p> : null}
        </>
      ) : (
        <div className="mt-4 space-y-2 text-base leading-7">
          <p>Name: <strong>{details.accountName}</strong></p>
          <p>Number: <strong>{details.accountNumber}</strong></p>
          <button type="button" className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-white" onClick={async () => { await navigator.clipboard.writeText(details.accountNumber); setCopied(true); }}>
            {copied ? "Number copy ho gaya" : "Number copy karein"}
          </button>
          <p className="text-sm leading-6 opacity-70">Rs {details.amount} bhejne ke baad payment ka screenshot bhej dein.</p>
        </div>
      )}
    </div>
  );
}

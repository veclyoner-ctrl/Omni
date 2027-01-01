import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import { loadPersistedSession } from "../utils/authSession";

type JazzCashDetails = {
  amount: number;
  currency: string;
  accountName: string;
  accountNumber: string;
};

const FREE_FEATURES = [
  "AI chat (Omni ki taraf se roz ki cap nahi) — roz bina limit baat karein",
  "Images creation bina roz cap; video provider available honay par",
  "Roz 10 websites banana (limit raat 12 baje reset)",
  "Voice chat aur voice replies included",
  "Photo 25 MB, file 10 MB, audio 8 MB tak upload",
  "120 saved chats, 100 library items, 50 memories",
  "Card nahi chahiye — free plan hamesha free, koi achanak block nahi",
];

const PRO_FEATURES = [
  "Free ki har cheez, aur:",
  "Chat, images aur voice Free jaisi hi bina roz cap; video provider available honay par — bina limit baat karein",
  "Advanced models ke saath behtar jawab",
  "Images par Free se zyada dawa nahi; video provider available honay par",
  "Lambi memory aur zyada context",
  "Priority access — jawab pehle",
  "Files, documents aur tools ka zyada istemal",
  "Websites roz 10 se zyada banana (Free par roz 10)",
];

const COMPARE_ROWS: Array<[string, string, string]> = [
  ["AI chat", "Bina roz cap", "Bina roz cap"],
  ["Uploads", "Photo 25 MB, file 10 MB, audio 8 MB", "Zyada badi files"],
  ["Images aur video", "Images bina roz cap; video provider par", "Images bina roz cap; video provider par"],
  ["Voice chat aur replies", "Included", "Included"],
  ["Saved chats / library / memories", "120 / 100 / 50", "Zyada"],
  ["Advanced models", "—", "Yes"],
  ["Priority access", "—", "Yes"],
  ["Websites banana", "Roz 10 (raat 12 baje reset)", "Roz 10 se zyada"],
  ["Payment", "Hamesha free, card nahi chahiye", "JazzCash Rs 500/month"],
];

const FAQS: Array<[string, string]> = [
  ["Free plan par koi pareshani hogi?", "Bilkul nahi. Free plan hamesha free hai, card nahi chahiye aur koi achanak block nahi hota. Chat, images aur video par Omni ki taraf se roz ki cap nahi hai; sirf websites ki roz 10 wali limit raat 12 baje khud reset ho jati hai, aur aap ki chats hamesha safe rehti hain."],
  ["Payment kaise karoon?", "Omni Pro card par Get Pro dabayein. JazzCash number aur QR scanner seedha neeche khul jayega. Rs 500 us number par bhejein aur screenshot bhej dein."],
  ["QR scanner kaise kaam karta hai?", "QR scan karne se JazzCash number, account name aur Rs 500 amount dikh jata hai. Phir JazzCash app mein wohi number likh kar payment karein."],
  ["Pro kab activate hoga?", "Payment ka screenshot milne aur verify hone ke baad aap ke account par Omni Pro activate kar diya jata hai."],
  ["Kya number sab ko dikhta hai?", "Nahi. Payment number sirf signed-in user ko Get Pro dabane par backend se milta hai, public page par nahi hota."],
];

// Plan settings arranged in settings order: heading, plan cards
// (name, tagline, price/month, CTA, feature checklist), then payment,
// comparison table and FAQ. The JazzCash number is never in the frontend
// bundle; it is fetched from the private backend env only after a
// signed-in user chooses the paid plan, and the QR is generated locally
// in the browser from that number and amount.
export default function JazzCashPayment() {
  const [details, setDetails] = useState<JazzCashDetails | null>(null);
  const [qr, setQr] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  async function startPayment() {
    setLoading(true);
    setError("");
    try {
      const token = loadPersistedSession().session?.idToken; if (!token) { setError("Pehle Google se login karein, phir Get Pro dabayein."); setLoading(false); return; }
      const res = await fetch("/api/jazzcash-payment", {
        method: "POST",
        credentials: "same-origin",
        headers: token ? { Authorization: "Bearer " + token } : {},
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Payment details unavailable.");
      setDetails(data); setTimeout(() => document.getElementById("omni-payment-result")?.scrollIntoView({ behavior: "smooth", block: "center" }), 80);
    } catch (e: any) {
      setError(/sign in/i.test(String(e?.message || "")) ? "Session purana ho gaya hai. Page refresh karke dobara Get Pro dabayein; phir bhi na khule to ek dafa logout karke dobara sign in karein." : "Payment abhi nahi khul raha. Thodi dair baad dobara Get Pro dabayein."); setTimeout(() => document.getElementById("omni-payment-result")?.scrollIntoView({ behavior: "smooth", block: "center" }), 80);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!details) return;
    const payload = [
      "JazzCash Payment — Omni Pro",
      "Number: " + details.accountNumber,
      "Name: " + details.accountName,
      "Amount: Rs " + details.amount,
      "Plan: Omni Pro (1 month)",
    ].join("\n");
    QRCode.toDataURL(payload, { width: 480, margin: 2 })
      .then((url: string) => setQr(url))
      .catch(() => setQr(""));
  }, [details]);

  async function copyNumber() {
    if (!details) return;
    try {
      await navigator.clipboard.writeText(details.accountNumber);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="mt-4">
      
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <article className="rounded-2xl border border-white/10 p-5">
          <h4 className="text-xl font-bold">Free</h4>
          <p className="mt-1 text-sm opacity-70">Rozana kaam ke liye intelligence</p>
          <p className="mt-4">
            <span className="text-4xl font-extrabold">Rs 0</span>
            <span className="text-sm opacity-60"> / month</span>
          </p>
          <button type="button" disabled className="mt-4 w-full rounded-full bg-white/10 px-4 py-2.5 text-sm font-semibold opacity-70">
            Current plan
          </button>
          <ul className="mt-4 space-y-2 text-sm leading-6">
            {FREE_FEATURES.map((f) => (
              <li key={f}>✓ {f}</li>
            ))}
          </ul>
        </article>

        <article className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-5">
          <div className="flex items-center justify-between">
            <h4 className="text-xl font-bold">Omni Pro</h4>
            <span className="rounded-full bg-emerald-500 px-2.5 py-0.5 text-xs font-bold text-white">Paid plan</span>
          </div>
          <p className="mt-1 text-sm opacity-70">Advanced intelligence ke saath zyada kaam</p>
          <p className="mt-4">
            <span className="text-4xl font-extrabold">Rs 500</span>
            <span className="text-sm opacity-60"> / month</span>
          </p>
          <button
            type="button"
            onClick={startPayment}
            disabled={loading}
            className="mt-4 w-full rounded-full bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
          >
            {loading ? "Payment khul raha hai..." : details ? "Payment neeche khula hai ↓" : "Get Pro ›"}
          </button>
          <ul className="mt-4 space-y-2 text-sm leading-6">
            {PRO_FEATURES.map((f) => (
              <li key={f}>✓ {f}</li>
            ))}
          </ul>
        </article>
      </div>

      {error ? <p id="omni-payment-result" className="mt-3 text-sm text-red-400">{error}</p> : null}

      {details ? (
        <section id="omni-payment-result" className="mt-5 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5">
          <h4 className="text-lg font-bold">Payment — JazzCash</h4>
          <p className="mt-1 text-sm opacity-70">Omni Pro · Rs {details.amount} / month · sirf JazzCash se payment karein.</p>

          <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row sm:items-start">
            <div className="shrink-0 rounded-2xl bg-white p-3 text-center">
              {qr ? (
                <img src={qr} alt="JazzCash payment QR scanner" className="h-44 w-44" />
              ) : (
                <div className="flex h-44 w-44 items-center justify-center text-sm text-black/60">QR ban raha hai...</div>
              )}
              <p className="mt-2 text-xs font-semibold text-black/70">Scan karein — number aur amount dikhega</p>
            </div>

            <div className="w-full space-y-3 text-base leading-7">
              <p>Account name: <strong>{details.accountName}</strong></p>
              <p>
                JazzCash number: <strong className="text-lg tracking-wide">{details.accountNumber}</strong>
              </p>
              <button type="button" onClick={copyNumber} className="rounded-full bg-emerald-500 px-4 py-2 text-sm font-semibold text-white">
                {copied ? "Number copy ho gaya ✓" : "Number copy karein"}
              </button>
              <p>Amount: <strong>Rs {details.amount}</strong></p>
              <ol className="list-decimal space-y-1 pl-5 text-sm leading-6 opacity-80">
                <li>QR scan karein ya number copy karein.</li>
                <li>JazzCash app se Rs {details.amount} is number par bhejein.</li>
                <li>Payment ka screenshot bhej dein — Pro activate ho jayega.</li>
              </ol>
            </div>
          </div>
        </section>
      ) : null}

      <h4 className="mt-6 text-lg font-bold">Compare features across plans</h4>
      <div className="mt-3 overflow-x-auto rounded-2xl border border-white/10">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-white/10">
              <th className="px-4 py-2.5 font-semibold">Feature</th>
              <th className="px-4 py-2.5 font-semibold">Free</th>
              <th className="px-4 py-2.5 font-semibold">Omni Pro</th>
            </tr>
          </thead>
          <tbody>
            {COMPARE_ROWS.map(([feature, free, pro]) => (
              <tr key={feature} className="border-b border-white/5 last:border-0">
                <td className="px-4 py-2.5">{feature}</td>
                <td className="px-4 py-2.5 opacity-70">{free}</td>
                <td className="px-4 py-2.5 font-medium">{pro}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h4 className="mt-6 text-lg font-bold">FAQ</h4>
      <div className="mt-3 space-y-2">
        {FAQS.map(([q, a]) => (
          <details key={q} className="rounded-xl border border-white/10 px-4 py-3">
            <summary className="cursor-pointer text-sm font-semibold">{q}</summary>
            <p className="mt-2 text-sm leading-6 opacity-75">{a}</p>
          </details>
        ))}
      </div>
    </div>
  );
}

import { verifyOmniGoogleRequest } from "./_shared/google.ts";

// POST /api/jazzcash-payment
// Reveals the JazzCash receiving details only to a signed-in user who
// starts the Omni Pro payment. The account number is a private
// deployment secret (Cloudflare Pages env var JAZZCASH_NUMBER) and is
// never committed to the repo or included in the frontend bundle.

export async function onRequestPost(context: any) {
  const { request, env } = context;
  const identity = await verifyOmniGoogleRequest(request, env);
  if (!identity) {
    return Response.json(
      { error: "Sign in to start the JazzCash payment." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const accountNumber = String(env.JAZZCASH_NUMBER || "").replace(/[\s-]/g, "");
  if (!/^03\d{9}$/.test(accountNumber)) {
    return Response.json(
      { error: "JazzCash payment is not configured yet." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  const accountName = String(env.JAZZCASH_ACCOUNT_NAME || "Mubashar Hussain").trim();
  return Response.json(
    {
      method: "JazzCash",
      plan: "Omni Pro",
      amount: 500,
      currency: "PKR",
      accountName,
      accountNumber,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

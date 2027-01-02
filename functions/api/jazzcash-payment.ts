// Omni Pro is not launched yet. This endpoint never reveals payment details.
export async function onRequestPost(): Promise<Response> {
  return Response.json({ error: "Omni Pro is coming soon." }, { status: 503, headers: { "Cache-Control": "no-store" } });
}

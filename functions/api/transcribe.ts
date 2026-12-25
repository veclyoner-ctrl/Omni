interface Env {
  GEMINI_API_KEY?: string;
}

interface EventContext {
  request: Request;
  env: Env;
}

const TRANSCRIBE_MODELS = [
  "gemini-2.5-flash",
  "gemini-flash-lite-latest",
  "gemini-2.5-flash-lite",
] as const;

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/s);
  if (!match) return null;
  return { mimeType: match[1].trim(), data: match[2].trim() };
}

function getCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("Origin");
  const url = new URL(request.url);
  if (origin && origin === url.origin) {
    return {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Vary": "Origin",
    };
  }
  return {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  };
}

function jsonResponse(body: Record<string, unknown>, status: number, request: Request): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...getCorsHeaders(request),
    },
  });
}

export async function onRequestOptions(context: EventContext): Promise<Response> {
  return new Response(null, { status: 204, headers: getCorsHeaders(context.request) });
}

export async function onRequestPost(context: EventContext): Promise<Response> {
  const { request, env } = context;
  const apiKey = env?.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return jsonResponse({ error: "Missing GEMINI_API_KEY." }, 500, request);
  }

  let body: { audioDataUrl?: string; languageHint?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: "Invalid request body." }, 400, request);
  }

  const parsed = typeof body?.audioDataUrl === "string" ? parseDataUrl(body.audioDataUrl) : null;
  if (!parsed) {
    return jsonResponse({ error: "No audio received." }, 400, request);
  }

  const hint = body.languageHint || "auto";
  const instruction =
    hint === "ur-PK"
      ? "Transcribe the spoken audio verbatim in Urdu script. Output ONLY the transcribed words, nothing else."
      : hint === "en-PK"
      ? "Transcribe the spoken audio verbatim in Roman Urdu or English as spoken. Output ONLY the transcribed words, nothing else."
      : "Transcribe the spoken audio accurately in its spoken language (English, Urdu, or Roman Urdu). Output ONLY the transcribed words, nothing else.";

  for (const model of TRANSCRIBE_MODELS) {
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [
                  { inlineData: { mimeType: parsed.mimeType, data: parsed.data } },
                  { text: instruction },
                ],
              },
            ],
            generationConfig: { temperature: 0, maxOutputTokens: 512 },
          }),
        }
      );
      if (!resp.ok) continue;
      const data = (await resp.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = (data.candidates?.[0]?.content?.parts ?? [])
        .map((p) => p.text ?? "")
        .join("")
        .trim();
      if (text) {
        return jsonResponse({ text }, 200, request);
      }
    } catch {
      // retry next model
    }
  }

  return jsonResponse({ error: "Could not transcribe audio right now." }, 502, request);
}

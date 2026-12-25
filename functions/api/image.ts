interface Env {
  GEMINI_API_KEY?: string;
  GOOGLE_CLIENT_ID?: string;
  VITE_GOOGLE_CLIENT_ID?: string;
}

interface EventContext {
  request: Request;
  env: Env;
}

const PUBLIC_IMAGE_CHAIN = [
  "gemini-2.5-flash-image",
  "gemini-3.1-flash-lite-image",
  "gemini-3.1-flash-image",
  "gemini-3-pro-image",
] as const;

function getCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("Origin");
  const url = new URL(request.url);
  if (origin && origin === url.origin) {
    return {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization, x-omni-user",
      "Vary": "Origin",
    };
  }
  return {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, x-omni-user",
  };
}

function jsonResponse(body: Record<string, unknown>, status: number, request: Request): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...getCorsHeaders(request),
    },
  });
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/s);
  if (!match) return null;
  return { mimeType: match[1].trim(), data: match[2].trim() };
}

function extractErrorStatus(rawText: string, httpStatus: number): string {
  try {
    const parsed = JSON.parse(rawText) as { error?: { status?: string } };
    if (typeof parsed?.error?.status === "string" && parsed.error.status.trim()) {
      return parsed.error.status.trim();
    }
  } catch {
    // ignore
  }
  return `HTTP_${httpStatus}`;
}

async function verifyGoogleIdToken(request: Request, env: Env): Promise<boolean> {
  const expectedClientId = (env?.GOOGLE_CLIENT_ID || env?.VITE_GOOGLE_CLIENT_ID || "").trim();
  const authHeader = request.headers.get("Authorization") || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim() || "";
  if (!token || !expectedClientId) return false;
  try {
    const resp = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token)}`
    );
    if (!resp.ok) return false;
    const info = (await resp.json()) as {
      iss?: string;
      aud?: string;
      email_verified?: string | boolean;
      exp?: string | number;
      sub?: string;
      email?: string;
    };
    const issValid = info.iss === "https://accounts.google.com" || info.iss === "accounts.google.com";
    const audValid = info.aud === expectedClientId;
    const emailVerified = info.email_verified === true || info.email_verified === "true";
    const expMs = Number(info.exp) * 1000;
    return issValid && audValid && emailVerified && Number.isFinite(expMs) && expMs > Date.now() && Boolean(info.sub && info.email);
  } catch {
    return false;
  }
}

export async function onRequestOptions(context: EventContext): Promise<Response> {
  return new Response(null, { status: 204, headers: getCorsHeaders(context.request) });
}

export async function onRequestPost(context: EventContext): Promise<Response> {
  const { request, env } = context;

  const isAuthed = await verifyGoogleIdToken(request, env);
  if (!isAuthed) {
    return jsonResponse(
      { error: "Please sign in with Google to create or edit images.", loginRequired: true, creditDeducted: 0 },
      401,
      request
    );
  }

  const apiKey = env?.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return jsonResponse(
      { error: "Omni is missing its GEMINI_API_KEY configuration.", creditDeducted: 0 },
      500,
      request
    );
  }

  let body: {
    prompt?: string;
    aspectRatio?: string;
    sourceImageDataUrl?: string | null;
    editMode?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: "Invalid request body.", creditDeducted: 0 }, 400, request);
  }

  const cleanPrompt = String(body?.prompt || "").trim();
  if (!cleanPrompt) {
    return jsonResponse({ error: "Please describe the image you want to create.", creditDeducted: 0 }, 400, request);
  }

  const editMode = String(body?.editMode || "");
  let finalPrompt = cleanPrompt;
  if (editMode === "background") {
    finalPrompt = `Keep the person/subject's exact identity, face, hair, and pose intact with natural lighting and clean edges, and replace the background with: ${cleanPrompt}`;
  } else if (editMode === "outfit") {
    finalPrompt = `Keep the person's face, expression, identity, pose, and background consistent, and change the outfit to: ${cleanPrompt}`;
  } else if (editMode === "beautify") {
    finalPrompt = `Subtly beautify and professionally enhance this photo while preserving the person's exact face and identity, with balanced lighting, crisp clarity, and natural skin tones. Extra instruction: ${cleanPrompt}`;
  }

  const parts: Array<Record<string, unknown>> = [];
  if (typeof body.sourceImageDataUrl === "string" && body.sourceImageDataUrl.startsWith("data:")) {
    const parsed = parseDataUrl(body.sourceImageDataUrl);
    if (parsed) {
      parts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.data } });
    }
  }
  parts.push({ text: finalPrompt });

  let lastStatus = 0;
  let lastErrorStatus = "NO_IMAGE_OUTPUT";

  for (const model of PUBLIC_IMAGE_CHAIN) {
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
            contents: [{ role: "user", parts }],
            generationConfig: { responseModalities: ["IMAGE", "TEXT"] },
          }),
        }
      );
      const rawText = await resp.text();
      if (!resp.ok) {
        lastStatus = resp.status;
        lastErrorStatus = extractErrorStatus(rawText, resp.status);
        console.error("[omni/image] failed", { model, status: resp.status, errorStatus: lastErrorStatus });
        continue;
      }
      const data = JSON.parse(rawText) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{ inlineData?: { mimeType?: string; data?: string } }>;
          };
        }>;
      };
      const imgPart = (data.candidates?.[0]?.content?.parts ?? []).find(
        (p) => p?.inlineData?.data && (p.inlineData.mimeType || "image/png").startsWith("image/")
      );
      if (imgPart?.inlineData?.data) {
        const mimeType = imgPart.inlineData.mimeType || "image/png";
        return jsonResponse(
          {
            dataUrl: `data:${mimeType};base64,${imgPart.inlineData.data}`,
            mimeType,
            prompt: cleanPrompt,
            aspectRatio: body.aspectRatio || "1:1",
            edited: Boolean(body.sourceImageDataUrl),
            creditDeducted: 0,
            model,
          },
          200,
          request
        );
      }
      lastStatus = 200;
      lastErrorStatus = "NO_IMAGE_PART";
    } catch (e) {
      lastStatus = 0;
      lastErrorStatus = e instanceof Error ? e.name : "NETWORK_ERROR";
      console.error("[omni/image] fetch error", { model, status: 0, errorStatus: lastErrorStatus });
    }
  }

  return jsonResponse(
    {
      error: `Could not generate or edit the image right now (${lastStatus > 0 ? `${lastStatus} ` : ""}${lastErrorStatus}). No credits were deducted.`,
      creditDeducted: 0,
    },
    502,
    request
  );
}

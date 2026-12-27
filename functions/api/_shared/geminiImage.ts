export const PUBLIC_IMAGE_MODELS = [
  "gemini-nano-banana-3",
  "gemini-3.1-flash-image",
  "gemini-3.1-flash-lite-image",
] as const;

export interface GeminiImageResult {
  ok: true;
  dataUrl: string;
  mimeType: string;
  model: string;
}
export interface GeminiImageFailure {
  ok: false;
  status: number;
  errorStatus: string;
  rawText: string;
  retryAfterHeader: string | null;
  quotaHit: boolean;
}
export type GeminiImageOutcome = GeminiImageResult | GeminiImageFailure;

function getImageFromInteraction(data: unknown): { data: string; mimeType: string } | null {
  if (!data || typeof data !== "object") return null;
  const response = data as {
    output_image?: { data?: string; mime_type?: string; mimeType?: string };
    steps?: Array<{ type?: string; content?: Array<{ type?: string; data?: string; mime_type?: string; mimeType?: string }> }>;
  };
  const direct = response.output_image;
  if (typeof direct?.data === "string" && direct.data) {
    return { data: direct.data, mimeType: direct.mime_type || direct.mimeType || "image/png" };
  }
  for (const step of response.steps || []) {
    if (step.type !== "model_output") continue;
    for (const block of step.content || []) {
      if (block.type === "image" && typeof block.data === "string" && block.data) {
        return { data: block.data, mimeType: block.mime_type || block.mimeType || "image/png" };
      }
    }
  }
  return null;
}

function toInteractionInput(parts: unknown[]): Array<Record<string, unknown>> {
  const content: Array<Record<string, string>> = [];
  for (const value of parts) {
    if (!value || typeof value !== "object") continue;
    const part = value as Record<string, unknown>;
    if (typeof part.text === "string" && part.text.trim()) {
      content.push({ type: "text", text: part.text });
      continue;
    }
    const inline = part.inlineData as { mimeType?: string; data?: string } | undefined;
    if (inline && typeof inline.data === "string" && inline.data) {
      content.push({
        type: "image",
        mime_type: inline.mimeType || "image/png",
        data: inline.data,
      });
    }
  }
  // Gemini Developer API expects content blocks directly in `input`; the
  // `user_input` wrapper belongs to a different Interactions API surface.
  return content;
}

export async function generateGeminiImage(
  apiKey: string,
  parts: unknown[],
  aspectRatio = "1:1",
  fetchFn: typeof fetch = fetch,
): Promise<GeminiImageOutcome> {
  const input = toInteractionInput(parts);
  if (!input.some((part) => part.type === "text")) {
    return { ok: false, status: 400, errorStatus: "MISSING_IMAGE_PROMPT", rawText: "", retryAfterHeader: null, quotaHit: false };
  }

  let lastStatus = 0;
  let lastErrorStatus = "NO_IMAGE_OUTPUT";
  let lastRawText = "";
  let lastRetryAfterHeader: string | null = null;
  let quotaFailure: { status: number; errorStatus: string; rawText: string; retryAfterHeader: string | null } | null = null;

  for (const model of PUBLIC_IMAGE_MODELS) {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const controller = new AbortController();
      timeout = setTimeout(() => controller.abort(), 45_000);
      const response = await fetchFn("https://generativelanguage.googleapis.com/v1beta/interactions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
            "Api-Revision": "2026-05-20",
          },
          signal: controller.signal,
          body: JSON.stringify({
            model,
            store: false,
            input,
            response_format: {
              type: "image",
              mime_type: "image/png",
              aspect_ratio: aspectRatio,
            },
          }),
      });
      const rawText = await response.text();
      if (timeout) clearTimeout(timeout);
      if (!response.ok) {
        lastStatus = response.status;
        lastRawText = rawText;
        lastRetryAfterHeader = response.headers.get("retry-after");
        try {
          const parsed = JSON.parse(rawText) as { error?: { status?: string; message?: string } };
          lastErrorStatus = parsed.error?.status || parsed.error?.message || `HTTP_${response.status}`;
        } catch {
          lastErrorStatus = `HTTP_${response.status}`;
        }
        // Gemini quotas can be model-specific. Try the next configured image
        // model once before reporting a provider-wide temporary limit.
        const quotaError = response.status === 429 || /resource_exhausted|rate.?limit|quota|too many requests|limit exceeded/i.test(
          `${lastErrorStatus} ${lastRawText}`
        );
        if (quotaError) {
          quotaFailure = {
            status: lastStatus,
            errorStatus: lastErrorStatus,
            rawText: lastRawText,
            retryAfterHeader: lastRetryAfterHeader,
          };
        }
        continue;
      }

      const parsed = JSON.parse(rawText) as unknown;
      const image = getImageFromInteraction(parsed);
      if (image) {
        const mimeType = image.mimeType.startsWith("image/") ? image.mimeType : "image/png";
        return { ok: true, dataUrl: `data:${mimeType};base64,${image.data}`, mimeType, model };
      }
      lastStatus = 200;
      lastErrorStatus = "NO_IMAGE_OUTPUT";
      lastRawText = rawText;
    } catch (error) {
      if (timeout) clearTimeout(timeout);
      lastStatus = error instanceof Error && error.name === "AbortError" ? 504 : 0;
      lastErrorStatus = error instanceof Error && error.name === "AbortError"
        ? "IMAGE_GENERATION_TIMEOUT"
        : error instanceof Error ? error.name : "NETWORK_ERROR";
      lastRawText = error instanceof Error ? error.message : String(error);
      return {
        ok: false,
        status: lastStatus,
        errorStatus: lastErrorStatus,
        rawText: lastRawText,
        retryAfterHeader: lastRetryAfterHeader,
        quotaHit: false,
      };
    }
  }

  if (quotaFailure) {
    return {
      ok: false,
      status: quotaFailure.status,
      errorStatus: quotaFailure.errorStatus,
      rawText: quotaFailure.rawText,
      retryAfterHeader: quotaFailure.retryAfterHeader,
      quotaHit: true,
    };
  }

  return {
    ok: false,
    status: lastStatus,
    errorStatus: lastErrorStatus,
    rawText: lastRawText,
    retryAfterHeader: lastRetryAfterHeader,
    quotaHit: false,
  };
}

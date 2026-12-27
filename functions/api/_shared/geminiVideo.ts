import {
  refundOmniAllowance,
  reserveOmniAllowance,
  type OmniAllowanceEnv,
  type OmniAllowanceReservation,
} from "./allowances.ts";

export interface GeminiVideoEnv extends OmniAllowanceEnv {
  GEMINI_API_KEY?: string;
}

interface VideoJobToken {
  userId: string;
  interactionId: string;
  reservationKey: string;
  expiresAt: number;
}

interface VideoBlock {
  type?: string;
  data?: string;
  mime_type?: string;
  mimeType?: string;
  uri?: string;
}

interface GeminiInteraction {
  id?: string;
  status?: string;
  steps?: Array<{ type?: string; content?: VideoBlock[] }>;
  output_video?: VideoBlock;
  errors?: Array<{ code?: string; message?: string }>;
  error?: { code?: string; message?: string };
}

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function decodeBase64Url(value: string): ArrayBuffer {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes.buffer;
}

async function importSigningKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

async function signJobToken(payload: VideoJobToken, secret: string): Promise<string> {
  const encoded = encodeBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await importSigningKey(secret);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(encoded));
  return encoded + "." + encodeBase64Url(new Uint8Array(signature));
}

async function verifyJobToken(
  token: string,
  secret: string,
  userId: string,
): Promise<VideoJobToken | null> {
  const [encoded, signature, extra] = token.split(".");
  if (!encoded || !signature || extra) return null;
  try {
    const key = await importSigningKey(secret);
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      decodeBase64Url(signature),
      new TextEncoder().encode(encoded),
    );
    if (!valid) return null;
    const payload = JSON.parse(new TextDecoder().decode(decodeBase64Url(encoded))) as VideoJobToken;
    if (
      payload.userId !== userId ||
      typeof payload.interactionId !== "string" ||
      !payload.interactionId ||
      typeof payload.reservationKey !== "string" ||
      !/^omni:video:[0-9a-f-]{36}$/i.test(payload.reservationKey) ||
      !Number.isFinite(payload.expiresAt) ||
      payload.expiresAt <= Date.now()
    ) return null;
    return payload;
  } catch {
    return null;
  }
}

function extractVideo(interaction: GeminiInteraction): { data: string; mimeType: string } | null {
  const direct = interaction.output_video;
  if (direct?.type === "video" && typeof direct.data === "string" && direct.data) {
    return { data: direct.data, mimeType: direct.mime_type || direct.mimeType || "video/mp4" };
  }
  for (const step of interaction.steps || []) {
    if (step.type !== "model_output") continue;
    for (const block of step.content || []) {
      if (block.type === "video" && typeof block.data === "string" && block.data) {
        return { data: block.data, mimeType: block.mime_type || block.mimeType || "video/mp4" };
      }
    }
  }
  return null;
}

function interactionFailureMessage(interaction: GeminiInteraction): string {
  const detail = [
    ...(interaction.errors || []),
    ...(interaction.error ? [interaction.error] : []),
  ].map((item) => [item.code, item.message].filter(Boolean).join(": ")).filter(Boolean).join("; ");
  if (/safety|blocked|prohibited_content|content.?filter/i.test(detail)) {
    return "Gemini safety filters blocked this video request. Rephrase the prompt or remove the flagged detail. Your Omni video credit has been returned.";
  }
  if (/resource_exhausted|quota|rate.?limit/i.test(detail)) {
    return "Gemini video service quota is temporarily full. Your Omni video credit has been returned; please try again later.";
  }
  return detail
    ? "Gemini could not complete this video: " + detail.slice(0, 220) + ". Your Omni video credit has been returned."
    : "Gemini could not complete this video. Your Omni video credit has been returned.";
}

function providerErrorMessage(status: number, raw: string): { message: string; providerQuotaLimited: boolean } {
  let detail = "";
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string; status?: string } };
    detail = [parsed.error?.status, parsed.error?.message].filter(Boolean).join(": ");
  } catch {
    detail = raw.slice(0, 240);
  }
  if (status === 429 || /resource_exhausted|rate.?limit|quota/i.test(detail)) {
    return {
      message: "Gemini video service is temporarily rate-limited. Your Omni video credit has been returned; please try again later.",
      providerQuotaLimited: true,
    };
  }
  if (status === 402 || /prepayment|billing|payment required/i.test(detail)) {
    return {
      message: "Gemini video generation needs an active paid API balance. Your Omni video credit has been returned.",
      providerQuotaLimited: false,
    };
  }
  if (status === 404 || /model.*not found/i.test(detail)) {
    return {
      message: "Gemini Omni video generation is not available for this API key. Check that the Gemini project has Paid Tier 1 access and the gemini-omni-1.2-flash model.",
      providerQuotaLimited: false,
    };
  }
  return {
    message: detail
      ? "Gemini video generation failed: " + detail.slice(0, 240)
      : "Gemini video generation failed. Your Omni video credit has been returned.",
    providerQuotaLimited: false,
  };
}

async function refundReservation(
  env: GeminiVideoEnv,
  userId: string,
  reservationKey: string,
  supabaseFetchFn: typeof fetch,
): Promise<void> {
  const reservation: OmniAllowanceReservation = {
    userId,
    pool: "video",
    idempotencyKey: reservationKey,
    remaining: 0,
    limit: 0,
    nextRefillAt: null,
  };
  await refundOmniAllowance(env, reservation, supabaseFetchFn);
}

export async function handleGeminiVideoRequest(
  request: Request,
  env: GeminiVideoEnv,
  userId: string,
  fetchFn: typeof fetch = fetch,
  supabaseFetchFn: typeof fetch = fetch,
): Promise<Response> {
  const apiKey = (env.GEMINI_API_KEY || "").trim();
  if (!apiKey) return json({ error: "Gemini video generation is not configured on this server." }, 503);

  let body: {
    action?: unknown;
    prompt?: unknown;
    duration?: unknown;
    aspectRatio?: unknown;
    resolution?: unknown;
    jobToken?: unknown;
  };
  try {
    body = await request.json() as typeof body;
  } catch {
    return json({ error: "Invalid video generation request." }, 400);
  }

  if (body.action === "poll") {
    const jobToken = typeof body.jobToken === "string" ? body.jobToken : "";
    const job = await verifyJobToken(jobToken, apiKey, userId);
    if (!job) return json({ error: "This video generation job has expired or belongs to another account. Start a new generation." }, 401);

    let response: Response;
    try {
      response = await fetchFn(
        "https://generativelanguage.googleapis.com/v1beta/interactions/" + encodeURIComponent(job.interactionId),
        { method: "GET", headers: { "x-goog-api-key": apiKey, "Api-Revision": "2026-05-20" } },
      );
    } catch {
      return json({ error: "Could not check video generation status. You can safely retry the status check.", retryable: true }, 503);
    }

    const raw = await response.text();
    if (!response.ok) {
      if (response.status === 404 || response.status === 410) {
        await refundReservation(env, userId, job.reservationKey, supabaseFetchFn);
        return json({ error: "Gemini could not find this video generation job. Your Omni video credit has been returned.", failed: true }, 410);
      }
      return json({ error: "Gemini status check failed. Please retry without starting another video.", retryable: true }, 503);
    }

    let interaction: GeminiInteraction;
    try {
      interaction = JSON.parse(raw) as GeminiInteraction;
    } catch {
      return json({ error: "Gemini returned an unreadable video status. Please retry the status check.", retryable: true }, 502);
    }

    const status = String(interaction.status || "in_progress").toLowerCase();
    if (status === "completed" || status === "succeeded") {
      const video = extractVideo(interaction);
      if (!video) {
        await refundReservation(env, userId, job.reservationKey, supabaseFetchFn);
        return json({ error: "Gemini completed the job but did not return an inline MP4. Your Omni video credit has been returned.", failed: true }, 502);
      }
      return json({
        status: "completed",
        dataUrl: "data:video/mp4;base64," + video.data,
        mimeType: video.mimeType,
      });
    }
    if (status === "failed" || status === "cancelled" || status === "canceled" || status === "expired") {
      await refundReservation(env, userId, job.reservationKey, supabaseFetchFn);
      return json({ error: interactionFailureMessage(interaction), failed: true }, 502);
    }
    return json({ status: "in_progress" });
  }

  if (body.action !== "start") return json({ error: "Unsupported video generation action." }, 400);
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt || prompt.length > 2000) {
    return json({ error: "Enter a video prompt between 1 and 2,000 characters." }, 400);
  }
  const duration = typeof body.duration === "string" && /^(?:[3-9]|1[0-5])s$/.test(body.duration)
    ? body.duration
    : "8s";
  const aspectRatio = body.aspectRatio === "9:16" ? "9:16" : "16:9";
  const resolution = body.resolution === "360p" ? "360p" : "720p";

  const reserved = await reserveOmniAllowance(env, userId, "video", "video_studio_ai_generation", supabaseFetchFn);
  if (!reserved.ok) {
    if (reserved.reason === "exhausted") {
      return json({
        error: "Your video generation allowance is exhausted. It refills on your 10-hour cycle.",
        quotaExceeded: true,
        allowance: reserved.allowance,
      }, 429);
    }
    return json({ error: "Omni could not verify your video allowance. Please retry shortly." }, 503);
  }

  let response: Response;
  try {
    response = await fetchFn("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
        "Api-Revision": "2026-05-20",
      },
      body: JSON.stringify({
        model: "gemini-omni-1.2-flash",
        background: true,
        store: true,
        stream: false,
        input: [{ type: "text", text: prompt }],
        response_format: {
          type: "video",
          delivery: "inline",
          duration,
          resolution,
          aspect_ratio: aspectRatio,
        },
      }),
    });
  } catch {
    await refundReservation(env, userId, reserved.reservation.idempotencyKey, supabaseFetchFn);
    return json({ error: "Could not reach Gemini video generation. Your Omni video credit has been returned." }, 503);
  }

  const raw = await response.text();
  if (!response.ok) {
    await refundReservation(env, userId, reserved.reservation.idempotencyKey, supabaseFetchFn);
    const issue = providerErrorMessage(response.status, raw);
    return json({
      error: issue.message,
      providerQuotaLimited: issue.providerQuotaLimited,
      creditRefunded: true,
    }, response.status === 429 ? 429 : 503);
  }

  let interaction: GeminiInteraction;
  try {
    interaction = JSON.parse(raw) as GeminiInteraction;
  } catch {
    await refundReservation(env, userId, reserved.reservation.idempotencyKey, supabaseFetchFn);
    return json({ error: "Gemini returned an unreadable video generation response. Your Omni video credit has been returned." }, 502);
  }

  const status = String(interaction.status || "").toLowerCase();
  if (status === "completed" || status === "succeeded") {
    const video = extractVideo(interaction);
    if (video) {
      return json({
        status: "completed",
        dataUrl: "data:video/mp4;base64," + video.data,
        mimeType: video.mimeType,
        allowance: {
          pool: "video",
          remaining: reserved.reservation.remaining,
          limit: reserved.reservation.limit,
          nextRefillAt: reserved.reservation.nextRefillAt,
        },
      });
    }
    await refundReservation(env, userId, reserved.reservation.idempotencyKey, supabaseFetchFn);
    return json({ error: "Gemini completed the job but returned no inline MP4. Your Omni video credit has been returned." }, 502);
  }

  if (!interaction.id || status === "failed" || status === "cancelled" || status === "canceled") {
    await refundReservation(env, userId, reserved.reservation.idempotencyKey, supabaseFetchFn);
    return json({ error: interaction.status ? interactionFailureMessage(interaction) : "Gemini could not start this video generation. Your Omni video credit has been returned." }, 502);
  }

  const jobToken = await signJobToken({
    userId,
    interactionId: interaction.id,
    reservationKey: reserved.reservation.idempotencyKey,
    expiresAt: Date.now() + 6 * 24 * 60 * 60 * 1000,
  }, apiKey);

  return json({
    status: "in_progress",
    jobToken,
    allowance: {
      pool: "video",
      remaining: reserved.reservation.remaining,
      limit: reserved.reservation.limit,
      nextRefillAt: reserved.reservation.nextRefillAt,
    },
  });
}

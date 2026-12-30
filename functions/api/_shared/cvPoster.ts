import { CHAT_MODELS } from "./modelConfig.ts";
import { mergeUserCvDetails, parseCvProfile, type CvProfile } from "../../../src/utils/cvPoster.ts";

export interface CvVisionPart {
  text?: string;
  inlineData?: { mimeType: string; data: string };
}

export type CvExtractionResult =
  | { ok: true; profile: CvProfile; model: string }
  | { ok: false; code: "CV_VISION_UNAVAILABLE" | "CV_DETAILS_UNREADABLE"; error: string };

const EXTRACTION_INSTRUCTION = [
  "Read the user's CV/profile request and every attached image. Extract only information explicitly visible in the image or explicitly stated in the user message.",
  "Return one JSON object with keys name, title, email, phone, location, website, summary, skills (string array), experience (array of {title, company, dates, details}), education (array of {degree, institution, dates, details}), certifications (string array), and photoCrop.",
  "Copy all names, spelling, capitalization, dates, phone numbers, email addresses, URLs, and other details verbatim. The user's typed values take precedence over image text.",
  "Do not infer, correct, translate, paraphrase, fill gaps, invent credentials, or add placeholder text. Use empty arrays for absent lists and omit unknown scalar fields.",
  "If an attached image contains a clearly identifiable portrait photograph, photoCrop may contain its bounding rectangle as normalized x, y, width, height values from 0 to 1 relative to the full image. Do not report a crop for a decorative face, illustration, or uncertain person; omit photoCrop instead.",
  "If several images are attached, select a clear portrait photo if present. Do not invent a person or image.",
].join(" ");

function extractJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    try {
      return JSON.parse(trimmed.slice(start, end + 1)) as unknown;
    } catch {
      return null;
    }
  }
}

export async function extractCvProfileWithGemini(options: {
  apiKey: string;
  keySlots?: ReadonlyArray<{ key: string }>;
  prompt: string;
  imageParts: CvVisionPart[];
  attachmentText?: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}): Promise<CvExtractionResult> {
  const fetchFn = options.fetchFn ?? fetch;
  const keys = Array.from(
    new Set([...(options.keySlots || []).map((slot) => slot.key), options.apiKey].filter(Boolean)),
  );
  if (keys.length === 0) {
    return {
      ok: false,
      code: "CV_VISION_UNAVAILABLE",
      error: "CV reading is unavailable because the vision model is not configured. Please try again later.",
    };
  }

  const userText = [
    "User's exact request and typed details:",
    options.prompt.trim().slice(0, 12_000),
    options.attachmentText?.trim()
      ? `Text extracted from attached documents (preserve verbatim):\n${options.attachmentText.trim().slice(0, 12_000)}`
      : "",
    EXTRACTION_INSTRUCTION,
  ]
    .filter(Boolean)
    .join("\n\n");
  const contents = [
    ...options.imageParts.slice(0, 4),
    { text: userText },
  ];
  let receivedModelResponse = false;
  const deadline = Date.now() + 30_000;

  for (const key of keys) {
    for (const model of CHAT_MODELS) {
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) break;
      const controller = new AbortController();
      const timeout = setTimeout(
        () => controller.abort(),
        Math.min(options.timeoutMs ?? 10_000, remainingMs, 10_000),
      );
      try {
        const response = await fetchFn(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": key,
            },
            body: JSON.stringify({
              contents: [{ role: "user", parts: contents }],
              generationConfig: {
                temperature: 0,
                maxOutputTokens: 4096,
                responseMimeType: "application/json",
              },
            }),
            signal: controller.signal,
          },
        );
        if (!response.ok) {
          console.error("[omni/cv] vision extraction model failed", {
            model,
            status: response.status,
          });
          continue;
        }
        const payload = (await response.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
        };
        const text = payload.candidates?.[0]?.content?.parts
          ?.filter((part) => !part.thought && typeof part.text === "string")
          .map((part) => part.text || "")
          .join("")
          .trim();
        if (!text) continue;
        receivedModelResponse = true;
        const profile = parseCvProfile(extractJson(text));
        if (!profile) continue;
        return {
          ok: true,
          profile: mergeUserCvDetails(profile, options.prompt),
          model,
        };
      } catch (error) {
        console.error("[omni/cv] vision extraction request failed", {
          model,
          errorStatus: error instanceof Error ? error.name : "NETWORK_ERROR",
        });
      } finally {
        clearTimeout(timeout);
      }
    }
  }

  return receivedModelResponse
    ? {
        ok: false,
        code: "CV_DETAILS_UNREADABLE",
        error: "I couldn't reliably read the CV details. Please upload a clearer image or type the name and details.",
      }
    : {
        ok: false,
        code: "CV_VISION_UNAVAILABLE",
        error: "I couldn't verify the CV details with the vision model. Please try again shortly.",
      };
}

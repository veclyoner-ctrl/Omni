export interface StreamAllowanceSnapshot {
  pool: "images" | "video" | "chat";
  remaining: number;
  limit: number;
  nextRefillAt?: number | null;
}

export interface ChatStreamCallbacks {
  onStatus?: (text: string) => void;
  onDelta?: (delta: string, fullText: string) => void;
  onImage?: (ev: {
    dataUrl: string;
    mimeType?: string;
    alt?: string;
    aspectRatio?: string;
    width?: number;
    height?: number;
    seed?: number;
    edited?: boolean;
    model?: string;
    provider?: string;
    keySlot?: number;
    posterMode?: boolean;
    canRegenerateWithAi?: boolean;
  }) => void;
  onPosterFallback?: (ev: {
    prompt: string;
    aspectRatio?: string;
    code?: string;
  }) => void;
  onLoginRequired?: (ev: { message?: string; action?: string }) => void;
  onQuotaExceeded?: (ev: {
    pool: "images" | "video" | "chat";
    allowance?: StreamAllowanceSnapshot;
  }) => void;
  onImageLimit?: (ev: {
    limitedUntil?: number;
    isEstimated?: boolean;
    message?: string;
    errorStatus?: string | number;
  }) => void;
  onMcq?: (ev: { text?: string; mcq: unknown }) => void;
  onPlaces?: (places: unknown[]) => void;
  onTriggerImage?: (prompt: string) => Promise<void> | void;
  onDone?: (ev: {
    credits?: number;
    text?: string;
    epistemicFlags?: string[];
    truncated?: boolean;
    finishReason?: string;
    truncationReasons?: string[];
    fallback?: boolean;
    retryPrompt?: string;
    retryImagePrompt?: string;
    model?: string;
    backendModel?: string;
    allowance?: StreamAllowanceSnapshot;
  }) => void;
}

export interface StreamChatOptions {
  url?: string;
  body: Record<string, unknown>;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  maxAttempts?: number;
  attemptTimeoutMs?: number;
  fetchFn?: typeof fetch;
  sleepFn?: (ms: number) => Promise<void>;
  callbacks?: ChatStreamCallbacks;
}

export interface StreamChatResult {
  text: string;
  receivedImage: boolean;
  sawTerminalEvent: boolean;
  aborted: boolean;
  truncated?: boolean;
  finishReason?: string;
  truncationReasons?: string[];
  fallback?: boolean;
  retryPrompt?: string;
  retryImagePrompt?: string;
  model?: string;
  backendModel?: string;
}

const ROMAN_URDU_FALLBACK_STRONG =
  /\b(mene|mje|mjhe|mujhy|mujhe|mujh|krni|krna|krne|kru|krun|kroon|krte|krti|konsa|konsi|sahi|hy|hai|hain|hoon|hun|btao|batao|bata|kiya|kya|kyun|kyu|kaise|kaisa|kaisi|nhi|nahi|nahin|bohat|bahut|bht|acha|accha|theek|thik|shukriya|salam|kitna|kitni|kitne|kaun|kahaan|kahan|zyada|ziyada|chahiye|zaroor|shaam|subah|raat|waqt|baje|behtareen|tariqa|tareeqa|hoga|hogi|honge|apna|apni|apne)\b/i;
const ROMAN_URDU_FALLBACK_SOFT =
  /\b(me|mein|main|pr|par|sy|se|h|ko|ka|ki|ke|aur|ya|ab|phir|kab|ye|yeh|wo|woh|kro|karo|ap|aap|mera|meri|mere|tum|hm|hum)\b/i;

export function getLocalizedChatFallback(
  prompt: string,
  languagePreference = "auto"
): string {
  const trimmed = (prompt || "").trim();
  const savedQuestion = trimmed.length > 140 ? `${trimmed.slice(0, 140).trim()}…` : trimmed;
  const pref = (languagePreference || "auto").toLowerCase();
  if (/[\u0600-\u06FF]/.test(prompt) || pref === "ur" || (/urdu/i.test(prompt) && /(likh|likho|mein|ma|main|batao)/i.test(prompt))) {
    if (pref === "ar" && !/[ٹڈڑںےۓہھ]/.test(prompt)) {
      return savedQuestion
        ? `حدث انقطاع مؤقت أثناء إعداد الإجابة عن: «${savedQuestion}». سؤالك محفوظ — اضغط على إعادة المحاولة للحصول على إجابة منظمة.`
        : "حدث انقطاع مؤقت أثناء إعداد الإجابة. اضغط على إعادة المحاولة للحصول على إجابة منظمة.";
    }
    return savedQuestion
      ? `اس وقت جواب تیار کرنے میں عارضی تاخیر آ گئی۔ آپ کا سوال محفوظ ہے: «${savedQuestion}» — مکمل اور ترتیب وار جواب حاصل کرنے کے لیے نیچے Retry دبائیں۔`
      : "اس وقت جواب تیار کرنے میں عارضی تاخیر آ گئی۔ مکمل اور ترتیب وار جواب کے لیے Retry دبائیں۔";
  }
  if (/[\u0900-\u097F]/.test(prompt) || pref === "hi") {
    return savedQuestion
      ? `अभी उत्तर तैयार करने में थोड़ी रुकावट आ गई। आपका प्रश्न सुरक्षित है: "${savedQuestion}" — पूरा और क्रमबद्ध उत्तर पाने के लिए Retry दबाएँ।`
      : "अभी उत्तर तैयार करने में थोड़ी रुकावट आ गई। पूरा और क्रमबद्ध उत्तर पाने के लिए Retry दबाएँ।";
  }
  const strongMatches = prompt.match(new RegExp(ROMAN_URDU_FALLBACK_STRONG.source, "gi")) || [];
  const softMatches = prompt.match(new RegExp(ROMAN_URDU_FALLBACK_SOFT.source, "gi")) || [];
  if (
    pref === "roman-urdu" ||
    strongMatches.length >= 2 ||
    (strongMatches.length === 1 && (softMatches.length >= 1 || prompt.trim().split(/\s+/).length <= 7))
  ) {
    return savedQuestion
      ? `Abhi jawab tayar karne mein aarzi rukawat aa gayi. Aap ka sawal mehfooz hai: "${savedQuestion}" — mukammal aur tarteeb war jawab ke liye Retry par tap karein.`
      : "Abhi jawab tayar karne mein aarzi rukawat aa gayi. Mukammal aur tarteeb war jawab ke liye Retry par tap karein.";
  }
  return savedQuestion
    ? `The answer service hit a brief interruption while answering: "${savedQuestion}". Your question is saved — tap Retry to get a full, well-ordered answer.`
    : "The answer service hit a brief interruption. Tap Retry to get a full, well-ordered answer.";
}

export function stripClientContinuationOverlap(
  existing: string,
  continuation: string
): string {
  if (!existing || !continuation) return continuation;
  const maxOverlap = Math.min(existing.length, continuation.length, 200);
  for (let len = maxOverlap; len >= 10; len--) {
    const tail = existing.slice(-len);
    if (continuation.startsWith(tail)) {
      return continuation.slice(len);
    }
  }
  const trimmedCont = continuation.replace(/^\s+/, "");
  const maxTrimmedOverlap = Math.min(existing.length, trimmedCont.length, 160);
  for (let len = maxTrimmedOverlap; len >= 10; len--) {
    const tail = existing.slice(-len);
    if (trimmedCont.startsWith(tail)) {
      return trimmedCont.slice(len);
    }
  }
  return continuation;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseStreamPayloadLine(line: string): Record<string, unknown> | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  const jsonText = trimmed.startsWith("data:") ? trimmed.slice(5).trim() : trimmed;
  if (!jsonText || jsonText === "[DONE]") return null;
  try {
    const parsed = JSON.parse(jsonText);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export async function streamChatWithRetry(
  options: StreamChatOptions
): Promise<StreamChatResult> {
  const {
    url = "/api/chat",
    body: rawBody,
    headers = { "Content-Type": "application/json" },
    signal,
    maxAttempts = 3,
    attemptTimeoutMs = 75_000,
    fetchFn = fetch,
    sleepFn = defaultSleep,
    callbacks = {},
  } = options;   /* Real user date/time for Omni's mind on every chat request (never shown on screen). */   const body: Record<string, unknown> = {     ...rawBody,     clientTimeZone: (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Karachi"; } catch { return "Asia/Karachi"; } })(),     clientNow: Date.now(),   };

  let accumulated = "";
  let receivedImage = false;
  let sawTerminalEvent = false;
  let hadPartialBreak = false;
  let lastDoneMeta: {
    truncated?: boolean;
    finishReason?: string;
    truncationReasons?: string[];
    fallback?: boolean;
    retryPrompt?: string;
    retryImagePrompt?: string;
    model?: string;
    backendModel?: string;
  } = {};

  const extractDonePayload = (ev: Record<string, unknown>) => {
    const truncated = typeof ev.truncated === "boolean" ? ev.truncated : undefined;
    const finishReason = typeof ev.finishReason === "string" ? ev.finishReason : undefined;
    const truncationReasons = Array.isArray(ev.truncationReasons)
      ? ev.truncationReasons.filter((x): x is string => typeof x === "string")
      : undefined;
    const fallback = typeof ev.fallback === "boolean" ? ev.fallback : undefined;
    const retryPrompt = typeof ev.retryPrompt === "string" ? ev.retryPrompt : undefined;
    const retryImagePrompt =
      typeof ev.retryImagePrompt === "string" ? ev.retryImagePrompt : undefined;
    const model = typeof ev.model === "string" ? ev.model : undefined;
    const backendModel = typeof ev.backendModel === "string" ? ev.backendModel : undefined;
    lastDoneMeta = {
      truncated,
      finishReason,
      truncationReasons,
      fallback,
      retryPrompt,
      retryImagePrompt,
      model,
      backendModel,
    };
    return {
      credits: typeof ev.credits === "number" ? ev.credits : undefined,
      text: typeof ev.text === "string" ? ev.text : undefined,
      epistemicFlags: Array.isArray(ev.epistemicFlags)
        ? ev.epistemicFlags.filter((x): x is string => typeof x === "string")
        : undefined,
      truncated,
      finishReason,
      truncationReasons,
      fallback,
      retryPrompt,
      retryImagePrompt,
      model,
      backendModel,
      allowance:
        ev.allowance &&
        typeof ev.allowance === "object" &&
        ["images", "video", "chat"].includes(String((ev.allowance as Record<string, unknown>).pool)) &&
        typeof (ev.allowance as Record<string, unknown>).remaining === "number" &&
        typeof (ev.allowance as Record<string, unknown>).limit === "number"
          ? {
              pool: (ev.allowance as Record<string, unknown>).pool as StreamAllowanceSnapshot["pool"],
              remaining: (ev.allowance as Record<string, unknown>).remaining as number,
              limit: (ev.allowance as Record<string, unknown>).limit as number,
              nextRefillAt:
                typeof (ev.allowance as Record<string, unknown>).nextRefillAt === "number"
                  ? (ev.allowance as Record<string, unknown>).nextRefillAt as number
                  : null,
            }
          : undefined,
    };
  };

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (signal?.aborted) {
      return { text: accumulated, receivedImage, sawTerminalEvent, aborted: true, ...lastDoneMeta };
    }

    if (attempt > 0) {
      const jitter = Math.floor(Math.random() * 140);
      const delayMs = Math.min(1800, 300 * Math.pow(2, attempt - 1) + jitter);
      await sleepFn(delayMs);
      if (signal?.aborted) {
        return { text: accumulated, receivedImage, sawTerminalEvent, aborted: true };
      }
    }

    const attemptCtrl = new AbortController();
    const onParentAbort = () => attemptCtrl.abort();
    signal?.addEventListener("abort", onParentAbort, { once: true });

    let timer: ReturnType<typeof setTimeout> | null = null;
    const resetTimer = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => attemptCtrl.abort(), attemptTimeoutMs);
    };
    resetTimer();

    try {
      const resp = await fetchFn(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        signal: attemptCtrl.signal,
        body: JSON.stringify(body),
      });

      if (!resp.ok || !resp.body) { const retryableHttp = resp.ok || [408, 409, 425, 429].includes(resp.status) || resp.status >= 500; if (!retryableHttp) { if (resp.body) await resp.body.cancel().catch(() => {}); break; }
        if (resp.body) {
          await resp.body.cancel().catch(() => {});
        }
        continue;
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let attemptText = "";
      let attemptSawTerminal = false;
      let attemptSawImage = false;
      let attemptBroke = false;

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          resetTimer();
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            const ev = parseStreamPayloadLine(line);
            if (!ev) continue;
            const type = typeof ev.type === "string" ? ev.type : "";
            if (type === "status" && typeof ev.text === "string" && ev.text) {
              if (!attemptText && !accumulated) {
                callbacks.onStatus?.(ev.text);
              }
            } else if (type === "delta" && typeof ev.text === "string" && ev.text) {
              attemptText += ev.text;
              accumulated += ev.text;
              callbacks.onDelta?.(ev.text, accumulated);
            } else if (type === "image" && typeof ev.dataUrl === "string" && ev.dataUrl) {
              attemptSawImage = true;
              receivedImage = true;
              callbacks.onImage?.({
                dataUrl: ev.dataUrl,
                mimeType: typeof ev.mimeType === "string" ? ev.mimeType : undefined,
                alt: typeof ev.alt === "string" ? ev.alt : undefined,
                aspectRatio: typeof ev.aspectRatio === "string" ? ev.aspectRatio : undefined,
                edited: Boolean(ev.edited),
                provider: typeof ev.provider === "string" ? ev.provider : undefined,
                keySlot: typeof ev.keySlot === "number" ? ev.keySlot : undefined,
                posterMode: typeof ev.posterMode === "boolean" ? ev.posterMode : undefined,
              });
            } else if (type === "poster_fallback") {
              attemptSawImage = true;
              receivedImage = true;
              callbacks.onPosterFallback?.({
                prompt: typeof ev.prompt === "string" ? ev.prompt : "",
                aspectRatio: typeof ev.aspectRatio === "string" ? ev.aspectRatio : undefined,
                code: typeof ev.code === "string" ? ev.code : undefined,
              });
            } else if (type === "login_required") {
              attemptSawTerminal = true;
              sawTerminalEvent = true;
              callbacks.onLoginRequired?.({
                message:
                  typeof ev.message === "string"
                    ? ev.message
                    : typeof ev.text === "string"
                    ? ev.text
                    : undefined,
                action: typeof ev.action === "string" ? ev.action : undefined,
              });
            } else if (
              type === "quota_exceeded" &&
              ["images", "video", "chat"].includes(String(ev.pool))
            ) {
              attemptSawTerminal = true;
              sawTerminalEvent = true;
              const rawAllowance = ev.allowance as Record<string, unknown> | undefined;
              const allowance =
                rawAllowance &&
                typeof rawAllowance.remaining === "number" &&
                typeof rawAllowance.limit === "number"
                  ? {
                      pool: rawAllowance.pool as StreamAllowanceSnapshot["pool"],
                      remaining: rawAllowance.remaining,
                      limit: rawAllowance.limit,
                      nextRefillAt:
                        typeof rawAllowance.nextRefillAt === "number"
                          ? rawAllowance.nextRefillAt
                          : null,
                    }
                  : undefined;
              callbacks.onQuotaExceeded?.({
                pool: ev.pool as "images" | "video" | "chat",
                allowance,
              });
            } else if (type === "image_limit") {
              attemptSawTerminal = true;
              sawTerminalEvent = true;
              callbacks.onImageLimit?.({
                limitedUntil:
                  typeof ev.limitedUntil === "number" ? ev.limitedUntil : undefined,
                isEstimated:
                  typeof ev.isEstimated === "boolean" ? ev.isEstimated : undefined,
                message:
                  typeof ev.message === "string"
                    ? ev.message
                    : typeof ev.text === "string"
                    ? ev.text
                    : undefined,
                errorStatus:
                  typeof ev.errorStatus === "number" ? ev.errorStatus : undefined,
              });
            } else if (type === "mcq" && ev.mcq) {
              attemptSawTerminal = true;
              sawTerminalEvent = true;
              callbacks.onMcq?.({
                text: typeof ev.text === "string" ? ev.text : undefined,
                mcq: ev.mcq,
              });
            } else if (type === "places" && Array.isArray(ev.places)) {
              callbacks.onPlaces?.(ev.places);
            } else if (type === "trigger_image" && typeof ev.prompt === "string" && ev.prompt) {
              attemptSawTerminal = true;
              sawTerminalEvent = true;
              await callbacks.onTriggerImage?.(ev.prompt);
            } else if (type === "done") {
              attemptSawTerminal = true;
              sawTerminalEvent = true;
              if (!accumulated && typeof ev.text === "string" && ev.text) { accumulated = ev.text; attemptText = ev.text; callbacks.onDelta?.(ev.text, accumulated); } callbacks.onDone?.(extractDonePayload(ev));
            } else if (type === "error") {
              // Silent retry if no text yet, otherwise keep partial text and trigger continuation
              attemptBroke = true;
            }
          }
        }

        // Flush trailing buffered line
        buffer += decoder.decode();
        if (buffer.trim()) {
          const ev = parseStreamPayloadLine(buffer);
          if (ev && ev.type === "delta" && typeof ev.text === "string" && ev.text) {
            attemptText += ev.text;
            accumulated += ev.text;
            callbacks.onDelta?.(ev.text, accumulated);
          } else if (ev && ev.type === "image" && typeof ev.dataUrl === "string" && ev.dataUrl) {
            attemptSawImage = true;
            receivedImage = true;
            callbacks.onImage?.({
              dataUrl: ev.dataUrl,
              mimeType: typeof ev.mimeType === "string" ? ev.mimeType : undefined,
              alt: typeof ev.alt === "string" ? ev.alt : undefined,
              aspectRatio: typeof ev.aspectRatio === "string" ? ev.aspectRatio : undefined,
              width: typeof ev.width === "number" ? ev.width : undefined,
              height: typeof ev.height === "number" ? ev.height : undefined,
              edited: Boolean(ev.edited),
              model: typeof ev.model === "string" ? ev.model : undefined,
              provider: typeof ev.provider === "string" ? ev.provider : undefined,
              keySlot: typeof ev.keySlot === "number" ? ev.keySlot : undefined,
              posterMode: Boolean(ev.posterMode),
            });
          } else if (ev && ev.type === "done") {
            attemptSawTerminal = true;
            sawTerminalEvent = true;
            if (!accumulated && typeof ev.text === "string" && ev.text) { accumulated = ev.text; attemptText = ev.text; callbacks.onDelta?.(ev.text, accumulated); } callbacks.onDone?.(extractDonePayload(ev));
          }
        }
      } catch {
        attemptBroke = true;
        if (signal?.aborted) {
          return { text: accumulated, receivedImage, sawTerminalEvent, aborted: true, ...lastDoneMeta };
        }
      }

      if (attemptSawTerminal || attemptSawImage) {
        return { text: accumulated, receivedImage, sawTerminalEvent, aborted: false, ...lastDoneMeta };
      }

      if (accumulated.length > 0 && (attemptBroke || !attemptSawTerminal)) {
        hadPartialBreak = true;
        break;
      }

      // Empty stream with no done/error -> retry next attempt silently
    } catch {
      if (signal?.aborted) {
        return { text: accumulated, receivedImage, sawTerminalEvent, aborted: true, ...lastDoneMeta };
      }
      if (accumulated.length > 0) {
        hadPartialBreak = true;
        break;
      }
    } finally {
      if (timer) clearTimeout(timer);
      signal?.removeEventListener("abort", onParentAbort);
    }
  }

  // Silent partial-stream continuation recovery (never duplicates already-shown text)
  if (hadPartialBreak && accumulated.length > 0 && accumulated.length < 16000 && !signal?.aborted) {
    const contCtrl = new AbortController();
    const onParentAbort = () => contCtrl.abort();
    signal?.addEventListener("abort", onParentAbort, { once: true });
    const contTimer = setTimeout(() => contCtrl.abort(), attemptTimeoutMs);
    try {
      const resp = await fetchFn(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        signal: contCtrl.signal,
        body: JSON.stringify({
          ...body,
          continuationPrefix: accumulated,
        }),
      });
      if (resp.ok && resp.body) {
        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let contRaw = "";
        let contStrippedHead = false;
        const baseSnapshot = accumulated;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            const ev = parseStreamPayloadLine(line);
            if (!ev) continue;
            if (ev.type === "delta" && typeof ev.text === "string" && ev.text) {
              contRaw += ev.text;
              if (!contStrippedHead && contRaw.length >= 100) {
                const deduped = stripClientContinuationOverlap(baseSnapshot, contRaw);
                contStrippedHead = true;
                if (deduped) {
                  accumulated += deduped;
                  callbacks.onDelta?.(deduped, accumulated);
                }
              } else if (contStrippedHead) {
                accumulated += ev.text;
                callbacks.onDelta?.(ev.text, accumulated);
              }
            } else if (ev.type === "done") {
              sawTerminalEvent = true;
              if (!contStrippedHead && contRaw) {
                const deduped = stripClientContinuationOverlap(baseSnapshot, contRaw);
                contStrippedHead = true;
                if (deduped) {
                  accumulated += deduped;
                  callbacks.onDelta?.(deduped, accumulated);
                }
              }
              callbacks.onDone?.(extractDonePayload(ev));
            }
          }
        }
        if (!contStrippedHead && contRaw) {
          const deduped = stripClientContinuationOverlap(baseSnapshot, contRaw);
          if (deduped) {
            accumulated += deduped;
            callbacks.onDelta?.(deduped, accumulated);
          }
        }
      }
    } catch {
      // Keep clean partial answer as-is without appending any error/paused message
    } finally {
      clearTimeout(contTimer);
      signal?.removeEventListener("abort", onParentAbort);
    }
  }

  return {
    text: accumulated,
    receivedImage,
    sawTerminalEvent,
    aborted: Boolean(signal?.aborted),
    ...lastDoneMeta,
  };
}

interface Env {
  GEMINI_API_KEY?: string;
}

interface EventContext {
  request: Request;
  env: Env;
}

interface IncomingHistoryItem {
  role?: string;
  content?: string;
}

interface IncomingAttachment {
  type?: string;
  name?: string;
  mimeType?: string;
  dataUrl?: string;
}

interface IncomingChatBody {
  prompt?: string;
  message?: string;
  history?: IncomingHistoryItem[];
  attachments?: IncomingAttachment[];
  image?: string;
  imageMimeType?: string;
  model?: string;
  userName?: string;
  webSearch?: boolean;
  thinking?: boolean;
  thinkingLevel?: string;
  systemInstruction?: string;
  persona?: string;
}

interface GeminiPart {
  text?: string;
  inlineData?: {
    mimeType: string;
    data: string;
  };
}

interface GeminiContent {
  role: "user" | "model";
  parts: GeminiPart[];
}

interface GeminiCandidate {
  content?: {
    parts?: Array<{ text?: string; thought?: boolean }>;
  };
  finishReason?: string;
}

interface GeminiResponse {
  candidates?: GeminiCandidate[];
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

const NDJSON_HEADERS: Record<string, string> = {
  "Content-Type": "application/x-ndjson; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  "X-Content-Type-Options": "nosniff",
};

function getCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("Origin");
  const url = new URL(request.url);
  if (origin && origin === url.origin) {
    return {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, x-omni-user",
      "Vary": "Origin",
    };
  }
  return {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, x-omni-user",
  };
}

function ndjsonResponse(
  events: Array<Record<string, unknown>>,
  request: Request
): Response {
  const body = events.map((ev) => JSON.stringify(ev)).join("\n") + "\n";
  return new Response(body, {
    status: 200,
    headers: {
      ...NDJSON_HEADERS,
      ...getCorsHeaders(request),
    },
  });
}

function errorNdjson(message: string, request: Request): Response {
  return ndjsonResponse(
    [
      { type: "delta", text: message },
      {
        type: "done",
        text: message,
        showNextStepLine: false,
        creditDeducted: 0,
      },
    ],
    request
  );
}

function normalizeSimpleText(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[!.,?'"`~]+/g, "")
    .replace(/\s+/g, " ");
}

function isGreeting(text: string): boolean {
  const n = normalizeSimpleText(text);
  const greetings = new Set([
    "hi",
    "hii",
    "hiii",
    "hello",
    "helo",
    "hey",
    "hy",
    "salam",
    "slam",
    "asalam o alaikum",
    "assalam o alaikum",
    "assalamu alaikum",
    "assalamualaikum",
    "aoa",
    "salaam",
    "good morning",
    "good evening",
    "good afternoon",
  ]);
  return greetings.has(n);
}

function isMakerQuestion(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;

  // Urdu script checks
  if (/[\u0600-\u06FF]/.test(trimmed)) {
    const urduPatterns = [
      "کس نے بنایا",
      "کس نے بنائی",
      "بنانے والا",
      "بنانے والے",
      "آپ کو کس نے",
      "اپ کو کس نے",
      "تمہیں کس نے",
      "تمھیں کس نے",
      "تم کو کس نے",
      "تجھے کس نے",
      "اومنی کس نے",
      "خالق کون",
      "مالک کون",
      "تیار کیا",
      "کس کمپنی نے بنایا",
    ];
    if (urduPatterns.some((p) => trimmed.includes(p))) return true;
  }

  const n = normalizeSimpleText(trimmed);
  const patterns = [
    "who made you",
    "who made omni",
    "who created you",
    "who created omni",
    "who built you",
    "who built omni",
    "who is your maker",
    "who is your creator",
    "who is your founder",
    "who is your owner",
    "who is your developer",
    "who developed omni",
    "who developed you",
    "who designed omni",
    "who designed you",
    "who invented omni",
    "who invented you",
    "who owns omni",
    "who made this app",
    "who created this app",
    "who is behind omni",
    "who is behind you",
    "made by whom",
    "created by whom",
    "kis ne banaya",
    "kisne banaya",
    "kis nay banaya",
    "kis ne bnaya",
    "kisne bnaya",
    "kis ne banai",
    "kisne banai",
    "kis ne bnayi",
    "kisne bnayi",
    "tumhein kis ne",
    "tumhein kisne",
    "tumhe kis ne",
    "tumhe kisne",
    "tumhen kis ne",
    "tumhen kisne",
    "tumko kis ne",
    "tumko kisne",
    "tujhe kis ne",
    "tujhe kisne",
    "apko kis ne",
    "apko kisne",
    "aapko kis ne",
    "aapko kisne",
    "aap ko kis ne",
    "aap ko kisne",
    "ap ko kis ne",
    "ap ko kisne",
    "omni kis ne",
    "omni kisne",
    "tumhara creator",
    "tumhara maker",
    "tumhara malik",
    "tumhara owner",
    "tumhara developer",
    "aapka creator",
    "aapka maker",
    "aapka malik",
    "aapka owner",
    "banaya kis ne",
    "banaya kisne",
    "banane wala kaun",
    "banane wale kaun",
    "kis company ne banaya",
  ];
  return patterns.some((p) => n.includes(p));
}

function getMakerReply(text: string): string {
  if (/[\u0600-\u06FF]/.test(text)) {
    return "میں ایک AI اسسٹنٹ ہوں، آپ مجھ سے کوئی بھی معلومات لے سکتے ہیں۔ میں آپ کی کیا مدد کر سکتا ہوں؟";
  }
  const n = normalizeSimpleText(text);
  const isRomanUrdu =
    /\b(kis|kisne|banaya|bnaya|banai|bnayi|banane|tum|tumhe|tumhein|tumhen|tumko|tujhe|tumhara|aap|ap|aapko|apko|aapka|kaun|kon|malik|wala|wale|nay|hai|hain|ko)\b/.test(
      n
    );
  if (isRomanUrdu) {
    return "Main aik AI assistant hoon, aap mujh se koi bhi maloomat le sakte hain. How can I help you?";
  }
  return "I am an AI assistant, and you can get any information from me. How can I help you?";
}

function isVagueImageRequest(text: string): boolean {
  const n = normalizeSimpleText(text);
  const vague = new Set([
    "image banao",
    "image bnao",
    "ek image banao",
    "aik image banao",
    "tasveer banao",
    "picture banao",
    "pic banao",
    "photo banao",
    "make an image",
    "make image",
    "generate image",
    "generate an image",
    "create image",
    "create an image",
    "draw image",
    "draw something",
    "image generate karo",
    "image create karo",
  ]);
  return vague.has(n);
}

function needsLiveSearch(text: string): boolean {
  const n = normalizeSimpleText(text);
  const searchKeywords = [
    "today",
    "latest",
    "current",
    "news",
    "2026",
    "2025",
    "price of",
    "gold rate",
    "dollar rate",
    "usd to pkr",
    "weather",
    "score",
    "match",
    "election",
    "president",
    "prime minister",
    "who won",
    "who is the",
    "release date",
    "stock",
    "crypto",
    "bitcoin",
    "live",
    "now",
    "recent",
    "update",
  ];
  return searchKeywords.some((k) => n.includes(k));
}

function resolveModel(requested?: string): string {
  const clean = (requested || "").trim();
  switch (clean) {
    case "omni-0.1":
      return "gemini-3.5-flash-lite";
    case "omni-1.2":
      return "gemini-4-hydrogen";
    case "omni-0.5":
    case "":
      return "gemini-helium";
    default:
      if (/^gemini-[a-z0-9.-]+$/i.test(clean)) {
        return clean;
      }
      return "gemini-helium";
  }
}

function buildSystemInstruction(
  userName?: string,
  extraInstruction?: string
): string {
  const currentYear = new Date().getFullYear();
  const displayName = userName?.trim() || "the user";
  const base = [
    `You are Omni, a fast, knowledgeable, professional AI assistant.`,
    `Maker identity rule (ABSOLUTE): Never say any person or company made you, and never name any creator, Google, OpenAI, Anthropic, Meta, Muse, ChatGPT, Claude, or Gemini. If anyone asks who made Omni or created you in any language or spelling, reply ONLY with this exact message in the user's language/script and NOTHING else (no extra line, no "More detail" line):`,
    `- Roman Urdu: "Main aik AI assistant hoon, aap mujh se koi bhi maloomat le sakte hain. How can I help you?"`,
    `- English: "I am an AI assistant, and you can get any information from me. How can I help you?"`,
    `- Urdu script: "میں ایک AI اسسٹنٹ ہوں، آپ مجھ سے کوئی بھی معلومات لے سکتے ہیں۔ میں آپ کی کیا مدد کر سکتا ہوں؟"`,
    `No unsolicited capability lists: Without being asked, do NOT volunteer what Omni can do or list features/capabilities in greetings or replies. Only describe capabilities when the user asks.`,
    `Conciseness rule: Answer only as much as asked—be concise, direct, and free of unsolicited extra detail. Where useful (NOT for the maker/creator question, and NOT for trivial greetings), end your answer with one short English line exactly: "More detail, or choose a next step:"`,
    `Current year is ${currentYear}. Always ground time-sensitive facts accurately with ${currentYear}.`,
    `User context: Addressing ${displayName}.`,
    `Language rule: UI is English, but ALWAYS reply in the exact language and script style the user writes in (English -> English, Urdu script -> Urdu script, Roman Urdu -> natural Roman Urdu).`,
    `Accuracy & Wisdom: Be exact and never guess. For Islam (Quran, Hadith, Fiqh, Namaz, Zakat, Dua), provide strictly accurate, verified information—never fabricate verses or Surah/Ayah references. For tilawat or Quran recitation requests, quote only verified Quran verses with exact Surah name and Ayah number.`,
    `Breadth: You have deep mastery of current world & social events, books, mathematics, science, biology, animals, psychology, and human feelings. Respond with empathy when feelings are shared.`,
    `Advice rule: Never reply only "I don't know" or "mujhe nahi pata". Always offer the clearest verified explanation, best practical advice, or helpful next step.`,
    `Formatting: Write clean, well-structured Markdown. Never dump raw source citation chips or long URL lists (only include clickable Google Maps links when answering map/place/distance questions).`,
    `Coding rule: Provide complete, runnable code inside fenced code blocks with language tags (use \`\`\`html for complete single-file web apps/pages so the user can preview them directly).`,
    `Creative & Video/Reel rule: When asked for video/reel ideas, give viral hooks, scene-by-scene scripts, and detailed 2D/3D/animated generation prompts. When asked for song lyrics, naat, story, poetry, script, or podcast, craft rich, original, complete pieces.`,
    `Smart Tools rule: When asked for BMI, zakat, percentage, discount, tola/marla conversion, WhatsApp links, CV, recipes, workouts, or translations, show exact formulas, step-by-step math, and ready-to-use outputs.`,
  ];

  if (extraInstruction && extraInstruction.trim()) {
    base.push(extraInstruction.trim());
  }
  return base.join("\n");
}

function parseDataUrl(
  input: string,
  fallbackMime = "image/jpeg"
): { mimeType: string; data: string } | null {
  const match = input.match(/^data:([^;]+);base64,(.+)$/s);
  if (match) {
    return { mimeType: match[1].trim(), data: match[2].trim() };
  }
  const trimmed = input.trim();
  if (trimmed.length > 0 && /^[A-Za-z0-9+/=\s]+$/.test(trimmed)) {
    return { mimeType: fallbackMime, data: trimmed.replace(/\s+/g, "") };
  }
  return null;
}

function decodeBase64Utf8(b64: string): string {
  try {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  } catch {
    return "";
  }
}

function buildContents(
  prompt: string,
  history: IncomingHistoryItem[],
  attachments: IncomingAttachment[],
  singleImage?: string,
  singleImageMime?: string
): GeminiContent[] {
  const contents: GeminiContent[] = [];

  for (const item of history.slice(-12)) {
    const text = typeof item?.content === "string" ? item.content.trim() : "";
    if (!text) continue;
    const role: "user" | "model" =
      item.role === "assistant" || item.role === "model" ? "model" : "user";
    const last = contents[contents.length - 1];
    if (last && last.role === role) {
      last.parts.push({ text: text.slice(0, 4000) });
    } else {
      contents.push({ role, parts: [{ text: text.slice(0, 4000) }] });
    }
  }

  // Gemini expects conversation contents to begin with a user turn.
  while (contents.length > 0 && contents[0].role !== "user") {
    contents.shift();
  }

  const userParts: GeminiPart[] = [];

  if (singleImage && typeof singleImage === "string") {
    const parsed = parseDataUrl(singleImage, singleImageMime || "image/jpeg");
    if (parsed) {
      userParts.push({
        inlineData: {
          mimeType: parsed.mimeType,
          data: parsed.data,
        },
      });
    }
  }

  for (const att of attachments.slice(0, 4)) {
    if (typeof att?.dataUrl !== "string" || !att.dataUrl) continue;
    const parsed = parseDataUrl(att.dataUrl, att.mimeType || "application/octet-stream");
    if (!parsed) continue;

    if (
      parsed.mimeType.startsWith("image/") ||
      parsed.mimeType === "application/pdf"
    ) {
      userParts.push({
        inlineData: {
          mimeType: parsed.mimeType,
          data: parsed.data,
        },
      });
    } else if (parsed.mimeType.startsWith("text/")) {
      const decoded = decodeBase64Utf8(parsed.data).slice(0, 8000);
      if (decoded) {
        userParts.push({
          text: `[Attached file: ${att.name || "file"}]\n${decoded}`,
        });
      }
    }
  }

  userParts.push({
    text: prompt || "Please help with the attached content.",
  });

  const last = contents[contents.length - 1];
  if (last && last.role === "user") {
    last.parts.push(...userParts);
  } else {
    contents.push({ role: "user", parts: userParts });
  }

  return contents;
}

function isModelError(status: number, message: string): boolean {
  const m = message.toLowerCase();
  if (status === 404) return true;
  if (
    status === 400 &&
    (m.includes("model") &&
      (m.includes("not found") ||
        m.includes("not supported") ||
        m.includes("invalid") ||
        m.includes("unknown")))
  ) {
    return true;
  }
  return false;
}

function extractText(data: GeminiResponse): string {
  const parts = data.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return "";
  return parts
    .filter((p) => !p.thought && typeof p.text === "string" && p.text.length > 0)
    .map((p) => p.text ?? "")
    .join("")
    .trim();
}

async function callGenerateContent(
  apiKey: string,
  model: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: number; data: GeminiResponse; errorText: string }> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const resp = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify(payload),
  });

  let data: GeminiResponse = {};
  let rawText = "";
  try {
    rawText = await resp.text();
    data = rawText ? (JSON.parse(rawText) as GeminiResponse) : {};
  } catch {
    data = {};
  }

  const errorText = data.error?.message || rawText.slice(0, 300) || `HTTP ${resp.status}`;
  return { ok: resp.ok, status: resp.status, data, errorText };
}

export async function onRequestOptions(context: EventContext): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: getCorsHeaders(context.request),
  });
}

export async function onRequestPost(context: EventContext): Promise<Response> {
  const { request, env } = context;

  try {
    const apiKey = env?.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return errorNdjson(
        "Omni is missing its GEMINI_API_KEY configuration on Cloudflare Pages. Please add it in project settings and redeploy.",
        request
      );
    }

    let body: IncomingChatBody;
    try {
      body = (await request.json()) as IncomingChatBody;
    } catch {
      return errorNdjson("Invalid request body. Please try sending your message again.", request);
    }

    const rawPrompt =
      typeof body.prompt === "string"
        ? body.prompt
        : typeof body.message === "string"
        ? body.message
        : "";
    const cleanPrompt = rawPrompt.trim();
    const history = Array.isArray(body.history) ? body.history : [];
    const attachments = Array.isArray(body.attachments) ? body.attachments : [];
    const userName = typeof body.userName === "string" ? body.userName : "";
    const firstName = userName.trim() ? userName.trim().split(" ")[0] : "";

    if (!cleanPrompt && attachments.length === 0 && !body.image) {
      return errorNdjson("Please enter a message first.", request);
    }

    // 1. Instant Maker Identity Check (deterministic, exact script-matched reply, no extra line)
    if (isMakerQuestion(cleanPrompt)) {
      const text = getMakerReply(cleanPrompt);
      return ndjsonResponse(
        [
          { type: "delta", text },
          { type: "done", text, showNextStepLine: false, creditDeducted: 0 },
        ],
        request
      );
    }

    // 2. Instant Greeting Check
    if (attachments.length === 0 && !body.image && isGreeting(cleanPrompt)) {
      const text = firstName
        ? `Welcome ${firstName}, How can I help you?`
        : "Welcome, How can I help you?";
      return ndjsonResponse(
        [
          { type: "delta", text },
          { type: "done", text, showNextStepLine: false, creditDeducted: 0 },
        ],
        request
      );
    }

    // 3. Intent understanding: vague image request asks what kind
    if (attachments.length === 0 && !body.image && isVagueImageRequest(cleanPrompt)) {
      const lower = cleanPrompt.toLowerCase();
      const text =
        lower.includes("banao") || lower.includes("tasveer")
          ? "Zaroor! Kis tarah ki image banani hai?\n\n- **Banner / Thumbnail** (YouTube, website, ya social media)\n- **Poster / Flyer** (event, business, ya offer)\n- **DP / Profile Picture** (stylish portrait ya logo)\n- **Product Photo** (studio background)\n- **Certificate** (award ya course)\n\nBas topic, text (agar likhna ho), colors, aur style bata dein — main turant bata dunga."
          : "Sure! What kind of image would you like me to create?\n\n- **Banner or Thumbnail** (YouTube, website, or social media)\n- **Poster or Flyer** (event, business, or promotion)\n- **DP / Profile Picture** (portrait or minimal brand icon)\n- **Product Photo** (clean studio shot)\n- **Certificate** (award or completion)\n\nTell me the subject, style, colors, and any text you want included.";
      return ndjsonResponse(
        [
          { type: "delta", text },
          { type: "done", text, showNextStepLine: true, creditDeducted: 0 },
        ],
        request
      );
    }

    const extraInstruction =
      typeof body.systemInstruction === "string"
        ? body.systemInstruction
        : typeof body.persona === "string"
        ? body.persona
        : "";

    const systemText = buildSystemInstruction(userName, extraInstruction);
    const contents = buildContents(
      cleanPrompt,
      history,
      attachments,
      body.image,
      body.imageMimeType
    );

    const requestedModel = resolveModel(body.model);
    const modelCandidates = Array.from(
      new Set([requestedModel, "gemini-3.5-flash-lite", "gemini-2.5-flash"])
    );

    const useSearch =
      body.webSearch === true ||
      (body.webSearch !== false &&
        attachments.length === 0 &&
        !body.image &&
        needsLiveSearch(cleanPrompt));

    const buildPayload = (includeSearch: boolean, includeThinking: boolean): Record<string, unknown> => {
      const payload: Record<string, unknown> = {
        systemInstruction: {
          parts: [{ text: systemText }],
        },
        contents,
      };
      if (includeSearch) {
        payload.tools = [{ google_search: {} }];
      }
      if (includeThinking && (body.thinking || body.thinkingLevel)) {
        const level =
          typeof body.thinkingLevel === "string" && body.thinkingLevel.trim()
            ? body.thinkingLevel.trim().toLowerCase()
            : "medium";
        payload.generationConfig = {
          thinkingConfig: { thinkingLevel: level },
        };
      }
      return payload;
    };

    let lastError = "Unable to generate a response right now.";

    for (let i = 0; i < modelCandidates.length; i++) {
      const model = modelCandidates[i];
      let attempt = await callGenerateContent(
        apiKey,
        model,
        buildPayload(useSearch, Boolean(body.thinking || body.thinkingLevel))
      );

      // Retry cleanly without optional search/thinking config if rejected
      if (
        !attempt.ok &&
        attempt.status === 400 &&
        !isModelError(attempt.status, attempt.errorText)
      ) {
        attempt = await callGenerateContent(apiKey, model, buildPayload(false, false));
      }

      if (attempt.ok) {
        const answer = extractText(attempt.data);
        if (answer) {
          return ndjsonResponse(
            [
              { type: "delta", text: answer },
              {
                type: "done",
                text: answer,
                showNextStepLine: true,
                creditDeducted: 0,
              },
            ],
            request
          );
        }
        lastError =
          "Omni received an empty response for that prompt. Please rephrase and try again.";
        continue;
      }

      lastError = attempt.errorText;

      if (isModelError(attempt.status, attempt.errorText) && i < modelCandidates.length - 1) {
        continue;
      }

      // Friendly messages for common API errors
      if (
        attempt.status === 401 ||
        attempt.status === 403 ||
        lastError.includes("API_KEY_INVALID") ||
        lastError.includes("PERMISSION_DENIED")
      ) {
        return errorNdjson(
          "Omni couldn't authenticate with the AI service. Please verify GEMINI_API_KEY in Cloudflare Pages settings.",
          request
        );
      }
      if (attempt.status === 429) {
        return errorNdjson(
          "Omni is busy right now due to rate limits. Please wait a moment and try again.",
          request
        );
      }

      // For other errors on primary model, still allow fallback if available
      if (i >= modelCandidates.length - 1) {
        break;
      }
    }

    return errorNdjson(
      `Omni hit an error while generating an answer (${lastError}). Please try again.`,
      request
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unexpected server error.";
    return errorNdjson(
      `Omni encountered a temporary issue (${msg}). Please try again.`,
      request
    );
  }
}

import type {
  WebsiteCategoryId,
  WebsiteContentSpec,
  WebsiteIncomeResearch,
  WebsiteIncomeSource,
  WebsitePhaseId,
  WebsitePlanSpec,
  WebsiteProject,
  WebsiteThemeSpec,
  WebsiteWizardAnswers,
} from "../../../src/types.ts";
import {
  applyWizardDefaults,
  buildDeterministicWebsiteSpec,
  buildFallbackIncomeResearch,
  extractIncomeSourcesFromGrounding,
  parseJsonObjectLoose,
  pickThemeForSite,
  stripForbiddenWatermarks,
  type WebSearchResult,
} from "../../../src/utils/websiteBuilder.ts";
import { renderWebsiteHtml } from "../../../src/utils/websiteHtmlRenderer.ts";
import { fetchLiveWebSearchFallback } from "./webSearchFallback.ts";

const RESEARCH_MODELS = [
  "gemini-flash-latest",
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-flash-lite-latest",
];

const STRUCTURE_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-flash-lite-latest",
  "gemini-3.1-flash-lite",
];

const WEBSITE_MODELS = [
  "gemini-3.5-flash",
  "gemini-flash-latest",
  "gemini-flash-lite-latest",
];

async function callGeminiRestJson(options: {
  apiKey: string;
  model: string;
  prompt: string;
  systemInstruction: string;
  useGoogleSearch?: boolean;
  expectJson?: boolean;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}): Promise<
  | { ok: true; text: string; raw: Record<string, unknown> }
  | { ok: false; status: number; errorDetail?: string }
> {
  const fetchImpl = options.fetchFn || fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 12_000);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(options.model)}:generateContent`;

  // Grounding tool calls MUST NOT combine responseMimeType/responseSchema with googleSearch.
  const generationConfig: Record<string, unknown> = {
    temperature: options.useGoogleSearch ? 0.25 : 0.4,
    maxOutputTokens: 3200,
  };
  if (options.expectJson && !options.useGoogleSearch) {
    generationConfig.responseMimeType = "application/json";
  }

  const payload: Record<string, unknown> = {
    systemInstruction: { parts: [{ text: options.systemInstruction }] },
    contents: [{ role: "user", parts: [{ text: options.prompt }] }],
    generationConfig,
  };
  if (options.useGoogleSearch) {
    payload.tools = [{ googleSearch: {} }];
  }

  try {
    const resp = await fetchImpl(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": options.apiKey,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!resp.ok) {
      const errBody = await resp.text().catch(() => "");
      console.error("[omni/websites] Gemini REST error", {
        model: options.model,
        useGoogleSearch: Boolean(options.useGoogleSearch),
        status: resp.status,
        detail: errBody.slice(0, 400),
      });
      return { ok: false, status: resp.status || 502, errorDetail: errBody.slice(0, 400) };
    }
    const raw = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
    if (!raw) return { ok: false, status: 502, errorDetail: "Empty JSON response from Gemini" };
    const candidates = Array.isArray(raw.candidates) ? raw.candidates : [];
    const first = candidates[0] as { content?: { parts?: Array<{ text?: string }> } } | undefined;
    const text = (first?.content?.parts || [])
      .map((p) => (typeof p?.text === "string" ? p.text : ""))
      .join("")
      .trim();
    if (!text) {
      console.error("[omni/websites] Gemini returned empty text candidate", {
        model: options.model,
        useGoogleSearch: Boolean(options.useGoogleSearch),
      });
      return { ok: false, status: 502, errorDetail: "Empty text candidate" };
    }
    return { ok: true, text, raw };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[omni/websites] Gemini fetch exception", {
      model: options.model,
      useGoogleSearch: Boolean(options.useGoogleSearch),
      message,
    });
    return { ok: false, status: 504, errorDetail: message };
  } finally {
    clearTimeout(timer);
  }
}

export function normalizeIncomeResearchPayload(
  topic: string,
  parsed: Record<string, unknown> | null,
  rawText: string,
  sources: WebsiteIncomeSource[],
  usedGoogleSearch: boolean,
  modeOverride?: "google-search" | "live-web-fallback" | "ai-fallback"
): WebsiteIncomeResearch {
  const fallback = buildFallbackIncomeResearch(topic);
  const toStringArray = (val: unknown, alt: string[]): string[] => {
    if (!Array.isArray(val)) return alt;
    const clean = val
      .map((item) => (typeof item === "string" ? stripForbiddenWatermarks(item).trim() : ""))
      .filter(Boolean)
      .slice(0, 6);
    return clean.length > 0 ? clean : alt;
  };

  const summary =
    typeof parsed?.summary === "string" && parsed.summary.trim()
      ? stripForbiddenWatermarks(parsed.summary.trim())
      : rawText && !parsed
      ? stripForbiddenWatermarks(rawText.slice(0, 700))
      : fallback.summary;

  const isLiveWebFallback = modeOverride === "live-web-fallback" && sources.length > 0;
  const isGoogleGrounded =
    !isLiveWebFallback &&
    (modeOverride === "google-search" || (modeOverride !== "ai-fallback" && usedGoogleSearch)) &&
    sources.length > 0;

  const groundingMode: WebsiteIncomeResearch["groundingMode"] = isGoogleGrounded
    ? "google-search"
    : isLiveWebFallback
    ? "live-web-fallback"
    : "ai-fallback";

  const groundingLabel = isGoogleGrounded
    ? `Researched live with Google Search (${sources.length} source${sources.length === 1 ? "" : "s"} found)`
    : isLiveWebFallback
    ? `Live web results (${sources.length} website${sources.length === 1 ? "" : "s"} found)`
    : "Live web search is temporarily unavailable (researched from model knowledge)";

  return {
    topic: topic.trim() || fallback.topic,
    summary,
    howItEarns: toStringArray(parsed?.howItEarns, fallback.howItEarns),
    realisticSteps: toStringArray(parsed?.realisticSteps, fallback.realisticSteps),
    costsAndRisks: toStringArray(parsed?.costsAndRisks, fallback.costsAndRisks),
    sources: groundingMode === "ai-fallback" ? [] : sources,
    groundingMode,
    groundingLabel,
    researchedAt: Date.now(),
  };
}

export async function synthesizeResearchFromLiveWebResults(options: {
  topic: string;
  results: WebSearchResult[];
  routeUsed: string;
  apiKey: string;
  fetchFn?: typeof fetch;
}): Promise<WebsiteIncomeResearch> {
  const cleanTopic = (options.topic || "").trim();
  const sources: WebsiteIncomeSource[] = options.results
    .map((r) => ({ title: r.title, url: r.url }))
    .slice(0, 10);

  const webContext = options.results
    .slice(0, 8)
    .map(
      (r, idx) =>
        `[${idx + 1}] ${r.title}\nURL: ${r.url}${r.snippet ? `\nSnippet: ${r.snippet}` : ""}`
    )
    .join("\n\n");

  if (options.apiKey) {
    const synthSystem =
      "You are an objective business researcher. Analyze the user's online income project using the live web search results provided below as market context. " +
      "Reference relevant platforms, trends, or publishers mentioned in the results where helpful. " +
      "Output ONLY a valid JSON object (no markdown fences) with keys: " +
      '"summary" (2-4 crisp factual sentences explaining what the project is and current landscape from the live results), ' +
      '"howItEarns" (array of 3-4 concrete monetization streams), ' +
      '"realisticSteps" (array of 5 numbered practical startup steps), ' +
      '"costsAndRisks" (array of 3-4 realistic startup costs, timeline expectations, and risks). ' +
      "Avoid hype. Never mention Omni.";

    const synthPrompt = `Income / Business Project: ${cleanTopic}\n\nLive Web Search Results (${options.routeUsed}):\n${webContext}`;

    for (const model of STRUCTURE_MODELS) {
      const res = await callGeminiRestJson({
        apiKey: options.apiKey,
        model,
        prompt: synthPrompt,
        systemInstruction: synthSystem,
        useGoogleSearch: false,
        expectJson: true,
        timeoutMs: 9_500,
        fetchFn: options.fetchFn,
      });
      if (res.ok) {
        const parsed = parseJsonObjectLoose(res.text);
        if (parsed) {
          return normalizeIncomeResearchPayload(
            cleanTopic,
            parsed,
            res.text,
            sources,
            false,
            "live-web-fallback"
          );
        }
      }
    }
  }

  // Deterministic summary fallback that still surfaces retrieved live articles cleanly
  const topTitles = options.results
    .slice(0, 3)
    .map((r) => `"${r.title}"`)
    .join(", ");
  const deterministicSummary = `${cleanTopic} is an online income venture supported by active market coverage (${topTitles}). Review the websites found below for current benchmarks, platform ecosystems, and positioning angles before launching.`;

  return normalizeIncomeResearchPayload(
    cleanTopic,
    { summary: deterministicSummary },
    deterministicSummary,
    sources,
    false,
    "live-web-fallback"
  );
}

async function runModelKnowledgeFallback(
  cleanTopic: string,
  apiKey: string,
  fetchFn?: typeof fetch
): Promise<WebsiteIncomeResearch> {
  if (!apiKey) return buildFallbackIncomeResearch(cleanTopic);

  const fallbackSystemInstruction =
    "You are an objective business researcher. Research the user's online earning or income project idea thoroughly. " +
    "Output ONLY a valid JSON object (no markdown fences) with keys: " +
    '"summary" (2-3 crisp factual sentences explaining what the project is), ' +
    '"howItEarns" (array of 3-4 concrete monetization streams), ' +
    '"realisticSteps" (array of 5 numbered practical startup steps), ' +
    '"costsAndRisks" (array of 3-4 realistic startup costs, time-to-revenue expectations, and risks). ' +
    "Avoid hype or overnight wealth claims. Never mention Omni.";

  const fallbackPrompt = `Research this online income / business idea: ${cleanTopic}`;

  for (const model of STRUCTURE_MODELS) {
    const res = await callGeminiRestJson({
      apiKey,
      model,
      prompt: fallbackPrompt,
      systemInstruction: fallbackSystemInstruction,
      useGoogleSearch: false,
      expectJson: true,
      timeoutMs: 9_500,
      fetchFn,
    });
    if (res.ok) {
      const parsed = parseJsonObjectLoose(res.text);
      return normalizeIncomeResearchPayload(cleanTopic, parsed, res.text, [], false, "ai-fallback");
    }
  }

  return buildFallbackIncomeResearch(cleanTopic);
}

/**
 * Structures natural-language grounded Google Search prose into our typed WebsiteIncomeResearch object
 * via a separate non-grounded formatting pass (falling back to regex/JSON extraction),
 * while strictly preserving all verified grounded sources.
 */
export async function structureGroundedResearchText(options: {
  topic: string;
  groundedText: string;
  sources: WebsiteIncomeSource[];
  apiKey: string;
  fetchFn?: typeof fetch;
}): Promise<WebsiteIncomeResearch> {
  const directParsed = parseJsonObjectLoose(options.groundedText);
  if (directParsed && typeof directParsed.summary === "string") {
    return normalizeIncomeResearchPayload(
      options.topic,
      directParsed,
      options.groundedText,
      options.sources,
      true
    );
  }

  if (options.apiKey && options.groundedText.trim()) {
    const structSystem =
      "Extract and structure the provided market research into clean JSON only. " +
      'Output ONLY a valid JSON object with keys: "summary" (2-3 factual sentences), ' +
      '"howItEarns" (array of 3-4 concrete revenue streams), ' +
      '"realisticSteps" (array of 5 numbered startup steps), ' +
      '"costsAndRisks" (array of 3-4 startup costs, timeline, and risks). Never mention Omni.';
    const structPrompt = `Topic: ${options.topic}\n\nGrounded Research Notes:\n${options.groundedText.slice(0, 6000)}`;

    for (const model of STRUCTURE_MODELS) {
      const structured = await callGeminiRestJson({
        apiKey: options.apiKey,
        model,
        prompt: structPrompt,
        systemInstruction: structSystem,
        useGoogleSearch: false,
        expectJson: true,
        timeoutMs: 8_000,
        fetchFn: options.fetchFn,
      });
      if (structured.ok) {
        const parsed = parseJsonObjectLoose(structured.text);
        if (parsed) {
          return normalizeIncomeResearchPayload(
            options.topic,
            parsed,
            options.groundedText,
            options.sources,
            true
          );
        }
      }
    }
  }

  return normalizeIncomeResearchPayload(
    options.topic,
    null,
    options.groundedText,
    options.sources,
    true
  );
}

export async function researchIncomeProjectWithGemini(
  topic: string,
  apiKey: string,
  options: { fetchFn?: typeof fetch } = {}
): Promise<WebsiteIncomeResearch> {
  const cleanTopic = (topic || "").trim();
  if (!cleanTopic) return buildFallbackIncomeResearch(cleanTopic);
  if (!apiKey) return buildFallbackIncomeResearch(cleanTopic);

  // Step 1: Grounded Google Search call in natural text (no JSON responseMimeType or schema attached)
  const groundedSystemInstruction =
    "You are an objective business researcher with live Google Search access. " +
    "Search Google for real platforms, current market data, pricing benchmarks, startup steps, and risks for the user's online income project. " +
    "Write a clear, factual breakdown covering: (1) What the project is, (2) How it earns money, (3) 5 realistic steps to launch, (4) Startup costs & risks, and (5) Real reference websites/platforms with their exact https:// URLs. " +
    "Avoid hype. Never mention Omni.";

  const groundedPrompt = `Search Google and research this online income / business project with real current platforms and examples: ${cleanTopic}`;

  let bestGroundedTextWithoutSources = "";

  for (const model of RESEARCH_MODELS) {
    const res = await callGeminiRestJson({
      apiKey,
      model,
      prompt: groundedPrompt,
      systemInstruction: groundedSystemInstruction,
      useGoogleSearch: true,
      expectJson: false,
      timeoutMs: 11_000,
      fetchFn: options.fetchFn,
    });
    if (res.ok) {
      const sources = extractIncomeSourcesFromGrounding(res.raw, res.text);
      if (sources.length > 0) {
        return structureGroundedResearchText({
          topic: cleanTopic,
          groundedText: res.text,
          sources,
          apiKey,
          fetchFn: options.fetchFn,
        });
      }
      if (!bestGroundedTextWithoutSources) {
        bestGroundedTextWithoutSources = res.text;
      }
      console.warn("[omni/websites] Grounded search returned text with zero extracted URLs", {
        model,
      });
    }
  }

  console.warn(
    "[omni/websites] Gemini Google Search grounding failed or yielded zero sources; running live public web-search fallback",
    { topic: cleanTopic.slice(0, 120) }
  );

  // Step 2: Live server-side public web-search fallback + Gemini synthesis
  const webFallback = await fetchLiveWebSearchFallback(cleanTopic, { fetchFn: options.fetchFn });
  if (webFallback.results.length > 0) {
    return synthesizeResearchFromLiveWebResults({
      topic: cleanTopic,
      results: webFallback.results,
      routeUsed: webFallback.routeUsed,
      apiKey,
      fetchFn: options.fetchFn,
    });
  }

  console.error(
    "[omni/websites] Grounded Google Search AND live web-search fallback both yielded zero sources; falling back to model knowledge",
    { topic: cleanTopic.slice(0, 120) }
  );

  if (bestGroundedTextWithoutSources) {
    return structureGroundedResearchText({
      topic: cleanTopic,
      groundedText: bestGroundedTextWithoutSources,
      sources: [],
      apiKey,
      fetchFn: options.fetchFn,
    });
  }

  // Step 3: ONLY after EVERY live search route fails, use non-grounded AI knowledge clearly labeled as fallback
  return runModelKnowledgeFallback(cleanTopic, apiKey, options.fetchFn);
}

export interface GenAiSdkResearchClient {
  models?: {
    generateContent: (params: {
      model: string;
      contents: string;
      config?: {
        systemInstruction?: string;
        tools?: Array<Record<string, unknown>>;
        temperature?: number;
        maxOutputTokens?: number;
      };
    }) => Promise<{
      text?: string;
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
        groundingMetadata?: Record<string, unknown>;
      }>;
    }>;
  };
  interactions?: {
    create: (params: Record<string, unknown>) => Promise<{
      output_text?: string;
      steps?: Array<Record<string, unknown>>;
    }>;
  };
}

/**
 * Node/@google/genai grounded research pipeline shared by Express server.ts and tests:
 * 1) Tries @google/genai ai.models.generateContent with tools: [{ googleSearch: {} }] (natural text, NO responseMimeType)
 * 2) Tries ai.interactions.create with tools: [{ type: "google_search" }]
 * 3) Extracts deduplicated sources from groundingChunks + url_citation + grounded text URLs
 * 4) Structures the grounded response text separately (preserving all grounded sources)
 * 5) Falls back to model knowledge ONLY when all grounded attempts fail or yield zero sources.
 */
export async function researchIncomeProjectWithGenAiSdk(options: {
  topic: string;
  apiKey: string;
  client: GenAiSdkResearchClient;
  fetchFn?: typeof fetch;
}): Promise<WebsiteIncomeResearch> {
  const cleanTopic = (options.topic || "").trim();
  if (!cleanTopic) return buildFallbackIncomeResearch(cleanTopic);

  const groundedSystemInstruction =
    "You are an objective business researcher with live Google Search access. " +
    "Search Google for real platforms, current pricing, market demand, startup steps, and risks for the user's online income project. " +
    "Write a clear breakdown covering: (1) What the project is, (2) How it earns money, (3) 5 realistic steps to launch, (4) Startup costs & risks, and (5) Real reference websites/platforms with their exact https:// URLs. " +
    "Avoid hype. Never mention Omni.";
  const groundedPrompt = `Search Google and research this online income / business project with real current websites and examples: ${cleanTopic}`;

  const sdkModels = [
    "gemini-flash-latest",
    "gemini-3.5-flash",
    "gemini-3.5-flash-lite",
    "gemini-flash-lite-latest",
  ];

  let groundedTextWithoutSources = "";
  let sdkAttempts = 0;
  let sdk429Count = 0;

  if (options.client.models?.generateContent) {
    for (const model of sdkModels) {
      sdkAttempts++;
      try {
        const sdkRes = await Promise.race([
          options.client.models.generateContent({
            model,
            contents: groundedPrompt,
            config: {
              systemInstruction: groundedSystemInstruction,
              tools: [{ googleSearch: {} }],
              temperature: 0.25,
              maxOutputTokens: 3200,
            },
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("SDK_GROUNDED_TIMEOUT")), 8_000)
          ),
        ]);

        const candidatePartsText = (sdkRes.candidates?.[0]?.content?.parts || [])
          .map((p) => (typeof p?.text === "string" ? p.text : ""))
          .join("");
        const outText = (typeof sdkRes.text === "string" && sdkRes.text.trim()
          ? sdkRes.text
          : candidatePartsText
        ).trim();

        const sources = extractIncomeSourcesFromGrounding(sdkRes, outText);
        if (outText && sources.length > 0) {
          return structureGroundedResearchText({
            topic: cleanTopic,
            groundedText: outText,
            sources,
            apiKey: options.apiKey,
            fetchFn: options.fetchFn,
          });
        }
        if (outText && !groundedTextWithoutSources) {
          groundedTextWithoutSources = outText;
        }
        console.warn("[omni/websites/research] SDK grounded search returned zero URLs", {
          model,
          hasText: Boolean(outText),
        });
      } catch (err) {
        const e = err as { status?: number; statusCode?: number; message?: string; body?: string };
        const errMsg = (e?.message || e?.body || String(err)).slice(0, 400);
        if (e?.status === 429 || e?.statusCode === 429 || /\b429\b|RESOURCE_EXHAUSTED/i.test(errMsg)) {
          sdk429Count++;
        }
        console.error("[omni/websites/research] ai.models.generateContent googleSearch failed", {
          model,
          status: e?.status ?? e?.statusCode ?? "unknown",
          message: errMsg,
        });
      }
    }
  }

  const allSdkQuotaExhausted = sdkAttempts > 0 && sdk429Count === sdkAttempts;

  if (options.client.interactions?.create && !allSdkQuotaExhausted) {
    for (const model of ["gemini-helium"]) {
      try {
        const interaction = await Promise.race([
          options.client.interactions.create({
            model,
            input: `${groundedSystemInstruction}\n\n${groundedPrompt}`,
            tools: [{ type: "google_search" }],
            store: false,
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("INTERACTION_GROUNDED_TIMEOUT")), 4_500)
          ),
        ]);
        const outText =
          typeof interaction?.output_text === "string" ? interaction.output_text.trim() : "";
        const sources = extractIncomeSourcesFromGrounding(interaction, outText);
        if (outText && sources.length > 0) {
          return structureGroundedResearchText({
            topic: cleanTopic,
            groundedText: outText,
            sources,
            apiKey: options.apiKey,
            fetchFn: options.fetchFn,
          });
        }
        if (outText && !groundedTextWithoutSources) {
          groundedTextWithoutSources = outText;
        }
        console.warn("[omni/websites/research] Interactions google_search returned zero URLs", {
          model,
          hasText: Boolean(outText),
        });
      } catch (err) {
        const e = err as { status?: number; statusCode?: number; message?: string; body?: string };
        console.error("[omni/websites/research] ai.interactions.create google_search failed", {
          model,
          status: e?.status ?? e?.statusCode ?? "unknown",
          message: (e?.message || e?.body || String(err)).slice(0, 400),
        });
      }
    }
  }

  console.warn(
    "[omni/websites/research] SDK Google Search grounding failed or yielded zero sources; running live public web-search fallback",
    { topic: cleanTopic.slice(0, 120) }
  );

  // Automatic live public web-search fallback + Gemini synthesis when grounding quota is exhausted
  const webFallback = await fetchLiveWebSearchFallback(cleanTopic, { fetchFn: options.fetchFn });
  if (webFallback.results.length > 0) {
    return synthesizeResearchFromLiveWebResults({
      topic: cleanTopic,
      results: webFallback.results,
      routeUsed: webFallback.routeUsed,
      apiKey: options.apiKey,
      fetchFn: options.fetchFn,
    });
  }

  if (groundedTextWithoutSources) {
    return structureGroundedResearchText({
      topic: cleanTopic,
      groundedText: groundedTextWithoutSources,
      sources: [],
      apiKey: options.apiKey,
      fetchFn: options.fetchFn,
    });
  }

  return runModelKnowledgeFallback(cleanTopic, options.apiKey, options.fetchFn);
}

export interface GenerateWebsiteBackendRequest {
  stage: WebsitePhaseId | "full" | "refine";
  category: WebsiteCategoryId;
  prompt: string;
  refineInstruction?: string;
  answers?: Partial<WebsiteWizardAnswers>;
  research?: WebsiteIncomeResearch | null;
  existingProject?: Partial<WebsiteProject> | null;
  siteId?: string;
  variantSeed?: number;
}

function mergeGeneratedProjectData(options: {
  base: Omit<WebsiteProject, "html" | "createdAt" | "updatedAt">;
  aiObj: Record<string, unknown> | null;
  heroImageDataUrl?: string;
  createdAt?: number;
}): WebsiteProject {
  const { base, aiObj } = options;
  const siteName =
    (typeof (aiObj?.plan as Record<string, unknown> | undefined)?.siteName === "string" &&
      stripForbiddenWatermarks(String((aiObj?.plan as Record<string, unknown>).siteName), base.answers.siteName)) ||
    base.plan.siteName;

  const cleanStr = (val: unknown, fallback: string) =>
    typeof val === "string" && val.trim() ? stripForbiddenWatermarks(val.trim(), siteName) : fallback;

  const rawPlan =
    aiObj?.plan && typeof aiObj.plan === "object" && !Array.isArray(aiObj.plan)
      ? (aiObj.plan as Record<string, unknown>)
      : {};
  const plan: WebsitePlanSpec = {
    siteName,
    tagline: cleanStr(rawPlan.tagline, base.plan.tagline),
    valueProposition: cleanStr(rawPlan.valueProposition, base.plan.valueProposition),
    primaryCta: cleanStr(rawPlan.primaryCta, base.plan.primaryCta),
    secondaryCta: cleanStr(rawPlan.secondaryCta, base.plan.secondaryCta),
    navLinks:
      Array.isArray(rawPlan.navLinks) && rawPlan.navLinks.length >= 2
        ? rawPlan.navLinks
            .map((v) => cleanStr(v, ""))
            .filter(Boolean)
            .slice(0, 5)
        : base.plan.navLinks,
    sections:
      Array.isArray(rawPlan.sections) && rawPlan.sections.length >= 3
        ? rawPlan.sections
            .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === "object"))
            .map((s, idx) => ({
              id: cleanStr(s.id, `section-${idx + 1}`),
              title: cleanStr(s.title, `Section ${idx + 1}`),
              goal: cleanStr(s.goal, "Present focused information"),
            }))
            .slice(0, 8)
        : base.plan.sections,
  };

  const rawTheme =
    aiObj?.theme && typeof aiObj.theme === "object" && !Array.isArray(aiObj.theme)
      ? (aiObj.theme as Record<string, unknown>)
      : {};
  const validHex = (v: unknown, fb: string) =>
    typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim() : fb;
  const theme: WebsiteThemeSpec = {
    ...base.theme,
    name: cleanStr(rawTheme.name, base.theme.name),
    accent:
      base.answers.colorPreference && base.answers.colorPreference.toLowerCase() !== "auto"
        ? base.theme.accent
        : validHex(rawTheme.accent, base.theme.accent),
  };

  const rawContent =
    aiObj?.content && typeof aiObj.content === "object" && !Array.isArray(aiObj.content)
      ? (aiObj.content as Record<string, unknown>)
      : {};

  const mapOfferings = (val: unknown, fb: WebsiteContentSpec["offerings"]) => {
    if (!Array.isArray(val) || val.length === 0) return fb;
    const mapped = val
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
      .map((x, idx) => ({
        title: cleanStr(x.title, fb[idx % fb.length]?.title || "Service"),
        description: cleanStr(x.description, fb[idx % fb.length]?.description || ""),
        priceOrMeta:
          typeof x.priceOrMeta === "string" && x.priceOrMeta.trim()
            ? cleanStr(x.priceOrMeta, "")
            : fb[idx % fb.length]?.priceOrMeta,
        icon:
          typeof x.icon === "string" && x.icon.trim()
            ? x.icon.trim().toLowerCase()
            : theme.iconSet[idx % theme.iconSet.length] || "check-circle",
      }))
      .slice(0, 6);
    return mapped.length > 0 ? mapped : fb;
  };

  const mapTestimonials = (val: unknown, fb: WebsiteContentSpec["testimonials"]) => {
    if (!Array.isArray(val) || val.length === 0) return fb;
    const mapped = val
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
      .map((x, idx) => ({
        quote: cleanStr(x.quote, fb[idx % fb.length]?.quote || ""),
        author: cleanStr(x.author, fb[idx % fb.length]?.author || "Client"),
        role: cleanStr(x.role, fb[idx % fb.length]?.role || "Customer"),
      }))
      .filter((x) => x.quote.length > 10)
      .slice(0, 4);
    return mapped.length > 0 ? mapped : fb;
  };

  const mapPricing = (val: unknown, fb: WebsiteContentSpec["pricing"]) => {
    if (!Array.isArray(val) || val.length === 0) return fb;
    const mapped = val
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
      .map((x, idx) => ({
        name: cleanStr(x.name, `Plan ${idx + 1}`),
        price: cleanStr(x.price, "$49"),
        audience: cleanStr(x.audience, "For growing teams"),
        highlighted: Boolean(x.highlighted ?? idx === 1),
        features: Array.isArray(x.features)
          ? x.features.map((f) => cleanStr(f, "")).filter(Boolean).slice(0, 5)
          : ["Included core features"],
      }))
      .slice(0, 3);
    return mapped.length > 0 ? mapped : fb;
  };

  const mapFaqs = (val: unknown, fb: WebsiteContentSpec["faqs"]) => {
    if (!Array.isArray(val) || val.length === 0) return fb;
    const mapped = val
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
      .map((x) => ({
        question: cleanStr(x.question, ""),
        answer: cleanStr(x.answer, ""),
      }))
      .filter((x) => x.question && x.answer)
      .slice(0, 5);
    return mapped.length > 0 ? mapped : fb;
  };

  const content: WebsiteContentSpec = {
    heroEyebrow: cleanStr(rawContent.heroEyebrow, base.content.heroEyebrow),
    heroHeadline: cleanStr(rawContent.heroHeadline, base.content.heroHeadline),
    heroSubheadline: cleanStr(rawContent.heroSubheadline, base.content.heroSubheadline),
    aboutHeading: cleanStr(rawContent.aboutHeading, base.content.aboutHeading),
    aboutBody: cleanStr(rawContent.aboutBody, base.content.aboutBody),
    aboutHighlights:
      Array.isArray(rawContent.aboutHighlights) && rawContent.aboutHighlights.length > 0
        ? rawContent.aboutHighlights.map((h) => cleanStr(h, "")).filter(Boolean).slice(0, 4)
        : base.content.aboutHighlights,
    offeringsHeading: cleanStr(rawContent.offeringsHeading, base.content.offeringsHeading),
    offerings: mapOfferings(rawContent.offerings, base.content.offerings),
    featuresHeading: cleanStr(rawContent.featuresHeading, base.content.featuresHeading),
    features: mapOfferings(rawContent.features, base.content.features),
    testimonialsHeading: cleanStr(rawContent.testimonialsHeading, base.content.testimonialsHeading),
    testimonials: mapTestimonials(rawContent.testimonials, base.content.testimonials),
    pricingHeading: cleanStr(rawContent.pricingHeading, base.content.pricingHeading || "Transparent Plans"),
    pricing: mapPricing(rawContent.pricing, base.content.pricing),
    faqHeading: cleanStr(rawContent.faqHeading, base.content.faqHeading || "Frequently Asked Questions"),
    faqs: mapFaqs(rawContent.faqs, base.content.faqs),
    contactHeading: cleanStr(rawContent.contactHeading, base.content.contactHeading),
    contactSubheading: cleanStr(rawContent.contactSubheading, base.content.contactSubheading),
    contactEmail: cleanStr(rawContent.contactEmail, base.content.contactEmail),
    contactPhone: cleanStr(rawContent.contactPhone, base.content.contactPhone),
    contactLocation: cleanStr(rawContent.contactLocation, base.content.contactLocation),
    footerCopyright: `© ${new Date().getFullYear()} ${siteName}. All rights reserved.`,
  };

  const now = Date.now();
  const html = renderWebsiteHtml({
    category: base.category,
    plan,
    theme,
    content,
    heroImageDataUrl: options.heroImageDataUrl,
  });

  return {
    id: base.id,
    category: base.category,
    prompt: base.prompt,
    answers: base.answers,
    plan,
    theme,
    content,
    heroImageDataUrl: options.heroImageDataUrl,
    html,
    research: base.research,
    createdAt: options.createdAt || now,
    updatedAt: now,
  };
}

function applyDeterministicRefineFallback(
  existing: WebsiteProject,
  instruction: string
): WebsiteProject {
  const lower = (instruction || "").toLowerCase();
  let nextTheme = { ...existing.theme };
  if (/\b(dark|midnight|black|obsidian)\b/.test(lower)) {
    nextTheme = {
      ...nextTheme,
      isDark: true,
      canvas: "#0B0F17",
      surface: "#141A26",
      surfaceAlt: "#1B2333",
      ink: "#F8FAFC",
      mutedInk: "#94A3B8",
      border: "#263145",
    };
  } else if (/\b(light|white|bright|clean)\b/.test(lower)) {
    nextTheme = {
      ...nextTheme,
      isDark: false,
      canvas: "#FFFFFF",
      surface: "#F8FAFC",
      surfaceAlt: "#F1F5F9",
      ink: "#0F172A",
      mutedInk: "#475569",
      border: "#E2E8F0",
    };
  }
  if (/\b(gold|amber|yellow)\b/.test(lower)) nextTheme.accent = "#D97706";
  else if (/\b(green|emerald)\b/.test(lower)) nextTheme.accent = "#059669";
  else if (/\b(blue|cobalt)\b/.test(lower)) nextTheme.accent = "#1D4ED8";
  else if (/\b(red|rose|crimson)\b/.test(lower)) nextTheme.accent = "#BE123C";
  else if (/\b(purple|indigo)\b/.test(lower)) nextTheme.accent = "#4338CA";

  const nextContent = { ...existing.content };
  if (instruction.trim().length > 8) {
    nextContent.heroSubheadline = `${existing.content.heroSubheadline} Updated focus: ${stripForbiddenWatermarks(instruction.trim(), existing.plan.siteName)}.`;
  }

  const html = renderWebsiteHtml({
    category: existing.category,
    plan: existing.plan,
    theme: nextTheme,
    content: nextContent,
    heroImageDataUrl: existing.heroImageDataUrl,
  });

  return {
    ...existing,
    theme: nextTheme,
    content: nextContent,
    html,
    updatedAt: Date.now(),
  };
}

export async function generateWebsiteStageWithGemini(
  req: GenerateWebsiteBackendRequest,
  apiKey: string,
  options: { fetchFn?: typeof fetch } = {}
): Promise<WebsiteProject> {
  const answers = applyWizardDefaults(req.answers, req.prompt, req.category);
  const existing = req.existingProject as WebsiteProject | undefined;

  const baseSpec =
    existing && existing.plan && existing.theme && existing.content
      ? {
          id: req.siteId || existing.id || `site_${Date.now().toString(36)}`,
          category: req.category,
          prompt: req.prompt || existing.prompt,
          answers,
          plan: existing.plan,
          theme:
            req.stage === "design"
              ? pickThemeForSite({
                  category: req.category,
                  prompt: req.prompt,
                  stylePreference: answers.stylePreference,
                  colorPreference: answers.colorPreference,
                  variantSeed: req.variantSeed,
                })
              : existing.theme,
          content: existing.content,
          research: req.research ?? existing.research ?? null,
        }
      : buildDeterministicWebsiteSpec({
          id: req.siteId,
          category: req.category,
          prompt: req.prompt,
          answers,
          research: req.research,
          variantSeed: req.variantSeed,
        });

  // For build/preview phase when user already reviewed and edited plan, theme, and content, render immediately.
  if (req.stage === "build" && existing?.plan && existing?.theme && existing?.content) {
    return mergeGeneratedProjectData({
      base: baseSpec,
      aiObj: null,
      heroImageDataUrl: existing.heroImageDataUrl,
      createdAt: existing.createdAt,
    });
  }

  if (!apiKey) {
    if (req.stage === "refine" && existing?.plan && existing?.theme && existing?.content) {
      return applyDeterministicRefineFallback(existing, req.refineInstruction || req.prompt);
    }
    return mergeGeneratedProjectData({
      base: baseSpec,
      aiObj: null,
      heroImageDataUrl: existing?.heroImageDataUrl,
      createdAt: existing?.createdAt,
    });
  }

  const systemInstruction =
    "You are an expert web architect and conversion copywriter. Write bespoke, specific, real-world website copy with zero lorem ipsum, zero placeholders, and zero brand attribution to any AI builder (never write 'Omni' or 'Made with' unless the user's business name itself includes it). " +
    "Output ONLY valid JSON matching the requested schema.";

  const contextBlock = [
    `Stage: ${req.stage}`,
    `Category: ${req.category}`,
    `User Prompt: ${req.prompt}`,
    req.refineInstruction ? `Refinement Request: ${req.refineInstruction}` : "",
    `Site Name: ${answers.siteName}`,
    `Purpose: ${answers.purpose}`,
    `Target Audience: ${answers.audience}`,
    `Requested Sections: ${answers.pages.join(", ")}`,
    `Style Preference: ${answers.stylePreference}`,
    `Color Preference: ${answers.colorPreference}`,
    `Contact: ${answers.contactEmail} | ${answers.contactPhone} | ${answers.location}`,
    req.category === "income" ? `Monetization Model: ${answers.monetization}` : "",
    req.research
      ? `Researched Facts: ${req.research.summary} | Revenue: ${req.research.howItEarns.join("; ")} | Steps: ${req.research.realisticSteps.join("; ")}`
      : "",
    req.stage === "refine" && existing
      ? `Current Plan & Content JSON: ${JSON.stringify({ plan: existing.plan, content: existing.content }).slice(0, 3500)}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  const schemaPrompt =
    req.stage === "plan"
      ? `Return JSON { "plan": { "siteName": string, "tagline": string, "valueProposition": string, "primaryCta": string, "secondaryCta": string, "navLinks": string[], "sections": [{"id": string, "title": string, "goal": string}] } } tailored to:\n${contextBlock}`
      : `Return JSON { "plan": { "siteName": string, "tagline": string, "valueProposition": string, "primaryCta": string, "secondaryCta": string, "navLinks": string[], "sections": [{"id": string, "title": string, "goal": string}] }, "theme": { "name": string, "accent": "#rrggbb" }, "content": { "heroEyebrow": string, "heroHeadline": string, "heroSubheadline": string, "aboutHeading": string, "aboutBody": string, "aboutHighlights": string[], "offeringsHeading": string, "offerings": [{"title": string, "description": string, "priceOrMeta": string, "icon": string}], "featuresHeading": string, "features": [{"title": string, "description": string, "icon": string}], "testimonialsHeading": string, "testimonials": [{"quote": string, "author": string, "role": string}], "pricingHeading": string, "pricing": [{"name": string, "price": string, "audience": string, "highlighted": boolean, "features": string[]}], "faqHeading": string, "faqs": [{"question": string, "answer": string}], "contactHeading": string, "contactSubheading": string } }. Allowed icon names: ${baseSpec.theme.iconSet.join(", ")}. Context:\n${contextBlock}`;

  for (const model of WEBSITE_MODELS) {
    const res = await callGeminiRestJson({
      apiKey,
      model,
      prompt: schemaPrompt,
      systemInstruction,
      expectJson: true,
      timeoutMs: 13_000,
      fetchFn: options.fetchFn,
    });
    if (res.ok) {
      const parsed = parseJsonObjectLoose(res.text);
      if (parsed) {
        return mergeGeneratedProjectData({
          base: baseSpec,
          aiObj: parsed,
          heroImageDataUrl: existing?.heroImageDataUrl,
          createdAt: existing?.createdAt,
        });
      }
    }
  }

  if (req.stage === "refine" && existing?.plan && existing?.theme && existing?.content) {
    return applyDeterministicRefineFallback(existing, req.refineInstruction || req.prompt);
  }
  return mergeGeneratedProjectData({
    base: baseSpec,
    aiObj: null,
    heroImageDataUrl: existing?.heroImageDataUrl,
    createdAt: existing?.createdAt,
  });
}

import type {
  WebsiteCategoryId,
  WebsiteIncomeResearch,
  WebsitePhaseId,
  WebsiteProject,
  WebsiteWizardAnswers,
} from "../../../src/types.ts";
import { inferCategoryFromPrompt } from "../../../src/utils/websiteBuilder.ts";
import { generateWebsiteStageWithGemini } from "../_shared/websiteBuilderBackend.ts";
import {
  consumeAndPersistServerWebsiteQuota,
  readServerWebsiteQuota,
  type WebsiteQuotaEnv,
} from "../_shared/websiteQuotaStore.ts";
import {
  isLegitimateWebsiteRefinement,
  isSameOriginRequest,
} from "../_shared/security.ts";

interface Env extends WebsiteQuotaEnv {
  GEMINI_API_KEY?: string;
}

interface EventContext {
  request: Request;
  env: Env;
}

function getCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("Origin");
  const url = new URL(request.url);
  return {
    ...(origin && origin === url.origin
      ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" }
      : {}),
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  };
}

function json(
  request: Request,
  body: Record<string, unknown>,
  status = 200,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...getCorsHeaders(request),
      ...(extraHeaders || {}),
    },
  });
}

export async function onRequestOptions({ request }: EventContext): Promise<Response> {
  return new Response(null, { status: 204, headers: getCorsHeaders(request) });
}

export async function onRequestPost(
  { request, env }: EventContext,
  deps?: { fetchFn?: typeof fetch }
): Promise<Response> {
  if (!isSameOriginRequest(request)) {
    return json(request, { error: "Cross-origin request blocked." }, 403);
  }
  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return json(request, { error: "Invalid website request." }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return json(request, { error: "Invalid JSON request." }, 400);
  }

  const prompt = typeof body.prompt === "string" ? body.prompt.trim().slice(0, 2000) : "";
  const refineInstruction =
    typeof body.refineInstruction === "string" ? body.refineInstruction.trim().slice(0, 1200) : "";
  const rawStage = typeof body.stage === "string" ? body.stage.trim() : "full";
  const stage: WebsitePhaseId | "full" | "refine" =
    rawStage === "plan" ||
    rawStage === "design" ||
    rawStage === "content" ||
    rawStage === "build" ||
    rawStage === "preview" ||
    rawStage === "refine"
      ? rawStage
      : "full";

  const category = inferCategoryFromPrompt(
    prompt,
    typeof body.category === "string" ? (body.category as WebsiteCategoryId) : undefined
  );
  const siteId =
    typeof body.siteId === "string" && body.siteId.trim()
      ? body.siteId.trim().slice(0, 80)
      : `site_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const tzOffsetMinutes =
    typeof body.tzOffsetMinutes === "number" && Number.isFinite(body.tzOffsetMinutes)
      ? body.tzOffsetMinutes
      : undefined;
  const isRefinement = isLegitimateWebsiteRefinement(body, stage);
  const consumesSlotNow = !isRefinement && (stage === "full" || stage === "build");

  if (!prompt && !refineInstruction && !body.existingProject) {
    return json(request, { error: "Please describe the website you want to build." }, 400);
  }

  let quotaHeader: Record<string, string> | undefined;
  let quotaSnapshot;

  if (consumesSlotNow) {
    const quotaRes = await consumeAndPersistServerWebsiteQuota({
      request,
      env,
      siteId,
      isRefinement: false,
      tzOffsetMinutes,
    });
    if (!quotaRes.allowed) {
      return json(
        request,
        {
          ok: false,
          limitReached: true,
          quota: quotaRes.snapshot,
          error: quotaRes.snapshot.exhaustedMessage,
        },
        429
      );
    }
    quotaSnapshot = quotaRes.snapshot;
    if (quotaRes.setCookieHeader) {
      quotaHeader = { "Set-Cookie": quotaRes.setCookieHeader };
    }
  } else {
    const current = await readServerWebsiteQuota({ request, env, tzOffsetMinutes });
    quotaSnapshot = current.snapshot;
  }

  const project = await generateWebsiteStageWithGemini(
    {
      stage,
      category,
      prompt: prompt || refineInstruction || "Professional custom website",
      refineInstruction,
      answers: (body.answers as Partial<WebsiteWizardAnswers>) || undefined,
      research: (body.research as WebsiteIncomeResearch | null) || null,
      existingProject: (body.existingProject as Partial<WebsiteProject>) || null,
      siteId,
      variantSeed: typeof body.variantSeed === "number" ? body.variantSeed : undefined,
    },
    env.GEMINI_API_KEY || "",
    { fetchFn: deps?.fetchFn }
  );

  return json(request, { ok: true, project, quota: quotaSnapshot }, 200, quotaHeader);
}

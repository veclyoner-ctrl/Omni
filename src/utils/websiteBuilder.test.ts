import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DAILY_WEBSITE_LIMIT,
  consumeWebsiteQuotaSlot,
  formatRefillCountdown,
  formatWebsiteQuotaLabel,
  getCalendarDayKey,
  getNextCalendarDayMidnightMs,
  getWebsiteQuotaSnapshot,
  normalizeStoredWebsiteQuota,
} from "./websiteQuota.ts";
import {
  applyWizardDefaults,
  buildDeterministicWebsiteSpec,
  buildSearchQueryKeywords,
  deduplicateWebSearchResults,
  extractIncomeSourcesFromGrounding,
  extractUrlsFromGroundedText,
  hasWatermarkAttribution,
  inferCategoryFromPrompt,
  isIncomeProjectRequest,
  isSafeExternalHttpUrl,
  parseDuckDuckGoHtml,
  parseGoogleNewsRss,
  pickThemeForSite,
  stripForbiddenWatermarks,
  WEBSITE_CATEGORIES,
  WEBSITE_STARTERS,
  WEBSITE_WIZARD_QUESTIONS,
} from "./websiteBuilder.ts";
import { renderWebsiteHtml } from "./websiteHtmlRenderer.ts";
import {
  normalizeIncomeResearchPayload,
  researchIncomeProjectWithGenAiSdk,
  researchIncomeProjectWithGemini,
} from "../../functions/api/_shared/websiteBuilderBackend.ts";
import { onRequestPost as researchWebsitePost } from "../../functions/api/websites/research.ts";
import { onRequestPost as generateWebsitePost } from "../../functions/api/websites/generate.ts";
import { onRequestGet as quotaGet } from "../../functions/api/websites/quota.ts";

describe("Website Builder Daily Quota (10 websites/day)", () => {
  it("starts at 10 of 10 remaining and formats friendly label", () => {
    const now = Date.UTC(2026, 4, 10, 14, 0, 0);
    const snap = getWebsiteQuotaSnapshot(null, now, 0);
    assert.equal(snap.limit, DAILY_WEBSITE_LIMIT);
    assert.equal(snap.used, 0);
    assert.equal(snap.remaining, 10);
    assert.equal(snap.exhausted, false);
    assert.equal(snap.label, "10 of 10 websites left today · resets at local midnight");
    assert.equal(formatWebsiteQuotaLabel(3, 10), "3 of 10 websites left today · resets at local midnight");
  });

  it("consumes up to 10 distinct websites per calendar day and blocks the 6th", () => {
    const now = Date.UTC(2026, 4, 10, 10, 0, 0);
    let record: unknown = null;

    for (let i = 1; i <= 10; i++) {
      const res = consumeWebsiteQuotaSlot(record, { siteId: `site-${i}`, now, tzOffsetMinutes: 0 });
      assert.equal(res.allowed, true);
      assert.equal(res.consumed, true);
      assert.equal(res.snapshot.used, i);
      assert.equal(res.snapshot.remaining, 10 - i);
      record = res.record;
    }

    const sixth = consumeWebsiteQuotaSlot(record, { siteId: "site-11", now, tzOffsetMinutes: 0 });
    assert.equal(sixth.allowed, false);
    assert.equal(sixth.consumed, false);
    assert.equal(sixth.snapshot.exhausted, true);
    assert.equal(sixth.snapshot.remaining, 0);
    assert.match(sixth.snapshot.exhaustedMessage, /10 website builds for today/i);
  });

  it("allows unlimited refinements and repeat phase builds on the same siteId without consuming slots", () => {
    const now = Date.UTC(2026, 4, 10, 10, 0, 0);
    const first = consumeWebsiteQuotaSlot(null, { siteId: "site-alpha", now, tzOffsetMinutes: 0 });
    assert.equal(first.snapshot.used, 1);

    // Repeating same siteId (e.g. phase rebuild) should NOT consume a slot
    const repeatSameId = consumeWebsiteQuotaSlot(first.record, {
      siteId: "site-alpha",
      now,
      tzOffsetMinutes: 0,
    });
    assert.equal(repeatSameId.allowed, true);
    assert.equal(repeatSameId.consumed, false);
    assert.equal(repeatSameId.snapshot.used, 1);

    // Even when 5/5 exhausted, refinement on existing site stays free & allowed
    let fullRecord = repeatSameId.record;
    for (let i = 2; i <= 10; i++) {
      fullRecord = consumeWebsiteQuotaSlot(fullRecord, { siteId: `site-${i}`, now, tzOffsetMinutes: 0 }).record;
    }
    const refineRes = consumeWebsiteQuotaSlot(fullRecord, {
      siteId: "site-brand-new-edit",
      isRefinement: true,
      now,
      tzOffsetMinutes: 0,
    });
    assert.equal(refineRes.allowed, true);
    assert.equal(refineRes.consumed, false);
    assert.equal(refineRes.snapshot.used, 10);
  });

  it("resets allowance automatically on the next local calendar day", () => {
    const day1 = Date.UTC(2026, 4, 10, 23, 30, 0);
    const day2 = Date.UTC(2026, 4, 11, 0, 5, 0);

    let rec = consumeWebsiteQuotaSlot(null, { siteId: "s1", now: day1, tzOffsetMinutes: 0 }).record;
    for (let i = 2; i <= 10; i++) {
      rec = consumeWebsiteQuotaSlot(rec, { siteId: `s${i}`, now: day1, tzOffsetMinutes: 0 }).record;
    }
    assert.equal(getWebsiteQuotaSnapshot(rec, day1, 0).exhausted, true);

    // Next calendar day in UTC resets back to 5 left
    const nextDaySnap = getWebsiteQuotaSnapshot(rec, day2, 0);
    assert.equal(nextDaySnap.used, 0);
    assert.equal(nextDaySnap.remaining, 10);
    assert.equal(nextDaySnap.exhausted, false);
    assert.notEqual(getCalendarDayKey(day1, 0), getCalendarDayKey(day2, 0));

    // Midnight calculation & countdown formatting
    const nextMid = getNextCalendarDayMidnightMs(day1, 0);
    assert.equal(nextMid, Date.UTC(2026, 4, 11, 0, 0, 0));
    assert.equal(formatRefillCountdown(nextMid, day1), "30m");
  });

  it("respects timezone offset when determining day boundary", () => {
    // 2026-05-10 20:00 UTC is 2026-05-11 01:00 in PKT (UTC+5 => tzOffsetMinutes = -300)
    const utcEvening = Date.UTC(2026, 4, 10, 20, 0, 0);
    assert.equal(getCalendarDayKey(utcEvening, 0), "2026-05-10");
    assert.equal(getCalendarDayKey(utcEvening, -300), "2026-05-11");
    const normalized = normalizeStoredWebsiteQuota(
      { dayKey: "2026-05-10", used: 5, updatedAt: utcEvening - 7200_000 },
      utcEvening,
      -300
    );
    assert.equal(normalized.used, 0);
  });
});

describe("Website Builder Categories, Starters, Wizard & Themes", () => {
  it("provides all 13 required categories and at least 1 starter per category", () => {
    assert.equal(WEBSITE_CATEGORIES.length, 13);
    const starterCategories = new Set(WEBSITE_STARTERS.map((s) => s.category));
    for (const cat of WEBSITE_CATEGORIES) {
      assert.ok(
        starterCategories.has(cat.id),
        `Missing starter template for category ${cat.id}`
      );
    }
  });

  it("detects income/online earning projects accurately", () => {
    assert.equal(isIncomeProjectRequest("online earning project selling digital templates"), true);
    assert.equal(isIncomeProjectRequest("coffee roastery shop", "income"), true);
    assert.equal(isIncomeProjectRequest("family dentist clinic in Austin", "business"), false);
    assert.equal(inferCategoryFromPrompt("wood-fired pizza bistro and restaurant menu"), "restaurant");
    assert.equal(inferCategoryFromPrompt("passive income affiliate newsletter business"), "income");
  });

  it("applies smart defaults cleanly when wizard questions are skipped", () => {
    const defaults = applyWizardDefaults({}, "Specialty matcha & pottery storefront", "ecommerce");
    assert.ok(defaults.siteName.length > 0);
    assert.ok(defaults.purpose.length > 0);
    assert.ok(defaults.audience.length > 0);
    assert.ok(defaults.pages.length >= 4);
    assert.ok(defaults.contactEmail.includes("@"));
    assert.ok(defaults.monetization.length > 0);
    assert.ok(WEBSITE_WIZARD_QUESTIONS.some((q) => q.id === "monetization" && q.incomeOnly));
  });

  it("assigns visually distinct themes across categories without Inter or Geist", () => {
    const ecomTheme = pickThemeForSite({
      category: "ecommerce",
      prompt: "Artisan ceramic bowls shop",
    });
    const saasTheme = pickThemeForSite({
      category: "saas",
      prompt: "Team billing software dashboard",
    });
    const darkPortfolioTheme = pickThemeForSite({
      category: "portfolio",
      prompt: "Architectural photographer portfolio",
      stylePreference: "Bold Dark Studio",
    });

    assert.notEqual(ecomTheme.id, saasTheme.id);
    assert.equal(darkPortfolioTheme.isDark, true);
    for (const theme of [ecomTheme, saasTheme, darkPortfolioTheme]) {
      assert.ok(!/\b(inter|geist)\b/i.test(theme.displayFont));
      assert.ok(!/\b(inter|geist)\b/i.test(theme.bodyFont));
    }
  });
});

describe("Income Project Research & Google Search Grounding", () => {
  it("extracts clickable safe HTTP/HTTPS sources from both REST groundingChunks and Interactions url_citation", () => {
    const restPayload = {
      candidates: [
        {
          groundingMetadata: {
            groundingChunks: [
              { web: { uri: "https://stripe.com/atlas/guides", title: "Stripe Guides" } },
              { web: { uri: "javascript:alert(1)", title: "Unsafe XSS" } },
            ],
          },
        },
      ],
    };
    const restSources = extractIncomeSourcesFromGrounding(restPayload);
    assert.equal(restSources.length, 1);
    assert.equal(restSources[0].url, "https://stripe.com/atlas/guides");

    const interactionsPayload = {
      steps: [
        {
          type: "model_output",
          content: [
            {
              type: "text",
              annotations: [
                { type: "url_citation", url: "https://shopify.com/blog/digital-products", title: "Shopify Blog" },
                { type: "url_citation", url: "data:text/html,boom", title: "Bad URI" },
              ],
            },
          ],
        },
      ],
    };
    const interSources = extractIncomeSourcesFromGrounding(interactionsPayload);
    assert.equal(interSources.length, 1);
    assert.equal(interSources[0].title, "Shopify Blog");
    assert.equal(isSafeExternalHttpUrl("https://example.com"), true);
    assert.equal(isSafeExternalHttpUrl("javascript:alert(1)"), false);
  });

  it("extracts and deduplicates URLs from grounded text alongside groundingChunks", () => {
    const textUrls = extractUrlsFromGroundedText(
      "Sell on [Etsy Marketplace](https://www.etsy.com/sell) and https://www.shopify.com/tools or check https://www.etsy.com/sell."
    );
    assert.equal(textUrls.length, 2);
    assert.equal(textUrls[0].title, "Etsy Marketplace");
    assert.equal(textUrls[0].url, "https://www.etsy.com/sell");
    assert.equal(textUrls[1].url, "https://www.shopify.com/tools");

    const combined = extractIncomeSourcesFromGrounding(
      {
        candidates: [
          {
            groundingMetadata: {
              groundingChunks: [
                { web: { uri: "https://www.etsy.com/sell", title: "Sell on Etsy" } },
                { web: { uri: "https://payhip.com/digital-downloads", title: "Payhip" } },
              ],
            },
          },
        ],
      },
      "Also review [Gumroad](https://gumroad.com/features) and https://www.etsy.com/sell."
    );
    assert.equal(combined.length, 3);
    assert.deepEqual(
      combined.map((s) => s.url),
      [
        "https://www.etsy.com/sell",
        "https://payhip.com/digital-downloads",
        "https://gumroad.com/features",
      ]
    );
  });

  it("proves server-side @google/genai grounded search passes tools:[{googleSearch:{}}] without responseMimeType and separates structuring", async () => {
    const capturedCalls: Array<{
      kind: "grounded" | "structure";
      model: string;
      hasGoogleSearch: boolean;
      hasResponseMimeType: boolean;
    }> = [];

    const mockSdkClient = {
      models: {
        generateContent: async (params: {
          model: string;
          contents: string;
          config?: Record<string, unknown>;
        }) => {
          const hasGoogleSearch = Array.isArray(params.config?.tools);
          capturedCalls.push({
            kind: "grounded",
            model: params.model,
            hasGoogleSearch,
            hasResponseMimeType: Boolean(params.config?.responseMimeType),
          });
          // Simulate first model quota failure (429) -> must fall back cleanly to next model!
          if (params.model === "gemini-flash-latest") {
            const err = new Error("429 RESOURCE_EXHAUSTED") as Error & { status: number };
            err.status = 429;
            throw err;
          }
          return {
            text: "Selling printable planners & small-business Excel templates works well via [Etsy Seller Handbook](https://www.etsy.com/seller-handbook) and https://www.shopify.com/blog/digital-products.",
            candidates: [
              {
                groundingMetadata: {
                  groundingChunks: [
                    { web: { uri: "https://www.etsy.com/seller-handbook", title: "Etsy Seller Handbook" } },
                    { web: { uri: "https://www.canva.com/create/planners/", title: "Canva Planner Templates" } },
                  ],
                },
              },
            ],
          };
        },
      },
    };

    const mockFetch = (async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body || "{}"));
      capturedCalls.push({
        kind: "structure",
        model: "structure-model",
        hasGoogleSearch: Boolean(body.tools),
        hasResponseMimeType: Boolean(body.generationConfig?.responseMimeType),
      });
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      summary: "Digital storefronts selling printable business planners and ready-to-use spreadsheets.",
                      howItEarns: ["Individual template sales ($9-$29)", "All-in-one small business bundles ($49+)"],
                      realisticSteps: ["1. Research Etsy keyword demand", "2. Build spreadsheets in Excel/Sheets"],
                      costsAndRisks: ["Low initial cost ($0-$40/mo)", "Niche competition on marketplaces"],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as unknown as typeof fetch;

    const result = await researchIncomeProjectWithGenAiSdk({
      topic: "Online income project selling printable planners and spreadsheet templates for small businesses",
      apiKey: "fake-key",
      client: mockSdkClient as never,
      fetchFn: mockFetch,
    });

    // Grounded call MUST use googleSearch and MUST NOT use responseMimeType
    const groundedCalls = capturedCalls.filter((c) => c.kind === "grounded");
    assert.equal(groundedCalls.length, 2);
    assert.equal(groundedCalls[1].model, "gemini-3.5-flash");
    assert.equal(groundedCalls[1].hasGoogleSearch, true);
    assert.equal(groundedCalls[1].hasResponseMimeType, false);

    // Separate structuring call MUST NOT attach googleSearch and CAN use responseMimeType
    const structCalls = capturedCalls.filter((c) => c.kind === "structure");
    assert.equal(structCalls.length, 1);
    assert.equal(structCalls[0].hasGoogleSearch, false);
    assert.equal(structCalls[0].hasResponseMimeType, true);

    // Verified sources extracted & deduplicated (2 chunks + 1 new inline URL = 3 sources)
    assert.equal(result.groundingMode, "google-search");
    assert.match(result.groundingLabel, /Researched live with Google Search \(3 sources found\)/i);
    assert.ok(!/unavailable|model knowledge/i.test(result.groundingLabel));
    assert.equal(result.sources.length, 3);
    assert.equal(result.sources[0].title, "Etsy Seller Handbook");
    assert.equal(result.sources[0].url, "https://www.etsy.com/seller-handbook");
    assert.match(result.summary, /printable business planners/i);
  });

  it("proves server HTTP route /api/websites/research returns grounded sources and only shows fallback label when sources are empty", async () => {
    const liveMockFetch = (async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body || "{}"));
      const isGroundedCall = Array.isArray(body.tools);
      if (isGroundedCall) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: "Marketplaces include https://www.gumroad.com/features and https://www.etsy.com/sell for spreadsheet sellers.",
                    },
                  ],
                },
                groundingMetadata: {
                  groundingChunks: [
                    { web: { uri: "https://www.gumroad.com/features", title: "Gumroad Features" } },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      summary: "Digital spreadsheet & planner shop.",
                      howItEarns: ["Digital downloads", "Bundles"],
                      realisticSteps: ["1. Validate niche", "2. Launch listings"],
                      costsAndRisks: ["Marketplace fees"],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as unknown as typeof fetch;

    const req = new Request("https://example.com/api/websites/research", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: "Printable planners and spreadsheet templates" }),
    });
    const resp = await researchWebsitePost(
      { request: req, env: { GEMINI_API_KEY: "fake-key" } },
      { fetchFn: liveMockFetch }
    );
    assert.equal(resp.status, 200);
    const json = (await resp.json()) as {
      ok: boolean;
      research: { groundingMode: string; groundingLabel: string; sources: Array<{ title: string; url: string }> };
    };
    assert.equal(json.ok, true);
    assert.equal(json.research.groundingMode, "google-search");
    assert.equal(json.research.sources.length, 2);
    assert.equal(json.research.sources[0].url, "https://www.gumroad.com/features");
    assert.equal(json.research.sources[1].url, "https://www.etsy.com/sell");

    // Fallback label MUST appear ONLY when sources are empty
    const emptySourcesNormalized = normalizeIncomeResearchPayload(
      "Test topic",
      { summary: "Summary" },
      "Summary",
      [],
      true
    );
    assert.equal(emptySourcesNormalized.groundingMode, "ai-fallback");
    assert.match(emptySourcesNormalized.groundingLabel, /Live web search is temporarily unavailable/i);
    assert.equal(emptySourcesNormalized.sources.length, 0);

    // Fallback when no API key is set: clean structured knowledge response, zero thrown error
    const fallback = await researchIncomeProjectWithGemini("Affiliate gear site", "");
    assert.equal(fallback.groundingMode, "ai-fallback");
    assert.match(fallback.groundingLabel, /model knowledge/i);
    assert.ok(fallback.realisticSteps.length >= 3);
  });

  it("parses Google News RSS, unwraps DuckDuckGo HTML redirects, rejects CAPTCHAs, and deduplicates results", () => {
    const sampleRss = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0"><channel>
        <item>
          <title>How Etsy &amp; Shopify Sellers Make Money With Printable Planners - Hostinger</title>
          <link>https://news.google.com/rss/articles/CBMiUkFVX3lxTE11</link>
          <description>&lt;a href="https://news.google.com/rss/articles/CBMiUkFVX3lxTE11"&gt;Selling planners&lt;/a&gt;&amp;nbsp;&amp;nbsp;&lt;font&gt;Hostinger&lt;/font&gt;</description>
          <source url="https://www.hostinger.com">Hostinger</source>
        </item>
        <item>
          <title>How Etsy &amp; Shopify Sellers Make Money With Printable Planners - Hostinger</title>
          <link>https://news.google.com/rss/articles/CBMiUkFVX3lxTE11</link>
          <description>Duplicate entry should be dropped</description>
        </item>
        <item>
          <title>Small Business Spreadsheet Templates Guide</title>
          <link>https://news.google.com/rss/articles/CBMiUkFVX3lxTE22</link>
          <description>Practical profit &amp;#39;margins&amp;#39; overview</description>
          <source url="https://www.nerdwallet.com">NerdWallet</source>
        </item>
      </channel></rss>`;

    const rssParsed = parseGoogleNewsRss(sampleRss);
    assert.equal(rssParsed.length, 2);
    assert.equal(rssParsed[0].title, "How Etsy & Shopify Sellers Make Money With Printable Planners - Hostinger");
    assert.equal(rssParsed[0].url, "https://news.google.com/rss/articles/CBMiUkFVX3lxTE11");
    assert.match(rssParsed[1].title, /NerdWallet/);
    assert.match(rssParsed[1].snippet, /Practical profit 'margins' overview/);

    const ddgHtml = `
      <div class="result">
        <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.shopify.com%2Fblog%2Fdigital-products&rut=abc">Shopify Digital Products Guide</a>
        <a class="result__snippet">How creators sell downloadable planners and spreadsheets.</a>
      </div>
      <div class="result">
        <a class="result__a" href="https://duckduckgo.com/y.js?ad=1">Sponsored Ad Should Be Skipped</a>
      </div>`;
    const ddgParsed = parseDuckDuckGoHtml(ddgHtml);
    assert.equal(ddgParsed.length, 1);
    assert.equal(ddgParsed[0].url, "https://www.shopify.com/blog/digital-products");
    assert.equal(ddgParsed[0].title, "Shopify Digital Products Guide");

    // Anomaly CAPTCHA page must yield 0 results
    assert.deepEqual(
      parseDuckDuckGoHtml('<form id="challenge-form" class="anomaly-modal"><a class="result__a" href="https://example.com">Fake</a></form>'),
      []
    );

    const keywords = buildSearchQueryKeywords(
      "Online income project selling printable planners and spreadsheet templates for small businesses"
    );
    assert.match(keywords, /selling/);
    assert.match(keywords, /printable/);

    const deduped = deduplicateWebSearchResults([
      { title: "One", url: "https://example.com/a", snippet: "" },
      { title: "One Duplicate URL", url: "https://example.com/a", snippet: "" },
      { title: "One", url: "https://example.com/b", snippet: "" },
      { title: "Two", url: "javascript:alert(1)", snippet: "" },
    ]);
    assert.equal(deduped.length, 1);
  });

  it("automatically falls back to live web search + Gemini synthesis when Google Search Grounding returns 429", async () => {
    const quota429SdkClient = {
      models: {
        generateContent: async () => {
          const err = new Error("429 RESOURCE_EXHAUSTED: Quota exceeded for Search Grounding") as Error & {
            status: number;
          };
          err.status = 429;
          throw err;
        },
      },
    };

    const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0"><channel>
        <item>
          <title>Best Platforms to Sell Printable Planners Online</title>
          <link>https://news.google.com/rss/articles/planner-guide-1</link>
          <description>Compare Etsy, Shopify, and Payhip fees.</description>
          <source url="https://www.shopify.com">Shopify</source>
        </item>
        <item>
          <title>How Small Business Spreadsheet Templates Generate Recurring Revenue</title>
          <link>https://news.google.com/rss/articles/spreadsheet-rev-2</link>
          <description>Pricing tiers and bundle tactics for Excel templates.</description>
          <source url="https://www.nerdwallet.com">NerdWallet</source>
        </item>
      </channel></rss>`;

    let calledGeminiSynthesisPrompt = "";
    const mockFetch = (async (input: unknown, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("https://news.google.com/rss/search")) {
        return new Response(rssXml, {
          status: 200,
          headers: { "Content-Type": "application/rss+xml" },
        });
      }
      if (url.includes("generativelanguage.googleapis.com")) {
        const body = JSON.parse(String(init?.body || "{}"));
        if (Array.isArray(body.tools)) {
          return new Response(JSON.stringify({ error: { code: 429, message: "RESOURCE_EXHAUSTED" } }), {
            status: 429,
          });
        }
        calledGeminiSynthesisPrompt = String(body.contents?.[0]?.parts?.[0]?.text || "");
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        summary:
                          "Selling printable planners and small-business spreadsheets leverages low-overhead digital marketplaces like Etsy and Shopify (cited in live coverage).",
                        howItEarns: ["Individual planner & Excel downloads ($9-$29)", "All-in-one small business bundles ($49+)"],
                        realisticSteps: [
                          "1. Pick one profitable small-business niche",
                          "2. Design templates in Canva and Excel",
                        ],
                        costsAndRisks: ["Low initial cost ($0-$40/mo)", "Marketplace competition requires SEO"],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("", { status: 404 });
    }) as unknown as typeof fetch;

    // 1) SDK path (Express server.ts)
    const sdkResult = await researchIncomeProjectWithGenAiSdk({
      topic: "Online income project selling printable planners and spreadsheet templates for small businesses",
      apiKey: "fake-key",
      client: quota429SdkClient as never,
      fetchFn: mockFetch,
    });

    assert.equal(sdkResult.groundingMode, "live-web-fallback");
    assert.equal(sdkResult.groundingLabel, "Live web results (2 websites found)");
    assert.equal(sdkResult.sources.length, 2);
    assert.equal(sdkResult.sources[0].url, "https://news.google.com/rss/articles/planner-guide-1");
    assert.match(sdkResult.sources[0].title, /Best Platforms to Sell Printable Planners Online/);
    assert.match(calledGeminiSynthesisPrompt, /news\.google\.com\/rss\/articles\/planner-guide-1/);
    assert.match(sdkResult.summary, /Etsy and Shopify/i);

    // 2) REST / Cloudflare Worker HTTP route path
    const restReq = new Request("https://example.com/api/websites/research", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: "Online income project selling printable planners and spreadsheet templates for small businesses",
      }),
    });
    const restResp = await researchWebsitePost(
      { request: restReq, env: { GEMINI_API_KEY: "fake-key" } },
      { fetchFn: mockFetch }
    );
    assert.equal(restResp.status, 200);
    const restJson = (await restResp.json()) as {
      ok: boolean;
      research: { groundingMode: string; groundingLabel: string; sources: Array<{ title: string; url: string }> };
    };
    assert.equal(restJson.ok, true);
    assert.equal(restJson.research.groundingMode, "live-web-fallback");
    assert.equal(restJson.research.groundingLabel, "Live web results (2 websites found)");
    assert.equal(restJson.research.sources.length, 2);

    // 3) Only when BOTH grounding (429) AND every public web route fail does it fall back to model knowledge
    const totalOutageFetch = (async (input: unknown, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("generativelanguage.googleapis.com")) {
        const body = JSON.parse(String(init?.body || "{}"));
        if (Array.isArray(body.tools)) {
          return new Response("429", { status: 429 });
        }
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: "Offline fallback summary." }) }] } }],
          }),
          { status: 200 }
        );
      }
      return new Response("Down", { status: 503 });
    }) as unknown as typeof fetch;

    const outageResult = await researchIncomeProjectWithGemini("Online income planners", "fake-key", {
      fetchFn: totalOutageFetch,
    });
    assert.equal(outageResult.groundingMode, "ai-fallback");
    assert.match(outageResult.groundingLabel, /Live web search is temporarily unavailable/i);
    assert.equal(outageResult.sources.length, 0);
  });
});

describe("HTML Rendering, XSS Safety & Zero Watermark", () => {
  it("generates complete responsive standalone HTML with zero Omni watermark across all 13 categories", () => {
    for (const cat of WEBSITE_CATEGORIES) {
      const spec = buildDeterministicWebsiteSpec({
        category: cat.id,
        prompt: `Build a custom ${cat.label} site for Atlas Horizon`,
      });
      const html = renderWebsiteHtml({
        category: spec.category,
        plan: spec.plan,
        theme: spec.theme,
        content: spec.content,
      });

      assert.match(html, /<!DOCTYPE html>/i);
      assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1\.0"/i);
      assert.match(html, /<svg[^>]+viewBox="0 0 24 24"/i);
      assert.match(html, /contactForm/);
      assert.equal(hasWatermarkAttribution(html, spec.plan.siteName), false);
    }
  });

  it("strips any forbidden Omni branding and escapes injected script tags safely", () => {
    const cleaned = stripForbiddenWatermarks("Made with Omni AI for Omni Users <script>", "Cedar Bakery");
    assert.ok(!/\bomni\b/i.test(cleaned));

    const spec = buildDeterministicWebsiteSpec({
      category: "business",
      prompt: "Accounting firm <script>alert('xss')</script>",
      answers: {
        siteName: `BrightLedger <script>alert(1)</script>`,
      },
    });
    const html = renderWebsiteHtml({
      category: spec.category,
      plan: spec.plan,
      theme: spec.theme,
      content: spec.content,
    });
    assert.ok(!html.includes("<script>alert(1)</script>"));
    assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
    assert.equal(hasWatermarkAttribution(html, "BrightLedger"), false);
  });
});

describe("Server API Handlers (/api/websites/quota and /api/websites/generate)", () => {
  it("returns 10 remaining initially and enforces 429 on 11th website and refinements count too", async () => {
    const quotaReq = new Request("https://example.com/api/websites/quota?tzOffset=0");
    const quotaResp = await quotaGet({ request: quotaReq, env: {} });
    assert.equal(quotaResp.status, 200);
    const quotaData = (await quotaResp.json()) as { quota: { remaining: number } };
    assert.equal(quotaData.quota.remaining, 10);

    // Exhaust 10 slots sequentially carrying over the signed Set-Cookie header
    let cookieHeader = "";
    for (let i = 1; i <= 10; i++) {
      const genReq = new Request("https://example.com/api/websites/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(cookieHeader ? { Cookie: cookieHeader } : {}),
        },
        body: JSON.stringify({
          stage: "full",
          siteId: `server-site-${i}`,
          category: "business",
          prompt: `Consulting business ${i}`,
          tzOffsetMinutes: 0,
        }),
      });
      const res = await generateWebsitePost({ request: genReq, env: { WEBSITE_QUOTA_SECRET: "test-secret-test-secret-test-secret" } });
      assert.equal(res.status, 200);
      const setCookie = res.headers.get("Set-Cookie");
      assert.ok(setCookie, "Should return signed quota cookie");
      cookieHeader = setCookie.split(";")[0];
      const payload = (await res.json()) as { ok: boolean; project: { html: string }; quota: { remaining: number } };
      assert.equal(payload.ok, true);
      assert.equal(payload.quota.remaining, 10 - i);
      assert.equal(hasWatermarkAttribution(payload.project.html, "Consulting"), false);
    }

    // 6th new website on the same day must return HTTP 429 with friendly notice
    const blockedReq = new Request("https://example.com/api/websites/generate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieHeader,
      },
      body: JSON.stringify({
        stage: "full",
        siteId: "server-site-11",
        category: "saas",
        prompt: "Another SaaS product",
        tzOffsetMinutes: 0,
      }),
    });
    const blockedResp = await generateWebsitePost({
      request: blockedReq,
      env: { WEBSITE_QUOTA_SECRET: "test-secret-test-secret-test-secret" },
    });
    assert.equal(blockedResp.status, 429);
    const blockedJson = (await blockedResp.json()) as { limitReached: boolean; error: string };
    assert.equal(blockedJson.limitReached, true);
    assert.match(blockedJson.error, /10 website builds for today/i);

    // Refinement counts too, so after daily limit it is blocked (429)
    const refineReq = new Request("https://example.com/api/websites/generate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieHeader,
      },
      body: JSON.stringify({
        stage: "refine",
        siteId: "server-site-1",
        isRefinement: true,
        refineInstruction: "Switch to dark theme",
        category: "business",
        prompt: "Consulting business 1",
        tzOffsetMinutes: 0,
      }),
    });
    const refineResp = await generateWebsitePost({
      request: refineReq,
      env: { WEBSITE_QUOTA_SECRET: "test-secret-test-secret-test-secret" },
    });
    assert.equal(refineResp.status, 429);
  });
});

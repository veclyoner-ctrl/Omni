import {
  buildSearchQueryKeywords,
  deduplicateWebSearchResults,
  parseAlgoliaHnJson,
  parseDuckDuckGoHtml,
  parseGoogleNewsRss,
  type WebSearchResult,
} from "../../../src/utils/websiteBuilder.ts";

const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

async function fetchTextWithTimeout(
  url: string,
  options: { timeoutMs?: number; accept?: string; fetchFn?: typeof fetch }
): Promise<{ status: number; text: string } | null> {
  const fetchImpl = options.fetchFn || fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 5_500);

  try {
    const resp = await fetchImpl(url, {
      method: "GET",
      headers: {
        "User-Agent": BROWSER_USER_AGENT,
        Accept: options.accept || "application/rss+xml, application/xml, text/html;q=0.9, */*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
      signal: controller.signal,
    });
    const text = await resp.text().catch(() => "");
    return { status: resp.status, text };
  } catch (err) {
    console.warn("[omni/websites/search-fallback] Fetch exception", {
      url: url.slice(0, 120),
      message: err instanceof Error ? err.message : String(err),
    });
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export interface LiveWebSearchFallbackResponse {
  results: WebSearchResult[];
  routeUsed: string;
}

/**
 * Reliable server-side public web search fallback executed ONLY when Gemini Google Search Grounding
 * is unavailable (e.g., 429 quota exhaustion) or returns zero verified sources.
 * Uses pure Edge/Worker-compatible fetch + string parsers (no Node DOM deps).
 */
export async function fetchLiveWebSearchFallback(
  topic: string,
  options: { fetchFn?: typeof fetch } = {}
): Promise<LiveWebSearchFallbackResponse> {
  const cleanTopic = (topic || "").replace(/\s+/g, " ").trim().slice(0, 220);
  if (!cleanTopic) return { results: [], routeUsed: "none" };

  const keywords = buildSearchQueryKeywords(cleanTopic);
  const accumulated: WebSearchResult[] = [];
  const routesUsed: string[] = [];

  // Route 1: Google News RSS (full natural query)
  const rssFullUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(cleanTopic)}&hl=en-US&gl=US&ceid=US:en`;
  const rssFullResp = await fetchTextWithTimeout(rssFullUrl, {
    accept: "application/rss+xml, application/xml, text/xml;q=0.9",
    fetchFn: options.fetchFn,
  });
  if (rssFullResp && rssFullResp.status >= 200 && rssFullResp.status < 300) {
    const parsed = parseGoogleNewsRss(rssFullResp.text);
    if (parsed.length > 0) {
      accumulated.push(...parsed);
      routesUsed.push("google-news-rss");
    }
  } else if (rssFullResp) {
    console.warn("[omni/websites/search-fallback] Google News RSS full query status", {
      status: rssFullResp.status,
    });
  }

  // Route 2: Google News RSS (distilled keywords) if full query returned < 3 items
  if (accumulated.length < 3 && keywords && keywords.toLowerCase() !== cleanTopic.toLowerCase()) {
    const rssKwUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(keywords)}&hl=en-US&gl=US&ceid=US:en`;
    const rssKwResp = await fetchTextWithTimeout(rssKwUrl, {
      accept: "application/rss+xml, application/xml, text/xml;q=0.9",
      fetchFn: options.fetchFn,
    });
    if (rssKwResp && rssKwResp.status >= 200 && rssKwResp.status < 300) {
      const parsed = parseGoogleNewsRss(rssKwResp.text);
      if (parsed.length > 0) {
        accumulated.push(...parsed);
        routesUsed.push("google-news-rss-keywords");
      }
    }
  }

  // Route 3: DuckDuckGo HTML (only trust HTTP 200 with real .result__a links; ignore 202 CAPTCHA)
  if (deduplicateWebSearchResults(accumulated, 10).length < 3) {
    const ddgQuery = keywords || cleanTopic;
    const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(ddgQuery)}`;
    const ddgResp = await fetchTextWithTimeout(ddgUrl, {
      accept: "text/html,application/xhtml+xml",
      fetchFn: options.fetchFn,
    });
    if (ddgResp && ddgResp.status === 200) {
      const parsed = parseDuckDuckGoHtml(ddgResp.text);
      if (parsed.length > 0) {
        accumulated.push(...parsed);
        routesUsed.push("duckduckgo-html");
      }
    } else if (ddgResp) {
      console.warn("[omni/websites/search-fallback] DuckDuckGo HTML skipped", {
        status: ddgResp.status,
      });
    }
  }

  // Route 4: Hacker News Algolia JSON search for online business / SaaS / maker topics
  if (deduplicateWebSearchResults(accumulated, 10).length < 2 && keywords) {
    const hnUrl = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(keywords)}&tags=story&hitsPerPage=6`;
    const hnResp = await fetchTextWithTimeout(hnUrl, {
      accept: "application/json",
      fetchFn: options.fetchFn,
    });
    if (hnResp && hnResp.status === 200 && hnResp.text) {
      try {
        const json = JSON.parse(hnResp.text) as unknown;
        const parsed = parseAlgoliaHnJson(json);
        if (parsed.length > 0) {
          accumulated.push(...parsed);
          routesUsed.push("hn-algolia");
        }
      } catch {
        // ignore JSON parse failure
      }
    }
  }

  const deduped = deduplicateWebSearchResults(accumulated, 8);
  const routeUsed = routesUsed[0] || "none";
  if (deduped.length > 0) {
    console.info("[omni/websites/search-fallback] Live web fallback succeeded", {
      routeUsed,
      routesTried: routesUsed,
      count: deduped.length,
    });
  } else {
    console.error("[omni/websites/search-fallback] All public web fallback routes yielded 0 results", {
      topic: cleanTopic.slice(0, 120),
    });
  }

  return { results: deduped, routeUsed };
}

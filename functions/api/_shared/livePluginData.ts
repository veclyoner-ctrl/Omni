import { parseGoogleNewsRss } from "../../../src/utils/websiteBuilder.ts";
import { sanitizeBuiltInPluginIds } from "../../../src/utils/plugins.ts";

export interface LivePluginFetchDeps {
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

export interface LivePluginDataResult {
  pluginId: "weather" | "news" | "wikipedia" | "google-maps";
  ok: boolean;
  /** Formatted factual block for grounding the LLM reply. */
  contextText: string;
  /** Ready-to-show honest user-facing message (used for direct fallback or clear errors). */
  directReply: string;
  /** Verified public source links returned by the live API. */
  sources: Array<{ title: string; url: string }>;
  errorKind?: "missing-location" | "not-found" | "network";
}

const DEFAULT_TIMEOUT_MS = 5500;
const USER_AGENT = "OmniAssistant/1.0 (+https://omni-98f.pages.dev)";

const WMO_CODES: Readonly<Record<number, string>> = {
  0: "Clear sky",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Foggy",
  48: "Depositing rime fog",
  51: "Light drizzle",
  53: "Moderate drizzle",
  55: "Dense drizzle",
  56: "Freezing drizzle",
  57: "Dense freezing drizzle",
  61: "Slight rain",
  63: "Moderate rain",
  65: "Heavy rain",
  66: "Light freezing rain",
  67: "Heavy freezing rain",
  71: "Slight snow",
  73: "Moderate snow",
  75: "Heavy snow",
  77: "Snow grains",
  80: "Slight rain showers",
  81: "Moderate rain showers",
  82: "Violent rain showers",
  85: "Slight snow showers",
  86: "Heavy snow showers",
  95: "Thunderstorm",
  96: "Thunderstorm with slight hail",
  99: "Thunderstorm with heavy hail",
};

export function describeWmoCode(code: number | undefined): string {
  if (typeof code !== "number" || !Number.isFinite(code)) return "Unknown conditions";
  return WMO_CODES[code] ?? `Weather code ${code}`;
}

async function fetchWithTimeout(
  url: string,
  opts: {
    fetchFn?: typeof fetch;
    timeoutMs?: number;
    accept?: string;
    headers?: Record<string, string>;
  } = {}
): Promise<Response> {
  const fetchImpl = opts.fetchFn ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  try {
    return await fetchImpl(url, {
      method: "GET",
      headers: {
        "User-Agent": USER_AGENT,
        Accept: opts.accept ?? "application/json, text/plain;q=0.8, */*;q=0.5",
        ...(opts.headers ?? {}),
      },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export function isWeatherQuery(text: string): boolean {
  const t = (text || "").trim();
  if (!t) return false;
  // Do not hijack general science explanations like "How does rain form?"
  if (/^\s*(how\s+does|why\s+does|why\s+do|what\s+causes|explain\s+how)\b/i.test(t)) {
    return false;
  }
  return /\b(weather|forecast|temperature|temp|mausam|mosam|barish|rain|humidity|wind|sunny|cloudy|snow|degree|celsius|fahrenheit|how\s+hot|how\s+cold)\b/i.test(
    t
  );
}

/**
 * Extracts a clean city/place name from English, Roman Urdu, and simple Urdu
 * weather questions (e.g. "What is the weather in London right now?" -> "London",
 * "Karachi ka mausam batao" -> "Karachi").
 */
export function extractWeatherPlace(prompt: string): string | null {
  let clean = (prompt || "")
    .replace(/[?!.,;:()[\]{}"'’]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return null;

  // Strip common trailing filler words
  const stripTrailing = (s: string) =>
    s
      .replace(
        /\s+\b(right\s+now|today|tonight|tomorrow|this\s+week|this\s+weekend|currently|now|please|pls|batao|btao|bata\s*do|bataiye|kya\s+hai|kaisa\s+hai|kaisi\s+hai|mein|main|me|ka|ki|ke|forecast|weather|temperature|temp|mausam|mosam)\b.*$/i,
        ""
      )
      .trim();

  // Pattern 1: "... in/at/for <place>"
  const inMatch = clean.match(
    /\b(?:weather|forecast|temperature|temp|rain|humidity|wind|mausam|mosam|hot|cold)\b.*?\b(?:in|at|for|of)\s+(.+)$/i
  );
  if (inMatch && inMatch[1]) {
    const place = stripTrailing(inMatch[1]);
    if (place.length >= 2 && place.length <= 60) return place;
  }

  // Pattern 2: "<place> ka/ki mausam/weather"
  const romanUrduMatch = clean.match(
    /^(.+?)\s+(?:ka|ki|ke|mein|main|me)(?:\s+(?:aaj|abhi|kal|ka|ki|ke))*\s+(?:weather|forecast|temperature|temp|mausam|mosam)\b/i
  );
  if (romanUrduMatch && romanUrduMatch[1]) {
    const place = romanUrduMatch[1]
      .replace(/^(?:aaj|abhi|kal|what\s+is|tell\s+me|check|show)\s+/i, "")
      .trim();
    if (place.length >= 2 && place.length <= 60) return place;
  }

  // Pattern 3: "<place> weather/forecast/temperature"
  const prefixPlace = clean.match(
    /^(.+?)\s+(?:weather|forecast|temperature|temp|mausam|mosam)\b/i
  );
  if (prefixPlace && prefixPlace[1]) {
    const candidate = prefixPlace[1]
      .replace(
        /^(?:what\s+is|whats|what's|tell\s+me|show\s+me|check|get|current|today's|todays|live|the|a|an)\s+/gi,
        ""
      )
      .replace(
        /^(?:what\s+is|whats|tell\s+me|show\s+me|check|get|current|live|the)\s+/gi,
        ""
      )
      .trim();
    if (
      candidate.length >= 2 &&
      candidate.length <= 60 &&
      !/^(?:the|today|tomorrow|current|live|right now|my|local|outside|here)$/i.test(candidate)
    ) {
      return candidate;
    }
  }

  // Pattern 4: "weather <place>"
  const afterKeyword = clean.match(
    /^(?:what\s+is\s+)?(?:the\s+)?(?:current\s+|live\s+)?(?:weather|forecast|temperature|temp|mausam|mosam)\s+(?:like\s+)?(.+)$/i
  );
  if (afterKeyword && afterKeyword[1]) {
    const place = stripTrailing(afterKeyword[1]).replace(/^(?:in|at|for|of)\s+/i, "").trim();
    if (
      place.length >= 2 &&
      place.length <= 60 &&
      !/^(?:today|tomorrow|tonight|right now|now|outside|here|like|report|update)$/i.test(place)
    ) {
      return place;
    }
  }

  return null;
}

function cToF(c: number): number {
  return Math.round(((c * 9) / 5 + 32) * 10) / 10;
}

export async function fetchOpenMeteoWeather(
  prompt: string,
  deps: LivePluginFetchDeps = {}
): Promise<LivePluginDataResult> {
  const place = extractWeatherPlace(prompt);
  if (!place) {
    const msg =
      "Please tell me the city or location you want the weather for (for example: \"Weather in London\" or \"Weather in Karachi\").";
    return {
      pluginId: "weather",
      ok: false,
      errorKind: "missing-location",
      contextText: "",
      directReply: msg,
      sources: [],
    };
  }

  try {
    const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(place)}&count=1&language=en&format=json`;
    const geoRes = await fetchWithTimeout(geoUrl, deps);
    if (!geoRes.ok) {
      throw new Error(`Geocoding HTTP ${geoRes.status}`);
    }
    const geoData = (await geoRes.json()) as {
      results?: Array<{
        name?: string;
        country?: string;
        admin1?: string;
        latitude?: number;
        longitude?: number;
        timezone?: string;
      }>;
    };
    const match = geoData.results?.[0];
    if (
      !match ||
      typeof match.latitude !== "number" ||
      typeof match.longitude !== "number"
    ) {
      const msg = `I couldn't find "${place}" on the weather geocoding service (Open-Meteo). Check the spelling or include the country (e.g., "${place}, UK") and try again.`;
      return {
        pluginId: "weather",
        ok: false,
        errorKind: "not-found",
        contextText: "",
        directReply: msg,
        sources: [],
      };
    }

    const locationLabel = [match.name || place, match.admin1, match.country]
      .filter((part, idx, arr) => Boolean(part) && arr.indexOf(part) === idx)
      .join(", ");

    const forecastUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(String(match.latitude))}` +
      `&longitude=${encodeURIComponent(String(match.longitude))}` +
      `&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max` +
      `&timezone=auto&forecast_days=3`;
    const wxRes = await fetchWithTimeout(forecastUrl, deps);
    if (!wxRes.ok) {
      throw new Error(`Forecast HTTP ${wxRes.status}`);
    }
    const wx = (await wxRes.json()) as {
      timezone?: string;
      current?: {
        time?: string;
        temperature_2m?: number;
        apparent_temperature?: number;
        relative_humidity_2m?: number;
        wind_speed_10m?: number;
        weather_code?: number;
      };
      daily?: {
        time?: string[];
        weather_code?: number[];
        temperature_2m_max?: number[];
        temperature_2m_min?: number[];
        precipitation_probability_max?: number[];
      };
    };

    const cur = wx.current;
    if (!cur || typeof cur.temperature_2m !== "number") {
      throw new Error("Forecast response missing current temperature");
    }

    const condition = describeWmoCode(cur.weather_code);
    const tempC = Math.round(cur.temperature_2m * 10) / 10;
    const tempF = cToF(tempC);
    const feelsC =
      typeof cur.apparent_temperature === "number"
        ? Math.round(cur.apparent_temperature * 10) / 10
        : undefined;
    const humidity =
      typeof cur.relative_humidity_2m === "number"
        ? Math.round(cur.relative_humidity_2m)
        : undefined;
    const windKmh =
      typeof cur.wind_speed_10m === "number"
        ? Math.round(cur.wind_speed_10m * 10) / 10
        : undefined;

    const todayHighC =
      typeof wx.daily?.temperature_2m_max?.[0] === "number"
        ? Math.round(wx.daily.temperature_2m_max[0] * 10) / 10
        : undefined;
    const todayLowC =
      typeof wx.daily?.temperature_2m_min?.[0] === "number"
        ? Math.round(wx.daily.temperature_2m_min[0] * 10) / 10
        : undefined;
    const precipProb =
      typeof wx.daily?.precipitation_probability_max?.[0] === "number"
        ? Math.round(wx.daily.precipitation_probability_max[0])
        : undefined;

    const forecastLines: string[] = [];
    const days = wx.daily?.time ?? [];
    for (let i = 0; i < Math.min(3, days.length); i++) {
      const dHigh = wx.daily?.temperature_2m_max?.[i];
      const dLow = wx.daily?.temperature_2m_min?.[i];
      const dCode = wx.daily?.weather_code?.[i];
      const dPrecip = wx.daily?.precipitation_probability_max?.[i];
      if (typeof dHigh === "number" && typeof dLow === "number") {
        const label = i === 0 ? "Today" : i === 1 ? "Tomorrow" : days[i];
        forecastLines.push(
          `- ${label} (${days[i]}): ${describeWmoCode(dCode)}, High ${Math.round(dHigh * 10) / 10}°C (${cToF(dHigh)}°F) / Low ${Math.round(dLow * 10) / 10}°C (${cToF(dLow)}°F)${
            typeof dPrecip === "number" ? `, precip chance ${Math.round(dPrecip)}%` : ""
          }`
        );
      }
    }

    const details: string[] = [
      `Location: ${locationLabel}`,
      `Condition: ${condition}`,
      `Temperature: ${tempC}°C (${tempF}°F)${feelsC !== undefined ? `, feels like ${feelsC}°C (${cToF(feelsC)}°F)` : ""}`,
    ];
    if (humidity !== undefined) details.push(`Humidity: ${humidity}%`);
    if (windKmh !== undefined) details.push(`Wind: ${windKmh} km/h`);
    if (todayHighC !== undefined && todayLowC !== undefined) {
      details.push(
        `Today's High / Low: ${todayHighC}°C (${cToF(todayHighC)}°F) / ${todayLowC}°C (${cToF(todayLowC)}°F)`
      );
    }
    if (precipProb !== undefined) details.push(`Precipitation chance today: ${precipProb}%`);
    if (cur.time) details.push(`Observed time (${wx.timezone || "local"}): ${cur.time}`);

    const directReply = [
      `**Weather in ${locationLabel}**`,
      `- **Now:** ${tempC}°C (${tempF}°F) — ${condition}${feelsC !== undefined ? ` (feels like ${feelsC}°C)` : ""}`,
      humidity !== undefined || windKmh !== undefined
        ? `- **Humidity / Wind:** ${humidity !== undefined ? `${humidity}% humidity` : "—"}${
            windKmh !== undefined ? ` · ${windKmh} km/h wind` : ""
          }`
        : "",
      todayHighC !== undefined && todayLowC !== undefined
        ? `- **Today:** High ${todayHighC}°C / Low ${todayLowC}°C${
            precipProb !== undefined ? ` · ${precipProb}% chance of precipitation` : ""
          }`
        : "",
      forecastLines.length > 1 ? `\n**Next days:**\n${forecastLines.slice(1).join("\n")}` : "",
      `\n_Source: Open-Meteo (live no-key forecast)_`,
    ]
      .filter(Boolean)
      .join("\n");

    const contextText = [
      `[LIVE WEATHER DATA — OPEN-METEO]`,
      ...details,
      ...(forecastLines.length > 0 ? ["Short forecast:", ...forecastLines] : []),
      `Source: https://open-meteo.com/`,
    ].join("\n");

    return {
      pluginId: "weather",
      ok: true,
      contextText,
      directReply,
      sources: [{ title: `Open-Meteo Forecast (${locationLabel})`, url: "https://open-meteo.com/" }],
    };
  } catch {
    const msg = `I couldn't fetch live weather data for ${place} from Open-Meteo right now. Please try again in a moment.`;
    return {
      pluginId: "weather",
      ok: false,
      errorKind: "network",
      contextText: "",
      directReply: msg,
      sources: [],
    };
  }
}

export function isNewsQuery(text: string): boolean {
  const t = (text || "").trim();
  if (!t) return false;
  return /\b(news|headlines|breaking|latest\s+updates|top\s+stories|current\s+events|khabar|khabrein|akhbar|today'?s\s+news)\b/i.test(
    t
  );
}

export async function fetchLiveNewsHeadlines(
  prompt: string,
  deps: LivePluginFetchDeps = {}
): Promise<LivePluginDataResult> {
  const cleanedTopic = (prompt || "")
    .replace(
      /\b(what(?:'s| is)?|tell\s+me|give\s+me|show\s+me|fetch|get|latest|today(?:'s)?|top|breaking|current|news|headlines|stories|updates|about|on|for|from|in|the|please|now|khabar|khabrein|batao)\b/gi,
      " "
    )
    .replace(/[?!.,;:()[\]{}"'’]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const rssUrl =
    cleanedTopic.length >= 2
      ? `https://news.google.com/rss/search?q=${encodeURIComponent(cleanedTopic.slice(0, 120))}&hl=en-US&gl=US&ceid=US:en`
      : `https://news.google.com/rss?hl=en-US&gl=US&ceid=US:en`;

  try {
    const res = await fetchWithTimeout(rssUrl, {
      ...deps,
      accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.5",
    });
    if (!res.ok) throw new Error(`Google News RSS HTTP ${res.status}`);
    const xml = await res.text();
    const items = parseGoogleNewsRss(xml).slice(0, 6);
    if (items.length === 0) {
      return {
        pluginId: "news",
        ok: false,
        errorKind: "not-found",
        contextText: "",
        directReply: `I couldn't find live news headlines for "${cleanedTopic || "your topic"}" right now. Try a broader keyword or try again shortly.`,
        sources: [],
      };
    }

    const lines = items.map(
      (item, i) => `${i + 1}. **${item.title}** — ${item.url}`
    );
    const contextText = [
      `[LIVE NEWS HEADLINES — GOOGLE NEWS RSS]`,
      ...lines,
    ].join("\n");
    const directReply = [
      cleanedTopic.length >= 2
        ? `**Latest news for "${cleanedTopic}"**`
        : "**Top news headlines**",
      ...lines,
      "\n_Source: Google News RSS (live no-key feed)_",
    ].join("\n");

    return {
      pluginId: "news",
      ok: true,
      contextText,
      directReply,
      sources: items.map((i) => ({ title: i.title, url: i.url })),
    };
  } catch {
    return {
      pluginId: "news",
      ok: false,
      errorKind: "network",
      contextText: "",
      directReply:
        "I couldn't reach Google News RSS right now to fetch live headlines. Please try again in a moment.",
      sources: [],
    };
  }
}

export function extractWikipediaTopic(prompt: string): string {
  return (prompt || "")
    .replace(
      /^(?:wikipedia|wiki|tell\s+me\s+about|who\s+is|who\s+was|what\s+is|what\s+are|explain|summarize|summary\s+of|search\s+wikipedia\s+for|look\s+up)\s+/gi,
      ""
    )
    .replace(/\s+\b(?:on\s+wikipedia|from\s+wikipedia|wikipedia|wiki|please|in\s+short|briefly)\b.*$/i, "")
    .replace(/[?!.,;:()[\]{}"'’]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

export async function fetchWikipediaSummary(
  prompt: string,
  deps: LivePluginFetchDeps = {}
): Promise<LivePluginDataResult> {
  const topic = extractWikipediaTopic(prompt);
  if (!topic || topic.length < 2) {
    return {
      pluginId: "wikipedia",
      ok: false,
      errorKind: "missing-location",
      contextText: "",
      directReply:
        "Please include the topic you want to look up on Wikipedia (for example: \"Who is Alan Turing?\").",
      sources: [],
    };
  }

  try {
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(topic)}&limit=3&namespace=0&format=json`;
    const searchRes = await fetchWithTimeout(searchUrl, deps);
    if (!searchRes.ok) throw new Error(`Wikipedia search HTTP ${searchRes.status}`);
    const searchJson = (await searchRes.json()) as [string, string[], string[], string[]];
    const bestTitle = searchJson?.[1]?.[0];
    if (!bestTitle) {
      return {
        pluginId: "wikipedia",
        ok: false,
        errorKind: "not-found",
        contextText: "",
        directReply: `I couldn't find a Wikipedia article matching "${topic}". Try a more specific title or check the spelling.`,
        sources: [],
      };
    }

    const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(bestTitle.replace(/ /g, "_"))}`;
    const sumRes = await fetchWithTimeout(summaryUrl, deps);
    if (!sumRes.ok) throw new Error(`Wikipedia summary HTTP ${sumRes.status}`);
    const sum = (await sumRes.json()) as {
      title?: string;
      description?: string;
      extract?: string;
      content_urls?: { desktop?: { page?: string } };
    };
    const title = sum.title || bestTitle;
    const extract = (sum.extract || "").trim();
    const pageUrl =
      sum.content_urls?.desktop?.page ||
      `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
    if (!extract) {
      throw new Error("Wikipedia summary empty");
    }

    const contextText = [
      `[LIVE WIKIPEDIA SUMMARY]`,
      `Title: ${title}${sum.description ? ` — ${sum.description}` : ""}`,
      `Summary: ${extract}`,
      `URL: ${pageUrl}`,
    ].join("\n");

    const directReply = [
      `**${title}**${sum.description ? ` — _${sum.description}_` : ""}`,
      extract,
      `Source: [Wikipedia](${pageUrl})`,
    ].join("\n\n");

    return {
      pluginId: "wikipedia",
      ok: true,
      contextText,
      directReply,
      sources: [{ title: `${title} — Wikipedia`, url: pageUrl }],
    };
  } catch {
    return {
      pluginId: "wikipedia",
      ok: false,
      errorKind: "network",
      contextText: "",
      directReply: `I couldn't reach Wikipedia right now for "${topic}". Please try again in a moment.`,
      sources: [],
    };
  }
}

export function isMapsPluginQuery(text: string): boolean {
  const t = (text || "").trim();
  if (!t) return false;
  return /\b(maps?|directions?|route|distance|near\s+me|nearby|where\s+is|location\s+of|address\s+of|coordinates?|kahan\s+hai|restaurant|cafe|hotel|airport|hospital|station|mosque|park)\b/i.test(
    t
  );
}

export function extractMapsPlace(prompt: string): string {
  return (prompt || "")
    .replace(
      /^(?:google\s+maps?|maps?|find|locate|show\s+me|where\s+is|location\s+of|address\s+of|directions?\s+to|route\s+to|coordinates?\s+(?:of|for))\s+/gi,
      ""
    )
    .replace(/\s+\b(?:on\s+(?:google\s+)?maps?|kahan\s+hai|please|right\s+now)\b.*$/i, "")
    .replace(/[?!.,;:()[\]{}"'’]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

export async function fetchPublicPlaceInfo(
  prompt: string,
  deps: LivePluginFetchDeps = {}
): Promise<LivePluginDataResult> {
  const place = extractMapsPlace(prompt);
  if (!place || place.length < 2) {
    return {
      pluginId: "google-maps",
      ok: false,
      errorKind: "missing-location",
      contextText: "",
      directReply:
        "Please tell me the place, landmark, or address you want to look up (for example: \"Where is Eiffel Tower?\").",
      sources: [],
    };
  }

  try {
    const nomUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(place)}&format=jsonv2&limit=3`;
    const res = await fetchWithTimeout(nomUrl, deps);
    if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
    const results = (await res.json()) as Array<{
      display_name?: string;
      lat?: string;
      lon?: string;
      type?: string;
      class?: string;
    }>;
    if (!Array.isArray(results) || results.length === 0) {
      return {
        pluginId: "google-maps",
        ok: false,
        errorKind: "not-found",
        contextText: "",
        directReply: `I couldn't find "${place}" via OpenStreetMap lookup. Try adding a city or country and try again.`,
        sources: [],
      };
    }

    const lines: string[] = [];
    const sources: Array<{ title: string; url: string }> = [];
    for (const r of results.slice(0, 3)) {
      const name = r.display_name || place;
      const lat = r.lat || "";
      const lon = r.lon || "";
      const mapsUrl =
        lat && lon
          ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lon}`)}`
          : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name)}`;
      lines.push(
        `- **${name}**${lat && lon ? ` (${lat}, ${lon})` : ""} — [Open in Google Maps](${mapsUrl})`
      );
      sources.push({ title: name.slice(0, 80), url: mapsUrl });
    }

    const contextText = [
      `[LIVE PUBLIC PLACE LOOKUP — OPENSTREETMAP NOMINATIM]`,
      ...lines,
      `Note: Public location lookup only — no access to private saved Google Maps account data.`,
    ].join("\n");

    const directReply = [
      `**Places matching "${place}"**`,
      ...lines,
      "\n_Source: OpenStreetMap Nominatim (live no-key lookup) · Google Maps links_",
    ].join("\n");

    return {
      pluginId: "google-maps",
      ok: true,
      contextText,
      directReply,
      sources,
    };
  } catch {
    return {
      pluginId: "google-maps",
      ok: false,
      errorKind: "network",
      contextText: "",
      directReply: `I couldn't fetch live place results for "${place}" right now. Please try again in a moment.`,
      sources: [],
    };
  }
}

export interface GatheredLivePluginBundle {
  results: LivePluginDataResult[];
  combinedContext: string;
  /** Direct reply if a specific enabled plugin returned a definitive error or fallback. */
  primaryWeatherResult?: LivePluginDataResult;
  sources: Array<{ title: string; url: string }>;
}

/**
 * Resolves live no-key data for enabled built-in plugins based on prompt intent.
 * Pure Web-standard fetch calls — runs identically on Cloud Run and Cloudflare Pages.
 */
export async function gatherLivePluginData(
  prompt: string,
  selectedPlugins: readonly string[] | undefined | null,
  deps: LivePluginFetchDeps = {}
): Promise<GatheredLivePluginBundle> {
  const activeBuiltIns = new Set(sanitizeBuiltInPluginIds(selectedPlugins));
  const tasks: Array<Promise<LivePluginDataResult>> = [];
  let weatherTriggered = false;

  if (activeBuiltIns.has("weather")) {
    if (isWeatherQuery(prompt) || Boolean(extractWeatherPlace(prompt))) {
      weatherTriggered = true;
      tasks.push(fetchOpenMeteoWeather(prompt, deps));
    }
  } else if (isWeatherQuery(prompt) && Boolean(extractWeatherPlace(prompt))) {
    weatherTriggered = true;
    tasks.push(fetchOpenMeteoWeather(prompt, deps));
  }
  if (activeBuiltIns.has("news") && isNewsQuery(prompt)) {
    tasks.push(fetchLiveNewsHeadlines(prompt, deps));
  }
  if (activeBuiltIns.has("wikipedia") && !weatherTriggered && !isNewsQuery(prompt)) {
    tasks.push(fetchWikipediaSummary(prompt, deps));
  }
  if (activeBuiltIns.has("google-maps") && isMapsPluginQuery(prompt)) {
    tasks.push(fetchPublicPlaceInfo(prompt, deps));
  }

  if (tasks.length === 0) {
    return { results: [], combinedContext: "", sources: [] };
  }

  const results = await Promise.all(tasks);
  const okResults = results.filter((r) => r.ok);
  const primaryWeatherResult = results.find((r) => r.pluginId === "weather");

  const combinedContext =
    okResults.length > 0
      ? [
          "IMPORTANT: Live data below was ALREADY fetched from real no-key APIs for this exact request. Ground your answer directly in these exact numbers, headlines, or facts. Include the place/title, units, and source. NEVER say your search tool is disconnected when live data is provided below.",
          ...okResults.map((r) => r.contextText),
        ].join("\n\n")
      : "";

  const sources = okResults.flatMap((r) => r.sources);
  return { results, combinedContext, primaryWeatherResult, sources };
}

/** Detects when a model mistakenly claims its search/weather tool is disconnected. */
export function looksLikeDisconnectedSearchRefusal(text: string): boolean {
  return /\b(search\s+tool\s+is\s+(?:currently\s+)?disconnected|don'?t\s+have\s+(?:access\s+to\s+)?(?:live|real-?time)\s+(?:weather|data)|cannot\s+(?:retrieve|access)\s+(?:live|real-?time)\s+weather|unable\s+to\s+(?:retrieve|access)\s+(?:live|real-?time)\s+weather)\b/i.test(
    text || ""
  );
}

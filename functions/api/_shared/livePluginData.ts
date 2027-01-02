import { parseGoogleNewsRss } from "../../../src/utils/websiteBuilder.ts";
import { sanitizeBuiltInPluginIds } from "../../../src/utils/plugins.ts";

export interface LivePluginFetchDeps {
  fetchFn?: typeof fetch;
  timeoutMs?: number; languagePreference?: string;
}

export interface LivePluginDataResult {
  pluginId: "weather" | "news" | "wikipedia" | "google-maps" | "currency" | "dictionary" | "books" | "hacker-news" | "countries" | "crypto";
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
const USER_AGENT = "OmniAssistant/1.0 (+https://omni-98f.pages.dev)"; type PromptLang = "en" | "roman" | "ur" | "hi"; function promptLang(prompt: string, pref?: string): PromptLang { if (/\broman\s*urdu\b/i.test(prompt||"")) return "roman"; const pf=(pref||"").toLowerCase(); if(pf==="urdu"||pf==="ur")return "ur"; if(pf.includes("roman urdu")||pf==="roman-urdu")return "roman"; if(pf==="hindi"||pf==="hi")return "hi"; if(pf==="english"||pf==="en")return "en"; const p = prompt || ""; if (/[\u0600-\u06FF]/.test(p)) return "ur"; if (/[\u0900-\u097F]/.test(p)) return "hi"; if (/\b(aaj|mausam|mosam|batao|bataiye|kaisa|kesa|kahan|hai|ka|ki|ke|aur|source ke saath)\b/i.test(p)) return "roman"; return "en"; }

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
    timeoutMs?: number; languagePreference?: string;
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
  if (/(موسم|بارش|درجہ حرارت)/.test(t)) return true; /* Do not hijack general science explanations like "How does rain form?" */
  if (/^\s*(how\s+does|why\s+does|why\s+do|what\s+causes|explain\s+how|explain|difference\s+between|what\s+is\s+the\s+difference)\b/i.test(t)) {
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
export function isPureWeatherQuery(text: string): boolean {
  if (!isWeatherQuery(text)) return false;
  const t = (text || "").toLowerCase();
  if (/\b(ass?alam|asalam|salam|hello|hi|hey|namaste|adaab)\b/.test(t)) return false;
  if (/\b(aur|and|plus|phir|also)\b/.test(t)) return false;
  if ((t.match(/\?/g) || []).length > 1) return false;
  if (/;/.test(t)) return false;
  if (/\b(capital|captal|price|rate|dollar|rupee|waqt|tareekh|who|kab|kyun|kaise|population|abadi|president|wazir)\b/.test(t)) return false;
  return true;
}

export function extractWeatherPlace(prompt: string): string | null {
  let clean = (prompt || "")
    .replace(/[?!.,;:()[\]{}"'’]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  clean = clean.replace(/^(?:roman\s*urdu|urdu|english|hindi)\s+(?:mein|main|me)\s+(?:batao|bata|likho)\s+/i, ""); const kaPlace = clean.match(/\b([A-Z][a-z]{2,}(?:\s[A-Z][a-z]{2,})?)\s+ka\s+(?:mausam|weather)\b/); if (kaPlace) return kaPlace[1]; if (!clean) return null; const beforeCountry = clean.match(/\b([A-Z][a-z]{2,}(?:\s[A-Z][a-z]{2,})?)\s+Pakistan\b/); if (beforeCountry) return beforeCountry[1]; const knownCity = clean.match(/\b(Lahore|Karachi|Islamabad|Rawalpindi|Faisalabad|Multan|Peshawar|Quetta|Hyderabad|Gujranwala|Sialkot|Bahawalpur|Sargodha|Mardan|Abbottabad|Murree|Delhi|Mumbai|Dubai|London)\b/i); if (knownCity && isWeatherQuery(clean)) return knownCity[1]; const meinPlace = clean.match(/\b([A-Za-z][A-Za-z'-]{1,30})\s+(?:mein|main|me)\b[^?]*$/i); if (meinPlace && !/^(hai|kesa|kaisi|kaisa|aj|aaj|mosam|mausam|weather)$/i.test(meinPlace[1])) return meinPlace[1];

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
    if (place.length >= 2 && place.length <= 60 && !/^(aaj|abhi|kal|today|tomorrow|batao)$/i.test(place)) return place;
  }

  // Pattern 2: "<place> ka/ki mausam/weather"
  const romanUrduMatch = clean.match(
    /^(.+?)\s+(?:ka|ki|ke|mein|main|me)(?:\s+(?:aaj|abhi|kal|ka|ki|ke))*\s+(?:weather|forecast|temperature|temp|mausam|mosam)\b/i
  );
  if (romanUrduMatch && romanUrduMatch[1]) {
    const place = romanUrduMatch[1]
      .replace(/^(?:aaj|abhi|kal|what\s+is|tell\s+me|check|show)\s+/i, "")
      .trim();
    if (place.length >= 2 && place.length <= 60 && !/^(aaj|abhi|kal|today|tomorrow|batao)$/i.test(place)) return place;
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
      candidate.length <= 40 && candidate.split(/\s+/).length <= 4 &&
      !/^(?:the|today|tomorrow|current|live|right now|my|local|outside|here)$/i.test(candidate) && !/\b(explain|difference|between|climate|what|how|why|aaj|abhi)\b/i.test(candidate)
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
      (/[\u0600-\u06FF]/.test(prompt) ? "کس شہر کا موسم بتاؤں؟" : /\b(aaj|mausam|batao|kaisa|sheher)\b/i.test(prompt) ? "Kis sheher ka weather bataun?" : "Please tell me the city or location you want the weather for (for example: \"Weather in London\" or \"Weather in Karachi\").");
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

    const wl = promptLang(prompt, deps.languagePreference); const WL = { en:{now:"Now",feels:"feels like",hum:"Humidity",wind:"wind",today:"Today",tomorrow:"Tomorrow",high:"High",low:"Low",precip:"chance of precipitation",next:"Next days",source:"Source",heading:"Weather in"}, roman:{now:"Abhi",feels:"mehsoos",hum:"Nami",wind:"hawa",today:"Aaj",tomorrow:"Kal",high:"Zyada se zyada",low:"Kam se kam",precip:"barish ka imkan",next:"Agle din",source:"Source",heading:"ka aaj ka weather"}, ur:{now:"ابھی",feels:"محسوس",hum:"نمی",wind:"ہوا",today:"آج",tomorrow:"کل",high:"زیادہ سے زیادہ",low:"کم سے کم",precip:"بارش کا امکان",next:"اگلے دن",source:"ماخذ",heading:"کا آج کا موسم"}, hi:{now:"अभी",feels:"महसूस",hum:"नमी",wind:"हवा",today:"आज",tomorrow:"कल",high:"अधिकतम",low:"न्यूनतम",precip:"बारिश की संभावना",next:"अगले दिन",source:"स्रोत",heading:"का आज का मौसम"} }[wl]; const condT = (c: string) => wl === "en" ? c : ({ "Clear sky": wl==="ur"?"صاف آسمان":wl==="hi"?"साफ़ आसमान":"saaf aasman", "Mainly clear": wl==="ur"?"زیادہ تر صاف":wl==="hi"?"ज़्यादातर साफ़":"zyada tar saaf", "Partly cloudy": wl==="ur"?"کچھ بادل":wl==="hi"?"कुछ बादल":"kuch badal", Overcast: wl==="ur"?"بادل چھائے ہوئے":wl==="hi"?"बादल छाए हुए":"badal chhaye hue", Foggy: wl==="ur"?"دھند":wl==="hi"?"धुंध":"dhund", "Light drizzle": wl==="ur"?"ہلکی بوندا باندی":wl==="hi"?"हल्की बूंदाबांदी":"halki boonda baandi", "Slight rain": wl==="ur"?"ہلکی بارش":wl==="hi"?"हल्की बारिश":"halki barish", "Moderate rain": wl==="ur"?"بارش":wl==="hi"?"बारिश":"barish", "Heavy rain": wl==="ur"?"تیز بارش":wl==="hi"?"तेज़ बारिश":"tez barish", Thunderstorm: wl==="ur"?"گرج چمک کے ساتھ بارش":wl==="hi"?"गरज के साथ बारिश":"garaj chamak ke saath barish" } as Record<string,string>)[c] || c; const forecastLines: string[] = [];
    const days = wx.daily?.time ?? [];
    for (let i = 0; i < Math.min(3, days.length); i++) {
      const dHigh = wx.daily?.temperature_2m_max?.[i];
      const dLow = wx.daily?.temperature_2m_min?.[i];
      const dCode = wx.daily?.weather_code?.[i];
      const dPrecip = wx.daily?.precipitation_probability_max?.[i];
      if (typeof dHigh === "number" && typeof dLow === "number") {
        const label = i === 0 ? `${WL.today} (${days[i]})` : i === 1 ? `${WL.tomorrow} (${days[i]})` : days[i];
        forecastLines.push(
          `- ${label}: ${condT(describeWmoCode(dCode))}, ${WL.high} ${Math.round(dHigh * 10) / 10}°C (${cToF(dHigh)}°F) / ${WL.low} ${Math.round(dLow * 10) / 10}°C (${cToF(dLow)}°F)${
            typeof dPrecip === "number" ? `, ${WL.precip} ${Math.round(dPrecip)}%` : ""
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
      (wl === "en" ? `**Weather in ${locationLabel}**` : `**${locationLabel} ${WL.heading}**`),
      `- **${WL.now}:** ${tempC}°C (${tempF}°F) — ${condT(condition)}${feelsC !== undefined ? ` (${WL.feels} ${feelsC}°C)` : ""}`,
      humidity !== undefined || windKmh !== undefined
        ? `- **${WL.hum} / ${WL.wind}:** ${humidity !== undefined ? `${humidity}% ${WL.hum}` : "—"}${
            windKmh !== undefined ? ` · ${windKmh} km/h ${WL.wind}` : ""
          }`
        : "",
      todayHighC !== undefined && todayLowC !== undefined
        ? `- **${WL.today}:** ${WL.high} ${todayHighC}°C / ${WL.low} ${todayLowC}°C${
            precipProb !== undefined ? ` · ${precipProb}% ${WL.precip}` : ""
          }`
        : "",
      forecastLines.length > 1 ? `\n**${WL.next}:**\n${forecastLines.slice(1).join("\n")}` : "",
      `\n_${WL.source}: Open-Meteo (live no-key forecast)_`,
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
  const cleanedTopic = (prompt || "").replace(/\b(aaj|taaza|taza|khabar|khabrein|batao|bataiye|source|ke|ki|ka|saath|short|please|links?|roman|urdu|mein|main|me|english|hindi)\b/gi, " ")
    .replace(
      /\b(what(?:'s| is)?|tell\s+me|give\s+me|show\s+me|fetch|get|latest|today(?:'s)?|top|breaking|current|news|headlines|stories|updates|about|on|for|from|in|the|please|now|khabar|khabrein|batao)\b/gi,
      " "
    )
    .replace(/[?!.,;:()[\]{}"'’]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const rssUrl =
    cleanedTopic.length >= 2
      ? `https://www.bing.com/news/search?q=${encodeURIComponent(cleanedTopic.slice(0, 120))}&format=RSS`
      : `https://news.google.com/rss?hl=en-US&gl=US&ceid=US:en`;

  try {
    const res = await fetchWithTimeout(rssUrl, {
      ...deps,
      accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.5",
    });
    if (!res.ok) throw new Error(`Bing News RSS HTTP ${res.status}`);
    const xml = await res.text();
    let items = parseGoogleNewsRss(xml).slice(0, 6); if (items.length === 0) { const gRes = await fetchWithTimeout(`https://news.google.com/rss/search?q=${encodeURIComponent((cleanedTopic || "Pakistan").slice(0, 120))}&hl=en-PK&gl=PK&ceid=PK:en`, { ...deps, accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.5" }); if (gRes.ok) items = parseGoogleNewsRss(await gRes.text()).slice(0, 6); }
    if (items.length === 0) {
      return {
        pluginId: "news",
        ok: false,
        errorKind: "not-found",
        contextText: "",
        directReply: (/\b(khabar|batao|aaj|taaza)\b/i.test(prompt) ? "Abhi taaza khabar nahi mil saki. Thodi der baad dobara try karein." : `I couldn't find live news headlines for "${cleanedTopic || "your topic"}" right now. Try a broader keyword or try again shortly.`),
        sources: [],
      };
    }

    const lines = items.map(
      (item, i) => `${i + 1}. **${item.title}** — ${item.url}`
    );
    const contextText = [
      `[LIVE NEWS HEADLINES — Bing News RSS]`,
      ...lines,
    ].join("\n");
    const directReply = [
      cleanedTopic.length >= 2
        ? `**${promptLang(prompt, deps.languagePreference)==="ur"?"تازہ خبریں":promptLang(prompt, deps.languagePreference)==="hi"?"ताज़ा खबरें":promptLang(prompt, deps.languagePreference)==="roman"?"Taaza khabrein":"Latest news for"} "${cleanedTopic}"**`
        : "**Top news headlines**",
      ...lines,
      "\n_Source: Bing News / Google News RSS (live no-key feed)_",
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
        (/\b(khabar|batao|aaj|taaza)\b/i.test(prompt) ? "Abhi taaza khabar nahi mil saki. Thodi der baad dobara try karein." : "I couldn't reach Bing News RSS right now to fetch live headlines. Please try again in a moment."),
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
      /^(?:google\s+maps?\s+plugin\s*:?|maps?\s+plugin\s*:?|google\s+maps?|maps?|find|locate|show\s+me|where\s+is|location\s+of|address\s+of|directions?\s+to|route\s+to|coordinates?\s+(?:of|for))\s+/gi,
      ""
    )
    .replace(/\s+\b(?:on\s+(?:google\s+)?maps?|kahan\s+hai|please|right\s+now)\b.*$/i, "").replace(/\b(mein|me|main|sab\s+se|qareeb|nearest|closest|nearby)\b/gi, " ")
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
    const ml = promptLang(prompt, deps.languagePreference); const nomUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(place)}&format=jsonv2&limit=3&accept-language=${ml === "ur" ? "ur" : ml === "hi" ? "hi" : "en"}`;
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
        directReply: `I couldn't find "${place}" ke liye Google Maps par yahan dekhein / Open in Google Maps: https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)} — sheher ya mulk jod kar dobara poochhein to aur exact jagah milegi. Try adding a city or country and try again.`,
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
        `- **${name}**${lat && lon ? ` (${lat}, ${lon})` : ""} — [${ml === "ur" ? "گوگل میپس پر کھولیں" : ml === "hi" ? "Google Maps पर खोलें" : ml === "roman" ? "Google Maps par kholein" : "Open in Google Maps"}](${mapsUrl})`
      );
      sources.push({ title: name.slice(0, 80), url: mapsUrl });
    }

    const contextText = [
      `[LIVE PUBLIC PLACE LOOKUP — OPENSTREETMAP NOMINATIM]`,
      ...lines,
      `Note: Public location lookup only — no access to private saved Google Maps account data.`,
    ].join("\n");

    const directReply = [
      ml === "ur" ? `**"${place}" سے ملتی جگہیں**` : ml === "hi" ? `**"${place}" से मिलती जगहें**` : ml === "roman" ? `**"${place}" ki jagah**` : `**Places matching "${place}"**`,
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


const CURRENCY_NAMES: Record<string,string> = { dollar:"USD", dollars:"USD", usd:"USD", rupee:"PKR", rupees:"PKR", pkr:"PKR", euro:"EUR", euros:"EUR", eur:"EUR", pound:"GBP", pounds:"GBP", gbp:"GBP", inr:"INR", aed:"AED", dirham:"AED", sar:"SAR", riyal:"SAR", jpy:"JPY", yen:"JPY", cny:"CNY", yuan:"CNY", aud:"AUD", cad:"CAD", chf:"CHF" };
export function parseCurrencyQuery(prompt:string){ const t=(prompt||"").toLowerCase(); const codes=[...t.matchAll(/\b(usd|pkr|eur|gbp|inr|aed|sar|jpy|cny|aud|cad|chf|dollars?|rupees?|euros?|pounds?|dirhams?|riyals?|yen|yuan)\b/g)].map(m=>CURRENCY_NAMES[m[1]]).filter(Boolean); const uniq=[...new Set(codes)]; const amt=t.match(/(\d[\d,]*(?:\.\d+)?)/); return { amount: amt?Number(amt[1].replace(/,/g,"")):1, from: uniq[0]||"USD", to: uniq[1]||(uniq[0]==="PKR"?"USD":"PKR") }; }
export function isCurrencyQuery(t:string){ return /\b(currency|exchange rate|convert|usd|pkr|eur|gbp|dollar|rupee|euro|pound)\b/i.test(t||""); }
export async function fetchCurrencyRate(prompt:string,deps:LivePluginFetchDeps={}):Promise<LivePluginDataResult>{ const q=parseCurrencyQuery(prompt); try{ const r=await fetchWithTimeout(`https://api.frankfurter.dev/v2/rate/${q.from}/${q.to}`,deps); if(!r.ok) throw new Error(String(r.status)); const d=await r.json() as any; const rate=d?.rate; if(typeof rate!=="number") throw new Error("rate"); const out=Math.round(q.amount*rate*100)/100; const line=`${q.amount} ${q.from} = ${out} ${q.to} (${q.amount===1?"":`1 ${q.from} = ${rate} ${q.to}, `}${d.date||"latest"})`; return {pluginId:"currency",ok:true,contextText:`[LIVE CURRENCY — FRANKFURTER/ECB]\n${line}`,directReply:`**${line}**\n\n_Source: Frankfurter (ECB reference rates)_`,sources:[{title:"Frankfurter exchange rates",url:"https://frankfurter.dev/"}]}; }catch{ return {pluginId:"currency",ok:false,errorKind:"network",contextText:"",directReply:"I couldn't fetch the live exchange rate right now. Please try again in a moment.",sources:[]}; } }
export function extractDictionaryWord(prompt:string){ const r=(prompt||"").match(/([a-z][a-z-]{1,30})\s+(?:ka|ki|ke|کا|کی|के|का)\s+(?:matlab|مطلب|मतलब)(?=$|[\s؟?।.،,;:!])/i)||(prompt||"").match(/\bmatlab\s+(?:of\s+)?([a-z][a-z-]{1,30})\b/i); if(r) return r[1].toLowerCase(); const m=(prompt||"").match(/(?:meaning|definition|define|dictionary)\s+(?:of\s+)?["']?([a-zA-Z-]{2,40})/i)||(prompt||"").match(/["']([a-zA-Z-]{2,40})["']\s+(?:ka\s+)?(?:meaning|matlab)/i); return (m?.[1]||"").toLowerCase(); }
export async function fetchDictionaryEntry(prompt:string,deps:LivePluginFetchDeps={}):Promise<LivePluginDataResult>{ const w=extractDictionaryWord(prompt); if(!w) return {pluginId:"dictionary",ok:false,errorKind:"missing-location",contextText:"",directReply:"Please include the word (for example: meaning of resilient).",sources:[]}; try{ const r=await fetchWithTimeout(`https://en.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(w)}`,deps); if(r.status===404) return {pluginId:"dictionary",ok:false,errorKind:"not-found",contextText:"",directReply:`No dictionary entry found for "${w}".`,sources:[]}; if(!r.ok) throw new Error(String(r.status)); const d=await r.json() as any; const strip=(h:string)=>String(h||"").replace(/<[^>]*>/g,"").replace(/\s+/g," ").trim(); const meanings=(d?.en||[]).slice(0,3).flatMap((m:any)=>(m.definitions||[]).slice(0,2).map((def:any)=>`- _${String(m.partOfSpeech||"").toLowerCase()}_: ${strip(def.definition)}`)).slice(0,4); if(!meanings.length) throw new Error("empty"); return {pluginId:"dictionary",ok:true,contextText:`[LIVE DICTIONARY — WIKTIONARY]\n${w}\n${meanings.join("\n")}`,directReply:`**${w}**\n${meanings.join("\n")}\n\n_Source: [Wiktionary](https://en.wiktionary.org/wiki/${encodeURIComponent(w)})_`,sources:[{title:`${w} — Wiktionary`,url:`https://en.wiktionary.org/wiki/${encodeURIComponent(w)}`}]}; }catch{ return {pluginId:"dictionary",ok:false,errorKind:"network",contextText:"",directReply:`I couldn't reach the dictionary for "${w}" right now.`,sources:[{title:`${w} — Wiktionary`,url:`https://en.wiktionary.org/wiki/${encodeURIComponent(w)}`}]}; } }
export function extractBookQuery(prompt:string){ const raw=extractBookQueryRaw(prompt); return raw.replace(/\b(aur|and)\b.*$/i,"").replace(/\b(books?|ke|ka|ki|author|batao|bataiye|source|saath|short|please)\b/gi," ").replace(/\s+/g," ").trim(); } function extractBookQueryRaw(prompt:string){ return (prompt||"").replace(/^(?:search|find|recommend|suggest)?\s*(?:books?|novels?)\s+(?:about|on|by|for)?\s*/i,"").replace(/\b(?:books?|novels?)\s+(?:about|on|by)\s+/i,"").replace(/[?!.,;:()\[\]{}"]+/g," ").replace(/\s+/g," ").trim().slice(0,100); }
export async function fetchBooks(prompt:string,deps:LivePluginFetchDeps={}):Promise<LivePluginDataResult>{ const q=extractBookQuery(prompt); if(q.length<2) return {pluginId:"books",ok:false,errorKind:"missing-location",contextText:"",directReply:"Please include a book title, author, or topic.",sources:[]}; try{ const r=await fetchWithTimeout(`https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=5&fields=title,author_name,first_publish_year,key`,deps); if(!r.ok) throw new Error(String(r.status)); const d=await r.json() as any; const docs=(d?.docs||[]).slice(0,5); if(!docs.length) return {pluginId:"books",ok:false,errorKind:"not-found",contextText:"",directReply:`No books found for "${q}" on Open Library.`,sources:[]}; const lines=docs.map((b:any,i:number)=>`${i+1}. **${b.title}**${b.author_name?.length?` — ${b.author_name.join(", ")}`:""}${b.first_publish_year?` (${b.first_publish_year})`:""} — https://openlibrary.org${b.key||""}`); return {pluginId:"books",ok:true,contextText:`[LIVE BOOKS — OPEN LIBRARY]\n${lines.join("\n")}`,directReply:`**Books for "${q}"**\n${lines.join("\n")}\n\n_Source: Open Library_`,sources:docs.map((b:any)=>({title:String(b.title||q),url:`https://openlibrary.org${b.key||""}`}))}; }catch{ return {pluginId:"books",ok:false,errorKind:"network",contextText:"",directReply:"I couldn't reach Open Library right now.",sources:[]}; } }
export async function fetchHackerNews(prompt:string,deps:LivePluginFetchDeps={}):Promise<LivePluginDataResult>{ const r=await fetchHackerNewsRaw(prompt,deps); if(!r.ok) return r; const m=(prompt||"").match(/\btop\s*(\d{1,2})\b/i); const n=m?Math.min(10,Math.max(1,Number(m[1]))):5; const lines=r.directReply.split(String.fromCharCode(10)); const head=/\b(top|front|latest|stories)\b/i.test(prompt)?"**Hacker News — top stories**":lines[0]; let kept=0; const body=lines.slice(1).filter((l)=>{ if(/^\d+\.\s/.test(l)){ kept++; return kept<=n; } return true; }); return {...r,directReply:[head,...body].join(String.fromCharCode(10))}; } async function fetchHackerNewsRaw(prompt:string,deps:LivePluginFetchDeps={}):Promise<LivePluginDataResult>{ const q=(prompt||"").replace(/hacker\s*news|\bhn\b|latest|top|stories|headlines/gi," ").replace(/[?!.,;:()\[\]{}"]+/g," ").replace(/\s+/g," ").trim().slice(0,80); try{ const url=(/\b(top|front|latest|aaj|taaza|stories)\b/i.test(prompt)||q.length<2)?`https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=5`:q.length>=2?`https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(q)}&tags=story&hitsPerPage=5`:`https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=5`; const r=await fetchWithTimeout(url,deps); if(!r.ok) throw new Error(String(r.status)); const d=await r.json() as any; const hits=(d?.hits||[]).filter((h:any)=>h.title).slice(0,5); if(!hits.length) return {pluginId:"hacker-news",ok:false,errorKind:"not-found",contextText:"",directReply:"No Hacker News stories found for that search.",sources:[]}; const lines=hits.map((h:any,i:number)=>`${i+1}. **${h.title}** (${h.points??0} points) — ${h.url||`https://news.ycombinator.com/item?id=${h.objectID}`}`); return {pluginId:"hacker-news",ok:true,contextText:`[LIVE HACKER NEWS]\n${lines.join("\n")}`,directReply:`**Hacker News${q?` — ${q}`:" front page"}**\n${lines.join("\n")}\n\n_Source: Hacker News (Algolia API)_`,sources:hits.map((h:any)=>({title:String(h.title),url:String(h.url||`https://news.ycombinator.com/item?id=${h.objectID}`)}))}; }catch{ return {pluginId:"hacker-news",ok:false,errorKind:"network",contextText:"",directReply:"I couldn't reach Hacker News right now.",sources:[]}; } }
export function extractCountryName(prompt:string){ const raw=extractCountryNameRaw(prompt); if(raw && !/\b(country|capital|currency|batao)\b/i.test(raw)) return raw; const m=(prompt||"").match(/\b(Japan|Pakistan|India|China|France|Germany|Italy|Spain|Canada|Australia|Brazil|Egypt|Turkey|Iran|Iraq|Bangladesh|Nepal|Afghanistan|Russia|Ukraine|Mexico|Argentina|Chile|Peru|Colombia|Nigeria|Kenya|Ethiopia|Indonesia|Malaysia|Thailand|Vietnam|Philippines|Korea|Britain|England|America|Saudi Arabia|United Arab Emirates|Qatar|Kuwait|Oman|Sri Lanka|Myanmar|Cambodia|Laos|Singapore|New Zealand|South Africa|Morocco|Algeria|Tunisia|Libya|Sudan|Yemen|Syria|Lebanon|Jordan|Israel|Palestine|Greece|Portugal|Netherlands|Belgium|Switzerland|Austria|Poland|Sweden|Norway|Denmark|Finland|Ireland|Iceland|Hungary|Romania|Bulgaria|Croatia|Serbia)\b/i); return m?m[1]:raw; } function extractCountryNameRaw(prompt:string){ const m=(prompt||"").match(/(?:capital|population|currency|language|flag|info(?:rmation)?)\s+(?:of|about)\s+([a-zA-Z .'-]{2,50})/i)||(prompt||"").match(/^([a-zA-Z .'-]{2,50})\s+(?:ki|ka)\s+(?:capital|population|abadi)/i); return (m?.[1]||"").replace(/\b(please|batao|kya hai)\b/gi,"").trim(); }
export async function fetchCountryInfo(prompt:string,deps:LivePluginFetchDeps={}):Promise<LivePluginDataResult>{ const primary=await fetchCountryInfoRaw(prompt,deps); const capOnly=(/\bcapital\b|darul\s*hukumat|darulhukumat|rajdhani|دارالحکومت|राजधानी/i.test(prompt))&&!/\b(country|countries|currency|population|source|book|author)\b|ماخذ|स्रोत/i.test(prompt)&&prompt.trim().split(/\s+/).length<=12; const cl=promptLang(prompt, deps.languagePreference); const capLine=(nm:string,cp:string)=>cl==="ur"?`${nm} کا دارالحکومت ${cp} ہے۔`:cl==="hi"?`${nm} की राजधानी ${cp} है।`:cl==="roman"?`${nm} ka capital ${cp} hai.`:`The capital of ${nm} is ${cp}.`; if(primary.ok){ if(capOnly){ const m=primary.directReply.match(/Capital:\*\*\s*([^]+)/)||primary.directReply.match(/- Capital:\s*([^]+)/); const nm=extractCountryName(prompt)||""; if(m&&nm) return {...primary,directReply:capLine(nm,m[1].trim()),sources:[]}; } return primary; } const name=extractCountryName(prompt); if(!name) return primary; try{ const r=await fetchWithTimeout("https://api.worldbank.org/v2/country/all?format=json&per_page=300",deps); if(!r.ok) return primary; const j=await r.json() as [unknown,Array<{name?:string;capitalCity?:string;region?:{value?:string};incomeLevel?:{value?:string}}>|null]; const list=Array.isArray(j)?j[1]:null; const c=list?.find((x)=>(x.name||"").toLowerCase()===name.toLowerCase()); if(!c) return primary; const cur=({japan:"Japanese Yen (JPY)",pakistan:"Pakistani Rupee (PKR)",india:"Indian Rupee (INR)",china:"Chinese Yuan (CNY)",france:"Euro (EUR)",germany:"Euro (EUR)",italy:"Euro (EUR)",spain:"Euro (EUR)",canada:"Canadian Dollar (CAD)",australia:"Australian Dollar (AUD)",brazil:"Brazilian Real (BRL)",egypt:"Egyptian Pound (EGP)",turkey:"Turkish Lira (TRY)",iran:"Iranian Rial (IRR)",bangladesh:"Bangladeshi Taka (BDT)",russia:"Russian Ruble (RUB)",korea:"South Korean Won (KRW)",britain:"Pound Sterling (GBP)",england:"Pound Sterling (GBP)",america:"US Dollar (USD)"} as Record<string,string>)[name.toLowerCase()]; const lines=[`**${c.name}**`,`- **Capital:** ${c.capitalCity||"—"}`]; if(capOnly&&c.capitalCity) return {pluginId:"countries",ok:true,contextText:"[LIVE COUNTRY INFO - WORLD BANK] "+c.name+" capital "+c.capitalCity,directReply:capLine(c.name||"",c.capitalCity||""),sources:[]}; if(cur) lines.push(`- **${cl==="ur"?"کرنسی":cl==="hi"?"मुद्रा":"Currency"}:** ${cur}`); if(c.region?.value) lines.push(`- **${cl==="ur"?"علاقہ":cl==="hi"?"क्षेत्र":cl==="roman"?"Ilaqa":"Region"}:** ${c.region.value}`); lines.push("",`_${cl==="ur"?"ماخذ":cl==="hi"?"स्रोत":"Source"}: World Bank (live no-key feed)_`); const text=lines.join(String.fromCharCode(10)); return {pluginId:"countries",ok:true,contextText:`[LIVE COUNTRY INFO - WORLD BANK] ${text}`,directReply:text,sources:[{title:`${c.name} - World Bank`,url:"https://data.worldbank.org/country/"+encodeURIComponent(name.toLowerCase())}]}; }catch{ return primary; } } async function fetchCountryInfoRaw(prompt:string,deps:LivePluginFetchDeps={}):Promise<LivePluginDataResult>{ const name=extractCountryName(prompt); if(!name) return {pluginId:"countries",ok:false,errorKind:"missing-location",contextText:"",directReply:"Please include the country (for example: capital of Pakistan).",sources:[]}; try{ const r=await fetchWithTimeout(`https://restcountries.com/v3.1/name/${encodeURIComponent(name)}?fields=name,capital,population,region,currencies,languages,cca2`,deps); if(r.status===404) return {pluginId:"countries",ok:false,errorKind:"not-found",contextText:"",directReply:`No country found matching "${name}".`,sources:[]}; if(!r.ok) throw new Error(String(r.status)); const d=await r.json() as any; const c=d?.[0]; if(!c) throw new Error("empty"); const curr=Object.entries(c.currencies||{}).map(([k,v]:any)=>`${v.name} (${k})`).join(", "); const langs=Object.values(c.languages||{}).join(", "); const lines=[`**${c.name?.common||name}**`,`- Capital: ${(c.capital||[]).join(", ")||"—"}`,`- Population: ${typeof c.population==="number"?c.population.toLocaleString("en-US"):"—"}`,`- Region: ${c.region||"—"}`,curr?`- Currency: ${curr}`:"",langs?`- Languages: ${langs}`:""]; return {pluginId:"countries",ok:true,contextText:`[LIVE COUNTRY — REST COUNTRIES]\n${lines.filter(Boolean).join("\n")}`,directReply:`${lines.filter(Boolean).join("\n")}\n\n_Source: REST Countries_`,sources:[{title:`${c.name?.common||name} — REST Countries`,url:"https://restcountries.com/"}]}; }catch{ return {pluginId:"countries",ok:false,errorKind:"network",contextText:"",directReply:`I couldn't fetch country data for "${name}" right now.`,sources:[]}; } }
const CRYPTO_IDS: Record<string,string>={bitcoin:"bitcoin",btc:"bitcoin",ethereum:"ethereum",eth:"ethereum",solana:"solana",sol:"solana",dogecoin:"dogecoin",doge:"dogecoin",xrp:"ripple",cardano:"cardano",ada:"cardano"};
export function parseCryptoId(prompt:string){ const t=(prompt||"").toLowerCase(); for(const k of Object.keys(CRYPTO_IDS)) if(new RegExp(`\\b${k}\\b`).test(t)) return CRYPTO_IDS[k]; return "bitcoin"; }
export async function fetchCryptoPrice(prompt:string,deps:LivePluginFetchDeps={}):Promise<LivePluginDataResult>{ const primary=await fetchCryptoPriceCoinGecko(prompt,deps); if(primary.ok) return primary; const id=parseCryptoId(prompt); const sym=({bitcoin:"BTC",ethereum:"ETH",solana:"SOL",dogecoin:"DOGE"} as Record<string,string>)[id]; if(!sym) return primary; try{ const r=await fetchWithTimeout(`https://api.coinbase.com/v2/prices/${sym}-USD/spot`,deps); if(!r.ok) return primary; const j=await r.json() as {data?:{amount?:string}}; const amt=Number(j?.data?.amount); if(!Number.isFinite(amt)) return primary; const label=id.charAt(0).toUpperCase()+id.slice(1); const text=`**${label} (${sym})**
- **Price:** $${amt.toLocaleString("en-US")} USD

_Source: Coinbase spot price (live no-key feed)_`; return {pluginId:"crypto",ok:true,contextText:`[LIVE CRYPTO PRICE - COINBASE] ${label} ${sym} USD ${amt}`,directReply:text,sources:[{title:`${label} - Coinbase`,url:"https://www.coinbase.com/price/"+id}]}; }catch{ return primary; } } async function fetchCryptoPriceCoinGecko(prompt:string,deps:LivePluginFetchDeps={}):Promise<LivePluginDataResult>{ const id=parseCryptoId(prompt); try{ const r=await fetchWithTimeout(`https://api.coingecko.com/api/v3/simple/price?ids=${id}&vs_currencies=usd,pkr&include_24hr_change=true`,deps); if(!r.ok) throw new Error(String(r.status)); const d=await r.json() as any; const v=d?.[id]; if(typeof v?.usd!=="number") throw new Error("price"); const ch=typeof v.usd_24h_change==="number"?` (${v.usd_24h_change>=0?"+":""}${Math.round(v.usd_24h_change*100)/100}% in 24h)`:""; const line=`${id}: $${v.usd.toLocaleString("en-US")}${typeof v.pkr==="number"?` / Rs ${Math.round(v.pkr).toLocaleString("en-US")}`:""}${ch}`; return {pluginId:"crypto",ok:true,contextText:`[LIVE CRYPTO — COINGECKO]\n${line}`,directReply:`**${line}**\n\n_Source: CoinGecko · Prices move quickly_`,sources:[{title:`${id} — CoinGecko`,url:`https://www.coingecko.com/en/coins/${id}`}]}; }catch{ return {pluginId:"crypto",ok:false,errorKind:"network",contextText:"",directReply:"I couldn't fetch the live crypto price right now (CoinGecko may be rate-limiting).",sources:[]}; } }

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

  if (activeBuiltIns.has("weather") || isWeatherQuery(prompt)) {
    if (isWeatherQuery(prompt)) {
      weatherTriggered = true;
      tasks.push(fetchOpenMeteoWeather(prompt, deps));
    }
  } else if (isWeatherQuery(prompt)) {
    weatherTriggered = true;
    tasks.push(fetchOpenMeteoWeather(prompt, deps));
  }
  if (isNewsQuery(prompt) && !/hacker\s*news|\bhn\b/i.test(prompt)) {
    tasks.push(fetchLiveNewsHeadlines(prompt, deps));
  }
  let specificTriggered = weatherTriggered;
  if (isCurrencyQuery(prompt) && !( /\b(country|countries|capital)\b/i.test(prompt) && !/\b(convert|exchange|rate|kitne|kitna|pkr|usd|dollar)\b/i.test(prompt) ) && !(/\b(bitcoin|btc|ethereum|eth|solana|dogecoin|crypto)\b/i.test(prompt) && !/\b(convert|exchange|pkr|rupee|rupees|kitne|kitna)\b/i.test(prompt))) { specificTriggered = true; tasks.push(fetchCurrencyRate(prompt, deps)); }
  if (extractDictionaryWord(prompt)) { specificTriggered = true; tasks.push(fetchDictionaryEntry(prompt, deps)); }
  if (/\b(books?|novels?|author)\b/i.test(prompt)) { specificTriggered = true; tasks.push(fetchBooks(prompt, deps)); }
  if (/hacker\s*news|\bhn\b/i.test(prompt)) { specificTriggered = true; tasks.push(fetchHackerNews(prompt, deps)); }
  if (extractCountryName(prompt) && (/\b(country|countries|capital|currency|region)\b|darul\s*hukumat|darulhukumat|rajdhani/i.test(prompt) || /(دارالحکومت|کرنسی|राजधानी|मुद्रा)/.test(prompt))) { specificTriggered = true; tasks.push(fetchCountryInfo(prompt, deps)); }
  if (/\b(bitcoin|btc|ethereum|eth|solana|dogecoin|crypto)\b/i.test(prompt)) { specificTriggered = true; tasks.push(fetchCryptoPrice(prompt, deps)); }
  if(isMapsPluginQuery(prompt)||/translate|tarjuma/i.test(prompt))specificTriggered=true;
  if (!specificTriggered && !isNewsQuery(prompt) && (/\b(wikipedia|wiki|who is|who was|tell me about|history of|biography|summary of)\b/i.test(prompt) || /(کون ہے|کون تھا|تاریخ|کون ہے|कौन है|कौन था|इतिहास)/.test(prompt))) {
    tasks.push(fetchWikipediaSummary(prompt, deps));
  }
  if (isMapsPluginQuery(prompt)) {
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
          ...okResults.map((r) => r.contextText), ...okResults.flatMap((r) => r.sources.filter((s) => !r.contextText.includes(s.url) && !r.directReply.includes(s.url)).map((s) => `Source: [${s.title}](${s.url}) — end your reply with this exact source link. Never drop it.`)),
        ].join("\n\n")
      : isCurrencyQuery(prompt)
        ? "IMPORTANT: The live exchange rate could NOT be fetched for this request. Do NOT state any exchange rate number and do NOT call any rate live/current. Clearly say the live rate could not be confirmed right now."
        : "";

  const sources = results.flatMap((r) => r.sources);
  return { results, combinedContext, primaryWeatherResult, sources };
}

/** Detects when a model mistakenly claims its search/weather tool is disconnected. */
export function looksLikeDisconnectedSearchRefusal(text: string): boolean {  if (/live[^.]{0,50}(nahi|nahin)|mere paas[^.]{0,60}live|live (data|weather|search)[^.]{0,40}(nahi|nahin|check karna)/i.test(text || "")) return true;
  return /\b(search\s+tool\s+is\s+(?:currently\s+)?disconnected|don'?t\s+have\s+(?:access\s+to\s+)?(?:live|real-?time)\s+(?:weather|data)|cannot\s+(?:retrieve|access)\s+(?:live|real-?time)\s+weather|unable\s+to\s+(?:retrieve|access)\s+(?:live|real-?time)\s+weather)\b/i.test(
    text || ""
  );
}

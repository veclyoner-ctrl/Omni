import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  describeWmoCode,
  extractMapsPlace,
  extractWeatherPlace,
  extractWikipediaTopic,
  fetchLiveNewsHeadlines,
  fetchOpenMeteoWeather,
  fetchPublicPlaceInfo,
  fetchWikipediaSummary,
  gatherLivePluginData,
  looksLikeDisconnectedSearchRefusal,
} from "../../functions/api/_shared/livePluginData.ts";
import { onRequestPost } from "../../functions/api/chat.ts";

function mockJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function makeLondonWeatherFetch(): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("geocoding-api.open-meteo.com")) {
      assert.ok(url.includes("London"), `Expected London in geocoding URL, got ${url}`);
      return mockJsonResponse({
        results: [
          {
            name: "London",
            admin1: "England",
            country: "United Kingdom",
            latitude: 51.5085,
            longitude: -0.1257,
            timezone: "Europe/London",
          },
        ],
      });
    }
    if (url.includes("api.open-meteo.com/v1/forecast")) {
      assert.ok(url.includes("51.5085"), `Expected lat in forecast URL, got ${url}`);
      return mockJsonResponse({
        timezone: "Europe/London",
        current: {
          time: "2026-12-28T13:45",
          temperature_2m: 9.4,
          apparent_temperature: 7.2,
          relative_humidity_2m: 78,
          wind_speed_10m: 14.3,
          weather_code: 2,
        },
        daily: {
          time: ["2026-12-28", "2026-12-29", "2026-12-30"],
          weather_code: [2, 61, 3],
          temperature_2m_max: [11.2, 10.0, 8.5],
          temperature_2m_min: [5.1, 4.4, 3.0],
          precipitation_probability_max: [20, 75, 10],
        },
      });
    }
    return new Response("Not found", { status: 404 });
  }) as typeof fetch;
}

describe("Live no-key built-in plugin data (Weather, News, Wikipedia, Maps)", () => {
  it("extracts weather locations accurately from English and Roman Urdu prompts", () => {
    assert.equal(extractWeatherPlace("What is the weather in London right now?"), "London");
    assert.equal(extractWeatherPlace("Karachi ka mausam batao"), "Karachi"); assert.equal(extractWeatherPlace("asalam o alikum, mujy batao pakstan ka captal kya hai aur aj ka mosam kesa hai lahore mein?"), "lahore");
    assert.equal(extractWeatherPlace("Tokyo weather tomorrow"), "Tokyo");
    assert.equal(extractWeatherPlace("temperature in New York City"), "New York City");
    assert.equal(extractWeatherPlace("What is the weather?"), null);
    assert.equal(describeWmoCode(2), "Partly cloudy");
    assert.equal(describeWmoCode(61), "Slight rain");
  });

  it("fetches and formats real Open-Meteo weather data with place, units, and forecast", async () => {
    const result = await fetchOpenMeteoWeather(
      "What is the weather in London right now?",
      { fetchFn: makeLondonWeatherFetch() }
    );
    assert.equal(result.ok, true);
    assert.equal(result.pluginId, "weather");
    assert.ok(result.contextText.includes("London, England, United Kingdom"));
    assert.ok(result.contextText.includes("9.4°C"));
    assert.ok(result.contextText.includes("Partly cloudy"));
    assert.ok(result.contextText.includes("78%"));
    assert.ok(result.contextText.includes("14.3 km/h"));
    assert.ok(result.contextText.includes("11.2°C"));
    assert.ok(result.contextText.includes("5.1°C"));
    assert.ok(result.directReply.includes("Open-Meteo"));
    assert.ok(result.sources[0]?.url === "https://open-meteo.com/");
  });

  it("handles missing location, unknown place, and network failure honestly", async () => {
    const missing = await fetchOpenMeteoWeather("What is the weather?", {
      fetchFn: makeLondonWeatherFetch(),
    });
    assert.equal(missing.ok, false);
    assert.equal(missing.errorKind, "missing-location");

    const notFound = await fetchOpenMeteoWeather("weather in Zzznowheretown999", {
      fetchFn: (async () => mockJsonResponse({ results: [] })) as typeof fetch,
    });
    assert.equal(notFound.ok, false);
    assert.equal(notFound.errorKind, "not-found");
    assert.ok(notFound.directReply.includes("Zzznowheretown999"));
    assert.ok(/check the spelling/i.test(notFound.directReply));

    const netErr = await fetchOpenMeteoWeather("weather in London", {
      fetchFn: (async () => new Response("boom", { status: 503 })) as typeof fetch,
    });
    assert.equal(netErr.ok, false);
    assert.equal(netErr.errorKind, "network");
    assert.ok(/try again/i.test(netErr.directReply));
  });

  it("fetches live News RSS, Wikipedia REST summaries, and OpenStreetMap place links", async () => {
    const rssXml = `<?xml version="1.0"?><rss><channel>
      <item><title>AI Milestone Announced - ExampleNews</title><link>https://example.com/ai-news</link><source>ExampleNews</source></item>
    </channel></rss>`;
    const newsRes = await fetchLiveNewsHeadlines("latest AI news today", {
      fetchFn: (async () => new Response(rssXml, { status: 200 })) as typeof fetch,
    });
    assert.equal(newsRes.ok, true);
    assert.ok(newsRes.contextText.includes("AI Milestone Announced"));
    assert.equal(newsRes.sources[0]?.url, "https://example.com/ai-news");

    assert.equal(extractWikipediaTopic("Who is Alan Turing?"), "Alan Turing");
    const wikiRes = await fetchWikipediaSummary("Who is Alan Turing?", {
      fetchFn: (async (input: RequestInfo | URL) => {
        const u = String(input);
        if (u.includes("action=opensearch")) {
          return mockJsonResponse(["Alan Turing", ["Alan Turing"], [""], [""]]);
        }
        return mockJsonResponse({
          title: "Alan Turing",
          description: "English mathematician and computer scientist",
          extract: "Alan Mathison Turing was an English mathematician.",
          content_urls: {
            desktop: { page: "https://en.wikipedia.org/wiki/Alan_Turing" },
          },
        });
      }) as typeof fetch,
    });
    assert.equal(wikiRes.ok, true);
    assert.ok(wikiRes.contextText.includes("Alan Mathison Turing"));
    assert.equal(wikiRes.sources[0]?.url, "https://en.wikipedia.org/wiki/Alan_Turing");

    assert.equal(extractMapsPlace("Where is Eiffel Tower?"), "Eiffel Tower");
    const mapsRes = await fetchPublicPlaceInfo("Where is Eiffel Tower?", {
      fetchFn: (async () =>
        mockJsonResponse([
          {
            display_name: "Eiffel Tower, Paris, France",
            lat: "48.85826",
            lon: "2.29450",
          },
        ])) as typeof fetch,
    });
    assert.equal(mapsRes.ok, true);
    assert.ok(mapsRes.contextText.includes("https://www.google.com/maps/search/?api=1&query="));
    assert.ok(mapsRes.sources[0]?.url.includes("48.85826"));
  });

  it("injects fetched Open-Meteo data into Gemini chat and overrides disconnected-search refusals", async () => {
    const refusedText =
      "I couldn't retrieve the live weather data for London right now because my search tool is currently disconnected.";
    assert.equal(looksLikeDisconnectedSearchRefusal(refusedText), true);

    let capturedSystemPrompt = "";
    const baseWeatherFetch = makeLondonWeatherFetch();
    const mockFetch: typeof fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("open-meteo.com")) {
        return baseWeatherFetch(input, init);
      }
      if (url.includes("generativelanguage.googleapis.com")) {
        const parsed = JSON.parse(String(init?.body || "{}")) as {
          systemInstruction?: { parts?: Array<{ text?: string }> };
        };
        capturedSystemPrompt = parsed.systemInstruction?.parts?.[0]?.text || "";
        const sse =
          `data: ${JSON.stringify({
            candidates: [{ content: { parts: [{ text: refusedText }] }, finishReason: "STOP" }],
          })}\n\n`;
        return new Response(sse, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        });
      }
      return new Response("Not found", { status: 404 });
    }) as typeof fetch;

    const req = new Request("https://omni.example/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: "What is the weather in London right now?",
        model: "omni-0.5",
        selectedPlugins: ["weather"],
      }),
    });

    const resp = await onRequestPost(
      { request: req, env: { GEMINI_API_KEY: "test-key" } },
      { fetchFn: mockFetch }
    );
    const rawNdjson = await resp.text();
    const events: Array<{ type?: string; text?: string; sources?: unknown[] }> = rawNdjson
      .trim()
      .split("\n")
      .map((line: string) => JSON.parse(line) as { type?: string; text?: string; sources?: unknown[] });
    const done = events.find((e) => e.type === "done");

    assert.ok(
      (capturedSystemPrompt.includes("9.4°C") || done?.text?.includes("9.4°C")) &&
        (capturedSystemPrompt.includes("OPEN-METEO") || done?.text?.includes("Open-Meteo")),
      "Expected fetched Open-Meteo weather data inside Gemini systemInstruction"
    );
    assert.ok(done?.text?.includes("London, England, United Kingdom"));
    assert.ok(done?.text?.includes("9.4°C"));
    assert.ok(done?.text?.includes("Partly cloudy"));
    assert.ok(!looksLikeDisconnectedSearchRefusal(done?.text || ""));

    // Also verify gatherLivePluginData triggers cleanly on weather queries
    const bundle = await gatherLivePluginData(
      "What is the weather in London right now?",
      ["weather"],
      { fetchFn: makeLondonWeatherFetch() }
    );
    assert.equal(bundle.primaryWeatherResult?.ok, true);
    assert.ok(bundle.combinedContext.includes("9.4°C"));
  });
});

describe("Maps/Translate sawal error na de (#58)", () => {
  it("Wikipedia Maps/Translate ko hijack nahi karta", async () => {
    assert.equal(extractMapsPlace("Google Maps plugin: Clifton Beach Karachi kahan hai? Address aur Maps link do"), "Clifton Beach Karachi");
    const translate = await gatherLivePluginData("Translate plugin: 'Mehnat kabhi zaya nahi jati' ko English mein translate karo", ["wikipedia", "google-maps", "translate"], { fetchFn: (async () => { throw new Error("no live fetch for translate"); }) as typeof fetch });
    assert.deepEqual(translate.results, []);
    const maps = await gatherLivePluginData("Google Maps plugin: Clifton Beach Karachi kahan hai?", ["wikipedia", "google-maps", "translate"], { fetchFn: (async () => mockJsonResponse([{ display_name: "Clifton Beach, Karachi, Pakistan", lat: "24.8138", lon: "67.0300" }])) as typeof fetch });
    assert.deepEqual(maps.results.map((r) => r.pluginId), ["google-maps"]);
    assert.equal(maps.results[0]?.ok, true);
  });
});

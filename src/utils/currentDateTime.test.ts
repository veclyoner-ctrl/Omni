import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { buildCurrentDateTimePromptContext, getBoxedTimeWeatherDateReply, getCurrentDateTimeReply, isCombinedTimeWeatherDateQuery, isCurrentDateTimeQuery, resolveCurrentDateTime } from "./currentDateTime.ts";
import { extractWeatherPlace, gatherLivePluginData, isPureWeatherQuery, isWeatherQuery } from "../../functions/api/_shared/livePluginData.ts";

const ctx = resolveCurrentDateTime({ clientTimeZone: "Asia/Karachi", serverNow: new Date("2026-12-31T15:31:00Z") });

test("real date/time in user timezone, no access excuse", () => {
  assert.equal(ctx.weekday, "Thursday");
  assert.equal(ctx.dateLabel, "December 31, 2026");
  assert.equal(ctx.timeLabel, "8:31 PM");
  for (const q of ["abhi waqt kya hai", "aaj date aur din kya hai", "aaj din konsa hai", "what time is it", "آج تاریخ اور دن کیا ہے؟", "ابھی وقت کیا ہے؟"]) assert.equal(isCurrentDateTimeQuery(q), true, q);
  const roman = getCurrentDateTimeReply("abhi waqt kya hai", ctx);
  assert.doesNotMatch(roman, /December 31, 2026/); const dateOnly = getCurrentDateTimeReply("Aaj ki date kya hai? Sirf date batao.", ctx); assert.match(dateOnly, /Thursday, December 31, 2026/); assert.doesNotMatch(dateOnly, /8:31 PM|waqt/i); const both = getCurrentDateTimeReply("aaj date aur waqt kya hai", ctx); assert.match(both, /December 31, 2026/); assert.match(both, /8:31 PM/);
  assert.match(roman, /8:31 PM/);
  assert.doesNotMatch(roman, /access|live clock|phone|computer/i);
  assert.match(getCurrentDateTimeReply("آج تاریخ کیا ہے؟", ctx), /جمعرات/);
  assert.match(buildCurrentDateTimePromptContext(ctx), /NEVER say you have no live clock/);
});

test("invalid timezone falls back to Asia/Karachi real server instant", () => {
  const c = resolveCurrentDateTime({ clientTimeZone: "Bogus/Zone", clientNow: 0, serverNow: new Date("2026-12-31T15:31:00Z") });
  assert.equal(c.timeZone, "Asia/Karachi");
  assert.equal(c.timeLabel, "8:31 PM");
});

test("Roman Urdu weather city recognition and live gather", async () => {
  assert.equal(isWeatherQuery("Karachi ka aaj ka weather batao"), true);
  assert.equal(extractWeatherPlace("Karachi ka aaj ka weather batao"), "Karachi");
  assert.equal(extractWeatherPlace("aaj ka mausam batao"), null);
  assert.equal(isWeatherQuery("Explain the difference between weather and climate"), false);
  assert.equal(isPureWeatherQuery("Karachi ka aaj ka weather batao"), true);
  assert.equal(isPureWeatherQuery("asalam o alikum, mujy batao pakstan ka captal kya hai aur aj ka mosam kesa hai lahore mein?"), false);
  const fetchFn = async (url: string) => new Response(JSON.stringify(String(url).includes("geocoding") ? { results: [{ name: "Karachi", country: "Pakistan", admin1: "Sindh", latitude: 24.86, longitude: 67, timezone: "Asia/Karachi" }] } : { current: { temperature_2m: 24, apparent_temperature: 25, relative_humidity_2m: 40, weather_code: 0, wind_speed_10m: 10 }, daily: { temperature_2m_max: [28], temperature_2m_min: [18], precipitation_probability_max: [0], weather_code: [0] } }), { status: 200, headers: { "Content-Type": "application/json" } });
  const bundle = await gatherLivePluginData("Karachi ka aaj ka weather batao", [], { fetchFn: fetchFn as never });
  assert.match(bundle.primaryWeatherResult?.directReply || "", /Karachi/);
  const noCity = await gatherLivePluginData("aaj ka mausam batao", [], { fetchFn: fetchFn as never });
  assert.match(noCity.primaryWeatherResult?.directReply || "", /Kis sheher ka weather bataun/);
});

test("client clock, both servers, salam style, actions, call silence wiring", () => {
  const client = readFileSync("src/utils/chatStream.ts", "utf8");
  assert.match(client, /clientTimeZone/);
  assert.match(client, /Intl\.DateTimeFormat\(\)\.resolvedOptions\(\)\.timeZone/);
  for (const path of ["functions/api/chat.ts", "server.ts"]) {
    const src = readFileSync(path, "utf8");
    assert.match(src, /buildCurrentDateTimePromptContext\(dateTimeContext\)/, path);
    assert.match(src, /isPureWeatherQuery\(cleanPrompt\)/, path);
    assert.match(src, /وعلیکم السلام ورحمۃ اللہ وبرکاتہ/, path);
    assert.match(src, /Kaise hain aap\?/, path);
  }
  const ui = readFileSync("src/components/MessageList.tsx", "utf8");
  for (const label of ["Copy response", "Like response", "Dislike response", "Share response" ]) assert.ok(ui.includes(label), label);
  assert.match(ui, /omni-reaction-/); assert.equal(ui.includes("More actions"), false);
  const call = readFileSync("src/components/VoiceCallModal.tsx", "utf8");
  assert.match(call, /silenceTimerRef\.current = window\.setTimeout\(\(\) => \{ userStopRef\.current = true;/);
  assert.match(call, /!latest\.trim\(\)/);
  assert.equal(call.includes("VOICE_CALL_LANGUAGES"), false);
});

test("combined time date weather boxed tartib har zaban", () => { const qs = ["is waqt time aur weather kya hai, aaj tareekh din saal kya hai", "what is the time and weather today, what date day and year is it", "इस वक्त time और weather क्या है, आज तारीख दिन साल क्या है", "اس وقت وقت اور موسم کیا ہے، آج تاریخ دن سال کیا ہے"]; for (const q of qs) assert.equal(isCombinedTimeWeatherDateQuery(q), true, q); assert.equal(isCombinedTimeWeatherDateQuery("what time is it"), false); const boxed = getBoxedTimeWeatherDateReply(qs[0], ctx, "Karachi 23C"); assert.match(boxed, /Is waqt ka time/); assert.match(boxed, /8:31 PM/); assert.match(boxed, /Aaj ki tareekh/); assert.match(boxed, /December 31, 2026/); assert.match(boxed, /Aaj ka mausam/); assert.match(boxed, /Karachi 23C/); });

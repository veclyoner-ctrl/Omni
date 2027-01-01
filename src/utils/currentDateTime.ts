// Real current date/time for Omni's mind (system prompt), never shown as a UI chip.
// Shared identically by Cloudflare functions/api/chat.ts and Express server.ts.

export interface CurrentDateTimeContext {
  now: Date;
  timeZone: string;
  weekday: string;
  dateLabel: string;
  timeLabel: string;
}

const DEFAULT_TIME_ZONE = "Asia/Karachi";
const MAX_CLIENT_CLOCK_SKEW_MS = 5 * 60 * 1000;

function validTimeZone(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const tz = value.trim();
  if (!tz || tz.length > 64 || !/^[A-Za-z0-9_+-]+(?:\/[A-Za-z0-9_+-]+)*$/.test(tz)) return null;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz }).format(new Date());
    return tz;
  } catch {
    return null;
  }
}

function clientInstant(value: unknown, serverNow: Date): Date {
  const ms =
    typeof value === "number" && Number.isFinite(value)
      ? value
      : typeof value === "string" && value.trim()
        ? Date.parse(value)
        : NaN;
  // Trust the user's own clock only when it is close to real server time;
  // otherwise use the real server instant in the user's timezone (never fake).
  if (Number.isFinite(ms) && Math.abs(ms - serverNow.getTime()) <= MAX_CLIENT_CLOCK_SKEW_MS) {
    return new Date(ms);
  }
  return serverNow;
}

export function resolveCurrentDateTime(input: {
  clientTimeZone?: unknown;
  clientNow?: unknown;
  serverNow?: Date;
} = {}): CurrentDateTimeContext {
  const serverNow = input.serverNow instanceof Date && Number.isFinite(input.serverNow.getTime())
    ? input.serverNow
    : new Date();
  const rawTz = validTimeZone(input.clientTimeZone); const timeZone = !rawTz || rawTz === "UTC" || rawTz === "Etc/UTC" || rawTz === "Etc/GMT" ? DEFAULT_TIME_ZONE : rawTz; // UTC device aksar ghalat setting hai, Pakistan user ke liye Karachi default; asal timezone jawab mein likha aata hai
  const now = clientInstant(input.clientNow, serverNow);
  const weekday = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone }).format(now);
  const dateLabel = new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone,
  }).format(now);
  const timeLabel = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone,
  }).format(now);
  return { now, timeZone, weekday, dateLabel, timeLabel };
}

export function buildCurrentDateTimePromptContext(ctx: CurrentDateTimeContext): string {
  return [
    "REAL CURRENT DATE/TIME (already in your mind for this turn; do not show this note):",
    `User timezone: ${ctx.timeZone}. Today is ${ctx.weekday}, ${ctx.dateLabel}. Current time is ${ctx.timeLabel} (${ctx.timeZone}). ISO instant: ${ctx.now.toISOString()}.`,
    "For date, day, or time questions answer immediately from this real date/time in the user's language. NEVER say you have no live clock, no real-time access, or ask the user to check their phone/computer clock.",
    "For weather, use the live weather data fetched for this turn; if no city is known, ask one short question for the city. NEVER say weather access is unavailable.",
    "For other current facts, use live-checked data when provided; if not confirmed, say clearly that it is not confirmed instead of guessing. Date/time and live weather must always be real.",
  ].join("\n");
}

export function isCurrentDateTimeQuery(text: string): boolean {
  const trimmed = (text || "").trim();
  if (!trimmed || trimmed.split(/\s+/).length > 20) return false;
  if (/[\u0900-\u097F]/.test(trimmed)) { return /(समय|वक्त|तारीख|दिन)/.test(trimmed) && /(क्या|कितना|कितने|बताओ|बताइए|अभी|आज|कौन)/.test(trimmed); } if (/[\u0600-\u06FF]/.test(trimmed)) {
    return /(وقت|تاریخ|دن)/.test(trimmed) && /(کیا|کتنا|کتنے|بتاؤ|بتائیں|ابھی|آج|کونسا|کون سا)/.test(trimmed);
  }
  const n = trimmed.toLowerCase().replace(/[!.,?'"`~]+/g, "").replace(/\s+/g, " ");
  if (/\b(explain|code|translate|history|meaning|definition)\b/.test(n)) return false;
  return (
    /\b(abhi|abi|aj|aaj|today|now|current)\b.*\b(waqt|time|date|tareekh|tarikh|din|day)\b/.test(n) ||
    /\b(waqt|time|date|tareekh|tarikh|din)\b.*\b(kya|kia|konsa|kaunsa|batao|bata|hai|h|is)\b/.test(n) ||
    /\bwhat(?:s| is)? (?:the )?(?:time|date|day)\b/.test(n) ||
    /\bwhich day is (?:it )?today\b/.test(n) ||
    /\btime (?:now|please)\b/.test(n)
  );
}

const URDU_WEEKDAYS: Record<string, string> = {
  Monday: "پیر",
  Tuesday: "منگل",
  Wednesday: "بدھ",
  Thursday: "جمعرات",
  Friday: "جمعہ",
  Saturday: "ہفتہ",
  Sunday: "اتوار",
};
const URDU_MONTHS: Record<string, string> = {
  January: "جنوری", February: "فروری", March: "مارچ", April: "اپریل",
  May: "مئی", June: "جون", July: "جولائی", August: "اگست",
  September: "ستمبر", October: "اکتوبر", November: "نومبر", December: "دسمبر",
};

export function getCurrentDateTimeReply(text: string, ctx: CurrentDateTimeContext): string { const asksDate = /\b(date|tareekh|tarikh|din|day)\b/i.test(text) || /تاریخ|دن|दिनांक|तारीख|दिन/.test(text); const asksTime = /\b(waqt|time|samay|baje)\b/i.test(text) || /وقت|بجے|समय|बजे/.test(text); if (asksDate !== asksTime) { const urdu = /[\u0600-\u06FF]/.test(text); const roman = /\b(aaj|abhi|waqt|tareekh|tarikh|din|konsa|batao)\b/i.test(text); if (asksDate) { if (urdu) { const urduDate = ctx.dateLabel.replace(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/, (m) => URDU_MONTHS[m] || m); return `📅 ${URDU_WEEKDAYS[ctx.weekday] || ctx.weekday}، ${urduDate} ہے۔`; } return roman ? `Aaj ${ctx.weekday}, ${ctx.dateLabel} hai.` : `Today is ${ctx.weekday}, ${ctx.dateLabel}.`; } if (urdu) return `🕐 ابھی وقت ${ctx.timeLabel} ہے (${ctx.timeZone})۔`; return roman ? `Abhi waqt ${ctx.timeLabel} hai (${ctx.timeZone}).` : `The current time is ${ctx.timeLabel} (${ctx.timeZone}).`; }
  if (/[\u0600-\u06FF]/.test(text)) {
    const urduDate = ctx.dateLabel.replace(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/, (m) => URDU_MONTHS[m] || m);
    return `آج ${URDU_WEEKDAYS[ctx.weekday] || ctx.weekday}، ${urduDate} ہے۔\nابھی وقت ${ctx.timeLabel} ہے (${ctx.timeZone})۔`;
  }
  if (/[\u0900-\u097F]/.test(text)) { const hindiWeekdays: Record<string, string> = { Monday: "सोमवार", Tuesday: "मंगलवार", Wednesday: "बुधवार", Thursday: "गुरुवार", Friday: "शुक्रवार", Saturday: "शनिवार", Sunday: "रविवार" }; const hindiMonths: Record<string, string> = { January: "जनवरी", February: "फ़रवरी", March: "मार्च", April: "अप्रैल", May: "मई", June: "जून", July: "जुलाई", August: "अगस्त", September: "सितंबर", October: "अक्टूबर", November: "नवंबर", December: "दिसंबर" }; const hindiDate = ctx.dateLabel.replace(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/g, (m) => hindiMonths[m] || m); return `आज ${hindiWeekdays[ctx.weekday] || ctx.weekday}, ${hindiDate} है।
अभी समय ${ctx.timeLabel} है (${ctx.timeZone})।`; } if (/\b(aaj|abhi|waqt|tareekh|tarikh|din|konsa|batao)\b/i.test(text)) {
    return `Aaj ${ctx.weekday}, ${ctx.dateLabel} hai.\nAbhi waqt ${ctx.timeLabel} hai (${ctx.timeZone}).`;
  }
  return `Today is ${ctx.weekday}, ${ctx.dateLabel}.\nThe current time is ${ctx.timeLabel} (${ctx.timeZone}).`;
}


export function isCombinedTimeWeatherDateQuery(text: string): boolean {
  const t = (text || "").trim();
  if (!t || t.split(/\s+/).length > 40) return false;
  const asksTime = /\b(time|waqt|wakt)\b/i.test(t) || /(وقت|समय|वक्त)/.test(t);
  const asksWeather = /\b(weather|mausam|mosam|forecast|temperature)\b/i.test(t) || /(موسم|मौसम|वेदर)/.test(t);
  const asksDate = /\b(date|tareekh|tarikh|din|day|saal|sal|year|mahina|month)\b/i.test(t) || /(تاریخ|دن|سال|مہینہ|तारीख|दिन|साल|महीना|वर्ष)/.test(t);
  return asksTime && asksWeather && asksDate;
}

export function getBoxedTimeWeatherDateReply(text: string, ctx: CurrentDateTimeContext, weatherText: string): string {
  const parts = ctx.dateLabel.replace(/,/g, "").split(/\s+/); const month = parts[0] || ""; const dayNum = parts[1] || ""; const year = parts[2] || "";
  const weather = (weatherText || "").trim();
  if (/[\u0900-\u097F]/.test(text)) {
    const wd: Record<string,string> = { Monday:"सोमवार", Tuesday:"मंगलवार", Wednesday:"बुधवार", Thursday:"गुरुवार", Friday:"जुम्मा (शुक्रवार)", Saturday:"शनिवार", Sunday:"रविवार" };
    const mo: Record<string,string> = { January:"जनवरी", February:"फ़रवरी", March:"मार्च", April:"अप्रैल", May:"मई", June:"जून", July:"जुलाई", August:"अगस्त", September:"सितंबर", October:"अक्टूबर", November:"नवंबर", December:"दिसंबर" };
    return ["अस्सलामु अलैकुम! 🌙", "", `> **🕒 इस वक्त का समय**`, `> **${ctx.timeLabel}** (${ctx.timeZone})`, "", `> **📅 आज की तारीख**`, `> **${dayNum} ${mo[month] || month} ${year}**`, `> - दिन: ${wd[ctx.weekday] || ctx.weekday}`, `> - महीना: ${mo[month] || month}`, `> - साल: ${year}`, "", `> **🌦️ आज का मौसम**`, ...weather.split("\n").map((l) => `> ${l}`)].join("\n");
  }
  if (/[\u0600-\u06FF]/.test(text)) {
    const urduDate = ctx.dateLabel.replace(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/g, (m) => URDU_MONTHS[m] || m);
    return ["وعلیکم السلام! 🌙", "", `> **🕒 اس وقت کا وقت**`, `> **${ctx.timeLabel}** (${ctx.timeZone})`, "", `> **📅 آج کی تاریخ**`, `> **${urduDate}**`, `> - دن: ${URDU_WEEKDAYS[ctx.weekday] || ctx.weekday}`, `> - مہینہ: ${URDU_MONTHS[month] || month}`, `> - سال: ${year}`, "", `> **🌦️ آج کا موسم**`, ...weather.split("\n").map((l) => `> ${l}`)].join("\n");
  }
  if (/\b(waqt|mausam|mosam|tareekh|tarikh|aaj|abhi|konsa|kaunsa|batao)\b/i.test(text)) {
    return ["Walaikum Assalam! 🌙", "", `> **🕒 Is waqt ka time**`, `> **${ctx.timeLabel}** (${ctx.timeZone})`, "", `> **📅 Aaj ki tareekh**`, `> **${ctx.dateLabel}**`, `> - Din: ${ctx.weekday}`, `> - Mahina: ${month}`, `> - Saal: ${year}`, "", `> **🌦️ Aaj ka mausam**`, ...weather.split("\n").map((l) => `> ${l}`)].join("\n");
  }
  return ["Hello! 🌙", "", `> **🕒 Current time**`, `> **${ctx.timeLabel}** (${ctx.timeZone})`, "", `> **📅 Today's date**`, `> **${ctx.dateLabel}**`, `> - Day: ${ctx.weekday}`, `> - Month: ${month}`, `> - Year: ${year}`, "", `> **🌦️ Today's weather**`, ...weather.split("\n").map((l) => `> ${l}`)].join("\n");
}

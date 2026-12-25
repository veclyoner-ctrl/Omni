import type { ReminderItem, ReminderRecurrence } from "../types";

const REMINDERS_STORAGE_KEY = "omni_reminders_v1";

export function loadReminders(): ReminderItem[] {
  try {
    const raw = localStorage.getItem(REMINDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveReminders(items: ReminderItem[]): void {
  try {
    localStorage.setItem(REMINDERS_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore quota errors
  }
}

export function getUserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function formatReminderTime(item: ReminderItem): string {
  const dt = new Date(item.dueAt);
  try {
    const datePart = dt.toLocaleDateString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
    const timePart = dt.toLocaleTimeString(undefined, {
      hour: "2-digit",
      minute: "2-digit",
    });
    return `${datePart} at ${timePart}`;
  } catch {
    return dt.toLocaleString();
  }
}

export function isListRemindersRequest(input: string): boolean {
  const n = input.trim().toLowerCase();
  if (!n) return false;
  return (
    /\b(show|list|view|get|my)\s+(all\s+)?(reminders?|schedules?|alarms?)\b/.test(n) ||
    /\b(mere|meri|apne)\s+(reminders?|schedule|alarms?)\s*(dikhao|batao|list)\b/.test(n) ||
    /(میرے\s*ریمائنڈر|ریمائنڈر\s*دکھاؤ|شیڈول\s*دکھاؤ)/.test(input)
  );
}

export function isReminderRequest(input: string): boolean {
  const raw = input.trim();
  if (!raw || isListRemindersRequest(raw)) return false;
  const n = raw.toLowerCase();
  const explicitKeyword =
    /\b(remind\s+me|set\s+(a\s+)?reminder|create\s+(a\s+)?reminder|add\s+(a\s+)?reminder|schedule\s+(a\s+)?reminder|set\s+(an?\s+)?alarm|reminder\s+lagao|reminder\s+set\s+karo|reminder\s+laga\s*do|reminder\s+banao|yaad\s+dila(na|o|do|de|dein)|yad\s+dila(na|o|do|de|dein)|al[ae]rm\s+lagao|alarm\s+laga\s*do)\b/.test(
      n
    ) || /(یاد\s*(دلانا|دلا\s*دو|دلاؤ|دلا\s*دیں)|ریمائنڈر\s*(لگاؤ|لگا\s*دو|سیٹ)|الارم\s*(لگاؤ|لگا\s*دو))/.test(raw);
  if (explicitKeyword) return true;
  if (raw.endsWith("?")) return false;
  // Shorthand natural reminders: "in 15 minutes drink water", "every monday at 10:30am meeting"
  const leadingRelative =
    /^in\s+\d+\s*(sec|secs|second|seconds|min|mins|minute|minutes|hr|hrs|hour|hours)\b\s+\S+/.test(n) ||
    /^\d+\s*(min|mins|minute|minutes|ghanta|ghante|ghanty|hour|hours|hr|hrs)\s*(baad|bad)\b\s+\S+/.test(n);
  const leadingRecurring =
    /^(every|har)\s+(day|daily|morning|evening|night|sunday|sun|monday|mon|tuesday|tue|wednesday|wed|thursday|thu|friday|fri|saturday|sat|itwaar|itwar|peer|pir|mangal|budh|jumeraat|jumerat|jumma|jummah|juma|hafta)\b.*\b(\d{1,2}(:\d{2})?\s*(a\.?m\.?|p\.?m\.?|baje|bje|bajy|o'clock)|\d{1,2}:\d{2}|at\s+\d{1,2})\b/.test(
      n
    );
  return leadingRelative || leadingRecurring;
}

const WEEKDAY_MAP: Record<string, number> = {
  sunday: 0, sun: 0, itwaar: 0, itwar: 0, "اتوار": 0,
  monday: 1, mon: 1, peer: 1, pir: 1, "پیر": 1,
  tuesday: 2, tue: 2, mangal: 2, "منگل": 2,
  wednesday: 3, wed: 3, budh: 3, "بدھ": 3,
  thursday: 4, thu: 4, jumeraat: 4, jumerat: 4, "جمعرات": 4,
  friday: 5, fri: 5, jumma: 5, jummah: 5, juma: 5, "جمعہ": 5,
  saturday: 6, sat: 6, hafta: 6, "ہفتہ": 6,
};

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function cleanReminderTitle(raw: string): string {
  let t = raw.trim();
  // Remove leading/trailing boilerplate across EN / Roman Urdu / Urdu
  const strips = [
    /\b(please|kindly|plz|yaar|bhai|omni)\b/gi,
    /\b(remind\s+me(\s+to|\s+about|\s+for)?|set\s+(a\s+)?reminder(\s+to|\s+for)?|create\s+(a\s+)?reminder(\s+to|\s+for)?|add\s+(a\s+)?reminder(\s+to|\s+for)?|schedule\s+(a\s+)?reminder(\s+to|\s+for)?|set\s+(an?\s+)?alarm(\s+for|\s+to)?)\b/gi,
    /\b(roz|rozana|har\s+roz|daily|every\s+day|everyday|weekly|every\s+week|har\s+hafte|kal|tomorrow|aaj|today|parso|parson)\b/gi,
    /\b(every|on|har)\s+(sunday|sun|monday|mon|tuesday|tue|wednesday|wed|thursday|thu|friday|fri|saturday|sat|itwaar|itwar|peer|pir|mangal|budh|jumeraat|jumerat|jumma|jummah|juma|hafta)\b/gi,
    /\bin\s+\d+\s*(min|mins|minute|minutes|hour|hours|hr|hrs|sec|secs|second|seconds)\b/gi,
    /\b\d+\s*(min|mins|minute|minutes|ghanta|ghante|ghanty|hour|hours|hr|hrs)\s*(baad|bad)\b/gi,
    /\b(at\s+)?\d{1,2}(:\d{2})?\s*(a\.?m\.?|p\.?m\.?|baje|bje|bajy|o'clock)?\b/gi,
    /\b(subah|subha|morning|dopehar|dopahar|afternoon|shaam|sham|evening|raat|night|at|ka|ki|ke|ko|reminder|lagao|laga\s*do|lga\s*do|set\s*karo|set\s*kro|yaad\s*dila(na|o|do|de|dein)|yad\s*dila(na|o|do|de|dein)|for|to|of|mein|main|banao|baje|bje)\b/gi,
    /(روز|روزانہ|ہر\s*روز|کل|آج|صبح|دوپہر|شام|رات|بجے|کا|کی|کے|کو|یاد\s*(دلانا|دلا\s*دو|دلاؤ|دلا\s*دیں)|ریمائنڈر\s*(لگاؤ|لگا\s*دو|سیٹ))/g,
  ];
  for (const re of strips) {
    t = t.replace(re, " ");
  }
  t = t
    .replace(/^[\s,.:;\-]+|[\s,.:;\-]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!t) return "Reminder";
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function parseReminderRequest(
  input: string,
  now: Date = new Date()
): ReminderItem | null {
  const raw = input.trim();
  if (!isReminderRequest(raw)) return null;

  const lower = raw.toLowerCase();
  const timezone = getUserTimezone();
  let recurrence: ReminderRecurrence = "once";
  let weekday: number | undefined;

  // 1. Check relative time first: "in 15 minutes", "in 2 hours", "15 minute baad", "1 ghante baad"
  const relEn = lower.match(/\bin\s+(\d+)\s*(minute|minutes|min|mins|hour|hours|hr|hrs|second|seconds|sec|secs)\b/);
  const relRu = lower.match(/\b(\d+)\s*(minute|minutes|min|mins|ghanta|ghante|ghanty|hour|hours|hr|hrs)\s*(baad|bad)\b/);
  if (relEn || relRu) {
    const m = (relEn || relRu)!;
    const amount = Math.max(1, parseInt(m[1], 10));
    const unit = m[2];
    const deltaMs =
      unit.startsWith("sec")
        ? amount * 1000
        : unit.startsWith("h") || unit.startsWith("ghant")
        ? amount * 60 * 60 * 1000
        : amount * 60 * 1000;
    const due = new Date(now.getTime() + deltaMs);
    return {
      id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `rem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      title: cleanReminderTitle(raw),
      dueAt: due.getTime(),
      recurrence: "once",
      timeOfDay: `${pad2(due.getHours())}:${pad2(due.getMinutes())}`,
      timezone,
      enabled: true,
      createdAt: now.getTime(),
    };
  }

  // 2. Detect recurrence
  if (
    /\b(daily|every\s+day|everyday|roz|rozana|har\s+roz)\b/.test(lower) ||
    /(روز|روزانہ|ہر\s*روز)/.test(raw)
  ) {
    recurrence = "daily";
  } else if (
    /\b(weekly|every\s+week|har\s+hafte)\b/.test(lower) ||
    /(ہر\s*ہفتے|ہفتہ\s*وار)/.test(raw)
  ) {
    recurrence = "weekly";
  } else {
    for (const [label, dayNum] of Object.entries(WEEKDAY_MAP)) {
      const hasEvery =
        new RegExp(`\\b(every|har)\\s+${label}\\b`, "i").test(raw) ||
        raw.includes(`ہر ${label}`);
      if (hasEvery) {
        recurrence = "weekly";
        weekday = dayNum;
        break;
      }
      if (
        new RegExp(`\\b${label}\\b`, "i").test(raw) ||
        raw.includes(label)
      ) {
        weekday = dayNum;
        break;
      }
    }
  }

  // 3. Detect day-part hint (AM/PM disambiguation)
  const isMorning = /\b(subah|subha|morning|fajr)\b/.test(lower) || raw.includes("صبح");
  const isAfternoon = /\b(dopehar|dopahar|afternoon|zuhr|zohar)\b/.test(lower) || raw.includes("دوپہر");
  const isEvening = /\b(shaam|sham|evening|maghrib)\b/.test(lower) || raw.includes("شام");
  const isNight = /\b(raat|night|isha)\b/.test(lower) || raw.includes("رات");

  // 4. Parse clock time (24h, AM/PM, "7 baje", "9:30 pm", etc.)
  let hour: number | null = null;
  let minute = 0;

  const amPmMatch = lower.match(/\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)\b/);
  const colon24Match = lower.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  const bajeMatch = lower.match(/\b(\d{1,2})(?::(\d{2}))?\s*(?:baje|bje|bajy|o'clock)\b/);
  const urduBajeMatch = raw.match(/(\d{1,2})(?::(\d{2}))?\s*بجے/);
  const atHourMatch = lower.match(/\bat\s+(\d{1,2})(?::(\d{2}))?\b/);

  if (amPmMatch) {
    hour = parseInt(amPmMatch[1], 10);
    minute = amPmMatch[2] ? parseInt(amPmMatch[2], 10) : 0;
    const isPm = amPmMatch[3].startsWith("p");
    if (isPm && hour < 12) hour += 12;
    if (!isPm && hour === 12) hour = 0;
  } else if (colon24Match) {
    hour = parseInt(colon24Match[1], 10);
    minute = parseInt(colon24Match[2], 10);
    if ((isEvening || isNight || isAfternoon) && hour >= 1 && hour < 12) {
      hour += 12;
    }
  } else if (bajeMatch || urduBajeMatch || atHourMatch) {
    const m = (bajeMatch || urduBajeMatch || atHourMatch)!;
    hour = parseInt(m[1], 10);
    minute = m[2] ? parseInt(m[2], 10) : 0;
    if (isMorning) {
      if (hour === 12) hour = 0;
    } else if (isAfternoon) {
      if (hour >= 1 && hour <= 6) hour += 12;
    } else if (isEvening) {
      if (hour >= 1 && hour <= 11) hour += 12;
    } else if (isNight) {
      if (hour === 12) hour = 0;
      else if (hour >= 5 && hour <= 11) hour += 12;
    }
  } else if (isMorning) {
    hour = 8;
  } else if (isAfternoon) {
    hour = 14;
  } else if (isEvening) {
    hour = 18;
  } else if (isNight) {
    hour = 21;
  }

  if (hour === null || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null;
  }

  // 5. Compute next trigger timestamp in local time
  const target = new Date(now.getTime());
  target.setSeconds(0, 0);
  target.setHours(hour, minute, 0, 0);

  const isTomorrow = /\b(kal|tomorrow)\b/.test(lower) || raw.includes("کل");
  const isDayAfter = /\b(parso|parson)\b/.test(lower) || raw.includes("پرسوں");

  if (isDayAfter) {
    target.setDate(target.getDate() + 2);
  } else if (isTomorrow) {
    target.setDate(target.getDate() + 1);
  } else if (typeof weekday === "number") {
    let diff = (weekday - target.getDay() + 7) % 7;
    if (diff === 0 && target.getTime() <= now.getTime()) diff = 7;
    target.setDate(target.getDate() + diff);
  } else if (target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + (recurrence === "weekly" ? 7 : 1));
  }

  return {
    id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `rem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: cleanReminderTitle(raw),
    dueAt: target.getTime(),
    recurrence,
    timeOfDay: `${pad2(hour)}:${pad2(minute)}`,
    weekday: recurrence === "weekly" ? target.getDay() : weekday,
    timezone,
    enabled: true,
    createdAt: now.getTime(),
  };
}

export function advanceReminderDueAt(item: ReminderItem, now = Date.now()): ReminderItem {
  if (item.recurrence === "once") {
    return { ...item, enabled: false, lastTriggeredAt: now };
  }
  const [hh, mm] = item.timeOfDay.split(":").map((n) => parseInt(n, 10));
  const next = new Date(item.dueAt || now);
  if (Number.isFinite(hh) && Number.isFinite(mm)) {
    next.setHours(hh, mm, 0, 0);
  }
  const stepDays = item.recurrence === "weekly" ? 7 : 1;
  while (next.getTime() <= now) {
    next.setDate(next.getDate() + stepDays);
  }
  return { ...item, dueAt: next.getTime(), lastTriggeredAt: now };
}

export function buildReminderConfirmation(item: ReminderItem, originalPrompt: string): string {
  const formatted = formatReminderTime(item);
  const recLabel =
    item.recurrence === "daily"
      ? "Daily"
      : item.recurrence === "weekly"
      ? "Weekly"
      : "One-time";
  const noteEn = "Reminders alert inside Omni while the browser/app is open (or via browser notifications if allowed).";

  if (/[\u0600-\u06FF]/.test(originalPrompt)) {
    const recUr = item.recurrence === "daily" ? "روزانہ" : item.recurrence === "weekly" ? "ہفتہ وار" : "ایک بار";
    return `ریمائنڈر سیٹ کر دیا گیا ہے:\n\n- **عنوان:** ${item.title}\n- **وقت:** ${formatted} (${item.timeOfDay})\n- **تکرار:** ${recUr}\n- **ٹائم زون:** ${item.timezone}\n\nنوٹ: ریمائنڈر اس وقت الرٹ دے گا جب براؤزر/ایپ کھلی ہو یا نوٹیفکیشن کی اجازت دی گئی ہو۔`;
  }
  if (/\b(yaad|yad|dilana|lagao|baje|kal|roz|subah|raat|shaam|karo)\b/i.test(originalPrompt)) {
    const recRu = item.recurrence === "daily" ? "Rozana (Daily)" : item.recurrence === "weekly" ? "Hafta war (Weekly)" : "Aik baar (One-time)";
    return `Reminder set ho gaya hai:\n\n- **Title:** ${item.title}\n- **Date & Time:** ${formatted} (${item.timeOfDay})\n- **Repeat:** ${recRu}\n- **Timezone:** ${item.timezone}\n\nNote: Yeh reminder us waqt alert de ga jab browser/app open ho (ya notifications allow hon).`;
  }
  return `Reminder set:\n\n- **Title:** ${item.title}\n- **Date & Time:** ${formatted} (${item.timeOfDay})\n- **Repeat:** ${recLabel}\n- **Timezone:** ${item.timezone}\n\nNote: ${noteEn}`;
}

// Pleasant WebAudio chime (respects browser autoplay policy)
let sharedAudioCtx: AudioContext | null = null;

export function unlockReminderAudio(): boolean {
  try {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return false;
    if (!sharedAudioCtx) sharedAudioCtx = new Ctor();
    if (sharedAudioCtx.state === "suspended") {
      void sharedAudioCtx.resume();
    }
    return sharedAudioCtx.state === "running";
  } catch {
    return false;
  }
}

export async function playReminderTone(): Promise<boolean> {
  try {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return false;
    if (!sharedAudioCtx) sharedAudioCtx = new Ctor();
    if (sharedAudioCtx.state === "suspended") {
      await sharedAudioCtx.resume();
    }
    if (sharedAudioCtx.state !== "running") return false;

    const now = sharedAudioCtx.currentTime;
    const notes = [523.25, 659.25, 783.99]; // C5 - E5 - G5 pleasant chime
    notes.forEach((freq, idx) => {
      const osc = sharedAudioCtx!.createOscillator();
      const gain = sharedAudioCtx!.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.45);
      osc.connect(gain);
      gain.connect(sharedAudioCtx!.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.48);
    });
    return true;
  } catch {
    return false;
  }
}

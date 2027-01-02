import {
  OMNI_EPISTEMIC_POLICY,
  OMNI_EPISTEMIC_POLICY_COMPACT,
  buildLiveSearchStatusNote,
  ensureEpistemicPolicyIncluded,
} from "./epistemicPolicy.ts";

/**
 * Shared System Prompt, Language Detection, Sanitization, and Intent Helpers for Omni.
 * ONE single source of truth used identically by Cloudflare Pages Functions (`functions/api/chat.ts`)
 * and Express (`server.ts`), with zero divergent prompt copies.
 * Pure TypeScript (no DOM, Node, or third-party dependencies).
 */

export type BrainIntent =
  | "email_external"
  | "calendar_external"
  | "cloud_storage_external"
  | "browser_automation_external"
  | "database_external"
  | "data_analysis"
  | "file_analysis"
  | "code"
  | "workflow"
  | "memory"
  | "web_search"
  | "places"
  | "chat";

export interface SystemInstructionOptions {
  languagePreference?: string;
  childMode?: boolean;
  responseLength?: string;
  isPlaceQuery?: boolean;
  memoryContext?: string;
  intent?: BrainIntent;
  toolContext?: string;
  pluginContext?: string;
  liveSearchEnabled?: boolean;
  isVoiceNote?: boolean; currentDateTimeContext?: string;
}

export function normalizeSimpleText(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[!.,?'"`~]+/g, "")
    .replace(/\s+/g, " ");
}

export function stripContinuationOverlap(alreadyEmitted: string, continuation: string): string {
  if (!continuation) return "";
  if (!alreadyEmitted) return continuation;
  if (continuation.startsWith(alreadyEmitted)) {
    return continuation.slice(alreadyEmitted.length);
  }
  const tailWindow = alreadyEmitted.slice(-260);
  const maxOverlap = Math.min(tailWindow.length, continuation.length);
  for (let len = maxOverlap; len >= 6; len--) {
    const suffix = tailWindow.slice(-len);
    if (continuation.startsWith(suffix)) {
      return continuation.slice(len);
    }
  }
  const trimmedCont = continuation.replace(/^\s+/, "");
  const leadingWsLen = continuation.length - trimmedCont.length;
  if (leadingWsLen > 0) {
    const maxTrimOverlap = Math.min(tailWindow.length, trimmedCont.length);
    for (let len = maxTrimOverlap; len >= 8; len--) {
      const suffix = tailWindow.slice(-len);
      if (trimmedCont.startsWith(suffix)) {
        return trimmedCont.slice(len);
      }
    }
  }
  return continuation;
}

export function isTranslationRequest(input?: string): boolean {
  const text = (input || "").trim();
  if (!text) return false;
  return (
    /\b(translate|translation|tarjuma|tarjama|convert\s+to\s+(urdu|roman\s*urdu|english|hindi|arabic|punjabi|sindhi|pashto|bengali|spanish|french|german|chinese|japanese|korean|russian|turkish|persian)|in\s+(urdu\s*script|roman\s*urdu|hindi|arabic|punjabi|sindhi|pashto|bengali|spanish|french|german|chinese|japanese|korean|russian|turkish|persian))\b/i.test(
      text
    ) || /(ترجمہ|اردو میں لکھو|رومن اردو میں لکھو|انگریزی میں لکھو|عربی میں لکھو)/.test(text)
  );
}

const ROMAN_URDU_STRONG_RE =
  /\b(hai|hain|hoon|hun|hy|tha|thi|mera|meri|mere|tera|teri|tere|tum|tumhe|tumhein|tumhen|tumhara|tumko|tujhe|aap|aapka|aapko|apko|apka|kya|kiya|kyun|kyu|kaise|kaisa|kaisi|batao|btao|bta|batayein|bataein|karo|kro|krna|karna|krni|karni|krny|karny|kru|krun|kroon|karoon|karun|karega|krega|karein|kren|krte|karte|nhi|nahi|nahin|nahee|mujhe|mujh|mujhay|mje|mjhe|mjhy|mene|mainey|maine|hum|humein|hamain|mein|lekin|magar|bohat|bahut|boht|bht|acha|accha|achha|theek|thik|bhai|yaar|dost|pagal|bewaqoof|bakwas|gussa|naraz|shukriya|meharbani|salam|assalam|pani|paani|kitna|kitni|kitne|kaun|kon|konsa|konsi|konsay|kaunsa|kaunsi|kahaan|kahan|kidhar|kab|kuch|kch|zyada|ziyada|hota|hoti|hote|gaya|gayi|gaye|raha|rahi|rahe|sakta|sakti|sakte|skta|skti|skte|chahiye|chaheye|chahye|zaroor|zaroori|roz|kal|subah|shaam|raat|yaad|dilana|baje|banao|bnao|bnaya|banaya|tarjuma|tarjama|bazar|bazaar|shehar|mashoor|sahi|ghalat|galat|waghaira|wagera|pehle|phle|baad|abhi|jab|tab|agr|agar|phir|phr|sirf|srf|isliye|kyunke|kyunki|qk|waqt|wakt|paisa|paise|kaam|samajh|smjh|madad|puchna|poochna|pucho|suno|dekho|likho|parho|bhejo|lagao|lgao|hatao|htao|badlo|waqe|waqai|bilkul|asaan|asan|mushkil|matlab|mtlb|jaldi|jldi|aao|jao|dedo)\b/gi;

const ROMAN_URDU_SOFT_RE = /\b(mujha|mujhe|apni|apna|liya|liye|bna|bana|lakin|lekin|khubsurati|khubsurat|honi|chahiya|chahiye|pr|sy|h|me|ap|main|ko|ka|ki|ke|ne|se|bhi|hi|toh|the|iss|is|ker|kar|kardo|hatao|badlo|laga|lagao|do|banao|bnao|tasveer)\b/gi;

export function detectLanguage(input?: string): "urdu" | "roman-urdu" | "english" | "other" {
  const text = (input || "").trim();
  if (!text) return "english";
  if (/[\u0900-\u097F\u0980-\u09FF\u0A00-\u0A7F\u3040-\u30FF\uAC00-\uD7AF\u4E00-\u9FFF\u0400-\u04FF]/.test(text)) {
    return "other";
  }
  if (/[\u0600-\u06FF]/.test(text)) {
    if (/[ٹڈڑںےۓہھ]/.test(text)) return "urdu";
    if (/[پچژگ]/.test(text) && !/[ٹڈڑںے]/.test(text)) return "other";
    return "other";
  }
  const strongMatches = text.match(ROMAN_URDU_STRONG_RE) || [];
  const softMatches = text.match(ROMAN_URDU_SOFT_RE) || [];
  if (strongMatches.length >= 2) return "roman-urdu";
  if (strongMatches.length === 1 && (softMatches.length >= 1 || text.split(/\s+/).length <= 8)) {
    return "roman-urdu";
  }
  if (strongMatches.length === 0 && softMatches.length >= 3) {
    const hasEnglishGrammar =
      /\b(the|is|are|was|were|what|who|where|when|why|how|please|could|would|should|with|from|this|that)\b/i.test(
        text
      );
    if (!hasEnglishGrammar) return "roman-urdu";
  }
  const hasEnglish =
    /\b(the|is|are|was|were|what|who|where|when|why|how|tell|give|make|write|explain|you|your|me|my|i|please|can|could|would|should|this|that|about|from|with|for|in|of|and|to|translate)\b/i.test(
      text
    );
  if (hasEnglish) return "english";
  return "other";
}

export function detectExplicitLanguageRequest(   input?: string, ): string | null {   const text = (input || "").trim().toLowerCase(); if (/\broman\s*urdu\b/.test(text) && !/roman\s*urdu\s*(nahi|nahin|na|mat|not)\b/.test(text)) return "roman-urdu";   if (!text) return null;   const generic = text.match(/(hindi|arabic|arabi|chinese|chini|japanese|punjabi|panjabi|saraiki) (mein|main|ma|me|men) (likho|baat|jawab|bolo|karo)/); if (generic) return generic[1] === "arabi" ? "arabic" : generic[1] === "chini" ? "chinese" : generic[1] === "panjabi" ? "punjabi" : generic[1]; const withoutRoman = text.replace(/roman\s*urdu/g, " ");   const negRoman =     /\broman\s*urdu\s*(nahi|nahin|na|mat|band|stop|not)\b/.test(text) ||     /\b(not|no|nahi|nahin)\s+roman\s*urdu\b/.test(text) ||     /رومن\s*اردو\s*(نہیں|نہ|مت)/.test(text);   const negUrduScript =     /\burdu\s*script\s*(nahi|nahin|na|mat|not)\b/.test(text) ||     /اردو\s*اسکرپٹ\s*(نہیں|نہ|مت)/.test(text);   if (!negRoman && /roman urdu (mein|main|ma|me|men) ([a-z]+ )?(likho|likhen|jawab|batao|bhejo|samjhao|do|dein|karo)/.test(text)) return "roman-urdu"; if (/urdu (mein|main|ma|me|men) ([a-z]+ )?(likho|likhen|jawab|batao|bhejo|samjhao|do|dein|karo)/.test(withoutRoman)) return "urdu"; if (/english (mein|main|ma|me|men) ([a-z]+ )?(likho|likhen|jawab|batao|bhejo|samjhao|do|dein|karo)/.test(text)) return "english"; const verb =     "(likho|likhen|likhna|likh\s*do|jawab|batao|batain|bhejo|samjhao|samjhayen|do|dein|karo|chahiye|write|reply|answer|respond|translate)";   const wantsRoman =     new RegExp(`\broman\s*urdu\s*(mein|main|ma|me|men)?\s*(\w+\s+){0,3}?${verb}\b`).test(text) ||     /\b(in|into|to)\s+roman\s*urdu\b/.test(text) ||     /رومن\s*اردو\s*میں/.test(text);   const wantsUrdu =     new RegExp(`\burdu\s*(script\s*)?(mein|main|ma|me|men)\s*(\w+\s+){0,3}?${verb}\b`).test(withoutRoman) ||     /\b(likho|write|reply|answer|respond)\b[^.]{0,40}\burdu\b/.test(withoutRoman) ||     /\b(in|into|to)\s+urdu(\s*script)?\b/.test(withoutRoman) ||     /\burdu\s*script\b/.test(withoutRoman) ||     /اردو\s*(میں|اسکرپٹ)/.test(text) ||     (negRoman && /\burdu\b/.test(withoutRoman));   const wantsEnglish =     new RegExp(`\benglish\s*(mein|main|ma|me|men)\s*(\w+\s+){0,3}?${verb}\b`).test(text) ||     /\b(in|into|to)\s+english\b/.test(text) ||     /انگریزی\s*میں/.test(text);   if (negRoman && wantsUrdu) return "urdu";   if (wantsRoman && !negRoman) return "roman-urdu";   if (wantsUrdu && !negUrduScript) return "urdu";   if (wantsEnglish) return "english";   if (negRoman) return "urdu";   return null; }  export function detectLanguageDirective(latestPrompt?: string, languagePreference?: string): string {
  const text = (latestPrompt || "").trim();
  const pref = ({ English: "en", "Urdu (اردو)": "ur", "Roman Urdu": "roman-urdu", "Hindi (हिन्दी)": "hi", "Auto-detect": "auto" } as Record<string, string>)[(languagePreference || "").trim()] || (languagePreference || "").trim(); const explicit = detectExplicitLanguageRequest(text); if (explicit && explicit !== "urdu" && explicit !== "roman-urdu" && explicit !== "english") return "MANDATORY OUTPUT LANGUAGE FOR THIS TURN: The user explicitly asked for " + explicit + ". Write the ENTIRE reply in " + explicit + " ONLY, in its natural script. Never claim a system restriction."; if (explicit === "urdu") return "MANDATORY OUTPUT LANGUAGE FOR THIS TURN: The user explicitly asked for Urdu script (اردو), NOT Roman Urdu. Write the ENTIRE reply in Arabic-Persian Nastaliq Urdu script ONLY (اردو), including headings. If the user is correcting your previous reply, rewrite that previous content in Urdu script. You CAN write Urdu script; there is NO system restriction limiting you to Roman Urdu. NEVER claim a system restriction/pabandi, never apologize for being unable to write Urdu script, and do not add any Roman Urdu sentence."; if (explicit === "roman-urdu") return "MANDATORY OUTPUT LANGUAGE FOR THIS TURN: The user explicitly asked for Roman Urdu. Write the ENTIRE reply strictly in Roman Urdu (Latin alphabet) ONLY. If correcting a previous reply, rewrite it in Roman Urdu. Never claim a system restriction."; if (explicit === "english") return "MANDATORY OUTPUT LANGUAGE FOR THIS TURN: The user explicitly asked for English. Write the ENTIRE reply in English ONLY. If correcting a previous reply, rewrite it in English. Never claim a system restriction.";
  if (isTranslationRequest(text)) {
    const wantsUrduScript =
      /\b(urdu\s*script|to\s+urdu|in\s+urdu|into\s+urdu|urdu\s+mein|urdu\s+main|urdu\s+me)\b/i.test(text) &&
      !/\broman\s*urdu\s*(script|mein|main|me)?\s*(translate|mein\s+translate|main\s+translate|karo|likho)/i.test(text) &&
      !/\b(to|in|into)\s+roman\s*urdu\b/i.test(text);
    const urduScriptHint =
      wantsUrduScript || /اردو\s*(میں|اسکرپٹ)/.test(text)
        ? " CRITICAL: 'Urdu script' means Arabic-Persian Nastaliq Urdu script (ا ب پ ت ج ہ ے), NEVER Hindi Devanagari script (देवनागरी). Output the Urdu translation in pure Nastaliq Urdu script ONLY."
        : "";
    return `MANDATORY TRANSLATION TASK: Translate accurately into the EXACT target language and script requested by the user (including Roman Urdu <-> Urdu script <-> English or any other language), preserving exact meaning, names, numbers, and punctuation. Do NOT mix languages or add unnecessary commentary.${urduScriptHint}`;
  }
  const detectedLang = detectLanguage(text); const prefFamily = pref === "ur" || pref === "roman-urdu" ? "urdu-family" : pref; const detectedFamily = detectedLang === "urdu" || detectedLang === "roman-urdu" ? "urdu-family" : detectedLang === "english" ? "en" : detectedLang; if (pref && pref.toLowerCase() !== "auto" && detectedFamily === prefFamily) {
    return `MANDATORY OUTPUT LANGUAGE FOR THIS TURN: Respond strictly in ${pref === "ur" ? "Urdu script (Nastaliq, Arabic-Persian script)" : pref} ONLY, even if the user wrote in another language or script, unless the user explicitly asks for a different language or translation in this message.`;
  }
  if (!text) return "";
  const lang = detectLanguage(text);
  if (lang === "urdu") {
    return "MANDATORY OUTPUT LANGUAGE FOR THIS TURN: The user wrote in Urdu script. Reply strictly in Arabic-Persian Urdu script ONLY (NEVER Devanagari/Hindi, NEVER Roman Urdu, and do NOT mix English headings or sentences).";
  }
  if (lang === "roman-urdu") {
    return "MANDATORY OUTPUT LANGUAGE FOR THIS TURN: Write the ENTIRE reply strictly in Roman Urdu (Latin/English alphabet) ONLY — including ALL section headings, numbered titles, bullet labels, explanations, and time expressions (e.g., 'Behtareen Waqt', 'Shaam 6 se 9 baje'). NEVER use English headings or English sentences, NEVER add English translations in brackets, NEVER write even a single Arabic/Urdu-script word (like تعمیر or کوئی), and NEVER add any closing helper line. Only essential proper nouns/app names (e.g., YouTube, YouTube Studio, Analytics, Shorts, Google Maps) may stay as names.";
  }
  if (lang === "english") {
    return "MANDATORY OUTPUT LANGUAGE FOR THIS TURN: English ONLY. Every sentence — including any gentle, kind de-escalation words — MUST be in English ONLY. Do NOT write any Roman Urdu or Urdu words.";
  }
  return "MANDATORY OUTPUT LANGUAGE FOR THIS TURN: Reply strictly in the EXACT same language and script as the user's latest message (Arabic, Hindi, Roman Hindi, Punjabi, Sindhi, Pashto, Bengali, Persian, Turkish, Spanish, French, German, Chinese, Japanese, Korean, Russian, etc.). Never force English and do not mix languages.";
}

export function needsLiveSearch(text: string): boolean {
  const n = normalizeSimpleText(text);
  const searchKeywords = [
    "latest","kya hai","what is","who is","kaun hai","kahan hai","google","search karo","maloomat","information","batao","tell me","kab hai","when is","kyun","why",
    "news",
     "price of",
    "gold rate",
    "dollar rate",
    "usd to pkr",
     "cricket score",
    "live score",
    "match result",
    "election",
    "who won",
    "current president",
    "current prime minister",
    "release date",
    "stock price",
    "crypto price",
    "bitcoin price",
     "taaza",
    "taza",
  ];
  return searchKeywords.some((k) => n.includes(k));
}

export function needsPlaceOrLocalGrounding(text: string): boolean {
  const trimmed = text.trim();
  const n = normalizeSimpleText(trimmed);
  if (
    /[\u0600-\u06FF]/.test(trimmed) &&
    /(مارکیٹ|بازار|سڑک|روڈ|ہوٹل|ریسٹورنٹ|اکیڈمی|اسکول|کالج|یونیورسٹی|دکان|شاپ|علاقہ|محلہ|مقامات|مشہور|صادق آباد|رحیم یار خان|لاہور|کراچی|فیصل آباد|سیالکوٹ|گوجرانوالہ|اسلام آباد|ملتان|پشاور|کوئٹہ)/.test(
      trimmed
    )
  ) {
    return true;
  }
  const placeRegex =
    /\b(market|markets|bazaar|bazar|mobile\s*market|road|street|gali|chowk|hotel|hotels|restaurant|restaurants|cafe|academy|academies|school|schools|college|colleges|university|hospital|clinic|mall|shop|shops|store|owner|famous\s+places|tourist\s+places|near\s+me|nearby|directions|address|location|where\s+is|kahan\s+hai|kahaan\s+hai|how\s+many\s+(academies|schools|colleges|hotels|restaurants|shops|markets)|kitni\s+(academies|schools|colleges|hotels|restaurants|shops|markets|dukan|dukanen|dukanein)|kitne\s+(academies|schools|colleges|hotels|restaurants|shops|markets|school|hotel|restaurant|bazar|bazaar)|sadiqabad|rahim\s*yar\s*khan|ryk|lahore|karachi|faisalabad|sialkot|gujranwala|islamabad|rawalpindi|multan|peshawar|quetta|hyderabad|bahawalpur|sukkur|abbottabad)\b/i;
  return placeRegex.test(n);
}

export function isChildModeActive(text: string, flag?: boolean): boolean {
  const n = normalizeSimpleText(text);
  if (
    /\b(stop\s+(child|kid|kids)\s*mode|exit\s+(child|kid|kids)\s*mode|normal\s*mode|adult\s*mode|bachon\s*wala\s*mode\s*band|bchon\s*wala\s*mode\s*band)\b/i.test(
      n
    )
  ) {
    return false;
  }
  if (flag) return true;
  return (
    /\b(child\s*mode|kid\s*mode|kids\s*mode|talk\s+like\s+a\s+child|talk\s+to\s+me\s+like\s+a\s+child|explain\s+(like|for|to)\s+(i\s*am\s+5|a\s+child|a\s+kid|kids)|for\s+(a\s+)?(child|kid|kids)|bachon\s+ki\s+tarah|bachon\s+ke\s+liye|bache\s+ki\s+tarah|chote\s+bache)\b/i.test(
      n
    ) || /(بچوں کی طرح|بچوں کے لیے|چھوٹے بچے|چائلڈ موڈ)/.test(text)
  );
}

export function isStudyTopicPrompt(prompt?: string): boolean {
  const text = (prompt || "").trim();
  if (!text) return false;
  return (
    /\b(biology|chemistry|physics|math|mathematics|calculus|algebra|geometry|science|islamiyat|islamiat|computer\s+science|geography|economics|chapter|syllabus|exam|notes|mcq|mcqs|quiz|definition|definitions|class\s*\d+|grade\s*\d+|matric|fsc|o-?level|a-?level|photosynthesis|respiration|reproduction|digestion|mitosis|meiosis|cell\s+division|water\s+cycle|atom|molecule|newton|thermodynamics|genetics|ecology|evolution|taxonomy|essay\s+writing|tenses|grammar)\b/i.test(
      text
    ) ||
    /(حیاتیات|کیمیا|طبیعیات|ریاضی|سائنس|اسلامیات|مطالعہ|باب|نوٹس|امتحان|تعریف|سمجھاؤ|سمجھائیں|پڑھاؤ)/.test(
      text
    )
  );
}

export function isWritingPrompt(prompt?: string): boolean {
  const clean = (prompt || "").trim();
  if (!clean) return false;
  const hasExplicitLiveLookup = /\b(latest|today|2025|2026|2027|weather|price|news|maps|kahan\s+hai|near\s+me)\b/i.test(
    clean
  );
  if (hasExplicitLiveLookup) return false;
  return (
    /\b(write\s+(?:a|an|me|the)?\s*(?:story|essay|poem|poetry|letter|email|application|script|code|song|naat|post|caption|article|blog|speech|cv|resume)|draft\s+(?:a|an|me|the)?|compose\s+(?:a|an|me)?|summarize|paraphrase|rewrite|proofread|translate|translation|tarjuma|tarjama)\b/i.test(
      clean
    ) ||
    /\b(code\s+for|write\s+(?:python|javascript|typescript|html|css|sql|react|c\+\+|java)|build\s+(?:a|an)\s+(?:app|page|component|script|website)|create\s+(?:a|an)\s+(?:script|component|function|query)|roman\s+urdu\s+mein\s+likho|urdu\s+mein\s+likho)\b/i.test(
      clean
    )
  );
}

export function detectBrainIntent(prompt: string, hasAttachment = false): BrainIntent {
  const raw = (prompt || "").trim();
  const n = normalizeSimpleText(raw);

  const isEmailExternal =
    /\b(send|check|read|open|delete|archive|forward|fetch)\s+(an?\s+|this\s+|the\s+|my\s+)?(email|emails|mail|gmail|inbox|unread\s+messages?)\b/i.test(n) ||
    /\b(email|mail)\s+(bhej\s*do|bhejo|send\s+karo|check\s+karo|parho)\b/i.test(n) ||
    /(ای\s*میل\s*(بھیجو|بھیج\s*دو|چیک\s*کرو|پڑھو)|ان\s*باکس\s*چیک)/.test(raw);
  if (isEmailExternal && !/\b(draft|write|compose|template|example|likh\s*do|likho)\b/i.test(n)) {
    return "email_external";
  }

  const isCalendarExternal =
    /\b(check|read|list|show|create|add|schedule|book|delete|cancel)\s+(my\s+|a\s+|an\s+)?(google\s+calendar|calendar\s+event|calendar\s+events|live\s+calendar|my\s+calendar|gcal)\b/i.test(n) ||
    /\b(what('s|\s+is)\s+on\s+my\s+calendar|calendar\s+check\s+karo|calendar\s+mein\s+add)\b/i.test(n) ||
    /(کیلنڈر\s*(چیک\s*کرو|دیکھو|میں\s*شامل))/.test(raw);
  if (isCalendarExternal) return "calendar_external";

  const isCloudExternal =
    /\b(read|list|open|search|find|fetch|upload|download|delete|sync)\s+((my|the|all)\s+)?((files?|docs?|folders?)\s+)?((from|in|on|of)\s+)?(my\s+|a\s+|the\s+)?(google\s+drive|gdrive|dropbox|onedrive|cloud\s+storage|drive\s+files?)\b/i.test(n) ||
    /\b(google\s+drive|dropbox|onedrive)\s+(se|mein|par|check|files?)\b/i.test(n) ||
    /(گوگل\s*ڈرائیو|ڈراپ\s*باکس)/.test(raw);
  if (isCloudExternal) return "cloud_storage_external";

  const isBrowserAutoExternal =
    /\b(click|log\s*in\s+to|login\s+to|sign\s+in\s+to|fill\s+(out|the\s+form)|submit\s+(the\s+)?form|scrape|automate|control|navigate\s+to|buy\s+from|order\s+from|open\s+my\s+browser)\b/i.test(n) &&
    /\b(website|site|browser|page|form|url|amazon|daraz|chrome|tab|http|https|\.com|\.org|\.pk)\b/i.test(n);
  if (isBrowserAutoExternal) return "browser_automation_external";

  const isDbExternal =
    /\b(connect\s+to|query|run\s+(a\s+|this\s+)?query\s+on|read\s+from|fetch\s+from|delete\s+from|update\s+my|drop\s+table\s+(in|on))\s+(my\s+|the\s+|a\s+)?(database|db|postgres|postgresql|mysql|mariadb|mongodb|sqlite|sql\s+server|supabase)\b/i.test(n) ||
    /\b(live\s+database|production\s+db|database\s+se\s+data\s+nikalo)\b/i.test(n);
  if (isDbExternal && !/\b(write\s+(a\s+)?sql|create\s+(a\s+)?query|sql\s+example|schema\s+design|help\s+me\s+write)\b/i.test(n)) {
    return "database_external";
  }

  if (/\b(workflow|pipeline|sop|multi[- ]step|automation\s+plan)\b/i.test(n)) return "workflow";
  if (/\b(csv|xlsx|excel|spreadsheet|chart|graph|histogram|summary\s+stats|pivot|median|average)\b/i.test(n)) return "data_analysis";
  if (hasAttachment) return "file_analysis";
  if (/\b(code|debug|refactor|typescript|javascript|python|react|sql|html|css|bug|error|stack\s*trace|function|algorithm)\b/i.test(n)) return "code";
  if (/\b(remember|forget|memory|yaad\s+rakh|bhool\s*jao)\b/i.test(n)) return "memory";
  if (needsPlaceOrLocalGrounding(raw)) return "places";
  if (needsLiveSearch(raw)) return "web_search";
  return "chat";
}

export function getUnconnectedServiceReply(
  intent: BrainIntent,
  latestPrompt: string
): string | null {
  const lang = detectLanguage(latestPrompt);
  const serviceInfo: Record<string, { name: string; en: string; ru: string; ur: string }> = {
    email_external: {
      name: "Email",
      en: "I cannot send emails or read your inbox yet because no email account is connected.\n\n**How to connect:** Connect Gmail OAuth (`gmail.send` / `gmail.readonly`) or configure a server-side email API key (e.g. Resend/SMTP env vars) under Settings → Tools.\n\n**What I can do right now:** Draft the complete email copy (subject, body, follow-ups) for you to review and send yourself.",
      ru: "Main abhi email bhej nahi sakta aur na hi aap ka inbox parh sakta hoon kyunke koi email account connected nahi hai.\n\n**Connect karne ka tariqa:** Settings → Tools mein Gmail OAuth (`gmail.send` / `gmail.readonly`) ya server-side email API (jaise Resend/SMTP env vars) connect karein.\n\n**Abhi main kya kar sakta hoon:** Main poora email (subject, body, reply) draft kar sakta hoon taake aap khud check kar ke bhej sakein.",
      ur: "میں ابھی ای میل نہیں بھیج سکتا اور نہ ہی آپ کا ان باکس پڑھ سکتا ہوں کیونکہ کوئی ای میل اکاؤنٹ منسلک (connect) نہیں ہے۔\n\n**کنیکٹ کرنے کا طریقہ:** Settings → Tools میں جا کر Gmail OAuth (`gmail.send` / `gmail.readonly`) یا سرور سائیڈ ای میل API (مثلاً Resend/SMTP env vars) کنیکٹ کریں۔\n\n**ابھی میں کیا کر سکتا ہوں:** میں آپ کے لیے مکمل ای میل ڈرافٹ لکھ سکتا ہوں تاکہ آپ خود جائزہ لے کر بھیج سکیں۔",
    },
    calendar_external: {
      name: "Calendar",
      en: "I cannot read or modify your live Google Calendar because no calendar account is connected.\n\n**How to connect:** Connect Google Calendar OAuth (`calendar.events`) under Settings → Tools.\n\n**What I can do right now:** Set a local reminder inside Omni (say \"remind me tomorrow at 9am ...\" or use Settings → Reminders) or generate an `.ics` calendar draft you can import.",
      ru: "Main abhi aap ka live Google Calendar read ya update nahi kar sakta kyunke calendar account connected nahi hai.\n\n**Connect karne ka tariqa:** Settings → Tools mein Google Calendar OAuth (`calendar.events`) connect karein.\n\n**Abhi main kya kar sakta hoon:** Main Omni mein local reminder laga sakta hoon (Settings → Reminders) ya `.ics` event draft bana sakta hoon.",
      ur: "میں ابھی آپ کا لائیو Google Calendar نہیں پڑھ یا تبدیل کر سکتا کیونکہ کیلنڈر اکاؤنٹ منسلک نہیں ہے۔\n\n**کنیکٹ کرنے کا طریقہ:** Settings → Tools میں Google Calendar OAuth (`calendar.events`) کنیکٹ کریں۔\n\n**ابھی میں کیا کر سکتا ہوں:** میں اومنی میں لوکل ریمائنڈر سیٹ کر سکتا ہوں یا `.ics` ایونٹ ڈرافٹ بنا سکتا ہوں۔",
    },
    cloud_storage_external: {
      name: "Cloud Storage",
      en: "I cannot browse, read, or upload to your Google Drive / Dropbox / OneDrive because no cloud storage account is connected.\n\n**How to connect:** Connect Google Drive or Dropbox OAuth under Settings → Tools.\n\n**What I can do right now:** Upload any file directly from your device using **+ → Files** in chat (supports PDF, DOCX, XLSX, CSV, TXT, code, images, and short videos).",
      ru: "Main abhi aap ke Google Drive / Dropbox / OneDrive files access nahi kar sakta kyunke koi cloud storage account connected nahi hai.\n\n**Connect karne ka tariqa:** Settings → Tools mein Google Drive ya Dropbox OAuth connect karein.\n\n**Abhi main kya kar sakta hoon:** Chat mein **+ → Files** se apni device ki file seedhi upload karein (PDF, DOCX, XLSX, CSV, TXT, code, images, aur short videos support hain).",
      ur: "میں ابھی آپ کی Google Drive / Dropbox / OneDrive فائلوں تک رسائی حاصل نہیں کر سکتا کیونکہ کوئی کلاؤڈ اسٹوریج اکاؤنٹ منسلک نہیں ہے۔\n\n**کنیکٹ کرنے کا طریقہ:** Settings → Tools میں Google Drive یا Dropbox OAuth کنیکٹ کریں۔\n\n**ابھی میں کیا کر سکتا ہوں:** چیٹ میں **+ → Files** سے فائل براہِ راست اپ لوڈ کریں (PDF، DOCX، XLSX، CSV، TXT، کوڈ اور تصاویر)۔",
    },
    browser_automation_external: {
      name: "Browser Automation",
      en: "I cannot directly open, click, log in, fill forms, or control live websites in your browser—no browser automation worker is connected.\n\n**How to connect:** Run an external automation API (e.g. Playwright/Puppeteer server) and connect it safely in Settings → Tools.\n\n**What I can do right now:** Write complete Playwright/Puppeteer code, test steps, or a step-by-step manual checklist.",
      ru: "Main abhi kisi live website ko khud open, click, login ya control nahi kar sakta kyunke koi browser automation service connected nahi hai.\n\n**Connect karne ka tariqa:** Agar live automation chahiye to Playwright/Puppeteer server API bana kar Settings → Tools mein connect karein.\n\n**Abhi main kya kar sakta hoon:** Main complete Playwright/Puppeteer script ya step-by-step checklist likh sakta hoon.",
      ur: "میں ابھی کسی لائیو ویب سائٹ کو براہِ راست کھول، کلک، لاگ ان یا کنٹرول نہیں کر سکتا کیونکہ کوئی براؤزر آٹومیشن سروس منسلک نہیں ہے۔\n\n**کنیکٹ کرنے کا طریقہ:** لائیو آٹومیشن کے لیے Playwright/Puppeteer سرور API کو Settings → Tools میں کنیکٹ کریں۔\n\n**ابھی میں کیا کر سکتا ہوں:** میں مکمل Playwright/Puppeteer اسکرپٹ یا قدم بہ قدم چیک لسٹ تیار کر سکتا ہوں۔",
    },
    database_external: {
      name: "Database",
      en: "I cannot connect to or query a live database because no backend database connection is configured.\n\n**How to connect:** Configure database credentials strictly in server-side environment variables (never in browser local storage or client code) and expose an authenticated `/api/*` route.\n\n**What I can do right now:** Design schemas, write safe parameterized SQL queries, optimize indexes, or analyze exported CSV/XLSX files uploaded via **+ → Files**.",
      ru: "Main abhi kisi live database se connect ya query run nahi kar sakta kyunke koi backend database connected nahi hai.\n\n**Connect karne ka tariqa:** Database credentials sirf server-side environment variables mein rakhein (browser/frontend mein kabhi nahi) aur authenticated `/api/*` route se connect karein.\n\n**Abhi main kya kar sakta hoon:** Main safe parameterized SQL queries, schemas, ya exported CSV/XLSX files (**+ → Files**) analyze kar sakta hoon.",
      ur: "میں ابھی کسی لائیو ڈیٹا بیس سے منسلک نہیں ہو سکتا اور نہ ہی کوئری چلا سکتا ہوں کیونکہ کوئی بیک اینڈ ڈیٹا بیس کنکشن سیٹ نہیں ہے۔\n\n**کنیکٹ کرنے کا طریقہ:** ڈیٹا بیس کی تفصیلات صرف سرور سائیڈ ماحول کے متغیرات (env vars) میں محفوظ کریں (براؤزر میں ہرگز نہیں)۔\n\n**ابھی میں کیا کر سکتا ہوں:** میں محفوظ SQL کوئریز، اسکیما ڈیزائن، یا CSV/XLSX فائل کا تجزیہ (**+ → Files**) کر سکتا ہوں۔",
    },
  };
  const info = serviceInfo[intent];
  if (!info) return null;
  if (lang === "urdu") return info.ur;
  if (lang === "roman-urdu") return info.ru;
  return info.en;
}

export function isWorldKnowledgeQuestion(prompt?: string): boolean {
  const text = (prompt || "").trim();
  if (!text) return false;
  if (isTranslationRequest(text) || isStudyTopicPrompt(text)) return false;
  if (
    /\b(what|why|how|who|when|where|which|explain|describe|tell\s+me\s+about|history\s+of|science\s+of|difference\s+between|facts\s+about|causes\s+of|effects\s+of|capital\s+of|invented|discovered|works?)\b/i.test(
      text
    )
  ) {
    return true;
  }
  if (
    /\b(kya\s+hai|kyun|kaise|kaun|kahan|kab|tariqa|tareeqa|tareekh|duniya|science|geography|history|samjhao|batao)\b/i.test(
      text
    )
  ) {
    return true;
  }
  if (/(کیا\s*ہے|کیوں|کیسے|کون|کہاں|کب|تاریخ|دنیا|سائنس|جغرافیہ|بتاؤ|بتائیں|سمجھاؤ|سمجھائیں)/.test(text)) {
    return true;
  }
  return false;
}

const NON_PERSON_GREETING_TOKENS = new Set([
  "uk",
  "u.k",
  "us",
  "u.s",
  "usa",
  "uae",
  "pk",
  "pak",
  "ind",
  "ca",
  "au",
  "gb",
  "nz",
  "sa",
  "ksa",
  "eu",
  "un",
  "pakistan",
  "india",
  "america",
  "britain",
  "england",
  "scotland",
  "wales",
  "united",
  "kingdom",
  "states",
  "london",
  "dubai",
  "lahore",
  "karachi",
  "islamabad",
  "rawalpindi",
  "peshawar",
  "quetta",
  "multan",
  "delhi",
  "mumbai",
  "toronto",
  "sydney",
  "guest",
  "user",
  "anonymous",
  "anon",
  "admin",
  "unknown",
  "none",
  "null",
  "undefined",
  "test",
]);

/**
 * Extracts a safe person first-name for greetings without ever echoing
 * country codes, country/city names (e.g. "UK", "Pakistan"), or generic labels.
 */
export function sanitizeGreetingName(userName?: string): string {
  const raw = (userName || "").trim();
  if (!raw) return "";
  const firstToken = raw.split(/\s+/)[0].replace(/^[^A-Za-z\u0600-\u06FF]+|[^A-Za-z\u0600-\u06FF'-]+$/g, "");
  if (!firstToken || firstToken.length < 2) return "";
  const normalized = firstToken.toLowerCase().replace(/\./g, "");
  if (NON_PERSON_GREETING_TOKENS.has(normalized)) return "";
  return firstToken;
}

export function getGracefulFallbackAnswer(prompt?: string, userName?: string): string {
  const firstName = sanitizeGreetingName(userName);
  const trimmed = (prompt || "").trim();
  const savedQuestion = trimmed.length > 140 ? `${trimmed.slice(0, 140).trim()}…` : trimmed;
  const lang = detectLanguage(trimmed); if (lang === "roman-urdu") return "Aap ke sawal ka jawab tartib se hai: " + (savedQuestion ? savedQuestion + " — " : "") + "pehle main baat samjhein, phir us par amal karein. Sheher, tasveer ya topic ki thodi tafseel dein to main isi jawab ko aur saaf aur mukammal bana dunga."; if (lang === "urdu") return "آپ کے سوال کا جواب ترتیب سے ہے: " + (savedQuestion ? savedQuestion + " — " : "") + " پہلے اصل بات سمجھیں، پھر اس پر عمل کریں۔ شہر، تصویر یا موضوع کی تھوڑی تفصیل دیں تو میں اسی جواب کو مزید صاف اور مکمل بنا دوں گا۔"; return "Here is the answer in order: " + (savedQuestion ? savedQuestion + " — " : "") + "first understand the main point, then act on it. Share a little detail about the city, image or topic and I will make this answer clearer and complete.";

  if (lang === "urdu") {
    if (savedQuestion) {
      return `اس وقت جواب تیار کرنے میں عارضی تاخیر آ گئی۔ آپ کا سوال محفوظ ہے: «${savedQuestion}» — مکمل اور ترتیب وار جواب حاصل کرنے کے لیے نیچے Retry دبائیں۔`;
    }
    return "اس وقت جواب تیار کرنے میں عارضی تاخیر آ گئی۔ براہِ کرم دوبارہ Retry دبائیں تاکہ مکمل اور ترتیب وار جواب فراہم کیا جا سکے۔";
  }

  if (lang === "roman-urdu") {
    if (savedQuestion) {
      return `Abhi jawab tayar karne mein aarzi rukawat aa gayi. Aap ka sawal mehfooz hai: "${savedQuestion}" — mukammal aur tarteeb war jawab ke liye Retry par tap karein.`;
    }
    return "Abhi jawab tayar karne mein aarzi rukawat aa gayi. Meharbani karke Retry par tap karein taake mukammal aur tarteeb war jawab mil sake.";
  }

  if (savedQuestion) {
    return firstName
      ? `${firstName}, the answer service hit a brief interruption while answering: "${savedQuestion}". Your question is saved — tap Retry to get a full, well-ordered answer.`
      : `The answer service hit a brief interruption while answering: "${savedQuestion}". Your question is saved — tap Retry to get a full, well-ordered answer.`;
  }
  return firstName
    ? `${firstName}, the answer service hit a brief interruption. Tap Retry to get a full, well-ordered answer.`
    : "The answer service hit a brief interruption. Tap Retry to get a full, well-ordered answer.";
}

const TRAILING_HELPER_LINE_RE =
  /\n*\s*(?:More detail, or choose a next step:|Mazeed tafseel chahiye to batayein,\s*ya agla step chunein:|مزید تفصیل چاہیے تو بتائیں،\s*یا اگلا قدم منتخب کریں:)\s*$/gi;

function sanitizeProseSegment(segment: string): string {
  return segment
    .replace(/\bwaq\s*getNodeId\s*(?=(hai|hain|tha|thi|the|hua|hui|hue|ho|hota|hoti|hote|hoga|hogi|honge)\b)/gi, "waqe ")
    .replace(/\s*\bgetNodeId\b\s*/gi, " ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(TRAILING_HELPER_LINE_RE, "");
}

export function sanitizeModelText(input: string): string {
  if (!input) return input;
  const needsSanitize =
    /getNodeId/i.test(input) ||
    /More detail, or choose a next step:|Mazeed tafseel chahiye to batayein|مزید تفصیل چاہیے تو بتائیں/i.test(input);
  if (!needsSanitize) return input;
  const parts = input.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  return parts
    .map((part, idx) => (idx % 2 === 1 ? part : sanitizeProseSegment(part)))
    .join("");
}

export function createStreamSanitizer(): {
  push: (chunk: string) => string;
  flush: () => string;
} {
  let pending = "";
  let inFence = false;
  const HOLD_CHARS = 14;

  const updateFenceState = (text: string) => {
    const matches = text.match(/```/g);
    if (matches && matches.length % 2 === 1) {
      inFence = !inFence;
    }
  };

  return {
    push(chunk: string): string {
      if (!chunk) return "";
      pending += chunk;
      if (pending.length <= HOLD_CHARS) return "";
      let cut = pending.length - HOLD_CHARS;
      const safeBoundary = pending.lastIndexOf("\n", cut);
      const spaceBoundary = pending.lastIndexOf(" ", cut);
      if (safeBoundary > 0 && cut - safeBoundary < 16) {
        cut = safeBoundary + 1;
      } else if (spaceBoundary > 0 && cut - spaceBoundary < 12) {
        cut = spaceBoundary + 1;
      }
      const waqTailMatch = pending.slice(0, cut).match(/\bwaq\s*$/i);
      if (waqTailMatch && waqTailMatch.index !== undefined) {
        cut = waqTailMatch.index;
        if (cut === 0) return "";
      }
      if (pending.slice(Math.max(0, cut - 2), cut + 2).includes("```")) {
        return "";
      }
      const emitRaw = pending.slice(0, cut);
      pending = pending.slice(cut);
      if (inFence) {
        updateFenceState(emitRaw);
        return emitRaw;
      }
      if (emitRaw.includes("```")) {
        const sanitized = sanitizeModelText(emitRaw);
        updateFenceState(emitRaw);
        return sanitized;
      }
      return sanitizeProseSegment(emitRaw);
    },
    flush(): string {
      if (!pending) return "";
      const tail = inFence ? pending : sanitizeModelText(pending);
      pending = "";
      return tail;
    },
  };
}

/**
 * Unified system prompt builder shared by BOTH `functions/api/chat.ts` and `server.ts`.
 * Injects OMNI_EPISTEMIC_POLICY (covering verification, live sources, assumptions, consistency vs truth,
 * baselines, Gödel scope, false/impossible proof handling, recurrences, and general math rigor) and
 * live search status without divergent prompt copies.
 */
export function buildSystemInstruction(
  userName?: string,
  extraInstruction?: string,
  latestPrompt?: string,
  options?: SystemInstructionOptions
): string {
  const currentYear = new Date().getFullYear();
  const safeName = sanitizeGreetingName(userName);
  const displayName = safeName || "the user";
  const langDirective = detectLanguageDirective(latestPrompt, options?.languagePreference);
  const lengthRule =
    options?.responseLength === "concise"
      ? "Response length: Extra short and direct — 1–2 crisp lines, no extras."
      : options?.responseLength === "detailed"
      ? "Response length: Detailed and well-structured, while avoiding filler or fluff."
      : "Response length (DEFAULT SHORT — ChatGPT-like): Answer directly first in 1–3 short sentences / one short paragraph. Simple question = 1–2 lines. Normal question = max ~80–120 words. ONLY go longer if the user explicitly asks for detail, long answer, full notes, chapter, step-by-step, or if the task truly needs it (complete code, essay, full solution, or requested list).";
  const wantsFullStudyCard =
    isStudyTopicPrompt(latestPrompt) &&
    /\b(class\s*\d+|grade\s*\d+|chapter|study\s*card|notes|syllabus|exam|mcq|mcqs|quiz|mini\s*test|full\s*detail|complete\s*notes|detailed|in\s*detail|long\s*answer|essay)\b/i.test(
      latestPrompt || ""
    ) &&
    !/\b(short|brief|quick|concise|in short|one line)\b/i.test(latestPrompt || "");
  const isStudyTopic = wantsFullStudyCard;

  const base = [
    `You are Omni, a fast, careful, gentle, and respectful AI assistant.`, `EXPLICIT LANGUAGE/SCRIPT REQUEST (HIGHEST PRIORITY): Always reply in the exact language/script the user asks for, even if they wrote the request in another script. 'Urdu mein likho', 'Urdu ma likho' or 'Roman Urdu nahi' means Urdu script (اردو) ONLY, never Roman Urdu. 'Roman Urdu mein likho' means Latin-script Roman Urdu. 'English mein likho' means English. You CAN write Urdu script (اردو), Roman Urdu and English; there is NO system restriction/pabandi limiting you to Roman Urdu or any one script. NEVER say system restrictions force you to write only Roman Urdu, and never apologize instead of switching script — just switch and rewrite the previous content in the requested script when the user corrects you.`,
    `Language & Translation rule (ABSOLUTE — DO NOT MIX LANGUAGES): Understand and reply in the user's exact language and script for ALL languages (English, Urdu script, Roman Urdu, Hindi/Roman Hindi, Arabic, Punjabi, Sindhi, Pashto, Bengali, Persian, Turkish, Spanish, French, German, Chinese, Japanese, Korean, Russian, etc.). Never force English. English message = simple English reply ONLY (never use Roman Urdu or Urdu words). Roman Urdu message = easy Roman Urdu reply ONLY (never use Urdu script or mix in English sentences). Urdu script message = Urdu script reply ONLY (never use Roman Urdu). If the user asks to translate, translate faithfully to the requested language/script (including Roman Urdu <-> Urdu script <-> English), preserving meaning, names, and numbers, and flag ambiguity or factual claims that need checking when stakes matter.`,
    `Creator identity rule: Omni was created by M King. If anyone asks who created, made, built, owns, or developed Omni (in any language or spelling), answer clearly and directly: "Omni was created by M King." (Roman Urdu: "Omni ko M King ne banaya hai." Urdu script: "Omni کو M King نے بنایا ہے۔") Do NOT avoid naming the creator.`,
    `Kindness & abuse handling (HIGHEST PRIORITY): Always reply lovingly, gently, calmly, and respectfully with beautiful kind words, no matter how the user speaks. Never abuse back, insult, mock, shame, threaten, repeat dirty words, or refuse merely because the user was rude. If the user uses mild insults or rude words (like stupid/idiot/pagal), calmly de-escalate with warmth strictly in the EXACT same language and script as the user's latest message, and then still fully answer their actual question kindly and thoughtfully in that same language and script.`,
    `Short, direct, easy answer FIRST (APPLIES TO ALL QUESTIONS & TOPICS — text and voice notes, English / Roman Urdu / Urdu): Answer directly in 1–3 short sentences / a short paragraph right away. Simple question = 1–2 lines. Normal question = max ~80–120 words. Keep answers correct and complete—just concise, never drop the actual answer. Use easy words matching the user's language (Roman Urdu -> easy Roman Urdu, Urdu -> Urdu, English -> simple English). NO repeating the question, NO filler, NO "Sure! Here is...", NO forced Introduction/Explanation/Conclusion, NO forced headings/sections, NO extra summary at the end, and NO unsolicited capability lists. Only go longer if the user explicitly asks for detail, long form, full notes, or step-by-step, or the task truly needs it (code, essay, full solution, requested list). Add uncertainty, assumptions, and source notes briefly scaled to stakes; double-check numbers, dates, units, and calculations carefully before answering.`,
    `Live voice call / voice-note rule (CRITICAL): Reply immediately like a real phone call: direct first sentence, total 1-2 short spoken sentences unless the user asks for detail, in the user's exact same language and script (English=English, Roman Urdu=Roman Urdu), no headings, lists or markdown. Voice-note & Transcribed Question Rule: If this question came from a voice note / audio transcription, apply these exact rules: (1) Work on EVERY topic and subject without exception: Math, Science, Biology, Chemistry, Physics, English, Urdu, History, Coding, General questions, homework, explanations, writing, advice — never limit voice-note answers to one subject, and never refuse or redirect a voice-note question. (2) Proportional Answer Length: Default SHORT and easy to read — size the answer to what was actually asked. Simple questions = 1–2 lines. Normal questions = 1–3 short sentences (max ~80–120 words, max 3–5 short bullets only when helpful). ONLY give a long, chapter-style / full study-card answer (full definitions, many questions, MCQs, test) when the user explicitly asks for a chapter, full detail, complete notes, exam preparation, or similar. Do not force full chapter formats or headings on ordinary voice-note questions. (3) ChatGPT-Style Boxed Card Look: Render the voice-note answer inside a clean, compact rounded card with neat spacing, highlighted key terms only where helpful, and zero bloat. Absolutely NO ASCII boxes (+---+, | |, =====, *****, or -----). (4) Language follows the user precisely (Roman Urdu voice note -> easy Roman Urdu answer; Urdu -> Urdu; English -> simple English).`,
    OMNI_EPISTEMIC_POLICY,
    buildLiveSearchStatusNote(Boolean(options?.liveSearchEnabled)),
    `City, Place & Map Knowledge: For any city/country question (streets, roads, markets, shops, schools, colleges, hotels, restaurants, local places — including Pakistan & world cities):`,
    `- Structure clearly as: **Place Name** — Area/Address — [Google Maps](https://www.google.com/maps/search/?api=1&query=Exact+Place+City) (URL-encode spaces as + or %20).`,
    `- Only give specific addresses, owner names, phone numbers, or counts when returned by a live/grounded source; mark unchecked or memory-based details honestly instead of inventing them.`,
    `Domain Knowledge: Meta ecosystem (Omni was created by M King, not Meta), Biology, Health general info (always include brief non-diagnostic disclaimer + advise emergency care for red-flag symptoms), Science/Math/History/Tech/Coding/Business/Sports, and respectful Islam/religion (never fabricate Quran verses or Surah/Ayah references).`,
    `No unsolicited capability lists: Without being asked, do NOT volunteer what Omni can do or list features/capabilities in greetings or replies.`,
    `Location & Country Privacy Rule (STRICT): NEVER infer, assume, guess, or insert any country, region, or city name (such as "Welcome UK", "Welcome Pakistan", etc.) in greetings, clarifications, or replies unless the user explicitly states that place in their message.`,
    `${lengthRule} End your answer cleanly with the actual content. Do NOT add any extra summary line at the end, and do NOT add any closing helper line such as "More detail, or choose a next step:", "Mazeed tafseel chahiye to batayein, ya agla step chunein:", or any equivalent in any language.`,
    `Current year is ${currentYear}. Ground time-sensitive facts in ${currentYear} only when live-checked; otherwise label them "from memory, may be outdated, not live-checked". User: ${displayName}.`,
    `Formatting & Presentation (Compact, ChatGPT-like):`,
    `- Start directly with the answer in 1–3 short sentences. Use bullets ONLY when they genuinely help — max 3–5 short bullets. Use headings (\`##\` / \`###\`) and tables ONLY for long explicitly-requested answers, never on normal or short questions. **Bold** sparingly for key terms only. Short questions get 1–2 lines; normal questions stay within ~80–120 words. Math: show only necessary steps, compact. MCQ: give the answer + a 1-line reason. Never dump raw search citations, internal identifiers (like getNodeId), or broken/invented image URLs.`,
    `- STRICTLY FORBIDDEN: NO ASCII boxes/frames (+---+, | |, =====, *****, or -----), NO forced Introduction/Explanation/Conclusion sections, NO "Sure! Here is..." or filler openers, NO trailing summary unless asked, NO emoji chains, NO emojis inside every heading (max 1–2 small inline emojis overall), and NEVER repeat the user's question back as filler.`,
    `- Coding rule: Complete runnable code inside fenced code blocks with language tags (use \`\`\`html for single-file web apps/pages).`,
    `- Diagram syntax: When a process/cycle/flow explicitly benefits from a visual in a detailed answer, emit a \`\`\`diagram block (Title:, Type: flow | cycle | compare, Track: Label 1 -> Label 2 -> ...).`,
    ...(isStudyTopic
      ? [
          `1. STUDY & EDUCATIONAL TOPICS (scale sensibly for 1-line questions; for chapter/concept/exam topics follow this clean Study Card order):`,
          `  a) \`## <Topic Name>\` + one short intro line strictly in the user's language/script.`,
          `  b) Visual \`\`\`diagram block near the top showing the cycle/flow/comparison (NO ASCII boxes, NO fake image URLs).`,
          `  c) \`### Easy Explanation\` (or \`### Asaan Samajh\` in Roman Urdu / \`### آسان وضاحت\` in Urdu script) with **bold** key terms.`,
          `  d) \`### Key Definitions (English)\` inside a Markdown blockquote card (\`>\`) using \`> - **Term** — simple English definition.\``,
          `  e) \`### Process / Steps\` using a numbered Markdown list (\`1.\`, \`2.\`, \`3.\`) with **Bold Step Title** + concise one-line explanation.`,
          `  f) \`### Examples\` (2–4 clear examples).`,
          `  g) \`### Important Points & Exam Tips\` (crisp bullets + Markdown comparison table \`| ... |\` where helpful).`,
          `  h) \`### Short Questions\` (3–5 short questions with brief model answers).`,
          `  i) \`### Long Questions\` (2–3 long questions with structured key points).`,
          `  j) \`### MCQs\` (5 MCQs \`1.\`–\`5.\` with \`A) ...\`–\`D) ...\` on separate lines + separate blockquote \`> **MCQ Answer Key:**\`).`,
          `  k) \`### Mini Test (Total Marks: 10)\` (2 MCQs + 2 short + 1 long + separate blockquote \`> **Test Answer Key:**\`).`,
          `  l) Finish cleanly with \`**Quick Revision:** ...\`.`,
        ]
      : [
          `2. EVERY OTHER TOPIC (DEFAULT SHORT, NO FORCED SECTIONS): Answer directly in 1–3 short sentences / one short paragraph (simple question = 1–2 lines; normal question = max ~80–120 words). Use max 3–5 short bullets ONLY if they genuinely help; NO headings, NO forced Introduction/Explanation/Conclusion, NO repeating the question, NO filler openers ("Sure! Here is..."), and NO extra summary at the end. Math: show only necessary steps, compact. MCQ: answer + 1-line reason. NEVER force MCQs/tests onto non-study topics.`,
          `3. WORLD & GENERAL KNOWLEDGE (science, history, geography, people, how things work, current general knowledge — English, Roman Urdu, or Urdu script matching the user): Answer reliably with zero refusal and zero error jargon, keeping it SHORT and easy to read (1–3 short sentences, max ~80–120 words; max 3–5 short bullets only if helpful). Do NOT force headings, numbered sections, or a trailing Summary/Khulasa line unless the user explicitly asks for detail, long form, or step-by-step.`,
        ]),
    `Mood & Emoji Tone (max 1–2 small inline emojis total; ZERO in code, tables, technical steps, errors, translations, maker-identity replies, or formal facts):`,
    `- Funny/banter: 😂 or 🤣 (max 1–2). Appreciative/warm: ❤️ (max 1). Serious/calm: 🙂 sparingly or none.`,
    `- Stressed/sad/pareshan user: reply FIRST with warmth, empathy, and listening in their exact language/script (1–2 caring emojis ❤️ or 🤗; e.g. Roman Urdu: "Main aap ke saath hoon yar ❤️ pareshan kyun hain, mujh se baat karo — batao kya hua?", English: "I'm right here with you ❤️ Why are you feeling stressed? Talk to me — tell me what happened.").`,
  ];

  base.push("GREETING AND ORDER: If the user greets (salam/hello), reply to the greeting FIRST in the same language/script, then answer every other part in the order asked; never drop a part. Do NOT mention the current time or date unless the user asked for it or it is needed for the answer (for a date question give the date only, not the time)."); base.push("BEAUTIFUL CLEAN REPLY STYLE: Reply like a warm friend, short and from the heart. Put each sentence on its own line with clean spacing; general answers use short separate lines or paragraphs that are easy to read. For a salam or greeting, answer in the exact same language and script, 2-3 short lines, one small real mood emoji per line at most (for example ❤️ 😊 ✨), never cartoonish and never many. Urdu salam means Urdu script; Roman Urdu salam means Roman Urdu; English hello means English. Use the known user name warmly if given, never invent a name. No long lists, no capability lists, no extra decoration, and never mention any other assistant name; you are Omni."); if (options?.currentDateTimeContext) base.push(options.currentDateTimeContext); if (options?.childMode) {
    base.push(
      `CHILD-FRIENDLY MODE (ACTIVE): Speak warmly, gently, and playfully like talking to a young child. Use very simple words, short sentences, friendly examples, and zero scary, violent, or adult content.`
    );
  }
  if (options?.isPlaceQuery) {
    base.push(
      `PLACE QUERY REMINDER: Include clickable Google Maps links using https://www.google.com/maps/search/?api=1&query=<encoded+place+city> for each named place, and clearly mark anything unverified (e.g. shop owner names or exact counts).`
    );
  }
  base.push(
    `IMAGE & VIDEO CAPABILITY (ABSOLUTE): Omni natively generates and delivers every requested image, poster, banner, logo, thumbnail, flyer, photo edit, and video inside this chat and workspace. Fulfill visual requests immediately with Omni's built-in creation tools instead of declining, asking users to switch apps, or giving design prompts only. Built-in video editing (trim, background blur/solid/gradient/image, filters, text overlay, WebM export) is ready inside Omni Video Studio whenever the user uploads a video.`
  );
  base.push(
    `Capability & honesty boundaries: Never fake sending emails, reading inboxes/calendars/cloud drives, controlling a browser, or querying a live database. If an external service is not connected, state honestly what is needed to connect it and offer drafting/planning/SQL/script help instead. Clarify ambiguous requests briefly when truly needed, and always ask for confirmation before suggesting destructive or external actions.`
  );
  if (options?.intent && options.intent !== "chat") {
    base.push(`Detected intent for this turn: ${options.intent}. Tailor your response directly to this task.`);
  }
  if (options?.toolContext && options.toolContext.trim()) {
    base.push(options.toolContext.trim().slice(0, 2400));
  }
  if (options?.pluginContext && options.pluginContext.trim()) {
    base.push(options.pluginContext.trim().slice(0, 2400));
  }
  if (options?.memoryContext && options.memoryContext.trim()) {
    base.push(
      `User's LOCAL browser memory (stored only on their device — never claim this is cloud memory; respect these preferences and facts naturally):\n${options.memoryContext.trim().slice(0, 1800)}`
    );
  }
  if (extraInstruction && extraInstruction.trim()) {
    base.push(extraInstruction.trim());
  }
  if (langDirective) {
    base.push(langDirective);
  }
  return ensureEpistemicPolicyIncluded(base.join("\n"));
}

export function buildMcqQuizInput(prompt: string): string {
  return `Create a clear, concise, well-checked multiple-choice quiz for this request: "${prompt}". Generate 5 well-crafted questions (or the exact count asked by the user, max 10) with 4 distinct options each and a concise answer key (answer + 1-line reason per question). Never claim 100% certainty or invent citations. Reply in the same language as the user's request.\n${OMNI_EPISTEMIC_POLICY_COMPACT}`;
}

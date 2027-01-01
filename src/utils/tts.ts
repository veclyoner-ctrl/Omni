import type { VoiceLang, VoiceType } from "../types";

export interface SpeechVoiceLike {
  name: string;
  lang: string;
  localService?: boolean;
  default?: boolean;
}

const ROMAN_URDU_MARKERS =
  /\b(mene|mje|mjhe|mujhy|krni|krna|krne|kru|krun|kroon|krte|krti|konsa|konsi|konsay|sahi|hy|hai|hn|hain|hoon|hun|tha|thi|the|mera|meri|mere|tera|teri|tere|tum|tumhe|tumhein|tumhara|aap|ap|aapka|aapko|apka|apko|kya|kiya|kyun|kyu|kio|kyon|kaise|kaisa|kaisi|kese|kesa|kesi|batao|btao|bta|batayein|bataein|karo|kro|karna|karta|karti|karte|nhi|nahi|nahin|nahee|mujhe|mujh|mujhay|mein|aur|lekin|magar|bohat|bahut|boht|bht|acha|accha|achha|theek|thik|bhai|yaar|dost|shukriya|meharbani|salam|salaam|assalam|alaikum|pani|paani|kitna|kitni|kitne|kaun|kon|kahaan|kahan|kidhar|kuch|kch|zyada|ziyada|hota|hoti|hote|gaya|gayi|gaye|raha|rahi|rahe|sakta|sakti|sakte|chahiye|chahye|chaheye|zaroor|zaroori|madad|samajh|baat|din|raat|subah|shaam|sham|dopahar|kal|aaj|roz|waqt|wakt|baje|behtareen|tariqa|tareeqa|ghar|shehar|bazar|bazaar|dukan|yaad|dilana|apna|apni|apne|hoga|hogi|honge|chunein|kholein|rakhein|karein|jayein|dekhein|suno|likho|bhejo|lagao|banao|pehle|baad|abhi|bilkul|maslan|yaani|asaan|mushkil|darmiyan)\b/i;

const ROMAN_URDU_SOFT_MARKERS =
  /\b(main|me|pr|par|sy|se|h|ko|ka|ki|ke|ne|pe|ye|yeh|wo|woh|ab|kab|phir|phr|sab|hm|hum|ho|toh|ya)\b/i;

const ROMAN_URDU_PHRASE_TO_URDU: Array<[RegExp, string]> = [
  [/\bassalam\s*[-o]?\s*alaikum\b/gi, "السلام علیکم"],
  [/\basalam\s*[-o]?\s*alaikum\b/gi, "السلام علیکم"],
  [/\bassalamu\s*alaikum\b/gi, "السلام علیکم"],
  [/\bassalamualaikum\b/gi, "السلام علیکم"],
  [/\b(?:main|me)\s+(?:ne|nay)\b/gi, "میں نے"],
  [/\b(?:aap|ap)\s+(?:ne|nay)\b/gi, "آپ نے"],
  [/\b(?:hum|hm)\s+(?:ne|nay)\b/gi, "ہم نے"],
  [/\b(?:tum)\s+(?:ne|nay)\b/gi, "تم نے"],
  [/\b(?:aap|ap)\s+ka\b/gi, "آپ کا"],
  [/\b(?:aap|ap)\s+ki\b/gi, "آپ کی"],
  [/\b(?:aap|ap)\s+ke\b/gi, "آپ کے"],
  [/\b(?:aap|ap)\s+ko\b/gi, "آپ کو"],
  [/\b(?:kisi|ks)\s+waqt\b/gi, "کس وقت"],
  [/\b(?:kon|kaun)\s+sa\b/gi, "کون سا"],
  [/\b(?:kon|kaun)\s+si\b/gi, "کون سی"],
  [/\b(?:kon|kaun)\s+se\b/gi, "کون سے"],
  [/\bkonsa\b/gi, "کون سا"],
  [/\bkonsi\b/gi, "کون سی"],
  [/\bkonsay\b/gi, "کون سے"],
  [/\bkaunsa\b/gi, "کون سا"],
  [/\bkaunsi\b/gi, "کون سی"],
  [/\b(?:is|iss)\s+liye\b/gi, "اس لیے"],
  [/\b(?:ke|k)\s+liye\b/gi, "کے لیے"],
  [/\b(?:ke|k)\s+mutabiq\b/gi, "کے مطابق"],
  [/\b(?:ke|k)\s+darmiyan\b/gi, "کے درمیان"],
  [/\b(?:ke|k)\s+baad\b/gi, "کے بعد"],
  [/\b(?:se|sy)\s+pehle\b/gi, "سے پہلے"],
  [/\b(?:se|sy)\s+zyada\b/gi, "سے زیادہ"],
  [/\b(?:se|sy)\s+ziyada\b/gi, "سے زیادہ"],
  [/\b(?:sab|sb)\s+(?:se|sy)\s+behtareen\b/gi, "سب سے بہترین"],
  [/\b(?:sab|sb)\s+(?:se|sy)\b/gi, "سب سے"],
  [/\b(?:ho|h)\s+sakta\b/gi, "ہو سکتا"],
  [/\b(?:ho|h)\s+sakti\b/gi, "ہو سکتی"],
  [/\b(?:ho|h)\s+sakte\b/gi, "ہو سکتے"],
  [/\b(?:kr|kar)\s+sakta\b/gi, "کر سکتا"],
  [/\b(?:kr|kar)\s+sakti\b/gi, "کر سکتی"],
  [/\b(?:kr|kar)\s+sakte\b/gi, "کر سکتے"],
  [/\b(?:kr|kar)\s+skte\b/gi, "کر سکتے"],
  [/\bde\s+do\b/gi, "دے دو"],
  [/\bho\s+gaya\b/gi, "ہو گیا"],
  [/\bho\s+gayi\b/gi, "ہو گئی"],
  [/\bho\s+gaye\b/gi, "ہو گئے"],
  [/\bho\s+raha\b/gi, "ہو رہا"],
  [/\bho\s+rahi\b/gi, "ہو رہی"],
  [/\bho\s+rahe\b/gi, "ہو رہے"],
  [/\bkar\s+raha\b/gi, "کر رہا"],
  [/\bkar\s+rahi\b/gi, "کر رہی"],
  [/\bkar\s+rahe\b/gi, "کر رہے"],
  [/\bin\s*sha\s*allah\b/gi, "ان شاء اللہ"],
  [/\bma\s*sha\s*allah\b/gi, "ما شاء اللہ"],
  [/\balhamdulillah\b/gi, "الحمد للہ"],
  [/\bjazak\s*allah\b/gi, "جزاک اللہ"],
];

const ROMAN_URDU_WORD_TO_URDU: Record<string, string> = {
  // Pronouns & Core Grammar
  mje: "مجھے",
  mjhe: "مجھے",
  mujhy: "مجھے",
  mujhay: "مجھے",
  mujhe: "مجھے",
  mujh: "مجھ",
  mene: "میں نے",
  maine: "میں نے",
  mainey: "میں نے",
  mein: "میں",
  main: "میں",
  me: "میں",
  aap: "آپ",
  ap: "آپ",
  aapka: "آپ کا",
  apka: "آپ کا",
  aapki: "آپ کی",
  apki: "آپ کی",
  aapke: "آپ کے",
  apke: "آپ کے",
  aapko: "آپ کو",
  apko: "آپ کو",
  tum: "تم",
  tumhe: "تمہیں",
  tumhein: "تمہیں",
  tumhen: "تمہیں",
  tumhara: "تمہارا",
  tumhari: "تمہاری",
  tumhare: "تمہارے",
  tumko: "تم کو",
  tujhe: "تجھے",
  hum: "ہم",
  hm: "ہم",
  humein: "ہمیں",
  hamain: "ہمیں",
  hamara: "ہمارا",
  hamari: "ہماری",
  hamare: "ہمارے",
  mera: "میرا",
  meri: "میری",
  mere: "میرے",
  meray: "میرے",
  tera: "تیرا",
  teri: "تیری",
  tere: "تیرے",
  apna: "اپنا",
  apni: "اپنی",
  apne: "اپنے",
  apnay: "اپنے",
  ye: "یہ",
  yeh: "یہ",
  wo: "وہ",
  woh: "وہ",
  is: "اس",
  iss: "اس",
  us: "اس",
  uss: "اس",
  in: "ان",
  un: "ان",
  inka: "ان کا",
  unka: "ان کا",
  iski: "اس کی",
  uski: "اس کی",
  iske: "اس کے",
  uske: "اس کے",

  // Postpositions & Conjunctions
  pr: "پر",
  par: "پر",
  sy: "سے",
  se: "سے",
  ko: "کو",
  ka: "کا",
  kaa: "کا",
  ki: "کی",
  kee: "کی",
  ke: "کے",
  kay: "کے",
  ne: "نے",
  nay: "نے",
  pe: "پہ",
  pay: "پہ",
  tak: "تک",
  aur: "اور",
  or: "اور",
  ya: "یا",
  lekin: "لیکن",
  lkn: "لیکن",
  magar: "مگر",
  mgr: "مگر",
  agar: "اگر",
  agr: "اگر",
  phir: "پھر",
  phr: "پھر",
  to: "تو",
  toh: "تو",
  bhi: "بھی",
  hi: "ہی",
  hee: "ہی",
  ab: "اب",
  abhi: "ابھی",
  jab: "جب",
  tab: "تب",
  sirf: "صرف",
  srf: "صرف",
  isliye: "اس لیے",
  kyunke: "کیونکہ",
  kyunki: "کیونکہ",
  qk: "کیونکہ",
  taake: "تاکہ",
  taky: "تاکہ",

  // Auxiliary & Common Verbs
  h: "ہے",
  hy: "ہے",
  hai: "ہے",
  hn: "ہیں",
  hain: "ہیں",
  hun: "ہوں",
  hoon: "ہوں",
  ho: "ہو",
  tha: "تھا",
  thi: "تھی",
  the: "تھے",
  hoga: "ہوگا",
  hogi: "ہوگی",
  honge: "ہوں گے",
  hote: "ہوتے",
  hoti: "ہوتی",
  hota: "ہوتا",
  hua: "ہوا",
  hui: "ہوئی",
  hue: "ہوئے",
  gaya: "گیا",
  gayi: "گئی",
  gaye: "گئے",
  raha: "رہا",
  rahi: "رہی",
  rahe: "رہے",
  rahein: "رہیں",
  kr: "کر",
  kar: "کر",
  kro: "کرو",
  karo: "کرو",
  kren: "کریں",
  karein: "کریں",
  krna: "کرنا",
  karna: "کرنا",
  krni: "کرنی",
  karni: "کرنی",
  krne: "کرنے",
  karne: "کرنے",
  krny: "کرنے",
  karny: "کرنے",
  kru: "کروں",
  krun: "کروں",
  kroon: "کروں",
  karu: "کروں",
  karun: "کروں",
  karoon: "کروں",
  krta: "کرتا",
  karta: "کرتا",
  krti: "کرتی",
  karti: "کرتی",
  krte: "کرتے",
  karte: "کرتے",
  krega: "کرے گا",
  karega: "کرے گا",
  sakta: "سکتا",
  sakti: "سکتی",
  sakte: "سکتے",
  skta: "سکتا",
  skti: "سکتی",
  skte: "سکتے",
  chahiye: "چاہیے",
  chahye: "چاہیے",
  chaheye: "چاہیے",
  batao: "بتاؤ",
  btao: "بتاؤ",
  bata: "بتا",
  bta: "بتا",
  batayein: "بتائیں",
  bataein: "بتائیں",
  banao: "بناؤ",
  bnao: "بناؤ",
  banaya: "بنایا",
  bnaya: "بنایا",
  banayein: "بنائیں",
  banane: "بنانے",
  lagao: "لگاؤ",
  lgao: "لگاؤ",
  lagayein: "لگائیں",
  hatao: "ہٹاؤ",
  htao: "ہٹاؤ",
  badlo: "بدلو",
  badlein: "بدلیں",
  kholo: "کھولو",
  kholein: "کھولیں",
  chunein: "چنیں",
  rakho: "رکھو",
  rakhein: "رکھیں",
  rakhna: "رکھنا",
  dekho: "دیکھو",
  dekhein: "دیکھیں",
  dekhne: "دیکھنے",
  dekhna: "دیکھنا",
  suno: "سنو",
  sunein: "سنیں",
  likho: "لکھو",
  likhein: "لکھیں",
  parho: "پڑھو",
  parhein: "پڑھیں",
  bhejo: "بھیجو",
  bhejein: "بھیجیں",
  pucho: "پوچھو",
  poocho: "پوچھو",
  puchna: "پوچھنا",
  poochna: "پوچھنا",
  jao: "جاؤ",
  jayein: "جائیں",
  aao: "آؤ",
  aayein: "آئیں",
  dedo: "دے دو",
  lo: "لو",
  lein: "لیں",
  milta: "ملتا",
  milti: "ملتی",
  milte: "ملتے",
  milega: "ملے گا",
  milegi: "ملے گی",
  aata: "آتا",
  aati: "آتی",
  aate: "آتے",
  aaye: "آئے",
  aaya: "آیا",
  aayi: "آئی",
  jana: "جانا",
  aana: "آنا",
  dena: "دینا",
  lena: "لینا",

  // Interrogatives, Negations & Affirmatives
  kya: "کیا",
  kiya: "کیا",
  kyun: "کیوں",
  kyu: "کیوں",
  kio: "کیوں",
  kyon: "کیوں",
  kaise: "کیسے",
  kese: "کیسے",
  kaisa: "کیسا",
  kesa: "کیسا",
  kaisi: "کیسی",
  kesi: "کیسی",
  kaun: "کون",
  kon: "کون",
  kab: "کب",
  kahan: "کہاں",
  kahaan: "کہاں",
  kidhar: "کدھر",
  kitna: "کتنا",
  kitni: "کتنی",
  kitne: "کتنے",
  kuch: "کچھ",
  kch: "کچھ",
  nahi: "نہیں",
  nahin: "نہیں",
  nhi: "نہیں",
  nahee: "نہیں",
  na: "نہ",
  mat: "مت",
  haan: "ہاں",
  han: "ہاں",
  jee: "جی",
  ji: "جی",

  // Adjectives, Adverbs, Time & Nouns
  sahi: "صحیح",
  sahee: "صحیح",
  ghalat: "غلط",
  galat: "غلط",
  boht: "بہت",
  bohat: "بہت",
  bahut: "بہت",
  bht: "بہت",
  acha: "اچھا",
  accha: "اچھا",
  achha: "اچھا",
  achi: "اچھی",
  acchhi: "اچھی",
  ache: "اچھے",
  acche: "اچھے",
  theek: "ٹھیک",
  thik: "ٹھیک",
  shukriya: "شکریہ",
  meharbani: "مہربانی",
  salam: "سلام",
  salaam: "سلام",
  alaikum: "علیکم",
  madad: "مدد",
  maddad: "مدد",
  samajh: "سمجھ",
  smjh: "سمجھ",
  baat: "بات",
  baatein: "باتیں",
  waqt: "وقت",
  wakt: "وقت",
  baje: "بجے",
  bjy: "بجے",
  din: "دن",
  dino: "دنوں",
  raat: "رات",
  subah: "صبح",
  shaam: "شام",
  sham: "شام",
  dopahar: "دوپہر",
  kal: "کل",
  aaj: "آج",
  roz: "روز",
  rozana: "روزانہ",
  hafta: "ہفتہ",
  hafte: "ہفتے",
  itwar: "اتوار",
  mahina: "مہینہ",
  saal: "سال",
  behtareen: "بہترین",
  behtar: "بہتر",
  sab: "سب",
  sb: "سب",
  zyada: "زیادہ",
  ziyada: "زیادہ",
  zyadatar: "زیادہ تر",
  kam: "کم",
  kaam: "کام",
  tariqa: "طریقہ",
  tareeqa: "طریقہ",
  qadam: "قدم",
  pehle: "پہلے",
  phle: "پہلے",
  pehla: "پہلا",
  doosra: "دوسرا",
  teesra: "تیسرا",
  chautha: "چوتھا",
  baad: "بعد",
  darmiyan: "درمیان",
  zaroor: "ضرور",
  zroor: "ضرور",
  zaroori: "ضروری",
  bilkul: "بالکل",
  asaan: "آسان",
  asan: "آسان",
  mushkil: "مشکل",
  matlab: "مطلب",
  mtlb: "مطلب",
  jaldi: "جلدی",
  jldi: "جلدی",
  ghar: "گھر",
  shehar: "شہر",
  bazar: "بازار",
  bazaar: "بازار",
  dukan: "دکان",
  pani: "پانی",
  paani: "پانی",
  chawal: "چاول",
  bhai: "بھائی",
  yaar: "یار",
  dost: "دوست",
  yaad: "یاد",
  dilana: "دلانا",
  naam: "نام",
  paisa: "پیسہ",
  paise: "پیسے",
  khushi: "خوشی",
  waqe: "واقع",
  waqai: "واقعی",
  bilashuba: "بلاشبہ",
  maslan: "مثلاً",
  yaani: "یعنی",
  waghaira: "وغیرہ",
  wagera: "وغیرہ",
  aam: "عام",
  taur: "طور",
  khas: "خاص",
  alag: "الگ",
  asli: "اصلی",
  asal: "اصل",
  mukammal: "مکمل",
  tafseel: "تفصیل",
  maloomat: "معلومات",
  jawaz: "جواز",
  jawab: "جواب",
  sawal: "سوال",
  tasweer: "تصویر",
  mashoor: "مشہور",
  kamyab: "کامیاب",
  kamyaab: "کامیاب",
  muqabla: "مقابلہ",
  shuru: "شروع",
  aakhri: "آخری",
  niche: "نیچے",
  upar: "اوپر",
  samne: "سامنے",
  andar: "اندر",
  bahar: "باہر",
  faida: "فائدہ",
  nuqsan: "نقصان",
  zindagi: "زندگی",
  duniya: "دنیا",
  khuda: "خدا",
  allah: "اللہ",
  khud: "خود",
  har: "ہر",
  koi: "کوئی",
  kisi: "کسی",
  jahan: "جہاں",
  wahan: "وہاں",
  yahan: "یہاں",
  jaise: "جیسے",
  waise: "ویسے",
  aisa: "ایسا",
  aisi: "ایسی",
  aise: "ایسے",
  ahem: "اہم",
  dilchasp: "دلچسپ",
  khubsurat: "خوبصورت",
  saaf: "صاف",
  wazeh: "واضح",
  jumla: "جملہ",

  // Common English tech & loanwords naturally pronounced in Roman Urdu
  youtube: "یوٹیوب",
  google: "گوگل",
  omni: "اومنی",
  facebook: "فیس بک",
  whatsapp: "واٹس ایپ",
  instagram: "انسٹاگرام",
  tiktok: "ٹک ٹاک",
  twitter: "ٹویٹر",
  channel: "چینل",
  video: "ویڈیو",
  videos: "ویڈیوز",
  upload: "اپ لوڈ",
  download: "ڈاؤن لوڈ",
  time: "وقت",
  timing: "ٹائمنگ",
  studio: "اسٹوڈیو",
  mobile: "موبائل",
  phone: "فون",
  computer: "کمپیوٹر",
  laptop: "لیپ ٹاپ",
  internet: "انٹرنیٹ",
  website: "ویب سائٹ",
  app: "ایپ",
  account: "اکاؤنٹ",
  login: "لاگ ان",
  setting: "سیٹنگ",
  settings: "سیٹنگز",
  thumbnail: "تھمب نیل",
  title: "ٹائٹل",
  description: "ڈسکرپشن",
  tags: "ٹیگز",
  hashtag: "ہیش ٹیگ",
  hashtags: "ہیش ٹیگز",
  viewers: "ویورز",
  views: "ویوز",
  audience: "آڈینس",
  subscribers: "سبسکرائبرز",
  subscribe: "سبسکرائب",
  schedule: "شیڈول",
  public: "پبلک",
  private: "پرائیویٹ",
  unlisted: "ان لسٹڈ",
  analytics: "اینالیٹکس",
  step: "اسٹیپ",
  steps: "اسٹیپس",
  button: "بٹن",
  click: "کلک",
  search: "سرچ",
  screen: "اسکرین",
  snippet: "اسنیپٹ",
  code: "کوڈ",
  photo: "فوٹو",
  picture: "پکچر",
  image: "امیج",
  poster: "پوسٹر",
  message: "میسج",
  check: "چیک",
  select: "سلیکٹ",
  create: "کری ایٹ",
  follow: "فالو",
  data: "ڈیٹا",
  file: "فائل",
  graph: "گراف",
  menu: "مینیو",
  shorts: "شارٹس",
  topic: "ٹاپک",
  quality: "کوالٹی",
  audio: "آڈیو",
  media: "میڈیا",
  social: "سوشل",
  school: "اسکول",
  college: "کالج",
  weekend: "ویک اینڈ",
  custom: "کسٹم",
  percent: "فیصد",
  tutorial: "ٹیوٹوریل",
  python: "پائتھن",
  javascript: "جاوا اسکرپٹ",
  react: "ری ایکٹ",
  script: "اسکرپٹ",
  active: "ایکٹیو",
  online: "آن لائن",
};

// Keep obvious short uppercase technical acronyms spoken cleanly as acronyms
const ACRONYM_KEEP_RE = /^(?:API|AI|URL|PDF|CSS|HTML|SQL|USB|RAM|CPU|GPU|OTP|SMS|HD|4K|GB|MB|KB|TB|UI|UX|TV|PM|AM)$/;

export function phoneticRomanWordToUrdu(word: string): string {
  if (!word) return "";
  if (ACRONYM_KEEP_RE.test(word)) return word;
  const lower = word.toLowerCase();
  if (ROMAN_URDU_WORD_TO_URDU[lower]) {
    return ROMAN_URDU_WORD_TO_URDU[lower];
  }

  let out = "";
  let i = 0;
  const len = lower.length;

  while (i < len) {
    const rest = lower.slice(i);

    // Multi-character suffix / ending heuristics for unseen Roman Urdu words
    if (i > 0 && rest === "oon") {
      out += "وں";
      break;
    }
    if (i > 0 && rest === "ein") {
      out += "یں";
      break;
    }
    if (i > 0 && rest === "aan") {
      out += "اں";
      break;
    }

    // Initial vowels
    if (i === 0) {
      if (rest.startsWith("aa")) {
        out += "آ";
        i += 2;
        continue;
      }
      if (rest.startsWith("ai")) {
        out += "ای";
        i += 2;
        continue;
      }
      if (rest.startsWith("au") || rest.startsWith("oo")) {
        out += "او";
        i += 2;
        continue;
      }
      if (rest.startsWith("ee")) {
        out += "ای";
        i += 2;
        continue;
      }
      if ("aeiou".includes(lower[0])) {
        out += lower[0] === "e" || lower[0] === "i" ? "ا" : lower[0] === "o" ? "او" : "ا";
        i += 1;
        continue;
      }
    }

    // Digraphs (ordered longest first)
    const tri = rest.slice(0, 3);
    if (tri === "khw") {
      out += "خو";
      i += 3;
      continue;
    }

    const di = rest.slice(0, 2);
    if (di === "kh") { out += "خ"; i += 2; continue; }
    if (di === "gh") { out += "غ"; i += 2; continue; }
    if (di === "ch") { out += "چ"; i += 2; continue; }
    if (di === "sh") { out += "ش"; i += 2; continue; }
    if (di === "zh") { out += "ژ"; i += 2; continue; }
    if (di === "bh") { out += "بھ"; i += 2; continue; }
    if (di === "dh") { out += "دھ"; i += 2; continue; }
    if (di === "th") { out += "تھ"; i += 2; continue; }
    if (di === "ph") { out += "پھ"; i += 2; continue; }
    if (di === "jh") { out += "جھ"; i += 2; continue; }
    if (di === "ng") { out += "نگ"; i += 2; continue; }
    if (di === "qu") { out += "قو"; i += 2; continue; }

    // Long / diphthong vowels
    if (di === "aa") { out += "ا"; i += 2; continue; }
    if (di === "ee") { out += "ی"; i += 2; continue; }
    if (di === "oo") { out += "و"; i += 2; continue; }
    if (di === "ai" || di === "ay") {
      out += i + 2 === len ? "ے" : "ی";
      i += 2;
      continue;
    }
    if (di === "au" || (di === "aw" && (!lower[i + 2] || !"aeiou".includes(lower[i + 2])))) {
      out += "و";
      i += 2;
      continue;
    }

    const ch = lower[i];
    const isFinal = i === len - 1;

    if (ch === "a") {
      if (isFinal) out += "ا";
      i += 1;
      continue;
    }
    if (ch === "e") {
      if (isFinal) out += "ے";
      else if (lower[i - 1] !== undefined && !"aeiou".includes(lower[i - 1]) && lower[i + 1] && !"aeiou".includes(lower[i + 1])) {
        // Keep silent or light medial 'e' only on long words if appropriate
      }
      i += 1;
      continue;
    }
    if (ch === "i") {
      if (isFinal) out += "ی";
      else if (lower[i + 1] && "aeiou".includes(lower[i + 1])) out += "ی";
      i += 1;
      continue;
    }
    if (ch === "o") {
      out += "و";
      i += 1;
      continue;
    }
    if (ch === "u") {
      if (isFinal) out += "و";
      i += 1;
      continue;
    }

    const mapChar: Record<string, string> = {
      b: "ب",
      c: "ک",
      d: "د",
      f: "ف",
      g: "گ",
      h: "ہ",
      j: "ج",
      k: "ک",
      l: "ل",
      m: "م",
      n: "ن",
      p: "پ",
      q: "ق",
      r: "ر",
      s: "س",
      t: "ت",
      v: "و",
      w: "و",
      x: "کس",
      y: "ی",
      z: "ز",
    };
    out += mapChar[ch] ?? ch;
    i += 1;
  }

  return out || word;
}

export function transliterateRomanUrduToUrdu(text: string): string {
  if (!text) return "";
  let working = text;

  // Insert natural Urdu clause pauses in unpunctuated SMS Roman Urdu before transliteration
  working = working
    .replace(
      /\b(h|hy|hai|hn|hain|hun|hoon|kro|karo|kru|krun|kroon|karu|karun|karoon|batao|btao)\s+(?=(?:mje|mjhe|mujhy|mujhe|konsa|konsi|kon|kaun|kya|kiya|kyun|kyu|kaise|kab|kahan|lekin|magar|kyunke|kyunki|taake|phir|aur)\b)/gi,
      "$1، "
    );

  // Replace multi-word phrases deterministically first
  for (const [pattern, replacement] of ROMAN_URDU_PHRASE_TO_URDU) {
    working = working.replace(pattern, replacement);
  }

  // Convert remaining Latin tokens word-by-word while keeping numbers, Arabic/Urdu script, and punctuation
  working = working.replace(/\b[A-Za-z]+(?:['’][A-Za-z]+)?\b/g, (token) => {
    const clean = token.replace(/['’]/g, "");
    return phoneticRomanWordToUrdu(clean);
  });

  // Normalize comma spacing for Urdu comma '،' and collapse double spaces
  working = working
    .replace(/\s*,\s*/g, "، ")
    .replace(/\s*،\s*/g, "، ")
    .replace(/\s+/g, " ")
    .trim();

  return working;
}

export function stripMarkdownAndEmoji(text: string, isUrduContext = false): string {
  const codeMsg = isUrduContext
    ? " کوڈ اسکرین پر دیا گیا ہے۔ "
    : " Code snippet is shown on screen. ";
  const diagramMsg = isUrduContext
    ? " ڈایاگرام اسکرین پر دیا گیا ہے۔ "
    : " Diagram is shown on screen. ";
  return text
    .replace(/```diagram[\s\S]*?```/gi, diagramMsg)
    .replace(/```[\s\S]*?```/g, codeMsg)
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/^\s*(\d+)\.\s+/gm, "$1، ")
    .replace(/[*_~#>|\\/]+/g, " ")
    // Remove emojis & pictographs so TTS doesn't read emoji names
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n+/g, "۔ ")
    .replace(/[۔.]\s*[۔.]+/g, "۔")
    .replace(/\s+/g, " ")
    .trim();
}

function expandAbbreviationsForSpeech(text: string, isUrduContext: boolean): string {
  let out = text;
  if (isUrduContext) {
    out = out
      .replace(/\be\.g\.?\b/gi, "مثلاً")
      .replace(/\bi\.e\.?\b/gi, "یعنی")
      .replace(/\betc\.?\b/gi, "وغیرہ")
      .replace(/\bvs\.?\b/gi, "بمقابلہ")
      .replace(/\bapprox\.?\b/gi, "تقریباً")
      .replace(/\b(\d+(?:\.\d+)?)\s*(?:mins?|minutes?)\b/gi, "$1 منٹ")
      .replace(/\b(\d+(?:\.\d+)?)\s*(?:hrs?|hours?)\b/gi, "$1 گھنٹے")
      .replace(/\b(\d+(?:\.\d+)?)\s*(?:secs?|seconds?)\b/gi, "$1 سیکنڈ")
      .replace(/\b(?:Rs\.?|PKR)\s*(\d[\d,]*)/gi, "$1 روپے")
      .replace(/\bDr\.?\b/g, "ڈاکٹر")
      .replace(/\bProf\.?\b/g, "پروفیسر")
      .replace(/\bMr\.?\b/g, "مسٹر")
      .replace(/\bMrs\.?\b/g, "مسز")
      .replace(/\bno\.\s*(\d+)/gi, "نمبر $1");
  } else {
    out = out
      .replace(/\be\.g\.?\b/gi, "for example")
      .replace(/\bi\.e\.?\b/gi, "that is")
      .replace(/\betc\.?\b/gi, "and so on")
      .replace(/\bvs\.?\b/gi, "versus")
      .replace(/\bapprox\.?\b/gi, "approximately")
      .replace(/\b(\d+(?:\.\d+)?)\s*mins?\b/gi, "$1 minutes")
      .replace(/\b(\d+(?:\.\d+)?)\s*hrs?\b/gi, "$1 hours")
      .replace(/\b(\d+(?:\.\d+)?)\s*secs?\b/gi, "$1 seconds")
      .replace(/\b(?:Rs\.?|PKR)\s*(\d[\d,]*)/gi, "$1 rupees")
      .replace(/\bDr\.?\b/g, "Doctor")
      .replace(/\bProf\.?\b/g, "Professor")
      .replace(/\bMr\.?\b/g, "Mister")
      .replace(/\bMrs\.?\b/g, "Missus")
      .replace(/\bno\.\s*(\d+)/gi, "number $1");
  }
  return out;
}

export function formatTextForNaturalSpeech(
  rawText: string,
  options: {
    isRomanUrdu?: boolean;
    isUrduScript?: boolean;
    preserveLatinRomanUrdu?: boolean;
  } = {}
): string {
  const isLatinFallback = Boolean(options.preserveLatinRomanUrdu);
  const isRu = !isLatinFallback && Boolean(options.isRomanUrdu);
  const isUrduCtx = !isLatinFallback && (isRu || Boolean(options.isUrduScript));

  let out = stripMarkdownAndEmoji(rawText, isUrduCtx);
  out = expandAbbreviationsForSpeech(out, isUrduCtx);

  // Natural spoken ranges like 6-9, 6–9, 12:00-2:00
  out = out.replace(
    /(\d+(?::\d{2})?)\s*[–—-]\s*(\d+(?::\d{2})?)/g,
    isUrduCtx ? "$1 سے $2" : "$1 to $2"
  );
  // Natural percentage reading
  out = out.replace(
    /(\d+(?:\.\d+)?)\s*%/g,
    isUrduCtx ? "$1 فیصد" : "$1 percent"
  );
  // Clean up parentheses and ampersands (never pronounce punctuation)
  out = out.replace(/&/g, isUrduCtx ? " اور " : " and ");
  out = out.replace(/[()[\]{}"'«»]/g, isUrduCtx ? "، " : ", ");
  if (!isUrduCtx) {
    out = out.replace(/۔/g, ".");
  }

  // Transliterate Roman Urdu cleanly into Urdu script for authentic ur-PK voice delivery
  if (isRu) {
    out = transliterateRomanUrduToUrdu(out);
  }

  out = out
    .replace(/\s*[،,]\s*[،,]+\s*/g, isUrduCtx ? "، " : ", ")
    .replace(/^[،,.\s]+|[،,\s]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return out;
}

export function splitSpeechChunks(text: string, maxLen = 190): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const rawSentences = clean
    .split(/(?<=[.!?۔؟])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = "";

  const pushCurrent = () => {
    if (current.trim()) {
      chunks.push(current.trim());
      current = "";
    }
  };

  for (const sentence of rawSentences) {
    if (sentence.length <= maxLen) {
      if ((current + " " + sentence).trim().length <= maxLen) {
        current = current ? `${current} ${sentence}` : sentence;
      } else {
        pushCurrent();
        current = sentence;
      }
      continue;
    }

    // Long sentence: split smoothly on natural comma/clause pauses
    pushCurrent();
    const parts = sentence
      .split(/(?<=[,،;:])\s+/)
      .map((p) => p.trim())
      .filter(Boolean);
    for (const part of parts) {
      if (part.length > maxLen) {
        const words = part.split(/\s+/);
        let slice = "";
        for (const w of words) {
          if ((slice + " " + w).trim().length > maxLen && slice) {
            chunks.push(slice.trim());
            slice = w;
          } else {
            slice = slice ? `${slice} ${w}` : w;
          }
        }
        if (slice.trim()) chunks.push(slice.trim());
      } else if ((current + " " + part).trim().length <= maxLen) {
        current = current ? `${current} ${part}` : part;
      } else {
        pushCurrent();
        current = part;
      }
    }
    pushCurrent();
  }
  pushCurrent();
  return chunks;
}

export function isRomanUrduText(text: string): boolean {
  if (!text || /[\u0600-\u06FF\u0900-\u097F]/.test(text)) return false;
  const strong = text.match(new RegExp(ROMAN_URDU_MARKERS.source, "gi")) || [];
  if (strong.length >= 2) return true;
  const soft = text.match(new RegExp(ROMAN_URDU_SOFT_MARKERS.source, "gi")) || [];
  if (strong.length === 1 && (soft.length >= 1 || text.trim().split(/\s+/).length <= 7)) {
    return true;
  }
  if (strong.length === 0 && soft.length >= 3) {
    const hasEnglishGrammar =
      /\b(the|is|are|was|were|what|who|where|when|why|how|please|could|would|should|with|from|this|that)\b/i.test(
        text
      );
    if (!hasEnglishGrammar) return true;
  }
  return false;
}

// Keep exported helper for any existing callers; returns Urdu-script normalized speech
export function normalizeRomanUrduForTts(text: string): string {
  return formatTextForNaturalSpeech(text, { isRomanUrdu: true });
}

export function detectTtsLanguage(
  text: string,
  preferredLang: VoiceLang = "auto"
): { lang: string; isRomanUrdu: boolean } {
  if (preferredLang === "en-PK") {
    return { lang: "ur-PK", isRomanUrdu: true };
  }
  if (preferredLang === "ur-PK") {
    return { lang: "ur-PK", isRomanUrdu: isRomanUrduText(text) };
  }
  if (preferredLang !== "auto") {
    return { lang: preferredLang, isRomanUrdu: false };
  }

  // Script-based detection for instant accuracy
  if (/[\u0900-\u097F]/.test(text)) return { lang: "hi-IN", isRomanUrdu: false };
  if (/[\u0980-\u09FF]/.test(text)) return { lang: "bn-BD", isRomanUrdu: false };
  if (/[\u0A00-\u0A7F]/.test(text)) return { lang: "pa-IN", isRomanUrdu: false };
  if (/[\u3040-\u30FF]/.test(text)) return { lang: "ja-JP", isRomanUrdu: false };
  if (/[\uAC00-\uD7AF]/.test(text)) return { lang: "ko-KR", isRomanUrdu: false };
  if (/[\u4E00-\u9FFF]/.test(text)) return { lang: "zh-CN", isRomanUrdu: false };
  if (/[\u0400-\u04FF]/.test(text)) return { lang: "ru-RU", isRomanUrdu: false };
  if (/[\u0600-\u06FF]/.test(text)) {
    // Distinguish Urdu vs Persian vs Arabic
    if (/[ٹڈڑںےۓہھ]/.test(text)) return { lang: "ur-PK", isRomanUrdu: false };
    if (/[پچژگ]/.test(text) && !/[ٹڈڑںے]/.test(text)) return { lang: "fa-IR", isRomanUrdu: false };
    return { lang: "ar-SA", isRomanUrdu: false };
  }
  if (/[ğşıİĞŞ]/.test(text)) return { lang: "tr-TR", isRomanUrdu: false };
  if (isRomanUrduText(text)) return { lang: "ur-PK", isRomanUrdu: true };
  if (/[áéíóúñ¿¡]/i.test(text)) return { lang: "es-ES", isRomanUrdu: false };
  if (/[àâçéèêëîïôùûüÿœ]/i.test(text)) return { lang: "fr-FR", isRomanUrdu: false };
  if (/[äöüß]/i.test(text)) return { lang: "de-DE", isRomanUrdu: false };
  return { lang: "en-US", isRomanUrdu: false };
}

export const DEFAULT_URDU_VOICE_RATE = 0.9;
export const DEFAULT_ENGLISH_VOICE_RATE = 1.0;

export function getVoicePreset(
  voiceType: VoiceType,
  baseRate?: number,
  options: { isUrduOrRomanUrdu?: boolean; voiceRateCustomized?: boolean } = {}
): { pitch: number; rate: number } {
  const isUrdu = Boolean(options.isUrduOrRomanUrdu);
  const rawRate = Number(baseRate);
  const hasExplicitRate = Number.isFinite(rawRate) && rawRate > 0;
  // Use natural warm 0.9x pace for Urdu/Roman Urdu by default, while keeping English at 1.0x unless user customized speed
  const resolvedBase = isUrdu
    ? options.voiceRateCustomized && hasExplicitRate
      ? rawRate
      : DEFAULT_URDU_VOICE_RATE
    : options.voiceRateCustomized && hasExplicitRate
    ? rawRate
    : DEFAULT_ENGLISH_VOICE_RATE;

  const safeBase = Math.min(1.6, Math.max(0.6, resolvedBase));
  switch (voiceType) {
    case "child":
      return {
        pitch: 1.25,
        rate: Math.min(1.45, Number((safeBase * 0.96).toFixed(2))),
      };
    case "woman":
      return {
        pitch: 1.05,
        rate: Number(safeBase.toFixed(2)),
      };
    case "man":
      return {
        pitch: 0.9,
        rate: Number(safeBase.toFixed(2)),
      };
    case "default":
    default:
      return {
        pitch: 1.03,
        rate: Number(safeBase.toFixed(2)),
      };
  }
}

const FEMALE_HINT =
  /\b(female|woman|girl|samantha|victoria|zira|karen|moira|tessa|fiona|veena|lekha|priya|aditi|heera|uzma|saima|aria|jenny|ava|emma|sofia|amelie|anna|katya|milena|kyoko|yuna|susan|hazel|libby|sonia|natasha|swara|noor|salma|neerja|kajal|kavya|isha|kalpana|raveena)\b/i;

const MALE_HINT =
  /\b(male|man|boy|daniel|david|alex|rishi|asad|salman|mark|george|ryan|guy|andrew|brian|christopher|eric|liam|thomas|oliver|pablo|jorge|yuri|otoya|reed|aaron|madhur|kalim|prabhat)\b/i;

const NATURAL_VOICE_HINT =
  /\b(neural|natural|online|google|wavenet|studio|journey|enhanced|premium|siri)\b/i;

const FRIENDLY_NAMES_HINT =
  /\b(aria|jenny|ava|sonia|libby|samantha|uzma|asad|swara|neerja|madhur|daniel|natasha|ryan|heera|kajal)\b/i;

const ROBOTIC_VOICE_HINT =
  /\b(espeak|festival|fred|albert|bad news|good news|trinoids|zarvox|whisper|cellos|bubbles|boing|pipe organ)\b/i;

function normVoiceLang(lang: string): string {
  return (lang || "").toLowerCase().replace(/_/g, "-").trim();
}

function scoreNaturalFriendlyVoice<T extends SpeechVoiceLike>(
  v: T,
  voiceType: VoiceType
): number {
  const isGoogle = /\bgoogle\b/i.test(v.name);
  const isMicrosoftNatural =
    /\bmicrosoft\b/i.test(v.name) && /\b(natural|neural|online)\b/i.test(v.name);

  let quality = 0;
  if (isGoogle || isMicrosoftNatural) quality += 180;
  else if (NATURAL_VOICE_HINT.test(v.name)) quality += 95;
  if (FRIENDLY_NAMES_HINT.test(v.name)) quality += 24;
  if (ROBOTIC_VOICE_HINT.test(v.name)) quality -= 250;

  let genderScore = 0;
  if (voiceType === "woman" || voiceType === "child") {
    if (FEMALE_HINT.test(v.name)) genderScore = 40;
    else if (MALE_HINT.test(v.name)) genderScore = -25;
  } else if (voiceType === "man") {
    if (MALE_HINT.test(v.name)) genderScore = 40;
    else if (FEMALE_HINT.test(v.name)) genderScore = -25;
  } else {
    // Default prefers friendly female voice first, then friendly named voices
    if (FEMALE_HINT.test(v.name)) genderScore = 24;
    else if (MALE_HINT.test(v.name)) genderScore = 8;
  }

  return quality + genderScore + (v.default ? 3 : 0);
}

export interface UrduVoiceResolution<T extends SpeechVoiceLike = SpeechVoiceLike> {
  tier: 0 | 1 | 2 | 3; // 0 = ur-PK/ur, 1 = hi-IN, 2 = en-PK/en-IN/en-GB/en-US, 3 = empty voice list default
  voice: T | null;
  lang: string;
  useRomanText: boolean;
  fallbackReason?: "hindi-fallback" | "english-fallback" | "no-voices";
}

export function resolveUrduPlaybackPlan<T extends SpeechVoiceLike>(
  voices: T[],
  voiceType: VoiceType,
  minTier: 0 | 1 | 2 | 3 = 0
): UrduVoiceResolution<T> {
  // Tier 0: Genuine Urdu voice (Google Urdu / Microsoft Natural ur-PK > ur-PK > any ur)
  if (minTier <= 0) {
    let bestUr: T | null = null;
    let bestUrScore = -Infinity;
    for (const v of voices) {
      const vl = normVoiceLang(v.lang);
      const isUrPk = vl === "ur-pk";
      const isAnyUr = vl === "ur" || vl.startsWith("ur-");
      if (!isUrPk && !isAnyUr) continue;

      const isGoogle = /\bgoogle\b/i.test(v.name);
      const isMicrosoftNatural =
        /\bmicrosoft\b/i.test(v.name) && /\b(natural|neural|online)\b/i.test(v.name);
      const tierBase =
        isGoogle || isMicrosoftNatural
          ? 4000 + (isUrPk ? 400 : 0) + (isGoogle ? 120 : 80)
          : isUrPk
          ? 2000
          : 1000;
      const total = tierBase + scoreNaturalFriendlyVoice(v, voiceType);
      if (total > bestUrScore) {
        bestUrScore = total;
        bestUr = v;
      }
    }
    if (bestUr) {
      return {
        tier: 0,
        voice: bestUr,
        lang: "ur-PK",
        useRomanText: false,
      };
    }
    // Cold-start browser where getVoices() hasn't populated yet: try ur-PK immediately,
    // and rely on onerror / 1.2s onstart watchdog to fall back ONCE if ur-PK is absent.
    if (voices.length === 0) {
      return {
        tier: 0,
        voice: null,
        lang: "ur-PK",
        useRomanText: false,
      };
    }
  }

  // Tier 1: Hindi voice (hi-IN / hi) reading Latin Roman Urdu cleanly
  if (minTier <= 1) {
    let bestHi: T | null = null;
    let bestHiScore = -Infinity;
    for (const v of voices) {
      const vl = normVoiceLang(v.lang);
      const isHiIn = vl === "hi-in";
      const isAnyHi = vl === "hi" || vl.startsWith("hi-");
      if (!isHiIn && !isAnyHi) continue;
      const total = (isHiIn ? 300 : 150) + scoreNaturalFriendlyVoice(v, voiceType);
      if (total > bestHiScore) {
        bestHiScore = total;
        bestHi = v;
      }
    }
    if (bestHi) {
      return {
        tier: 1,
        voice: bestHi,
        lang: bestHi.lang || "hi-IN",
        useRomanText: true,
        fallbackReason: "hindi-fallback",
      };
    }
  }

  // Tier 2: Best English natural voice (en-PK > en-IN > en-GB > en-US > en* > any voice)
  if (minTier <= 2 && voices.length > 0) {
    const enPriority = ["en-pk", "en-in", "en-gb", "en-us", "en"];
    let bestEn: T | null = null;
    let bestEnScore = -Infinity;

    for (const v of voices) {
      const vl = normVoiceLang(v.lang);
      let langRank = 0;
      for (let i = 0; i < enPriority.length; i++) {
        const want = enPriority[i];
        if (vl === want || vl.startsWith(want + "-") || (want === "en" && vl.startsWith("en"))) {
          langRank = (enPriority.length - i) * 1000;
          break;
        }
      }
      // Still allow non-en fallback if a device somehow has neither ur, hi, nor en
      const total = (langRank || 50) + scoreNaturalFriendlyVoice(v, voiceType);
      if (total > bestEnScore) {
        bestEnScore = total;
        bestEn = v;
      }
    }
    if (bestEn) {
      return {
        tier: 2,
        voice: bestEn,
        lang: bestEn.lang || "en-US",
        useRomanText: true,
        fallbackReason: "english-fallback",
      };
    }
  }

  // Tier 3: Empty voice list after retry -> safe English Latin fallback (NEVER ur-PK without voice)
  return {
    tier: 3,
    voice: null,
    lang: "en-US",
    useRomanText: true,
    fallbackReason: "no-voices",
  };
}

export function selectBestVoice<T extends SpeechVoiceLike>(
  voices: T[],
  targetLang: string,
  voiceType: VoiceType,
  isRomanUrdu = false
): T | null {
  if (!voices.length) return null;
  const target = normVoiceLang(targetLang);
  const prefix = target.split("-")[0];

  // Guaranteed-speech chain for Urdu / Roman Urdu: ur-PK/ur -> hi-IN -> en-PK/en-IN/en-GB/en-US
  if (isRomanUrdu || prefix === "ur") {
    return resolveUrduPlaybackPlan(voices, voiceType, 0).voice;
  }

  // Standard non-Urdu voice matching (English, Arabic, Spanish, etc.)
  const langOrder = [target, prefix, "en-us", "en-gb", "en"];

  const scoreVoice = (v: T): number => {
    const vl = normVoiceLang(v.lang);
    let langScore = 0;
    for (let i = 0; i < langOrder.length; i++) {
      const want = langOrder[i];
      if (vl === want || vl.startsWith(want + "-") || (want.length === 2 && vl.startsWith(want))) {
        langScore = (langOrder.length - i) * 1000;
        break;
      }
    }
    if (langScore === 0) return -1;

    return langScore + scoreNaturalFriendlyVoice(v, voiceType);
  };

  let best: T | null = null;
  let bestScore = -Infinity;
  for (const v of voices) {
    const s = scoreVoice(v);
    if (s > bestScore) {
      bestScore = s;
      best = v;
    }
  }
  return best ?? voices[0];
}

export interface PreparedSpeech {
  text: string;
  chunks: string[];
  romanText: string;
  originalChunks: string[];
  lang: string;
  isRomanUrdu: boolean;
  isUrduScript: boolean;
}

export function prepareTextForSpeech(
  rawText: string,
  preferredLang: VoiceLang = "auto"
): PreparedSpeech {
  const { lang, isRomanUrdu } = detectTtsLanguage(rawText, preferredLang);
  const isUrduScript = !isRomanUrdu && lang.toLowerCase().startsWith("ur");
  const formatted = formatTextForNaturalSpeech(rawText, {
    isRomanUrdu,
    isUrduScript,
  }).slice(0, 3600);
  const finalLang = isRomanUrdu || isUrduScript ? "ur-PK" : lang;
  const chunks = splitSpeechChunks(formatted, 190);

  const romanText =
    isRomanUrdu || isUrduScript
      ? formatTextForNaturalSpeech(rawText, {
          preserveLatinRomanUrdu: true,
        }).slice(0, 3600)
      : formatted;
  const originalChunks =
    romanText === formatted ? chunks : splitSpeechChunks(romanText, 190);

  return {
    text: formatted,
    chunks,
    romanText,
    originalChunks: originalChunks.length > 0 ? originalChunks : chunks,
    lang: finalLang,
    isRomanUrdu,
    isUrduScript,
  };
}

export const DEFAULT_CLOUD_VOICE_RATE = 1.0;

export function getCloudVoiceName(voiceType: VoiceType = "default"): "Kore" | "Charon" | "Leda" {
  switch (voiceType) {
    case "man":
      return "Charon";
    case "child":
      return "Leda";
    case "woman":
    case "default":
    default:
      return "Kore";
  }
}

export function getCloudPlaybackRate(
  baseRate?: number,
  voiceRateCustomized?: boolean
): number {
  if (!voiceRateCustomized) return DEFAULT_CLOUD_VOICE_RATE;
  const raw = Number(baseRate);
  if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_CLOUD_VOICE_RATE;
  return Number(Math.min(1.15, Math.max(0.8, raw)).toFixed(2));
}

export interface PreparedCloudSpeech {
  text: string;
  chunks: string[];
  lang: string;
  isRomanUrdu: boolean;
}

export function prepareCloudSpeechChunks(
  rawText: string,
  preferredLang: VoiceLang = "auto",
  maxChunkLen = 750
): PreparedCloudSpeech {
  const { lang, isRomanUrdu } = detectTtsLanguage(rawText, preferredLang);
  // Send ORIGINAL Roman Urdu (no Urdu-script transliteration) so Gemini pronounces it naturally
  const cleanText = formatTextForNaturalSpeech(rawText, {
    preserveLatinRomanUrdu: true,
  });
  const chunks = splitSpeechChunks(cleanText, maxChunkLen);
  return {
    text: cleanText,
    chunks,
    lang: isRomanUrdu ? "ur-PK" : lang,
    isRomanUrdu,
  };
}

export interface SpeechPlaybackInfo {
  source: "cloud" | "browser";
  voiceName?: string;
}

export interface SpeakOmniOptions {
  voiceLang: VoiceLang;
  voiceType: VoiceType;
  voiceRate?: number;
  instant?: boolean;
  voiceRateCustomized?: boolean;
  onStart?: (info: SpeechPlaybackInfo) => void;
  onEnd?: () => void;
  onError?: () => void;
  onCancel?: () => void;
}

let activePlaybackId = 0;
let activeUtterance: SpeechSynthesisUtterance | null = null;
let activeOnCancel: (() => void) | null = null;
let activeSpeakTimer: ReturnType<typeof setTimeout> | null = null;
let activeStartWatchdog: ReturnType<typeof setTimeout> | null = null;
let activeVoicesCleanup: (() => void) | null = null;
let activeAudioEl: HTMLAudioElement | null = null;
const activeFetchControllers = new Set<AbortController>();
const activeObjectUrls = new Set<string>();
let lastCancelAt = 0;

// Pre-warm Chrome/Safari voice list silently so fallback voices are ready if needed
if (typeof window !== "undefined" && "speechSynthesis" in window) {
  try {
    window.speechSynthesis.getVoices();
  } catch {
    // ignore
  }
}

function releaseActiveAudio(): void {
  if (activeAudioEl) {
    try {
      activeAudioEl.onended = null;
      activeAudioEl.onerror = null;
      activeAudioEl.onplay = null;
      activeAudioEl.pause();
      activeAudioEl.currentTime = 0;
      activeAudioEl.removeAttribute?.("src");
      activeAudioEl.src = "";
    } catch {
      // ignore
    }
    activeAudioEl = null;
  }
  for (const url of activeObjectUrls) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  }
  activeObjectUrls.clear();
  for (const ctrl of activeFetchControllers) {
    try {
      ctrl.abort();
    } catch {
      // ignore
    }
  }
  activeFetchControllers.clear();
}

function clearPlaybackResources(): void {
  if (activeSpeakTimer) {
    clearTimeout(activeSpeakTimer);
    activeSpeakTimer = null;
  }
  if (activeStartWatchdog) {
    clearTimeout(activeStartWatchdog);
    activeStartWatchdog = null;
  }
  if (activeVoicesCleanup) {
    activeVoicesCleanup();
    activeVoicesCleanup = null;
  }
  releaseActiveAudio();
  activeUtterance = null;
}

function safeGetVoices(): SpeechSynthesisVoice[] {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return [];
  try {
    return window.speechSynthesis.getVoices() || [];
  } catch {
    return [];
  }
}

function safeCancelSynthesis(): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  lastCancelAt = Date.now();
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}

export function speakOmniText(rawText: string, options: SpeakOmniOptions): boolean {
  const cloudPrepared = prepareCloudSpeechChunks(rawText, options.voiceLang, options.instant ? 90 : 420);
  if (!cloudPrepared.chunks.length) {
    options.onEnd?.();
    return false;
  }

  // Cancel any prior cloud or browser playback cleanly
  const prevCancel = activeOnCancel;
  activeOnCancel = null;
  clearPlaybackResources();
  const playbackId = ++activePlaybackId;
  prevCancel?.();

  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    const synth = window.speechSynthesis;
    if (synth.speaking || synth.pending) {
      safeCancelSynthesis();
    }
  }

  let settled = false;
  let notifiedStart = false;

  activeOnCancel = () => {
    settled = true;
    options.onCancel?.();
  };

  const notifyStart = (info: SpeechPlaybackInfo) => {
    if (settled || playbackId !== activePlaybackId || notifiedStart) return;
    notifiedStart = true;
    options.onStart?.(info);
  };

  const finishSuccess = () => {
    if (settled || playbackId !== activePlaybackId) return;
    settled = true;
    activeOnCancel = null;
    clearPlaybackResources();
    options.onEnd?.();
  };

  const finishError = () => {
    if (settled || playbackId !== activePlaybackId) return;
    settled = true;
    activeOnCancel = null;
    clearPlaybackResources();
    options.onError?.();
  };

  // --- Fallback: Browser SpeechSynthesis chain (Urdu -> Hindi Roman -> English Roman) ---
  const startBrowserFallback = (fallbackRawText: string) => {
    if (settled || playbackId !== activePlaybackId) return;
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      finishError();
      return;
    }

    const prepared = prepareTextForSpeech(fallbackRawText, options.voiceLang);
    if (!prepared.chunks.length && !prepared.originalChunks.length) {
      finishSuccess();
      return;
    }

    const synth = window.speechSynthesis;
    const wasBusy =
      Boolean(synth.speaking) ||
      Boolean(synth.pending) ||
      Date.now() - lastCancelAt < 75;

    if (synth.speaking || synth.pending) {
      safeCancelSynthesis();
    }

    const isUrduPlayback =
      prepared.isRomanUrdu ||
      prepared.isUrduScript ||
      prepared.lang.toLowerCase().startsWith("ur");

    const preset = getVoicePreset(options.voiceType, options.voiceRate, {
      isUrduOrRomanUrdu: isUrduPlayback,
      voiceRateCustomized: options.voiceRateCustomized,
    });

    let utterToken = 0;
    let fallbackRetried = false;
    let latestVoices = safeGetVoices();

    const handleVoicesChanged = () => {
      latestVoices = safeGetVoices();
    };
    try {
      if (typeof synth.addEventListener === "function") {
        synth.addEventListener("voiceschanged", handleVoicesChanged);
        activeVoicesCleanup = () => {
          try {
            synth.removeEventListener("voiceschanged", handleVoicesChanged);
          } catch {
            // ignore
          }
        };
      }
    } catch {
      // ignore
    }

    const startPlaybackWithTier = (minTier: 0 | 1 | 2 | 3, delayMs: number) => {
      if (settled || playbackId !== activePlaybackId) return;

      const currentVoices = safeGetVoices();
      if (currentVoices.length > 0) latestVoices = currentVoices;

      let activeVoice: SpeechSynthesisVoice | null = null;
      let activeLang = prepared.lang;
      let activeChunks = prepared.chunks;
      let resolvedTier: 0 | 1 | 2 | 3 = minTier;

      if (isUrduPlayback) {
        const plan = resolveUrduPlaybackPlan(latestVoices, options.voiceType, minTier);
        resolvedTier = plan.tier;
        activeVoice = plan.voice;
        activeLang = plan.lang;
        activeChunks = plan.useRomanText ? prepared.originalChunks : prepared.chunks;
      } else if (minTier === 0) {
        activeVoice = selectBestVoice(latestVoices, prepared.lang, options.voiceType, false);
        activeLang = activeVoice?.lang || prepared.lang;
        activeChunks = prepared.chunks;
      } else {
        activeVoice = null;
        activeLang = "en-US";
        activeChunks = prepared.originalChunks;
      }

      if (!activeChunks.length) {
        finishSuccess();
        return;
      }

      let idx = 0;

      const triggerFallbackRetry = () => {
        if (settled || playbackId !== activePlaybackId) return;
        if (fallbackRetried) {
          finishError();
          return;
        }
        fallbackRetried = true;
        utterToken++;
        if (activeStartWatchdog) {
          clearTimeout(activeStartWatchdog);
          activeStartWatchdog = null;
        }
        safeCancelSynthesis();
        const nextTier = (resolvedTier >= 3 ? 3 : resolvedTier + 1) as 0 | 1 | 2 | 3;
        startPlaybackWithTier(nextTier, 65);
      };

      const speakNextChunk = () => {
        if (settled || playbackId !== activePlaybackId) return;
        if (idx >= activeChunks.length) {
          finishSuccess();
          return;
        }

        const chunkIdx = idx++;
        const chunkText = activeChunks[chunkIdx];
        const currentToken = ++utterToken;
        let chunkStarted = false;

        if (chunkIdx > 0 && latestVoices.length > 0 && !activeVoice) {
          if (isUrduPlayback) {
            const refreshed = resolveUrduPlaybackPlan(latestVoices, options.voiceType, resolvedTier);
            if (refreshed.tier === resolvedTier && refreshed.voice) {
              activeVoice = refreshed.voice;
              activeLang = refreshed.lang;
            }
          } else {
            activeVoice = selectBestVoice(latestVoices, prepared.lang, options.voiceType, false);
          }
        }

        const utter = new SpeechSynthesisUtterance(chunkText);
        if (activeVoice) {
          utter.voice = activeVoice;
          utter.lang = resolvedTier === 0 && isUrduPlayback ? "ur-PK" : activeVoice.lang || activeLang;
        } else {
          utter.lang = activeLang;
        }
        utter.volume = 1;
        utter.pitch = preset.pitch;
        utter.rate = preset.rate;

        activeUtterance = utter;

        if (activeStartWatchdog) {
          clearTimeout(activeStartWatchdog);
          activeStartWatchdog = null;
        }
        if (chunkIdx === 0 && !fallbackRetried) {
          activeStartWatchdog = setTimeout(() => {
            if (
              !settled &&
              playbackId === activePlaybackId &&
              currentToken === utterToken &&
              !chunkStarted
            ) {
              triggerFallbackRetry();
            }
          }, 1200);
        }

        utter.onstart = () => {
          if (settled || playbackId !== activePlaybackId || currentToken !== utterToken) return;
          chunkStarted = true;
          if (activeStartWatchdog) {
            clearTimeout(activeStartWatchdog);
            activeStartWatchdog = null;
          }
          notifyStart({
            source: "browser",
            voiceName: activeVoice?.name || utter.lang,
          });
        };

        utter.onend = () => {
          if (settled || playbackId !== activePlaybackId || currentToken !== utterToken) return;
          if (activeStartWatchdog) {
            clearTimeout(activeStartWatchdog);
            activeStartWatchdog = null;
          }
          speakNextChunk();
        };

        utter.onerror = (ev?: { error?: string }) => {
          if (settled || playbackId !== activePlaybackId || currentToken !== utterToken) return;
          if (activeStartWatchdog) {
            clearTimeout(activeStartWatchdog);
            activeStartWatchdog = null;
          }
          const errCode = (ev?.error || "").toLowerCase();
          if (errCode === "canceled" || errCode === "interrupted") {
            return;
          }
          const recoverable =
            errCode === "language-unavailable" ||
            errCode === "voice-unavailable" ||
            errCode === "synthesis-failed" ||
            errCode === "synthesis-unavailable" ||
            !chunkStarted;
          if (recoverable && !fallbackRetried) {
            triggerFallbackRetry();
            return;
          }
          finishError();
        };

        try {
          synth.resume?.();
          synth.speak(utter);
        } catch {
          if (!fallbackRetried) {
            triggerFallbackRetry();
          } else {
            finishError();
          }
        }
      };

      if (delayMs > 0) {
        activeSpeakTimer = setTimeout(() => {
          activeSpeakTimer = null;
          speakNextChunk();
        }, delayMs);
      } else {
        speakNextChunk();
      }
    };

    startPlaybackWithTier(0, wasBusy ? 60 : 0);
  };

  // --- Primary: Cloud TTS (/api/tts) with prefetching & seamless browser fallback ---
  const canUseCloudAudio =
    typeof fetch === "function" &&
    typeof Audio !== "undefined" &&
    typeof URL !== "undefined" &&
    typeof URL.createObjectURL === "function";

  if (options.instant || !canUseCloudAudio) {
    startBrowserFallback(rawText);
    return true;
  }

  // Create Audio element synchronously during click gesture for reliable Safari/Chrome playback
  const audioEl = new Audio(); audioEl.muted = false; audioEl.volume = 1; try { audioEl.src = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA="; void audioEl.play().catch(() => undefined); } catch { /* gesture unlock is best-effort */ }
  activeAudioEl = audioEl;
  const cloudRate = getCloudPlaybackRate(options.voiceRate, options.voiceRateCustomized);
  const voiceType = options.voiceType || "default";
  const defaultVoiceName = getCloudVoiceName(voiceType);
  const chunkPromises = new Map<number, Promise<{ blob: Blob; voiceName: string }>>();

  const fetchChunkAudio = (idx: number): Promise<{ blob: Blob; voiceName: string }> => {
    const cached = chunkPromises.get(idx);
    if (cached) return cached;

    const promise = (async () => {
      const ctrl = new AbortController();
      activeFetchControllers.add(ctrl);
      const timer = setTimeout(() => ctrl.abort(), options.instant && idx === 0 ? 2500 : 16000);
      try {
        const resp = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: ctrl.signal,
          body: JSON.stringify({
            text: cloudPrepared.chunks[idx],
            language: cloudPrepared.lang,
            voiceType,
          }),
        });
        if (!resp.ok) {
          throw new Error(`Cloud TTS HTTP ${resp.status}`);
        }
        const contentType = (resp.headers.get("content-type") || "").toLowerCase();
        if (contentType && !contentType.includes("audio/")) {
          throw new Error(`Unexpected TTS content-type: ${contentType}`);
        }
        const blob = await resp.blob();
        if (!blob || blob.size <= 44) {
          throw new Error("Empty cloud TTS audio");
        }
        const voiceName = resp.headers.get("X-Omni-TTS-Voice") || defaultVoiceName;
        return { blob, voiceName };
      } finally {
        clearTimeout(timer);
        activeFetchControllers.delete(ctrl);
      }
    })();

    chunkPromises.set(idx, promise);
    return promise;
  };

  const playBlobOnAudio = (blob: Blob, voiceName: string): Promise<void> =>
    new Promise((resolve, reject) => {
      if (settled || playbackId !== activePlaybackId) {
        reject(new Error("aborted"));
        return;
      }

      const objectUrl = URL.createObjectURL(blob);
      activeObjectUrls.add(objectUrl);
      let chunkDone = false;

      const cleanupUrl = () => {
        if (activeObjectUrls.has(objectUrl)) {
          activeObjectUrls.delete(objectUrl);
          try {
            URL.revokeObjectURL(objectUrl);
          } catch {
            // ignore
          }
        }
      };

      const finishChunk = () => {
        if (chunkDone) return;
        chunkDone = true;
        audioEl.onended = null;
        audioEl.onerror = null;
        audioEl.onplay = null;
        cleanupUrl();
        resolve();
      };

      const failChunk = (reason: unknown) => {
        if (chunkDone) return;
        chunkDone = true;
        audioEl.onended = null;
        audioEl.onerror = null;
        audioEl.onplay = null;
        cleanupUrl();
        reject(reason instanceof Error ? reason : new Error(String(reason || "Audio error")));
      };

      audioEl.onplay = () => {
        if (!settled && playbackId === activePlaybackId) {
          notifyStart({ source: "cloud", voiceName });
        }
      };
      audioEl.onended = () => finishChunk();
      audioEl.onerror = () => failChunk(new Error("Audio element playback error"));

      try {
        audioEl.src = objectUrl;
        audioEl.defaultPlaybackRate = cloudRate;
        audioEl.playbackRate = cloudRate;
        audioEl.volume = 1;
        const playResult = audioEl.play();
        if (playResult && typeof (playResult as Promise<void>).then === "function") {
          (playResult as Promise<void>)
            .then(() => {
              if (!settled && playbackId === activePlaybackId) {
                notifyStart({ source: "cloud", voiceName });
              }
            })
            .catch((err) => failChunk(err));
        } else {
          notifyStart({ source: "cloud", voiceName });
        }
      } catch (err) {
        failChunk(err);
      }
    });

  void (async () => {
    let currentIndex = 0;
    try {
      for (currentIndex = 0; currentIndex < cloudPrepared.chunks.length; currentIndex++) {
        if (settled || playbackId !== activePlaybackId) return;
        const { blob, voiceName } = await fetchChunkAudio(currentIndex);
        if (settled || playbackId !== activePlaybackId) return;
        // Prefetch next chunk cleanly while current chunk plays
        if (currentIndex + 1 < cloudPrepared.chunks.length) {
          void fetchChunkAudio(currentIndex + 1).catch(() => {
            // handled if/when awaited
          });
        }
        await playBlobOnAudio(blob, voiceName);
      }
      finishSuccess();
    } catch {
      if (settled || playbackId !== activePlaybackId) return;
      releaseActiveAudio();
      const remainingText =
        currentIndex === 0
          ? rawText
          : cloudPrepared.chunks.slice(currentIndex).join(" ");
      startBrowserFallback(remainingText);
    }
  })();

  return true;
}

export function stopOmniSpeech(): void {
  const prevCancel = activeOnCancel;
  activeOnCancel = null;
  activePlaybackId++;
  clearPlaybackResources();
  safeCancelSynthesis();
  prevCancel?.();
}



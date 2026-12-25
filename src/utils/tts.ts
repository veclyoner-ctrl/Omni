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
  options: { isRomanUrdu?: boolean; isUrduScript?: boolean } = {}
): string {
  const isRu = Boolean(options.isRomanUrdu);
  const isUrduCtx = isRu || Boolean(options.isUrduScript);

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

export const DEFAULT_URDU_VOICE_RATE = 0.85;
export const DEFAULT_ENGLISH_VOICE_RATE = 1.0;

export function getVoicePreset(
  voiceType: VoiceType,
  baseRate?: number,
  options: { isUrduOrRomanUrdu?: boolean; voiceRateCustomized?: boolean } = {}
): { pitch: number; rate: number } {
  const isUrdu = Boolean(options.isUrduOrRomanUrdu);
  const rawRate = Number(baseRate);
  const hasExplicitRate = Number.isFinite(rawRate) && rawRate > 0;
  // Use slow clear 0.85x pace for Urdu/Roman Urdu by default, while keeping English at natural 1.0x unless user customized speed
  const resolvedBase = isUrdu
    ? hasExplicitRate
      ? rawRate
      : DEFAULT_URDU_VOICE_RATE
    : options.voiceRateCustomized && hasExplicitRate
    ? rawRate
    : DEFAULT_ENGLISH_VOICE_RATE;

  const safeBase = Math.min(1.6, Math.max(0.6, resolvedBase));
  switch (voiceType) {
    case "child":
      return {
        pitch: 1.28,
        rate: Math.min(1.45, Number((safeBase * 0.96).toFixed(2))),
      };
    case "woman":
      return {
        pitch: isUrdu ? 1.04 : 1.08,
        rate: Number(safeBase.toFixed(2)),
      };
    case "man":
      return {
        pitch: 0.88,
        rate: Number(safeBase.toFixed(2)),
      };
    case "default":
    default:
      return {
        pitch: 1.0,
        rate: Number(safeBase.toFixed(2)),
      };
  }
}

const FEMALE_HINT =
  /\b(female|woman|girl|samantha|victoria|zira|karen|moira|tessa|fiona|veena|lekha|priya|aditi|heera|uzma|saima|aria|jenny|ava|emma|sofia|amelie|anna|katya|milena|kyoko|yuna|susan|hazel|libby|sonia|natasha|swara|noor|salma)\b/i;

const MALE_HINT =
  /\b(male|man|boy|daniel|david|alex|rishi|asad|salman|mark|george|ryan|guy|andrew|brian|christopher|eric|liam|thomas|oliver|pablo|jorge|yuri|otoya|reed|aaron|madhur|kalim)\b/i;

const NATURAL_VOICE_HINT =
  /\b(neural|natural|online|google|wavenet|studio|journey|enhanced|premium|siri)\b/i;

const FRIENDLY_NAMES_HINT =
  /\b(aria|jenny|ava|sonia|libby|samantha|uzma|asad|swara|madhur|daniel|natasha|ryan)\b/i;

const ROBOTIC_VOICE_HINT =
  /\b(espeak|festival|fred|albert|bad news|good news|trinoids|zarvox|whisper|cellos|bubbles|boing|pipe organ)\b/i;

export function selectBestVoice<T extends SpeechVoiceLike>(
  voices: T[],
  targetLang: string,
  voiceType: VoiceType,
  isRomanUrdu = false
): T | null {
  if (!voices.length) return null;
  const norm = (s: string) => s.toLowerCase().replace(/_/g, "-").trim();
  const target = norm(targetLang);
  const prefix = target.split("-")[0];

  // Strict Urdu voice path: NEVER fall back to English or Hindi voices for Urdu / Roman Urdu
  if (isRomanUrdu || prefix === "ur") {
    const scoreUrduVoice = (v: T): number => {
      const vl = norm(v.lang);
      const isUrPk = vl === "ur-pk";
      const isAnyUr = vl === "ur" || vl.startsWith("ur-");
      if (!isUrPk && !isAnyUr) return -1;

      const isGoogle = /\bgoogle\b/i.test(v.name);
      const isMicrosoftNatural =
        /\bmicrosoft\b/i.test(v.name) && /\b(natural|neural|online)\b/i.test(v.name);
      const isPreferredEngine = isGoogle || isMicrosoftNatural;

      // Priority order:
      // 1) Google Urdu / Microsoft Natural or Neural ur-PK
      // 2) Any ur-PK voice
      // 3) Any ur voice
      let baseTier = 0;
      if (isPreferredEngine && (isUrPk || vl === "ur")) {
        baseTier = 4000 + (isUrPk ? 400 : 0) + (isGoogle ? 120 : 80);
      } else if (isUrPk) {
        baseTier = 2000 + (NATURAL_VOICE_HINT.test(v.name) ? 150 : 0);
      } else {
        baseTier = 1000 + (isPreferredEngine ? 200 : 0);
      }

      if (ROBOTIC_VOICE_HINT.test(v.name)) {
        baseTier -= 200;
      }

      let genderScore = 0;
      if (voiceType === "woman" || voiceType === "child") {
        if (FEMALE_HINT.test(v.name)) genderScore = 25;
        else if (MALE_HINT.test(v.name)) genderScore = -15;
      } else if (voiceType === "man") {
        if (MALE_HINT.test(v.name)) genderScore = 25;
        else if (FEMALE_HINT.test(v.name)) genderScore = -15;
      } else if (FRIENDLY_NAMES_HINT.test(v.name)) {
        genderScore = 8;
      }

      return baseTier + genderScore + (v.default ? 2 : 0);
    };

    let bestUr: T | null = null;
    let bestUrScore = -1;
    for (const v of voices) {
      const s = scoreUrduVoice(v);
      if (s > bestUrScore) {
        bestUrScore = s;
        bestUr = v;
      }
    }
    // Null when no Urdu voice exists -> caller sets utter.lang = 'ur-PK' with no English voice override
    return bestUr;
  }

  // Standard non-Urdu voice matching (English, Arabic, Spanish, etc.)
  const langOrder = [target, prefix, "en-us", "en-gb", "en"];

  const scoreVoice = (v: T): number => {
    const vl = norm(v.lang);
    let langScore = 0;
    for (let i = 0; i < langOrder.length; i++) {
      const want = langOrder[i];
      if (vl === want || vl.startsWith(want + "-") || (want.length === 2 && vl.startsWith(want))) {
        langScore = (langOrder.length - i) * 100;
        break;
      }
    }
    if (langScore === 0) return -1;

    let qualityScore = 0;
    if (NATURAL_VOICE_HINT.test(v.name)) qualityScore += 65;
    if (FRIENDLY_NAMES_HINT.test(v.name)) qualityScore += 18;
    if (ROBOTIC_VOICE_HINT.test(v.name)) qualityScore -= 90;

    let genderScore = 0;
    if (voiceType === "woman" || voiceType === "child") {
      if (FEMALE_HINT.test(v.name)) genderScore = 25;
      else if (MALE_HINT.test(v.name)) genderScore = -15;
    } else if (voiceType === "man") {
      if (MALE_HINT.test(v.name)) genderScore = 25;
      else if (FEMALE_HINT.test(v.name)) genderScore = -15;
    } else if (FEMALE_HINT.test(v.name) || MALE_HINT.test(v.name)) {
      genderScore = 6;
    }

    const defaultBonus = v.default ? 2 : 0;
    return langScore + qualityScore + genderScore + defaultBonus;
  };

  let best: T | null = null;
  let bestScore = -1;
  for (const v of voices) {
    const s = scoreVoice(v);
    if (s > bestScore) {
      bestScore = s;
      best = v;
    }
  }
  return best ?? voices[0];
}

export function prepareTextForSpeech(
  rawText: string,
  preferredLang: VoiceLang = "auto"
): { text: string; chunks: string[]; lang: string; isRomanUrdu: boolean; isUrduScript: boolean } {
  const { lang, isRomanUrdu } = detectTtsLanguage(rawText, preferredLang);
  const isUrduScript = !isRomanUrdu && lang.toLowerCase().startsWith("ur");
  const formatted = formatTextForNaturalSpeech(rawText, {
    isRomanUrdu,
    isUrduScript,
  }).slice(0, 3600);
  const finalLang = isRomanUrdu || isUrduScript ? "ur-PK" : lang;
  const chunks = splitSpeechChunks(formatted, 190);
  return {
    text: formatted,
    chunks,
    lang: finalLang,
    isRomanUrdu,
    isUrduScript,
  };
}

let activePlaybackId = 0;

function waitForVoices(timeoutMs = 250): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return Promise.resolve([]);
  }
  const initial = window.speechSynthesis.getVoices();
  if (initial.length > 0) return Promise.resolve(initial);
  return new Promise((resolve) => {
    let settled = false;
    const prevHandler = window.speechSynthesis.onvoiceschanged;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.speechSynthesis.onvoiceschanged = prevHandler;
      resolve(window.speechSynthesis.getVoices());
    };
    window.speechSynthesis.onvoiceschanged = finish;
    setTimeout(finish, timeoutMs);
  });
}

export function speakOmniText(
  rawText: string,
  options: {
    voiceLang: VoiceLang;
    voiceType: VoiceType;
    voiceRate?: number;
    voiceRateCustomized?: boolean;
    onEnd?: () => void;
    onError?: () => void;
  }
): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    options.onError?.();
    return false;
  }
  const { chunks, lang, isRomanUrdu, isUrduScript } = prepareTextForSpeech(
    rawText,
    options.voiceLang
  );
  if (!chunks.length) {
    options.onEnd?.();
    return false;
  }

  const playbackId = ++activePlaybackId;
  window.speechSynthesis.cancel();

  const isUrduPlayback = isRomanUrdu || isUrduScript || lang.toLowerCase().startsWith("ur");
  const preset = getVoicePreset(options.voiceType, options.voiceRate, {
    isUrduOrRomanUrdu: isUrduPlayback,
    voiceRateCustomized: options.voiceRateCustomized,
  });

  const runPlayback = (voices: SpeechSynthesisVoice[]) => {
    if (playbackId !== activePlaybackId) return;
    const picked = selectBestVoice(voices, lang, options.voiceType, isRomanUrdu);
    let idx = 0;

    const speakNextChunk = () => {
      if (playbackId !== activePlaybackId) return;
      if (idx >= chunks.length) {
        options.onEnd?.();
        return;
      }
      const chunk = chunks[idx++];
      const utter = new SpeechSynthesisUtterance(chunk);
      if (picked) {
        utter.voice = picked;
        utter.lang = isUrduPlayback ? "ur-PK" : picked.lang || lang;
      } else {
        // No matching device Urdu voice -> do not assign an English voice; keep ur-PK
        utter.lang = isUrduPlayback ? "ur-PK" : lang;
      }
      utter.pitch = preset.pitch;
      utter.rate = preset.rate;
      utter.onend = () => {
        if (playbackId !== activePlaybackId) return;
        speakNextChunk();
      };
      utter.onerror = () => {
        if (playbackId !== activePlaybackId) return;
        options.onError?.();
      };
      window.speechSynthesis.speak(utter);
    };

    speakNextChunk();
  };

  const immediateVoices = window.speechSynthesis.getVoices();
  if (immediateVoices.length > 0) {
    runPlayback(immediateVoices);
  } else {
    void waitForVoices(250).then(runPlayback);
  }
  return true;
}

export function stopOmniSpeech(): void {
  activePlaybackId++;
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

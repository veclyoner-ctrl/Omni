import type { UserAllowances } from "./utils/allowances";

export type { UserAllowances };

export type OmniModelId = "omni-0.1" | "omni-0.5" | "omni-1.2";

export type AppView =
  | "chat"
  | "images"
  | "websiteBuilder"
  | "library"
  | "plugins"
  | "tools"
  | "settings"
  | "share";

export type ColorTheme =
  | "light"
  | "dark"
  | "ocean"
  | "emerald"
  | "purple"
  | "sunset"
  | "rose";

export type VoiceLang =
  | "auto"
  | "en-US"
  | "ur-PK"
  | "en-PK"
  | "hi-IN"
  | "ar-SA"
  | "pa-PK"
  | "sd-PK"
  | "ps-AF"
  | "bn-BD"
  | "es-ES"
  | "fr-FR"
  | "de-DE"
  | "zh-CN"
  | "ja-JP"
  | "ko-KR"
  | "ru-RU"
  | "tr-TR"
  | "fa-IR";

export type VoiceType = "default" | "child" | "woman" | "man";

export type ResponseLength = "concise" | "balanced" | "detailed";

export type ReminderRecurrence = "once" | "daily" | "weekly";

export interface ReminderItem {
  id: string;
  title: string;
  dueAt: number; // next trigger timestamp in ms
  recurrence: ReminderRecurrence;
  timeOfDay: string; // HH:MM (24h local)
  weekday?: number; // 0 = Sun .. 6 = Sat (for weekly)
  timezone: string;
  enabled: boolean;
  lastTriggeredAt?: number;
  createdAt: number;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
  credits: number;
  creditSource?: "supabase" | "local-store" | "stateless-default";
  isNewUser?: boolean;
  allowances?: UserAllowances;
  createdAt: number;
}

export interface Attachment {
  id: string;
  type: "image" | "file";
  name: string;
  mimeType: string;
  dataUrl: string; // base64 data URL
  size?: number;
  extractedText?: string;
  parseNote?: string;
}

export interface McqQuestion {
  question: string;
  options: [string, string, string, string] | string[];
  correctIndex: number;
  explanation: string;
}

export interface McqSet {
  title: string;
  questions: McqQuestion[];
}

export interface MapPlaceLink {
  name: string;
  url: string;
  snippet?: string;
}

export interface MessageImage {
  dataUrl: string;
  mimeType: string;
  prompt: string;
  aspectRatio?: string;
  edited?: boolean;
  savedToLibrary?: boolean;
  provider?: string;
  model?: string;
  seed?: number;
  width?: number;
  height?: number;
  canRegenerateWithAi?: boolean;
  isInterimPreview?: boolean;
}

export interface MemoryItem {
  id: string;
  text: string;
  category: "preference" | "fact" | "goal";
  createdAt: number;
  updatedAt: number;
}

export interface WorkflowStep {
  id: string;
  title: string;
  detail?: string;
  requiresConfirmation?: boolean;
  done: boolean;
}

export interface WorkflowTemplate {
  id: string;
  name: string;
  goal: string;
  steps: WorkflowStep[];
  scheduleHint?: string;
  createdAt: number;
  updatedAt: number;
}

export interface CustomApiTool {
  id: string;
  name: string;
  description: string;
  method: "GET" | "POST" | "PUT" | "DELETE";
  url: string;
  headersJson: string;
  bodyTemplate: string;
  apiKeyLocal?: string; // stored only in browser localStorage, never committed
  enabled: boolean;
  createdAt: number;
}

export interface DataChartPoint {
  label: string;
  value: number;
}

export interface DataChartSpec {
  title: string;
  type: "bar" | "line";
  xLabel?: string;
  yLabel?: string;
  points: DataChartPoint[];
  stats?: Array<{ label: string; value: string }>;
  csvExport?: string;
  fileName?: string;
}

export interface InChatWebsiteFlow {
  step: "plan" | "design" | "content" | "build" | "preview";
  category: WebsiteCategoryId;
  prompt: string;
  answers: Partial<WebsiteWizardAnswers>;
  wizardStep?: number;
  buildMode: WebsiteBuildMode;
  project: WebsiteProject;
}

export interface IntentClarification {
  originalPrompt: string;
  options: Array<{ id: "poster" | "image" | "banner" | "website" | "chat"; label: string }>;
}

export interface ChatMessage {
  id: string;
  chatId: string;
  role: "user" | "assistant";
  content: string;
  timestamp: number;
  model?: OmniModelId;
  modelUsed?: string;
  attachments?: Attachment[];
  image?: MessageImage;
  mcq?: McqSet;
  places?: MapPlaceLink[];
  chart?: DataChartSpec;
  workflow?: WorkflowTemplate;
  showNextStepLine?: boolean;
  statusText?: string;
  loginRequired?: boolean;
  loginAction?: "image" | "edit" | "video" | "file";
  retryImagePrompt?: string;
  retryChatPrompt?: string;
  retryKind?: "image" | "video";
  isRetryingImage?: boolean;
  videoTool?: boolean;
  toolId?: string;
  toolName?: string;
  truncated?: boolean;
  truncationReasons?: string[];
  isContinuing?: boolean;
  intentClarification?: IntentClarification;
  websiteFlow?: InChatWebsiteFlow;
  incomeResearch?: WebsiteIncomeResearch;
}

export interface ChatThread {
  id: string;
  title: string;
  projectId?: string | null;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

export interface ProjectItem {
  id: string;
  name: string;
  description?: string;
  createdAt: number;
}

export type WebsiteCategoryId =
  | "business"
  | "ecommerce"
  | "portfolio"
  | "restaurant"
  | "blog"
  | "agency"
  | "saas"
  | "education"
  | "health"
  | "real-estate"
  | "travel"
  | "nonprofit"
  | "income";

export type WebsiteBuildMode = "one-go" | "phases";

export type WebsitePhaseId = "plan" | "design" | "content" | "build" | "preview";

export type WebsiteLayoutStyle =
  | "editorial-split"
  | "dark-atelier"
  | "modern-bento"
  | "classic-column"
  | "commerce-showcase";

export interface WebsiteThemeSpec {
  id: string;
  name: string;
  layoutStyle: WebsiteLayoutStyle;
  isDark: boolean;
  displayFont: string;
  bodyFont: string;
  canvas: string;
  surface: string;
  surfaceAlt: string;
  ink: string;
  mutedInk: string;
  accent: string;
  accentInk: string;
  border: string;
  radiusPx: number;
  iconSet: string[];
}

export interface WebsiteWizardAnswers {
  siteName: string;
  purpose: string;
  audience: string;
  pages: string[];
  stylePreference: string;
  colorPreference: string;
  contactEmail: string;
  contactPhone: string;
  location: string;
  monetization: string;
}

export interface WebsiteIncomeSource {
  title: string;
  url: string;
}

export interface WebsiteIncomeResearch {
  topic: string;
  summary: string;
  howItEarns: string[];
  realisticSteps: string[];
  costsAndRisks: string[];
  sources: WebsiteIncomeSource[];
  groundingMode: "google-search" | "live-web-fallback" | "ai-fallback";
  groundingLabel: string;
  researchedAt: number;
}

export interface WebsiteSectionPlan {
  id: string;
  title: string;
  goal: string;
}

export interface WebsitePlanSpec {
  siteName: string;
  tagline: string;
  valueProposition: string;
  primaryCta: string;
  secondaryCta: string;
  navLinks: string[];
  sections: WebsiteSectionPlan[];
}

export interface WebsiteOfferingItem {
  title: string;
  description: string;
  priceOrMeta?: string;
  icon: string;
}

export interface WebsiteTestimonialItem {
  quote: string;
  author: string;
  role: string;
}

export interface WebsitePricingTier {
  name: string;
  price: string;
  audience: string;
  features: string[];
  highlighted?: boolean;
}

export interface WebsiteFaqItem {
  question: string;
  answer: string;
}

export interface WebsiteContentSpec {
  heroEyebrow: string;
  heroHeadline: string;
  heroSubheadline: string;
  aboutHeading: string;
  aboutBody: string;
  aboutHighlights: string[];
  offeringsHeading: string;
  offerings: WebsiteOfferingItem[];
  featuresHeading: string;
  features: WebsiteOfferingItem[];
  testimonialsHeading: string;
  testimonials: WebsiteTestimonialItem[];
  pricingHeading?: string;
  pricing?: WebsitePricingTier[];
  faqHeading?: string;
  faqs?: WebsiteFaqItem[];
  contactHeading: string;
  contactSubheading: string;
  contactEmail: string;
  contactPhone: string;
  contactLocation: string;
  footerCopyright: string;
}

export interface WebsiteProject {
  id: string;
  category: WebsiteCategoryId;
  prompt: string;
  answers: WebsiteWizardAnswers;
  plan: WebsitePlanSpec;
  theme: WebsiteThemeSpec;
  content: WebsiteContentSpec;
  heroImageDataUrl?: string;
  html: string;
  research?: WebsiteIncomeResearch | null;
  createdAt: number;
  updatedAt: number;
}

export interface WebsiteQuotaSnapshot {
  limit: number;
  used: number;
  remaining: number;
  exhausted: boolean;
  dayKey: string;
  resetAt: number;
  label: string;
  exhaustedMessage: string;
}

export interface LibraryItem {
  id: string;
  title: string;
  type: "image" | "code" | "note" | "website" | "chat";
  dataUrl?: string;
  content?: string;
  prompt?: string;
  website?: WebsiteProject;
  chatId?: string;
  messageCount?: number;
  createdAt: number;
  updatedAt?: number;
}

export interface AppSettings {
  theme: ColorTheme;
  model: OmniModelId;
  thinking?: boolean;
  languagePreference: string;
  childMode: boolean;
  responseLength: ResponseLength;
  voiceLang: VoiceLang;
  voiceType: VoiceType;
  voiceRate: number;
  voiceRateCustomized?: boolean;
  voiceReplies: boolean;
  reminderSound: boolean;
  enabledPlugins: string[];
}

export interface ShareSnapshot {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: number;
}

export interface OmniModelOption {
  id: OmniModelId;
  name: string;
  shortLabel: string;
  subtitle: string;
  supportsThinking: boolean;
}

export const OMNI_MODELS: OmniModelOption[] = [
  {
    id: "omni-0.1",
    name: "Omni 0.1",
    shortLabel: "0.1",
    subtitle: "Instant replies (no Think mode)",
    supportsThinking: false,
  },
  {
    id: "omni-0.5",
    name: "Omni 0.5",
    shortLabel: "0.5",
    subtitle: "Everyday intelligence",
    supportsThinking: true,
  },
  {
    id: "omni-1.2",
    name: "Omni 1.2",
    shortLabel: "1.2",
    subtitle: "Deep reasoning",
    supportsThinking: true,
  },
];

/** Single fallback for unknown/stale model ids (Omni 0.5). */
export function resolveOmniModel(id: string | undefined | null) { return OMNI_MODELS.find((m) => m.id === id) ?? OMNI_MODELS[1]; }

export const COLOR_THEMES: Array<{
  id: ColorTheme;
  label: string;
  isDark: boolean;
  swatch: string;
  accent: string;
}> = [
  { id: "light", label: "Light", isDark: false, swatch: "#FFFFFF", accent: "#2563EB" },
  { id: "dark", label: "Dark Golden", isDark: true, swatch: "#0B0906", accent: "#D4AF37" },
  { id: "ocean", label: "Ocean Blue", isDark: true, swatch: "#0B192C", accent: "#38BDF8" },
  { id: "emerald", label: "Emerald Green", isDark: true, swatch: "#091E19", accent: "#34D399" },
  { id: "purple", label: "Royal Purple", isDark: true, swatch: "#1A102B", accent: "#C084FC" },
  { id: "sunset", label: "Sunset Orange", isDark: false, swatch: "#FFF7ED", accent: "#EA580C" },
  { id: "rose", label: "Rose Pink", isDark: false, swatch: "#FFF1F2", accent: "#E11D48" },
];

export const LANGUAGE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "auto", label: "Auto-detect (All languages)" },
  { value: "English", label: "English" },
  { value: "Urdu (اردو)", label: "Urdu (اردو)" },
  { value: "Roman Urdu", label: "Roman Urdu" },
  { value: "Hindi (हिन्दी)", label: "Hindi (हिन्दी)" },
  { value: "Roman Hindi", label: "Roman Hindi" },
  { value: "Arabic (العربية)", label: "Arabic (العربية)" },
  { value: "Punjabi (ਪੰਜਾਬੀ / پنجابی)", label: "Punjabi" },
  { value: "Sindhi (سنڌي)", label: "Sindhi" },
  { value: "Pashto (پښتو)", label: "Pashto" },
  { value: "Bengali (বাংলা)", label: "Bengali" },
  { value: "Persian (فارسی)", label: "Persian (فارسی)" },
  { value: "Turkish (Türkçe)", label: "Turkish" },
  { value: "Spanish (Español)", label: "Spanish" },
  { value: "French (Français)", label: "French" },
  { value: "German (Deutsch)", label: "German" },
  { value: "Chinese (中文)", label: "Chinese" },
  { value: "Japanese (日本語)", label: "Japanese" },
  { value: "Korean (한국어)", label: "Korean" },
  { value: "Russian (Русский)", label: "Russian" },
];

export const DEFAULT_SETTINGS: AppSettings = {
  theme: "dark",
  model: "omni-0.5",
  thinking: false,
  languagePreference: "auto",
  childMode: false,
  responseLength: "balanced",
  voiceLang: "auto",
  voiceType: "default",
  voiceRate: 0.9,
  voiceReplies: false,
  reminderSound: true,
  enabledPlugins: [],
};

export const INITIAL_CREDITS = 10000;

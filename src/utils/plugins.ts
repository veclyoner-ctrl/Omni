/**
 * Canonical plugin registry, real official external connect/open URLs,
 * honest user-confirmed connection state persistence, Connect-all queue,
 * and chat system-prompt context builder for Omni.
 *
 * Honesty & Security rules:
 * - Zero secrets, zero API keys, zero fake OAuth tokens in frontend code.
 * - Opening an official URL in a new tab NEVER marks a plugin Connected on its own.
 * - State moves: Not connected -> Connecting… (link opened) -> Connected (user confirms).
 * - Omni never claims to have live OAuth API access unless real tokens exist.
 */

export type PluginCategory =
  | "Google"
  | "Productivity"
  | "Developer"
  | "Messaging"
  | "Storage"
  | "Social"
  | "Media"
  | "Design"
  | "Business"
  | "Payments"
  | "AI"
  | "Database"
  | "Utilities";

export const PLUGIN_CATEGORIES: readonly PluginCategory[] = [
  "Google",
  "Productivity",
  "Developer",
  "Messaging",
  "Storage",
  "Social",
  "Media",
  "Design",
  "Business",
  "Payments",
  "AI",
  "Database",
  "Utilities",
] as const;

export interface PluginDefinition {
  id: string;
  name: string;
  initials: string;
  category: PluginCategory;
  description: string;
  color: string;
  bgClass: string;
  connectUrl: string;
  openUrl: string;
}

export const PLUGIN_CONNECT_URLS: Record<string, string> = {
  // Existing catalog (preserved)
  supabase: "https://supabase.com/dashboard/sign-in",
  github: "https://github.com/settings/applications",
  "google-ai-studio": "https://aistudio.google.com/app/apikey",
  gemini: "https://gemini.google.com/app",
  chatgpt: "https://chatgpt.com/#settings/DataControls",
  claude: "https://claude.ai/settings/integrations",
  drive: "https://myaccount.google.com/connections?continue=https%3A%2F%2Fdrive.google.com%2F",
  gmail: "https://myaccount.google.com/connections?continue=https%3A%2F%2Fmail.google.com%2F",
  calendar: "https://myaccount.google.com/connections?continue=https%3A%2F%2Fcalendar.google.com%2F",
  firebase: "https://console.firebase.google.com/",
  vercel: "https://vercel.com/account/integrations",
  notion: "https://www.notion.so/my-integrations",
  youtube: "https://myaccount.google.com/connections?continue=https%3A%2F%2Fwww.youtube.com%2F",
  whatsapp: "https://web.whatsapp.com/",
  stripe: "https://dashboard.stripe.com/settings/apps",

  // Google Suite
  "google-docs": "https://myaccount.google.com/connections?continue=https%3A%2F%2Fdocs.google.com%2F",
  "google-sheets": "https://myaccount.google.com/connections?continue=https%3A%2F%2Fsheets.google.com%2F",
  "google-slides": "https://myaccount.google.com/connections?continue=https%3A%2F%2Fslides.google.com%2F",
  "google-meet": "https://myaccount.google.com/connections?continue=https%3A%2F%2Fmeet.google.com%2F",
  "google-maps": "https://myaccount.google.com/connections?continue=https%3A%2F%2Fmaps.google.com%2F",
  "google-photos": "https://myaccount.google.com/connections?continue=https%3A%2F%2Fphotos.google.com%2F",
  "google-contacts": "https://myaccount.google.com/connections?continue=https%3A%2F%2Fcontacts.google.com%2F",

  // Developer
  gitlab: "https://gitlab.com/-/user_settings/applications",
  bitbucket: "https://bitbucket.org/account/settings/app-authorizations/",

  // Messaging & Meetings
  slack: "https://slack.com/apps/manage",
  discord: "https://discord.com/developers/applications",
  telegram: "https://web.telegram.org/",
  zoom: "https://marketplace.zoom.us/user/installed",
  "microsoft-teams": "https://teams.microsoft.com/",
  outlook: "https://account.live.com/consent/Manage",

  // Productivity & Automation
  trello: "https://id.atlassian.com/manage-profile/apps",
  asana: "https://app.asana.com/0/my-apps",
  jira: "https://id.atlassian.com/manage-profile/apps",
  linear: "https://linear.app/settings/account/security",
  airtable: "https://airtable.com/account",
  zapier: "https://zapier.com/app/connections",
  ifttt: "https://ifttt.com/my_services",

  // Cloud Storage
  dropbox: "https://www.dropbox.com/account/connected_apps",
  onedrive: "https://account.live.com/consent/Manage",
  box: "https://app.box.com/account/security",

  // Social
  x: "https://x.com/settings/connected_apps",
  facebook: "https://www.facebook.com/settings?tab=applications",
  instagram: "https://www.instagram.com/accounts/manage_access/",
  linkedin: "https://www.linkedin.com/mypreferences/d/categories/account",
  reddit: "https://www.reddit.com/prefs/apps",
  pinterest: "https://www.pinterest.com/settings/security/",

  // Media
  spotify: "https://www.spotify.com/account/apps/",
  twitch: "https://www.twitch.tv/settings/connections",
  soundcloud: "https://soundcloud.com/settings/connections",

  // Design
  figma: "https://www.figma.com/settings",
  canva: "https://www.canva.com/settings/your-account",

  // Business / CRM / Commerce / CMS
  shopify: "https://admin.shopify.com/store",
  wordpress: "https://wordpress.com/me/security/connected-applications",
  hubspot: "https://app.hubspot.com/settings/integrations",
  salesforce: "https://login.salesforce.com/",
  mailchimp: "https://login.mailchimp.com/",

  // Payments
  paypal: "https://www.paypal.com/myaccount/privacy/managePermissions",

  // Knowledge & Utilities
  wikipedia: "https://en.wikipedia.org/wiki/Special:UserLogin",
  weather: "https://weather.com/",
  news: "https://news.google.com/",
  translate: "https://translate.google.com/",
  currency: "https://frankfurter.dev/",
  dictionary: "https://en.wiktionary.org/",
  books: "https://openlibrary.org/",
  "hacker-news": "https://news.ycombinator.com/",
  countries: "https://restcountries.com/",
  crypto: "https://www.Coinbase / CoinGecko.com/",   "tasveer-text": "https://en.wikipedia.org/wiki/Optical_character_recognition",   "poster-text": "https://www.canva.com/",   "roman-urdu": "https://translate.google.com/",
};

export const PLUGIN_OPEN_URLS: Record<string, string> = {
  supabase: "https://supabase.com/dashboard",
  github: "https://github.com/",
  "google-ai-studio": "https://aistudio.google.com/",
  gemini: "https://gemini.google.com/",
  chatgpt: "https://chatgpt.com/",
  claude: "https://claude.ai/",
  drive: "https://drive.google.com/",
  gmail: "https://mail.google.com/",
  calendar: "https://calendar.google.com/",
  firebase: "https://console.firebase.google.com/",
  vercel: "https://vercel.com/dashboard",
  notion: "https://www.notion.so/",
  youtube: "https://www.youtube.com/",
  whatsapp: "https://web.whatsapp.com/",
  stripe: "https://dashboard.stripe.com/",

  "google-docs": "https://docs.google.com/",
  "google-sheets": "https://sheets.google.com/",
  "google-slides": "https://slides.google.com/",
  "google-meet": "https://meet.google.com/",
  "google-maps": "https://maps.google.com/",
  "google-photos": "https://photos.google.com/",
  "google-contacts": "https://contacts.google.com/",

  gitlab: "https://gitlab.com/",
  bitbucket: "https://bitbucket.org/",

  slack: "https://app.slack.com/",
  discord: "https://discord.com/app",
  telegram: "https://web.telegram.org/",
  zoom: "https://zoom.us/",
  "microsoft-teams": "https://teams.microsoft.com/",
  outlook: "https://outlook.live.com/",

  trello: "https://trello.com/",
  asana: "https://app.asana.com/",
  jira: "https://www.atlassian.com/software/jira",
  linear: "https://linear.app/",
  airtable: "https://airtable.com/",
  zapier: "https://zapier.com/app/dashboard",
  ifttt: "https://ifttt.com/",

  dropbox: "https://www.dropbox.com/home",
  onedrive: "https://onedrive.live.com/",
  box: "https://app.box.com/",

  x: "https://x.com/",
  facebook: "https://www.facebook.com/",
  instagram: "https://www.instagram.com/",
  linkedin: "https://www.linkedin.com/",
  reddit: "https://www.reddit.com/",
  pinterest: "https://www.pinterest.com/",

  spotify: "https://open.spotify.com/",
  twitch: "https://www.twitch.tv/",
  soundcloud: "https://soundcloud.com/",

  figma: "https://www.figma.com/",
  canva: "https://www.canva.com/",

  shopify: "https://www.shopify.com/",
  wordpress: "https://wordpress.com/",
  hubspot: "https://app.hubspot.com/",
  salesforce: "https://www.salesforce.com/",
  mailchimp: "https://mailchimp.com/",

  paypal: "https://www.paypal.com/myaccount/home",

  wikipedia: "https://en.wikipedia.org/",
  weather: "https://weather.com/",
  news: "https://news.google.com/",
  translate: "https://translate.google.com/",
  currency: "https://frankfurter.dev/",
  dictionary: "https://en.wiktionary.org/",
  books: "https://openlibrary.org/",
  "hacker-news": "https://news.ycombinator.com/",
  countries: "https://restcountries.com/",
  crypto: "https://www.Coinbase / CoinGecko.com/",   "tasveer-text": "https://en.wikipedia.org/wiki/Optical_character_recognition",   "poster-text": "https://www.canva.com/",   "roman-urdu": "https://translate.google.com/",
};

export const PLUGIN_REGISTRY: PluginDefinition[] = [
  // Google Workspace & Services
  {
    id: "drive",
    name: "Google Drive",
    initials: "GD",
    category: "Google",
    description: "Organize files, folders, and shared documents.",
    color: "#0F9D58",
    bgClass: "bg-green-50 text-green-700 dark:bg-green-950/60 dark:text-green-400",
    connectUrl: PLUGIN_CONNECT_URLS.drive,
    openUrl: PLUGIN_OPEN_URLS.drive,
  },
  {
    id: "gmail",
    name: "Gmail",
    initials: "GM",
    category: "Google",
    description: "Summarize threads and draft quick email replies.",
    color: "#EA4335",
    bgClass: "bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-400",
    connectUrl: PLUGIN_CONNECT_URLS.gmail,
    openUrl: PLUGIN_OPEN_URLS.gmail,
  },
  {
    id: "calendar",
    name: "Google Calendar",
    initials: "GC",
    category: "Google",
    description: "Plan schedules, agendas, and event reminders.",
    color: "#2563EB",
    bgClass: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400",
    connectUrl: PLUGIN_CONNECT_URLS.calendar,
    openUrl: PLUGIN_OPEN_URLS.calendar,
  },
  {
    id: "google-docs",
    name: "Google Docs",
    initials: "DC",
    category: "Google",
    description: "Draft reports, proposals, and study notes.",
    color: "#2563EB",
    bgClass: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400",
    connectUrl: PLUGIN_CONNECT_URLS["google-docs"],
    openUrl: PLUGIN_OPEN_URLS["google-docs"],
  },
  {
    id: "google-sheets",
    name: "Google Sheets",
    initials: "GS",
    category: "Google",
    description: "Build formulas, trackers, and clean tables.",
    color: "#16A34A",
    bgClass: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400",
    connectUrl: PLUGIN_CONNECT_URLS["google-sheets"],
    openUrl: PLUGIN_OPEN_URLS["google-sheets"],
  },
  {
    id: "google-slides",
    name: "Google Slides",
    initials: "SL",
    category: "Google",
    description: "Outline decks, speaker notes, and slide copy.",
    color: "#D97706",
    bgClass: "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400",
    connectUrl: PLUGIN_CONNECT_URLS["google-slides"],
    openUrl: PLUGIN_OPEN_URLS["google-slides"],
  },
  {
    id: "google-meet",
    name: "Google Meet",
    initials: "MT",
    category: "Google",
    description: "Prepare meeting agendas and follow-up summaries.",
    color: "#059669",
    bgClass: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400",
    connectUrl: PLUGIN_CONNECT_URLS["google-meet"],
    openUrl: PLUGIN_OPEN_URLS["google-meet"],
  },
  {
    id: "google-maps",
    name: "Google Maps",
    initials: "MP",
    category: "Google",
    description: "Find places, routes, and clickable map links.",
    color: "#1D4ED8",
    bgClass: "bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-400",
    connectUrl: PLUGIN_CONNECT_URLS["google-maps"],
    openUrl: PLUGIN_OPEN_URLS["google-maps"],
  },
  {
    id: "google-photos",
    name: "Google Photos",
    initials: "GP",
    category: "Google",
    description: "Plan albums, captions, and photo edits.",
    color: "#DB2777",
    bgClass: "bg-pink-50 text-pink-700 dark:bg-pink-950/60 dark:text-pink-400",
    connectUrl: PLUGIN_CONNECT_URLS["google-photos"],
    openUrl: PLUGIN_OPEN_URLS["google-photos"],
  },
  {
    id: "google-contacts",
    name: "Google Contacts",
    initials: "CN",
    category: "Google",
    description: "Format contact lists and outreach templates.",
    color: "#1D4ED8",
    bgClass: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400",
    connectUrl: PLUGIN_CONNECT_URLS["google-contacts"],
    openUrl: PLUGIN_OPEN_URLS["google-contacts"],
  },
  {
    id: "youtube",
    name: "YouTube",
    initials: "YT",
    category: "Media",
    description: "Draft video scripts, chapters, and titles.",
    color: "#FF0000",
    bgClass: "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400",
    connectUrl: PLUGIN_CONNECT_URLS.youtube,
    openUrl: PLUGIN_OPEN_URLS.youtube,
  },

  // Developer & Database
  {
    id: "github",
    name: "GitHub",
    initials: "GH",
    category: "Developer",
    description: "Connect your GitHub account, then search repos and use your repos in chat.",
    color: "#181717",
    bgClass: "bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100",
    connectUrl: PLUGIN_CONNECT_URLS.github,
    openUrl: PLUGIN_OPEN_URLS.github,
  },
  {
    id: "gitlab",
    name: "GitLab",
    initials: "GL",
    category: "Developer",
    description: "Help with merge requests, pipelines, and issues.",
    color: "#E24329",
    bgClass: "bg-orange-50 text-orange-700 dark:bg-orange-950/60 dark:text-orange-400",
    connectUrl: PLUGIN_CONNECT_URLS.gitlab,
    openUrl: PLUGIN_OPEN_URLS.gitlab,
  },
  {
    id: "bitbucket",
    name: "Bitbucket",
    initials: "BB",
    category: "Developer",
    description: "Plan branches, PR checklists, and CI configs.",
    color: "#0052CC",
    bgClass: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400",
    connectUrl: PLUGIN_CONNECT_URLS.bitbucket,
    openUrl: PLUGIN_OPEN_URLS.bitbucket,
  },
  {
    id: "supabase",
    name: "Supabase",
    initials: "SB",
    category: "Database",
    description: "Connect your Supabase project, then read table rows in chat (RLS).",
    color: "#10B981",
    bgClass: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400",
    connectUrl: PLUGIN_CONNECT_URLS.supabase,
    openUrl: PLUGIN_OPEN_URLS.supabase,
  },
  {
    id: "firebase",
    name: "Firebase",
    initials: "FB",
    category: "Developer",
    description: "Configure Firestore rules, hosting, and auth.",
    color: "#D97706",
    bgClass: "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400",
    connectUrl: PLUGIN_CONNECT_URLS.firebase,
    openUrl: PLUGIN_OPEN_URLS.firebase,
  },
  {
    id: "vercel",
    name: "Vercel",
    initials: "VC",
    category: "Developer",
    description: "Troubleshoot builds, env vars, and deployments.",
    color: "#000000",
    bgClass: "bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100",
    connectUrl: PLUGIN_CONNECT_URLS.vercel,
    openUrl: PLUGIN_OPEN_URLS.vercel,
  },

  // AI Models & Workspaces (existing preserved)
  {
    id: "google-ai-studio",
    name: "Google AI Studio",
    initials: "AS",
    category: "AI",
    description: "Organize prompts, schemas, and project settings.",
    color: "#4285F4",
    bgClass: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400",
    connectUrl: PLUGIN_CONNECT_URLS["google-ai-studio"],
    openUrl: PLUGIN_OPEN_URLS["google-ai-studio"],
  },
  {
    id: "gemini",
    name: "Gemini",
    initials: "GE",
    category: "AI",
    description: "Optional external AI workflow companion.",
    color: "#3B82F6",
    bgClass: "bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-400",
    connectUrl: PLUGIN_CONNECT_URLS.gemini,
    openUrl: PLUGIN_OPEN_URLS.gemini,
  },
  {
    id: "chatgpt",
    name: "ChatGPT",
    initials: "CG",
    category: "AI",
    description: "Connect your OpenAI API key, then get ChatGPT answers in chat.",
    color: "#10A37F",
    bgClass: "bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-400",
    connectUrl: PLUGIN_CONNECT_URLS.chatgpt,
    openUrl: PLUGIN_OPEN_URLS.chatgpt,
  },
  {
    id: "claude",
    name: "Claude",
    initials: "CL",
    category: "AI",
    description: "Connect your Anthropic API key, then get Claude answers in chat.",
    color: "#D97706",
    bgClass: "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400",
    connectUrl: PLUGIN_CONNECT_URLS.claude,
    openUrl: PLUGIN_OPEN_URLS.claude,
  },

  // Messaging & Meetings
  {
    id: "slack",
    name: "Slack",
    initials: "SK",
    category: "Messaging",
    description: "Draft channel updates, standups, and replies.",
    color: "#4A154B",
    bgClass: "bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300",
    connectUrl: PLUGIN_CONNECT_URLS.slack,
    openUrl: PLUGIN_OPEN_URLS.slack,
  },
  {
    id: "discord",
    name: "Discord",
    initials: "DC",
    category: "Messaging",
    description: "Write server rules, announcements, and bot specs.",
    color: "#5865F2",
    bgClass: "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300",
    connectUrl: PLUGIN_CONNECT_URLS.discord,
    openUrl: PLUGIN_OPEN_URLS.discord,
  },
  {
    id: "telegram",
    name: "Telegram",
    initials: "TG",
    category: "Messaging",
    description: "Prepare channel posts, polls, and bot commands.",
    color: "#0088CC",
    bgClass: "bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-400",
    connectUrl: PLUGIN_CONNECT_URLS.telegram,
    openUrl: PLUGIN_OPEN_URLS.telegram,
  },
  {
    id: "whatsapp",
    name: "WhatsApp",
    initials: "WA",
    category: "Messaging",
    description: "Draft chat replies and broadcast messages.",
    color: "#16A34A",
    bgClass: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400",
    connectUrl: PLUGIN_CONNECT_URLS.whatsapp,
    openUrl: PLUGIN_OPEN_URLS.whatsapp,
  },
  {
    id: "zoom",
    name: "Zoom",
    initials: "ZM",
    category: "Messaging",
    description: "Create call agendas and recap notes.",
    color: "#2D8CFF",
    bgClass: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400",
    connectUrl: PLUGIN_CONNECT_URLS.zoom,
    openUrl: PLUGIN_OPEN_URLS.zoom,
  },
  {
    id: "microsoft-teams",
    name: "Microsoft Teams",
    initials: "TM",
    category: "Messaging",
    description: "Compose team posts and meeting recaps.",
    color: "#4B53BC",
    bgClass: "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300",
    connectUrl: PLUGIN_CONNECT_URLS["microsoft-teams"],
    openUrl: PLUGIN_OPEN_URLS["microsoft-teams"],
  },
  {
    id: "outlook",
    name: "Outlook",
    initials: "OL",
    category: "Messaging",
    description: "Draft professional emails and calendar invites.",
    color: "#0078D4",
    bgClass: "bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-400",
    connectUrl: PLUGIN_CONNECT_URLS.outlook,
    openUrl: PLUGIN_OPEN_URLS.outlook,
  },

  // Productivity & Automation
  {
    id: "notion",
    name: "Notion",
    initials: "NT",
    category: "Productivity",
    description: "Structure wiki pages, databases, and tasks.",
    color: "#111827",
    bgClass: "bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100",
    connectUrl: PLUGIN_CONNECT_URLS.notion,
    openUrl: PLUGIN_OPEN_URLS.notion,
  },
  {
    id: "trello",
    name: "Trello",
    initials: "TR",
    category: "Productivity",
    description: "Build board lists, cards, and checklists.",
    color: "#0079BF",
    bgClass: "bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-400",
    connectUrl: PLUGIN_CONNECT_URLS.trello,
    openUrl: PLUGIN_OPEN_URLS.trello,
  },
  {
    id: "asana",
    name: "Asana",
    initials: "AS",
    category: "Productivity",
    description: "Turn goals into subtasks and sprint plans.",
    color: "#F06A6A",
    bgClass: "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400",
    connectUrl: PLUGIN_CONNECT_URLS.asana,
    openUrl: PLUGIN_OPEN_URLS.asana,
  },
  {
    id: "jira",
    name: "Jira",
    initials: "JR",
    category: "Productivity",
    description: "Write bug tickets, epics, and acceptance criteria.",
    color: "#0052CC",
    bgClass: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400",
    connectUrl: PLUGIN_CONNECT_URLS.jira,
    openUrl: PLUGIN_OPEN_URLS.jira,
  },
  {
    id: "linear",
    name: "Linear",
    initials: "LN",
    category: "Productivity",
    description: "Draft crisp issues, cycles, and release notes.",
    color: "#5E6AD2",
    bgClass: "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300",
    connectUrl: PLUGIN_CONNECT_URLS.linear,
    openUrl: PLUGIN_OPEN_URLS.linear,
  },
  {
    id: "airtable",
    name: "Airtable",
    initials: "AT",
    category: "Productivity",
    description: "Design base schemas, views, and formulas.",
    color: "#18BFFF",
    bgClass: "bg-cyan-50 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-400",
    connectUrl: PLUGIN_CONNECT_URLS.airtable,
    openUrl: PLUGIN_OPEN_URLS.airtable,
  },
  {
    id: "zapier",
    name: "Zapier",
    initials: "ZP",
    category: "Productivity",
    description: "Plan multi-step triggers and Zap workflows.",
    color: "#FF4A00",
    bgClass: "bg-orange-50 text-orange-700 dark:bg-orange-950/60 dark:text-orange-400",
    connectUrl: PLUGIN_CONNECT_URLS.zapier,
    openUrl: PLUGIN_OPEN_URLS.zapier,
  },
  {
    id: "ifttt",
    name: "IFTTT",
    initials: "IF",
    category: "Productivity",
    description: "Design simple if-this-then-that applets.",
    color: "#111827",
    bgClass: "bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100",
    connectUrl: PLUGIN_CONNECT_URLS.ifttt,
    openUrl: PLUGIN_OPEN_URLS.ifttt,
  },

  // Cloud Storage
  {
    id: "dropbox",
    name: "Dropbox",
    initials: "DB",
    category: "Storage",
    description: "Organize shared folders and backup workflows.",
    color: "#0061FF",
    bgClass: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400",
    connectUrl: PLUGIN_CONNECT_URLS.dropbox,
    openUrl: PLUGIN_OPEN_URLS.dropbox,
  },
  {
    id: "onedrive",
    name: "OneDrive",
    initials: "OD",
    category: "Storage",
    description: "Structure Microsoft cloud folders and docs.",
    color: "#0078D4",
    bgClass: "bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-400",
    connectUrl: PLUGIN_CONNECT_URLS.onedrive,
    openUrl: PLUGIN_OPEN_URLS.onedrive,
  },
  {
    id: "box",
    name: "Box",
    initials: "BX",
    category: "Storage",
    description: "Manage team workspaces and file permissions.",
    color: "#0061D5",
    bgClass: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400",
    connectUrl: PLUGIN_CONNECT_URLS.box,
    openUrl: PLUGIN_OPEN_URLS.box,
  },

  // Social
  {
    id: "x",
    name: "X (Twitter)",
    initials: "X",
    category: "Social",
    description: "Draft short posts, threads, and replies.",
    color: "#111827",
    bgClass: "bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100",
    connectUrl: PLUGIN_CONNECT_URLS.x,
    openUrl: PLUGIN_OPEN_URLS.x,
  },
  {
    id: "facebook",
    name: "Facebook",
    initials: "FB",
    category: "Social",
    description: "Write page posts, ad copy, and group updates.",
    color: "#1877F2",
    bgClass: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400",
    connectUrl: PLUGIN_CONNECT_URLS.facebook,
    openUrl: PLUGIN_OPEN_URLS.facebook,
  },
  {
    id: "instagram",
    name: "Instagram",
    initials: "IG",
    category: "Social",
    description: "Craft captions, Reels hooks, and hashtag sets.",
    color: "#E4405F",
    bgClass: "bg-pink-50 text-pink-700 dark:bg-pink-950/60 dark:text-pink-400",
    connectUrl: PLUGIN_CONNECT_URLS.instagram,
    openUrl: PLUGIN_OPEN_URLS.instagram,
  },
  {
    id: "linkedin",
    name: "LinkedIn",
    initials: "IN",
    category: "Social",
    description: "Draft career posts, summaries, and messages.",
    color: "#0A66C2",
    bgClass: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400",
    connectUrl: PLUGIN_CONNECT_URLS.linkedin,
    openUrl: PLUGIN_OPEN_URLS.linkedin,
  },
  {
    id: "reddit",
    name: "Reddit",
    initials: "RD",
    category: "Social",
    description: "Draft helpful posts and community replies.",
    color: "#FF4500",
    bgClass: "bg-orange-50 text-orange-700 dark:bg-orange-950/60 dark:text-orange-400",
    connectUrl: PLUGIN_CONNECT_URLS.reddit,
    openUrl: PLUGIN_OPEN_URLS.reddit,
  },
  {
    id: "pinterest",
    name: "Pinterest",
    initials: "PT",
    category: "Social",
    description: "Plan pin titles, boards, and visual ideas.",
    color: "#E60023",
    bgClass: "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400",
    connectUrl: PLUGIN_CONNECT_URLS.pinterest,
    openUrl: PLUGIN_OPEN_URLS.pinterest,
  },

  // Media
  {
    id: "spotify",
    name: "Spotify",
    initials: "SP",
    category: "Media",
    description: "Curate playlist ideas, moods, and episode notes.",
    color: "#1DB954",
    bgClass: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400",
    connectUrl: PLUGIN_CONNECT_URLS.spotify,
    openUrl: PLUGIN_OPEN_URLS.spotify,
  },
  {
    id: "twitch",
    name: "Twitch",
    initials: "TW",
    category: "Media",
    description: "Draft stream titles, schedules, and panels.",
    color: "#9146FF",
    bgClass: "bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300",
    connectUrl: PLUGIN_CONNECT_URLS.twitch,
    openUrl: PLUGIN_OPEN_URLS.twitch,
  },
  {
    id: "soundcloud",
    name: "SoundCloud",
    initials: "SC",
    category: "Media",
    description: "Write track descriptions, tags, and promos.",
    color: "#FF5500",
    bgClass: "bg-orange-50 text-orange-700 dark:bg-orange-950/60 dark:text-orange-400",
    connectUrl: PLUGIN_CONNECT_URLS.soundcloud,
    openUrl: PLUGIN_OPEN_URLS.soundcloud,
  },

  // Design
  {
    id: "figma",
    name: "Figma",
    initials: "FG",
    category: "Design",
    description: "Plan design tokens, copy, and handoff specs.",
    color: "#0ACF83",
    bgClass: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400",
    connectUrl: PLUGIN_CONNECT_URLS.figma,
    openUrl: PLUGIN_OPEN_URLS.figma,
  },
  {
    id: "canva",
    name: "Canva",
    initials: "CV",
    category: "Design",
    description: "Write poster copy, layouts, and brand kits.",
    color: "#00C4CC",
    bgClass: "bg-cyan-50 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-400",
    connectUrl: PLUGIN_CONNECT_URLS.canva,
    openUrl: PLUGIN_OPEN_URLS.canva,
  },

  // Business / CRM / Commerce / CMS
  {
    id: "shopify",
    name: "Shopify",
    initials: "SH",
    category: "Business",
    description: "Write product listings, policies, and promos.",
    color: "#5E8E3E",
    bgClass: "bg-lime-50 text-lime-700 dark:bg-lime-950/60 dark:text-lime-400",
    connectUrl: PLUGIN_CONNECT_URLS.shopify,
    openUrl: PLUGIN_OPEN_URLS.shopify,
  },
  {
    id: "wordpress",
    name: "WordPress",
    initials: "WP",
    category: "Business",
    description: "Draft SEO blog posts, pages, and outlines.",
    color: "#21759B",
    bgClass: "bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-400",
    connectUrl: PLUGIN_CONNECT_URLS.wordpress,
    openUrl: PLUGIN_OPEN_URLS.wordpress,
  },
  {
    id: "hubspot",
    name: "HubSpot",
    initials: "HS",
    category: "Business",
    description: "Draft CRM notes, follow-ups, and sequences.",
    color: "#FF7A59",
    bgClass: "bg-orange-50 text-orange-700 dark:bg-orange-950/60 dark:text-orange-400",
    connectUrl: PLUGIN_CONNECT_URLS.hubspot,
    openUrl: PLUGIN_OPEN_URLS.hubspot,
  },
  {
    id: "salesforce",
    name: "Salesforce",
    initials: "SF",
    category: "Business",
    description: "Plan pipeline stages, reports, and email copy.",
    color: "#00A1E0",
    bgClass: "bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-400",
    connectUrl: PLUGIN_CONNECT_URLS.salesforce,
    openUrl: PLUGIN_OPEN_URLS.salesforce,
  },
  {
    id: "mailchimp",
    name: "Mailchimp",
    initials: "MC",
    category: "Business",
    description: "Write newsletters, subject lines, and campaigns.",
    color: "#B45309",
    bgClass: "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400",
    connectUrl: PLUGIN_CONNECT_URLS.mailchimp,
    openUrl: PLUGIN_OPEN_URLS.mailchimp,
  },

  // Payments
  {
    id: "stripe",
    name: "Stripe",
    initials: "ST",
    category: "Payments",
    description: "Format invoices, checkout copy, and summaries.",
    color: "#635BFF",
    bgClass: "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300",
    connectUrl: PLUGIN_CONNECT_URLS.stripe,
    openUrl: PLUGIN_OPEN_URLS.stripe,
  },
  {
    id: "paypal",
    name: "PayPal",
    initials: "PP",
    category: "Payments",
    description: "Prepare payment requests and invoice messages.",
    color: "#003087",
    bgClass: "bg-blue-50 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300",
    connectUrl: PLUGIN_CONNECT_URLS.paypal,
    openUrl: PLUGIN_OPEN_URLS.paypal,
  },

  // Knowledge & Utilities
  {
    id: "wikipedia",
    name: "Wikipedia",
    initials: "WK",
    category: "Utilities",
    description: "Cross-check encyclopedic concepts and topics.",
    color: "#111827",
    bgClass: "bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100",
    connectUrl: PLUGIN_CONNECT_URLS.wikipedia,
    openUrl: PLUGIN_OPEN_URLS.wikipedia,
  },
  {
    id: "weather",
    name: "Weather",
    initials: "WX",
    category: "Utilities",
    description: "Check forecasts and plan trips around weather.",
    color: "#0284C7",
    bgClass: "bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-400",
    connectUrl: PLUGIN_CONNECT_URLS.weather,
    openUrl: PLUGIN_OPEN_URLS.weather,
  },
  {
    id: "news",
    name: "News",
    initials: "NW",
    category: "Utilities",
    description: "Explore headlines and summarize current events.",
    color: "#B91C1C",
    bgClass: "bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-400",
    connectUrl: PLUGIN_CONNECT_URLS.news,
    openUrl: PLUGIN_OPEN_URLS.news,
  },
  {
    id: "translate",
    name: "Translate",
    initials: "TL",
    category: "Utilities",
    description: "Translate between English, Urdu, and more.",
    color: "#1A73E8",
    bgClass: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400",
    connectUrl: PLUGIN_CONNECT_URLS.translate,
    openUrl: PLUGIN_OPEN_URLS.translate,
  },
  // Free real built-in plugins (zero-key public APIs)
  { id: "currency", name: "Currency Converter", initials: "FX", category: "Utilities", description: "Convert money with live ECB reference exchange rates.", color: "#059669", bgClass: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400", connectUrl: PLUGIN_CONNECT_URLS.currency, openUrl: PLUGIN_OPEN_URLS.currency },
  { id: "dictionary", name: "Dictionary", initials: "DI", category: "Utilities", description: "Real English definitions, phonetics, and examples.", color: "#7C3AED", bgClass: "bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-400", connectUrl: PLUGIN_CONNECT_URLS.dictionary, openUrl: PLUGIN_OPEN_URLS.dictionary },
  { id: "books", name: "Books", initials: "BK", category: "Media", description: "Search real books and authors via Open Library.", color: "#B45309", bgClass: "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400", connectUrl: PLUGIN_CONNECT_URLS.books, openUrl: PLUGIN_OPEN_URLS.books },
  { id: "hacker-news", name: "Hacker News", initials: "HN", category: "Developer", description: "Live Hacker News stories and discussion links.", color: "#FF6600", bgClass: "bg-orange-50 text-orange-700 dark:bg-orange-950/60 dark:text-orange-400", connectUrl: PLUGIN_CONNECT_URLS["hacker-news"], openUrl: PLUGIN_OPEN_URLS["hacker-news"] },
  { id: "countries", name: "Countries", initials: "CT", category: "Utilities", description: "Capital, population, currency, and languages by country.", color: "#0284C7", bgClass: "bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-400", connectUrl: PLUGIN_CONNECT_URLS.countries, openUrl: PLUGIN_OPEN_URLS.countries },
  { id: "tasveer-text", name: "Tasveer Text", initials: "TT", category: "Media", description: "Tasveer se text parho — exact OCR, Urdu/Roman Urdu same rakho.", color: "#7C3AED", bgClass: "bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300", connectUrl: PLUGIN_CONNECT_URLS["tasveer-text"], openUrl: PLUGIN_OPEN_URLS["tasveer-text"] }, { id: "poster-text", name: "Poster Text", initials: "PO", category: "Design", description: "Poster/image par exact text, sahi spelling, chhoti saaf lines.", color: "#DB2777", bgClass: "bg-pink-50 text-pink-700 dark:bg-pink-950/60 dark:text-pink-400", connectUrl: PLUGIN_CONNECT_URLS["poster-text"], openUrl: PLUGIN_OPEN_URLS["poster-text"] }, { id: "roman-urdu", name: "Roman Urdu", initials: "RU", category: "Utilities", description: "Har jawab asaan Roman Urdu mein, saaf labels ke saath.", color: "#059669", bgClass: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400", connectUrl: PLUGIN_CONNECT_URLS["roman-urdu"], openUrl: PLUGIN_OPEN_URLS["roman-urdu"] }, { id: "crypto", name: "Crypto Prices", initials: "CR", category: "Payments", description: "Live Bitcoin, Ethereum, and major crypto prices.", color: "#D97706", bgClass: "bg-yellow-50 text-yellow-700 dark:bg-yellow-950/60 dark:text-yellow-400", connectUrl: PLUGIN_CONNECT_URLS.crypto, openUrl: PLUGIN_OPEN_URLS.crypto },
];

export const CONNECTOR_OFFICIAL_URLS: Record<string, string> = {
  email:
    "https://accounts.google.com/ServiceLogin?service=mail&continue=https%3A%2F%2Fmail.google.com%2F",
  calendar:
    "https://accounts.google.com/ServiceLogin?service=cl&continue=https%3A%2F%2Fcalendar.google.com%2F",
  cloud_storage:
    "https://accounts.google.com/ServiceLogin?service=wise&continue=https%3A%2F%2Fdrive.google.com%2F",
  browser_automation: "https://playwright.dev/docs/intro",
  database: "https://supabase.com/dashboard/sign-in",
};

export const PLUGIN_LOGIN_OPENED_TEXT =
  "Login opened — finish signing in there, then return. Not connected yet.";

export const OMNI_PLUGINS_STATE_KEY = "omni_plugins_state_v1";

const PLUGIN_MAP = new Map<string, PluginDefinition>(
  PLUGIN_REGISTRY.map((p) => [p.id, p])
);

export function getPluginById(pluginId: string): PluginDefinition | undefined {
  return PLUGIN_MAP.get(pluginId);
}

export function getPluginConnectUrl(pluginId: string): string | null {
  const raw = PLUGIN_CONNECT_URLS[pluginId];
  return raw && isValidOfficialPluginUrl(raw) ? raw : null;
}

export function getPluginOpenUrl(pluginId: string): string | null {
  const raw = PLUGIN_OPEN_URLS[pluginId];
  return raw && isValidOfficialPluginUrl(raw) ? raw : null;
}

export function isValidOfficialPluginUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    host.endsWith(".local") ||
    host === "example.com" ||
    host.endsWith(".example.com") ||
    host === "example.org" ||
    host.endsWith(".example.org") ||
    host === "example.net" ||
    host.endsWith(".example.net") ||
    host.includes("placeholder") ||
    host.includes("your-domain")
  ) {
    return false;
  }
  return host.includes(".");
}

export interface PluginConnectResult {
  ok: boolean;
  pluginId: string;
  url: string | null;
  openedWindow: boolean;
  connected: false;
  statusText: string;
}

/**
 * Synchronously opens the official login/connect page in a new tab using
 * `noopener,noreferrer`. NEVER marks the plugin as connected on click.
 */
export function openPluginConnectPage(
  pluginId: string,
  openFn?: (url: string, target: string, features: string) => unknown
): PluginConnectResult {
  const url = getPluginConnectUrl(pluginId);
  if (!url) {
    return {
      ok: false,
      pluginId,
      url: null,
      openedWindow: false,
      connected: false,
      statusText: "No official connect URL configured for this plugin.",
    };
  }

  const opener =
    openFn ??
    (typeof window !== "undefined" && typeof window.open === "function"
      ? (u: string, t: string, f: string) => window.open(u, t, f)
      : null);

  let openedWindow = false;
  if (opener) {
    try {
      const handle = opener(url, "_blank", "noopener,noreferrer");
      openedWindow = handle !== null;
    } catch {
      openedWindow = false;
    }
  }

  return {
    ok: openedWindow,
    pluginId,
    url,
    openedWindow,
    connected: false,
    statusText: openedWindow ? PLUGIN_LOGIN_OPENED_TEXT : "Popup blocked — allow popups for Omni, then tap Connect again.",
  };
}

export interface PluginConnectionState {
  /** Plugin IDs confirmed as Connected by the user. */
  connectedIds: string[];
  /** Plugin IDs where the user opened Connect and has not confirmed or cancelled yet. */
  pendingIds: string[];
  /** Subset of connectedIds currently selected as active chat context. */
  selectedForChatIds: string[];
  updatedAt: number;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function createEmptyPluginState(): PluginConnectionState {
  return {
    connectedIds: [],
    pendingIds: [],
    selectedForChatIds: [],
    updatedAt: 0,
  };
}

export function sanitizePluginIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const id = item.trim();
    if (!id || seen.has(id) || !PLUGIN_MAP.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= PLUGIN_REGISTRY.length) break;
  }
  return out;
}

export function normalizePluginConnectionState(raw: unknown): PluginConnectionState {
  if (!raw || typeof raw !== "object") return createEmptyPluginState();
  const obj = raw as Partial<PluginConnectionState>;
  const connectedIds = sanitizePluginIds(obj.connectedIds);
  const connectedSet = new Set(connectedIds);
  const pendingIds = sanitizePluginIds(obj.pendingIds).filter((id) => !connectedSet.has(id));
  const selectedForChatIds = sanitizePluginIds(obj.selectedForChatIds).filter((id) =>
    connectedSet.has(id)
  );
  const updatedAt = typeof obj.updatedAt === "number" && Number.isFinite(obj.updatedAt) ? obj.updatedAt : 0;
  return { connectedIds, pendingIds, selectedForChatIds, updatedAt };
}

export function loadPluginConnectionState(storage?: StorageLike | null): PluginConnectionState {
  const store =
    storage ??
    (typeof window !== "undefined" && typeof window.localStorage !== "undefined"
      ? window.localStorage
      : null);
  if (!store) return createEmptyPluginState();
  try {
    const raw = store.getItem(OMNI_PLUGINS_STATE_KEY);
    if (!raw) return createEmptyPluginState();
    return normalizePluginConnectionState(JSON.parse(raw));
  } catch {
    return createEmptyPluginState();
  }
}

export function savePluginConnectionState(
  state: PluginConnectionState,
  storage?: StorageLike | null
): void {
  const store =
    storage ??
    (typeof window !== "undefined" && typeof window.localStorage !== "undefined"
      ? window.localStorage
      : null);
  if (!store) return;
  try {
    store.setItem(
      OMNI_PLUGINS_STATE_KEY,
      JSON.stringify(normalizePluginConnectionState(state))
    );
  } catch {
    // ignore storage quota errors
  }
}

export function beginPluginConnect(
  state: PluginConnectionState,
  pluginId: string
): PluginConnectionState {
  if (!PLUGIN_MAP.has(pluginId)) return state;
  if (state.connectedIds.includes(pluginId)) return state;
  if (state.pendingIds.includes(pluginId)) return state;
  return {
    ...state,
    pendingIds: [...state.pendingIds, pluginId],
    updatedAt: Date.now(),
  };
}

export function cancelPluginPending(
  state: PluginConnectionState,
  pluginId: string
): PluginConnectionState {
  if (!state.pendingIds.includes(pluginId)) return state;
  return {
    ...state,
    pendingIds: state.pendingIds.filter((id) => id !== pluginId),
    updatedAt: Date.now(),
  };
}

export function confirmPluginConnected(
  state: PluginConnectionState,
  pluginId: string
): PluginConnectionState {
  if (!PLUGIN_MAP.has(pluginId)) return state;
  const connectedIds = state.connectedIds.includes(pluginId)
    ? state.connectedIds
    : [...state.connectedIds, pluginId];
  const pendingIds = state.pendingIds.filter((id) => id !== pluginId);
  const selectedForChatIds = state.selectedForChatIds.includes(pluginId)
    ? state.selectedForChatIds
    : [...state.selectedForChatIds, pluginId];
  return {
    connectedIds,
    pendingIds,
    selectedForChatIds,
    updatedAt: Date.now(),
  };
}

export function disconnectPluginState(
  state: PluginConnectionState,
  pluginId: string
): PluginConnectionState {
  return {
    connectedIds: state.connectedIds.filter((id) => id !== pluginId),
    pendingIds: state.pendingIds.filter((id) => id !== pluginId),
    selectedForChatIds: state.selectedForChatIds.filter((id) => id !== pluginId),
    updatedAt: Date.now(),
  };
}

export function togglePluginSelectedForChat(
  state: PluginConnectionState,
  pluginId: string
): PluginConnectionState {
  if (!state.connectedIds.includes(pluginId)) return state;
  const selectedForChatIds = state.selectedForChatIds.includes(pluginId)
    ? state.selectedForChatIds.filter((id) => id !== pluginId)
    : [...state.selectedForChatIds, pluginId];
  return {
    ...state,
    selectedForChatIds,
    updatedAt: Date.now(),
  };
}

/**
 * Atomic enable/disable toggle for the single-line Plugins list.
 * Enabling marks the plugin active in chat/tools immediately; disabling removes it.
 */
export function togglePluginEnabled(
  state: PluginConnectionState,
  pluginId: string
): PluginConnectionState {
  if (!PLUGIN_MAP.has(pluginId)) return state;
  const isEnabled =
    state.connectedIds.includes(pluginId) && state.selectedForChatIds.includes(pluginId);
  if (isEnabled) {
    return disconnectPluginState(state, pluginId);
  }
  const current = state;
  if (!isBuiltInPlugin(pluginId) && !current.connectedIds.includes(pluginId)) return current;
  return confirmPluginConnected(current, pluginId);
}

export function buildConnectAllQueue(
  connectedIds: readonly string[],
  catalogIds?: readonly string[]
): string[] {
  const connected = new Set(connectedIds);
  const ids = catalogIds ?? PLUGIN_REGISTRY.map((p) => p.id);
  return ids.filter((id) => PLUGIN_MAP.has(id) && !connected.has(id));
}

export function buildSelectedPluginsPromptAddon(selectedIds?: readonly string[] | null): string {
  const validIds = sanitizePluginIds(selectedIds);
  if (validIds.length === 0) return "";

  const builtInIds = validIds.filter((id) => isBuiltInPlugin(id));
  const externalIds = validIds.filter((id) => !isBuiltInPlugin(id));
  const parts: string[] = [];

  if (builtInIds.length > 0) {
    const lines = builtInIds.map((id) => {
      const meta = PLUGIN_MAP.get(id);
      const cap = BUILTIN_PLUGIN_CAPABILITIES[id];
      return `- ${meta?.name || id}: ${cap?.promptGuidance || ""}`;
    });
    parts.push(
      `Enabled built-in Omni plugins for this message:\n${lines.join("\n")}\nHonesty rule: only cite live facts actually returned by web/search grounding; if no live results are available, say so clearly instead of guessing.`
    );
  }

  if (externalIds.length > 0) {
    const list = externalIds
      .slice(0, 20)
      .map((id) => {
        const meta = PLUGIN_MAP.get(id);
        return meta ? `${meta.name} (${meta.category})` : id;
      })
      .join(", ");
    parts.push(
      `Selected connected plugins for this message (user-confirmed in Plugins hub): ${list}. Tailor workflows, drafts, links, formulas, scripts, and step-by-step instructions to these selected apps whenever relevant. Honesty rule: you do NOT have live OAuth API read/write tokens for these external accounts inside this chat, so never fabricate reading their inbox/files/calendar/database or claim an action was sent automatically — provide ready-to-use drafts, links, or exact steps they can paste/run right there.`
    );
  }

  return parts.join("\n\n");
}

export type PluginKind = "builtin" | "oauth";

export interface BuiltInPluginCapability {
  id: string;
  label: string;
  whatItDoes: string;
  forceLiveSearch?: boolean;
  forcePlaceGrounding?: boolean;
  forceLowTemp?: boolean;
  promptGuidance: string;
}

/**
 * Built-in plugins genuinely backed by Omni's existing chat tools/routes today
 * (live Google Search grounding, Google News RSS fallback, public place/maps
 * grounding, and strict-script low-temperature translation). Zero external OAuth
 * secrets or private account scopes required.
 */
export const BUILTIN_PLUGIN_CAPABILITIES: Readonly<Record<string, BuiltInPluginCapability>> = {
  weather: {
    id: "weather",
    label: "Live Open-Meteo",
    whatItDoes: "Fetches real live weather, humidity, wind, and 3-day forecasts via Open-Meteo (no API key needed).",
    forceLiveSearch: true,
    promptGuidance:
      "Use the fetched live Open-Meteo weather data provided for the requested location. Always include place name, temperature (°C/°F), conditions, humidity, wind, and today's high/low. Never guess weather or claim your search tool is disconnected when Open-Meteo data is provided.",
  },
  news: {
    id: "news",
    label: "Live News RSS",
    whatItDoes: "Fetches real current headlines and article links via Bing News RSS (Google News fallback) (no API key needed).",
    forceLiveSearch: true,
    promptGuidance:
      "Summarize the real headlines returned by Google News RSS with source names and links. Do not fabricate news items or claim your search tool is disconnected when headlines are provided.",
  },
  wikipedia: {
    id: "wikipedia",
    label: "Wikipedia REST",
    whatItDoes: "Fetches real article summaries and links directly from Wikipedia's REST API.",
    forceLiveSearch: true,
    promptGuidance:
      "Ground your answer in the live Wikipedia article summary and include the article link. Distinguish verified facts from uncertain details.",
  },
  translate: {
    id: "translate",
    label: "Translation mode",
    whatItDoes: "Runs low-temperature, strict-script translation across English, Urdu, Roman Urdu, Hindi, Arabic, and more.",
    forceLowTemp: true,
    promptGuidance:
      "Treat translation requests with strict precision: translate faithfully into the exact requested language and script (English, Urdu Arabic-Persian script, Roman Urdu, Hindi, Arabic, etc.), preserve names/numbers/meaning, and avoid mixing scripts or adding unnecessary commentary.",
  },
  "google-maps": {
    id: "google-maps",
    label: "Public places",
    whatItDoes: "Looks up real public places/coordinates via OpenStreetMap Nominatim with Google Maps links.",
    forceLiveSearch: true,
    forcePlaceGrounding: true,
    promptGuidance:
      "Use the live OpenStreetMap Nominatim results and share the provided public Google Maps links. Never claim access to private saved Google Maps history, lists, or account data.",
  },
  currency: { id: "currency", label: "Live FX rates", whatItDoes: "Fetches real ECB reference exchange rates via Frankfurter (no API key needed).", forceLiveSearch: true, promptGuidance: "Use the fetched Frankfurter exchange rate and date. Show the converted amount clearly and never invent a rate." },
  dictionary: { id: "dictionary", label: "Wiktionary", whatItDoes: "Fetches real English definitions, phonetics, and examples from Wiktionary.", forceLiveSearch: true, promptGuidance: "Use the fetched dictionary entry. Keep part of speech and example accurate." },
  books: { id: "books", label: "Open Library", whatItDoes: "Searches real books and authors via the Open Library API (no API key needed).", forceLiveSearch: true, promptGuidance: "Recommend only books returned by Open Library, with author and year when provided." },
  "hacker-news": { id: "hacker-news", label: "Hacker News Algolia", whatItDoes: "Fetches live Hacker News stories via the Algolia HN API (no API key needed).", forceLiveSearch: true, promptGuidance: "Summarize only the fetched Hacker News stories and include their links." },
  countries: { id: "countries", label: "World Bank / REST Countries", whatItDoes: "Fetches real country capital, population, currency, and language data via World Bank / REST Countries.", forceLiveSearch: true, promptGuidance: "Use the fetched World Bank / REST Countries data exactly; do not guess population or capital." },
  "tasveer-text": { id: "tasveer-text", label: "Tasveer se text (OCR)", whatItDoes: "Reads exact text from an attached tasveer/image, keeping Urdu and Roman Urdu spelling unchanged.", forceLowTemp: true, promptGuidance: "When the user attaches an image, transcribe ALL visible text exactly, line by line, in its original script and spelling. Do not guess unclear words; mark them [unclear]. If no image is attached, ask the user to attach the tasveer." }, "poster-text": { id: "poster-text", label: "Poster exact text", whatItDoes: "Keeps poster/image text exact: correct spelling, short clear lines, nothing cut off.", forceLowTemp: true, promptGuidance: "For poster or image text, use the user's exact words and spelling, split into short clear lines, and never add, drop, or misspell text. Prefer a text-free background with the exact text overlaid." }, "roman-urdu": { id: "roman-urdu", label: "Roman Urdu jawab", whatItDoes: "Replies in simple Roman Urdu with clear short labels.", forceLowTemp: true, promptGuidance: "Reply in simple, clear Roman Urdu. Use short headings/labels, keep technical names in English, and do not switch to Urdu script unless the user asks." }, crypto: { id: "crypto", label: "Coinbase / CoinGecko prices", whatItDoes: "Fetches live major cryptocurrency prices via Coinbase / CoinGecko (no API key needed).", forceLiveSearch: true, promptGuidance: "Use the fetched Coinbase / CoinGecko price and 24h change. Warn that crypto prices move quickly." },
};

export const BUILTIN_PLUGIN_IDS: readonly string[] = Object.keys(BUILTIN_PLUGIN_CAPABILITIES);
const BUILTIN_PLUGIN_SET = new Set<string>(BUILTIN_PLUGIN_IDS);

export function isBuiltInPlugin(pluginId: string): boolean {
  return BUILTIN_PLUGIN_SET.has(pluginId);
}

export function getPluginKind(pluginId: string): PluginKind {
  return isBuiltInPlugin(pluginId) ? "builtin" : "oauth";
}

export function getBuiltInPluginCapability(pluginId: string): BuiltInPluginCapability | undefined {
  return BUILTIN_PLUGIN_CAPABILITIES[pluginId];
}

export const OMNI_BUILTIN_PLUGINS_KEY = "omni_builtin_plugins_v1";

export function sanitizeBuiltInPluginIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const id = item.trim();
    if (!id || seen.has(id) || !BUILTIN_PLUGIN_SET.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

export function loadBuiltInPluginIds(storage?: StorageLike | null): string[] {
  const store =
    storage ??
    (typeof window !== "undefined" && typeof window.localStorage !== "undefined"
      ? window.localStorage
      : null);
  if (!store) return [];
  try {
    const raw = store.getItem(OMNI_BUILTIN_PLUGINS_KEY);
    if (!raw) return [];
    return sanitizeBuiltInPluginIds(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveBuiltInPluginIds(
  ids: readonly string[],
  storage?: StorageLike | null
): void {
  const store =
    storage ??
    (typeof window !== "undefined" && typeof window.localStorage !== "undefined"
      ? window.localStorage
      : null);
  if (!store) return;
  try {
    store.setItem(OMNI_BUILTIN_PLUGINS_KEY, JSON.stringify(sanitizeBuiltInPluginIds(ids)));
  } catch {
    // ignore storage errors
  }
}

export function toggleBuiltInPluginId(
  current: readonly string[],
  pluginId: string
): string[] {
  if (!BUILTIN_PLUGIN_SET.has(pluginId)) return sanitizeBuiltInPluginIds(current);
  const clean = sanitizeBuiltInPluginIds(current);
  return clean.includes(pluginId)
    ? clean.filter((id) => id !== pluginId)
    : [...clean, pluginId];
}

export interface ActiveBuiltInFlags {
  ids: string[];
  forceLiveSearch: boolean;
  forcePlaceGrounding: boolean;
  forceLowTemp: boolean;
}

export function getActiveBuiltInPluginFlags(
  selectedIds?: readonly string[] | null
): ActiveBuiltInFlags {
  const ids = sanitizeBuiltInPluginIds(selectedIds);
  let forceLiveSearch = false;
  let forcePlaceGrounding = false;
  let forceLowTemp = false;
  for (const id of ids) {
    const cap = BUILTIN_PLUGIN_CAPABILITIES[id];
    if (!cap) continue;
    if (cap.forceLiveSearch) forceLiveSearch = true;
    if (cap.forcePlaceGrounding) forcePlaceGrounding = true;
    if (cap.forceLowTemp) forceLowTemp = true;
  }
  return { ids, forceLiveSearch, forcePlaceGrounding, forceLowTemp };
}

export type PluginServerState =
  | "connected"
  | "expired"
  | "disconnected"
  | "coming-soon";

export interface PluginRuntimeRecord {
  id: string;
  kind?: PluginKind;
  available: boolean;
  status: PluginServerState;
  provider?: string;
  accountLabel?: string;
  connectedAt?: number;
  expiresAt?: number;
  error?: string;
}

export interface PluginOAuthProviderSpec {
  pluginId: string;
  provider: string;
  clientIdEnv: string;
  clientSecretEnv: string;
  scopes: readonly string[];
  authorizeUrl: string;
}

/**
 * External plugins that have a real standard OAuth 2.0 provider spec ready.
 * Availability is strictly gated at runtime on server-side env credentials
 * being configured — never hardcoded, never faked.
 */
export const PLUGIN_OAUTH_PROVIDERS: Readonly<Record<string, PluginOAuthProviderSpec>> = {
  github: {
    pluginId: "github",
    provider: "github",
    clientIdEnv: "GITHUB_CLIENT_ID",
    clientSecretEnv: "GITHUB_CLIENT_SECRET",
    scopes: ["read:user"],
    authorizeUrl: "https://github.com/login/oauth/authorize",
  },
  discord: {
    pluginId: "discord",
    provider: "discord",
    clientIdEnv: "DISCORD_CLIENT_ID",
    clientSecretEnv: "DISCORD_CLIENT_SECRET",
    scopes: ["identify", "email"],
    authorizeUrl: "https://discord.com/api/oauth2/authorize",
  },
  slack: {
    pluginId: "slack",
    provider: "slack",
    clientIdEnv: "SLACK_CLIENT_ID",
    clientSecretEnv: "SLACK_CLIENT_SECRET",
    scopes: ["identity.basic", "identity.email"],
    authorizeUrl: "https://slack.com/oauth/v2/authorize",
  },
  notion: {
    pluginId: "notion",
    provider: "notion",
    clientIdEnv: "NOTION_CLIENT_ID",
    clientSecretEnv: "NOTION_CLIENT_SECRET",
    scopes: [],
    authorizeUrl: "https://api.notion.com/v1/oauth/authorize",
  },
  spotify: {
    pluginId: "spotify",
    provider: "spotify",
    clientIdEnv: "SPOTIFY_CLIENT_ID",
    clientSecretEnv: "SPOTIFY_CLIENT_SECRET",
    scopes: ["user-read-email", "playlist-read-private"],
    authorizeUrl: "https://accounts.spotify.com/authorize",
  },
};

export const PLUGIN_OAUTH_READY_IDS: readonly string[] = Object.keys(PLUGIN_OAUTH_PROVIDERS);  /** ChatGPT-style connect-account plugins: user connects their own account  * (verified by a real provider API call), then uses it in chat. */ export const ACCOUNT_PLUGIN_IDS: readonly string[] = ["github", "supabase", "chatgpt", "claude"]; const ACCOUNT_PLUGIN_SET = new Set<string>(ACCOUNT_PLUGIN_IDS); export function isAccountPlugin(pluginId: string): boolean {   return ACCOUNT_PLUGIN_SET.has(pluginId); }

export interface StorageWithRemove extends StorageLike {
  removeItem?(key: string): void;
}

/**
 * Removes locally cached OAuth account plugin selection state (used on sign-out
 * so no stale account chips survive across sessions). Built-in local tool
 * preferences are stored separately under OMNI_BUILTIN_PLUGINS_KEY.
 */
export function clearLocalPluginState(storage?: StorageWithRemove | null): void {
  const store =
    storage ??
    (typeof window !== "undefined" && typeof window.localStorage !== "undefined"
      ? window.localStorage
      : null);
  if (!store) return;
  try {
    if (typeof store.removeItem === "function") {
      store.removeItem(OMNI_PLUGINS_STATE_KEY);
    } else {
      store.setItem(OMNI_PLUGINS_STATE_KEY, JSON.stringify(createEmptyPluginState()));
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * Builds the default honest status map:
 * - Real built-in capabilities (Weather, News, Wikipedia, Translate, Google Maps)
 *   are marked available (kind: "builtin", status: "disconnected" until enabled).
 * - External OAuth integrations remain honestly "coming-soon" (unavailable)
 *   until real server OAuth credentials are configured.
 */
export function buildDefaultPluginRecords(
  catalog: readonly PluginDefinition[] = PLUGIN_REGISTRY
): Record<string, PluginRuntimeRecord> {
  const out: Record<string, PluginRuntimeRecord> = {};
  for (const p of catalog) {
    if (isBuiltInPlugin(p.id)) {
      out[p.id] = {
        id: p.id,
        kind: "builtin",
        available: true,
        status: "disconnected",
      };
      continue;
    }
    const spec = PLUGIN_OAUTH_PROVIDERS[p.id];
    out[p.id] = {
      id: p.id,
      kind: "oauth",
      available: isAccountPlugin(p.id), status: isAccountPlugin(p.id) ? "disconnected" : "coming-soon",
      ...(spec ? { provider: spec.provider } : {}),
    };
  }
  return out;
}

/**
 * Returns strictly verified connected plugin IDs:
 * - Built-in plugins (`kind === "builtin"`) when enabled locally or in records.
 * - Account OAuth plugins (`kind === "oauth"`) ONLY when signed in AND server-confirmed connected.
 */
export function getVerifiedConnectedPluginIds(
  records: Readonly<Record<string, PluginRuntimeRecord | undefined>> | null | undefined,
  isSignedIn: boolean
): string[] {
  if (!records) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const p of PLUGIN_REGISTRY) {
    if (seen.has(p.id)) continue;
    const rec = records[p.id];
    if (!rec || !rec.available || rec.status !== "connected") continue;
    const isBuiltIn = rec.kind === "builtin" || isBuiltInPlugin(p.id);
    if (!isBuiltIn && !isSignedIn) continue;
    seen.add(p.id);
    out.push(p.id);
  }
  return out;
}


/** ChatGPT-style store rule: only show plugins that can actually be enabled/connected now. */
export function isPluginAvailableInStore(pluginId: string, records?: Readonly<Record<string, PluginRuntimeRecord | undefined>> | null): boolean {
  if (isBuiltInPlugin(pluginId) || isAccountPlugin(pluginId)) return true;
  const rec = records?.[pluginId];
  return Boolean(rec?.available && rec.status !== "coming-soon");
}

export type PluginFilterTab = "All" | "Connected" | "Built-in" | PluginCategory;

export interface PluginFilterParams {
  query?: string;
  category?: PluginFilterTab;
  connectedIds?: readonly string[] | ReadonlySet<string>;
}

/**
 * Filters plugin catalogue entries cleanly by search query (name, description,
 * category, or id) and category tab ("All", "Connected", "Built-in", or a PluginCategory).
 * Deduplicates by plugin id to guarantee no duplicate cards ever appear.
 */
export function filterPlugins<T extends PluginDefinition>(
  catalog: readonly T[],
  { query = "", category = "All", connectedIds }: PluginFilterParams
): T[] {
  const q = query.trim().toLowerCase();
  const connectedSet =
    connectedIds instanceof Set ? connectedIds : new Set(connectedIds ?? []);
  const seen = new Set<string>();
  const out: T[] = [];

  for (const plugin of catalog) {
    if (seen.has(plugin.id)) continue;
    seen.add(plugin.id);

    if (category === "Connected" && !connectedSet.has(plugin.id)) continue;
    if (category === "Built-in" && !isBuiltInPlugin(plugin.id)) continue;
    if (
      category !== "All" &&
      category !== "Connected" &&
      category !== "Built-in" &&
      plugin.category !== category
    ) {
      continue;
    }

    if (q) {
      const capText = BUILTIN_PLUGIN_CAPABILITIES[plugin.id]?.whatItDoes ?? "";
      const hay = `${plugin.name} ${plugin.description} ${capText} ${plugin.category} ${plugin.id}`.toLowerCase();
      if (!q.split(/\s+/).every((token) => hay.includes(token))) continue;
    }

    out.push(plugin);
  }

  return out;
}

/**
 * Maps Settings Tools built-in connector IDs to their canonical plugin IDs so
 * Plugins page, Composer chips, and Settings agree on real connection status.
 */
export const CONNECTOR_TO_PLUGIN_ID: Readonly<Record<string, string>> = {
  email: "gmail",
  calendar: "calendar",
  cloud_storage: "drive",
  
  database: "supabase",
};



import type {
  WebsiteCategoryId,
  WebsiteContentSpec,
  WebsiteIncomeResearch,
  WebsiteIncomeSource,
  WebsiteLayoutStyle,
  WebsitePlanSpec,
  WebsiteProject,
  WebsiteThemeSpec,
  WebsiteWizardAnswers,
} from "../types.ts";

export interface WebsiteCategoryDefinition {
  id: WebsiteCategoryId;
  label: string;
  shortLabel: string;
  description: string;
  defaultMonetization: string;
  defaultPages: string[];
  icon: string;
}

export const WEBSITE_CATEGORIES: WebsiteCategoryDefinition[] = [
  {
    id: "business",
    label: "Business",
    shortLabel: "Business",
    description: "Consultancies, local services, and B2B companies",
    defaultMonetization: "Direct client retainers, consultation packages, and service quotes",
    defaultPages: ["Hero", "About", "Services", "Results", "Testimonials", "FAQ", "Contact"],
    icon: "briefcase",
  },
  {
    id: "ecommerce",
    label: "E-commerce/Shop",
    shortLabel: "E-commerce",
    description: "Online storefronts, boutique goods, and product catalogs",
    defaultMonetization: "Direct online product sales, bundles, and repeat subscriptions",
    defaultPages: ["Hero", "Featured Products", "Story", "Benefits", "Reviews", "FAQ", "Contact"],
    icon: "shopping-bag",
  },
  {
    id: "portfolio",
    label: "Portfolio",
    shortLabel: "Portfolio",
    description: "Designers, developers, architects, and photographers",
    defaultMonetization: "Project commissions, day-rate bookings, and advisory retainers",
    defaultPages: ["Hero", "About", "Selected Work", "Capabilities", "Testimonials", "Contact"],
    icon: "palette",
  },
  {
    id: "restaurant",
    label: "Restaurant",
    shortLabel: "Restaurant",
    description: "Cafes, bistros, bakeries, and hospitality venues",
    defaultMonetization: "Table reservations, dine-in service, catering, and takeaway orders",
    defaultPages: ["Hero", "Story", "Menu", "Experience", "Guest Reviews", "Reservations"],
    icon: "utensils",
  },
  {
    id: "blog",
    label: "Blog",
    shortLabel: "Blog",
    description: "Editorial magazines, newsletters, and independent writers",
    defaultMonetization: "Paid newsletter memberships, sponsored guides, and digital essays",
    defaultPages: ["Hero", "Manifesto", "Featured Essays", "Topics", "Membership", "Newsletter"],
    icon: "book-open",
  },
  {
    id: "agency",
    label: "Agency",
    shortLabel: "Agency",
    description: "Creative studios, marketing teams, and product shops",
    defaultMonetization: "Monthly growth retainers, sprint engagements, and audit packages",
    defaultPages: ["Hero", "Studio", "Capabilities", "Case Studies", "Pricing", "Contact"],
    icon: "layers",
  },
  {
    id: "saas",
    label: "SaaS/App",
    shortLabel: "SaaS/App",
    description: "Software products, developer tools, and team apps",
    defaultMonetization: "Monthly and annual tiered software subscriptions",
    defaultPages: ["Hero", "Overview", "Product Modules", "Testimonials", "Pricing", "FAQ", "Contact"],
    icon: "cpu",
  },
  {
    id: "education",
    label: "Education",
    shortLabel: "Education",
    description: "Courses, academies, tutoring hubs, and bootcamps",
    defaultMonetization: "Cohort tuition, self-paced course access, and mentorship plans",
    defaultPages: ["Hero", "Curriculum", "Outcomes", "Student Stories", "Tuition", "FAQ", "Enroll"],
    icon: "graduation-cap",
  },
  {
    id: "health",
    label: "Health/Fitness",
    shortLabel: "Health",
    description: "Clinics, coaching studios, wellness, and athletic labs",
    defaultMonetization: "Monthly coaching memberships, studio passes, and nutrition plans",
    defaultPages: ["Hero", "Philosophy", "Programs", "Coaches", "Testimonials", "Membership", "Book"],
    icon: "heart-pulse",
  },
  {
    id: "real-estate",
    label: "Real Estate",
    shortLabel: "Real Estate",
    description: "Residential brokerages, architectural homes, and rentals",
    defaultMonetization: "Property brokerage commissions, private showings, and advisory",
    defaultPages: ["Hero", "Firm", "Featured Listings", "Advisory", "Client Notes", "Contact"],
    icon: "building",
  },
  {
    id: "travel",
    label: "Travel",
    shortLabel: "Travel",
    description: "Boutique tours, eco-expeditions, and curated retreats",
    defaultMonetization: "Curated trip bookings, private guide charters, and group departures",
    defaultPages: ["Hero", "Philosophy", "Itineraries", "Field Notes", "Reviews", "FAQ", "Book"],
    icon: "compass",
  },
  {
    id: "nonprofit",
    label: "Nonprofit",
    shortLabel: "Nonprofit",
    description: "Community initiatives, foundations, and environmental causes",
    defaultMonetization: "Monthly community donors, impact grants, and corporate sponsorship",
    defaultPages: ["Hero", "Mission", "Programs", "Annual Impact", "Stories", "Donate", "Contact"],
    icon: "globe",
  },
  {
    id: "income",
    label: "Income/Online Earning Project",
    shortLabel: "Income Project",
    description: "Online income models, digital products, and scalable solo ventures",
    defaultMonetization: "Digital products, affiliate partnerships, SaaS tools, or remote retainers",
    defaultPages: ["Hero", "Opportunity", "Revenue Streams", "Roadmap", "Starter Plans", "FAQ", "Join"],
    icon: "trending-up",
  },
];

export function getWebsiteCategoryDef(category: WebsiteCategoryId): WebsiteCategoryDefinition {
  return (
    WEBSITE_CATEGORIES.find((c) => c.id === category) || WEBSITE_CATEGORIES[0]
  );
}

export interface WebsiteStarterTemplate {
  id: string;
  category: WebsiteCategoryId;
  title: string;
  subtitle: string;
  prompt: string;
  previewAccent: string;
  previewBg: string;
  previewIsDark: boolean;
  defaultSiteName: string;
}

export const WEBSITE_STARTERS: WebsiteStarterTemplate[] = [
  {
    id: "starter-business-ops",
    category: "business",
    title: "Northstar Operations Advisory",
    subtitle: "Supply-chain & process consulting for mid-market manufacturers",
    prompt: "Create a trustworthy consulting website for Northstar Operations Advisory helping manufacturing businesses cut warehouse bottlenecks and modernize scheduling.",
    previewAccent: "#1D4ED8",
    previewBg: "#F8FAFC",
    previewIsDark: false,
    defaultSiteName: "Northstar Operations",
  },
  {
    id: "starter-ecommerce-roastery",
    category: "ecommerce",
    title: "Kestrel Craft Roasters",
    subtitle: "Single-origin specialty coffee beans & ceramic pour-over gear",
    prompt: "Build an e-commerce coffee shop website for Kestrel Craft Roasters selling small-batch single-origin beans, tasting flights, and monthly subscriptions.",
    previewAccent: "#B45309",
    previewBg: "#FAF7F2",
    previewIsDark: false,
    defaultSiteName: "Kestrel Craft Roasters",
  },
  {
    id: "starter-portfolio-architect",
    category: "portfolio",
    title: "Tariq Mansoor Studio",
    subtitle: "Architectural portfolio & spatial interior work",
    prompt: "Design a refined architectural portfolio website for Tariq Mansoor Studio showcasing residential courtyard homes, materials research, and private commissions.",
    previewAccent: "#D97706",
    previewBg: "#111827",
    previewIsDark: true,
    defaultSiteName: "Tariq Mansoor Studio",
  },
  {
    id: "starter-restaurant-bistro",
    category: "restaurant",
    title: "Zaytoun Courtyard Kitchen",
    subtitle: "Wood-fired Mediterranean dining & seasonal tasting menu",
    prompt: "Create a restaurant website for Zaytoun Courtyard Kitchen featuring charcoal-grilled specialties, weekend brunch, chef tasting tables, and instant reservations.",
    previewAccent: "#9F1239",
    previewBg: "#FFFBF7",
    previewIsDark: false,
    defaultSiteName: "Zaytoun Kitchen",
  },
  {
    id: "starter-blog-fieldnotes",
    category: "blog",
    title: "Civic Craft Dispatch",
    subtitle: "Independent essays on urban architecture, climate & design",
    prompt: "Build an editorial publication and newsletter blog called Civic Craft Dispatch covering practical urban design, transit, and sustainable neighborhoods.",
    previewAccent: "#0F766E",
    previewBg: "#F9FAFB",
    previewIsDark: false,
    defaultSiteName: "Civic Craft Dispatch",
  },
  {
    id: "starter-agency-kinetic",
    category: "agency",
    title: "Verve & Ember Digital",
    subtitle: "Conversion design, product launches & growth sprints",
    prompt: "Create a bold creative digital agency website for Verve & Ember specializing in brand identity, high-converting product pages, and B2B demand generation.",
    previewAccent: "#EA580C",
    previewBg: "#09090B",
    previewIsDark: true,
    defaultSiteName: "Verve & Ember",
  },
  {
    id: "starter-saas-ledger",
    category: "saas",
    title: "ClearPulse Analytics",
    subtitle: "Real-time unit economics & subscription cohort platform",
    prompt: "Build a crisp SaaS product website for ClearPulse Analytics helping subscription teams forecast retention, spot churn signals, and automate weekly revenue digests.",
    previewAccent: "#2563EB",
    previewBg: "#FFFFFF",
    previewIsDark: false,
    defaultSiteName: "ClearPulse",
  },
  {
    id: "starter-education-academy",
    category: "education",
    title: "Meridian Code Academy",
    subtitle: "Mentor-led full-stack engineering & practical math cohorts",
    prompt: "Create an education academy website for Meridian Code Academy offering live weekend engineering cohorts, code reviews, and job-ready portfolio projects.",
    previewAccent: "#4338CA",
    previewBg: "#F5F7FF",
    previewIsDark: false,
    defaultSiteName: "Meridian Academy",
  },
  {
    id: "starter-health-studio",
    category: "health",
    title: "Stride & Balance Club",
    subtitle: "Strength training, mobility recovery & sports physiotherapy",
    prompt: "Create an energetic health and fitness studio website for Stride & Balance Club offering small-group strength conditioning, physiotherapy assessments, and recovery plans.",
    previewAccent: "#16A34A",
    previewBg: "#0F172A",
    previewIsDark: true,
    defaultSiteName: "Stride & Balance",
  },
  {
    id: "starter-realestate-homes",
    category: "real-estate",
    title: "Cedarline Properties",
    subtitle: "Curated hillside residences & transparent buyer advisory",
    prompt: "Build a real estate website for Cedarline Properties showcasing verified family residences, neighborhood walkability guides, and private viewing requests.",
    previewAccent: "#0369A1",
    previewBg: "#F8FAFC",
    previewIsDark: false,
    defaultSiteName: "Cedarline Properties",
  },
  {
    id: "starter-travel-hunza",
    category: "travel",
    title: "Karakoram Trails Collective",
    subtitle: "Small-group mountain treks & eco-lodge journeys in northern valleys",
    prompt: "Design a travel expedition website for Karakoram Trails Collective organizing guided mountain treks, heritage homestays, and photography tours across Hunza and Skardu.",
    previewAccent: "#0D9488",
    previewBg: "#F0FDF4",
    previewIsDark: false,
    defaultSiteName: "Karakoram Trails",
  },
  {
    id: "starter-nonprofit-water",
    category: "nonprofit",
    title: "Clean Springs Initiative",
    subtitle: "Community-owned solar water filtration for rural villages",
    prompt: "Create a nonprofit website for Clean Springs Initiative highlighting solar water wells installed, transparent annual impact metrics, and monthly donor pledges.",
    previewAccent: "#0284C7",
    previewBg: "#FFFFFF",
    previewIsDark: false,
    defaultSiteName: "Clean Springs",
  },
  {
    id: "starter-income-templates",
    category: "income",
    title: "Niche Notion & Spreadsheet Studio",
    subtitle: "Online digital template store + affiliate toolkit business",
    prompt: "Research and build an online earning website for selling specialized Notion & Excel business templates with free lead magnets and affiliate partner resources.",
    previewAccent: "#059669",
    previewBg: "#0B132B",
    previewIsDark: true,
    defaultSiteName: "LedgerKit Studio",
  },
];

export const DISTINCT_SITE_THEMES: Record<WebsiteCategoryId, WebsiteThemeSpec[]> = {
  business: [
    {
      id: "business-slate-editorial",
      name: "Executive Slate",
      layoutStyle: "editorial-split",
      isDark: false,
      displayFont: "Plus Jakarta Sans",
      bodyFont: "Public Sans",
      canvas: "#F8FAFC",
      surface: "#FFFFFF",
      surfaceAlt: "#F1F5F9",
      ink: "#0F172A",
      mutedInk: "#475569",
      accent: "#1E40AF",
      accentInk: "#FFFFFF",
      border: "#E2E8F0",
      radiusPx: 10,
      iconSet: ["briefcase", "shield-check", "bar-chart", "clock", "check-circle", "mail"],
    },
    {
      id: "business-charcoal-bento",
      name: "Graphite Boardroom",
      layoutStyle: "modern-bento",
      isDark: true,
      displayFont: "Outfit",
      bodyFont: "DM Sans",
      canvas: "#0B0F17",
      surface: "#141A26",
      surfaceAlt: "#1B2333",
      ink: "#F8FAFC",
      mutedInk: "#94A3B8",
      accent: "#38BDF8",
      accentInk: "#082F49",
      border: "#263145",
      radiusPx: 12,
      iconSet: ["briefcase", "target", "trending-up", "layers", "check-circle", "phone"],
    },
  ],
  ecommerce: [
    {
      id: "ecommerce-linen-gallery",
      name: "Warm Travertine Store",
      layoutStyle: "commerce-showcase",
      isDark: false,
      displayFont: "Fraunces",
      bodyFont: "DM Sans",
      canvas: "#FAF8F5",
      surface: "#FFFFFF",
      surfaceAlt: "#F3EFE8",
      ink: "#1C1917",
      mutedInk: "#57534E",
      accent: "#B45309",
      accentInk: "#FFFFFF",
      border: "#E7E2DA",
      radiusPx: 14,
      iconSet: ["shopping-bag", "package", "truck", "sparkles", "shield-check", "star"],
    },
    {
      id: "ecommerce-crisp-nordic",
      name: "Nordic Studio Retail",
      layoutStyle: "commerce-showcase",
      isDark: false,
      displayFont: "Bricolage Grotesque",
      bodyFont: "Plus Jakarta Sans",
      canvas: "#FFFFFF",
      surface: "#F8FAFC",
      surfaceAlt: "#F1F5F9",
      ink: "#111827",
      mutedInk: "#4B5563",
      accent: "#0F766E",
      accentInk: "#FFFFFF",
      border: "#E5E7EB",
      radiusPx: 8,
      iconSet: ["shopping-bag", "tag", "truck", "award", "check-circle", "mail"],
    },
  ],
  portfolio: [
    {
      id: "portfolio-dark-atelier",
      name: "Midnight Atelier",
      layoutStyle: "dark-atelier",
      isDark: true,
      displayFont: "Cormorant Garamond",
      bodyFont: "Plus Jakarta Sans",
      canvas: "#0E0F12",
      surface: "#17191E",
      surfaceAlt: "#1F2229",
      ink: "#F4F4F5",
      mutedInk: "#A1A1AA",
      accent: "#EAB308",
      accentInk: "#18181B",
      border: "#27272A",
      radiusPx: 6,
      iconSet: ["palette", "compass", "layers", "award", "eye", "mail"],
    },
    {
      id: "portfolio-paper-monograph",
      name: "Gallery Monograph",
      layoutStyle: "editorial-split",
      isDark: false,
      displayFont: "Playfair Display",
      bodyFont: "Manrope",
      canvas: "#F9F8F6",
      surface: "#FFFFFF",
      surfaceAlt: "#EFECE6",
      ink: "#18181B",
      mutedInk: "#52525B",
      accent: "#18181B",
      accentInk: "#FFFFFF",
      border: "#E4E4E7",
      radiusPx: 4,
      iconSet: ["palette", "grid", "pen-tool", "award", "arrow-right", "mail"],
    },
  ],
  restaurant: [
    {
      id: "restaurant-bistro-burgundy",
      name: "Hearth & Table",
      layoutStyle: "classic-column",
      isDark: false,
      displayFont: "Playfair Display",
      bodyFont: "Lora",
      canvas: "#FFFDF9",
      surface: "#FFFFFF",
      surfaceAlt: "#FDF3EC",
      ink: "#231915",
      mutedInk: "#6B564C",
      accent: "#9F1239",
      accentInk: "#FFFFFF",
      border: "#EFE2D9",
      radiusPx: 10,
      iconSet: ["utensils", "flame", "clock", "map-pin", "star", "phone"],
    },
    {
      id: "restaurant-olive-evening",
      name: "Evening Courtyard",
      layoutStyle: "dark-atelier",
      isDark: true,
      displayFont: "Fraunces",
      bodyFont: "DM Sans",
      canvas: "#121612",
      surface: "#1B211B",
      surfaceAlt: "#232B23",
      ink: "#F6F7F4",
      mutedInk: "#B4BEB2",
      accent: "#D97706",
      accentInk: "#FFFFFF",
      border: "#2E382E",
      radiusPx: 10,
      iconSet: ["utensils", "coffee", "clock", "map-pin", "heart", "phone"],
    },
  ],
  blog: [
    {
      id: "blog-broadsheet-ink",
      name: "Broadsheet Editorial",
      layoutStyle: "classic-column",
      isDark: false,
      displayFont: "Playfair Display",
      bodyFont: "Source Serif 4",
      canvas: "#FBFBF9",
      surface: "#FFFFFF",
      surfaceAlt: "#F3F2EE",
      ink: "#141413",
      mutedInk: "#57534E",
      accent: "#0F766E",
      accentInk: "#FFFFFF",
      border: "#E5E5E0",
      radiusPx: 6,
      iconSet: ["book-open", "feather", "bookmark", "clock", "mail", "globe"],
    },
  ],
  agency: [
    {
      id: "agency-obsidian-signal",
      name: "Obsidian Studio",
      layoutStyle: "modern-bento",
      isDark: true,
      displayFont: "Bricolage Grotesque",
      bodyFont: "Manrope",
      canvas: "#09090B",
      surface: "#131317",
      surfaceAlt: "#1C1C22",
      ink: "#FAFAFA",
      mutedInk: "#A1A1AA",
      accent: "#F97316",
      accentInk: "#FFFFFF",
      border: "#27272F",
      radiusPx: 12,
      iconSet: ["layers", "zap", "target", "trending-up", "award", "arrow-right"],
    },
    {
      id: "agency-cobalt-grid",
      name: "Swiss Cobalt",
      layoutStyle: "editorial-split",
      isDark: false,
      displayFont: "Outfit",
      bodyFont: "Plus Jakarta Sans",
      canvas: "#FFFFFF",
      surface: "#F8FAFC",
      surfaceAlt: "#EFF6FF",
      ink: "#09090B",
      mutedInk: "#475569",
      accent: "#1D4ED8",
      accentInk: "#FFFFFF",
      border: "#E2E8F0",
      radiusPx: 8,
      iconSet: ["layers", "compass", "bar-chart", "zap", "check-circle", "mail"],
    },
  ],
  saas: [
    {
      id: "saas-crisp-product",
      name: "Daylight Product",
      layoutStyle: "modern-bento",
      isDark: false,
      displayFont: "Plus Jakarta Sans",
      bodyFont: "DM Sans",
      canvas: "#FFFFFF",
      surface: "#F8FAFC",
      surfaceAlt: "#EFF6FF",
      ink: "#0F172A",
      mutedInk: "#475569",
      accent: "#2563EB",
      accentInk: "#FFFFFF",
      border: "#E2E8F0",
      radiusPx: 12,
      iconSet: ["cpu", "zap", "shield-check", "bar-chart", "layers", "check-circle"],
    },
    {
      id: "saas-deep-telemetry",
      name: "Obsidian Telemetry",
      layoutStyle: "dark-atelier",
      isDark: true,
      displayFont: "Outfit",
      bodyFont: "Public Sans",
      canvas: "#0B1120",
      surface: "#111A2E",
      surfaceAlt: "#17233D",
      ink: "#F8FAFC",
      mutedInk: "#94A3B8",
      accent: "#06B6D4",
      accentInk: "#042F2E",
      border: "#223254",
      radiusPx: 10,
      iconSet: ["cpu", "activity", "lock", "bar-chart", "zap", "check-circle"],
    },
  ],
  education: [
    {
      id: "education-campus-indigo",
      name: "Modern Campus",
      layoutStyle: "editorial-split",
      isDark: false,
      displayFont: "Manrope",
      bodyFont: "DM Sans",
      canvas: "#F7F8FC",
      surface: "#FFFFFF",
      surfaceAlt: "#EEF2FF",
      ink: "#1E1B4B",
      mutedInk: "#475569",
      accent: "#4338CA",
      accentInk: "#FFFFFF",
      border: "#E0E7FF",
      radiusPx: 12,
      iconSet: ["graduation-cap", "book-open", "users", "award", "check-circle", "clock"],
    },
  ],
  health: [
    {
      id: "health-kinetic-dark",
      name: "Kinetic Performance",
      layoutStyle: "modern-bento",
      isDark: true,
      displayFont: "Barlow Condensed",
      bodyFont: "DM Sans",
      canvas: "#0C1214",
      surface: "#141D20",
      surfaceAlt: "#1B282C",
      ink: "#F8FAFC",
      mutedInk: "#94A3B8",
      accent: "#22C55E",
      accentInk: "#052E16",
      border: "#24353A",
      radiusPx: 10,
      iconSet: ["heart-pulse", "activity", "shield-check", "clock", "users", "calendar"],
    },
    {
      id: "health-clinical-calm",
      name: "Calm Botanical Care",
      layoutStyle: "editorial-split",
      isDark: false,
      displayFont: "Plus Jakarta Sans",
      bodyFont: "Public Sans",
      canvas: "#F7FAF9",
      surface: "#FFFFFF",
      surfaceAlt: "#ECFDF5",
      ink: "#0F172A",
      mutedInk: "#475569",
      accent: "#059669",
      accentInk: "#FFFFFF",
      border: "#D1FAE5",
      radiusPx: 14,
      iconSet: ["heart-pulse", "shield-check", "calendar", "users", "check-circle", "phone"],
    },
  ],
  "real-estate": [
    {
      id: "realestate-stone-harbor",
      name: "Harbor Stone",
      layoutStyle: "commerce-showcase",
      isDark: false,
      displayFont: "Cormorant Garamond",
      bodyFont: "Plus Jakarta Sans",
      canvas: "#F8FAFC",
      surface: "#FFFFFF",
      surfaceAlt: "#F1F5F9",
      ink: "#0F172A",
      mutedInk: "#475569",
      accent: "#0369A1",
      accentInk: "#FFFFFF",
      border: "#E2E8F0",
      radiusPx: 8,
      iconSet: ["building", "map-pin", "shield-check", "key", "compass", "phone"],
    },
  ],
  travel: [
    {
      id: "travel-alpine-journal",
      name: "Alpine Field Journal",
      layoutStyle: "editorial-split",
      isDark: false,
      displayFont: "Fraunces",
      bodyFont: "DM Sans",
      canvas: "#F5FAF8",
      surface: "#FFFFFF",
      surfaceAlt: "#E6F4F1",
      ink: "#102A28",
      mutedInk: "#3F5E5A",
      accent: "#0D9488",
      accentInk: "#FFFFFF",
      border: "#CDEAE5",
      radiusPx: 14,
      iconSet: ["compass", "map-pin", "sun", "camera", "shield-check", "calendar"],
    },
  ],
  nonprofit: [
    {
      id: "nonprofit-civic-impact",
      name: "Civic Impact Report",
      layoutStyle: "classic-column",
      isDark: false,
      displayFont: "Playfair Display",
      bodyFont: "Public Sans",
      canvas: "#FFFFFF",
      surface: "#F8FAFC",
      surfaceAlt: "#E0F2FE",
      ink: "#0F172A",
      mutedInk: "#475569",
      accent: "#0284C7",
      accentInk: "#FFFFFF",
      border: "#E2E8F0",
      radiusPx: 10,
      iconSet: ["globe", "heart", "users", "shield-check", "trending-up", "mail"],
    },
  ],
  income: [
    {
      id: "income-emerald-ledger",
      name: "Venture Blueprint Dark",
      layoutStyle: "modern-bento",
      isDark: true,
      displayFont: "Outfit",
      bodyFont: "Plus Jakarta Sans",
      canvas: "#081018",
      surface: "#101B27",
      surfaceAlt: "#162638",
      ink: "#F8FAFC",
      mutedInk: "#94A3B8",
      accent: "#10B981",
      accentInk: "#022C22",
      border: "#203347",
      radiusPx: 12,
      iconSet: ["trending-up", "dollar-sign", "layers", "shield-check", "compass", "check-circle"],
    },
    {
      id: "income-clean-creator",
      name: "Creator Revenue Studio",
      layoutStyle: "editorial-split",
      isDark: false,
      displayFont: "Bricolage Grotesque",
      bodyFont: "DM Sans",
      canvas: "#F9FAFB",
      surface: "#FFFFFF",
      surfaceAlt: "#ECFDF5",
      ink: "#111827",
      mutedInk: "#4B5563",
      accent: "#047857",
      accentInk: "#FFFFFF",
      border: "#E5E7EB",
      radiusPx: 12,
      iconSet: ["trending-up", "shopping-bag", "book-open", "zap", "shield-check", "mail"],
    },
  ],
};

export const STYLE_PREFERENCE_OPTIONS = [
  "Auto (Match Category)",
  "Modern Editorial",
  "Bold Dark Studio",
  "Warm Craft",
  "Minimalist Tech",
  "Classic Luxury Serif",
];

export const COLOR_PALETTE_OPTIONS: Array<{
  id: string;
  label: string;
  accent?: string;
  accentInk?: string;
}> = [
  { id: "auto", label: "Auto (Theme Default)" },
  { id: "cobalt", label: "Cobalt Blue", accent: "#1D4ED8", accentInk: "#FFFFFF" },
  { id: "emerald", label: "Emerald Green", accent: "#059669", accentInk: "#FFFFFF" },
  { id: "amber", label: "Warm Amber", accent: "#B45309", accentInk: "#FFFFFF" },
  { id: "crimson", label: "Deep Rose", accent: "#BE123C", accentInk: "#FFFFFF" },
  { id: "indigo", label: "Royal Indigo", accent: "#4338CA", accentInk: "#FFFFFF" },
  { id: "teal", label: "Ocean Teal", accent: "#0F766E", accentInk: "#FFFFFF" },
];

export interface WizardQuestionDef {
  id: keyof WebsiteWizardAnswers | "contact";
  label: string;
  prompt: string;
  placeholder: string;
  incomeOnly?: boolean;
}

export const WEBSITE_WIZARD_QUESTIONS: WizardQuestionDef[] = [
  {
    id: "siteName",
    label: "Site or business name",
    prompt: "What should the website be called?",
    placeholder: "e.g., Horizon Roast Co. or Nadia Digital Studio",
  },
  {
    id: "purpose",
    label: "Main purpose",
    prompt: "What is the main goal visitors should complete?",
    placeholder: "e.g., Book a consultation, buy curated bundles, or join a cohort",
  },
  {
    id: "audience",
    label: "Target audience",
    prompt: "Who is this website built for?",
    placeholder: "e.g., Busy founders, local families, freelance creators",
  },
  {
    id: "pages",
    label: "Sections & pages",
    prompt: "Which sections do you want included?",
    placeholder: "Hero, About, Services/Products, Pricing, Testimonials, FAQ, Contact",
  },
  {
    id: "stylePreference",
    label: "Visual style",
    prompt: "Pick an aesthetic direction for the layout and typography.",
    placeholder: "Modern Editorial, Bold Dark Studio, Warm Craft...",
  },
  {
    id: "colorPreference",
    label: "Color palette",
    prompt: "Choose a signature accent color or leave on Auto.",
    placeholder: "Auto, Cobalt Blue, Emerald Green, Warm Amber...",
  },
  {
    id: "contact",
    label: "Contact details",
    prompt: "How should visitors reach you? (Email, phone, city)",
    placeholder: "hello@yourbrand.com, +1 555 014 8820, Austin TX",
  },
  {
    id: "monetization",
    label: "Monetization model",
    prompt: "How does this project earn revenue?",
    placeholder: "e.g., Digital templates, affiliate reviews, paid memberships",
    incomeOnly: true,
  },
];

const INCOME_KEYWORDS_RE =
  /\b(income|earn|earning|online\s+earning|passive\s+income|side\s+hustle|make\s+money|monetize|monetization|dropshipping|affiliate|print\s+on\s+demand|digital\s+product|notion\s+template|micro\s*saas|freelanc(e|ing)\s+business|youtube\s+automation|amazon\s+fba|reselling|newsletter\s+business|kamai|paise\s+kamana)\b/i;

export function isIncomeProjectRequest(prompt: string, category?: WebsiteCategoryId): boolean {
  if (category === "income") return true;
  return INCOME_KEYWORDS_RE.test((prompt || "").trim());
}

export function inferCategoryFromPrompt(prompt: string, selected?: WebsiteCategoryId): WebsiteCategoryId {
  if (selected) return selected;
  const p = (prompt || "").toLowerCase();
  if (INCOME_KEYWORDS_RE.test(p)) return "income";
  if (/\b(shop|store|ecommerce|e-commerce|product|merch|cart|buy)\b/.test(p)) return "ecommerce";
  if (/\b(restaurant|cafe|bistro|bakery|menu|kitchen|food|catering)\b/.test(p)) return "restaurant";
  if (/\b(portfolio|photographer|architect|designer|illustrator|cv|resume)\b/.test(p)) return "portfolio";
  if (/\b(blog|magazine|journal|newsletter|articles|editorial)\b/.test(p)) return "blog";
  if (/\b(agency|marketing|branding|creative\s+studio|consulting\s+firm)\b/.test(p)) return "agency";
  if (/\b(saas|software|app|platform|analytics|dashboard|api)\b/.test(p)) return "saas";
  if (/\b(school|academy|course|tutor|bootcamp|learn|education)\b/.test(p)) return "education";
  if (/\b(fitness|gym|clinic|health|wellness|yoga|coach|physio)\b/.test(p)) return "health";
  if (/\b(real\s*estate|property|properties|homes|apartments|broker)\b/.test(p)) return "real-estate";
  if (/\b(travel|tour|retreat|trek|hotel|expedition|trip)\b/.test(p)) return "travel";
  if (/\b(nonprofit|charity|foundation|community|donate|ngo)\b/.test(p)) return "nonprofit";
  return "business";
}

function stableHash(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

export function deriveSiteNameFromPrompt(prompt: string, category: WebsiteCategoryId): string {
  const clean = (prompt || "").replace(/\s+/g, " ").trim();
  const exactMatch = clean.match(/(?:exact\s+)?(?:title|heading|site name|business name)(?:\s+and\s+(?:title|heading))?\s*(?:must be:?|is:?|:)\s*["']?([A-Z][A-Za-z0-9&'\- ]{1,60}?)(?:["'.]|$)/i); if (exactMatch?.[1]) return exactMatch[1].trim(); const namedMatch =
    clean.match(/\b(?:called|named|for)\s+["']?([A-Z][A-Za-z0-9&'\-]+(?:\s+[A-Z&][A-Za-z0-9&'\-]+){0,3})/) ||
    clean.match(/^([A-Z][A-Za-z0-9&'\-]+(?:\s+[A-Z][A-Za-z0-9&'\-]+){0,2})\s+(?:website|site|store|studio)/);
  if (namedMatch?.[1]) {
    const candidate = namedMatch[1].trim();
    if (candidate) {
      return candidate;
    }
  }
  const catDef = getWebsiteCategoryDef(category);
  const fallbacks: Record<WebsiteCategoryId, string> = {
    business: "Harborline Advisory",
    ecommerce: "Kestrel Goods Co.",
    portfolio: "Raza Craft Studio",
    restaurant: "Saffron Hearth Kitchen",
    blog: "Fieldwork Journal",
    agency: "Northbridge Studio",
    saas: "SignalDesk Cloud",
    education: "Meridian Learning",
    health: "Vitality Motion Lab",
    "real-estate": "Oakridge Realty",
    travel: "Summitline Expeditions",
    nonprofit: "Brightwell Foundation",
    income: "VentureCraft Blueprint",
  };
  return fallbacks[category] || `${catDef.shortLabel} Studio`;
}

export function applyWizardDefaults(
  partial: Partial<WebsiteWizardAnswers> | undefined,
  prompt: string,
  category: WebsiteCategoryId
): WebsiteWizardAnswers {
  const catDef = getWebsiteCategoryDef(category);
  const siteName =
    partial?.siteName?.trim() || deriveSiteNameFromPrompt(prompt, category);
  const slug = siteName.toLowerCase().replace(/[^a-z0-9]+/g, "") || "brand";
  return {
    siteName,
    purpose:
      partial?.purpose?.trim() ||
      (prompt.trim()
        ? `Deliver a clear, trustworthy web presence for ${siteName}: ${prompt.trim().slice(0, 140)}`
        : `Present ${siteName}'s core ${catDef.shortLabel.toLowerCase()} offer and convert visitors cleanly.`),
    audience:
      partial?.audience?.trim() ||
      (category === "income"
        ? "Aspiring builders, solo founders, and practical learners seeking transparent execution"
        : "Discerning customers and decision-makers looking for proven quality and clear pricing"),
    pages:
      Array.isArray(partial?.pages) && partial.pages.length > 0
        ? partial.pages.map((p) => p.trim()).filter(Boolean)
        : [...catDef.defaultPages],
    stylePreference: partial?.stylePreference?.trim() || "Auto (Match Category)",
    colorPreference: partial?.colorPreference?.trim() || "auto",
    contactEmail: partial?.contactEmail?.trim() || `hello@${slug}.com`,
    contactPhone: partial?.contactPhone?.trim() || "+1 (555) 234-8910",
    location: partial?.location?.trim() || "Remote & Worldwide",
    monetization: partial?.monetization?.trim() || catDef.defaultMonetization,
  };
}

export function pickThemeForSite(options: {
  category: WebsiteCategoryId;
  prompt: string;
  stylePreference?: string;
  colorPreference?: string;
  variantSeed?: number;
}): WebsiteThemeSpec {
  const pool = DISTINCT_SITE_THEMES[options.category] || DISTINCT_SITE_THEMES.business;
  const seedNum =
    typeof options.variantSeed === "number"
      ? options.variantSeed
      : stableHash(`${options.category}:${options.prompt}:${options.stylePreference || ""}`);
  let base = { ...pool[seedNum % pool.length] };

  const styleLower = (options.stylePreference || "").toLowerCase();
  if (styleLower.includes("dark")) {
    const darkTheme = pool.find((t) => t.isDark) || DISTINCT_SITE_THEMES.agency[0];
    base = {
      ...base,
      ...darkTheme,
      id: `${options.category}-dark-${seedNum % 97}`,
      name: `${darkTheme.name} (Custom Dark)`,
    };
  } else if (styleLower.includes("editorial") || styleLower.includes("luxury") || styleLower.includes("serif")) {
    base = {
      ...base,
      id: `${options.category}-editorial-${seedNum % 97}`,
      layoutStyle: "editorial-split",
      displayFont: styleLower.includes("luxury") ? "Cormorant Garamond" : "Playfair Display",
      bodyFont: "Source Serif 4",
      isDark: false,
      canvas: "#FAF9F6",
      surface: "#FFFFFF",
      surfaceAlt: "#F2EFE9",
      ink: "#18181B",
      mutedInk: "#52525B",
      border: "#E4E1DA",
      radiusPx: 6,
    };
  } else if (styleLower.includes("minimalist") || styleLower.includes("tech")) {
    base = {
      ...base,
      id: `${options.category}-minimal-${seedNum % 97}`,
      layoutStyle: "modern-bento",
      displayFont: "Plus Jakarta Sans",
      bodyFont: "DM Sans",
      isDark: false,
      canvas: "#FFFFFF",
      surface: "#F8FAFC",
      surfaceAlt: "#F1F5F9",
      ink: "#0F172A",
      mutedInk: "#475569",
      border: "#E2E8F0",
      radiusPx: 10,
    };
  } else if (styleLower.includes("warm")) {
    base = {
      ...base,
      id: `${options.category}-warm-${seedNum % 97}`,
      layoutStyle: "classic-column",
      displayFont: "Fraunces",
      bodyFont: "DM Sans",
      isDark: false,
      canvas: "#FFFDF8",
      surface: "#FFFFFF",
      surfaceAlt: "#FEF3C7",
      ink: "#292524",
      mutedInk: "#57534E",
      border: "#EDE5D8",
      radiusPx: 14,
    };
  } else {
    base.id = `${base.id}-${seedNum % 97}`;
  }

  // Apply explicit color preference if specified
  const colorLower = (options.colorPreference || "").trim().toLowerCase();
  const paletteMatch = COLOR_PALETTE_OPTIONS.find(
    (c) => c.id === colorLower || c.label.toLowerCase() === colorLower
  );
  if (paletteMatch?.accent) {
    base.accent = paletteMatch.accent;
    base.accentInk = paletteMatch.accentInk || "#FFFFFF";
  } else if (/^#[0-9a-f]{6}$/i.test(colorLower)) {
    base.accent = colorLower;
    base.accentInk = "#FFFFFF";
  }

  return base;
}

export function isSafeExternalHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function normalizeSourceUrl(rawUrl: string): string | null {
  if (typeof rawUrl !== "string") return null;
  // Strip trailing sentence punctuation often attached in prose/markdown
  const trimmed = rawUrl.trim().replace(/[),.;:!?'"`>\]]+$/, "");
  if (!isSafeExternalHttpUrl(trimmed)) return null;
  try {
    const u = new URL(trimmed);
    // Normalize bare trailing slash on root paths only for deduplication
    return u.pathname === "/" && !u.search && !u.hash ? `${u.protocol}//${u.host}/` : u.href;
  } catch {
    return null;
  }
}

export function extractUrlsFromGroundedText(text: string): WebsiteIncomeSource[] {
  if (!text || typeof text !== "string") return [];
  const found = new Map<string, WebsiteIncomeSource>();
  const add = (url: string, title?: string) => {
    const norm = normalizeSourceUrl(url);
    if (!norm || found.has(norm)) return;
    let host = norm;
    try {
      host = new URL(norm).hostname.replace(/^www\./, "");
    } catch {
      // keep raw
    }
    const cleanTitle =
      title && title.trim() && !/^https?:\/\//i.test(title.trim())
        ? title.trim().slice(0, 120)
        : host;
    found.set(norm, { title: cleanTitle, url: norm });
  };

  // 1. Markdown links [Title](https://...)
  const mdRe = /\[([^\]\n]{2,120})\]\((https?:\/\/[^\s)<>]+)\)/gi;
  let match: RegExpExecArray | null;
  while ((match = mdRe.exec(text)) !== null) {
    add(match[2], match[1]);
  }

  // 2. Bare URLs in text
  const urlRe = /https?:\/\/[^\s<>"'`\])]+/gi;
  while ((match = urlRe.exec(text)) !== null) {
    add(match[0]);
  }

  return Array.from(found.values()).slice(0, 10);
}

export function extractIncomeSourcesFromGrounding(
  rawResponse: unknown,
  groundedText?: string
): WebsiteIncomeSource[] {
  const deduped = new Map<string, WebsiteIncomeSource>();
  const addSource = (url?: unknown, title?: unknown) => {
    if (typeof url !== "string") return;
    const cleanUrl = normalizeSourceUrl(url);
    if (!cleanUrl) return;
    let host = cleanUrl;
    try {
      host = new URL(cleanUrl).hostname.replace(/^www\./, "");
    } catch {
      // keep raw
    }
    const cleanTitle =
      typeof title === "string" && title.trim() ? title.trim().slice(0, 120) : host;
    const existing = deduped.get(cleanUrl);
    if (!existing) {
      deduped.set(cleanUrl, { title: cleanTitle, url: cleanUrl });
    } else if (existing.title === host && cleanTitle !== host) {
      deduped.set(cleanUrl, { title: cleanTitle, url: cleanUrl });
    }
  };

  if (rawResponse && typeof rawResponse === "object") {
    const obj = rawResponse as Record<string, unknown>;
    // REST API & @google/genai SDK shape: candidates[].groundingMetadata.groundingChunks[]
    const candidates = Array.isArray(obj.candidates) ? obj.candidates : [];
    for (const cand of candidates) {
      if (!cand || typeof cand !== "object") continue;
      const candObj = cand as Record<string, unknown>;
      const gm = candObj.groundingMetadata as Record<string, unknown> | undefined;
      const chunks = Array.isArray(gm?.groundingChunks) ? gm.groundingChunks : [];
      for (const ch of chunks) {
        if (!ch || typeof ch !== "object") continue;
        const chObj = ch as Record<string, unknown>;
        const web = chObj.web as Record<string, unknown> | undefined;
        if (web) addSource(web.uri ?? web.url, web.title);
        const retrieved = chObj.retrievedContext as Record<string, unknown> | undefined;
        if (retrieved) addSource(retrieved.uri ?? retrieved.url, retrieved.title);
      }

      // Direct candidate text fallback if caller did not pass groundedText separately
      if (!groundedText) {
        const parts = (candObj.content as { parts?: Array<{ text?: string }> } | undefined)?.parts;
        if (Array.isArray(parts)) {
          for (const part of parts) {
            if (typeof part?.text === "string" && part.text.trim()) {
              for (const s of extractUrlsFromGroundedText(part.text)) {
                addSource(s.url, s.title);
              }
            }
          }
        }
      }
    }

    // Interactions API shape: steps[].content[].annotations[] (url_citation) & google_search_result steps
    const steps = Array.isArray(obj.steps) ? obj.steps : [];
    for (const step of steps) {
      if (!step || typeof step !== "object") continue;
      const s = step as Record<string, unknown>;
      if (s.type === "model_output" && Array.isArray(s.content)) {
        for (const block of s.content) {
          if (!block || typeof block !== "object") continue;
          const b = block as Record<string, unknown>;
          if (Array.isArray(b.annotations)) {
            for (const ann of b.annotations) {
              if (!ann || typeof ann !== "object") continue;
              const a = ann as Record<string, unknown>;
              if (a.type === "url_citation") {
                addSource(a.url ?? a.uri, a.title);
              }
            }
          }
        }
      } else if (s.type === "google_search_result") {
        const results = Array.isArray(s.results) ? s.results : Array.isArray(s.content) ? s.content : [];
        for (const r of results) {
          if (!r || typeof r !== "object") continue;
          const item = r as Record<string, unknown>;
          addSource(item.url ?? item.uri, item.title);
        }
      }
    }
  }

  // Also extract any safe HTTP/HTTPS URLs directly mentioned in grounded response text
  if (groundedText && typeof groundedText === "string") {
    for (const s of extractUrlsFromGroundedText(groundedText)) {
      addSource(s.url, s.title);
    }
  }

  return Array.from(deduped.values()).slice(0, 10);
}

export function buildFallbackIncomeResearch(topic: string): WebsiteIncomeResearch {
  const cleanTopic = (topic || "Digital Product & Niche Service Venture").trim();
  return {
    topic: cleanTopic,
    summary: `${cleanTopic} is an online income venture focused on solving a specific recurring need for buyers or clients and monetizing through repeatable digital offers, commissions, or service packages.`,
    howItEarns: [
      "Core digital offers, product sales, or starter packages priced for immediate checkout or booking",
      "Tiered retainers, memberships, or recurring add-on plans for repeat customers",
      "Trusted partner or affiliate recommendations integrated cleanly into guides and resources",
    ],
    realisticSteps: [
      "1. Narrow to one clear customer problem and validate willingness to pay with 5–10 real conversations.",
      "2. Package a focused starter offer (template kit, service sprint, or curated catalog) with clear deliverables.",
      "3. Launch a dedicated landing page with transparent pricing, social proof, and a direct checkout or inquiry path.",
      "4. Publish practical case breakdowns and helpful guides weekly to build compounding search and referral traffic.",
      "5. Reinvest early profit into customer support, product updates, and higher-margin tier upgrades.",
    ],
    costsAndRisks: [
      "Initial costs: domain (~$12/yr), payment processor fees (~2.9% + $0.30), and basic tool subscriptions.",
      "Time horizon: most solo online ventures take 60–120 days of consistent outreach and content before steady revenue.",
      "Key risks: overly broad positioning, copycat competition, and relying on a single traffic platform.",
    ],
    sources: [],
    groundingMode: "ai-fallback",
    groundingLabel: "Live web search is temporarily unavailable (researched from model knowledge)",
    researchedAt: Date.now(),
  };
}

export function parseJsonObjectLoose(rawText: string): Record<string, unknown> | null {
  const clean = (rawText || "")
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  if (!clean) return null;
  try {
    const parsed = JSON.parse(clean);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    const start = clean.indexOf("{");
    const end = clean.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        const sliced = JSON.parse(clean.slice(start, end + 1));
        return sliced && typeof sliced === "object" && !Array.isArray(sliced)
          ? (sliced as Record<string, unknown>)
          : null;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export function stripForbiddenWatermarks(text: string, userSiteName = ""): string {
  if (!text) return "";
  const userAllowsOmni = /\bomni\b/i.test(userSiteName);
  let out = text
    .replace(/(?:made|built|created|powered|generated)\s+(?:with|by|using)\s+omni(?:\s+ai)?/gi, "")
    .replace(/<!--[\s\S]*?omni[\s\S]*?-->/gi, "")
    .replace(/<a[^>]*>[^<]*omni[^<]*<\/a>/gi, "");
  if (!userAllowsOmni) {
    out = out.replace(/\bOmni(?:\s+AI)?\b/g, userSiteName.trim() || "Brand Studio");
  }
  return out.replace(/\s{2,}/g, " ").trim();
}

export function hasWatermarkAttribution(html: string, userSiteName = ""): boolean {
  const lower = html.toLowerCase();
  const attributionPatterns = [
    /\b(?:made|built|created|powered|generated)\s+(?:with|by|using)\s+(?:omni|ai\s+builder)/i,
    /data-omni-watermark/i,
    /omni-logo/i,
  ];
  if (attributionPatterns.some((re) => re.test(html))) return true;
  if (!/\bomni\b/i.test(userSiteName) && /\bomni\b/.test(lower)) {
    return true;
  }
  return false;
}

export function buildDeterministicWebsiteSpec(options: {
  id?: string;
  category: WebsiteCategoryId;
  prompt: string;
  answers?: Partial<WebsiteWizardAnswers>;
  research?: WebsiteIncomeResearch | null;
  variantSeed?: number;
}): Omit<WebsiteProject, "html" | "createdAt" | "updatedAt"> {
  const answers = applyWizardDefaults(options.answers, options.prompt, options.category);
  const theme = pickThemeForSite({
    category: options.category,
    prompt: options.prompt,
    stylePreference: answers.stylePreference,
    colorPreference: answers.colorPreference,
    variantSeed: options.variantSeed,
  });
  const siteName = stripForbiddenWatermarks(answers.siteName, answers.siteName) || "Horizon Studio";
  const year = new Date().getFullYear();

  const plan = buildCategoryPlan(options.category, siteName, answers);
  const content = buildCategoryContent(options.category, siteName, answers, theme, year, options.research);

  return {
    id: options.id || `site_${Date.now().toString(36)}`,
    category: options.category,
    prompt: options.prompt,
    answers: { ...answers, siteName },
    plan,
    theme,
    content,
    research: options.research || null,
  };
}

function buildCategoryPlan(
  category: WebsiteCategoryId,
  siteName: string,
  answers: WebsiteWizardAnswers
): WebsitePlanSpec {
  const ctaByCategory: Record<WebsiteCategoryId, { primary: string; secondary: string; tagline: string }> = {
    business: {
      primary: "Schedule Consultation",
      secondary: "Explore Services",
      tagline: "Practical strategy and measurable execution",
    },
    ecommerce: {
      primary: "Shop Collection",
      secondary: "View Bundles",
      tagline: "Small-batch craft delivered to your door",
    },
    portfolio: {
      primary: "Start a Commission",
      secondary: "View Selected Work",
      tagline: "Thoughtful spatial and visual craft",
    },
    restaurant: {
      primary: "Reserve a Table",
      secondary: "Explore Menu",
      tagline: "Seasonal wood-fired cooking and warm hospitality",
    },
    blog: {
      primary: "Subscribe Free",
      secondary: "Read Latest Issue",
      tagline: "Independent reporting and field essays",
    },
    agency: {
      primary: "Book Discovery Call",
      secondary: "See Case Studies",
      tagline: "Design & conversion systems built for growth",
    },
    saas: {
      primary: "Start 14-Day Trial",
      secondary: "See How It Works",
      tagline: "Operational clarity in a single workspace",
    },
    education: {
      primary: "Apply for Next Cohort",
      secondary: "View Curriculum",
      tagline: "Mentor-led skills backed by real projects",
    },
    health: {
      primary: "Book Assessment",
      secondary: "Compare Memberships",
      tagline: "Evidence-led training and lasting mobility",
    },
    "real-estate": {
      primary: "Request Private Showing",
      secondary: "Browse Residences",
      tagline: "Verified properties and honest neighborhood counsel",
    },
    travel: {
      primary: "Plan Your Departure",
      secondary: "Browse Itineraries",
      tagline: "Guided small-group expeditions with local hosts",
    },
    nonprofit: {
      primary: "Support This Work",
      secondary: "Read Impact Report",
      tagline: "Community-led projects with open financial tracking",
    },
    income: {
      primary: "Get Starter Kit",
      secondary: "See Earning Model",
      tagline: "Structured online income built on real customer value",
    },
  };

  const ctas = ctaByCategory[category] || ctaByCategory.business;
  const pageList = answers.pages.length > 0 ? answers.pages : ["About", "Offerings", "Testimonials", "Pricing", "Contact"];
  const navLinks = pageList
    .filter((p) => !/^hero$/i.test(p))
    .slice(0, 5);

  return {
    siteName,
    tagline: ctas.tagline,
    valueProposition: answers.purpose,
    primaryCta: ctas.primary,
    secondaryCta: ctas.secondary,
    navLinks: navLinks.length >= 3 ? navLinks : ["About", "Services", "Pricing", "Contact"],
    sections: [
      { id: "hero", title: "Hero", goal: `Introduce ${siteName} with clear positioning and ${ctas.primary}` },
      { id: "about", title: "About", goal: `Explain who ${siteName} serves (${answers.audience})` },
      { id: "offerings", title: "Offerings", goal: "Showcase core services, products, or revenue tracks" },
      { id: "features", title: "Process & Advantage", goal: "Detail why the approach works reliably" },
      { id: "testimonials", title: "Client & Member Stories", goal: "Provide concrete social proof" },
      { id: "pricing", title: "Packages & FAQ", goal: "Present transparent tiers and answer common objections" },
      { id: "contact", title: "Contact", goal: "Capture direct inquiries cleanly" },
    ],
  };
}

function buildCategoryContent(
  category: WebsiteCategoryId,
  siteName: string,
  answers: WebsiteWizardAnswers,
  theme: WebsiteThemeSpec,
  year: number,
  research?: WebsiteIncomeResearch | null
): WebsiteContentSpec {
  const icons = theme.iconSet;
  const email = answers.contactEmail;
  const phone = answers.contactPhone;
  const location = answers.location;

  if (category === "income") {
    const earnedBullets =
      research?.howItEarns && research.howItEarns.length > 0
        ? research.howItEarns
        : [
            "Digital starter kits and downloadable templates priced for instant self-serve checkout",
            "Monthly community and workshop memberships for ongoing accountability",
            "Curated software & tool affiliate partnerships with transparent disclosures",
          ];
    const stepList =
      research?.realisticSteps && research.realisticSteps.length > 0
        ? research.realisticSteps
        : [
            "Pick one high-friction workflow people already pay to solve weekly.",
            "Publish a concise flagship resource with live screenshots and clear outcomes.",
            "Convert readers into customers through automated onboarding and honest support.",
          ];
    return {
      heroEyebrow: "Practical Online Venture & Digital Offers",
      heroHeadline: `${siteName}: Turn real expertise into dependable online revenue`,
      heroSubheadline:
        research?.summary ||
        `${answers.purpose}. Designed for ${answers.audience.toLowerCase()} with clear pricing, step-by-step execution, and transparent expectations.`,
      aboutHeading: "How This Model Creates Real Value",
      aboutBody: `${siteName} pairs practical digital tools with honest execution playbooks. Instead of hype or overnight promises, every offer is built around measurable time saved for buyers — monetizing via ${answers.monetization}.`,
      aboutHighlights: earnedBullets.slice(0, 3),
      offeringsHeading: "Core Revenue Pillars",
      offerings: [
        {
          title: "Flagship Digital Toolkit",
          description: earnedBullets[0] || "Ready-to-use templates, checklists, and calculators buyers can apply immediately.",
          priceOrMeta: "$39 One-Time",
          icon: icons[0] || "trending-up",
        },
        {
          title: "Guided Implementation Track",
          description: earnedBullets[1] || "Weekly live teardowns, peer feedback, and structured execution milestones.",
          priceOrMeta: "$29 / month",
          icon: icons[1] || "layers",
        },
        {
          title: "Partner & Affiliate Stack",
          description: earnedBullets[2] || "Vetted software recommendations that reduce setup time and earn recurring commissions.",
          priceOrMeta: "Partner Program",
          icon: icons[2] || "dollar-sign",
        },
      ],
      featuresHeading: "Step-by-Step Execution Roadmap",
      features: stepList.slice(0, 4).map((stepText, idx) => ({
        title: `Milestone 0${idx + 1}`,
        description: stepText.replace(/^\d+\.\s*/, ""),
        icon: icons[idx % icons.length] || "check-circle",
      })),
      testimonialsHeading: "Builder Outcomes",
      testimonials: [
        {
          quote: `Having a clear starter offer and transparent pricing helped me land my first 18 paying customers in six weeks without paid ads.`,
          author: "Farhan Qureshi",
          role: "Solo Product Creator, Lahore",
        },
        {
          quote: `The execution roadmap kept me from overbuilding. I launched in one weekend and recovered my domain and tool costs in month one.`,
          author: "Hannah Lindqvist",
          role: "Operations Consultant, Gothenburg",
        },
      ],
      pricingHeading: "Starter & Growth Options",
      pricing: [
        {
          name: "Starter Blueprint",
          price: "$0",
          audience: "For testing your niche before spending",
          features: [
            "Niche validation worksheet",
            "Startup cost & break-even estimator",
            "Weekly dispatch with real case numbers",
          ],
        },
        {
          name: "Complete Creator Kit",
          price: "$49",
          audience: "For launching your first paid offer this week",
          highlighted: true,
          features: [
            "Full downloadable templates & pricing calculator",
            "Customer onboarding & email sequence pack",
            "Lifetime updates and commercial license",
          ],
        },
        {
          name: "1-on-1 Launch Review",
          price: "$149",
          audience: "For tailored positioning and conversion feedback",
          features: [
            "45-minute offer and funnel audit",
            "Custom action checklist for your first 90 days",
            "Direct email follow-up for 30 days",
          ],
        },
      ],
      faqHeading: "Realistic Costs, Timeline & FAQ",
      faqs: [
        {
          question: "What are the real upfront costs and risks?",
          answer:
            research?.costsAndRisks?.[0] ||
            "Keep overhead lean: a custom domain (~$12/yr) and standard payment processing fees (~2.9% per transaction). Avoid large ad budgets until organic demand converts.",
        },
        {
          question: "How long before consistent monthly earnings arrive?",
          answer:
            research?.costsAndRisks?.[1] ||
            "Plan for 60 to 120 days of steady publishing, customer conversations, and offer refinement before predictable weekly sales.",
        },
        {
          question: "Can I refine this business model as my audience grows?",
          answer:
            "Yes. Start with a single downloadable product or service sprint, gather buyer feedback, and add recurring tiers only after customers ask for ongoing support.",
        },
      ],
      contactHeading: "Questions or Partnership Inquiries",
      contactSubheading: `Reach the ${siteName} desk directly for custom collaborations, licensing, or bulk team access.`,
      contactEmail: email,
      contactPhone: phone,
      contactLocation: location,
      footerCopyright: `© ${year} ${siteName}. All rights reserved.`,
    };
  }

  const profiles: Record<Exclude<WebsiteCategoryId, "income">, Partial<WebsiteContentSpec> & { eyebrow: string; headline: string; subhead: string }> = {
    business: {
      eyebrow: "Trusted Advisory & Delivery",
      headline: `${siteName}: Clear strategy and reliable execution for growing teams`,
      subhead: `We partner with ${answers.audience.toLowerCase()} to streamline operations, strengthen margins, and deliver measurable outcomes without bloated retainers.`,
      aboutHeading: `Built for Accountability`,
      aboutBody: `${siteName} focuses on practical improvements you can audit every week. From initial diagnostic to team handoff, our specialists work directly alongside your leadership so every milestone ships on schedule.`,
      aboutHighlights: [
        "Fixed-scope milestones with weekly progress briefs",
        "Direct senior practitioner involvement on every engagement",
        "Zero long-term lock-in contracts or surprise billings",
      ],
      offeringsHeading: "Core Services",
      offerings: [
        {
          title: "Operational Diagnostic",
          description: "A focused two-week audit uncovering workflow bottlenecks, margin leaks, and immediate 90-day wins.",
          priceOrMeta: "2-Week Sprint",
          icon: icons[0] || "briefcase",
        },
        {
          title: "Systems Implementation",
          description: "Hands-on rollout of scheduling, reporting, and vendor handoffs tailored to your staff.",
          priceOrMeta: "Monthly Retainer",
          icon: icons[1] || "shield-check",
        },
        {
          title: "Executive Advisory",
          description: "Bi-weekly leadership counsel for quarterly planning, hiring benchmarks, and capital allocation.",
          priceOrMeta: "Quarterly",
          icon: icons[2] || "bar-chart",
        },
      ],
    },
    ecommerce: {
      eyebrow: "Direct From Our Workshop",
      headline: `${siteName}: Thoughtfully crafted essentials built to last`,
      subhead: `Discover small-batch goods engineered with honest materials, transparent sourcing, and fast doorstep shipping.`,
      aboutHeading: "Made in Small Batches",
      aboutBody: `Every item at ${siteName} is tested in daily use before reaching our storefront. By shipping directly from our studio without middlemen markups, we deliver enduring quality at fair everyday prices.`,
      aboutHighlights: [
        "Responsibly sourced materials with batch traceability",
        "Complimentary carbon-neutral shipping over $75",
        "30-day no-questions-asked exchanges and lifetime repair support",
      ],
      offeringsHeading: "Featured Collection",
      offerings: [
        {
          title: "Signature Starter Bundle",
          description: "Our three best-selling everyday pieces packaged together with a 15% set savings.",
          priceOrMeta: "$84.00",
          icon: icons[0] || "shopping-bag",
        },
        {
          title: "Reserve Reserve Edition",
          description: "Limited seasonal release finished by hand with numbered packaging and care kit.",
          priceOrMeta: "$58.00",
          icon: icons[1] || "package",
        },
        {
          title: "Monthly Refill Club",
          description: "Automatic doorstep replenishment tailored to your household pace with flexible pause anytime.",
          priceOrMeta: "$32 / mo",
          icon: icons[2] || "truck",
        },
      ],
    },
    portfolio: {
      eyebrow: "Selected Practice & Commissions",
      headline: `${siteName}: Quiet precision across space, form, and visual identity`,
      subhead: `An independent studio partnering with founders, cultural institutions, and homeowners from early sketch to finished craft.`,
      aboutHeading: "Practice Philosophy",
      aboutBody: `${siteName} takes on four flagship commissions per year to guarantee undivided focus. Every project begins with deep research into context, light, material longevity, and the people who inhabit the work.`,
      aboutHighlights: [
        "End-to-end concept, detail documentation, and fabrication oversight",
        "Published in regional architecture and design annuals",
        "Clear milestone schedule and transparent budget tracking",
      ],
      offeringsHeading: "Selected Works",
      offerings: [
        {
          title: "Courtyard Residence IV",
          description: "Passive-cooled brick and cedar home designed around natural shade and rainwater harvesting.",
          priceOrMeta: "Architecture · 2025",
          icon: icons[0] || "palette",
        },
        {
          title: "Kestrel Flagship Space",
          description: "Minimalist tasting bar combining terrazzo counters, warm oak joinery, and acoustic plaster.",
          priceOrMeta: "Interior · 2025",
          icon: icons[1] || "compass",
        },
        {
          title: "Archive Monograph System",
          description: "Bespoke typographic identity, print catalog, and digital exhibition archive for a museum collection.",
          priceOrMeta: "Identity · 2024",
          icon: icons[2] || "layers",
        },
      ],
    },
    restaurant: {
      eyebrow: "Wood-Fired Kitchen & Gatherings",
      headline: `${siteName}: Seasonal plates cooked over open embers`,
      subhead: `Gather around handmade flatbreads, slow-roasted local produce, and warm hospitality right in the heart of ${location}.`,
      aboutHeading: "Our Kitchen Story",
      aboutBody: `At ${siteName}, our menu follows the local harvest. Every morning starts with stone-milled dough, freshly ground spices, and whole ingredients sourced from partner farms within fifty miles.`,
      aboutHighlights: [
        "Open wood-hearth kitchen visible from the main dining room",
        "Vegetarian, halal, and gluten-friendly dishes prepared fresh daily",
        "Private courtyard tables available for family celebrations",
      ],
      offeringsHeading: "Signature Menu Highlights",
      offerings: [
        {
          title: "Charred Herb & Garlic Flatbreads",
          description: "Blistered in our 800°F clay hearth and brushed with cold-pressed olive oil and sea salt.",
          priceOrMeta: "$12",
          icon: icons[0] || "utensils",
        },
        {
          title: "Slow-Braised Tamarind Short Rib",
          description: "Eight-hour braised beef served with saffron rice, pickled shallots, and toasted pine nuts.",
          priceOrMeta: "$28",
          icon: icons[1] || "flame",
        },
        {
          title: "Chef's Four-Course Courtyard Feast",
          description: "Shareable mezze, hearth mains, and warm cardamom pistachio dessert for the table.",
          priceOrMeta: "$46 / guest",
          icon: icons[2] || "star",
        },
      ],
    },
    blog: {
      eyebrow: "Independent Essays & Reporting",
      headline: `${siteName}: Deep-dive field notes without algorithmic noise`,
      subhead: `Weekly long-form reporting, interviews, and practical breakdowns written for curious readers who value depth over clickbait.`,
      aboutHeading: "Editorial Promise",
      aboutBody: `${siteName} is 100% reader-supported with zero pop-up ads or sponsored fluff. Every Thursday morning, subscribers receive one thoroughly researched essay straight to their inbox.`,
      aboutHighlights: [
        "Verified primary interviews and linked data sources in every issue",
        "Clean distraction-free reading on phone, tablet, and desktop",
        "Full searchable archive included with every membership",
      ],
      offeringsHeading: "Recent Dispatches",
      offerings: [
        {
          title: "Why Walkable Neighborhoods Outperform Mega-Developments",
          description: "A 12-city economic look at small-lot retail, shaded streets, and municipal tax resilience.",
          priceOrMeta: "11 min read",
          icon: icons[0] || "book-open",
        },
        {
          title: "The Quiet Economics of Independent Craft Workshops",
          description: "How three family-run workshops built profitable global direct-to-buyer brands.",
          priceOrMeta: "8 min read",
          icon: icons[1] || "feather",
        },
        {
          title: "Field Guide to Zero-Waste Packaging That Customers Keep",
          description: "Comparing real unit costs and durability across ceramic, glass, and molded fiber.",
          priceOrMeta: "9 min read",
          icon: icons[2] || "bookmark",
        },
      ],
    },
    agency: {
      eyebrow: "Brand, Product & Growth Studio",
      headline: `${siteName}: High-converting digital products shipped in focused sprints`,
      subhead: `We help ambitious companies clarify their positioning, redesign flagship pages, and turn visitors into booked pipeline.`,
      aboutHeading: "Senior Builders Only",
      aboutBody: `At ${siteName}, the strategists and designers you meet on day one are the exact people shipping your work. No junior handoffs, no bloated slide decks — just rapid weekly builds grounded in user research.`,
      aboutHighlights: [
        "4-week brand + web launch sprints with clear deliverables",
        "Conversion copywriting and technical SEO baked into every build",
        "Measured post-launch analytics reviews at 30 and 90 days",
      ],
      offeringsHeading: "Studio Capabilities",
      offerings: [
        {
          title: "Flagship Web Redesign",
          description: "Positioning, wireframes, responsive frontend code, and interactive conversion flows.",
          priceOrMeta: "4-Week Sprint",
          icon: icons[0] || "layers",
        },
        {
          title: "Product Design System",
          description: "Reusable UI components, typographic scale, and accessibility tokens across web apps.",
          priceOrMeta: "3-Week Sprint",
          icon: icons[1] || "zap",
        },
        {
          title: "Growth Experimentation",
          description: "Ongoing landing-page testing, messaging research, and organic search expansion.",
          priceOrMeta: "Monthly Partner",
          icon: icons[2] || "trending-up",
        },
      ],
    },
    saas: {
      eyebrow: "Modern Operations Software",
      headline: `${siteName}: Turn scattered team metrics into calm daily clarity`,
      subhead: `Connect billing, support, and product usage in five minutes so teams catch issues early and ship with confidence.`,
      aboutHeading: "Built for Speed and Trust",
      aboutBody: `Modern software teams shouldn't spend Monday mornings reconciling five spreadsheets. ${siteName} unifies your core operational numbers with instant anomaly alerts and audit-ready exports.`,
      aboutHighlights: [
        "Zero-code setup with read-only API connectors in under 5 minutes",
        "SOC 2-aligned encryption and granular role permissions",
        "Automated weekly Slack and email summaries for stakeholders",
      ],
      offeringsHeading: "Platform Modules",
      offerings: [
        {
          title: "Live Cohort Telemetry",
          description: "Track activation, expansion, and retention curves side by side in real time.",
          priceOrMeta: "Included",
          icon: icons[0] || "cpu",
        },
        {
          title: "Automated Health Alerts",
          description: "Spot usage drops or billing failures before renewals are affected.",
          priceOrMeta: "Real-Time",
          icon: icons[1] || "zap",
        },
        {
          title: "Board-Ready Exports",
          description: "Export verified CSVs and formatted PDF briefings with one click.",
          priceOrMeta: "One-Click",
          icon: icons[2] || "bar-chart",
        },
      ],
    },
    education: {
      eyebrow: "Cohort-Based Learning",
      headline: `${siteName}: Master practical skills with live mentor feedback`,
      subhead: `Move past passive video lectures with small-group workshops, graded real-world projects, and dedicated career guidance.`,
      aboutHeading: "Learn by Building Real Work",
      aboutBody: `Every cohort at ${siteName} caps at 20 learners so instructors know your goals by name. You graduate with portfolio-grade work reviewed line by line by industry practitioners.`,
      aboutHighlights: [
        "Live weekend sessions recorded for flexible replay",
        "Line-by-line project feedback within 48 hours",
        "Peer study groups and alumni referral network",
      ],
      offeringsHeading: "Upcoming Programs",
      offerings: [
        {
          title: "Foundations Intensive (6 Weeks)",
          description: "Master core workflows, build two guided capstone projects, and build confidence fast.",
          priceOrMeta: "Next Cohort: 1st of Month",
          icon: icons[0] || "graduation-cap",
        },
        {
          title: "Applied Mastery Track (10 Weeks)",
          description: "Advanced architecture, team collaboration workflows, and mock technical interviews.",
          priceOrMeta: "Mentor-Led",
          icon: icons[1] || "book-open",
        },
        {
          title: "Team Upskilling Workshop",
          description: "Custom private training tailored to your organization's tools and workflows.",
          priceOrMeta: "Custom Cohort",
          icon: icons[2] || "users",
        },
      ],
    },
    health: {
      eyebrow: "Strength, Mobility & Longevity",
      headline: `${siteName}: Train smarter for lifelong energy and strength`,
      subhead: `Coach-guided sessions blending progressive resistance, joint mobility, and realistic recovery habits that fit your schedule.`,
      aboutHeading: "Coaching First, Never Crowded",
      aboutBody: `At ${siteName}, every member starts with a baseline movement assessment so your program respects your joints, work schedule, and athletic goals from day one.`,
      aboutHighlights: [
        "Small-group pods capped at 8 athletes per coach",
        "Integrated mobility screening and injury-prevention warmups",
        "Flexible morning, midday, and evening studio hours",
      ],
      offeringsHeading: "Training Programs",
      offerings: [
        {
          title: "Baseline Movement & Strength Lab",
          description: "60-minute one-on-one posture, gait, and strength assessment with a custom 8-week plan.",
          priceOrMeta: "Intro Session",
          icon: icons[0] || "heart-pulse",
        },
        {
          title: "Foundational Strength Pods",
          description: "Three coached sessions weekly focusing on compound lifts, core stability, and conditioning.",
          priceOrMeta: "$129 / month",
          icon: icons[1] || "activity",
        },
        {
          title: "Active Recovery & Mobility",
          description: "Guided breathwork, fascia release, and end-range joint control for desk professionals and runners.",
          priceOrMeta: "Unlimited Access",
          icon: icons[2] || "shield-check",
        },
      ],
    },
    "real-estate": {
      eyebrow: "Residential Brokerage & Advisory",
      headline: `${siteName}: Architectural homes backed by honest neighborhood insight`,
      subhead: `Explore light-filled residences, verified inspection summaries, and calm representation from first tour to closing day.`,
      aboutHeading: "Clarity at Every Step",
      aboutBody: `Buying or selling a home is one of life's biggest milestones. ${siteName} replaces high-pressure sales tactics with transparent comparable data, architectural vetting, and responsive personal guidance.`,
      aboutHighlights: [
        "Pre-verified structural inspection notes on every featured listing",
        "Hyper-local school, transit, and utility cost breakdowns",
        "Dedicated buyer and seller specialists seven days a week",
      ],
      offeringsHeading: "Featured Residences",
      offerings: [
        {
          title: "The Cedar Courtyard Villa",
          description: "4 Bed · 3.5 Bath · 3,240 sq ft — sunlit double-height living room and landscaped garden terrace.",
          priceOrMeta: "$785,000",
          icon: icons[0] || "building",
        },
        {
          title: "Harborview Corner Loft",
          description: "2 Bed · 2 Bath · 1,680 sq ft — industrial timber ceilings, private balcony, and EV parking.",
          priceOrMeta: "$540,000",
          icon: icons[1] || "map-pin",
        },
        {
          title: "Pinewood Family Residence",
          description: "3 Bed · 2.5 Bath · 2,410 sq ft — quiet tree-lined street steps from parks and transit.",
          priceOrMeta: "$620,000",
          icon: icons[2] || "key",
        },
      ],
    },
    travel: {
      eyebrow: "Small-Group & Private Expeditions",
      headline: `${siteName}: Unhurried journeys into extraordinary landscapes`,
      subhead: `Travel alongside local mountain guides, stay in family-run eco-lodges, and experience places far beyond standard tourist buses.`,
      aboutHeading: "Responsible, Deeply Local Travel",
      aboutBody: `${siteName} designs every route with community hosts so 75% of trip spending stays directly within local valleys, guides, and artisan cooperatives.`,
      aboutHighlights: [
        "Intimate departures capped at 10 travelers for authentic pace",
        "Vetted mountain safety protocols and bilingual expedition leaders",
        "Flexible custom private itineraries for families and photographers",
      ],
      offeringsHeading: "Featured Journeys",
      offerings: [
        {
          title: "High Valley Spring Blossom Trek",
          description: "7 days exploring terraced apricot orchards, suspension bridges, and alpine viewpoints.",
          priceOrMeta: "7 Days · $1,280",
          icon: icons[0] || "compass",
        },
        {
          title: "Glacier Ridge Photography Crossing",
          description: "10-day golden-hour expedition timed for crisp skies, turquoise lakes, and starry camps.",
          priceOrMeta: "10 Days · $1,890",
          icon: icons[1] || "camera",
        },
        {
          title: "Heritage Lodge & Culinary Trail",
          description: "5 days staying in restored timber guesthouses with farm-to-table mountain cooking.",
          priceOrMeta: "5 Days · $940",
          icon: icons[2] || "map-pin",
        },
      ],
    },
    nonprofit: {
      eyebrow: "Community-Led Action & Transparency",
      headline: `${siteName}: Direct grassroots impact you can verify every quarter`,
      subhead: `We partner with local village committees to build enduring infrastructure — publishing every rupee and dollar in open ledger reports.`,
      aboutHeading: "Built With Communities, Not For Them",
      aboutBody: `${siteName} funds projects proposed and maintained by local residents. From clean water filtration to community classrooms, local technicians are trained and salaried to keep every site thriving for decades.`,
      aboutHighlights: [
        "92% of public donations go directly to field materials and local labor",
        "Quarterly GPS-verified maintenance logs published online",
        "100% locally trained maintenance boards at every site",
      ],
      offeringsHeading: "Active Impact Programs",
      offerings: [
        {
          title: "Solar Clean Water Stations",
          description: "Installing gravity-fed filtration wells serving 400+ families per village year-round.",
          priceOrMeta: "42 Active Sites",
          icon: icons[0] || "globe",
        },
        {
          title: "Community Learning Libraries",
          description: "Equipping neighborhood reading rooms with solar lighting, books, and science kits.",
          priceOrMeta: "18 Classrooms",
          icon: icons[1] || "book-open",
        },
        {
          title: "Youth Technical Apprenticeships",
          description: "6-month paid training in solar maintenance, plumbing, and water quality testing.",
          priceOrMeta: "160 Graduates",
          icon: icons[2] || "users",
        },
      ],
    },
  };

  const p = profiles[category];
  return {
    heroEyebrow: p.eyebrow,
    heroHeadline: p.headline,
    heroSubheadline: p.subhead,
    aboutHeading: p.aboutHeading || "Why Choose Us",
    aboutBody: p.aboutBody || answers.purpose,
    aboutHighlights: p.aboutHighlights || [
      "Tailored execution aligned with your exact goals",
      "Clear communication and reliable turnaround",
      "Transparent pricing with dedicated support",
    ],
    offeringsHeading: p.offeringsHeading || "What We Offer",
    offerings: p.offerings || [],
    featuresHeading: "How Working Together Works",
    features: [
      {
        title: "01. Clear Discovery",
        description: `Tell ${siteName} your timeline and priorities in a quick 15-minute intake or online brief.`,
        icon: icons[0] || "compass",
      },
      {
        title: "02. Tailored Execution",
        description: `Our team prepares a concrete plan built specifically for ${answers.audience.toLowerCase()}.`,
        icon: icons[1] || "layers",
      },
      {
        title: "03. Verified Delivery",
        description: "Review every detail openly with transparent milestones and dependable follow-through.",
        icon: icons[2] || "check-circle",
      },
    ],
    testimonialsHeading: "Trusted by Real People",
    testimonials: [
      {
        quote: `${siteName} exceeded every expectation — clear communication from day one and zero surprises along the way.`,
        author: "Amina Siddiqui",
        role: "Operations Director, Crestline Group",
      },
      {
        quote: `Thoughtful attention to detail, fast response times, and genuine pride in the final outcome. We recommend ${siteName} without hesitation.`,
        author: "Daniel Meyer",
        role: "Founder, Harbor & Pine",
      },
    ],
    pricingHeading: "Transparent Plans",
    pricing: [
      {
        name: "Essential",
        price: "$49",
        audience: "For individuals & first-time starters",
        features: ["Core deliverables included", "Email support within 24 hours", "Flexible schedule adjustments"],
      },
      {
        name: "Signature",
        price: "$149",
        audience: "Most popular for growing teams",
        highlighted: true,
        features: ["Priority turnaround & extended options", "Dedicated specialist check-ins", "Satisfaction guarantee included"],
      },
      {
        name: "Custom Partner",
        price: "Custom",
        audience: "For multi-site or enterprise needs",
        features: ["Tailored scope and SLA", "Volume & team pricing", "Quarterly performance reviews"],
      },
    ],
    faqHeading: "Common Questions",
    faqs: [
      {
        question: `How quickly can we get started with ${siteName}?`,
        answer: "Most new requests receive a tailored response within one business day, with kickoff slots opening every week.",
      },
      {
        question: "Do you offer transparent pricing before any commitment?",
        answer: "Yes. Every project or order includes a clear breakdown of scope, timeline, and total cost upfront.",
      },
      {
        question: `Can I customize options to match my exact requirements?`,
        answer: `Absolutely — reach out via ${email} or the form below and we will adjust the package around your priorities.`,
      },
    ],
    contactHeading: `Connect With ${siteName}`,
    contactSubheading: `Have a question or ready to begin? Send us a direct note below and we will reply promptly.`,
    contactEmail: email,
    contactPhone: phone,
    contactLocation: location,
    footerCopyright: `© ${year} ${siteName}. All rights reserved.`,
  };
}

export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
}

const SEARCH_STOPWORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "build",
  "business",
  "businesses",
  "by",
  "for",
  "from",
  "how",
  "idea",
  "in",
  "income",
  "into",
  "is",
  "make",
  "money",
  "of",
  "on",
  "online",
  "or",
  "project",
  "research",
  "site",
  "start",
  "the",
  "to",
  "website",
  "with",
]);

export function decodeHtmlEntities(input: string): string {
  if (!input || typeof input !== "string") return "";
  const decodeOnce = (str: string) =>
    str
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, "$1")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
        const code = parseInt(hex, 16);
        return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : "";
      })
      .replace(/&#(\d+);/g, (_, dec) => {
        const code = parseInt(dec, 10);
        return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : "";
      });
  // Decode up to two passes because RSS <description> blocks frequently double-escape HTML
  return decodeOnce(decodeOnce(input));
}

function stripTagsAndNormalizeSpace(raw: string): string {
  return decodeHtmlEntities(raw)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isBlockedSearchHost(url: string): boolean {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    if (
      host === "duckduckgo.com" ||
      host === "html.duckduckgo.com" ||
      host === "lite.duckduckgo.com" ||
      host === "bing.com" ||
      host === "support.microsoft.com" ||
      host === "google.com"
    ) {
      return true;
    }
    if (u.pathname.startsWith("/y.js") || u.pathname.startsWith("/aclick")) {
      return true;
    }
    return false;
  } catch {
    return true;
  }
}

export function buildSearchQueryKeywords(prompt: string): string {
  const words = (prompt || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !SEARCH_STOPWORDS.has(w));
  const unique: string[] = [];
  for (const w of words) {
    if (!unique.includes(w)) unique.push(w);
    if (unique.length >= 5) break;
  }
  if (unique.length > 0) {
    return unique.join(" ");
  }
  return (prompt || "")
    .replace(/[^\w\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .slice(0, 5)
    .join(" ");
}

export function deduplicateWebSearchResults(
  results: WebSearchResult[],
  limit = 10
): WebSearchResult[] {
  const byUrl = new Map<string, WebSearchResult>();
  const seenTitles = new Set<string>();

  for (const item of results) {
    if (!item || typeof item.url !== "string") continue;
    const normUrl = normalizeSourceUrl(item.url);
    if (!normUrl || isBlockedSearchHost(normUrl)) continue;

    const cleanTitle = (item.title || "").replace(/\s+/g, " ").trim().slice(0, 140);
    if (!cleanTitle) continue;

    const cleanSnippet = (item.snippet || "").replace(/\s+/g, " ").trim().slice(0, 260);
    const titleKey = cleanTitle.toLowerCase();

    if (byUrl.has(normUrl) || seenTitles.has(titleKey)) continue;
    byUrl.set(normUrl, {
      title: cleanTitle,
      url: normUrl,
      snippet: cleanSnippet,
    });
    seenTitles.add(titleKey);
    if (byUrl.size >= limit) break;
  }

  return Array.from(byUrl.values());
}

export function parseGoogleNewsRss(xml: string): WebSearchResult[] {
  if (!xml || typeof xml !== "string" || !/<item[\s>]/i.test(xml)) return [];
  const items: WebSearchResult[] = [];
  const itemRe = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;

  while ((match = itemRe.exec(xml)) !== null) {
    const block = match[1];
    const titleRaw = block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "";
    const linkRaw =
      block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i)?.[1] ||
      block.match(/<guid\b[^>]*>(https?:\/\/[\s\S]*?)<\/guid>/i)?.[1] ||
      "";
    const descRaw = block.match(/<description\b[^>]*>([\s\S]*?)<\/description>/i)?.[1] || ""; const pubRaw = block.match(/<pubDate\b[^>]*>([\s\S]*?)<\/pubDate>/i)?.[1] || ""; const pubTs = pubRaw ? Date.parse(decodeHtmlEntities(pubRaw).trim()) : NaN; if (Number.isFinite(pubTs) && Date.now() - pubTs > 45 * 24 * 60 * 60 * 1000) continue;
    const sourceTag = block.match(/<source\b([^>]*)>([\s\S]*?)<\/source>/i);
    const sourceUrlAttr = sourceTag?.[1]?.match(/url=["']([^"']+)["']/i)?.[1] || "";
    const publisherName = sourceTag?.[2] ? stripTagsAndNormalizeSpace(sourceTag[2]) : "";

    const rawUrl = decodeHtmlEntities(linkRaw).trim() || decodeHtmlEntities(sourceUrlAttr).trim();
    let unwrappedUrl = rawUrl; try { const u = new URL(rawUrl); const inner = u.searchParams.get("url"); if (inner && /(^|\.)bing\.com$/i.test(u.hostname)) unwrappedUrl = inner; } catch {} const normUrl = normalizeSourceUrl(unwrappedUrl);
    if (!normUrl) continue;

    let title = stripTagsAndNormalizeSpace(titleRaw);
    if (!title && publisherName) {
      title = publisherName;
    }
    if (publisherName && title && !title.toLowerCase().includes(publisherName.toLowerCase())) {
      title = `${title} — ${publisherName}`;
    }

    let snippet = stripTagsAndNormalizeSpace(descRaw);
    if (snippet.toLowerCase() === title.toLowerCase()) {
      snippet = publisherName ? `Published by ${publisherName}` : "";
    }

    items.push({
      title: title.slice(0, 140),
      url: normUrl,
      snippet: snippet.slice(0, 260),
    });
  }

  return deduplicateWebSearchResults(items, 10);
}

export function parseDuckDuckGoHtml(html: string): WebSearchResult[] {
  if (!html || typeof html !== "string") return [];
  if (/anomaly-modal|challenge-form|bots\s+use\s+duckduckgo/i.test(html)) return [];

  const items: WebSearchResult[] = [];
  const anchorRe = /<a\b[^>]*class=["'][^"']*result__a[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;

  while ((match = anchorRe.exec(html)) !== null) {
    const rawHref = decodeHtmlEntities(match[1]).trim();
    let targetUrl = rawHref;
    if (rawHref.startsWith("//")) {
      targetUrl = `https:${rawHref}`;
    }
    // Unwrap DuckDuckGo /l/?uddg=<encoded> redirect links
    try {
      const parsed = new URL(targetUrl, "https://html.duckduckgo.com");
      const uddg = parsed.searchParams.get("uddg");
      if (uddg) {
        targetUrl = decodeURIComponent(uddg);
      } else {
        targetUrl = parsed.href;
      }
    } catch {
      continue;
    }

    const normUrl = normalizeSourceUrl(targetUrl);
    if (!normUrl || isBlockedSearchHost(normUrl)) continue;

    const title = stripTagsAndNormalizeSpace(match[2]);
    if (!title) continue;

    // Look ahead within the same result block for a snippet element
    const lookahead = html.slice(match.index, match.index + 1500);
    const snippetMatch = lookahead.match(
      /class=["'][^"']*result__snippet[^"']*["'][^>]*>([\s\S]*?)<\/(?:a|div|span)>/i
    );
    const snippet = snippetMatch?.[1] ? stripTagsAndNormalizeSpace(snippetMatch[1]) : "";

    items.push({
      title: title.slice(0, 140),
      url: normUrl,
      snippet: snippet.slice(0, 260),
    });
  }

  return deduplicateWebSearchResults(items, 10);
}

export function parseAlgoliaHnJson(raw: unknown): WebSearchResult[] {
  if (!raw || typeof raw !== "object") return [];
  const hits = Array.isArray((raw as { hits?: unknown[] }).hits)
    ? ((raw as { hits: unknown[] }).hits as Array<Record<string, unknown>>)
    : [];
  const items: WebSearchResult[] = [];
  for (const h of hits) {
    const url = typeof h?.url === "string" ? h.url.trim() : "";
    const title = typeof h?.title === "string" ? h.title.trim() : "";
    if (!url || !title) continue;
    const normUrl = normalizeSourceUrl(url);
    if (!normUrl) continue;
    const points = typeof h?.points === "number" ? `${h.points} points` : "";
    items.push({
      title: title.slice(0, 140),
      url: normUrl,
      snippet: points ? `Community discussion (${points})` : "Community discussion article",
    });
  }
  return deduplicateWebSearchResults(items, 8);
}


import React, { useId } from "react";
import { PLUGIN_CONNECT_URLS } from "../utils/plugins";
import {
  Database,
  Github,
  Sparkles,
  Bot,
  MessageSquare,
  BrainCircuit,
  HardDrive,
  Mail,
  Calendar,
  Flame,
  Triangle,
  FileText,
  PlayCircle,
  MessageCircle,
  CreditCard,
} from "lucide-react";

export function OmniLogo({ className = "w-7 h-7" }: { className?: string }) {
  const uid = useId().replace(/:/g, "");
  const bgId = `omni-bg-${uid}`;
  const ringId = `omni-ring-${uid}`;
  const orbitId = `omni-orbit-${uid}`;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bgId} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#EFF6FF" />
        </linearGradient>
        <linearGradient id={ringId} x1="14" y1="12" x2="50" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="48%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#1D4ED8" />
        </linearGradient>
        <linearGradient id={orbitId} x1="10" y1="42" x2="54" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#60A5FA" />
          <stop offset="55%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#0EA5E9" />
        </linearGradient>
      </defs>
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="16"
        fill={`url(#${bgId})`}
        stroke="#E2E8F0"
        strokeWidth="2"
      />
      <circle cx="32" cy="32" r="16" stroke={`url(#${ringId})`} strokeWidth="7.5" />
      <path
        d="M11.5 39.5C15.5 29 29.5 21 44.5 22.2C50.2 22.6 53.5 24.8 53 27.6C52.4 30.8 46.8 33.4 39.2 34.8"
        stroke={`url(#${orbitId})`}
        strokeWidth="3.6"
        strokeLinecap="round"
        opacity="0.92"
      />
      <circle cx="48.5" cy="18.5" r="3" fill="#38BDF8" />
    </svg>
  );
}

export function GoogleGIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

export interface PluginMeta {
  id: string;
  name: string;
  category: string;
  description: string;
  color: string;
  bgClass: string;
  connectUrl: string;
}

export const PLUGIN_CATALOG: PluginMeta[] = [
  {
    id: "supabase",
    name: "Supabase",
    category: "Database",
    description: "Sync tables, auth users, and storage buckets.",
    color: "#3ECF8E",
    bgClass: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400",
    connectUrl: PLUGIN_CONNECT_URLS.supabase,
  },
  {
    id: "github",
    name: "GitHub",
    category: "Developer",
    description: "Browse repos, issues, and review pull requests.",
    color: "#181717",
    bgClass: "bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100",
    connectUrl: PLUGIN_CONNECT_URLS.github,
  },
  {
    id: "google-ai-studio",
    name: "Google AI Studio",
    category: "Workspace",
    description: "Connect prompts, schemas, and project assets.",
    color: "#4285F4",
    bgClass: "bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400",
    connectUrl: PLUGIN_CONNECT_URLS["google-ai-studio"],
  },
  {
    id: "gemini",
    name: "Gemini",
    category: "AI",
    description: "Optional external model workflow connector.",
    color: "#3B82F6",
    bgClass: "bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400",
    connectUrl: PLUGIN_CONNECT_URLS.gemini,
  },
  {
    id: "chatgpt",
    name: "ChatGPT",
    category: "AI",
    description: "Import exported chats and prompt templates.",
    color: "#10A37F",
    bgClass: "bg-teal-50 text-teal-600 dark:bg-teal-950/60 dark:text-teal-400",
    connectUrl: PLUGIN_CONNECT_URLS.chatgpt,
  },
  {
    id: "claude",
    name: "Claude",
    category: "AI",
    description: "Import saved notes and structured documents.",
    color: "#D97706",
    bgClass: "bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400",
    connectUrl: PLUGIN_CONNECT_URLS.claude,
  },
  {
    id: "drive",
    name: "Drive",
    category: "Google",
    description: "Read docs, spreadsheets, and shared folders.",
    color: "#0F9D58",
    bgClass: "bg-green-50 text-green-600 dark:bg-green-950/60 dark:text-green-400",
    connectUrl: PLUGIN_CONNECT_URLS.drive,
  },
  {
    id: "gmail",
    name: "Gmail",
    category: "Google",
    description: "Summarize threads and draft quick replies.",
    color: "#EA4335",
    bgClass: "bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400",
    connectUrl: PLUGIN_CONNECT_URLS.gmail,
  },
  {
    id: "calendar",
    name: "Calendar",
    category: "Google",
    description: "Check daily events and schedule reminders.",
    color: "#2563EB",
    bgClass: "bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400",
    connectUrl: PLUGIN_CONNECT_URLS.calendar,
  },
  {
    id: "firebase",
    name: "Firebase",
    category: "Developer",
    description: "Inspect Firestore rules, hosting, and auth.",
    color: "#F59E0B",
    bgClass: "bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400",
    connectUrl: PLUGIN_CONNECT_URLS.firebase,
  },
  {
    id: "vercel",
    name: "Vercel",
    category: "Developer",
    description: "Track deployments and preview links.",
    color: "#000000",
    bgClass: "bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100",
    connectUrl: PLUGIN_CONNECT_URLS.vercel,
  },
  {
    id: "notion",
    name: "Notion",
    category: "Productivity",
    description: "Search wiki pages and update task boards.",
    color: "#111827",
    bgClass: "bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-100",
    connectUrl: PLUGIN_CONNECT_URLS.notion,
  },
  {
    id: "youtube",
    name: "YouTube",
    category: "Media",
    description: "Draft scripts, chapters, and video titles.",
    color: "#FF0000",
    bgClass: "bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400",
    connectUrl: PLUGIN_CONNECT_URLS.youtube,
  },
  {
    id: "whatsapp",
    name: "WhatsApp",
    category: "Messaging",
    description: "Generate instant chat links and broadcast copy.",
    color: "#25D366",
    bgClass: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400",
    connectUrl: PLUGIN_CONNECT_URLS.whatsapp,
  },
  {
    id: "stripe",
    name: "Stripe",
    category: "Payments",
    description: "Format invoices, links, and revenue summaries.",
    color: "#635BFF",
    bgClass: "bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400",
    connectUrl: PLUGIN_CONNECT_URLS.stripe,
  },
];

export function PluginIcon({ id, className = "w-5 h-5" }: { id: string; className?: string }) {
  switch (id) {
    case "supabase":
      return <Database className={className} />;
    case "github":
      return <Github className={className} />;
    case "google-ai-studio":
      return <Sparkles className={className} />;
    case "gemini":
      return <Sparkles className={className} />;
    case "chatgpt":
      return <MessageSquare className={className} />;
    case "claude":
      return <BrainCircuit className={className} />;
    case "drive":
      return <HardDrive className={className} />;
    case "gmail":
      return <Mail className={className} />;
    case "calendar":
      return <Calendar className={className} />;
    case "firebase":
      return <Flame className={className} />;
    case "vercel":
      return <Triangle className={`${className} fill-current`} />;
    case "notion":
      return <FileText className={className} />;
    case "youtube":
      return <PlayCircle className={className} />;
    case "whatsapp":
      return <MessageCircle className={className} />;
    case "stripe":
      return <CreditCard className={className} />;
    default:
      return <Bot className={className} />;
  }
}

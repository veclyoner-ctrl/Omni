import React, { useId } from "react";
import {
  PLUGIN_REGISTRY,
  getPluginById,
  type PluginDefinition,
} from "../utils/plugins";
import {
  Database,
  Github,
  Sparkles,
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
  GitBranch,
  Sheet,
  Presentation,
  Video,
  MapPin,
  Image as ImageIcon,
  Users,
  Hash,
  Send,
  Cloud,
  Music,
  Globe,
  CloudSun,
  Newspaper,
  Languages,
  Palette,
  ShoppingBag,
  Zap,
  LayoutGrid,
  CheckSquare,
  Radio,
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

export type PluginMeta = PluginDefinition;

export const PLUGIN_CATALOG: PluginMeta[] = PLUGIN_REGISTRY;

export function PluginIcon({ id, className = "w-5 h-5" }: { id: string; className?: string }) {
  switch (id) {
    case "supabase":
      return <Database className={className} />;
    case "github":
      return <Github className={className} />;
    case "gitlab":
    case "bitbucket":
      return <GitBranch className={className} />;
    case "google-ai-studio":
    case "gemini":
      return <Sparkles className={className} />;
    case "chatgpt":
      return <MessageSquare className={className} />;
    case "claude":
      return <BrainCircuit className={className} />;
    case "drive":
      return <HardDrive className={className} />;
    case "gmail":
    case "outlook":
    case "mailchimp":
      return <Mail className={className} />;
    case "calendar":
      return <Calendar className={className} />;
    case "google-docs":
    case "notion":
      return <FileText className={className} />;
    case "google-sheets":
    case "airtable":
      return <Sheet className={className} />;
    case "google-slides":
      return <Presentation className={className} />;
    case "google-meet":
    case "zoom":
    case "microsoft-teams":
      return <Video className={className} />;
    case "google-maps":
      return <MapPin className={className} />;
    case "google-photos":
    case "instagram":
    case "pinterest":
      return <ImageIcon className={className} />;
    case "google-contacts":
    case "hubspot":
    case "salesforce":
    case "linkedin":
      return <Users className={className} />;
    case "firebase":
      return <Flame className={className} />;
    case "vercel":
      return <Triangle className={`${className} fill-current`} />;
    case "youtube":
      return <PlayCircle className={className} />;
    case "whatsapp":
      return <MessageCircle className={className} />;
    case "telegram":
      return <Send className={className} />;
    case "slack":
    case "discord":
      return <Hash className={className} />;
    case "stripe":
    case "paypal":
      return <CreditCard className={className} />;
    case "dropbox":
    case "onedrive":
    case "box":
      return <Cloud className={className} />;
    case "spotify":
    case "soundcloud":
      return <Music className={className} />;
    case "twitch":
      return <Radio className={className} />;
    case "figma":
    case "canva":
      return <Palette className={className} />;
    case "shopify":
      return <ShoppingBag className={className} />;
    case "zapier":
    case "ifttt":
      return <Zap className={className} />;
    case "trello":
      return <LayoutGrid className={className} />;
    case "asana":
    case "jira":
    case "linear":
      return <CheckSquare className={className} />;
    case "wordpress":
    case "wikipedia":
      return <Globe className={className} />;
    case "weather":
      return <CloudSun className={className} />;
    case "news":
      return <Newspaper className={className} />;
    case "translate":
      return <Languages className={className} />;
    default: {
      const meta = getPluginById(id);
      return (
        <span className="text-xs font-bold tracking-tight leading-none select-none">
          {meta?.initials || id.slice(0, 2).toUpperCase()}
        </span>
      );
    }
  }
}

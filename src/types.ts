export type OmniModelId = "omni-0.1" | "omni-0.5" | "omni-1.2";

export type AppView =
  | "chat"
  | "images"
  | "library"
  | "plugins"
  | "tools"
  | "settings"
  | "share";

export type VoiceLang = "auto" | "en-US" | "ur-PK" | "en-PK";

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
  credits: number;
  createdAt: number;
}

export interface Attachment {
  id: string;
  type: "image" | "file";
  name: string;
  mimeType: string;
  dataUrl: string; // base64 data URL
  size?: number;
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
}

export interface ChatMessage {
  id: string;
  chatId: string;
  role: "user" | "assistant";
  content: string;
  timestamp: number;
  model?: OmniModelId;
  attachments?: Attachment[];
  image?: MessageImage;
  mcq?: McqSet;
  places?: MapPlaceLink[];
  showNextStepLine?: boolean;
  statusText?: string;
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

export interface LibraryItem {
  id: string;
  title: string;
  type: "image" | "code" | "note";
  dataUrl?: string;
  content?: string;
  prompt?: string;
  createdAt: number;
}

export interface AppSettings {
  theme: "light" | "dark";
  model: OmniModelId;
  voiceLang: VoiceLang;
  voiceReplies: boolean;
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
}

export const OMNI_MODELS: OmniModelOption[] = [
  {
    id: "omni-0.1",
    name: "Omni 0.1",
    shortLabel: "0.1",
    subtitle: "Instant replies",
  },
  {
    id: "omni-0.5",
    name: "Omni 0.5",
    shortLabel: "0.5",
    subtitle: "Everyday intelligence",
  },
  {
    id: "omni-1.2",
    name: "Omni 1.2",
    shortLabel: "1.2",
    subtitle: "Think harder",
  },
];

export const DEFAULT_SETTINGS: AppSettings = {
  theme: "light",
  model: "omni-0.5",
  voiceLang: "auto",
  voiceReplies: false,
  enabledPlugins: [],
};

export const INITIAL_CREDITS = 10000;

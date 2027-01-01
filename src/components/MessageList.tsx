import React, { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Download,
  Bookmark,
  Check,
  Copy,
  Volume2,
  MapPin,
  ExternalLink,
  FileText,
  X,
  Pencil,
  ChevronDown,
  ChevronRight,
  KeyRound,
  ImageOff,
  RotateCw,
  RefreshCw,
  Film,
  Maximize2, Mic, MicOff, ThumbsUp, ThumbsDown, Share2 ,
} from "lucide-react";
import type { Attachment, ChatMessage, VoiceLang, VoiceType, WorkflowTemplate, WebsiteProject, WebsiteQuotaSnapshot, InChatWebsiteFlow, WebsiteIncomeResearch } from "../types";
import { OMNI_MODELS } from "../types";
import { CodeBlock } from "./CodeBlock";
import { DiagramCard } from "./DiagramCard";
import { McqQuizCard } from "./McqQuizCard";
import { DataChartCard } from "./DataChartCard";
import { WorkflowCard } from "./WorkflowCard";
import { GoogleGIcon, OmniLogo } from "./OmniLogo";
import { speakOmniText, stopOmniSpeech } from "../utils/tts";
import { getStatusDisplayFromText } from "../utils/replyStatus";
import { formatReplyTime } from "../utils/formatTime";
import { sanitizeUnclosedLatexForRender } from "../utils/answerCompleteness";
import { downloadImageDataUrl } from "../utils/imageDownload";
import { WebsitePreviewFrame } from "./WebsitePreviewFrame";
import {
  applyWizardDefaults,
  buildDeterministicWebsiteSpec,
  isSafeExternalHttpUrl,
} from "../utils/websiteBuilder";
import { renderWebsiteHtml } from "../utils/websiteHtmlRenderer";


interface MessageListProps {
  messages: ChatMessage[];
  onSaveImageToLibrary: (msg: ChatMessage) => void;
  onSaveWorkflow?: (wf: WorkflowTemplate) => void;
  onToggleWorkflowStep?: (msgId: string, workflowId: string, stepId: string) => void;
  onOpenAuth?: (reason?: string) => void;
  onEditMessage?: (msgId: string, newText: string, preservedAttachments?: Attachment[]) => void;
  onRetryImage?: (msgId: string, prompt: string) => void;
  onNewVariationImage?: (msgId: string, prompt: string, aspectRatio?: string) => void;
  onRegenerateImage?: (msgId: string, prompt: string, aspectRatio?: string) => void;
  onRetryChat?: (msgId: string, prompt: string) => void;
  onContinueMessage?: (msgId: string) => void;
  onOpenVideoStudio?: () => void;
  isStreaming?: boolean;
  isSignedIn?: boolean;
  voiceLang?: VoiceLang;
  voiceType?: VoiceType;
  voiceRate?: number;
  voiceRateCustomized?: boolean;
  readOnly?: boolean;
  websiteQuota?: WebsiteQuotaSnapshot;
  onUpdateWebsiteFlow?: (msgId: string, nextFlow: InChatWebsiteFlow) => void;
  onSaveWebsiteToLibrary?: (site: WebsiteProject) => void;
  onSelectClarificationOption?: (msgId: string, optionId: "poster" | "image" | "banner" | "website" | "chat") => void;
  onStartWebsiteFromResearch?: (msgId: string, research: WebsiteIncomeResearch) => void;
  onShowToast?: (message: string) => void;
  idToken?: string | null;
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const handle = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // ignore
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  return (
    <button
      type="button"
      onClick={handle}
      aria-label={copied ? "Copied" : "Copy response"} title={copied ? "Copied" : "Copy"} style={{ order: 1 }}
      className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
    >
      {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
    </button>
  );
}

function ReactionButtons({ msgId, onShowToast }: { msgId: string; onShowToast?: (m: string) => void }) { const key = `omni-reaction-${msgId}`; const [reaction, setReaction] = useState<string | null>(() => { try { return localStorage.getItem(key); } catch { return null; } }); const choose = (v: string) => { const next = reaction === v ? null : v; setReaction(next); try { if (next) localStorage.setItem(key, next); else localStorage.removeItem(key); } catch { /* ignore */ } if (next === "dislike") onShowToast?.("Shukriya! Bata dein, kya galat tha?"); }; const cls = (a: boolean) => `p-1.5 rounded-lg transition-colors cursor-pointer ${a ? "text-blue-600 bg-blue-50 dark:bg-blue-950/60" : "text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"}`; return (<span className="inline-flex items-center gap-0.5" style={{ order: 2 }}><button type="button" aria-label="Like response" title="Like" aria-pressed={reaction === "like"} onClick={() => choose("like")} className={cls(reaction === "like")}><ThumbsUp className="w-3.5 h-3.5" fill={reaction === "like" ? "currentColor" : "none"} /></button><button type="button" aria-label="Dislike response" title="Dislike" aria-pressed={reaction === "dislike"} onClick={() => choose("dislike")} className={cls(reaction === "dislike")}><ThumbsDown className="w-3.5 h-3.5" fill={reaction === "dislike" ? "currentColor" : "none"} /></button></span>); } function ShareMenuButtons({ text, onShowToast }: { text: string; onShowToast?: (m: string) => void }) {  const [copied, setCopied] = useState(false); const copy = async () => { try { await navigator.clipboard.writeText(text); setCopied(true); onShowToast?.("Copied"); setTimeout(() => setCopied(false), 1600); } catch { /* ignore */ } }; const share = async () => { try { if (navigator.share) await navigator.share({ title: "Omni", text }); else await copy(); } catch { /* cancelled */ } }; const cls = "p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"; return (<span className="relative inline-flex items-center gap-0.5" style={{ order: 4 }}><button type="button" aria-label="Share response" title="Share" onClick={() => void share()} className={cls}><Share2 className="w-3.5 h-3.5" /></button>{null}{copied && <span className="text-[11px] text-emerald-600">Copied</span>}</span>); } function SpeakButton({
  text,
  voiceLang = "auto",
  voiceType = "default",
  voiceRate = 0.9,
  voiceRateCustomized = false, extraActions,
}: {
  text: string;
  voiceLang?: VoiceLang;
  voiceType?: VoiceType;
  voiceRate?: number;
  voiceRateCustomized?: boolean; extraActions?: React.ReactNode;
}) {
  const [speaking, setSpeaking] = useState(false);

  const speakBrowserImmediate = (raw: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setSpeaking(false);
      return;
    }
    try {
      const plain = raw
        .replace(/```[\s\S]*?```/g, " ")
        .replace(/[#*_`~>|]/g, " ")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/\s+/g, " ")
        .trim();
      if (!plain) {
        setSpeaking(false);
        return;
      }
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(plain);
      utter.lang = /[\u0600-\u06FF]/.test(plain) || /\b(aap|ap|ke|ki|ka|ko|mein|hai|hain|aur|bharosay|khush|amdeed)\b/i.test(plain) ? "ur-PK" : "en-US"; const v = window.speechSynthesis.getVoices().find((x) => x.lang.toLowerCase().startsWith(utter.lang.slice(0, 2))); if (v) utter.voice = v; utter.volume = 1; utter.rate = voiceRate || 0.9;
      utter.onend = () => setSpeaking(false);
      utter.onerror = () => setSpeaking(false);
      window.speechSynthesis.speak(utter);
    } catch {
      setSpeaking(false);
    }
  };

  const handle = () => {
    if (speaking) {
      stopOmniSpeech();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    try {
      const started = speakOmniText(text, {
        voiceLang,
        voiceType,
        voiceRate,
        voiceRateCustomized,
        instant: true,
        onEnd: () => setSpeaking(false),
        onCancel: () => setSpeaking(false),
        onError: () => speakBrowserImmediate(text),
      });
      if (!started) {
        speakBrowserImmediate(text);
      }
    } catch {
      speakBrowserImmediate(text);
    }
  };

  return (<>
    <button
      type="button"
      onClick={handle}
      aria-label={speaking ? "Stop reading aloud" : "Read aloud"}
      aria-pressed={speaking} title="Listen" style={{ order: 3 }}
      className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
        speaking
          ? "text-blue-600 bg-blue-50 dark:bg-blue-950/60"
          : "text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
      }`}
    >
      <Volume2 className="w-3.5 h-3.5" /></button>{extraActions}</>
  
  );
}

function downloadDataUrl(dataUrl: string, filename: string) {
  void downloadImageDataUrl(dataUrl, filename);
}

function extractReactText(node: React.ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractReactText).join("");
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractReactText(node.props?.children);
  }
  return "";
}

function getUnclosedDiagramStartOffset(markdown: string): number | null {
  const lines = markdown.split(/\r?\n/);
  let offset = 0;
  let openDiagramOffset: number | null = null;
  let inAnyFence = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!inAnyFence && /^```diagram\b/i.test(trimmed)) {
      inAnyFence = true;
      openDiagramOffset = offset;
    } else if (!inAnyFence && /^```/.test(trimmed)) {
      inAnyFence = true;
      openDiagramOffset = null;
    } else if (inAnyFence && /^```\s*$/.test(trimmed)) {
      inAnyFence = false;
      openDiagramOffset = null;
    }
    offset += line.length + 1;
  }

  return inAnyFence ? openDiagramOffset : null;
}

function splitNodesIntoVisualLines(children: React.ReactNode): React.ReactNode[][] {
  const lines: React.ReactNode[][] = [[]];
  const raw = React.Children.toArray(children);

  for (const child of raw) {
    if (typeof child === "string") {
      const segments = child.split("\n");
      segments.forEach((seg, idx) => {
        if (idx > 0) lines.push([]);
        if (seg.length > 0) lines[lines.length - 1].push(seg);
      });
    } else if (React.isValidElement(child) && child.type === "br") {
      lines.push([]);
    } else {
      lines[lines.length - 1].push(child);
    }
  }
  return lines;
}

function renderMcqAwareLines(
  children: React.ReactNode,
  hasUrdu = false
): { hasMcqOptions: boolean; content: React.ReactNode } {
  const lines = splitNodesIntoVisualLines(children);
  let parenOptionCount = 0;
  let dotOptionCount = 0;

  const parsedLines = lines.map((nodes) => {
    const first = nodes[0];
    if (typeof first === "string") {
      const parenMatch = first.match(/^\s*([A-D])\)\s*(.*)$/);
      if (parenMatch) {
        parenOptionCount += 1;
        return {
          kind: "option" as const,
          delimiter: ")" as const,
          letter: parenMatch[1],
          restNodes: [parenMatch[2], ...nodes.slice(1)],
        };
      }
      const dotMatch = first.match(/^\s*([A-D])\.\s+(.+)$/);
      if (dotMatch) {
        dotOptionCount += 1;
        return {
          kind: "option" as const,
          delimiter: "." as const,
          letter: dotMatch[1],
          restNodes: [dotMatch[2], ...nodes.slice(1)],
        };
      }
    }
    return { kind: "normal" as const, nodes };
  });

  const allowDotOptions = dotOptionCount >= 2;
  const hasAnyRenderedOption = parsedLines.some(
    (item) => item.kind === "option" && (item.delimiter === ")" || allowDotOptions)
  );

  if (!hasAnyRenderedOption && parenOptionCount === 0) {
    return { hasMcqOptions: false, content: children };
  }

  return {
    hasMcqOptions: true,
    content: (
      <span className="block space-y-1.5" dir={hasUrdu ? "rtl" : "ltr"}>
        {parsedLines.map((item, idx) => {
          if (item.kind === "option" && (item.delimiter === ")" || allowDotOptions)) {
            return (
              <span
                key={idx}
                className="flex items-start gap-2.5 rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 px-3 py-2 text-[14.5px] leading-snug"
              >
                <span className="inline-flex items-center justify-center w-6 h-6 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 font-mono text-xs font-semibold text-zinc-700 dark:text-zinc-200 shrink-0 tabular-nums">
                  {item.letter}
                </span>
                <span className="flex-1 min-w-0 pt-0.5">{item.restNodes}</span>
              </span>
            );
          }
          const lineNodes =
            item.kind === "option"
              ? [`${item.letter}${item.delimiter} `, ...item.restNodes]
              : item.nodes;
          if (lineNodes.length === 0) return null;
          return (
            <span key={idx} className="block">
              {lineNodes}
            </span>
          );
        })}
      </span>
    ),
  };
}

function AnswerKeyCard({
  title,
  hasUrdu,
  children,
}: {
  title: string;
  hasUrdu: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="my-3.5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/75 dark:bg-zinc-900/60 overflow-hidden">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-sm font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100/80 dark:hover:bg-zinc-800/70 transition-colors cursor-pointer"
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          <KeyRound className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <span className="truncate">{title}</span>
        </span>
        <span className="inline-flex items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400 shrink-0">
          <span>
            {open
              ? hasUrdu
                ? "جوابات چھپائیں"
                : "Hide answers"
              : hasUrdu
              ? "جوابات دیکھیں"
              : "Show answers"}
          </span>
          {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        </span>
      </button>
      {open && (
        <div className="px-4 py-3 border-t border-zinc-200/80 dark:border-zinc-800 text-sm text-zinc-700 dark:text-zinc-200">
          {children}
        </div>
      )}
    </div>
  );
}

function StudyMarkdownImage({
  src,
  alt,
  title,
  onZoom,
}: {
  src?: string;
  alt?: string;
  title?: string;
  onZoom: (payload: { dataUrl: string; prompt: string }) => void;
}) {
  const [failed, setFailed] = useState(false);
  const caption = (title || alt || "").trim();

  if (!src || failed) {
    return (
      <span className="my-3.5 flex items-center gap-2.5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 px-4 py-3 text-xs text-zinc-500 dark:text-zinc-400">
        <ImageOff className="w-4 h-4 shrink-0" />
        <span>{caption || "Visual diagram unavailable"}</span>
      </span>
    );
  }

  return (
    <span className="block my-3.5 max-w-full">
      <button
        type="button"
        onClick={() => onZoom({ dataUrl: src, prompt: caption || "Study visual" })}
        aria-label={caption ? `View full size: ${caption}` : "View full size visual"}
        className="block w-full max-w-xl rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 cursor-zoom-in focus:outline-none focus:ring-2 focus:ring-blue-500/40"
      >
        <img
          src={src}
          alt={alt || caption || "Visual illustration"}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full max-w-full h-auto object-contain"
        />
      </button>
      {caption && (
        <span className="block mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
          {caption}
        </span>
      )}
    </span>
  );
}

function InChatWebsiteCard({
  msgId,
  flow,
  idToken,
  readOnly,
  onUpdateFlow,
  onSaveToLibrary,
  onShowToast,
}: {
  msgId: string;
  flow: InChatWebsiteFlow;
  idToken?: string | null;
  readOnly?: boolean;
  onUpdateFlow?: (msgId: string, nextFlow: InChatWebsiteFlow) => void;
  onSaveToLibrary?: (site: WebsiteProject) => void;
  onShowToast?: (message: string) => void;
}) {
  const [isRefining, setIsRefining] = useState(false);
  const [isSaved, setIsSaved] = useState(false);

  const handleRefine = async (instruction: string) => {
    const trimmed = instruction.trim();
    if (!trimmed || isRefining) return;
    setIsRefining(true);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (idToken) headers.Authorization = `Bearer ${idToken}`;
      const resp = await fetch("/api/websites/generate", {
        method: "POST",
        credentials: "same-origin",
        headers,
        body: JSON.stringify({
          siteId: flow.project.id,
          stage: "refine",
          prompt: `${flow.project.prompt} — ${trimmed}`,
          category: flow.project.category,
          answers: flow.project.answers,
          existingProject: flow.project,
          isRefinement: true,
          refineInstruction: trimmed,
          tzOffsetMinutes: new Date().getTimezoneOffset(),
        }),
      });
      if (resp.ok) {
        const data = (await resp.json().catch(() => ({}))) as { project?: WebsiteProject };
        if (data?.project?.html) {
          onUpdateFlow?.(msgId, { ...flow, step: "preview", project: data.project });
          onShowToast?.("Website updated");
          return;
        }
      }
    } catch {
      // Fallback locally below so refining always works
    } finally {
      setIsRefining(false);
    }

    const updatedPrompt = `${flow.project.prompt} (${trimmed})`;
    const isDark = /dark/i.test(trimmed);
    const isEmerald = /emerald|green/i.test(trimmed);
    const isWarm = /warm|editorial/i.test(trimmed);
    const nextAnswers = applyWizardDefaults(
      {
        ...flow.project.answers,
        stylePreference: isDark ? "dark" : isWarm ? "editorial" : flow.project.answers.stylePreference,
        colorPreference: isEmerald ? "emerald" : flow.project.answers.colorPreference,
      },
      updatedPrompt,
      flow.project.category
    );
    const spec = buildDeterministicWebsiteSpec({
      id: flow.project.id,
      category: flow.project.category,
      prompt: updatedPrompt,
      answers: nextAnswers,
    });
    const html = renderWebsiteHtml({
      category: spec.category,
      plan: spec.plan,
      theme: spec.theme,
      content: spec.content,
      heroImageDataUrl: flow.project.heroImageDataUrl,
    });
    const updatedProject: WebsiteProject = {
      ...flow.project,
      prompt: updatedPrompt,
      answers: spec.answers,
      plan: spec.plan,
      theme: spec.theme,
      content: spec.content,
      html,
      updatedAt: Date.now(),
    };
    onUpdateFlow?.(msgId, { ...flow, step: "preview", project: updatedProject });
    onShowToast?.("Website updated");
  };

  return (
    <div className="mt-3">
      <WebsitePreviewFrame
        project={flow.project}
        onRefine={handleRefine}
        isRefining={isRefining}
        onSaveToLibrary={() => {
          onSaveToLibrary?.(flow.project);
          setIsSaved(true);
        }}
        isSaved={isSaved}
        canGenerateImage={false}
        onBackToBuilder={readOnly ? undefined : undefined}
      />
    </div>
  );
}

export function MessageList({
  messages,
  onSaveImageToLibrary,
  onSaveWorkflow,
  onToggleWorkflowStep,
  onOpenAuth,
  onEditMessage,
  onRetryImage,
  onNewVariationImage,
  onRegenerateImage,
  onRetryChat,
  onContinueMessage,
  onOpenVideoStudio,
  isStreaming = false,
  isSignedIn = false,
  voiceLang = "auto",
  voiceType = "default",
  voiceRate = 0.9,
  voiceRateCustomized = false,
  readOnly = false,
  websiteQuota,
  onUpdateWebsiteFlow,
  onSaveWebsiteToLibrary,
  onSelectClarificationOption,
  onStartWebsiteFromResearch,
  onShowToast,
  idToken,
}: MessageListProps) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const [lightboxImage, setLightboxImage] = useState<{
    dataUrl: string;
    prompt: string;
  } | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState(""); const [imagePromptEditId, setImagePromptEditId] = useState<string | null>(null); const [imagePromptDraft, setImagePromptDraft] = useState(""); const [promptMicOn, setPromptMicOn] = useState(false); const promptRecRef = useRef<{ stop: () => void } | null>(null); const promptMicWantedRef = useRef(false); const togglePromptMic = () => { if (promptMicOn) { promptMicWantedRef.current = false; promptRecRef.current?.stop(); setPromptMicOn(false); return; } const Ctor = (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any }).SpeechRecognition || (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition; if (!Ctor) { onShowToast?.("Voice input is not supported in this browser"); return; } const rec = new Ctor(); rec.continuous = true; rec.interimResults = true; let base = imagePromptDraft ? imagePromptDraft + " " : ""; let session = ""; rec.onresult = (ev: any) => { let t = ""; for (let i = 0; i < ev.results.length; i++) t += ev.results[i][0].transcript; session = t; setImagePromptDraft(base + t); }; rec.onerror = (ev: any) => { if (ev?.error === "not-allowed" || ev?.error === "service-not-allowed") { promptMicWantedRef.current = false; setPromptMicOn(false); } }; rec.onend = () => { if (promptMicWantedRef.current) { base = base + session; session = ""; try { rec.start(); } catch { window.setTimeout(() => { if (promptMicWantedRef.current) { try { rec.start(); } catch { /* user stop only */ } } }, 60); } return; } setPromptMicOn(false); }; promptRecRef.current = rec; promptMicWantedRef.current = true; setPromptMicOn(true); try { rec.start(); } catch { /* already starting */ } };

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, messages[messages.length - 1]?.content, messages[messages.length - 1]?.statusText]);

  const activeStreamingId = isStreaming
    ? [...messages].reverse().find((m) => m.role === "assistant")?.id
    : undefined;

  return (
    <div className="omni-chat w-full max-w-[780px] mx-auto px-3.5 sm:px-5 pt-4 pb-5 space-y-4">
      {messages.map((msg) => {
        const isUser = msg.role === "user";
        if (isUser) {
          const isEditing = editingMsgId === msg.id;
          const canSaveEdit =
            editingDraft.trim().length > 0 || (msg.attachments && msg.attachments.length > 0);
          return (
            <div key={msg.id} className="flex flex-col items-end gap-1.5 animate-omni-in group">
              {msg.attachments && msg.attachments.length > 0 && (
                <div className="flex flex-wrap justify-end gap-2 max-w-[85%]">
                  {msg.attachments.map((att) =>
                    att.type === "image" ? (
                      <img
                        key={att.id}
                        src={att.dataUrl}
                        alt={att.name}
                        className="max-h-52 rounded-2xl border border-zinc-200 dark:border-zinc-800 object-cover"
                      />
                    ) : (
                      <div
                        key={att.id}
                        className="flex items-center gap-2 px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs text-zinc-700 dark:text-zinc-200"
                      >
                        <FileText className="w-4 h-4 text-zinc-500" />
                        <span className="truncate max-w-[180px]">{att.name}</span>
                      </div>
                    )
                  )}
                </div>
              )}

              {isEditing ? (
                <div className="w-full max-w-[90%] sm:max-w-[82%] rounded-2xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-3 shadow-xs">
                  {msg.attachments && msg.attachments.length > 0 && (
                    <div className="mb-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                      {msg.attachments.length} attachment(s) will be kept when resending.
                    </div>
                  )}
                  <textarea
                    value={editingDraft}
                    onChange={(e) => setEditingDraft(e.target.value)}
                    rows={3}
                    autoFocus
                    aria-label="Edit message text"
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        setEditingMsgId(null);
                        setEditingDraft("");
                      } else if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && canSaveEdit) {
                        e.preventDefault();
                        onEditMessage?.(msg.id, editingDraft.trim(), msg.attachments);
                        setEditingMsgId(null);
                        setEditingDraft("");
                      }
                    }}
                    className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-zinc-900 dark:text-zinc-100 focus:outline-none"
                  />
                  <div className="mt-2 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMsgId(null);
                        setEditingDraft("");
                      }}
                      className="px-3 py-1.5 rounded-full text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={!canSaveEdit}
                      onClick={() => {
                        onEditMessage?.(msg.id, editingDraft.trim(), msg.attachments);
                        setEditingMsgId(null);
                        setEditingDraft("");
                      }}
                      className="px-3.5 py-1.5 rounded-full text-xs font-medium bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 disabled:opacity-40 transition-opacity cursor-pointer"
                    >
                      Save &amp; resend
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {msg.content && (
                    <div className="max-w-[82%] rounded-[22px] bg-zinc-100 dark:bg-zinc-800 px-4 py-2.5 text-[15px] leading-relaxed text-zinc-900 dark:text-zinc-100 whitespace-pre-wrap break-words">
                      {msg.content}
                    </div>
                  )}
                  <div className="flex items-center justify-end gap-0.5 opacity-100">
                    {!readOnly && onEditMessage && !isStreaming && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingMsgId(msg.id);
                          setEditingDraft(msg.content || "");
                        }}
                        aria-label="Edit message"
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {msg.content && <CopyButton text={msg.content} />}
                    {msg.content && (
                      <SpeakButton
                        text={msg.content}
                        voiceLang={voiceLang}
                        voiceType={voiceType}
                        voiceRate={voiceRate}
                        voiceRateCustomized={voiceRateCustomized}
                      />
                    )}
                  </div>
                </>
              )}
            </div>
          );
        }

        const urduChars = (msg.content.match(/[\u0600-\u06FF]/g) || []).length; const latinChars = (msg.content.match(/[A-Za-z]/g) || []).length; const hasUrdu = urduChars > 0 && urduChars >= latinChars;
        const cleanedContent = msg.content
          .replace(/\n*\s*(?:More detail, or choose a next step:|Mazeed tafseel chahiye to batayein,\s*ya agla step chunein:|مزید تفصیل چاہیے تو بتائیں،\s*یا اگلا قدم منتخب کریں:)\s*$/gi, "")
          .trim();
        const isCurrentMsgStreaming = Boolean(isStreaming && msg.id === activeStreamingId);
        const unclosedDiagramOffset = isCurrentMsgStreaming
          ? getUnclosedDiagramStartOffset(cleanedContent)
          : null;
        const displayContent = sanitizeUnclosedLatexForRender(cleanedContent, {
          isStreaming: isCurrentMsgStreaming,
        });

        return (
          <div key={msg.id} className="flex items-start gap-3 animate-omni-in group">
            <OmniLogo className="w-7 h-7 shrink-0 mt-0.5" />

            <div className="flex-1 min-w-0">
              {/* Immediate subtle status while generating (same first-line height -> zero layout jump) */}
              {msg.statusText && (!msg.content || msg.isRetryingImage) && !msg.image && !msg.mcq && !msg.websiteFlow && !msg.incomeResearch && (() => {
                const statusInfo = getStatusDisplayFromText(msg.statusText);
                if (!statusInfo) return null;
                return (
                  <div
                    role="status"
                    aria-live="polite"
                    className="inline-flex items-center gap-1.5 min-h-[28px] py-0.5 text-sm text-zinc-600 dark:text-zinc-300 animate-omni-in"
                  >
                    <span className="omni-status-emoji" aria-hidden="true">
                      {statusInfo.emoji}
                    </span>
                    <span className="omni-status-text font-medium tracking-tight">
                      {statusInfo.text}
                    </span>
                    <span
                      aria-hidden="true"
                      className="inline-block w-1.5 h-1.5 rounded-full bg-current opacity-55 animate-pulse ml-0.5"
                    />
                  </div>
                );
              })()}

              {/* Text / Markdown content (subtle airy card surface, smooth streaming) */}
              {msg.content && (
                <div
                  className={`my-0.5 min-h-[1.45rem] rounded-2xl border border-zinc-200/55 dark:border-zinc-800/70 bg-zinc-50/55 dark:bg-zinc-900/45 px-3.5 sm:px-4 py-2.5 omni-prose text-zinc-900 dark:text-zinc-100 ${
                    hasUrdu ? "font-urdu text-right w-fit max-w-full ms-auto" : ""
                  }`}
                  dir={hasUrdu ? "rtl" : "ltr"}
                >
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      code({ className, children, node, ...props }) {
                        const match = /language-([a-zA-Z0-9_+#-]+)/.exec(className || "");
                        const lang = (match?.[1] || "").toLowerCase();
                        const codeStr = String(children).replace(/\n$/, "");
                        if (lang === "diagram") {
                          const nodeOffset = node?.position?.start?.offset;
                          const isThisStreaming =
                            unclosedDiagramOffset !== null &&
                            typeof nodeOffset === "number" &&
                            nodeOffset >= unclosedDiagramOffset;
                          return (
                            <DiagramCard
                              code={codeStr}
                              isStreaming={isThisStreaming}
                              hasUrdu={hasUrdu}
                            />
                          );
                        }
                        if (match || codeStr.includes("\n")) {
                          return <CodeBlock language={lang} code={codeStr} />;
                        }
                        return (
                          <code
                            className="px-1.5 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 font-mono text-[13px] text-zinc-800 dark:text-zinc-200"
                            {...props}
                          >
                            {children}
                          </code>
                        );
                      },
                      p({ children }) {
                        const parsed = renderMcqAwareLines(children, hasUrdu);
                        return <p>{parsed.content}</p>;
                      },
                      li({ children }) {
                        const parsed = renderMcqAwareLines(children, hasUrdu);
                        return <li>{parsed.content}</li>;
                      },
                      blockquote({ children }) {
                        const plain = extractReactText(children).trim();
                        const keyMatch = plain.match(
                          /^((?:MCQ|Mini\s*Test|Test)?\s*(?:Answer\s*Key|Answers|Jawabat|جوابات)(?:\s*\([^)]+\))?)\s*[:\-–]?/i
                        );
                        if (keyMatch) {
                          return (
                            <AnswerKeyCard
                              title={keyMatch[1].trim()}
                              hasUrdu={hasUrdu}
                            >
                              {children}
                            </AnswerKeyCard>
                          );
                        }
                        return <blockquote>{children}</blockquote>;
                      },
                      table({ children }) {
                        return (
                          <div className="omni-table-wrap">
                            <table>{children}</table>
                          </div>
                        );
                      },
                      img({ src, alt, title }) {
                        return (
                          <StudyMarkdownImage
                            src={src}
                            alt={alt}
                            title={title}
                            onZoom={(payload) => setLightboxImage(payload)}
                          />
                        );
                      },
                      a({ href, children }) {
                        const safeHref = href && isSafeExternalHttpUrl(href) ? href : undefined;
                        if (!safeHref) return <span className="text-zinc-600 dark:text-zinc-400">{children}</span>;
                        return (
                          <a
                            href={safeHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 dark:text-blue-400 underline underline-offset-2"
                          >
                            {children}
                          </a>
                        );
                      },
                    }}
                  >
                    {displayContent}
                  </ReactMarkdown>
                </div>
              )}

              {/* Continue button when a response was truncated or ended mid-equation */}
              {msg.truncated && !isCurrentMsgStreaming && !readOnly && onContinueMessage && msg.content && (
                <div className="mt-2.5 flex items-center">
                  <button
                    type="button"
                    disabled={Boolean(msg.isContinuing) || isStreaming}
                    onClick={() => onContinueMessage(msg.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300/80 dark:border-amber-700/70 bg-amber-50/80 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 text-xs font-medium hover:bg-amber-100/80 dark:hover:bg-amber-900/50 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <RotateCw className={`w-3.5 h-3.5 ${msg.isContinuing ? "animate-spin" : ""}`} />
                    <span>{msg.isContinuing ? "Continuing..." : "Answer was cut off — Continue"}</span>
                  </button>
                </div>
              )}

              {/* Generated / Edited image (click for full-size lightbox, Download + optional Save; NO auto-save) */}
              {msg.image && (
                <div className="group mt-2.5 max-w-md">
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxImage({
                        dataUrl: msg.image!.dataUrl,
                        prompt: msg.image!.prompt,
                      })
                    }
                    aria-label="View full size image"
                    className="block w-full rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 cursor-zoom-in focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  >
                    <img
                      src={msg.image.dataUrl}
                      alt={(msg.image.prompt.match(/heading[:\s]+([^,]+)/i)?.[1]?.trim() ? `${msg.image.prompt.match(/heading[:\s]+([^,]+)/i)?.[1]?.trim()} ${/\blogo\b/i.test(msg.image.prompt) ? "logo" : /\bthumbnail\b/i.test(msg.image.prompt) ? "thumbnail" : /\bbanner\b/i.test(msg.image.prompt) ? "banner" : "poster"}` : /poster/i.test(msg.image.prompt) ? "Omni poster" : "Omni image")}
                      referrerPolicy="no-referrer"
                      className="w-full h-auto object-cover"
                    />
                  </button>
                  <div className="mt-2 flex flex-wrap items-center gap-2 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxImage({
                          dataUrl: msg.image!.dataUrl,
                          prompt: msg.image!.prompt,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span>Open</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadDataUrl(
                          msg.image!.dataUrl,
                          `omni-image-${Date.now()}`
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 transition-opacity cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </button>
                    {!readOnly && onNewVariationImage && !msg.image.edited && msg.image.provider !== "cv-poster" && (
                      <button
                        type="button"
                        disabled={Boolean(msg.isRetryingImage)}
                        onClick={() =>
                          onNewVariationImage(msg.id, msg.image!.prompt, msg.image!.aspectRatio)
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${msg.isRetryingImage ? "animate-spin" : ""}`} />
                        <span>New Variation</span>
                      </button>
                    )}
                    <button type="button" className="flex items-center gap-1.5 rounded-full border border-white/10 px-2.5 py-1 text-xs text-zinc-300 hover:bg-white/10" onClick={() => { void navigator.clipboard?.writeText(msg.image?.prompt || ""); onShowToast?.("Prompt copied"); }}><Copy className="h-3.5 w-3.5" /><span>Copy</span></button><SpeakButton text={msg.image.prompt} voiceLang={voiceLang} voiceType={voiceType} voiceRate={voiceRate} /><button type="button" className="flex items-center gap-1.5 rounded-full border border-white/10 px-2.5 py-1 text-xs text-zinc-300 hover:bg-white/10" onClick={() => { setImagePromptEditId(msg.id); setImagePromptDraft(msg.image?.prompt || ""); }}><Pencil className="h-3.5 w-3.5" /><span>Edit prompt</span></button>                    {msg.image.provider !== "cv-poster" && <button type="button" className="flex items-center gap-1.5 rounded-full border border-white/10 px-2.5 py-1 text-xs text-zinc-300 hover:bg-white/10" onClick={() => { setImagePromptEditId(msg.id); setImagePromptDraft("Edit this same image again exactly. Keep the same image, person, clothes and accessories exactly; no extra patti, jhanjhar or anything new. Change only: "); }}><Mic className="h-3.5 w-3.5" /><span>Edit same image again</span></button>}{imagePromptEditId === msg.id && (<div className="mt-2 w-full rounded-2xl border border-white/10 bg-black/30 p-2"><textarea value={imagePromptDraft} onChange={(e) => setImagePromptDraft(e.target.value)} rows={3} className="w-full rounded-xl bg-white/5 p-2 text-sm text-zinc-100 outline-none" placeholder="Edit prompt, or tap mic and speak the change" /><div className="mt-2 flex flex-wrap gap-2"><button type="button" onClick={togglePromptMic} className="flex items-center gap-1.5 rounded-full border border-white/10 px-2.5 py-1 text-xs text-zinc-200">{promptMicOn ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}<span>{promptMicOn ? "Stop mic" : "Voice edit"}</span></button><button type="button" className="rounded-full bg-white px-3 py-1 text-xs font-medium text-black" onClick={() => { const p = imagePromptDraft.trim(); if (!p) return; promptMicWantedRef.current = false; promptRecRef.current?.stop(); setPromptMicOn(false); setImagePromptEditId(null); if (onRegenerateImage) onRegenerateImage(msg.id, p, msg.image?.aspectRatio || "1:1"); else onRetryImage?.(msg.id, p); }}>Apply edit</button><button type="button" className="rounded-full border border-white/10 px-3 py-1 text-xs text-zinc-300" onClick={() => { promptMicWantedRef.current = false; promptRecRef.current?.stop(); setPromptMicOn(false); setImagePromptEditId(null); }}>Cancel</button></div></div>)}{msg.image.isInterimPreview && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/60">
                        <span className="inline-block w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
                        <span>Creating image…</span>
                      </span>
                    )}
                    {!readOnly &&
                      !msg.image.isInterimPreview &&
                      (onRegenerateImage || onRetryImage) &&
                      msg.image.provider !== "cv-poster" &&
                      (msg.image.canRegenerateWithAi || msg.image.provider === "poster-template") && (
                        <>
                          <button
                            type="button"
                            disabled={Boolean(msg.isRetryingImage)}
                            onClick={() =>
                              onRegenerateImage
                                ? onRegenerateImage(msg.id, msg.image!.prompt, msg.image!.aspectRatio)
                                : onRetryImage?.(msg.id, msg.image!.prompt)
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100/80 dark:hover:bg-blue-900/50 disabled:opacity-60 transition-colors cursor-pointer"
                          >
                            <RotateCw className={`w-3.5 h-3.5 ${msg.isRetryingImage ? "animate-spin" : ""}`} />
                            <span>Regenerate with AI</span>
                          </button>
                          <span className="inline-flex items-center px-2 py-1 rounded-md text-[11px] font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60">
                            Generated in-app
                          </span>
                        </>
                      )}
                    {!readOnly && (
                      <button
                        type="button"
                        disabled={msg.image.savedToLibrary}
                        onClick={() => onSaveImageToLibrary(msg)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        {msg.image.savedToLibrary ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Saved</span>
                          </>
                        ) : (
                          <>
                            <Bookmark className="w-3.5 h-3.5" />
                            <span>Save to Library</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Prominent blue Continue with Google button when server gates an action (NEVER when signed in) */}
              {msg.loginRequired && !isSignedIn && !readOnly && onOpenAuth && (
                <div className="mt-3">
                  <button
                    type="button"
                    onClick={() => onOpenAuth(msg.content || "Sign in with Google to continue.")}
                    className="inline-flex items-center gap-2.5 px-5 py-2.5 rounded-full bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition-colors shadow-xs cursor-pointer"
                  >
                    <GoogleGIcon className="w-4 h-4 bg-white rounded-full p-0.5 shrink-0" />
                    <span>Continue with Google</span>
                  </button>
                </div>
              )}

              {/* In-app Retry button on temporary media provider failures (never loses prompt) */}
              {msg.retryImagePrompt && !msg.image && !readOnly && onRetryImage && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={Boolean(msg.isRetryingImage)}
                    aria-busy={Boolean(msg.isRetryingImage)}
                    onClick={() => onRetryImage(msg.id, msg.retryImagePrompt!)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-75 disabled:cursor-wait transition-colors cursor-pointer"
                  >
                    <RotateCw className={`w-3.5 h-3.5 ${msg.isRetryingImage ? "animate-spin" : ""}`} />
                    <span>{msg.isRetryingImage ? /[\u0600-\u06FF]/.test(msg.retryImagePrompt) ? "کام ہو رہا ہے..." : /\b(iss|ker|kar|background|banao|chahiye|mujhe)\b/i.test(msg.retryImagePrompt) ? "Kaam ho raha hai..." : "Working on image..." : /[\u0600-\u06FF]/.test(msg.retryImagePrompt) ? "دوبارہ کوشش کریں" : /\b(iss|ker|kar|background|banao|chahiye|mujhe)\b/i.test(msg.retryImagePrompt) ? "Dobara try karein" : "Try again"}</span>
                  </button>
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate max-w-xs">
                    {/[\u0600-\u06FF]/.test(msg.retryImagePrompt) ? "پرامپٹ محفوظ ہے:" : /\b(iss|ker|kar|background|banao|chahiye|mujhe)\b/i.test(msg.retryImagePrompt) ? "Prompt mehfooz hai:" : "Prompt kept:"} &ldquo;{msg.retryImagePrompt}&rdquo;
                  </span>
                </div>
              )}

              {/* In-app Retry button for text chat interruptions (preserves exact question) */}
              {msg.retryChatPrompt && !msg.retryImagePrompt && !readOnly && onRetryChat && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isStreaming}
                    onClick={() => onRetryChat(msg.id, msg.retryChatPrompt!)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>Retry question</span>
                  </button>
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate max-w-xs">
                    Saved: &ldquo;{msg.retryChatPrompt}&rdquo;
                  </span>
                </div>
              )}

              {/* Direct in-app Video Studio button */}
              {msg.videoTool && !readOnly && onOpenVideoStudio && (
                <div className="mt-3">
                  <button
                    type="button"
                    onClick={onOpenVideoStudio}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-xs font-medium hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    <Film className="w-3.5 h-3.5" />
                    <span>Open Omni Video Studio</span>
                  </button>
                </div>
              )}

              {/* Interactive MCQ Quiz Card */}
              {msg.mcq && <McqQuizCard mcq={msg.mcq} />}

              {/* In-chat Intent Clarification */}
              {msg.intentClarification && !readOnly && onSelectClarificationOption && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {msg.intentClarification.options.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onSelectClarificationOption(msg.id, opt.id)}
                      className="px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 transition-colors cursor-pointer"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}

              {/* In-chat Income Research Card */}
              {msg.incomeResearch && (
                <div className="mt-3 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
                  <p className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
                    {msg.incomeResearch.summary}
                  </p>
                  {msg.incomeResearch.howItEarns?.length > 0 && (
                    <div>
                      <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 mb-1">
                        How it earns
                      </div>
                      <ul className="list-disc pl-5 text-xs text-zinc-600 dark:text-zinc-400 space-y-0.5">
                        {msg.incomeResearch.howItEarns.slice(0, 4).map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {msg.incomeResearch.realisticSteps?.length > 0 && (
                    <div>
                      <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 mb-1">
                        Realistic steps
                      </div>
                      <ul className="list-disc pl-5 text-xs text-zinc-600 dark:text-zinc-400 space-y-0.5">
                        {msg.incomeResearch.realisticSteps.slice(0, 4).map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {msg.incomeResearch.sources?.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {msg.incomeResearch.sources
                        .filter((s) => isSafeExternalHttpUrl(s.url))
                        .slice(0, 4)
                        .map((s) => (
                          <a
                            key={s.url}
                            href={s.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            <ExternalLink className="w-3 h-3 shrink-0" />
                            <span className="truncate max-w-[200px]">{s.title}</span>
                          </a>
                        ))}
                    </div>
                  )}
                  {!readOnly && onStartWebsiteFromResearch && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => onStartWebsiteFromResearch(msg.id, msg.incomeResearch!)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 text-white hover:bg-blue-700 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <span>Build Website From Research</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* In-chat Live Website Preview */}
              {msg.websiteFlow?.project?.html && (
                <InChatWebsiteCard
                  msgId={msg.id}
                  flow={msg.websiteFlow}
                  idToken={idToken}
                  readOnly={readOnly}
                  onUpdateFlow={onUpdateWebsiteFlow}
                  onSaveToLibrary={onSaveWebsiteToLibrary}
                  onShowToast={onShowToast}
                />
              )}

              {/* Google Maps Place Links (ONLY when Maps grounding returns places) */}
              {msg.places && msg.places.length > 0 && (
                <div className="mt-3 space-y-1.5">
                  {msg.places.filter((p) => isSafeExternalHttpUrl(p.url)).map((p) => (
                    <a
                      key={p.url}
                      href={p.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <MapPin className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                        <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                          {p.name}
                        </span>
                      </div>
                      <ExternalLink className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    </a>
                  ))}
                </div>
              )}

              {msg.chart && <DataChartCard chart={msg.chart} />}

              {msg.workflow && (
                <WorkflowCard
                  workflow={msg.workflow}
                  onSaveWorkflow={onSaveWorkflow}
                  onToggleStep={
                    onToggleWorkflowStep
                      ? (wfId, stepId) => onToggleWorkflowStep(msg.id, wfId, stepId)
                      : undefined
                  }
                />
              )}

              {/* Copy/Speak actions & subtle timestamp under assistant reply */}
              {!msg.statusText && (msg.content || msg.image) && (
                <div className="mt-1.5 flex items-center justify-between text-xs text-zinc-400 dark:text-zinc-500">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-normal tracking-tight select-none opacity-85">
                    <span>{formatReplyTime(msg.timestamp)}</span>
                    {msg.model && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          {(OMNI_MODELS.find((o) => o.id === msg.model) ?? { name: msg.model }).name}
                        </span>
                      </>
                    )}
                  </span>
                  <div className="flex items-center gap-0.5 opacity-100">
                    {msg.content && (
                      <CopyButton text={msg.content.replace(/\n*\s*(?:More detail, or choose a next step:|Mazeed tafseel chahiye to batayein,\s*ya agla step chunein:|مزید تفصیل چاہیے تو بتائیں،\s*یا اگلا قدم منتخب کریں:)\s*$/gi, "").trim()} />
                    )}
                    {msg.content && (
                      <SpeakButton
                        extraActions={<><ReactionButtons msgId={msg.id} onShowToast={onShowToast} /><ShareMenuButtons text={cleanedContent} onShowToast={onShowToast} /></>} text={msg.content.replace(/\n*\s*(?:More detail, or choose a next step:|Mazeed tafseel chahiye to batayein,\s*ya agla step chunein:|مزید تفصیل چاہیے تو بتائیں،\s*یا اگلا قدم منتخب کریں:)\s*$/gi, "").trim()}
                        voiceLang={voiceLang}
                        voiceType={voiceType}
                        voiceRate={voiceRate}
                        voiceRateCustomized={voiceRateCustomized}
                      />
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })}
      <div ref={bottomRef} />

      {/* Full-size image lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Full size image"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="relative max-w-4xl max-h-[90vh] flex flex-col items-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              aria-label="Close image preview"
              className="absolute -top-2 -right-2 sm:top-2 sm:right-2 z-10 p-2 rounded-full bg-black/70 text-white hover:bg-black transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={lightboxImage.dataUrl}
              alt={(lightboxImage.prompt.match(/Heading:\s*([^,]+)/i)?.[1]?.trim() || "Omni image")}
              referrerPolicy="no-referrer"
              className="max-w-full max-h-[80vh] rounded-2xl object-contain bg-zinc-950"
            />
            <button
              type="button"
              onClick={() =>
                downloadDataUrl(
                  lightboxImage.dataUrl,
                  `omni-image-${Date.now()}.png`
                )
              }
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white text-zinc-900 text-sm font-medium hover:bg-zinc-100 transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Download</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

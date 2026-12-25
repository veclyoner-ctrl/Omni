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
} from "lucide-react";
import type { Attachment, ChatMessage, VoiceLang, VoiceType, WorkflowTemplate } from "../types";
import { CodeBlock } from "./CodeBlock";
import { McqQuizCard } from "./McqQuizCard";
import { DataChartCard } from "./DataChartCard";
import { WorkflowCard } from "./WorkflowCard";
import { GoogleGIcon, OmniLogo } from "./OmniLogo";
import { speakOmniText, stopOmniSpeech } from "../utils/tts";

interface MessageListProps {
  messages: ChatMessage[];
  onSaveImageToLibrary: (msg: ChatMessage) => void;
  onSaveWorkflow?: (wf: WorkflowTemplate) => void;
  onToggleWorkflowStep?: (msgId: string, workflowId: string, stepId: string) => void;
  onOpenAuth?: (reason?: string) => void;
  onEditMessage?: (msgId: string, newText: string, preservedAttachments?: Attachment[]) => void;
  isStreaming?: boolean;
  voiceLang?: VoiceLang;
  voiceType?: VoiceType;
  voiceRate?: number;
  voiceRateCustomized?: boolean;
  readOnly?: boolean;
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
      aria-label="Copy response"
      className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
    >
      {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
    </button>
  );
}

function SpeakButton({
  text,
  voiceLang = "auto",
  voiceType = "default",
  voiceRate = 0.85,
  voiceRateCustomized = false,
}: {
  text: string;
  voiceLang?: VoiceLang;
  voiceType?: VoiceType;
  voiceRate?: number;
  voiceRateCustomized?: boolean;
}) {
  const [speaking, setSpeaking] = useState(false);
  const handle = () => {
    if (!("speechSynthesis" in window)) return;
    if (speaking) {
      stopOmniSpeech();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    speakOmniText(text, {
      voiceLang,
      voiceType,
      voiceRate,
      voiceRateCustomized,
      onEnd: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  };
  return (
    <button
      type="button"
      onClick={handle}
      aria-label="Read aloud"
      className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
        speaking
          ? "text-blue-600 bg-blue-50 dark:bg-blue-950/60"
          : "text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
      }`}
    >
      <Volume2 className="w-3.5 h-3.5" />
    </button>
  );
}

function downloadDataUrl(dataUrl: string, filename: string) {
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function MessageList({
  messages,
  onSaveImageToLibrary,
  onSaveWorkflow,
  onToggleWorkflowStep,
  onOpenAuth,
  onEditMessage,
  isStreaming = false,
  voiceLang = "auto",
  voiceType = "default",
  voiceRate = 0.85,
  voiceRateCustomized = false,
  readOnly = false,
}: MessageListProps) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const [lightboxImage, setLightboxImage] = useState<{
    dataUrl: string;
    prompt: string;
  } | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState("");

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, messages[messages.length - 1]?.content, messages[messages.length - 1]?.statusText]);

  return (
    <div className="w-full max-w-3xl mx-auto px-4 pt-6 pb-8 space-y-6">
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
                  <div className="flex items-center justify-end gap-0.5 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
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

        const hasUrdu = /[\u0600-\u06FF]/.test(msg.content);

        return (
          <div key={msg.id} className="flex items-start gap-3 animate-omni-in group">
            <OmniLogo className="w-7 h-7 shrink-0 mt-0.5" />

            <div className="flex-1 min-w-0">
              {/* Immediate subtle status while generating */}
              {msg.statusText && !msg.content && !msg.image && !msg.mcq && (
                <div className="text-sm text-zinc-500 dark:text-zinc-400 py-1">
                  {msg.statusText}
                </div>
              )}

              {/* Text / Markdown content */}
              {msg.content && (
                <div
                  className={`omni-prose text-zinc-900 dark:text-zinc-100 ${
                    hasUrdu ? "font-urdu text-right" : ""
                  }`}
                  dir={hasUrdu ? "rtl" : "ltr"}
                >
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      code({ className, children, ...props }) {
                        const match = /language-(\w+)/.exec(className || "");
                        const codeStr = String(children).replace(/\n$/, "");
                        if (match || codeStr.includes("\n")) {
                          return <CodeBlock language={match?.[1] || ""} code={codeStr} />;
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
                      a({ href, children }) {
                        return (
                          <a
                            href={href}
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
                    {msg.content
                      .replace(/\n*\s*(?:More detail, or choose a next step:|Mazeed tafseel chahiye to batayein,\s*ya agla step chunein:|مزید تفصیل چاہیے تو بتائیں،\s*یا اگلا قدم منتخب کریں:)\s*$/gi, "")
                      .trim()}
                  </ReactMarkdown>
                </div>
              )}

              {/* Generated / Edited image (click for full-size lightbox, Download + optional Save; NO auto-save) */}
              {msg.image && (
                <div className="mt-2.5 max-w-md">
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
                      alt={msg.image.prompt}
                      referrerPolicy="no-referrer"
                      className="w-full h-auto object-cover"
                    />
                  </button>
                  <div className="mt-2 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        downloadDataUrl(
                          msg.image!.dataUrl,
                          `omni-image-${Date.now()}.png`
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 transition-opacity cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </button>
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

              {/* Prominent blue Continue with Google button when server gates an action */}
              {msg.loginRequired && !readOnly && onOpenAuth && (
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

              {/* Interactive MCQ Quiz Card */}
              {msg.mcq && <McqQuizCard mcq={msg.mcq} />}

              {/* Google Maps Place Links (ONLY when Maps grounding returns places) */}
              {msg.places && msg.places.length > 0 && (
                <div className="mt-3 space-y-1.5">
                  {msg.places.map((p) => (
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

              {/* Copy/Speak actions (clean ending with NO closing helper line in any language) */}
              {!msg.statusText && msg.content && (
                <div className="mt-2 flex items-center justify-end gap-0.5 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                  <CopyButton text={msg.content.replace(/\n*\s*(?:More detail, or choose a next step:|Mazeed tafseel chahiye to batayein,\s*ya agla step chunein:|مزید تفصیل چاہیے تو بتائیں،\s*یا اگلا قدم منتخب کریں:)\s*$/gi, "").trim()} />
                  <SpeakButton
                    text={msg.content.replace(/\n*\s*(?:More detail, or choose a next step:|Mazeed tafseel chahiye to batayein,\s*ya agla step chunein:|مزید تفصیل چاہیے تو بتائیں،\s*یا اگلا قدم منتخب کریں:)\s*$/gi, "").trim()}
                    voiceLang={voiceLang}
                    voiceType={voiceType}
                    voiceRate={voiceRate}
                    voiceRateCustomized={voiceRateCustomized}
                  />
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
              alt={lightboxImage.prompt}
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

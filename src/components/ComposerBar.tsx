import React, { useEffect, useRef, useState } from "react";
import {
  Plus,
  Mic,
  MicOff,
  AudioLines,
  ArrowUp,
  Image as ImageIcon,
  Camera,
  Paperclip,
  Wand2,
  Wrench,
  X,
  FileText,
  Check,
  StopCircle,
  Lightbulb,
  ChevronDown,
} from "lucide-react";
import { resolveInitialVoiceCallLanguage, voiceCallLanguageOption } from "../utils/voiceLanguage";
import type { Attachment, DataChartSpec, OmniModelId, VoiceLang } from "../types";
import type { OmniBrainTool } from "../utils/omniBrain";
import type { PluginDefinition } from "../utils/plugins";
import { OMNI_MODELS, resolveOmniModel } from "../types";
import { parseUploadedFile } from "../utils/files";
import {
  formatCountdown,
  formatReturnTime,
  getVisibleLimitPill,
  type ImageLimitState,
} from "../utils/imageLimit";
import type { ActiveLimitPill } from "../utils/allowances";
import { buildMasterPrompt } from "../utils/masterPrompt";
import { chooseRecordingMimeType, readTranscriptionText } from "../utils/voiceInput";

interface ComposerBarProps {
  value: string;
  onChange: (v: string) => void;
  onSend: (text?: string, attachments?: Attachment[]) => void;
  isStreaming: boolean;
  onStop?: () => void;
  model: OmniModelId;
  onChangeModel: (m: OmniModelId) => void;
  thinking?: boolean;
  onToggleThinking?: (next: boolean) => void;
  voiceLang: VoiceLang;
  onOpenVoiceCall: () => void;
  onOpenImages?: () => void;
  onOpenTools: () => void;
  attachments: Attachment[];
  onAddAttachments: (atts: Attachment[], charts?: DataChartSpec[]) => void;
  onRemoveAttachment: (id: string) => void;
  onFileError?: (msg: string) => void;
  placeholder?: string;
  isLoggedIn: boolean;
  onRequireAuth: (reason: string) => void;
  imageLimit?: ImageLimitState | null;
  onImageLimitExpired?: () => void;
  activeLimitPill?: ActiveLimitPill | null;
  onLimitPillExpired?: () => void;
  chatRemaining?: number;
  explicitMediaLimitJustHit?: boolean;
  activeTool?: OmniBrainTool | null;
  onClearActiveTool?: () => void;
  builtInPlugins?: PluginDefinition[];
  connectedPlugins?: PluginDefinition[];
  selectedPluginIds?: string[];
  onTogglePluginForChat?: (id: string) => void;
  onOpenPlugins?: () => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string }; isFinal?: boolean }> }) => void) | null;
  onerror: ((ev?: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function ComposerBar({
  value,
  onChange,
  onSend,
  isStreaming,
  onStop,
  model,
  onChangeModel,
  thinking = false,
  onToggleThinking,
  voiceLang,
  onOpenVoiceCall,
  onOpenImages,
  onOpenTools,
  attachments,
  onAddAttachments,
  onRemoveAttachment,
  onFileError,
  placeholder = "Ask Omni",
  isLoggedIn,
  onRequireAuth,
  imageLimit = null,
  onImageLimitExpired,
  activeLimitPill = null,
  onLimitPillExpired,
  chatRemaining = 200,
  explicitMediaLimitJustHit = false,
  activeTool = null,
  onClearActiveTool,
  builtInPlugins = [],
  connectedPlugins = [],
  selectedPluginIds = [],
  onTogglePluginForChat,
  onOpenPlugins,
}: ComposerBarProps) {
  const master = value.trim() ? buildMasterPrompt(value, { hasImage: attachments.some((a) => a.type === "image") }) : null; const [plusOpen, setPlusOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const activeModel = resolveOmniModel(model);
  const supportsThinking = Boolean(activeModel.supportsThinking);
  const effectiveThinking = supportsThinking && Boolean(thinking);

  const visiblePill = getVisibleLimitPill({
    surface: "chat",
    activeLimitPill,
    imageLimit,
    chatRemaining,
    explicitMediaLimitJustHit,
    isStreamingText: isStreaming,
    now: nowTick,
  });
  const activePillUntil = visiblePill?.limitedUntil ?? null;

  useEffect(() => {
    if (!activePillUntil) return;
    setNowTick(Date.now());
    const id = window.setInterval(() => {
      const current = Date.now();
      setNowTick(current);
      if (current >= activePillUntil) {
        window.clearInterval(id);
        if (activeLimitPill) onLimitPillExpired?.();
        if (imageLimit && current >= imageLimit.limitedUntil) onImageLimitExpired?.();
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [activePillUntil, activeLimitPill, imageLimit, onLimitPillExpired, onImageLimitExpired]);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const plusMenuRef = useRef<HTMLDivElement>(null);
  const modelMenuRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const speechAbortedBySendRef = useRef(false); const micWantedRef = useRef(false); const micCommittedRef = useRef(""); const micSessionFinalRef = useRef("");

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 160) + "px";
  }, [value]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (plusMenuRef.current && !plusMenuRef.current.contains(e.target as Node)) {
        setPlusOpen(false);
      }
      if (modelMenuRef.current && !modelMenuRef.current.contains(e.target as Node)) {
        setModelMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  useEffect(() => {
    return () => {
      micWantedRef.current = false; recognitionRef.current?.stop();
      if (mediaRecorderRef.current?.state === "recording") {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const readFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const added: Attachment[] = [];
    const charts: DataChartSpec[] = [];
    for (const file of Array.from(files).slice(0, 4)) {
      try {
        const res = await parseUploadedFile(file);
        added.push(res.attachment);
        if (res.chart) charts.push(res.chart);
        if (res.error && onFileError) onFileError(res.error);
      } catch {
        onFileError?.(`Could not read ${file.name}.`);
      }
    }
    if (added.length > 0) {
      onAddAttachments(added, charts.length > 0 ? charts : undefined);
    }
    setPlusOpen(false);
  };

  const toggleMic = async () => {
    if (listening) {
      micWantedRef.current = false; recognitionRef.current?.stop();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
        mediaRecorderRef.current.stop();
      }
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (SpeechCtor) {
      try {
        const rec = new SpeechCtor();
        rec.lang = voiceCallLanguageOption(resolveInitialVoiceCallLanguage(typeof window !== "undefined" ? window.localStorage.getItem("omni-voice-call-language") : null, voiceLang, undefined)).recognitionLang;
        rec.continuous = true; micWantedRef.current = true; setListening(true);
        rec.interimResults = true;
        speechAbortedBySendRef.current = false;
        micCommittedRef.current = value ? value + " " : ""; micSessionFinalRef.current = ""; const baseText = micCommittedRef.current;
        rec.onresult = (ev) => {
          if (speechAbortedBySendRef.current) return;
          let transcript = ""; let finalTranscript = "";
          for (let i = 0; i < ev.results.length; i++) {
            transcript += ev.results[i][0].transcript; if (ev.results[i].isFinal) finalTranscript += ev.results[i][0].transcript;
          }
          micSessionFinalRef.current = finalTranscript; onChange((micCommittedRef.current || baseText) + transcript);
        };
        rec.onerror = (ev) => {
          const error = ev?.error || "";
          if (error === "no-speech" || error === "aborted") return;
          micWantedRef.current = false;
          setListening(false);
          if (error === "not-allowed" || error === "service-not-allowed") {
            onFileError?.("Microphone permission blocked. Allow mic access in browser settings.");
          } else if (error === "network") {
            onFileError?.("Speech recognition is unavailable right now. Check your connection or try again.");
          } else if (error === "audio-capture" || error === "not-supported") {
            onFileError?.("Speech recognition is unsupported in this browser. Try a browser with microphone dictation support.");
          } else {
            onFileError?.("Voice input stopped unexpectedly. Check microphone access and try again.");
          }
        };
        rec.onend = () => { if (micWantedRef.current && !speechAbortedBySendRef.current) { micCommittedRef.current += micSessionFinalRef.current; micSessionFinalRef.current = ""; try { rec.start(); } catch { window.setTimeout(() => { if (micWantedRef.current) { try { rec.start(); } catch { /* user can still stop */ } } }, 60); } return; } setListening(false); };
        recognitionRef.current = rec; setListening(true);
        rec.start();
        setListening(true);
        return;
      } catch {
        // fall through to MediaRecorder
      }
    }

    // Fallback: record audio and transcribe via server (Urdu / Roman Urdu / English)
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
        onFileError?.("Voice input is unavailable in this browser.");
        setListening(false);
        return;
      }
      setListening(true); const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const supportedMime = chooseRecordingMimeType(MediaRecorder.isTypeSupported?.bind(MediaRecorder));
      const mr = new MediaRecorder(stream, supportedMime ? { mimeType: supportedMime } : undefined);
      chunksRef.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, {
          type: mr.mimeType || chunksRef.current[0]?.type || "audio/webm",
        });
        try {
          if (blob.size === 0) throw new Error("No audio was recorded.");
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ""));
            reader.onerror = () => reject(new Error("Could not read the recording."));
            reader.readAsDataURL(blob);
          });
          const resp = await fetch("/api/transcribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ audioDataUrl: dataUrl, languageHint: voiceCallLanguageOption(resolveInitialVoiceCallLanguage(typeof window !== "undefined" ? window.localStorage.getItem("omni-voice-call-language") : null, voiceLang, undefined)).recognitionLang }),
          });
          const data = (await resp.json().catch(() => ({}))) as { text?: string; error?: string };
          const text = readTranscriptionText(resp.ok, data);
          onChange((value ? value + " " : "") + text);
        } catch (error) {
          onFileError?.(
            error instanceof Error
              ? error.message
              : "Could not transcribe the recording. Please try again."
          );
        } finally {
          setListening(false);
        }
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setListening(true);
    } catch (err: unknown) {
      const name = (err as { name?: string })?.name || "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        onFileError?.("Microphone permission blocked. Allow mic access in browser settings.");
      }
      setListening(false);
    }
  };

  const hasUrduInput = /[\u0600-\u06FF]/.test(value); const canSend = value.trim().length > 0 || attachments.length > 0;

  const triggerSend = () => {
    if (!canSend || isStreaming) return;
    const textToSend = value;
    const attsToSend = attachments;
    if (listening) {
      speechAbortedBySendRef.current = true;
      micWantedRef.current = false; recognitionRef.current?.stop();
      setListening(false);
    }
    onChange("");
    if (textareaRef.current) {
      textareaRef.current.value = "";
      textareaRef.current.style.height = "auto";
    }
    onSend(textToSend, attsToSend);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      triggerSend();
    }
  };

  return (
    <div className="w-full max-w-3xl mx-auto">
      {/* Hidden native inputs for direct Gallery / Camera / Files */}
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          readFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          readFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.docx,.xlsx,.xls,.csv,.txt,.json,.md,.js,.ts,.tsx,.py,.html,.css,.sql,.xml,.yaml,.yml,image/*,video/*"
        multiple
        className="hidden"
        onChange={(e) => {
          readFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {/* Rounded Ask Omni search bar: plugin chips + plus icon andar */}       <div className="relative rounded-[26px] bg-white dark:bg-[#2F2F2F] border border-zinc-200/80 dark:border-zinc-700/70 shadow-[0_2px_12px_rgba(0,0,0,0.04)] dark:shadow-none px-3 pt-2.5 pb-1.5 flex flex-col gap-1 transition-colors focus-within:border-zinc-300 dark:focus-within:border-zinc-600">       {/* Connected OAuth account plugins (strictly gated on signed-in + verified) */}
      {plusOpen && isLoggedIn && connectedPlugins.length > 0 && onTogglePluginForChat && (
        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
          style={{ position: "relative", zIndex: 10 }} onMouseDown={(e) => e.stopPropagation()} aria-label="Select connected plugins for this message"
        >
          {connectedPlugins.map((plugin) => {
            const active = selectedPluginIds.includes(plugin.id);
            return (
              <button
                key={plugin.id}
                type="button"
                aria-pressed={active}
                onClick={() => onTogglePluginForChat(plugin.id)}
                className={`min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? "border-blue-600 bg-blue-600 text-white"
                    : "border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                }`}
              >
                {active && <Check className="w-3 h-3 shrink-0" />}
                <span>{plugin.name}</span>
              </button>
            );
          })}
          {onOpenPlugins && (
            <button
              type="button"
              onClick={onOpenPlugins}
              className="min-h-[32px] inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Manage
            </button>
          )}
        </div>
      )}

      {/* Enabled built-in Omni plugins (available to both guests and signed-in users) */}
      {plusOpen && builtInPlugins.length > 0 && onTogglePluginForChat && (
        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
          style={{ position: "relative", zIndex: 10 }} onMouseDown={(e) => e.stopPropagation()} aria-label="Enabled built-in plugins for this message"
        >
          {builtInPlugins.map((plugin) => {
            const active = selectedPluginIds.includes(plugin.id);
            return (
              <button
                key={`builtin-${plugin.id}`}
                type="button"
                aria-pressed={active}
                onClick={() => onTogglePluginForChat(plugin.id)}
                className={`min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? "border-emerald-600 bg-emerald-600 text-white"
                    : "border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                }`}
              >
                {active && <Check className="w-3 h-3 shrink-0" />}
                <span>{plugin.name}</span>
              </button>
            );
          })}
          {onOpenPlugins && (
            <button
              type="button"
              onClick={onOpenPlugins}
              className="min-h-[32px] inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Manage
            </button>
          )}
        </div>
      )}

      {/* Active Omni Brain tool indicator */}
      {activeTool && (
        <div className="mb-2 px-3 py-1.5 rounded-xl bg-blue-50/90 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-800/70 flex items-center justify-between gap-2 text-xs text-blue-800 dark:text-blue-200">
          <div className="min-w-0 truncate">
            <span className="font-semibold">{activeTool.name}</span>
            <span className="opacity-75"> · {activeTool.inputHint}</span>
          </div>
          {onClearActiveTool && (
            <button
              type="button"
              onClick={onClearActiveTool}
              aria-label={`Clear tool ${activeTool.name}`}
              className="p-0.5 rounded-full hover:bg-blue-200/60 dark:hover:bg-blue-900/60 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {master && master.intent.kind !== "chat" && (<details className="mb-2 px-3 py-2 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/70 text-xs text-emerald-900 dark:text-emerald-100"><summary className="cursor-pointer font-medium">{master.easySummary}</summary><pre className="mt-2 whitespace-pre-wrap break-words text-[11px] leading-relaxed opacity-90">{"Creating image..."}</pre></details>)} {/* Attachment preview strip */}
      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-2 px-1">
          {attachments.map((att) => (
            <div
              key={att.id}
              className="relative group flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-700 dark:text-zinc-200"
            >
              {att.type === "image" ? (
                <img
                  src={att.dataUrl}
                  alt={att.name}
                  className="w-7 h-7 rounded-md object-cover"
                />
              ) : (
                <FileText className="w-4 h-4 text-zinc-500" />
              )}
              <span className="max-w-[140px] truncate">{att.name}</span>
              <button
                type="button"
                onClick={() => onRemoveAttachment(att.id)}
                aria-label={`Remove ${att.name}`}
                className="p-0.5 rounded-full hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-500 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Countdown/limit pills removed — Omni usage is unlimited */}

      {/* Rounded Ask Omni search bar (canonical task order left -> right) */}
      
        {/* Full-width text input */}
        <textarea
          ref={textareaRef}
          rows={1}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={listening ? "Listening..." : placeholder}
          aria-label="Ask Omni" dir={hasUrduInput ? "rtl" : "auto"} lang={hasUrduInput ? "ur" : undefined}
          className="w-full min-w-0 resize-none bg-transparent py-1 px-1 text-[15px] leading-snug text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none max-h-40"
        />

        {/* Canonical toolbar row: [+] -> [Think] -> [Model] -> [Mic] -> [Send / Voice call] */}
        <div className="flex items-center gap-1 min-w-0">
          {/* 1. + Attach / tools */}
          <div className="relative shrink-0" ref={plusMenuRef}>
            <button
              type="button"
              onClick={() => setPlusOpen((v) => !v)}
              aria-label="Add attachment or tool"
              title="Add attachment or tool"
              className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <Plus className="w-5 h-5" />
            </button>

            {plusOpen && (
              <div className="absolute bottom-12 left-0 z-[70] w-52 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-xl py-1.5 z-40 animate-omni-in">
                <button
                  type="button"
                  onClick={() => {
                    if (!isLoggedIn) {
                      setPlusOpen(false);
                      onRequireAuth("Sign in with Google to upload or edit photos.");
                      return;
                    }
                    galleryInputRef.current?.click();
                  }}
                  className="w-full flex items-center gap-3 px-3.5 py-2.5 text-sm text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  <ImageIcon className="w-4 h-4 text-zinc-500" />
                  <span>Gallery</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!isLoggedIn) {
                      setPlusOpen(false);
                      onRequireAuth("Sign in with Google to take or edit photos.");
                      return;
                    }
                    cameraInputRef.current?.click();
                  }}
                  className="w-full flex items-center gap-3 px-3.5 py-2.5 text-sm text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  <Camera className="w-4 h-4 text-zinc-500" />
                  <span>Camera</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!isLoggedIn) {
                      setPlusOpen(false);
                      onRequireAuth("Sign in with Google to upload files.");
                      return;
                    }
                    fileInputRef.current?.click();
                  }}
                  className="w-full flex items-center gap-3 px-3.5 py-2.5 text-sm text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  <Paperclip className="w-4 h-4 text-zinc-500" />
                  <span>Files</span>
                </button>
                <div className="my-1 border-t border-zinc-100 dark:border-zinc-800" />
                <button
                  type="button"
                  onClick={() => {
                    setPlusOpen(false);
                    if (!isLoggedIn) {
                      onRequireAuth("Sign in with Google to create or edit images.");
                      return;
                    }
                    onOpenImages?.();
                  }}
                  className="w-full flex items-center gap-3 px-3.5 py-2.5 text-sm text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  <Wand2 className="w-4 h-4 text-zinc-500" />
                  <span>Create or edit image</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlusOpen(false);
                    if (!isLoggedIn) {
                      onRequireAuth("Sign in with Google to use Smart Tools.");
                      return;
                    }
                    onOpenTools();
                  }}
                  className="w-full flex items-center gap-3 px-3.5 py-2.5 text-sm text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  <Wrench className="w-4 h-4 text-zinc-500" />
                  <span>Smart Tools</span>
                </button>
              </div>
            )}
          </div>

          {/* 2. Think reasoning MODE toggle (distinct from model selector) */}
          <button
            type="button"
            data-testid="composer-think-toggle"
            aria-pressed={effectiveThinking}
            disabled={!supportsThinking}
            onClick={() => {
              if (!supportsThinking) return;
              onToggleThinking?.(!effectiveThinking);
            }}
            title={
              supportsThinking
                ? effectiveThinking
                  ? "Think mode is on — click for standard replies"
                  : "Turn on Think mode for step-by-step reasoning"
                : `${activeModel.name} does not support Think mode. Switch to Omni 0.5 or Omni 1.2.`
            }
            aria-label={
              supportsThinking
                ? effectiveThinking
                  ? "Turn off Think reasoning mode"
                  : "Turn on Think reasoning mode"
                : `Think mode unavailable on ${activeModel.name}`
            }
            className={`h-9 px-2.5 rounded-full inline-flex items-center gap-1.5 text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors ${
              !supportsThinking
                ? "text-zinc-400 dark:text-zinc-600 cursor-not-allowed opacity-70"
                : effectiveThinking
                ? "bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/70 cursor-pointer"
                : "text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            }`}
          >
            <Lightbulb className="w-4 h-4 shrink-0" />
            <span>Think</span>
          </button>

          {/* 3. Model selector */}
          <div className="relative shrink-0" ref={modelMenuRef}>
            <button
              type="button"
              data-testid="composer-model-selector"
              onClick={() => setModelMenuOpen((v) => !v)}
              aria-expanded={modelMenuOpen}
              title={`Model: ${activeModel.name} (${activeModel.subtitle})`}
              aria-label={`Select Omni model (current: ${activeModel.name})`}
              className={`h-9 px-2.5 rounded-full inline-flex items-center gap-1 text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                model === "omni-1.2"
                  ? "text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60"
                  : "text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              }`}
            >
              <span>{activeModel.name}</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-70 shrink-0" />
            </button>

            {modelMenuOpen && (
              <div className="absolute bottom-12 left-0 w-60 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-xl py-1.5 z-40 animate-omni-in">
                {OMNI_MODELS.map((opt) => {
                  const active = opt.id === model;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        onChangeModel(opt.id);
                        setModelMenuOpen(false);
                      }}
                      className="w-full flex items-center justify-between px-3.5 py-2.5 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                    >
                      <div>
                        <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                          {opt.name}
                        </div>
                        <div className="text-xs text-zinc-500 dark:text-zinc-400">
                          {opt.subtitle}
                        </div>
                      </div>
                      {active && (
                        <Check className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex-1 min-w-1" />

          {/* 4. Voice input */}
          <button
            type="button"
            onClick={toggleMic}
            title={listening ? "Stop voice input" : "Voice input"}
            aria-label={listening ? "Stop voice input" : "Voice input"}
            className={`w-9 h-9 rounded-full shrink-0 flex items-center justify-center transition-colors cursor-pointer ${
              listening
                ? "bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400"
                : "text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            }`}
          >
            {listening ? <MicOff className="w-[18px] h-[18px]" /> : <Mic className="w-[18px] h-[18px]" />}
          </button>

          {/* 5. Send / Stop / Voice call */}
          {isStreaming ? (
            <button
              type="button"
              onClick={onStop}
              title="Stop generating"
              aria-label="Stop generating"
              className="w-9 h-9 rounded-full shrink-0 bg-blue-600 text-white hover:bg-blue-700 flex items-center justify-center transition-colors cursor-pointer"
            >
              <StopCircle className="w-[18px] h-[18px]" />
            </button>
          ) : canSend ? (
            <button
              type="button"
              onClick={triggerSend}
              title="Send message"
              aria-label="Send message"
              className="w-9 h-9 rounded-full shrink-0 bg-blue-600 text-white hover:bg-blue-700 flex items-center justify-center transition-colors cursor-pointer"
            >
              <ArrowUp className="w-[18px] h-[18px]" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenVoiceCall}
              title="Start voice call"
              aria-label="Start voice call"
              className="w-9 h-9 rounded-full shrink-0 bg-blue-600 text-white hover:bg-blue-700 flex items-center justify-center transition-colors cursor-pointer"
            >
              <AudioLines className="w-[18px] h-[18px]" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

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
} from "lucide-react";
import type { Attachment, OmniModelId, VoiceLang } from "../types";
import { OMNI_MODELS } from "../types";

interface ComposerBarProps {
  value: string;
  onChange: (v: string) => void;
  onSend: (text?: string, attachments?: Attachment[]) => void;
  isStreaming: boolean;
  onStop?: () => void;
  model: OmniModelId;
  onChangeModel: (m: OmniModelId) => void;
  voiceLang: VoiceLang;
  onOpenVoiceCall: () => void;
  onOpenImages: () => void;
  onOpenTools: () => void;
  attachments: Attachment[];
  onAddAttachments: (atts: Attachment[]) => void;
  onRemoveAttachment: (id: string) => void;
  placeholder?: string;
  isLoggedIn: boolean;
  onRequireAuth: (reason: string) => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: (() => void) | null;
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
  voiceLang,
  onOpenVoiceCall,
  onOpenImages,
  onOpenTools,
  attachments,
  onAddAttachments,
  onRemoveAttachment,
  placeholder = "Ask Omni",
  isLoggedIn,
  onRequireAuth,
}: ComposerBarProps) {
  const [plusOpen, setPlusOpen] = useState(false);
  const [thinkOpen, setThinkOpen] = useState(false);
  const [listening, setListening] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const plusMenuRef = useRef<HTMLDivElement>(null);
  const thinkMenuRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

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
      if (thinkMenuRef.current && !thinkMenuRef.current.contains(e.target as Node)) {
        setThinkOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (mediaRecorderRef.current?.state === "recording") {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const readFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const added: Attachment[] = [];
    for (const file of Array.from(files).slice(0, 4)) {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      added.push({
        id: crypto.randomUUID(),
        type: file.type.startsWith("image/") ? "image" : "file",
        name: file.name,
        mimeType: file.type || "application/octet-stream",
        dataUrl,
        size: file.size,
      });
    }
    onAddAttachments(added);
    setPlusOpen(false);
  };

  const toggleMic = async () => {
    if (listening) {
      recognitionRef.current?.stop();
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
        rec.lang = voiceLang === "auto" ? "en-PK" : voiceLang;
        rec.continuous = false;
        rec.interimResults = true;
        const baseText = value ? value + " " : "";
        rec.onresult = (ev) => {
          let transcript = "";
          for (let i = 0; i < ev.results.length; i++) {
            transcript += ev.results[i][0].transcript;
          }
          onChange(baseText + transcript);
        };
        rec.onerror = () => setListening(false);
        rec.onend = () => setListening(false);
        recognitionRef.current = rec;
        rec.start();
        setListening(true);
        return;
      } catch {
        // fall through to MediaRecorder
      }
    }

    // Fallback: record audio and transcribe via server (Urdu / Roman Urdu / English)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        const dataUrl = await new Promise<string>((resolve) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result));
          r.readAsDataURL(blob);
        });
        try {
          const resp = await fetch("/api/transcribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ audioDataUrl: dataUrl, languageHint: voiceLang }),
          });
          const data = await resp.json();
          if (data?.text) {
            onChange((value ? value + " " : "") + data.text);
          }
        } catch {
          // silent fail
        }
        setListening(false);
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  const canSend = value.trim().length > 0 || attachments.length > 0;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (canSend && !isStreaming) {
        onSend();
      }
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
        accept=".pdf,.txt,.csv,.json,.md,.js,.ts,.tsx,.py,.html,.css,image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          readFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {/* Attachment preview strip */}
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

      {/* Rounded Ask Omni search bar */}
      <div className="relative rounded-[26px] bg-white dark:bg-[#2F2F2F] border border-zinc-200/80 dark:border-zinc-700/70 shadow-[0_2px_12px_rgba(0,0,0,0.04)] dark:shadow-none px-3 py-1.5 flex items-end gap-1.5 transition-colors focus-within:border-zinc-300 dark:focus-within:border-zinc-600">
        {/* + icon only */}
        <div className="relative shrink-0" ref={plusMenuRef}>
          <button
            type="button"
            onClick={() => setPlusOpen((v) => !v)}
            aria-label="Add attachment or tool"
            className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <Plus className="w-5 h-5" />
          </button>

          {plusOpen && (
            <div className="absolute bottom-12 left-0 w-52 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-xl py-1.5 z-40 animate-omni-in">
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
                  onOpenImages();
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

        {/* Text input */}
        <textarea
          ref={textareaRef}
          rows={1}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={listening ? "Listening..." : placeholder}
          aria-label="Ask Omni"
          className="flex-1 min-w-0 resize-none bg-transparent py-1.5 px-1 text-[15px] leading-snug text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none max-h-40"
        />

        {/* Think label (model picker) */}
        <div className="relative shrink-0" ref={thinkMenuRef}>
          <button
            type="button"
            onClick={() => setThinkOpen((v) => !v)}
            className={`h-9 px-2.5 rounded-full text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              model === "omni-1.2"
                ? "text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60"
                : "text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            }`}
            aria-label="Select thinking model"
          >
            Think
          </button>

          {thinkOpen && (
            <div className="absolute bottom-12 right-0 w-56 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-xl py-1.5 z-40 animate-omni-in">
              {OMNI_MODELS.map((opt) => {
                const active = opt.id === model;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onChangeModel(opt.id);
                      setThinkOpen(false);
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

        {/* Mic icon only */}
        <button
          type="button"
          onClick={toggleMic}
          aria-label={listening ? "Stop voice input" : "Voice input"}
          className={`w-9 h-9 rounded-full shrink-0 flex items-center justify-center transition-colors cursor-pointer ${
            listening
              ? "bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400"
              : "text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          }`}
        >
          {listening ? <MicOff className="w-[18px] h-[18px]" /> : <Mic className="w-[18px] h-[18px]" />}
        </button>

        {/* Blue Voice button (or Stop when streaming, Send when typing) */}
        {isStreaming ? (
          <button
            type="button"
            onClick={onStop}
            aria-label="Stop generating"
            className="w-9 h-9 rounded-full shrink-0 bg-blue-600 text-white hover:bg-blue-700 flex items-center justify-center transition-colors cursor-pointer"
          >
            <StopCircle className="w-[18px] h-[18px]" />
          </button>
        ) : canSend ? (
          <button
            type="button"
            onClick={() => onSend()}
            aria-label="Send message"
            className="w-9 h-9 rounded-full shrink-0 bg-blue-600 text-white hover:bg-blue-700 flex items-center justify-center transition-colors cursor-pointer"
          >
            <ArrowUp className="w-[18px] h-[18px]" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenVoiceCall}
            aria-label="Start voice call"
            className="w-9 h-9 rounded-full shrink-0 bg-blue-600 text-white hover:bg-blue-700 flex items-center justify-center transition-colors cursor-pointer"
          >
            <AudioLines className="w-[18px] h-[18px]" />
          </button>
        )}
      </div>
    </div>
  );
}

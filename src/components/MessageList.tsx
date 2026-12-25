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
} from "lucide-react";
import type { ChatMessage } from "../types";
import { CodeBlock } from "./CodeBlock";
import { McqQuizCard } from "./McqQuizCard";
import { OmniLogo } from "./OmniLogo";

interface MessageListProps {
  messages: ChatMessage[];
  onSaveImageToLibrary: (msg: ChatMessage) => void;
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

function SpeakButton({ text }: { text: string }) {
  const [speaking, setSpeaking] = useState(false);
  const handle = () => {
    if (!("speechSynthesis" in window)) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const clean = text.replace(/```[\s\S]*?```/g, " code block ").replace(/[*_#`>]/g, " ");
    const u = new SpeechSynthesisUtterance(clean.slice(0, 1200));
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(u);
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
  readOnly = false,
}: MessageListProps) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, messages[messages.length - 1]?.content, messages[messages.length - 1]?.statusText]);

  return (
    <div className="w-full max-w-3xl mx-auto px-4 pt-6 pb-8 space-y-6">
      {messages.map((msg) => {
        const isUser = msg.role === "user";
        if (isUser) {
          return (
            <div key={msg.id} className="flex flex-col items-end gap-2 animate-omni-in">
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
              {msg.content && (
                <div className="max-w-[82%] rounded-[22px] bg-zinc-100 dark:bg-zinc-800 px-4 py-2.5 text-[15px] leading-relaxed text-zinc-900 dark:text-zinc-100 whitespace-pre-wrap break-words">
                  {msg.content}
                </div>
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
                    {msg.content}
                  </ReactMarkdown>
                </div>
              )}

              {/* Generated / Edited image (Download + explicit Save to Library; NO auto-save) */}
              {msg.image && (
                <div className="mt-2.5 max-w-md">
                  <div className="rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900">
                    <img
                      src={msg.image.dataUrl}
                      alt={msg.image.prompt}
                      referrerPolicy="no-referrer"
                      className="w-full h-auto object-cover"
                    />
                  </div>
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

              {/* Quiet English next-step line + Copy/Speak actions (NO source chips!) */}
              {!msg.statusText && (msg.content || msg.image || msg.mcq) && (
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                  {msg.showNextStepLine &&
                  !msg.content.includes("More detail, or choose a next step:") ? (
                    <span className="text-xs text-zinc-400 dark:text-zinc-500">
                      More detail, or choose a next step:
                    </span>
                  ) : (
                    <span />
                  )}
                  {msg.content && (
                    <div className="flex items-center gap-0.5 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                      <CopyButton text={msg.content} />
                      <SpeakButton text={msg.content} />
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })}
      <div ref={bottomRef} />
    </div>
  );
}

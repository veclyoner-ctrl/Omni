import React, { useEffect, useRef, useState } from "react";
import { Mic, MicOff, Video, VideoOff, PhoneOff, RotateCcw } from "lucide-react";
import type { OmniModelId, VoiceLang } from "../types";
import { OmniLogo } from "./OmniLogo";

interface VoiceCallModalProps {
  open: boolean;
  onClose: () => void;
  model: OmniModelId;
  voiceLang: VoiceLang;
  userName?: string;
  userEmail?: string;
}

interface SpeechRecLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function VoiceCallModal({
  open,
  onClose,
  model,
  voiceLang,
  userName,
  userEmail,
}: VoiceCallModalProps) {
  const [muted, setMuted] = useState(false);
  const [videoOn, setVideoOn] = useState(false);
  const [status, setStatus] = useState<"Ready" | "Listening" | "Thinking" | "Speaking">("Ready");
  const [transcript, setTranscript] = useState("");
  const [reply, setReply] = useState("");
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recRef = useRef<SpeechRecLike | null>(null);
  const activeRef = useRef(false);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  };

  const stopAll = () => {
    activeRef.current = false;
    recRef.current?.stop();
    window.speechSynthesis?.cancel();
    stopCamera();
  };

  useEffect(() => {
    if (!open) {
      stopAll();
      return;
    }
    activeRef.current = true;
    setTranscript("");
    setReply("");
    setStatus("Listening");
    startListening();
    return () => stopAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (videoOn) {
      navigator.mediaDevices
        ?.getUserMedia({ video: { facingMode }, audio: false })
        .then((stream) => {
          stopCamera();
          streamRef.current = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
          }
        })
        .catch(() => setVideoOn(false));
    } else {
      stopCamera();
    }
  }, [videoOn, facingMode, open]);

  const speakText = (text: string) => {
    if (!activeRef.current) return;
    const clean = text.replace(/[*_`#>-]/g, " ").slice(0, 600);
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(clean);
      utter.lang = voiceLang === "ur-PK" ? "ur-PK" : "en-US";
      utter.onend = () => {
        if (activeRef.current && !muted) {
          setStatus("Listening");
          startListening();
        }
      };
      utter.onerror = () => {
        if (activeRef.current) setStatus("Ready");
      };
      setStatus("Speaking");
      window.speechSynthesis.speak(utter);
    } else {
      setStatus("Ready");
    }
  };

  const sendVoiceTurn = async (text: string) => {
    if (!text.trim() || !activeRef.current) return;
    setStatus("Thinking");
    try {
      const resp = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(userEmail ? { "x-omni-user": userEmail } : {}),
        },
        body: JSON.stringify({
          prompt: text.trim(),
          model,
          userName,
          history: [],
        }),
      });
      const reader = resp.body?.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let full = "";
      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.trim()) continue;
            try {
              const ev = JSON.parse(line);
              if (ev.type === "delta" && ev.text) {
                full += ev.text;
                setReply(full);
              }
            } catch {
              // ignore chunk parse errors
            }
          }
        }
      }
      if (full) {
        speakText(full);
      } else {
        setStatus("Ready");
      }
    } catch {
      setReply("Connection paused. Tap the microphone to speak again.");
      setStatus("Ready");
    }
  };

  const startListening = () => {
    if (!activeRef.current || muted) return;
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecLike;
      webkitSpeechRecognition?: new () => SpeechRecLike;
    };
    const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechCtor) {
      setStatus("Ready");
      return;
    }
    try {
      recRef.current?.stop();
      const rec = new SpeechCtor();
      rec.lang = voiceLang === "auto" ? "en-PK" : voiceLang;
      rec.continuous = false;
      rec.interimResults = true;
      let latest = "";
      rec.onresult = (ev) => {
        let t = "";
        for (let i = 0; i < ev.results.length; i++) {
          t += ev.results[i][0].transcript;
        }
        latest = t;
        setTranscript(t);
      };
      rec.onend = () => {
        if (latest.trim() && activeRef.current) {
          sendVoiceTurn(latest);
        } else if (activeRef.current) {
          setStatus("Ready");
        }
      };
      rec.onerror = () => {
        if (activeRef.current) setStatus("Ready");
      };
      recRef.current = rec;
      rec.start();
      setStatus("Listening");
    } catch {
      setStatus("Ready");
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 p-6 animate-omni-in"
      role="dialog"
      aria-modal="true"
      aria-label="Omni voice call"
    >
      <div className="w-full max-w-md flex items-center justify-between">
        <div className="flex items-center gap-2">
          <OmniLogo className="w-6 h-6" />
          <span className="font-semibold">Omni</span>
        </div>
        <span className="text-sm text-zinc-500 dark:text-zinc-400">{status}</span>
      </div>

      <div className="flex flex-col items-center text-center max-w-md w-full my-auto py-8">
        {videoOn ? (
          <div className="relative w-64 h-64 sm:w-72 sm:h-72 rounded-3xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-900 mb-6">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />
            <button
              type="button"
              onClick={() => setFacingMode((m) => (m === "user" ? "environment" : "user"))}
              aria-label="Flip camera"
              className="absolute bottom-3 right-3 p-2 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="w-36 h-36 rounded-full bg-blue-600/10 dark:bg-blue-500/15 flex items-center justify-center mb-8">
            <div className="flex items-center gap-1.5 h-12">
              {[0, 1, 2, 3, 4].map((i) => (
                <span
                  key={i}
                  className={`w-2 rounded-full bg-blue-600 dark:bg-blue-400 ${
                    status === "Listening" || status === "Speaking"
                      ? "h-11 voice-bar"
                      : "h-4"
                  }`}
                  style={{ animationDelay: `${i * 0.14}s` }}
                />
              ))}
            </div>
          </div>
        )}

        <p className="text-base font-medium text-zinc-900 dark:text-zinc-100 min-h-[1.5rem]">
          {transcript || (status === "Listening" ? "Speak in Urdu, Roman Urdu, or English..." : "Tap mic to speak")}
        </p>
        {reply && (
          <p className="mt-4 text-sm text-zinc-600 dark:text-zinc-400 line-clamp-4 leading-relaxed">
            {reply}
          </p>
        )}
      </div>

      <div className="flex items-center gap-4 pb-safe">
        <button
          type="button"
          onClick={() => {
            const next = !muted;
            setMuted(next);
            if (next) {
              recRef.current?.stop();
              setStatus("Ready");
            } else {
              startListening();
            }
          }}
          aria-label={muted ? "Unmute microphone" : "Mute microphone"}
          className={`w-14 h-14 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
            muted
              ? "bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200"
              : "bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-200 dark:hover:bg-zinc-700"
          }`}
        >
          {muted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
        </button>

        <button
          type="button"
          onClick={() => setVideoOn((v) => !v)}
          aria-label={videoOn ? "Turn off camera" : "Turn on camera"}
          className={`w-14 h-14 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
            videoOn
              ? "bg-blue-600 text-white"
              : "bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-200 dark:hover:bg-zinc-700"
          }`}
        >
          {videoOn ? <Video className="w-6 h-6" /> : <VideoOff className="w-6 h-6" />}
        </button>

        <button
          type="button"
          onClick={() => {
            stopAll();
            onClose();
          }}
          aria-label="End call"
          className="w-14 h-14 rounded-full bg-red-600 text-white hover:bg-red-700 flex items-center justify-center transition-colors cursor-pointer"
        >
          <PhoneOff className="w-6 h-6" />
        </button>
      </div>
    </div>
  );
}

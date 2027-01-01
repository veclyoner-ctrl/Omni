import React, { useEffect, useRef, useState } from "react";
import { Mic, MicOff, Video, VideoOff, PhoneOff, RotateCcw } from "lucide-react";
import type {
  OmniModelId,
  ResponseLength,
  VoiceLang,
  VoiceType,
} from "../types";
import { OmniLogo } from "./OmniLogo";
import {
  speakOmniText,
  stopOmniSpeech,
  stripMarkdownAndEmoji,
} from "../utils/tts";
import { detectVoiceCallLanguage, resolveInitialVoiceCallLanguage, voiceCallLanguageOption, type VoiceCallLanguage } from "../utils/voiceLanguage";
import {
  getLocalizedChatFallback,
  streamChatWithRetry,
} from "../utils/chatStream";
import { chooseRecordingMimeType, readTranscriptionText } from "../utils/voiceInput"; import { instantVoiceGreetingReply } from "../utils/voiceGreeting";

interface VoiceCallModalProps {
  open: boolean;
  onClose: () => void;
  model: OmniModelId;
  voiceLang: VoiceLang;
  voiceType?: VoiceType;
  voiceRate?: number;
  voiceRateCustomized?: boolean;
  languagePreference?: string;
  childMode?: boolean;
  responseLength?: ResponseLength;
  userName?: string;
  userEmail?: string;
  idToken?: string | null;
}

interface SpeechRecLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev?: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function VoiceCallModal({
  open,
  onClose,
  model,
  voiceLang,
  voiceType = "default",
  voiceRate = 0.9,
  voiceRateCustomized = false,
  languagePreference = "auto",
  childMode = false,
  responseLength = "balanced",
  userName,
  idToken,
}: VoiceCallModalProps) {
  const [muted, setMuted] = useState(false);
  const [callLanguage, setCallLanguage] = useState<VoiceCallLanguage>(() => resolveInitialVoiceCallLanguage(typeof window !== "undefined" ? window.localStorage.getItem("omni-voice-call-language") : null, voiceLang, languagePreference));
  const callLanguageRef = useRef(callLanguage);
  const [videoOn, setVideoOn] = useState(false);
  const [status, setStatus] = useState<"Ready" | "Listening" | "Thinking" | "Speaking">("Ready");
  const [transcript, setTranscript] = useState("");
  const [reply, setReply] = useState("");
  const [micHint, setMicHint] = useState("");
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recRef = useRef<SpeechRecLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaChunksRef = useRef<Blob[]>([]);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const activeRef = useRef(false); const userStopRef = useRef(false); const mutedRef = useRef(false); const committedRef = useRef(""); const sessionFinalRef = useRef("");
  const abortRef = useRef<AbortController | null>(null);
  const historyRef = useRef<Array<{ role: "user" | "assistant"; content: string }>>([]);
  const silenceTimerRef = useRef<number | null>(null);
  const earlySpokenRef = useRef("");
  const pendingRestRef = useRef<string | null>(null);
  const speechBusyRef = useRef(false);
  const turnRef = useRef(0);
  const switchCallLanguage = (next: VoiceCallLanguage) => { callLanguageRef.current = next; setCallLanguage(next); try { window.localStorage.setItem("omni-voice-call-language", next); } catch {} try { recRef.current?.stop(); } catch {} setMicHint(`Listening in ${voiceCallLanguageOption(next).languageName} — Omni will reply in the same language.`); };

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  };

  const stopRecorder = () => {
    try {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
        mediaRecorderRef.current.stop();
      }
    } catch {
      // ignore
    }
    mediaRecorderRef.current = null;
    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    mediaStreamRef.current = null;
  };

  const stopInputCapture = () => {
    if (silenceTimerRef.current) { window.clearTimeout(silenceTimerRef.current); silenceTimerRef.current = null; }
    try {
      recRef.current?.stop();
    } catch {
      // ignore
    }
    recRef.current = null;
    stopRecorder();
  };

  const stopAll = () => { userStopRef.current = true; turnRef.current++; pendingRestRef.current = null; speechBusyRef.current = false;
    activeRef.current = false;
    abortRef.current?.abort();
    abortRef.current = null;
    stopInputCapture();
    stopOmniSpeech();
    stopCamera();
  };

  useEffect(() => {
    if (!open) {
      stopAll();
      return;
    }
    activeRef.current = true;
    historyRef.current = [];
    mutedRef.current = false; setMuted(false);
    setTranscript("");
    setReply("");
    setMicHint("");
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

  const finishListening = () => { if (activeRef.current && !mutedRef.current) { setStatus("Listening"); startListening(); } else if (activeRef.current) setStatus("Ready"); };
  const speakText = (text: string, onDone: () => void = finishListening, instant = true) => {
    if (!activeRef.current) return;
    setStatus("Speaking");
    speakOmniText(text, {
      voiceLang: voiceCallLanguageOption(callLanguageRef.current).recognitionLang,
      voiceType,
      voiceRate,
      voiceRateCustomized, instant,
      onEnd: onDone,
      onError: onDone,
      onCancel: () => { speechBusyRef.current = false; pendingRestRef.current = null; },
    });
  };

  const sendVoiceTurn = async (text: string) => {
    const cleanText = text.trim(); const detectedLang = detectVoiceCallLanguage(cleanText); if (detectedLang) { callLanguageRef.current = detectedLang; setCallLanguage(detectedLang); }
    if (!cleanText || !activeRef.current) return;
    const turn = ++turnRef.current; const instantReply = instantVoiceGreetingReply(cleanText); if (instantReply) { abortRef.current?.abort(); setMicHint(""); setReply(instantReply); historyRef.current = [...historyRef.current.slice(-8), { role: "user", content: cleanText }, { role: "assistant", content: instantReply }]; speakText(instantReply, finishListening, true); return; }
    earlySpokenRef.current = "";
    pendingRestRef.current = null;
    speechBusyRef.current = false;
    setMicHint("");
    setReply("");
    setStatus("Thinking");

    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      const result = await streamChatWithRetry({
        url: "/api/chat",
        headers: {
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        signal: ctrl.signal,
        maxAttempts: 3,
        attemptTimeoutMs: 45_000,
        body: {
          prompt: cleanText,
          model,
          userName,
          languagePreference: voiceCallLanguageOption(callLanguageRef.current).preferenceLabel,
          childMode,
          responseLength: "concise", isVoiceNote: true,
          history: historyRef.current.slice(-4),
        },
        callbacks: {
          onDelta: (_delta, fullText) => {
            if (!activeRef.current || turn !== turnRef.current) return;
            setReply(fullText);
            if (earlySpokenRef.current) return;
            const m = fullText.match(/^\s*[\s\S]{8,}?[.!?۔؟,،](?=\s|$)/);
            if (!m) return;
            const first = m[0].trim();
            if (first.length < 10) return;
            earlySpokenRef.current = first;
            speechBusyRef.current = true;
            speakText(first, () => {
              speechBusyRef.current = false;
              if (turn !== turnRef.current || !activeRef.current) return;
              const rest = pendingRestRef.current;
              pendingRestRef.current = null;
              if (rest === null) return;
              if (rest.trim()) speakText(rest); else finishListening();
            });
          },
        },
      });

      if (!activeRef.current || result.aborted) return;

      const finalReply =
        result.text.trim() ||
        getLocalizedChatFallback(cleanText, languagePreference);

      setReply(finalReply);
      historyRef.current = [
        ...historyRef.current.slice(-8),
        { role: "user", content: cleanText },
        { role: "assistant", content: finalReply },
      ];
      if (turn !== turnRef.current) return;
      const early = earlySpokenRef.current;
      if (!early) speakText(finalReply);
      else {
        const rest = finalReply.startsWith(early) ? finalReply.slice(early.length).trim() : "";
        if (speechBusyRef.current) pendingRestRef.current = rest;
        else if (rest) speakText(rest);
        else finishListening();
      }
    } catch {
      if (!activeRef.current) return;
      if (turn !== turnRef.current) return;
      const fallback = getLocalizedChatFallback(cleanText, languagePreference);
      setReply(fallback);
      if (!earlySpokenRef.current) speakText(fallback);
      else if (speechBusyRef.current) pendingRestRef.current = "";
      else finishListening();
    } finally {
      if (abortRef.current === ctrl) {
        abortRef.current = null;
      }
    }
  };

  const startMediaRecorderFallback = async () => {
    if (!activeRef.current || mutedRef.current) return; userStopRef.current = false; setStatus("Listening");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setMicHint("Voice recording is unavailable in this browser.");
      setStatus("Ready");
      return;
    }
    try {
      stopRecorder();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!activeRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      mediaStreamRef.current = stream;
      const supportedMime = chooseRecordingMimeType(MediaRecorder.isTypeSupported?.bind(MediaRecorder));
      const mr = new MediaRecorder(stream, supportedMime ? { mimeType: supportedMime } : undefined);
      mediaChunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) mediaChunksRef.current.push(ev.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        if (!activeRef.current) return;
        const blob = new Blob(mediaChunksRef.current, {
          type: mr.mimeType || mediaChunksRef.current[0]?.type || "audio/webm",
        });
        if (blob.size < 300) { window.setTimeout(() => { if (activeRef.current && !mutedRef.current) startListening(); }, 400);
          setStatus("Ready");
          return;
        }
        setStatus("Thinking");
        try {
          const dataUrl = await new Promise<string>((resolve) => {
            const r = new FileReader();
            r.onload = () => resolve(String(r.result || ""));
            r.readAsDataURL(blob);
          });
          const resp = await fetch("/api/transcribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              audioDataUrl: dataUrl,
              languageHint: voiceCallLanguageOption(callLanguageRef.current).recognitionLang,
            }),
          });
          const data = (await resp.json().catch(() => ({}))) as { text?: string; error?: string };
          const text = readTranscriptionText(resp.ok, data);
          if (activeRef.current) {
            setTranscript(text);
            void sendVoiceTurn(text);
            return;
          }
        } catch {
          // fall through cleanly
        }
        if (activeRef.current) {
          setMicHint(""); window.setTimeout(() => { if (activeRef.current && !mutedRef.current) startListening(); }, 600);
          setStatus("Ready");
        }
      };
      mediaRecorderRef.current = mr;
      mr.start(); void (async () => { try { const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext; if (!AC) return; const ctx = new AC(); const an = ctx.createAnalyser(); an.fftSize = 512; ctx.createMediaStreamSource(stream).connect(an); const buf = new Uint8Array(an.frequencyBinCount); let heard = false; let quietSince = Date.now(); const startedAt = Date.now(); while (activeRef.current && mediaRecorderRef.current === mr && mr.state === "recording") { an.getByteTimeDomainData(buf); let sum = 0; for (const v of buf) { const d = (v - 128) / 128; sum += d * d; } const rms = Math.sqrt(sum / buf.length); if (rms > 0.035) { heard = true; quietSince = Date.now(); } else if (heard && Date.now() - quietSince > 750) { try { mr.stop(); } catch { /* already stopped */ } break; } else if (!heard && Date.now() - startedAt > 15000) { try { mr.stop(); } catch { /* already stopped */ } break; } await new Promise((r) => setTimeout(r, 120)); } void ctx.close().catch(() => {}); } catch { /* VAD is best-effort; orb tap still works */ } })();
      setStatus("Listening");
      setMicHint("Recording — just speak, I will answer when you pause.");
    } catch (err: unknown) {
      const name = (err as { name?: string })?.name || "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setMicHint("Mic band hai. Browser settings mein microphone allow karein. / Microphone permission is blocked. Allow mic access in browser settings.");
      } else {
        setMicHint("Could not access microphone. Check device permissions and try again.");
      }
      setStatus("Ready");
    }
  };

  const startListening = () => {
    if (!activeRef.current || mutedRef.current) return; userStopRef.current = false; setStatus("Listening");
    setMicHint("");
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecLike;
      webkitSpeechRecognition?: new () => SpeechRecLike;
    };
    const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechCtor) {
      void startMediaRecorderFallback();
      return;
    }
    try {
      stopInputCapture();
      const rec = new SpeechCtor();
      rec.lang = voiceCallLanguageOption(callLanguageRef.current).recognitionLang;
      rec.continuous = true;
      rec.interimResults = true;
      let latest = ""; committedRef.current = ""; sessionFinalRef.current = "";
      let handledErrorFallback = false;

      rec.onresult = (ev) => {
        let t = "";
        for (let i = 0; i < ev.results.length; i++) {
          t += ev.results[i][0].transcript;
        }
        sessionFinalRef.current = t; latest = committedRef.current + t;
        setTranscript(latest);
        if (silenceTimerRef.current) window.clearTimeout(silenceTimerRef.current);
        if (latest.trim()) silenceTimerRef.current = window.setTimeout(() => { userStopRef.current = true; try { rec.stop(); } catch { /* ignore */ } }, instantVoiceGreetingReply(latest) ? 250 : 650);
      };
      rec.onend = () => { if (!handledErrorFallback && !userStopRef.current && activeRef.current && !mutedRef.current && !latest.trim()) { committedRef.current += sessionFinalRef.current; sessionFinalRef.current = ""; rec.lang = voiceCallLanguageOption(callLanguageRef.current).recognitionLang; setStatus("Listening"); try { rec.start(); } catch { window.setTimeout(() => { if (!handledErrorFallback && !userStopRef.current && activeRef.current && !mutedRef.current) { try { rec.start(); } catch { /* user can tap the orb */ } } }, 60); } return; }
        if (handledErrorFallback) return;
        if (latest.trim() && activeRef.current) {
          void sendVoiceTurn(latest);
        } else if (activeRef.current) {
          setStatus("Ready");
        }
      };
      rec.onerror = (ev) => { if (ev?.error === "no-speech" || ev?.error === "aborted") return;
        const errCode = ev?.error || "";
        if (errCode === "aborted") return;
        if (errCode === "not-allowed" || errCode === "service-not-allowed") {
          userStopRef.current = true;
          setMicHint("Mic band hai. Browser settings mein microphone allow karein. / Microphone permission is blocked. Allow mic access in browser settings.");
          if (activeRef.current) setStatus("Ready");
          return;
        }
        if (errCode === "network" || errCode === "audio-capture") {
          handledErrorFallback = true;
          void startMediaRecorderFallback();
          return;
        }
        userStopRef.current = true;
        if (activeRef.current) {
          setMicHint(""); window.setTimeout(() => { if (activeRef.current && !mutedRef.current) void startMediaRecorderFallback(); }, 500);
          setStatus("Ready");
        }
      };
      recRef.current = rec;
      rec.start();
      setStatus("Listening");
    } catch {
      void startMediaRecorderFallback();
    }
  };

  const handleOrbTap = () => {
    if (status === "Speaking") {
      // Natural barge-in: stop speaking immediately and listen
      turnRef.current++; pendingRestRef.current = null; speechBusyRef.current = false; abortRef.current?.abort();
      stopOmniSpeech();
      if (!muted) {
        startListening();
      } else {
        setStatus("Ready");
      }
      return;
    }
    if (status === "Listening") { userStopRef.current = true;
      if (mediaRecorderRef.current?.state === "recording") {
        mediaRecorderRef.current.stop();
      } else {
        recRef.current?.stop();
      }
      return;
    }
    if (status === "Ready") {
      mutedRef.current = false; setMuted(false);
      startListening();
    }
  };

  if (!open) return null;

  const cleanReply = reply ? stripMarkdownAndEmoji(reply) : "";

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
        <span className="text-sm text-zinc-500 dark:text-zinc-400">{micHint ? "Mic check needed" : status}</span>
      </div>

      <div className="flex flex-col items-center text-center max-w-md w-full my-auto py-4">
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
          <button
            type="button"
            onClick={handleOrbTap}
            aria-label={
              status === "Speaking"
                ? "Interrupt Omni and speak"
                : status === "Listening"
                ? "Finish speaking"
                : "Tap to speak"
            }
            className="relative w-44 h-44 flex items-center justify-center mb-4 rounded-full focus:outline-none cursor-pointer group"
          >
            {/* Outer calm aura ring */}
            <span
              className={`absolute inset-0 rounded-full transition-all duration-500 ${
                status === "Speaking"
                  ? "bg-blue-500/20 dark:bg-blue-400/20 scale-110 animate-pulse"
                  : status === "Listening"
                  ? "bg-sky-500/15 dark:bg-sky-400/15 scale-105 animate-pulse"
                  : status === "Thinking"
                  ? "bg-zinc-400/15 dark:bg-zinc-600/20 scale-100 animate-spin"
                  : "bg-blue-500/10 dark:bg-blue-400/10 scale-95 group-hover:scale-100"
              }`}
            />
            {/* Core glowing orb */}
            <span
              className={`relative w-32 h-32 rounded-full flex items-center justify-center shadow-lg transition-transform duration-300 ${
                status === "Speaking"
                  ? "bg-gradient-to-br from-blue-500 via-sky-500 to-indigo-600 scale-105"
                  : status === "Listening"
                  ? "bg-gradient-to-br from-sky-400 via-blue-500 to-blue-600 scale-100"
                  : status === "Thinking"
                  ? "bg-gradient-to-br from-zinc-700 via-zinc-800 to-zinc-900 dark:from-zinc-200 dark:to-zinc-400"
                  : "bg-gradient-to-br from-blue-600 to-indigo-600"
              }`}
            >
              <div className="flex items-center gap-1.5 h-10">
                {[0, 1, 2, 3, 4].map((i) => (
                  <span
                    key={i}
                    className={`w-1.5 rounded-full bg-white/90 transition-all ${
                      status === "Speaking" || status === "Listening"
                        ? "h-8 voice-bar"
                        : status === "Thinking"
                        ? "h-2.5 animate-pulse"
                        : "h-3"
                    }`}
                    style={{ animationDelay: `${i * 0.14}s` }}
                  />
                ))}
              </div>
            </span>
          </button>
        )}

        <p className="text-base font-medium text-zinc-900 dark:text-zinc-100 min-h-[1.5rem]">
          {transcript || micHint ||
            (status === "Speaking"
              ? "Tap orb to interrupt and speak"
              : status === "Listening"
              ? "Listening..."
              : status === "Thinking"
              ? "Thinking..."
              : "Tap mic or orb to speak")}
        </p>
        {false && (
          <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
            {micHint}
          </p>
        )}
        {cleanReply && (
          <p className="mt-4 text-sm text-zinc-600 dark:text-zinc-400 line-clamp-5 leading-relaxed">
            {cleanReply}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2 pb-safe">
        <button
          type="button"
          onClick={() => {
            const next = !muted;
            mutedRef.current = next; setMuted(next); if (next) userStopRef.current = true;
            if (next) {
              stopInputCapture();
              setStatus("Ready");
            } else {
              stopOmniSpeech();
              startListening();
            }
          }}
          disabled={Boolean(micHint && /blocked|unavailable|Could not access/i.test(micHint))} aria-label={micHint && /blocked|unavailable|Could not access/i.test(micHint) ? "Mic band hai / Microphone blocked" : muted ? "Unmute microphone" : "Mute microphone"}
          className={`w-14 h-14 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
            muted
              ? "order-2 bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200"
              : "order-2 bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-200 dark:hover:bg-zinc-700"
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
          className="order-3 w-14 h-14 rounded-full bg-red-600 text-white hover:bg-red-700 flex items-center justify-center transition-colors cursor-pointer"
        >
          <PhoneOff className="w-6 h-6" />
        </button>
      </div>
    </div>
  );
}

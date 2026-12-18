"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import {
  X,
  Sparkles,
  Copy,
  Check,
  QrCode,
  Send,
  ExternalLink,
  Calendar,
  Download,
  Video,
  RefreshCw,
  ShieldCheck,
  Volume2,
  Loader2,
  Layers,
  Clock,
  Upload,
  Play,
  UserCircle2,
  Mic,
  Square,
  Music,
} from "lucide-react";

type PlatformKey = "tiktok" | "instagram" | "facebook" | "youtube" | "linkedin";
type ContentAngle =
  | "payment_breakdown"
  | "hidden_gem"
  | "investor_numbers"
  | "seller_equity";
type CadencePreset = "daily" | "every_2_days" | "three_per_week";
type AudioMode = "beat" | "record" | "ai" | "none";
type BeatStyle =
  | "commercial_hype"
  | "luxury_hiphop"
  | "upbeat_pop"
  | "modern_trap"
  | "sunset_house";

interface VideoScene {
  headline: string;
  subtext: string;
}

interface ScheduleSlot {
  id: string;
  label: string;
  angle: ContentAngle;
  datetimeLocal: string;
}

const BEAT_OPTIONS: { key: BeatStyle; label: string; bpm: number }[] = [
  { key: "commercial_hype", label: "Commercial Hype", bpm: 126 },
  { key: "luxury_hiphop", label: "Luxury Hip-Hop", bpm: 94 },
  { key: "upbeat_pop", label: "Upbeat Pop", bpm: 120 },
  { key: "modern_trap", label: "Modern Trap", bpm: 138 },
  { key: "sunset_house", label: "Sunset House", bpm: 116 },
];

const PLATFORMS: {
  key: PlatformKey;
  label: string;
  badge: string;
  launchUrl: string;
}[] = [
  { key: "tiktok", label: "TikTok", badge: "AI Video + Direct Post", launchUrl: "https://www.tiktok.com/upload" },
  { key: "instagram", label: "Instagram", badge: "Reels & Feed", launchUrl: "https://www.instagram.com/" },
  { key: "facebook", label: "Facebook", badge: "Video & Groups", launchUrl: "https://www.facebook.com/sharer/sharer.php" },
  { key: "youtube", label: "YouTube Shorts", badge: "Vertical Short", launchUrl: "https://studio.youtube.com/" },
  { key: "linkedin", label: "LinkedIn", badge: "Market Advisory", launchUrl: "https://www.linkedin.com/feed/" },
];

const ANGLES: { key: ContentAngle; label: string }[] = [
  { key: "payment_breakdown", label: "Payment Math Hook" },
  { key: "hidden_gem", label: "Hidden Gem Tour" },
  { key: "investor_numbers", label: "Investor Numbers" },
  { key: "seller_equity", label: "Seller Equity Hook" },
];

function toDatetimeLocalValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function buildAutoSchedule(cadence: CadencePreset): ScheduleSlot[] {
  const stepDays = cadence === "daily" ? 1 : cadence === "every_2_days" ? 2 : 3;
  const presets: Array<{ angle: ContentAngle; label: string; hour: number; minute: number }> = [
    { angle: "payment_breakdown", label: "Post 1 • Payment Math", hour: 18, minute: 0 },
    { angle: "hidden_gem", label: "Post 2 • Hidden Gem Tour", hour: 12, minute: 15 },
    { angle: "investor_numbers", label: "Post 3 • Investor Numbers", hour: 17, minute: 30 },
    { angle: "seller_equity", label: "Post 4 • Seller Equity", hour: 10, minute: 30 },
  ];

  const now = new Date();
  return presets.map((item, idx) => {
    const slotDate = new Date(now);
    slotDate.setDate(now.getDate() + (idx + 1) * stepDays);
    slotDate.setHours(item.hour, item.minute, 0, 0);
    return {
      id: `slot-${idx}-${item.angle}`,
      label: item.label,
      angle: item.angle,
      datetimeLocal: toDatetimeLocalValue(slotDate),
    };
  });
}

// 5 Distinct $0 Commercial Beats (WebAudio Synth)
function scheduleCommercialBeat(
  ctx: AudioContext,
  target: AudioNode,
  durationSec: number,
  volume: number,
  style: BeatStyle
) {
  const master = ctx.createGain();
  master.gain.value = volume;
  master.connect(target);

  const meta = BEAT_OPTIONS.find((b) => b.key === style) || BEAT_OPTIONS[0];
  const beatSec = 60 / meta.bpm;
  const totalBeats = Math.ceil(durationSec / beatSec);
  const start = ctx.currentTime + 0.04;

  const chordMap: Record<BeatStyle, number[][]> = {
    commercial_hype: [[261.63, 329.63, 392.0], [293.66, 369.99, 440.0], [329.63, 415.3, 493.88], [349.23, 440.0, 523.25]],
    luxury_hiphop: [[220.0, 261.63, 329.63], [174.61, 220.0, 261.63], [196.0, 246.94, 293.66], [164.81, 196.0, 246.94]],
    upbeat_pop: [[261.63, 329.63, 392.0], [196.0, 246.94, 293.66], [220.0, 261.63, 329.63], [174.61, 220.0, 261.63]],
    modern_trap: [[146.83, 220.0, 261.63], [146.83, 220.0, 293.66], [130.81, 196.0, 246.94], [116.54, 174.61, 220.0]],
    sunset_house: [[246.94, 293.66, 369.99], [220.0, 277.18, 329.63], [196.0, 246.94, 293.66], [185.0, 220.0, 277.18]],
  };

  const waveMap: Record<BeatStyle, OscillatorType> = {
    commercial_hype: "sawtooth",
    luxury_hiphop: "sine",
    upbeat_pop: "triangle",
    modern_trap: "square",
    sunset_house: "triangle",
  };

  const chords = chordMap[style];
  const wave = waveMap[style];

  for (let i = 0; i < totalBeats; i++) {
    const t = start + i * beatSec;

    // Kick
    const kickHit =
      style === "luxury_hiphop" || style === "modern_trap"
        ? i % 4 === 0 || i % 4 === 2
        : true;
    if (kickHit) {
      const kickOsc = ctx.createOscillator();
      const kickGain = ctx.createGain();
      kickOsc.type = "sine";
      kickOsc.frequency.setValueAtTime(style === "modern_trap" ? 110 : 145, t);
      kickOsc.frequency.exponentialRampToValueAtTime(38, t + 0.14);
      kickGain.gain.setValueAtTime(0.85, t);
      kickGain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      kickOsc.connect(kickGain);
      kickGain.connect(master);
      kickOsc.start(t);
      kickOsc.stop(t + 0.2);
    }

    // Crisp hi-hat / snare accent on off-beats
    if (i % 2 === 1) {
      const hatOsc = ctx.createOscillator();
      const hatGain = ctx.createGain();
      hatOsc.type = "square";
      hatOsc.frequency.setValueAtTime(style === "modern_trap" ? 900 : 620, t);
      hatGain.gain.setValueAtTime(0.08, t);
      hatGain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      hatOsc.connect(hatGain);
      hatGain.connect(master);
      hatOsc.start(t);
      hatOsc.stop(t + 0.07);
    }

    // Chord stab
    if (i % 2 === 0) {
      const chord = chords[Math.floor(i / 4) % chords.length];
      chord.forEach((freq) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = wave;
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(wave === "sawtooth" || wave === "square" ? 0.07 : 0.16, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + beatSec * 0.85);
        osc.connect(g);
        g.connect(master);
        osc.start(t);
        osc.stop(t + beatSec * 0.9);
      });
    }
  }
}

function drawStarburst(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  spikes: number,
  outerRadius: number,
  innerRadius: number,
  rotation: number
) {
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outerRadius : innerRadius;
    const angle = (i * Math.PI) / spikes + rotation;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawFirework(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  progress: number,
  color: string
) {
  const rays = 14;
  const maxR = 110;
  const r = progress * maxR;
  const alpha = Math.max(0, 1 - progress);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = 4;
  for (let i = 0; i < rays; i++) {
    const a = (i * Math.PI * 2) / rays;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r * 0.45), cy + Math.sin(a) * (r * 0.45));
    ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    ctx.stroke();
  }
  ctx.restore();
}

function draw3DCommercialText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  fill: string,
  stroke: string
): number {
  const words = text.split(" ");
  let line = "";
  let currentY = y;
  const lines: string[] = [];

  for (let n = 0; n < words.length; n++) {
    const testLine = `${line}${words[n]} `;
    if (ctx.measureText(testLine).width > maxWidth && n > 0) {
      lines.push(line.trim());
      line = `${words[n]} `;
    } else {
      line = testLine;
    }
  }
  if (line.trim()) lines.push(line.trim());

  for (const l of lines) {
    // 3D drop extrusion
    ctx.fillStyle = "#090d16";
    ctx.fillText(l, x + 5, currentY + 6);
    ctx.lineWidth = 10;
    ctx.lineJoin = "round";
    ctx.strokeStyle = stroke;
    ctx.strokeText(l, x, currentY);
    ctx.fillStyle = fill;
    ctx.fillText(l, x, currentY);
    currentY += lineHeight;
  }
  return currentY;
}

interface SocialAutoposterModalProps {
  isOpen: boolean;
  onClose: () => void;
  tenantId: string;
  brokerageName?: string;
  listing: {
    id?: string;
    address: string;
    price?: number;
    beds?: number;
    baths?: number;
    sqft?: number;
    tag?: string;
    description?: string;
    image_url?: string;
  } | null;
}

export default function SocialAutoposterModal({
  isOpen,
  onClose,
  tenantId,
  brokerageName: fallbackBrokerage = "OperReach Real Estate",
  listing,
}: SocialAutoposterModalProps) {
  const [activePlatform, setActivePlatform] = useState<PlatformKey>("tiktok");
  const [angle, setAngle] = useState<ContentAngle>("payment_breakdown");
  const [posts, setPosts] = useState<Record<PlatformKey, string>>({
    tiktok: "",
    instagram: "",
    facebook: "",
    youtube: "",
    linkedin: "",
  });
  const [videoScenes, setVideoScenes] = useState<VideoScene[]>([]);
  const [voiceoverText, setVoiceoverText] = useState("");

  const [audioMode, setAudioMode] = useState<AudioMode>("beat");
  const [beatStyle, setBeatStyle] = useState<BeatStyle>("commercial_hype");
  const [layerBeatUnderVoice, setLayerBeatUnderVoice] = useState(true);
  const [voiceoverPreviewUrl, setVoiceoverPreviewUrl] = useState<string | null>(null);
  const [loadingVoiceover, setLoadingVoiceover] = useState(false);
  const [voiceoverError, setVoiceoverError] = useState("");
  const previewBeatCtxRef = useRef<AudioContext | null>(null);

  const [isRecordingMic, setIsRecordingMic] = useState(false);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const micRecorderRef = useRef<MediaRecorder | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);

  const [agentName, setAgentName] = useState("Local Specialist");
  const [brokerageName, setBrokerageName] = useState(fallbackBrokerage);
  const [brokerageLogoUrl, setBrokerageLogoUrl] = useState("");
  const [agentHeadshotUrl, setAgentHeadshotUrl] = useState("");
  const [themeMode, setThemeMode] = useState<"dark" | "light">("dark");
  const [brandColor, setBrandColor] = useState("#E25112");
  const [connections, setConnections] = useState({
    hasTiktokDirect: false,
    hasMetaDirect: false,
    hasLinkedinDirect: false,
    hasWebhook: false,
  });

  const [generating, setGenerating] = useState(false);
  const [renderingVideo, setRenderingVideo] = useState(false);
  const [renderProgress, setRenderProgress] = useState(0);
  const [generatedVideoUrl, setGeneratedVideoUrl] = useState<string | null>(null);
  const [localVideoPreviewUrl, setLocalVideoPreviewUrl] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [scheduledFor, setScheduledFor] = useState("");
  const [cadence, setCadence] = useState<CadencePreset>("every_2_days");
  const [scheduleSlots, setScheduleSlots] = useState<ScheduleSlot[]>(() =>
    buildAutoSchedule("every_2_days")
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState("");
  const [errorNotice, setErrorNotice] = useState("");

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const origin = useMemo(
    () =>
      typeof window !== "undefined"
        ? window.location.origin
        : "https://operreach.com",
    []
  );
  const captureUrl = listing?.id
    ? `${origin}/p/${listing.id}`
    : `${origin}/valuation/${tenantId}`;

  const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(
    captureUrl
  )}`;

  useEffect(() => {
    if (typeof window === "undefined") return;
    const savedMode = localStorage.getItem("operreach_theme_mode");
    const savedColor = localStorage.getItem("operreach_brand_color");
    const savedHeadshot = localStorage.getItem("operreach_agent_headshot");
    if (savedMode === "light" || savedMode === "dark") setThemeMode(savedMode);
    if (savedColor) setBrandColor(savedColor);
    if (savedHeadshot) setAgentHeadshotUrl(savedHeadshot);
  }, [isOpen]);

  const stopPreviewBeat = () => {
    if (previewBeatCtxRef.current) {
      previewBeatCtxRef.current.close().catch(() => {});
      previewBeatCtxRef.current = null;
    }
  };

  const stopMicRecording = () => {
    if (micRecorderRef.current && micRecorderRef.current.state !== "inactive") {
      micRecorderRef.current.stop();
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    setIsRecordingMic(false);
  };

  const startMicRecording = async () => {
    setVoiceoverError("");
    stopPreviewBeat();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      const chunks: BlobPart[] = [];
      const rec = new MediaRecorder(stream);
      micRecorderRef.current = rec;
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      rec.onstop = () => {
        const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
        setRecordedAudioUrl(URL.createObjectURL(blob));
      };
      rec.start();
      setIsRecordingMic(true);
    } catch {
      setVoiceoverError(
        "Microphone permission was blocked. Allow mic access in your browser bar and try again."
      );
    }
  };

  const handleHeadshotUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (dataUrl) {
        setAgentHeadshotUrl(dataUrl);
        try {
          localStorage.setItem("operreach_agent_headshot", dataUrl);
        } catch {
          // Ignore storage quota errors
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const fetchGeneratedCampaign = async (selectedAngle: ContentAngle) => {
    if (!listing) return;
    setGenerating(true);
    setStatusNotice("");
    setErrorNotice("");
    setVoiceoverPreviewUrl(null);
    setVoiceoverError("");
    try {
      const res = await fetch("/api/social/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
          address: listing.address,
          price: listing.price,
          beds: listing.beds,
          baths: listing.baths,
          sqft: listing.sqft,
          tag: listing.tag,
          description: listing.description,
          captureUrl,
          angle: selectedAngle,
          brokerageName: fallbackBrokerage,
        }),
      });
      const data = await res.json();
      if (data.posts) setPosts(data.posts);
      if (data.videoScenes) setVideoScenes(data.videoScenes);
      if (data.voiceoverText) setVoiceoverText(data.voiceoverText);
      if (data.integrations) {
        setAgentName(data.integrations.agentName || "Local Specialist");
        setBrokerageName(data.integrations.brokerageName || fallbackBrokerage);
        setBrokerageLogoUrl(data.integrations.brokerageLogoUrl || "");
        if (data.integrations.themeMode === "light") setThemeMode("light");
        if (data.integrations.brandColor) setBrandColor(data.integrations.brandColor);
        setConnections({
          hasTiktokDirect: Boolean(data.integrations.hasTiktokDirect),
          hasMetaDirect: Boolean(data.integrations.hasMetaDirect),
          hasLinkedinDirect: Boolean(data.integrations.hasLinkedinDirect),
          hasWebhook: Boolean(data.integrations.hasWebhook),
        });
      }
    } catch {
      setErrorNotice("Could not generate AI campaign copy.");
    } finally {
      setGenerating(false);
    }
  };

  const generateVoiceoverAudio = async (): Promise<string | null> => {
    if (!voiceoverText.trim()) return null;
    setLoadingVoiceover(true);
    setVoiceoverError("");
    try {
      const res = await fetch("/api/social/voiceover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: voiceoverText }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.audioDataUrl) {
        setVoiceoverPreviewUrl(data.audioDataUrl);
        return data.audioDataUrl;
      }
      setVoiceoverError(
        data?.error ||
          "AI Voiceover requires OPENAI_API_KEY + active billing credits in OpenAI."
      );
      return null;
    } catch {
      setVoiceoverError("Network error generating AI voiceover.");
      return null;
    } finally {
      setLoadingVoiceover(false);
    }
  };

  // Beat ONLY plays out loud when user clicks "Preview Beat"
  const previewCommercialBeat = async () => {
    stopPreviewBeat();
    const AudioContextCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioContextCtor) return;
    const ctx = new AudioContextCtor();
    previewBeatCtxRef.current = ctx;
    await ctx.resume();
    scheduleCommercialBeat(ctx, ctx.destination, 4.5, 0.32, beatStyle);
    setTimeout(() => {
      if (previewBeatCtxRef.current === ctx) stopPreviewBeat();
    }, 4800);
  };

  useEffect(() => {
    if (!isOpen || !listing) return;
    setGeneratedVideoUrl(null);
    setLocalVideoPreviewUrl(null);
    setRenderProgress(0);
    const nextSlots = buildAutoSchedule(cadence);
    setScheduleSlots(nextSlots);
    setScheduledFor(nextSlots[0]?.datetimeLocal || "");
    fetchGeneratedCampaign(angle);
    return () => {
      stopMicRecording();
      stopPreviewBeat();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, listing?.id, listing?.address]);

  if (!isOpen || !listing) return null;

  const isLight = themeMode === "light";
  const modalSurface = isLight
    ? "bg-white border-slate-200 text-slate-900"
    : "bg-[#24282B] border-gray-700 text-white";
  const subSurface = isLight
    ? "bg-slate-50 border-slate-200 text-slate-900"
    : "bg-[#1A1D1F] border-gray-800 text-white";
  const inputSurface = isLight
    ? "bg-white border-slate-300 text-slate-900"
    : "bg-[#111315] border-gray-700 text-gray-100";
  const mutedText = isLight ? "text-slate-500" : "text-gray-400";

  const currentCaption = posts[activePlatform] || "";
  const activeMeta = PLATFORMS.find((p) => p.key === activePlatform)!;

  const handleCopyText = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const applyCadencePreset = (nextCadence: CadencePreset) => {
    setCadence(nextCadence);
    const nextSlots = buildAutoSchedule(nextCadence);
    setScheduleSlots(nextSlots);
    setScheduledFor(nextSlots[0]?.datetimeLocal || "");
  };

  const updateSlotTime = (slotId: string, nextValue: string) => {
    setScheduleSlots((prev) =>
      prev.map((s) => (s.id === slotId ? { ...s, datetimeLocal: nextValue } : s))
    );
    if (!scheduledFor) setScheduledFor(nextValue);
  };

  const loadCorsImage = (url: string): Promise<HTMLImageElement | null> =>
    new Promise((resolve) => {
      if (!url) return resolve(null);
      const timer = setTimeout(() => resolve(null), 3500);
      const img = new Image();
      if (!url.startsWith("data:")) img.crossOrigin = "anonymous";
      img.onload = () => {
        clearTimeout(timer);
        resolve(img);
      };
      img.onerror = () => {
        clearTimeout(timer);
        resolve(null);
      };
      img.src = url;
    });

  // Broadcast Commercial Renderer — SILENT during render (routes audio strictly to MediaRecorder)
  const handleRenderAiVideo = async (): Promise<string | null> => {
    stopPreviewBeat();
    if (audioMode === "record" && !recordedAudioUrl) {
      setVoiceoverError(
        "Click Record My Voice first (or switch to Free Beat) before rendering."
      );
      return null;
    }

    setRenderingVideo(true);
    setRenderProgress(8);
    setErrorNotice("");
    setStatusNotice("");

    let audioCtx: AudioContext | null = null;
    let audioElement: HTMLAudioElement | null = null;
    let rafId = 0;
    let intervalId: ReturnType<typeof setInterval> | null = null;
    let stopTimer: ReturnType<typeof setTimeout> | null = null;

    try {
      const width = 720;
      const height = 1280;
      const canvas = canvasRef.current || document.createElement("canvas");
      canvasRef.current = canvas;
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas unavailable in this browser.");

      const [heroImg, logoImg, qrImg, headshotImg] = await Promise.all([
        loadCorsImage(listing.image_url || ""),
        loadCorsImage(brokerageLogoUrl),
        loadCorsImage(qrImageUrl),
        loadCorsImage(agentHeadshotUrl),
      ]);
      setRenderProgress(22);

      let audioStreamTrack: MediaStreamTrack | null = null;
      let durationMs = 10000;

      if (audioMode !== "none") {
        const AudioContextCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;

        if (AudioContextCtor) {
          audioCtx = new AudioContextCtor();
          await audioCtx.resume();
          const destNode = audioCtx.createMediaStreamDestination();

          let voiceSourceUrl: string | null = null;
          if (audioMode === "record") {
            voiceSourceUrl = recordedAudioUrl;
          } else if (audioMode === "ai") {
            voiceSourceUrl =
              voiceoverPreviewUrl || (await generateVoiceoverAudio());
          }

          if (voiceSourceUrl) {
            audioElement = new Audio(voiceSourceUrl);
            audioElement.crossOrigin = "anonymous";
            await Promise.race([
              new Promise<void>((res) => {
                audioElement!.onloadedmetadata = () => res();
                audioElement!.onerror = () => res();
              }),
              new Promise<void>((res) => setTimeout(res, 2500)),
            ]);
            if (audioElement.duration && isFinite(audioElement.duration)) {
              durationMs = Math.min(
                20000,
                Math.max(8500, Math.ceil(audioElement.duration * 1000) + 400)
              );
            }
            // Connect ONLY to destNode (recorder) — NOT audioCtx.destination (speakers stay silent!)
            const sourceNode = audioCtx.createMediaElementSource(audioElement);
            sourceNode.connect(destNode);
          }

          const shouldPlayBeat =
            audioMode === "beat" ||
            (layerBeatUnderVoice &&
              (audioMode === "record" || audioMode === "ai"));
          if (shouldPlayBeat) {
            const beatVol = audioMode === "beat" ? 0.34 : 0.12;
            // Connect ONLY to destNode so beat is baked silently into video
            scheduleCommercialBeat(
              audioCtx,
              destNode,
              durationMs / 1000,
              beatVol,
              beatStyle
            );
          }

          audioStreamTrack = destNode.stream.getAudioTracks()[0] || null;
        }
      }

      setRenderProgress(38);

      const scenes =
        videoScenes.length > 0
          ? videoScenes
          : [
              {
                headline: listing.price
                  ? `ONLY $${Number(listing.price).toLocaleString()}!`
                  : "HOT LISTING!",
                subtext: listing.address,
              },
              {
                headline: `${listing.beds || 3} BD • ${listing.baths || 2} BA`,
                subtext: listing.description || "Move-in ready & priced to move!",
              },
              {
                headline: `BUYERS ARE LOOKING!`,
                subtext: `Contact ${agentName} • ${brokerageName}`,
              },
            ];

      const canvasStream = canvas.captureStream(30);
      if (audioStreamTrack) canvasStream.addTrack(audioStreamTrack);

      const mimeCandidates = [
        "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
        "video/mp4",
        "video/webm;codecs=vp9,opus",
        "video/webm",
      ];
      const selectedMime =
        typeof MediaRecorder !== "undefined"
          ? mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) ||
            "video/webm"
          : "video/webm";
      const fileExt = selectedMime.includes("mp4") ? "mp4" : "webm";

      const chunks: BlobPart[] = [];
      let recorder: MediaRecorder | null = null;
      let recordingFinished = Promise.resolve<Blob | null>(null);

      if (typeof MediaRecorder !== "undefined") {
        recorder = new MediaRecorder(canvasStream, {
          mimeType: selectedMime,
          videoBitsPerSecond: 3_500_000,
        });
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) chunks.push(ev.data);
        };
        recordingFinished = new Promise<Blob | null>((resolve) => {
          recorder!.onstop = () =>
            resolve(new Blob(chunks, { type: selectedMime }));
          recorder!.onerror = () => resolve(null);
        });
        recorder.start(200);
      }

      if (audioElement) {
        await audioElement.play().catch(() => {});
      }

      const startTime = performance.now();
      let settled = false;
      const priceBurstText = listing.price
        ? `$${Math.round(Number(listing.price) / 1000)}K!`
        : "HOT DEAL!";

      const renderFrame = () => {
        const elapsed = performance.now() - startTime;
        const progress = Math.min(1, elapsed / durationMs);
        setRenderProgress(38 + Math.round(progress * 47));

        const sceneFloat = progress * scenes.length;
        const sceneIndex = Math.min(scenes.length - 1, Math.floor(sceneFloat));
        const sceneLocal = sceneFloat - sceneIndex;
        const activeScene = scenes[sceneIndex];
        const isFinalScene = sceneIndex === scenes.length - 1;

        ctx.clearRect(0, 0, width, height);

        // 1. Whip-pan + punch-zoom background
        const whipOffset = sceneLocal < 0.12 ? (1 - sceneLocal / 0.12) * 140 : 0;
        if (heroImg) {
          const punchZoom = 1.1 + sceneLocal * 0.16;
          const imgRatio = heroImg.width / heroImg.height;
          const canvasRatio = width / height;
          const drawH = height * punchZoom;
          const drawW = imgRatio > canvasRatio ? drawH * imgRatio : width * punchZoom;
          const panX = (width - drawW) * 0.5 + whipOffset;
          const panY = (height - drawH) * 0.42;
          ctx.drawImage(heroImg, panX, panY, drawW, drawH);
        } else {
          const bgGrad = ctx.createLinearGradient(0, 0, width, height);
          bgGrad.addColorStop(0, "#0b1120");
          bgGrad.addColorStop(1, "#1e1b4b");
          ctx.fillStyle = bgGrad;
          ctx.fillRect(0, 0, width, height);
        }

        const scrim = ctx.createLinearGradient(0, 0, 0, height);
        scrim.addColorStop(0, "rgba(0,0,0,0.65)");
        scrim.addColorStop(0.45, "rgba(0,0,0,0.22)");
        scrim.addColorStop(0.75, "rgba(0,0,0,0.65)");
        scrim.addColorStop(1, "rgba(0,0,0,0.92)");
        ctx.fillStyle = scrim;
        ctx.fillRect(0, 0, width, height);

        // 2. Animated Fireworks & Glowing Light Streaks (inspired by video_2.mp4)
        const fw1 = (elapsed / 1200) % 1;
        const fw2 = ((elapsed + 600) / 1200) % 1;
        drawFirework(ctx, 130, 320, fw1, "#38bdf8");
        drawFirework(ctx, width - 120, 360, fw2, "#facc15");

        // Sweeping neon light streak behind headline
        ctx.save();
        const streakX = ((elapsed % 1400) / 1400) * (width + 400) - 200;
        const streakGrad = ctx.createLinearGradient(streakX - 180, 0, streakX + 180, 0);
        streakGrad.addColorStop(0, "rgba(56,189,248,0)");
        streakGrad.addColorStop(0.5, "rgba(250,204,21,0.75)");
        streakGrad.addColorStop(1, "rgba(244,63,94,0)");
        ctx.fillStyle = streakGrad;
        ctx.fillRect(0, 790, width, 10);
        ctx.restore();

        // 3. Top Brokerage Compliance Bar
        ctx.fillStyle = "rgba(10, 14, 22, 0.85)";
        ctx.beginPath();
        ctx.roundRect(30, 42, width - 60, 80, 18);
        ctx.fill();

        let textOffsetX = 110;
        if (logoImg) {
          const ratio = Math.min(100 / logoImg.width, 50 / logoImg.height);
          const lw = logoImg.width * ratio;
          const lh = logoImg.height * ratio;
          ctx.drawImage(logoImg, 48, 42 + (80 - lh) / 2, lw, lh);
          textOffsetX = 48 + lw + 14;
        } else {
          ctx.fillStyle = brandColor;
          ctx.beginPath();
          ctx.arc(72, 82, 20, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#ffffff";
          ctx.font = "bold 20px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(brokerageName.charAt(0).toUpperCase(), 72, 89);
        }

        ctx.textAlign = "left";
        ctx.fillStyle = "#ffffff";
        ctx.font = "900 22px system-ui, sans-serif";
        ctx.fillText(brokerageName.slice(0, 28), textOffsetX, 76);
        ctx.fillStyle = "#fde047";
        ctx.font = "700 16px system-ui, sans-serif";
        ctx.fillText(`CONTACT ${agentName.toUpperCase()}`, textOffsetX, 102);

        // 4. Explosive Comic Starburst Price Badge
        const pulse = 1 + Math.sin(elapsed / 100) * 0.1;
        ctx.save();
        ctx.translate(width - 115, 220);
        ctx.scale(pulse, pulse);
        drawStarburst(ctx, 0, 0, 16, 86, 62, elapsed / 1400);
        ctx.fillStyle = "#facc15";
        ctx.fill();
        ctx.lineWidth = 5;
        ctx.strokeStyle = "#dc2626";
        ctx.stroke();

        ctx.fillStyle = "#090d16";
        ctx.textAlign = "center";
        ctx.font = "900 15px system-ui, sans-serif";
        ctx.fillText("FEATURED", 0, -10);
        ctx.font = "900 27px system-ui, sans-serif";
        ctx.fillText(priceBurstText, 0, 20);
        ctx.restore();

        // 5. Large Spotlight Agent Headshot (prominent on final CTA scene, animated cut-in earlier)
        if (headshotImg) {
          const radius = isFinalScene ? 115 : 82;
          const hx = isFinalScene ? width / 2 : 120;
          const hy = isFinalScene ? 500 : 580;

          ctx.save();
          ctx.beginPath();
          ctx.arc(hx, hy, radius + 9 + Math.sin(elapsed / 120) * 4, 0, Math.PI * 2);
          ctx.strokeStyle = "#facc15";
          ctx.lineWidth = 6;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(hx, hy, radius, 0, Math.PI * 2);
          ctx.closePath();
          ctx.clip();
          const hScale = Math.max(
            (radius * 2) / headshotImg.width,
            (radius * 2) / headshotImg.height
          );
          const hw = headshotImg.width * hScale;
          const hh = headshotImg.height * hScale;
          ctx.drawImage(headshotImg, hx - hw / 2, hy - hh / 2, hw, hh);
          ctx.restore();

          ctx.fillStyle = "#dc2626";
          ctx.beginPath();
          ctx.roundRect(hx - 105, hy + radius - 16, 210, 34, 17);
          ctx.fill();
          ctx.fillStyle = "#ffffff";
          ctx.textAlign = "center";
          ctx.font = "900 16px system-ui, sans-serif";
          ctx.fillText(agentName.slice(0, 20).toUpperCase(), hx, hy + radius + 7);
        }

        // 6. Bold 3D-Extruded Broadcast Typography (No Heavy Dark Box!)
        const popScale = Math.min(1, 0.85 + sceneLocal * 0.75);
        ctx.save();
        ctx.translate(width / 2, 790);
        ctx.scale(popScale, popScale);
        ctx.translate(-width / 2, -790);

        ctx.textAlign = "center";
        ctx.font = "900 58px system-ui, sans-serif";
        const nextY = draw3DCommercialText(
          ctx,
          activeScene.headline.toUpperCase(),
          width / 2,
          780,
          width - 70,
          64,
          "#facc15",
          "#dc2626"
        );

        ctx.font = "900 30px system-ui, sans-serif";
        draw3DCommercialText(
          ctx,
          activeScene.subtext,
          width / 2,
          nextY + 12,
          width - 80,
          38,
          "#ffffff",
          "#0f172a"
        );
        ctx.restore();

        // 7. Bottom Address + QR + Scrolling Ticker
        ctx.textAlign = "left";
        ctx.fillStyle = "#ffffff";
        ctx.font = "900 26px system-ui, sans-serif";
        ctx.fillText(listing.address.slice(0, 32), 36, 1068);
        ctx.fillStyle = "#fde047";
        ctx.font = "700 18px system-ui, sans-serif";
        ctx.fillText(`${agentName} • ${brokerageName}`, 36, 1102);

        if (qrImg) {
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.roundRect(width - 156, 1022, 120, 120, 14);
          ctx.fill();
          ctx.drawImage(qrImg, width - 148, 1030, 104, 104);
        }

        ctx.fillStyle = "#dc2626";
        ctx.fillRect(0, height - 64, width, 54);
        const tickerMsg = `★ SCAN QR OR TAP LINK IN BIO ★ PRIVATE TOURS AVAILABLE ★ ${listing.address.toUpperCase()} ★ CONTACT ${agentName.toUpperCase()} TODAY ★   `;
        ctx.font = "900 22px system-ui, sans-serif";
        const tickerW = ctx.measureText(tickerMsg).width;
        const offset = (elapsed * 0.18) % tickerW;
        ctx.fillStyle = "#ffffff";
        ctx.fillText(tickerMsg, -offset, height - 29);
        ctx.fillText(tickerMsg, tickerW - offset, height - 29);

        if (sceneLocal < 0.08 && sceneIndex > 0) {
          ctx.fillStyle = `rgba(255,255,255,${(0.08 - sceneLocal) * 6})`;
          ctx.fillRect(0, 0, width, height);
        }

        ctx.fillStyle = "#facc15";
        ctx.fillRect(0, height - 10, width * progress, 10);

        return progress >= 1;
      };

      await new Promise<void>((resolve) => {
        const finish = () => {
          if (settled) return;
          settled = true;
          if (rafId) cancelAnimationFrame(rafId);
          if (intervalId) clearInterval(intervalId);
          if (stopTimer) clearTimeout(stopTimer);
          resolve();
        };

        const tick = () => {
          if (renderFrame()) finish();
          else rafId = requestAnimationFrame(tick);
        };

        rafId = requestAnimationFrame(tick);
        intervalId = setInterval(() => {
          if (renderFrame()) finish();
        }, 250);
        stopTimer = setTimeout(finish, durationMs + 1500);
      });

      if (recorder && recorder.state !== "inactive") {
        recorder.stop();
      }
      const videoBlob = await Promise.race([
        recordingFinished,
        new Promise<null>((res) => setTimeout(() => res(null), 2000)),
      ]);

      if (!videoBlob || videoBlob.size === 0) {
        setRenderProgress(100);
        setStatusNotice(
          "Preview ready! Direct caption & QR posting can proceed without a local recording file."
        );
        return null;
      }

      const localUrl = URL.createObjectURL(videoBlob);
      setLocalVideoPreviewUrl(localUrl);
      setRenderProgress(92);

      const formData = new FormData();
      formData.append(
        "file",
        new File([videoBlob], `operreach-commercial.${fileExt}`, {
          type: selectedMime,
        })
      );
      formData.append("tenantId", tenantId);

      const upRes = await fetch("/api/social/voiceover", {
        method: "PUT",
        body: formData,
      });
      const upData = await upRes.json().catch(() => ({}));

      setRenderProgress(100);
      if (upRes.ok && upData.videoUrl) {
        setGeneratedVideoUrl(upData.videoUrl);
        setStatusNotice(
          "Commercial 9:16 Video rendered silently & uploaded — press play to preview!"
        );
        return upData.videoUrl;
      }

      setStatusNotice("Commercial 9:16 Video rendered locally — press play to preview!");
      return null;
    } catch (err: unknown) {
      setErrorNotice(
        err instanceof Error ? err.message : "Failed to render AI video."
      );
      return null;
    } finally {
      if (rafId) cancelAnimationFrame(rafId);
      if (intervalId) clearInterval(intervalId);
      if (stopTimer) clearTimeout(stopTimer);
      if (audioElement) audioElement.pause();
      if (audioCtx) audioCtx.close().catch(() => {});
      setRenderingVideo(false);
    }
  };

  const handleAutopost = async (
    targetPlatforms: PlatformKey[] = [activePlatform],
    openExternal = false
  ) => {
    setPublishing(true);
    setStatusNotice("");
    setErrorNotice("");

    try {
      let activeVideoUrl = generatedVideoUrl;
      const needsVideo = targetPlatforms.some(
        (p) => p === "tiktok" || p === "instagram" || p === "youtube"
      );

      if (needsVideo && !activeVideoUrl && !openExternal) {
        activeVideoUrl = await handleRenderAiVideo();
      }

      navigator.clipboard.writeText(currentCaption);

      const results: string[] = [];
      for (const plat of targetPlatforms) {
        const res = await fetch("/api/social/publish", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tenantId,
            listingId: listing.id || null,
            platform: plat,
            caption: posts[plat] || currentCaption,
            videoScript: voiceoverText || null,
            captureUrl,
            mediaUrl: listing.image_url || null,
            videoUrl: activeVideoUrl || null,
            contentAngle: angle,
            scheduledFor: scheduledFor || null,
          }),
        });
        const data = await res.json().catch(() => ({}));
        results.push(`${plat.toUpperCase()}: ${data.message || "Queued"}`);
      }

      setStatusNotice(results.join("  •  "));

      if (openExternal) {
        const target =
          activePlatform === "facebook"
            ? `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(
                captureUrl
              )}`
            : activeMeta.launchUrl;
        window.open(target, "_blank", "noopener,noreferrer");
      }
    } catch {
      setErrorNotice("Network error while dispatching social post.");
    } finally {
      setPublishing(false);
    }
  };

  const handleQueueFullSchedule = async () => {
    setPublishing(true);
    setStatusNotice("");
    setErrorNotice("");
    try {
      for (const slot of scheduleSlots) {
        await fetch("/api/social/publish", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tenantId,
            listingId: listing.id || null,
            platform: activePlatform,
            caption: currentCaption,
            videoScript: voiceoverText || null,
            captureUrl,
            mediaUrl: listing.image_url || null,
            videoUrl: generatedVideoUrl || null,
            contentAngle: slot.angle,
            scheduledFor: slot.datetimeLocal || null,
          }),
        });
      }
      setStatusNotice(
        `Scheduled all ${scheduleSlots.length} ${activeMeta.label} slots into your posting queue.`
      );
    } catch {
      setErrorNotice("Could not save the full schedule.");
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center z-50 p-4">
      <div
        className={`border rounded-2xl w-full max-w-5xl p-6 shadow-2xl max-h-[93vh] overflow-y-auto space-y-5 ${modalSurface}`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-500/20 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Sparkles size={18} style={{ color: brandColor }} />
              <h2 className="text-lg font-semibold">
                OperReach Commercial AI Video &amp; TikTok Auto-Poster Studio
              </h2>
              <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 font-medium">
                <ShieldCheck size={12} />
                FL Brokerage Logo &amp; Name Stamped
              </span>
            </div>
            <p className={`text-xs mt-1 ${mutedText}`}>
              High-energy commercial 9:16 videos &amp; auto-publishing for{" "}
              <strong>{listing.address}</strong> as{" "}
              <strong>
                {agentName} • {brokerageName}
              </strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="opacity-60 hover:opacity-100 p-1 cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        <div
          className={`border rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 ${subSurface}`}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`text-[11px] font-semibold mr-1 ${mutedText}`}>
              Hook Angle:
            </span>
            {ANGLES.map((a) => {
              const active = angle === a.key;
              return (
                <button
                  key={a.key}
                  type="button"
                  disabled={generating}
                  onClick={() => {
                    setAngle(a.key);
                    fetchGeneratedCampaign(a.key);
                  }}
                  style={active ? { backgroundColor: brandColor } : undefined}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    active ? "text-white" : "hover:opacity-85 border border-gray-500/20"
                  }`}
                >
                  {a.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={generating}
            onClick={() => fetchGeneratedCampaign(angle)}
            className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg border border-gray-500/30 hover:opacity-85 cursor-pointer"
          >
            <RefreshCw size={12} className={generating ? "animate-spin" : ""} />
            <span>Regenerate Hooks</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {PLATFORMS.map((p) => {
            const isSelected = activePlatform === p.key;
            const isDirectConnected =
              (p.key === "tiktok" && connections.hasTiktokDirect) ||
              ((p.key === "instagram" || p.key === "facebook") &&
                connections.hasMetaDirect) ||
              (p.key === "linkedin" && connections.hasLinkedinDirect) ||
              connections.hasWebhook;

            return (
              <button
                key={p.key}
                type="button"
                onClick={() => {
                  setActivePlatform(p.key);
                  setStatusNotice("");
                }}
                style={
                  isSelected
                    ? {
                        borderColor: brandColor,
                        backgroundColor: `${brandColor}18`,
                        color: brandColor,
                      }
                    : undefined
                }
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer flex items-center gap-2 ${
                  isSelected ? "" : `${subSurface} hover:opacity-90`
                }`}
              >
                {isDirectConnected && (
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                )}
                <span>{p.label}</span>
                <span className="text-[10px] opacity-75">({p.badge})</span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">
                {activeMeta.label} Caption (Brokerage Disclosure Included)
              </span>
              <button
                type="button"
                onClick={() => handleCopyText(currentCaption, "caption")}
                style={{ color: brandColor }}
                className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline cursor-pointer"
              >
                {copiedKey === "caption" ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiedKey === "caption" ? "Copied!" : "Copy Text"}</span>
              </button>
            </div>

            {generating ? (
              <div
                className={`h-40 border rounded-xl flex items-center justify-center gap-2 text-xs ${subSurface}`}
              >
                <Loader2 size={15} className="animate-spin" />
                <span>Writing {activeMeta.label} hooks &amp; commercial scenes...</span>
              </div>
            ) : (
              <textarea
                rows={5}
                value={currentCaption}
                onChange={(e) =>
                  setPosts((prev) => ({
                    ...prev,
                    [activePlatform]: e.target.value,
                  }))
                }
                className={`w-full border rounded-xl p-3.5 text-xs leading-relaxed outline-none ${inputSurface}`}
              />
            )}

            {/* 3-Option Audio Studio + 5 Selectable Beats (Silent Render) */}
            <div className={`border rounded-xl p-3.5 space-y-3 ${subSurface}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <Volume2 size={14} style={{ color: brandColor }} />
                  <span>Commercial Audio Track</span>
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ["beat", "Free Beat ($0)"],
                      ["record", "Record Voice ($0)"],
                      ["ai", "AI Voice"],
                      ["none", "Silent"],
                    ] as const
                  ).map(([modeKey, label]) => (
                    <button
                      key={modeKey}
                      type="button"
                      onClick={() => {
                        setAudioMode(modeKey);
                        setVoiceoverError("");
                        stopPreviewBeat();
                      }}
                      style={
                        audioMode === modeKey
                          ? { backgroundColor: brandColor, color: "#ffffff" }
                          : undefined
                      }
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition ${
                        audioMode === modeKey
                          ? "border-transparent"
                          : "border-gray-500/30 opacity-80 hover:opacity-100"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {(audioMode === "beat" ||
                (layerBeatUnderVoice &&
                  (audioMode === "record" || audioMode === "ai"))) && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {BEAT_OPTIONS.map((b) => (
                      <button
                        key={b.key}
                        type="button"
                        onClick={() => {
                          setBeatStyle(b.key);
                          stopPreviewBeat();
                        }}
                        className={`px-2 py-1 rounded text-[11px] font-medium border cursor-pointer ${
                          beatStyle === b.key
                            ? "border-emerald-500 bg-emerald-500/15 text-emerald-500"
                            : "border-gray-500/25 opacity-80 hover:opacity-100"
                        }`}
                      >
                        {b.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={previewCommercialBeat}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg border border-gray-500/30 cursor-pointer shrink-0"
                    style={{ color: brandColor }}
                  >
                    <Music size={12} />
                    <span>Preview Beat</span>
                  </button>
                </div>
              )}

              {audioMode === "record" && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={isRecordingMic ? stopMicRecording : startMicRecording}
                      style={{
                        backgroundColor: isRecordingMic ? "#dc2626" : brandColor,
                      }}
                      className="inline-flex items-center gap-1.5 text-white text-xs font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
                    >
                      {isRecordingMic ? <Square size={12} /> : <Mic size={12} />}
                      <span>
                        {isRecordingMic
                          ? "Stop Recording"
                          : recordedAudioUrl
                          ? "Re-Record My Voice"
                          : "Record My Voice (Read Script Below)"}
                      </span>
                    </button>

                    <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={layerBeatUnderVoice}
                        onChange={(e) => setLayerBeatUnderVoice(e.target.checked)}
                        className="rounded"
                      />
                      <span>Layer Beat Underneath</span>
                    </label>
                  </div>

                  {recordedAudioUrl && (
                    <audio controls src={recordedAudioUrl} className="w-full h-9" />
                  )}
                </div>
              )}

              {audioMode === "ai" && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={loadingVoiceover || !voiceoverText.trim()}
                      onClick={generateVoiceoverAudio}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg border border-gray-500/30 hover:opacity-85 cursor-pointer disabled:opacity-50"
                      style={{ color: brandColor }}
                    >
                      {loadingVoiceover ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <Play size={12} />
                      )}
                      <span>
                        {loadingVoiceover ? "Generating..." : "Test AI Voiceover"}
                      </span>
                    </button>

                    <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={layerBeatUnderVoice}
                        onChange={(e) => setLayerBeatUnderVoice(e.target.checked)}
                        className="rounded"
                      />
                      <span>Layer Beat Underneath</span>
                    </label>
                  </div>

                  {voiceoverPreviewUrl && (
                    <audio controls src={voiceoverPreviewUrl} className="w-full h-9" />
                  )}
                </div>
              )}

              {(audioMode === "record" || audioMode === "ai") && (
                <textarea
                  rows={3}
                  value={voiceoverText}
                  onChange={(e) => {
                    setVoiceoverText(e.target.value);
                    setVoiceoverPreviewUrl(null);
                  }}
                  placeholder="Commercial voiceover script..."
                  className={`w-full border rounded-lg p-2.5 text-xs leading-relaxed outline-none ${inputSurface}`}
                />
              )}

              {voiceoverError && (
                <p className="text-[11px] text-red-500">{voiceoverError}</p>
              )}
            </div>

            {/* Auto-Generated Editable Campaign Schedule */}
            <div className={`border rounded-xl p-3.5 space-y-2.5 ${subSurface}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <Clock size={14} style={{ color: brandColor }} />
                  <span>Auto-Generated Posting Schedule (Editable)</span>
                </span>
                <div className="flex items-center gap-1">
                  {(
                    [
                      ["daily", "Daily"],
                      ["every_2_days", "Every 2d"],
                      ["three_per_week", "3x/Wk"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => applyCadencePreset(key)}
                      className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer border ${
                        cadence === key
                          ? "border-emerald-500 bg-emerald-500/15 text-emerald-500"
                          : "border-gray-500/25 opacity-80 hover:opacity-100"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {scheduleSlots.map((slot) => (
                  <div
                    key={slot.id}
                    className={`border rounded-lg p-2 space-y-1 ${inputSurface}`}
                  >
                    <div className="flex items-center justify-between gap-1 text-[11px]">
                      <span className="font-medium truncate">{slot.label}</span>
                      <button
                        type="button"
                        onClick={() => setScheduledFor(slot.datetimeLocal)}
                        className="text-[10px] underline shrink-0 cursor-pointer"
                        style={{ color: brandColor }}
                      >
                        Use
                      </button>
                    </div>
                    <input
                      type="datetime-local"
                      value={slot.datetimeLocal}
                      onChange={(e) => updateSlotTime(slot.id, e.target.value)}
                      className="w-full bg-transparent text-[11px] outline-none"
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className={`text-[11px] ${mutedText}`}>
                  Selected slot:{" "}
                  {scheduledFor ? scheduledFor.replace("T", " ") : "Immediate"}
                </span>
                <button
                  type="button"
                  disabled={publishing || renderingVideo}
                  onClick={handleQueueFullSchedule}
                  className="text-xs font-semibold underline cursor-pointer"
                  style={{ color: brandColor }}
                >
                  Save All 4 Slots to Queue
                </button>
              </div>
            </div>

            <div className={`border rounded-xl p-4 flex flex-col gap-3 ${subSurface}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Calendar size={14} className={mutedText} />
                  <input
                    type="datetime-local"
                    value={scheduledFor}
                    onChange={(e) => setScheduledFor(e.target.value)}
                    className={`border rounded-lg px-2.5 py-1.5 text-xs outline-none ${inputSurface}`}
                  />
                </div>

                <button
                  type="button"
                  disabled={publishing || renderingVideo || generating}
                  onClick={() => handleAutopost([activePlatform], true)}
                  className={`inline-flex items-center gap-1.5 border text-xs font-medium px-3 py-1.5 rounded-lg cursor-pointer ${inputSurface}`}
                >
                  <ExternalLink size={12} />
                  <span>Copy &amp; Open {activeMeta.label}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={publishing || renderingVideo || generating}
                  onClick={() => handleAutopost([activePlatform], false)}
                  style={{ backgroundColor: brandColor }}
                  className="flex-1 inline-flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-50 text-white text-xs font-semibold px-4 py-2.5 rounded-lg transition cursor-pointer"
                >
                  {publishing || renderingVideo ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Send size={14} />
                  )}
                  <span>
                    {renderingVideo
                      ? `Rendering Commercial (${renderProgress}%)...`
                      : publishing
                      ? `Publishing to ${activeMeta.label}...`
                      : scheduledFor
                      ? `Schedule ${activeMeta.label} Auto-Post`
                      : activePlatform === "tiktok"
                      ? "Auto-Generate Commercial & Post to TikTok"
                      : `Auto-Post to ${activeMeta.label} Now`}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={publishing || renderingVideo || generating}
                  onClick={() =>
                    handleAutopost(
                      ["tiktok", "instagram", "facebook", "linkedin"],
                      false
                    )
                  }
                  className="inline-flex items-center justify-center gap-1.5 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-semibold px-3.5 py-2.5 rounded-lg transition cursor-pointer"
                >
                  <Layers size={13} />
                  <span>Blast All Socials</span>
                </button>
              </div>
            </div>

            {statusNotice && (
              <div className="bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 text-xs px-3.5 py-2.5 rounded-lg">
                {statusNotice}
              </div>
            )}
            {errorNotice && (
              <div className="bg-red-500/15 border border-red-500/30 text-red-500 text-xs px-3.5 py-2.5 rounded-lg">
                {errorNotice}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 space-y-4">
            <div
              className={`border rounded-xl p-3.5 flex items-center justify-between gap-3 ${subSurface}`}
            >
              <div className="flex items-center gap-3 min-w-0">
                {agentHeadshotUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={agentHeadshotUrl}
                    alt="Agent Headshot"
                    className="w-11 h-11 rounded-full object-cover border-2 border-amber-400 shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-full bg-slate-200/20 border border-gray-500/30 flex items-center justify-center shrink-0">
                    <UserCircle2 size={22} className={mutedText} />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold">
                    Agent Spokesperson Headshot
                  </div>
                  <p className={`text-[11px] truncate ${mutedText}`}>
                    {agentHeadshotUrl
                      ? "Included as spotlight host in commercial"
                      : "Upload headshot to appear in commercial"}
                  </p>
                </div>
              </div>
              <label
                style={{ backgroundColor: brandColor }}
                className="shrink-0 inline-flex items-center gap-1.5 text-white text-xs font-semibold px-3 py-1.5 rounded-lg cursor-pointer hover:opacity-90"
              >
                <Upload size={12} />
                <span>{agentHeadshotUrl ? "Change" : "Upload"}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleHeadshotUpload}
                  className="hidden"
                />
              </label>
            </div>

            <div className={`border rounded-xl p-4 space-y-3 ${subSurface}`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <Video size={14} style={{ color: brandColor }} />
                  <span>9:16 Commercial Video Studio</span>
                </span>
                <button
                  type="button"
                  disabled={renderingVideo || generating}
                  onClick={handleRenderAiVideo}
                  style={{ color: brandColor }}
                  className="text-xs font-semibold hover:underline cursor-pointer disabled:opacity-50"
                >
                  {renderingVideo
                    ? `Rendering ${renderProgress}%...`
                    : localVideoPreviewUrl
                    ? "Re-Render Commercial"
                    : "Generate Commercial"}
                </button>
              </div>

              <div className="mx-auto w-56 aspect-[9/16] rounded-2xl overflow-hidden border border-gray-700 bg-[#0f172a] relative shadow-xl flex flex-col justify-between">
                {localVideoPreviewUrl ? (
                  <video
                    src={localVideoPreviewUrl}
                    controls
                    playsInline
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <>
                    {listing.image_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={listing.image_url}
                        alt={listing.address}
                        className="absolute inset-0 w-full h-full object-cover opacity-80"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-b from-black/75 via-black/25 to-black/90" />

                    <div className="relative z-10 m-2.5 p-2 rounded-xl bg-black/75 border border-white/10 flex items-center gap-2">
                      {brokerageLogoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={brokerageLogoUrl}
                          alt={brokerageName}
                          className="h-6 max-w-10 object-contain shrink-0"
                        />
                      ) : (
                        <span
                          style={{ backgroundColor: brandColor }}
                          className="w-6 h-6 rounded-full text-white text-[10px] font-bold flex items-center justify-center shrink-0"
                        >
                          {brokerageName.charAt(0)}
                        </span>
                      )}
                      <div className="min-w-0 text-left">
                        <div className="text-[10px] font-bold text-white truncate">
                          {brokerageName}
                        </div>
                        <div className="text-[9px] text-amber-300 truncate">
                          {agentName}
                        </div>
                      </div>
                    </div>

                    {agentHeadshotUrl && (
                      <div className="relative z-10 mx-2.5 my-auto flex items-center gap-2">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={agentHeadshotUrl}
                          alt={agentName}
                          className="w-12 h-12 rounded-full object-cover border-2 border-amber-400 shadow-lg"
                        />
                      </div>
                    )}

                    <div className="relative z-10 mx-2.5 mb-3 p-2.5 rounded-xl bg-black/80 text-center space-y-1">
                      <div className="text-xs font-extrabold leading-tight text-amber-300">
                        {videoScenes[0]?.headline ||
                          (listing.price
                            ? `ONLY $${Number(listing.price).toLocaleString()}!`
                            : "HOT LISTING!")}
                      </div>
                      <p className="text-[10px] text-gray-200 line-clamp-2">
                        {videoScenes[0]?.subtext || listing.address}
                      </p>
                    </div>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={renderingVideo || generating}
                  onClick={handleRenderAiVideo}
                  style={{ backgroundColor: brandColor }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 text-white text-xs font-semibold py-2 rounded-lg hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  <Video size={13} />
                  <span>
                    {renderingVideo
                      ? `Rendering (${renderProgress}%)...`
                      : "Create Commercial Video"}
                  </span>
                </button>

                {localVideoPreviewUrl && (
                  <a
                    href={localVideoPreviewUrl}
                    download={`operreach-commercial-${listing.id || "video"}.mp4`}
                    className={`inline-flex items-center justify-center gap-1 border text-xs font-medium px-3 py-2 rounded-lg ${inputSurface}`}
                  >
                    <Download size={13} />
                    <span>Save</span>
                  </a>
                )}
              </div>
            </div>

            <div
              className={`border rounded-xl p-3.5 flex items-center justify-between gap-3 ${subSurface}`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="bg-white p-1.5 rounded-lg shrink-0 border border-slate-200">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={qrImageUrl} alt="QR" className="w-12 h-12" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold flex items-center gap-1">
                    <QrCode size={12} style={{ color: brandColor }} />
                    <span>Lead Capture QR &amp; Link</span>
                  </div>
                  <p className={`text-[11px] truncate ${mutedText}`}>
                    {captureUrl}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleCopyText(captureUrl, "url")}
                className={`shrink-0 border text-xs font-medium px-2.5 py-1.5 rounded-lg cursor-pointer ${inputSurface}`}
              >
                {copiedKey === "url" ? "Copied!" : "Copy"}
              </button>
            </div>
          </div>
        </div>

        <canvas ref={canvasRef} className="hidden" />
      </div>
    </div>
  );
}
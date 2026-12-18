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
  | "miami_sunset"
  | "luxury_penthouse"
  | "coastal_breeze"
  | "modern_architecture"
  | "golden_hour_lofi"
  | "executive_advisory"
  | "highrise_trap"
  | "open_house_pop"
  | "midnight_lounge"
  | "cinematic_rise";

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
  { key: "miami_sunset", label: "Miami Sunset", bpm: 108 },
  { key: "luxury_penthouse", label: "Luxury Penthouse", bpm: 92 },
  { key: "coastal_breeze", label: "Coastal Breeze", bpm: 116 },
  { key: "modern_architecture", label: "Modern Architecture", bpm: 100 },
  { key: "golden_hour_lofi", label: "Golden Hour Lo-Fi", bpm: 84 },
  { key: "executive_advisory", label: "Executive Advisory", bpm: 96 },
  { key: "highrise_trap", label: "High-Rise Trap", bpm: 132 },
  { key: "open_house_pop", label: "Open House Pop", bpm: 122 },
  { key: "midnight_lounge", label: "Midnight Lounge", bpm: 88 },
  { key: "cinematic_rise", label: "Cinematic Rise", bpm: 78 },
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

// 10 Warm, Low-Pass Filtered $0 Studio Beats (Rhodes Chords, Sub-Bass & Noise Percussion)
function scheduleCommercialBeat(
  ctx: AudioContext,
  target: AudioNode,
  durationSec: number,
  volume: number,
  style: BeatStyle
) {
  const master = ctx.createGain();
  master.gain.value = volume;

  // Warm low-pass filter removes harsh digital buzz
  const warmthFilter = ctx.createBiquadFilter();
  warmthFilter.type = "lowpass";
  warmthFilter.frequency.value =
    style === "golden_hour_lofi" || style === "midnight_lounge"
      ? 1400
      : style === "highrise_trap" || style === "open_house_pop"
      ? 3200
      : 2200;
  warmthFilter.Q.value = 0.7;

  master.connect(warmthFilter);
  warmthFilter.connect(target);

  // Reusable white-noise buffer for crisp, natural hi-hats & snares
  const noiseLen = Math.floor(ctx.sampleRate * 0.25);
  const noiseBuffer = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
  const noiseData = noiseBuffer.getChannelData(0);
  for (let i = 0; i < noiseLen; i++) {
    noiseData[i] = Math.random() * 2 - 1;
  }

  const triggerNoise = (
    t: number,
    dur: number,
    hpFreq: number,
    gainPeak: number
  ) => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = hpFreq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gainPeak, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(hp);
    hp.connect(g);
    g.connect(master);
    src.start(t);
    src.stop(t + dur + 0.02);
  };

  const triggerKick = (t: number, startHz: number, gainPeak: number) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(startHz, t);
    osc.frequency.exponentialRampToValueAtTime(36, t + 0.14);
    g.gain.setValueAtTime(gainPeak, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + 0.24);
  };

  const meta = BEAT_OPTIONS.find((b) => b.key === style) || BEAT_OPTIONS[0];
  const beatSec = 60 / meta.bpm;
  const totalBeats = Math.ceil(durationSec / beatSec);
  const start = ctx.currentTime + 0.04;

  // Lush 7th / 9th chord progressions (Hz)
  const progressions: Record<BeatStyle, number[][]> = {
    miami_sunset: [
      [220.0, 261.63, 329.63, 392.0],
      [174.61, 220.0, 261.63, 329.63],
      [196.0, 246.94, 293.66, 349.23],
      [164.81, 196.0, 246.94, 293.66],
    ],
    luxury_penthouse: [
      [196.0, 233.08, 293.66, 349.23],
      [155.56, 196.0, 233.08, 293.66],
      [174.61, 207.65, 261.63, 311.13],
      [146.83, 174.61, 220.0, 261.63],
    ],
    coastal_breeze: [
      [261.63, 329.63, 392.0, 493.88],
      [220.0, 261.63, 329.63, 392.0],
      [174.61, 220.0, 261.63, 329.63],
      [196.0, 246.94, 293.66, 392.0],
    ],
    modern_architecture: [
      [220.0, 329.63, 440.0],
      [196.0, 293.66, 392.0],
      [174.61, 261.63, 349.23],
      [164.81, 246.94, 329.63],
    ],
    golden_hour_lofi: [
      [174.61, 220.0, 261.63, 329.63],
      [164.81, 196.0, 246.94, 293.66],
      [146.83, 174.61, 220.0, 261.63],
      [196.0, 246.94, 293.66, 329.63],
    ],
    executive_advisory: [
      [261.63, 329.63, 392.0],
      [196.0, 246.94, 392.0],
      [220.0, 261.63, 329.63],
      [174.61, 220.0, 349.23],
    ],
    highrise_trap: [
      [146.83, 220.0, 261.63],
      [146.83, 220.0, 293.66],
      [130.81, 196.0, 246.94],
      [116.54, 174.61, 220.0],
    ],
    open_house_pop: [
      [293.66, 369.99, 440.0],
      [220.0, 277.18, 329.63],
      [246.94, 293.66, 369.99],
      [196.0, 246.94, 293.66],
    ],
    midnight_lounge: [
      [164.81, 196.0, 246.94, 311.13],
      [130.81, 164.81, 196.0, 246.94],
      [146.83, 174.61, 220.0, 261.63],
      [123.47, 146.83, 196.0, 246.94],
    ],
    cinematic_rise: [
      [130.81, 196.0, 261.63, 329.63],
      [146.83, 220.0, 293.66, 349.23],
      [164.81, 246.94, 329.63, 392.0],
      [174.61, 261.63, 349.23, 440.0],
    ],
  };

  const chords = progressions[style];
  const isFourOnFloor =
    style === "coastal_breeze" ||
    style === "open_house_pop" ||
    style === "miami_sunset";
  const isAmbient =
    style === "cinematic_rise" || style === "modern_architecture";

  for (let i = 0; i < totalBeats; i++) {
    const t = start + i * beatSec;
    const barStep = i % 4;
    const chord = chords[Math.floor(i / 4) % chords.length];

    // 1. Kick drum
    if (isFourOnFloor) {
      triggerKick(t, 128, 0.72);
    } else if (!isAmbient && (barStep === 0 || (barStep === 2 && style !== "golden_hour_lofi"))) {
      triggerKick(t, style === "highrise_trap" ? 105 : 122, 0.78);
    } else if (style === "golden_hour_lofi" && (barStep === 0 || barStep === 2)) {
      triggerKick(t, 110, 0.62);
    }

    // 2. Soft Snare / Clap on beats 2 & 4
    if (!isAmbient && (barStep === 1 || barStep === 3)) {
      triggerNoise(t, 0.11, 1200, 0.18);
    }

    // 3. Crisp Hi-Hat groove
    if (!isAmbient) {
      triggerNoise(t, 0.035, 6500, 0.06);
      triggerNoise(t + beatSec * 0.5, 0.03, 7200, 0.045);
      if (style === "highrise_trap" && barStep === 3) {
        triggerNoise(t + beatSec * 0.25, 0.025, 7800, 0.04);
        triggerNoise(t + beatSec * 0.75, 0.025, 7800, 0.04);
      }
    }

    // 4. Warm Rhodes / Pad Chord + Sub-Bass on downbeat of each bar
    if (barStep === 0) {
      const chordDur = beatSec * 3.85;
      // Deep Sub-Bass
      const bassOsc = ctx.createOscillator();
      const bassGain = ctx.createGain();
      bassOsc.type = "sine";
      bassOsc.frequency.setValueAtTime(chord[0] * 0.5, t);
      bassGain.gain.setValueAtTime(0.001, t);
      bassGain.gain.linearRampToValueAtTime(0.32, t + 0.04);
      bassGain.gain.exponentialRampToValueAtTime(0.001, t + chordDur);
      bassOsc.connect(bassGain);
      bassGain.connect(master);
      bassOsc.start(t);
      bassOsc.stop(t + chordDur + 0.05);

      // Warm Electric Piano / Pad voices
      chord.forEach((freq) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = isAmbient ? "sine" : "triangle";
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.11, t + (isAmbient ? 0.35 : 0.03));
        g.gain.exponentialRampToValueAtTime(0.001, t + chordDur);
        osc.connect(g);
        g.connect(master);
        osc.start(t);
        osc.stop(t + chordDur + 0.05);
      });
    }
  }
}

// Clean Luxury Editorial wrapped text with subtle soft drop shadow
function drawEditorialText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  fill: string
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

  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.72)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = fill;

  for (const l of lines) {
    ctx.fillText(l, x, currentY);
    currentY += lineHeight;
  }
  ctx.restore();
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
  const [beatStyle, setBeatStyle] = useState<BeatStyle>("miami_sunset");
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
      const spokenScript = voiceoverText
        .replace(/RE\/MAX/gi, "Reemax")
        .replace(/\bREMAX\b/g, "Reemax");

      const res = await fetch("/api/social/voiceover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: spokenScript }),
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
    scheduleCommercialBeat(ctx, ctx.destination, 5.0, 0.42, beatStyle);
    setTimeout(() => {
      if (previewBeatCtxRef.current === ctx) stopPreviewBeat();
    }, 5200);
  };

  useEffect(() => {
    if (!isOpen || !listing) return;
    setGeneratedVideoUrl(null);
    setLocalVideoPreviewUrl(null);
    setRenderProgress(0);
    const nextSlots = buildAutoSchedule(cadence);
    setScheduleSlots(nextSlots);
    setScheduledFor("");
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
  };

  const updateSlotTime = (slotId: string, nextValue: string) => {
    setScheduleSlots((prev) =>
      prev.map((s) => (s.id === slotId ? { ...s, datetimeLocal: nextValue } : s))
    );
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

  // Luxury Editorial 9:16 Video Renderer + Direct-to-Supabase Signed Upload (No 4.5MB Vercel limit!)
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
      let durationMs = 12000;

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
              new Promise<void>((res) => setTimeout(res, 3000)),
            ]);
            if (audioElement.duration && isFinite(audioElement.duration)) {
              durationMs = Math.min(
                60000,
                Math.max(9000, Math.ceil(audioElement.duration * 1000) + 600)
              );
            }
            const sourceNode = audioCtx.createMediaElementSource(audioElement);
            sourceNode.connect(destNode);
          }

          const shouldPlayBeat =
            audioMode === "beat" ||
            (layerBeatUnderVoice &&
              (audioMode === "record" || audioMode === "ai"));
          if (shouldPlayBeat) {
            const beatVol = audioMode === "beat" ? 0.36 : 0.14;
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
                  ? `Offered at $${Number(listing.price).toLocaleString()}`
                  : "Private Residence",
                subtext: listing.address,
              },
              {
                headline: `${listing.beds || 3} Beds • ${listing.baths || 2} Baths`,
                subtext: listing.description || "Architectural elegance, move-in ready.",
              },
              {
                headline: "Schedule a Private Tour",
                subtext: `Presented by ${agentName} • ${brokerageName}`,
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
          videoBitsPerSecond: 2_400_000,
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
      const gold = "#E5C17B";
      const priceLabel = listing.price
        ? `$${Number(listing.price).toLocaleString()}`
        : "EXCLUSIVE";

      const renderFrame = () => {
        const elapsed = performance.now() - startTime;
        const progress = Math.min(1, elapsed / durationMs);
        setRenderProgress(38 + Math.round(progress * 47));

        const sceneFloat = progress * scenes.length;
        const sceneIndex = Math.min(scenes.length - 1, Math.floor(sceneFloat));
        const sceneLocal = sceneFloat - sceneIndex;
        const activeScene = scenes[sceneIndex];

        ctx.clearRect(0, 0, width, height);

        // 1. Slow Ken Burns Luxury Zoom & Gentle Horizontal Drift
        if (heroImg) {
          const slowZoom = 1.04 + progress * 0.12;
          const imgRatio = heroImg.width / heroImg.height;
          const canvasRatio = width / height;
          const drawH = height * slowZoom;
          const drawW = imgRatio > canvasRatio ? drawH * imgRatio : width * slowZoom;
          const driftX = (width - drawW) * (0.45 + progress * 0.1);
          const driftY = (height - drawH) * 0.45;
          ctx.drawImage(heroImg, driftX, driftY, drawW, drawH);
        } else {
          const bgGrad = ctx.createLinearGradient(0, 0, width, height);
          bgGrad.addColorStop(0, "#0c0f14");
          bgGrad.addColorStop(1, "#1c2026");
          ctx.fillStyle = bgGrad;
          ctx.fillRect(0, 0, width, height);
        }

        // 2. Editorial Cinematic Vignette
        const scrim = ctx.createLinearGradient(0, 0, 0, height);
        scrim.addColorStop(0, "rgba(10, 12, 16, 0.78)");
        scrim.addColorStop(0.32, "rgba(10, 12, 16, 0.15)");
        scrim.addColorStop(0.62, "rgba(10, 12, 16, 0.35)");
        scrim.addColorStop(0.84, "rgba(10, 12, 16, 0.86)");
        scrim.addColorStop(1, "rgba(10, 12, 16, 0.96)");
        ctx.fillStyle = scrim;
        ctx.fillRect(0, 0, width, height);

        // Subtle inner editorial frame line
        ctx.strokeStyle = "rgba(229, 193, 123, 0.25)";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(24, 24, width - 48, height - 48);

        // 3. Top Frosted-Glass Brokerage Compliance Header
        ctx.fillStyle = "rgba(12, 15, 20, 0.74)";
        ctx.beginPath();
        ctx.roundRect(40, 46, width - 80, 78, 14);
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
        ctx.lineWidth = 1;
        ctx.stroke();

        let textOffsetX = 116;
        if (logoImg) {
          const ratio = Math.min(92 / logoImg.width, 46 / logoImg.height);
          const lw = logoImg.width * ratio;
          const lh = logoImg.height * ratio;
          ctx.drawImage(logoImg, 56, 46 + (78 - lh) / 2, lw, lh);
          textOffsetX = 56 + lw + 16;
        } else {
          ctx.fillStyle = gold;
          ctx.beginPath();
          ctx.arc(80, 85, 19, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#0c0f14";
          ctx.font = "700 18px Georgia, serif";
          ctx.textAlign = "center";
          ctx.fillText(brokerageName.charAt(0).toUpperCase(), 80, 91);
        }

        ctx.textAlign = "left";
        ctx.fillStyle = "#ffffff";
        ctx.font = "600 20px system-ui, -apple-system, sans-serif";
        ctx.fillText(brokerageName.slice(0, 26), textOffsetX, 79);
        ctx.fillStyle = gold;
        ctx.font = "500 13px system-ui, -apple-system, sans-serif";
        ctx.fillText(`PRESENTED BY ${agentName.toUpperCase()}`, textOffsetX, 102);

        // 4. Minimalist Editorial Price Pill
        ctx.fillStyle = "rgba(12, 15, 20, 0.82)";
        ctx.beginPath();
        ctx.roundRect(width - 246, 144, 206, 46, 23);
        ctx.fill();
        ctx.strokeStyle = gold;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = gold;
        ctx.textAlign = "center";
        ctx.font = "700 21px Georgia, serif";
        ctx.fillText(priceLabel, width - 143, 174);

        // 5. Scene Editorial Typography
        const fadeAlpha = Math.min(1, sceneLocal * 4.5);
        const slideY = (1 - fadeAlpha) * 24;

        ctx.save();
        ctx.globalAlpha = fadeAlpha;

        ctx.fillStyle = gold;
        ctx.fillRect(width / 2 - 36, 728 + slideY, 72, 2.5);

        ctx.textAlign = "center";
        ctx.font = "700 50px Georgia, 'Times New Roman', serif";
        const nextY = drawEditorialText(
          ctx,
          activeScene.headline,
          width / 2,
          788 + slideY,
          width - 100,
          58,
          "#ffffff"
        );

        ctx.font = "400 25px system-ui, -apple-system, sans-serif";
        drawEditorialText(
          ctx,
          activeScene.subtext,
          width / 2,
          nextY + 12,
          width - 110,
          34,
          "rgba(241, 245, 249, 0.92)"
        );
        ctx.restore();

        // 6. Refined Architectural Footer Card
        ctx.fillStyle = "rgba(12, 15, 20, 0.84)";
        ctx.beginPath();
        ctx.roundRect(40, 1030, width - 80, 172, 18);
        ctx.fill();
        ctx.strokeStyle = "rgba(229, 193, 123, 0.3)";
        ctx.lineWidth = 1;
        ctx.stroke();

        let footerTextX = 64;
        if (headshotImg) {
          const r = 34;
          const hx = 96;
          const hy = 1116;
          ctx.save();
          ctx.beginPath();
          ctx.arc(hx, hy, r + 2, 0, Math.PI * 2);
          ctx.strokeStyle = gold;
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(hx, hy, r, 0, Math.PI * 2);
          ctx.closePath();
          ctx.clip();
          const hScale = Math.max(
            (r * 2) / headshotImg.width,
            (r * 2) / headshotImg.height
          );
          const hw = headshotImg.width * hScale;
          const hh = headshotImg.height * hScale;
          ctx.drawImage(headshotImg, hx - hw / 2, hy - hh / 2, hw, hh);
          ctx.restore();
          footerTextX = 148;
        }

        ctx.textAlign = "left";
        ctx.fillStyle = gold;
        ctx.font = "600 13px system-ui, sans-serif";
        ctx.fillText("SCAN FOR PRIVATE TOUR & DETAILS", footerTextX, 1076);

        ctx.fillStyle = "#ffffff";
        ctx.font = "700 23px Georgia, serif";
        ctx.fillText(listing.address.slice(0, 26), footerTextX, 1112);

        ctx.fillStyle = "rgba(226, 232, 240, 0.85)";
        ctx.font = "500 15px system-ui, sans-serif";
        ctx.fillText(
          `${agentName} • ${brokerageName}`.slice(0, 34),
          footerTextX,
          1144
        );

        const specsLine = [
          listing.beds ? `${listing.beds} BD` : null,
          listing.baths ? `${listing.baths} BA` : null,
          listing.sqft ? `${Number(listing.sqft).toLocaleString()} SQFT` : null,
        ]
          .filter(Boolean)
          .join("  •  ");
        if (specsLine) {
          ctx.fillStyle = "rgba(148, 163, 184, 0.9)";
          ctx.font = "500 13px system-ui, sans-serif";
          ctx.fillText(specsLine, footerTextX, 1172);
        }

        if (qrImg) {
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.roundRect(width - 176, 1054, 116, 116, 12);
          ctx.fill();
          ctx.drawImage(qrImg, width - 168, 1062, 100, 100);
        }

        // 7. Slim Champagne-Gold Progress Bar
        ctx.fillStyle = "rgba(255,255,255,0.14)";
        ctx.fillRect(40, height - 42, width - 80, 4);
        ctx.fillStyle = gold;
        ctx.fillRect(40, height - 42, (width - 80) * progress, 4);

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
        stopTimer = setTimeout(finish, durationMs + 1800);
      });

      if (recorder && recorder.state !== "inactive") {
        recorder.stop();
      }
      const videoBlob = await Promise.race([
        recordingFinished,
        new Promise<null>((res) => setTimeout(() => res(null), 2500)),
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
      setRenderProgress(90);

      // Step 1: Request Signed Upload URL from server (tiny JSON payload — bypasses Vercel 4.5MB limit!)
      const signRes = await fetch("/api/social/voiceover", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId, ext: fileExt }),
      });
      const signData = await signRes.json().catch(() => ({}));

      if (signRes.ok && signData.signedUrl && signData.videoUrl) {
        // Step 2: Upload video blob directly from browser to Supabase Storage
        const directUploadRes = await fetch(signData.signedUrl, {
          method: "PUT",
          headers: {
            "Content-Type": selectedMime.split(";")[0] || "video/mp4",
          },
          body: videoBlob,
        });

        setRenderProgress(100);
        if (directUploadRes.ok) {
          setGeneratedVideoUrl(signData.videoUrl);
          setStatusNotice(
            "Luxury Editorial 9:16 Video rendered & uploaded to cloud — ready to Post Now to TikTok!"
          );
          return signData.videoUrl;
        } else {
          setErrorNotice(
            `Cloud video upload failed (${directUploadRes.status}). Check Supabase Storage bucket permissions.`
          );
          return null;
        }
      }

      setRenderProgress(100);
      setErrorNotice(
        signData?.error ||
          "Video rendered locally, but could not obtain cloud upload URL."
      );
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
                OperReach Luxury Editorial Video &amp; TikTok Auto-Poster Studio
              </h2>
              <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 font-medium">
                <ShieldCheck size={12} />
                FL Brokerage Logo &amp; Name Stamped
              </span>
            </div>
            <p className={`text-xs mt-1 ${mutedText}`}>
              Luxury editorial 9:16 videos &amp; direct auto-publishing for{" "}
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
                <span>Writing {activeMeta.label} hooks &amp; editorial scenes...</span>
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

            {/* Audio Studio — 10 Warm Low-Pass Filtered Beats */}
            <div className={`border rounded-xl p-3.5 space-y-3 ${subSurface}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <Volume2 size={14} style={{ color: brandColor }} />
                  <span>Video Audio Track (10 Studio Grooves)</span>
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
                <div className="space-y-2">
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
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={previewCommercialBeat}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg border border-gray-500/30 cursor-pointer shrink-0"
                      style={{ color: brandColor }}
                    >
                      <Music size={12} />
                      <span>Preview Selected Beat</span>
                    </button>
                  </div>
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
                  placeholder="Voiceover script..."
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
                  <span>Optional Posting Schedule</span>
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
                  Mode:{" "}
                  <strong>
                    {scheduledFor
                      ? `Scheduled (${scheduledFor.replace("T", " ")})`
                      : "Post Now (Direct API)"}
                  </strong>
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
                  {scheduledFor && (
                    <button
                      type="button"
                      onClick={() => setScheduledFor("")}
                      className="text-[11px] text-amber-400 hover:underline cursor-pointer"
                    >
                      Clear (Post Now)
                    </button>
                  )}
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
                      ? `Rendering Editorial Video (${renderProgress}%)...`
                      : publishing
                      ? `Publishing to ${activeMeta.label}...`
                      : scheduledFor
                      ? `Schedule ${activeMeta.label} Auto-Post`
                      : activePlatform === "tiktok"
                      ? "Post Now to TikTok"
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
              <div className="bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs px-3.5 py-2.5 rounded-lg flex items-start justify-between gap-2">
                <span className="leading-relaxed">{statusNotice}</span>
                <button
                  type="button"
                  onClick={() => setStatusNotice("")}
                  className="opacity-70 hover:opacity-100 shrink-0 cursor-pointer"
                  aria-label="Dismiss status"
                >
                  <X size={14} />
                </button>
              </div>
            )}
            {errorNotice && (
              <div className="bg-red-500/15 border border-red-500/30 text-red-400 text-xs px-3.5 py-2.5 rounded-lg flex items-start justify-between gap-2">
                <span className="leading-relaxed">{errorNotice}</span>
                <button
                  type="button"
                  onClick={() => setErrorNotice("")}
                  className="opacity-70 hover:opacity-100 shrink-0 cursor-pointer"
                  aria-label="Dismiss error"
                >
                  <X size={14} />
                </button>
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
                      ? "Included in editorial footer card"
                      : "Upload headshot to appear in video"}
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
                  <span>9:16 Luxury Editorial Studio</span>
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
                    ? "Re-Render Video"
                    : "Generate Video"}
                </button>
              </div>

              <div className="mx-auto w-56 aspect-[9/16] rounded-2xl overflow-hidden border border-gray-700 bg-[#0c0f14] relative shadow-xl flex flex-col justify-between">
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
                    <div className="absolute inset-0 bg-gradient-to-b from-black/75 via-black/20 to-black/90" />

                    <div className="relative z-10 m-2.5 p-2 rounded-xl bg-black/70 border border-white/15 flex items-center gap-2">
                      {brokerageLogoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={brokerageLogoUrl}
                          alt={brokerageName}
                          className="h-6 max-w-10 object-contain shrink-0"
                        />
                      ) : (
                        <span className="w-6 h-6 rounded-full bg-[#E5C17B] text-[#0c0f14] text-[10px] font-bold flex items-center justify-center shrink-0">
                          {brokerageName.charAt(0)}
                        </span>
                      )}
                      <div className="min-w-0 text-left">
                        <div className="text-[10px] font-semibold text-white truncate">
                          {brokerageName}
                        </div>
                        <div className="text-[9px] text-[#E5C17B] truncate">
                          {agentName}
                        </div>
                      </div>
                    </div>

                    <div className="relative z-10 mx-2.5 mb-3 p-3 rounded-xl bg-black/75 border border-[#E5C17B]/30 text-center space-y-1">
                      <div className="w-8 h-0.5 bg-[#E5C17B] mx-auto mb-1" />
                      <div className="text-xs font-serif font-bold leading-tight text-white">
                        {videoScenes[0]?.headline ||
                          (listing.price
                            ? `Offered at $${Number(listing.price).toLocaleString()}`
                            : "Private Residence")}
                      </div>
                      <p className="text-[10px] text-gray-300 line-clamp-2">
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
                      : "Create Editorial Video"}
                  </span>
                </button>

                {localVideoPreviewUrl && (
                  <a
                    href={localVideoPreviewUrl}
                    download={`operreach-editorial-${listing.id || "video"}.mp4`}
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
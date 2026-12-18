"use client";

import { useState, useEffect, useRef } from "react";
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
} from "lucide-react";

type PlatformKey = "tiktok" | "instagram" | "facebook" | "youtube" | "linkedin";
type ContentAngle =
  | "payment_breakdown"
  | "hidden_gem"
  | "investor_numbers"
  | "seller_equity";

interface VideoScene {
  headline: string;
  subtext: string;
}

const PLATFORMS: {
  key: PlatformKey;
  label: string;
  badge: string;
  launchUrl: string;
}[] = [
  {
    key: "tiktok",
    label: "TikTok",
    badge: "AI Video + Direct Post",
    launchUrl: "https://www.tiktok.com/upload",
  },
  {
    key: "instagram",
    label: "Instagram",
    badge: "Reels & Feed",
    launchUrl: "https://www.instagram.com/",
  },
  {
    key: "facebook",
    label: "Facebook",
    badge: "Video & Groups",
    launchUrl: "https://www.facebook.com/sharer/sharer.php",
  },
  {
    key: "youtube",
    label: "YouTube Shorts",
    badge: "Vertical Short",
    launchUrl: "https://studio.youtube.com/",
  },
  {
    key: "linkedin",
    label: "LinkedIn",
    badge: "Market Advisory",
    launchUrl: "https://www.linkedin.com/feed/",
  },
];

const ANGLES: { key: ContentAngle; label: string }[] = [
  { key: "payment_breakdown", label: "💰 Payment Math Hook" },
  { key: "hidden_gem", label: "🏡 Hidden Gem Tour" },
  { key: "investor_numbers", label: "📈 Investor Numbers" },
  { key: "seller_equity", label: "🔑 Seller Equity Hook" },
];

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

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): number {
  const words = text.split(" ");
  let line = "";
  let currentY = y;

  for (let n = 0; n < words.length; n++) {
    const testLine = line + words[n] + " ";
    const metrics = ctx.measureText(testLine);
    if (metrics.width > maxWidth && n > 0) {
      ctx.fillText(line.trim(), x, currentY);
      line = words[n] + " ";
      currentY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line.trim()) {
    ctx.fillText(line.trim(), x, currentY);
    currentY += lineHeight;
  }
  return currentY;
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
  const [includeVoiceover, setIncludeVoiceover] = useState(true);

  // Workspace Branding & Compliance Loaded From Settings
  const [agentName, setAgentName] = useState("Local Specialist");
  const [brokerageName, setBrokerageName] = useState(fallbackBrokerage);
  const [brokerageLogoUrl, setBrokerageLogoUrl] = useState("");
  const [themeMode, setThemeMode] = useState<"dark" | "light">("dark");
  const [brandColor, setBrandColor] = useState("#22c55e");
  const [connections, setConnections] = useState({
    hasTiktokDirect: false,
    hasMetaDirect: false,
    hasLinkedinDirect: false,
    hasWebhook: false,
  });

  // Video Generation & Publishing State
  const [generating, setGenerating] = useState(false);
  const [renderingVideo, setRenderingVideo] = useState(false);
  const [renderProgress, setRenderProgress] = useState(0);
  const [generatedVideoUrl, setGeneratedVideoUrl] = useState<string | null>(
    null
  );
  const [localVideoPreviewUrl, setLocalVideoPreviewUrl] = useState<
    string | null
  >(null);
  const [publishing, setPublishing] = useState(false);
  const [scheduledFor, setScheduledFor] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState("");
  const [errorNotice, setErrorNotice] = useState("");

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://operreach.com";
  const captureUrl = listing?.id
    ? `${origin}/p/${listing.id}`
    : `${origin}/valuation/${tenantId}`;

  const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(
    captureUrl
  )}`;

  useEffect(() => {
    const savedMode =
      typeof window !== "undefined"
        ? localStorage.getItem("operreach_theme_mode")
        : null;
    const savedColor =
      typeof window !== "undefined"
        ? localStorage.getItem("operreach_brand_color")
        : null;
    if (savedMode === "light" || savedMode === "dark") setThemeMode(savedMode);
    if (savedColor) setBrandColor(savedColor);
  }, [isOpen]);

  const fetchGeneratedCampaign = async (selectedAngle: ContentAngle) => {
    if (!listing) return;
    setGenerating(true);
    setStatusNotice("");
    setErrorNotice("");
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
        setBrokerageName(
          data.integrations.brokerageName || fallbackBrokerage
        );
        setBrokerageLogoUrl(data.integrations.brokerageLogoUrl || "");
        if (data.integrations.themeMode === "light") setThemeMode("light");
        if (data.integrations.brandColor)
          setBrandColor(data.integrations.brandColor);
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

  useEffect(() => {
    if (!isOpen || !listing) return;
    setGeneratedVideoUrl(null);
    setLocalVideoPreviewUrl(null);
    fetchGeneratedCampaign(angle);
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

  const loadCorsImage = (url: string): Promise<HTMLImageElement | null> =>
    new Promise((resolve) => {
      if (!url) return resolve(null);
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });

  // Render 9:16 Vertical HD AI Video (1080x1920) with Florida Brokerage Logo Watermark + AI Voiceover
  const handleRenderAiVideo = async (): Promise<string | null> => {
    setRenderingVideo(true);
    setRenderProgress(8);
    setErrorNotice("");
    setStatusNotice("");

    try {
      const width = 720;
      const height = 1280;
      let canvas = canvasRef.current;
      if (!canvas) {
        canvas = document.createElement("canvas");
        canvasRef.current = canvas;
      }
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas unavailable in this browser.");

      // 1. Load Hero Photo, Florida Brokerage Logo & QR Code concurrently
      const [heroImg, logoImg, qrImg] = await Promise.all([
        loadCorsImage(listing.image_url || ""),
        loadCorsImage(brokerageLogoUrl),
        loadCorsImage(qrImageUrl),
      ]);
      setRenderProgress(22);

      // 2. Optional AI Spoken Voiceover via /api/social/voiceover
      let audioStreamTrack: MediaStreamTrack | null = null;
      let audioCtx: AudioContext | null = null;
      let audioElement: HTMLAudioElement | null = null;
      let durationMs = 12000; // 12-second crisp TikTok loop default

      if (includeVoiceover && voiceoverText.trim()) {
        const voRes = await fetch("/api/social/voiceover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: voiceoverText }),
        }).catch(() => null);
        const voData = voRes ? await voRes.json().catch(() => ({})) : {};

        if (voData?.audioDataUrl) {
          audioElement = new Audio(voData.audioDataUrl);
          await new Promise<void>((res) => {
            audioElement!.onloadedmetadata = () => res();
            audioElement!.onerror = () => res();
          });
          if (audioElement.duration && isFinite(audioElement.duration)) {
            durationMs = Math.min(
              26000,
              Math.max(10000, Math.ceil(audioElement.duration * 1000) + 800)
            );
          }
          AudioContext =
            window.AudioContext || (window as any).webkitAudioContext;
          audioCtx = new AudioContext();
          const sourceNode = audioCtx.createMediaElementSource(audioElement);
          const destNode = audioCtx.createMediaStreamDestination();
          sourceNode.connect(destNode);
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
                  ? `$${Number(listing.price).toLocaleString()}`
                  : "Market Spotlight",
                subtext: listing.address,
              },
              {
                headline: `${listing.beds || 3} BD • ${listing.baths || 2} BA`,
                subtext: listing.description || "Prime local opportunity",
              },
              {
                headline: `Tour With ${agentName}`,
                subtext: `Marketed by ${brokerageName}`,
              },
            ];

      const canvasStream = canvas.captureStream(30);
      if (audioStreamTrack) {
        canvasStream.addTrack(audioStreamTrack);
      }

      const mimeCandidates = [
        "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
        "video/mp4",
        "video/webm;codecs=vp9,opus",
        "video/webm",
      ];
      const selectedMime =
        mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) ||
        "video/webm";
      const fileExt = selectedMime.includes("mp4") ? "mp4" : "webm";

      const chunks: BlobPart[] = [];
      const recorder = new MediaRecorder(canvasStream, {
        mimeType: selectedMime,
        videoBitsPerSecond: 3_500_000,
      });

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const recordingFinished = new Promise<Blob>((resolve) => {
        recorder.onstop = () =>
          resolve(new Blob(chunks, { type: selectedMime }));
      });

      recorder.start(200);
      if (audioElement) {
        audioElement.play().catch(() => {});
      }

      const startTime = performance.now();

      await new Promise<void>((resolve) => {
        const drawFrame = (now: number) => {
          const elapsed = now - startTime;
          const progress = Math.min(1, elapsed / durationMs);
          setRenderProgress(38 + Math.round(progress * 47));

          // Background: Ken Burns smooth zoom on listing photo or luxury gradient
          ctx.clearRect(0, 0, width, height);
          if (heroImg) {
            const scale = 1.04 + progress * 0.14;
            const imgRatio = heroImg.width / heroImg.height;
            const canvasRatio = width / height;
            let drawW = width * scale;
            let drawH = height * scale;
            if (imgRatio > canvasRatio) {
              drawW = drawH * imgRatio;
            } else {
              drawH = drawW / imgRatio;
            }
            const panX = (width - drawW) * (0.5 - progress * 0.12);
            const panY = (height - drawH) * 0.45;
            ctx.drawImage(heroImg, panX, panY, drawW, drawH);
          } else {
            const bgGrad = ctx.createLinearGradient(0, 0, width, height);
            bgGrad.addColorStop(0, "#0f172a");
            bgGrad.addColorStop(0.55, "#1e293b");
            bgGrad.addColorStop(1, "#090d16");
            ctx.fillStyle = bgGrad;
            ctx.fillRect(0, 0, width, height);
          }

          // Cinematic top & bottom gradient scrims for crisp text readability
          const scrim = ctx.createLinearGradient(0, 0, 0, height);
          scrim.addColorStop(0, "rgba(0,0,0,0.68)");
          scrim.addColorStop(0.25, "rgba(0,0,0,0.18)");
          scrim.addColorStop(0.58, "rgba(0,0,0,0.45)");
          scrim.addColorStop(1, "rgba(0,0,0,0.92)");
          ctx.fillStyle = scrim;
          ctx.fillRect(0, 0, width, height);

          // TOP BAR: Mandatory Florida Brokerage Logo + Brokerage Name Watermark
          ctx.fillStyle = "rgba(15, 18, 22, 0.82)";
          ctx.beginPath();
          ctx.roundRect(36, 44, width - 72, 86, 20);
          ctx.fill();

          let textOffsetX = 58;
          if (logoImg) {
            const maxLogoH = 54;
            const maxLogoW = 110;
            const ratio = Math.min(
              maxLogoW / logoImg.width,
              maxLogoH / logoImg.height
            );
            const lw = logoImg.width * ratio;
            const lh = logoImg.height * ratio;
            ctx.drawImage(logoImg, 56, 44 + (86 - lh) / 2, lw, lh);
            textOffsetX = 56 + lw + 18;
          } else {
            ctx.fillStyle = brandColor;
            ctx.beginPath();
            ctx.arc(80, 87, 22, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#ffffff";
            ctx.font = "bold 22px system-ui, sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(brokerageName.charAt(0).toUpperCase(), 80, 95);
            textOffsetX = 118;
          }

          ctx.textAlign = "left";
          ctx.fillStyle = "#ffffff";
          ctx.font = "bold 24px system-ui, sans-serif";
          ctx.fillText(brokerageName.slice(0, 30), textOffsetX, 82);
          ctx.fillStyle = "#cbd5e1";
          ctx.font = "500 18px system-ui, sans-serif";
          ctx.fillText(`Presented by ${agentName}`, textOffsetX, 109);

          // Status Pill Tag
          const badgeText = (listing.tag || "FEATURED TOUR").toUpperCase();
          ctx.fillStyle = brandColor;
          ctx.beginPath();
          ctx.roundRect(36, 152, 240, 44, 22);
          ctx.fill();
          ctx.fillStyle = "#ffffff";
          ctx.font = "bold 19px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(badgeText.slice(0, 18), 156, 180);

          // CENTER-LOWER DYNAMIC SCENE CARD
          const sceneIndex = Math.min(
            scenes.length - 1,
            Math.floor(progress * scenes.length)
          );
          const activeScene = scenes[sceneIndex];

          ctx.fillStyle = "rgba(15, 18, 22, 0.78)";
          ctx.beginPath();
          ctx.roundRect(36, 760, width - 72, 250, 26);
          ctx.fill();

          ctx.strokeStyle = brandColor;
          ctx.lineWidth = 3;
          ctx.stroke();

          ctx.textAlign = "left";
          ctx.fillStyle = brandColor;
          ctx.font = "bold 44px system-ui, sans-serif";
          const nextY = wrapCanvasText(
            ctx,
            activeScene.headline,
            64,
            826,
            width - 128,
            50
          );

          ctx.fillStyle = "#f8fafc";
          ctx.font = "500 27px system-ui, sans-serif";
          wrapCanvasText(
            ctx,
            activeScene.subtext,
            64,
            nextY + 12,
            width - 128,
            36
          );

          // BOTTOM COMPLIANCE & QR FOOTER
          ctx.textAlign = "left";
          ctx.fillStyle = "#ffffff";
          ctx.font = "bold 26px system-ui, sans-serif";
          ctx.fillText(listing.address.slice(0, 34), 40, 1088);

          const specsFooter = [
            listing.price
              ? `$${Number(listing.price).toLocaleString()}`
              : null,
            listing.beds ? `${listing.beds} BD` : null,
            listing.baths ? `${listing.baths} BA` : null,
            listing.sqft ? `${Number(listing.sqft).toLocaleString()} SF` : null,
          ]
            .filter(Boolean)
            .join("  •  ");

          ctx.fillStyle = brandColor;
          ctx.font = "bold 23px system-ui, sans-serif";
          ctx.fillText(specsFooter || "Tap link in bio for full details", 40, 1126);

          ctx.fillStyle = "#94a3b8";
          ctx.font = "500 18px system-ui, sans-serif";
          ctx.fillText(
            `Marketed by ${agentName} • ${brokerageName}`,
            40,
            1165
          );

          if (qrImg) {
            ctx.fillStyle = "#ffffff";
            ctx.beginPath();
            ctx.roundRect(width - 166, 1054, 126, 126, 16);
            ctx.fill();
            ctx.drawImage(qrImg, width - 158, 1062, 110, 110);
          }

          // Progress bar along bottom edge
          ctx.fillStyle = "rgba(255,255,255,0.2)";
          ctx.fillRect(0, height - 10, width, 10);
          ctx.fillStyle = brandColor;
          ctx.fillRect(0, height - 10, width * progress, 10);

          if (elapsed < durationMs) {
            requestAnimationFrame(drawFrame);
          } else {
            resolve();
          }
        };

        requestAnimationFrame(drawFrame);
      });

      recorder.stop();
      if (audioElement) audioElement.pause();
      if (audioCtx) audioCtx.close().catch(() => {});

      const videoBlob = await recordingFinished;
      const localUrl = URL.createObjectURL(videoBlob);
      setLocalVideoPreviewUrl(localUrl);
      setRenderProgress(92);

      // Upload rendered video to Supabase Storage so TikTok / IG Reels can PULL_FROM_URL
      const formData = new FormData();
      formData.append(
        "file",
        new File([videoBlob], `operreach-tour.${fileExt}`, {
          type: selectedMime,
        })
      );
      formData.append("tenantId", tenantId);

      const upRes = await fetch("/api/social/voiceover", {
        method: "PUT",
        body: formData,
      });
      const upData = await upRes.json();

      setRenderProgress(100);
      if (upRes.ok && upData.videoUrl) {
        setGeneratedVideoUrl(upData.videoUrl);
        setStatusNotice(
          "9:16 AI Video rendered with your Florida Brokerage Logo & uploaded — ready for 1-click TikTok & Reels auto-posting!"
        );
        return upData.videoUrl;
      } else {
        setStatusNotice(
          "9:16 AI Video rendered locally! (Run the social-media storage bucket SQL in Supabase to enable direct cloud auto-posting.)"
        );
        return null;
      }
    } catch (err: unknown) {
      setErrorNotice(
        err instanceof Error ? err.message : "Failed to render AI video."
      );
      return null;
    } finally {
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

      // Auto-render the 9:16 branded AI video first if posting to TikTok/Reels and not rendered yet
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
        const data = await res.json();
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

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center z-50 p-4">
      <div
        className={`border rounded-2xl w-full max-w-5xl p-6 shadow-2xl max-h-[93vh] overflow-y-auto space-y-5 ${modalSurface}`}
      >
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-500/20 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Sparkles size={18} style={{ color: brandColor }} />
              <h2 className="text-lg font-semibold">
                OperReach AI Video &amp; TikTok Auto-Poster Studio
              </h2>
              <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 font-medium">
                <ShieldCheck size={12} />
                FL Brokerage Logo &amp; Name Stamped
              </span>
            </div>
            <p className={`text-xs mt-1 ${mutedText}`}>
              Create non-generic 9:16 AI videos &amp; auto-publish{" "}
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

        {/* Content Angle Bar (Eliminates Generic Copy) */}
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
                  style={
                    active ? { backgroundColor: brandColor } : undefined
                  }
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    active
                      ? "text-white"
                      : "hover:opacity-85 border border-gray-500/20"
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

        {/* Platform Tabs */}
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

        {/* Main 2-Column Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left 7 Cols: Caption, Voiceover Script & Auto-Publish Controls */}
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
                {copiedKey === "caption" ? (
                  <Check size={13} />
                ) : (
                  <Copy size={13} />
                )}
                <span>{copiedKey === "caption" ? "Copied!" : "Copy Text"}</span>
              </button>
            </div>

            {generating ? (
              <div
                className={`h-44 border rounded-xl flex items-center justify-center gap-2 text-xs ${subSurface}`}
              >
                <Loader2 size={15} className="animate-spin" />
                <span>
                  Writing data-backed {activeMeta.label} hooks &amp; 9:16 video scenes...
                </span>
              </div>
            ) : (
              <textarea
                rows={7}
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

            {/* AI Video Voiceover Script Editor */}
            <div className={`border rounded-xl p-3.5 space-y-2 ${subSurface}`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <Volume2 size={14} style={{ color: brandColor }} />
                  <span>AI Video Voiceover Script (9:16 TikTok &amp; Reels)</span>
                </span>
                <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeVoiceover}
                    onChange={(e) => setIncludeVoiceover(e.target.checked)}
                    className="rounded"
                  />
                  <span>Include AI Voiceover</span>
                </label>
              </div>
              <textarea
                rows={3}
                value={voiceoverText}
                onChange={(e) => setVoiceoverText(e.target.value)}
                className={`w-full border rounded-lg p-2.5 text-xs leading-relaxed outline-none ${inputSurface}`}
              />
            </div>

            {/* Schedule & Auto-Post Action Bar */}
            <div
              className={`border rounded-xl p-4 flex flex-col gap-3 ${subSurface}`}
            >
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
                      ? `Rendering AI Video (${renderProgress}%)...`
                      : publishing
                      ? `Publishing to ${activeMeta.label}...`
                      : scheduledFor
                      ? `Schedule ${activeMeta.label} Auto-Post`
                      : activePlatform === "tiktok"
                      ? "Auto-Generate Video & Post to TikTok"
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

          {/* Right 5 Cols: 9:16 AI Video Preview & Florida Brokerage Watermark Card + QR */}
          <div className="lg:col-span-5 space-y-4">
            <div className={`border rounded-xl p-4 space-y-3 ${subSurface}`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <Video size={14} style={{ color: brandColor }} />
                  <span>9:16 Vertical AI Video Studio</span>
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
                    : "Generate 9:16 Video"}
                </button>
              </div>

              {/* 9:16 Vertical Phone Frame Preview */}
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

                    {/* Live Preview of Florida Brokerage Logo Watermark */}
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
                        <div className="text-[9px] text-gray-300 truncate">
                          {agentName}
                        </div>
                      </div>
                    </div>

                    {/* Scene Hook Overlay Preview */}
                    <div className="relative z-10 mx-2.5 mb-3 p-2.5 rounded-xl bg-black/80 border border-white/15 text-left space-y-1">
                      <div
                        style={{ color: brandColor }}
                        className="text-xs font-extrabold leading-tight"
                      >
                        {videoScenes[0]?.headline ||
                          (listing.price
                            ? `$${Number(listing.price).toLocaleString()}`
                            : "Market Report")}
                      </div>
                      <p className="text-[10px] text-gray-200 line-clamp-2">
                        {videoScenes[0]?.subtext || listing.address}
                      </p>
                      <div className="pt-1 border-t border-white/10 text-[8px] text-gray-400 truncate">
                        Marketed by {agentName} • {brokerageName}
                      </div>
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
                      : "Create AI TikTok Video"}
                  </span>
                </button>

                {localVideoPreviewUrl && (
                  <a
                    href={localVideoPreviewUrl}
                    download={`operreach-tiktok-${listing.id || "video"}.mp4`}
                    className={`inline-flex items-center justify-center gap-1 border text-xs font-medium px-3 py-2 rounded-lg ${inputSurface}`}
                  >
                    <Download size={13} />
                    <span>Save</span>
                  </a>
                )}
              </div>
            </div>

            {/* Compact QR & Funnel Link */}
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

        {/* Offscreen rendering canvas */}
        <canvas ref={canvasRef} className="hidden" />
      </div>
    </div>
  );
}
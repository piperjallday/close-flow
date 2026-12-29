"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import { Film, Loader2, X, CheckCircle2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

interface ListingPanningVideoModalProps {
  open: boolean;
  onClose: () => void;
  tenantId: string;
  listing: any | null;
  agentName: string;
  brokerage: string;
  phone: string;
  logoUrl?: string | null;
  onVideoReady: (publicUrl: string) => void;
}

function extractAllListingPhotoUrls(rec: any): string[] {
  if (!rec) return [];
  const rawCandidates: any[] = [
    rec.image_url,
    rec.cover_photo_url,
    rec.hero_image_url,
    rec.photos,
    rec.gallery_urls,
    rec.images,
    rec.photo_urls,
    rec.media_urls,
    rec.gallery,
    rec.additional_photos,
  ];

  const urls: string[] = [];
  const pushUrl = (val: any) => {
    if (!val) return;
    if (typeof val === "string") {
      const trimmed = val.trim();
      if (trimmed.startsWith("[")) {
        try {
          const parsed = JSON.parse(trimmed);
          if (Array.isArray(parsed)) parsed.forEach(pushUrl);
          return;
        } catch {}
      }
      if (/^https?:\/\//i.test(trimmed)) urls.push(trimmed);
      return;
    }
    if (Array.isArray(val)) {
      val.forEach(pushUrl);
      return;
    }
    if (typeof val === "object") {
      pushUrl(val.url || val.src || val.publicUrl || val.image_url || val.photo_url);
    }
  };

  rawCandidates.forEach(pushUrl);
  return Array.from(new Set(urls));
}

export default function ListingPanningVideoModal({
  open,
  onClose,
  tenantId,
  listing,
  agentName,
  brokerage,
  phone,
  logoUrl,
  onVideoReady,
}: ListingPanningVideoModalProps) {
  const supabase = createClient();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [fullListing, setFullListing] = useState<any | null>(listing);
  const [serverPhotos, setServerPhotos] = useState<string[]>([]);
  const [resolvedLogoUrl, setResolvedLogoUrl] = useState<string>(logoUrl || "");
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [panStyle, setPanStyle] = useState<"cinema_sweep" | "framed_showcase">("cinema_sweep");
  const [selectedPhotoUrls, setSelectedPhotoUrls] = useState<string[]>([]);

  useEffect(() => {
    if (logoUrl) setResolvedLogoUrl(logoUrl);
  }, [logoUrl]);

  useEffect(() => {
    setFullListing(listing);
    setServerPhotos([]);
    if (!open || !listing?.id) return;
    let cancelled = false;
    setLoadingPhotos(true);

    Promise.all([
      fetch(`/api/listings/photos?listingId=${encodeURIComponent(listing.id)}`, {
        cache: "no-store",
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      supabase.from("listings").select("*").eq("id", listing.id).maybeSingle(),
      tenantId
        ? supabase
            .from("tenants")
            .select("brokerage_logo_url, mainline_config")
            .eq("id", tenantId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]).then(([photoRes, rowRes, tenantRes]) => {
      if (cancelled) return;
      if (Array.isArray(photoRes?.photos)) {
        setServerPhotos(photoRes.photos);
      }
      if (rowRes?.data) {
        setFullListing({ ...listing, ...rowRes.data });
      }
      const dbLogo = String(
        logoUrl ||
          tenantRes?.data?.brokerage_logo_url ||
          (tenantRes?.data?.mainline_config as any)?.logo_url ||
          ""
      ).trim();
      if (dbLogo) setResolvedLogoUrl(dbLogo);
      setLoadingPhotos(false);
    });

    return () => {
      cancelled = true;
    };
  }, [open, listing, tenantId, logoUrl, supabase]);

  const allPhotos = useMemo(() => {
    return Array.from(
      new Set([
        ...serverPhotos,
        ...extractAllListingPhotoUrls(fullListing),
        ...extractAllListingPhotoUrls(listing),
      ])
    );
  }, [serverPhotos, fullListing, listing]);

  useEffect(() => {
    if (allPhotos.length > 0) {
      setSelectedPhotoUrls((prev) => {
        const validPrev = prev.filter((u) => allPhotos.includes(u));
        return validPrev.length > 0 ? validPrev : allPhotos.slice(0, 15);
      });
    } else {
      setSelectedPhotoUrls([]);
    }
  }, [allPhotos]);

  const activePhotos = useMemo(() => {
    const picked = allPhotos.filter((u) => selectedPhotoUrls.includes(u));
    return picked.length > 0 ? picked : allPhotos.slice(0, 15);
  }, [allPhotos, selectedPhotoUrls]);

  if (!open) return null;

  const loadImgViaProxy = (src: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => {
        const direct = new Image();
        direct.crossOrigin = "anonymous";
        direct.onload = () => resolve(direct);
        direct.onerror = () => reject(new Error(`Could not load photo: ${src}`));
        direct.src = src;
      };
      img.src = `/api/social/image-proxy?url=${encodeURIComponent(src)}`;
    });

  const drawFittedText = (
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    maxWidth: number,
    maxFontPx: number,
    minFontPx = 17,
    weight = "bold"
  ) => {
    let size = maxFontPx;
    ctx.font = `${weight} ${size}px sans-serif`;
    while (size > minFontPx && ctx.measureText(text).width > maxWidth) {
      size -= 1;
      ctx.font = `${weight} ${size}px sans-serif`;
    }
    ctx.fillText(text, x, y);
  };

  const drawRoomFrame = (
    ctx: CanvasRenderingContext2D,
    img: HTMLImageElement,
    W: number,
    H: number,
    t: number,
    slideIdx: number,
    alpha: number
  ) => {
    ctx.save();
    ctx.globalAlpha = alpha;

    // Luxury Speed-Ramp Curve: smooth acceleration in/out of room cuts, slow buttery glide through the room
    const speedRamp =
      t < 0.14
        ? 0.22 * Math.pow(t / 0.14, 2.2)
        : t > 0.86
        ? 0.78 + 0.22 * (1 - Math.pow((1 - t) / 0.14, 2.2))
        : 0.22 + 0.56 * ((t - 0.14) / 0.72);

    if (panStyle === "cinema_sweep") {
      const moveMode = slideIdx % 3; // 0 = horizontal sweep, 1 = vertical tilt-up + push, 2 = reverse sweep + subtle tilt
      const zoomBoost = moveMode === 1 ? 1.14 + 0.05 * speedRamp : 1.08 + 0.03 * speedRamp;
      const coverScale = Math.max(W / img.width, H / img.height) * zoomBoost;
      const drawW = img.width * coverScale;
      const drawH = img.height * coverScale;
      const maxTravelX = Math.max(0, drawW - W);
      const maxTravelY = Math.max(0, drawH - H);

      let x = (W - drawW) / 2;
      let y = (H - drawH) / 2;

      if (moveMode === 0) {
        x = -maxTravelX * speedRamp;
        y = -maxTravelY * (0.6 - 0.2 * speedRamp);
      } else if (moveMode === 1) {
        x = -maxTravelX * (0.35 + 0.3 * speedRamp);
        y = -maxTravelY * (1 - speedRamp);
      } else {
        x = -maxTravelX * (1 - speedRamp);
        y = -maxTravelY * (0.35 + 0.35 * speedRamp);
      }

      ctx.drawImage(img, x, y, drawW, drawH);

      const topGrad = ctx.createLinearGradient(0, 0, 0, 235);
      topGrad.addColorStop(0, "rgba(0,0,0,0.74)");
      topGrad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = topGrad;
      ctx.fillRect(0, 0, W, 235);

      const botGrad = ctx.createLinearGradient(0, H - 320, 0, H);
      botGrad.addColorStop(0, "rgba(0,0,0,0)");
      botGrad.addColorStop(1, "rgba(0,0,0,0.86)");
      ctx.fillStyle = botGrad;
      ctx.fillRect(0, H - 320, W, 320);

      ctx.restore();
      return;
    }

    // Framed Wide View with blurred backdrop + speed-ramped pan/tilt
    const bgScale = Math.max(W / img.width, H / img.height) * 1.15;
    const bgW = img.width * bgScale;
    const bgH = img.height * bgScale;
    ctx.filter = "blur(22px) brightness(0.42)";
    ctx.drawImage(img, (W - bgW) / 2, (H - bgH) / 2, bgW, bgH);
    ctx.filter = "none";

    const stageX = 28;
    const stageY = 206;
    const stageW = W - 56;
    const stageH = H - 446;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(stageX, stageY, stageW, stageH, 24);
    ctx.clip();

    const isLandscape = img.width > img.height * 1.05;
    const baseScale = isLandscape
      ? Math.max(stageW / img.width, (stageH * 0.78) / img.height)
      : Math.max(stageW / img.width, stageH / img.height);
    const zoom = 1.02 + speedRamp * 0.09;
    const drawW = img.width * baseScale * zoom;
    const drawH = img.height * baseScale * zoom;

    const panDir = slideIdx % 2 === 0 ? 1 : -1;
    const maxPanX = Math.max(0, (drawW - stageW) * 0.5);
    const maxPanY = Math.max(0, (drawH - stageH) * 0.4);
    const offsetX = (stageW - drawW) / 2 + panDir * maxPanX * (speedRamp - 0.5);
    const offsetY = (stageH - drawH) / 2 + (slideIdx % 3 === 1 ? -1 : 1) * maxPanY * (speedRamp - 0.5);

    ctx.fillStyle = "rgba(11,15,23,0.65)";
    ctx.fillRect(stageX, stageY, stageW, stageH);
    ctx.drawImage(img, stageX + offsetX, stageY + offsetY, drawW, drawH);
    ctx.restore();

    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(stageX, stageY, stageW, stageH, 24);
    ctx.stroke();

    ctx.restore();
  };

  const handleGenerate = async () => {
    if (allPhotos.length === 0) {
      setError("Select a listing with uploaded property photos first.");
      return;
    }
    setError("");
    setRendering(true);
    setProgress(5);

    try {
      const [loaded, loadedLogo] = await Promise.all([
        Promise.all(activePhotos.map((p) => loadImgViaProxy(p).catch(() => null))),
        resolvedLogoUrl ? loadImgViaProxy(resolvedLogoUrl).catch(() => null) : Promise.resolve(null),
      ]);

      const validImgs = loaded.filter(Boolean) as HTMLImageElement[];
      if (validImgs.length === 0) {
        throw new Error("Could not load listing photos. Verify the listing has valid photo URLs.");
      }

      const secondsPerPhoto =
        validImgs.length === 1 ? 8 : validImgs.length <= 12 ? 4.3 : validImgs.length <= 25 ? 3.5 : 2.7;
      const transitionSec = validImgs.length > 1 ? 0.45 : 0;
      const totalDurationMs = validImgs.length * secondsPerPhoto * 1000;

      const canvas = canvasRef.current!;
      const W = 720;
      const H = 1280;
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d")!;

      const mimeType = MediaRecorder.isTypeSupported("video/mp4;codecs=avc1")
        ? "video/mp4;codecs=avc1"
        : MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
        ? "video/webm;codecs=vp9"
        : "video/webm";

      const stream = canvas.captureStream(30);
      let audioCtx: AudioContext | null = null;
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioCtx) {
          audioCtx = new AudioCtx();
          const dest = audioCtx.createMediaStreamDestination();
          const master = audioCtx.createGain();
          master.gain.setValueAtTime(0.001, audioCtx.currentTime);
          master.gain.linearRampToValueAtTime(0.14, audioCtx.currentTime + 0.8);
          master.connect(dest);

          const chords = [
            [174.61, 220.0, 261.63, 329.63],
            [130.81, 196.0, 246.94, 329.63],
            [110.0, 164.81, 220.0, 261.63],
            [196.0, 246.94, 293.66, 329.63],
          ];
          const totalDur = Math.max(8, totalDurationMs / 1000 + 1);
          const beatLen = 3.2;
          for (let t0 = 0, idx = 0; t0 < totalDur; t0 += beatLen, idx++) {
            const chord = chords[idx % chords.length];
            const startAt = audioCtx.currentTime + t0;
            for (const freq of chord) {
              const osc = audioCtx.createOscillator();
              const g = audioCtx.createGain();
              const filt = audioCtx.createBiquadFilter();
              osc.type = "triangle";
              osc.frequency.setValueAtTime(freq, startAt);
              filt.type = "lowpass";
              filt.frequency.setValueAtTime(920, startAt);
              g.gain.setValueAtTime(0.001, startAt);
              g.gain.linearRampToValueAtTime(0.18, startAt + 0.55);
              g.gain.exponentialRampToValueAtTime(0.015, startAt + beatLen);
              osc.connect(filt);
              filt.connect(g);
              g.connect(master);
              osc.start(startAt);
              osc.stop(startAt + beatLen + 0.1);
            }
          }
          const audioTrack = dest.stream.getAudioTracks()[0];
          if (audioTrack) stream.addTrack(audioTrack);
        }
      } catch {}

      const durationSecSafe = Math.max(8, totalDurationMs / 1000);
      const targetBitsPerSec = Math.max(
        850_000,
        Math.min(3_200_000, Math.floor((22 * 8 * 1024 * 1024) / durationSecSafe))
      );
      const recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: targetBitsPerSec,
      });

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      const donePromise = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
      });

      const activeRec = fullListing || listing;
      const priceLabel = activeRec?.price
        ? `$${Number(activeRec.price).toLocaleString()}`
        : "FEATURED LISTING";
      const specsLabel = [
        activeRec?.beds ? `${activeRec.beds} Beds` : "",
        activeRec?.baths ? `${activeRec.baths} Baths` : "",
        activeRec?.sqft ? `${Number(activeRec.sqft).toLocaleString()} SqFt` : "",
      ]
        .filter(Boolean)
        .join("  •  ");
      const addressLabel = String(activeRec?.address || "Property Walkthrough").trim();
      const formattedPhone = phone
        ? phone.replace(/\D/g, "").replace(/^1?(\d{3})(\d{3})(\d{4})$/, "$1-$2-$3")
        : "";

      recorder.start();
      const startMs = performance.now();
      const frameIntervalMs = 1000 / 30;

      while (true) {
        const elapsedMs = performance.now() - startMs;
        if (elapsedMs >= totalDurationMs) break;

        const slideDurationMs = secondsPerPhoto * 1000;
        const idx = Math.min(
          validImgs.length - 1,
          Math.floor(elapsedMs / slideDurationMs)
        );
        const slideElapsedSec = (elapsedMs - idx * slideDurationMs) / 1000;
        const t = Math.min(1, Math.max(0, slideElapsedSec / secondsPerPhoto));

        ctx.fillStyle = "#0b0f17";
        ctx.fillRect(0, 0, W, H);

        drawRoomFrame(ctx, validImgs[idx], W, H, t, idx, 1);

        if (
          transitionSec > 0 &&
          idx < validImgs.length - 1 &&
          secondsPerPhoto - slideElapsedSec <= transitionSec
        ) {
          const fadeAlpha =
            1 - Math.max(0, (secondsPerPhoto - slideElapsedSec) / transitionSec);
          drawRoomFrame(ctx, validImgs[idx + 1], W, H, 0, idx + 1, fadeAlpha);
        }

        // Top-Left Price Badge
        ctx.fillStyle = "#10b981";
        ctx.beginPath();
        ctx.roundRect(36, 46, 290, 58, 14);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        drawFittedText(ctx, priceLabel, 56, 86, 250, 32, 22, "bold");

        // Specs Pill (Beds • Baths • SqFt)
        if (specsLabel) {
          ctx.fillStyle = "rgba(15,23,42,0.84)";
          ctx.beginPath();
          ctx.roundRect(36, 118, W - 72, 48, 12);
          ctx.fill();
          ctx.fillStyle = "#e2e8f0";
          drawFittedText(ctx, specsLabel, 56, 150, W - 112, 23, 17, "bold");
        }

        // Full Address + Complete 5-Digit ZIP Code (Auto-fitted so ZIP is never cut off!)
        ctx.save();
        ctx.shadowColor = "rgba(0,0,0,0.85)";
        ctx.shadowBlur = 8;
        ctx.fillStyle = "#ffffff";
        drawFittedText(ctx, addressLabel, 40, H - 174, W - 80, 27, 17, "bold");
        ctx.restore();

        // Bottom Agent & Brokerage Card (with optional mini logo emblem on the right)
        ctx.fillStyle = "rgba(15,23,42,0.9)";
        ctx.beginPath();
        ctx.roundRect(36, H - 152, W - 72, 108, 18);
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.2)";
        ctx.lineWidth = 2;
        ctx.stroke();

        const footerTextMaxW = loadedLogo ? W - 210 : W - 124;

        ctx.fillStyle = "#ffffff";
        drawFittedText(ctx, agentName, 60, H - 104, footerTextMaxW, 26, 18, "bold");

        ctx.fillStyle = "#34d399";
        const contactLine = `${brokerage}${formattedPhone ? `  •  📞 ${formattedPhone}` : ""}`;
        drawFittedText(ctx, contactLine, 60, H - 68, footerTextMaxW, 21, 15, "600");

        if (loadedLogo && loadedLogo.width > 0 && loadedLogo.height > 0) {
          const fMaxW = 92;
          const fMaxH = 56;
          const fScale = Math.min(fMaxW / loadedLogo.width, fMaxH / loadedLogo.height);
          const fw = Math.round(loadedLogo.width * fScale);
          const fh = Math.round(loadedLogo.height * fScale);
          const fx = W - 56 - fw - 12;
          const fy = H - 152 + (108 - fh) / 2;
          ctx.fillStyle = "rgba(255,255,255,0.95)";
          ctx.beginPath();
          ctx.roundRect(fx - 8, fy - 6, fw + 16, fh + 12, 10);
          ctx.fill();
          ctx.drawImage(loadedLogo, fx, fy, fw, fh);
        }

        setProgress(
          Math.min(88, Math.round((elapsedMs / totalDurationMs) * 82) + 6)
        );
        await new Promise((r) => setTimeout(r, frameIntervalMs));
      }

      recorder.stop();
      if (audioCtx) {
        audioCtx.close().catch(() => {});
      }
      const blob = await donePromise;
      setProgress(93);

      const ext = mimeType.includes("mp4") ? "mp4" : "webm";
      const filePath = `${tenantId}/social-media/walkthrough-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("branding")
        .upload(filePath, blob, {
          contentType: mimeType,
          cacheControl: "31536000",
          upsert: true,
        });

      if (upErr) throw new Error(upErr.message);

      const { data: pub } = supabase.storage
        .from("branding")
        .getPublicUrl(filePath);

      setProgress(100);
      if (pub?.publicUrl) {
        onVideoReady(pub.publicUrl);
        onClose();
      }
    } catch (err: any) {
      setError(err?.message || "Could not generate panning video.");
    } finally {
      setRendering(false);
    }
  };

  const perPhotoSec =
    allPhotos.length <= 1 ? 8 : allPhotos.length <= 12 ? 4.3 : allPhotos.length <= 25 ? 3.5 : 2.7;
  const estSeconds = allPhotos.length <= 1 ? 7 : Math.round(allPhotos.length * perPhotoSec);

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-[#1A1D1F] border border-gray-700 rounded-2xl w-full max-w-md p-6 text-white space-y-4">
        <div className="flex items-center justify-between border-b border-gray-800 pb-3">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <Film className="text-emerald-400" size={16} />
            <span>Multi-Room Listing Walkthrough (9:16)</span>
          </h3>
          <button
            type="button"
            disabled={rendering}
            onClick={onClose}
            className="text-gray-400 hover:text-white cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <p className="text-xs text-gray-300 leading-relaxed">
          {loadingPhotos ? (
            "Loading all uploaded listing photos..."
          ) : (
            <>
              Creates a smooth <strong>~{estSeconds}s multi-room walkthrough</strong>{" "}
              across <strong>{allPhotos.length} listing photo(s)</strong> with
              speed-ramped tilt-ups &amp; sweeps, ambient music, your{" "}
              <strong>Settings Logo, Full Address + ZIP &amp; Agent Contact</strong>.
            </>
          )}
        </p>

                  {allPhotos.length > 1 && (
            <div className="bg-[#111315] border border-gray-800 rounded-xl p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-gray-200">
                  Select Photos for Walkthrough ({activePhotos.length} of {allPhotos.length} selected)
                </span>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setSelectedPhotoUrls(allPhotos.slice(0, 12))}
                    className="px-2 py-0.5 rounded bg-gray-800 hover:bg-gray-700 text-gray-200 cursor-pointer"
                  >
                    Top 12
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedPhotoUrls(allPhotos)}
                    className="px-2 py-0.5 rounded bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 cursor-pointer"
                  >
                    Select All ({allPhotos.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedPhotoUrls(allPhotos.slice(0, 1))}
                    className="px-2 py-0.5 rounded bg-gray-800 hover:bg-gray-700 text-gray-400 cursor-pointer"
                  >
                    Reset
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-5 sm:grid-cols-6 gap-1.5 max-h-36 overflow-y-auto pr-1">
                {allPhotos.map((url, idx) => {
                  const checked = selectedPhotoUrls.includes(url);
                  return (
                    <button
                      key={`${url}-${idx}`}
                      type="button"
                      onClick={() => {
                        setSelectedPhotoUrls((prev) =>
                          prev.includes(url)
                            ? prev.length > 1
                              ? prev.filter((u) => u !== url)
                              : prev
                            : [...prev, url]
                        );
                      }}
                      className={`relative aspect-square rounded-lg overflow-hidden border-2 cursor-pointer transition ${
                        checked ? "border-emerald-400 opacity-100" : "border-gray-800 opacity-45 hover:opacity-80"
                      }`}
                    >
                      <img src={url} alt={`Photo ${idx + 1}`} className="w-full h-full object-cover" />
                      <span
                        className={`absolute top-1 right-1 w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center ${
                          checked ? "bg-emerald-500 text-white" : "bg-black/70 text-gray-300"
                        }`}
                      >
                        {checked ? "✓" : idx + 1}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {error && (
          <div className="bg-red-500/15 border border-red-500/40 text-red-300 text-xs px-3 py-2 rounded-lg">
            {error}
          </div>
        )}

        {rendering && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-[11px] text-emerald-300">
              <span>
                Stitching {allPhotos.length} room(s) into HD walkthrough...
              </span>
              <span>{progress}%</span>
            </div>
            <div className="w-full h-2 bg-gray-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <label className="block text-[11px] font-semibold text-gray-300">
            Camera Pan Style
          </label>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <button
              type="button"
              disabled={rendering}
              onClick={() => setPanStyle("cinema_sweep")}
              className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                panStyle === "cinema_sweep"
                  ? "bg-emerald-600/20 border-emerald-400 text-white"
                  : "bg-[#111315] border-gray-700 text-gray-300 hover:border-gray-500"
              }`}
            >
              <div className="font-semibold">🎬 Full-Screen Cinema Pan</div>
              <div className="text-[10px] text-gray-400 mt-0.5">
                Edge-to-edge 9:16 sweeps &amp; vertical tilt-ups
              </div>
            </button>
            <button
              type="button"
              disabled={rendering}
              onClick={() => setPanStyle("framed_showcase")}
              className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                panStyle === "framed_showcase"
                  ? "bg-emerald-600/20 border-emerald-400 text-white"
                  : "bg-[#111315] border-gray-700 text-gray-300 hover:border-gray-500"
              }`}
            >
              <div className="font-semibold">🖼️ Framed Wide View</div>
              <div className="text-[10px] text-gray-400 mt-0.5">
                Full wide-angle photo centered over blurred backdrop
              </div>
            </button>
          </div>
        </div>

        <canvas ref={canvasRef} className="hidden" />

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={rendering}
            onClick={onClose}
            className="px-4 py-2 text-xs text-gray-400 hover:text-white cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={rendering || loadingPhotos || allPhotos.length === 0}
            onClick={handleGenerate}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {rendering ? (
              <Loader2 className="animate-spin" size={14} />
            ) : (
              <CheckCircle2 size={14} />
            )}
            <span>
              {rendering
                ? "Rendering Walkthrough..."
                : `Generate ${allPhotos.length}-Photo Walkthrough`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
"use client";

import { useState, useRef } from "react";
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
  onVideoReady: (publicUrl: string) => void;
}

export default function ListingPanningVideoModal({
  open,
  onClose,
  tenantId,
  listing,
  agentName,
  brokerage,
  phone,
  onVideoReady,
}: ListingPanningVideoModalProps) {
  const supabase = createClient();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");

  if (!open) return null;

  const photos: string[] = Array.from(
    new Set(
      [
        listing?.image_url,
        ...(Array.isArray(listing?.gallery_urls) ? listing.gallery_urls : []),
        ...(Array.isArray(listing?.photos) ? listing.photos : []),
      ].filter((u) => typeof u === "string" && /^https?:\/\//i.test(u))
    )
  ).slice(0, 6);

  const loadImg = (src: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Could not load photo: ${src}`));
      img.src = src;
    });

  const handleGenerate = async () => {
    if (photos.length === 0) {
      setError("Select a listing with at least one photo first.");
      return;
    }
    setError("");
    setRendering(true);
    setProgress(5);

    try {
      const loaded = await Promise.all(
        photos.map((p) => loadImg(p).catch(() => null))
      );
      const validImgs = loaded.filter(Boolean) as HTMLImageElement[];
      if (validImgs.length === 0) {
        throw new Error(
          "Listing photos blocked CORS canvas export. Upload photos to your OperReach listing first."
        );
      }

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
      const recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: 3_500_000,
      });

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      const donePromise = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
      });

      recorder.start();

      const fps = 30;
      const secondsPerPhoto = 3;
      const framesPerPhoto = fps * secondsPerPhoto;
      const totalFrames = validImgs.length * framesPerPhoto;

      const priceLabel = listing?.price
        ? `$${Number(listing.price).toLocaleString()}`
        : "FEATURED LISTING";
      const specsLabel = [
        listing?.beds ? `${listing.beds} Beds` : "",
        listing?.baths ? `${listing.baths} Baths` : "",
        listing?.sqft ? `${Number(listing.sqft).toLocaleString()} SqFt` : "",
      ]
        .filter(Boolean)
        .join("  •  ");
      const addressLabel = listing?.address || "Property Walkthrough";

      let frameIndex = 0;
      for (let i = 0; i < validImgs.length; i++) {
        const img = validImgs[i];
        const panLeft = i % 2 === 0;

        for (let f = 0; f < framesPerPhoto; f++) {
          const t = f / framesPerPhoto;
          const zoom = 1.08 + t * 0.14;
          const scale = Math.max(W / img.width, H / img.height) * zoom;
          const drawW = img.width * scale;
          const drawH = img.height * scale;
          const maxShiftX = Math.max(0, drawW - W);
          const x = panLeft ? -maxShiftX * t : -maxShiftX * (1 - t);
          const y = -(drawH - H) / 2;

          ctx.fillStyle = "#0b0f17";
          ctx.fillRect(0, 0, W, H);
          ctx.drawImage(img, x, y, drawW, drawH);

          const topGrad = ctx.createLinearGradient(0, 0, 0, 260);
          topGrad.addColorStop(0, "rgba(0,0,0,0.75)");
          topGrad.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = topGrad;
          ctx.fillRect(0, 0, W, 260);

          const botGrad = ctx.createLinearGradient(0, H - 360, 0, H);
          botGrad.addColorStop(0, "rgba(0,0,0,0)");
          botGrad.addColorStop(1, "rgba(0,0,0,0.88)");
          ctx.fillStyle = botGrad;
          ctx.fillRect(0, H - 360, W, 360);

          ctx.fillStyle = "#10b981";
          ctx.beginPath();
          ctx.roundRect(40, 56, 300, 62, 16);
          ctx.fill();
          ctx.fillStyle = "#ffffff";
          ctx.font = "bold 34px sans-serif";
          ctx.fillText(priceLabel, 64, 98);

          if (specsLabel) {
            ctx.fillStyle = "rgba(15,23,42,0.78)";
            ctx.beginPath();
            ctx.roundRect(40, 132, W - 80, 48, 12);
            ctx.fill();
            ctx.fillStyle = "#e2e8f0";
            ctx.font = "bold 24px sans-serif";
            ctx.fillText(specsLabel, 60, 164);
          }

          ctx.fillStyle = "#ffffff";
          ctx.font = "bold 32px sans-serif";
          ctx.fillText(addressLabel.slice(0, 36), 44, H - 190);

          ctx.fillStyle = "rgba(15,23,42,0.85)";
          ctx.beginPath();
          ctx.roundRect(40, H - 160, W - 80, 112, 20);
          ctx.fill();
          ctx.strokeStyle = "rgba(255,255,255,0.22)";
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.fillStyle = "#ffffff";
          ctx.font = "bold 28px sans-serif";
          ctx.fillText(agentName, 68, H - 110);

          ctx.fillStyle = "#34d399";
          ctx.font = "600 22px sans-serif";
          ctx.fillText(
            `${brokerage}${phone ? `  •  ${phone}` : ""}`.slice(0, 44),
            68,
            H - 72
          );

          frameIndex++;
          if (frameIndex % 5 === 0) {
            setProgress(
              Math.min(85, Math.round((frameIndex / totalFrames) * 80) + 5)
            );
          }
          await new Promise((r) => setTimeout(r, 1000 / fps));
        }
      }

      recorder.stop();
      const blob = await donePromise;
      setProgress(90);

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

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-[#1A1D1F] border border-gray-700 rounded-2xl w-full max-w-md p-6 text-white space-y-4">
        <div className="flex items-center justify-between border-b border-gray-800 pb-3">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <Film className="text-emerald-400" size={16}/>
            <span>Free Panning Listing Walkthrough (9:16)</span>
          </h3>
          <button
            type="button"
            disabled={rendering}
            onClick={onClose}
            className="text-gray-400 hover:text-white cursor-pointer"
          >
            <X size={16}/>
          </button>
        </div>

        <p className="text-xs text-gray-300 leading-relaxed">
          Creates a smooth Ken Burns panning walkthrough from{" "}
          <strong>{photos.length} listing photo(s)</strong> stamped with{" "}
          <strong>Price, Beds, Baths, Address &amp; your Agent Contact</strong>{" "}
          — ready for TikTok, YouTube Shorts, Reels &amp; Facebook.
        </p>

        {error && (
          <div className="bg-red-500/15 border border-red-500/40 text-red-300 text-xs px-3 py-2 rounded-lg">
            {error}
          </div>
        )}

        {rendering && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-[11px] text-emerald-300">
              <span>Rendering HD vertical walkthrough...</span>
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
            disabled={rendering || photos.length === 0}
            onClick={handleGenerate}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {rendering ? (
              <Loader2 className="animate-spin" size={14}/>
            ) : (
              <CheckCircle2 size={14}/>
            )}
            <span>{rendering ? "Generating..." : "Generate Walkthrough"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}


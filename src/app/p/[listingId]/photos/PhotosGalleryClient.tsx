"use client";

import { useEffect, useMemo, useState } from "react";
import { Phone, MessageSquare, BedDouble, Bath, Maximize2, X, MapPin, Calendar } from "lucide-react";

export default function PhotosGalleryClient({
  listing,
  tenant,
}: {
  listing: any;
  tenant: any;
}) {
  const [activePhoto, setActivePhoto] = useState<string | null>(null);

  const photos = useMemo(() => {
    const list: string[] = [];
    if (Array.isArray(listing?.image_urls)) {
      for (const u of listing.image_urls) {
        if (typeof u === "string" && u.trim() && !list.includes(u.trim())) {
          list.push(u.trim());
        }
      }
    }
    if (typeof listing?.image_url === "string" && listing.image_url.trim()) {
      const hero = listing.image_url.trim();
      if (!list.includes(hero)) list.unshift(hero);
    }
    return list;
  }, [listing]);

  useEffect(() => {
    if (!listing?.id) return;
    try {
      const leadId =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search).get("lead") || ""
          : "";
      const key = `operreach_photos_viewed_${listing.id}_${leadId || "anon"}`;
      if (sessionStorage.getItem(key) === "1") return;
      sessionStorage.setItem(key, "1");

      fetch("/api/listings/track-view", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          listingId: listing.id,
          leadId: leadId || undefined,
        }),
      }).catch(() => {});
    } catch {}
  }, [listing?.id]);

  const agentName = tenant?.agent_name || "Your Local Agent";
  const brokerage = tenant?.brokerage || tenant?.name || "";
  const agentPhone =
    tenant?.business_phone ||
    tenant?.agent_phone ||
    tenant?.twilio_phone_number ||
    tenant?.mainline_phone_number ||
    "";
  const cleanPhone = String(agentPhone).replace(/[^\d+]/g, "");
  const headshot =
    tenant?.agent_headshot_url || tenant?.headshot_url || tenant?.avatar_url || "";
  const priceText = Number(listing?.price || 0) > 0
    ? `$${Number(listing.price).toLocaleString()}`
    : "Price Upon Request";

  const smsTourBody = encodeURIComponent(
    `Hi ${agentName.split(" ")[0]}, I just looked through the photos of ${listing?.address || "this property"} and would love to schedule a tour or ask a quick question.`
  );

  return (
    <div className="min-h-screen bg-[#0F1113] text-white pb-28">
      {/* Compact Property Header */}
      <header className="sticky top-0 z-20 bg-[#0F1113]/95 backdrop-blur border-b border-gray-800 px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-lg font-bold text-white leading-tight">
              {priceText}
            </div>
            <div className="text-xs text-gray-300 flex items-center gap-1 truncate">
              <MapPin size={12} className="text-emerald-400 shrink-0" />
              <span className="truncate">{listing?.address || "Property Photos"}</span>
            </div>
          </div>
          <div className="flex items-center gap-2.5 text-xs text-gray-300 shrink-0">
            {listing?.beds ? (
              <span className="inline-flex items-center gap-1 bg-[#1C2023] px-2 py-1 rounded-md border border-gray-800">
                <BedDouble size={13} className="text-emerald-400" /> {listing.beds}
              </span>
            ) : null}
            {listing?.baths ? (
              <span className="inline-flex items-center gap-1 bg-[#1C2023] px-2 py-1 rounded-md border border-gray-800">
                <Bath size={13} className="text-emerald-400" /> {listing.baths}
              </span>
            ) : null}
            {listing?.sqft ? (
              <span className="hidden sm:inline-flex items-center gap-1 bg-[#1C2023] px-2 py-1 rounded-md border border-gray-800">
                <Maximize2 size={12} className="text-emerald-400" /> {Number(listing.sqft).toLocaleString()} sqft
              </span>
            ) : null}
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 pt-4 space-y-6">
        {/* Unlocked Photo Gallery */}
        {photos.length === 0 ? (
          <div className="bg-[#1C2023] border border-gray-800 rounded-xl p-10 text-center text-sm text-gray-400">
            No photos uploaded for this property yet. Reach out below for the latest media.
          </div>
        ) : (
          <div className="space-y-3">
            <div className="text-xs text-gray-400 font-medium">
              {photos.length} {photos.length === 1 ? "Photo" : "Photos"} &bull; Tap any photo to view full screen
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {photos.map((url, idx) => (
                <button
                  key={`${url}-${idx}`}
                  type="button"
                  onClick={() => setActivePhoto(url)}
                  className={`relative overflow-hidden rounded-xl border border-gray-800 bg-[#1C2023] cursor-pointer group ${
                    idx === 0 ? "sm:col-span-2 aspect-[16/10]" : "aspect-[4/3]"
                  }`}
                >
                  <img
                    src={url}
                    alt={`${listing?.address || "Property"} photo ${idx + 1}`}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                    loading={idx < 2 ? "eager" : "lazy"}
                  />
                  <span className="absolute bottom-2 right-2 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-black/65 text-white">
                    {idx + 1} / {photos.length}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Agent Contact Card */}
        <section className="bg-[#1C2023] border border-gray-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-4">
            {headshot ? (
              <img
                src={headshot}
                alt={agentName}
                className="w-16 h-16 rounded-full object-cover ring-2 ring-emerald-500/40 shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-full bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-xl font-bold text-emerald-300 shrink-0">
                {agentName.charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-base font-bold text-white truncate">{agentName}</div>
              {brokerage ? (
                <div className="text-xs text-gray-400 truncate">{brokerage}</div>
              ) : null}
              {agentPhone ? (
                <div className="text-xs text-emerald-400 font-semibold mt-0.5">
                  {agentPhone}
                </div>
              ) : null}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {cleanPhone ? (
              <>
                <a
                  href={`tel:${cleanPhone}`}
                  className="flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition"
                >
                  <Phone size={16} /> Call Agent
                </a>
                <a
                  href={`sms:${cleanPhone}?body=${smsTourBody}`}
                  className="flex items-center justify-center gap-2 py-3 rounded-xl bg-[#2A2F34] hover:bg-[#343A40] border border-gray-700 text-white text-sm font-semibold transition"
                >
                  <MessageSquare size={16} /> Text Agent
                </a>
              </>
            ) : null}
          </div>
        </section>

        {listing?.is_borrowed && listing?.courtesy_of ? (
          <p className="text-[11px] text-gray-500 text-center">
            Listing courtesy of {listing.courtesy_of}
          </p>
        ) : null}
      </main>

      {/* Sticky Bottom CTA */}
      {cleanPhone ? (
        <div className="fixed bottom-0 inset-x-0 z-20 bg-[#0F1113]/95 backdrop-blur border-t border-gray-800 px-4 py-3">
          <div className="max-w-3xl mx-auto">
            <a
              href={`sms:${cleanPhone}?body=${smsTourBody}`}
              className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm shadow-lg transition"
            >
              <Calendar size={16} /> Schedule a Private Tour or Ask a Question
            </a>
          </div>
        </div>
      ) : null}

      {/* Fullscreen Lightbox */}
      {activePhoto ? (
        <div
          className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-4"
          onClick={() => setActivePhoto(null)}
        >
          <button
            type="button"
            onClick={() => setActivePhoto(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white"
            aria-label="Close photo"
          >
            <X size={20} />
          </button>
          <img
            src={activePhoto}
            alt="Full screen property view"
            className="max-w-full max-h-[90vh] object-contain rounded-lg"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      ) : null}
    </div>
  );
}
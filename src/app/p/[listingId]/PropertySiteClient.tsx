"use client";

import { useState } from "react";
import {
  BedDouble,
  Bath,
  Maximize2,
  Calendar,
  MapPin,
  Wrench,
  Lock,
  CheckCircle2,
  Phone,
  Sparkles,
  Loader2,
  Building2,
} from "lucide-react";
import { matchBrokeragePreset } from "@/lib/brokeragePresets";

export default function PropertySiteClient({
  listing,
  tenant,
}: {
  listing: any;
  tenant: any;
}) {
  const preset = matchBrokeragePreset(tenant?.brokerage || tenant?.name);
  const brandColor = tenant?.brand_color || preset.primaryColor || "#22c55e";

  const photos: string[] = Array.isArray(listing.image_urls) && listing.image_urls.length > 0
    ? listing.image_urls
    : listing.image_url
    ? [listing.image_url]
    : [];

  const [galleryUnlocked, setGalleryUnlocked] = useState(photos.length <= 1);
  const [submitting, setSubmitting] = useState(false);
  const [submittedMsg, setSubmittedMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const [form, setForm] = useState({
    fullName: "",
    phone: "",
    email: "",
    tourType: "In-Person Tour",
    preferredDate: "",
    preferredTime: "Afternoon (12pm - 4pm)",
  });

  const handleSubmit = async (
    e: React.FormEvent,
    requestType: "tour" | "photos"
  ) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg("");
    setSubmittedMsg("");

    try {
      const res = await fetch("/api/p/tour", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          listingId: listing.id,
          tenantId: listing.tenant_id || tenant?.id || null,
          address: listing.address,
          requestType,
          ...form,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not submit request.");

      setGalleryUnlocked(true);
      setSubmittedMsg(
        requestType === "tour"
          ? "Tour request received! Our team will text/call you shortly to confirm your private showing."
          : "All interior photos unlocked below!"
      );
    } catch (err: any) {
      setErrorMsg(err.message || "Submission failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const agentName = tenant?.agent_name || "Listing Specialist";
  const brokerageName = tenant?.brokerage || tenant?.name || preset.name;
  const displayPhone =
    tenant?.mainline_phone_number ||
    tenant?.agent_transfer_phone ||
    tenant?.retell_from_number ||
    "";

  const mechanics = [
    { label: "Roof", value: listing.roof_age },
    { label: "HVAC", value: listing.hvac_age },
    { label: "Water Heater", value: listing.water_heater_age },
    { label: "Electrical", value: listing.electrical_panel },
    { label: "Plumbing", value: listing.plumbing_type },
    { label: "HOA / CDD", value: listing.hoa_cdd_notes },
  ].filter((m) => Boolean(m.value));

  return (
    <div className="min-h-screen bg-[#0D0F12] text-white">
      {/* Top Brokerage Bar */}
      <header className="border-b border-white/10 bg-[#111317]/90 backdrop-blur sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-5 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {tenant?.brokerage_logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={tenant.brokerage_logo_url}
                alt={brokerageName}
                className="h-9 w-auto object-contain rounded"
              />
            ) : (
              <div
                style={{ backgroundColor: brandColor }}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-white font-bold text-sm shrink-0"
              >
                <Building2 size={18} />
              </div>
            )}
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">{agentName}</div>
              <div className="text-[11px] text-gray-400 truncate">
                {brokerageName}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {displayPhone && (
              <a
                href={`tel:${displayPhone}`}
                className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-gray-200 hover:text-white px-3 py-2 rounded-lg bg-white/5 border border-white/10"
              >
                <Phone size={13} />
                <span>{displayPhone}</span>
              </a>
            )}
            <a
              href="#schedule-tour"
              style={{ backgroundColor: brandColor }}
              className="px-4 py-2 rounded-lg text-xs font-semibold text-white hover:opacity-90 transition"
            >
              Schedule a Tour
            </a>
          </div>
        </div>
      </header>

      {/* Full-Bleed Hero */}
      <section className="relative h-[58vh] min-h-[400px] w-full bg-[#16191F] overflow-hidden">
        {photos[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photos[0]}
            alt={listing.address}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-gray-600 text-sm">
            Property Hero Photo
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0D0F12] via-[#0D0F12]/40 to-transparent" />

        <div className="absolute bottom-0 inset-x-0 max-w-6xl mx-auto px-5 pb-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-2">
              <span
                style={{ backgroundColor: brandColor }}
                className="inline-block text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full text-white"
              >
                {listing.status || "For Sale"}
              </span>
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">
                {listing.address}
              </h1>
              <div className="flex flex-wrap items-center gap-4 text-sm text-gray-200">
                <span className="inline-flex items-center gap-1.5">
                  <BedDouble size={16} /> {listing.beds || 0} Beds
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Bath size={16} /> {listing.baths || 0} Baths
                </span>
                {Number(listing.sqft) > 0 && (
                  <span className="inline-flex items-center gap-1.5">
                    <Maximize2 size={15} /> {Number(listing.sqft).toLocaleString()} SqFt
                  </span>
                )}
                {listing.year_built && <span>Built {listing.year_built}</span>}
              </div>
            </div>

            <div className="text-3xl sm:text-4xl font-extrabold text-white">
              ${Number(listing.price || 0).toLocaleString()}
            </div>
          </div>
        </div>
      </section>

      {/* Main Content + Sticky Schedule-a-Tour Widget */}
      <main className="max-w-6xl mx-auto px-5 py-10 grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-8">
          {/* Property Overview */}
          <div className="bg-[#16191F] border border-white/10 rounded-2xl p-6 space-y-3">
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <MapPin size={18} style={{ color: brandColor }} />
              <span>Property Overview</span>
            </h2>
            <p className="text-sm text-gray-300 leading-relaxed whitespace-pre-line">
              {listing.description ||
                `Welcome to ${listing.address}. Contact ${agentName} with ${brokerageName} today to schedule your private tour or request full property disclosures.`}
            </p>
          </div>

          {/* 4-Point Mechanics Highlights */}
          {mechanics.length > 0 && (
            <div className="bg-[#16191F] border border-white/10 rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Wrench size={18} style={{ color: brandColor }} />
                <h2 className="text-lg font-semibold">
                  4-Point Mechanics &amp; Property Highlights
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {mechanics.map((m) => (
                  <div
                    key={m.label}
                    className="bg-[#0D0F12] border border-white/10 rounded-xl p-3.5"
                  >
                    <div className="text-[11px] uppercase tracking-wider text-gray-400">
                      {m.label}
                    </div>
                    <div className="text-sm font-semibold text-white mt-0.5">
                      {m.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Photo Gallery with Lead-Unlock Gate */}
          {photos.length > 1 && (
            <div className="bg-[#16191F] border border-white/10 rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">
                  Interior Photo Gallery ({photos.length} Photos)
                </h2>
                {!galleryUnlocked && (
                  <span className="text-xs text-amber-400 inline-flex items-center gap-1">
                    <Lock size={13} /> Locked
                  </span>
                )}
              </div>

              <div className="relative">
                <div
                  className={`grid grid-cols-2 gap-3 ${
                    !galleryUnlocked ? "blur-md select-none pointer-events-none opacity-60" : ""
                  }`}
                >
                  {photos.slice(1).map((url, idx) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={idx}
                      src={url}
                      alt={`${listing.address} photo ${idx + 2}`}
                      className="w-full h-48 object-cover rounded-xl"
                    />
                  ))}
                </div>

                {!galleryUnlocked && (
                  <div className="absolute inset-0 flex items-center justify-center p-4">
                    <div className="bg-[#0D0F12]/95 border border-white/15 rounded-2xl p-5 max-w-sm text-center space-y-3 shadow-2xl">
                      <Lock size={22} className="mx-auto text-amber-400" />
                      <div className="text-sm font-semibold">
                        Unlock All {photos.length} Interior Photos
                      </div>
                      <p className="text-xs text-gray-400">
                        Enter your info in the tour form to instantly unlock the full photo gallery and price sheet.
                      </p>
                      <a
                        href="#schedule-tour"
                        style={{ backgroundColor: brandColor }}
                        className="inline-block px-4 py-2 rounded-lg text-xs font-semibold text-white"
                      >
                        Unlock Photos Now →
                      </a>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right: Sticky Schedule-a-Tour Widget */}
        <aside id="schedule-tour" className="lg:sticky lg:top-24 h-fit">
          <div className="bg-[#16191F] border border-white/10 rounded-2xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2">
              <Calendar size={18} style={{ color: brandColor }} />
              <h2 className="text-lg font-semibold">Schedule a Private Tour</h2>
            </div>
            <p className="text-xs text-gray-400">
              Tour in person or via live video with {agentName} ({brokerageName}).
            </p>

            {errorMsg && (
              <div className="bg-red-500/15 border border-red-500/40 text-red-300 text-xs p-3 rounded-xl">
                {errorMsg}
              </div>
            )}

            {submittedMsg ? (
              <div className="bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs p-4 rounded-xl space-y-2">
                <div className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 size={16} />
                  <span>Request Confirmed!</span>
                </div>
                <p>{submittedMsg}</p>
              </div>
            ) : (
              <form
                onSubmit={(e) => handleSubmit(e, "tour")}
                className="space-y-3 text-xs"
              >
                <div className="grid grid-cols-2 gap-2">
                  {["In-Person Tour", "Live Video Tour"].map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setForm({ ...form, tourType: type })}
                      style={
                        form.tourType === type
                          ? { backgroundColor: brandColor, borderColor: brandColor }
                          : undefined
                      }
                      className={`py-2 rounded-lg font-semibold border cursor-pointer transition ${
                        form.tourType === type
                          ? "text-white"
                          : "bg-[#0D0F12] border-white/10 text-gray-400"
                      }`}
                    >
                      {type}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={form.preferredDate}
                    onChange={(e) =>
                      setForm({ ...form, preferredDate: e.target.value })
                    }
                    className="bg-[#0D0F12] border border-white/10 rounded-lg px-3 py-2 text-white outline-none"
                  />
                  <select
                    value={form.preferredTime}
                    onChange={(e) =>
                      setForm({ ...form, preferredTime: e.target.value })
                    }
                    className="bg-[#0D0F12] border border-white/10 rounded-lg px-2.5 py-2 text-white outline-none"
                  >
                    <option>Morning (9am - 12pm)</option>
                    <option>Afternoon (12pm - 4pm)</option>
                    <option>Evening (4pm - 7pm)</option>
                  </select>
                </div>

                <input
                  type="text"
                  required
                  placeholder="Your Full Name *"
                  value={form.fullName}
                  onChange={(e) =>
                    setForm({ ...form, fullName: e.target.value })
                  }
                  className="w-full bg-[#0D0F12] border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none"
                />
                <input
                  type="tel"
                  required
                  placeholder="Mobile Phone *"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full bg-[#0D0F12] border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none"
                />
                <input
                  type="email"
                  placeholder="Email Address"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full bg-[#0D0F12] border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none"
                />

                <button
                  type="submit"
                  disabled={submitting}
                  style={{ backgroundColor: brandColor }}
                  className="w-full py-3 rounded-xl text-white font-semibold text-sm inline-flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-50 cursor-pointer transition"
                >
                  {submitting ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Sparkles size={15} />
                  )}
                  <span>
                    {submitting ? "Booking..." : "Request Tour & Unlock Photos"}
                  </span>
                </button>
              </form>
            )}
          </div>
        </aside>
      </main>
    </div>
  );
}
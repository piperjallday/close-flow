"use client";

import { useState, useEffect, useMemo } from "react";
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
  X,
  ChevronLeft,
  ChevronRight,
  Bell,
  Printer,
  GraduationCap,
  FileText,
  ExternalLink,
  Share2,
  Mail,
  Clock,
  Home,
} from "lucide-react";
import { matchBrokeragePreset } from "@/lib/brokeragePresets";

function getLocalDateString(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDayPill(offsetDays: number): {
  weekday: string;
  monthDay: string;
  iso: string;
} {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return {
    weekday: d.toLocaleDateString("en-US", { weekday: "short" }),
    monthDay: d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    }),
    iso: getLocalDateString(offsetDays),
  };
}

const HOURLY_SLOTS = [
  "9:00 AM",
  "10:00 AM",
  "11:00 AM",
  "12:00 PM",
  "1:00 PM",
  "2:00 PM",
  "3:00 PM",
  "4:00 PM",
  "5:00 PM",
  "6:00 PM",
];

type CaptureModalMode =
  | null
  | {
      title: string;
      subtitle: string;
      cta: string;
      tag: string;
    };

export default function PropertySiteClient({
  listing,
  tenant,
}: {
  listing: any;
  tenant: any;
}) {
  const preset = matchBrokeragePreset(tenant?.brokerage || tenant?.name);
  const brandColor = tenant?.brand_color || preset.primaryColor || "#dc2626";
  const themeMode: "light" | "dark" =
    tenant?.theme_mode === "dark" ? "dark" : "light";
  const isLight = themeMode === "light";

  const showCourtesyCredit = Boolean(
    listing?.is_borrowed && String(listing?.courtesy_of || "").trim()
  );
  const courtesyText = String(listing?.courtesy_of || "").trim();

  const photos: string[] =
    Array.isArray(listing.image_urls) && listing.image_urls.length > 0
      ? listing.image_urls
      : listing.image_url
      ? [listing.image_url]
      : [];

  const [galleryUnlocked, setGalleryUnlocked] = useState(photos.length <= 1);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedMsg, setSubmittedMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [shareCopied, setShareCopied] = useState(false);

  // Follow Home / Contact Agent / Resource Download Modal
  const [captureModal, setCaptureModal] = useState<CaptureModalMode>(null);
  const [modalForm, setModalForm] = useState({
    fullName: "",
    phone: "",
    email: "",
    notes: "",
  });
  const [modalSubmitting, setModalSubmitting] = useState(false);
  const [modalSuccess, setModalSuccess] = useState("");
  const [modalError, setModalError] = useState("");

  // Map & Nearby Amenity Filter State
  const [mapFilter, setMapFilter] = useState<string>("");

  const day1 = useMemo(() => formatDayPill(1), []);
  const day2 = useMemo(() => formatDayPill(2), []);
  const day3 = useMemo(() => formatDayPill(3), []);

  const [selectedDateMode, setSelectedDateMode] = useState<
    "ASAP" | "DAY1" | "DAY2" | "CUSTOM"
  >("ASAP");

  const [form, setForm] = useState({
    fullName: "",
    phone: "",
    email: "",
    tourType: "In-Person",
    preferredDate: "",
    preferredTime: "10:00 AM",
  });

  useEffect(() => {
    setForm((prev) =>
      prev.preferredDate ? prev : { ...prev, preferredDate: day1.iso }
    );

    try {
      if (localStorage.getItem(`operreach_unlocked_${listing.id}`) === "1") {
        setGalleryUnlocked(true);
      }
    } catch {
      // Ignore storage errors in private browsing
    }
  }, [listing.id, day1.iso]);

  const submitLeadPayload = async (params: {
    fullName: string;
    phone: string;
    email: string;
    tourType: string;
    preferredDate: string;
    preferredTime: string;
    requestType: "tour" | "photos";
  }) => {
    const res = await fetch("/api/p/tour", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        listingId: listing.id,
        tenantId: listing.tenant_id || tenant?.id || null,
        address: listing.address,
        ...params,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Could not submit request.");

    setGalleryUnlocked(true);
    try {
      localStorage.setItem(`operreach_unlocked_${listing.id}`, "1");
    } catch {}
  };

  const handleTourSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg("");
    setSubmittedMsg("");

    const effectiveDate =
      selectedDateMode === "ASAP"
        ? getLocalDateString(0)
        : selectedDateMode === "DAY1"
        ? day1.iso
        : selectedDateMode === "DAY2"
        ? day2.iso
        : form.preferredDate || day3.iso;

    const effectiveTime =
      selectedDateMode === "ASAP"
        ? `ASAP (${form.preferredTime})`
        : form.preferredTime;

    try {
      await submitLeadPayload({
        fullName: form.fullName,
        phone: form.phone,
        email: form.email,
        tourType:
          form.tourType === "Video Chat" ? "Live Video Tour" : "In-Person Tour",
        preferredDate: effectiveDate,
        preferredTime: effectiveTime,
        requestType: "tour",
      });

      setSubmittedMsg(
        "Tour request received! All interior photos are now unlocked, and our team will text/call you shortly to confirm."
      );
    } catch (err: any) {
      setErrorMsg(err.message || "Submission failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleModalCaptureSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!captureModal) return;
    setModalSubmitting(true);
    setModalError("");
    setModalSuccess("");

    try {
      await submitLeadPayload({
        fullName: modalForm.fullName,
        phone: modalForm.phone,
        email: modalForm.email,
        tourType: captureModal.tag,
        preferredDate: getLocalDateString(0),
        preferredTime: modalForm.notes
          ? `${captureModal.tag}: ${modalForm.notes}`
          : captureModal.tag,
        requestType: "photos",
      });

      setModalSuccess(
        "Confirmed! All property photos and updates are now unlocked for you."
      );
      setTimeout(() => {
        setCaptureModal(null);
        setModalSuccess("");
      }, 1800);
    } catch (err: any) {
      setModalError(err.message || "Could not submit.");
    } finally {
      setModalSubmitting(false);
    }
  };

  const openFollowModal = () => {
    setModalError("");
    setModalSuccess("");
    setCaptureModal({
      title: `Follow ${listing.address}`,
      subtitle:
        "Receive instant price-change alerts, status updates, open house schedules, and unlock all interior photos.",
      cta: "Follow Home & Unlock Updates",
      tag: "Follow This Home Alert",
    });
  };

  const openContactAgentModal = () => {
    setModalError("");
    setModalSuccess("");
    setCaptureModal({
      title: `Contact ${agentName}`,
      subtitle: `Ask a question about ${listing.address} or request property disclosures.`,
      cta: `Send Message to ${agentName.split(" ")[0]}`,
      tag: "Direct Agent Question",
    });
  };

  const openResourceModal = (guideTitle: string) => {
    setModalError("");
    setModalSuccess("");
    setCaptureModal({
      title: guideTitle,
      subtitle:
        "Enter where we should text & email your free copy (also unlocks the full property gallery).",
      cta: "Send My Free Report",
      tag: `Report: ${guideTitle}`,
    });
  };

  const handleSocialShare = (
    platform: "facebook" | "x" | "linkedin" | "copy"
  ) => {
    if (typeof window === "undefined") return;
    const url = window.location.href;
    const text = `Check out ${listing.address} (${
      Number(listing.price) > 0
        ? `$${Number(listing.price).toLocaleString()}`
        : "For Sale"
    })`;

    if (platform === "copy") {
      navigator.clipboard.writeText(url);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2000);
      return;
    }

    const shareUrls: Record<string, string> = {
      facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(
        url
      )}`,
      x: `https://twitter.com/intent/tweet?url=${encodeURIComponent(
        url
      )}&text=${encodeURIComponent(text)}`,
      linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(
        url
      )}`,
    };
    window.open(shareUrls[platform], "_blank", "noopener,noreferrer,width=600,height=520");
  };

  const agentName = tenant?.agent_name || "Licensed Real Estate Agent";
  const brokerageName = tenant?.brokerage || tenant?.name || preset.name;
  const agentHeadshot = tenant?.agent_headshot_url || "";
  const brokerageLogo = tenant?.brokerage_logo_url || "";
  const displayPhone =
    tenant?.twilio_phone_number ||
    tenant?.business_phone ||
    tenant?.mainline_phone_number ||
    tenant?.agent_transfer_phone ||
    "";
  const officePhone =
    tenant?.office_phone || tenant?.mainline_phone_number || displayPhone;
  const licenseNumber =
    tenant?.license_number || tenant?.mainline_config?.license_number || "";

  const valuationHref = tenant?.id ? `/valuation/${tenant.id}` : "#schedule-tour";

  const mechanics = [
    { label: "Roof", value: listing.roof_age },
    { label: "HVAC", value: listing.hvac_age },
    { label: "Water Heater", value: listing.water_heater_age },
    { label: "Electrical", value: listing.electrical_panel },
    { label: "Plumbing", value: listing.plumbing_type },
    { label: "HOA / CDD", value: listing.hoa_cdd_notes },
  ].filter((m) => Boolean(m.value));

  const propertyDetailsRows = [
    {
      label: "Property Type",
      value: listing.property_type || "Single Family",
    },
    ...(listing.mls_number
      ? [{ label: "MLS #", value: String(listing.mls_number) }]
      : []),
    ...(listing.lot_size
      ? [{ label: "Lot Size", value: String(listing.lot_size) }]
      : []),
    {
      label: "Bedrooms / Bathrooms",
      value: `${listing.beds || 0} Beds / ${listing.baths || 0} Baths`,
    },
    ...(Number(listing.sqft) > 0
      ? [
          {
            label: "Living Area",
            value: `${Number(listing.sqft).toLocaleString()} SqFt`,
          },
        ]
      : []),
    ...(listing.year_built
      ? [{ label: "Year Built", value: String(listing.year_built) }]
      : []),
    {
      label: "Status",
      value: listing.status || "For Sale",
    },
  ];

  const encodedMapQuery = encodeURIComponent(
    mapFilter ? `${mapFilter} near ${listing.address}` : listing.address || "Jacksonville, FL"
  );

  const pageBg = isLight
    ? "bg-slate-50 text-slate-900"
    : "bg-[#0D0F12] text-white";
  const cardBg = isLight
    ? "bg-white border-slate-200 text-slate-900 shadow-sm"
    : "bg-[#16191F] border-white/10 text-white";
  const subCardBg = isLight
    ? "bg-slate-50 border-slate-200 text-slate-900"
    : "bg-[#0D0F12] border-white/10 text-white";
  const inputBg = isLight
    ? "bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-slate-500"
    : "bg-[#0D0F12] border-white/15 text-white placeholder:text-gray-500 focus:border-white/40";
  const mutedText = isLight ? "text-slate-600" : "text-gray-400";
  const bodyText = isLight ? "text-slate-700" : "text-gray-300";

  const hasLockedPhotos = !galleryUnlocked && photos.length > 1;

  return (
    <div
      data-theme={themeMode}
      style={{ "--brand-color": brandColor } as React.CSSProperties}
      className={`min-h-screen transition-colors print:bg-white print:text-black ${pageBg}`}
    >
      {/* Floating Social Share Rail (Hidden when printing) */}
      <div className="hidden md:flex fixed left-3 top-1/2 -translate-y-1/2 z-40 flex-col gap-2 bg-black/75 backdrop-blur-md p-2 rounded-2xl border border-white/15 text-white shadow-xl print:hidden">
        <button
          type="button"
          onClick={() => handleSocialShare("facebook")}
          title="Share on Facebook"
          className="w-9 h-9 rounded-xl hover:bg-[#1877F2] flex items-center justify-center font-bold text-sm transition cursor-pointer"
        >
          f
        </button>
        <button
          type="button"
          onClick={() => handleSocialShare("x")}
          title="Share on X"
          className="w-9 h-9 rounded-xl hover:bg-white/20 flex items-center justify-center font-bold text-sm transition cursor-pointer"
        >
          𝕏
        </button>
        <button
          type="button"
          onClick={() => handleSocialShare("linkedin")}
          title="Share on LinkedIn"
          className="w-9 h-9 rounded-xl hover:bg-[#0A66C2] flex items-center justify-center font-bold text-xs transition cursor-pointer"
        >
          in
        </button>
        <button
          type="button"
          onClick={() => handleSocialShare("copy")}
          title="Copy Property Link"
          className="w-9 h-9 rounded-xl hover:bg-emerald-600 flex items-center justify-center transition cursor-pointer"
        >
          {shareCopied ? <CheckCircle2 size={15} /> : <Share2 size={15} />}
        </button>
      </div>

      {/* Top Status Ribbon */}
      <div
        style={{ backgroundColor: "#003da5" }}
        className="w-full py-2 px-4 text-center text-white text-xs font-extrabold uppercase tracking-widest shadow-sm print:hidden"
      >
        {listing.status || "FOR SALE"} • {listing.address}
      </div>

      {/* Sticky Brokerage Navigation Header */}
      <header
        className={`border-b backdrop-blur sticky top-0 z-30 print:static ${
          isLight
            ? "bg-white/95 border-slate-200 text-slate-900"
            : "bg-[#111317]/95 border-white/10 text-white"
        }`}
      >
        <div className="max-w-6xl mx-auto px-5 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {brokerageLogo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={brokerageLogo}
                alt={brokerageName}
                className="h-9 w-auto object-contain rounded"
              />
            ) : (
              <div
                style={{ backgroundColor: brandColor, color: "#ffffff" }}
                className="w-9 h-9 rounded-lg flex items-center justify-center font-bold text-sm shrink-0"
              >
                <Building2 size={18} />
              </div>
            )}
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">{agentName}</div>
              <div className={`text-[11px] truncate ${mutedText}`}>
                {brokerageName}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 print:hidden">
            <button
              type="button"
              onClick={openFollowModal}
              className={`hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-lg border transition cursor-pointer ${
                isLight
                  ? "bg-white border-slate-300 text-slate-800 hover:bg-slate-100"
                  : "bg-white/5 border-white/15 text-white hover:bg-white/10"
              }`}
            >
              <Bell size={13} style={{ color: brandColor }} />
              <span>Follow This Home</span>
            </button>
            {displayPhone && (
              <a
                href={`tel:${displayPhone}`}
                className={`hidden md:inline-flex items-center gap-1.5 text-xs font-medium px-3 py-2 rounded-lg border transition ${
                  isLight
                    ? "bg-slate-100 border-slate-200 text-slate-800 hover:bg-slate-200"
                    : "bg-white/5 border-white/10 text-gray-200 hover:text-white"
                }`}
              >
                <Phone size={13} />
                <span>{displayPhone}</span>
              </a>
            )}
            <a
              href="#schedule-tour"
              style={{ backgroundColor: brandColor, color: "#ffffff" }}
              className="px-4 py-2 rounded-lg text-xs font-semibold hover:opacity-90 transition shadow-sm"
            >
              Schedule a Tour
            </a>
          </div>
        </div>
      </header>

      {/* Full-Bleed Hero with "Follow This Home" & Price Badge */}
      <section className="relative h-[62vh] min-h-[430px] w-full bg-slate-900 overflow-hidden">
        {photos[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photos[0]}
            alt={listing.address}
            onClick={() => galleryUnlocked && setLightboxIdx(0)}
            className={`w-full h-full object-cover ${
              galleryUnlocked ? "cursor-pointer" : ""
            }`}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-gray-400 text-sm">
            Property Hero Photo
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-black/20 pointer-events-none" />

        <div className="absolute inset-0 max-w-6xl mx-auto px-5 flex flex-col justify-center">
          <div className="max-w-2xl space-y-4">
            <span
              style={{ backgroundColor: brandColor, color: "#ffffff" }}
              className="inline-block text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full shadow"
            >
              {listing.status || "For Sale"}
            </span>

            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white uppercase drop-shadow-md leading-tight">
              {listing.address}
            </h1>

            <div className="flex flex-wrap items-center gap-4 text-sm font-medium text-slate-100 drop-shadow">
              <span className="inline-flex items-center gap-1.5">
                <BedDouble size={16} /> {listing.beds || 0} Beds
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Bath size={16} /> {listing.baths || 0} Baths
              </span>
              {Number(listing.sqft) > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <Maximize2 size={15} />{" "}
                  {Number(listing.sqft).toLocaleString()} SqFt
                </span>
              )}
              {listing.lot_size && <span>• {listing.lot_size}</span>}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1 print:hidden">
              <button
                type="button"
                onClick={openFollowModal}
                className="px-5 py-2.5 rounded-lg border-2 border-white bg-black/45 hover:bg-white hover:text-slate-900 text-white text-sm font-bold transition cursor-pointer backdrop-blur-xs"
              >
                Follow This Home
              </button>

              {photos.length > 1 && (
                <a
                  href="#photo-gallery"
                  className="px-4 py-2.5 rounded-lg bg-white/15 hover:bg-white/25 backdrop-blur-xs text-white text-xs font-semibold border border-white/25 transition"
                >
                  View All {photos.length} Photos
                </a>
              )}
            </div>

            {showCourtesyCredit && (
              <div className="text-xs font-medium text-amber-200 drop-shadow">
                Listing courtesy of {courtesyText}
              </div>
            )}
          </div>
        </div>

        {/* Hero Price Badge */}
        <div className="absolute bottom-6 left-5 sm:left-auto sm:right-8 max-w-6xl">
          <div
            style={{ backgroundColor: brandColor }}
            className="px-5 py-3 rounded-xl text-white shadow-2xl flex items-center gap-2.5"
          >
            <Home size={20} />
            <span className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              ${Number(listing.price || 0).toLocaleString()}
            </span>
          </div>
        </div>
      </section>

      {/* Two-Column Conversion Layout: Left Lead Sidebar + Right Property Content */}
      <main className="max-w-6xl mx-auto px-5 py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* LEFT COLUMN (4 cols): Follow Box + Schedule a Tour + Agent Profile Card */}
        <aside
          id="schedule-tour"
          className="lg:col-span-4 space-y-5 order-2 lg:order-1 print:hidden"
        >
          {/* Card 1: Follow This Home + Funnel Quick Links */}
          <div className={`border rounded-2xl p-5 space-y-3 ${cardBg}`}>
            <button
              type="button"
              onClick={openFollowModal}
              style={{ backgroundColor: brandColor }}
              className="w-full py-2.5 px-4 rounded-lg text-white font-bold text-sm hover:opacity-90 transition cursor-pointer shadow-xs"
            >
              Follow This Home
            </button>
            <div
              className={`divide-y text-xs font-medium ${
                isLight ? "divide-slate-200" : "divide-white/10"
              }`}
            >
              <button
                type="button"
                onClick={() =>
                  openResourceModal("Active & Off-Market Homes List")
                }
                className="w-full py-2.5 text-left hover:underline flex items-center justify-between cursor-pointer"
              >
                <span>Search All Homes For Sale</span>
                <ExternalLink size={12} className={mutedText} />
              </button>
              <a
                href={valuationHref}
                className="w-full py-2.5 block hover:underline flex items-center justify-between"
              >
                <span>Homes Are Selling Fast — Check Your Value</span>
                <ExternalLink size={12} className={mutedText} />
              </a>
            </div>
          </div>

          {/* Card 2: Schedule a Tour (ASAP + Quick Date Pills + Time Dropdown) */}
          <div className={`border rounded-2xl p-5 space-y-4 shadow-md ${cardBg}`}>
            <div>
              <h2 className="text-lg font-bold">Schedule a Tour</h2>
              <p className={`text-xs mt-0.5 ${mutedText}`}>
                Select appointment type
              </p>
            </div>

            {errorMsg && (
              <div className="bg-red-500/15 border border-red-500/40 text-red-500 text-xs p-3 rounded-xl">
                {errorMsg}
              </div>
            )}

            {submittedMsg ? (
              <div className="bg-emerald-500/15 border border-emerald-500/40 text-emerald-600 dark:text-emerald-300 text-xs p-4 rounded-xl space-y-2">
                <div className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 size={16} />
                  <span>Tour Request Confirmed!</span>
                </div>
                <p>{submittedMsg}</p>
              </div>
            ) : (
              <form onSubmit={handleTourSubmit} className="space-y-3.5 text-xs">
                <div className="grid grid-cols-2 rounded-lg overflow-hidden border border-slate-300 dark:border-white/15">
                  {(["In-Person", "Video Chat"] as const).map((type) => {
                    const active = form.tourType === type;
                    return (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setForm({ ...form, tourType: type })}
                        style={
                          active
                            ? { backgroundColor: brandColor, color: "#ffffff" }
                            : undefined
                        }
                        className={`py-2.5 font-semibold transition cursor-pointer ${
                          active
                            ? ""
                            : isLight
                            ? "bg-slate-100 text-slate-700 hover:bg-slate-200"
                            : "bg-[#0D0F12] text-gray-300 hover:text-white"
                        }`}
                      >
                        {type}
                      </button>
                    );
                  })}
                </div>

                {/* Date Quick Pills: ASAP | Tomorrow | Day+2 */}
                <div>
                  <label className={`block text-[11px] font-semibold mb-1.5 ${mutedText}`}>
                    Select a date
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedDateMode("ASAP")}
                      style={
                        selectedDateMode === "ASAP"
                          ? {
                              backgroundColor: brandColor,
                              borderColor: brandColor,
                              color: "#ffffff",
                            }
                          : undefined
                      }
                      className={`p-2 rounded-lg border text-center font-bold transition cursor-pointer flex flex-col items-center justify-center ${
                        selectedDateMode === "ASAP"
                          ? ""
                          : isLight
                          ? "bg-white border-slate-300 text-slate-700"
                          : "bg-[#0D0F12] border-white/15 text-gray-300"
                      }`}
                    >
                      <Clock size={14} className="mb-0.5" />
                      <span>ASAP</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSelectedDateMode("DAY1")}
                      style={
                        selectedDateMode === "DAY1"
                          ? {
                              backgroundColor: brandColor,
                              borderColor: brandColor,
                              color: "#ffffff",
                            }
                          : undefined
                      }
                      className={`p-2 rounded-lg border text-center transition cursor-pointer ${
                        selectedDateMode === "DAY1"
                          ? "font-bold"
                          : isLight
                          ? "bg-white border-slate-300 text-slate-700"
                          : "bg-[#0D0F12] border-white/15 text-gray-300"
                      }`}
                    >
                      <div className="text-[11px]">{day1.weekday}</div>
                      <div className="font-semibold">{day1.monthDay}</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSelectedDateMode("DAY2")}
                      style={
                        selectedDateMode === "DAY2"
                          ? {
                              backgroundColor: brandColor,
                              borderColor: brandColor,
                              color: "#ffffff",
                            }
                          : undefined
                      }
                      className={`p-2 rounded-lg border text-center transition cursor-pointer ${
                        selectedDateMode === "DAY2"
                          ? "font-bold"
                          : isLight
                          ? "bg-white border-slate-300 text-slate-700"
                          : "bg-[#0D0F12] border-white/15 text-gray-300"
                      }`}
                    >
                      <div className="text-[11px]">{day2.weekday}</div>
                      <div className="font-semibold">{day2.monthDay}</div>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setSelectedDateMode(
                        selectedDateMode === "CUSTOM" ? "ASAP" : "CUSTOM"
                      )
                    }
                    className={`mt-1.5 text-[11px] underline cursor-pointer ${mutedText}`}
                  >
                    {selectedDateMode === "CUSTOM"
                      ? "Use quick date buttons"
                      : "Or pick another calendar date"}
                  </button>

                  {selectedDateMode === "CUSTOM" && (
                    <input
                      type="date"
                      min={getLocalDateString(0)}
                      value={form.preferredDate}
                      onChange={(e) =>
                        setForm({ ...form, preferredDate: e.target.value })
                      }
                      className={`mt-1.5 w-full border rounded-lg px-3 py-2 outline-none ${inputBg}`}
                    />
                  )}
                </div>

                <div>
                  <label className={`block text-[11px] font-semibold mb-1 ${mutedText}`}>
                    Select a time
                  </label>
                  <select
                    value={form.preferredTime}
                    onChange={(e) =>
                      setForm({ ...form, preferredTime: e.target.value })
                    }
                    className={`w-full border rounded-lg px-3 py-2.5 outline-none font-medium ${inputBg}`}
                  >
                    {HOURLY_SLOTS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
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
                  className={`w-full border rounded-lg px-3 py-2.5 outline-none ${inputBg}`}
                />
                <input
                  type="tel"
                  required
                  placeholder="Mobile Phone *"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className={`w-full border rounded-lg px-3 py-2.5 outline-none ${inputBg}`}
                />
                <input
                  type="email"
                  placeholder="Email Address"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className={`w-full border rounded-lg px-3 py-2.5 outline-none ${inputBg}`}
                />

                <button
                  type="submit"
                  disabled={submitting}
                  style={{ backgroundColor: brandColor, color: "#ffffff" }}
                  className="w-full py-3 rounded-lg font-bold text-sm inline-flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-50 cursor-pointer transition shadow"
                >
                  {submitting ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Calendar size={15} />
                  )}
                  <span>
                    {submitting
                      ? "Booking..."
                      : hasLockedPhotos
                      ? "Schedule a Tour & Unlock Photos"
                      : "Schedule a Tour"}
                  </span>
                </button>

                <p className={`text-[11px] text-center ${mutedText}`}>
                  Choose your date. Free to reschedule or cancel anytime.
                </p>
              </form>
            )}
          </div>

          {/* Card 3: Agent Profile & Brokerage Compliance Card */}
          <div className={`border rounded-2xl p-5 space-y-4 ${cardBg}`}>
            <div className="flex items-start gap-3.5">
              {agentHeadshot ? (
                <div
                  style={{ borderColor: brandColor }}
                  className="w-16 h-16 rounded-full overflow-hidden border-2 shrink-0 bg-slate-100"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={agentHeadshot}
                    alt={agentName}
                    className="w-full h-full object-cover object-top"
                  />
                </div>
              ) : (
                <div
                  style={{ backgroundColor: brandColor }}
                  className="w-16 h-16 rounded-full text-white font-bold text-lg flex items-center justify-center shrink-0"
                >
                  {agentName.slice(0, 2).toUpperCase()}
                </div>
              )}

              <div className="min-w-0 text-xs space-y-0.5">
                <div className="font-bold text-sm">{agentName}</div>
                <div className="font-semibold">Licensed Real Estate Agent</div>
                <div className="font-bold" style={{ color: brandColor }}>
                  {brokerageName}
                </div>
              </div>
            </div>

            <div className={`text-xs space-y-1 ${mutedText}`}>
              {displayPhone && <div>Phone: {displayPhone}</div>}
              {officePhone && officePhone !== displayPhone && (
                <div>Office: {officePhone}</div>
              )}
              {listing.mls_number && <div>MLS#: {listing.mls_number}</div>}
              {licenseNumber && <div>License #: {licenseNumber}</div>}
            </div>

            {/* Agent Social Links */}
            <div className="flex items-center gap-2.5 text-xs font-bold">
              {tenant?.social_facebook_url && (
                <a
                  href={tenant.social_facebook_url}
                  target="_blank"
                  rel="noreferrer"
                  className="w-7 h-7 rounded-full bg-slate-200 dark:bg-white/10 flex items-center justify-center hover:opacity-80"
                >
                  f
                </a>
              )}
              {tenant?.social_x_url && (
                <a
                  href={tenant.social_x_url}
                  target="_blank"
                  rel="noreferrer"
                  className="w-7 h-7 rounded-full bg-slate-200 dark:bg-white/10 flex items-center justify-center hover:opacity-80"
                >
                  𝕏
                </a>
              )}
              {tenant?.social_instagram_url && (
                <a
                  href={tenant.social_instagram_url}
                  target="_blank"
                  rel="noreferrer"
                  className="w-7 h-7 rounded-full bg-slate-200 dark:bg-white/10 flex items-center justify-center hover:opacity-80"
                >
                  IG
                </a>
              )}
              {tenant?.social_linkedin_url && (
                <a
                  href={tenant.social_linkedin_url}
                  target="_blank"
                  rel="noreferrer"
                  className="w-7 h-7 rounded-full bg-slate-200 dark:bg-white/10 flex items-center justify-center hover:opacity-80"
                >
                  in
                </a>
              )}
            </div>

            <button
              type="button"
              onClick={openContactAgentModal}
              style={{ backgroundColor: brandColor }}
              className="w-full py-2.5 rounded-lg text-white text-xs font-bold hover:opacity-90 transition cursor-pointer"
            >
              Contact {agentName.split(" ")[0]}
            </button>

            {brokerageLogo && (
              <div
                className={`pt-3 border-t ${
                  isLight ? "border-slate-200" : "border-white/10"
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={brokerageLogo}
                  alt={brokerageName}
                  className="h-12 w-auto object-contain"
                />
              </div>
            )}
          </div>
        </aside>

        {/* RIGHT COLUMN (8 cols): Description, Property Details, Gallery, Home Valuation Banner, Map/Schools & Print Brochure */}
        <div className="lg:col-span-8 space-y-8 order-1 lg:order-2">
          {/* Property Overview & Structured Details Table */}
          <div className={`border rounded-2xl p-6 sm:p-7 space-y-6 ${cardBg}`}>
            <div>
              <h2 className="text-2xl font-extrabold tracking-tight">
                {listing.address}
              </h2>
              <p
                className={`mt-3 text-sm leading-relaxed whitespace-pre-line ${bodyText}`}
              >
                {listing.description ||
                  `Welcome to ${listing.address}. Contact ${agentName} with ${brokerageName} today to schedule your private tour, unlock all interior photos, or request full property disclosures.`}
              </p>

              {showCourtesyCredit && (
                <p
                  className={`text-xs mt-4 pt-3 border-t font-medium ${mutedText} ${
                    isLight ? "border-slate-200" : "border-white/10"
                  }`}
                >
                  Listing courtesy of {courtesyText}.
                </p>
              )}
            </div>

            {/* Structured Property Details Table */}
            <div>
              <h3 className="text-lg font-bold mb-3">Property Details</h3>
              <div
                className={`divide-y border-t border-b ${
                  isLight
                    ? "divide-slate-200 border-slate-200"
                    : "divide-white/10 border-white/10"
                }`}
              >
                {propertyDetailsRows.map((row) => (
                  <div
                    key={row.label}
                    className="py-2.5 flex items-center justify-between text-sm"
                  >
                    <span className={mutedText}>{row.label}</span>
                    <span className="font-bold">{row.value}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 4-Point Mechanics Highlights */}
          {mechanics.length > 0 && (
            <div className={`border rounded-2xl p-6 space-y-4 ${cardBg}`}>
              <div className="flex items-center gap-2">
                <Wrench size={18} style={{ color: brandColor }} />
                <h2 className="text-lg font-bold">
                  4-Point Mechanics &amp; Property Systems
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {mechanics.map((m) => (
                  <div
                    key={m.label}
                    className={`border rounded-xl p-3.5 ${subCardBg}`}
                  >
                    <div
                      className={`text-[11px] uppercase tracking-wider font-medium ${mutedText}`}
                    >
                      {m.label}
                    </div>
                    <div className="text-sm font-semibold mt-0.5">{m.value}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Photo Gallery with Lead-Unlock Gate */}
          {photos.length > 1 && (
            <div
              id="photo-gallery"
              className={`border rounded-2xl p-6 space-y-4 ${cardBg}`}
            >
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold">
                  Interior Photo Gallery ({photos.length} Photos)
                </h2>
                {!galleryUnlocked ? (
                  <span className="text-xs font-semibold text-amber-500 inline-flex items-center gap-1">
                    <Lock size={13} /> Locked
                  </span>
                ) : (
                  <span className={`text-xs ${mutedText}`}>
                    Click any photo to enlarge
                  </span>
                )}
              </div>

              <div className="relative">
                <div
                  className={`grid grid-cols-2 gap-3 ${
                    !galleryUnlocked
                      ? "blur-md select-none pointer-events-none opacity-60"
                      : ""
                  }`}
                >
                  {photos.slice(1).map((url, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => galleryUnlocked && setLightboxIdx(idx + 1)}
                      className="overflow-hidden rounded-xl group cursor-pointer focus:outline-none"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={url}
                        alt={`${listing.address} photo ${idx + 2}`}
                        className="w-full h-48 object-cover rounded-xl group-hover:scale-105 transition duration-300"
                      />
                    </button>
                  ))}
                </div>

                {!galleryUnlocked && (
                  <div className="absolute inset-0 flex items-center justify-center p-4">
                    <div
                      className={`border rounded-2xl p-6 max-w-sm text-center space-y-3 shadow-2xl ${
                        isLight
                          ? "bg-white/95 border-slate-200 text-slate-900"
                          : "bg-[#0D0F12]/95 border-white/15 text-white"
                      }`}
                    >
                      <Lock size={22} className="mx-auto text-amber-500" />
                      <div className="text-base font-bold">
                        Continue to View All {photos.length} Photos
                      </div>
                      <p className={`text-xs ${mutedText}`}>
                        Unlock the full interior photo gallery, price updates, and private showing times in one step.
                      </p>
                      <button
                        type="button"
                        onClick={openFollowModal}
                        style={{ backgroundColor: brandColor, color: "#ffffff" }}
                        className="w-full py-2.5 px-4 rounded-lg text-xs font-bold hover:opacity-90 transition cursor-pointer"
                      >
                        Unlock All Photos Now -&gt;
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Seller Lead Magnet: "How's The Market? / What Is Your Home Worth NOW?" */}
          <div className="relative rounded-2xl overflow-hidden border border-slate-800 bg-gradient-to-r from-slate-950 via-slate-900 to-cyan-950 text-white p-6 sm:p-8 shadow-xl print:hidden">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
              <div className="md:col-span-6 space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                  How&apos;s The Market?
                </div>
                <h2 className="text-2xl font-extrabold leading-tight">
                  Nearby Sales Affect Your Home&apos;s Value
                </h2>
                <p className="text-xs text-slate-300 leading-relaxed">
                  ✓ See how active listings and recent neighborhood closings impact what buyers would pay for your home today.
                </p>
              </div>

              <div className="md:col-span-6 bg-teal-600/90 border border-teal-400/40 rounded-xl p-5 space-y-3 shadow-lg">
                <h3 className="text-lg font-extrabold">
                  What Is Your Home Worth NOW?
                </h3>
                <p className="text-xs text-teal-50 leading-relaxed">
                  Recent home sales have affected your home&apos;s value! Get your updated neighborhood home value estimate for free.
                </p>
                <a
                  href={valuationHref}
                  className="block w-full text-center py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm transition shadow"
                >
                  Get Value Estimate
                </a>
              </div>
            </div>
          </div>

          {/* Real Estate Resource Center (3 High-Intent Lead Magnet Guides) */}
          <div className={`border rounded-2xl p-6 space-y-4 print:hidden ${cardBg}`}>
            <div>
              <h2 className="text-lg font-bold">Real Estate Resource Center</h2>
              <p className={`text-xs ${mutedText}`}>
                Free Real Estate Reports for Homeowners, Sellers &amp; Buyers
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {[
                {
                  title: "Complete Home Buyer's Guide",
                  desc: "Step-by-step financing, inspection & closing checklist.",
                  accent: "from-blue-600 to-indigo-700",
                },
                {
                  title: "100+ Point Home Marketing Plan",
                  desc: "How we position listings for maximum buyer competition.",
                  accent: "from-emerald-600 to-teal-700",
                },
                {
                  title: "Local Market & Comps Report",
                  desc: "Recent neighborhood price trends & days on market.",
                  accent: "from-amber-500 to-orange-600",
                },
              ].map((guide) => (
                <button
                  key={guide.title}
                  type="button"
                  onClick={() => openResourceModal(guide.title)}
                  className={`text-left border rounded-xl p-4 flex flex-col justify-between gap-3 hover:scale-[1.01] transition cursor-pointer ${subCardBg}`}
                >
                  <div className="space-y-2">
                    <div
                      className={`w-10 h-10 rounded-lg bg-gradient-to-br ${guide.accent} text-white flex items-center justify-center shadow`}
                    >
                      <FileText size={18} />
                    </div>
                    <div className="font-bold text-sm leading-snug">
                      {guide.title}
                    </div>
                    <p className={`text-xs ${mutedText}`}>{guide.desc}</p>
                  </div>
                  <span
                    style={{ color: brandColor }}
                    className="text-xs font-bold inline-flex items-center gap-1"
                  >
                    Download Free Report -&gt;
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Interactive Google Map + Nearby Amenity Filters & Local Schools */}
          <div className={`border rounded-2xl p-6 space-y-5 print:hidden ${cardBg}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold flex items-center gap-2">
                <MapPin size={18} style={{ color: brandColor }} />
                <span>Location, Street Map &amp; Nearby Amenities</span>
              </h2>

              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                  listing.address || ""
                )}`}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-semibold hover:underline inline-flex items-center gap-1"
                style={{ color: brandColor }}
              >
                <span>Open Street View in Google Maps</span>
                <ExternalLink size={12} />
              </a>
            </div>

            {/* Amenity Filter Pills */}
            <div className="flex flex-wrap gap-2 text-xs">
              {[
                { label: "Property Pin", q: "" },
                { label: "Restaurants", q: "Restaurants" },
                { label: "Coffee", q: "Coffee" },
                { label: "Groceries", q: "Groceries" },
                { label: "Shopping", q: "Shopping" },
                { label: "Parks", q: "Parks" },
                { label: "Schools", q: "Schools" },
              ].map((pill) => {
                const active = mapFilter === pill.q;
                return (
                  <button
                    key={pill.label}
                    type="button"
                    onClick={() => setMapFilter(pill.q)}
                    style={
                      active
                        ? {
                            backgroundColor: brandColor,
                            borderColor: brandColor,
                            color: "#ffffff",
                          }
                        : undefined
                    }
                    className={`px-3 py-1.5 rounded-full border font-semibold transition cursor-pointer ${
                      active
                        ? ""
                        : isLight
                        ? "bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200"
                        : "bg-[#0D0F12] border-white/15 text-gray-300 hover:text-white"
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>

            <div className="w-full h-80 rounded-xl overflow-hidden border border-slate-200 dark:border-white/10">
              <iframe
                title="Property Location & Nearby Map"
                width="100%"
                height="100%"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                src={`https://maps.google.com/maps?q=${encodedMapQuery}&t=&z=14&ie=UTF8&iwloc=&output=embed`}
              />
            </div>

            {/* Schools & Print Brochure Bar */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div
                className={`border rounded-xl p-4 flex items-center justify-between gap-3 ${subCardBg}`}
              >
                <div className="flex items-center gap-3">
                  <GraduationCap size={22} style={{ color: brandColor }} />
                  <div>
                    <div className="text-sm font-bold">Nearby Schools</div>
                    <div className={`text-xs ${mutedText}`}>
                      View GreatSchools ratings &amp; district zones
                    </div>
                  </div>
                </div>
                <a
                  href={`https://www.greatschools.org/search/search.page?q=${encodeURIComponent(
                    listing.address || ""
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-lg text-xs font-bold border border-current hover:opacity-80 shrink-0"
                  style={{ color: brandColor }}
                >
                  View Schools
                </a>
              </div>

              <div
                className={`border rounded-xl p-4 flex items-center justify-between gap-3 ${subCardBg}`}
              >
                <div className="flex items-center gap-3">
                  <Printer size={20} style={{ color: brandColor }} />
                  <div>
                    <div className="text-sm font-bold">Print Brochure</div>
                    <div className={`text-xs ${mutedText}`}>
                      Save or print a clean PDF property flyer
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  style={{ backgroundColor: brandColor }}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-bold text-white hover:opacity-90 shrink-0 cursor-pointer"
                >
                  Print Flyer
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Full Compliance Footer */}
      <footer
        className={`border-t mt-12 py-10 px-5 text-xs print:hidden ${
          isLight
            ? "bg-slate-100 border-slate-200 text-slate-700"
            : "bg-[#111317] border-white/10 text-gray-300"
        }`}
      >
        <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="space-y-2.5">
            {agentHeadshot && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={agentHeadshot}
                alt={agentName}
                className="w-16 h-16 rounded-full object-cover object-top border border-slate-300"
              />
            )}
            <div className="font-bold text-sm">{agentName}</div>
            <div className="font-semibold">{brokerageName}</div>
            <div className={mutedText}>Licensed Real Estate Agent</div>
            {displayPhone && <div>Phone: {displayPhone}</div>}
            {licenseNumber && <div>License #: {licenseNumber}</div>}
            {brokerageLogo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={brokerageLogo}
                alt={brokerageName}
                className="h-10 w-auto object-contain pt-1"
              />
            )}
          </div>

          <div className="space-y-2">
            <div className="font-bold text-sm">Resources</div>
            <div>
              <button
                type="button"
                onClick={openFollowModal}
                className="hover:underline cursor-pointer"
              >
                Follow This Home for Price Alerts
              </button>
            </div>
            <div>
              <button
                type="button"
                onClick={() =>
                  openResourceModal("Active & Off-Market Homes List")
                }
                className="hover:underline cursor-pointer"
              >
                Search All Homes For Sale
              </button>
            </div>
            <div>
              <a href={valuationHref} className="hover:underline">
                Free Instant Home Value Estimate
              </a>
            </div>
          </div>

          <div className="space-y-3">
            <div className="font-bold text-sm">Connect &amp; Share</div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleSocialShare("facebook")}
                className="w-8 h-8 rounded-full bg-slate-800 text-white flex items-center justify-center font-bold cursor-pointer"
              >
                f
              </button>
              <button
                type="button"
                onClick={() => handleSocialShare("x")}
                className="w-8 h-8 rounded-full bg-slate-800 text-white flex items-center justify-center font-bold cursor-pointer"
              >
                𝕏
              </button>
              <button
                type="button"
                onClick={() => handleSocialShare("linkedin")}
                className="w-8 h-8 rounded-full bg-slate-800 text-white flex items-center justify-center font-bold cursor-pointer"
              >
                in
              </button>
              <button
                type="button"
                onClick={openContactAgentModal}
                className="w-8 h-8 rounded-full bg-slate-800 text-white flex items-center justify-center cursor-pointer"
              >
                <Mail size={14} />
              </button>
            </div>

            {showCourtesyCredit && (
              <div className="font-semibold text-amber-600 dark:text-amber-300">
                Listing courtesy of {courtesyText}.
              </div>
            )}

            <p className={`text-[11px] leading-relaxed pt-2 ${mutedText}`}>
              Equal Housing Opportunity • REALTOR®. Information deemed reliable
              but not guaranteed. By submitting your contact information, you
              agree to receive property updates via call, text, or email (reply
              STOP anytime to opt out).
            </p>
          </div>
        </div>
      </footer>

      {/* Lead Capture Modal (Follow This Home / Free Report / Contact Agent) */}
      {captureModal && (
        <div
          onClick={() => setCaptureModal(null)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-md rounded-2xl overflow-hidden shadow-2xl border ${cardBg}`}
          >
            {/* Mini Property Photo Header */}
            <div className="relative h-36 bg-slate-900">
              {photos[0] && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={photos[0]}
                  alt={listing.address}
                  className="w-full h-full object-cover"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent" />
              <button
                type="button"
                onClick={() => setCaptureModal(null)}
                className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/60 text-white flex items-center justify-center cursor-pointer"
              >
                <X size={16} />
              </button>
              <div className="absolute bottom-3 left-4 right-4 text-white">
                <span
                  style={{ backgroundColor: brandColor }}
                  className="inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase mb-1"
                >
                  {listing.status || "For Sale"}
                </span>
                <div className="font-bold text-sm truncate">
                  {listing.address}
                </div>
              </div>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <h3 className="text-base font-bold">{captureModal.title}</h3>
                <p className={`text-xs mt-1 ${mutedText}`}>
                  {captureModal.subtitle}
                </p>
              </div>

              {modalError && (
                <div className="bg-red-500/15 border border-red-500/40 text-red-500 text-xs p-2.5 rounded-lg">
                  {modalError}
                </div>
              )}

              {modalSuccess ? (
                <div className="bg-emerald-500/15 border border-emerald-500/40 text-emerald-600 dark:text-emerald-300 text-xs p-4 rounded-xl flex items-center gap-2 font-semibold">
                  <CheckCircle2 size={16} />
                  <span>{modalSuccess}</span>
                </div>
              ) : (
                <form
                  onSubmit={handleModalCaptureSubmit}
                  className="space-y-3 text-xs"
                >
                  <input
                    type="text"
                    required
                    placeholder="Your Full Name *"
                    value={modalForm.fullName}
                    onChange={(e) =>
                      setModalForm({ ...modalForm, fullName: e.target.value })
                    }
                    className={`w-full border rounded-lg px-3 py-2.5 outline-none ${inputBg}`}
                  />
                  <input
                    type="tel"
                    required
                    placeholder="Mobile Phone (for instant text updates) *"
                    value={modalForm.phone}
                    onChange={(e) =>
                      setModalForm({ ...modalForm, phone: e.target.value })
                    }
                    className={`w-full border rounded-lg px-3 py-2.5 outline-none ${inputBg}`}
                  />
                  <input
                    type="email"
                    placeholder="Email Address"
                    value={modalForm.email}
                    onChange={(e) =>
                      setModalForm({ ...modalForm, email: e.target.value })
                    }
                    className={`w-full border rounded-lg px-3 py-2.5 outline-none ${inputBg}`}
                  />

                  {captureModal.tag === "Direct Agent Question" && (
                    <textarea
                      rows={2}
                      placeholder="How can we help with this property?"
                      value={modalForm.notes}
                      onChange={(e) =>
                        setModalForm({ ...modalForm, notes: e.target.value })
                      }
                      className={`w-full border rounded-lg px-3 py-2 outline-none ${inputBg}`}
                    />
                  )}

                  <button
                    type="submit"
                    disabled={modalSubmitting}
                    style={{ backgroundColor: brandColor, color: "#ffffff" }}
                    className="w-full py-3 rounded-lg font-bold text-sm inline-flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    {modalSubmitting ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : (
                      <Sparkles size={15} />
                    )}
                    <span>
                      {modalSubmitting ? "Submitting..." : captureModal.cta}
                    </span>
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Photo Lightbox */}
      {lightboxIdx !== null && photos[lightboxIdx] && (
        <div
          onClick={() => setLightboxIdx(null)}
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxIdx(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            <X size={20} />
          </button>

          {photos.length > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLightboxIdx((prev) =>
                  prev === null ? 0 : (prev - 1 + photos.length) % photos.length
                );
              }}
              className="absolute left-4 p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            >
              <ChevronLeft size={22} />
            </button>
          )}

          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={photos[lightboxIdx]}
            alt={`${listing.address} photo ${lightboxIdx + 1}`}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] max-w-[90vw] object-contain rounded-xl shadow-2xl"
          />

          {photos.length > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLightboxIdx((prev) =>
                  prev === null ? 0 : (prev + 1) % photos.length
                );
              }}
              className="absolute right-4 p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            >
              <ChevronRight size={22} />
            </button>
          )}

          <div className="absolute bottom-5 text-xs text-gray-300 bg-black/60 px-3 py-1 rounded-full">
            Photo {lightboxIdx + 1} of {photos.length}
          </div>
        </div>
      )}
    </div>
  );
}
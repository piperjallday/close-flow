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
  PlayCircle,
  Download,
  Palette,
} from "lucide-react";
import { matchBrokeragePreset } from "@/lib/brokeragePresets";
import { createClient } from "@/lib/supabase/client";

type LandingStyleId = "classic_clean" | "luxury_editorial" | "split_showcase";

function upgradeImageToHd(rawUrl?: string | null): string {
  const clean = String(rawUrl || "").trim();
  if (!clean) return "";
  try {
    const u = new URL(clean);
    // Remove low-res thumbnail resize params if present on Supabase/CDN URLs
    if (u.searchParams.has("width") && Number(u.searchParams.get("width")) < 600) {
      u.searchParams.delete("width");
      u.searchParams.delete("height");
      u.searchParams.delete("quality");
    }
    return u.toString();
  } catch {
    return clean;
  }
}

function parseWalkthroughEmbed(rawUrl?: string | null): {
  kind: "video" | "iframe" | null;
  src: string;
} {
  const url = String(rawUrl || "").trim();
  if (!url) return { kind: null, src: "" };

  if (/\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(url)) {
    return { kind: "video", src: url };
  }

  // YouTube watch, short, embed, or youtu.be
  const ytMatch = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/i
  );
  if (ytMatch?.[1]) {
    return {
      kind: "iframe",
      src: `https://www.youtube.com/embed/${ytMatch[1]}?rel=0`,
    };
  }

  // Vimeo
  const vimeoMatch = url.match(/vimeo\.com\/(?:video\/)?(\d+)/i);
  if (vimeoMatch?.[1]) {
    return {
      kind: "iframe",
      src: `https://player.vimeo.com/video/${vimeoMatch[1]}`,
    };
  }

  // Matterport / Loom / Zillow 3D / Generic https tour embed
  if (/^https?:\/\//i.test(url)) {
    return { kind: "iframe", src: url };
  }

  return { kind: null, src: "" };
}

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

type NearbyCategory =
  | "Schools"
  | "Restaurants"
  | "Coffee"
  | "Groceries"
  | "Shopping"
  | "Parks";

interface NearbyPlaceItem {
  id: string;
  name: string;
  subtitle: string;
  distanceMiles: string;
  ratingBadge?: string;
  gradeRange?: string;
  mapsUrl?: string;
}

type CaptureModalMode =
  | null
  | {
      title: string;
      subtitle: string;
      cta: string;
      tag: string;
      reportKey?: "buyers_guide" | "marketing_plan" | "market_comps";
      showSocialGate?: boolean;
    };

export default function PropertySiteClient({
  listing,
  tenant,
}: {
  listing: any;
  tenant: any;
}) {
  const supabase = useMemo(() => createClient(), []);
  const preset = matchBrokeragePreset(tenant?.brokerage || tenant?.name);
  const brandColor = tenant?.brand_color || preset.primaryColor || "#dc2626";

  const lpConfig = tenant?.mainline_config?.landing_page || {};
  const configuredStyle: LandingStyleId =
    lpConfig.style === "luxury_editorial" || lpConfig.style === "split_showcase"
      ? lpConfig.style
      : "classic_clean";

  const [activeStyle, setActiveStyle] =
    useState<LandingStyleId>(configuredStyle);

  const themeMode: "light" | "dark" =
    activeStyle === "luxury_editorial"
      ? "dark"
      : tenant?.theme_mode === "dark"
      ? "dark"
      : "light";
  const isLight = themeMode === "light";

  const showCourtesyCredit = Boolean(
    listing?.is_borrowed && String(listing?.courtesy_of || "").trim()
  );
  const courtesyText = String(listing?.courtesy_of || "").trim();

  const walkthrough = useMemo(
    () =>
      parseWalkthroughEmbed(
        listing?.video_walkthrough_url || listing?.virtual_tour_url || ""
      ),
    [listing?.video_walkthrough_url, listing?.virtual_tour_url]
  );

  const rawPhotos: string[] = useMemo(() => {
    const set = new Set<string>();
    if (listing.image_url && String(listing.image_url).trim()) {
      set.add(upgradeImageToHd(listing.image_url));
    }
    if (Array.isArray(listing.image_urls)) {
      listing.image_urls.forEach((u: any) => {
        if (typeof u === "string" && u.trim()) set.add(upgradeImageToHd(u));
      });
    }
    return Array.from(set);
  }, [listing.image_url, listing.image_urls]);

  const hasMultiplePhotos = rawPhotos.length > 1;
  const [galleryUnlocked, setGalleryUnlocked] = useState(!hasMultiplePhotos);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedMsg, setSubmittedMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [shareCopied, setShareCopied] = useState(false);
  const [fbAuthLoading, setFbAuthLoading] = useState(false);
  const [fbProviderEnabled, setFbProviderEnabled] = useState<boolean | null>(
    null
  );
  const [fbWelcomeBanner, setFbWelcomeBanner] = useState("");

  // Active printable / downloadable Free Report viewer
  const [unlockedReportKey, setUnlockedReportKey] = useState<
    null | "buyers_guide" | "marketing_plan" | "market_comps"
  >(null);

  const [captureModal, setCaptureModal] = useState<CaptureModalMode>(null);
  const [showEmailFormInGate, setShowEmailFormInGate] = useState(false);
  const [modalForm, setModalForm] = useState({
    fullName: "",
    phone: "",
    email: "",
    notes: "",
  });
  const [modalSubmitting, setModalSubmitting] = useState(false);
  const [modalSuccess, setModalSuccess] = useState("");
  const [modalError, setModalError] = useState("");

  const [activeNearbyCategory, setActiveNearbyCategory] =
    useState<NearbyCategory>("Schools");
  const [nearbyItems, setNearbyItems] = useState<NearbyPlaceItem[]>([]);
  const [loadingNearby, setLoadingNearby] = useState(false);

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

  // Check URL `?style=` override + pre-check whether Supabase Facebook OAuth is enabled so we NEVER hit the raw JSON error screen
  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const qStyle = sp.get("style");
      if (
        qStyle === "classic_clean" ||
        qStyle === "luxury_editorial" ||
        qStyle === "split_showcase"
      ) {
        setActiveStyle(qStyle);
      }
    }

    const sbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const sbAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (sbUrl && sbAnon) {
      fetch(`${sbUrl}/auth/v1/settings`, {
        headers: { apikey: sbAnon },
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((settings) => {
          if (settings?.external) {
            setFbProviderEnabled(Boolean(settings.external.facebook));
          }
        })
        .catch(() => {});
    }
  }, []);

  useEffect(() => {
    setForm((prev) =>
      prev.preferredDate ? prev : { ...prev, preferredDate: day1.iso }
    );

    if (!hasMultiplePhotos) {
      setGalleryUnlocked(true);
    } else {
      try {
        if (localStorage.getItem(`operreach_unlocked_${listing.id}`) === "1") {
          setGalleryUnlocked(true);
        }
      } catch {}
    }

    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("fb_unlock") === "1") {
        supabase.auth.getUser().then(async ({ data }) => {
          const authUser = data?.user;
          if (!authUser) return;

          const fbName = String(
            authUser.user_metadata?.full_name ||
              authUser.user_metadata?.name ||
              authUser.email?.split("@")[0] ||
              "Facebook Visitor"
          ).trim();
          const fbEmail = String(authUser.email || "").trim();
          const fbPhone = String(authUser.phone || "").trim();

          setGalleryUnlocked(true);
          try {
            localStorage.setItem(`operreach_unlocked_${listing.id}`, "1");
          } catch {}

          setForm((prev) => ({
            ...prev,
            fullName: prev.fullName || fbName,
            email: prev.email || fbEmail,
            phone: prev.phone || fbPhone,
          }));

          setFbWelcomeBanner(
            `Welcome, ${fbName.split(" ")[0]}! All ${rawPhotos.length} photos & property details are now unlocked.`
          );
          setTimeout(() => setFbWelcomeBanner(""), 7000);

          fetch("/api/p/tour", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              listingId: listing.id,
              tenantId: listing.tenant_id || tenant?.id || null,
              address: listing.address,
              fullName: fbName,
              phone: fbPhone,
              email: fbEmail,
              tourType: "Facebook OAuth Unlock",
              preferredDate: getLocalDateString(0),
              preferredTime: "Photo Gallery Unlock (Facebook)",
              requestType: "photos",
            }),
          }).catch(() => {});

          const cleanUrl = window.location.pathname;
          window.history.replaceState({}, "", cleanUrl);
        });
      }
    }
  }, [
    listing.id,
    listing.address,
    listing.tenant_id,
    tenant?.id,
    day1.iso,
    hasMultiplePhotos,
    rawPhotos.length,
    supabase,
  ]);

  useEffect(() => {
    const controller = new AbortController();
    async function loadNearby() {
      setLoadingNearby(true);
      try {
        const sp = new URLSearchParams();
        sp.set("address", listing.address || "Jacksonville, FL");
        sp.set("category", activeNearbyCategory);
        if (listing.latitude && listing.longitude) {
          sp.set("lat", String(listing.latitude));
          sp.set("lng", String(listing.longitude));
        }
        const res = await fetch(`/api/p/nearby?${sp.toString()}`, {
          signal: controller.signal,
        });
        const data = await res.json();
        setNearbyItems(Array.isArray(data.items) ? data.items : []);
      } catch (err: any) {
        if (err?.name !== "AbortError") {
          setNearbyItems([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadingNearby(false);
        }
      }
    }
    loadNearby();
    return () => controller.abort();
  }, [
    activeNearbyCategory,
    listing.address,
    listing.latitude,
    listing.longitude,
  ]);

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
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(
        data.error ||
          "Could not submit request. Please verify your phone number."
      );
    }

    setGalleryUnlocked(true);
    try {
      localStorage.setItem(`operreach_unlocked_${listing.id}`, "1");
    } catch {}
  };

  // Safe Facebook OAuth Handler — checks provider readiness first so visitors never land on a raw JSON error page
  const handleContinueWithFacebook = async () => {
    setModalError("");

    if (fbProviderEnabled === false) {
      if (!captureModal) {
        setCaptureModal({
          title: "Unlock All Photos & Property Details",
          subtitle:
            "Enter your name, mobile, and email below for instant access to all interior photos and price updates.",
          cta: "Unlock All Photos Now",
          tag: "Photo Gallery Unlock",
          showSocialGate: false,
        });
      }
      setShowEmailFormInGate(true);
      return;
    }

    setFbAuthLoading(true);
    try {
      const sbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const sbAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      if (sbUrl && sbAnon && fbProviderEnabled === null) {
        const check = await fetch(`${sbUrl}/auth/v1/settings`, {
          headers: { apikey: sbAnon },
        })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null);
        if (check?.external && !check.external.facebook) {
          setFbProviderEnabled(false);
          if (!captureModal) {
            setCaptureModal({
              title: "Unlock All Photos & Property Details",
              subtitle:
                "Enter your name, mobile, and email below for instant access to all interior photos and price updates.",
              cta: "Unlock All Photos Now",
              tag: "Photo Gallery Unlock",
              showSocialGate: false,
            });
          }
          setShowEmailFormInGate(true);
          setFbAuthLoading(false);
          return;
        }
      }

      const redirectTo = `${window.location.origin}${window.location.pathname}?fb_unlock=1`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "facebook",
        options: {
          redirectTo,
          scopes: "email,public_profile",
        },
      });
      if (error) {
        setShowEmailFormInGate(true);
      }
    } catch {
      setShowEmailFormInGate(true);
    } finally {
      setFbAuthLoading(false);
    }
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
        "Tour request confirmed! Our team will reach out during business hours to confirm your showing."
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

    const targetReport = captureModal.reportKey || null;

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

      if (targetReport) {
        setCaptureModal(null);
        setUnlockedReportKey(targetReport);
      } else {
        setModalSuccess(
          `Confirmed! All ${rawPhotos.length} photos and updates for ${listing.address} are now unlocked.`
        );
        setTimeout(() => {
          setCaptureModal(null);
          setModalSuccess("");
        }, 1800);
      }
    } catch (err: any) {
      setModalError(err.message || "Could not submit.");
    } finally {
      setModalSubmitting(false);
    }
  };

  const openPhotoUnlockGate = () => {
    setModalError("");
    setModalSuccess("");
    setShowEmailFormInGate(fbProviderEnabled === false);
    setCaptureModal({
      title: "Continue to View All Photos & Property Details!",
      subtitle:
        fbProviderEnabled === false
          ? "Enter your contact info below to immediately unlock the full interior photo gallery, disclosures, and price updates."
          : "Continue with Facebook for 1-click access, or enter your email & mobile below to unlock the full photo gallery.",
      cta: "Unlock All Photos Now",
      tag: "Photo Gallery Unlock",
      showSocialGate: fbProviderEnabled !== false,
    });
  };

  const openFollowModal = () => {
    setModalError("");
    setModalSuccess("");
    setShowEmailFormInGate(fbProviderEnabled === false);
    setCaptureModal({
      title: `Follow ${listing.address}`,
      subtitle:
        "Receive instant price-change alerts, status updates, and open house notifications.",
      cta: "Follow Home",
      tag: "Follow This Home Alert",
      showSocialGate: fbProviderEnabled !== false,
    });
  };

  const openContactAgentModal = () => {
    setModalError("");
    setModalSuccess("");
    setShowEmailFormInGate(true);
    setCaptureModal({
      title: `Contact ${agentName}`,
      subtitle: `Ask a direct question about ${listing.address} or request disclosures.`,
      cta: `Send Message to ${agentName.split(" ")[0]}`,
      tag: "Direct Agent Question",
      showSocialGate: false,
    });
  };

  const openResourceModal = (
    guideTitle: string,
    reportKey?: "buyers_guide" | "marketing_plan" | "market_comps"
  ) => {
    setModalError("");
    setModalSuccess("");
    setShowEmailFormInGate(true);
    setCaptureModal({
      title: guideTitle,
      subtitle:
        "Enter your contact info below to open & download your personalized local report immediately.",
      cta: "Open & Download Free Report",
      tag: `Report: ${guideTitle}`,
      reportKey,
      showSocialGate: false,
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
    window.open(
      shareUrls[platform],
      "_blank",
      "noopener,noreferrer,width=600,height=520"
    );
  };

  const agentName =
    lpConfig.agent_name || tenant?.agent_name || "Licensed Real Estate Agent";
  const agentTitle = lpConfig.agent_title || "Licensed Real Estate Agent";
  const brokerageName =
    lpConfig.brokerage_name || tenant?.brokerage || tenant?.name || preset.name;
  const agentHeadshot = upgradeImageToHd(tenant?.agent_headshot_url);
  const brokerageLogo = upgradeImageToHd(tenant?.brokerage_logo_url);
  const showBrokerageLogo =
    lpConfig.show_brokerage_logo !== false && Boolean(brokerageLogo);

  const displayPhone =
    lpConfig.direct_phone ||
    tenant?.mainline_phone_number ||
    tenant?.business_phone ||
    tenant?.retell_phone_number ||
    tenant?.agent_transfer_phone ||
    tenant?.twilio_phone_number ||
    "";
  const showOfficePhone = lpConfig.show_office_phone !== false;
  const officePhone = showOfficePhone
    ? lpConfig.office_phone ||
      tenant?.office_phone ||
      tenant?.business_phone ||
      ""
    : "";
  const showLicenseNumber = lpConfig.show_license_number !== false;
  const licenseNumber = showLicenseNumber
    ? lpConfig.license_number ||
      tenant?.license_number ||
      tenant?.mainline_config?.license_number ||
      ""
    : "";
  const contactCtaLabel =
    lpConfig.cta_label || `Contact ${agentName.split(" ")[0]}`;

  // Pass listing price & sqft context into the valuation link so comps anchor accurately to real local PPSF
  const listPriceNum = Number(listing.price || 0);
  const listSqftNum = Number(listing.sqft || 0);
  const localPpsf =
    listPriceNum > 50000 && listSqftNum > 400
      ? Math.round(listPriceNum / listSqftNum)
      : 215;

  const valuationHref = tenant?.id
    ? `/valuation/${tenant.id}?refListing=${encodeURIComponent(
        listing.id || ""
      )}&ppsf=${localPpsf}`
    : "#schedule-tour";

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
    ...(listSqftNum > 0
      ? [
          {
            label: "Living Area",
            value: `${listSqftNum.toLocaleString()} SqFt ($${localPpsf}/SqFt)`,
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

  const interiorPhotos = rawPhotos.slice(1);
  const previewCount =
    interiorPhotos.length >= 5
      ? 3
      : interiorPhotos.length >= 3
      ? 2
      : interiorPhotos.length >= 1
      ? 1
      : 0;

  const unlockedPreviewPhotos = interiorPhotos.slice(0, previewCount);
  const remainingLockedPhotos = interiorPhotos.slice(previewCount);
  const maxLightboxCount = galleryUnlocked
    ? rawPhotos.length
    : Math.min(rawPhotos.length, 1 + previewCount);

  const encodedMapQuery = encodeURIComponent(
    `${activeNearbyCategory} near ${listing.address || "Jacksonville, FL"}`
  );

  const pageBg = isLight
    ? "bg-slate-50 text-slate-900"
    : "bg-[#0B0D10] text-white";
  const cardBg = isLight
    ? "bg-white border-slate-200 text-slate-900 shadow-sm"
    : "bg-[#14181F] border-white/10 text-white";
  const subCardBg = isLight
    ? "bg-slate-50 border-slate-200 text-slate-900"
    : "bg-[#0D0F12] border-white/10 text-white";
  const inputBg = isLight
    ? "bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-slate-500"
    : "bg-[#0D0F12] border-white/15 text-white placeholder:text-gray-500 focus:border-white/40";
  const mutedText = isLight ? "text-slate-600" : "text-gray-400";
  const bodyText = isLight ? "text-slate-700" : "text-gray-300";

  return (
    <div
      data-theme={themeMode}
      style={{ "--brand-color": brandColor } as React.CSSProperties}
      className={`min-h-screen transition-colors ${pageBg}`}
    >
      {/* DEDICATED 1-PAGE EXECUTIVE PRINT BROCHURE */}
      <div className="hidden print:block bg-white text-slate-900 p-8 max-w-4xl mx-auto space-y-5">
        <div
          className="flex items-center justify-between border-b-4 pb-4"
          style={{ borderColor: brandColor }}
        >
          <div>
            <div
              className="text-xs font-bold uppercase tracking-widest"
              style={{ color: brandColor }}
            >
              {listing.status || "FEATURED PROPERTY"}
            </div>
            <h1 className="text-2xl font-extrabold text-slate-900 mt-0.5">
              {listing.address}
            </h1>
          </div>
          <div className="text-right">
            <div
              className="text-3xl font-extrabold"
              style={{ color: brandColor }}
            >
              ${listPriceNum.toLocaleString()}
            </div>
            <div className="text-xs font-semibold text-slate-600">
              {listing.beds || 0} Beds • {listing.baths || 0} Baths
              {listSqftNum > 0
                ? ` • ${listSqftNum.toLocaleString()} SqFt`
                : ""}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-12 gap-3 h-72">
          <div
            className={`${
              rawPhotos.length > 1 ? "col-span-8" : "col-span-12"
            } h-full rounded-xl overflow-hidden bg-slate-100 border border-slate-200`}
          >
            {rawPhotos[0] && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={rawPhotos[0]}
                alt={listing.address}
                className="w-full h-full object-cover"
              />
            )}
          </div>
          {rawPhotos.length > 1 && (
            <div className="col-span-4 h-full grid grid-rows-2 gap-3">
              {rawPhotos.slice(1, 3).map((u, i) => (
                <div
                  key={i}
                  className="rounded-xl overflow-hidden bg-slate-100 border border-slate-200"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={u}
                    alt="Interior"
                    className="w-full h-full object-cover"
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-12 gap-6 pt-2">
          <div className="col-span-7 space-y-3">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-800">
              Property Highlights &amp; Description
            </h2>
            <p className="text-xs text-slate-700 leading-relaxed">
              {listing.description ||
                `Schedule your private tour of ${listing.address}. Featuring ${
                  listing.beds || 3
                } bedrooms and ${
                  listing.baths || 2
                } bathrooms. Contact ${agentName} with ${brokerageName} for complete disclosures, showing times, and financing options.`}
            </p>
          </div>

          <div className="col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
              Property Specifications
            </h3>
            <div className="divide-y divide-slate-200 text-xs">
              {propertyDetailsRows.map((r) => (
                <div key={r.label} className="py-1.5 flex justify-between">
                  <span className="text-slate-500">{r.label}</span>
                  <strong className="text-slate-900">{r.value}</strong>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="border-t-2 border-slate-200 pt-4 flex items-center justify-between">
          <div className="flex items-center gap-3.5">
            {agentHeadshot && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={agentHeadshot}
                alt={agentName}
                decoding="async"
                className="w-20 h-20 rounded-2xl object-cover object-top border-2"
                style={{ borderColor: brandColor }}
              />
            )}
            <div className="text-xs space-y-0.5">
              <div className="text-base font-extrabold text-slate-900">
                {agentName}
              </div>
              <div className="font-bold" style={{ color: brandColor }}>
                {brokerageName}
              </div>
              {displayPhone && <div>Direct: {displayPhone}</div>}
              {licenseNumber && <div>License #: {licenseNumber}</div>}
            </div>
          </div>

          <div className="text-right space-y-1">
            {showBrokerageLogo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={brokerageLogo}
                alt={brokerageName}
                className="h-12 w-auto object-contain ml-auto"
              />
            )}
            {showCourtesyCredit && (
              <div className="text-[10px] text-slate-500">
                Listing courtesy of {courtesyText}
              </div>
            )}
            <div className="text-[10px] text-slate-400">
              Equal Housing Opportunity • REALTOR®
            </div>
          </div>
        </div>
      </div>

      {/* INTERACTIVE WEB EXPERIENCE */}
      <div className="print:hidden">
        {/* Floating Share & Style Switcher Dock */}
        <div className="hidden md:flex fixed left-3 top-1/2 -translate-y-1/2 z-40 flex-col gap-2 bg-black/75 backdrop-blur-md p-2 rounded-2xl border border-white/15 text-white shadow-xl">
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
          <button
            type="button"
            onClick={() =>
              setActiveStyle((curr) =>
                curr === "classic_clean"
                  ? "luxury_editorial"
                  : curr === "luxury_editorial"
                  ? "split_showcase"
                  : "classic_clean"
              )
            }
            title="Switch Landing Page Theme Style"
            className="w-9 h-9 rounded-xl hover:bg-amber-500/30 text-amber-300 flex items-center justify-center transition cursor-pointer border-t border-white/10 pt-1"
          >
            <Palette size={15} />
          </button>
        </div>

        <div
          style={{
            backgroundColor:
              activeStyle === "luxury_editorial" ? "#111827" : brandColor,
          }}
          className="w-full py-2 px-4 text-center text-white text-xs font-extrabold uppercase tracking-widest shadow-sm"
        >
          {listing.status || "FOR SALE"} • {listing.address}
        </div>

        {fbWelcomeBanner && (
          <div className="bg-emerald-600 text-white text-xs font-semibold px-4 py-2.5 text-center flex items-center justify-center gap-2">
            <CheckCircle2 size={15} />
            <span>{fbWelcomeBanner}</span>
          </div>
        )}

        {/* Sticky Top Header with Crisp HD Agent Avatar */}
        <header
          className={`border-b backdrop-blur sticky top-0 z-30 ${
            isLight
              ? "bg-white/95 border-slate-200 text-slate-900"
              : "bg-[#111317]/95 border-white/10 text-white"
          }`}
        >
          <div className="max-w-6xl mx-auto px-5 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              {agentHeadshot ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={agentHeadshot}
                  alt={agentName}
                  decoding="async"
                  fetchPriority="high"
                  style={{ borderColor: brandColor }}
                  className="w-11 h-11 rounded-full object-cover object-top border-2 shrink-0 bg-slate-100"
                />
              ) : showBrokerageLogo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={brokerageLogo}
                  alt={brokerageName}
                  className="h-9 w-auto object-contain rounded"
                />
              ) : (
                <div
                  style={{ backgroundColor: brandColor, color: "#ffffff" }}
                  className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm shrink-0"
                >
                  <Building2 size={18} />
                </div>
              )}
              <div className="min-w-0">
                <div className="text-sm font-bold truncate">{agentName}</div>
                <div className={`text-[11px] truncate ${mutedText}`}>
                  {brokerageName}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              {walkthrough.kind && (
                <button
                  type="button"
                  onClick={() =>
                    document
                      .getElementById("video-walkthrough")
                      ?.scrollIntoView({ behavior: "smooth" })
                  }
                  className="hidden md:inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30 cursor-pointer"
                >
                  <PlayCircle size={14} />
                  <span>Video Walkthrough</span>
                </button>
              )}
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

        {/* HERO SECTION — Adapts to Active Landing Page Style (Split Showcase vs Full-Bleed Classic / Luxury) */}
        {activeStyle === "split_showcase" ? (
          <section className="max-w-6xl mx-auto px-5 pt-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 rounded-3xl overflow-hidden border border-slate-200 dark:border-white/10 shadow-xl bg-slate-900">
              <div className="lg:col-span-8 h-[420px] relative">
                {rawPhotos[0] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={rawPhotos[0]}
                    alt={listing.address}
                    onClick={() => setLightboxIdx(0)}
                    className="w-full h-full object-cover cursor-pointer"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-gray-400">
                    Property Hero Photo
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent pointer-events-none" />
                <div className="absolute bottom-5 left-5 right-5 text-white space-y-2">
                  <span
                    style={{ backgroundColor: brandColor }}
                    className="inline-block text-[11px] font-bold uppercase px-3 py-1 rounded-full"
                  >
                    {listing.status || "For Sale"}
                  </span>
                  <h1 className="text-2xl sm:text-4xl font-extrabold uppercase">
                    {listing.address}
                  </h1>
                </div>
              </div>
              <div className="lg:col-span-4 p-6 flex flex-col justify-between bg-slate-950 text-white space-y-4">
                <div className="space-y-3">
                  <div className="text-xs uppercase tracking-wider text-slate-400 font-semibold">
                    Offered At
                  </div>
                  <div className="text-3xl font-extrabold text-white">
                    ${listPriceNum.toLocaleString()}
                  </div>
                  <div className="flex flex-wrap gap-3 text-xs text-slate-300 pt-1">
                    <span>{listing.beds || 0} Beds</span>•
                    <span>{listing.baths || 0} Baths</span>
                    {listSqftNum > 0 && (
                      <>
                        •<span>{listSqftNum.toLocaleString()} SqFt</span>
                      </>
                    )}
                  </div>
                  {showCourtesyCredit && (
                    <p className="text-xs text-amber-300 pt-1">
                      Listing courtesy of {courtesyText}
                    </p>
                  )}
                </div>

                <div className="space-y-2.5">
                  {walkthrough.kind && (
                    <button
                      type="button"
                      onClick={() =>
                        document
                          .getElementById("video-walkthrough")
                          ?.scrollIntoView({ behavior: "smooth" })
                      }
                      className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <PlayCircle size={15} />
                      <span>Watch Video Walkthrough</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={openFollowModal}
                    style={{ backgroundColor: brandColor }}
                    className="w-full py-2.5 px-4 rounded-xl text-white font-bold text-xs cursor-pointer"
                  >
                    Follow This Home
                  </button>
                </div>
              </div>
            </div>
          </section>
        ) : (
          <section className="relative h-[62vh] min-h-[430px] w-full bg-slate-900 overflow-hidden">
            {rawPhotos[0] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={rawPhotos[0]}
                alt={listing.address}
                onClick={() => setLightboxIdx(0)}
                className="w-full h-full object-cover cursor-pointer"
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
                  {listSqftNum > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                      <Maximize2 size={15} /> {listSqftNum.toLocaleString()} SqFt
                    </span>
                  )}
                  {listing.lot_size && <span>• {listing.lot_size}</span>}
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={openFollowModal}
                    className="px-5 py-2.5 rounded-lg border-2 border-white bg-black/45 hover:bg-white hover:text-slate-900 text-white text-sm font-bold transition cursor-pointer backdrop-blur-xs"
                  >
                    Follow This Home
                  </button>

                  {walkthrough.kind && (
                    <button
                      type="button"
                      onClick={() =>
                        document
                          .getElementById("video-walkthrough")
                          ?.scrollIntoView({ behavior: "smooth" })
                      }
                      className="px-4 py-2.5 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-bold transition cursor-pointer inline-flex items-center gap-1.5 shadow"
                    >
                      <PlayCircle size={15} />
                      <span>Watch Video Walkthrough</span>
                    </button>
                  )}

                  {hasMultiplePhotos && (
                    <button
                      type="button"
                      onClick={() =>
                        document
                          .getElementById("photo-gallery")
                          ?.scrollIntoView({ behavior: "smooth" })
                      }
                      className="px-4 py-2.5 rounded-lg bg-white/15 hover:bg-white/25 backdrop-blur-xs text-white text-xs font-semibold border border-white/25 transition cursor-pointer inline-flex items-center gap-1.5"
                    >
                      {!galleryUnlocked && remainingLockedPhotos.length > 0 && (
                        <Lock size={13} />
                      )}
                      <span>View All {rawPhotos.length} Photos</span>
                    </button>
                  )}
                </div>

                {showCourtesyCredit && (
                  <div className="text-xs font-medium text-amber-200 drop-shadow">
                    Listing courtesy of {courtesyText}
                  </div>
                )}
              </div>
            </div>

            <div className="absolute bottom-6 left-5 sm:left-auto sm:right-8 max-w-6xl">
              <div
                style={{ backgroundColor: brandColor }}
                className="px-5 py-3 rounded-xl text-white shadow-2xl flex items-center gap-2.5"
              >
                <Home size={20} />
                <span className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                  ${listPriceNum.toLocaleString()}
                </span>
              </div>
            </div>
          </section>
        )}

        {/* Two-Column Conversion Layout */}
        <main className="max-w-6xl mx-auto px-5 py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* LEFT COLUMN (4 cols) */}
          <aside
            id="schedule-tour"
            className="lg:col-span-4 space-y-5 order-2 lg:order-1"
          >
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
                    openResourceModal(
                      "Local Market & Comps Report",
                      "market_comps"
                    )
                  }
                  className="w-full py-2.5 text-left hover:underline flex items-center justify-between cursor-pointer"
                >
                  <span>Get Neighborhood Comps &amp; Off-Market List</span>
                  <ExternalLink size={12} className={mutedText} />
                </button>
                <a
                  href={valuationHref}
                  className="w-full py-2.5 flex items-center justify-between hover:underline"
                >
                  <span>Homes Are Selling Fast — Check Your Value</span>
                  <ExternalLink size={12} className={mutedText} />
                </a>
              </div>
            </div>

            {/* Schedule a Tour */}
            <div
              className={`border rounded-2xl p-5 space-y-4 shadow-md ${cardBg}`}
            >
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
                              ? {
                                  backgroundColor: brandColor,
                                  color: "#ffffff",
                                }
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

                  <div>
                    <label
                      className={`block text-[11px] font-semibold mb-1.5 ${mutedText}`}
                    >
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
                        style={{ colorScheme: isLight ? "light" : "dark" }}
                        value={form.preferredDate}
                        onChange={(e) =>
                          setForm({ ...form, preferredDate: e.target.value })
                        }
                        className={`mt-1.5 w-full border rounded-lg px-3 py-2 outline-none ${inputBg}`}
                      />
                    )}
                  </div>

                  <div>
                    <label
                      className={`block text-[11px] font-semibold mb-1 ${mutedText}`}
                    >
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
                    onChange={(e) =>
                      setForm({ ...form, phone: e.target.value })
                    }
                    className={`w-full border rounded-lg px-3 py-2.5 outline-none ${inputBg}`}
                  />
                  <input
                    type="email"
                    placeholder="Email Address"
                    value={form.email}
                    onChange={(e) =>
                      setForm({ ...form, email: e.target.value })
                    }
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
                        : !galleryUnlocked && remainingLockedPhotos.length > 0
                        ? "Schedule a Tour & Unlock Photos"
                        : "Schedule a Tour"}
                    </span>
                  </button>
                </form>
              )}
            </div>

            {/* Crisp HD Agent Profile Card */}
            <div className={`border rounded-2xl p-5 space-y-4 ${cardBg}`}>
              <div className="flex items-center gap-4">
                {agentHeadshot ? (
                  <div
                    style={{ borderColor: brandColor }}
                    className="w-20 h-20 rounded-2xl overflow-hidden border-2 shrink-0 bg-slate-100 shadow-sm"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={agentHeadshot}
                      alt={agentName}
                      decoding="async"
                      fetchPriority="high"
                      className="w-full h-full object-cover object-top"
                    />
                  </div>
                ) : (
                  <div
                    style={{ backgroundColor: brandColor }}
                    className="w-20 h-20 rounded-2xl text-white font-bold text-xl flex items-center justify-center shrink-0"
                  >
                    {agentName.slice(0, 2).toUpperCase()}
                  </div>
                )}

                <div className="min-w-0 text-xs space-y-1">
                  <div className="font-extrabold text-base leading-snug">
                    {agentName}
                  </div>
                  <div className="font-medium opacity-85">{agentTitle}</div>
                  <div className="font-bold" style={{ color: brandColor }}>
                    {brokerageName}
                  </div>
                </div>
              </div>

              <div className={`text-xs space-y-1 ${mutedText}`}>
                {displayPhone && <div>Direct: {displayPhone}</div>}
                {officePhone && officePhone !== displayPhone && (
                  <div>Office: {officePhone}</div>
                )}
                {listing.mls_number && <div>MLS#: {listing.mls_number}</div>}
                {licenseNumber && <div>License #: {licenseNumber}</div>}
              </div>

              <button
                type="button"
                onClick={openContactAgentModal}
                style={{ backgroundColor: brandColor }}
                className="w-full py-2.5 rounded-lg text-white text-xs font-bold hover:opacity-90 transition cursor-pointer"
              >
                {contactCtaLabel}
              </button>

              {showBrokerageLogo && (
                <div
                  className={`pt-3 border-t ${
                    isLight ? "border-slate-200" : "border-white/10"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={brokerageLogo}
                    alt={brokerageName}
                    decoding="async"
                    className="h-12 w-auto object-contain"
                  />
                </div>
              )}
            </div>
          </aside>

          {/* RIGHT COLUMN (8 cols) */}
          <div className="lg:col-span-8 space-y-8 order-1 lg:order-2">
            {/* VIDEO WALKTHROUGH SECTION (Renders automatically when video_walkthrough_url is added in Listings!) */}
            {walkthrough.kind && (
              <div
                id="video-walkthrough"
                className={`border rounded-2xl p-6 space-y-4 ${cardBg}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-bold flex items-center gap-2">
                    <PlayCircle size={20} style={{ color: brandColor }} />
                    <span>Property Video Walkthrough</span>
                  </h2>
                  <span className={`text-xs ${mutedText}`}>
                    Full HD Tour • {listing.address?.split(",")[0]}
                  </span>
                </div>

                <div className="w-full aspect-video rounded-xl overflow-hidden bg-black border border-slate-200 dark:border-white/10 shadow-lg">
                  {walkthrough.kind === "video" ? (
                    <video
                      src={walkthrough.src}
                      controls
                      playsInline
                      preload="metadata"
                      poster={rawPhotos[0] || undefined}
                      className="w-full h-full object-contain bg-black"
                    />
                  ) : (
                    <iframe
                      src={walkthrough.src}
                      title={`${listing.address} Video Walkthrough`}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                      allowFullScreen
                      className="w-full h-full border-0"
                    />
                  )}
                </div>
              </div>
            )}

            {/* INTERIOR PHOTO GALLERY */}
            {hasMultiplePhotos && (
              <div
                id="photo-gallery"
                className={`border rounded-2xl p-6 space-y-4 ${cardBg}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-bold">
                    Property Photo Gallery ({rawPhotos.length} Photos)
                  </h2>
                  {!galleryUnlocked && remainingLockedPhotos.length > 0 ? (
                    <span className="text-xs font-semibold text-amber-500 inline-flex items-center gap-1">
                      <Lock size={13} /> Showing {unlockedPreviewPhotos.length}{" "}
                      Preview{unlockedPreviewPhotos.length === 1 ? "" : "s"} •
                      Unlock {remainingLockedPhotos.length} More
                    </span>
                  ) : (
                    <span className={`text-xs ${mutedText}`}>
                      All {rawPhotos.length} photos unlocked • Click any photo
                      to enlarge
                    </span>
                  )}
                </div>

                {galleryUnlocked || remainingLockedPhotos.length === 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {interiorPhotos.map((url, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setLightboxIdx(idx + 1)}
                        className="overflow-hidden rounded-xl group cursor-pointer focus:outline-none"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={url}
                          alt={`${listing.address} photo ${idx + 2}`}
                          decoding="async"
                          className="w-full h-44 object-cover rounded-xl group-hover:scale-105 transition duration-300"
                        />
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="space-y-4">
                    {unlockedPreviewPhotos.length > 0 && (
                      <div
                        className={`grid gap-3 ${
                          unlockedPreviewPhotos.length === 1
                            ? "grid-cols-1"
                            : unlockedPreviewPhotos.length === 2
                            ? "grid-cols-2"
                            : "grid-cols-1 sm:grid-cols-3"
                        }`}
                      >
                        {unlockedPreviewPhotos.map((url, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setLightboxIdx(idx + 1)}
                            className="relative overflow-hidden rounded-xl group cursor-pointer focus:outline-none"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={url}
                              alt={`${listing.address} preview ${idx + 1}`}
                              decoding="async"
                              className="w-full h-48 object-cover rounded-xl group-hover:scale-105 transition duration-300"
                            />
                            <span className="absolute bottom-2 right-2 bg-black/65 text-white text-[10px] font-semibold px-2 py-0.5 rounded-full">
                              Preview {idx + 1}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="relative">
                      <div className="grid grid-cols-2 gap-3 blur-md select-none pointer-events-none opacity-65">
                        {remainingLockedPhotos.slice(0, 4).map((url, idx) => (
                          <div key={idx} className="overflow-hidden rounded-xl">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={url}
                              alt="Locked interior"
                              className="w-full h-44 object-cover rounded-xl"
                            />
                          </div>
                        ))}
                      </div>

                      <div className="absolute inset-0 flex items-center justify-center p-4">
                        <div
                          className={`border rounded-2xl p-6 max-w-sm w-full text-center space-y-3 shadow-2xl ${
                            isLight
                              ? "bg-white/95 border-slate-200 text-slate-900"
                              : "bg-[#0D0F12]/95 border-white/15 text-white"
                          }`}
                        >
                          <Lock size={22} className="mx-auto text-amber-500" />
                          <div className="text-base font-bold">
                            Unlock {remainingLockedPhotos.length} More Photo
                            {remainingLockedPhotos.length === 1
                              ? ""
                              : "s"}{" "}
                            &amp; Price Sheet
                          </div>
                          <p className={`text-xs ${mutedText}`}>
                            {fbProviderEnabled === false
                              ? "Enter your email & mobile to unlock the full interior gallery immediately."
                              : "Continue with Facebook for 1-click access, or use your email to view the full interior gallery."}
                          </p>
                          {fbProviderEnabled !== false && (
                            <button
                              type="button"
                              disabled={fbAuthLoading}
                              onClick={handleContinueWithFacebook}
                              className="w-full py-2.5 px-4 rounded-lg bg-[#1877F2] hover:bg-[#166FE5] disabled:opacity-60 text-white text-xs font-bold transition cursor-pointer inline-flex items-center justify-center gap-2"
                            >
                              {fbAuthLoading ? (
                                <Loader2 size={14} className="animate-spin" />
                              ) : (
                                <span className="font-extrabold text-sm">
                                  f
                                </span>
                              )}
                              <span>
                                {fbAuthLoading
                                  ? "Connecting..."
                                  : "Continue with Facebook"}
                              </span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              openPhotoUnlockGate();
                              setShowEmailFormInGate(true);
                            }}
                            style={
                              fbProviderEnabled === false
                                ? {
                                    backgroundColor: brandColor,
                                    color: "#ffffff",
                                  }
                                : undefined
                            }
                            className={
                              fbProviderEnabled === false
                                ? "w-full py-2.5 px-4 rounded-lg text-xs font-bold cursor-pointer"
                                : `text-xs underline cursor-pointer ${mutedText}`
                            }
                          >
                            {fbProviderEnabled === false
                              ? "Unlock All Photos Now"
                              : "or continue with your email instead"}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Property Overview & Details Table */}
            <div
              className={`border rounded-2xl p-6 sm:p-7 space-y-6 ${cardBg}`}
            >
              <div>
                <h2 className="text-2xl font-extrabold tracking-tight">
                  {listing.address}
                </h2>
                <p
                  className={`mt-3 text-sm leading-relaxed whitespace-pre-line ${bodyText}`}
                >
                  {listing.description ||
                    `Welcome to ${listing.address}. Contact ${agentName} with ${brokerageName} today to schedule your private tour or request full property disclosures.`}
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

            {/* 4-Point Mechanics */}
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
                      <div className="text-sm font-semibold mt-0.5">
                        {m.value}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Seller Lead Magnet */}
            <div className="relative rounded-2xl overflow-hidden border border-slate-800 bg-gradient-to-r from-slate-950 via-slate-900 to-cyan-950 text-white p-6 sm:p-8 shadow-xl">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                <div className="md:col-span-6 space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                    Neighborhood Valuation Benchmark (${localPpsf}/SqFt)
                  </div>
                  <h2 className="text-2xl font-extrabold leading-tight">
                    Nearby Sales Affect Your Home&apos;s Value
                  </h2>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    See how active listings and recent neighborhood closings
                    impact what qualified buyers would pay for your home today.
                  </p>
                </div>

                <div className="md:col-span-6 bg-teal-600/90 border border-teal-400/40 rounded-xl p-5 space-y-3 shadow-lg">
                  <h3 className="text-lg font-extrabold">
                    What Is Your Home Worth NOW?
                  </h3>
                  <p className="text-xs text-teal-50 leading-relaxed">
                    Get your updated neighborhood home value range &amp; net
                    proceeds estimate in 15 seconds.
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

            {/* Real Estate Resource Center — Opens Instant Printable / Downloadable Branded Reports! */}
            <div className={`border rounded-2xl p-6 space-y-4 ${cardBg}`}>
              <div>
                <h2 className="text-lg font-bold">
                  Real Estate Resource Center
                </h2>
                <p className={`text-xs ${mutedText}`}>
                  Instant Downloadable Reports for Homeowners, Sellers &amp;
                  Buyers
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                {(
                  [
                    {
                      key: "buyers_guide",
                      title: "Complete Home Buyer's Guide",
                      desc: "Step-by-step financing, inspection & closing checklist.",
                      accent: "from-blue-600 to-indigo-700",
                    },
                    {
                      key: "marketing_plan",
                      title: "100+ Point Home Marketing Plan",
                      desc: "How we position listings for maximum buyer competition.",
                      accent: "from-emerald-600 to-teal-700",
                    },
                    {
                      key: "market_comps",
                      title: "Local Market & Comps Report",
                      desc: `Neighborhood price/SqFt ($${localPpsf}/sf) & pricing benchmarks.`,
                      accent: "from-amber-500 to-orange-600",
                    },
                  ] as const
                ).map((guide) => (
                  <button
                    key={guide.key}
                    type="button"
                    onClick={() => openResourceModal(guide.title, guide.key)}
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
                      <Download size={13} />
                      <span>Download Free Report</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Interactive Map + Nearby Schools & Amenities */}
            <div className={`border rounded-2xl p-6 space-y-5 ${cardBg}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold flex items-center gap-2">
                  <MapPin size={18} style={{ color: brandColor }} />
                  <span>Schools, Street Map &amp; Nearby Amenities</span>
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

              <div className="flex flex-wrap gap-2 text-xs">
                {(
                  [
                    "Schools",
                    "Restaurants",
                    "Coffee",
                    "Groceries",
                    "Shopping",
                    "Parks",
                  ] as NearbyCategory[]
                ).map((cat) => {
                  const active = activeNearbyCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setActiveNearbyCategory(cat)}
                      style={
                        active
                          ? {
                              backgroundColor: brandColor,
                              borderColor: brandColor,
                              color: "#ffffff",
                            }
                          : undefined
                      }
                      className={`px-3.5 py-1.5 rounded-full border font-semibold transition cursor-pointer ${
                        active
                          ? ""
                          : isLight
                          ? "bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200"
                          : "bg-[#0D0F12] border-white/15 text-gray-300 hover:text-white"
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>

              <div className="w-full h-72 rounded-xl overflow-hidden border border-slate-200 dark:border-white/10">
                <iframe
                  title="Property Location & Nearby Map"
                  width="100%"
                  height="100%"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  src={`https://maps.google.com/maps?q=${encodedMapQuery}&t=&z=13&ie=UTF8&iwloc=&output=embed`}
                />
              </div>

              <div className={`border rounded-xl p-4 space-y-3 ${subCardBg}`}>
                <div className="flex items-center justify-between">
                  <div className="text-sm font-bold flex items-center gap-2">
                    {activeNearbyCategory === "Schools" ? (
                      <GraduationCap size={17} style={{ color: brandColor }} />
                    ) : (
                      <MapPin size={16} style={{ color: brandColor }} />
                    )}
                    <span>
                      Nearby {activeNearbyCategory} around{" "}
                      {listing.address?.split(",")[0]}
                    </span>
                  </div>
                </div>

                {loadingNearby ? (
                  <div className="py-6 text-center text-xs text-gray-400 flex items-center justify-center gap-2">
                    <Loader2 size={14} className="animate-spin" />
                    <span>
                      Loading nearby {activeNearbyCategory.toLowerCase()}...
                    </span>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-white/10 max-h-64 overflow-y-auto">
                    {nearbyItems.map((place) => (
                      <a
                        key={place.id}
                        href={
                          place.mapsUrl ||
                          `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                            `${place.name} ${listing.address || ""}`
                          )}`
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="py-2.5 flex items-center justify-between gap-3 text-xs hover:opacity-80 transition"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {place.ratingBadge && (
                            <div
                              style={{
                                backgroundColor: `${brandColor}18`,
                                borderColor: `${brandColor}55`,
                                color: brandColor,
                              }}
                              className="w-11 h-11 rounded-xl border font-extrabold text-xs flex flex-col items-center justify-center shrink-0"
                            >
                              <span>{place.ratingBadge}</span>
                              <span className="text-[8px] uppercase font-semibold opacity-80">
                                Rating
                              </span>
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-bold text-sm truncate flex items-center gap-1">
                              <span className="truncate">{place.name}</span>
                              <ExternalLink
                                size={11}
                                className="shrink-0 opacity-60"
                              />
                            </div>
                            <div className={`truncate ${mutedText}`}>
                              {place.subtitle}
                            </div>
                          </div>
                        </div>
                        <span className="font-semibold shrink-0 text-xs px-2.5 py-1 rounded-full bg-slate-200/70 dark:bg-white/10">
                          {place.distanceMiles}
                        </span>
                      </a>
                    ))}
                  </div>
                )}
              </div>

              <div
                className={`border rounded-xl p-4 flex items-center justify-between gap-3 ${subCardBg}`}
              >
                <div className="flex items-center gap-3">
                  <Printer size={20} style={{ color: brandColor }} />
                  <div>
                    <div className="text-sm font-bold">
                      Print Property Brochure
                    </div>
                    <div className={`text-xs ${mutedText}`}>
                      Generates a clean 1-page branded PDF property flyer with
                      photos &amp; specs
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  style={{ backgroundColor: brandColor }}
                  className="px-4 py-2 rounded-lg text-xs font-bold text-white hover:opacity-90 shrink-0 cursor-pointer"
                >
                  Print Flyer
                </button>
              </div>
            </div>
          </div>
        </main>

        {/* Compliance Footer with Crisp HD Headshot */}
        <footer
          className={`border-t mt-12 py-10 px-5 text-xs ${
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
                  decoding="async"
                  style={{ borderColor: brandColor }}
                  className="w-20 h-20 rounded-2xl object-cover object-top border-2 shadow-sm"
                />
              )}
              <div className="font-bold text-sm">{agentName}</div>
              <div className="font-semibold">{brokerageName}</div>
              <div className={mutedText}>{agentTitle}</div>
              {displayPhone && <div>Direct: {displayPhone}</div>}
              {officePhone && officePhone !== displayPhone && (
                <div>Office: {officePhone}</div>
              )}
              {licenseNumber && <div>License #: {licenseNumber}</div>}
              {showBrokerageLogo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={brokerageLogo}
                  alt={brokerageName}
                  decoding="async"
                  className="h-10 w-auto object-contain pt-1"
                />
              )}
            </div>

            <div className="space-y-2">
              <div className="font-bold text-sm">Resources &amp; Reports</div>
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
                    openResourceModal(
                      "Complete Home Buyer's Guide",
                      "buyers_guide"
                    )
                  }
                  className="hover:underline cursor-pointer"
                >
                  Download Complete Home Buyer&apos;s Guide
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
                Equal Housing Opportunity • REALTOR®. Information deemed
                reliable but not guaranteed. By submitting your contact
                information, you agree to receive property updates via call,
                text, or email during standard business hours (reply STOP
                anytime to opt out).
              </p>
            </div>
          </div>
        </footer>

        {/* INSTANT FREE REPORT VIEWER & PDF DOWNLOAD MODAL */}
        {unlockedReportKey && (
          <div
            onClick={() => setUnlockedReportKey(null)}
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl max-h-[88vh] overflow-y-auto bg-white text-slate-900 rounded-2xl shadow-2xl p-6 sm:p-8 space-y-5"
            >
              <div
                className="flex items-start justify-between gap-4 border-b-2 pb-4"
                style={{ borderColor: brandColor }}
              >
                <div>
                  <div
                    className="text-xs font-bold uppercase tracking-wider"
                    style={{ color: brandColor }}
                  >
                    {brokerageName} • Complimentary Client Report
                  </div>
                  <h3 className="text-xl font-extrabold mt-0.5">
                    {unlockedReportKey === "buyers_guide"
                      ? "Complete Home Buyer's Guide & Closing Checklist"
                      : unlockedReportKey === "marketing_plan"
                      ? "100+ Point High-Exposure Home Marketing Plan"
                      : `Local Market & Comps Snapshot: ${listing.address}`}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setUnlockedReportKey(null)}
                  className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {unlockedReportKey === "buyers_guide" && (
                <div className="space-y-3 text-xs leading-relaxed text-slate-700">
                  <p className="font-semibold text-slate-900 text-sm">
                    5-Step Roadmap from Pre-Approval to Keys in Hand:
                  </p>
                  <ol className="list-decimal pl-5 space-y-2">
                    <li>
                      <strong>Same-Day Pre-Approval &amp; Rate Strategy:</strong>{" "}
                      Locking your comfortable monthly payment range and seller
                      closing-cost credits before touring.
                    </li>
                    <li>
                      <strong>Private Showings &amp; Off-Market Access:</strong>{" "}
                      Touring active MLS listings plus upcoming homes around{" "}
                      {listing.address?.split(",")[1]?.trim() || "your target area"}.
                    </li>
                    <li>
                      <strong>Comparable Sales Offer Protection:</strong>{" "}
                      Structuring price, inspection periods, and appraisal
                      contingencies using verified sold comps.
                    </li>
                    <li>
                      <strong>4-Point Inspection &amp; Insurance Check:</strong>{" "}
                      Verifying Roof, HVAC, Electrical, and Plumbing age to keep
                      homeowners insurance low.
                    </li>
                    <li>
                      <strong>Final Walkthrough &amp; Closing Day:</strong>{" "}
                      Confirming agreed repairs, wire-fraud verification, and
                      homestead exemption filing.
                    </li>
                  </ol>
                </div>
              )}

              {unlockedReportKey === "marketing_plan" && (
                <div className="space-y-3 text-xs leading-relaxed text-slate-700">
                  <p className="font-semibold text-slate-900 text-sm">
                    How {agentName} &amp; {brokerageName} Maximize Your Sale
                    Price:
                  </p>
                  <ul className="list-disc pl-5 space-y-2">
                    <li>
                      <strong>HD Photography, Aerials &amp; Video Walkthrough:</strong>{" "}
                      Dedicated single-property website with interactive lead
                      capture and instant buyer text follow-up.
                    </li>
                    <li>
                      <strong>Targeted Meta &amp; Social Media Ad Campaigns:</strong>{" "}
                      Geo-targeted Facebook, Instagram, and relocation ads
                      reaching active buyers within 15–50 miles.
                    </li>
                    <li>
                      <strong>Database &amp; AI Buyer Matching:</strong>{" "}
                      Immediate SMS alerts to pre-qualified buyers searching
                      your zip code and bedroom count.
                    </li>
                    <li>
                      <strong>Offer Negotiation &amp; Net-Sheet Transparency:</strong>{" "}
                      Side-by-side net proceeds comparison across financing
                      types, contingencies, and closing timelines.
                    </li>
                  </ul>
                </div>
              )}

              {unlockedReportKey === "market_comps" && (
                <div className="space-y-3 text-xs leading-relaxed text-slate-700">
                  <div className="grid grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4 text-center">
                    <div>
                      <div className="text-[11px] text-slate-500">
                        Subject List Price
                      </div>
                      <div className="text-base font-extrabold text-slate-900">
                        ${listPriceNum.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">
                        Price / SqFt Benchmark
                      </div>
                      <div className="text-base font-extrabold text-emerald-700">
                        ${localPpsf}/SqFt
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">
                        Est. Comp Range (±5%)
                      </div>
                      <div className="text-sm font-extrabold text-slate-900">
                        $
                        {Math.round((listPriceNum * 0.95) / 1000).toLocaleString()}
                        k – $
                        {Math.round((listPriceNum * 1.05) / 1000).toLocaleString()}
                        k
                      </div>
                    </div>
                  </div>
                  <p>
                    Comparable properties around{" "}
                    <strong>{listing.address}</strong> with{" "}
                    {listing.beds || 3} bedrooms and {listing.baths || 2}{" "}
                    bathrooms are currently benchmarking near{" "}
                    <strong>${localPpsf} per square foot</strong>. Contact{" "}
                    {agentName} directly{displayPhone ? ` at ${displayPhone}` : ""}{" "}
                    for the 3 most recent closed street-level MLS sold sheets.
                  </p>
                </div>
              )}

              <div className="border-t border-slate-200 pt-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs">
                  <strong>{agentName}</strong> • {brokerageName}
                  {displayPhone ? ` • ${displayPhone}` : ""}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    style={{ backgroundColor: brandColor }}
                    className="px-4 py-2 rounded-lg text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer size={14} />
                    <span>Print / Save as PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setUnlockedReportKey(null)}
                    className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Lead Capture Modal */}
        {captureModal && (
          <div
            onClick={() => setCaptureModal(null)}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`w-full max-w-md rounded-2xl overflow-hidden shadow-2xl border ${cardBg}`}
            >
              <div className="relative h-40 bg-slate-900">
                {rawPhotos[0] && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={rawPhotos[0]}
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
                  <div className="font-bold text-base truncate">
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
                ) : captureModal.showSocialGate &&
                  fbProviderEnabled !== false &&
                  !showEmailFormInGate ? (
                  <div className="space-y-3">
                    <button
                      type="button"
                      disabled={fbAuthLoading}
                      onClick={handleContinueWithFacebook}
                      className="w-full py-3 px-4 rounded-lg bg-[#1877F2] hover:bg-[#166FE5] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer shadow"
                    >
                      {fbAuthLoading ? (
                        <Loader2 size={16} className="animate-spin" />
                      ) : (
                        <span className="font-extrabold text-base">f</span>
                      )}
                      <span>
                        {fbAuthLoading
                          ? "Connecting..."
                          : "Continue with Facebook"}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowEmailFormInGate(true)}
                      className={`block text-xs underline cursor-pointer ${mutedText}`}
                    >
                      or use your email instead
                    </button>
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
                      placeholder="Mobile Phone *"
                      value={modalForm.phone}
                      onChange={(e) =>
                        setModalForm({ ...modalForm, phone: e.target.value })
                      }
                      className={`w-full border rounded-lg px-3 py-2.5 outline-none ${inputBg}`}
                    />
                    <input
                      type="email"
                      required
                      placeholder="Email Address *"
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
        {lightboxIdx !== null && rawPhotos[lightboxIdx] && (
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

            {maxLightboxCount > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIdx((prev) =>
                    prev === null
                      ? 0
                      : (prev - 1 + maxLightboxCount) % maxLightboxCount
                  );
                }}
                className="absolute left-4 p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <ChevronLeft size={22} />
              </button>
            )}

            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={rawPhotos[lightboxIdx]}
              alt={`${listing.address} photo ${lightboxIdx + 1}`}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[85vh] max-w-[90vw] object-contain rounded-xl shadow-2xl"
            />

            {maxLightboxCount > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIdx((prev) =>
                    prev === null ? 0 : (prev + 1) % maxLightboxCount
                  );
                }}
                className="absolute right-4 p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <ChevronRight size={22} />
              </button>
            )}

            <div className="absolute bottom-5 text-xs text-gray-300 bg-black/60 px-3 py-1 rounded-full">
              Photo {lightboxIdx + 1} of {maxLightboxCount}
              {!galleryUnlocked && remainingLockedPhotos.length > 0
                ? ` (${remainingLockedPhotos.length} more locked)`
                : ""}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
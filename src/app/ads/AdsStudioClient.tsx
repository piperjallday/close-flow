"use client";

import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import {
  Megaphone,
  AlertTriangle,
  Sparkles,
  CheckCircle2,
  MapPin,
  Loader2,
  Image as ImageIcon,
  Film,
  X,
  Eye,
  Calendar,
  Layers,
  ThumbsUp,
  MessageSquare,
  Share2,
  Palette,
  ExternalLink,
  RefreshCw,
  Power,
  Users,
  MousePointerClick,
  Pencil,
  Trash2,
  Upload,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import AppShell from "../../components/AppShell";
import { createClient } from "../../lib/supabase/client";
import MetaAdAccountCard, {
  type MetaSelectionState,
} from "@/components/MetaAdAccountCard";

interface AdsStudioClientProps {
  userEmail: string;
  isWorkspaceAdmin?: boolean;
  initialTenant: any;
  initialListings: any[];
  initialCampaigns: any[];
  initialTransactions?: any[];
}

type ListingTransition =
  | "Just Listed"
  | "Under Contract"
  | "Just Sold"
  | "Price Reduced"
  | "Open House"
  | "Coming Soon";

type BannerTemplateId =
  | "classic_ribbon"
  | "photo_collage"
  | "framed_showcase"
  | "floating_card"
  | "luxury_editorial"
  | "split_badge"
  | "minimal_bar"
  | "none";

const BANNER_TEMPLATES: Array<{
  id: BannerTemplateId;
  name: string;
  subtitle: string;
}> = [
  {
    id: "classic_ribbon",
    name: "Classic Ribbon",
    subtitle: "Full brand bar + large right circle",
  },
  {
    id: "photo_collage",
    name: "3-Photo Collage",
    subtitle: "Hero + 2 side tiles + white agent bar",
  },
  {
    id: "framed_showcase",
    name: "Framed Showcase",
    subtitle: "White border frame + top center pill",
  },
  {
    id: "floating_card",
    name: "Modern Floating Pill",
    subtitle: "Glass card + left portrait badge",
  },
  {
    id: "luxury_editorial",
    name: "Luxury Dark & Gold",
    subtitle: "Top status pill + dark gradient bar",
  },
  {
    id: "split_badge",
    name: "Bold Angled Split",
    subtitle: "High-impact corner ribbon + footer",
  },
  {
    id: "minimal_bar",
    name: "Minimal Top + Agent Strip",
    subtitle: "Shows maximum listing photo",
  },
  {
    id: "none",
    name: "Clean Photo Only",
    subtitle: "No banner or headshot overlay",
  },
];

const LISTING_TRANSITIONS: ListingTransition[] = [
  "Just Listed",
  "Under Contract",
  "Just Sold",
  "Price Reduced",
  "Open House",
  "Coming Soon",
];

const RADIUS_OPTIONS = [15, 20, 25, 30, 35, 40, 45, 50];

const CTA_OPTIONS = [
  { label: "Learn More", value: "LEARN_MORE" },
  { label: "Sign Up", value: "SIGN_UP" },
  { label: "Download", value: "DOWNLOAD" },
  { label: "Apply Now", value: "APPLY_NOW" },
];

function isVideoUrl(url?: string | null): boolean {
  if (!url) return false;
  return /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(String(url).trim());
}

function getLocalIsoDate(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function diffDaysInclusive(startIso: string, endIso: string): number {
  const s = new Date(`${startIso}T00:00:00`);
  const e = new Date(`${endIso}T00:00:00`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return 7;
  return Math.max(1, Math.round((e.getTime() - s.getTime()) / 86400000));
}

function extractCityName(
  listing?: any | null,
  fallbackLocation?: string
): string {
  if (listing?.city && String(listing.city).trim()) {
    return String(listing.city).trim();
  }
  const raw = String(listing?.address || fallbackLocation || "").trim();
  if (!raw) return "Jacksonville";

  const parts = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    const candidate = parts[1]
      .replace(/\b(FL|Florida|GA|TX|CA|NY|NC|SC|United States|USA)\b/gi, "")
      .replace(/\d{5}(-\d{4})?/g, "")
      .trim();
    if (candidate) return candidate;
  }

  if (/^\d+\s+/.test(parts[0])) {
    return "Jacksonville";
  }
  return parts[0] || "Jacksonville";
}

function appendCourtesyIfBorrowed(text: string, listing?: any | null): string {
  if (listing?.is_borrowed && String(listing?.courtesy_of || "").trim()) {
    return `${text}\n\nListing courtesy of ${String(
      listing.courtesy_of
    ).trim()}.`;
  }
  return text;
}

function buildTransitionCopy(params: {
  transition: ListingTransition;
  leadTarget: "Buyer" | "Seller";
  listing: any | null;
  fallbackLocation: string;
}) {
  const { transition, leadTarget, listing, fallbackLocation } = params;
  const street =
    listing?.address?.split(",")[0]?.trim() ||
    fallbackLocation.split(",")[0]?.trim() ||
    "This Neighborhood";
  const city = extractCityName(listing, fallbackLocation);
  const beds = listing?.beds || 3;
  const baths = listing?.baths || 2;
  const priceStr = listing?.price
    ? `$${Number(listing.price).toLocaleString()}`
    : "Great Price";

  let result: {
    bannerTitle: string;
    bannerSubtitle: string;
    headline: string;
    description: string;
    primaryText: string;
  };

  if (leadTarget === "Seller") {
    switch (transition) {
      case "Under Contract":
        result = {
          bannerTitle: `UNDER CONTRACT IN ${city.toUpperCase()}!`,
          bannerSubtitle: "CLICK TO GET YOUR FREE HOME PRICE ESTIMATE NOW!",
          headline: "Tap to View Now",
          description: "Get Your FREE Home Price Estimate Now!",
          primaryText: `Another home in ${city}, FL is now Under Contract and is expected to close soon.\n\nWhen this home is sold, it will affect YOUR home's value.\n\nClick below to get your new updated home value estimate for FREE.`,
        };
        break;
      case "Just Sold":
        result = {
          bannerTitle: `JUST SOLD IN ${city.toUpperCase()}!`,
          bannerSubtitle: "SEE WHAT THIS SALE MEANS FOR YOUR HOME'S VALUE!",
          headline: "Tap to Check Your Home Value",
          description: "Get Your FREE Updated Home Price Estimate!",
          primaryText: `We just closed ${street} in ${city}!\n\nRecent neighborhood sales directly impact what buyers will pay for YOUR home right now.\n\nTap below to get your instant, updated home valuation for FREE.`,
        };
        break;
      case "Price Reduced":
        result = {
          bannerTitle: `MARKET SHIFT IN ${city.toUpperCase()}!`,
          bannerSubtitle: "FIND OUT WHAT YOUR HOME COULD SELL FOR TODAY!",
          headline: "Get Your Free Valuation",
          description: "Instant Neighborhood Home Value Report",
          primaryText: `The ${city} market is moving fast!\n\nCurious how today's buyer demand affects your home's equity? Tap below for your FREE instant home price estimate.`,
        };
        break;
      default:
        result = {
          bannerTitle: `${transition.toUpperCase()} IN ${city.toUpperCase()}!`,
          bannerSubtitle: "CLICK TO GET YOUR FREE HOME PRICE ESTIMATE NOW!",
          headline: "Tap to View Now",
          description: "Get Your FREE Home Price Estimate Now!",
          primaryText: `Buyer demand is active around ${street} in ${city}!\n\nThinking about selling in the next 3–12 months? Click below to see what your home could sell for in today's market.`,
        };
        break;
    }
  } else {
    switch (transition) {
      case "Price Reduced":
        result = {
          bannerTitle: `PRICE REDUCED IN ${city.toUpperCase()}!`,
          bannerSubtitle: "TAP TO SEE THE NEW PRICE, PHOTOS & PAYMENT INFO!",
          headline: `New Price on ${street}`,
          description: `${beds} Bed • ${baths} Bath — Tap for Photos & New Price!`,
          primaryText: `PRICE IMPROVED in ${city}! Don't miss this ${beds} bed / ${baths} bath home at ${street}.\n\nTap below to unlock all interior photos, the new price (${priceStr}), and private tour times!`,
        };
        break;
      case "Open House":
        result = {
          bannerTitle: `OPEN HOUSE IN ${city.toUpperCase()}!`,
          bannerSubtitle: "TAP FOR TIMES, DIRECTIONS & FULL PHOTO GALLERY!",
          headline: "Get Open House Details & Photos",
          description: "Tap to RSVP or Book a Private Showing",
          primaryText: `OPEN HOUSE ALERT in ${city}! Come tour ${street} (${beds} bd • ${baths} ba).\n\nTap below for exact Open House hours, full interior photos, and pricing details!`,
        };
        break;
      case "Coming Soon":
        result = {
          bannerTitle: `COMING SOON TO ${city.toUpperCase()}!`,
          bannerSubtitle: "GET VIP EARLY ACCESS BEFORE IT HITS THE MARKET!",
          headline: "Unlock Early Access & Photos",
          description: "VIP Buyer Preview — Tap to View Now!",
          primaryText: `Sneak Peek in ${city}! This ${beds} bed / ${baths} bath home near ${street} is Coming Soon.\n\nTap below to get early photos, price details, and priority showing access!`,
        };
        break;
      case "Under Contract":
        result = {
          bannerTitle: `UNDER CONTRACT IN ${city.toUpperCase()}!`,
          bannerSubtitle: "TAP TO SEE SIMILAR HOMES AVAILABLE RIGHT NOW!",
          headline: `See Available ${city} Homes`,
          description: "Get Our Updated List of Off-Market & Active Homes!",
          primaryText: `${street} just went Under Contract — congrats to our clients!\n\nStill looking for a home in ${city}? Tap below to see similar homes available right now before they're gone!`,
        };
        break;
      case "Just Sold":
        result = {
          bannerTitle: `JUST SOLD IN ${city.toUpperCase()}!`,
          bannerSubtitle: "LOOKING TO BUY NEARBY? SEE AVAILABLE HOMES NOW!",
          headline: `Browse Active ${city} Listings`,
          description: "Tap for Photos, Prices & Private Tours!",
          primaryText: `Just Sold at ${street} in ${city}!\n\nWant access to the best active & coming-soon homes in the area? Tap below to view photos and current pricing!`,
        };
        break;
      default:
        result = {
          bannerTitle: `JUST LISTED IN ${city.toUpperCase()}!`,
          bannerSubtitle: "TAP TO SEE ALL PHOTOS, PRICE & TOUR TIMES!",
          headline: "Tap to View Photos & Price",
          description: `${beds} Bed • ${baths} Bath in ${city} — See Inside!`,
          primaryText: `JUST LISTED in ${city}! Check out this ${beds} bed / ${baths} bath home at ${street}.\n\nTap below for all interior photos, price details, and private showing availability!`,
        };
        break;
    }
  }

  return {
    ...result,
    primaryText: appendCourtesyIfBorrowed(result.primaryText, listing),
  };
}

function getCampaignLeads(c: any): number {
  const liveLeads = Number(c?.live_metrics?.leads ?? 0);
  const storedLeads = Number(c?.leads_count ?? 0);
  return Math.max(liveLeads, storedLeads);
}

function getCampaignImpressions(c: any): number {
  const liveImp = Number(c?.live_metrics?.impressions ?? 0);
  const storedImp = Number(c?.impressions_count ?? 0);
  return Math.max(liveImp, storedImp);
}

function getCampaignReach(c: any): number {
  const liveReach = Number(c?.live_metrics?.reach ?? 0);
  const storedReach = Number(c?.reach_count ?? 0);
  return Math.max(liveReach, storedReach);
}

function getCampaignClicks(c: any): number {
  const liveClicks = Number(c?.live_metrics?.clicks ?? 0);
  const storedClicks = Number(c?.clicks_count ?? 0);
  return Math.max(liveClicks, storedClicks);
}

function getCampaignBudgetDollars(c: any): number {
  const cents =
    c?.billing_mode === "ad_bank"
      ? Number(c?.total_charged_cents || 0)
      : Number(c?.media_spend_cents || c?.total_charged_cents || 0);
  return cents / 100;
}

function getCampaignSpendDollars(c: any): number {
  if (typeof c?.live_metrics?.spendDollars === "number") {
    return c.live_metrics.spendDollars;
  }
  if (typeof c?.spend_cents === "number") {
    return c.spend_cents / 100;
  }
  return 0;
}

export default function AdsStudioClient({
  userEmail,
  isWorkspaceAdmin = true,
  initialTenant,
  initialListings,
  initialCampaigns,
}: AdsStudioClientProps) {
  const supabase = useMemo(() => createClient(), []);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const startDateInputRef = useRef<HTMLInputElement | null>(null);
  const endDateInputRef = useRef<HTMLInputElement | null>(null);

  const [campaigns, setCampaigns] = useState<any[]>(initialCampaigns || []);
  const [searchQuery, setSearchQuery] = useState("");
  const [launching, setLaunching] = useState(false);
  const [syncingCampaigns, setSyncingCampaigns] = useState(false);
  const [syncingSingleId, setSyncingSingleId] = useState<string | null>(null);
  const [togglingCampaignId, setTogglingCampaignId] = useState<string | null>(
    null
  );
  const [deletingCampaignId, setDeletingCampaignId] = useState<string | null>(
    null
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [banner, setBanner] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  // Edit / Extend Campaign Modal state
  const [editingCampaign, setEditingCampaign] = useState<any | null>(null);
  const [savingCampaignEdit, setSavingCampaignEdit] = useState(false);
  const [editCampaignError, setEditCampaignError] = useState("");

  // City Autocomplete state
  const [citySuggestions, setCitySuggestions] = useState<string[]>([]);
  const [loadingCities, setLoadingCities] = useState(false);

  const [metaState, setMetaState] = useState<MetaSelectionState>({
    connected: Boolean(initialTenant?.meta_access_token),
    userName: initialTenant?.meta_user_name || "",
    adAccountId: initialTenant?.meta_ad_account_id || "",
    pageId: initialTenant?.meta_page_id || "",
    pageName: initialTenant?.meta_page_name || "",
    instagramId: initialTenant?.meta_instagram_id || "",
    instagramUsername: initialTenant?.meta_instagram_username || "",
  });

  const firstListing = initialListings?.[0] || null;
  const [selectedListingId, setSelectedListingId] = useState<string>(
    firstListing?.id || ""
  );
  const [transition, setTransition] = useState<ListingTransition>("Just Listed");
  const [leadTargetType, setLeadTargetType] = useState<"Buyer" | "Seller">(
    "Buyer"
  );
  const [bannerTemplate, setBannerTemplate] =
    useState<BannerTemplateId>("classic_ribbon");
  const [bannerColor, setBannerColor] = useState<string>(
    initialTenant?.brand_color || "#dc2626"
  );

  const initialCopy = buildTransitionCopy({
    transition: "Just Listed",
    leadTarget: "Buyer",
    listing: firstListing,
    fallbackLocation: firstListing?.address || "Jacksonville, FL",
  });

  const [primaryText, setPrimaryText] = useState<string>(
    initialCopy.primaryText
  );
  const [headline, setHeadline] = useState<string>(initialCopy.headline);
  const [linkDescription, setLinkDescription] = useState<string>(
    initialCopy.description
  );
  const [bannerTitle, setBannerTitle] = useState<string>(
    initialCopy.bannerTitle
  );
  const [bannerSubtitle, setBannerSubtitle] = useState<string>(
    initialCopy.bannerSubtitle
  );
  const [ctaType, setCtaType] = useState<string>("LEARN_MORE");
  const [customDestinationUrl, setCustomDestinationUrl] = useState<string>("");
  const [leadCaptureMode, setLeadCaptureMode] = useState<
    "instant_form" | "landing_page"
  >("instant_form");

  // Media Picker / Carousel / MP4 Video State
  const [mediaModalOpen, setMediaModalOpen] = useState(false);
  const [selectedMediaUrls, setSelectedMediaUrls] = useState<string[]>(
    firstListing?.image_url ? [firstListing.image_url] : []
  );
  const [previewSlideIdx, setPreviewSlideIdx] = useState<number>(0);
  const [customImageInput, setCustomImageInput] = useState("");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [mediaError, setMediaError] = useState("");

  // Audience Locations
  const [targetMode, setTargetMode] = useState<string>(
    "People living in or recently in this location"
  );
  const [locations, setLocations] = useState<string[]>([
    extractCityName(firstListing, "Jacksonville") + ", Florida, United States",
  ]);
  const [newLocationInput, setNewLocationInput] = useState("");
  const [radiusMiles, setRadiusMiles] = useState<number>(15);

  // Budget & Schedule
  const [budgetType, setBudgetType] = useState<"lifetime" | "daily">(
    "lifetime"
  );
  const [budgetDollars, setBudgetDollars] = useState<number>(35);
  const [startDate, setStartDate] = useState<string>(() => getLocalIsoDate(0));
  const [endDate, setEndDate] = useState<string>(() => getLocalIsoDate(7));

  const durationDays = useMemo(
    () => diffDaysInclusive(startDate, endDate),
    [startDate, endDate]
  );

  const selectedListing = useMemo(
    () => initialListings.find((l) => l.id === selectedListingId) || null,
    [initialListings, selectedListingId]
  );

  const availableListingImages = useMemo(() => {
    const urls = new Set<string>();
    if (selectedListing?.image_url) urls.add(selectedListing.image_url);
    if (selectedListing?.video_walkthrough_url) {
      urls.add(selectedListing.video_walkthrough_url);
    }
    if (Array.isArray(selectedListing?.image_urls)) {
      selectedListing.image_urls.forEach((u: any) => {
        if (typeof u === "string" && u.trim()) urls.add(u.trim());
      });
    }
    if (Array.isArray(selectedListing?.images)) {
      selectedListing.images.forEach((u: any) => {
        if (typeof u === "string" && u.trim()) urls.add(u.trim());
        else if (u?.url) urls.add(u.url);
      });
    }
    if (Array.isArray(selectedListing?.photos)) {
      selectedListing.photos.forEach((u: any) => {
        if (typeof u === "string" && u.trim()) urls.add(u.trim());
        else if (u?.url) urls.add(u.url);
      });
    }
    selectedMediaUrls.forEach((u) => urls.add(u));
    return Array.from(urls);
  }, [selectedListing, selectedMediaUrls]);

  // Keep previewSlideIdx within bounds when media list changes
  useEffect(() => {
    const maxIdx = Math.max(0, selectedMediaUrls.length - 1);
    if (previewSlideIdx > maxIdx) {
      setPreviewSlideIdx(maxIdx);
    }
  }, [selectedMediaUrls.length, previewSlideIdx]);

  // Debounced verified U.S. City / County Autocomplete
  useEffect(() => {
    const q = newLocationInput.trim();
    if (q.length < 2) {
      setCitySuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      setLoadingCities(true);
      try {
        const res = await fetch(`/api/geo/cities?q=${encodeURIComponent(q)}`);
        const data = await res.json();
        setCitySuggestions(Array.isArray(data.cities) ? data.cities : []);
      } catch {
        setCitySuggestions([]);
      } finally {
        setLoadingCities(false);
      }
    }, 280);
    return () => clearTimeout(timer);
  }, [newLocationInput]);

  const handleUploadCarouselPhotos = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    setMediaError("");
    setUploadingPhoto(true);
    try {
      const tenantFolder = initialTenant?.id || "shared";
      const uploadedUrls: string[] = [];

      for (const file of files) {
        if (selectedMediaUrls.length + uploadedUrls.length >= 5) break;
        const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
        const path = `${tenantFolder}/ad-uploads/photo-${Date.now()}-${Math.random()
          .toString(36)
          .slice(2, 7)}.${ext}`;

        const { error: upErr } = await supabase.storage
          .from("branding")
          .upload(path, file, {
            contentType: file.type || "image/jpeg",
            cacheControl: "31536000",
            upsert: true,
          });

        if (upErr) {
          throw new Error(upErr.message || "Photo upload failed.");
        }

        const { data: pub } = supabase.storage
          .from("branding")
          .getPublicUrl(path);
        if (pub?.publicUrl) {
          uploadedUrls.push(pub.publicUrl);
        }
      }

      if (uploadedUrls.length > 0) {
        setSelectedMediaUrls((prev) =>
          Array.from(new Set([...prev, ...uploadedUrls])).slice(0, 5)
        );
      }
    } catch (err: any) {
      setMediaError(err?.message || "Could not upload photo.");
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  // Adds MP4 video IN ADDITION to selected photos (or video-only if no photos are selected)
  const handleUploadMp4Video = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setMediaError("");
    setUploadingVideo(true);
    try {
      const tenantFolder = initialTenant?.id || "shared";
      const ext = file.name.split(".").pop()?.toLowerCase() || "mp4";
      const path = `${tenantFolder}/ad-videos/video-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 7)}.${ext}`;

      const { error: upErr } = await supabase.storage
        .from("branding")
        .upload(path, file, {
          contentType: file.type || "video/mp4",
          cacheControl: "31536000",
          upsert: true,
        });

      if (upErr) {
        throw new Error(upErr.message || "MP4 video upload failed.");
      }

      const { data: pub } = supabase.storage
        .from("branding")
        .getPublicUrl(path);

      if (pub?.publicUrl) {
        setSelectedMediaUrls((prev) => {
          const withoutDup = prev.filter((u) => u !== pub.publicUrl);
          const next =
            withoutDup.length >= 5
              ? [...withoutDup.slice(0, 4), pub.publicUrl]
              : [...withoutDup, pub.publicUrl];
          setPreviewSlideIdx(next.length - 1);
          return next;
        });
        setBanner(
          "MP4 video added to your ad carousel! Use the arrows on the preview to flip between photos and video."
        );
      }
    } catch (err: any) {
      setMediaError(err?.message || "Could not upload MP4 video.");
    } finally {
      setUploadingVideo(false);
      if (videoInputRef.current) videoInputRef.current.value = "";
    }
  };

  const syncLiveCampaigns = useCallback(
    async (opts?: { silent?: boolean; singleCampaignId?: string }) => {
      const silent = Boolean(opts?.silent);
      const singleId = opts?.singleCampaignId;

      if (singleId) {
        setSyncingSingleId(singleId);
      } else {
        setSyncingCampaigns(true);
      }
      if (!silent) {
        setErrorMsg("");
      }

      try {
        const qs = singleId
          ? `?campaignId=${encodeURIComponent(singleId)}`
          : "";
        const res = await fetch(`/api/ads/campaigns${qs}`, {
          method: "GET",
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Could not sync Meta campaign stats.");
        }

        if (Array.isArray(data.campaigns)) {
          if (singleId) {
            const updatedOne = data.campaigns[0];
            if (updatedOne) {
              setCampaigns((prev) =>
                prev.map((c) => (c.id === singleId ? updatedOne : c))
              );
            }
          } else {
            setCampaigns(data.campaigns);
          }
        }
        if (data.syncedAt) {
          setLastSyncedAt(data.syncedAt);
        }
        if (!silent && !singleId) {
          setBanner("Synced live views, spend, leads, and status from Meta!");
        }
      } catch (err: any) {
        if (!silent) {
          setErrorMsg(err.message || "Failed to sync campaign metrics.");
        }
      } finally {
        setSyncingCampaigns(false);
        setSyncingSingleId(null);
      }
    },
    []
  );

  const handleToggleCampaignStatus = async (
    campaign: any,
    nextAction: "PAUSED" | "ACTIVE"
  ) => {
    if (!isWorkspaceAdmin) {
      setErrorMsg("Admin Only: Only the workspace owner can toggle paid ads.");
      return;
    }
    setTogglingCampaignId(campaign.id);
    setErrorMsg("");
    setBanner("");
    try {
      const res = await fetch("/api/ads/campaigns", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          campaignId: campaign.id,
          action: nextAction,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update ad status.");
      }

      setCampaigns((prev) =>
        prev.map((c) =>
          c.id === campaign.id
            ? {
                ...c,
                ...(data.campaign || {}),
                status: nextAction,
                live_metrics: c.live_metrics
                  ? {
                      ...c.live_metrics,
                      metaStatus: nextAction,
                      effectiveStatus: nextAction,
                    }
                  : undefined,
              }
            : c
        )
      );

      setBanner(
        nextAction === "PAUSED"
          ? `Turned OFF "${campaign.name}" — Meta spend is now paused.`
          : `Turned ON "${campaign.name}" — Ad is active on Meta.`
      );
    } catch (err: any) {
      setErrorMsg(err.message || "Could not update ad status.");
    } finally {
      setTogglingCampaignId(null);
    }
  };

  const handleSaveCampaignEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCampaign || !isWorkspaceAdmin) return;
    setSavingCampaignEdit(true);
    setEditCampaignError("");
    setErrorMsg("");
    setBanner("");

    try {
      const res = await fetch("/api/ads/campaigns", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "edit",
          campaignId: editingCampaign.id,
          name: editingCampaign.name,
          budgetDollars: Number(editingCampaign.budgetDollars) || 35,
          durationDays: Number(editingCampaign.durationDays) || 7,
          headline: editingCampaign.headline,
          primaryText: editingCampaign.primaryText,
          reactivate: Boolean(editingCampaign.reactivate),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Could not update campaign.");
      }

      if (data.campaign) {
        setCampaigns((prev) =>
          prev.map((c) =>
            c.id === editingCampaign.id ? { ...c, ...data.campaign } : c
          )
        );
      }
      setBanner(`Updated "${editingCampaign.name}" on Meta & OperReach!`);
      setEditingCampaign(null);
    } catch (err: any) {
      const msg = err.message || "Failed to update campaign.";
      setEditCampaignError(msg);
      setErrorMsg(msg);
    } finally {
      setSavingCampaignEdit(false);
    }
  };

  const handleDeleteCampaign = async (campaign: any) => {
    if (!isWorkspaceAdmin) {
      setErrorMsg("Admin Only: Only the workspace owner can delete campaigns.");
      return;
    }
    const ok = window.confirm(
      `Delete "${campaign.name}"? This will also delete/stop the campaign in Meta Ads Manager.`
    );
    if (!ok) return;

    setDeletingCampaignId(campaign.id);
    setErrorMsg("");
    setBanner("");
    try {
      const res = await fetch(
        `/api/ads/campaigns?campaignId=${encodeURIComponent(campaign.id)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not delete campaign.");
      }
      setCampaigns((prev) => prev.filter((c) => c.id !== campaign.id));
      setBanner(`Deleted campaign "${campaign.name}".`);
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to delete campaign.");
    } finally {
      setDeletingCampaignId(null);
    }
  };

  const applyAutoCopy = (
    nextListing: any | null,
    nextTransition: ListingTransition,
    nextTarget: "Buyer" | "Seller"
  ) => {
    const fallbackLoc =
      nextListing?.address || locations[0] || "Jacksonville, FL";
    const generated = buildTransitionCopy({
      transition: nextTransition,
      leadTarget: nextTarget,
      listing: nextListing,
      fallbackLocation: fallbackLoc,
    });
    setPrimaryText(generated.primaryText);
    setHeadline(generated.headline);
    setLinkDescription(generated.description);
    setBannerTitle(generated.bannerTitle);
    setBannerSubtitle(generated.bannerSubtitle);
  };

  const handleListingChange = (id: string) => {
    setSelectedListingId(id);
    const found = initialListings.find((l) => l.id === id) || null;
    if (found) {
      const cityLabel = extractCityName(found, "Jacksonville");
      setLocations([`${cityLabel}, Florida, United States`]);
      const listingImgs: string[] = [];
      if (found.image_url) listingImgs.push(found.image_url);
      if (Array.isArray(found.image_urls)) {
        found.image_urls.forEach((u: string) => {
          if (u && !listingImgs.includes(u)) listingImgs.push(u);
        });
      }
      if (listingImgs.length > 0) {
        setSelectedMediaUrls(listingImgs.slice(0, 5));
        setPreviewSlideIdx(0);
      }
    }
    applyAutoCopy(found, transition, leadTargetType);
  };

  const handleTransitionChange = (nextT: ListingTransition) => {
    setTransition(nextT);
    const suggestedTarget: "Buyer" | "Seller" =
      nextT === "Under Contract" || nextT === "Just Sold"
        ? "Seller"
        : leadTargetType;
    setLeadTargetType(suggestedTarget);
    applyAutoCopy(selectedListing, nextT, suggestedTarget);
  };

  const handleLeadTargetChange = (nextTarget: "Buyer" | "Seller") => {
    setLeadTargetType(nextTarget);
    applyAutoCopy(selectedListing, transition, nextTarget);
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const paramListingId = params.get("listingId");
    if (paramListingId && initialListings.some((l) => l.id === paramListingId)) {
      handleListingChange(paramListingId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if ((initialCampaigns || []).length > 0) {
      syncLiveCampaigns({ silent: true });
    }

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        syncLiveCampaigns({ silent: true });
      }
    };
    window.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("visibilitychange", handleVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const totalChargedDollars =
    budgetType === "daily" ? budgetDollars * durationDays : budgetDollars;
  const requiredMinTotal = durationDays >= 7 ? 35 : 25;
  const isBelowMinBudget = totalChargedDollars < requiredMinTotal;

  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://operreach.com";

  const defaultDestinationUrl =
    leadTargetType === "Seller" || !selectedListing
      ? `${origin}/valuation/${initialTenant?.id || ""}`
      : `${origin}/p/${selectedListing.slug || selectedListing.id}`;

  const effectiveDestinationUrl =
    customDestinationUrl.trim() || defaultDestinationUrl;

  const handleAddLocation = (overrideValue?: string) => {
    const clean = (overrideValue ?? newLocationInput).trim();
    if (!clean) return;
    if (/^\d{5}(-\d{4})?$/.test(clean)) {
      setErrorMsg(
        "Fair Housing Rule: Add a city or county — Meta does not allow targeting by Zip Code in the Housing category."
      );
      return;
    }
    if (locations.some((l) => l.toLowerCase() === clean.toLowerCase())) {
      setNewLocationInput("");
      setCitySuggestions([]);
      return;
    }
    setErrorMsg("");
    setLocations((prev) => [...prev, clean]);
    setNewLocationInput("");
    setCitySuggestions([]);
  };

  const toggleMediaSelection = (url: string) => {
    setSelectedMediaUrls((prev) => {
      if (prev.includes(url)) {
        return prev.filter((u) => u !== url);
      }
      if (prev.length >= 5) return prev;
      return [...prev, url];
    });
  };

  const openDatePicker = (inputEl: HTMLInputElement | null) => {
    if (!inputEl) return;
    try {
      if (typeof (inputEl as any).showPicker === "function") {
        (inputEl as any).showPicker();
      } else {
        inputEl.focus();
      }
    } catch {
      inputEl.focus();
    }
  };

  // Interactive Carousel Slides (Photos + MP4 Videos Combined!)
  const previewSlides = useMemo(() => {
    if (selectedMediaUrls.length > 0) return selectedMediaUrls;
    if (selectedListing?.image_url) return [selectedListing.image_url];
    return [];
  }, [selectedMediaUrls, selectedListing?.image_url]);

  const safeSlideIdx = Math.min(
    previewSlideIdx,
    Math.max(0, previewSlides.length - 1)
  );
  const currentSlideUrl = previewSlides[safeSlideIdx] || "";
  const currentSlideIsVideo = isVideoUrl(currentSlideUrl);
  const selectedPhotosOnly = previewSlides.filter((u) => !isVideoUrl(u));
  const selectedVideosOnly = previewSlides.filter((u) => isVideoUrl(u));
  const isVideoOnlyAd =
    selectedVideosOnly.length > 0 && selectedPhotosOnly.length === 0;
  const isMixedCarousel =
    previewSlides.length > 1 && selectedVideosOnly.length > 0;

  const handleLaunchCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isWorkspaceAdmin) {
      setErrorMsg(
        "Admin Only: Only the workspace owner/admin can launch paid ad campaigns."
      );
      return;
    }

    if (!metaState.connected || !metaState.adAccountId) {
      setErrorMsg(
        "Connect your personal Meta Ad Account in the card above before publishing so your ad bills directly to your own Meta account."
      );
      return;
    }

    if (isBelowMinBudget) {
      setErrorMsg(
        durationDays >= 7
          ? `Minimum budget for a ${durationDays}-day ad is $35 total.`
          : `Minimum budget for a ${durationDays}-day ad is $25 total.`
      );
      return;
    }

    setLaunching(true);
    setErrorMsg("");
    setBanner("");

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 55000);

    try {
      const primaryLocation = locations[0] || "Jacksonville, FL";
      const campaignTitle = `${
        selectedListing?.address?.split(",")[0] ||
        primaryLocation.split(",")[0]
      } - ${transition} (${leadTargetType})`;

      const res = await fetch("/api/ads/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          listingId: selectedListing?.id || null,
          name: campaignTitle,
          listingStatusBadge: transition,
          bannerTemplate,
          bannerTitle,
          bannerSubtitle,
          bannerColor,
          leadTargetType,
          leadCaptureMode,
          ctaType,
          linkDescription,
          budgetType,
          budgetDollars: totalChargedDollars,
          durationDays,
          startDate,
          endDate,
          radiusMiles,
          locationLabel: locations.join(" • "),
          headline,
          primaryText,
          destinationUrl: effectiveDestinationUrl,
          startActive: true,
          mediaType: isVideoOnlyAd
            ? "video"
            : previewSlides.length > 1
            ? "carousel"
            : "image",
          imageUrl: selectedPhotosOnly[0] || previewSlides[0] || null,
          videoUrl: selectedVideosOnly[0] || null,
          mediaUrls: previewSlides,
          metaAdAccountId: metaState.adAccountId || null,
          metaPageId: metaState.pageId || null,
          metaInstagramId: metaState.instagramId || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not launch campaign.");

      if (data.campaign) setCampaigns((prev) => [data.campaign, ...prev]);

      const formInfo = data.metaFormId
        ? ` (Native Instant Form ID: ${data.metaFormId})`
        : data.instantFormNote
        ? ` — Note: ${data.instantFormNote}`
        : "";

      setBanner(
        `Campaign "${data.campaign.name}" launched ACTIVE (${
          data.campaign.status || "IN_REVIEW"
        })${formInfo}! Meta will notify you once approved.`
      );
    } catch (err: any) {
      if (err?.name === "AbortError") {
        setBanner(
          "Your ad was submitted to Meta and is finishing in the background — refreshing your campaigns list now."
        );
        syncLiveCampaigns({ silent: true });
      } else {
        setErrorMsg(err.message || "Launch failed.");
      }
    } finally {
      clearTimeout(timeoutId);
      setLaunching(false);
    }
  };

  const brokerageDisplay =
    initialTenant?.brokerage || initialTenant?.name || "RE/MAX Specialists";
  const agentNameRaw =
    initialTenant?.agent_name || userEmail.split("@")[0] || "Agent";
  const pageHeaderName =
    metaState.pageName || `${agentNameRaw}, Realtor at ${brokerageDisplay}`;
  const agentHeadshot: string = initialTenant?.agent_headshot_url || "";
  const brokerageLogo: string = initialTenant?.brokerage_logo_url || "";
  const agentPhone: string =
    initialTenant?.mainline_phone_number ||
    initialTenant?.business_phone ||
    initialTenant?.twilio_phone_number ||
    "904-746-4643";

  const kpis = useMemo(() => {
    let buyerLeads = 0;
    let sellerLeads = 0;
    let totalSpendDollars = 0;
    let totalClicks = 0;
    let totalImpressions = 0;
    let activeCount = 0;

    campaigns.forEach((c) => {
      const lCount = getCampaignLeads(c);
      if (c.lead_target_type === "Seller") sellerLeads += lCount;
      else buyerLeads += lCount;

      if (c.live_metrics && typeof c.live_metrics.spendDollars === "number") {
        totalSpendDollars += c.live_metrics.spendDollars;
      } else if (typeof c.spend_cents === "number") {
        totalSpendDollars += Number(c.spend_cents || 0) / 100;
      }

      totalClicks += getCampaignClicks(c);
      totalImpressions += getCampaignImpressions(c);
      if (c.status === "ACTIVE" || c.status === "IN_REVIEW") activeCount += 1;
    });

    return {
      buyerLeads,
      sellerLeads,
      spendDollars: totalSpendDollars.toFixed(2),
      clicks: totalClicks,
      impressions: totalImpressions,
      totalCampaigns: campaigns.length,
      activeCount,
    };
  }, [campaigns]);

  const filteredCampaigns = useMemo(() => {
    if (!searchQuery.trim()) return campaigns;
    const q = searchQuery.toLowerCase();
    return campaigns.filter(
      (c) =>
        String(c.name || "").toLowerCase().includes(q) ||
        String(c.location_label || "").toLowerCase().includes(q)
    );
  }, [campaigns, searchQuery]);

  const ctaDisplayLabel =
    CTA_OPTIONS.find((c) => c.value === ctaType)?.label || "Learn More";

  const flattenedPreviewHref = useMemo(() => {
    const sp = new URLSearchParams();
    sp.set("template", bannerTemplate);
    sp.set("transition", transition);
    sp.set("title", bannerTitle);
    sp.set("subtitle", bannerSubtitle);
    sp.set("color", bannerColor);
    sp.set("agentName", agentNameRaw);
    sp.set("brokerage", brokerageDisplay);
    sp.set("phone", agentPhone);
    sp.set("email", userEmail);
    if (selectedPhotosOnly[0]) sp.set("imageUrl", selectedPhotosOnly[0]);
    if (selectedPhotosOnly[1]) sp.set("imageUrl2", selectedPhotosOnly[1]);
    if (selectedPhotosOnly[2]) sp.set("imageUrl3", selectedPhotosOnly[2]);
    if (agentHeadshot) sp.set("headshotUrl", agentHeadshot);
    if (brokerageLogo) sp.set("logoUrl", brokerageLogo);
    return `/api/ads/render-banner?${sp.toString()}`;
  }, [
    agentHeadshot,
    agentNameRaw,
    agentPhone,
    bannerColor,
    bannerSubtitle,
    bannerTemplate,
    bannerTitle,
    brokerageDisplay,
    brokerageLogo,
    selectedPhotosOnly,
    transition,
    userEmail,
  ]);

  const [debouncedBannerSrc, setDebouncedBannerSrc] =
    useState<string>(flattenedPreviewHref);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedBannerSrc(flattenedPreviewHref), 350);
    return () => clearTimeout(t);
  }, [flattenedPreviewHref]);

  return (
    <AppShell
      userEmail={userEmail}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search ad campaigns..."
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <div>
          <h1 className="text-2xl font-semibold">
            Ad Studio &amp; 1-Click Listing Lead Ads
          </h1>
          <p className="text-sm text-gray-400">
            Pick a listing, combine photos &amp; MP4 videos into a carousel, and
            publish Housing-compliant Facebook &amp; Instagram ads
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={syncingCampaigns}
            onClick={() => syncLiveCampaigns({ silent: false })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-[#24282B] hover:bg-gray-800 border border-gray-700 text-gray-200 cursor-pointer transition disabled:opacity-50"
          >
            <RefreshCw
              size={13}
              className={
                syncingCampaigns ? "animate-spin text-blue-400" : "text-blue-400"
              }
            />
            <span>{syncingCampaigns ? "Syncing Meta..." : "Sync Live Stats"}</span>
          </button>

          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border ${
              metaState.connected && metaState.adAccountId
                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                : "bg-amber-500/15 text-amber-300 border-amber-500/30"
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                metaState.connected && metaState.adAccountId
                  ? "bg-emerald-400"
                  : "bg-amber-400"
              }`}
            />
            {metaState.connected && metaState.adAccountId
              ? `Ad Account: ${metaState.adAccountId}`
              : "Ad Account Not Connected Yet"}
          </span>
        </div>
      </div>

      {!isWorkspaceAdmin && (
        <div className="mb-5 bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs px-4 py-3 rounded-xl flex items-center gap-2.5">
          <ShieldAlert size={16} className="text-amber-400 shrink-0" />
          <span>
            <strong>View-Only Team Access:</strong> Only the Workspace Owner /
            Admin can launch, edit, pause, or delete paid ad campaigns.
          </span>
        </div>
      )}

      {/* Top KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 mb-6">
        {[
          { label: "Buyer Leads", value: kpis.buyerLeads },
          { label: "Seller Leads", value: kpis.sellerLeads },
          { label: "Live Ad Spend", value: `$${kpis.spendDollars}` },
          { label: "Clicks", value: kpis.clicks.toLocaleString() },
          {
            label: "Views / Impressions",
            value: kpis.impressions.toLocaleString(),
          },
          {
            label: "Campaigns",
            value: `${kpis.totalCampaigns} (${kpis.activeCount} Active)`,
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className="bg-[#24282B] border border-gray-800 rounded-xl p-3.5 text-white"
          >
            <div className="text-[11px] text-gray-400">{stat.label}</div>
            <div className="text-lg font-bold mt-0.5">{stat.value}</div>
          </div>
        ))}
      </div>

      {/* Dismissible Error & Success Banners */}
      {errorMsg && (
        <div className="mb-5 bg-red-500/15 border border-red-500/40 text-red-300 text-xs px-4 py-3 rounded-xl flex items-center justify-between gap-2">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg("")}
            className="text-red-200 hover:text-white cursor-pointer shrink-0"
          >
            <X size={15} />
          </button>
        </div>
      )}
      {banner && (
        <div className="mb-5 bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs px-4 py-3 rounded-xl flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} className="shrink-0" />
            <span>{banner}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner("")}
            className="text-emerald-200 hover:text-white cursor-pointer shrink-0"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Facebook Ad Account Picker */}
      <div className="mb-6">
        <MetaAdAccountCard
          returnTo="/ads"
          initialTenant={initialTenant}
          onSelectionChange={setMetaState}
        />
      </div>

      {/* Split-Screen Ad Builder */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-8 items-start">
        {/* LEFT COLUMN (7 cols) */}
        <form
          onSubmit={handleLaunchCampaign}
          className="lg:col-span-7 bg-[#24282B] border border-gray-800 rounded-xl p-5 text-white space-y-5 text-xs"
        >
          {/* Section 1: Campaign & Transition */}
          <div className="space-y-3 border-b border-gray-800 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Megaphone size={16} className="text-blue-400" />
                <h2 className="text-base font-semibold">
                  Campaign &amp; Status Transition
                </h2>
              </div>
              <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 font-medium">
                Housing Special Ad Category Locked ON
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-gray-400 mb-1">
                  Select Listing to Promote
                </label>
                <select
                  value={selectedListingId}
                  onChange={(e) => handleListingChange(e.target.value)}
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-emerald-500"
                >
                  <option value="">General Area / Home Valuation Ad</option>
                  {initialListings.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.address}
                      {l.is_borrowed && l.courtesy_of
                        ? ` (Courtesy of ${l.courtesy_of})`
                        : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-gray-400 mb-1">
                  Lead Funnel Goal
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(["Buyer", "Seller"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => handleLeadTargetChange(t)}
                      className={`py-2 rounded-lg font-semibold border cursor-pointer transition ${
                        leadTargetType === t
                          ? "bg-blue-600 border-blue-500 text-white"
                          : "bg-[#111315] border-gray-700 text-gray-400 hover:text-white"
                      }`}
                    >
                      {t} Leads
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-gray-400 mb-1.5">
                Listing Status Transition (Auto-writes copy &amp; photo banner)
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {LISTING_TRANSITIONS.map((item) => {
                  const active = transition === item;
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => handleTransitionChange(item)}
                      className={`py-2 px-2.5 rounded-lg font-semibold border text-center cursor-pointer transition ${
                        active
                          ? "bg-emerald-600 border-emerald-500 text-white"
                          : "bg-[#111315] border-gray-700 text-gray-300 hover:border-gray-500"
                      }`}
                    >
                      {item}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Section 2: Ad Layout Template Switcher + Copy & Media */}
          <div className="space-y-3.5 border-b border-gray-800 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Palette size={15} className="text-emerald-400" />
                <h3 className="text-sm font-semibold">
                  Ad Layout Template &amp; Brand Color
                </h3>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] text-gray-400">Brand Color:</span>
                {["#dc2626", "#1d4ed8", "#059669", "#111827", "#b45309"].map(
                  (hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setBannerColor(hex)}
                      style={{ backgroundColor: hex }}
                      className={`w-5 h-5 rounded-full border cursor-pointer ${
                        bannerColor.toLowerCase() === hex
                          ? "border-white scale-110"
                          : "border-transparent opacity-80"
                      }`}
                    />
                  )
                )}
                <input
                  type="color"
                  value={bannerColor}
                  onChange={(e) => setBannerColor(e.target.value)}
                  className="w-6 h-6 bg-transparent border-none cursor-pointer"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {BANNER_TEMPLATES.map((tpl) => {
                const selected = bannerTemplate === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setBannerTemplate(tpl.id)}
                    className={`p-2.5 rounded-lg border text-left cursor-pointer transition ${
                      selected
                        ? "bg-blue-600/20 border-blue-500 text-white"
                        : "bg-[#111315] border-gray-800 text-gray-300 hover:border-gray-600"
                    }`}
                  >
                    <div className="font-semibold text-[11px] text-white">
                      {tpl.name}
                    </div>
                    <div className="text-[10px] text-gray-400 mt-0.5 truncate">
                      {tpl.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>

            {bannerTemplate !== "none" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#111315] border border-gray-800 rounded-lg p-3">
                <div>
                  <label className="block text-gray-400 mb-1">
                    Banner Headline
                  </label>
                  <input
                    type="text"
                    value={bannerTitle}
                    onChange={(e) => setBannerTitle(e.target.value)}
                    className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-2.5 py-1.5 text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">
                    Banner Subheadline
                  </label>
                  <input
                    type="text"
                    value={bannerSubtitle}
                    onChange={(e) => setBannerSubtitle(e.target.value)}
                    className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-2.5 py-1.5 text-white outline-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-gray-400 mb-1">Primary Ad Copy</label>
              <textarea
                rows={4}
                value={primaryText}
                onChange={(e) => setPrimaryText(e.target.value)}
                className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-emerald-500 leading-relaxed"
              />
            </div>

            <div className="bg-[#111315] border border-gray-800 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-gray-200 flex items-center gap-1.5">
                  {isVideoOnlyAd ? (
                    <Film size={14} className="text-emerald-400" />
                  ) : (
                    <Layers size={14} className="text-blue-400" />
                  )}
                  <span>
                    {isVideoOnlyAd
                      ? "Video Ad Selected"
                      : isMixedCarousel
                      ? `Photo + Video Carousel (${previewSlides.length} slides)`
                      : previewSlides.length > 1
                      ? `Carousel (${previewSlides.length} photos selected)`
                      : "Single Photo Ad"}
                  </span>
                </div>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  Add photos and/or an MP4 video together (or uncheck photos in
                  Change Image / Video for a video-only ad).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  onChange={handleUploadMp4Video}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingVideo}
                  onClick={() => videoInputRef.current?.click()}
                  className="px-3 py-2 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {uploadingVideo ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Film size={13} />
                  )}
                  <span>{uploadingVideo ? "Adding MP4..." : "+ Add MP4"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMediaError("");
                    setMediaModalOpen(true);
                  }}
                  className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold cursor-pointer"
                >
                  Change Image / Video
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-gray-400 mb-1">Headline</label>
                <input
                  type="text"
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                />
              </div>
              <div>
                <label className="block text-gray-400 mb-1">Description</label>
                <input
                  type="text"
                  value={linkDescription}
                  onChange={(e) => setLinkDescription(e.target.value)}
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-gray-400 mb-1">
                  Destination Link
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="url"
                    value={customDestinationUrl}
                    onChange={(e) => setCustomDestinationUrl(e.target.value)}
                    placeholder={defaultDestinationUrl}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                  />
                  <a
                    href={effectiveDestinationUrl}
                    target="_blank"
                    rel="noreferrer"
                    title="Preview landing page"
                    className="p-2 rounded-lg bg-[#111315] border border-gray-700 text-gray-300 hover:text-white"
                  >
                    <Eye size={14} />
                  </a>
                </div>
              </div>
              <div>
                <label className="block text-gray-400 mb-1">Call to Action</label>
                <select
                  value={ctaType}
                  onChange={(e) => setCtaType(e.target.value)}
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                >
                  {CTA_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Section 3: Lead Capture Method */}
          <div className="space-y-2.5 border-b border-gray-800 pb-4">
            <h3 className="text-sm font-semibold">Lead Capture Method</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setLeadCaptureMode("instant_form")}
                className={`p-3 rounded-lg border text-left cursor-pointer transition ${
                  leadCaptureMode === "instant_form"
                    ? "bg-blue-600/15 border-blue-500 text-white"
                    : "bg-[#111315] border-gray-700 text-gray-400"
                }`}
              >
                <div className="font-semibold text-white">
                  Meta Native Instant Lead Form (Auto-Generated)
                </div>
                <div className="text-[11px] text-gray-400 mt-0.5">
                  Creates a native Facebook/IG Instant Form (Name, Phone, Email)
                  on your Page &amp; triggers OperReach AI SMS.
                </div>
              </button>
              <button
                type="button"
                onClick={() => setLeadCaptureMode("landing_page")}
                className={`p-3 rounded-lg border text-left cursor-pointer transition ${
                  leadCaptureMode === "landing_page"
                    ? "bg-blue-600/15 border-blue-500 text-white"
                    : "bg-[#111315] border-gray-700 text-gray-400"
                }`}
              >
                <div className="font-semibold text-white">
                  OperReach Capture Page Link
                </div>
                <div className="text-[11px] text-gray-400 mt-0.5">
                  Sends traffic directly to your Single-Property Site or Seller
                  Valuation page.
                </div>
              </button>
            </div>
          </div>

          {/* Section 4: Audience & Locations */}
          <div className="space-y-3 border-b border-gray-800 pb-4">
            <h3 className="text-sm font-semibold">
              Audience &amp; Fair Housing Geo-Targeting
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-gray-400 mb-1">
                  Target Presence
                </label>
                <select
                  value={targetMode}
                  onChange={(e) => setTargetMode(e.target.value)}
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                >
                  <option>People living in or recently in this location</option>
                  <option>People living in this location</option>
                  <option>People recently in this location</option>
                  <option>People traveling in this location</option>
                </select>
              </div>
              <div>
                <label className="block text-gray-400 mb-1">Radius (Miles)</label>
                <select
                  value={radiusMiles}
                  onChange={(e) => setRadiusMiles(Number(e.target.value))}
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                >
                  {RADIUS_OPTIONS.map((r) => (
                    <option key={r} value={r}>
                      +{r} miles {r === 15 ? "(Min)" : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-gray-400 mb-1">
                Target Cities / Counties (No Zip Codes)
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {locations.map((loc, idx) => (
                  <span
                    key={`${loc}-${idx}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-500/15 border border-blue-500/30 text-blue-300 text-[11px]"
                  >
                    <MapPin size={11} />
                    <span>
                      {loc} (+{radiusMiles} mi)
                    </span>
                    {locations.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setLocations((prev) =>
                            prev.filter((_, i) => i !== idx)
                          )
                        }
                        className="hover:text-white cursor-pointer"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </span>
                ))}
              </div>

              <div className="relative">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newLocationInput}
                    onChange={(e) => setNewLocationInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddLocation(citySuggestions[0] || undefined);
                      }
                    }}
                    placeholder="Start typing a city or county (e.g. Saint Augustine, FL)..."
                    className="flex-1 bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      handleAddLocation(citySuggestions[0] || undefined)
                    }
                    className="px-3.5 py-2 rounded-lg bg-[#111315] hover:bg-gray-800 border border-gray-700 text-gray-200 font-semibold cursor-pointer"
                  >
                    + Add Location
                  </button>
                </div>

                {(loadingCities || citySuggestions.length > 0) && (
                  <div className="absolute left-0 right-0 mt-1 z-30 bg-[#181B1D] border border-gray-700 rounded-lg shadow-xl overflow-hidden">
                    {loadingCities && (
                      <div className="px-3 py-2 text-[11px] text-gray-400">
                        Searching verified cities...
                      </div>
                    )}
                    {citySuggestions.map((city) => (
                      <button
                        key={city}
                        type="button"
                        onClick={() => handleAddLocation(city)}
                        className="w-full text-left px-3 py-2 text-xs text-gray-200 hover:bg-blue-600/25 hover:text-white flex items-center gap-2 cursor-pointer"
                      >
                        <MapPin size={12} className="text-blue-400 shrink-0" />
                        <span>{city}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Section 5: Budget & Schedule */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold">Budget &amp; Schedule</h3>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-gray-400 mb-1">Budget Type</label>
                <select
                  value={budgetType}
                  onChange={(e) =>
                    setBudgetType(e.target.value as "lifetime" | "daily")
                  }
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                >
                  <option value="lifetime">Lifetime Budget</option>
                  <option value="daily">Daily Budget</option>
                </select>
              </div>
              <div>
                <label className="block text-gray-400 mb-1">
                  {budgetType === "daily" ? "Daily USD ($)" : "Total USD ($)"}
                </label>
                <input
                  type="number"
                  min={1}
                  value={budgetDollars}
                  onChange={(e) =>
                    setBudgetDollars(Math.max(0, Number(e.target.value) || 0))
                  }
                  className={`w-full bg-[#111315] border rounded-lg px-2.5 py-2 text-white outline-none ${
                    isBelowMinBudget ? "border-red-500" : "border-gray-700"
                  }`}
                />
              </div>

              <div>
                <label className="block text-gray-400 mb-1">Start Date</label>
                <div className="relative flex items-center">
                  <input
                    ref={startDateInputRef}
                    type="date"
                    min={getLocalIsoDate(0)}
                    value={startDate}
                    style={{ colorScheme: "dark" }}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      setStartDate(nextStart);
                      if (endDate <= nextStart) {
                        const d = new Date(`${nextStart}T00:00:00`);
                        d.setDate(d.getDate() + 7);
                        setEndDate(d.toISOString().slice(0, 10));
                      }
                    }}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg pl-2.5 pr-8 py-2 text-white outline-none focus:border-blue-500 [&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:cursor-pointer"
                  />
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => openDatePicker(startDateInputRef.current)}
                    aria-label="Open Start Date calendar"
                    className="absolute right-2.5 text-white hover:text-blue-300 pointer-events-auto cursor-pointer"
                  >
                    <Calendar size={14} className="text-white" />
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-gray-400 mb-1">
                  End Date ({durationDays}d)
                </label>
                <div className="relative flex items-center">
                  <input
                    ref={endDateInputRef}
                    type="date"
                    min={startDate}
                    value={endDate}
                    style={{ colorScheme: "dark" }}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg pl-2.5 pr-8 py-2 text-white outline-none focus:border-blue-500 [&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:cursor-pointer"
                  />
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => openDatePicker(endDateInputRef.current)}
                    aria-label="Open End Date calendar"
                    className="absolute right-2.5 text-white hover:text-blue-300 pointer-events-auto cursor-pointer"
                  >
                    <Calendar size={14} className="text-white" />
                  </button>
                </div>
              </div>
            </div>

            {isBelowMinBudget && (
              <div className="bg-red-500/15 border border-red-500/40 text-red-300 text-[11px] px-3 py-2 rounded-lg flex items-center gap-2">
                <AlertTriangle size={14} className="shrink-0" />
                <span>
                  Minimum budget for a {durationDays}-day campaign is{" "}
                  <strong>${requiredMinTotal} total</strong>. Increase your
                  budget to publish.
                </span>
              </div>
            )}

            {metaState.connected && metaState.adAccountId ? (
              <div className="bg-[#111315] border border-blue-500/30 rounded-lg p-3 flex flex-wrap justify-between gap-2 text-[11px] text-gray-300">
                <span>
                  Meta Ad Account:{" "}
                  <strong className="text-blue-300">
                    {metaState.adAccountId}
                  </strong>
                </span>
                <span>
                  Budget:{" "}
                  <strong className="text-emerald-400">
                    ${totalChargedDollars.toFixed(2)} USD ({durationDays} days)
                  </strong>
                </span>
              </div>
            ) : (
              <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-3 text-[11px] text-amber-200 flex items-center gap-2">
                <AlertTriangle size={15} className="text-amber-400 shrink-0" />
                <span>
                  Connect your <strong>Meta Ad Account</strong> in the card
                  above to publish.
                </span>
              </div>
            )}

            <button
              type="submit"
              disabled={launching || !isWorkspaceAdmin || isBelowMinBudget}
              className="w-full py-3 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition"
            >
              {launching ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <Sparkles size={16} />
              )}
              <span>
                {!isWorkspaceAdmin
                  ? "Admin Only — Workspace Owner Required to Publish"
                  : launching
                  ? "Publishing to Meta..."
                  : `Publish ${transition} (${leadTargetType}) ${
                      isVideoOnlyAd
                        ? "Video "
                        : previewSlides.length > 1
                        ? "Carousel "
                        : ""
                    }Ad — $${totalChargedDollars}`}
              </span>
            </button>
          </div>
        </form>

        {/* RIGHT COLUMN (5 cols): Sticky Live Interactive Carousel & Video Preview */}
        <div className="lg:col-span-5 lg:sticky lg:top-6 bg-[#24282B] border border-gray-800 rounded-xl p-5 text-white space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs uppercase tracking-wider text-gray-400 font-semibold">
              Live Facebook &amp; Instagram Ad Preview
            </span>
            {!currentSlideIsVideo && safeSlideIdx === 0 && (
              <a
                href={flattenedPreviewHref}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-blue-400 hover:text-blue-300 font-medium"
              >
                <span>Open Full 1200×628 PNG</span>
                <ExternalLink size={11} />
              </a>
            )}
          </div>

          <div className="bg-white text-slate-900 rounded-xl overflow-hidden border border-gray-300 shadow-xl max-w-md mx-auto">
            {/* Page Header with HD Headshot */}
            <div className="p-3 flex items-center gap-2.5">
              {agentHeadshot ? (
                <div className="w-11 h-11 rounded-full overflow-hidden ring-1 ring-slate-200 shrink-0 bg-slate-100">
                  <img
                    src={agentHeadshot}
                    alt={agentNameRaw}
                    decoding="async"
                    className="w-full h-full object-cover object-top"
                  />
                </div>
              ) : (
                <div className="w-11 h-11 rounded-full bg-blue-600 flex items-center justify-center text-xs font-bold text-white shrink-0">
                  {agentNameRaw.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#1877F2] truncate">
                  {pageHeaderName}
                </div>
                <div className="text-[11px] text-slate-500">
                  Sponsored • Public
                  {metaState.instagramUsername
                    ? ` • IG @${metaState.instagramUsername}`
                    : ""}
                </div>
              </div>
            </div>

            {/* Primary Ad Copy */}
            <div className="px-3 pb-3 text-xs text-slate-800 leading-relaxed whitespace-pre-line">
              {primaryText}
            </div>

            {/* Interactive Carousel Media Frame */}
            <div className="w-full aspect-[1200/628] bg-slate-900 relative overflow-hidden">
              {currentSlideIsVideo ? (
                <video
                  key={currentSlideUrl}
                  src={currentSlideUrl}
                  controls
                  playsInline
                  muted
                  loop
                  className="w-full h-full object-contain bg-black"
                />
              ) : currentSlideUrl ? (
                <img
                  src={
                    safeSlideIdx === 0 ? debouncedBannerSrc : currentSlideUrl
                  }
                  alt={`Ad Preview Slide ${safeSlideIdx + 1}`}
                  decoding="async"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 space-y-1">
                  <ImageIcon size={28} />
                  <div className="text-xs">
                    Select a listing, add MP4, or click Change Image
                  </div>
                </div>
              )}

              {/* Carousel Counter Badge + Prev / Next Arrows */}
              {previewSlides.length > 1 && (
                <>
                  <span className="absolute top-2.5 right-2.5 z-20 px-2.5 py-1 rounded-full bg-black/75 text-white text-[10px] font-semibold">
                    Carousel: {safeSlideIdx + 1} of {previewSlides.length}
                    {currentSlideIsVideo ? " (Video)" : ""}
                  </span>

                  <button
                    type="button"
                    onClick={() =>
                      setPreviewSlideIdx(
                        (prev) =>
                          (prev - 1 + previewSlides.length) %
                          previewSlides.length
                      )
                    }
                    aria-label="Previous carousel slide"
                    className="absolute left-2 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-black/70 hover:bg-black text-white flex items-center justify-center shadow cursor-pointer"
                  >
                    <ChevronLeft size={16} />
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setPreviewSlideIdx(
                        (prev) => (prev + 1) % previewSlides.length
                      )
                    }
                    aria-label="Next carousel slide"
                    className="absolute right-2 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-black/70 hover:bg-black text-white flex items-center justify-center shadow cursor-pointer"
                  >
                    <ChevronRight size={16} />
                  </button>
                </>
              )}
            </div>

            {/* Clickable Carousel Thumbnail Strip */}
            {previewSlides.length > 1 && (
              <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 flex items-center gap-1.5 overflow-x-auto">
                {previewSlides.map((url, idx) => {
                  const isVid = isVideoUrl(url);
                  const active = idx === safeSlideIdx;
                  return (
                    <button
                      key={`${url}-${idx}`}
                      type="button"
                      onClick={() => setPreviewSlideIdx(idx)}
                      className={`relative w-14 h-9 rounded-md overflow-hidden border-2 shrink-0 cursor-pointer transition ${
                        active
                          ? "border-blue-600 ring-1 ring-blue-500"
                          : "border-slate-300 opacity-75 hover:opacity-100"
                      }`}
                    >
                      {isVid ? (
                        <div className="w-full h-full bg-slate-900 flex items-center justify-center text-emerald-400">
                          <Film size={13} />
                        </div>
                      ) : (
                        <img
                          src={url}
                          alt={`Slide ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                      )}
                      <span className="absolute bottom-0 right-0 px-1 bg-black/75 text-white text-[8px] font-bold">
                        {idx + 1}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Link Preview Footer */}
            <div className="p-3 bg-slate-100 flex items-center justify-between gap-2 border-t border-slate-200">
              <div className="min-w-0">
                <div className="text-[10px] text-slate-500 uppercase">
                  {leadCaptureMode === "instant_form"
                    ? "FB.ME • INSTANT LEAD FORM"
                    : "OPERREACH.COM"}
                </div>
                <div className="text-xs font-bold text-slate-900 truncate">
                  {headline}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {linkDescription}
                </div>
              </div>
              <span className="shrink-0 px-3 py-1.5 rounded bg-slate-200 text-slate-800 text-[11px] font-semibold border border-slate-300">
                {ctaDisplayLabel}
              </span>
            </div>

            {/* Social Bar */}
            <div className="px-4 py-2.5 bg-white border-t border-slate-200 flex items-center justify-around text-[11px] font-semibold text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <ThumbsUp size={13} /> Like
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MessageSquare size={13} /> Comment
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Share2 size={13} /> Share
              </span>
            </div>
          </div>

          {!agentHeadshot && (
            <p className="text-[11px] text-amber-300 text-center">
              Tip: Upload a <strong>500×500px+ Agent Headshot</strong> in{" "}
              <a href="/settings" className="underline font-semibold">
                Settings
              </a>{" "}
              to stamp your photo onto any banner template!
            </p>
          )}
        </div>
      </div>

      {/* Visual Campaign Grid */}
      <div className="bg-[#24282B] border border-gray-800 rounded-xl p-5 text-white">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold">
              Campaigns ({filteredCampaigns.length})
            </h2>
            <p className="text-xs text-gray-400">
              Housing Special Ad Category • Live Meta Views, Spend, Edit/Extend
              &amp; Delete Controls
              {lastSyncedAt && (
                <span className="ml-2 text-emerald-400">
                  • Synced{" "}
                  {new Date(lastSyncedAt).toLocaleTimeString([], {
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </span>
              )}
            </p>
          </div>

          <button
            type="button"
            disabled={syncingCampaigns}
            onClick={() => syncLiveCampaigns({ silent: false })}
            className="px-3.5 py-2 rounded-lg bg-[#111315] hover:bg-gray-800 border border-gray-700 text-xs font-semibold text-gray-200 inline-flex items-center gap-1.5 cursor-pointer transition disabled:opacity-50"
          >
            <RefreshCw
              size={13}
              className={
                syncingCampaigns
                  ? "animate-spin text-emerald-400"
                  : "text-emerald-400"
              }
            />
            <span>{syncingCampaigns ? "Refreshing..." : "Sync Live Stats"}</span>
          </button>
        </div>

        {filteredCampaigns.length === 0 ? (
          <p className="text-xs text-gray-500 py-8 text-center">
            No campaigns launched yet. Select a listing or add an MP4 above to
            publish your first ad!
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {filteredCampaigns.map((c) => {
              const budget = getCampaignBudgetDollars(c);
              const spent = getCampaignSpendDollars(c);
              const leads = getCampaignLeads(c);
              const views = getCampaignImpressions(c);
              const reach = getCampaignReach(c);
              const clicks = getCampaignClicks(c);
              const cplBasis = spent > 0 ? spent : leads > 0 ? budget : 0;
              const cpl = leads > 0 ? (cplBasis / leads).toFixed(2) : "0.00";

              const statusUpper = String(c.status || "PAUSED").toUpperCase();
              const isCompleted =
                statusUpper === "COMPLETED" || statusUpper === "ARCHIVED";
              const isOn =
                statusUpper === "ACTIVE" ||
                statusUpper === "IN_REVIEW" ||
                statusUpper === "QUEUED_AD_BANK";

              const createdDate = c.created_at ? new Date(c.created_at) : null;
              const campEndDate = createdDate
                ? new Date(
                    createdDate.getTime() +
                      Number(c.duration_days || 7) * 86400 * 1000
                  )
                : null;
              const isEnded =
                isCompleted ||
                (campEndDate !== null && Date.now() > campEndDate.getTime()) ||
                (budget > 0 && spent >= budget - 0.05);

              const spendPct =
                budget > 0
                  ? Math.min(100, Math.max(0, (spent / budget) * 100))
                  : 0;

              const isToggling = togglingCampaignId === c.id;
              const isDeleting = deletingCampaignId === c.id;
              const isSyncingCard = syncingSingleId === c.id;

              return (
                <div
                  key={c.id}
                  className="bg-[#181B1D] border border-gray-800 rounded-xl overflow-hidden flex flex-col justify-between shadow-sm"
                >
                  <div>
                    <div className="h-36 bg-[#111315] relative">
                      {c.image_url && isVideoUrl(c.image_url) ? (
                        <video
                          src={c.image_url}
                          muted
                          playsInline
                          className="w-full h-full object-cover"
                        />
                      ) : c.image_url ? (
                        <img
                          src={c.image_url}
                          alt={c.name}
                          decoding="async"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-gray-600">
                          <ImageIcon size={24} />
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={!isWorkspaceAdmin || isToggling || isCompleted}
                        onClick={() =>
                          handleToggleCampaignStatus(
                            c,
                            isOn ? "PAUSED" : "ACTIVE"
                          )
                        }
                        className={`absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase inline-flex items-center gap-1.5 shadow-md cursor-pointer transition disabled:opacity-60 ${
                          isOn
                            ? "bg-emerald-500 hover:bg-emerald-600 text-white"
                            : "bg-gray-800/95 hover:bg-gray-700 text-gray-200 border border-gray-600"
                        }`}
                      >
                        {isToggling ? (
                          <Loader2 size={11} className="animate-spin" />
                        ) : (
                          <span
                            className={`w-2 h-2 rounded-full ${
                              isOn ? "bg-white" : "bg-gray-400"
                            }`}
                          />
                        )}
                        <span>{isOn ? "ON" : "OFF"}</span>
                      </button>

                      <div className="absolute top-2.5 right-2.5 flex items-center gap-1">
                        {isWorkspaceAdmin && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditCampaignError("");
                              setEditingCampaign({
                                id: c.id,
                                name: c.name || "",
                                budgetDollars: Math.max(25, Math.round(budget)),
                                durationDays: Number(c.duration_days || 7),
                                headline: c.headline || "",
                                primaryText: c.primary_text || "",
                                reactivate:
                                  isEnded || statusUpper === "PAUSED",
                              });
                            }}
                            title="Edit / Extend Budget & Dates"
                            className="w-7 h-7 rounded-full bg-white/90 hover:bg-white text-slate-800 flex items-center justify-center shadow cursor-pointer"
                          >
                            <Pencil size={12} />
                          </button>
                        )}
                        {c.destination_url && (
                          <a
                            href={c.destination_url}
                            target="_blank"
                            rel="noreferrer"
                            title="Open landing page"
                            className="w-7 h-7 rounded-full bg-white/90 hover:bg-white text-slate-800 flex items-center justify-center shadow"
                          >
                            <Eye size={13} />
                          </a>
                        )}
                        <button
                          type="button"
                          disabled={isSyncingCard || syncingCampaigns}
                          onClick={() =>
                            syncLiveCampaigns({
                              silent: false,
                              singleCampaignId: c.id,
                            })
                          }
                          title="Refresh live Meta views & cost"
                          className="w-7 h-7 rounded-full bg-white/90 hover:bg-white text-slate-800 flex items-center justify-center shadow cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw
                            size={12}
                            className={isSyncingCard ? "animate-spin" : ""}
                          />
                        </button>
                        {isWorkspaceAdmin && (
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => handleDeleteCampaign(c)}
                            title="Delete campaign"
                            className="w-7 h-7 rounded-full bg-white/90 hover:bg-red-600 hover:text-white text-red-600 flex items-center justify-center shadow cursor-pointer disabled:opacity-50"
                          >
                            {isDeleting ? (
                              <Loader2 size={12} className="animate-spin" />
                            ) : (
                              <Trash2 size={12} />
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="p-3.5 space-y-2 text-xs">
                      <div className="font-semibold text-blue-400 truncate">
                        {c.name}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-gray-300">
                        <span className="inline-flex items-center gap-1 font-semibold">
                          <Users size={12} className="text-blue-400" />
                          <span>{leads}</span>
                        </span>

                        <span>${cpl} CPL</span>

                        <span className="inline-flex items-center gap-1 text-gray-300">
                          <Calendar size={11} className="text-white" />
                          <span>
                            {campEndDate
                              ? campEndDate.toLocaleDateString("en-US", {
                                  month: "2-digit",
                                  day: "2-digit",
                                  year: "2-digit",
                                })
                              : `${c.duration_days || 7}d`}
                          </span>
                          {isEnded ? (
                            <span className="ml-0.5 px-1.5 py-0.5 rounded bg-red-600 text-white text-[9px] font-bold">
                              Ended
                            </span>
                          ) : statusUpper === "ACTIVE" ? (
                            <span className="ml-0.5 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-bold">
                              LIVE
                            </span>
                          ) : statusUpper === "IN_REVIEW" ? (
                            <span className="ml-0.5 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold">
                              In Review
                            </span>
                          ) : (
                            <span className="ml-0.5 px-1.5 py-0.5 rounded bg-gray-700 text-gray-300 text-[9px] font-bold">
                              Paused
                            </span>
                          )}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-gray-400 pt-0.5">
                        <span className="inline-flex items-center gap-1">
                          <Eye size={12} className="text-gray-400" />
                          <span>{reach.toLocaleString()} reach</span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Eye size={12} className="text-emerald-400" />
                          <span>{views.toLocaleString()} views</span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MousePointerClick
                            size={11}
                            className="text-blue-400"
                          />
                          <span>{clicks.toLocaleString()}</span>
                        </span>
                      </div>

                      <div className="text-[10px] text-gray-500 truncate">
                        {c.location_label} (+{c.radius_miles}mi)
                      </div>
                    </div>
                  </div>

                  <div className="px-3.5 pb-3.5 pt-2 border-t border-gray-800/80 space-y-2.5">
                    <div>
                      <div className="flex justify-between text-[11px] mb-1">
                        <span>
                          <strong className="text-white">
                            ${spent.toFixed(2)}
                          </strong>{" "}
                          <span className="text-gray-400">
                            of ${budget.toFixed(2)}
                          </span>
                        </span>
                        <span className="text-[10px] text-gray-400 uppercase">
                          {isEnded ? "ENDED" : statusUpper}
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-gray-800 overflow-hidden">
                        <div
                          style={{ width: `${spendPct}%` }}
                          className={`h-full transition-all ${
                            isOn && !isEnded ? "bg-emerald-500" : "bg-gray-500"
                          }`}
                        />
                      </div>
                    </div>

                    {isWorkspaceAdmin && (
                      <div className="flex items-center gap-1.5">
                        {isEnded ? (
                          <button
                            type="button"
                            onClick={() => {
                              setEditCampaignError("");
                              setEditingCampaign({
                                id: c.id,
                                name: c.name || "",
                                budgetDollars: Math.max(
                                  35,
                                  Math.round(budget) + 25
                                ),
                                durationDays: Number(c.duration_days || 7) + 7,
                                headline: c.headline || "",
                                primaryText: c.primary_text || "",
                                reactivate: true,
                              });
                            }}
                            className="flex-1 py-1.5 px-3 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 border bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border-blue-500/40 cursor-pointer transition"
                          >
                            <Pencil size={12} />
                            <span>Extend / Add Budget</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isToggling}
                            onClick={() =>
                              handleToggleCampaignStatus(
                                c,
                                isOn ? "PAUSED" : "ACTIVE"
                              )
                            }
                            className={`flex-1 py-1.5 px-3 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 border cursor-pointer transition disabled:opacity-50 ${
                              isOn
                                ? "bg-red-500/15 hover:bg-red-500/25 text-red-300 border-red-500/30"
                                : "bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/30"
                            }`}
                          >
                            {isToggling ? (
                              <Loader2 size={12} className="animate-spin" />
                            ) : (
                              <Power size={12} />
                            )}
                            <span>
                              {isToggling
                                ? "Updating..."
                                : isOn
                                ? "Turn Off"
                                : "Turn On"}
                            </span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Edit / Extend Campaign Modal */}
      {editingCampaign && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-[#1A1D1F] border border-gray-800 rounded-2xl max-w-lg w-full p-6 text-white space-y-4">
            <div className="flex items-center justify-between border-b border-gray-800 pb-3">
              <div>
                <h3 className="text-base font-semibold">
                  Edit / Extend Ad Campaign
                </h3>
                <p className="text-xs text-gray-400">
                  Add budget, extend dates, or update campaign details directly
                  on Meta
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingCampaign(null)}
                className="p-1.5 rounded-lg hover:bg-gray-800 text-gray-400 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveCampaignEdit} className="space-y-3 text-xs">
              <div>
                <label className="block text-gray-400 mb-1">Campaign Name</label>
                <input
                  type="text"
                  required
                  value={editingCampaign.name}
                  onChange={(e) =>
                    setEditingCampaign({
                      ...editingCampaign,
                      name: e.target.value,
                    })
                  }
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-400 mb-1">
                    Total Lifetime Budget ($)
                  </label>
                  <input
                    type="number"
                    min={25}
                    value={editingCampaign.budgetDollars}
                    onChange={(e) =>
                      setEditingCampaign({
                        ...editingCampaign,
                        budgetDollars: Math.max(
                          25,
                          Number(e.target.value) || 25
                        ),
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">
                    Total Duration (Days)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={editingCampaign.durationDays}
                    onChange={(e) =>
                      setEditingCampaign({
                        ...editingCampaign,
                        durationDays: Math.max(
                          1,
                          Number(e.target.value) || 7
                        ),
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-gray-400 mb-1">Headline</label>
                <input
                  type="text"
                  value={editingCampaign.headline}
                  onChange={(e) =>
                    setEditingCampaign({
                      ...editingCampaign,
                      headline: e.target.value,
                    })
                  }
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                />
              </div>

              <div>
                <label className="block text-gray-400 mb-1">Primary Copy</label>
                <textarea
                  rows={3}
                  value={editingCampaign.primaryText}
                  onChange={(e) =>
                    setEditingCampaign({
                      ...editingCampaign,
                      primaryText: e.target.value,
                    })
                  }
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                />
              </div>

              <label className="flex items-center gap-2 text-gray-300 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editingCampaign.reactivate)}
                  onChange={(e) =>
                    setEditingCampaign({
                      ...editingCampaign,
                      reactivate: e.target.checked,
                    })
                  }
                  className="rounded border-gray-600"
                />
                <span>Turn campaign ACTIVE / LIVE immediately upon saving</span>
              </label>

              {editCampaignError && (
                <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
                  {editCampaignError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-gray-800">
                <button
                  type="button"
                  onClick={() => setEditingCampaign(null)}
                  className="px-4 py-2 rounded-lg text-gray-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCampaignEdit}
                  className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold cursor-pointer"
                >
                  {savingCampaignEdit ? "Saving to Meta..." : "Save & Update Ad"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Media Picker, MP4 Video Upload & Device Photo Upload Modal */}
      {mediaModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-[#1A1D1F] border border-gray-800 rounded-2xl max-w-3xl w-full p-6 text-white space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-gray-800 pb-3">
              <div>
                <h3 className="text-base font-semibold">
                  {selectedListing?.address ||
                    "Select Ad Media (Photos + MP4 Videos — Up to 5 Slots)"}
                </h3>
                <p className="text-xs text-gray-400">
                  Check photos + MP4 video together for a mixed carousel, or
                  uncheck photos for a video-only ad ({selectedMediaUrls.length}
                  /5 selected)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMediaModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-gray-800 text-gray-400 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-[#111315] border border-dashed border-gray-700 rounded-xl p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-white">
                    Upload Photos
                  </div>
                  <div className="text-[11px] text-gray-400">
                    JPG, PNG, or WebP
                  </div>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple
                  onChange={handleUploadCarouselPhotos}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingPhoto || selectedMediaUrls.length >= 5}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {uploadingPhoto ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Upload size={14} />
                  )}
                  <span>{uploadingPhoto ? "Uploading..." : "Photos"}</span>
                </button>
              </div>

              <div className="bg-[#111315] border border-dashed border-emerald-500/40 rounded-xl p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-emerald-300">
                    Add MP4 Video
                  </div>
                  <div className="text-[11px] text-gray-400">
                    MP4, MOV, or WebM
                  </div>
                </div>
                <button
                  type="button"
                  disabled={uploadingVideo}
                  onClick={() => videoInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {uploadingVideo ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Film size={14} />
                  )}
                  <span>{uploadingVideo ? "Uploading..." : "+ Add MP4"}</span>
                </button>
              </div>
            </div>

            <div className="flex gap-2 text-xs">
              <input
                type="url"
                value={customImageInput}
                onChange={(e) => setCustomImageInput(e.target.value)}
                placeholder="Or paste any image or .mp4 video URL (https://...)..."
                className="flex-1 bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const clean = customImageInput.trim();
                  if (!clean) {
                    fileInputRef.current?.click();
                    return;
                  }
                  if (!/^https?:\/\//i.test(clean)) {
                    setMediaError("Please enter a valid https:// media URL.");
                    return;
                  }
                  setMediaError("");
                  toggleMediaSelection(clean);
                  setCustomImageInput("");
                }}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold cursor-pointer"
              >
                + Add Media
              </button>
            </div>

            {mediaError && (
              <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
                {mediaError}
              </p>
            )}

            {availableListingImages.length === 0 ? (
              <p className="text-xs text-gray-400 py-8 text-center">
                No media on this listing yet — click <strong>Photos</strong> or{" "}
                <strong>+ Add MP4</strong> above.
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {availableListingImages.map((url) => {
                  const idx = selectedMediaUrls.indexOf(url);
                  const isPicked = idx !== -1;
                  const isVid = isVideoUrl(url);
                  return (
                    <button
                      key={url}
                      type="button"
                      onClick={() => toggleMediaSelection(url)}
                      className={`relative h-28 rounded-xl overflow-hidden border-2 cursor-pointer transition ${
                        isPicked
                          ? "border-emerald-500 ring-2 ring-emerald-500/40"
                          : "border-gray-800 opacity-80 hover:opacity-100"
                      }`}
                    >
                      {isVid ? (
                        <video
                          src={url}
                          muted
                          playsInline
                          className="w-full h-full object-cover bg-black"
                        />
                      ) : (
                        <img
                          src={url}
                          alt="Listing media"
                          decoding="async"
                          className="w-full h-full object-cover"
                        />
                      )}
                      {isVid && (
                        <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-[9px] font-bold text-emerald-300 uppercase">
                          MP4
                        </span>
                      )}
                      {isPicked && (
                        <span className="absolute top-2 left-2 w-6 h-6 rounded-full bg-emerald-500 text-white text-xs font-bold flex items-center justify-center shadow">
                          {idx + 1}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex justify-between items-center pt-2 border-t border-gray-800">
              {selectedMediaUrls.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setSelectedMediaUrls([])}
                  className="text-xs text-red-400 hover:underline cursor-pointer"
                >
                  Clear All Selected
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setMediaModalOpen(false)}
                className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
              >
                Done ({selectedMediaUrls.length} Selected)
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
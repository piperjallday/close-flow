"use client";

import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import {
  Wallet,
  Megaphone,
  AlertTriangle,
  Plus,
  Sparkles,
  CheckCircle2,
  MapPin,
  Loader2,
  Image as ImageIcon,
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
  initialTransactions: any[];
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
    return `${text}\n\nListing courtesy of ${String(listing.courtesy_of).trim()}.`;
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
          headline: "Tap to View Now 👉",
          description: "Get Your FREE Home Price Estimate Now!",
          primaryText: `Another home in ${city}, FL is now Under Contract and is expected to close soon. 👍🏼💰\n\nWhen this home is sold, it will affect YOUR home's value. 🏡😄📈\n\nClick below to get your new updated home value estimate for FREE.`,
        };
        break;
      case "Just Sold":
        result = {
          bannerTitle: `JUST SOLD IN ${city.toUpperCase()}!`,
          bannerSubtitle: "SEE WHAT THIS SALE MEANS FOR YOUR HOME'S VALUE!",
          headline: "Tap to Check Your Home Value 👉",
          description: "Get Your FREE Updated Home Price Estimate!",
          primaryText: `We just closed ${street} in ${city}! 🎉🏡\n\nRecent neighborhood sales directly impact what buyers will pay for YOUR home right now. 📈💰\n\nTap below to get your instant, updated home valuation for FREE.`,
        };
        break;
      case "Price Reduced":
        result = {
          bannerTitle: `MARKET SHIFT IN ${city.toUpperCase()}!`,
          bannerSubtitle: "FIND OUT WHAT YOUR HOME COULD SELL FOR TODAY!",
          headline: "Get Your Free Valuation 👉",
          description: "Instant 2026 Neighborhood Home Value Report",
          primaryText: `The ${city} market is moving fast! 📊🏡\n\nCurious how today's buyer demand affects your home's equity? Tap below for your FREE instant home price estimate.`,
        };
        break;
      default:
        result = {
          bannerTitle: `${transition.toUpperCase()} IN ${city.toUpperCase()}!`,
          bannerSubtitle: "CLICK TO GET YOUR FREE HOME PRICE ESTIMATE NOW!",
          headline: "Tap to View Now 👉",
          description: "Get Your FREE Home Price Estimate Now!",
          primaryText: `Buyer demand is active around ${street} in ${city}! 🏡🔥\n\nThinking about selling in the next 3–12 months? Click below to see what your home could sell for in today's market.`,
        };
        break;
    }
  } else {
    switch (transition) {
      case "Price Reduced":
        result = {
          bannerTitle: `PRICE REDUCED IN ${city.toUpperCase()}!`,
          bannerSubtitle: "TAP TO SEE THE NEW PRICE, PHOTOS & PAYMENT INFO!",
          headline: `New Price on ${street} 👉`,
          description: `${beds} Bed • ${baths} Bath — Tap for Photos & New Price!`,
          primaryText: `🔥 PRICE IMPROVED in ${city}! Don't miss this ${beds} bed / ${baths} bath home at ${street}.\n\n📸 Tap below to unlock all interior photos, the new price (${priceStr}), and private tour times!`,
        };
        break;
      case "Open House":
        result = {
          bannerTitle: `OPEN HOUSE IN ${city.toUpperCase()}!`,
          bannerSubtitle: "TAP FOR TIMES, DIRECTIONS & FULL PHOTO GALLERY!",
          headline: "Get Open House Details & Photos 👉",
          description: "Tap to RSVP or Book a Private Showing",
          primaryText: `🚪 OPEN HOUSE ALERT in ${city}! Come tour ${street} (${beds} bd • ${baths} ba).\n\nTap below for exact Open House hours, full interior photos, and pricing details! 🏡✨`,
        };
        break;
      case "Coming Soon":
        result = {
          bannerTitle: `COMING SOON TO ${city.toUpperCase()}!`,
          bannerSubtitle: "GET VIP EARLY ACCESS BEFORE IT HITS THE MARKET!",
          headline: "Unlock Early Access & Photos 👉",
          description: "VIP Buyer Preview — Tap to View Now!",
          primaryText: `👀 Sneak Peek in ${city}! This ${beds} bed / ${baths} bath home near ${street} is Coming Soon.\n\nTap below to get early photos, price details, and priority showing access!`,
        };
        break;
      case "Under Contract":
        result = {
          bannerTitle: `UNDER CONTRACT IN ${city.toUpperCase()}!`,
          bannerSubtitle: "TAP TO SEE SIMILAR HOMES AVAILABLE RIGHT NOW!",
          headline: `See Available ${city} Homes 👉`,
          description: "Get Our Updated List of Off-Market & Active Homes!",
          primaryText: `${street} just went Under Contract — congrats to our clients! 🎉🏡\n\nStill looking for a home in ${city}? Tap below to see similar homes available right now before they're gone!`,
        };
        break;
      case "Just Sold":
        result = {
          bannerTitle: `JUST SOLD IN ${city.toUpperCase()}!`,
          bannerSubtitle: "LOOKING TO BUY NEARBY? SEE AVAILABLE HOMES NOW!",
          headline: `Browse Active ${city} Listings 👉`,
          description: "Tap for Photos, Prices & Private Tours!",
          primaryText: `Just Sold at ${street} in ${city}! 🏆🔑\n\nWant access to the best active & coming-soon homes in the area? Tap below to view photos and current pricing!`,
        };
        break;
      default:
        result = {
          bannerTitle: `JUST LISTED IN ${city.toUpperCase()}!`,
          bannerSubtitle: "TAP TO SEE ALL PHOTOS, PRICE & TOUR TIMES!",
          headline: "Tap to View Photos & Price 👉",
          description: `${beds} Bed • ${baths} Bath in ${city} — See Inside!`,
          primaryText: `🏡 JUST LISTED in ${city}! Check out this ${beds} bed / ${baths} bath home at ${street}.\n\n📸 Tap below for all interior photos, price details, and private showing availability!`,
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
  initialTransactions,
}: AdsStudioClientProps) {
  const supabase = useMemo(() => createClient(), []);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [balanceCents, setBalanceCents] = useState<number>(
    Number(initialTenant?.ad_bank_balance_cents || 0)
  );
  const lowAlertCents = Number(initialTenant?.ad_bank_low_alert_cents ?? 1500);
  const marginPct = Number(initialTenant?.ad_bank_margin_pct ?? 20);

  const [campaigns, setCampaigns] = useState<any[]>(initialCampaigns || []);
  const [transactions, setTransactions] = useState<any[]>(
    initialTransactions || []
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [toppingUp, setToppingUp] = useState<number | null>(null);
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

  const [headshotDims, setHeadshotDims] = useState<{
    w: number;
    h: number;
  } | null>(null);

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

  // Media Picker / Carousel State
  const [mediaModalOpen, setMediaModalOpen] = useState(false);
  const [selectedMediaUrls, setSelectedMediaUrls] = useState<string[]>(
    firstListing?.image_url ? [firstListing.image_url] : []
  );
  const [customImageInput, setCustomImageInput] = useState("");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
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
  const [durationDays, setDurationDays] = useState<number>(7);
  const [startDate, setStartDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );

  const selectedListing = useMemo(
    () => initialListings.find((l) => l.id === selectedListingId) || null,
    [initialListings, selectedListingId]
  );

  const availableListingImages = useMemo(() => {
    const urls = new Set<string>();
    if (selectedListing?.image_url) urls.add(selectedListing.image_url);
    if (Array.isArray(selectedListing?.image_urls)) {
      selectedListing.image_urls.forEach((u: any) => {
        if (typeof u === "string" && u.trim()) urls.add(u.trim());
      });
    }
    if (Array.isArray(selectedListing?.images)) {
      selectedListing.images.forEach((u: any) => {
        if (typeof u === "string" && u.trim()) urls.add(u.trim());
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

  // Upload local photos directly from computer/phone into Supabase Storage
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

  // Live Sync Handler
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

  // Turn Ad OFF (PAUSED) or ON (ACTIVE)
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

  // Save Campaign Edit / Budget & Date Extension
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

  // Delete Campaign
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
    const topupStatus = params.get("topup");
    const topupAmount = params.get("amount");
    if (topupStatus === "success" && topupAmount) {
      setBanner(
        `Stripe payment received! $${topupAmount} is being credited to your Prepaid Ad Bank.`
      );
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
  const isLowBalance = balanceCents < lowAlertCents;
  const platformFeeDollars = Number(
    ((totalChargedDollars * marginPct) / 100).toFixed(2)
  );
  const mediaSpendDollars = Number(
    (totalChargedDollars - platformFeeDollars).toFixed(2)
  );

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

  const handleTopUp = async (amountDollars: number, instantCredit = false) => {
    if (!isWorkspaceAdmin) {
      setErrorMsg("Admin Only: Only the workspace owner can add Ad Bank funds.");
      return;
    }
    setToppingUp(amountDollars);
    setErrorMsg("");
    setBanner("");
    try {
      const res = await fetch("/api/ads/wallet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountDollars, instantCredit }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Top-up failed.");

      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }
      if (typeof data.balanceCents === "number") {
        setBalanceCents(data.balanceCents);
      }
      if (data.transaction) {
        setTransactions((prev) => [data.transaction, ...prev]);
      }
      setBanner(`Added $${amountDollars} to your Prepaid Ad Bank!`);
    } catch (err: any) {
      setErrorMsg(err.message || "Could not top up Ad Bank.");
    } finally {
      setToppingUp(null);
    }
  };

  const handleLaunchCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isWorkspaceAdmin) {
      setErrorMsg(
        "Admin Only: Only the workspace owner/admin can launch paid ad campaigns."
      );
      return;
    }
    setLaunching(true);
    setErrorMsg("");
    setBanner("");
    try {
      const primaryLocation = locations[0] || "Jacksonville, FL";
      const campaignTitle = `${
        selectedListing?.address?.split(",")[0] ||
        primaryLocation.split(",")[0]
      } - ${transition} (${leadTargetType})`;

      const res = await fetch("/api/ads/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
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
          radiusMiles,
          locationLabel: locations.join(" • "),
          headline,
          primaryText,
          destinationUrl: effectiveDestinationUrl,
          imageUrl:
            selectedMediaUrls[0] || selectedListing?.image_url || null,
          mediaUrls: selectedMediaUrls,
          metaAdAccountId: metaState.adAccountId || null,
          metaPageId: metaState.pageId || null,
          metaInstagramId: metaState.instagramId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not launch campaign.");

      if (typeof data.balanceCents === "number") {
        setBalanceCents(data.balanceCents);
      }
      if (data.campaign) setCampaigns((prev) => [data.campaign, ...prev]);
      if (data.transaction)
        setTransactions((prev) => [data.transaction, ...prev]);

      const formInfo = data.metaFormId
        ? ` (Native Instant Form ID: ${data.metaFormId})`
        : data.instantFormNote
        ? ` — Note: ${data.instantFormNote}`
        : "";

      setBanner(
        `Campaign "${data.campaign.name}" launched (${
          data.campaign.status || "IN_REVIEW"
        })${formInfo}! A confirmation email has been sent.`
      );
    } catch (err: any) {
      setErrorMsg(err.message || "Launch failed.");
    } finally {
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
    initialTenant?.twilio_phone_number ||
    initialTenant?.business_phone ||
    "904-746-4643";

  const isLowResHeadshot =
    headshotDims !== null && (headshotDims.w < 220 || headshotDims.h < 220);

  const crispHeadshotClass =
    "object-cover object-top select-none [backface-visibility:hidden] [transform:translateZ(0)]";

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
      } else if (c.billing_mode === "ad_bank") {
        totalSpendDollars += Number(c.total_charged_cents || 0) / 100;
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

  const activePreviewImage =
    selectedMediaUrls[0] || selectedListing?.image_url || "";
  const previewImage2 = selectedMediaUrls[1] || activePreviewImage;
  const previewImage3 = selectedMediaUrls[2] || activePreviewImage;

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
    if (activePreviewImage) sp.set("imageUrl", activePreviewImage);
    if (selectedMediaUrls[1]) sp.set("imageUrl2", selectedMediaUrls[1]);
    if (selectedMediaUrls[2]) sp.set("imageUrl3", selectedMediaUrls[2]);
    if (agentHeadshot) sp.set("headshotUrl", agentHeadshot);
    if (brokerageLogo) sp.set("logoUrl", brokerageLogo);
    return `/api/ads/render-banner?${sp.toString()}`;
  }, [
    activePreviewImage,
    agentHeadshot,
    agentNameRaw,
    agentPhone,
    bannerColor,
    bannerSubtitle,
    bannerTemplate,
    bannerTitle,
    brokerageDisplay,
    brokerageLogo,
    selectedMediaUrls,
    transition,
    userEmail,
  ]);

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
            Pick a listing, choose your transition &amp; layout template, and publish Housing-compliant Facebook &amp; Instagram ads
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
            <strong>View-Only Team Access:</strong> Only the Workspace Owner / Admin can launch, edit, pause, delete, or fund paid ad campaigns.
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
          { label: "Views / Impressions", value: kpis.impressions.toLocaleString() },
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

      {errorMsg && (
        <div className="mb-5 bg-red-500/15 border border-red-500/40 text-red-300 text-xs px-4 py-3 rounded-xl">
          {errorMsg}
        </div>
      )}
      {banner && (
        <div className="mb-5 bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs px-4 py-3 rounded-xl flex items-center gap-2">
          <CheckCircle2 size={16} className="shrink-0" />
          <span>{banner}</span>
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
                <label className="block text-gray-400 mb-1">Lead Funnel Goal</label>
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
                  <Layers size={14} className="text-blue-400" />
                  <span>
                    Media ({selectedMediaUrls.length || 1} selected — up to 5 for Carousel / Collage)
                  </span>
                </div>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  Upload photos from your computer/phone, pick from listing gallery, or paste URLs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMediaError("");
                  setMediaModalOpen(true);
                }}
                className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold cursor-pointer"
              >
                Change Image / Carousel
              </button>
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
                  Creates a native Facebook/IG Instant Form (Name, Phone, Email) on your Page &amp; triggers OperReach AI SMS.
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
                  Sends traffic directly to your Single-Property Site or Seller Valuation page.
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
                <label className="block text-gray-400 mb-1">Target Presence</label>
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
                  min={budgetType === "daily" ? 5 : 15}
                  value={budgetDollars}
                  onChange={(e) =>
                    setBudgetDollars(Math.max(5, Number(e.target.value) || 5))
                  }
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                />
              </div>
              <div>
                <label className="block text-gray-400 mb-1">Duration</label>
                <select
                  value={durationDays}
                  onChange={(e) => setDurationDays(Number(e.target.value))}
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                >
                  <option value={5}>5 Days</option>
                  <option value={7}>7 Days</option>
                  <option value={10}>10 Days</option>
                  <option value={14}>14 Days</option>
                  <option value={30}>30 Days</option>
                </select>
              </div>
              <div>
                <label className="block text-gray-400 mb-1">Start Date</label>
                <div className="relative">
                  <Calendar
                    size={12}
                    className="absolute left-2.5 top-2.5 text-gray-500"
                  />
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg pl-7 pr-2 py-2 text-white outline-none"
                  />
                </div>
              </div>
            </div>

            {metaState.connected && metaState.adAccountId ? (
              <div className="bg-[#111315] border border-blue-500/30 rounded-lg p-3 space-y-1 text-[11px] text-gray-300">
                <div className="flex justify-between">
                  <span>Billing Method:</span>
                  <span className="text-blue-300 font-semibold">
                    Direct to Meta Ad Account ({metaState.adAccountId})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Total Applied Directly to Meta Ad Spend:</span>
                  <span className="text-emerald-400 font-semibold">
                    ${totalChargedDollars.toFixed(2)} USD ({durationDays} days)
                  </span>
                </div>
              </div>
            ) : (
              <div className="bg-[#111315] border border-gray-800 rounded-lg p-3 space-y-1 text-[11px] text-gray-400">
                <div className="flex justify-between">
                  <span>Meta Media Spend:</span>
                  <span className="text-gray-200">
                    ${mediaSpendDollars.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>
                    OperReach Automation &amp; Lead Routing ({marginPct}%):
                  </span>
                  <span className="text-gray-200">
                    ${platformFeeDollars.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-gray-800 pt-1.5 font-semibold text-white">
                  <span>Total Deducted from Prepaid Ad Bank:</span>
                  <span className="text-emerald-400">
                    ${totalChargedDollars.toFixed(2)}
                  </span>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={launching || !isWorkspaceAdmin}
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
                  ? "Rendering HD Banner & Publishing to Meta..."
                  : `Publish ${transition} (${leadTargetType}) Ad — $${totalChargedDollars}`}
              </span>
            </button>
          </div>
        </form>

        {/* RIGHT COLUMN (5 cols): Sticky Live Preview */}
        <div className="lg:col-span-5 lg:sticky lg:top-6 bg-[#24282B] border border-gray-800 rounded-xl p-5 text-white space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs uppercase tracking-wider text-gray-400 font-semibold">
              Live Facebook &amp; Instagram Ad Preview
            </span>
            <a
              href={flattenedPreviewHref}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] text-blue-400 hover:text-blue-300 font-medium"
            >
              <span>Preview 1200×628 PNG</span>
              <ExternalLink size={11} />
            </a>
          </div>

          <div className="bg-white text-slate-900 rounded-xl overflow-hidden border border-gray-300 shadow-xl max-w-md mx-auto">
            {/* Page Header */}
            <div className="p-3 flex items-center gap-2.5">
              {agentHeadshot ? (
                <div className="w-10 h-10 rounded-full overflow-hidden ring-1 ring-slate-200 shrink-0 bg-slate-100">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={agentHeadshot}
                    alt={agentNameRaw}
                    decoding="async"
                    onLoad={(e) => {
                      const img = e.currentTarget;
                      if (img.naturalWidth && img.naturalHeight) {
                        setHeadshotDims({
                          w: img.naturalWidth,
                          h: img.naturalHeight,
                        });
                      }
                    }}
                    className={`w-full h-full ${crispHeadshotClass}`}
                  />
                </div>
              ) : (
                <div className="w-10 h-10 rounded-full bg-blue-600 flex items-center justify-center text-xs font-bold text-white shrink-0">
                  {agentNameRaw.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#1877F2] truncate">
                  {pageHeaderName}
                </div>
                <div className="text-[11px] text-slate-500">
                  Sponsored · 🌍
                  {metaState.instagramUsername
                    ? ` · IG @${metaState.instagramUsername}`
                    : ""}
                </div>
              </div>
            </div>

            {/* Primary Ad Copy */}
            <div className="px-3 pb-3 text-xs text-slate-800 leading-relaxed whitespace-pre-line">
              {primaryText}
            </div>

            {/* Photo Canvas + Switchable Layouts */}
            {bannerTemplate === "photo_collage" ? (
              <div className="bg-white">
                <div className="h-52 grid grid-cols-12 gap-1 bg-white relative">
                  <div className="col-span-8 h-full bg-slate-900 overflow-hidden">
                    {activePreviewImage ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={activePreviewImage}
                        alt="Hero"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-400">
                        <ImageIcon size={24} />
                      </div>
                    )}
                  </div>
                  <div className="col-span-4 h-full grid grid-rows-2 gap-1">
                    <div className="bg-slate-800 overflow-hidden">
                      {previewImage2 && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={previewImage2}
                          alt="Photo 2"
                          className="w-full h-full object-cover"
                        />
                      )}
                    </div>
                    <div className="bg-slate-800 overflow-hidden">
                      {previewImage3 && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={previewImage3}
                          alt="Photo 3"
                          className="w-full h-full object-cover"
                        />
                      )}
                    </div>
                  </div>
                  <span
                    style={{ backgroundColor: bannerColor }}
                    className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded text-white text-[10px] font-extrabold uppercase shadow"
                  >
                    {bannerTitle}
                  </span>
                </div>
                <div
                  style={{ borderTopColor: bannerColor }}
                  className="border-t-2 px-3 py-2 flex items-center justify-between bg-white"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {agentHeadshot && (
                      <div
                        style={{ borderColor: bannerColor }}
                        className="w-9 h-9 rounded-full overflow-hidden border-2 shrink-0"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={agentHeadshot}
                          alt={agentNameRaw}
                          className={`w-full h-full ${crispHeadshotClass}`}
                        />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-[11px] font-extrabold text-slate-900 truncate">
                        {agentNameRaw}
                      </div>
                      <div className="text-[9px] text-slate-500 truncate">
                        {brokerageDisplay} · {agentPhone}
                      </div>
                    </div>
                  </div>
                  {brokerageLogo && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={brokerageLogo}
                      alt={brokerageDisplay}
                      className="h-6 max-w-16 object-contain shrink-0"
                    />
                  )}
                </div>
              </div>
            ) : (
              <div className="h-64 bg-slate-900 relative flex items-center justify-center overflow-hidden">
                {activePreviewImage ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={activePreviewImage}
                    alt="Ad Preview"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="text-center text-slate-400 space-y-1">
                    <ImageIcon size={30} className="mx-auto" />
                    <div className="text-xs">
                      Select a listing or click Change Image
                    </div>
                  </div>
                )}

                {selectedMediaUrls.length > 1 && (
                  <span className="absolute top-2.5 right-2.5 z-20 px-2.5 py-1 rounded-full bg-black/75 text-white text-[10px] font-semibold">
                    Carousel: 1 of {selectedMediaUrls.length}
                  </span>
                )}

                {/* TEMPLATE: Framed Showcase */}
                {bannerTemplate === "framed_showcase" && (
                  <div className="absolute inset-2 border-2 border-white/90 flex flex-col justify-between pointer-events-none">
                    <div className="flex justify-center pt-2">
                      <span
                        style={{ backgroundColor: bannerColor }}
                        className="px-3 py-0.5 rounded-full text-white text-[10px] font-extrabold uppercase border border-white shadow"
                      >
                        {transition}
                      </span>
                    </div>
                    <div className="bg-slate-950/90 px-3 py-2 flex items-center justify-between gap-2 text-white">
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold uppercase truncate">
                          {bannerTitle}
                        </div>
                        <div className="text-[10px] text-slate-300 truncate">
                          {bannerSubtitle} · {agentPhone}
                        </div>
                      </div>
                      {agentHeadshot && (
                        <div
                          style={{ borderColor: bannerColor }}
                          className="w-11 h-11 rounded-full overflow-hidden border-2 shrink-0"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={agentHeadshot}
                            alt={agentNameRaw}
                            className={`w-full h-full ${crispHeadshotClass}`}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* TEMPLATE: Classic Ribbon */}
                {bannerTemplate === "classic_ribbon" && (
                  <div className="absolute inset-x-0 bottom-2 flex items-end justify-between pointer-events-none">
                    <div
                      style={{ backgroundColor: `${bannerColor}EB` }}
                      className="w-full py-2.5 pl-3.5 pr-20 text-white shadow-lg"
                    >
                      <div className="text-[13px] font-extrabold tracking-wide uppercase truncate">
                        {bannerTitle}
                      </div>
                      <div className="text-[10px] font-bold uppercase tracking-wider truncate opacity-95">
                        {bannerSubtitle}
                      </div>
                      <div className="text-[10px] opacity-90 mt-0.5 truncate">
                        {agentPhone} &nbsp; {userEmail}
                      </div>
                    </div>

                    {agentHeadshot && (
                      <div className="w-16 h-16 rounded-full overflow-hidden ring-2 ring-white shadow-xl absolute right-3 bottom-1 bg-slate-200">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={agentHeadshot}
                          alt={agentNameRaw}
                          decoding="async"
                          className={`w-full h-full ${crispHeadshotClass}`}
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* TEMPLATE: Modern Floating Pill */}
                {bannerTemplate === "floating_card" && (
                  <div className="absolute inset-x-3 bottom-3 pointer-events-none">
                    <div className="bg-slate-950/85 backdrop-blur-md border border-white/20 rounded-2xl p-2.5 flex items-center gap-3 text-white shadow-2xl">
                      {agentHeadshot && (
                        <div
                          style={{ borderColor: bannerColor }}
                          className="w-14 h-14 rounded-xl overflow-hidden border-2 shrink-0 bg-slate-800"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={agentHeadshot}
                            alt={agentNameRaw}
                            decoding="async"
                            className={`w-full h-full ${crispHeadshotClass}`}
                          />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <span
                          style={{ backgroundColor: bannerColor }}
                          className="inline-block px-2 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider mb-1"
                        >
                          {transition}
                        </span>
                        <div className="text-xs font-extrabold uppercase truncate">
                          {bannerTitle}
                        </div>
                        <div className="text-[10px] text-slate-300 truncate">
                          {agentNameRaw} • {agentPhone}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* TEMPLATE: Luxury Dark & Gold Editorial */}
                {bannerTemplate === "luxury_editorial" && (
                  <>
                    <div className="absolute top-3 left-3 pointer-events-none">
                      <span className="px-3 py-1 rounded-sm bg-black/85 border border-amber-400/70 text-amber-300 text-[10px] font-bold uppercase tracking-widest shadow-lg">
                        {transition}
                      </span>
                    </div>
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/85 to-transparent pt-8 pb-3 px-3.5 flex items-end justify-between gap-3 text-white pointer-events-none">
                      <div className="min-w-0">
                        <div className="text-xs font-bold tracking-wider uppercase text-amber-300 truncate">
                          {bannerTitle}
                        </div>
                        <div className="text-[10px] text-slate-200 truncate mt-0.5">
                          {bannerSubtitle}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                          {agentNameRaw} · {brokerageDisplay} · {agentPhone}
                        </div>
                      </div>
                      {agentHeadshot && (
                        <div className="w-14 h-14 rounded-full overflow-hidden ring-2 ring-amber-400/80 shrink-0 bg-slate-800">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={agentHeadshot}
                            alt={agentNameRaw}
                            decoding="async"
                            className={`w-full h-full ${crispHeadshotClass}`}
                          />
                        </div>
                      )}
                    </div>
                  </>
                )}

                {/* TEMPLATE: Bold Angled Split */}
                {bannerTemplate === "split_badge" && (
                  <>
                    <div
                      style={{ backgroundColor: bannerColor }}
                      className="absolute top-3 left-0 pl-3.5 pr-5 py-1.5 text-white text-[11px] font-extrabold uppercase tracking-wider rounded-r-full shadow-lg pointer-events-none"
                    >
                      {bannerTitle}
                    </div>
                    <div className="absolute inset-x-0 bottom-0 bg-slate-950/90 border-t-2 border-white/20 px-3.5 py-2 flex items-center justify-between gap-2 text-white pointer-events-none">
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold uppercase text-amber-300 truncate">
                          {bannerSubtitle}
                        </div>
                        <div className="text-[10px] text-slate-300 truncate">
                          {agentNameRaw} • {agentPhone}
                        </div>
                      </div>
                      {agentHeadshot && (
                        <div className="w-11 h-11 rounded-full overflow-hidden ring-2 ring-white shrink-0 bg-slate-800">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={agentHeadshot}
                            alt={agentNameRaw}
                            decoding="async"
                            className={`w-full h-full ${crispHeadshotClass}`}
                          />
                        </div>
                      )}
                    </div>
                  </>
                )}

                {/* TEMPLATE: Minimal Top Pill + Slim Agent Strip */}
                {bannerTemplate === "minimal_bar" && (
                  <>
                    <div className="absolute top-3 left-3 pointer-events-none">
                      <span
                        style={{ backgroundColor: bannerColor }}
                        className="px-2.5 py-1 rounded-md text-white text-[10px] font-extrabold uppercase tracking-wide shadow"
                      >
                        {transition}
                      </span>
                    </div>
                    <div className="absolute inset-x-0 bottom-0 bg-black/75 backdrop-blur-sm px-3 py-1.5 flex items-center justify-between text-white pointer-events-none">
                      <div className="flex items-center gap-2 min-w-0">
                        {agentHeadshot && (
                          <div className="w-8 h-8 rounded-full overflow-hidden ring-1 ring-white shrink-0">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={agentHeadshot}
                              alt={agentNameRaw}
                              decoding="async"
                              className={`w-full h-full ${crispHeadshotClass}`}
                            />
                          </div>
                        )}
                        <div className="truncate text-[10px] font-semibold">
                          {agentNameRaw} · {agentPhone}
                        </div>
                      </div>
                      {brokerageLogo && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={brokerageLogo}
                          alt={brokerageDisplay}
                          className="h-5 max-w-20 object-contain shrink-0"
                        />
                      )}
                    </div>
                  </>
                )}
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

          {isLowResHeadshot && (
            <div className="bg-amber-500/15 border border-amber-500/30 rounded-lg p-2.5 text-[11px] text-amber-200">
              <strong>Why your headshot looks pixelated:</strong> The current
              headshot file is only{" "}
              <strong>
                {headshotDims?.w}×{headshotDims?.h}px
              </strong>
              . Upload a <strong>400×400px+</strong> photo in{" "}
              <a href="/settings" className="underline font-semibold">
                Settings → Upload Headshot
              </a>{" "}
              for razor-sharp HD rendering.
            </div>
          )}

          {!agentHeadshot && (
            <p className="text-[11px] text-amber-300 text-center">
              Tip: Upload a <strong>400×400px+ Agent Headshot</strong> in{" "}
              <a href="/settings" className="underline font-semibold">
                Settings
              </a>{" "}
              to stamp your photo onto any banner template!
            </p>
          )}
        </div>
      </div>

      {/* Visual Campaign Grid with Live Sync, Edit/Extend, Turn Off & Delete */}
      <div className="bg-[#24282B] border border-gray-800 rounded-xl p-5 text-white mb-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold">
              Campaigns ({filteredCampaigns.length})
            </h2>
            <p className="text-xs text-gray-400">
              Housing Special Ad Category • Live Meta Views, Spend, Edit/Extend &amp; Delete Controls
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
            No campaigns launched yet. Select a listing and status transition above to publish your first ad!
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
              const endDate = createdDate
                ? new Date(
                    createdDate.getTime() +
                      Number(c.duration_days || 7) * 86400 * 1000
                  )
                : null;
              const isEnded =
                isCompleted ||
                (endDate !== null && Date.now() > endDate.getTime()) ||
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
                    {/* Thumbnail + Top Controls */}
                    <div className="h-36 bg-[#111315] relative">
                      {c.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={c.image_url}
                          alt={c.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-gray-600">
                          <ImageIcon size={24} />
                        </div>
                      )}

                      {/* Top-Left Interactive ON / OFF Pill */}
                      <button
                        type="button"
                        disabled={!isWorkspaceAdmin || isToggling || isCompleted}
                        onClick={() =>
                          handleToggleCampaignStatus(
                            c,
                            isOn ? "PAUSED" : "ACTIVE"
                          )
                        }
                        title={
                          !isWorkspaceAdmin
                            ? "Admin only"
                            : isOn
                            ? "Click to turn ad OFF (Pause on Meta)"
                            : "Click to turn ad ON (Activate on Meta)"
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

                      {/* Top-Right Quick Actions: Edit, Preview, Refresh, Delete */}
                      <div className="absolute top-2.5 right-2.5 flex items-center gap-1">
                        {isWorkspaceAdmin && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditCampaignError("");
                              setEditingCampaign({
                                id: c.id,
                                name: c.name || "",
                                budgetDollars: Math.max(15, Math.round(budget)),
                                durationDays: Number(c.duration_days || 7),
                                headline: c.headline || "",
                                primaryText: c.primary_text || "",
                                reactivate: isEnded || statusUpper === "PAUSED",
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

                    {/* Metrics Body */}
                    <div className="p-3.5 space-y-2 text-xs">
                      <div className="font-semibold text-blue-400 truncate">
                        {c.name}
                      </div>

                      {/* Row 1: Leads, CPL, End Date / Status Badge */}
                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-gray-300">
                        <span className="inline-flex items-center gap-1 font-semibold">
                          <Users size={12} className="text-blue-400" />
                          <span>{leads}</span>
                        </span>

                        <span>${cpl} CPL</span>

                        <span className="inline-flex items-center gap-1 text-gray-400">
                          <Calendar size={11} />
                          <span>
                            {endDate
                              ? endDate.toLocaleDateString("en-US", {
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

                      {/* Row 2: Reach, Views/Impressions & Clicks */}
                      <div className="flex items-center justify-between text-[11px] text-gray-400 pt-0.5">
                        <span
                          className="inline-flex items-center gap-1"
                          title="Unique Reach"
                        >
                          <Eye size={12} className="text-gray-400" />
                          <span>{reach.toLocaleString()} reach</span>
                        </span>
                        <span
                          className="inline-flex items-center gap-1"
                          title="Total Ad Views / Impressions"
                        >
                          <Eye size={12} className="text-emerald-400" />
                          <span>{views.toLocaleString()} views</span>
                        </span>
                        <span
                          className="inline-flex items-center gap-1"
                          title="Clicks"
                        >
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

                  {/* Spend Bar + Direct Action Buttons */}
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
                                  15,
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

      {/* Optional Managed Ad Bank Wallet Card */}
      <div className="bg-[#24282B] border border-gray-800 rounded-xl p-5 text-white flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
            <Wallet size={22} />
          </div>
          <div>
            <div className="text-xs text-gray-400 uppercase tracking-wider font-semibold">
              Prepaid Ad Bank (Optional Fallback When No Personal Ad Account Is Linked)
            </div>
            <div className="flex items-center gap-3 mt-0.5">
              <span className="text-2xl font-bold text-white">
                ${(balanceCents / 100).toFixed(2)}
              </span>
              {isLowBalance && !metaState.connected && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                  <AlertTriangle size={12} /> Low Balance
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[50, 100, 250].map((amt) => (
            <button
              key={amt}
              type="button"
              disabled={!isWorkspaceAdmin || toppingUp !== null}
              onClick={() => handleTopUp(amt, false)}
              className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition"
            >
              {toppingUp === amt ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Plus size={13} />
              )}
              <span>Add ${amt}</span>
            </button>
          ))}
          <button
            type="button"
            disabled={!isWorkspaceAdmin || toppingUp !== null}
            onClick={() => handleTopUp(100, true)}
            className="px-3 py-2 rounded-lg bg-[#111315] hover:bg-gray-800 border border-gray-700 text-gray-300 text-xs font-medium cursor-pointer disabled:opacity-50"
          >
            + $100 Test Credit
          </button>
        </div>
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
                  Add budget, extend dates, or update campaign details directly on Meta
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
                    min={15}
                    value={editingCampaign.budgetDollars}
                    onChange={(e) =>
                      setEditingCampaign({
                        ...editingCampaign,
                        budgetDollars: Math.max(15, Number(e.target.value) || 15),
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
                        durationDays: Math.max(1, Number(e.target.value) || 7),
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

      {/* Media Picker & Device Photo Upload Modal */}
      {mediaModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-[#1A1D1F] border border-gray-800 rounded-2xl max-w-3xl w-full p-6 text-white space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-gray-800 pb-3">
              <div>
                <h3 className="text-base font-semibold">
                  {selectedListing?.address ||
                    "Select Ad Media (Up to 5 Photos for Carousel / Collage)"}
                </h3>
                <p className="text-xs text-gray-400">
                  Upload from your device, paste a photo URL, or click listing photos below ({selectedMediaUrls.length}/5 selected)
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

            {/* Direct Device Upload Button */}
            <div className="bg-[#111315] border border-dashed border-gray-700 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-white">
                  Upload Photos from Computer or Phone
                </div>
                <div className="text-[11px] text-gray-400">
                  Select up to {Math.max(1, 5 - selectedMediaUrls.length)} high-res JPG/PNG photos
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
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                {uploadingPhoto ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Upload size={14} />
                )}
                <span>
                  {uploadingPhoto ? "Uploading..." : "Upload Photos"}
                </span>
              </button>
            </div>

            {/* Optional Paste URL */}
            <div className="flex gap-2 text-xs">
              <input
                type="url"
                value={customImageInput}
                onChange={(e) => setCustomImageInput(e.target.value)}
                placeholder="Or paste any image URL (https://...)..."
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
                    setMediaError("Please enter a valid https:// image URL.");
                    return;
                  }
                  setMediaError("");
                  toggleMediaSelection(clean);
                  setCustomImageInput("");
                }}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold cursor-pointer"
              >
                + Add Photo
              </button>
            </div>

            {mediaError && (
              <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
                {mediaError}
              </p>
            )}

            {availableListingImages.length === 0 ? (
              <p className="text-xs text-gray-400 py-8 text-center">
                No photos on this listing yet — click <strong>Upload Photos</strong> above to add up to 5 images.
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {availableListingImages.map((url) => {
                  const idx = selectedMediaUrls.indexOf(url);
                  const isPicked = idx !== -1;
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
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={url}
                        alt="Listing media"
                        className="w-full h-full object-cover"
                      />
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

            <div className="flex justify-end pt-2 border-t border-gray-800">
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
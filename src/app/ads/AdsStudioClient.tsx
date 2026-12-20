"use client";

import { useState, useMemo, useEffect } from "react";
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
} from "lucide-react";
import AppShell from "../../components/AppShell";
import MetaAdAccountCard, {
  type MetaSelectionState,
} from "@/components/MetaAdAccountCard";

interface AdsStudioClientProps {
  userEmail: string;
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

function extractCityName(address?: string): string {
  if (!address) return "Jacksonville";
  const parts = address.split(",").map((s) => s.trim());
  if (parts.length >= 2 && parts[1]) {
    return parts[1].replace(/\s+[A-Z]{2}(\s+\d{5})?$/i, "").trim() || parts[0];
  }
  return parts[0] || "Jacksonville";
}

function buildTransitionCopy(params: {
  transition: ListingTransition;
  leadTarget: "Buyer" | "Seller";
  listing: any | null;
  fallbackLocation: string;
}) {
  const { transition, leadTarget, listing, fallbackLocation } = params;
  const street = listing?.address?.split(",")[0] || fallbackLocation.split(",")[0];
  const city = listing?.city || extractCityName(listing?.address || fallbackLocation);
  const beds = listing?.beds || 3;
  const baths = listing?.baths || 2;
  const priceStr = listing?.price
    ? `$${Number(listing.price).toLocaleString()}`
    : "Great Price";

  if (leadTarget === "Seller") {
    switch (transition) {
      case "Under Contract":
        return {
          bannerTitle: `UNDER CONTRACT IN ${city.toUpperCase()}!`,
          bannerSubtitle: "CLICK TO GET YOUR FREE HOME PRICE ESTIMATE NOW!",
          headline: "Tap to View Now 👉",
          description: "Get Your FREE Home Price Estimate Now!",
          primaryText: `Another home in ${city}, FL is now Under Contract and is expected to close soon. 👍🏼💰\n\nWhen this home is sold, it will affect YOUR home's value. 🏡😄📈\n\nClick below to get your new updated home value estimate for FREE.`,
        };
      case "Just Sold":
        return {
          bannerTitle: `JUST SOLD IN ${city.toUpperCase()}!`,
          bannerSubtitle: "SEE WHAT THIS SALE MEANS FOR YOUR HOME'S VALUE!",
          headline: "Tap to Check Your Home Value 👉",
          description: "Get Your FREE Updated Home Price Estimate!",
          primaryText: `We just closed ${street} in ${city}! 🎉🏡\n\nRecent neighborhood sales directly impact what buyers will pay for YOUR home right now. 📈💰\n\nTap below to get your instant, updated home valuation for FREE.`,
        };
      case "Price Reduced":
        return {
          bannerTitle: `MARKET SHIFT IN ${city.toUpperCase()}!`,
          bannerSubtitle: "FIND OUT WHAT YOUR HOME COULD SELL FOR TODAY!",
          headline: "Get Your Free Valuation 👉",
          description: "Instant 2026 Neighborhood Home Value Report",
          primaryText: `The ${city} market is moving fast! 📊🏡\n\nCurious how today's buyer demand affects your home's equity? Tap below for your FREE instant home price estimate.`,
        };
      default:
        return {
          bannerTitle: `${transition.toUpperCase()} IN ${city.toUpperCase()}!`,
          bannerSubtitle: "CLICK TO GET YOUR FREE HOME PRICE ESTIMATE NOW!",
          headline: "Tap to View Now 👉",
          description: "Get Your FREE Home Price Estimate Now!",
          primaryText: `Buyer demand is active around ${street} in ${city}! 🏡🔥\n\nThinking about selling in the next 3–12 months? Click below to see what your home could sell for in today's market.`,
        };
    }
  }

  // Buyer Leads Copy across Transitions
  switch (transition) {
    case "Price Reduced":
      return {
        bannerTitle: `PRICE REDUCED IN ${city.toUpperCase()}!`,
        bannerSubtitle: "TAP TO SEE THE NEW PRICE, PHOTOS & PAYMENT INFO!",
        headline: `New Price on ${street} 👉`,
        description: `${beds} Bed • ${baths} Bath — Tap for Photos & New Price!`,
        primaryText: `🔥 PRICE IMPROVED in ${city}! Don't miss this ${beds} bed / ${baths} bath home at ${street}.\n\n📸 Tap below to unlock all interior photos, the new price (${priceStr}), and private tour times!`,
      };
    case "Open House":
      return {
        bannerTitle: `OPEN HOUSE IN ${city.toUpperCase()}!`,
        bannerSubtitle: "TAP FOR TIMES, DIRECTIONS & FULL PHOTO GALLERY!",
        headline: "Get Open House Details & Photos 👉",
        description: "Tap to RSVP or Book a Private Showing",
        primaryText: `🚪 OPEN HOUSE ALERT in ${city}! Come tour ${street} (${beds} bd • ${baths} ba).\n\nTap below for exact Open House hours, full interior photos, and pricing details! 🏡✨`,
      };
    case "Coming Soon":
      return {
        bannerTitle: `COMING SOON TO ${city.toUpperCase()}!`,
        bannerSubtitle: "GET VIP EARLY ACCESS BEFORE IT HITS THE MARKET!",
        headline: "Unlock Early Access & Photos 👉",
        description: "VIP Buyer Preview — Tap to View Now!",
        primaryText: `👀 Sneak Peek in ${city}! This ${beds} bed / ${baths} bath home near ${street} is Coming Soon.\n\nTap below to get early photos, price details, and priority showing access!`,
      };
    case "Under Contract":
      return {
        bannerTitle: `UNDER CONTRACT IN ${city.toUpperCase()}!`,
        bannerSubtitle: "TAP TO SEE SIMILAR HOMES AVAILABLE RIGHT NOW!",
        headline: `See Available ${city} Homes 👉`,
        description: "Get Our Updated List of Off-Market & Active Homes!",
        primaryText: `${street} just went Under Contract — congrats to our clients! 🎉🏡\n\nStill looking for a home in ${city}? Tap below to see similar homes available right now before they're gone!`,
      };
    case "Just Sold":
      return {
        bannerTitle: `JUST SOLD IN ${city.toUpperCase()}!`,
        bannerSubtitle: "LOOKING TO BUY NEARBY? SEE AVAILABLE HOMES NOW!",
        headline: `Browse Active ${city} Listings 👉`,
        description: "Tap for Photos, Prices & Private Tours!",
        primaryText: `Just Sold at ${street} in ${city}! 🏆🔑\n\nWant access to the best active & coming-soon homes in the area? Tap below to view photos and current pricing!`,
      };
    default:
      return {
        bannerTitle: `JUST LISTED IN ${city.toUpperCase()}!`,
        bannerSubtitle: "TAP TO SEE ALL PHOTOS, PRICE & TOUR TIMES!",
        headline: "Tap to View Photos & Price 👉",
        description: `${beds} Bed • ${baths} Bath in ${city} — See Inside!`,
        primaryText: `🏡 JUST LISTED in ${city}! Check out this ${beds} bed / ${baths} bath home at ${street}.\n\n📸 Tap below for all interior photos, price details, and private showing availability!`,
      };
  }
}

export default function AdsStudioClient({
  userEmail,
  initialTenant,
  initialListings,
  initialCampaigns,
  initialTransactions,
}: AdsStudioClientProps) {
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
  const [banner, setBanner] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  // Connected Meta State (synced from MetaAdAccountCard)
  const [metaState, setMetaState] = useState<MetaSelectionState>({
    connected: Boolean(initialTenant?.meta_access_token),
    userName: initialTenant?.meta_user_name || "",
    adAccountId: initialTenant?.meta_ad_account_id || "",
    pageId: initialTenant?.meta_page_id || "",
    pageName: initialTenant?.meta_page_name || "",
    instagramId: initialTenant?.meta_instagram_id || "",
    instagramUsername: initialTenant?.meta_instagram_username || "",
  });

  // Listings to Leads Ad Builder State
  const firstListing = initialListings?.[0] || null;
  const [selectedListingId, setSelectedListingId] = useState<string>(
    firstListing?.id || ""
  );
  const [transition, setTransition] = useState<ListingTransition>("Just Listed");
  const [leadTargetType, setLeadTargetType] = useState<"Buyer" | "Seller">(
    "Buyer"
  );
  const [showBannerOverlay, setShowBannerOverlay] = useState<boolean>(true);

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

  // Media Picker / Carousel State (up to 5 photos like L2L)
  const [mediaModalOpen, setMediaModalOpen] = useState(false);
  const [selectedMediaUrls, setSelectedMediaUrls] = useState<string[]>(
    firstListing?.image_url ? [firstListing.image_url] : []
  );
  const [customImageInput, setCustomImageInput] = useState("");

  // Audience Locations (up to 3 cities/counties, min 15mi radius)
  const [targetMode, setTargetMode] = useState<string>(
    "People living in or recently in this location"
  );
  const [locations, setLocations] = useState<string[]>([
    firstListing?.address || "Jacksonville, Florida, United States",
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

  // Collect all candidate images for the selected listing
  const availableListingImages = useMemo(() => {
    const urls = new Set<string>();
    if (selectedListing?.image_url) urls.add(selectedListing.image_url);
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
      setLocations([found.address || "Jacksonville, Florida, United States"]);
      if (found.image_url) {
        setSelectedMediaUrls([found.image_url]);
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
      : `${origin}/p/${selectedListing.id}`;

  const effectiveDestinationUrl =
    customDestinationUrl.trim() || defaultDestinationUrl;

  const handleAddLocation = () => {
    const clean = newLocationInput.trim();
    if (!clean || locations.length >= 3) return;
    if (/^\d{5}(-\d{4})?$/.test(clean)) {
      setErrorMsg(
        "Fair Housing Rule: Add a city or county — Meta does not allow targeting by Zip Code in the Housing category."
      );
      return;
    }
    setErrorMsg("");
    setLocations((prev) => [...prev, clean]);
    setNewLocationInput("");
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
      setBanner(
        `Campaign "${data.campaign.name}" launched (${
          data.campaign.status || "ACTIVE"
        })!`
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
  const agentPhone: string =
    initialTenant?.twilio_phone_number ||
    initialTenant?.business_phone ||
    "904-746-4643";
  const brandHex: string = initialTenant?.brand_color || "#dc2626";

  // Top KPI Strip (Mirrors L2L Dashboard Header)
  const kpis = useMemo(() => {
    let buyerLeads = 0;
    let sellerLeads = 0;
    let totalSpendCents = 0;
    let totalClicks = 0;
    let totalImpressions = 0;
    let activeCount = 0;

    campaigns.forEach((c) => {
      const lCount = Number(c.leads_count || 0);
      if (c.lead_target_type === "Seller") sellerLeads += lCount;
      else buyerLeads += lCount;
      totalSpendCents += Number(c.total_charged_cents || 0);
      totalClicks += Number(c.clicks_count || 0);
      totalImpressions += Number(c.impressions_count || 0);
      if (c.status === "ACTIVE" || c.status === "IN_REVIEW") activeCount += 1;
    });

    return {
      buyerLeads,
      sellerLeads,
      spendDollars: (totalSpendCents / 100).toFixed(2),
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
  const ctaDisplayLabel =
    CTA_OPTIONS.find((c) => c.value === ctaType)?.label || "Learn More";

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
            Pick a listing, choose your status transition (Just Listed, Under Contract, Just Sold, Price Reduced, Open House), and publish Housing-compliant Facebook &amp; Instagram ads
          </p>
        </div>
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

      {/* L2L-Style Top KPI Metrics Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 mb-6">
        {[
          { label: "Buyer Leads", value: kpis.buyerLeads },
          { label: "Seller Leads", value: kpis.sellerLeads },
          { label: "Total Spend", value: `$${kpis.spendDollars}` },
          { label: "Clicks", value: kpis.clicks.toLocaleString() },
          { label: "Impressions", value: kpis.impressions.toLocaleString() },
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

      {/* Shared Facebook Ad Account Picker (Stays on /ads!) */}
      <div className="mb-6">
        <MetaAdAccountCard
          returnTo="/ads"
          initialTenant={initialTenant}
          onSelectionChange={setMetaState}
        />
      </div>

      {/* Split-Screen Listings-to-Leads Ad Builder */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-8 items-start">
        {/* LEFT COLUMN (7 cols): Campaign, Ad Copy, Media, Instant Form, Audience, Budget */}
        <form
          onSubmit={handleLaunchCampaign}
          className="lg:col-span-7 bg-[#24282B] border border-gray-800 rounded-xl p-5 text-white space-y-5 text-xs"
        >
          {/* Section 1: Campaign & Listing Status Transition */}
          <div className="space-y-3 border-b border-gray-800 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Megaphone size={16} className="text-blue-400" />
                <h2 className="text-base font-semibold">Campaign &amp; Transition</h2>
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

            {/* L2L Status Transitions */}
            <div>
              <label className="block text-gray-400 mb-1.5">
                Listing Status / Ad Transition (Auto-generates tailored copy &amp; photo banner)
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

          {/* Section 2: Ad Copy & Media */}
          <div className="space-y-3 border-b border-gray-800 pb-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Ad Copy &amp; Media</h3>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-gray-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showBannerOverlay}
                  onChange={(e) => setShowBannerOverlay(e.target.checked)}
                  className="accent-emerald-500"
                />
                <span>Show Branded Banner + Agent Headshot Overlay</span>
              </label>
            </div>

            <div>
              <label className="block text-gray-400 mb-1">Primary Text</label>
              <textarea
                rows={4}
                value={primaryText}
                onChange={(e) => setPrimaryText(e.target.value)}
                className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-emerald-500 leading-relaxed"
              />
            </div>

            {showBannerOverlay && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#111315] border border-gray-800 rounded-lg p-3">
                <div>
                  <label className="block text-gray-400 mb-1">
                    Photo Banner Title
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
                    Photo Banner Subtitle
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

            {/* Change Media / Carousel Selector */}
            <div className="bg-[#111315] border border-gray-800 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-gray-200 flex items-center gap-1.5">
                  <Layers size={14} className="text-blue-400" />
                  <span>
                    Media ({selectedMediaUrls.length || 1} selected — up to 5 for Carousel Ad)
                  </span>
                </div>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  Pick from your listing gallery or paste custom photo/video thumbnails.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMediaModalOpen(true)}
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
                  Destination Link (Property Capture or Home Valuation Page)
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

          {/* Section 3: Instant Form vs Landing Page */}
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
                  Meta Instant Lead Form (Recommended)
                </div>
                <div className="text-[11px] text-gray-400 mt-0.5">
                  Auto-fills Name, Phone &amp; Email inside FB/IG and webhooks directly into OperReach AI SMS.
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

          {/* Section 4: Audience & Locations (Up to 3 Cities/Counties, Min 15mi) */}
          <div className="space-y-3 border-b border-gray-800 pb-4">
            <h3 className="text-sm font-semibold">Audience &amp; Fair Housing Geo-Targeting</h3>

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
                <label className="block text-gray-400 mb-1">
                  Radius (Miles)
                </label>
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
                Target Cities / Counties (Up to 3 — DO NOT enter Zip Codes or Neighborhoods)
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

              {locations.length < 3 && (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newLocationInput}
                    onChange={(e) => setNewLocationInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddLocation();
                      }
                    }}
                    placeholder="Add city or county (e.g. Saint Augustine, FL)..."
                    className="flex-1 bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddLocation}
                    className="px-3.5 py-2 rounded-lg bg-[#111315] hover:bg-gray-800 border border-gray-700 text-gray-200 font-semibold cursor-pointer"
                  >
                    + Add Location
                  </button>
                </div>
              )}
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
                  <span>Estimated Total Campaign Spend:</span>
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
              disabled={launching}
              className="w-full py-3 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition"
            >
              {launching ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <Sparkles size={16} />
              )}
              <span>
                {launching
                  ? "Publishing to Meta..."
                  : `Publish ${transition} (${leadTargetType}) Ad — $${totalChargedDollars}`}
              </span>
            </button>
          </div>
        </form>

        {/* RIGHT COLUMN (5 cols): Sticky Live L2L-Style Facebook Feed Preview (with Banner + Agent Headshot!) */}
        <div className="lg:col-span-5 lg:sticky lg:top-6 bg-[#24282B] border border-gray-800 rounded-xl p-5 text-white space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs uppercase tracking-wider text-gray-400 font-semibold">
              Live Facebook &amp; Instagram Ad Preview
            </span>
            <span className="text-[11px] text-emerald-400 font-medium">
              {transition} • {leadTargetType}
            </span>
          </div>

          {/* Authentic Light-Mode Facebook Feed Card (Matches L2L Screenshot) */}
          <div className="bg-white text-slate-900 rounded-xl overflow-hidden border border-gray-300 shadow-xl max-w-md mx-auto">
            {/* Page Header */}
            <div className="p-3 flex items-center gap-2.5">
              {agentHeadshot ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={agentHeadshot}
                  alt={agentNameRaw}
                  className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
                />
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

            {/* Listing Photo + L2L Branded Red/Brand Banner & Circular Agent Headshot Overlay */}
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
                <span className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full bg-black/75 text-white text-[10px] font-semibold">
                  Carousel: 1 of {selectedMediaUrls.length} Photos
                </span>
              )}

              {/* L2L-Style Bottom Banner Overlay + Agent Headshot Circle */}
              {showBannerOverlay && (
                <div className="absolute inset-x-0 bottom-2 flex items-end justify-between px-0 pointer-events-none">
                  <div
                    style={{ backgroundColor: `${brandHex}E6` }}
                    className="w-full py-2.5 pl-3.5 pr-20 text-white shadow-lg"
                  >
                    <div className="text-sm font-extrabold tracking-wide uppercase truncate">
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
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={agentHeadshot}
                      alt={agentNameRaw}
                      className="w-16 h-16 rounded-full object-cover border-2 border-white shadow-xl absolute right-3 bottom-0.5 bg-slate-200"
                    />
                  )}
                </div>
              )}
            </div>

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

            {/* Like / Comment / Share Bar */}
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
              Tip: Upload your <strong>Agent Headshot</strong> in{" "}
              <a href="/settings" className="underline font-semibold">
                Settings
              </a>{" "}
              to stamp your circular photo onto every ad banner automatically!
            </p>
          )}
        </div>
      </div>

      {/* L2L-Style Visual Campaign Grid */}
      <div className="bg-[#24282B] border border-gray-800 rounded-xl p-5 text-white mb-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="text-base font-semibold">
            Campaigns ({filteredCampaigns.length})
          </h2>
          <span className="text-xs text-gray-400">
            Housing Special Ad Category • Instant AI Follow-Up Enabled
          </span>
        </div>

        {filteredCampaigns.length === 0 ? (
          <p className="text-xs text-gray-500 py-8 text-center">
            No campaigns launched yet. Select a listing and status transition above to publish your first ad!
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {filteredCampaigns.map((c) => {
              const budget = Number(c.total_charged_cents || 0) / 100;
              const leads = Number(c.leads_count || 0);
              const cpl = leads > 0 ? (budget / leads).toFixed(2) : "0.00";
              const isOn =
                c.status === "ACTIVE" ||
                c.status === "IN_REVIEW" ||
                c.status === "QUEUED_AD_BANK";

              return (
                <div
                  key={c.id}
                  className="bg-[#181B1D] border border-gray-800 rounded-xl overflow-hidden flex flex-col justify-between"
                >
                  <div>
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
                      <span
                        className={`absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          isOn
                            ? "bg-emerald-500 text-white"
                            : "bg-gray-700 text-gray-200"
                        }`}
                      >
                        {isOn ? "ON" : "OFF"} • {c.status}
                      </span>
                    </div>

                    <div className="p-3.5 space-y-2 text-xs">
                      <div className="font-semibold text-white truncate">
                        {c.name}
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-gray-400">
                        <span>
                          👥 {leads} {c.lead_target_type || "Leads"}
                        </span>
                        <span>${cpl} CPL</span>
                      </div>
                      <div className="text-[11px] text-gray-500 truncate">
                        {c.location_label} ({c.radius_miles}mi)
                      </div>
                    </div>
                  </div>

                  <div className="px-3.5 pb-3.5">
                    <div className="flex justify-between text-[10px] text-gray-400 mb-1">
                      <span>Budget: ${budget.toFixed(2)}</span>
                      <span>{c.duration_days || 7}d</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-gray-800 overflow-hidden">
                      <div className="h-full bg-emerald-500 w-full" />
                    </div>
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
              disabled={toppingUp !== null}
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
            disabled={toppingUp !== null}
            onClick={() => handleTopUp(100, true)}
            className="px-3 py-2 rounded-lg bg-[#111315] hover:bg-gray-800 border border-gray-700 text-gray-300 text-xs font-medium cursor-pointer"
          >
            + $100 Test Credit
          </button>
        </div>
      </div>

      {/* L2L-Style Media Picker Modal (Select up to 5 images for Carousel) */}
      {mediaModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-[#1A1D1F] border border-gray-800 rounded-2xl max-w-3xl w-full p-6 text-white space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-gray-800 pb-3">
              <div>
                <h3 className="text-base font-semibold">
                  {selectedListing?.address || "Select Ad Media (Up to 5 Photos for Carousel)"}
                </h3>
                <p className="text-xs text-gray-400">
                  Click photos to toggle selection ({selectedMediaUrls.length}/5 selected)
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

            <div className="flex gap-2 text-xs">
              <input
                type="url"
                value={customImageInput}
                onChange={(e) => setCustomImageInput(e.target.value)}
                placeholder="Paste any custom photo URL (https://...)..."
                className="flex-1 bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const clean = customImageInput.trim();
                  if (!clean) return;
                  toggleMediaSelection(clean);
                  setCustomImageInput("");
                }}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
              >
                + Add Photo
              </button>
            </div>

            {availableListingImages.length === 0 ? (
              <p className="text-xs text-gray-400 py-8 text-center">
                No photos on this listing yet — paste an image URL above to add media.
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
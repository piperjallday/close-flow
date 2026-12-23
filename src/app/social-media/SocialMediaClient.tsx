"use client";

import { useState, useMemo, useRef } from "react";
import Link from "next/link";
import {
  Share2,
  Sparkles,
  Upload,
  Film,
  Image as ImageIcon,
  CheckCircle2,
  Loader2,
  Settings,
  Send,
  Zap,
  ExternalLink,
  Power,
  X,
  Calendar,
  BookOpen,
  Check,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import { createClient } from "@/lib/supabase/client";

type SocialPostTheme =
  | "Just Listed"
  | "Just Sold"
  | "Under Contract"
  | "Price Reduced"
  | "Open House"
  | "Home Valuation"
  | "Custom Update";

const POST_THEMES: SocialPostTheme[] = [
  "Just Listed",
  "Just Sold",
  "Under Contract",
  "Price Reduced",
  "Open House",
  "Home Valuation",
  "Custom Update",
];

const AUTOPOST_FREQUENCY_OPTIONS = [
  { value: "1", label: "1x (Single Post)" },
  { value: "2", label: "2x (2 Scheduled Posts)" },
  { value: "3", label: "3x (3 Scheduled Posts)" },
  { value: "5", label: "5x (5 Scheduled Posts)" },
  { value: "7", label: "7x (Daily for 1 Week)" },
  { value: "12", label: "12x (Weekly for 3 Months)" },
] as const;

const HOLIDAY_LIBRARY = [
  {
    id: "new_years",
    dateLabel: "Jan 1",
    name: "Happy New Year",
    caption:
      "Happy New Year! Wishing you, your family, and your home a joyful, healthy, and prosperous year ahead. If buying, selling, or checking your home's equity is on your goals list this year, I'm always here to help!",
  },
  {
    id: "memorial_day",
    dateLabel: "May",
    name: "Memorial Day",
    caption:
      "Remembering and honoring the brave men and women who gave everything in service to our country. Wishing our neighbors and community a peaceful Memorial Day.",
  },
  {
    id: "independence_day",
    dateLabel: "Jul 4",
    name: "Happy 4th of July",
    caption:
      "Happy Independence Day! Wishing everyone a safe, fun 4th of July celebrating with family, friends, and neighbors.",
  },
  {
    id: "labor_day",
    dateLabel: "Sep",
    name: "Happy Labor Day",
    caption:
      "Happy Labor Day! Wishing our community a relaxing long weekend. Thinking about making a move this fall? Reach out anytime for an updated local market breakdown.",
  },
  {
    id: "thanksgiving",
    dateLabel: "Nov",
    name: "Happy Thanksgiving",
    caption:
      "Happy Thanksgiving! Grateful for every homeowner, buyer, family, and neighbor who trusted us this year. Wishing your home warmth, gratitude, and great food today!",
  },
  {
    id: "christmas",
    dateLabel: "Dec 25",
    name: "Merry Christmas & Happy Holidays",
    caption:
      "Merry Christmas & Happy Holidays! Wishing you and your loved ones peace, joy, and wonderful memories at home this holiday season.",
  },
] as const;

const TIPS_LIBRARY = [
  {
    id: "tip_value_upgrades",
    audience: "Sellers",
    title: "3 Low-Cost Upgrades That Add Real Appraisal Value",
    caption:
      "Thinking about selling in the next 6–12 months? Skip the $50k kitchen gut job first—these 3 high-ROI updates routinely deliver the strongest return:\n1. Fresh exterior curb appeal & front door refresh\n2. Warm modern lighting + neutral interior paint\n3. Servicing HVAC & documenting roof/water heater age\n\nWant to see what your home could sell for in today's market? Tap the link below for your free home value estimate!",
  },
  {
    id: "tip_4point_insurance",
    audience: "Buyers & Sellers",
    title: "The 4-Point Inspection Checklist Every Homeowner Should Know",
    caption:
      "Before you buy or list a home, insurers look closely at 4 major systems: Roof, HVAC, Electrical Panel, and Plumbing. Knowing the age and condition of all 4 upfront prevents closing surprises and can save hundreds per year on insurance.\n\nMessage me anytime if you'd like our free Home Prep & Inspection Checklist!",
  },
  {
    id: "tip_rates_vs_price",
    audience: "Buyers",
    title: "Waiting for Rates vs. Negotiating Seller Credits Now",
    caption:
      "Many buyers wait on the sidelines for lower mortgage rates—forgetting that when rates drop, bidding wars return and prices climb. Right now, savvy buyers are negotiating seller-paid rate buydowns and closing cost credits.\n\nCurious what your monthly payment could look like with a seller credit? Send a quick message and I'll break it down for you!",
  },
  {
    id: "tip_equity_check",
    audience: "Homeowners",
    title: "Annual Home Equity Check-Up: Do You Know Your True Net?",
    caption:
      "Online automated estimates can miss recent upgrades, lot size, and street-level comps by tens of thousands of dollars. Every homeowner should review their true neighborhood equity once a year—even if you aren't planning to move soon.\n\nTap below for an updated neighborhood home value & net-proceeds breakdown!",
  },
  {
    id: "tip_first_time_buyer",
    audience: "Buyers",
    title: "5 Steps from Pre-Approval to Keys in Hand",
    caption:
      "Buying your first home doesn't have to feel overwhelming:\n1. Get a same-day pre-approval (and explore down-payment assistance)\n2. Tour active + off-market homes in your target zip codes\n3. Write a strong offer backed by real sold comps\n4. Complete inspections & insurance review\n5. Final walkthrough & closing day!\n\nDM or call anytime to get our free Complete Home Buyer's Guide.",
  },
] as const;

function isVideoUrl(url?: string | null): boolean {
  if (!url) return false;
  return /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(String(url).trim());
}

function buildSocialCaption(params: {
  theme: SocialPostTheme;
  listing: any | null;
  agentName: string;
  brokerage: string;
  phone: string;
  tenantId: string;
  origin: string;
}): string {
  const { theme, listing, agentName, brokerage, phone, tenantId, origin } =
    params;
  const address = listing?.address || "our latest neighborhood feature";
  const priceStr = listing?.price
    ? `$${Number(listing.price).toLocaleString()}`
    : "";
  const specs = [
    listing?.beds ? `${listing.beds} Bed` : "",
    listing?.baths ? `${listing.baths} Bath` : "",
    listing?.sqft ? `${Number(listing.sqft).toLocaleString()} SqFt` : "",
  ]
    .filter(Boolean)
    .join(" • ");

  const propertyLink = listing
    ? `${origin}/p/${listing.slug || listing.id}`
    : `${origin}/valuation/${tenantId}`;
  const valuationLink = `${origin}/valuation/${tenantId}`;

  switch (theme) {
    case "Just Sold":
      return `JUST SOLD! ${address}${
        priceStr ? ` (${priceStr})` : ""
      }\n\nThinking about selling in the next 3–12 months? Buyers are actively looking in this neighborhood right now!\n\nCheck what your home could sell for in today's market: ${valuationLink}\n\n${agentName} • ${brokerage}${
        phone ? ` • ${phone}` : ""
      }\n#JustSold #RealEstate #HomeValue #Realtor`;
    case "Under Contract":
      return `UNDER CONTRACT! ${address}\n\nWhen nearby homes go under contract, it directly impacts neighborhood home values. Curious where your home stands today?\n\nGet your instant preliminary home value report: ${valuationLink}\n\n${agentName} • ${brokerage}${
        phone ? ` • ${phone}` : ""
      }\n#UnderContract #PendingSale #RealEstateMarket`;
    case "Price Reduced":
      return `NEW PRICE ALERT! ${address}${
        priceStr ? ` — Now ${priceStr}` : ""
      }${specs ? `\n${specs}` : ""}\n\nSee all interior photos and request a private showing here: ${propertyLink}\n\n${agentName} • ${brokerage}${
        phone ? ` • ${phone}` : ""
      }\n#PriceImproved #HomesForSale #HouseHunting`;
    case "Open House":
      return `OPEN HOUSE THIS WEEKEND! ${address}${
        specs ? `\n${specs}` : ""
      }\n\nTap below for hours, directions, and full photo gallery — or message us to book a private tour: ${propertyLink}\n\n${agentName} • ${brokerage}${
        phone ? ` • ${phone}` : ""
      }\n#OpenHouse #HomeTour #DreamHome`;
    case "Home Valuation":
      return `What is your home worth in today's market?\n\nRecent sales are shifting neighborhood values fast. Tap below for an instant home value range and net-proceeds breakdown — free and no obligation:\n${valuationLink}\n\n${agentName} • ${brokerage}${
        phone ? ` • ${phone}` : ""
      }\n#HomeEquity #HomeValuation #SellingYourHome`;
    case "Custom Update":
      return `Market update from ${agentName} at ${brokerage}!\n\nWhether you're planning to buy, sell, or just keeping an eye on local home values, reach out anytime${
        phone ? ` at ${phone}` : ""
      } or check your home's updated estimate here: ${valuationLink}`;
    default:
      return `JUST LISTED! ${address}${priceStr ? ` — ${priceStr}` : ""}${
        specs ? `\n${specs}` : ""
      }\n\nExplore the full photo gallery and schedule your private tour here: ${propertyLink}\n\n${agentName} • ${brokerage}${
        phone ? ` • ${phone}` : ""
      }\n#JustListed #NewListing #HomesForSale`;
  }
}

export default function SocialMediaClient({
  userEmail,
  tenantId,
  initialTenant,
  initialListings,
}: {
  userEmail: string;
  tenantId: string;
  initialTenant: any;
  initialListings: any[];
}) {
  const supabase = useMemo(() => createClient(), []);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://operreach.com";

  const agentName =
    initialTenant?.agent_name || userEmail.split("@")[0] || "Listing Agent";
  const brokerage =
    initialTenant?.brokerage || initialTenant?.name || "Real Estate Team";
  const phone =
    initialTenant?.mainline_phone_number ||
    initialTenant?.business_phone ||
    initialTenant?.twilio_phone_number ||
    "";
  const agentHeadshot = initialTenant?.agent_headshot_url || "";
  const valuationLink = `${origin}/valuation/${tenantId}`;

  const firstListing = initialListings?.[0] || null;
  const [selectedListingId, setSelectedListingId] = useState<string>(
    firstListing?.id || ""
  );
  const [postTheme, setPostTheme] = useState<SocialPostTheme>("Just Listed");
  const [mediaUrl, setMediaUrl] = useState<string>(
    firstListing?.video_walkthrough_url || firstListing?.image_url || ""
  );
  const [caption, setCaption] = useState<string>(() =>
    buildSocialCaption({
      theme: "Just Listed",
      listing: firstListing,
      agentName,
      brokerage,
      phone,
      tenantId,
      origin,
    })
  );

  // Connected Platform Flags (Includes TikTok!)
  const hasFacebook = Boolean(
    initialTenant?.meta_page_id && initialTenant?.meta_access_token
  );
  const hasInstagram = Boolean(
    initialTenant?.meta_instagram_id && initialTenant?.meta_access_token
  );
  const hasTikTok = Boolean(
    initialTenant?.tiktok_access_token ||
      initialTenant?.mainline_config?.social_connections?.tiktok
  );
  const hasLinkedin = Boolean(
    initialTenant?.linkedin_access_token ||
      initialTenant?.mainline_config?.social_connections?.linkedin
  );
  const hasYoutube = Boolean(
    initialTenant?.youtube_access_token ||
      initialTenant?.mainline_config?.youtube_oauth?.connected
  );

  const [platforms, setPlatforms] = useState({
    facebook: true,
    instagram: true,
    tiktok: hasTikTok,
    linkedin: hasLinkedin,
    youtube: hasYoutube,
  });

  // Auto-Post Master Toggle, Repost Frequency & Content Library Rules
  const savedAutoConfig =
    initialTenant?.mainline_config?.social_autopost || {};
  const [autoPostMasterOn, setAutoPostMasterOn] = useState<boolean>(
    savedAutoConfig.enabled ?? true
  );
  const [repostFrequency, setRepostFrequency] = useState<string>(
    String(savedAutoConfig.repost_frequency || "3")
  );
  const [autoPostNewListings, setAutoPostNewListings] = useState<boolean>(
    savedAutoConfig.auto_post_new_listings ?? true
  );
  const [autoPostPriceDrops, setAutoPostPriceDrops] = useState<boolean>(
    savedAutoConfig.auto_post_price_drops ?? true
  );
  const [autoPostJustSold, setAutoPostJustSold] = useState<boolean>(
    savedAutoConfig.auto_post_just_sold ?? true
  );
  const [enabledHolidays, setEnabledHolidays] = useState<string[]>(
    Array.isArray(savedAutoConfig.enabled_holidays)
      ? savedAutoConfig.enabled_holidays
      : HOLIDAY_LIBRARY.map((h) => h.id)
  );
  const [enabledTips, setEnabledTips] = useState<string[]>(
    Array.isArray(savedAutoConfig.enabled_tips)
      ? savedAutoConfig.enabled_tips
      : TIPS_LIBRARY.map((t) => t.id)
  );
  const [libraryTab, setLibraryTab] = useState<"holidays" | "tips">("holidays");
  const [savingAutoRules, setSavingAutoRules] = useState(false);

  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [statusBanner, setStatusBanner] = useState("");
  const [errorBanner, setErrorBanner] = useState("");
  const [recentPosts, setRecentPosts] = useState<
    Array<{
      id: string;
      theme: string;
      caption: string;
      mediaUrl: string;
      platforms: string[];
      createdAt: string;
    }>
  >(savedAutoConfig.recent_posts || []);

  const selectedListing = useMemo(
    () => initialListings.find((l) => l.id === selectedListingId) || null,
    [initialListings, selectedListingId]
  );

  const handleListingSelect = (id: string) => {
    setSelectedListingId(id);
    const found = initialListings.find((l) => l.id === id) || null;
    if (found) {
      setMediaUrl(found.video_walkthrough_url || found.image_url || "");
    }
    setCaption(
      buildSocialCaption({
        theme: postTheme,
        listing: found,
        agentName,
        brokerage,
        phone,
        tenantId,
        origin,
      })
    );
  };

  const handleThemeSelect = (nextTheme: SocialPostTheme) => {
    setPostTheme(nextTheme);
    setCaption(
      buildSocialCaption({
        theme: nextTheme,
        listing: selectedListing,
        agentName,
        brokerage,
        phone,
        tenantId,
        origin,
      })
    );
  };

  const handleLoadLibraryPost = (title: string, body: string) => {
    setPostTheme("Custom Update");
    setCaption(
      `${body}\n\n${valuationLink}\n\n${agentName} • ${brokerage}${
        phone ? ` • ${phone}` : ""
      }`
    );
    setStatusBanner(`Loaded "${title}" into your post editor!`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleUploadMediaFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: "image" | "video"
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorBanner("");

    setUploadingMedia(true);
    try {
      const folder = tenantId || "shared";
      const ext =
        file.name.split(".").pop()?.toLowerCase() ||
        (kind === "video" ? "mp4" : "jpg");
      const path = `${folder}/social-media/${kind}-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 7)}.${ext}`;

      const { error: upErr } = await supabase.storage
        .from("branding")
        .upload(path, file, {
          contentType:
            file.type || (kind === "video" ? "video/mp4" : "image/jpeg"),
          cacheControl: "31536000",
          upsert: true,
        });

      if (upErr) throw new Error(upErr.message);

      const { data: pub } = supabase.storage
        .from("branding")
        .getPublicUrl(path);
      if (pub?.publicUrl) {
        setMediaUrl(pub.publicUrl);
        setStatusBanner(
          kind === "video"
            ? "MP4 video uploaded and ready to post!"
            : "Photo uploaded and ready to post!"
        );
      }
    } catch (err: any) {
      setErrorBanner(err?.message || "Upload failed.");
    } finally {
      setUploadingMedia(false);
      if (photoInputRef.current) photoInputRef.current.value = "";
      if (videoInputRef.current) videoInputRef.current.value = "";
    }
  };

  const handleSaveAutoPostRules = async (overrides?: {
    enabled?: boolean;
    repost_frequency?: string;
    enabled_holidays?: string[];
    enabled_tips?: string[];
  }) => {
    if (!tenantId) return;
    setSavingAutoRules(true);
    setErrorBanner("");
    try {
      const nextMainline = {
        ...(initialTenant?.mainline_config || {}),
        social_autopost: {
          ...(initialTenant?.mainline_config?.social_autopost || {}),
          enabled: overrides?.enabled ?? autoPostMasterOn,
          repost_frequency: overrides?.repost_frequency ?? repostFrequency,
          auto_post_new_listings: autoPostNewListings,
          auto_post_price_drops: autoPostPriceDrops,
          auto_post_just_sold: autoPostJustSold,
          enabled_holidays: overrides?.enabled_holidays ?? enabledHolidays,
          enabled_tips: overrides?.enabled_tips ?? enabledTips,
          recent_posts: recentPosts,
          updated_at: new Date().toISOString(),
        },
      };

      const { error } = await supabase
        .from("tenants")
        .update({ mainline_config: nextMainline })
        .eq("id", tenantId);

      if (error) throw new Error(error.message);
      setStatusBanner("Automatic Social Posting & Content Library rules saved!");
    } catch (err: any) {
      setErrorBanner(err?.message || "Could not save auto-post settings.");
    } finally {
      setSavingAutoRules(false);
    }
  };

  const handlePublishNow = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner("");
    setStatusBanner("");

    const chosenPlatforms = Object.entries(platforms)
      .filter(([, on]) => on)
      .map(([k]) => k);

    if (chosenPlatforms.length === 0) {
      setErrorBanner("Select at least one social platform to publish.");
      return;
    }

    if (!caption.trim()) {
      setErrorBanner("Please enter a caption for your social post.");
      return;
    }

    setPublishing(true);
    try {
      const res = await fetch("/api/social/post", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
          listingId: selectedListing?.id || null,
          caption: caption.trim(),
          imageUrl: mediaUrl || null,
          videoUrl: isVideoUrl(mediaUrl) ? mediaUrl : null,
          mediaType: isVideoUrl(mediaUrl) ? "video" : "image",
          platforms: chosenPlatforms,
          repostCount: Number(repostFrequency) || 1,
          transition: postTheme,
          autoFormatPerPlatform: true,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data.error ||
            "Connect your social accounts in Settings -> Social Accounts before publishing."
        );
      }

      const newEntry = {
        id: String(Date.now()),
        theme: postTheme,
        caption: caption.trim(),
        mediaUrl,
        platforms: chosenPlatforms,
        createdAt: new Date().toISOString(),
      };
      const updatedRecent = [newEntry, ...recentPosts].slice(0, 12);
      setRecentPosts(updatedRecent);

      setStatusBanner(
        `Published your ${postTheme} post to ${chosenPlatforms
          .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
          .join(", ")} (auto-formatted per platform)!`
      );
    } catch (err: any) {
      setErrorBanner(err?.message || "Social publish failed.");
    } finally {
      setPublishing(false);
    }
  };

  const isVideo = isVideoUrl(mediaUrl);

  return (
    <AppShell userEmail={userEmail} searchPlaceholder="Search social posts...">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-semibold flex items-center gap-2.5">
            <Share2 size={22} className="text-emerald-400" />
            <span>Social Media Studio &amp; Auto-Poster</span>
          </h1>
          <p className="text-sm text-gray-400 mt-0.5">
            Publish photos &amp; MP4 videos, automate listing updates, and schedule Holiday &amp; Real Estate Tip posts across Facebook, Instagram, TikTok, LinkedIn &amp; YouTube
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Auto-Post ON/OFF + Repost Frequency Control (Matches Listings) */}
          <div
            className={`inline-flex items-center rounded-lg border text-xs font-semibold overflow-hidden transition ${
              autoPostMasterOn
                ? "bg-purple-600/20 border-purple-500/40 text-purple-300"
                : "bg-[#24282B] border-gray-700 text-gray-400"
            }`}
          >
            <button
              type="button"
              onClick={() => {
                const next = !autoPostMasterOn;
                setAutoPostMasterOn(next);
                handleSaveAutoPostRules({ enabled: next });
              }}
              className="flex items-center gap-1.5 px-3 py-2 cursor-pointer hover:bg-white/5 transition"
            >
              <Power size={13} />
              <span>Auto-Post: {autoPostMasterOn ? "ON" : "OFF"}</span>
            </button>
            <select
              value={repostFrequency}
              onChange={(e) => {
                setRepostFrequency(e.target.value);
                handleSaveAutoPostRules({ repost_frequency: e.target.value });
              }}
              className="bg-black/25 border-l border-purple-500/30 px-2.5 py-2 text-xs font-bold text-white outline-none cursor-pointer"
            >
              {AUTOPOST_FREQUENCY_OPTIONS.map((opt) => (
                <option
                  key={opt.value}
                  value={opt.value}
                  className="bg-[#1A1D1F] text-white"
                >
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <Link
            href="/settings"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#24282B] hover:bg-gray-800 border border-gray-700 text-xs font-semibold text-gray-200"
          >
            <Settings size={14} />
            <span>Manage Connected Social Accounts</span>
          </Link>
        </div>
      </div>

      {/* Dismissible Error & Status Banners */}
      {errorBanner && (
        <div className="mb-5 bg-red-500/15 border border-red-500/40 text-red-300 text-xs px-4 py-3 rounded-xl flex items-center justify-between gap-2">
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner("")}
            className="text-red-200 hover:text-white cursor-pointer shrink-0"
          >
            <X size={15} />
          </button>
        </div>
      )}
      {statusBanner && (
        <div className="mb-5 bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs px-4 py-3 rounded-xl flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} className="shrink-0" />
            <span>{statusBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusBanner("")}
            className="text-emerald-200 hover:text-white cursor-pointer shrink-0"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Automatic Social Posting Triggers Bar */}
      <div className="mb-6 bg-[#24282B] border border-gray-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="space-y-1">
          <div className="font-semibold text-white flex items-center gap-1.5 text-sm">
            <Zap size={15} className="text-amber-400" />
            <span>Hands-Free Social Auto-Post Triggers</span>
          </div>
          <p className="text-gray-400">
            Automatically publish in each platform&apos;s native format whenever
            a listing changes status:
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <label className="inline-flex items-center gap-2 cursor-pointer text-gray-200">
            <input
              type="checkbox"
              checked={autoPostNewListings}
              onChange={(e) => setAutoPostNewListings(e.target.checked)}
              className="accent-emerald-500 rounded"
            />
            <span>New Listings</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer text-gray-200">
            <input
              type="checkbox"
              checked={autoPostPriceDrops}
              onChange={(e) => setAutoPostPriceDrops(e.target.checked)}
              className="accent-emerald-500 rounded"
            />
            <span>Price Reductions</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer text-gray-200">
            <input
              type="checkbox"
              checked={autoPostJustSold}
              onChange={(e) => setAutoPostJustSold(e.target.checked)}
              className="accent-emerald-500 rounded"
            />
            <span>Under Contract &amp; Just Sold</span>
          </label>
          <button
            type="button"
            disabled={savingAutoRules}
            onClick={() => handleSaveAutoPostRules()}
            className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold cursor-pointer"
          >
            {savingAutoRules ? "Saving..." : "Save Auto-Post Rules"}
          </button>
        </div>
      </div>

      {/* Main 2-Column Creator + Live Feed Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-8 items-start">
        <form
          onSubmit={handlePublishNow}
          className="lg:col-span-7 bg-[#24282B] border border-gray-800 rounded-xl p-5 space-y-4 text-xs text-white"
        >
          <div className="flex items-center justify-between border-b border-gray-800 pb-3">
            <h2 className="text-base font-semibold flex items-center gap-2">
              <Sparkles size={16} className="text-emerald-400" />
              <span>Create &amp; Publish Social Post / Video</span>
            </h2>
            <span className="text-[11px] text-gray-400">
              {hasFacebook || hasInstagram || hasTikTok
                ? "Social Accounts Ready"
                : "Connect Socials in Settings"}
            </span>
          </div>

          <div>
            <label className="block text-gray-400 mb-1">
              Link to Listing (Optional — or choose Custom Update)
            </label>
            <select
              value={selectedListingId}
              onChange={(e) => handleListingSelect(e.target.value)}
              className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-emerald-500"
            >
              <option value="">General Home Valuation / Brand Post</option>
              {initialListings.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.address}
                  {l.price ? ` — $${Number(l.price).toLocaleString()}` : ""}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-gray-400 mb-1.5">
              Post Template (Auto-writes caption &amp; lead capture link)
            </label>
            <div className="flex flex-wrap gap-2">
              {POST_THEMES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => handleThemeSelect(t)}
                  className={`px-3 py-1.5 rounded-lg font-semibold border cursor-pointer transition ${
                    postTheme === t
                      ? "bg-emerald-600 border-emerald-500 text-white"
                      : "bg-[#111315] border-gray-700 text-gray-300 hover:border-gray-500"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* Photo or MP4 Upload (Clean wording, no duration cap) */}
          <div className="bg-[#111315] border border-gray-800 rounded-xl p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-semibold text-gray-200">
                  Post Media (Photo or MP4 Video)
                </div>
                <div className="text-[11px] text-gray-400">
                  Drop a listing photo or MP4 video
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => handleUploadMediaFile(e, "image")}
                  className="hidden"
                />
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  onChange={(e) => handleUploadMediaFile(e, "video")}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingMedia}
                  onClick={() => photoInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg bg-[#24282B] hover:bg-gray-800 border border-gray-700 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload size={13} />
                  <span>Upload Photo</span>
                </button>
                <button
                  type="button"
                  disabled={uploadingMedia}
                  onClick={() => videoInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {uploadingMedia ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Film size={13} />
                  )}
                  <span>Upload MP4 Video</span>
                </button>
              </div>
            </div>

            <input
              type="url"
              value={mediaUrl}
              onChange={(e) => setMediaUrl(e.target.value)}
              placeholder="Or paste an image or .mp4 URL..."
              className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
            />
          </div>

          <div>
            <label className="block text-gray-400 mb-1">
              Post Caption &amp; Hashtags
            </label>
            <textarea
              rows={6}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2.5 text-white outline-none focus:border-emerald-500 leading-relaxed"
            />
          </div>

          {/* 5 Destinations Including TikTok + Auto Native Aspect Ratio Specs */}
          <div>
            <label className="block text-gray-400 mb-1.5">
              Destinations to Publish (Auto-Formatted to Each Platform&apos;s
              Native Size)
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {[
                {
                  key: "facebook",
                  label: "Facebook",
                  ratio: "16:9 / 1:1",
                  ready: hasFacebook,
                },
                {
                  key: "instagram",
                  label: "Instagram",
                  ratio: "4:5 / 9:16",
                  ready: hasInstagram,
                },
                {
                  key: "tiktok",
                  label: "TikTok",
                  ratio: "9:16 Vertical",
                  ready: hasTikTok,
                },
                {
                  key: "linkedin",
                  label: "LinkedIn",
                  ratio: "1.91:1 Feed",
                  ready: hasLinkedin,
                },
                {
                  key: "youtube",
                  label: "YT Shorts",
                  ratio: "9:16 Shorts",
                  ready: hasYoutube,
                },
              ].map((p) => {
                const checked = Boolean(
                  platforms[p.key as keyof typeof platforms]
                );
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() =>
                      setPlatforms((prev) => ({
                        ...prev,
                        [p.key]: !prev[p.key as keyof typeof prev],
                      }))
                    }
                    className={`p-2.5 rounded-lg border text-left cursor-pointer transition ${
                      checked
                        ? "bg-emerald-600/20 border-emerald-500 text-white"
                        : "bg-[#111315] border-gray-800 text-gray-400"
                    }`}
                  >
                    <div className="font-semibold text-[11px]">{p.label}</div>
                    <div className="text-[9px] text-gray-400 mt-0.5">
                      {p.ratio}
                    </div>
                    <div
                      className={`text-[9px] mt-0.5 font-medium ${
                        p.ready ? "text-emerald-400" : "text-amber-400"
                      }`}
                    >
                      {p.ready ? "Connected" : "Setup in Settings"}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={publishing}
            className="w-full py-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition"
          >
            {publishing ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Send size={15} />
            )}
            <span>
              {publishing
                ? "Publishing to Connected Accounts..."
                : `Publish ${postTheme} Post Now`}
            </span>
          </button>
        </form>

        {/* Right: Live Social Feed Preview */}
        <div className="lg:col-span-5 lg:sticky lg:top-6 bg-[#24282B] border border-gray-800 rounded-xl p-5 text-white space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs uppercase tracking-wider text-gray-400 font-semibold">
              Live Social Post Preview
            </span>
            {selectedListing && (
              <a
                href={`${origin}/p/${selectedListing.slug || selectedListing.id}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-emerald-400 hover:underline"
              >
                <span>View Capture Link</span>
                <ExternalLink size={11} />
              </a>
            )}
          </div>

          <div className="bg-white text-slate-900 rounded-xl overflow-hidden border border-gray-300 shadow-xl max-w-md mx-auto">
            <div className="p-3 flex items-center gap-2.5">
              {agentHeadshot ? (
                <div className="w-10 h-10 rounded-full overflow-hidden ring-1 ring-slate-200 shrink-0">
                  <img
                    src={agentHeadshot}
                    alt={agentName}
                    decoding="async"
                    className="w-full h-full object-cover object-top"
                  />
                </div>
              ) : (
                <div className="w-10 h-10 rounded-full bg-emerald-600 flex items-center justify-center text-xs font-bold text-white shrink-0">
                  {agentName.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 truncate">
                  {initialTenant?.meta_page_name ||
                    `${agentName} • ${brokerage}`}
                </div>
                <div className="text-[11px] text-slate-500">
                  Just now • Public
                </div>
              </div>
            </div>

            <div className="px-3 pb-3 text-xs text-slate-800 whitespace-pre-line leading-relaxed">
              {caption}
            </div>

            <div className="w-full aspect-video bg-slate-900 relative overflow-hidden">
              {isVideo ? (
                <video
                  src={mediaUrl}
                  controls
                  playsInline
                  muted
                  loop
                  className="w-full h-full object-cover bg-black"
                />
              ) : mediaUrl ? (
                <img
                  src={mediaUrl}
                  alt="Social post preview"
                  decoding="async"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 space-y-1">
                  <ImageIcon size={26} />
                  <span className="text-xs">
                    Upload a photo or MP4 video to preview
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* DONE-FOR-YOU CONTENT LIBRARY: AUTOMATIC HOLIDAYS & BUYER/SELLER TIPS */}
      <div className="mb-8 bg-[#24282B] border border-gray-800 rounded-xl p-5 text-white space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-800 pb-3">
          <div>
            <h2 className="text-base font-semibold flex items-center gap-2">
              <BookOpen size={17} className="text-emerald-400" />
              <span>Done-For-You Social Library (Holidays &amp; Real Estate Tips)</span>
            </h2>
            <p className="text-xs text-gray-400 mt-0.5">
              Turn on automatic holiday greetings and high-value buyer/seller
              tips so your social channels stay active even between listings
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setLibraryTab("holidays")}
              className={`px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                libraryTab === "holidays"
                  ? "bg-emerald-600 text-white"
                  : "bg-[#111315] text-gray-300 border border-gray-700"
              }`}
            >
              <Calendar size={13} />
              <span>Auto-Holidays ({enabledHolidays.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setLibraryTab("tips")}
              className={`px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                libraryTab === "tips"
                  ? "bg-emerald-600 text-white"
                  : "bg-[#111315] text-gray-300 border border-gray-700"
              }`}
            >
              <Sparkles size={13} />
              <span>Buyer &amp; Seller Tips ({enabledTips.length})</span>
            </button>
          </div>
        </div>

        {libraryTab === "holidays" ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            {HOLIDAY_LIBRARY.map((h) => {
              const active = enabledHolidays.includes(h.id);
              return (
                <div
                  key={h.id}
                  className={`rounded-xl p-4 border space-y-2.5 flex flex-col justify-between ${
                    active
                      ? "bg-[#181B1D] border-emerald-500/40"
                      : "bg-[#14171A] border-gray-800 opacity-75"
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-white text-sm">
                        {h.name}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-semibold">
                        {h.dateLabel}
                      </span>
                    </div>
                    <p className="text-gray-300 leading-relaxed">{h.caption}</p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-gray-800">
                    <button
                      type="button"
                      onClick={() => {
                        const next = active
                          ? enabledHolidays.filter((x) => x !== h.id)
                          : [...enabledHolidays, h.id];
                        setEnabledHolidays(next);
                        handleSaveAutoPostRules({ enabled_holidays: next });
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                        active
                          ? "bg-emerald-600/20 text-emerald-300 border border-emerald-500/40"
                          : "bg-gray-800 text-gray-400"
                      }`}
                    >
                      {active && <Check size={11} />}
                      <span>{active ? "Auto-Post ON" : "Auto-Post OFF"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLoadLibraryPost(h.name, h.caption)}
                      className="text-sky-400 hover:underline font-semibold cursor-pointer"
                    >
                      Use Now →
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {TIPS_LIBRARY.map((tip) => {
              const active = enabledTips.includes(tip.id);
              return (
                <div
                  key={tip.id}
                  className={`rounded-xl p-4 border space-y-2.5 flex flex-col justify-between ${
                    active
                      ? "bg-[#181B1D] border-emerald-500/40"
                      : "bg-[#14171A] border-gray-800 opacity-75"
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 text-[10px] font-semibold">
                        {tip.audience}
                      </span>
                    </div>
                    <div className="font-bold text-white text-sm">
                      {tip.title}
                    </div>
                    <p className="text-gray-300 line-clamp-4 whitespace-pre-line leading-relaxed">
                      {tip.caption}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-gray-800">
                    <button
                      type="button"
                      onClick={() => {
                        const next = active
                          ? enabledTips.filter((x) => x !== tip.id)
                          : [...enabledTips, tip.id];
                        setEnabledTips(next);
                        handleSaveAutoPostRules({ enabled_tips: next });
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                        active
                          ? "bg-emerald-600/20 text-emerald-300 border border-emerald-500/40"
                          : "bg-gray-800 text-gray-400"
                      }`}
                    >
                      {active && <Check size={11} />}
                      <span>
                        {active ? "In Auto-Queue" : "Add to Auto-Queue"}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleLoadLibraryPost(tip.title, tip.caption)
                      }
                      className="text-sky-400 hover:underline font-semibold cursor-pointer"
                    >
                      Use Now →
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Recent Social Posts History */}
      {recentPosts.length > 0 && (
        <div className="bg-[#24282B] border border-gray-800 rounded-xl p-5 text-white">
          <h3 className="text-sm font-semibold mb-3">
            Recent Social Posts ({recentPosts.length})
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            {recentPosts.map((item) => (
              <div
                key={item.id}
                className="bg-[#181B1D] border border-gray-800 rounded-xl p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-semibold">
                    {item.theme}
                  </span>
                  <span className="text-[10px] text-gray-500">
                    {new Date(item.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <p className="text-gray-300 line-clamp-3 whitespace-pre-line">
                  {item.caption}
                </p>
                <div className="text-[10px] text-gray-400">
                  Platforms: {item.platforms.join(", ")}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </AppShell>
  );
}
"use client";
import { extractEngagingListingSnippet } from "@/lib/socialFormatting";
import {
  PHASE1_VIDEO_TEMPLATES,
  buildTemplateScript,
  buildDefaultHeyGenPrompt,
  type VideoAspectRatio,
  type VideoLanguage,
  type VideoTemplateId,
} from "@/lib/heygenTemplates";

import { useState, useMemo, useRef, useEffect } from "react";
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
  RefreshCw,
  Video,
  MapPin,
  Lock,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import ListingPanningVideoModal from "@/components/ListingPanningVideoModal";
import { formatDashedPhone, formatAgentBrandFooter, extractListingCourtesyLine } from "@/lib/socialFormatting";
import { createClient } from "@/lib/supabase/client";

type SocialPostTheme =
  | "Just Listed"
  | "Just Sold"
  | "Under Contract"
  | "Price Reduced"
  | "Open House"
  | "For Sale"
  | "Pending"
  | "Non-MLS Listing"
  | "Home Valuation"
  | "Custom Update";

const POST_THEMES: SocialPostTheme[] = [
  "Just Listed",
  "For Sale",
  "Non-MLS Listing",
  "Open House",
  "Price Reduced",
  "Pending",
  "Under Contract",
  "Just Sold",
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
    subtitle: "WISHING YOU A PROSPEROUS YEAR AHEAD",
    color: "#1d4ed8",
    bgImage:
      "https://images.unsplash.com/photo-1467810563316-b5476525c0f9?auto=format&fit=crop&w=1080&h=1080&q=85",
    caption:
      "Happy New Year! Wishing you, your family, and your home a joyful, healthy, and prosperous year ahead. If buying, selling, or checking your home's equity is on your goals list this year, I'm always here to help!",
  },
  {
    id: "memorial_day",
    dateLabel: "May",
    name: "Memorial Day",
    subtitle: "REMEMBERING & HONORING THOSE WHO SERVED",
    color: "#1e3a8a",
    bgImage:
      "https://images.unsplash.com/photo-1508433957232-3107f5fd5995?auto=format&fit=crop&w=1080&h=1080&q=85",
    caption:
      "Remembering and honoring the brave men and women who gave everything in service to our country. Wishing our neighbors and community a peaceful Memorial Day.",
  },
  {
    id: "independence_day",
    dateLabel: "Jul 4",
    name: "Happy 4th of July",
    subtitle: "WISHING OUR COMMUNITY A SAFE & FUN HOLIDAY",
    color: "#b91c1c",
    bgImage:
      "https://images.unsplash.com/photo-1530103862676-de8c9debad1d?auto=format&fit=crop&w=1080&h=1080&q=85",
    caption:
      "Happy Independence Day! Wishing everyone a safe, fun 4th of July celebrating with family, friends, and neighbors.",
  },
  {
    id: "labor_day",
    dateLabel: "Sep",
    name: "Happy Labor Day",
    subtitle: "ENJOY A RELAXING LONG WEEKEND",
    color: "#0f766e",
    bgImage:
      "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1080&h=1080&q=85",
    caption:
      "Happy Labor Day! Wishing our community a relaxing long weekend. Thinking about making a move this fall? Reach out anytime for an updated local market breakdown.",
  },
  {
    id: "thanksgiving",
    dateLabel: "Nov",
    name: "Happy Thanksgiving",
    subtitle: "GRATEFUL FOR OUR CLIENTS & NEIGHBORS",
    color: "#b45309",
    bgImage:
      "https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=1080&h=1080&q=85",
    caption:
      "Happy Thanksgiving! Grateful for every homeowner, buyer, family, and neighbor who trusted us this year. Wishing your home warmth, gratitude, and great food today!",
  },
  {
    id: "christmas",
    dateLabel: "Dec 25",
    name: "Merry Christmas & Happy Holidays",
    subtitle: "WARMEST WISHES FROM OUR HOME TO YOURS",
    color: "#15803d",
    bgImage:
      "https://images.unsplash.com/photo-1512389142860-9c449e58a543?auto=format&fit=crop&w=1080&h=1080&q=85",
    caption:
      "Merry Christmas & Happy Holidays! Wishing you and your loved ones peace, joy, and wonderful memories at home this holiday season.",
  },
] as const;

const TIPS_LIBRARY = [
  {
    id: "tip_value_upgrades",
    audience: "Sellers",
    title: "3 Low-Cost Upgrades That Add Real Appraisal Value",
    subtitle: "HIGH-ROI SELLER PREP TIPS",
    color: "#059669",
    bgImage:
      "https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=1080&h=1080&q=85",
    caption:
      "Thinking about selling in the next 6–12 months? Skip the $50k kitchen gut job first—these 3 high-ROI updates routinely deliver the strongest return:\n1. Fresh exterior curb appeal & front door refresh\n2. Warm modern lighting + neutral interior paint\n3. Servicing HVAC & documenting roof/water heater age\n\nMore home prep & renovation ideas: https://operreach.com",
  },
  {
    id: "tip_local_market_guide",
    audience: "Buyers & Sellers",
    title: "Know Your Neighborhood Before You Make a Move",
    subtitle: "LOCAL SCHOOLS • PARKS • MARKET TRENDS",
    color: "#0284c7",
    bgImage:
      "https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=1080&h=1080&q=85",
    caption:
      "Smart buyers and sellers don't just look at list prices—they track neighborhood schools, local amenities, and street-level comps.\n\nExplore free local community & housing resources here: https://localinfoforyou.com\n\nMessage me anytime for a custom neighborhood report!",
  },
  {
    id: "tip_4point_insurance",
    audience: "Buyers & Sellers",
    title: "The 4-Point Inspection Checklist Every Homeowner Should Know",
    subtitle: "ROOF • HVAC • ELECTRICAL • PLUMBING",
    color: "#2563eb",
    bgImage:
      "https://images.unsplash.com/photo-1564013799919-ab600027ffc6?auto=format&fit=crop&w=1080&h=1080&q=85",
    caption:
      "Before you buy or list a home, insurers look closely at 4 major systems: Roof, HVAC, Electrical Panel, and Plumbing. Knowing the age and condition of all 4 upfront prevents closing surprises and can save hundreds per year on insurance.\n\nFree homeowner checklists & tips: https://operreach.com",
  },
  {
    id: "tip_rates_vs_price",
    audience: "Buyers",
    title: "Waiting for Rates vs. Negotiating Seller Credits Now",
    subtitle: "SMART BUYER STRATEGY",
    color: "#4f46e5",
    bgImage:
      "https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?auto=format&fit=crop&w=1080&h=1080&q=85",
    caption:
      "Many buyers wait on the sidelines for lower mortgage rates—forgetting that when rates drop, bidding wars return and prices climb. Right now, savvy buyers are negotiating seller-paid rate buydowns and closing cost credits.\n\nCheck local buyer guides at https://localinfoforyou.com or DM me for a payment breakdown!",
  },
  {
    id: "tip_equity_check",
    audience: "Homeowners",
    title: "Annual Home Equity Check-Up: Do You Know Your True Net?",
    subtitle: "FREE NEIGHBORHOOD EQUITY REPORT",
    color: "#0d9488",
    bgImage:
      "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1080&h=1080&q=85",
    caption:
      "Online automated estimates can miss recent upgrades, lot size, and street-level comps by tens of thousands of dollars. Every homeowner should review their true neighborhood equity once a year—even if you aren't planning to move soon.\n\nExplore local market data: https://localinfoforyou.com",
  },
  {
    id: "tip_first_time_buyer",
    audience: "Buyers",
    title: "5 Steps from Pre-Approval to Keys in Hand",
    subtitle: "FIRST-TIME HOME BUYER ROADMAP",
    color: "#7c3aed",
    bgImage:
      "https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1080&h=1080&q=85",
    caption:
      "Buying your first home doesn't have to feel overwhelming:\n1. Get a same-day pre-approval (and explore down-payment assistance)\n2. Tour active + off-market homes in your target zip codes\n3. Write a strong offer backed by real sold comps\n4. Complete inspections & insurance review\n5. Final walkthrough & closing day!\n\nMore first-time buyer tips: https://operreach.com",
  },
  {
    id: "tip_pricing_right",
    audience: "Sellers",
    title: "Why the First 14 Days on Market Matter Most",
    subtitle: "PRICING STRATEGY FOR MAXIMUM NET",
    color: "#dc2626",
    bgImage:
      "https://images.unsplash.com/photo-1600585154526-990dced4db0d?auto=format&fit=crop&w=1080&h=1080&q=85",
    caption:
      "The highest buyer traffic happens in the first two weeks a home hits the market. Overpricing 'just to test the waters' often leads to price drops and lower final offers than pricing accurately from Day 1.\n\nSee local seller resources at https://localinfoforyou.com or tap below for your free pricing strategy!",
  },
  {
    id: "tip_staging_photos",
    audience: "Sellers",
    title: "First Impressions Happen Online in 3 Seconds",
    subtitle: "STAGING & PHOTOGRAPHY TIPS",
    color: "#d97706",
    bgImage:
      "https://images.unsplash.com/photo-1615529328331-f8917597711f?auto=format&fit=crop&w=1080&h=1080&q=85",
    caption:
      "Over 95% of buyers decide whether to tour a home based on the first 5 listing photos. Clearing countertops, opening blinds, and matching warm light bulbs make rooms feel larger and brighter instantly.\n\nMore home staging & design inspiration: https://operreach.com",
  },
  {
    id: "tip_closing_costs",
    audience: "Buyers",
    title: "How Much Cash Do You Actually Need to Close?",
    subtitle: "DOWN PAYMENT + CLOSING COST BREAKDOWN",
    color: "#0891b2",
    bgImage:
      "https://images.unsplash.com/photo-1554995207-c18c203602cb?auto=format&fit=crop&w=1080&h=1080&q=85",
    caption:
      "You don't need 20% down to buy a home—many buyers qualify for 3%–3.5% down programs, VA 0% down, or local down-payment assistance, and seller credits can often cover a big chunk of closing costs.\n\nBrowse free local buyer programs: https://localinfoforyou.com",
  },
  {
    id: "tip_sell_and_buy",
    audience: "Buyers & Sellers",
    title: "How to Sell Your Current Home & Buy Your Next One Stress-Free",
    subtitle: "MOVE-UP HOMEOWNER GAME PLAN",
    color: "#9333ea",
    bgImage:
      "https://images.unsplash.com/photo-1600566753376-12c8ab7fb75b?auto=format&fit=crop&w=1080&h=1080&q=85",
    caption:
      "Worried about selling before you find your next home—or getting stuck with two mortgages? With contingent offers, post-closing occupancy, and bridge options, you can line up both closings smoothly.\n\nExplore move-up planning guides: https://operreach.com",
  },
] as const;

const REELS_SHORTS_LIBRARY = [
  {
    id: "short_modern_interior_tour",
    audience: "TikTok & YT Shorts",
    title: "3 Staging Secrets That Make Any Living Room Look Bigger",
    thumb:
      "https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=800&h=1000&q=80",
    videoUrl:
      "https://videos.pexels.com/video-files/7578552/7578552-hd_1080_1920_30fps.mp4",
    caption:
      "Want your home to stand out in the first 3 seconds online? Open every blind, clear countertops, and pull furniture slightly off the walls to open up sightlines.\n\nMore free home staging tips: https://operreach.com\n#RealEstateTips #HomeStaging #TikTokRealEstate #Shorts",
  },
  {
    id: "short_kitchen_roi",
    audience: "TikTok & YT Shorts",
    title: "Kitchen Updates That Actually Pay You Back at Closing",
    thumb:
      "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=800&h=1000&q=80",
    videoUrl:
      "https://videos.pexels.com/video-files/7578544/7578544-hd_1080_1920_30fps.mp4",
    caption:
      "Before spending $40k on a full remodel, focus on cabinet hardware, under-cabinet LEDs, and a fresh neutral backsplash—buyers notice these immediately!\n\nFree homeowner guides: https://operreach.com\n#SellingYourHome #HomeRenovation #RealEstate #Shorts",
  },
  {
    id: "short_buyer_walkthrough",
    audience: "TikTok & YT Shorts",
    title: "First-Time Buyer Tip: What to Check on Every Home Tour",
    thumb:
      "https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=800&h=1000&q=80",
    videoUrl:
      "https://videos.pexels.com/video-files/7578546/7578546-hd_1080_1920_30fps.mp4",
    caption:
      "Touring homes this weekend? Look past the decor and check roof age, HVAC date, window seals, and neighborhood comps.\n\nLocal buyer resources: https://localinfoforyou.com\n#FirstTimeHomeBuyer #HouseHunting #RealEstateAgent #Shorts",
  },
] as const;

function isVideoUrl(url?: string | null): boolean {
  if (!url) return false;
  return /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(String(url).trim());
}

function appendCourtesyIfBorrowed(text: string, listing?: any | null): string {
  const courtesy = String(listing?.courtesy_of || "").trim();
  if (!listing?.is_borrowed || !courtesy) return text;
  if (/listing courtesy of/i.test(text)) return text;
  return `${text}\n\nListing courtesy of ${courtesy}.`;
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

  let caption = "";
  switch (theme) {
    case "Just Sold":
      caption = `JUST SOLD! ${address}${
        priceStr ? ` (${priceStr})` : ""
      }\n\nThinking about selling in the next 3–12 months? Buyers are actively looking in this neighborhood right now!\n\nCheck what your home could sell for in today's market: ${valuationLink}\n\n${agentName} • ${brokerage}${
        phone ? ` • ${phone}` : ""
      }\n#JustSold #RealEstate #HomeValue #Realtor`;
      break;
    case "Under Contract":
      caption = `UNDER CONTRACT! ${address}\n\nWhen nearby homes go under contract, it directly impacts neighborhood home values. Curious where your home stands today?\n\nGet your instant preliminary home value report: ${valuationLink}\n\n${agentName} • ${brokerage}${
        phone ? ` • ${phone}` : ""
      }\n#UnderContract #PendingSale #RealEstateMarket`;
      break;
    case "Price Reduced": {
      const descSnippet = listing ? extractEngagingListingSnippet(listing, 240) : "";
      caption = `📉 PRICE IMPROVEMENT ALERT! ${address}${
        priceStr ? ` — Now ${priceStr}` : ""
      }${specs ? `\n🏡 ${specs}` : ""}${
        descSnippet ? `\n\n✨ ${descSnippet}` : ""
      }\n\n👉 See all photos & request a private showing here:\n${propertyLink}\n\n${agentName} • ${brokerage}${
        phone ? ` • 📞 ${phone}` : ""
      }\n#PriceImproved #PriceReduced #HomesForSale #RealEstate`;
      break;
    }
    case "Open House":
      caption = `OPEN HOUSE THIS WEEKEND! ${address}${
        specs ? `\n${specs}` : ""
      }\n\nTap below for hours, directions, and full photo gallery — or message us to book a private tour: ${propertyLink}\n\n${agentName} • ${brokerage}${
        phone ? ` • ${phone}` : ""
      }\n#OpenHouse #HomeTour #DreamHome`;
      break;
    case "Home Valuation":
      caption = `What is your home worth in today's market?\n\nRecent sales are shifting neighborhood values fast. Tap below for an instant home value range and net-proceeds breakdown — free and no obligation:\n${valuationLink}\n\n${agentName} • ${brokerage}${
        phone ? ` • ${phone}` : ""
      }\n#HomeEquity #HomeValuation #SellingYourHome`;
      break;
    case "Custom Update":
      caption = `Market update from ${agentName} at ${brokerage}!\n\nWhether you're planning to buy, sell, or just keeping an eye on local home values, reach out anytime${
        phone ? ` at ${phone}` : ""
      } or check your home's updated estimate here: ${valuationLink}`;
      break;
    default: {
      const descSnippet = listing ? extractEngagingListingSnippet(listing, 240) : "";
      caption = `🏡 JUST LISTED! ${address}${priceStr ? ` — ${priceStr}` : ""}${
        specs ? `\n✨ ${specs}` : ""
      }${descSnippet ? `\n\n${descSnippet}` : ""}\n\n👉 Explore the full photo gallery & schedule your private tour here:\n${propertyLink}\n\n${agentName} • ${brokerage}${
        phone ? ` • 📞 ${phone}` : ""
      }\n#JustListed #NewListing #HomesForSale #RealEstate`;
      break;
    }
  }

  return appendCourtesyIfBorrowed(caption, listing);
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
  const [postedTipIds, setPostedTipIds] = useState<string[]>(
    Array.isArray(savedAutoConfig.posted_tip_ids)
      ? savedAutoConfig.posted_tip_ids
      : []
  );
  const [tipPageOffset, setTipPageOffset] = useState<number>(0);
  const [activeTipId, setActiveTipId] = useState<string | null>(null);

  const [libraryTab, setLibraryTab] = useState<
    "holidays" | "tips" | "videos" | "local"
  >("holidays");
  const [showPanningModal, setShowPanningModal] = useState(false);
  const [localCity, setLocalCity] = useState("Jacksonville, FL");
  const [localTopic, setLocalTopic] = useState("Top 25 Restaurants of the Year");
  const [localCategory, setLocalCategory] = useState("restaurants");
  const [researchingLocal, setResearchingLocal] = useState(false);
  const [generatingHeyGen, setGeneratingHeyGen] = useState(false);
  const [showVideoStudio, setShowVideoStudio] = useState(false);
  const [videoTemplateId, setVideoTemplateId] = useState<VideoTemplateId>("listing_just_listed");
  const [videoLanguage, setVideoLanguage] = useState<VideoLanguage>("en");
  const needsVerticalVideo = Boolean(
    platforms.tiktok || platforms.instagram || platforms.youtube
  );
  const videoAspectRatio: VideoAspectRatio = needsVerticalVideo ? "9:16" : "16:9";
  const [videoCaptions, setVideoCaptions] = useState(true);
  const [videoPrice, setVideoPrice] = useState("$375,000");
  const [videoMonthlyPayment, setVideoMonthlyPayment] = useState("$2,200/mo");
  const [videoOpenHouseDate, setVideoOpenHouseDate] = useState("this Saturday 1-4 PM");
  const [videoMythTopic, setVideoMythTopic] = useState<
    "down_payment" | "credit_score" | "seller_mistakes" | "after_offer"
  >("down_payment");
  const [videoCtaKeyword, setVideoCtaKeyword] = useState("TOUR");
  const [customVideoPrompt, setCustomVideoPrompt] = useState("");
  const [heygenLooks, setHeygenLooks] = useState<Array<{ id: string; name: string; previewUrl: string; type: string }>>([]);
  const [selectedLookId, setSelectedLookId] = useState<string>("auto_rotate");

  const [loadingLooks, setLoadingLooks] = useState(false);
  const loadHeygenLooks = async () => {
    setLoadingLooks(true);
    try {
      const r = await fetch("/api/social/heygen?listLooks=1", { cache: "no-store" });
      const d = r.ok ? await r.json().catch(() => null) : null;
      if (Array.isArray(d?.looks)) {
        setHeygenLooks(d.looks);
      }
    } finally {
      setLoadingLooks(false);
    }
  };

  useEffect(() => {
    if (!showVideoStudio) return;
    loadHeygenLooks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showVideoStudio]);
  const [monthlyVideosUsed, setMonthlyVideosUsed] = useState<number | null>(null);
  const [videoJobs, setVideoJobs] = useState<any[]>([]);
  const [loadingVideoJobs, setLoadingVideoJobs] = useState(false);
  const [renderTickNow, setRenderTickNow] = useState<number>(() => Date.now());

  const estimateJobProgress = (job: any): { pct: number; stageLabel: string } => {
    const createdMs = job?.created_at ? new Date(job.created_at).getTime() : renderTickNow;
    const elapsedSec = Math.max(4, Math.floor((renderTickNow - createdMs) / 1000));
    // Smooth asymptotic curve over ~175s typical HeyGen multi-scene render (caps at 95% until completed)
    const pct = Math.min(95, Math.max(8, Math.round(96 * (1 - Math.exp(-elapsedSec / 72)))));
    const stageLabel =
      pct < 26
        ? "Scripting & Cloned Voice"
        : pct < 55
        ? "Animating Avatar Pose"
        : pct < 82
        ? "Compositing B-Roll & Captions"
        : "Finalizing HD MP4";
    return { pct, stageLabel };
  };
  const [autoPostVideoIds, setAutoPostVideoIds] = useState<string[]>(
    Array.isArray(initialTenant?.mainline_config?.auto_post_video_ids)
      ? initialTenant.mainline_config.auto_post_video_ids.map(String)
      : []
  );
  const [deletingJobId, setDeletingJobId] = useState<string | null>(null);
  const [togglingJobId, setTogglingJobId] = useState<string | null>(null);

  const handleToggleAutoPostVideo = async (jobId: string, nextVal: boolean) => {
    if (!tenantId || togglingJobId) return;
    setTogglingJobId(jobId);
    try {
      const res = await fetch("/api/social/heygen", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId, jobId, autoPost: nextVal }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.autoPostVideoIds)) {
        setAutoPostVideoIds(data.autoPostVideoIds);
        setStatusBanner(
          nextVal
            ? "Video added to Auto-Post rotation pool!"
            : "Video removed from Auto-Post rotation pool."
        );
      } else {
        setErrorBanner(data?.error || "Could not update Auto-Post toggle.");
      }
    } finally {
      setTogglingJobId(null);
    }
  };

  const handleRenameVideoJob = async (job: any) => {
    if (!tenantId) return;
    const nextTitle = window.prompt("Rename this AI Video Render (for your queue & tracking — does not alter the post caption):", job.title || "");
    if (!nextTitle || !nextTitle.trim() || nextTitle.trim() === job.title) return;
    const clean = nextTitle.trim();
    const res = await fetch("/api/social/heygen", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tenantId, jobId: job.id, title: clean }),
    });
    if (res.ok) {
      setVideoJobs((prev) => prev.map((j) => (j.id === job.id ? { ...j, title: clean } : j)));
      setStatusBanner(`Renamed render to "${clean}".`);
    } else {
      setErrorBanner("Could not rename video render.");
    }
  };
  const handleDeleteVideoJob = async (job: any) => {
    if (!tenantId || deletingJobId) return;
    const ok = window.confirm(`Delete "${job.title}" from Recent AI Renders?`);
    if (!ok) return;
    setDeletingJobId(job.id);
    try {
      const res = await fetch(
        `/api/social/heygen?jobId=${encodeURIComponent(job.id)}&tenantId=${encodeURIComponent(tenantId)}`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setVideoJobs((prev) => prev.filter((j) => j.id !== job.id));
        setAutoPostVideoIds((prev) => prev.filter((id) => id !== job.id));
        setStatusBanner(`Deleted "${job.title}".`);
      } else {
        setErrorBanner(data?.error || "Could not delete video render.");
      }
    } finally {
      setDeletingJobId(null);
    }
  };
  const [showDigitalTwinModal, setShowDigitalTwinModal] = useState(false);
  const [dtStatus, setDtStatus] = useState<string>(
    initialTenant?.mainline_config?.heygen_avatar_status ||
      (initialTenant?.mainline_config?.heygen_avatar_id ? "completed" : "not_created")
  );
  const [dtAvatarId, setDtAvatarId] = useState<string>(
    initialTenant?.mainline_config?.heygen_avatar_id || ""
  );
  const [dtTrainingUrl, setDtTrainingUrl] = useState("");
  const [dtConsentUrl, setDtConsentUrl] = useState("");
  const [dtUploading, setDtUploading] = useState<"training" | "consent" | null>(null);
  const [dtSubmitting, setDtSubmitting] = useState(false);
  const [dtManualId, setDtManualId] = useState<string>(
    initialTenant?.mainline_config?.heygen_avatar_id || ""
  );
  const [dtSavingId, setDtSavingId] = useState(false);

  const handleSaveAvatarId = async () => {
    const cleanId = dtManualId.trim();
    if (!cleanId) {
      setErrorBanner("Paste a HeyGen Avatar ID first.");
      return;
    }
    setDtSavingId(true);
    setErrorBanner("");
    try {
      const res = await fetch("/api/social/heygen/digital-twin", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId, avatarId: cleanId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save Avatar ID.");
      setDtAvatarId(data.avatarId);
      setDtStatus("completed");
      setStatusBanner("Saved your workspace HeyGen Avatar ID! All future renders will use it.");
    } catch (err: any) {
      setErrorBanner(err?.message || "Failed to save Avatar ID.");
    } finally {
      setDtSavingId(false);
    }
  };

  const checkDigitalTwinStatus = async () => {
    if (!tenantId) return;
    try {
      const res = await fetch(`/api/social/heygen/digital-twin?tenantId=${encodeURIComponent(tenantId)}`);
      const data = await res.json();
      if (data.status) setDtStatus(data.status);
      if (data.avatarId) setDtAvatarId(data.avatarId);
      if (data.error) setErrorBanner(data.error);
    } catch {}
  };

  const handleUploadDigitalTwinClip = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: "training" | "consent"
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDtUploading(kind);
    setErrorBanner("");
    try {
      const folder = tenantId || "shared";
      const ext = file.name.split(".").pop()?.toLowerCase() || "mp4";
      const path = `${folder}/digital-twin/${kind}-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("branding")
        .upload(path, file, {
          contentType: file.type || "video/mp4",
          upsert: true,
        });
      if (upErr) throw upErr;
      const { data: pub } = supabase.storage.from("branding").getPublicUrl(path);
      if (kind === "training") setDtTrainingUrl(pub.publicUrl);
      else setDtConsentUrl(pub.publicUrl);
      setStatusBanner(`Uploaded ${kind === "training" ? "training footage" : "consent clip"}!`);
    } catch (err: any) {
      setErrorBanner(err?.message || "Video upload failed.");
    } finally {
      setDtUploading(null);
      e.target.value = "";
    }
  };

  const handleSubmitDigitalTwin = async () => {
    if (!dtTrainingUrl || !dtConsentUrl) {
      setErrorBanner("Upload both your 2-minute training video and 10-second verbal consent video first.");
      return;
    }
    setDtSubmitting(true);
    setErrorBanner("");
    try {
      const res = await fetch("/api/social/heygen/digital-twin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
          avatarName: `${agentName || "Agent"} Digital Twin`,
          trainingVideoUrl: dtTrainingUrl,
          consentVideoUrl: dtConsentUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Digital Twin submission failed.");
      setDtAvatarId(data.avatarId);
      setDtStatus("processing");
      setStatusBanner("Digital Twin submitted to HeyGen! Training usually takes 5-15 minutes.");
    } catch (err: any) {
      setErrorBanner(err?.message || "Failed to create Digital Twin.");
    } finally {
      setDtSubmitting(false);
    }
  };

  const loadVideoJobs = async (checkProcessing = false) => {
    if (!tenantId) return;
    setLoadingVideoJobs(true);
    try {
      const res = await fetch(
        `/api/social/heygen?list=1&tenantId=${encodeURIComponent(tenantId)}`
      );
      const data = await res.json();
      let jobs = Array.isArray(data?.jobs) ? data.jobs : [];

      if (checkProcessing) {
        for (const job of jobs.filter((j: any) => j.status === "processing" && j.heygen_video_id).slice(0, 3)) {
          const id = String(job.heygen_video_id);
          await fetch(`/api/social/heygen?jobId=${encodeURIComponent(id)}`).catch(() => null);
        }
        const res2 = await fetch(
          `/api/social/heygen?list=1&tenantId=${encodeURIComponent(tenantId)}`
        );
        const data2 = await res2.json();
        if (Array.isArray(data2?.jobs)) jobs = data2.jobs;
      }

      setVideoJobs(jobs);
    } catch {} finally {
      setLoadingVideoJobs(false);
    }
  };

  useEffect(() => {
    const hasProcessing = videoJobs.some((j: any) => j?.status === "processing");
    if (!hasProcessing) return;
    const tickTimer = setInterval(() => setRenderTickNow(Date.now()), 2000);
    const pollTimer = setInterval(() => {
      loadVideoJobs(true);
    }, 8000);
    return () => {
      clearInterval(tickTimer);
      clearInterval(pollTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoJobs]);

  const isUnlimited = Boolean(initialTenant?.is_unlimited);
  const aiVideoCredits = Number(initialTenant?.ai_video_credits || 0);
  const rawPlanTier = String(initialTenant?.plan_tier || "").toLowerCase();
  const rawSubStatus = String(initialTenant?.subscription_status || "").toLowerCase();
  const tierDefaultVideoCap =
    rawSubStatus === "trialing"
      ? 1
      : rawPlanTier.includes("white") || rawPlanTier.includes("enterprise") || rawPlanTier.includes("broker")
      ? 25
      : rawPlanTier.includes("pro") || rawPlanTier.includes("team")
      ? 10
      : 3;
  const monthlyVideoLimit = Number(initialTenant?.monthly_video_limit ?? tierDefaultVideoCap);

  const [upcomingAutoQueue, setUpcomingAutoQueue] = useState<any[]>([]);
  const [loadingAutoQueue, setLoadingAutoQueue] = useState(false);
  const [forcingAutoPost, setForcingAutoPost] = useState(false);
  const [queueExpanded, setQueueExpanded] = useState(false);
  const [recentPostsExpanded, setRecentPostsExpanded] = useState(false);

  const handleDeleteQueuedItem = async (itemId: string) => {
    setUpcomingAutoQueue((prev: any[]) => prev.filter((i: any) => i.id !== itemId));
    if (!String(itemId).startsWith("next-")) {
      await fetch("/api/social/post/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postId: itemId, tenantId }),
      }).catch(() => {});
    }
  };

  const handleDeleteRecentPost = async (postId: string) => {
    setRecentPosts((prev: any[]) => prev.filter((p: any) => p.id !== postId));
    await fetch("/api/social/post/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ postId, tenantId }),
    }).catch(() => {});
  };

  const loadUpcomingAutoQueue = async () => {
    if (!tenantId) return;
    setLoadingAutoQueue(true);
    try {
      const res = await fetch(
        `/api/cron/social-autopost?preview=1&tenantId=${encodeURIComponent(tenantId)}`,
        { cache: "no-store" }
      );
      const data = await res.json().catch(() => ({}));
      if (Array.isArray(data?.upcomingQueue)) {
        setUpcomingAutoQueue(data.upcomingQueue);
      }
    } finally {
      setLoadingAutoQueue(false);
    }
  };

  const handleForceNextAutoRotation = async () => {
    if (!tenantId || forcingAutoPost) return;
    setForcingAutoPost(true);
    setErrorBanner("");
    try {
      const res = await fetch(
        `/api/cron/social-autopost?force=1&tenantId=${encodeURIComponent(tenantId)}`,
        { cache: "no-store" }
      );
      const data = await res.json().catch(() => ({}));
      const okCount = Array.isArray(data?.results)
        ? data.results.filter((r: any) => r.ok).length
        : 0;
      const failItem = Array.isArray(data?.results)
        ? data.results.find((r: any) => !r.ok && r.detail)
        : null;
      if (okCount > 0) {
        setStatusBanner(
          `Auto-Posted ${okCount} queued post(s) across your connected channels! Refreshing history...`
        );
      } else if (failItem) {
        setErrorBanner(`Auto-Post notice (${failItem.platform}): ${failItem.detail}`);
      } else {
        setStatusBanner("Checked auto-post rotation queue (verify desired channels & videos are enabled).");
      }
      await loadUpcomingAutoQueue();
    } finally {
      setForcingAutoPost(false);
    }
  };

  // Trigger due scheduled posts & load Up Next Auto-Post Queue preview when Social Studio opens
  useEffect(() => {
    if (!tenantId) return;
    fetch(`/api/cron/social-autopost?tenantId=${encodeURIComponent(tenantId)}`, {
      cache: "no-store",
    })
      .then(() => loadUpcomingAutoQueue())
      .catch(() => loadUpcomingAutoQueue());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId, autoPostVideoIds.length, autoPostMasterOn]);
  const canUseHeyGen = isUnlimited || aiVideoCredits > 0;

  const [savingAutoRules, setSavingAutoRules] = useState(false);
  const [autoPostStartHour, setAutoPostStartHour] = useState<number>(Number(initialTenant?.mainline_config?.social_autopost?.start_hour ?? 9));
  const [autoPostEndHour, setAutoPostEndHour] = useState<number>(Number(initialTenant?.mainline_config?.social_autopost?.end_hour ?? 19));
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [tiktokCreatorInfo, setTiktokCreatorInfo] = useState<{
    creator_nickname: string;
    creator_username: string;
    privacy_level_options: string[];
    comment_disabled: boolean;
    duet_disabled: boolean;
    stitch_disabled: boolean;
    max_video_post_duration_sec: number;
  } | null>(null);
  const [tiktokPrivacy, setTiktokPrivacy] = useState("");
  const [tiktokAllowComment, setTiktokAllowComment] = useState(false);
  const [tiktokAllowDuet, setTiktokAllowDuet] = useState(false);
  const [tiktokAllowStitch, setTiktokAllowStitch] = useState(false);
  const [tiktokCommercial, setTiktokCommercial] = useState(false);
  const [tiktokBrandOrganic, setTiktokBrandOrganic] = useState(false);
  const [tiktokBrandedContent, setTiktokBrandedContent] = useState(false);

  useEffect(() => {
    if (!platforms.tiktok || !hasTikTok || !tenantId || tiktokCreatorInfo) return;
    fetch(`/api/social/tiktok/creator-info?tenantId=${encodeURIComponent(tenantId)}`)
      .then((r) => r.json())
      .then((d) => {
        if (d?.connected) setTiktokCreatorInfo(d);
      })
      .catch(() => {});
  }, [platforms.tiktok, hasTikTok, tenantId, tiktokCreatorInfo]);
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

  const visibleTips = useMemo(() => {
    const unposted = TIPS_LIBRARY.filter((t) => !postedTipIds.includes(t.id));
    const pool = unposted.length >= 6 ? unposted : [...TIPS_LIBRARY];
    const start = tipPageOffset % pool.length;
    const rotated = [...pool.slice(start), ...pool.slice(0, start)];
    return rotated.slice(0, 6);
  }, [postedTipIds, tipPageOffset]);

  const buildBrandedGraphicUrl = (params: {
    id: string;
    title: string;
    body: string;
    color: string;
    bgImage: string;
    badge: string;
  }) => {
    const url = new URL(`${origin}/api/social/render-card`);
    url.searchParams.set("id", params.id);
    url.searchParams.set("title", params.title);
    url.searchParams.set("body", params.body);
    url.searchParams.set("badge", params.badge);
    url.searchParams.set("bgImage", params.bgImage);
    url.searchParams.set("brandColor", params.color);
    url.searchParams.set("agentName", agentName);
    url.searchParams.set("brokerage", brokerage);
    if (phone) url.searchParams.set("phone", phone);
    if (agentHeadshot) url.searchParams.set("headshotUrl", agentHeadshot);
    return url.toString();
  };

  const handleListingSelect = (id: string) => {
    setSelectedListingId(id);
    setActiveTipId(null);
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

  const buildExtendedThemeCaption = (targetTheme: SocialPostTheme, listingObj: any) => {
    if (
      targetTheme === "For Sale" ||
      targetTheme === "Pending" ||
      targetTheme === "Non-MLS Listing"
    ) {
      const addr = String(listingObj?.address || localCity || "Jacksonville, FL").trim();
      const priceTxt = listingObj?.price ? `$${Number(listingObj.price).toLocaleString()}` : "";
      const specsTxt = [
        listingObj?.beds ? `\uD83D\uDECF\uFE0F ${listingObj.beds} Beds` : "",
        listingObj?.baths ? `\uD83D\uDEC1 ${listingObj.baths} Baths` : "",
        listingObj?.sqft ? `\uD83D\uDCD0 ${Number(listingObj.sqft).toLocaleString()} SqFt` : "",
      ]
        .filter(Boolean)
        .join("  \u2022  ");
      const linkUrl = listingObj
        ? `${origin}/p/${listingObj.slug || listingObj.id}`
        : valuationLink;
      const courtesyExtra = listingObj ? extractListingCourtesyLine(listingObj, brokerage) : null;
      const footer = [
        formatAgentBrandFooter({ agentName, brokerageName: brokerage, phone }),
        courtesyExtra,
      ]
        .filter(Boolean)
        .join("\n");

      const headerLine =
        targetTheme === "For Sale"
          ? `\uD83C\uDFE1 FOR SALE: ${addr}${priceTxt ? ` \u2014 ${priceTxt}` : ""}`
          : targetTheme === "Pending"
          ? `\u23F3 PENDING SALE: ${addr}${priceTxt ? ` (${priceTxt})` : ""}`
          : `\uD83D\uDD11 NON-MLS EXCLUSIVE: ${addr}${priceTxt ? ` \u2014 ${priceTxt}` : ""}`;

      const bodyLine =
        targetTheme === "For Sale"
          ? "Bright, move-in-ready layout in a sought-after location. Reach out for full details or to schedule a private tour!"
          : targetTheme === "Pending"
          ? "Officially Pending! Qualified buyers are still actively looking in this neighborhood \u2014 message me if you're curious what your home could sell for right now."
          : "Private off-market / Non-MLS opportunity you won't see on the public portals yet. Call or message me directly for private details and showing access!";

      const ctaLabel =
        targetTheme === "Pending"
          ? "\uD83D\uDC49 Check your home's updated neighborhood value or see property details:"
          : "\uD83D\uDC49 View photos, specs & request private tour info:";

      return [headerLine, specsTxt, "", bodyLine, "", ctaLabel, linkUrl, "", footer]
        .filter((line, idx, arr) => line !== "" || (arr[idx - 1] !== "" && idx > 0))
        .join("\n")
        .trim();
    }

    return buildSocialCaption({
      theme: targetTheme,
      listing: listingObj,
      agentName,
      brokerage,
      phone,
      tenantId,
      origin,
    });
  };

  const handleThemeSelect = (nextTheme: SocialPostTheme) => {
    setPostTheme(nextTheme);
    setActiveTipId(null);
    setCaption(buildExtendedThemeCaption(nextTheme, selectedListing));
    const themeToVideoMap: Partial<Record<SocialPostTheme, VideoTemplateId>> = {
      "Just Listed": "listing_just_listed",
      "For Sale": "listing_for_sale",
      "Non-MLS Listing": "listing_non_mls",
      "Open House": "listing_open_house",
      "Price Reduced": "listing_price_drop",
      "Pending": "listing_pending",
      "Under Contract": "listing_under_contract",
      "Just Sold": "listing_just_sold",
      "Home Valuation": "seller_home_valuation",
    };
    const mappedVid = themeToVideoMap[nextTheme];
    if (mappedVid) setVideoTemplateId(mappedVid);
  };

  const handleLoadLibraryPost = (item: {
    id: string;
    title: string;
    subtitle: string;
    body: string;
    color: string;
    bgImage: string;
    badge: string;
    isTip?: boolean;
  }) => {
    setPostTheme("Custom Update");
    setActiveTipId(item.isTip ? item.id : null);
    setCaption(
      `${item.body}\n\n${valuationLink}\n\n${agentName} • ${brokerage}${
        phone ? ` • ${phone}` : ""
      }`
    );
    const graphicUrl = buildBrandedGraphicUrl({
      id: item.id,
      title: item.title,
      body: item.subtitle,
      color: item.color,
      bgImage: item.bgImage,
      badge: item.badge,
    });
    setMediaUrl(graphicUrl);
    setStatusBanner(
      `Loaded "${item.title}" with an HD branded graphic into your post editor!`
    );
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleLoadVideoPost = (item: {
    id: string;
    title: string;
    videoUrl: string;
    caption: string;
  }) => {
    setPostTheme("Custom Update");
    setActiveTipId(null);
    setCaption(
      `${item.caption}\n\n${valuationLink}\n\n${agentName} • ${brokerage}${
        phone ? ` • ${phone}` : ""
      }`
    );
    setMediaUrl(item.videoUrl);
    setPlatforms((prev) => ({
      ...prev,
      tiktok: true,
      youtube: true,
      instagram: true,
      facebook: true,
    }));
    setStatusBanner(
      `Loaded "${item.title}" HD vertical MP4 — TikTok, YouTube Shorts, Reels & Facebook enabled!`
    );
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const renderLocalSpotlightVideo = async (data: any): Promise<string | null> => {
    try {
      const rawImgs: string[] = Array.isArray(data?.sceneImages) && data.sceneImages.length > 0
        ? data.sceneImages
        : [data?.bgImage].filter(Boolean);
      const loadViaProxy = (u: string) =>
        new Promise<HTMLImageElement | null>((resolve) => {
          const img = new Image();
          img.crossOrigin = "anonymous";
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = `/api/social/image-proxy?url=${encodeURIComponent(u)}`;
        });
      const loadedImgs = (await Promise.all(rawImgs.slice(0, 5).map(loadViaProxy))).filter(
        Boolean
      ) as HTMLImageElement[];
      if (loadedImgs.length === 0) return null;

      const spots: Array<{ name: string; areaLabel: string; detail: string }> =
        Array.isArray(data?.spots) && data.spots.length > 0
          ? data.spots.slice(0, 5)
          : [{ name: data?.topic || localTopic, areaLabel: localCity, detail: "Local Guide" }];

      const W = 720;
      const H = 1280;
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d")!;

      const mimeType = MediaRecorder.isTypeSupported("video/mp4;codecs=avc1")
        ? "video/mp4;codecs=avc1"
        : MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
        ? "video/webm;codecs=vp9"
        : "video/webm";

      const stream = canvas.captureStream(30);
      const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3_500_000 });
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
      const done = new Promise<Blob>((resolve) => {
        rec.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
      });

      const wrapText = (text: string, x: number, y: number, maxW: number, lineH: number, maxLines = 3) => {
        const words = text.split(/\s+/);
        let line = "";
        let linesDrawn = 0;
        for (let n = 0; n < words.length; n++) {
          const test = line ? `${line} ${words[n]}` : words[n];
          if (ctx.measureText(test).width > maxW && line) {
            ctx.fillText(line, x, y + linesDrawn * lineH);
            linesDrawn++;
            line = words[n];
            if (linesDrawn >= maxLines - 1) break;
          } else {
            line = test;
          }
        }
        if (line && linesDrawn < maxLines) {
          ctx.fillText(line, x, y + linesDrawn * lineH);
        }
      };

      const secPerSlide = 3.0;
      const totalSlides = spots.length;
      const totalMs = totalSlides * secPerSlide * 1000;

      rec.start();
      const start = performance.now();
      while (true) {
        const elapsed = performance.now() - start;
        if (elapsed >= totalMs) break;
        const idx = Math.min(totalSlides - 1, Math.floor(elapsed / (secPerSlide * 1000)));
        const slideT = ((elapsed % (secPerSlide * 1000)) / (secPerSlide * 1000));
        const img = loadedImgs[idx % loadedImgs.length];
        const spot = spots[idx];

        const zoom = 1.04 + slideT * 0.1;
        const scale = Math.max(W / img.width, H / img.height) * zoom;
        const dw = img.width * scale;
        const dh = img.height * scale;
        const dx = (W - dw) / 2 + (idx % 2 === 0 ? 1 : -1) * Math.max(0, (dw - W) * 0.25) * (slideT - 0.5);
        const dy = (H - dh) / 2;

        ctx.fillStyle = "#0b0f17";
        ctx.fillRect(0, 0, W, H);
        ctx.drawImage(img, dx, dy, dw, dh);

        const grad = ctx.createLinearGradient(0, 0, 0, H);
        grad.addColorStop(0, "rgba(0,0,0,0.72)");
        grad.addColorStop(0.45, "rgba(0,0,0,0.22)");
        grad.addColorStop(1, "rgba(0,0,0,0.88)");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);

        // Top Citywide Badge + Topic Title
        ctx.fillStyle = "#10b981";
        ctx.beginPath();
        ctx.roundRect(40, 56, 360, 50, 14);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 22px sans-serif";
        ctx.fillText(`LOCAL SPOTLIGHT • ${(localCity || "CITYWIDE").toUpperCase()}`.slice(0, 30), 58, 88);

        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 34px sans-serif";
        wrapText(String(data?.topic || localTopic), 42, 152, W - 84, 42, 2);

        // Center-Lower Spot Highlight Card (Shows neighborhood region across the city!)
        ctx.fillStyle = "rgba(15,23,42,0.88)";
        ctx.beginPath();
        ctx.roundRect(36, H - 420, W - 72, 215, 22);
        ctx.fill();
        ctx.strokeStyle = "rgba(52,211,153,0.5)";
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = "#34d399";
        ctx.font = "bold 22px sans-serif";
        ctx.fillText(`#${idx + 1}  •  ${spot.areaLabel.toUpperCase()}`.slice(0, 42), 62, H - 374);

        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 32px sans-serif";
        wrapText(spot.name, 62, H - 330, W - 124, 38, 2);

        ctx.fillStyle = "#cbd5e1";
        ctx.font = "500 23px sans-serif";
        wrapText(spot.detail, 62, H - 246, W - 124, 30, 2);

        // Bottom Agent Attribution Footer
        ctx.fillStyle = "rgba(15,23,42,0.92)";
        ctx.beginPath();
        ctx.roundRect(36, H - 172, W - 72, 112, 18);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 26px sans-serif";
        ctx.fillText(agentName, 62, H - 124);
        ctx.fillStyle = "#38bdf8";
        ctx.font = "600 21px sans-serif";
        ctx.fillText(`${brokerage}${phone ? `  •  ${phone}` : ""}`.slice(0, 46), 62, H - 86);

        await new Promise((r) => setTimeout(r, 1000 / 30));
      }

      rec.stop();
      const blob = await done;
      const supabaseClient = createClient();
      const ext = mimeType.includes("mp4") ? "mp4" : "webm";
      const filePath = `${tenantId}/social-media/local-spotlight-${Date.now()}.${ext}`;
      const { error: upErr } = await supabaseClient.storage
        .from("branding")
        .upload(filePath, blob, { contentType: mimeType, cacheControl: "31536000", upsert: true });
      if (upErr) return null;
      const { data: pub } = supabaseClient.storage.from("branding").getPublicUrl(filePath);
      return pub?.publicUrl || null;
    } catch {
      return null;
    }
  };

  const handleResearchLocalPost = async () => {
    setResearchingLocal(true);
    setErrorBanner("");
    try {
      const res = await fetch("/api/social/local-research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          city: localCity,
          topic: localTopic,
          category: localCategory,
          agentName,
          brokerage,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Research failed.");
      const guideUrl = `${origin}/guide/${tenantId}?topic=what_money_buys&area=${encodeURIComponent(localCity || "Jacksonville, FL")}`;
      setPostTheme("Custom Update");
      setCaption(
        `${data.caption}\n\nGet our free ${localCity} neighborhood & home guide:\n${guideUrl}\n\n${agentName} • ${brokerage}${
          phone ? ` • ${phone}` : ""
        }`
      );
      setStatusBanner(`Found citywide ${localCity} spots — rendering your 9:16 Local Spotlight video...`);
      const generatedVideoUrl = await renderLocalSpotlightVideo(data);
      setMediaUrl(generatedVideoUrl || data.videoUrl);
      setPlatforms((prev) => ({
        ...prev,
        facebook: true,
        instagram: true,
        tiktok: true,
        youtube: true,
      }));
      setStatusBanner(
        `Generated "${data.headline}" with matching vertical B-roll video for ${localCity}!`
      );
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err: any) {
      setErrorBanner(err?.message || "Local research failed.");
    } finally {
      setResearchingLocal(false);
    }
  };

  const getVideoTemplateVars = () => ({
    agentName,
    agentPhone: phone,
    brokerageName: initialTenant?.brokerage || initialTenant?.name || "",
    area: localCity || "Jacksonville, FL",
    address: selectedListing?.address || "",
    price: selectedListing?.price
      ? `$${Number(selectedListing.price).toLocaleString()}`
      : videoPrice,
    monthlyPayment: videoMonthlyPayment,
    beds: selectedListing?.beds ? String(selectedListing.beds) : "",
    baths: selectedListing?.baths ? String(selectedListing.baths) : "",
    description: selectedListing?.description || "",
    openHouseDate: videoOpenHouseDate,
    mythTopic: videoMythTopic,
    ctaKeyword: videoCtaKeyword,
    customPrompt: customVideoPrompt,
    approvedScript: approvedVideoScript,
  });

  const [approvedVideoScript, setApprovedVideoScript] = useState<string>("");
  const [isVideoScriptApproved, setIsVideoScriptApproved] = useState<boolean>(true);
  const [generatingScriptPreview, setGeneratingScriptPreview] = useState<boolean>(false);

  // Auto-populate Step 1 HeyGen Prompt & Step 2 Spoken Script whenever template, listing, or language changes
  useEffect(() => {
    const baseVars = {
      agentName,
      brokerageName: brokerage,
      agentPhone: phone,
      area: localCity || "Jacksonville, FL",
      address: selectedListing?.address || "",
      price: selectedListing?.price
        ? `$${Number(selectedListing.price).toLocaleString()}`
        : videoPrice,
      monthlyPayment: videoMonthlyPayment,
      beds: selectedListing?.beds ? String(selectedListing.beds) : "",
      baths: selectedListing?.baths ? String(selectedListing.baths) : "",
    description: selectedListing?.description || "",
      sqft: selectedListing?.sqft
        ? Number(selectedListing.sqft).toLocaleString()
        : "",
      openHouseDate: videoOpenHouseDate,
      mythTopic: videoMythTopic,
      ctaKeyword: videoCtaKeyword,
    };
    const nextPrompt = buildDefaultHeyGenPrompt(videoTemplateId, baseVars);
    setCustomVideoPrompt(nextPrompt);

    const built = buildTemplateScript(videoTemplateId, videoLanguage, {
      ...baseVars,
      customPrompt: nextPrompt,
      approvedScript: "",
    });
    setApprovedVideoScript(built.script);
    setIsVideoScriptApproved(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoTemplateId, selectedListingId, videoLanguage]);

  const handleGenerateSpokenScriptPreview = async () => {
    setGeneratingScriptPreview(true);
    setErrorBanner("");
    try {
      const vars = { ...getVideoTemplateVars(), approvedScript: "" };
      const res = await fetch("/api/social/heygen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate_script",
          tenantId,
          templateId: videoTemplateId,
          language: videoLanguage,
          promptText: customVideoPrompt,
          variables: vars,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.script) {
        setApprovedVideoScript(data.script);
        setIsVideoScriptApproved(true);
        setStatusBanner(
          `Generated spoken script (~${data.estimatedSeconds || 20}s • ${data.wordCount || 48} words). Review & edit on the right, then click Render Video!`
        );
      } else {
        const fallback = buildTemplateScript(videoTemplateId, videoLanguage, vars);
        setApprovedVideoScript(fallback.script);
        setIsVideoScriptApproved(true);
      }
    } catch {
      const fallback = buildTemplateScript(videoTemplateId, videoLanguage, {
        ...getVideoTemplateVars(),
        approvedScript: "",
      });
      setApprovedVideoScript(fallback.script);
      setIsVideoScriptApproved(true);
    } finally {
      setGeneratingScriptPreview(false);
    }
  };

  const handleLoadVideoTemplateScript = () => {
    const built = buildTemplateScript(
      videoTemplateId,
      videoLanguage,
      getVideoTemplateVars()
    );
    const isListingTemplate = videoTemplateId.startsWith("listing_");
    const guideTopic =
      videoTemplateId === "myth_busting"
        ? videoMythTopic
        : videoTemplateId === "what_money_buys"
        ? "what_money_buys"
        : "default";
    const captureUrl =
      isListingTemplate && selectedListing
        ? `${origin}/p/${selectedListing.slug || selectedListing.id}`
        : `${origin}/guide/${tenantId}?topic=${encodeURIComponent(guideTopic)}&area=${encodeURIComponent(localCity || "Jacksonville, FL")}`;
    const courtesyExtra = String(videoTemplateId || "").startsWith("listing_") ? extractListingCourtesyLine(selectedListing, brokerage) : null; const agentFooter = [formatAgentBrandFooter({ agentName, brokerageName: brokerage, phone }), courtesyExtra].filter(Boolean).join("\n");
    setCaption(`${built.script}\n\n${built.ctaText}\n${captureUrl}\n\n${agentFooter}`);
    setStatusBanner(
      `Loaded "${built.title}" (${videoLanguage.toUpperCase()} • ${videoAspectRatio}) into your caption. Edit if needed, then click Render AI Video.`
    );
  };

  const handleGenerateHeyGenVideo = async (useTemplate = false) => {
    if (!canUseHeyGen) {
      setErrorBanner(
        "AI Social Video Studio requires an active plan or AI Video Credits."
      );
      return;
    }
    // Lock matching script + link into the Post Caption box BEFORE rendering so video and caption never mismatch!
    const activeTemplateId = useTemplate ? videoTemplateId : "listing_just_listed";
    if (/\[[^\]]{3,}\]/.test(approvedVideoScript)) {
      setErrorBanner(
        "Fill in the [bracketed] details in Step 1 and click 'Generate Spoken Script' (or replace the [brackets] in Step 2) before rendering your video."
      );
      return;
    }
    const isListingTpl =
      activeTemplateId.startsWith("listing_") ||
      activeTemplateId === "prompt_listing_tour";
    const preBuilt = buildTemplateScript(activeTemplateId, videoLanguage, getVideoTemplateVars());
    const matchedTopic =
      activeTemplateId === "myth_busting"
        ? videoMythTopic
        : activeTemplateId === "what_money_buys"
        ? "what_money_buys"
        : "default";
    const matchedCaptureUrl =
      isListingTpl && selectedListing
        ? `${origin}/p/${selectedListing.slug || selectedListing.id}`
        : `${origin}/guide/${tenantId}?topic=${encodeURIComponent(matchedTopic)}&area=${encodeURIComponent(localCity || "Jacksonville, FL")}`;

    const syncedScriptBody = preBuilt.script;
    const courtesyExtra = String(videoTemplateId || "").startsWith("listing_") ? extractListingCourtesyLine(selectedListing, brokerage) : null; const agentFooter = [formatAgentBrandFooter({ agentName, brokerageName: brokerage, phone }), courtesyExtra].filter(Boolean).join("\n");
    const syncedFullCaption = `${syncedScriptBody}\n\n${preBuilt.ctaText}\n${matchedCaptureUrl}\n\n${agentFooter}`;
    // Keep the post caption & hashtags tied to the property — never overwrite with the spoken avatar script
    if (selectedListing) {
      const looksLikeScript =
        !caption.trim() ||
        (syncedScriptBody.length > 25 && caption.trim().startsWith(syncedScriptBody.slice(0, 35)));
      if (looksLikeScript) {
        setCaption(buildExtendedThemeCaption(postTheme, selectedListing));
      }
    }

    const listingPhotos: string[] = [];
    if (isListingTpl && selectedListing?.id) {
      try {
        const lpRes = await fetch(
          `/api/listings/photos?listingId=${encodeURIComponent(selectedListing.id)}`,
          { cache: "no-store" }
        );
        const lpData = await lpRes.json().catch(() => ({}));
        if (Array.isArray(lpData?.photos)) {
          listingPhotos.push(...lpData.photos);
        }
      } catch {}
    }
    if (isListingTpl && selectedListing) {
      const rawImgs = [
        (selectedListing as any).image_url,
        (selectedListing as any).cover_photo_url,
        ...((Array.isArray((selectedListing as any).photos)
          ? (selectedListing as any).photos
          : []) as string[]),
        ...((Array.isArray((selectedListing as any).gallery_urls)
          ? (selectedListing as any).gallery_urls
          : []) as string[]),
      ];
      for (const u of rawImgs) {
        if (typeof u === "string" && /^https?:\/\//i.test(u) && !listingPhotos.includes(u)) {
          listingPhotos.push(u);
        }
      }
    }

    setGeneratingHeyGen(true);
    setErrorBanner("");
    setStatusBanner(
      `Directing multi-scene ${videoAspectRatio} (${videoLanguage.toUpperCase()}) video with HeyGen Video Agent...`
    );
    try {
      const startRes = await fetch("/api/social/heygen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
          templateId: useTemplate ? videoTemplateId : "listing_just_listed",
          language: videoLanguage,
          aspectRatio: videoAspectRatio,
          variables: {
            ...getVideoTemplateVars(),
            sqft: (selectedListing as any)?.sqft ? String((selectedListing as any).sqft) : "",
            captureUrl:
              videoTemplateId.startsWith("listing_") && selectedListing
                ? `${origin}/p/${selectedListing.slug || selectedListing.id}`
                : `${origin}/guide/${tenantId}?topic=${encodeURIComponent(
                    videoTemplateId === "myth_busting"
                      ? videoMythTopic
                      : videoTemplateId === "what_money_buys"
                      ? "what_money_buys"
                      : "default"
                  )}`,
          },
          avatarLookId: selectedLookId,
          script: syncedScriptBody,
          listingPhotos,
          title: `${agentName} - ${postTheme}`,
        }),
      });
      const startData = await startRes.json();
      if (!startRes.ok) throw new Error(startData.error || "HeyGen Video Agent failed.");
      if (typeof startData.monthlyUsed === "number") {
        setMonthlyVideosUsed(startData.monthlyUsed);
      }

      if (!startData.hasDigitalTwin) {
        setStatusBanner(
          "Building multi-scene video (tip: record a 2-min Digital Twin in HeyGen so your real footage hosts every scene)..."
        );
      }

      let currentVideoId = startData.videoId || "";
      const sessionId = startData.sessionId || "";

      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 5000));
        const qs = currentVideoId
          ? `videoId=${encodeURIComponent(currentVideoId)}&sessionId=${encodeURIComponent(sessionId)}`
          : `sessionId=${encodeURIComponent(sessionId)}`;
        const pollRes = await fetch(`/api/social/heygen?${qs}`);
        const pollData = await pollRes.json();
        if (pollData.videoId) currentVideoId = pollData.videoId;
        if (pollData.status === "completed" && pollData.videoUrl) {
          setMediaUrl(pollData.videoUrl);
          setStatusBanner(
            `Multi-scene AI Video (${videoAspectRatio} • ${videoLanguage.toUpperCase()}) is ready in your preview!`
          );
          return;
        }
        if (pollData.status === "failed") {
          throw new Error(pollData.error || "HeyGen rendering failed.");
        }
      }
      throw new Error("Multi-scene video is still rendering—check back in a minute.");
    } catch (err: any) {
      setErrorBanner(err?.message || "HeyGen generation failed.");
    } finally {
      setGeneratingHeyGen(false);
    }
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
    start_hour?: number;
    end_hour?: number;
    enabled_holidays?: string[];
    enabled_tips?: string[];
    posted_tip_ids?: string[];
    recent_posts?: typeof recentPosts;
    silent?: boolean;
  }) => {
    if (!tenantId) return;
    if (!overrides?.silent) setSavingAutoRules(true);
    setErrorBanner("");
    try {
      const nextMainline = {
        ...(initialTenant?.mainline_config || {}),
        social_autopost: {
          ...(initialTenant?.mainline_config?.social_autopost || {}),
          enabled: overrides?.enabled ?? autoPostMasterOn,
          repost_frequency: overrides?.repost_frequency ?? repostFrequency,
          start_hour: overrides?.start_hour ?? autoPostStartHour,
          end_hour: overrides?.end_hour ?? autoPostEndHour,
          auto_post_new_listings: autoPostNewListings,
          auto_post_price_drops: autoPostPriceDrops,
          auto_post_just_sold: autoPostJustSold,
          enabled_holidays: overrides?.enabled_holidays ?? enabledHolidays,
          enabled_tips: overrides?.enabled_tips ?? enabledTips,
          posted_tip_ids: overrides?.posted_tip_ids ?? postedTipIds,
          recent_posts: overrides?.recent_posts ?? recentPosts,
          updated_at: new Date().toISOString(),
        },
      };

      const { error } = await supabase
        .from("tenants")
        .update({ mainline_config: nextMainline })
        .eq("id", tenantId);

      if (error) throw new Error(error.message);
      if (!overrides?.silent) {
        setStatusBanner(
          "Automatic Social Posting & Content Library rules saved!"
        );
      }
    } catch (err: any) {
      if (!overrides?.silent) {
        setErrorBanner(err?.message || "Could not save auto-post settings.");
      }
    } finally {
      if (!overrides?.silent) setSavingAutoRules(false);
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

    if (platforms.tiktok && hasTikTok) {
      if (!tiktokPrivacy) {
        setErrorBanner("Please select a TikTok Privacy Level before publishing.");
        return;
      }
      if (tiktokCommercial && !tiktokBrandOrganic && !tiktokBrandedContent) {
        setErrorBanner("Please select Your Brand or Branded Content for TikTok commercial disclosure.");
        return;
      }
      if (tiktokBrandedContent && tiktokPrivacy === "SELF_ONLY") {
        setErrorBanner("TikTok Branded Content cannot be set to Private (Only Me). Choose Public or Friends.");
        return;
      }
    }

    const finalCaption = appendCourtesyIfBorrowed(
      caption.trim(),
      selectedListing
    );

    setPublishing(true);
    try {
      const res = await fetch("/api/social/post", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
          listingId: selectedListing?.id || null,
          caption: finalCaption,
          imageUrl: mediaUrl || null,
          videoUrl: isVideoUrl(mediaUrl) ? mediaUrl : null,
          mediaType: isVideoUrl(mediaUrl) ? "video" : "image",
          platforms: chosenPlatforms,
          repostCount: Number(repostFrequency) || 1,
          transition: postTheme,
          autoFormatPerPlatform: true,
          tiktokSettings: platforms.tiktok ? { privacyLevel: tiktokPrivacy, allowComment: tiktokAllowComment, allowDuet: tiktokAllowDuet, allowStitch: tiktokAllowStitch, commercialContent: tiktokCommercial, brandOrganic: tiktokBrandOrganic, brandedContent: tiktokBrandedContent } : undefined,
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
        caption: finalCaption,
        mediaUrl,
        platforms: chosenPlatforms,
        createdAt: new Date().toISOString(),
      };
      const updatedRecent = [newEntry, ...recentPosts].slice(0, 12);
      setRecentPosts(updatedRecent);

      let updatedPostedTips = postedTipIds;
      if (activeTipId) {
        const nextSet = Array.from(new Set([...postedTipIds, activeTipId]));
        updatedPostedTips =
          nextSet.length >= TIPS_LIBRARY.length ? [] : nextSet;
        setPostedTipIds(updatedPostedTips);
        setActiveTipId(null);
      }

      handleSaveAutoPostRules({
        recent_posts: updatedRecent,
        posted_tip_ids: updatedPostedTips,
        silent: true,
      });

      setStatusBanner(
        `Published your ${postTheme} post to ${chosenPlatforms
          .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
          .join(", ")}!${
          platforms.tiktok
            ? " Your TikTok video is now processing and may take a few minutes to appear on your TikTok profile."
            : ""
        }`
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
            Publish HD photos &amp; vertical MP4 videos, automate listing
            updates, and schedule Holiday, Local Area &amp; Real Estate Tip
            posts across Facebook, Instagram, TikTok, LinkedIn &amp; YouTube
            Shorts
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
              Post Template (Auto-writes caption, full details &amp; tour link)
            </label>
            <select
              value={postTheme}
              onChange={(e) => handleThemeSelect(e.target.value as SocialPostTheme)}
              className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2.5 text-white font-semibold outline-none focus:border-emerald-500 cursor-pointer"
            >
              <optgroup label="Active &amp; Off-Market Listings">
                <option value="Just Listed">Just Listed</option>
                <option value="For Sale">For Sale</option>
                <option value="Non-MLS Listing">Non-MLS Listing (Off-Market / Exclusive)</option>
                <option value="Open House">Open House</option>
                <option value="Price Reduced">Price Reduced</option>
              </optgroup>
              <optgroup label="Pending, Contract &amp; Sold">
                <option value="Pending">Pending</option>
                <option value="Under Contract">Under Contract</option>
                <option value="Just Sold">Just Sold</option>
              </optgroup>
              <optgroup label="Lead Generation &amp; General">
                <option value="Home Valuation">Home Valuation (Seller Lead Hook)</option>
                <option value="Custom Update">Custom Update</option>
              </optgroup>
            </select>
          </div>

          <div className="bg-[#111315] border border-gray-800 rounded-xl p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-semibold text-gray-200">
                  Post Media (HD Photo or MP4 Video)
                </div>
                <div className="text-[11px] text-gray-400">
                  Upload media, generate a free panning listing walkthrough, or
                  create an AI Talking Headshot video
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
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
                <button
                  type="button"
                  onClick={() => setShowPanningModal(true)}
                  className="px-3 py-1.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-sky-300 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Film size={13} />
                  <span>Panning Walkthrough</span>
                </button>
                <button
                  type="button"
                  disabled={generatingHeyGen}
                  onClick={() => {
                    const next = !showVideoStudio;
                    setShowVideoStudio(next);
                    if (next) loadVideoJobs(true);
                  }}
                  className={`px-3 py-1.5 rounded-lg border font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    canUseHeyGen
                      ? "bg-purple-600/20 hover:bg-purple-600/30 border-purple-500/40 text-purple-200"
                      : "bg-gray-800/80 border-gray-700 text-gray-400"
                  }`}
                >
                  {generatingHeyGen ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : canUseHeyGen ? (
                    <Sparkles size={13} />
                  ) : (
                    <Lock size={13} />
                  )}
                  <span>
                    {generatingHeyGen
                      ? "Rendering AI Video..."
                      : canUseHeyGen
                      ? "AI Video Studio"
                      : "AI Video Studio (Add-On)"}
                  </span>
                </button>
              </div>
            </div>

            {showVideoStudio && (
              <div className="bg-[#181B1E] border border-purple-500/30 rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-purple-200">
                      Social Lead-Gen Video Studio (Render Once, Post Everywhere)
                    </div>
                    <div className="text-[11px] text-gray-400">
                      3-second hook + burned-in captions + single CTA. Personalized 1:1 videos stay restricted to verified, signed clients.
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const next = !showDigitalTwinModal;
                        setShowDigitalTwinModal(next);
                        if (next) checkDigitalTwinStatus();
                      }}
                      className={`text-[11px] px-2.5 py-1 rounded border font-semibold cursor-pointer ${
                        dtStatus === "completed"
                          ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                          : "bg-sky-500/15 text-sky-300 border-sky-500/40 hover:bg-sky-500/25"
                      }`}
                    >
                      {dtStatus === "completed"
                        ? "Digital Twin Ready"
                        : dtStatus === "processing"
                        ? "Digital Twin Training..."
                        : "Create My Digital Twin"}
                    </button>
                    <span className="text-[11px] px-2 py-0.5 rounded bg-purple-500/15 text-purple-300 border border-purple-500/30 font-semibold">
                      {isUnlimited
                        ? "Founder Unlimited"
                        : `${monthlyVideosUsed ?? 0} / ${monthlyVideoLimit} monthly cap`}
                    </span>
                  </div>
                </div>

                {showDigitalTwinModal && (
                  <div className="bg-[#111315] border border-sky-500/40 rounded-xl p-3 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <div className="font-bold text-sky-200">
                        In-App AI Digital Twin Setup (For You &amp; Your Agents)
                      </div>
                      <button
                        type="button"
                        onClick={checkDigitalTwinStatus}
                        className="text-[11px] text-sky-300 hover:underline cursor-pointer"
                      >
                        Check Status ({dtStatus})
                      </button>
                    </div>
                    <p className="text-[11px] text-gray-400">
                      1) Record a 2-minute waist-up video speaking naturally in a bright room with hand gestures.{" "}
                      2) Record a 10-second verbal consent clip stating: &ldquo;I, {agentName || "your name"}, authorize HeyGen and OperReach to create my AI Digital Twin.&rdquo;
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <label className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#1A1D1F] border border-gray-700 hover:border-sky-500 text-gray-200 cursor-pointer">
                        <input
                          type="file"
                          accept="video/mp4,video/quicktime,video/webm"
                          onChange={(e) => handleUploadDigitalTwinClip(e, "training")}
                          className="hidden"
                        />
                        <span>
                          {dtUploading === "training"
                            ? "Uploading Training Video..."
                            : dtTrainingUrl
                            ? "Training Video Uploaded ✓"
                            : "Upload 2-Min Training MP4/MOV"}
                        </span>
                      </label>
                      <label className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#1A1D1F] border border-gray-700 hover:border-sky-500 text-gray-200 cursor-pointer">
                        <input
                          type="file"
                          accept="video/mp4,video/quicktime,video/webm"
                          onChange={(e) => handleUploadDigitalTwinClip(e, "consent")}
                          className="hidden"
                        />
                        <span>
                          {dtUploading === "consent"
                            ? "Uploading Consent Clip..."
                            : dtConsentUrl
                            ? "Consent Clip Uploaded ✓"
                            : "Upload 10-Sec Consent MP4/MOV"}
                        </span>
                      </label>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] text-gray-500 truncate">
                        {dtAvatarId ? `Avatar ID: ${dtAvatarId}` : "Saved per workspace — no separate HeyGen login needed."}
                      </span>
                      <button
                        type="button"
                        disabled={dtSubmitting || !dtTrainingUrl || !dtConsentUrl}
                        onClick={handleSubmitDigitalTwin}
                        className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-semibold cursor-pointer"
                      >
                        {dtSubmitting ? "Submitting..." : "Submit Digital Twin"}
                      </button>
                    </div>
                    <div className="pt-2 border-t border-gray-800 flex items-center gap-2">
                      <input
                        type="text"
                        value={dtManualId}
                        onChange={(e) => setDtManualId(e.target.value)}
                        placeholder="Or paste an existing HeyGen Avatar ID for this agent..."
                        className="flex-1 bg-[#1A1D1F] border border-gray-700 rounded-lg px-2.5 py-1.5 text-[11px] text-gray-200 focus:outline-none focus:border-sky-500"
                      />
                      <button
                        type="button"
                        disabled={dtSavingId || !dtManualId.trim()}
                        onClick={handleSaveAvatarId}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold cursor-pointer shrink-0"
                      >
                        {dtSavingId ? "Saving..." : "Save Avatar ID"}
                      </button>
                    </div>
                  </div>
                )}

                {!agentHeadshot && (
                  <div className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2">
                    Connect your Agent Headshot in Settings before rendering AI videos.
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-semibold text-purple-200 mb-1">
                    Choose Video Topic &amp; HeyGen Prompt
                  </label>
                  <select
                    value={videoTemplateId}
                    onChange={(e) => {
                      const nextId = e.target.value as any;
                      setVideoTemplateId(nextId);
                      const found = PHASE1_VIDEO_TEMPLATES.find((t) => t.id === nextId);
                      if (found?.defaultCtaKeyword) setVideoCtaKeyword(found.defaultCtaKeyword);
                    }}
                    className="w-full bg-[#111315] border border-purple-500/40 focus:border-purple-400 rounded-lg px-3 py-2 text-xs font-semibold text-white outline-none cursor-pointer"
                  >
                    {Array.from(
                      new Set(
                        PHASE1_VIDEO_TEMPLATES.filter((t) => t.category === "social").map(
                          (t) => t.group || "Video Templates"
                        )
                      )
                    ).map((grp) => (
                      <optgroup key={grp} label={grp}>
                        {PHASE1_VIDEO_TEMPLATES.filter(
                          (t) => t.category === "social" && (t.group || "Video Templates") === grp
                        ).map((tpl) => (
                          <option key={tpl.id} value={tpl.id}>
                            {tpl.name}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {/* LEFT: Step 1 HeyGen Prompt */}
                  <div className="bg-[#111315] border border-purple-500/30 rounded-lg p-2.5 space-y-1.5 flex flex-col">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-semibold text-purple-300">
                        Step 1: HeyGen Prompt (Fill in any [brackets])
                      </label>
                      <button
                        type="button"
                        disabled={generatingScriptPreview}
                        onClick={handleGenerateSpokenScriptPreview}
                        className="px-2.5 py-1 rounded bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-[10px] font-semibold cursor-pointer shrink-0"
                      >
                        {generatingScriptPreview ? "Writing Script..." : "Generate Spoken Script \u2192"}
                      </button>
                    </div>
                    <textarea
                      rows={5}
                      value={customVideoPrompt}
                      onChange={(e) => {
                        setCustomVideoPrompt(e.target.value);
                        setIsVideoScriptApproved(false);
                      }}
                      placeholder="Choose a prompt above or type instructions (numbers, rooms, bio), then click Generate Spoken Script..."
                      className="w-full flex-1 bg-[#181B1E] border border-gray-700 focus:border-purple-400 rounded-lg px-2.5 py-2 text-xs text-gray-100 placeholder-gray-500 outline-none resize-y"
                    />
                    <div className="text-[10px] text-gray-400">
                      Tip: Replace any <span className="text-amber-300">[bracketed]</span> details, then click{" "}
                      <span className="text-purple-300 font-semibold">Generate Spoken Script</span> to see what your avatar will say.
                    </div>
                  </div>

                  {/* RIGHT: Step 2 Spoken Script Edit & Approval */}
                  <div className="bg-[#111315] border border-emerald-500/30 rounded-lg p-2.5 space-y-1.5 flex flex-col">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-semibold text-emerald-300">
                        Step 2: Spoken Avatar Script (Edit &amp; Approve)
                      </label>
                      <span className="text-[10px] text-gray-400">
                        ~{Math.max(8, Math.round(approvedVideoScript.split(/\s+/).filter(Boolean).length / 2.5))}s spoken
                      </span>
                    </div>
                    <textarea
                      rows={5}
                      value={approvedVideoScript}
                      onChange={(e) => setApprovedVideoScript(e.target.value)}
                      placeholder="Your avatar's exact word-for-word spoken script appears here so you can review or tweak any word before rendering."
                      className="w-full flex-1 bg-[#181B1E] border border-gray-700 focus:border-emerald-400 rounded-lg px-2.5 py-2 text-xs text-white placeholder-gray-500 outline-none resize-y"
                    />
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <label className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-emerald-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isVideoScriptApproved}
                          onChange={(e) => setIsVideoScriptApproved(e.target.checked)}
                        />
                        <span>
                          {isVideoScriptApproved
                            ? "Script Approved for HeyGen Render"
                            : "Check to Approve Script"}
                        </span>
                      </label>
                      <button
                        type="button"
                        onClick={handleLoadVideoTemplateScript}
                        className="text-[10px] text-sky-300 hover:text-white underline cursor-pointer"
                      >
                        Copy Script to Post Caption
                      </button>
                    </div>
                  </div>
                </div>

                <div className="bg-[#111315] border border-gray-800 rounded-lg p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-gray-300">
                      Select Your Avatar Photo Look (Skips Raw Training Videos)
                    </span>
                    <button
                      type="button"
                      onClick={loadHeygenLooks}
                      disabled={loadingLooks}
                      className="text-[10px] text-purple-300 hover:text-white underline cursor-pointer"
                    >
                      {loadingLooks
                        ? "Loading HeyGen looks..."
                        : heygenLooks.length > 0
                        ? `${heygenLooks.length} look(s) found • Refresh`
                        : "Refresh HeyGen Looks"}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedLookId("auto_rotate")}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                        selectedLookId === "auto_rotate"
                          ? "bg-emerald-600 border-emerald-400 text-white"
                          : "bg-[#1A1D21] border-gray-700 text-gray-300 hover:border-gray-500"
                      }`}
                    >
                      🔄 Auto-Rotate Avatar Photos Only
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedLookId("broll_only")}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
                        selectedLookId === "broll_only"
                          ? "bg-emerald-600 border-emerald-400 text-white"
                          : "bg-[#1A1D21] border-gray-700 text-gray-300 hover:border-gray-500"
                      }`}
                    >
                      🎬 100% Dynamic B-Roll + My Cloned Voice
                    </button>
                  </div>
                  {heygenLooks.length > 0 && (
                    <div className="grid grid-cols-3 sm:grid-cols-6 md:grid-cols-7 gap-2 pt-1.5">
                      {heygenLooks.slice(0, 14).map((lk, idx) => {
                        const displayLabel =
                          /^photo avatar$/i.test(lk.name.trim())
                            ? `Pose ${idx + 1}`
                            : lk.name.length > 18
                            ? `${lk.name.slice(0, 18)}…`
                            : lk.name;
                        const active = selectedLookId === lk.id;
                        return (
                          <button
                            key={lk.id}
                            type="button"
                            onClick={() => setSelectedLookId(lk.id)}
                            title={lk.name}
                            className={`group relative rounded-lg overflow-hidden border text-left transition cursor-pointer ${
                              active
                                ? "border-purple-400 ring-2 ring-purple-500/60 bg-purple-950/40"
                                : "border-gray-700 hover:border-gray-500 bg-[#1A1D21]"
                            }`}
                          >
                            {lk.previewUrl ? (
                              <img
                                src={lk.previewUrl}
                                alt={displayLabel}
                                className="w-full h-24 object-cover object-top"
                              />
                            ) : (
                              <div className="w-full h-24 bg-gray-800 flex items-center justify-center text-[10px] text-gray-400">
                                {displayLabel}
                              </div>
                            )}
                            <div className="px-1.5 py-1 text-[10px] font-semibold text-gray-100 truncate bg-black/75">
                              {displayLabel}
                            </div>
                            {active && (
                              <span className="absolute top-1 right-1 px-1.5 py-0.5 rounded bg-purple-600 text-[9px] font-bold text-white shadow">
                                ✓
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <div className="hidden">
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <div className="flex items-center gap-1 bg-[#111315] border border-gray-700 rounded-lg p-1">
                    {(["en", "es"] as const).map((lng) => (
                      <button
                        key={lng}
                        type="button"
                        onClick={() => setVideoLanguage(lng)}
                        className={`flex-1 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                          videoLanguage === lng
                            ? "bg-emerald-600 text-white"
                            : "text-gray-400 hover:text-white"
                        }`}
                      >
                        {lng === "en" ? "English" : "Español"}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center justify-center bg-[#111315] border border-sky-500/30 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-sky-300">
                    Auto-Sized ({videoAspectRatio} for Selected Channels)
                  </div>

                  <label className="flex items-center gap-2 bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-1.5 text-[11px] text-gray-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={videoCaptions}
                      onChange={(e) => setVideoCaptions(e.target.checked)}
                    />
                    <span>Burned-In Captions</span>
                  </label>
                </div>



                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  {videoTemplateId === "what_money_buys" && (
                    <>
                      <input
                        type="text"
                        value={videoPrice}
                        onChange={(e) => setVideoPrice(e.target.value)}
                        placeholder="Target Price (e.g. $375,000)"
                        className="bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-1.5 text-white outline-none"
                      />
                      <input
                        type="text"
                        value={videoMonthlyPayment}
                        onChange={(e) => setVideoMonthlyPayment(e.target.value)}
                        placeholder="Est. Payment (e.g. $2,200/mo)"
                        className="bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-1.5 text-white outline-none"
                      />
                    </>
                  )}
                  {(videoTemplateId === "listing_open_house" || videoTemplateId === "prompt_listing_tour") && (
                    <input
                      type="text"
                      value={videoOpenHouseDate}
                      onChange={(e) => setVideoOpenHouseDate(e.target.value)}
                      placeholder="Open House Date & Time"
                      className="bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-1.5 text-white outline-none sm:col-span-2"
                    />
                  )}
                  {false && videoTemplateId === "myth_busting" && (
                    <select
                      value={videoMythTopic}
                      onChange={(e) => setVideoMythTopic(e.target.value as any)}
                      className="bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-1.5 text-white outline-none sm:col-span-2"
                    >
                      <option value="down_payment">20% Down Payment Myth</option>
                      <option value="credit_score">Perfect Credit Score Myth</option>
                      <option value="seller_mistakes">Top Seller Pre-Listing Mistake</option>
                      <option value="after_offer">What Happens After Offer Accepted</option>
                    </select>
                  )}
                  <input
                    type="text"
                    value={videoCtaKeyword}
                    onChange={(e) => setVideoCtaKeyword(e.target.value)}
                    placeholder="CTA Keyword (e.g. TOUR, LIST)"
                    className="bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-1.5 text-white outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={generatingScriptPreview}
                    onClick={handleGenerateSpokenScriptPreview}
                    className="px-3 py-1.5 rounded-lg bg-[#24282B] hover:bg-gray-800 border border-gray-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {generatingScriptPreview ? "Generating Script..." : "1. Generate Spoken Script"}
                  </button>
                  <button
                    type="button"
                    disabled={generatingHeyGen || !isVideoScriptApproved}
                    onClick={() => handleGenerateHeyGenVideo(true)}
                    className="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {generatingHeyGen ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Sparkles size={13} />
                    )}
                    <span>
                      2. Render Auto-Sized {videoLanguage.toUpperCase()} Video
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={loadingVideoJobs}
                    onClick={() => loadVideoJobs(true)}
                    className="px-3 py-1.5 rounded-lg bg-[#111315] hover:bg-gray-800 border border-gray-700 text-gray-300 text-xs font-semibold cursor-pointer"
                  >
                    {loadingVideoJobs ? "Checking..." : "Refresh Renders"}
                  </button>
                </div>

                {videoJobs.length > 0 && (
                  <div className="pt-2 border-t border-gray-800 space-y-1.5">
                    <div className="text-[11px] font-semibold text-gray-400">
                      Recent AI Renders (click Use in Post when ready)
                    </div>
                    {videoJobs.slice(0, 4).map((job: any) => (
                      <div
                        key={job.id}
                        className="flex items-center justify-between gap-2 bg-[#111315] border border-gray-800 rounded-lg px-2.5 py-1.5 text-[11px]"
                      >
                        <div className="min-w-0 flex-1 text-gray-200">
                          <div className="truncate">
                            <span className="font-semibold">{job.title}</span>{" "}
                            <button
                              type="button"
                              onClick={() => handleRenameVideoJob(job)}
                              className="text-[10px] text-sky-400 hover:text-sky-200 underline mr-1 cursor-pointer"
                              title="Rename this AI render"
                            >
                              Rename
                            </button>
                            <span className="text-gray-500">
                              ({job.aspect_ratio} • {String(job.language || "en").toUpperCase()})
                            </span>
                          </div>
                          {job.status === "failed" && job.error_message && (
                            <div className="text-[10px] text-red-400 truncate" title={job.error_message}>
                              {job.error_message}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {job.status === "completed" && job.video_url ? (
                            <>
                              <label
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border cursor-pointer select-none ${
                                  autoPostVideoIds.includes(String(job.id))
                                    ? "bg-purple-500/20 border-purple-500/40 text-purple-200"
                                    : "bg-[#1A1D21] border-gray-700 text-gray-400 hover:text-gray-200"
                                }`}
                                title="Only checked videos are rotated by the daily Auto-Poster"
                              >
                                <input
                                  type="checkbox"
                                  disabled={togglingJobId === job.id}
                                  checked={autoPostVideoIds.includes(String(job.id))}
                                  onChange={(e) =>
                                    handleToggleAutoPostVideo(String(job.id), e.target.checked)
                                  }
                                  className="accent-purple-500 cursor-pointer"
                                />
                                <span className="text-[10px] font-semibold">Auto-Post</span>
                              </label>
                              <button
                                type="button"
                                onClick={() => {
                                  setMediaUrl(job.video_url);
                                  const matchedJobListing =
                                    initialListings.find((l) => l.id === job.listing_id) ||
                                    initialListings.find((l) =>
                                      l.address &&
                                      `${job.title || ""} ${job.script || ""}`
                                        .toLowerCase()
                                        .includes(String(l.address).split(",")[0].toLowerCase().trim())
                                    ) ||
                                    selectedListing;
                                  if (matchedJobListing?.id) setSelectedListingId(matchedJobListing.id);
                                  const brandLine = formatAgentBrandFooter({
                                    agentName,
                                    brokerageName: brokerage,
                                    phone,
                                  });
                                  const courtesyLine = matchedJobListing
                                    ? extractListingCourtesyLine(matchedJobListing, brokerage)
                                    : null;
                                  const rawSaved = [
                                    String(job.script || "").trim(),
                                    String(job.cta_text || "").trim(),
                                  ]
                                    .filter(Boolean)
                                    .join("\n\n");
                                  const withFooter = [
                                    rawSaved,
                                    brandLine && !rawSaved.toLowerCase().includes(agentName.toLowerCase()) ? brandLine : "",
                                    courtesyLine && !/listing courtesy of/i.test(rawSaved) ? courtesyLine : "",
                                  ]
                                    .filter(Boolean)
                                    .join("\n\n");
                                  const jobListing = job.listing_id
                                    ? initialListings.find((l: any) => l.id === job.listing_id) || selectedListing
                                    : selectedListing;
                                  if (jobListing) {
                                    setCaption(buildExtendedThemeCaption(postTheme, jobListing));
                                    setStatusBanner(
                                      `Loaded "${job.title}" into your post preview with matching property caption & hashtags!`
                                    );
                                  } else if (!caption.trim() && withFooter) {
                                    setCaption(withFooter);
                                    setStatusBanner(
                                      `Loaded "${job.title}" into your post preview!`
                                    );
                                  } else {
                                    setStatusBanner(
                                      `Loaded "${job.title}" into your post preview (kept your current caption).`
                                    );
                                  }
                                }}
                                className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                              >
                                Use in Post
                              </button>
                            </>
                          ) : (
                            <span
                              className={`px-2 py-0.5 rounded font-semibold ${
                                job.status === "failed"
                                  ? "bg-red-500/15 text-red-400"
                                  : "bg-amber-500/15 text-amber-300"
                              }`}
                            >
                              {job.status === "processing"
                                ? (() => {
                                    const est = estimateJobProgress(job);
                                    return `⏳ ${est.pct}% • ${est.stageLabel}`;
                                  })()
                                : job.status}
                            </span>
                          )}
                          <button
                            type="button"
                            disabled={deletingJobId === job.id}
                            onClick={() => handleDeleteVideoJob(job)}
                            className="px-2 py-0.5 rounded bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-300 text-[10px] font-semibold cursor-pointer"
                            title="Delete this render so it is removed from the list and never auto-posted"
                          >
                            {deletingJobId === job.id ? "..." : "Delete"}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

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

          <div>
            <label className="block text-gray-400 mb-1.5">
              Destinations to Publish (Auto-Formatted to Each Platform&apos;s
              Native Size)
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {[
                { key: "facebook", label: "Facebook", ratio: "16:9 / 1:1", ready: hasFacebook },
                { key: "instagram", label: "Instagram", ratio: "4:5 / 9:16", ready: hasInstagram },
                { key: "tiktok", label: "TikTok", ratio: "9:16 Vertical", ready: hasTikTok },
                { key: "linkedin", label: "LinkedIn", ratio: "1.91:1 Feed", ready: hasLinkedin },
                { key: "youtube", label: "YT Shorts", ratio: "9:16 Shorts", ready: hasYoutube },
              ].map((p) => {
                const checked = Boolean(platforms[p.key as keyof typeof platforms]);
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
                    <div className="text-[9px] text-gray-400 mt-0.5">{p.ratio}</div>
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

                          {platforms.tiktok && hasTikTok && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-4 space-y-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">TikTok Direct Post Settings</p>
                        <p className="text-xs text-slate-600">
                          Posting as{" "}
                          <span className="font-semibold text-slate-900">
                            {tiktokCreatorInfo?.creator_nickname || "Connected TikTok Account"}
                          </span>
                          {tiktokCreatorInfo?.creator_username ? ` (@${tiktokCreatorInfo.creator_username})` : ""}
                        </p>
                      </div>
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                        Max {Math.round((tiktokCreatorInfo?.max_video_post_duration_sec || 600) / 60)} min
                      </span>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Who can view this video (Privacy Level) *
                      </label>
                      <select
                        value={tiktokPrivacy}
                        onChange={(e) => setTiktokPrivacy(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      >
                        <option value="">-- Select privacy level --</option>
                        {(tiktokCreatorInfo?.privacy_level_options || ["PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS", "SELF_ONLY"]).map((opt) => (
                          <option
                            key={opt}
                            value={opt}
                            disabled={opt === "SELF_ONLY" && tiktokBrandedContent}
                          >
                            {opt === "PUBLIC_TO_EVERYONE"
                              ? "Public (Everyone)"
                              : opt === "MUTUAL_FOLLOW_FRIENDS"
                              ? "Friends (Mutual Followers)"
                              : opt === "FOLLOWER_OF_CREATOR"
                              ? "Followers"
                              : "Private (Only Me)"}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <p className="text-xs font-semibold text-slate-700 mb-1.5">Allow users to:</p>
                      <div className="flex flex-wrap gap-4 text-xs text-slate-800">
                        <label className="inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={tiktokAllowComment}
                            disabled={Boolean(tiktokCreatorInfo?.comment_disabled)}
                            onChange={(e) => setTiktokAllowComment(e.target.checked)}
                          />
                          Comment
                        </label>
                        <label className="inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={tiktokAllowDuet}
                            disabled={Boolean(tiktokCreatorInfo?.duet_disabled)}
                            onChange={(e) => setTiktokAllowDuet(e.target.checked)}
                          />
                          Duet
                        </label>
                        <label className="inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={tiktokAllowStitch}
                            disabled={Boolean(tiktokCreatorInfo?.stitch_disabled)}
                            onChange={(e) => setTiktokAllowStitch(e.target.checked)}
                          />
                          Stitch
                        </label>
                      </div>
                    </div>

                    <div className="border-t border-slate-200 pt-2.5 space-y-2">
                      <label className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                        <span>Disclose video content (Commercial Content)</span>
                        <input
                          type="checkbox"
                          checked={tiktokCommercial}
                          onChange={(e) => {
                            setTiktokCommercial(e.target.checked);
                            if (!e.target.checked) {
                              setTiktokBrandOrganic(false);
                              setTiktokBrandedContent(false);
                            }
                          }}
                        />
                      </label>
                      {tiktokCommercial && (
                        <div className="pl-2 space-y-1.5 text-xs text-slate-700">
                          <label className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={tiktokBrandOrganic}
                              onChange={(e) => setTiktokBrandOrganic(e.target.checked)}
                            />
                            Your Brand (promoting yourself or your own business)
                          </label>
                          <label className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={tiktokBrandedContent}
                              onChange={(e) => {
                                setTiktokBrandedContent(e.target.checked);
                                if (e.target.checked && tiktokPrivacy === "SELF_ONLY") {
                                  setTiktokPrivacy("");
                                }
                              }}
                            />
                            Branded Content (paid partnership with a third party)
                          </label>
                          {tiktokBrandedContent ? (
                            <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
                              Your video will be labeled as <strong>&ldquo;Paid partnership&rdquo;</strong>.
                            </p>
                          ) : tiktokBrandOrganic ? (
                            <p className="text-[11px] text-sky-700 bg-sky-50 border border-sky-200 rounded px-2.5 py-1.5">
                              Your video will be labeled as <strong>&ldquo;Promotional content&rdquo;</strong>.
                            </p>
                          ) : (
                            <p className="text-[11px] text-red-600">
                              You need to indicate if your content promotes yourself, a third party, or both.
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    <p className="text-[11px] text-slate-600 leading-relaxed border-t border-slate-200 pt-2">
                      By posting, you agree to TikTok&apos;s{" "}
                      {tiktokBrandedContent ? (
                        <>
                          <a href="https://www.tiktok.com/legal/page/global/bc-policy/en" target="_blank" rel="noreferrer" className="underline">
                            Branded Content Policy
                          </a>{" "}
                          and{" "}
                        </>
                      ) : null}
                      <a href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en" target="_blank" rel="noreferrer" className="underline">
                        Music Usage Confirmation
                      </a>
                      .
                    </p>
                  </div>
                )}
<button
            type="submit"
            disabled={
              publishing ||
              (platforms.tiktok &&
                hasTikTok &&
                tiktokCommercial &&
                !tiktokBrandOrganic &&
                !tiktokBrandedContent)
            }
            title={
              platforms.tiktok &&
              hasTikTok &&
              tiktokCommercial &&
              !tiktokBrandOrganic &&
              !tiktokBrandedContent
                ? "Select Your Brand or Branded Content before publishing to TikTok"
                : undefined
            }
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
                <span>View details link</span>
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
                  {initialTenant?.meta_page_name || `${agentName} • ${brokerage}`}
                </div>
                <div className="text-[11px] text-slate-500">Just now • Public</div>
              </div>
            </div>

            <div className="px-3 pb-3 text-xs text-slate-800 whitespace-pre-line leading-relaxed">
              {caption}
            </div>

            <div
              className={`w-full ${
                isVideo ? "aspect-[9/16] max-h-[420px]" : "aspect-square"
              } bg-slate-900 relative overflow-hidden`}
            >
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
                  <span className="text-xs">Upload a photo or MP4 video to preview</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* DONE-FOR-YOU CONTENT LIBRARY */}
      <div className="mb-8 bg-[#24282B] border border-gray-800 rounded-xl p-5 text-white space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-800 pb-3">
          <div>
            <h2 className="text-base font-semibold flex items-center gap-2">
              <BookOpen size={17} className="text-emerald-400" />
              <span>
                Done-For-You Social Library (HD Holidays, Tips, Videos &amp;
                Local Area Research)
              </span>
            </h2>
            <p className="text-xs text-gray-400 mt-0.5">
              Full-bleed HD branded graphics, vertical MP4 clips for TikTok
              &amp; YouTube Shorts, and live AI-researched local guides.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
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
            <button
              type="button"
              onClick={() => setLibraryTab("videos")}
              className={`px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                libraryTab === "videos"
                  ? "bg-emerald-600 text-white"
                  : "bg-[#111315] text-gray-300 border border-gray-700"
              }`}
            >
              <Video size={13} />
              <span>TikTok &amp; YT Shorts ({REELS_SHORTS_LIBRARY.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setLibraryTab("local")}
              className={`px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                libraryTab === "local"
                  ? "bg-emerald-600 text-white"
                  : "bg-[#111315] text-gray-300 border border-gray-700"
              }`}
            >
              <MapPin size={13} />
              <span>Local Area Spotlight (AI)</span>
            </button>
            {libraryTab === "tips" && (
              <button
                type="button"
                onClick={() => setTipPageOffset((prev) => prev + 6)}
                className="px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 bg-[#111315] hover:bg-gray-800 text-sky-300 border border-gray-700 cursor-pointer"
              >
                <RefreshCw size={12} />
                <span>Refresh Tips</span>
              </button>
            )}
          </div>
        </div>

        {libraryTab === "holidays" ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            {HOLIDAY_LIBRARY.map((h) => {
              const active = enabledHolidays.includes(h.id);
              return (
                <div
                  key={h.id}
                  className={`rounded-xl overflow-hidden border flex flex-col justify-between ${
                    active
                      ? "bg-[#181B1D] border-emerald-500/40"
                      : "bg-[#14171A] border-gray-800 opacity-75"
                  }`}
                >
                  <div>
                    <div className="h-36 w-full relative overflow-hidden bg-gray-900">
                      <img
                        src={h.bgImage}
                        alt={h.name}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-full bg-black/70 text-amber-300 border border-amber-500/40 text-[10px] font-semibold">
                        {h.dateLabel}
                      </span>
                    </div>
                    <div className="p-4 space-y-1.5">
                      <div className="font-bold text-white text-sm">{h.name}</div>
                      <p className="text-gray-300 leading-relaxed line-clamp-3">
                        {h.caption}
                      </p>
                    </div>
                  </div>

                  <div className="px-4 pb-4 flex items-center justify-between gap-2 pt-2 border-t border-gray-800">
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
                      onClick={() =>
                        handleLoadLibraryPost({
                          id: h.id,
                          title: h.name,
                          subtitle: h.subtitle,
                          body: h.caption,
                          color: h.color,
                          bgImage: h.bgImage,
                          badge: h.dateLabel,
                        })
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
        ) : libraryTab === "tips" ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            {visibleTips.map((tip) => {
              const active = enabledTips.includes(tip.id);
              return (
                <div
                  key={tip.id}
                  className={`rounded-xl overflow-hidden border flex flex-col justify-between ${
                    active
                      ? "bg-[#181B1D] border-emerald-500/40"
                      : "bg-[#14171A] border-gray-800 opacity-75"
                  }`}
                >
                  <div>
                    <div className="h-36 w-full relative overflow-hidden bg-gray-900">
                      <img
                        src={tip.bgImage}
                        alt={tip.title}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-black/75 text-indigo-300 border border-indigo-500/40 text-[10px] font-semibold">
                        {tip.audience}
                      </span>
                    </div>
                    <div className="p-4 space-y-1.5">
                      <div className="font-bold text-white text-sm">{tip.title}</div>
                      <p className="text-gray-300 line-clamp-4 whitespace-pre-line leading-relaxed">
                        {tip.caption}
                      </p>
                    </div>
                  </div>

                  <div className="px-4 pb-4 flex items-center justify-between gap-2 pt-2 border-t border-gray-800">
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
                      <span>{active ? "In Auto-Queue" : "Add to Auto-Queue"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleLoadLibraryPost({
                          id: tip.id,
                          title: tip.title,
                          subtitle: tip.subtitle,
                          body: tip.caption,
                          color: tip.color,
                          bgImage: tip.bgImage,
                          badge: tip.audience,
                          isTip: true,
                        })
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
        ) : libraryTab === "videos" ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            {REELS_SHORTS_LIBRARY.map((vid) => (
              <div
                key={vid.id}
                className="rounded-xl overflow-hidden border bg-[#181B1D] border-emerald-500/40 flex flex-col justify-between"
              >
                <div>
                  <div className="h-44 w-full relative overflow-hidden bg-black">
                    <img
                      src={vid.thumb}
                      alt={vid.title}
                      loading="lazy"
                      className="w-full h-full object-cover opacity-85"
                    />
                    <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-black/75 text-emerald-300 border border-emerald-500/40 text-[10px] font-semibold">
                      9:16 HD MP4 • {vid.audience}
                    </span>
                  </div>
                  <div className="p-4 space-y-1.5">
                    <div className="font-bold text-white text-sm">{vid.title}</div>
                    <p className="text-gray-300 line-clamp-3 whitespace-pre-line leading-relaxed">
                      {vid.caption}
                    </p>
                  </div>
                </div>

                <div className="px-4 pb-4 flex items-center justify-end pt-2 border-t border-gray-800">
                  <button
                    type="button"
                    onClick={() => handleLoadVideoPost(vid)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                  >
                    Use Video for TikTok &amp; Shorts →
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-[#181B1D] border border-emerald-500/30 rounded-xl p-5 space-y-4 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-gray-400 mb-1">Target City / Area</label>
                <input
                  type="text"
                  value={localCity}
                  onChange={(e) => setLocalCity(e.target.value)}
                  placeholder="e.g. Jacksonville, FL or St. Augustine, FL"
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-gray-400 mb-1">Spotlight Topic</label>
                <input
                  type="text"
                  value={localTopic}
                  onChange={(e) => setLocalTopic(e.target.value)}
                  placeholder="Top 25 Restaurants of the Year"
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-gray-400 mb-1">Video B-Roll Style</label>
                <select
                  value={localCategory}
                  onChange={(e) => setLocalCategory(e.target.value)}
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-emerald-500"
                >
                  <option value="restaurants">Restaurants &amp; Dining</option>
                  <option value="waterfront">Waterfront &amp; Beaches</option>
                  <option value="coffee">Coffee Shops &amp; Cafes</option>
                  <option value="weekend">Neighborhoods &amp; Weekend Life</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                {[
                  "Jacksonville, FL",
                  "St. Augustine, FL",
                  "Ponte Vedra Beach, FL",
                ].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setLocalCity(c)}
                    className="px-2.5 py-1 rounded-full bg-[#111315] border border-gray-700 text-gray-300 hover:border-emerald-500 cursor-pointer"
                  >
                    {c}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={researchingLocal}
                onClick={handleResearchLocalPost}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {researchingLocal ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Sparkles size={14} />
                )}
                <span>
                  {researchingLocal
                    ? "Researching Live Local Spots..."
                    : "Research & Generate Local Video Post"}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="bg-[#24282B] border border-gray-800 rounded-xl p-5 text-white space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <span>⚡ Up Next in Auto-Post Queue ({upcomingAutoQueue.length})</span>
              <span
                className={`text-[10px] px-2 py-0.5 rounded-full font-semibold border ${
                  autoPostMasterOn
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                }`}
              >
                {autoPostMasterOn ? `Auto-Rotation Active (${autoPostStartHour > 12 ? `${autoPostStartHour - 12} PM` : `${autoPostStartHour} AM`} – ${autoPostEndHour > 12 ? `${autoPostEndHour - 12} PM` : `${autoPostEndHour} AM`} ET)` : "Master Auto-Post Paused"}
              </span>
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">
              Rotates checked AI Videos, Active Listings, and &ldquo;In Auto-Queue&rdquo; Tip cards across your enabled channels once every 24h.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#181B1D] border border-gray-700 text-[11px] text-gray-300">
              <span className="text-gray-400">Hours (ET):</span>
              <select
                value={autoPostStartHour}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setAutoPostStartHour(v);
                  handleSaveAutoPostRules({ start_hour: v });
                }}
                className="bg-transparent text-white font-semibold outline-none cursor-pointer"
              >
                {[6,7,8,9,10,11,12].map((h) => (
                  <option key={h} value={h} className="bg-[#181B1D]">{h === 12 ? "12 PM" : `${h} AM`}</option>
                ))}
              </select>
              <span>–</span>
              <select
                value={autoPostEndHour}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setAutoPostEndHour(v);
                  handleSaveAutoPostRules({ end_hour: v });
                }}
                className="bg-transparent text-white font-semibold outline-none cursor-pointer"
              >
                {[15,16,17,18,19,20,21,22,23].map((h) => (
                  <option key={h} value={h} className="bg-[#181B1D]">{h - 12} PM</option>
                ))}
              </select>
            </div>
            <button
              type="button"
              disabled={loadingAutoQueue}
              onClick={loadUpcomingAutoQueue}
              className="px-3 py-1.5 rounded-lg bg-[#181B1D] hover:bg-gray-800 border border-gray-700 text-xs font-semibold text-gray-200 cursor-pointer"
            >
              {loadingAutoQueue ? "Refreshing..." : "Refresh Queue"}
            </button>
            <button
              type="button"
              disabled={forcingAutoPost}
              onClick={handleForceNextAutoRotation}
              className="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer"
            >
              {forcingAutoPost ? "Posting Now..." : "Post Next Rotation Now"}
            </button>
            <button
              type="button"
              onClick={() => setQueueExpanded((v) => !v)}
              className="px-3 py-1.5 rounded-lg bg-[#181B1D] hover:bg-gray-800 border border-gray-700 text-xs font-semibold text-gray-200 cursor-pointer"
            >
              {queueExpanded ? "Hide" : `Expand (${upcomingAutoQueue.length})`}
            </button>
          </div>
        </div>

        {queueExpanded && (upcomingAutoQueue.length === 0 ? (
          <div className="text-xs text-gray-400 bg-[#181B1D] border border-gray-800 rounded-xl p-3.5">
            No channels currently armed for auto-posting. Enable channel switches in Settings → Social Connections or check &ldquo;Auto-Post&rdquo; on a rendered AI video.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            {upcomingAutoQueue.map((item) => (
              <div
                key={item.id}
                className="bg-[#181B1D] border border-gray-800 rounded-xl p-3.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-300 border border-purple-500/30 text-[10px] font-bold uppercase">
                    {String(item.platform || "").replace("_", " ")}
                  </span>
                  <span className="text-[10px] text-sky-300 font-semibold">
                    {item.scheduledFor
                      ? `Next: ${new Date(item.scheduledFor).toLocaleString([], {
                          month: "short",
                          day: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                        })}`
                      : "Needs Approved Video"}
                  </span>
                </div>
                <div className="font-semibold text-gray-100 line-clamp-2">{item.title}</div>
                <div className="text-[10px] text-gray-400">{item.source}</div>
                <div className="pt-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => handleDeleteQueuedItem(item.id)}
                    className="text-[10px] px-2 py-0.5 rounded bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-300 font-semibold cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>

      {recentPosts.length > 0 && (
        <div className="bg-[#24282B] border border-gray-800 rounded-xl p-5 text-white">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">
              Recent Social Posts ({recentPosts.length})
            </h3>
            <button
              type="button"
              onClick={() => setRecentPostsExpanded((v) => !v)}
              className="px-3 py-1 rounded-lg bg-[#181B1D] hover:bg-gray-800 border border-gray-700 text-xs font-semibold text-gray-200 cursor-pointer"
            >
              {recentPostsExpanded ? "Hide" : `Expand (${recentPosts.length})`}
            </button>
          </div>
          {recentPostsExpanded && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs mt-3">
              {recentPosts.map((item) => (
                <div
                  key={item.id}
                  className="bg-[#181B1D] border border-gray-800 rounded-xl p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-semibold">
                      {item.theme}
                    </span>
                    <span className="text-[10px] text-gray-500">
                      {new Date(item.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })}
                    </span>
                  </div>
                  <p className="text-gray-300 line-clamp-3 whitespace-pre-line">
                    {item.caption}
                  </p>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[10px] text-gray-400">
                      Platforms: {item.platforms.join(", ")}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteRecentPost(item.id)}
                      className="text-[10px] px-2 py-0.5 rounded bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-300 font-semibold cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <ListingPanningVideoModal
        open={showPanningModal}
        onClose={() => setShowPanningModal(false)}
        tenantId={tenantId}
        listing={selectedListing}
        agentName={agentName}
        brokerage={brokerage}
        phone={phone}
        logoUrl={initialTenant?.brokerage_logo_url || ""}
        onVideoReady={(url) => {
          setMediaUrl(url);
          setPlatforms((prev) => ({
            ...prev,
            tiktok: true,
            youtube: true,
            instagram: true,
            facebook: true,
          }));
          setStatusBanner("Panning Walkthrough generated & loaded!");
        }}
      />
    </AppShell>
  );
}

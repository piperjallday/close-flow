"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import {
  Plus,
  Pencil,
  Trash2,
  Share2,
  Image as ImageIcon,
  Film,
  Sparkles,
  UploadCloud,
  Power,
  Megaphone,
  MapPin,
  Send,
  CheckCircle2,
  Wrench,
  X,
  Eye,
  Users,
  LayoutGrid,
  Table2,
  ExternalLink,
  Link2,
  Copy,
  Handshake,
  Search,
  Loader2,
  Building2,
  Calendar,
  AlertTriangle,
  ChevronDown,
  Bookmark,
} from "lucide-react";
import AppShell from "../../components/AppShell";
import SocialAutoposterModal from "../../components/SocialAutoposterModal";
import MetaAdLauncherModal from "../../components/MetaAdLauncherModal";
import { createClient } from "../../lib/supabase/client";

const ListingsMap = dynamic(() => import("../../components/ListingsMap"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full bg-[#1A1D1F] rounded-xl flex items-center justify-center text-xs text-gray-500">
      Loading interactive map...
    </div>
  ),
});

const LISTING_STATUSES = [
  "Coming Soon",
  "New Listing",
  "For Sale",
  "Price Reduced",
  "Non-MLS Listing",
  "Pending",
  "Under Contract",
  "Sold",
] as const;

const PROPERTY_TYPES = [
  "Single Family",
  "Condo / Townhome",
  "Multi-Family",
  "Land / Lot",
  "Manufactured / Mobile",
  "Commercial",
] as const;

const FARM_PROPERTY_TYPES = [
  "Single Family Home",
  "Condominium",
  "Townhouse",
  "Mobile / Manufactured Home",
  "Apartment",
] as const;

const FARM_STATUS_OPTIONS = [
  { id: "just_listed", label: "Just Listed" },
  { id: "active", label: "Active" },
] as const;

const AUTOPOST_FREQUENCY_OPTIONS = [
  { value: "1", shortLabel: "1x", fullLabel: "1x (Single Post)" },
  { value: "2", shortLabel: "2x", fullLabel: "2x (2 Scheduled Posts)" },
  { value: "3", shortLabel: "3x", fullLabel: "3x (3 Scheduled Posts)" },
  { value: "5", shortLabel: "5x", fullLabel: "5x (5 Scheduled Posts)" },
  { value: "7", shortLabel: "7x", fullLabel: "7x (Daily for 1 Week)" },
  { value: "12", shortLabel: "12x", fullLabel: "12x (Weekly for 3 Months)" },
] as const;

interface SavedFarmSearch {
  id: string;
  name: string;
  locations: string[];
  propertyTypes: string[];
  statuses: string[];
  minBeds: string;
  minBaths: string;
  minPrice: string;
  maxPrice: string;
  prioritizeOffice: boolean;
  createdAt: string;
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const RESULTS_PER_PAGE = 25;

function normalizeAddrKey(addr: string): string {
  return String(addr || "")
    .toLowerCase()
    .replace(
      /\b(street|st|avenue|ave|road|rd|drive|dr|lane|ln|court|ct|circle|cir|boulevard|blvd|place|pl|terrace|ter|way|trail|trl|parkway|pkwy)\b/g,
      ""
    )
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

function isBuilderPlanStreet(street?: string): boolean {
  const s = String(street || "").trim();
  if (!s) return true;
  if (
    /\b(?:plan|plans|floorplan|floor\s+plan|elevation)\s*$/i.test(s) ||
    /^plan\b/i.test(s) ||
    /\bModel\s+Home\b/i.test(s) ||
    /\bTo\s+Be\s+Built\b/i.test(s)
  ) {
    return true;
  }
  return !/^\d+\s+[A-Za-z0-9]/.test(s);
}

function matchesClientBrokerage(
  courtesyText?: string,
  targetOffice?: string
): boolean {
  if (!courtesyText || !targetOffice) return false;
  const norm = (v: string) =>
    v
      .toLowerCase()
      .replace(/re\s*\/\s*max/g, "remax")
      .replace(/century\s*21/g, "c21")
      .replace(
        /\b(llc|inc|corp|corporation|company|co|pa|plc|pllc|ltd|pv|realty|real\s+estate|brokerage|properties|group|associates|services|mortgage|mtg)\b/g,
        ""
      )
      .replace(/[^a-z0-9]/g, "")
      .trim();

  const a = norm(courtesyText);
  const b = norm(targetOffice);
  if (!a || !b || b.length < 3) return false;
  return a.includes(b) || (a.length >= 4 && b.includes(a));
}

function sanitizeCourtesyText(raw: string): string {
  const cleaned = String(raw || "")
    .replace(/,\s*(active|for sale|new)$/i, "")
    .replace(/^MLS\s*#?[A-Z0-9-]+$/i, "")
    .trim();
  if (/^(active|for sale|new|pending|mls)$/i.test(cleaned)) return "";
  return cleaned;
}

function slugifyListingPath(raw: string): string {
  return String(raw || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 64);
}

function composeFullAddress(
  street: string,
  city?: string,
  state?: string,
  zip?: string
): string {
  let s = String(street || "").trim();
  const c = String(city || "").trim();
  const st = String(state || "").trim().toUpperCase();
  const z = String(zip || "").trim();
  if (!c && !st && !z) return s;

  // If street accidentally already includes ", City, ST ZIP" at the end, strip the old tail before rebuilding
  if (s.includes(",")) {
    s = s.replace(/,\s*[^,]+,\s*[A-Z]{2}(?:\s+\d{5}(?:-\d{4})?)?\s*$/i, "").trim();
    s = s.replace(/,\s*[A-Z]{2}\s+\d{5}(?:-\d{4})?\s*$/i, "").trim();
  }

  const tail = [c, [st, z].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return [s, tail].filter(Boolean).join(", ");
}

function splitFullAddress(full: string): {
  street: string;
  city: string;
  state: string;
  zip: string;
} {
  const clean = String(full || "").trim();
  const parts = clean.split(",").map((p) => p.trim()).filter(Boolean);
  const street = parts[0] || clean;
  const afterStreet = parts.length > 1 ? parts.slice(1).join(", ") : "";

  // Match State + ZIP strictly from the tail after the street address (so 5-digit house numbers like 12301 are ignored)
  const stateZipMatch =
    afterStreet.match(/\b([A-Z]{2})\s+(\d{5}(?:-\d{4})?)\s*$/i) ||
    clean.match(/,\s*([A-Z]{2})\s+(\d{5}(?:-\d{4})?)\s*$/i);

  const tailZipMatches = afterStreet ? Array.from(afterStreet.matchAll(/\b(\d{5}(?:-\d{4})?)\b/g)) : [];
  const lastTailZip = tailZipMatches.length > 0 ? tailZipMatches[tailZipMatches.length - 1][1] : "";

  const stateMatch =
    stateZipMatch?.[1] ||
    afterStreet.match(/\b([A-Z]{2})\b/i)?.[1] ||
    clean.match(/,\s*([A-Z]{2})\b/i)?.[1] ||
    "FL";

  const rawCityPart = parts.length >= 2 ? parts[1] : "";
  const city = rawCityPart
    .replace(/\b[A-Z]{2}\s+\d{5}(?:-\d{4})?\s*$/i, "")
    .replace(/^\d{5}(?:-\d{4})?$/g, "")
    .replace(/\b[A-Z]{2}$/g, "")
    .trim();

  return {
    street,
    city,
    state: stateMatch.toUpperCase(),
    zip: stateZipMatch?.[2] || lastTailZip || "",
  };
}
async function geocodeAddress(
  fullAddress: string
): Promise<{ lat: number; lng: number } | null> {
  if (!fullAddress.trim()) return null;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
        fullAddress
      )}`,
      { signal: ctrl.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.[0]?.lat && data?.[0]?.lon) {
      return {
        lat: Number(data[0].lat),
        lng: Number(data[0].lon),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function defaultExpirationDate(daysOut = 180): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOut);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatShortDate(raw?: string | null): string {
  if (!raw) return "—";
  const str = String(raw).trim();
  const dateOnlyMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const d = dateOnlyMatch
    ? new Date(
        Number(dateOnlyMatch[1]),
        Number(dateOnlyMatch[2]) - 1,
        Number(dateOnlyMatch[3])
      )
    : new Date(str);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function getDaysUntilExpiration(expiresAt?: string | null): number | null {
  if (!expiresAt) return null;
  const match = String(expiresAt)
    .trim()
    .slice(0, 10)
    .match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;

  const expLocal = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3])
  );
  const now = new Date();
  const todayLocal = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((expLocal.getTime() - todayLocal.getTime()) / 86400000);
}

function getStatusSelectClass(status: string): string {
  switch (status) {
    case "Sold":
      return "bg-red-500/10 text-red-400 border-red-500/30";
    case "Under Contract":
    case "Pending":
      return "bg-yellow-500/10 text-yellow-400 border-yellow-500/30";
    case "New Listing":
      return "bg-blue-500/15 text-blue-300 border-blue-500/40";
    case "Coming Soon":
      return "bg-purple-500/15 text-purple-300 border-purple-500/40";
    case "Non-MLS Listing":
      return "bg-cyan-500/15 text-cyan-300 border-cyan-500/40";
    default:
      return "bg-green-500/10 text-green-400 border-green-500/30";
  }
}

export default function ListingsClient({
  userEmail,
  initialListings,
}: {
  userEmail: string;
  initialListings: any[];
}) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const addDropdownRef = useRef<HTMLDivElement | null>(null);
  const propTypeDropdownRef = useRef<HTMLDivElement | null>(null);
  const statusDropdownRef = useRef<HTMLDivElement | null>(null);
  const newExpiresInputRef = useRef<HTMLInputElement | null>(null);
  const editExpiresInputRef = useRef<HTMLInputElement | null>(null);

  const [listings, setListings] = useState<any[]>(initialListings || []);
  const [tenantId, setTenantId] = useState<string>(
    initialListings?.[0]?.tenant_id || ""
  );
  const [officeBrokerageName, setOfficeBrokerageName] = useState<string>("");
  const [planTier, setPlanTier] = useState<string>("agent");
  const [isUnlimitedPlan, setIsUnlimitedPlan] = useState<boolean>(false);

  const [autoPostEnabled, setAutoPostEnabled] = useState<boolean>(true);
  const [buyerBlastEnabled, setBuyerBlastEnabled] = useState<boolean>(true);
  const [defaultRepostCount, setDefaultRepostCount] = useState<string>("3");
  const [viewMode, setViewMode] = useState<"table" | "cards">("table");
  const [viewCounts, setViewCounts] = useState<Record<string, number>>({});
  const [leadCounts, setLeadCounts] = useState<Record<string, number>>({});
  const [showAddDropdown, setShowAddDropdown] = useState(false);

  const [expirationBannerDismissed, setExpirationBannerDismissed] =
    useState<boolean>(false);

  const [selectedListingId, setSelectedListingId] = useState<string | null>(
    initialListings?.[0]?.id || null
  );
  const [copiedListingId, setCopiedListingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadingWalkthrough, setUploadingWalkthrough] = useState(false);
  const [saveStatus, setSaveStatus] = useState("");

  const [isCourtesyModalOpen, setIsCourtesyModalOpen] = useState(false);
  const [courtesyTab, setCourtesyTab] = useState<
    "criteria" | "results" | "import" | "saved"
  >("criteria");

  const [savedSearchName, setSavedSearchName] = useState("");
  const [locationTags, setLocationTags] = useState<string[]>([]);
  const [locationInput, setLocationInput] = useState("");
  const [resultsPage, setResultsPage] = useState<number>(1);
  const [selectedPropTypes, setSelectedPropTypes] = useState<string[]>([
    ...FARM_PROPERTY_TYPES,
  ]);
  const [showPropTypeMenu, setShowPropTypeMenu] = useState(false);
  const [selectedFarmStatuses, setSelectedFarmStatuses] = useState<string[]>([
    "just_listed",
    "active",
  ]);
  const [showStatusMenu, setShowStatusMenu] = useState(false);
  const [farmMinBeds, setFarmMinBeds] = useState("0");
  const [farmMinBaths, setFarmMinBaths] = useState("0");
  const [farmMinPrice, setFarmMinPrice] = useState("");
  const [farmMaxPrice, setFarmMaxPrice] = useState("");
  const [prioritizeOwnOffice, setPrioritizeOwnOffice] = useState(false);

  const [savedSearches, setSavedSearches] = useState<SavedFarmSearch[]>([]);
  const [activeSavedSearchId, setActiveSavedSearchId] = useState<string>("");
  const [savedSearchBannerDismissed, setSavedSearchBannerDismissed] =
    useState(false);
  const [rejectedIds, setRejectedIds] = useState<Set<string>>(new Set());
  const [checkedResultIds, setCheckedResultIds] = useState<Set<string>>(
    new Set()
  );
  const [batchImporting, setBatchImporting] = useState(false);
  const [batchProgressText, setBatchProgressText] = useState("");

  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<any[]>([]);
  const [zillowPasteUrl, setZillowPasteUrl] = useState("");
  const [extractingZillow, setExtractingZillow] = useState(false);
  const [selectingSuggestionId, setSelectingSuggestionId] = useState<
    string | null
  >(null);
  const [zillowPhotoNotice, setZillowPhotoNotice] = useState("");
  const [savingCourtesy, setSavingCourtesy] = useState(false);
  const [uploadingCourtesyPhotos, setUploadingCourtesyPhotos] = useState(false);

  const [courtesyForm, setCourtesyForm] = useState({
    street: "",
    city: "",
    state: "FL",
    zipCode: "",
    slug: "",
    courtesy_of: "",
    mls_number: "",
    year_built: "",
    lot_size: "",
    latitude: 0,
    longitude: 0,
    price: "",
    beds: "3",
    baths: "2",
    sqft: "",
    description: "",
    video_walkthrough_url: "",
    imageUrls: "",
    autoPostSocial: true,
    repostCount: "3",
    textMatchedBuyers: false,
    openAdStudioAfter: false,
  });

  const [toast, setToast] = useState("");
  const [signedAlertBanner, setSignedAlertBanner] = useState("");
  const [socialListing, setSocialListing] = useState<any | null>(null);
  const [adKitModal, setAdKitModal] = useState<any | null>(null);
  const [prospectingId, setProspectingId] = useState<string | null>(null);

  const [editingListing, setEditingListing] = useState<any | null>(null);
  const [editSlugManuallyChanged, setEditSlugManuallyChanged] = useState(false);
  const [editErrorMsg, setEditErrorMsg] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [newSlugManuallyChanged, setNewSlugManuallyChanged] = useState(false);
  const [newListing, setNewListing] = useState({
    street: "",
    city: "",
    state: "FL",
    zipCode: "",
    slug: "",
    expires_at: defaultExpirationDate(180),
    mls_number: "",
    property_type: "Single Family",
    lot_size: "",
    price: "",
    beds: "3",
    baths: "2",
    sqft: "",
    year_built: "",
    status: "New Listing",
    tag: "New Listing",
    description: "",
    roof_age: "",
    hvac_age: "",
    water_heater_age: "",
    electrical_panel: "",
    plumbing_type: "",
    hoa_cdd_notes: "",
    showing_instructions: "",
    video_walkthrough_url: "",
    imageUrls: "",
    autoPostSocial: true,
    textMatchedBuyers: true,
    repostCount: "3",
    campaignType: "organic_only",
  });

  const siteOrigin =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://operreach.com";

  const getListingUrl = (item: any) => `${siteOrigin}/p/${item.slug || item.id}`;

  const getListingShortPath = (item: any) =>
    `/p/${item.slug || String(item.id || "").slice(0, 8)}`;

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

  const existingAddressKeys = useMemo(
    () => new Set(listings.map((l) => normalizeAddrKey(l.address || ""))),
    [listings]
  );

  const visibleAiSuggestions = useMemo(
    () =>
      aiSuggestions.filter(
        (sug) =>
          !isBuilderPlanStreet(sug.street) &&
          !existingAddressKeys.has(normalizeAddrKey(sug.address || "")) &&
          !rejectedIds.has(sug.id)
      ),
    [aiSuggestions, existingAddressKeys, rejectedIds]
  );

  const totalResultPages = Math.max(
    1,
    Math.ceil(visibleAiSuggestions.length / RESULTS_PER_PAGE)
  );

  useEffect(() => {
    if (resultsPage > totalResultPages) {
      setResultsPage(totalResultPages);
    }
  }, [resultsPage, totalResultPages]);

  const paginatedSuggestions = useMemo(() => {
    const start = (resultsPage - 1) * RESULTS_PER_PAGE;
    return visibleAiSuggestions.slice(start, start + RESULTS_PER_PAGE);
  }, [visibleAiSuggestions, resultsPage]);

  const handleTogglePrioritizeOffice = (checked: boolean) => {
    setPrioritizeOwnOffice(checked);
    if (aiSuggestions.length === 0) return;

    setAiSuggestions((prev) => {
      const updated = prev.map((item) => ({
        ...item,
        isSameOffice:
          checked && officeBrokerageName
            ? matchesClientBrokerage(item.courtesyOf, officeBrokerageName)
            : false,
      }));
      if (checked) {
        return [
          ...updated.filter((i) => i.isSameOffice),
          ...updated.filter((i) => !i.isSameOffice),
        ];
      }
      return [...updated].sort(
        (a, b) => (a.daysOnMarket ?? 999) - (b.daysOnMarket ?? 999)
      );
    });
    setResultsPage(1);
  };

  const enrichedAttemptedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (courtesyTab !== "results" || paginatedSuggestions.length === 0) return;
    const missingCourtesy = paginatedSuggestions.filter(
      (s) =>
        s.mlsNumber &&
        !s.courtesyOf &&
        !enrichedAttemptedRef.current.has(s.id)
    );
    if (missingCourtesy.length === 0) return;

    missingCourtesy.forEach((m) => enrichedAttemptedRef.current.add(m.id));
    let cancelled = false;

    fetch("/api/listings/suggested-courtesy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "enrich_batch",
        office: prioritizeOwnOffice ? officeBrokerageName : "",
        items: missingCourtesy.map((m) => ({
          id: m.id,
          mlsNumber: m.mlsNumber,
          street: m.street,
        })),
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data?.enriched) return;
        setAiSuggestions((prev) => {
          const updated = prev.map((item) => {
            const hit = data.enriched[item.id];
            if (!hit) return item;
            const nextCourtesy = hit.courtesyOf || item.courtesyOf;
            const officeMatched =
              prioritizeOwnOffice && officeBrokerageName
                ? Boolean(
                    hit.isSameOffice ||
                      matchesClientBrokerage(nextCourtesy, officeBrokerageName)
                  )
                : false;
            return {
              ...item,
              courtesyOf: nextCourtesy,
              description: hit.description || item.description,
              isSameOffice: officeMatched,
            };
          });
          if (!prioritizeOwnOffice) return updated;
          return [
            ...updated.filter((i) => i.isSameOffice),
            ...updated.filter((i) => !i.isSameOffice),
          ];
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [
    courtesyTab,
    paginatedSuggestions,
    prioritizeOwnOffice,
    officeBrokerageName,
  ]);

  const courtesyPreviewPhotos = useMemo(
    () =>
      courtesyForm.imageUrls
        .split("\n")
        .map((u) => u.trim())
        .filter(Boolean),
    [courtesyForm.imageUrls]
  );

  const expiringAlerts = useMemo(() => {
    return listings.filter((item) => {
      if (item.status === "Sold" || item.is_borrowed) return false;
      const days = getDaysUntilExpiration(item.expires_at);
      return days !== null && days <= 14;
    });
  }, [listings]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (
        addDropdownRef.current &&
        !addDropdownRef.current.contains(e.target as Node)
      ) {
        setShowAddDropdown(false);
      }
      if (
        propTypeDropdownRef.current &&
        !propTypeDropdownRef.current.contains(e.target as Node)
      ) {
        setShowPropTypeMenu(false);
      }
      if (
        statusDropdownRef.current &&
        !statusDropdownRef.current.contains(e.target as Node)
      ) {
        setShowStatusMenu(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const syncTenantBrokerageFromDb = useCallback(
    async (activeTenantId: string) => {
      if (!activeTenantId) return;
      const { data: tenantRow } = await supabase
        .from("tenants")
        .select("*")
        .eq("id", activeTenantId)
        .maybeSingle();

      if (tenantRow) {
        setPlanTier(String(tenantRow.plan_tier || "agent").toLowerCase());
        setIsUnlimitedPlan(Boolean(tenantRow.is_unlimited));
        setOfficeBrokerageName(
          String(tenantRow.brokerage || tenantRow.name || "").trim()
        );
      }
    },
    [supabase]
  );

  useEffect(() => {
    async function loadWorkspace() {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) return;

      let resolvedId = tenantId;
      if (!resolvedId) {
        const { data: profile } = await supabase
          .from("users")
          .select("tenant_id")
          .eq("id", userData.user.id)
          .maybeSingle();
        resolvedId = profile?.tenant_id || "";

        if (!resolvedId && userData.user.email) {
          const { data: byEmail } = await supabase
            .from("users")
            .select("tenant_id")
            .eq("email", userData.user.email)
            .maybeSingle();
          resolvedId = byEmail?.tenant_id || "";
        }
      }

      if (resolvedId) {
        if (resolvedId !== tenantId) setTenantId(resolvedId);

        const savedAutoPost = localStorage.getItem(
          `operreach_autopost_${resolvedId}`
        );
        if (savedAutoPost !== null) setAutoPostEnabled(savedAutoPost !== "false");

        const savedBuyerBlast = localStorage.getItem(
          `operreach_buyerblast_${resolvedId}`
        );
        if (savedBuyerBlast !== null) {
          setBuyerBlastEnabled(savedBuyerBlast !== "false");
        }

        const savedReposts = localStorage.getItem(
          `operreach_reposts_${resolvedId}`
        );
        if (savedReposts) {
          setDefaultRepostCount(savedReposts);
          setNewListing((prev) => ({ ...prev, repostCount: savedReposts }));
          setCourtesyForm((prev) => ({ ...prev, repostCount: savedReposts }));
        }

        try {
          const rawSaved = localStorage.getItem(
            `operreach_farm_searches_${resolvedId}`
          );
          if (rawSaved) {
            const parsed = JSON.parse(rawSaved);
            if (Array.isArray(parsed) && parsed.length > 0) {
              setSavedSearches(parsed);
            }
          }
        } catch {}

        await syncTenantBrokerageFromDb(resolvedId);
      }
    }
    loadWorkspace();
  }, [supabase, tenantId, syncTenantBrokerageFromDb]);

  const persistSavedSearches = (nextList: SavedFarmSearch[]) => {
    setSavedSearches(nextList);
    if (tenantId) {
      try {
        localStorage.setItem(
          `operreach_farm_searches_${tenantId}`,
          JSON.stringify(nextList)
        );
      } catch {}
    }
  };

  const refreshListings = useCallback(async () => {
    const query = supabase
      .from("listings")
      .select("*")
      .order("created_at", { ascending: false });

    const { data } = tenantId
      ? await query.eq("tenant_id", tenantId)
      : await query;

    if (data) {
      const nowMs = Date.now();
      const agedNewListingIds: string[] = [];
      const normalized = data.map((item) => {
        if (
          item.status === "New Listing" &&
          item.created_at &&
          nowMs - new Date(item.created_at).getTime() >= SEVEN_DAYS_MS
        ) {
          agedNewListingIds.push(item.id);
          return { ...item, status: "For Sale", tag: "Active" };
        }
        return item;
      });

      if (agedNewListingIds.length > 0) {
        await supabase
          .from("listings")
          .update({ status: "For Sale", tag: "Active" })
          .in("id", agedNewListingIds);
      }

      setListings(normalized);
      setSelectedListingId((curr) =>
        curr && normalized.some((item) => item.id === curr)
          ? curr
          : normalized[0]?.id || null
      );

      const leadsQuery = supabase
        .from("leads")
        .select("id, location, qualification_data");
      const { data: leadRows } = tenantId
        ? await leadsQuery.eq("tenant_id", tenantId)
        : await leadsQuery;

      if (leadRows) {
        const counts: Record<string, number> = {};
        for (const item of normalized) {
          const addr = String(item.address || "").trim().toLowerCase();
          let c = 0;
          for (const l of leadRows) {
            const qListingId = l.qualification_data?.listing_id;
            const qAddr = String(
              l.qualification_data?.property_address || l.location || ""
            )
              .trim()
              .toLowerCase();
            if (
              qListingId === item.id ||
              (addr && qAddr && qAddr.includes(addr))
            ) {
              c += 1;
            }
          }
          counts[item.id] = c;
        }
        setLeadCounts(counts);
      }

      fetch("/api/listings/track-view", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((syncData) => {
          if (!syncData?.stats) return;
          const nextViews: Record<string, number> = {};
          const nextLeads: Record<string, number> = {};
          for (const [id, metric] of Object.entries<any>(syncData.stats)) {
            nextViews[id] = Number(metric?.views || 0);
            nextLeads[id] = Number(metric?.leads || 0);
          }
          setViewCounts((prev) => ({ ...prev, ...nextViews }));
          setLeadCounts((prev) => {
            const merged = { ...prev };
            for (const [id, val] of Object.entries(nextLeads)) {
              merged[id] = Math.max(Number(merged[id] || 0), val);
            }
            return merged;
          });
        })
        .catch(() => {});
    }
  }, [supabase, tenantId]);

  useEffect(() => {
    refreshListings();
  }, [refreshListings]);

  useEffect(() => {
    const channel = supabase
      .channel("operreach-listings-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "listings" },
        () => {
          refreshListings();
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "tenants" },
        () => {
          if (tenantId) syncTenantBrokerageFromDb(tenantId);
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "leads" },
        (payload) => {
          const oldSigned = Boolean(
            (payload.old as any)?.agreement_signed ||
              (payload.old as any)?.qualification_data?.buyer_agreement
                ?.signedAt
          );
          const newSigned = Boolean(
            (payload.new as any)?.agreement_signed ||
              (payload.new as any)?.qualification_data?.buyer_agreement
                ?.signedAt
          );
          if (!oldSigned && newSigned) {
            const signer =
              (payload.new as any)?.qualification_data?.buyer_agreement
                ?.signedName ||
              (payload.new as any)?.full_name ||
              "Buyer";
            setSignedAlertBanner(
              `Buyer's Agreement signed by ${signer} — they are cleared to tour!`
            );
            setTimeout(() => setSignedAlertBanner(""), 10000);
          }
          refreshListings();
        }
      )
      .subscribe();

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        refreshListings();
      }
    }, 15000);

    const onFocus = () => {
      refreshListings();
      if (tenantId) syncTenantBrokerageFromDb(tenantId);
    };
    window.addEventListener("focus", onFocus);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [supabase, refreshListings, tenantId, syncTenantBrokerageFromDb]);

  const maxListings =
    isUnlimitedPlan || planTier === "brokerage" || planTier === "enterprise"
      ? Infinity
      : planTier === "team"
      ? 50
      : 20;
  const remainingQuota = Number.isFinite(maxListings)
    ? Math.max(0, maxListings - listings.length)
    : 999;
  const isAtListingLimit =
    Number.isFinite(maxListings) && listings.length >= maxListings;

  const handleAddLocationTag = (rawVal?: string) => {
    const val = String(rawVal ?? locationInput).trim();
    if (!val) return;
    const zipOnlyTokens = val.split(/[\s,;]+/).filter((t) => /^\d{5}$/.test(t));
    if (zipOnlyTokens.length > 1) {
      setLocationTags((prev) =>
        Array.from(new Set([...prev, ...zipOnlyTokens])).slice(0, 20)
      );
      setLocationInput("");
      return;
    }

    setLocationTags((prev) =>
      prev.some((p) => p.toLowerCase() === val.toLowerCase())
        ? prev
        : [...prev, val].slice(0, 20)
    );
    setLocationInput("");
  };

  const runFarmSearch = useCallback(
    async (overrideCriteria?: Partial<SavedFarmSearch>, saveSearch = false) => {
      const pendingLoc = locationInput.trim();
      let activeLocs = overrideCriteria?.locations;
      if (!activeLocs) {
        if (pendingLoc) {
          const splitZips = pendingLoc
            .split(/[\s,;]+/)
            .filter((t) => /^\d{5}$/.test(t));
          activeLocs =
            splitZips.length > 1
              ? Array.from(new Set([...locationTags, ...splitZips])).slice(
                  0,
                  20
                )
              : Array.from(new Set([...locationTags, pendingLoc])).slice(0, 20);
          setLocationTags(activeLocs);
          setLocationInput("");
        } else {
          activeLocs = locationTags;
        }
      }

      const pTypes = overrideCriteria?.propertyTypes ?? selectedPropTypes;
      const stList = overrideCriteria?.statuses ?? selectedFarmStatuses;
      const beds = overrideCriteria?.minBeds ?? farmMinBeds;
      const baths = overrideCriteria?.minBaths ?? farmMinBaths;
      const minP = overrideCriteria?.minPrice ?? farmMinPrice;
      const maxP = overrideCriteria?.maxPrice ?? farmMaxPrice;
      const useOffice =
        overrideCriteria?.prioritizeOffice ?? prioritizeOwnOffice;

      if (activeLocs.length === 0) {
        alert("Enter at least one 5-digit Zip Code or City, State to search.");
        return;
      }

      if (saveSearch) {
        const computedName =
          savedSearchName.trim() || `${activeLocs.join(", ")} Courtesy Search`;
        if (!savedSearchName.trim()) {
          setSavedSearchName(computedName);
        }
        const newSaved: SavedFarmSearch = {
          id: `srch_${Date.now()}`,
          name: computedName,
          locations: activeLocs,
          propertyTypes: pTypes,
          statuses: stList,
          minBeds: beds,
          minBaths: baths,
          minPrice: minP,
          maxPrice: maxP,
          prioritizeOffice: useOffice,
          createdAt: new Date().toISOString(),
        };
        const updatedList = [
          newSaved,
          ...savedSearches.filter(
            (s) => s.name.toLowerCase() !== newSaved.name.toLowerCase()
          ),
        ].slice(0, 15);
        persistSavedSearches(updatedList);
        setActiveSavedSearchId(newSaved.id);
      }

      enrichedAttemptedRef.current.clear();
      setResultsPage(1);
      setLoadingSuggestions(true);
      setCheckedResultIds(new Set());
      setCourtesyTab("results");

      try {
        const sp = new URLSearchParams();
        sp.set("locations", activeLocs.join("; "));
        if (useOffice && officeBrokerageName) {
          sp.set("office", officeBrokerageName);
        }
        sp.set(
          "propertyTypes",
          pTypes.length === FARM_PROPERTY_TYPES.length
            ? "all"
            : pTypes.join(",")
        );
        sp.set(
          "statuses",
          stList.length === FARM_STATUS_OPTIONS.length
            ? "all"
            : stList.join(",")
        );
        if (Number(beds) > 0) sp.set("minBeds", beds);
        if (Number(baths) > 0) sp.set("minBaths", baths);
        if (Number(minP) > 0) sp.set("minPrice", minP);
        if (Number(maxP) > 0) sp.set("maxPrice", maxP);

        const res = await fetch(
          `/api/listings/suggested-courtesy?${sp.toString()}`,
          { cache: "no-store" }
        );
        const data = await res.json();
        if (data?.configuredBrokerage) {
          setOfficeBrokerageName(String(data.configuredBrokerage).trim());
        }
        setAiSuggestions(
          Array.isArray(data.suggestions) ? data.suggestions : []
        );
      } catch {
        setAiSuggestions([]);
      } finally {
        setLoadingSuggestions(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      locationInput,
      locationTags,
      selectedPropTypes,
      selectedFarmStatuses,
      farmMinBeds,
      farmMinBaths,
      farmMinPrice,
      farmMaxPrice,
      prioritizeOwnOffice,
      savedSearchName,
      savedSearches,
      officeBrokerageName,
    ]
  );

  const applySavedSearch = (s: SavedFarmSearch) => {
    setActiveSavedSearchId(s.id);
    setSavedSearchName(s.name);
    setLocationTags(s.locations);
    setSelectedPropTypes(s.propertyTypes);
    setSelectedFarmStatuses(s.statuses);
    setFarmMinBeds(s.minBeds);
    setFarmMinBaths(s.minBaths);
    setFarmMinPrice(s.minPrice);
    setFarmMaxPrice(s.maxPrice);
    setPrioritizeOwnOffice(s.prioritizeOffice);
    runFarmSearch(s, false);
  };

  const handleOpenFarmModal = (mode: "criteria" | "grab_url" | "saved") => {
    setShowAddDropdown(false);
    if (isAtListingLimit) {
      setToast(
        `You've reached your ${maxListings}-listing limit on the ${planTier} plan. Upgrade in Settings for 50 or Unlimited listings!`
      );
      return;
    }
    if (tenantId) {
      syncTenantBrokerageFromDb(tenantId);
    }
    setZillowPhotoNotice("");
    setIsCourtesyModalOpen(true);

    if (mode === "grab_url") {
      setCourtesyTab("import");
    } else if (mode === "saved") {
      setCourtesyTab("saved");
    } else {
      setCourtesyTab("criteria");
    }
  };

  const toggleResultCheckbox = (id: string) => {
    setCheckedResultIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        if (
          Number.isFinite(maxListings) &&
          next.size >= Math.max(1, remainingQuota)
        ) {
          return next;
        }
        next.add(id);
      }
      return next;
    });
  };

  const handleRejectCheckedResults = () => {
    if (checkedResultIds.size === 0) return;
    setRejectedIds((prev) => {
      const next = new Set(prev);
      checkedResultIds.forEach((id) => next.add(id));
      return next;
    });
    setCheckedResultIds(new Set());
  };

  const handleBatchImportChecked = async () => {
    const picked = visibleAiSuggestions.filter((s) =>
      checkedResultIds.has(s.id)
    );
    if (picked.length === 0) return;

    setBatchImporting(true);
    const newlySaved: any[] = [];

    try {
      let activeTenantId = tenantId;
      if (!activeTenantId) {
        const { data: userData } = await supabase.auth.getUser();
        const { data: profile } = await supabase
          .from("users")
          .select("tenant_id")
          .eq("id", userData.user?.id)
          .maybeSingle();
        activeTenantId = profile?.tenant_id || "";
        if (activeTenantId) setTenantId(activeTenantId);
      }

      for (let i = 0; i < picked.length; i++) {
        const sug = picked[i];
        setBatchProgressText(
          `Importing ${i + 1} of ${picked.length}: ${sug.street} (pulling all MLS photos & brokerage)...`
        );

        const res = await fetch("/api/listings/suggested-courtesy", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            listingUrl: sug.listingUrl || sug.zillowUrl || "",
            propertyId: sug.propertyId || "",
            listingId: sug.listingId || "",
            dataSourceId: sug.dataSourceId || 0,
            mlsNumber: sug.mlsNumber || "",
            photoKeys: sug.photoKeys || [],
            address: sug.address,
          }),
        }).catch(() => null);

        const data = res?.ok ? await res.json().catch(() => ({})) : {};
        const ex = data?.extracted || {};

        const pulledPhotos: string[] =
          Array.isArray(ex.imageUrls) && ex.imageUrls.length > 0
            ? ex.imageUrls
            : sug.imageUrl
            ? [sug.imageUrl]
            : [];

        const initialCourtesy = sanitizeCourtesyText(sug.courtesyOf || "");
        const pulledCourtesy = sanitizeCourtesyText(ex.courtesyOf || "");
        const finalCourtesy =
          pulledCourtesy ||
          initialCourtesy ||
          (sug.mlsNumber
            ? `MLS #${sug.mlsNumber} Listing Brokerage`
            : "Active MLS Brokerage");

        const fullAddress = composeFullAddress(
          ex.street || sug.street,
          ex.city || sug.city,
          ex.state || sug.state || "FL",
          ex.zipCode || sug.zipCode
        );

        if (existingAddressKeys.has(normalizeAddrKey(fullAddress))) continue;

        const coords =
          sug.latitude && sug.longitude
            ? { lat: Number(sug.latitude), lng: Number(sug.longitude) }
            : await geocodeAddress(fullAddress);

        const computedSlug = slugifyListingPath(fullAddress);

        const payload: Record<string, any> = {
          ...(activeTenantId ? { tenant_id: activeTenantId } : {}),
          address: fullAddress,
          ...(computedSlug ? { slug: computedSlug } : {}),
          mls_number: ex.mlsNumber || sug.mlsNumber || null,
          year_built: Number(ex.yearBuilt || sug.yearBuilt || 0) || null,
          lot_size: ex.lotSize || sug.lotSize || null,
          price: Number(ex.price || sug.price || 0),
          beds: Number(ex.beds || sug.beds || 3),
          baths: Number(ex.baths || sug.baths || 2),
          sqft: Number(ex.sqft || sug.sqft || 0),
          status: "For Sale",
          tag: "For Sale",
          is_borrowed: true,
          courtesy_of: finalCourtesy,
          description: ex.description || sug.description || null,
          image_url: pulledPhotos[0] || null,
          image_urls: pulledPhotos,
          latitude: coords?.lat ?? 30.3322,
          longitude: coords?.lng ?? -81.6557,
        };

        let { data: savedRow, error } = await supabase
          .from("listings")
          .insert([payload])
          .select()
          .single();

        if (
          error &&
          !savedRow &&
          error.message?.includes("listings_slug_unique_idx")
        ) {
          payload.slug = `${computedSlug}-${Math.floor(
            100 + Math.random() * 900
          )}`;
          const retry = await supabase
            .from("listings")
            .insert([payload])
            .select()
            .single();
          savedRow = retry.data;
        }

        if (savedRow) {
          newlySaved.push(savedRow);
        }
      }

      if (newlySaved.length > 0) {
        setListings((prev) => [...newlySaved, ...prev]);
        setSelectedListingId(newlySaved[0].id);
        setCheckedResultIds(new Set());
        setIsCourtesyModalOpen(false);
        setToast(
          `Imported ${newlySaved.length} courtesy listing${
            newlySaved.length === 1 ? "" : "s"
          } with full MLS photos, description, and courtesy compliance!`
        );
        setTimeout(() => setToast(""), 5500);
      }
    } finally {
      setBatchImporting(false);
      setBatchProgressText("");
    }
  };

  const handlePickAiSuggestion = async (sug: any) => {
    setSelectingSuggestionId(sug.id);
    setExtractingZillow(true);

    const initialCourtesy =
      sug.courtesyOf &&
      !/verify listing agent|confirm listing agent|enter listing/i.test(
        sug.courtesyOf
      )
        ? sanitizeCourtesyText(sug.courtesyOf)
        : "";

    const split = splitFullAddress(sug.address || "");
    const street = sug.street || split.street;
    const city = sug.city || split.city;
    const state = sug.state || split.state || "FL";
    const zipCode = sug.zipCode || split.zip;
    const fullAddr = composeFullAddress(street, city, state, zipCode);
    const sourceUrl = sug.listingUrl || sug.zillowUrl || "";

    setCourtesyForm({
      street,
      city,
      state,
      zipCode,
      slug: slugifyListingPath(fullAddr),
      courtesy_of: initialCourtesy,
      mls_number: sug.mlsNumber || "",
      year_built: sug.yearBuilt ? String(sug.yearBuilt) : "",
      lot_size: sug.lotSize || "",
      latitude: Number(sug.latitude || 0),
      longitude: Number(sug.longitude || 0),
      price: sug.price ? String(sug.price) : "",
      beds: String(sug.beds || "3"),
      baths: String(sug.baths || "2"),
      sqft: sug.sqft ? String(sug.sqft) : "",
      description: sug.description || "",
      video_walkthrough_url: sug.videoWalkthroughUrl || "",
      imageUrls: sug.imageUrl ? sug.imageUrl : "",
      autoPostSocial: autoPostEnabled,
      repostCount: defaultRepostCount,
      textMatchedBuyers: buyerBlastEnabled,
      openAdStudioAfter: true,
    });
    setZillowPasteUrl(sourceUrl);
    setZillowPhotoNotice(
      "Pulling all MLS photos, full property description, and listing agent + brokerage..."
    );
    setCourtesyTab("import");

    try {
      const res = await fetch("/api/listings/suggested-courtesy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          listingUrl: sourceUrl,
          propertyId: sug.propertyId || "",
          listingId: sug.listingId || "",
          dataSourceId: sug.dataSourceId || 0,
          mlsNumber: sug.mlsNumber || "",
          photoKeys: sug.photoKeys || [],
          address: fullAddr,
        }),
      });
      const data = await res.json();
      if (res.ok && data.extracted) {
        const ex = data.extracted;
        const pulledPhotos: string[] = Array.isArray(ex.imageUrls)
          ? ex.imageUrls
          : ex.imageUrl
          ? [ex.imageUrl]
          : [];

        const pulledCourtesy = sanitizeCourtesyText(ex.courtesyOf || "");
        let mergedCourtesy = pulledCourtesy || initialCourtesy;
        if (
          initialCourtesy &&
          pulledCourtesy &&
          !pulledCourtesy
            .toLowerCase()
            .includes(initialCourtesy.toLowerCase()) &&
          !initialCourtesy.includes(",")
        ) {
          mergedCourtesy = `${initialCourtesy}, ${pulledCourtesy}`;
        }

        setZillowPhotoNotice(ex.photoNotice || "");
        setCourtesyForm((prev) => ({
          ...prev,
          street: ex.street || prev.street,
          city: ex.city || prev.city,
          state: ex.state || prev.state,
          zipCode: ex.zipCode || prev.zipCode,
          mls_number: ex.mlsNumber || prev.mls_number,
          year_built: ex.yearBuilt ? String(ex.yearBuilt) : prev.year_built,
          lot_size: ex.lotSize || prev.lot_size,
          price: ex.price ? String(ex.price) : prev.price,
          beds: ex.beds ? String(ex.beds) : prev.beds,
          baths: ex.baths ? String(ex.baths) : prev.baths,
          sqft: ex.sqft ? String(ex.sqft) : prev.sqft,
          courtesy_of: mergedCourtesy || prev.courtesy_of,
          description: ex.description || prev.description,
          video_walkthrough_url:
            ex.videoWalkthroughUrl || prev.video_walkthrough_url,
          imageUrls:
            pulledPhotos.length > 0 ? pulledPhotos.join("\n") : prev.imageUrls,
        }));
      }
    } finally {
      setExtractingZillow(false);
      setSelectingSuggestionId(null);
    }
  };

  const handleExtractZillowUrl = async () => {
    if (!zillowPasteUrl.trim()) return;
    setExtractingZillow(true);
    setZillowPhotoNotice(
      "Pulling real MLS details, brokerage attribution, description & all photos..."
    );
    try {
      const res = await fetch("/api/listings/suggested-courtesy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ zillowUrl: zillowPasteUrl.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.extracted) {
        const ex = data.extracted;
        const pulledPhotos: string[] =
          Array.isArray(ex.imageUrls) && ex.imageUrls.length > 0
            ? ex.imageUrls
            : ex.imageUrl
            ? [ex.imageUrl]
            : [];

        setZillowPhotoNotice(ex.photoNotice || "");
        const split = splitFullAddress(ex.address || "");
        const nextStreet = ex.street || split.street;
        const nextCity = ex.city || split.city;
        const nextState = ex.state || split.state || "FL";
        const nextZip = ex.zipCode || split.zip;
        const fullAddr = composeFullAddress(
          nextStreet,
          nextCity,
          nextState,
          nextZip
        );

        setCourtesyForm((prev) => ({
          ...prev,
          street: nextStreet || prev.street,
          city: nextCity || prev.city,
          state: nextState || prev.state,
          zipCode: nextZip || prev.zipCode,
          slug: slugifyListingPath(fullAddr || prev.street),
          mls_number: ex.mlsNumber || prev.mls_number,
          year_built: ex.yearBuilt ? String(ex.yearBuilt) : prev.year_built,
          lot_size: ex.lotSize || prev.lot_size,
          price: ex.price ? String(ex.price) : prev.price,
          beds: ex.beds ? String(ex.beds) : prev.beds,
          baths: ex.baths ? String(ex.baths) : prev.baths,
          sqft: ex.sqft ? String(ex.sqft) : prev.sqft,
          courtesy_of:
            sanitizeCourtesyText(ex.courtesyOf || "") || prev.courtesy_of,
          description: ex.description || prev.description,
          video_walkthrough_url:
            ex.videoWalkthroughUrl || prev.video_walkthrough_url,
          imageUrls:
            pulledPhotos.length > 0 ? pulledPhotos.join("\n") : prev.imageUrls,
        }));
      }
    } finally {
      setExtractingZillow(false);
    }
  };

  const handleSaveCourtesyListing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (extractingZillow) return;

    const fullAddress = composeFullAddress(
      courtesyForm.street,
      courtesyForm.city,
      courtesyForm.state,
      courtesyForm.zipCode
    );
    const courtesyCredit = sanitizeCourtesyText(courtesyForm.courtesy_of);

    if (!fullAddress.trim() || !courtesyCredit) {
      alert(
        "Please enter the Listing Agent & Brokerage in 'Listing Courtesy Of' before saving."
      );
      return;
    }

    if (existingAddressKeys.has(normalizeAddrKey(fullAddress))) {
      alert(
        `"${fullAddress}" is already in your Listings! Duplicate listings are blocked.`
      );
      return;
    }

    setSavingCourtesy(true);

    try {
      const parsedPhotos = courtesyForm.imageUrls
        .split("\n")
        .map((u) => u.trim())
        .filter(Boolean);
      const primaryPhoto = parsedPhotos[0] || null;
      const computedSlug = slugifyListingPath(courtesyForm.slug || fullAddress);

      let activeTenantId = tenantId;
      if (!activeTenantId) {
        const { data: userData } = await supabase.auth.getUser();
        const { data: profile } = await supabase
          .from("users")
          .select("tenant_id")
          .eq("id", userData.user?.id)
          .maybeSingle();
        activeTenantId = profile?.tenant_id || "";
        if (activeTenantId) setTenantId(activeTenantId);
      }

      const coords =
        courtesyForm.latitude && courtesyForm.longitude
          ? { lat: courtesyForm.latitude, lng: courtesyForm.longitude }
          : await geocodeAddress(fullAddress);

      const cleanWalkthrough = courtesyForm.video_walkthrough_url.trim() || null;

      const payload: Record<string, any> = {
        ...(activeTenantId ? { tenant_id: activeTenantId } : {}),
        address: fullAddress,
        ...(computedSlug ? { slug: computedSlug } : {}),
        mls_number: courtesyForm.mls_number.trim() || null,
        year_built: courtesyForm.year_built
          ? Number(courtesyForm.year_built)
          : null,
        lot_size: courtesyForm.lot_size.trim() || null,
        price: Number(courtesyForm.price) || 0,
        beds: Number(courtesyForm.beds) || 3,
        baths: Number(courtesyForm.baths) || 2,
        sqft: Number(courtesyForm.sqft) || 0,
        status: "For Sale",
        tag: "For Sale",
        is_borrowed: true,
        courtesy_of: courtesyCredit,
        description: courtesyForm.description.trim() || null,
        ...(cleanWalkthrough
          ? { video_walkthrough_url: cleanWalkthrough }
          : {}),
        image_url: primaryPhoto,
        image_urls: parsedPhotos,
        latitude: coords?.lat ?? 30.3322,
        longitude: coords?.lng ?? -81.6557,
      };

      let { data: saved, error } = await supabase
        .from("listings")
        .insert([payload])
        .select()
        .single();

      if (error && !saved && error.message?.includes("video_walkthrough_url")) {
        delete payload.video_walkthrough_url;
        const retryCol = await supabase
          .from("listings")
          .insert([payload])
          .select()
          .single();
        saved = retryCol.data;
        error = retryCol.error;
      }

      if (error && !saved && error.message?.includes("listings_slug_unique_idx")) {
        payload.slug = `${computedSlug}-${Math.floor(100 + Math.random() * 900)}`;
        const retry = await supabase
          .from("listings")
          .insert([payload])
          .select()
          .single();
        saved = retry.data;
        error = retry.error;
      }

      if (error || !saved) {
        throw new Error(error?.message || "Could not save listing.");
      }

      setListings((prev) => [saved, ...prev]);
      setSelectedListingId(saved.id);
      setIsCourtesyModalOpen(false);
      setToast(
        `Courtesy Listing saved with ${parsedPhotos.length} photo(s)! "Listing courtesy of ${courtesyCredit}" is stamped on your landing page & ads.`
      );
      setTimeout(() => setToast(""), 5500);

      const cycles =
        Number(courtesyForm.repostCount) || Number(defaultRepostCount) || 3;

      if (courtesyForm.autoPostSocial && courtesyForm.textMatchedBuyers) {
        await runListingProspecting(
          saved,
          "organic_and_matched_buyers",
          cycles
        );
      } else if (courtesyForm.autoPostSocial) {
        await runListingProspecting(saved, "organic_only", cycles);
      } else if (courtesyForm.textMatchedBuyers) {
        await runListingProspecting(saved, "buyer_blast_only", 1);
      }

      if (courtesyForm.openAdStudioAfter) {
        router.push(`/ads?listingId=${saved.id}`);
      }
    } catch (err: any) {
      alert(err?.message || "Failed to save listing.");
    } finally {
      setSavingCourtesy(false);
    }
  };

  const handleCourtesyPhotoUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploadingCourtesyPhotos(true);
    const uploadedUrls: string[] = [];
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const ext = file.name.split(".").pop();
        const filePath = `uploads/courtesy_${Date.now()}_${i}.${ext}`;
        const { error } = await supabase.storage
          .from("property-photos")
          .upload(filePath, file);
        if (error) throw error;
        const { data: pub } = supabase.storage
          .from("property-photos")
          .getPublicUrl(filePath);
        if (pub?.publicUrl) uploadedUrls.push(pub.publicUrl);
      }
      setCourtesyForm((prev) => ({
        ...prev,
        imageUrls: prev.imageUrls
          ? `${prev.imageUrls}\n${uploadedUrls.join("\n")}`
          : uploadedUrls.join("\n"),
      }));
    } catch {
      alert("Could not upload photo.");
    } finally {
      setUploadingCourtesyPhotos(false);
      e.target.value = "";
    }
  };

  const handleToggleAutoPost = () => {
    const next = !autoPostEnabled;
    setAutoPostEnabled(next);
    if (tenantId) {
      localStorage.setItem(`operreach_autopost_${tenantId}`, String(next));
    }
    setToast(
      next
        ? `Auto-Post Social: ON (${defaultRepostCount}x) — New listings will auto-post to connected social channels.`
        : "Auto-Post Social: OFF — Social auto-posting is paused."
    );
    setTimeout(() => setToast(""), 3500);
  };

  const handleRepostFrequencyChange = (nextCount: string) => {
    setDefaultRepostCount(nextCount);
    setNewListing((prev) => ({ ...prev, repostCount: nextCount }));
    setCourtesyForm((prev) => ({ ...prev, repostCount: nextCount }));
    if (tenantId) {
      localStorage.setItem(`operreach_reposts_${tenantId}`, nextCount);
    }
    const label =
      AUTOPOST_FREQUENCY_OPTIONS.find((o) => o.value === nextCount)
        ?.fullLabel || `${nextCount}x`;
    setToast(`Auto-Post Frequency updated to ${label}.`);
    setTimeout(() => setToast(""), 3500);
  };

  const handleToggleBuyerBlast = async () => {
    const next = !buyerBlastEnabled;
    setBuyerBlastEnabled(next);
    if (tenantId) {
      localStorage.setItem(`operreach_buyerblast_${tenantId}`, String(next));
      try {
        const { data: tRow } = await supabase
          .from("tenants")
          .select("mainline_config")
          .eq("id", tenantId)
          .maybeSingle();
        const prevCfg = (tRow?.mainline_config || {}) as Record<string, any>;
        const nextCfg = {
          ...prevCfg,
          social_auto_post: {
            ...(prevCfg.social_auto_post || {}),
            buyer_blast_enabled: next,
          },
        };
        await supabase
          .from("tenants")
          .update({ mainline_config: nextCfg })
          .eq("id", tenantId);
      } catch {}
    }
    setToast(
      next
        ? "Text Matched Buyers: ON — Matched buyers can now be texted."
        : "Text Matched Buyers: OFF — All matched buyer texts are blocked."
    );
    setTimeout(() => setToast(""), 3500);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsUploading(true);
    const uploadedUrls: string[] = [];

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const fileExt = file.name.split(".").pop();
        const fileName = `${Math.random()
          .toString(36)
          .substring(2, 15)}_${Date.now()}.${fileExt}`;
        const filePath = `uploads/${fileName}`;

        const { error } = await supabase.storage
          .from("property-photos")
          .upload(filePath, file);

        if (error) throw error;

        const { data: publicUrlData } = supabase.storage
          .from("property-photos")
          .getPublicUrl(filePath);

        if (publicUrlData?.publicUrl) {
          uploadedUrls.push(publicUrlData.publicUrl);
        }
      }

      setNewListing((prev) => ({
        ...prev,
        imageUrls: prev.imageUrls
          ? `${prev.imageUrls}\n${uploadedUrls.join("\n")}`
          : uploadedUrls.join("\n"),
      }));
    } catch {
      alert(
        "Failed to upload photos. Ensure your 'property-photos' bucket exists and is public."
      );
    } finally {
      setIsUploading(false);
      e.target.value = "";
    }
  };

  const [uploadingEditPhotos, setUploadingEditPhotos] = useState(false);

  const handleEditPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setUploadingEditPhotos(true);
    try {
      const uploadedUrls: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const ext = file.name.split(".").pop() || "jpg";
        const filePath = `uploads/edit_${Date.now()}_${i}.${ext}`;
        const { error } = await supabase.storage
          .from("property-photos")
          .upload(filePath, file);
        if (error) throw error;
        const { data: pub } = supabase.storage
          .from("property-photos")
          .getPublicUrl(filePath);
        if (pub?.publicUrl) uploadedUrls.push(pub.publicUrl);
      }
      if (uploadedUrls.length > 0) {
        setEditingListing((prev: any) =>
          prev
            ? {
                ...prev,
                imageUrls: Array.from(
                  new Set([...(Array.isArray(prev.imageUrls) ? prev.imageUrls : []), ...uploadedUrls])
                ),
              }
            : prev
        );
      }
    } catch {
      alert("Could not upload photo. Ensure the 'property-photos' bucket is public.");
    } finally {
      setUploadingEditPhotos(false);
      e.target.value = "";
    }
  };

  const handleWalkthroughVideoUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: "new" | "edit" | "courtesy"
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 150 * 1024 * 1024) {
      alert(
        "Walkthrough video must be under 150 MB (or paste a YouTube / Vimeo / Matterport link)."
      );
      e.target.value = "";
      return;
    }

    setUploadingWalkthrough(true);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() || "mp4";
      const folder = tenantId || "shared";
      const filePath = `${folder}/walkthroughs/tour_${Date.now()}_${Math.random()
        .toString(36)
        .slice(2, 7)}.${ext}`;

      let publicUrl = "";
      const { error: brandErr } = await supabase.storage
        .from("branding")
        .upload(filePath, file, {
          contentType: file.type || "video/mp4",
          cacheControl: "31536000",
          upsert: true,
        });

      if (!brandErr) {
        const { data: pub } = supabase.storage
          .from("branding")
          .getPublicUrl(filePath);
        publicUrl = pub?.publicUrl || "";
      } else {
        const { error: propErr } = await supabase.storage
          .from("property-photos")
          .upload(filePath, file, {
            contentType: file.type || "video/mp4",
            upsert: true,
          });
        if (propErr) throw propErr;
        const { data: pub } = supabase.storage
          .from("property-photos")
          .getPublicUrl(filePath);
        publicUrl = pub?.publicUrl || "";
      }

      if (publicUrl) {
        if (target === "edit") {
          setEditingListing((prev: any) =>
            prev ? { ...prev, video_walkthrough_url: publicUrl } : prev
          );
        } else if (target === "courtesy") {
          setCourtesyForm((prev) => ({
            ...prev,
            video_walkthrough_url: publicUrl,
          }));
        } else {
          setNewListing((prev) => ({
            ...prev,
            video_walkthrough_url: publicUrl,
          }));
        }
        setToast(
          "Video walkthrough uploaded! Click Save to publish it on your Property Site."
        );
        setTimeout(() => setToast(""), 4500);
      }
    } catch (err: any) {
      alert(
        err?.message ||
          "Could not upload walkthrough video. You can also paste any YouTube, Vimeo, or Matterport URL."
      );
    } finally {
      setUploadingWalkthrough(false);
      e.target.value = "";
    }
  };

  const runListingProspecting = async (
    listingObj: any,
    mode:
      | "organic_and_matched_buyers"
      | "organic_only"
      | "buyer_blast_only"
      | "fb_ig_ad_kit",
    reposts = 3
  ) => {
    if (mode === "buyer_blast_only" && !buyerBlastEnabled) {
      setToast("Blocked: 'Text Buyers' is currently OFF. Turn 'Text Buyers: ON' at the top right first.");
      setTimeout(() => setToast(""), 5000);
      return;
    }
    const effectiveMode =
      mode === "organic_and_matched_buyers" && !buyerBlastEnabled
        ? "organic_only"
        : mode;

    setProspectingId(listingObj.id);
    try {
      const res = await fetch("/api/listings/prospect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId: listingObj.tenant_id || tenantId,
          listingId: listingObj.id,
          repostCount: reposts,
          campaignMode: effectiveMode,
          buyerBlastEnabled,
        }),
      });
      const data = await res.json();
      if (mode === "fb_ig_ad_kit" && data.adKit) {
        setAdKitModal({ listing: listingObj, adKit: data.adKit });
      } else if (data.skippedReason) {
        setToast(data.skippedReason);
        setTimeout(() => setToast(""), 4500);
      } else if (data.success) {
        setToast(
          mode === "buyer_blast_only"
            ? `Texted ${data.buyersNotified || 0} matched buyer(s) for ${
                listingObj.address
              }!`
            : mode === "organic_only"
            ? `Auto-posted ${listingObj.address} (${reposts}x schedule) to ${
                data.socialPublished || 0
              } social channel(s)!`
            : `Auto-posted ${listingObj.address} (${reposts}x schedule): ${
                data.socialPublished || 0
              } social channel(s) + ${
                data.buyersNotified || 0
              } matched buyer(s) texted!`
        );
        setTimeout(() => setToast(""), 5500);
      }
    } finally {
      setProspectingId(null);
    }
  };

  const handleCopyListingLink = (item: any) => {
    const url = getListingUrl(item);
    navigator.clipboard.writeText(url);
    setCopiedListingId(item.id);
    setToast(`Copied Property Website Link: ${url}`);
    setTimeout(() => {
      setCopiedListingId((curr) => (curr === item.id ? null : curr));
    }, 2000);
    setTimeout(() => setToast(""), 3500);
  };

  const handleAddListing = async (e: React.FormEvent) => {
    e.preventDefault();
    const fullAddress = composeFullAddress(
      newListing.street,
      newListing.city,
      newListing.state,
      newListing.zipCode
    );
    if (!fullAddress.trim()) return;
    if (isAtListingLimit) {
      setToast(
        `You've reached your ${maxListings}-listing limit on the ${planTier} plan. Upgrade in Settings for 50 or Unlimited listings!`
      );
      setIsModalOpen(false);
      return;
    }

    if (existingAddressKeys.has(normalizeAddrKey(fullAddress))) {
      alert(
        `"${fullAddress}" is already in your Listings! Edit the existing listing instead of adding a duplicate.`
      );
      return;
    }

    setIsSaving(true);
    setSaveStatus("Geocoding exact pin & saving property...");

    try {
      const parsedPhotos = newListing.imageUrls
        .split("\n")
        .map((u) => u.trim())
        .filter(Boolean);

      const primaryPhoto = parsedPhotos[0] || null;
      const computedSlug = slugifyListingPath(newListing.slug || fullAddress);

      let activeTenantId = tenantId;
      if (!activeTenantId) {
        const { data: userData } = await supabase.auth.getUser();
        const { data: profile } = await supabase
          .from("users")
          .select("tenant_id")
          .eq("id", userData.user?.id)
          .maybeSingle();
        activeTenantId = profile?.tenant_id || "";
        if (activeTenantId) setTenantId(activeTenantId);
      }

      const coords = await geocodeAddress(fullAddress);
      const cleanWalkthrough = newListing.video_walkthrough_url.trim() || null;

      const fullPayload: Record<string, any> = {
        ...(activeTenantId ? { tenant_id: activeTenantId } : {}),
        address: fullAddress,
        ...(computedSlug ? { slug: computedSlug } : {}),
        expires_at: newListing.expires_at || null,
        mls_number: newListing.mls_number.trim() || null,
        property_type: newListing.property_type || "Single Family",
        lot_size: newListing.lot_size.trim() || null,
        price: Number(newListing.price) || 0,
        beds: Number(newListing.beds) || 0,
        baths: Number(newListing.baths) || 0,
        sqft: Number(newListing.sqft) || 0,
        year_built: newListing.year_built
          ? Number(newListing.year_built)
          : null,
        status: newListing.status,
        tag: newListing.tag.trim() || newListing.status,
        is_borrowed: false,
        courtesy_of: null,
        description: newListing.description.trim() || null,
        roof_age: newListing.roof_age.trim() || null,
        hvac_age: newListing.hvac_age.trim() || null,
        water_heater_age: newListing.water_heater_age.trim() || null,
        electrical_panel: newListing.electrical_panel.trim() || null,
        plumbing_type: newListing.plumbing_type.trim() || null,
        hoa_cdd_notes: newListing.hoa_cdd_notes.trim() || null,
        showing_instructions: newListing.showing_instructions.trim() || null,
        ...(cleanWalkthrough
          ? { video_walkthrough_url: cleanWalkthrough }
          : {}),
        image_url: primaryPhoto,
        image_urls: parsedPhotos,
        latitude: coords?.lat ?? 30.3322,
        longitude: coords?.lng ?? -81.6557,
      };

      let { data: savedListing, error } = await supabase
        .from("listings")
        .insert([fullPayload])
        .select()
        .single();

      if (
        error &&
        !savedListing &&
        error.message?.includes("video_walkthrough_url")
      ) {
        delete fullPayload.video_walkthrough_url;
        const colRetry = await supabase
          .from("listings")
          .insert([fullPayload])
          .select()
          .single();
        savedListing = colRetry.data;
        error = colRetry.error;
      }

      if (error && !savedListing) {
        if (error.message?.includes("listings_slug_unique_idx")) {
          fullPayload.slug = `${computedSlug}-${Math.floor(
            100 + Math.random() * 900
          )}`;
          const slugRetry = await supabase
            .from("listings")
            .insert([fullPayload])
            .select()
            .single();
          savedListing = slugRetry.data;
          error = slugRetry.error;
        }
      }

      if (error || !savedListing) {
        throw new Error(error?.message || "Could not save listing.");
      }

      setListings((prev) => [savedListing, ...prev]);
      setSelectedListingId(savedListing.id);
      setIsModalOpen(false);
      setNewSlugManuallyChanged(false);

      const cycles = Number(newListing.repostCount) || 3;
      const shouldAutoPost = autoPostEnabled && newListing.autoPostSocial;
      const shouldTextBuyers =
        buyerBlastEnabled && newListing.textMatchedBuyers;

      if (shouldAutoPost && shouldTextBuyers) {
        await runListingProspecting(
          savedListing,
          "organic_and_matched_buyers",
          cycles
        );
      } else if (shouldAutoPost) {
        await runListingProspecting(savedListing, "organic_only", cycles);
      } else if (shouldTextBuyers) {
        await runListingProspecting(savedListing, "buyer_blast_only", 1);
      }

      setNewListing({
        street: "",
        city: "",
        state: "FL",
        zipCode: "",
        slug: "",
        expires_at: defaultExpirationDate(180),
        mls_number: "",
        property_type: "Single Family",
        lot_size: "",
        price: "",
        beds: "3",
        baths: "2",
        sqft: "",
        year_built: "",
        status: "New Listing",
        tag: "New Listing",
        description: "",
        roof_age: "",
        hvac_age: "",
        water_heater_age: "",
        electrical_panel: "",
        plumbing_type: "",
        hoa_cdd_notes: "",
        showing_instructions: "",
        video_walkthrough_url: "",
        imageUrls: "",
        autoPostSocial: autoPostEnabled,
        textMatchedBuyers: buyerBlastEnabled,
        repostCount: defaultRepostCount,
        campaignType: "organic_only",
      });
    } catch (err: any) {
      console.error("Error saving listing:", err);
      alert(err?.message || "Failed to save listing. Please try again.");
    } finally {
      setIsSaving(false);
      setSaveStatus("");
    }
  };

  const handleOpenEdit = (item: any) => {
    setEditErrorMsg("");
    setEditSlugManuallyChanged(Boolean(item.slug));
    const split = splitFullAddress(item.address || "");
    setEditingListing({
      id: item.id,
      street: split.street,
      city: split.city,
      state: split.state || "FL",
      zipCode: String(item.zip_code || item.zip || split.zip || "").trim(),
      slug: item.slug || slugifyListingPath(item.address || ""),
      expires_at: item.expires_at ? String(item.expires_at).slice(0, 10) : "",
      mls_number: item.mls_number || "",
      property_type: item.property_type || "Single Family",
      lot_size: item.lot_size || "",
      price: item.price ?? "",
      beds: item.beds ?? "",
      baths: item.baths ?? "",
      sqft: item.sqft ?? "",
      year_built: item.year_built ?? "",
      status: item.status || "For Sale",
      tag: item.tag || item.status || "Active",
      is_borrowed: Boolean(item.is_borrowed),
      imageUrls: Array.from(
        new Set(
          [
            ...(Array.isArray(item.photos) ? item.photos : []),
            ...(Array.isArray(item.gallery_urls) ? item.gallery_urls : []),
            ...(Array.isArray(item.images) ? item.images : []),
            item.image_url,
          ].filter((u: any) => typeof u === "string" && /^https?:\/\//i.test(u.trim()))
        )
      ),
      newPhotoUrlInput: "",
      courtesy_of: sanitizeCourtesyText(item.courtesy_of || ""),
      description: item.description || "",
      roof_age: item.roof_age || "",
      hvac_age: item.hvac_age || "",
      water_heater_age: item.water_heater_age || "",
      electrical_panel: item.electrical_panel || "",
      plumbing_type: item.plumbing_type || "",
      hoa_cdd_notes: item.hoa_cdd_notes || "",
      showing_instructions: item.showing_instructions || "",
      video_walkthrough_url: item.video_walkthrough_url || "",
      originalPrice: Number(item.price) || 0,
      seller_name: item.seller_contacts?.primary?.name || "",
      seller_email: item.seller_contacts?.primary?.email || "",
      seller_phone: item.seller_contacts?.primary?.phone || "",
      has_second_seller: Boolean(item.seller_contacts?.has_second_seller || item.seller_contacts?.secondary?.name),
      seller2_name: item.seller_contacts?.secondary?.name || "",
      seller2_email: item.seller_contacts?.secondary?.email || "",
      seller2_phone: item.seller_contacts?.secondary?.phone || "",
      sellers_married: Boolean(item.seller_contacts?.married),
    });
  };

  const syncListingToDealsPipeline = async (listingRow: any, nextStatus: string) => {
    if (!listingRow || listingRow.is_borrowed) return;
    if (nextStatus !== "Under Contract" && nextStatus !== "Pending") return;
    try {
      const sc = listingRow.seller_contacts || {};
      const primary = sc.primary || {};
      const secondary = sc.has_second_seller ? sc.secondary || {} : null;
      const clientFullName =
        secondary?.name && primary?.name
          ? `${primary.name} & ${secondary.name}`
          : primary?.name || `Seller — ${listingRow.address || "Listing"}`;

      const { data: existingDeals } = await supabase
        .from("leads")
        .select("id, qualification_data")
        .in("status", ["Active Offers", "Fav Offers", "Closed Deals"])
        .ilike("location", `%${String(listingRow.address || "").split(",")[0].trim()}%`)
        .limit(1);

      const nowIso = new Date().toISOString();
      const dealQual = {
        operdeal_synced: true,
        operdeal_status: "Under Contract",
        listing_id: listingRow.id,
        property_address: listingRow.address,
        mls_number: listingRow.mls_number || null,
        deal_side: "Seller",
        co_client: secondary?.name || secondary?.email || secondary?.phone
          ? {
              name: secondary.name || "",
              email: secondary.email || "",
              phone: secondary.phone || "",
              married: Boolean(sc.married),
            }
          : null,
      };

      if (existingDeals && existingDeals.length > 0) {
        const existing = existingDeals[0];
        await supabase
          .from("leads")
          .update({
            full_name: clientFullName,
            ...(primary?.email ? { email: primary.email } : {}),
            ...(primary?.phone ? { phone: primary.phone } : {}),
            estimated_value: Number(listingRow.price) || 0,
            qualification_data: { ...(existing.qualification_data || {}), ...dealQual },
            last_activity_label: `Synced from Listing (${nextStatus})`,
            last_activity_at: nowIso,
          })
          .eq("id", existing.id);
      } else {
        await supabase.from("leads").insert([
          {
            ...(listingRow.tenant_id ? { tenant_id: listingRow.tenant_id } : {}),
            full_name: clientFullName,
            email: primary?.email || null,
            phone: primary?.phone || null,
            location: listingRow.address,
            estimated_value: Number(listingRow.price) || 0,
            lead_role: "Seller",
            status: "Active Offers",
            tag: `Seller Deal${listingRow.mls_number ? ` • MLS #${listingRow.mls_number}` : ""}`,
            source: "Listing Under Contract Sync",
            added_via: "Listings Auto-Sync",
            assigned_agent_email: userEmail || null,
            qualification_data: dealQual,
            last_activity_label: `Auto-created from Listing (${nextStatus})`,
            last_activity_at: nowIso,
          },
        ]);
      }
    } catch (syncErr) {
      console.error("Under Contract -> Deals sync error:", syncErr);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingListing) return;
    setSavingEdit(true);
    setEditErrorMsg("");

    try {
      const fullAddress = composeFullAddress(
        editingListing.street,
        editingListing.city,
        editingListing.state,
        editingListing.zipCode
      );
      const cleanSlug = slugifyListingPath(editingListing.slug || fullAddress);
      const coords = await geocodeAddress(fullAddress);

      const prevPriceNum = Number(editingListing.originalPrice) || 0;
      const nextPriceNum = Number(editingListing.price) || 0;
      const isPriceDrop = prevPriceNum > 0 && nextPriceNum > 0 && nextPriceNum < prevPriceNum;
      const resolvedStatus = isPriceDrop ? "Price Reduced" : editingListing.status;
      const resolvedTag = isPriceDrop
        ? "Price Reduced"
        : editingListing.tag.trim() || editingListing.status;

      const sellerContactsPayload = {
        primary: {
          name: String(editingListing.seller_name || "").trim(),
          email: String(editingListing.seller_email || "").trim(),
          phone: String(editingListing.seller_phone || "").trim(),
        },
        has_second_seller: Boolean(editingListing.has_second_seller),
        married: Boolean(editingListing.sellers_married),
        secondary: editingListing.has_second_seller
          ? {
              name: String(editingListing.seller2_name || "").trim(),
              email: String(editingListing.seller2_email || "").trim(),
              phone: String(editingListing.seller2_phone || "").trim(),
            }
          : null,
      };

      const updates: Record<string, any> = {
        seller_contacts: sellerContactsPayload,
        address: fullAddress,
        slug: cleanSlug || null,
        expires_at: editingListing.expires_at || null,
        mls_number: editingListing.mls_number.trim() || null,
        property_type: editingListing.property_type || "Single Family",
        lot_size: editingListing.lot_size.trim() || null,
        price: Number(editingListing.price) || 0,
        beds: Number(editingListing.beds) || 0,
        baths: Number(editingListing.baths) || 0,
        sqft: Number(editingListing.sqft) || 0,
        year_built: editingListing.year_built
          ? Number(editingListing.year_built)
          : null,
        status: resolvedStatus,
        tag: resolvedTag,
        is_borrowed: Boolean(editingListing.is_borrowed),
        courtesy_of: editingListing.is_borrowed
          ? sanitizeCourtesyText(editingListing.courtesy_of) || null
          : null,
        description: editingListing.description.trim() || null,
        roof_age: editingListing.roof_age.trim() || null,
        hvac_age: editingListing.hvac_age.trim() || null,
        water_heater_age: editingListing.water_heater_age.trim() || null,
        electrical_panel: editingListing.electrical_panel.trim() || null,
        plumbing_type: editingListing.plumbing_type.trim() || null,
        hoa_cdd_notes: editingListing.hoa_cdd_notes.trim() || null,
        showing_instructions:
          editingListing.showing_instructions.trim() || null,
        video_walkthrough_url:
          (editingListing.video_walkthrough_url || "").trim() || null,
        ...(Array.isArray(editingListing.imageUrls)
          ? {
              image_url: editingListing.imageUrls[0] || null,
              photos: editingListing.imageUrls,
            }
          : {}),
        ...(coords ? { latitude: coords.lat, longitude: coords.lng } : {}),
      };

      let { data, error } = await supabase
        .from("listings")
        .update(updates)
        .eq("id", editingListing.id)
        .select()
        .single();

      if (error && error.message?.includes("seller_contacts")) {
        const { seller_contacts: _sc, ...withoutSc } = updates;
        const retryNoSc = await supabase
          .from("listings")
          .update(withoutSc)
          .eq("id", editingListing.id)
          .select()
          .single();
        data = retryNoSc.data;
        error = retryNoSc.error;
      }

      if (error && error.message?.includes("photos")) {
        const { photos: _ignoredPhotos, ...withoutPhotos } = updates;
        const retryNoPhotos = await supabase
          .from("listings")
          .update(withoutPhotos)
          .eq("id", editingListing.id)
          .select()
          .single();
        data = retryNoPhotos.data;
        error = retryNoPhotos.error;
      }

      if (error && error.message?.includes("video_walkthrough_url")) {
        const { video_walkthrough_url: _vw, ...fallbackUpdates } = updates;
        const retry = await supabase
          .from("listings")
          .update(fallbackUpdates)
          .eq("id", editingListing.id)
          .select()
          .single();
        data = retry.data;
        error = retry.error;
        if (!error && editingListing.video_walkthrough_url?.trim()) {
          setEditErrorMsg(
            "Run `ALTER TABLE public.listings ADD COLUMN IF NOT EXISTS video_walkthrough_url text;` in Supabase SQL Editor so walkthrough links persist."
          );
          return;
        }
      }

      if (error) {
        if (error.message?.includes("listings_slug_unique_idx")) {
          setEditErrorMsg(
            `The custom link "/p/${cleanSlug}" is already taken by another listing. Try a different word or phrase.`
          );
          return;
        }
        throw error;
      }

      setListings((prev) =>
        prev.map((item) =>
          item.id === editingListing.id
            ? { ...item, ...(data || updates) }
            : item
        )
      );
      const savedRow = { ...(data || updates), id: editingListing.id, seller_contacts: sellerContactsPayload };
      if (resolvedStatus === "Under Contract" || resolvedStatus === "Pending") {
        void syncListingToDealsPipeline(savedRow, resolvedStatus);
      }
      if (isPriceDrop) {
        const dropAmt = prevPriceNum - nextPriceNum;
        const descSnippet = String(editingListing.description || "").trim().slice(0, 220);
        const dropCaption = `📉 PRICE REDUCED by $${dropAmt.toLocaleString()}! ${fullAddress} — Now $${nextPriceNum.toLocaleString()}${
          descSnippet ? `\n\n✨ ${descSnippet}` : ""
        }\n\n👉 View full photos & book a private tour:\n${siteOrigin}/p/${cleanSlug || editingListing.id}\n\n#PriceReduced #PriceImprovement #HomesForSale #RealEstate`;
        void fetch("/api/social/post", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tenantId: savedRow.tenant_id || undefined,
            listingId: editingListing.id,
            caption: dropCaption,
            imageUrl: savedRow.image_url || null,
            videoUrl: savedRow.video_walkthrough_url || null,
            mediaType: savedRow.video_walkthrough_url ? "video" : "image",
            platforms: ["facebook", "instagram", "linkedin"],
            transition: "Price Reduced",
            autoFormatPerPlatform: true,
          }),
        }).catch(() => {});
      }

      setEditingListing(null);
      setToast(
        isPriceDrop
          ? `Price reduced to $${nextPriceNum.toLocaleString()}! Status flipped to Price Reduced & auto-post triggered.`
          : resolvedStatus === "Under Contract" || resolvedStatus === "Pending"
          ? `Listing marked ${resolvedStatus} & automatically synced to Deals Pipeline!`
          : `Listing saved! Exact map pin updated & Custom Property Link is ${siteOrigin}/p/${
              cleanSlug || editingListing.id
            }`
      );
      setTimeout(() => setToast(""), 4500);
    } catch (err: any) {
      setEditErrorMsg(err?.message || "Could not save listing.");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleStatusChange = async (id: string, status: string) => {
    const target = listings.find((item) => item.id === id);

    if (
      target?.is_borrowed &&
      (status === "Under Contract" || status === "Pending" || status === "Sold")
    ) {
      const updated = listings.filter((item) => item.id !== id);
      setListings(updated);
      if (selectedListingId === id) {
        setSelectedListingId(updated[0]?.id || null);
      }
      await supabase.from("listings").delete().eq("id", id);
      setToast(
        `Courtesy listing "${target.address}" went ${status} and was automatically removed from your active listings.`
      );
      setTimeout(() => setToast(""), 5500);
      return;
    }

    const tag = status === "For Sale" ? "Active" : status;
    setListings((prev) =>
      prev.map((item) => (item.id === id ? { ...item, status, tag } : item))
    );
    await supabase.from("listings").update({ status, tag }).eq("id", id);
    if (target && (status === "Under Contract" || status === "Pending")) {
      void syncListingToDealsPipeline({ ...target, status, tag }, status);
      setToast(`"${target.address}" marked ${status} & synced to Deals Pipeline!`);
      setTimeout(() => setToast(""), 4500);
    }
  };

  const handleDelete = async (id: string) => {
    const updated = listings.filter((item) => item.id !== id);
    setListings(updated);
    if (selectedListingId === id) {
      setSelectedListingId(updated[0]?.id || null);
    }
    await supabase.from("listings").delete().eq("id", id);
  };

  const filtered = listings.filter((item) =>
    item.address?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const selectedListing =
    filtered.find((item) => item.id === selectedListingId) || filtered[0];

  const allPropTypesSelected =
    selectedPropTypes.length === FARM_PROPERTY_TYPES.length;
  const allStatusesSelected =
    selectedFarmStatuses.length === FARM_STATUS_OPTIONS.length;

  const currentPageAllChecked =
    paginatedSuggestions.length > 0 &&
    paginatedSuggestions.every((s) => checkedResultIds.has(s.id));

  return (
    <AppShell
      userEmail={userEmail}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search properties by address or zip..."
    >
      <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-semibold">
            Property Listings &amp; Auto-Prospecting
          </h1>
          <p className="text-sm text-gray-400">
            Zip-code farm finder, video walkthroughs, custom property links,
            expiration reminders, courtesy compliance, and 1-click Meta ads
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center bg-[#24282B] border border-gray-800 rounded-lg p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-medium transition cursor-pointer ${
                viewMode === "table"
                  ? "bg-green-600 text-white"
                  : "text-gray-400 hover:text-white"
              }`}
            >
              <Table2 size={13} />
              <span>Table</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-medium transition cursor-pointer ${
                viewMode === "cards"
                  ? "bg-green-600 text-white"
                  : "text-gray-400 hover:text-white"
              }`}
            >
              <LayoutGrid size={13} />
              <span>Cards</span>
            </button>
          </div>

          <div
            className={`inline-flex items-center rounded-lg border text-xs font-semibold overflow-hidden transition ${
              autoPostEnabled
                ? "bg-purple-600/20 border-purple-500/40 text-purple-300"
                : "bg-[#24282B] border-gray-700 text-gray-400"
            }`}
          >
            <button
              type="button"
              onClick={handleToggleAutoPost}
              className="flex items-center gap-1.5 px-3 py-2 cursor-pointer hover:bg-white/5 transition"
            >
              <Power size={13} />
              <span>Auto-Post: {autoPostEnabled ? "ON" : "OFF"}</span>
            </button>
            <select
              value={defaultRepostCount}
              onChange={(e) => handleRepostFrequencyChange(e.target.value)}
              title="Change how many times listings auto-post to social channels"
              aria-label="Auto-Post Frequency"
              className="bg-black/25 border-l border-purple-500/30 px-2.5 py-2 text-xs font-bold text-white outline-none cursor-pointer"
            >
              {AUTOPOST_FREQUENCY_OPTIONS.map((opt) => (
                <option
                  key={opt.value}
                  value={opt.value}
                  className="bg-[#1A1D1F] text-white"
                >
                  {opt.fullLabel}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleToggleBuyerBlast}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border cursor-pointer transition ${
              buyerBlastEnabled
                ? "bg-emerald-600/15 border-emerald-500/30 text-emerald-400"
                : "bg-[#24282B] border-gray-700 text-gray-400"
            }`}
          >
            <Send size={13} />
            <span>Text Buyers: {buyerBlastEnabled ? "ON" : "OFF"}</span>
          </button>

          <span
            className={`text-xs border rounded-lg px-2.5 py-2 font-medium ${
              isAtListingLimit
                ? "bg-amber-500/15 border-amber-500/40 text-amber-300"
                : "bg-[#24282B] border-gray-800 text-gray-300"
            }`}
          >
            {Number.isFinite(maxListings)
              ? `${listings.length} / ${maxListings} Listings`
              : `${listings.length} Listings (Unlimited)`}
          </span>

          <button
            type="button"
            onClick={() => handleOpenFarmModal("criteria")}
            className="flex items-center gap-1.5 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs sm:text-sm font-semibold px-3.5 py-2 rounded-lg transition-colors cursor-pointer"
          >
            <Handshake size={15} />
            <span>Courtesy Listings</span>
            <span className="px-1.5 py-0.5 rounded bg-red-500 text-white text-[9px] font-extrabold uppercase">
              BETA
            </span>
          </button>

          <div ref={addDropdownRef} className="relative">
            <button
              type="button"
              onClick={() => setShowAddDropdown((prev) => !prev)}
              className="flex items-center gap-1.5 bg-green-600 hover:bg-green-500 text-white text-xs sm:text-sm font-semibold px-4 py-2 rounded-lg transition-colors cursor-pointer"
            >
              <Plus size={15} />
              <span>Add Listing</span>
              <ChevronDown size={14} />
            </button>

            {showAddDropdown && (
              <div className="absolute right-0 mt-1.5 w-64 bg-[#181B1E] border border-gray-700 rounded-xl shadow-2xl py-1.5 z-40 text-xs text-gray-200">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddDropdown(false);
                    if (isAtListingLimit) {
                      setToast(
                        `You've reached your ${maxListings}-listing limit on the ${planTier} plan.`
                      );
                      return;
                    }
                    setIsModalOpen(true);
                  }}
                  className="w-full text-left px-4 py-2.5 hover:bg-gray-800 transition cursor-pointer font-medium"
                >
                  Add My Own Listing (Manual)
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenFarmModal("grab_url")}
                  className="w-full text-left px-4 py-2.5 hover:bg-gray-800 transition cursor-pointer font-medium"
                >
                  Grab Courtesy Listing (By URL)
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenFarmModal("criteria")}
                  className="w-full text-left px-4 py-2.5 hover:bg-gray-800 transition cursor-pointer font-medium flex items-center justify-between"
                >
                  <span>Courtesy Farm Listings</span>
                  <span className="px-1.5 py-0.5 rounded-full bg-red-500 text-white text-[9px] font-extrabold uppercase">
                    BETA
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenFarmModal("saved")}
                  className="w-full text-left px-4 py-2.5 hover:bg-gray-800 transition cursor-pointer font-medium border-t border-gray-800"
                >
                  Saved Courtesy Searches ({savedSearches.length})
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {savedSearches.length > 0 && !savedSearchBannerDismissed && (
        <div className="mb-4 bg-emerald-500/12 border border-emerald-500/35 text-emerald-200 text-xs px-4 py-3 rounded-xl flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
            <span>
              New active MLS listings match your saved search criteria for{" "}
              <strong className="text-white">
                {savedSearches
                  .map(
                    (s) =>
                      `${s.name}${
                        s.locations.length > 0
                          ? ` (${s.locations.join(", ")})`
                          : ""
                      }`
                  )
                  .join(" • ")}
              </strong>{" "}
              — do you want to review &amp; import to your account?
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSavedSearchBannerDismissed(true)}
              className="px-2.5 py-1.5 rounded-lg text-gray-300 hover:text-white cursor-pointer"
            >
              Dismiss
            </button>
            <button
              type="button"
              onClick={() => {
                setIsCourtesyModalOpen(true);
                applySavedSearch(savedSearches[0]);
              }}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
            >
              View / Select
            </button>
          </div>
        </div>
      )}

      {expiringAlerts.length > 0 && !expirationBannerDismissed && (
        <div className="mb-4 bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs px-4 py-3 rounded-xl flex items-start justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 font-semibold text-amber-300">
              <AlertTriangle size={15} className="shrink-0" />
              <span>
                Listing Expiration Reminder — Time to Request a Seller Extension:
              </span>
            </div>
            <ul className="space-y-1 pl-5 list-disc">
              {expiringAlerts.map((item) => {
                const days = getDaysUntilExpiration(item.expires_at);
                return (
                  <li key={item.id}>
                    <strong>{item.address}</strong>{" "}
                    {days !== null && days < 0
                      ? `expired ${Math.abs(days)} day(s) ago (${formatShortDate(
                          item.expires_at
                        )})`
                      : days === 0
                      ? `expires TODAY (${formatShortDate(item.expires_at)})`
                      : `expires in ${days} day(s) (${formatShortDate(
                          item.expires_at
                        )})`}{" "}
                    —{" "}
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(item)}
                      className="underline text-amber-300 hover:text-white font-semibold cursor-pointer"
                    >
                      Update Expiration Date
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <button
            type="button"
            onClick={() => setExpirationBannerDismissed(true)}
            title="Dismiss reminder for now"
            aria-label="Close expiration reminder"
            className="p-1 rounded-lg text-amber-300/80 hover:text-white hover:bg-amber-500/20 transition cursor-pointer shrink-0"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {signedAlertBanner && (
        <div className="mb-4 bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-semibold px-4 py-3 rounded-xl flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
            <span>{signedAlertBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setSignedAlertBanner("")}
            className="text-gray-400 hover:text-white cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {toast && (
        <div className="mb-5 bg-green-500/15 border border-green-500/30 text-green-300 text-xs px-4 py-3 rounded-xl flex items-center justify-between">
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast("")}
            className="text-gray-400 hover:text-white cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Map Territory Bar */}
      {selectedListing && (
        <div className="mb-3 bg-[#24282B] border border-gray-800 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-white">
          <div className="flex items-center gap-2 min-w-0">
            <MapPin size={15} className="text-green-400 shrink-0" />
            <span className="truncate">
              <strong>Selected Property:</strong> {selectedListing.address} ($
              {Number(selectedListing.price || 0).toLocaleString()})
            </span>
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                selectedListing.address || ""
              )}`}
              target="_blank"
              rel="noreferrer"
              className="text-sky-400 hover:text-sky-300 hover:underline inline-flex items-center gap-1 shrink-0 ml-1"
            >
              <span>Map Pin</span>
              <ExternalLink size={11} />
            </a>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={prospectingId === selectedListing.id}
              onClick={() =>
                runListingProspecting(
                  selectedListing,
                  "organic_only",
                  Number(defaultRepostCount) || 3
                )
              }
              className="px-3 py-1.5 rounded-lg bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/40 text-purple-300 font-medium cursor-pointer disabled:opacity-50"
            >
              {prospectingId === selectedListing.id
                ? "Posting..."
                : `Post This Listing Now (${
                    AUTOPOST_FREQUENCY_OPTIONS.find(
                      (o) => o.value === defaultRepostCount
                    )?.fullLabel || `${defaultRepostCount}x`
                  })`}
            </button>
            <button
              type="button"
              disabled={prospectingId === selectedListing.id}
              onClick={() =>
                runListingProspecting(selectedListing, "buyer_blast_only", 1)
              }
              className="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Send size={11} />
              <span>Text Matched Buyers</span>
            </button>
            <button
              type="button"
              onClick={() =>
                router.push(`/ads?listingId=${selectedListing.id}`)
              }
              className="px-3 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/40 text-blue-300 font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <Megaphone size={12} />
              <span>Launch FB &amp; IG Ad</span>
            </button>
          </div>
        </div>
      )}

      {/* Interactive Map Banner */}
      <div className="h-80 w-full bg-[#24282B] border border-gray-800 rounded-xl overflow-hidden mb-6 relative">
        <ListingsMap
          listings={filtered}
          selectedListingId={selectedListingId}
          onSelectListing={(id) => setSelectedListingId(id)}
        />
      </div>

      {/* Table View */}
      {viewMode === "table" ? (
        <div className="bg-[#24282B] border border-gray-800 rounded-xl overflow-x-auto text-white">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-gray-800 text-xs text-gray-400 uppercase bg-[#1A1D1F]">
                <th className="py-3.5 px-6">Listings &amp; Property Link</th>
                <th className="py-3.5 px-4">Added / Expires</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-center">Views</th>
                <th className="py-3.5 px-4 text-center">Leads</th>
                <th className="py-3.5 px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-gray-500">
                    No properties found matching your search.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const viewsVal = Math.max(
                    Number(viewCounts[item.id] ?? 0),
                    Number(item.views_count || 0)
                  );
                  const leadsVal = Number(
                    leadCounts[item.id] ?? item.leads_count ?? 0
                  );
                  const isSelected = selectedListingId === item.id;
                  const listingUrl = getListingUrl(item);
                  const daysLeft = getDaysUntilExpiration(item.expires_at);
                  const cleanCourtesy = sanitizeCourtesyText(
                    item.courtesy_of || ""
                  );
                  const hasWalkthrough = Boolean(
                    item.video_walkthrough_url &&
                      String(item.video_walkthrough_url).trim()
                  );

                  return (
                    <tr
                      key={item.id}
                      onClick={() => setSelectedListingId(item.id)}
                      className={`transition-colors cursor-pointer ${
                        isSelected ? "bg-green-500/5" : "hover:bg-[#2A2E32]/60"
                      }`}
                    >
                      <td className="py-4 px-6">
                        <div className="flex items-center gap-3.5">
                          <div className="w-14 h-11 rounded-lg bg-[#1A1D1F] overflow-hidden shrink-0 border border-gray-800 flex items-center justify-center">
                            {item.image_url ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={item.image_url}
                                alt={item.address}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <ImageIcon size={16} className="text-gray-600" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-gray-100 truncate max-w-xs sm:max-w-sm">
                                {item.address}
                              </span>
                              {item.is_borrowed && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                  <Handshake size={10} />
                                  Courtesy Listing
                                </span>
                              )}
                              {hasWalkthrough && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30">
                                  <Film size={10} />
                                  Video Tour
                                </span>
                              )}
                            </div>
                            {item.is_borrowed && cleanCourtesy && (
                              <div className="text-[11px] text-amber-300/90 mt-0.5">
                                Listing courtesy of {cleanCourtesy}
                              </div>
                            )}
                            <div className="text-xs text-gray-400 flex items-center gap-2 mt-0.5">
                              <span className="text-green-400 font-semibold">
                                ${Number(item.price || 0).toLocaleString()}
                              </span>
                              <span>•</span>
                              <span>
                                {item.beds || 0} bd / {item.baths || 0} ba
                              </span>
                              {Number(item.sqft) > 0 && (
                                <>
                                  <span>•</span>
                                  <span>
                                    {Number(item.sqft).toLocaleString()} sqft
                                  </span>
                                </>
                              )}
                            </div>

                            <div
                              className="flex flex-wrap items-center gap-3 mt-1 text-[11px]"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <a
                                href={listingUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300 hover:underline truncate max-w-[220px]"
                                title={listingUrl}
                              >
                                <Link2 size={11} className="shrink-0" />
                                <span className="truncate">
                                  {getListingShortPath(item)}
                                </span>
                                <ExternalLink size={10} className="shrink-0" />
                              </a>
                              <button
                                type="button"
                                onClick={() => handleCopyListingLink(item)}
                                className="text-gray-400 hover:text-emerald-400 inline-flex items-center gap-1 cursor-pointer"
                                title="Copy Custom Property Link"
                              >
                                {copiedListingId === item.id ? (
                                  <span className="text-emerald-400 font-semibold">
                                    Copied!
                                  </span>
                                ) : (
                                  <Copy size={11} />
                                )}
                              </button>
                              <a
                                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                                  item.address || ""
                                )}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 hover:underline"
                                title="View exact property pin & nearby places on Google Maps"
                              >
                                <MapPin size={11} className="shrink-0" />
                                <span>Map Pin</span>
                              </a>
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-4 px-4 text-xs">
                        <div className="text-gray-300 flex items-center gap-1">
                          <Calendar size={11} className="text-white" />
                          <span>Added: {formatShortDate(item.created_at)}</span>
                        </div>
                        {item.expires_at ? (
                          <div
                            className={`mt-1 text-[11px] font-medium ${
                              daysLeft !== null && daysLeft < 0
                                ? "text-red-400"
                                : daysLeft !== null && daysLeft <= 14
                                ? "text-amber-300"
                                : "text-gray-400"
                            }`}
                          >
                            Exp: {formatShortDate(item.expires_at)}
                            {daysLeft !== null && daysLeft <= 14 && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold">
                                {daysLeft < 0
                                  ? "Expired"
                                  : daysLeft === 0
                                  ? "Today"
                                  : `${daysLeft}d left`}
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="mt-1 text-[11px] text-gray-500">
                            No exp. date set
                          </div>
                        )}
                      </td>

                      <td
                        className="py-4 px-4"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <select
                          value={item.status}
                          onChange={(e) =>
                            handleStatusChange(item.id, e.target.value)
                          }
                          className={`text-xs font-medium px-2.5 py-1 rounded-lg border outline-none cursor-pointer ${getStatusSelectClass(
                            item.status
                          )}`}
                        >
                          {LISTING_STATUSES.map((st) => (
                            <option
                              key={st}
                              value={st}
                              className="bg-[#1A1D1F] text-white"
                            >
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="py-4 px-4 text-center">
                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-200">
                          <Eye size={14} className="text-gray-400" />
                          {viewsVal.toLocaleString()}
                        </span>
                      </td>

                      <td className="py-4 px-4 text-center">
                        <span
                          className={`inline-flex items-center gap-1.5 text-sm font-semibold px-2.5 py-0.5 rounded-full ${
                            leadsVal > 0
                              ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                              : "text-gray-400"
                          }`}
                        >
                          <Users size={13} />
                          {leadsVal}
                        </span>
                      </td>

                      <td
                        className="py-4 px-6 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              router.push(`/ads?listingId=${item.id}`)
                            }
                            className="bg-green-600 hover:bg-green-500 text-white text-xs font-semibold px-3.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition cursor-pointer shadow-xs"
                          >
                            <Megaphone size={13} />
                            <span>Market Listing</span>
                          </button>

                          <button
                            type="button"
                            title="Edit Listing, Video Walkthrough, Zip Code & Expiration"
                            onClick={() => handleOpenEdit(item)}
                            className="text-gray-400 hover:text-white p-1.5 rounded-lg hover:bg-gray-800 transition cursor-pointer"
                          >
                            <Pencil size={15} />
                          </button>

                          <button
                            type="button"
                            title="Copy Custom Property Link"
                            onClick={() => handleCopyListingLink(item)}
                            className={`p-1.5 rounded-lg transition cursor-pointer ${
                              copiedListingId === item.id
                                ? "bg-emerald-500/20 text-emerald-400"
                                : "text-gray-400 hover:text-green-400 hover:bg-gray-800"
                            }`}
                          >
                            {copiedListingId === item.id ? (
                              <CheckCircle2 size={15} />
                            ) : (
                              <Share2 size={15} />
                            )}
                          </button>

                          <button
                            type="button"
                            title="Delete Listing"
                            onClick={() => {
                              if (confirm("Delete this listing?"))
                                handleDelete(item.id);
                            }}
                            className="text-gray-500 hover:text-red-400 p-1.5 rounded-lg hover:bg-gray-800 transition cursor-pointer"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((item) => {
            const viewsVal = Math.max(
              Number(viewCounts[item.id] ?? 0),
              Number(item.views_count || 0)
            );
            const leadsVal = Number(
              leadCounts[item.id] ?? item.leads_count ?? 0
            );
            const listingUrl = getListingUrl(item);
            const daysLeft = getDaysUntilExpiration(item.expires_at);
            const cleanCourtesy = sanitizeCourtesyText(item.courtesy_of || "");
            const hasWalkthrough = Boolean(
              item.video_walkthrough_url &&
                String(item.video_walkthrough_url).trim()
            );

            return (
              <div
                key={item.id}
                onClick={() => setSelectedListingId(item.id)}
                className={`bg-[#24282B] border rounded-xl overflow-hidden cursor-pointer transition-all ${
                  selectedListingId === item.id
                    ? "border-green-500 ring-1 ring-green-500"
                    : "border-gray-800 hover:border-gray-600"
                }`}
              >
                <div className="h-48 bg-[#1A1D1F] relative">
                  {item.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.image_url}
                      alt={item.address}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-gray-600">
                      <ImageIcon size={32} className="mb-2" />
                      <span className="text-xs">No Photo Available</span>
                    </div>
                  )}
                  <div className="absolute top-3 left-3 flex items-center gap-1.5 flex-wrap">
                    <span className="bg-black/70 backdrop-blur-md text-white text-[10px] px-2 py-1 rounded border border-gray-700">
                      {item.status || item.tag || "New"}
                    </span>
                    {item.is_borrowed && (
                      <span className="bg-amber-600/85 backdrop-blur-md text-white text-[10px] px-2 py-1 rounded font-semibold">
                        Courtesy Listing
                      </span>
                    )}
                    {hasWalkthrough && (
                      <span className="bg-sky-600/85 backdrop-blur-md text-white text-[10px] px-2 py-1 rounded font-semibold inline-flex items-center gap-1">
                        <Film size={10} /> Video Tour
                      </span>
                    )}
                  </div>
                  <div className="absolute top-3 right-3 flex items-center gap-1.5">
                    <span className="bg-black/70 backdrop-blur-md text-gray-200 text-[10px] px-2 py-1 rounded border border-gray-700 inline-flex items-center gap-1">
                      <Eye size={10} /> {viewsVal}
                    </span>
                    <span className="bg-black/70 backdrop-blur-md text-emerald-400 text-[10px] px-2 py-1 rounded border border-emerald-500/40 inline-flex items-center gap-1 font-semibold">
                      <Users size={10} /> {leadsVal}
                    </span>
                  </div>
                </div>

                <div className="p-4 space-y-3">
                  <div>
                    <div className="flex justify-between items-start gap-2">
                      <h3 className="font-semibold text-gray-100 leading-tight">
                        {item.address}
                      </h3>
                      <span className="text-green-400 font-bold whitespace-nowrap">
                        ${Number(item.price).toLocaleString()}
                      </span>
                    </div>
                    {item.is_borrowed && cleanCourtesy && (
                      <div className="text-[11px] text-amber-300/90 mt-1">
                        Listing courtesy of {cleanCourtesy}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-gray-400">
                    <span>Added: {formatShortDate(item.created_at)}</span>
                    {item.expires_at && (
                      <span
                        className={
                          daysLeft !== null && daysLeft <= 14
                            ? "text-amber-300 font-semibold"
                            : "text-gray-400"
                        }
                      >
                        Exp: {formatShortDate(item.expires_at)}
                      </span>
                    )}
                  </div>

                  <div
                    className="flex items-center justify-between gap-2 bg-[#111315] border border-gray-800 rounded-lg px-2.5 py-1.5 text-[11px]"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <a
                      href={listingUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-sky-400 hover:text-sky-300 truncate"
                    >
                      <Link2 size={11} className="shrink-0" />
                      <span className="truncate">
                        {getListingShortPath(item)}
                      </span>
                      <ExternalLink size={10} className="shrink-0" />
                    </a>
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                        item.address || ""
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-emerald-400 hover:underline inline-flex items-center gap-1 shrink-0"
                    >
                      <MapPin size={11} />
                      <span>Map</span>
                    </a>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-800">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        router.push(`/ads?listingId=${item.id}`);
                      }}
                      className="text-xs px-3 py-1.5 rounded-lg bg-green-600 hover:bg-green-500 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Megaphone size={12} />
                      <span>Market Listing</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenEdit(item);
                      }}
                      className="text-xs text-gray-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Pencil size={13} />
                      <span>Edit</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <SocialAutoposterModal
        isOpen={Boolean(socialListing)}
        onClose={() => setSocialListing(null)}
        tenantId={tenantId}
        listing={socialListing}
      />

      <MetaAdLauncherModal
        isOpen={Boolean(adKitModal)}
        onClose={() => setAdKitModal(null)}
        tenantId={tenantId}
        listing={adKitModal?.listing || null}
        adKit={adKitModal?.adKit || null}
      />

      {/* ZIP-CODE & CITY COURTESY FARM FINDER MODAL (BETA) */}
      {isCourtesyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="bg-[#1A1D1F] border border-amber-500/40 rounded-2xl p-6 w-full max-w-4xl shadow-2xl overflow-y-auto max-h-[92vh] text-white space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-400 mb-1">
                  <Handshake size={14} />
                  <span>Courtesy Farm Listings</span>
                  <span className="px-1.5 py-0.5 rounded-full bg-red-500 text-white text-[9px] font-extrabold uppercase">
                    BETA
                  </span>
                </div>
                <h2 className="text-xl font-semibold">
                  Search Active Courtesy Listings by Zip Code or City
                </h2>
                <p className="text-xs text-gray-400 mt-0.5">
                  {Number.isFinite(maxListings)
                    ? `${remainingQuota} listing slot(s) remaining from your ${maxListings}-listing plan quota.`
                    : "Unlimited listing imports active on your plan."}{" "}
                  Every courtesy listing automatically stamps{" "}
                  <strong className="text-amber-300">
                    &ldquo;Listing courtesy of [Agent &amp; Brokerage]&rdquo;
                  </strong>
                  .
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCourtesyModalOpen(false)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-[#111315] p-1 rounded-xl text-xs font-semibold">
              <button
                type="button"
                onClick={() => setCourtesyTab("criteria")}
                className={`py-2 px-2 rounded-lg transition cursor-pointer ${
                  courtesyTab === "criteria"
                    ? "bg-amber-600 text-white"
                    : "text-gray-400 hover:text-white"
                }`}
              >
                1. Zip / Criteria
              </button>
              <button
                type="button"
                onClick={() => setCourtesyTab("results")}
                className={`py-2 px-2 rounded-lg transition cursor-pointer ${
                  courtesyTab === "results"
                    ? "bg-amber-600 text-white"
                    : "text-gray-400 hover:text-white"
                }`}
              >
                2. Results ({visibleAiSuggestions.length})
              </button>
              <button
                type="button"
                onClick={() => setCourtesyTab("import")}
                className={`py-2 px-2 rounded-lg transition cursor-pointer ${
                  courtesyTab === "import"
                    ? "bg-amber-600 text-white"
                    : "text-gray-400 hover:text-white"
                }`}
              >
                3. Grab / Inspect Listing
              </button>
              <button
                type="button"
                onClick={() => setCourtesyTab("saved")}
                className={`py-2 px-2 rounded-lg transition cursor-pointer ${
                  courtesyTab === "saved"
                    ? "bg-amber-600 text-white"
                    : "text-gray-400 hover:text-white"
                }`}
              >
                Saved Searches ({savedSearches.length})
              </button>
            </div>

            {courtesyTab === "criteria" && (
              <div className="bg-[#111315] border border-gray-800 rounded-xl p-5 space-y-4 text-xs">
                <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                  Criteria
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-gray-300 font-semibold mb-1">
                      Saved Search Name (Optional)
                    </label>
                    <input
                      type="text"
                      value={savedSearchName}
                      onChange={(e) => setSavedSearchName(e.target.value)}
                      placeholder="e.g. Mandarin & Orange Park 3 bed+ $250,000+"
                      className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-gray-300 font-semibold mb-1">
                      Add Location (Any 5-Digit Zip Code or City, State)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={locationInput}
                        onChange={(e) => setLocationInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleAddLocationTag();
                          }
                        }}
                        placeholder="Enter any Zip Code (or multiple zips) + Enter"
                        className="flex-1 bg-[#1A1D1F] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-amber-500"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddLocationTag()}
                        className="px-3.5 py-2 rounded-lg bg-gray-800 hover:bg-gray-700 text-white font-semibold cursor-pointer"
                      >
                        + Add
                      </button>
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] text-gray-400 mb-1.5">
                    <span>
                      Active Zip Codes &amp; Cities (Enter one or multiple —
                      results paginate across all matching properties):
                    </span>
                    {locationTags.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setLocationTags([])}
                        className="text-red-400 hover:text-red-300 underline cursor-pointer"
                      >
                        Clear All
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {locationTags.length === 0 ? (
                      <span className="text-gray-500 italic">
                        No zip codes added yet — type any 5-digit Zip Code or
                        City, State above and click + Add (or Search).
                      </span>
                    ) : (
                      locationTags.map((loc) => (
                        <span
                          key={loc}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-200 font-semibold"
                        >
                          <MapPin size={11} className="text-amber-400" />
                          <span>{loc}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setLocationTags((prev) =>
                                prev.filter((item) => item !== loc)
                              )
                            }
                            className="text-amber-300 hover:text-white cursor-pointer"
                          >
                            <X size={12} />
                          </button>
                        </span>
                      ))
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div ref={propTypeDropdownRef} className="relative">
                    <label className="block text-gray-300 font-semibold mb-1">
                      Property Type
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowPropTypeMenu((p) => !p)}
                      className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-3 py-2 text-left text-gray-200 flex items-center justify-between cursor-pointer"
                    >
                      <span className="truncate">
                        {allPropTypesSelected
                          ? "All Property Types"
                          : selectedPropTypes.length === 0
                          ? "Display by Property Type"
                          : selectedPropTypes.join(", ")}
                      </span>
                      <ChevronDown size={14} className="text-gray-400 shrink-0" />
                    </button>

                    {showPropTypeMenu && (
                      <div className="absolute left-0 right-0 mt-1 bg-[#1A1D1F] border border-gray-700 rounded-xl shadow-2xl p-2.5 z-30 space-y-2">
                        <label className="flex items-center gap-2 px-2 py-1 hover:bg-gray-800 rounded cursor-pointer font-semibold text-white">
                          <input
                            type="checkbox"
                            checked={allPropTypesSelected}
                            onChange={() =>
                              setSelectedPropTypes(
                                allPropTypesSelected
                                  ? []
                                  : [...FARM_PROPERTY_TYPES]
                              )
                            }
                            className="accent-emerald-500"
                          />
                          <span>[Select all]</span>
                        </label>
                        {FARM_PROPERTY_TYPES.map((pt) => {
                          const checked = selectedPropTypes.includes(pt);
                          return (
                            <label
                              key={pt}
                              className="flex items-center gap-2 px-2 py-1 hover:bg-gray-800 rounded cursor-pointer text-gray-200"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setSelectedPropTypes((prev) =>
                                    checked
                                      ? prev.filter((x) => x !== pt)
                                      : [...prev, pt]
                                  )
                                }
                                className="accent-emerald-500"
                              />
                              <span>{pt}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div ref={statusDropdownRef} className="relative">
                    <label className="block text-gray-300 font-semibold mb-1">
                      Status
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowStatusMenu((p) => !p)}
                      className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-3 py-2 text-left text-gray-200 flex items-center justify-between cursor-pointer"
                    >
                      <span className="truncate">
                        {allStatusesSelected
                          ? "Just Listed & Active"
                          : selectedFarmStatuses.length === 0
                          ? "Display by Status"
                          : selectedFarmStatuses
                              .map((s) =>
                                s === "just_listed" ? "Just Listed" : "Active"
                              )
                              .join(", ")}
                      </span>
                      <ChevronDown size={14} className="text-gray-400 shrink-0" />
                    </button>

                    {showStatusMenu && (
                      <div className="absolute left-0 right-0 mt-1 bg-[#1A1D1F] border border-gray-700 rounded-xl shadow-2xl p-2.5 z-30 space-y-2">
                        <label className="flex items-center gap-2 px-2 py-1 hover:bg-gray-800 rounded cursor-pointer font-semibold text-white">
                          <input
                            type="checkbox"
                            checked={allStatusesSelected}
                            onChange={() =>
                              setSelectedFarmStatuses(
                                allStatusesSelected
                                  ? []
                                  : FARM_STATUS_OPTIONS.map((o) => o.id)
                              )
                            }
                            className="accent-emerald-500"
                          />
                          <span>[Select all]</span>
                        </label>
                        {FARM_STATUS_OPTIONS.map((st) => {
                          const checked = selectedFarmStatuses.includes(st.id);
                          return (
                            <label
                              key={st.id}
                              className="flex items-center gap-2 px-2 py-1 hover:bg-gray-800 rounded cursor-pointer text-gray-200"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setSelectedFarmStatuses((prev) =>
                                    checked
                                      ? prev.filter((x) => x !== st.id)
                                      : [...prev, st.id]
                                  )
                                }
                                className="accent-emerald-500"
                              />
                              <span>{st.label}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-gray-300 font-semibold mb-1">
                      Bedrooms
                    </label>
                    <select
                      value={farmMinBeds}
                      onChange={(e) => setFarmMinBeds(e.target.value)}
                      className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                    >
                      <option value="0">0+ (Any)</option>
                      <option value="1">1+ Beds</option>
                      <option value="2">2+ Beds</option>
                      <option value="3">3+ Beds</option>
                      <option value="4">4+ Beds</option>
                      <option value="5">5+ Beds</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-gray-300 font-semibold mb-1">
                      Bathrooms
                    </label>
                    <select
                      value={farmMinBaths}
                      onChange={(e) => setFarmMinBaths(e.target.value)}
                      className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                    >
                      <option value="0">0+ (Any)</option>
                      <option value="1">1+ Baths</option>
                      <option value="2">2+ Baths</option>
                      <option value="3">3+ Baths</option>
                      <option value="4">4+ Baths</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-gray-300 font-semibold mb-1">
                      Min Price ($)
                    </label>
                    <input
                      type="number"
                      placeholder="e.g. 200000"
                      value={farmMinPrice}
                      onChange={(e) => setFarmMinPrice(e.target.value)}
                      className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-gray-300 font-semibold mb-1">
                      Max Price ($)
                    </label>
                    <input
                      type="number"
                      placeholder="e.g. 650000"
                      value={farmMaxPrice}
                      onChange={(e) => setFarmMaxPrice(e.target.value)}
                      className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-gray-800">
                  <div>
                    {officeBrokerageName ? (
                      <label className="inline-flex items-center gap-2 text-gray-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={prioritizeOwnOffice}
                          onChange={(e) =>
                            handleTogglePrioritizeOffice(e.target.checked)
                          }
                          className="accent-amber-500 w-4 h-4"
                        />
                        <span>
                          Pin <strong>{officeBrokerageName}</strong> listings
                          first
                        </span>
                      </label>
                    ) : (
                      <span className="text-[11px] text-gray-500">
                        Tip: Add your Brokerage Name in{" "}
                        <a
                          href="/settings"
                          className="text-amber-400 hover:underline"
                        >
                          Settings
                        </a>{" "}
                        to pin your office&apos;s listings first.
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={loadingSuggestions}
                      onClick={() => runFarmSearch(undefined, false)}
                      className="px-4 py-2.5 rounded-lg bg-gray-800 hover:bg-gray-700 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Search size={13} />
                      <span>Search Only</span>
                    </button>
                    <button
                      type="button"
                      disabled={loadingSuggestions}
                      onClick={() => runFarmSearch(undefined, true)}
                      className="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Bookmark size={13} />
                      <span>Save &amp; Find Listings -&gt;</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {courtesyTab === "results" && (
              <div className="space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 bg-[#111315] border border-gray-800 rounded-xl p-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-gray-400 font-semibold uppercase text-[11px]">
                      Search Criteria:
                    </span>
                    {savedSearches.length > 0 ? (
                      <select
                        value={activeSavedSearchId}
                        onChange={(e) => {
                          const found = savedSearches.find(
                            (s) => s.id === e.target.value
                          );
                          if (found) applySavedSearch(found);
                        }}
                        className="bg-[#1A1D1F] border border-gray-700 rounded-lg px-3 py-1.5 text-white outline-none"
                      >
                        <option value="">
                          Current (
                          {locationTags.length > 0
                            ? locationTags.join(", ")
                            : "No Zip Selected"}{" "}
                          — {visibleAiSuggestions.length} listings)
                        </option>
                        {savedSearches.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                            {s.locations.length > 0
                              ? ` (${s.locations.join(", ")})`
                              : ""}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="font-semibold text-amber-300">
                        {locationTags.length > 0
                          ? `${locationTags.join(", ")} (${
                              visibleAiSuggestions.length
                            } active listings)`
                          : "Enter a Zip Code in Tab 1 to search"}
                      </span>
                    )}

                    {officeBrokerageName && visibleAiSuggestions.length > 0 && (
                      <label className="inline-flex items-center gap-1.5 text-gray-300 cursor-pointer pl-2 border-l border-gray-800">
                        <input
                          type="checkbox"
                          checked={prioritizeOwnOffice}
                          onChange={(e) =>
                            handleTogglePrioritizeOffice(e.target.checked)
                          }
                          className="accent-amber-500"
                        />
                        <span>
                          Pin <strong>{officeBrokerageName}</strong> first
                        </span>
                      </label>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setCourtesyTab("criteria")}
                    className="text-sky-400 hover:underline font-semibold cursor-pointer"
                  >
                    Edit Zip Codes / Filters
                  </button>
                </div>

                {batchImporting && (
                  <div className="bg-emerald-500/15 border border-emerald-500/40 rounded-xl p-3.5 flex items-center gap-3 text-emerald-200">
                    <Loader2
                      size={18}
                      className="animate-spin text-emerald-400 shrink-0"
                    />
                    <span className="font-semibold">{batchProgressText}</span>
                  </div>
                )}

                {loadingSuggestions ? (
                  <div className="py-14 text-center text-gray-400 space-y-2 bg-[#111315] border border-gray-800 rounded-xl">
                    <Loader2
                      size={24}
                      className="animate-spin mx-auto text-amber-400"
                    />
                    <div>
                      Searching live MLS courtesy listings across{" "}
                      <strong>{locationTags.join(", ")}</strong>...
                    </div>
                  </div>
                ) : visibleAiSuggestions.length === 0 ? (
                  <div className="bg-[#111315] border border-gray-800 rounded-xl p-8 text-center space-y-3">
                    <p className="text-gray-300 font-medium">
                      {locationTags.length === 0
                        ? "Enter any 5-digit Zip Code or City in Tab 1 to pull all matching active properties."
                        : "No un-imported active listings matched those exact filters. Try broadening your price range or adding another Zip Code."}
                    </p>
                    <button
                      type="button"
                      onClick={() => setCourtesyTab("criteria")}
                      className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold cursor-pointer"
                    >
                      {locationTags.length === 0
                        ? "Enter Zip Code / City"
                        : "Adjust Zip Codes & Criteria"}
                    </button>
                  </div>
                ) : (
                  <div className="bg-[#111315] border border-gray-800 rounded-xl overflow-hidden">
                    <div className="max-h-[420px] overflow-y-auto">
                      <table className="w-full text-left border-collapse">
                        <thead className="sticky top-0 bg-[#181B1E] border-b border-gray-800 text-[11px] uppercase text-gray-400 z-10">
                          <tr>
                            <th className="py-3 px-3.5 w-9">
                              <input
                                type="checkbox"
                                checked={currentPageAllChecked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setCheckedResultIds((prev) => {
                                      const next = new Set(prev);
                                      const maxAllowed = Number.isFinite(
                                        maxListings
                                      )
                                        ? remainingQuota
                                        : visibleAiSuggestions.length;
                                      for (const s of paginatedSuggestions) {
                                        if (next.size >= maxAllowed) break;
                                        next.add(s.id);
                                      }
                                      return next;
                                    });
                                  } else {
                                    setCheckedResultIds((prev) => {
                                      const next = new Set(prev);
                                      paginatedSuggestions.forEach((s) =>
                                        next.delete(s.id)
                                      );
                                      return next;
                                    });
                                  }
                                }}
                                title="Select rows on this page"
                                className="accent-emerald-500 cursor-pointer"
                              />
                            </th>
                            <th className="py-3 px-3">Listings</th>
                            <th className="py-3 px-3">List Price</th>
                            <th className="py-3 px-3">Beds</th>
                            <th className="py-3 px-3">Baths</th>
                            <th className="py-3 px-3">Date / MLS</th>
                            <th className="py-3 px-3.5 text-right">Inspect</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-800/80 text-xs">
                          {paginatedSuggestions.map((sug) => {
                            const isChecked = checkedResultIds.has(sug.id);
                            const isPullingThis =
                              selectingSuggestionId === sug.id;
                            return (
                              <tr
                                key={sug.id}
                                onClick={() => toggleResultCheckbox(sug.id)}
                                className={`transition cursor-pointer ${
                                  isChecked
                                    ? "bg-emerald-500/10"
                                    : "hover:bg-white/5"
                                }`}
                              >
                                <td
                                  className="py-3 px-3.5"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={() =>
                                      toggleResultCheckbox(sug.id)
                                    }
                                    className="accent-emerald-500 cursor-pointer"
                                  />
                                </td>
                                <td className="py-3 px-3">
                                  <div className="flex items-center gap-3">
                                    <div className="w-12 h-10 rounded-lg bg-[#1A1D1F] border border-gray-800 overflow-hidden shrink-0 flex items-center justify-center">
                                      {sug.imageUrl ? (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img
                                          src={sug.imageUrl}
                                          alt={sug.street}
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        <Building2
                                          size={15}
                                          className="text-gray-600"
                                        />
                                      )}
                                    </div>
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5">
                                        <span className="font-bold text-sky-300 truncate max-w-[240px]">
                                          {sug.street},
                                        </span>
                                        {sug.isSameOffice && (
                                          <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[9px] font-bold shrink-0">
                                            {officeBrokerageName || "Office"}{" "}
                                            Match
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[11px] text-gray-300">
                                        {sug.city}, {sug.state} {sug.zipCode}
                                      </div>
                                      {sug.courtesyOf && (
                                        <div className="text-[10px] text-amber-300/90 truncate max-w-[280px]">
                                          Courtesy of {sug.courtesyOf}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </td>
                                <td className="py-3 px-3 font-bold text-emerald-400">
                                  ${Number(sug.price || 0).toLocaleString()}
                                </td>
                                <td className="py-3 px-3 text-gray-200">
                                  {sug.beds} Beds
                                </td>
                                <td className="py-3 px-3 text-gray-200">
                                  {sug.baths} Baths
                                </td>
                                <td className="py-3 px-3 text-[11px] text-gray-400">
                                  <div>{sug.listedDate || "Active"}</div>
                                  {sug.mlsNumber && (
                                    <div className="text-[10px] text-gray-500">
                                      MLS #{sug.mlsNumber}
                                    </div>
                                  )}
                                </td>
                                <td
                                  className="py-3 px-3.5 text-right"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    disabled={extractingZillow || batchImporting}
                                    onClick={() => handlePickAiSuggestion(sug)}
                                    title="Inspect & pull full photo gallery + description"
                                    className="w-8 h-8 rounded-full bg-gray-800 hover:bg-amber-600 text-gray-200 hover:text-white inline-flex items-center justify-center transition cursor-pointer disabled:opacity-50"
                                  >
                                    {isPullingThis ? (
                                      <Loader2
                                        size={13}
                                        className="animate-spin"
                                      />
                                    ) : (
                                      <Eye size={14} />
                                    )}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {totalResultPages > 1 && (
                      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#181B1E] border-t border-gray-800 text-xs">
                        <span className="text-gray-400">
                          Showing{" "}
                          <strong className="text-white">
                            {(resultsPage - 1) * RESULTS_PER_PAGE + 1}–
                            {Math.min(
                              resultsPage * RESULTS_PER_PAGE,
                              visibleAiSuggestions.length
                            )}
                          </strong>{" "}
                          of{" "}
                          <strong className="text-emerald-400">
                            {visibleAiSuggestions.length}
                          </strong>{" "}
                          properties (Page {resultsPage} of {totalResultPages})
                        </span>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={resultsPage <= 1}
                            onClick={() =>
                              setResultsPage((p) => Math.max(1, p - 1))
                            }
                            className="px-2.5 py-1 rounded bg-gray-800 hover:bg-gray-700 disabled:opacity-40 text-white font-semibold cursor-pointer"
                          >
                            Prev
                          </button>

                          {Array.from(
                            { length: Math.min(7, totalResultPages) },
                            (_, idx) => {
                              const startPage = Math.max(
                                1,
                                Math.min(
                                  resultsPage - 3,
                                  Math.max(1, totalResultPages - 6)
                                )
                              );
                              const pageNum = startPage + idx;
                              if (pageNum > totalResultPages) return null;
                              return (
                                <button
                                  key={pageNum}
                                  type="button"
                                  onClick={() => setResultsPage(pageNum)}
                                  className={`w-7 h-7 rounded font-bold cursor-pointer ${
                                    resultsPage === pageNum
                                      ? "bg-amber-600 text-white"
                                      : "bg-gray-800 hover:bg-gray-700 text-gray-300"
                                  }`}
                                >
                                  {pageNum}
                                </button>
                              );
                            }
                          )}

                          <button
                            type="button"
                            disabled={resultsPage >= totalResultPages}
                            onClick={() =>
                              setResultsPage((p) =>
                                Math.min(totalResultPages, p + 1)
                              )
                            }
                            className="px-2.5 py-1 rounded bg-gray-800 hover:bg-gray-700 disabled:opacity-40 text-white font-semibold cursor-pointer"
                          >
                            Next
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-gray-800">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={checkedResultIds.size === 0 || batchImporting}
                      onClick={handleBatchImportChecked}
                      className="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold cursor-pointer inline-flex items-center gap-1.5"
                    >
                      {batchImporting && (
                        <Loader2 size={14} className="animate-spin" />
                      )}
                      <span>
                        Import{" "}
                        {checkedResultIds.size > 0
                          ? `(${checkedResultIds.size})`
                          : ""}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={checkedResultIds.size === 0 || batchImporting}
                      onClick={handleRejectCheckedResults}
                      className="px-4 py-2.5 rounded-lg bg-[#111315] hover:bg-red-500/15 border border-gray-700 hover:border-red-500/40 text-red-400 font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsCourtesyModalOpen(false)}
                      className="px-4 py-2.5 rounded-lg bg-[#111315] hover:bg-gray-800 border border-gray-700 text-gray-300 font-semibold cursor-pointer"
                    >
                      Close
                    </button>
                  </div>

                  <span className="text-[11px] text-gray-400">
                    Tip: Check listings across multiple pages and click{" "}
                    <strong>Import</strong>, or click the{" "}
                    <strong>Eye icon</strong> to inspect all photos &amp;
                    remarks first.
                  </span>
                </div>
              </div>
            )}

            {courtesyTab === "import" && (
              <form
                onSubmit={handleSaveCourtesyListing}
                className="space-y-3.5 text-xs"
              >
                {extractingZillow ? (
                  <div className="bg-amber-500/15 border border-amber-500/40 rounded-xl p-3.5 flex items-center gap-3 text-amber-200">
                    <Loader2
                      size={18}
                      className="animate-spin text-amber-400 shrink-0"
                    />
                    <div>
                      <div className="font-semibold text-amber-300">
                        Importing All Real MLS Photos (Up to 68), Full
                        Description &amp; Brokerage Attribution...
                      </div>
                      <div className="text-[11px] opacity-90">
                        Uploading high-res photos to your workspace — this
                        typically takes 3–5 seconds.
                      </div>
                    </div>
                  </div>
                ) : (
                  zillowPhotoNotice && (
                    <div
                      className={`rounded-xl p-3 border text-xs flex items-center gap-2 ${
                        courtesyPreviewPhotos.length > 0
                          ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                          : "bg-amber-500/15 border-amber-500/40 text-amber-200"
                      }`}
                    >
                      {courtesyPreviewPhotos.length > 0 && (
                        <CheckCircle2 size={15} className="shrink-0" />
                      )}
                      <span>{zillowPhotoNotice}</span>
                    </div>
                  )
                )}

                <div className="bg-[#111315] border border-gray-800 rounded-xl p-3 space-y-2">
                  <label className="block text-gray-300 font-semibold">
                    Grab Courtesy Listing by URL (Zillow, Realtor.com,
                    Realty.com, or Redfin)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={zillowPasteUrl}
                      onChange={(e) => setZillowPasteUrl(e.target.value)}
                      placeholder="https://www.zillow.com/homedetails/..."
                      className="flex-1 bg-[#1A1D1F] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                    />
                    <button
                      type="button"
                      disabled={extractingZillow || !zillowPasteUrl.trim()}
                      onClick={handleExtractZillowUrl}
                      className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold cursor-pointer"
                    >
                      {extractingZillow ? "Pulling..." : "Grab Listing"}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
                  <div className="sm:col-span-6">
                    <label className="block text-gray-400 mb-1">
                      Street Address *
                    </label>
                    <input
                      type="text"
                      required
                      value={courtesyForm.street}
                      onChange={(e) =>
                        setCourtesyForm((prev) => ({
                          ...prev,
                          street: e.target.value,
                          slug: slugifyListingPath(
                            composeFullAddress(
                              e.target.value,
                              prev.city,
                              prev.state,
                              prev.zipCode
                            )
                          ),
                        }))
                      }
                      placeholder="e.g. 12640 Wellington Way"
                      className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-amber-500"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-gray-400 mb-1">City *</label>
                    <input
                      type="text"
                      required
                      value={courtesyForm.city}
                      onChange={(e) =>
                        setCourtesyForm((prev) => ({
                          ...prev,
                          city: e.target.value,
                        }))
                      }
                      placeholder="Jacksonville"
                      className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                    />
                  </div>
                  <div className="sm:col-span-1">
                    <label className="block text-gray-400 mb-1">State *</label>
                    <input
                      type="text"
                      required
                      maxLength={2}
                      value={courtesyForm.state}
                      onChange={(e) =>
                        setCourtesyForm((prev) => ({
                          ...prev,
                          state: e.target.value.toUpperCase(),
                        }))
                      }
                      placeholder="FL"
                      className="w-full bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-2 text-white uppercase outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-gray-400 mb-1">
                      Zip Code *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={10}
                      value={courtesyForm.zipCode}
                      onChange={(e) =>
                        setCourtesyForm((prev) => ({
                          ...prev,
                          zipCode: e.target.value,
                        }))
                      }
                      placeholder="32223"
                      className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-amber-300 font-semibold mb-1">
                    Listing Courtesy Of (Listing Agent &amp; Brokerage) *
                  </label>
                  <input
                    type="text"
                    required
                    value={courtesyForm.courtesy_of}
                    onChange={(e) =>
                      setCourtesyForm((prev) => ({
                        ...prev,
                        courtesy_of: e.target.value,
                      }))
                    }
                    placeholder="e.g. Listing Agent, RE/MAX Specialists"
                    className="w-full bg-[#111315] border border-amber-500/50 rounded-lg px-3 py-2 text-white outline-none focus:border-amber-400"
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-gray-400 mb-1">Price ($)</label>
                    <input
                      type="number"
                      value={courtesyForm.price}
                      onChange={(e) =>
                        setCourtesyForm((prev) => ({
                          ...prev,
                          price: e.target.value,
                        }))
                      }
                      className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-gray-400 mb-1">Beds</label>
                    <input
                      type="number"
                      value={courtesyForm.beds}
                      onChange={(e) =>
                        setCourtesyForm((prev) => ({
                          ...prev,
                          beds: e.target.value,
                        }))
                      }
                      className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-gray-400 mb-1">Baths</label>
                    <input
                      type="number"
                      step="0.5"
                      value={courtesyForm.baths}
                      onChange={(e) =>
                        setCourtesyForm((prev) => ({
                          ...prev,
                          baths: e.target.value,
                        }))
                      }
                      className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-gray-400 mb-1">SqFt</label>
                    <input
                      type="number"
                      value={courtesyForm.sqft}
                      onChange={(e) =>
                        setCourtesyForm((prev) => ({
                          ...prev,
                          sqft: e.target.value,
                        }))
                      }
                      className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                    />
                  </div>
                </div>

                <div className="bg-[#111315] border border-sky-500/30 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-sky-300 font-semibold inline-flex items-center gap-1.5">
                      <Film size={13} />
                      <span>
                        Video Walkthrough (Optional — YouTube, Vimeo, Matterport,
                        or MP4)
                      </span>
                    </label>
                    <label
                      className={`text-[11px] inline-flex items-center gap-1.5 bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-sky-300 px-2.5 py-1 rounded-lg cursor-pointer font-semibold ${
                        uploadingWalkthrough ? "opacity-50 pointer-events-none" : ""
                      }`}
                    >
                      <UploadCloud size={12} />
                      <span>
                        {uploadingWalkthrough ? "Uploading..." : "Upload MP4"}
                      </span>
                      <input
                        type="file"
                        accept="video/mp4,video/webm,video/quicktime"
                        onChange={(e) =>
                          handleWalkthroughVideoUpload(e, "courtesy")
                        }
                        className="hidden"
                        disabled={uploadingWalkthrough}
                      />
                    </label>
                  </div>
                  <input
                    type="url"
                    placeholder="https://www.youtube.com/watch?v=... or uploaded .mp4 link"
                    value={courtesyForm.video_walkthrough_url}
                    onChange={(e) =>
                      setCourtesyForm((prev) => ({
                        ...prev,
                        video_walkthrough_url: e.target.value,
                      }))
                    }
                    className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-gray-400 mb-1">
                    Property Description (Auto-Pulled from MLS)
                  </label>
                  <textarea
                    rows={3}
                    value={courtesyForm.description}
                    onChange={(e) =>
                      setCourtesyForm((prev) => ({
                        ...prev,
                        description: e.target.value,
                      }))
                    }
                    placeholder="Verified MLS property description auto-fills here..."
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none leading-relaxed"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-gray-400">
                      Real Listing Photos ({courtesyPreviewPhotos.length} loaded)
                    </label>
                    <label className="text-[11px] inline-flex items-center gap-1.5 bg-gray-800 hover:bg-gray-700 px-2.5 py-1 rounded cursor-pointer">
                      <UploadCloud size={12} />
                      <span>
                        {uploadingCourtesyPhotos
                          ? "Uploading..."
                          : "Add / Upload Photos"}
                      </span>
                      <input
                        type="file"
                        multiple
                        accept="image/*"
                        onChange={handleCourtesyPhotoUpload}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {courtesyPreviewPhotos.length > 0 && (
                    <div className="grid grid-cols-6 gap-1.5">
                      {courtesyPreviewPhotos.slice(0, 6).map((url, idx) => (
                        <div
                          key={idx}
                          className="relative h-14 rounded-lg overflow-hidden border border-gray-700 bg-[#111315]"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={url}
                            alt={`Preview ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                          {idx === 5 && courtesyPreviewPhotos.length > 6 && (
                            <div className="absolute inset-0 bg-black/70 flex items-center justify-center text-[10px] font-bold text-white">
                              +{courtesyPreviewPhotos.length - 6} more
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  <textarea
                    rows={2}
                    value={courtesyForm.imageUrls}
                    onChange={(e) =>
                      setCourtesyForm((prev) => ({
                        ...prev,
                        imageUrls: e.target.value,
                      }))
                    }
                    placeholder="Auto-pulled MLS photo URLs appear here (one per line)..."
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-[11px] font-mono text-white outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <div className="inline-flex items-center gap-2 text-gray-300">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={courtesyForm.autoPostSocial}
                        onChange={(e) =>
                          setCourtesyForm((prev) => ({
                            ...prev,
                            autoPostSocial: e.target.checked,
                          }))
                        }
                        className="accent-purple-500"
                      />
                      <span>Auto-Post to Social:</span>
                    </label>
                    <select
                      value={courtesyForm.repostCount}
                      disabled={!courtesyForm.autoPostSocial}
                      onChange={(e) =>
                        setCourtesyForm((prev) => ({
                          ...prev,
                          repostCount: e.target.value,
                        }))
                      }
                      className="bg-[#111315] border border-purple-500/40 rounded px-2 py-1 text-white text-xs outline-none disabled:opacity-40"
                    >
                      {AUTOPOST_FREQUENCY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.fullLabel}
                        </option>
                      ))}
                    </select>
                  </div>
                  <label className="inline-flex items-center gap-2 text-gray-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={courtesyForm.textMatchedBuyers}
                      onChange={(e) =>
                        setCourtesyForm((prev) => ({
                          ...prev,
                          textMatchedBuyers: e.target.checked,
                        }))
                      }
                      className="accent-emerald-500"
                    />
                    <span>Text Matched Buyers</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-gray-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={courtesyForm.openAdStudioAfter}
                      onChange={(e) =>
                        setCourtesyForm((prev) => ({
                          ...prev,
                          openAdStudioAfter: e.target.checked,
                        }))
                      }
                      className="accent-amber-500"
                    />
                    <span>Open Ad Studio</span>
                  </label>
                </div>

                <div className="flex justify-between gap-2 pt-2 border-t border-gray-800">
                  <button
                    type="button"
                    onClick={() => setCourtesyTab("results")}
                    className="px-4 py-2 text-gray-300 hover:text-white cursor-pointer"
                  >
                    &lt;- Back to Results
                  </button>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setIsCourtesyModalOpen(false)}
                      className="px-4 py-2 text-gray-400 hover:text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingCourtesy || extractingZillow}
                      className="px-5 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-semibold cursor-pointer"
                    >
                      {extractingZillow
                        ? "Importing Photos & Details..."
                        : savingCourtesy
                        ? "Saving..."
                        : "Save Courtesy Listing"}
                    </button>
                  </div>
                </div>
              </form>
            )}

            {courtesyTab === "saved" && (
              <div className="space-y-3 text-xs">
                {savedSearches.length === 0 ? (
                  <div className="bg-[#111315] border border-gray-800 rounded-xl p-8 text-center space-y-3">
                    <p className="text-gray-400">
                      No saved searches yet. Enter your Zip Codes and price
                      range in Tab 1 and click{" "}
                      <strong>Save &amp; Find Listings</strong>!
                    </p>
                    <button
                      type="button"
                      onClick={() => setCourtesyTab("criteria")}
                      className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold cursor-pointer"
                    >
                      Create Saved Search
                    </button>
                  </div>
                ) : (
                  savedSearches.map((s) => (
                    <div
                      key={s.id}
                      className="bg-[#111315] border border-gray-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <div className="font-bold text-sm text-white">
                          {s.name}
                        </div>
                        <div className="text-gray-400 mt-0.5">
                          Locations: <strong>{s.locations.join(", ")}</strong> •
                          Beds: {s.minBeds}+ • Baths: {s.minBaths}+
                          {s.minPrice ? ` • Min $${s.minPrice}` : ""}
                          {s.maxPrice ? ` • Max $${s.maxPrice}` : ""}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => applySavedSearch(s)}
                          className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                        >
                          Run Search -&gt;
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            persistSavedSearches(
                              savedSearches.filter((x) => x.id !== s.id)
                            )
                          }
                          className="p-2 text-gray-500 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* EDIT LISTING MODAL */}
      {editingListing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
          <div className="bg-[#1A1D1F] border border-gray-800 rounded-xl p-6 w-full max-w-xl shadow-2xl overflow-y-auto max-h-[90vh] text-white">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-semibold">
                  Edit Listing, Video Walkthrough &amp; Custom Property Link
                </h2>
                <p className="text-xs text-gray-400">
                  Updating the address &amp; zip code automatically re-pins the
                  exact house on your map
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingListing(null)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
                <div className="sm:col-span-6">
                  <label className="block text-gray-400 mb-1">
                    Street Address *
                  </label>
                  <input
                    type="text"
                    required
                    value={editingListing.street}
                    onChange={(e) => {
                      const nextStreet = e.target.value;
                      setEditingListing((prev: any) => ({
                        ...prev,
                        street: nextStreet,
                        slug: editSlugManuallyChanged
                          ? prev.slug
                          : slugifyListingPath(
                              composeFullAddress(
                                nextStreet,
                                prev.city,
                                prev.state,
                                prev.zipCode
                              )
                            ),
                      }));
                    }}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-gray-400 mb-1">City *</label>
                  <input
                    type="text"
                    required
                    value={editingListing.city}
                    onChange={(e) =>
                      setEditingListing((prev: any) => ({
                        ...prev,
                        city: e.target.value,
                      }))
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="block text-gray-400 mb-1">State *</label>
                  <input
                    type="text"
                    required
                    maxLength={2}
                    value={editingListing.state}
                    onChange={(e) =>
                      setEditingListing((prev: any) => ({
                        ...prev,
                        state: e.target.value.toUpperCase(),
                      }))
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-2 text-white uppercase outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-gray-400 mb-1">Zip Code *</label>
                  <input
                    type="text"
                    required
                    maxLength={10}
                    value={editingListing.zipCode}
                    onChange={(e) => {
                      const nextZip = e.target.value;
                      setEditingListing((prev: any) => ({
                        ...prev,
                        zipCode: nextZip,
                        slug: editSlugManuallyChanged
                          ? prev.slug
                          : slugifyListingPath(
                              composeFullAddress(
                                prev.street,
                                prev.city,
                                prev.state,
                                nextZip
                              )
                            ),
                      }));
                    }}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-gray-400 mb-1">
                  Custom Property Link
                </label>
                <div className="flex items-center bg-[#111315] border border-gray-700 rounded-lg overflow-hidden focus-within:border-green-500">
                  <span className="px-2.5 text-gray-500 text-xs">/p/</span>
                  <input
                    type="text"
                    value={editingListing.slug}
                    onChange={(e) => {
                      setEditSlugManuallyChanged(true);
                      setEditingListing({
                        ...editingListing,
                        slug: slugifyListingPath(e.target.value),
                      });
                    }}
                    placeholder="mainstreetsbesthouse"
                    className="flex-1 bg-transparent py-2 pr-2.5 text-sm text-sky-300 outline-none"
                  />
                </div>
                <p className="text-[10px] text-gray-500 mt-1 truncate">
                  Live URL: {siteOrigin}/p/
                  {editingListing.slug || editingListing.id}
                </p>
              </div>

              {editingListing.is_borrowed && (
                <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl">
                  <label className="block text-amber-300 font-semibold mb-1">
                    Listing Courtesy Of (Auto-Stamped on Landing Page &amp; Ads)
                    *
                  </label>
                  <input
                    type="text"
                    required
                    value={editingListing.courtesy_of}
                    onChange={(e) =>
                      setEditingListing({
                        ...editingListing,
                        courtesy_of: e.target.value,
                      })
                    }
                    className="w-full bg-[#111315] border border-amber-500/40 rounded-lg px-3 py-2 text-white outline-none"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-gray-400 mb-1">
                    Listing Expires On
                  </label>
                  <div className="relative flex items-center">
                    <input
                      ref={editExpiresInputRef}
                      type="date"
                      style={{ colorScheme: "dark" }}
                      value={editingListing.expires_at}
                      onChange={(e) =>
                        setEditingListing({
                          ...editingListing,
                          expires_at: e.target.value,
                        })
                      }
                      className="w-full bg-[#111315] border border-gray-700 rounded-lg pl-2.5 pr-8 py-2 text-white outline-none focus:border-green-500 [&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:cursor-pointer"
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => openDatePicker(editExpiresInputRef.current)}
                      aria-label="Open expiration date calendar"
                      className="absolute right-2.5 text-white hover:text-green-300 pointer-events-auto cursor-pointer"
                    >
                      <Calendar size={14} className="text-white" />
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">MLS #</label>
                  <input
                    type="text"
                    placeholder="e.g. 2152106"
                    value={editingListing.mls_number}
                    onChange={(e) =>
                      setEditingListing({
                        ...editingListing,
                        mls_number: e.target.value,
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">
                    Property Type
                  </label>
                  <select
                    value={editingListing.property_type}
                    onChange={(e) =>
                      setEditingListing({
                        ...editingListing,
                        property_type: e.target.value,
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-2 py-2 text-white outline-none"
                  >
                    {PROPERTY_TYPES.map((pt) => (
                      <option key={pt} value={pt}>
                        {pt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">Lot Size</label>
                  <input
                    type="text"
                    placeholder="e.g. 0.28 acres"
                    value={editingListing.lot_size}
                    onChange={(e) =>
                      setEditingListing({
                        ...editingListing,
                        lot_size: e.target.value,
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <div>
                  <label className="block text-gray-400 mb-1">Price ($)</label>
                  <input
                    type="number"
                    value={editingListing.price}
                    onChange={(e) =>
                      setEditingListing({
                        ...editingListing,
                        price: e.target.value,
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">Beds</label>
                  <input
                    type="number"
                    value={editingListing.beds}
                    onChange={(e) =>
                      setEditingListing({
                        ...editingListing,
                        beds: e.target.value,
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">Baths</label>
                  <input
                    type="number"
                    step="0.5"
                    value={editingListing.baths}
                    onChange={(e) =>
                      setEditingListing({
                        ...editingListing,
                        baths: e.target.value,
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">SqFt</label>
                  <input
                    type="number"
                    value={editingListing.sqft}
                    onChange={(e) =>
                      setEditingListing({
                        ...editingListing,
                        sqft: e.target.value,
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">Year Built</label>
                  <input
                    type="number"
                    placeholder="1998"
                    value={editingListing.year_built}
                    onChange={(e) =>
                      setEditingListing({
                        ...editingListing,
                        year_built: e.target.value,
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-400 mb-1">Status</label>
                  <select
                    value={editingListing.status}
                    onChange={(e) =>
                      setEditingListing({
                        ...editingListing,
                        status: e.target.value,
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                  >
                    {LISTING_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">Label Tag</label>
                  <input
                    type="text"
                    value={editingListing.tag}
                    onChange={(e) =>
                      setEditingListing({
                        ...editingListing,
                        tag: e.target.value,
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                  />
                </div>
              </div>

              <div className="bg-[#111315] border border-emerald-500/30 rounded-xl p-3.5 space-y-3">
                <div className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                  <Wrench size={13} />
                  <span>4-Point Mechanics &amp; Showing Details (AI Q&amp;A)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    placeholder="Roof Age / Type"
                    value={editingListing.roof_age}
                    onChange={(e) =>
                      setEditingListing({
                        ...editingListing,
                        roof_age: e.target.value,
                      })
                    }
                    className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                  />
                  <input
                    type="text"
                    placeholder="HVAC Age / Condition"
                    value={editingListing.hvac_age}
                    onChange={(e) =>
                      setEditingListing({
                        ...editingListing,
                        hvac_age: e.target.value,
                      })
                    }
                    className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                  />
                  <input
                    type="text"
                    placeholder="Water Heater Age"
                    value={editingListing.water_heater_age}
                    onChange={(e) =>
                      setEditingListing({
                        ...editingListing,
                        water_heater_age: e.target.value,
                      })
                    }
                    className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                  />
                  <input
                    type="text"
                    placeholder="Electrical Panel"
                    value={editingListing.electrical_panel}
                    onChange={(e) =>
                      setEditingListing({
                        ...editingListing,
                        electrical_panel: e.target.value,
                      })
                    }
                    className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                  />
                  <input
                    type="text"
                    placeholder="Plumbing / Re-Pipe"
                    value={editingListing.plumbing_type}
                    onChange={(e) =>
                      setEditingListing({
                        ...editingListing,
                        plumbing_type: e.target.value,
                      })
                    }
                    className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                  />
                  <input
                    type="text"
                    placeholder="HOA / CDD Notes"
                    value={editingListing.hoa_cdd_notes}
                    onChange={(e) =>
                      setEditingListing({
                        ...editingListing,
                        hoa_cdd_notes: e.target.value,
                      })
                    }
                    className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                  />
                </div>
                <input
                  type="text"
                  placeholder="Showing Instructions / Lockbox"
                  value={editingListing.showing_instructions}
                  onChange={(e) =>
                    setEditingListing({
                      ...editingListing,
                      showing_instructions: e.target.value,
                    })
                  }
                  className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                />
              </div>

              <div className="bg-[#111315] border border-emerald-500/30 rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-emerald-300 font-semibold inline-flex items-center gap-1.5">
                    <span>Property Photos ({Array.isArray(editingListing.imageUrls) ? editingListing.imageUrls.length : 0})</span>
                  </label>
                  <label
                    className={`text-[11px] inline-flex items-center gap-1.5 bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 px-2.5 py-1 rounded-lg cursor-pointer font-semibold ${
                      uploadingEditPhotos ? "opacity-50 pointer-events-none" : ""
                    }`}
                  >
                    <UploadCloud size={12} />
                    <span>{uploadingEditPhotos ? "Uploading..." : "Upload Photos"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handleEditPhotoUpload}
                      className="hidden"
                      disabled={uploadingEditPhotos}
                    />
                  </label>
                </div>

                <div className="flex gap-2">
                  <input
                    type="url"
                    placeholder="Or paste a direct photo URL (https://...) and click Add"
                    value={editingListing.newPhotoUrlInput || ""}
                    onChange={(e) =>
                      setEditingListing({
                        ...editingListing,
                        newPhotoUrlInput: e.target.value,
                      })
                    }
                    className="flex-1 bg-[#1A1D1F] border border-gray-700 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const raw = String(editingListing.newPhotoUrlInput || "").trim();
                      if (!/^https?:\/\//i.test(raw)) return;
                      setEditingListing((prev: any) => ({
                        ...prev,
                        imageUrls: Array.from(new Set([...(prev.imageUrls || []), raw])),
                        newPhotoUrlInput: "",
                      }));
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    Add
                  </button>
                </div>

                {Array.isArray(editingListing.imageUrls) && editingListing.imageUrls.length > 0 ? (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-48 overflow-y-auto pr-1">
                    {editingListing.imageUrls.map((url: string, idx: number) => (
                      <div
                        key={`${url}-${idx}`}
                        className="relative group rounded-lg overflow-hidden border border-gray-700 bg-black aspect-[4/3]"
                      >
                        <img
                          src={url}
                          alt={`Listing photo ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                        {idx === 0 && (
                          <span className="absolute top-1 left-1 bg-emerald-600 text-white text-[9px] font-bold px-1.5 py-0.5 rounded">
                            COVER
                          </span>
                        )}
                        <div className="absolute inset-x-0 bottom-0 bg-black/75 p-1 flex items-center justify-between gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition">
                          {idx > 0 ? (
                            <button
                              type="button"
                              onClick={() =>
                                setEditingListing((prev: any) => {
                                  const arr = [...(prev.imageUrls || [])];
                                  const [picked] = arr.splice(idx, 1);
                                  return { ...prev, imageUrls: [picked, ...arr] };
                                })
                              }
                              className="text-[9px] text-emerald-300 hover:text-white font-semibold cursor-pointer"
                            >
                              Set Cover
                            </button>
                          ) : (
                            <span className="text-[9px] text-gray-400">Primary</span>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setEditingListing((prev: any) => ({
                                ...prev,
                                imageUrls: (prev.imageUrls || []).filter((_: string, i: number) => i !== idx),
                              }))
                            }
                            className="text-[9px] text-red-400 hover:text-red-300 font-semibold cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-gray-500">
                    No photos attached yet. Upload photos or paste a URL above.
                  </p>
                )}
              </div>

              <div className="bg-[#111315] border border-sky-500/30 rounded-xl p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-sky-300 font-semibold inline-flex items-center gap-1.5">
                    <Film size={13} />
                    <span>
                      Video Walkthrough (YouTube, Vimeo, Matterport, or Upload MP4)
                    </span>
                  </label>
                  <label
                    className={`text-[11px] inline-flex items-center gap-1.5 bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-sky-300 px-2.5 py-1 rounded-lg cursor-pointer font-semibold ${
                      uploadingWalkthrough ? "opacity-50 pointer-events-none" : ""
                    }`}
                  >
                    <UploadCloud size={12} />
                    <span>
                      {uploadingWalkthrough ? "Uploading..." : "Upload MP4"}
                    </span>
                    <input
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime"
                      onChange={(e) => handleWalkthroughVideoUpload(e, "edit")}
                      className="hidden"
                      disabled={uploadingWalkthrough}
                    />
                  </label>
                </div>
                <input
                  type="url"
                  placeholder="https://www.youtube.com/watch?v=... or uploaded .mp4 link"
                  value={editingListing.video_walkthrough_url || ""}
                  onChange={(e) =>
                    setEditingListing({
                      ...editingListing,
                      video_walkthrough_url: e.target.value,
                    })
                  }
                  className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-sky-500"
                />
              </div>

              <div className="bg-[#111315] border border-sky-500/30 rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sky-400 font-semibold">
                    Seller Contact Information (Syncs to Deals &amp; OperDeal Alerts)
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-gray-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(editingListing.has_second_seller)}
                      onChange={(e) =>
                        setEditingListing({
                          ...editingListing,
                          has_second_seller: e.target.checked,
                        })
                      }
                      className="accent-sky-500"
                    />
                    <span>Multiple Sellers (2nd Seller / Co-Owner)</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    placeholder="Primary Seller Name"
                    value={editingListing.seller_name || ""}
                    onChange={(e) =>
                      setEditingListing({ ...editingListing, seller_name: e.target.value })
                    }
                    className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                  />
                  <input
                    type="email"
                    placeholder="Primary Seller Email"
                    value={editingListing.seller_email || ""}
                    onChange={(e) =>
                      setEditingListing({ ...editingListing, seller_email: e.target.value })
                    }
                    className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                  />
                  <input
                    type="tel"
                    placeholder="Primary Seller Phone"
                    value={editingListing.seller_phone || ""}
                    onChange={(e) =>
                      setEditingListing({ ...editingListing, seller_phone: e.target.value })
                    }
                    className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                  />
                </div>

                {editingListing.has_second_seller && (
                  <div className="pt-2 border-t border-gray-800 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-gray-300">
                        2nd Seller / Co-Owner (Both receive milestone alerts)
                      </span>
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-gray-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingListing.sellers_married)}
                          onChange={(e) =>
                            setEditingListing({
                              ...editingListing,
                              sellers_married: e.target.checked,
                            })
                          }
                          className="accent-emerald-500"
                        />
                        <span>Married / Joint Household (uncheck if divorced or separate)</span>
                      </label>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        placeholder="2nd Seller Full Name"
                        value={editingListing.seller2_name || ""}
                        onChange={(e) =>
                          setEditingListing({ ...editingListing, seller2_name: e.target.value })
                        }
                        className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                      />
                      <input
                        type="email"
                        placeholder="2nd Seller Email"
                        value={editingListing.seller2_email || ""}
                        onChange={(e) =>
                          setEditingListing({ ...editingListing, seller2_email: e.target.value })
                        }
                        className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                      />
                      <input
                        type="tel"
                        placeholder="2nd Seller Phone"
                        value={editingListing.seller2_phone || ""}
                        onChange={(e) =>
                          setEditingListing({ ...editingListing, seller2_phone: e.target.value })
                        }
                        className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-gray-400 mb-1">
                  Property Description &amp; Notes
                </label>
                <textarea
                  rows={3}
                  value={editingListing.description}
                  onChange={(e) =>
                    setEditingListing({
                      ...editingListing,
                      description: e.target.value,
                    })
                  }
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                />
              </div>

              {editErrorMsg && (
                <div className="bg-red-500/15 border border-red-500/40 text-red-300 text-xs px-3 py-2 rounded-lg">
                  {editErrorMsg}
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2 border-t border-gray-800">
                <button
                  type="button"
                  onClick={() => setEditingListing(null)}
                  className="px-4 py-2 text-gray-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit || uploadingWalkthrough}
                  className="bg-green-600 hover:bg-green-500 text-white font-semibold px-5 py-2 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {savingEdit ? "Geocoding & Saving..." : "Save Listing Updates"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD MY LISTING (MANUAL) MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-[#1A1D1F] border border-gray-800 rounded-xl p-6 w-full max-w-xl shadow-2xl overflow-y-auto max-h-[90vh] text-white">
            <h2 className="text-xl font-semibold mb-1">Add My Own Listing</h2>
            <p className="text-xs text-gray-400 mb-5">
              Builds your single-property landing page with video walkthrough
              support, pins the exact address on your map, and tracks expiration
              reminders.
            </p>
            <form onSubmit={handleAddListing} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 text-xs">
                <div className="sm:col-span-6">
                  <label className="block text-gray-400 mb-1">
                    Street Address *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g., 2121 Flesher Ave"
                    value={newListing.street}
                    onChange={(e) => {
                      const nextStreet = e.target.value;
                      setNewListing((prev) => ({
                        ...prev,
                        street: nextStreet,
                        slug: newSlugManuallyChanged
                          ? prev.slug
                          : slugifyListingPath(
                              composeFullAddress(
                                nextStreet,
                                prev.city,
                                prev.state,
                                prev.zipCode
                              )
                            ),
                      }));
                    }}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-gray-400 mb-1">City *</label>
                  <input
                    type="text"
                    required
                    placeholder="Jacksonville"
                    value={newListing.city}
                    onChange={(e) => {
                      const nextCity = e.target.value;
                      setNewListing((prev) => ({
                        ...prev,
                        city: nextCity,
                        slug: newSlugManuallyChanged
                          ? prev.slug
                          : slugifyListingPath(
                              composeFullAddress(
                                prev.street,
                                nextCity,
                                prev.state,
                                prev.zipCode
                              )
                            ),
                      }));
                    }}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="block text-gray-400 mb-1">State *</label>
                  <input
                    type="text"
                    required
                    maxLength={2}
                    placeholder="FL"
                    value={newListing.state}
                    onChange={(e) =>
                      setNewListing((prev) => ({
                        ...prev,
                        state: e.target.value.toUpperCase(),
                      }))
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-2 text-white uppercase outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-gray-400 mb-1">Zip Code *</label>
                  <input
                    type="text"
                    required
                    maxLength={10}
                    placeholder="32207"
                    value={newListing.zipCode}
                    onChange={(e) => {
                      const nextZip = e.target.value;
                      setNewListing((prev) => ({
                        ...prev,
                        zipCode: nextZip,
                        slug: newSlugManuallyChanged
                          ? prev.slug
                          : slugifyListingPath(
                              composeFullAddress(
                                prev.street,
                                prev.city,
                                prev.state,
                                nextZip
                              )
                            ),
                      }));
                    }}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-gray-400 mb-1">
                  Custom Property Link
                </label>
                <div className="flex items-center bg-[#111315] border border-gray-700 rounded-lg overflow-hidden focus-within:border-green-500">
                  <span className="px-2 text-gray-500 text-xs">/p/</span>
                  <input
                    type="text"
                    placeholder="mainstreetsbesthouse"
                    value={newListing.slug}
                    onChange={(e) => {
                      setNewSlugManuallyChanged(true);
                      setNewListing({
                        ...newListing,
                        slug: slugifyListingPath(e.target.value),
                      });
                    }}
                    className="flex-1 bg-transparent py-2 pr-2.5 text-sm text-sky-300 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div>
                  <label className="block text-gray-400 mb-1">
                    Listing Expires On
                  </label>
                  <div className="relative flex items-center">
                    <input
                      ref={newExpiresInputRef}
                      type="date"
                      style={{ colorScheme: "dark" }}
                      value={newListing.expires_at}
                      onChange={(e) =>
                        setNewListing({
                          ...newListing,
                          expires_at: e.target.value,
                        })
                      }
                      className="w-full bg-[#111315] border border-gray-700 rounded-lg pl-2.5 pr-8 py-2 text-white outline-none focus:border-green-500 [&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:cursor-pointer"
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => openDatePicker(newExpiresInputRef.current)}
                      aria-label="Open expiration date calendar"
                      className="absolute right-2.5 text-white hover:text-green-300 pointer-events-auto cursor-pointer"
                    >
                      <Calendar size={14} className="text-white" />
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">MLS #</label>
                  <input
                    type="text"
                    placeholder="e.g. 2152106"
                    value={newListing.mls_number}
                    onChange={(e) =>
                      setNewListing({
                        ...newListing,
                        mls_number: e.target.value,
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">
                    Property Type
                  </label>
                  <select
                    value={newListing.property_type}
                    onChange={(e) =>
                      setNewListing({
                        ...newListing,
                        property_type: e.target.value,
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-2 py-2 text-white outline-none"
                  >
                    {PROPERTY_TYPES.map((pt) => (
                      <option key={pt} value={pt}>
                        {pt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">Lot Size</label>
                  <input
                    type="text"
                    placeholder="e.g. 1.52 acres"
                    value={newListing.lot_size}
                    onChange={(e) =>
                      setNewListing({
                        ...newListing,
                        lot_size: e.target.value,
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Price ($)
                  </label>
                  <input
                    type="number"
                    placeholder="450000"
                    value={newListing.price}
                    onChange={(e) =>
                      setNewListing({ ...newListing, price: e.target.value })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Beds
                  </label>
                  <input
                    type="number"
                    value={newListing.beds}
                    onChange={(e) =>
                      setNewListing({ ...newListing, beds: e.target.value })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Baths
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    value={newListing.baths}
                    onChange={(e) =>
                      setNewListing({ ...newListing, baths: e.target.value })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    SqFt
                  </label>
                  <input
                    type="number"
                    placeholder="2200"
                    value={newListing.sqft}
                    onChange={(e) =>
                      setNewListing({ ...newListing, sqft: e.target.value })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Year Built
                  </label>
                  <input
                    type="number"
                    placeholder="1998"
                    value={newListing.year_built}
                    onChange={(e) =>
                      setNewListing({
                        ...newListing,
                        year_built: e.target.value,
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Status (New Listing auto-switches to For Sale after 7d)
                  </label>
                  <select
                    value={newListing.status}
                    onChange={(e) =>
                      setNewListing({
                        ...newListing,
                        status: e.target.value,
                        tag: e.target.value,
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none"
                  >
                    {LISTING_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Label Tag
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. New Listing, Non-MLS, Price Cut"
                    value={newListing.tag}
                    onChange={(e) =>
                      setNewListing({ ...newListing, tag: e.target.value })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none"
                  />
                </div>
              </div>

              <div className="p-3.5 bg-[#111315] border border-emerald-500/30 rounded-lg space-y-3 text-xs">
                <div className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                  <Wrench size={13} />
                  <span>
                    4-Point Mechanics &amp; Showing Details (Powers AI
                    Receptionist)
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    placeholder="Roof Age (e.g. 2021 Architectural Shingle)"
                    value={newListing.roof_age}
                    onChange={(e) =>
                      setNewListing({ ...newListing, roof_age: e.target.value })
                    }
                    className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                  />
                  <input
                    type="text"
                    placeholder="HVAC Age (e.g. 2020 Carrier Central)"
                    value={newListing.hvac_age}
                    onChange={(e) =>
                      setNewListing({ ...newListing, hvac_age: e.target.value })
                    }
                    className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                  />
                  <input
                    type="text"
                    placeholder="Water Heater Age (e.g. 2022 Electric)"
                    value={newListing.water_heater_age}
                    onChange={(e) =>
                      setNewListing({
                        ...newListing,
                        water_heater_age: e.target.value,
                      })
                    }
                    className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                  />
                  <input
                    type="text"
                    placeholder="Electrical Panel (e.g. 200A Square D)"
                    value={newListing.electrical_panel}
                    onChange={(e) =>
                      setNewListing({
                        ...newListing,
                        electrical_panel: e.target.value,
                      })
                    }
                    className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                  />
                  <input
                    type="text"
                    placeholder="Plumbing / Re-Pipe (e.g. PEX 2019)"
                    value={newListing.plumbing_type}
                    onChange={(e) =>
                      setNewListing({
                        ...newListing,
                        plumbing_type: e.target.value,
                      })
                    }
                    className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                  />
                  <input
                    type="text"
                    placeholder="HOA / CDD Notes (e.g. No HOA)"
                    value={newListing.hoa_cdd_notes}
                    onChange={(e) =>
                      setNewListing({
                        ...newListing,
                        hoa_cdd_notes: e.target.value,
                      })
                    }
                    className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                  />
                </div>
                <input
                  type="text"
                  placeholder="Showing Instructions (e.g. Supra lockbox, ShowingTime Go & Show)"
                  value={newListing.showing_instructions}
                  onChange={(e) =>
                    setNewListing({
                      ...newListing,
                      showing_instructions: e.target.value,
                    })
                  }
                  className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                />
              </div>

              <div className="p-3.5 bg-[#111315] border border-sky-500/30 rounded-lg space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-sky-300 font-semibold inline-flex items-center gap-1.5">
                    <Film size={13} />
                    <span>
                      Video Walkthrough (YouTube, Vimeo, Matterport, or Upload MP4)
                    </span>
                  </label>
                  <label
                    className={`text-[11px] inline-flex items-center gap-1.5 bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-sky-300 px-2.5 py-1 rounded-lg cursor-pointer font-semibold ${
                      uploadingWalkthrough ? "opacity-50 pointer-events-none" : ""
                    }`}
                  >
                    <UploadCloud size={12} />
                    <span>
                      {uploadingWalkthrough ? "Uploading..." : "Upload MP4"}
                    </span>
                    <input
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime"
                      onChange={(e) => handleWalkthroughVideoUpload(e, "new")}
                      className="hidden"
                      disabled={uploadingWalkthrough}
                    />
                  </label>
                </div>
                <input
                  type="url"
                  placeholder="https://www.youtube.com/watch?v=... or uploaded .mp4 link"
                  value={newListing.video_walkthrough_url}
                  onChange={(e) =>
                    setNewListing({
                      ...newListing,
                      video_walkthrough_url: e.target.value,
                    })
                  }
                  className="w-full bg-[#1A1D1F] border border-gray-700 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs text-gray-400 mb-1">
                  Property Description
                </label>
                <textarea
                  rows={2}
                  placeholder="Key features, neighborhood perks, updates..."
                  value={newListing.description}
                  onChange={(e) =>
                    setNewListing({
                      ...newListing,
                      description: e.target.value,
                    })
                  }
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs text-gray-400">
                    Photo URLs (One per line)
                  </label>
                  <label
                    className={`text-[10px] flex items-center gap-1.5 bg-gray-800 hover:bg-gray-700 text-gray-200 px-2.5 py-1.5 rounded cursor-pointer transition-colors ${
                      isUploading ? "opacity-50 pointer-events-none" : ""
                    }`}
                  >
                    <UploadCloud size={12} />
                    <span className="font-medium">
                      {isUploading ? "Uploading..." : "Upload Images"}
                    </span>
                    <input
                      type="file"
                      multiple
                      accept="image/*"
                      className="hidden"
                      onChange={handleFileUpload}
                      disabled={isUploading}
                    />
                  </label>
                </div>
                <textarea
                  rows={3}
                  placeholder="Paste URLs here, or use the Upload button above..."
                  value={newListing.imageUrls}
                  onChange={(e) =>
                    setNewListing({ ...newListing, imageUrls: e.target.value })
                  }
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-[11px] text-white outline-none leading-relaxed font-mono"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="p-3 bg-[#111315] border border-purple-500/30 rounded-lg flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newListing.autoPostSocial}
                      onChange={(e) =>
                        setNewListing({
                          ...newListing,
                          autoPostSocial: e.target.checked,
                        })
                      }
                      className="accent-purple-500 w-4 h-4 shrink-0"
                    />
                    <span className="font-semibold text-gray-200 flex items-center gap-1.5">
                      <Sparkles size={13} className="text-purple-400" />
                      Auto-Post Social
                    </span>
                  </label>
                  <select
                    value={newListing.repostCount}
                    disabled={!newListing.autoPostSocial}
                    onChange={(e) =>
                      setNewListing({
                        ...newListing,
                        repostCount: e.target.value,
                      })
                    }
                    className="bg-[#1A1D1F] border border-purple-500/40 rounded px-2 py-1 text-white text-xs font-semibold outline-none disabled:opacity-40"
                  >
                    {AUTOPOST_FREQUENCY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.shortLabel}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="p-3 bg-[#111315] border border-emerald-500/30 rounded-lg flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newListing.textMatchedBuyers}
                    onChange={(e) =>
                      setNewListing({
                        ...newListing,
                        textMatchedBuyers: e.target.checked,
                      })
                    }
                    className="accent-emerald-500 w-4 h-4 shrink-0"
                  />
                  <span className="font-semibold text-gray-200 flex items-center gap-1.5">
                    <Send size={13} className="text-emerald-400" />
                    Text Matched Buyers
                  </span>
                </label>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-gray-800 mt-4">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  disabled={isSaving || isUploading || uploadingWalkthrough}
                  className="px-4 py-2 text-sm text-gray-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving || isUploading || uploadingWalkthrough}
                  className="bg-green-600 hover:bg-green-500 text-white text-sm font-medium px-5 py-2 rounded-lg cursor-pointer flex items-center gap-2 transition-colors disabled:opacity-70"
                >
                  {isSaving ? saveStatus || "Saving..." : "Save Listing"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
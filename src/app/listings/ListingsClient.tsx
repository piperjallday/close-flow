"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import {
  Plus,
  Pencil,
  Trash2,
  Share2,
  Image as ImageIcon,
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

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function normalizeAddrKey(addr: string): string {
  return String(addr || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .trim();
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
  const s = String(street || "").trim();
  const c = String(city || "").trim();
  const st = String(state || "").trim().toUpperCase();
  const z = String(zip || "").trim();
  if (!c && !st && !z) return s;
  const tail = [c, [st, z].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  if (z && s.includes(z)) return s;
  if (c && s.toLowerCase().includes(c.toLowerCase())) {
    return z ? `${s} ${z}`.trim() : s;
  }
  return [s, tail].filter(Boolean).join(", ");
}

function splitFullAddress(full: string): {
  street: string;
  city: string;
  state: string;
  zip: string;
} {
  const clean = String(full || "").trim();
  const zipMatch = clean.match(/\b(\d{5})\b/);
  const parts = clean.split(",").map((p) => p.trim());
  const street = parts[0] || clean;
  const city = parts[1]?.replace(/\b[A-Z]{2}\b|\d{5}/g, "").trim() || "";
  const stateMatch = clean.match(/,\s*([A-Z]{2})\b/i);
  return {
    street,
    city,
    state: stateMatch?.[1]?.toUpperCase() || "FL",
    zip: zipMatch?.[1] || "",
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
  const [leadCounts, setLeadCounts] = useState<Record<string, number>>({});

  const [expirationBannerDismissed, setExpirationBannerDismissed] =
    useState<boolean>(false);

  const [selectedListingId, setSelectedListingId] = useState<string | null>(
    initialListings?.[0]?.id || null
  );
  const [copiedListingId, setCopiedListingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  // Own Listing Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [saveStatus, setSaveStatus] = useState("");

  // Separate Courtesy Listing Modal & Multi-City Finder State
  const [isCourtesyModalOpen, setIsCourtesyModalOpen] = useState(false);
  const [courtesyTab, setCourtesyTab] = useState<"ai_suggestions" | "import">(
    "ai_suggestions"
  );
  const [courtesySearchArea, setCourtesySearchArea] = useState(
    "Jacksonville, FL; Orange Park, FL"
  );
  const [prioritizeOwnOffice, setPrioritizeOwnOffice] = useState(true);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<any[]>([]);
  const [zillowBrowseUrl, setZillowBrowseUrl] = useState("");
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
    imageUrls: "",
    autoPostSocial: true,
    textMatchedBuyers: false,
    openAdStudioAfter: false,
  });

  const [toast, setToast] = useState("");
  const [signedAlertBanner, setSignedAlertBanner] = useState("");
  const [socialListing, setSocialListing] = useState<any | null>(null);
  const [adKitModal, setAdKitModal] = useState<any | null>(null);
  const [prospectingId, setProspectingId] = useState<string | null>(null);

  // Edit Listing Modal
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

  const getListingUrl = (item: any) =>
    `${siteOrigin}/p/${item.slug || item.id}`;

  const getListingShortPath = (item: any) =>
    `/p/${item.slug || String(item.id || "").slice(0, 8)}`;

  const existingAddressKeys = useMemo(
    () => new Set(listings.map((l) => normalizeAddrKey(l.address || ""))),
    [listings]
  );

  const visibleAiSuggestions = useMemo(
    () =>
      aiSuggestions.filter(
        (sug) => !existingAddressKeys.has(normalizeAddrKey(sug.address || ""))
      ),
    [aiSuggestions, existingAddressKeys]
  );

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
        }

        const { data: tenantRow } = await supabase
          .from("tenants")
          .select("*")
          .eq("id", resolvedId)
          .maybeSingle();

        if (tenantRow) {
          setPlanTier(String(tenantRow.plan_tier || "agent").toLowerCase());
          setIsUnlimitedPlan(Boolean(tenantRow.is_unlimited));
          setOfficeBrokerageName(
            String(tenantRow.brokerage || tenantRow.name || "").trim()
          );
        }
      }
    }
    loadWorkspace();
  }, [supabase, tenantId]);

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

    const onFocus = () => refreshListings();
    window.addEventListener("focus", onFocus);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [supabase, refreshListings]);

  const maxListings =
    isUnlimitedPlan || planTier === "brokerage" || planTier === "enterprise"
      ? Infinity
      : planTier === "team"
      ? 50
      : 10;
  const isAtListingLimit =
    Number.isFinite(maxListings) && listings.length >= maxListings;

  const fetchAiCourtesySuggestions = useCallback(
    async (customArea?: string, useOfficeFilter?: boolean) => {
      setLoadingSuggestions(true);
      try {
        const targetArea =
          (customArea ?? courtesySearchArea).trim() ||
          "Jacksonville, FL; Orange Park, FL";
        const officeParam =
          (useOfficeFilter ?? prioritizeOwnOffice) && officeBrokerageName
            ? `&office=${encodeURIComponent(officeBrokerageName)}`
            : "";
        const res = await fetch(
          `/api/listings/suggested-courtesy?area=${encodeURIComponent(
            targetArea
          )}${officeParam}`,
          { cache: "no-store" }
        );
        const data = await res.json();
        setAiSuggestions(
          Array.isArray(data.suggestions) ? data.suggestions : []
        );
        setZillowBrowseUrl(data.zillowSearchUrl || "");
      } catch {
        setAiSuggestions([]);
      } finally {
        setLoadingSuggestions(false);
      }
    },
    [courtesySearchArea, prioritizeOwnOffice, officeBrokerageName]
  );

  const handleOpenCourtesyModal = () => {
    if (isAtListingLimit) {
      setToast(
        `You've reached your ${maxListings}-listing limit on the ${planTier} plan. Upgrade in Settings for 50 or Unlimited listings!`
      );
      return;
    }
    setZillowPhotoNotice("");
    setIsCourtesyModalOpen(true);
    setCourtesyTab("ai_suggestions");
    fetchAiCourtesySuggestions();
  };

  // Automatically pulls ALL real MLS photos, full Agent + Brokerage attribution, and full Description using propertyId + listingId + dataSourceId + mlsNumber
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
      description: "",
      imageUrls: sug.imageUrl ? sug.imageUrl : "",
      autoPostSocial: autoPostEnabled,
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
      "Pulling real MLS details, brokerage attribution, description & photos..."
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
        "Please enter the Listing Agent & Brokerage in 'Listing Courtesy Of' (not an MLS # or 'Active') before saving."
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
        throw new Error(error?.message || "Could not save courtesy listing.");
      }

      setListings((prev) => [saved, ...prev]);
      setSelectedListingId(saved.id);
      setIsCourtesyModalOpen(false);
      setToast(
        `Courtesy Listing saved with ${parsedPhotos.length} photo(s)! "Listing courtesy of ${courtesyCredit}" is stamped on your landing page & ads.`
      );
      setTimeout(() => setToast(""), 5500);

      if (courtesyForm.autoPostSocial && courtesyForm.textMatchedBuyers) {
        await runListingProspecting(
          saved,
          "organic_and_matched_buyers",
          Number(defaultRepostCount) || 3
        );
      } else if (courtesyForm.autoPostSocial) {
        await runListingProspecting(
          saved,
          "organic_only",
          Number(defaultRepostCount) || 3
        );
      } else if (courtesyForm.textMatchedBuyers) {
        await runListingProspecting(saved, "buyer_blast_only", 1);
      }

      if (courtesyForm.openAdStudioAfter) {
        router.push(`/ads?listingId=${saved.id}`);
      }

      setCourtesyForm({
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
        imageUrls: "",
        autoPostSocial: autoPostEnabled,
        textMatchedBuyers: buyerBlastEnabled,
        openAdStudioAfter: false,
      });
      setZillowPasteUrl("");
      setZillowPhotoNotice("");
    } catch (err: any) {
      alert(err?.message || "Failed to save courtesy listing.");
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
        ? "Auto-Post Social: ON — New listings will auto-post to connected social channels."
        : "Auto-Post Social: OFF — Social auto-posting is paused."
    );
    setTimeout(() => setToast(""), 3500);
  };

  const handleToggleBuyerBlast = () => {
    const next = !buyerBlastEnabled;
    setBuyerBlastEnabled(next);
    if (tenantId) {
      localStorage.setItem(`operreach_buyerblast_${tenantId}`, String(next));
    }
    setToast(
      next
        ? "Text Matched Buyers: ON — Matched buyers will be texted automatically."
        : "Text Matched Buyers: OFF — Buyer match texts are paused."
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

  const runListingProspecting = async (
    listingObj: any,
    mode:
      | "organic_and_matched_buyers"
      | "organic_only"
      | "buyer_blast_only"
      | "fb_ig_ad_kit",
    reposts = 3
  ) => {
    setProspectingId(listingObj.id);
    try {
      const res = await fetch("/api/listings/prospect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId: listingObj.tenant_id || tenantId,
          listingId: listingObj.id,
          repostCount: reposts,
          campaignMode: mode,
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
            ? `Auto-posted ${listingObj.address} to ${
                data.socialPublished || 0
              } social channel(s)!`
            : `Auto-posted ${listingObj.address}: ${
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
      zipCode: split.zip,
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
      courtesy_of: sanitizeCourtesyText(item.courtesy_of || ""),
      description: item.description || "",
      roof_age: item.roof_age || "",
      hvac_age: item.hvac_age || "",
      water_heater_age: item.water_heater_age || "",
      electrical_panel: item.electrical_panel || "",
      plumbing_type: item.plumbing_type || "",
      hoa_cdd_notes: item.hoa_cdd_notes || "",
      showing_instructions: item.showing_instructions || "",
    });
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

      const updates: Record<string, any> = {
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
        status: editingListing.status,
        tag: editingListing.tag.trim() || editingListing.status,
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
        ...(coords ? { latitude: coords.lat, longitude: coords.lng } : {}),
      };

      const { data, error } = await supabase
        .from("listings")
        .update(updates)
        .eq("id", editingListing.id)
        .select()
        .single();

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
      setEditingListing(null);
      setToast(
        `Listing saved! Exact map pin updated & Custom Property Link is ${siteOrigin}/p/${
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
            Custom property links, exact zip-geocoded map pins, expiration reminders, courtesy listings, and 1-click Meta ads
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

          <button
            type="button"
            onClick={handleToggleAutoPost}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border cursor-pointer transition ${
              autoPostEnabled
                ? "bg-purple-600/20 border-purple-500/40 text-purple-300"
                : "bg-[#24282B] border-gray-700 text-gray-400"
            }`}
          >
            <Power size={13} />
            <span>Auto-Post: {autoPostEnabled ? "ON" : "OFF"}</span>
          </button>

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
            onClick={handleOpenCourtesyModal}
            className="flex items-center gap-1.5 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs sm:text-sm font-semibold px-3.5 py-2 rounded-lg transition-colors cursor-pointer"
          >
            <Handshake size={15} />
            <span>Find Courtesy Listings</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (isAtListingLimit) {
                setToast(
                  `You've reached your ${maxListings}-listing limit on the ${planTier} plan. Upgrade in Settings for 50 or Unlimited listings!`
                );
                return;
              }
              setIsModalOpen(true);
            }}
            className="flex items-center gap-1.5 bg-green-600 hover:bg-green-500 text-white text-xs sm:text-sm font-semibold px-4 py-2 rounded-lg transition-colors cursor-pointer"
          >
            <Plus size={16} />
            <span>Add My Listing</span>
          </button>
        </div>
      </div>

      {/* Dismissible Listing Expiration Reminder Banner */}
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
                : `Auto-Post (${defaultRepostCount}x)`}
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
                  const viewsVal = Number(item.views_count || 0);
                  const leadsVal = Number(
                    leadCounts[item.id] ?? item.leads_count ?? 0
                  );
                  const isSelected = selectedListingId === item.id;
                  const listingUrl = getListingUrl(item);
                  const daysLeft = getDaysUntilExpiration(item.expires_at);
                  const cleanCourtesy = sanitizeCourtesyText(
                    item.courtesy_of || ""
                  );

                  return (
                    <tr
                      key={item.id}
                      onClick={() => setSelectedListingId(item.id)}
                      className={`transition-colors cursor-pointer ${
                        isSelected
                          ? "bg-green-500/5"
                          : "hover:bg-[#2A2E32]/60"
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
                          <Calendar size={11} className="text-gray-500" />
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
                            title="Edit Listing, Zip Code, Custom Property Link & Expiration"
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
        /* Cards View */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((item) => {
            const viewsVal = Number(item.views_count || 0);
            const leadsVal = Number(
              leadCounts[item.id] ?? item.leads_count ?? 0
            );
            const listingUrl = getListingUrl(item);
            const daysLeft = getDaysUntilExpiration(item.expires_at);
            const cleanCourtesy = sanitizeCourtesyText(item.courtesy_of || "");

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
                  <div className="absolute top-3 left-3 flex items-center gap-1.5">
                    <span className="bg-black/70 backdrop-blur-md text-white text-[10px] px-2 py-1 rounded border border-gray-700">
                      {item.status || item.tag || "New"}
                    </span>
                    {item.is_borrowed && (
                      <span className="bg-amber-600/85 backdrop-blur-md text-white text-[10px] px-2 py-1 rounded font-semibold">
                        Courtesy Listing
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

      {/* DEDICATED COURTESY LISTINGS MODAL */}
      {isCourtesyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-[#1A1D1F] border border-amber-500/40 rounded-2xl p-6 w-full max-w-2xl shadow-2xl overflow-y-auto max-h-[90vh] text-white space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400 mb-1">
                  <Handshake size={14} />
                  <span>Auto-Compliance Courtesy Listing Engine</span>
                </div>
                <h2 className="text-xl font-semibold">
                  Find &amp; Import Courtesy Listings (Up to 25 Active Options)
                </h2>
                <p className="text-xs text-gray-400 mt-0.5">
                  Search one or multiple cities (separate with semicolons). Clicking any listing automatically pulls its MLS photos, full description, and listing agent + brokerage.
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

            <div className="bg-amber-500/15 border border-amber-500/35 rounded-xl p-3.5 text-xs text-amber-200 flex items-start gap-2.5">
              <Building2 size={16} className="text-amber-400 shrink-0 mt-0.5" />
              <div>
                <strong>Recommended Best Practice:</strong> Use active listings from{" "}
                <strong>
                  {officeBrokerageName || "your own brokerage office"}
                </strong>{" "}
                whenever possible, and obtain quick written/text permission from the listing agent before advertising.
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 bg-[#111315] p-1 rounded-xl text-xs font-semibold">
              <button
                type="button"
                onClick={() => setCourtesyTab("ai_suggestions")}
                className={`py-2 rounded-lg transition cursor-pointer ${
                  courtesyTab === "ai_suggestions"
                    ? "bg-amber-600 text-white"
                    : "text-gray-400 hover:text-white"
                }`}
              >
                1. AI Suggested Listings ({visibleAiSuggestions.length})
              </button>
              <button
                type="button"
                onClick={() => setCourtesyTab("import")}
                className={`py-2 rounded-lg transition cursor-pointer ${
                  courtesyTab === "import"
                    ? "bg-amber-600 text-white"
                    : "text-gray-400 hover:text-white"
                }`}
              >
                2. Review Auto-Pulled Details &amp; Save
              </button>
            </div>

            {courtesyTab === "ai_suggestions" ? (
              <div className="space-y-4 text-xs">
                <div className="space-y-2">
                  <label className="block text-gray-400 text-[11px]">
                    Target Cities (separate multiple cities with a semicolon{" "}
                    <code>;</code>)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={courtesySearchArea}
                      onChange={(e) => setCourtesySearchArea(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          fetchAiCourtesySuggestions();
                        }
                      }}
                      placeholder="Jacksonville, FL; Orange Park, FL; St. Augustine, FL"
                      className="flex-1 bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-amber-500"
                    />
                    {officeBrokerageName && (
                      <label className="inline-flex items-center gap-1.5 text-gray-300 px-2.5 py-2 rounded-lg bg-[#111315] border border-gray-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={prioritizeOwnOffice}
                          onChange={(e) => {
                            setPrioritizeOwnOffice(e.target.checked);
                            fetchAiCourtesySuggestions(
                              courtesySearchArea,
                              e.target.checked
                            );
                          }}
                          className="accent-amber-500"
                        />
                        <span>Prioritize {officeBrokerageName}</span>
                      </label>
                    )}
                    <button
                      type="button"
                      disabled={loadingSuggestions}
                      onClick={() => fetchAiCourtesySuggestions()}
                      className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {loadingSuggestions ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Search size={13} />
                      )}
                      <span>Find Listings</span>
                    </button>
                  </div>
                </div>

                {loadingSuggestions ? (
                  <div className="py-10 text-center text-gray-400 space-y-2">
                    <Loader2
                      size={22}
                      className="animate-spin mx-auto text-amber-400"
                    />
                    <div>
                      Searching live active MLS listings across{" "}
                      {courtesySearchArea}...
                    </div>
                  </div>
                ) : visibleAiSuggestions.length === 0 ? (
                  <div className="bg-[#111315] border border-gray-800 rounded-xl p-6 text-center space-y-3">
                    <p className="text-gray-300 font-medium">
                      No matching active listings found for that query — try another nearby city or paste a listing URL in Tab 2.
                    </p>
                    <div className="flex flex-wrap justify-center gap-2">
                      {zillowBrowseUrl && (
                        <a
                          href={zillowBrowseUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold inline-flex items-center gap-1.5"
                        >
                          <span>Open Zillow</span>
                          <ExternalLink size={12} />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setCourtesyTab("import")}
                        className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold cursor-pointer"
                      >
                        Paste Listing Link -&gt;
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                    {visibleAiSuggestions.map((sug) => {
                      const isPullingThis = selectingSuggestionId === sug.id;
                      return (
                        <div
                          key={sug.id}
                          className="bg-[#111315] border border-gray-800 hover:border-amber-500/50 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-sm text-white">
                                {sug.address}
                              </span>
                              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-bold">
                                Score: {sug.leadScore}/99
                              </span>
                              {sug.mlsNumber && (
                                <span className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 text-[10px] font-semibold">
                                  MLS #{sug.mlsNumber}
                                </span>
                              )}
                              {sug.isSameOffice && (
                                <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-semibold">
                                  Office Priority
                                </span>
                              )}
                            </div>
                            <div className="text-gray-300">
                              {sug.price > 0 && (
                                <>
                                  <strong className="text-emerald-400">
                                    ${Number(sug.price).toLocaleString()}
                                  </strong>{" "}
                                  •{" "}
                                </>
                              )}
                              {sug.beds} bd / {sug.baths} ba
                              {sug.sqft > 0
                                ? ` • ${Number(sug.sqft).toLocaleString()} sqft`
                                : ""}
                            </div>
                            {sug.courtesyOf && (
                              <div className="text-[11px] text-amber-300/90">
                                Courtesy: {sug.courtesyOf}
                              </div>
                            )}
                            <div className="text-[11px] text-gray-400">
                              {sug.whyGoodLeadMagnet}
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={extractingZillow}
                            onClick={() => handlePickAiSuggestion(sug)}
                            className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-semibold shrink-0 inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            {isPullingThis && (
                              <Loader2 size={13} className="animate-spin" />
                            )}
                            <span>
                              {isPullingThis
                                ? "Pulling Photos..."
                                : "Select & Pull Photos ->"}
                            </span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <form
                onSubmit={handleSaveCourtesyListing}
                className="space-y-3.5 text-xs"
              >
                {/* Live Auto-Import Progress / Status Banner */}
                {extractingZillow ? (
                  <div className="bg-amber-500/15 border border-amber-500/40 rounded-xl p-3.5 flex items-center gap-3 text-amber-200">
                    <Loader2
                      size={18}
                      className="animate-spin text-amber-400 shrink-0"
                    />
                    <div>
                      <div className="font-semibold text-amber-300">
                        Importing All Real MLS Photos, Description &amp; Brokerage Attribution...
                      </div>
                      <div className="text-[11px] opacity-90">
                        Uploading high-res photos to your workspace — this takes ~3–5 seconds.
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

                {/* Optional Manual URL Import Bar */}
                <details className="bg-[#111315] border border-gray-800 rounded-xl p-3">
                  <summary className="text-gray-300 font-semibold cursor-pointer">
                    Optional: Paste a different Zillow, Realtor.com, or Redfin URL
                  </summary>
                  <div className="flex gap-2 mt-2.5">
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
                      className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold cursor-pointer"
                    >
                      {extractingZillow ? "Pulling..." : "Auto-Fill"}
                    </button>
                  </div>
                </details>

                {/* Full Address + City + State + Zip Code */}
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
                      placeholder="e.g. 11234 Water Spring Cir"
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
                          slug: slugifyListingPath(
                            composeFullAddress(
                              prev.street,
                              e.target.value,
                              prev.state,
                              prev.zipCode
                            )
                          ),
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
                          slug: slugifyListingPath(
                            composeFullAddress(
                              prev.street,
                              prev.city,
                              prev.state,
                              e.target.value
                            )
                          ),
                        }))
                      }
                      placeholder="32256"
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
                    placeholder={`e.g. Denise Demico, Florida Homes Realty & Mtg LLC`}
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

                {/* Auto-Pulled MLS Property Description */}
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
                    placeholder="Full MLS property description auto-fills here..."
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none leading-relaxed"
                  />
                </div>

                {/* Live Thumbnail Strip + Photo URLs */}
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
                  <label className="inline-flex items-center gap-2 text-gray-300 cursor-pointer">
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
                    <span>Auto-Post to Social</span>
                  </label>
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

                <div className="flex justify-end gap-2 pt-2 border-t border-gray-800">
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
              </form>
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
                  Edit Listing, Zip Code &amp; Custom Property Link
                </h2>
                <p className="text-xs text-gray-400">
                  Updating the address &amp; zip code automatically re-pins the exact house on your map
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
                    onChange={(e) =>
                      setEditingListing((prev: any) => ({
                        ...prev,
                        zipCode: e.target.value,
                      }))
                    }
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
                    Listing Courtesy Of (Auto-Stamped on Landing Page &amp; Ads) *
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
                  <input
                    type="date"
                    value={editingListing.expires_at}
                    onChange={(e) =>
                      setEditingListing({
                        ...editingListing,
                        expires_at: e.target.value,
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                  />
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
                  disabled={savingEdit}
                  className="bg-green-600 hover:bg-green-500 text-white font-semibold px-5 py-2 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {savingEdit ? "Geocoding & Saving..." : "Save Listing Updates"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD MY LISTING MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-[#1A1D1F] border border-gray-800 rounded-xl p-6 w-full max-w-xl shadow-2xl overflow-y-auto max-h-[90vh] text-white">
            <h2 className="text-xl font-semibold mb-1">Add My Listing</h2>
            <p className="text-xs text-gray-400 mb-5">
              Builds your single-property landing page, pins the exact address on your map, and tracks expiration reminders.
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
                  <input
                    type="date"
                    value={newListing.expires_at}
                    onChange={(e) =>
                      setNewListing({
                        ...newListing,
                        expires_at: e.target.value,
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
                  />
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
                  <span>4-Point Mechanics &amp; Showing Details (Powers AI Receptionist)</span>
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
                <label className="p-3 bg-[#111315] border border-purple-500/30 rounded-lg flex items-center gap-2.5 cursor-pointer">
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
                    Auto-Post to Social Media
                  </span>
                </label>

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
                  disabled={isSaving || isUploading}
                  className="px-4 py-2 text-sm text-gray-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving || isUploading}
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
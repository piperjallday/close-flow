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

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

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
  const [automationEnabled, setAutomationEnabled] = useState<boolean>(true);
  const [defaultRepostCount, setDefaultRepostCount] = useState<string>("3");
  const [viewMode, setViewMode] = useState<"table" | "cards">("table");
  const [leadCounts, setLeadCounts] = useState<Record<string, number>>({});

  const [selectedListingId, setSelectedListingId] = useState<string | null>(
    initialListings?.[0]?.id || null
  );
  const [copiedListingId, setCopiedListingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  // Own Listing Modal State (Strictly Agent's Own Listing — No Borrowed Checkbox Needed)
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [saveStatus, setSaveStatus] = useState("");

  // Separate Courtesy Listing Modal & AI Zillow Finder State
  const [isCourtesyModalOpen, setIsCourtesyModalOpen] = useState(false);
  const [courtesyTab, setCourtesyTab] = useState<"ai_suggestions" | "import">(
    "ai_suggestions"
  );
  const [courtesySearchArea, setCourtesySearchArea] =
    useState("Jacksonville, FL");
  const [prioritizeOwnOffice, setPrioritizeOwnOffice] = useState(true);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<any[]>([]);
  const [zillowBrowseUrl, setZillowBrowseUrl] = useState("");
  const [zillowPasteUrl, setZillowPasteUrl] = useState("");
  const [extractingZillow, setExtractingZillow] = useState(false);
  const [savingCourtesy, setSavingCourtesy] = useState(false);
  const [uploadingCourtesyPhotos, setUploadingCourtesyPhotos] = useState(false);

  const [courtesyForm, setCourtesyForm] = useState({
    address: "",
    slug: "",
    courtesy_of: "",
    price: "",
    beds: "3",
    baths: "2",
    sqft: "",
    description: "",
    imageUrls: "",
    autoPostSocial: true,
    openAdStudioAfter: false,
  });

  const [toast, setToast] = useState("");
  const [signedAlertBanner, setSignedAlertBanner] = useState("");
  const [socialListing, setSocialListing] = useState<any | null>(null);
  const [adKitModal, setAdKitModal] = useState<any | null>(null);
  const [prospectingId, setProspectingId] = useState<string | null>(null);

  // Edit Listing Modal
  const [editingListing, setEditingListing] = useState<any | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [newListing, setNewListing] = useState({
    address: "",
    slug: "",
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

        const savedAuto = localStorage.getItem(
          `operreach_automation_${resolvedId}`
        );
        if (savedAuto !== null) {
          setAutomationEnabled(savedAuto !== "false");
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
          if (typeof tenantRow.automation_enabled === "boolean") {
            setAutomationEnabled(tenantRow.automation_enabled);
          }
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
        const targetArea = (customArea ?? courtesySearchArea).trim() || "Jacksonville, FL";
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
        setAiSuggestions(Array.isArray(data.suggestions) ? data.suggestions : []);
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
    setIsCourtesyModalOpen(true);
    setCourtesyTab("ai_suggestions");
    fetchAiCourtesySuggestions();
  };

  const handlePickAiSuggestion = (sug: any) => {
    const cleanCourtesy =
      sug.courtesyOf && !/verify listing agent/i.test(sug.courtesyOf)
        ? sug.courtesyOf
        : officeBrokerageName || "";
    setCourtesyForm({
      address: sug.address || "",
      slug: slugifyListingPath(sug.address || ""),
      courtesy_of: cleanCourtesy,
      price: String(sug.price || ""),
      beds: String(sug.beds || "3"),
      baths: String(sug.baths || "2"),
      sqft: String(sug.sqft || ""),
      description: "",
      imageUrls: sug.imageUrl ? sug.imageUrl : "",
      autoPostSocial: true,
      openAdStudioAfter: true,
    });
    setZillowPasteUrl(sug.zillowUrl || "");
    setCourtesyTab("import");
  };

  const handleExtractZillowUrl = async () => {
    if (!zillowPasteUrl.trim()) return;
    setExtractingZillow(true);
    try {
      const res = await fetch("/api/listings/suggested-courtesy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ zillowUrl: zillowPasteUrl.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.extracted) {
        const ex = data.extracted;
        setCourtesyForm((prev) => ({
          ...prev,
          address: ex.address || prev.address,
          slug: slugifyListingPath(ex.address || prev.address),
          price: ex.price ? String(ex.price) : prev.price,
          beds: ex.beds ? String(ex.beds) : prev.beds,
          baths: ex.baths ? String(ex.baths) : prev.baths,
          sqft: ex.sqft ? String(ex.sqft) : prev.sqft,
          courtesy_of: ex.courtesyOf || prev.courtesy_of,
          description: ex.description || prev.description,
          imageUrls: ex.imageUrl
            ? prev.imageUrls
              ? `${ex.imageUrl}\n${prev.imageUrls}`
              : ex.imageUrl
            : prev.imageUrls,
        }));
      }
    } finally {
      setExtractingZillow(false);
    }
  };

  // Automatically stamps is_borrowed: true & courtesy_of — agent never checks a box!
  const handleSaveCourtesyListing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courtesyForm.address.trim() || !courtesyForm.courtesy_of.trim()) return;
    setSavingCourtesy(true);

    try {
      const parsedPhotos = courtesyForm.imageUrls
        .split("\n")
        .map((u) => u.trim())
        .filter(Boolean);
      const primaryPhoto = parsedPhotos[0] || null;
      const computedSlug = slugifyListingPath(
        courtesyForm.slug || courtesyForm.address
      );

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

      const offset = (listings.length + 1) * 0.012;
      const courtesyCredit = courtesyForm.courtesy_of.trim();

      const payload: Record<string, any> = {
        ...(activeTenantId ? { tenant_id: activeTenantId } : {}),
        address: courtesyForm.address.trim(),
        ...(computedSlug ? { slug: computedSlug } : {}),
        price: Number(courtesyForm.price) || 0,
        beds: Number(courtesyForm.beds) || 3,
        baths: Number(courtesyForm.baths) || 2,
        sqft: Number(courtesyForm.sqft) || 0,
        status: "For Sale",
        tag: "For Sale",
        is_borrowed: true, // AUTOMATICALLY STAMPED BY TOOL
        courtesy_of: courtesyCredit, // AUTOMATICALLY STAMPED BY TOOL
        description: courtesyForm.description.trim() || null,
        image_url: primaryPhoto,
        image_urls: parsedPhotos,
        latitude: 30.3322 + offset,
        longitude: -81.6557 - offset,
      };

      const { data: saved, error } = await supabase
        .from("listings")
        .insert([payload])
        .select()
        .single();

      if (error || !saved) {
        throw new Error(error?.message || "Could not save courtesy listing.");
      }

      setListings((prev) => [saved, ...prev]);
      setSelectedListingId(saved.id);
      setIsCourtesyModalOpen(false);
      setToast(
        `Courtesy Listing added! "Listing courtesy of ${courtesyCredit}" is automatically stamped on your landing page and ads.`
      );
      setTimeout(() => setToast(""), 5500);

      if (automationEnabled && courtesyForm.autoPostSocial) {
        await runListingProspecting(
          saved,
          "organic_and_matched_buyers",
          Number(defaultRepostCount) || 3
        );
      }
      if (courtesyForm.openAdStudioAfter) {
        router.push(`/ads?listingId=${saved.id}`);
      }

      setCourtesyForm({
        address: "",
        slug: "",
        courtesy_of: "",
        price: "",
        beds: "3",
        baths: "2",
        sqft: "",
        description: "",
        imageUrls: "",
        autoPostSocial: true,
        openAdStudioAfter: false,
      });
      setZillowPasteUrl("");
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

  const handleToggleAutomation = async () => {
    const next = !automationEnabled;
    setAutomationEnabled(next);
    if (tenantId) {
      localStorage.setItem(`operreach_automation_${tenantId}`, String(next));
      await supabase
        .from("tenants")
        .update({ automation_enabled: next })
        .eq("id", tenantId);
    }
    setToast(
      next
        ? "Listing Auto-Marketing ON — New listings auto-post to your enabled social channels & text matched buyers."
        : "Listing Auto-Marketing OFF — Automated posts & buyer blasts are paused."
    );
    setTimeout(() => setToast(""), 4000);
  };

  const handleRepostSettingChange = (val: string) => {
    setDefaultRepostCount(val);
    setNewListing((prev) => ({ ...prev, repostCount: val }));
    if (tenantId) {
      localStorage.setItem(`operreach_reposts_${tenantId}`, val);
    }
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
    mode: "organic_and_matched_buyers" | "buyer_blast_only" | "fb_ig_ad_kit",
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
          `Auto-posted ${listingObj.address}: ${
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

  // Strictly saves the agent's OWN listing (is_borrowed: false, courtesy_of: null)
  const handleAddListing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListing.address.trim()) return;
    if (isAtListingLimit) {
      setToast(
        `You've reached your ${maxListings}-listing limit on the ${planTier} plan. Upgrade in Settings for 50 or Unlimited listings!`
      );
      setIsModalOpen(false);
      return;
    }

    setIsSaving(true);
    setSaveStatus("Saving property & generating vanity link...");

    try {
      const parsedPhotos = newListing.imageUrls
        .split("\n")
        .map((u) => u.trim())
        .filter(Boolean);

      const primaryPhoto = parsedPhotos[0] || null;
      const computedSlug = slugifyListingPath(
        newListing.slug || newListing.address
      );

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

      const offset = (listings.length + 1) * 0.012;
      const fullPayload: Record<string, any> = {
        ...(activeTenantId ? { tenant_id: activeTenantId } : {}),
        address: newListing.address.trim(),
        ...(computedSlug ? { slug: computedSlug } : {}),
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
        latitude: 30.3322 + offset,
        longitude: -81.6557 - offset,
      };

      let { data: savedListing, error } = await supabase
        .from("listings")
        .insert([fullPayload])
        .select()
        .single();

      if (error && !savedListing) {
        const {
          slug: _ignoredSlug,
          is_borrowed: _ignoredBorrowed,
          courtesy_of: _ignoredCourtesy,
          ...withoutOptionalCols
        } = fullPayload;
        const retryRes = await supabase
          .from("listings")
          .insert([withoutOptionalCols])
          .select()
          .single();

        if (!retryRes.error && retryRes.data) {
          savedListing = retryRes.data;
        } else {
          const minimalRes = await supabase
            .from("listings")
            .insert([
              {
                ...(activeTenantId ? { tenant_id: activeTenantId } : {}),
                address: newListing.address.trim(),
                price: Number(newListing.price) || 0,
                beds: Number(newListing.beds) || 0,
                baths: Number(newListing.baths) || 0,
                sqft: Number(newListing.sqft) || 0,
                status: newListing.status,
                tag: newListing.tag.trim() || newListing.status,
                description: newListing.description.trim() || null,
                image_url: primaryPhoto,
              },
            ])
            .select()
            .single();
          if (minimalRes.error) throw minimalRes.error;
          savedListing = minimalRes.data;
        }
      }

      if (savedListing) {
        setListings((prev) =>
          prev.some((item) => item.id === savedListing.id)
            ? prev
            : [savedListing, ...prev]
        );
        setSelectedListingId(savedListing.id);
      }
      setIsModalOpen(false);

      if (automationEnabled && newListing.autoPostSocial && savedListing) {
        const cycles = Number(newListing.repostCount) || 3;
        setSaveStatus("Auto-posting to connected social channels...");
        await runListingProspecting(
          savedListing,
          "organic_and_matched_buyers",
          cycles
        );
        if (newListing.campaignType === "organic_plus_ads") {
          router.push(`/ads?listingId=${savedListing.id}`);
        }
      }

      setNewListing({
        address: "",
        slug: "",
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
        repostCount: defaultRepostCount,
        campaignType: "organic_only",
      });
    } catch (err) {
      console.error("Error saving listing:", err);
      alert("Failed to save listing. Please try again.");
    } finally {
      setIsSaving(false);
      setSaveStatus("");
    }
  };

  const handleOpenEdit = (item: any) => {
    setEditingListing({
      id: item.id,
      address: item.address || "",
      slug: item.slug || slugifyListingPath(item.address || ""),
      price: item.price ?? "",
      beds: item.beds ?? "",
      baths: item.baths ?? "",
      sqft: item.sqft ?? "",
      year_built: item.year_built ?? "",
      status: item.status || "For Sale",
      tag: item.tag || item.status || "Active",
      is_borrowed: Boolean(item.is_borrowed),
      courtesy_of: item.courtesy_of || "",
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
    try {
      const cleanSlug = slugifyListingPath(
        editingListing.slug || editingListing.address
      );
      const updates: Record<string, any> = {
        address: editingListing.address.trim(),
        ...(cleanSlug ? { slug: cleanSlug } : {}),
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
          ? editingListing.courtesy_of.trim() || null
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
      };

      let { data, error } = await supabase
        .from("listings")
        .update(updates)
        .eq("id", editingListing.id)
        .select()
        .single();

      if (error) {
        const {
          slug: _ignoredSlug,
          is_borrowed: _ignoredBorrowed,
          courtesy_of: _ignoredCourtesy,
          ...withoutOptionalCols
        } = updates;
        const retry = await supabase
          .from("listings")
          .update(withoutOptionalCols)
          .eq("id", editingListing.id)
          .select()
          .single();
        if (retry.error) throw retry.error;
        data = retry.data;
      }

      setListings((prev) =>
        prev.map((item) =>
          item.id === editingListing.id ? { ...item, ...(data || updates) } : item
        )
      );
      setEditingListing(null);
      setToast("Listing updates saved!");
      setTimeout(() => setToast(""), 3500);
    } catch (err: any) {
      alert(err?.message || "Could not update listing.");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleStatusChange = async (id: string, status: string) => {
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
      searchPlaceholder="Search properties by address..."
    >
      <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-semibold">
            Property Listings &amp; Auto-Prospecting
          </h1>
          <p className="text-sm text-gray-400">
            Add your own listings or use AI Courtesy Listings for buyer leads — vanity links &amp; compliance credits apply automatically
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
            onClick={handleToggleAutomation}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border cursor-pointer transition ${
              automationEnabled
                ? "bg-emerald-600/15 border-emerald-500/30 text-emerald-400"
                : "bg-amber-500/15 border-amber-500/30 text-amber-400"
            }`}
          >
            <Power size={14} />
            <span>
              {automationEnabled ? "Auto-Marketing: ON" : "Auto-Marketing: OFF"}
            </span>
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

          {/* SEPARATE BUTTON 1: AI Courtesy Listings (Auto-stamps "Listing courtesy of...") */}
          <button
            type="button"
            onClick={handleOpenCourtesyModal}
            className="flex items-center gap-1.5 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs sm:text-sm font-semibold px-3.5 py-2 rounded-lg transition-colors cursor-pointer"
          >
            <Handshake size={15} />
            <span>Find Courtesy Listings</span>
          </button>

          {/* SEPARATE BUTTON 2: Add Own Listing (Clean, No Borrowed Checkbox) */}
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

      {/* Map Lead-Generation Control Bar */}
      {selectedListing && (
        <div className="mb-3 bg-[#24282B] border border-gray-800 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-white">
          <div className="flex items-center gap-2">
            <MapPin size={15} className="text-green-400 shrink-0" />
            <span>
              <strong>Map Territory Prospecting:</strong>{" "}
              {selectedListing.address} ($
              {Number(selectedListing.price || 0).toLocaleString()})
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={prospectingId === selectedListing.id}
              onClick={() =>
                runListingProspecting(
                  selectedListing,
                  "organic_and_matched_buyers",
                  Number(defaultRepostCount) || 3
                )
              }
              className="px-3 py-1.5 rounded-lg bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/40 text-purple-300 font-medium cursor-pointer disabled:opacity-50"
            >
              {prospectingId === selectedListing.id
                ? "Running..."
                : `Auto-Post (${defaultRepostCount}x) & Text Matched Buyers`}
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
            <button
              type="button"
              onClick={() => {
                const url = `${
                  window.location.origin
                }/valuation/${tenantId}?area=${encodeURIComponent(
                  selectedListing.address
                )}`;
                navigator.clipboard.writeText(url);
                setToast(
                  "Copied Neighborhood Seller Valuation Link for Map Drop / Ads!"
                );
                setTimeout(() => setToast(""), 3500);
              }}
              className="px-3 py-1.5 rounded-lg bg-[#111315] hover:bg-gray-800 border border-gray-700 text-gray-200 cursor-pointer"
            >
              Copy Neighbor Seller Funnel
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
                <th className="py-3.5 px-6">Status</th>
                <th className="py-3.5 px-6 text-center">Views</th>
                <th className="py-3.5 px-6 text-center">Leads</th>
                <th className="py-3.5 px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-gray-500">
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
                            {item.is_borrowed && item.courtesy_of && (
                              <div className="text-[11px] text-amber-300/90 mt-0.5">
                                Listing courtesy of {item.courtesy_of}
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
                              className="flex items-center gap-2 mt-1 text-[11px]"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <a
                                href={listingUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300 hover:underline truncate max-w-[240px]"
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
                                title="Copy Property Website Link"
                              >
                                {copiedListingId === item.id ? (
                                  <span className="text-emerald-400 font-semibold">
                                    Copied!
                                  </span>
                                ) : (
                                  <Copy size={11} />
                                )}
                              </button>
                            </div>
                          </div>
                        </div>
                      </td>

                      <td
                        className="py-4 px-6"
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

                      <td className="py-4 px-6 text-center">
                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-200">
                          <Eye size={14} className="text-gray-400" />
                          {viewsVal.toLocaleString()}
                        </span>
                      </td>

                      <td className="py-4 px-6 text-center">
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
                            title="Edit Listing, Custom Link & 4-Point Mechanics"
                            onClick={() => handleOpenEdit(item)}
                            className="text-gray-400 hover:text-white p-1.5 rounded-lg hover:bg-gray-800 transition cursor-pointer"
                          >
                            <Pencil size={15} />
                          </button>

                          <button
                            type="button"
                            title="Copy Property Capture Page Link"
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
            const hasMechanics = Boolean(
              item.roof_age ||
                item.hvac_age ||
                item.water_heater_age ||
                item.electrical_panel ||
                item.plumbing_type
            );
            const viewsVal = Number(item.views_count || 0);
            const leadsVal = Number(
              leadCounts[item.id] ?? item.leads_count ?? 0
            );
            const listingUrl = getListingUrl(item);

            return (
              <div
                key={item.id}
                onClick={() => setSelectedListingId(item.id)}
                className={`bg-[#24282B] border rounded-xl overflow-hidden cursor-pointer transition-all ${
                  selectedListingId === item.id
                    ? "border-green-500 ring-1 ring-green-500 shadow-[0_0_15px_rgba(34,197,94,0.1)]"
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
                    {item.is_borrowed && item.courtesy_of && (
                      <div className="text-[11px] text-amber-300/90 mt-1">
                        Listing courtesy of {item.courtesy_of}
                      </div>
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
                    <button
                      type="button"
                      onClick={() => handleCopyListingLink(item)}
                      className="text-gray-400 hover:text-emerald-400 font-semibold shrink-0 cursor-pointer"
                    >
                      {copiedListingId === item.id ? "Copied!" : "Copy"}
                    </button>
                  </div>

                  <div className="text-xs text-gray-400 flex items-center gap-3 flex-wrap">
                    <span>{item.beds} Beds</span>
                    <span>•</span>
                    <span>{item.baths} Baths</span>
                    {Number(item.sqft) > 0 && (
                      <>
                        <span>•</span>
                        <span>{Number(item.sqft).toLocaleString()} SqFt</span>
                      </>
                    )}
                  </div>

                  {hasMechanics ? (
                    <div className="bg-[#111315] border border-gray-800 rounded-lg px-2.5 py-2 text-[11px] text-gray-300 space-y-1">
                      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-emerald-400 font-semibold">
                        <Wrench size={11} />
                        <span>4-Point Mechanics (AI Ready)</span>
                      </div>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSocialListing(item);
                      }}
                      className="text-[11px] px-2.5 py-1 rounded bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/30 text-purple-300 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Sparkles size={11} />
                      <span>Social Studio</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        router.push(`/ads?listingId=${item.id}`);
                      }}
                      className="text-[11px] px-2.5 py-1 rounded bg-green-600 hover:bg-green-500 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Megaphone size={11} />
                      <span>Market Listing</span>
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

      {/* DEDICATED COURTESY LISTINGS MODAL (AI ZILLOW FINDER + AUTO "COURTESY OF" STAMPING) */}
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
                  Find &amp; Import a Courtesy Listing for Buyer Leads
                </h2>
                <p className="text-xs text-gray-400 mt-0.5">
                  Every property added from here automatically stamps{" "}
                  <strong className="text-amber-300">
                    &ldquo;Listing courtesy of [Listing Agent &amp; Brokerage]&rdquo;
                  </strong>{" "}
                  on your capture page and Facebook/IG ads — nothing extra to check or remember.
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

            {/* Brokerage Office Recommendation Note */}
            <div className="bg-amber-500/15 border border-amber-500/35 rounded-xl p-3.5 text-xs text-amber-200 flex items-start gap-2.5">
              <Building2 size={16} className="text-amber-400 shrink-0 mt-0.5" />
              <div>
                <strong>Recommended Best Practice:</strong> We recommend marketing active listings from{" "}
                <strong>
                  {officeBrokerageName || "your own brokerage office"}
                </strong>{" "}
                whenever possible, and getting quick written/text permission from the listing agent before running ads.
              </div>
            </div>

            {/* Mode Tabs */}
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
                1. AI Suggested Lead-Magnet Listings (Zillow)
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
                2. Paste Zillow Link / Confirm &amp; Save
              </button>
            </div>

            {courtesyTab === "ai_suggestions" ? (
              <div className="space-y-4 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={courtesySearchArea}
                    onChange={(e) => setCourtesySearchArea(e.target.value)}
                    placeholder="City, State (e.g. Jacksonville, FL)"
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
                    <span>Find High-Lead Listings</span>
                  </button>
                </div>

                {loadingSuggestions ? (
                  <div className="py-10 text-center text-gray-400 space-y-2">
                    <Loader2
                      size={22}
                      className="animate-spin mx-auto text-amber-400"
                    />
                    <div>
                      AI is scanning Zillow listings in {courtesySearchArea} for high-converting buyer lead magnets...
                    </div>
                  </div>
                ) : aiSuggestions.length === 0 ? (
                  <div className="bg-[#111315] border border-gray-800 rounded-xl p-6 text-center space-y-3">
                    <p className="text-gray-300 font-medium">
                      Browse Zillow directly for an office listing in{" "}
                      {courtesySearchArea}, then paste the link in Tab 2 to auto-import!
                    </p>
                    <div className="flex flex-wrap justify-center gap-2">
                      {zillowBrowseUrl && (
                        <a
                          href={zillowBrowseUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold inline-flex items-center gap-1.5"
                        >
                          <span>Open Zillow ({courtesySearchArea})</span>
                          <ExternalLink size={12} />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setCourtesyTab("import")}
                        className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold cursor-pointer"
                      >
                        Paste Zillow Link / Enter Courtesy Listing -&gt;
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                    {aiSuggestions.map((sug) => (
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
                              AI Lead Score: {sug.leadScore}/99
                            </span>
                            {sug.isSameOffice && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-semibold">
                                Your Office
                              </span>
                            )}
                          </div>
                          <div className="text-gray-300">
                            <strong className="text-emerald-400">
                              ${Number(sug.price || 0).toLocaleString()}
                            </strong>{" "}
                            • {sug.beds} bd / {sug.baths} ba •{" "}
                            {Number(sug.sqft || 0).toLocaleString()} sqft
                          </div>
                          <div className="text-[11px] text-gray-400">
                            Why AI picked it: {sug.whyGoodLeadMagnet}
                          </div>
                          <a
                            href={sug.zillowUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:underline"
                          >
                            <span>View on Zillow (check photos &amp; listing agent)</span>
                            <ExternalLink size={10} />
                          </a>
                        </div>

                        <button
                          type="button"
                          onClick={() => handlePickAiSuggestion(sug)}
                          className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold shrink-0 cursor-pointer"
                        >
                          Use Courtesy Listing -&gt;
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              /* TAB 2: PASTE ZILLOW LINK OR CONFIRM DETAILS -> AUTO-STAMPS COURTESY OF */
              <form
                onSubmit={handleSaveCourtesyListing}
                className="space-y-3.5 text-xs"
              >
                <div className="bg-[#111315] border border-gray-800 rounded-xl p-3 space-y-2">
                  <label className="block text-gray-300 font-semibold">
                    Optional: Paste Any Zillow Listing URL to Auto-Fill Details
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
                      className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold cursor-pointer"
                    >
                      {extractingZillow ? "Pulling..." : "Auto-Fill"}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-gray-400 mb-1">
                      Property Street Address *
                    </label>
                    <input
                      type="text"
                      required
                      value={courtesyForm.address}
                      onChange={(e) =>
                        setCourtesyForm((prev) => ({
                          ...prev,
                          address: e.target.value,
                          slug: slugifyListingPath(e.target.value),
                        }))
                      }
                      placeholder="e.g. 412 Oceanfront Ave, Jacksonville Beach, FL"
                      className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-amber-300 font-semibold mb-1">
                      Listing Courtesy Of (Agent &amp; Brokerage) *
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
                      placeholder={`e.g. Sarah Jenkins, ${
                        officeBrokerageName || "RE/MAX Specialists"
                      }`}
                      className="w-full bg-[#111315] border border-amber-500/50 rounded-lg px-3 py-2 text-white outline-none focus:border-amber-400"
                    />
                  </div>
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

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-gray-400">
                      Photos (Upload or paste URLs — 1 per line)
                    </label>
                    <label className="text-[11px] inline-flex items-center gap-1.5 bg-gray-800 hover:bg-gray-700 px-2.5 py-1 rounded cursor-pointer">
                      <UploadCloud size={12} />
                      <span>
                        {uploadingCourtesyPhotos
                          ? "Uploading..."
                          : "Upload Photos"}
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
                  <textarea
                    rows={2}
                    value={courtesyForm.imageUrls}
                    onChange={(e) =>
                      setCourtesyForm((prev) => ({
                        ...prev,
                        imageUrls: e.target.value,
                      }))
                    }
                    placeholder="Upload photos or paste image URLs..."
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-[11px] font-mono text-white outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-gray-800">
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
                    <span>Jump straight to Ad Studio after saving</span>
                  </label>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsCourtesyModalOpen(false)}
                      className="px-4 py-2 text-gray-400 hover:text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingCourtesy}
                      className="px-5 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-semibold cursor-pointer"
                    >
                      {savingCourtesy
                        ? "Saving Courtesy Listing..."
                        : "Save Courtesy Listing (Auto-Stamps Credit)"}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Edit Listing Modal */}
      {editingListing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4">
          <div className="bg-[#1A1D1F] border border-gray-800 rounded-xl p-6 w-full max-w-xl shadow-2xl overflow-y-auto max-h-[90vh] text-white">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-semibold">
                  Edit Listing, Vanity Link &amp; 4-Point Mechanics
                </h2>
                <p className="text-xs text-gray-400">
                  Customize your $0 vanity landing page link and 4-point details for AI calls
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-400 mb-1">
                    Street Address *
                  </label>
                  <input
                    type="text"
                    required
                    value={editingListing.address}
                    onChange={(e) =>
                      setEditingListing({
                        ...editingListing,
                        address: e.target.value,
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">
                    Custom Property Link Slug (Free)
                  </label>
                  <div className="flex items-center bg-[#111315] border border-gray-700 rounded-lg overflow-hidden">
                    <span className="px-2.5 text-gray-500 text-xs">/p/</span>
                    <input
                      type="text"
                      value={editingListing.slug}
                      onChange={(e) =>
                        setEditingListing({
                          ...editingListing,
                          slug: slugifyListingPath(e.target.value),
                        })
                      }
                      placeholder="best-beach-home"
                      className="flex-1 bg-transparent py-2 pr-2.5 text-sm text-sky-300 outline-none"
                    />
                  </div>
                </div>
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
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none focus:border-green-500"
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
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none focus:border-green-500"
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
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none focus:border-green-500"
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
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none focus:border-green-500"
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
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none focus:border-green-500"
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
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-green-500"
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
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-green-500"
                  />
                </div>
              </div>

              {/* 4-Point Mechanics Section */}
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
                  Broker Notes &amp; Description
                </label>
                <textarea
                  rows={2}
                  value={editingListing.description}
                  onChange={(e) =>
                    setEditingListing({
                      ...editingListing,
                      description: e.target.value,
                    })
                  }
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-green-500"
                />
              </div>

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
                  {savingEdit ? "Saving..." : "Save Listing Updates"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD MY LISTING MODAL (Strictly Own Listings — Clean, Zero Courtesy Checkboxes) */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-[#1A1D1F] border border-gray-800 rounded-xl p-6 w-full max-w-xl shadow-2xl overflow-y-auto max-h-[90vh] text-white">
            <h2 className="text-xl font-semibold mb-1">Add My Listing</h2>
            <p className="text-xs text-gray-400 mb-5">
              For your own active or coming-soon listings. Builds your custom vanity website and auto-posts to all ON social channels.
            </p>
            <form onSubmit={handleAddListing} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Street Address *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g., 2121 Flesher Ave, Jacksonville, FL"
                    value={newListing.address}
                    onChange={(e) => {
                      const nextAddr = e.target.value;
                      setNewListing((prev) => ({
                        ...prev,
                        address: nextAddr,
                        slug: slugifyListingPath(nextAddr),
                      }));
                    }}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Custom Vanity Link (Free)
                  </label>
                  <div className="flex items-center bg-[#111315] border border-gray-700 rounded-lg overflow-hidden">
                    <span className="px-2 text-gray-500 text-xs">/p/</span>
                    <input
                      type="text"
                      placeholder="auto-generated-from-address"
                      value={newListing.slug}
                      onChange={(e) =>
                        setNewListing({
                          ...newListing,
                          slug: slugifyListingPath(e.target.value),
                        })
                      }
                      className="flex-1 bg-transparent py-2 pr-2.5 text-sm text-sky-300 outline-none"
                    />
                  </div>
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
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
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
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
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
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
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
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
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
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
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
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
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
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  />
                </div>
              </div>

              {/* 4-Point Mechanics */}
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
                  Broker Notes &amp; Description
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
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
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
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-[11px] text-white outline-none focus:border-green-500 leading-relaxed font-mono"
                />
              </div>

              <div className="p-3.5 bg-[#111315] border border-purple-500/30 rounded-lg space-y-3">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newListing.autoPostSocial}
                    onChange={(e) =>
                      setNewListing({
                        ...newListing,
                        autoPostSocial: e.target.checked,
                      })
                    }
                    className="mt-1 shrink-0 accent-purple-500 w-4 h-4"
                  />
                  <div>
                    <div className="flex items-center gap-1.5 text-sm font-semibold text-gray-200">
                      <Sparkles size={14} className="text-purple-400" />
                      Auto-Post to Connected Social Media &amp; Text Matched Buyers
                    </div>
                  </div>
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
                  {isSaving
                    ? saveStatus || "Launching..."
                    : "Save & Auto-Post Listing"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
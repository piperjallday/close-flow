"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import dynamic from "next/dynamic";
import {
  Plus,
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
  X,
} from "lucide-react";
import AppShell from "../../components/AppShell";
import SocialAutoposterModal from "../../components/SocialAutoposterModal";
import { createClient } from "../../lib/supabase/client";

const ListingsMap = dynamic(() => import("../../components/ListingsMap"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full bg-[#1A1D1F] rounded-xl flex items-center justify-center text-xs text-gray-500">
      Loading interactive map...
    </div>
  ),
});

export default function ListingsClient({
  userEmail,
  initialListings,
}: {
  userEmail: string;
  initialListings: any[];
}) {
  const supabase = useMemo(() => createClient(), []);
  const [listings, setListings] = useState<any[]>(initialListings || []);
  const [tenantId, setTenantId] = useState<string>(
    initialListings?.[0]?.tenant_id || ""
  );
  const [automationEnabled, setAutomationEnabled] = useState<boolean>(true);
  const [defaultRepostCount, setDefaultRepostCount] = useState<string>("3");

  const [selectedListingId, setSelectedListingId] = useState<string | null>(
    initialListings?.[0]?.id || null
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [saveStatus, setSaveStatus] = useState("");
  const [toast, setToast] = useState("");
  const [signedAlertBanner, setSignedAlertBanner] = useState("");
  const [socialListing, setSocialListing] = useState<any | null>(null);
  const [adKitModal, setAdKitModal] = useState<any | null>(null);
  const [prospectingId, setProspectingId] = useState<string | null>(null);

  const [newListing, setNewListing] = useState({
    address: "",
    price: "",
    beds: "3",
    baths: "2",
    sqft: "",
    status: "For Sale",
    tag: "New",
    description: "",
    imageUrls: "",
    autoPostSocial: true,
    repostCount: "3",
    campaignType: "organic_plus_ads",
  });

  // Resolve workspace tenantId & persisted automation settings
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

        if (tenantRow && typeof tenantRow.automation_enabled === "boolean") {
          setAutomationEnabled(tenantRow.automation_enabled);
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
      setListings(data);
      setSelectedListingId((curr) =>
        curr && data.some((item) => item.id === curr)
          ? curr
          : data[0]?.id || null
      );
    }
  }, [supabase, tenantId]);

  // Live Realtime sync for Listings + In-App Alert if a Buyer e-signs while agent is on Listings page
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
              (payload.old as any)?.qualification_data?.buyer_agreement?.signedAt
          );
          const newSigned = Boolean(
            (payload.new as any)?.agreement_signed ||
              (payload.new as any)?.qualification_data?.buyer_agreement?.signedAt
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
        ? "Listing Auto-Marketing ON — New listings auto-post on your rotation schedule & text matched buyers."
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
          `Prospecting launched for ${listingObj.address}: ${
            data.socialPublished || 0
          } social channel(s) (${reposts}x schedule) + ${
            data.buyersNotified || 0
          } matched buyer(s) texted!`
        );
        setTimeout(() => setToast(""), 5500);
      }
    } finally {
      setProspectingId(null);
    }
  };

  const handleAddListing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListing.address.trim()) return;
    setIsSaving(true);
    setSaveStatus("Saving property to database...");

    try {
      const parsedPhotos = newListing.imageUrls
        .split("\n")
        .map((u) => u.trim())
        .filter(Boolean);

      const primaryPhoto = parsedPhotos[0] || null;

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
        price: Number(newListing.price) || 0,
        beds: Number(newListing.beds) || 0,
        baths: Number(newListing.baths) || 0,
        sqft: Number(newListing.sqft) || 0,
        status: newListing.status,
        tag: newListing.tag.trim() || "New",
        description: newListing.description.trim() || null,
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

      // Fallback insert if optional array/coordinate columns aren't on listings table
      if (error && !savedListing) {
        const fallbackRes = await supabase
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
              tag: newListing.tag.trim() || "New",
              description: newListing.description.trim() || null,
              image_url: primaryPhoto,
            },
          ])
          .select()
          .single();
        if (fallbackRes.error) throw fallbackRes.error;
        savedListing = fallbackRes.data;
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

      // Automatically trigger social posts + matched buyer alerts + optional FB/IG Ad Kit
      if (automationEnabled && newListing.autoPostSocial && savedListing) {
        const cycles = Number(newListing.repostCount) || 3;
        setSaveStatus("Launching social rotation & buyer alerts...");
        await runListingProspecting(
          savedListing,
          "organic_and_matched_buyers",
          cycles
        );
        if (newListing.campaignType === "organic_plus_ads") {
          await runListingProspecting(savedListing, "fb_ig_ad_kit", cycles);
        }
      }

      setNewListing({
        address: "",
        price: "",
        beds: "3",
        baths: "2",
        sqft: "",
        status: "For Sale",
        tag: "New",
        description: "",
        imageUrls: "",
        autoPostSocial: true,
        repostCount: defaultRepostCount,
        campaignType: "organic_plus_ads",
      });
    } catch (err) {
      console.error("Error saving listing:", err);
      alert("Failed to save listing. Please try again.");
    } finally {
      setIsSaving(false);
      setSaveStatus("");
    }
  };

  const handleStatusChange = async (id: string, status: string) => {
    const tag =
      status === "Sold"
        ? "Sold"
        : status === "Under Contract"
        ? "Under Contract"
        : "Active";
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
            Adding a listing automatically launches social rotation, matched-buyer SMS alerts, and FB/IG ad kits
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 bg-[#24282B] border border-gray-800 rounded-lg px-2.5 py-1.5 text-xs text-gray-300">
            <span>Repost Schedule:</span>
            <select
              value={defaultRepostCount}
              onChange={(e) => handleRepostSettingChange(e.target.value)}
              className="bg-[#111315] border border-gray-700 rounded px-1.5 py-0.5 text-white outline-none cursor-pointer"
            >
              <option value="1">1x</option>
              <option value="3">3x</option>
              <option value="5">5x</option>
              <option value="7">7x</option>
            </select>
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

          <button
            onClick={() => setIsModalOpen(true)}
            className="flex items-center gap-2 bg-green-600 hover:bg-green-500 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors cursor-pointer"
          >
            <Plus size={16} />
            <span>Add Listing</span>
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
                runListingProspecting(selectedListing, "fb_ig_ad_kit")
              }
              className="px-3 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/40 text-blue-300 font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <Megaphone size={12} />
              <span>FB &amp; IG Paid Ad Kit</span>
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
      <div className="h-96 w-full bg-[#24282B] border border-gray-800 rounded-xl overflow-hidden mb-6 relative">
        <ListingsMap
          listings={filtered}
          selectedListingId={selectedListingId}
          onSelectListing={(id) => setSelectedListingId(id)}
        />
      </div>

      {/* Listings Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filtered.map((item) => (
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
              <div className="absolute top-3 left-3 bg-black/70 backdrop-blur-md text-white text-[10px] px-2 py-1 rounded border border-gray-700">
                {item.tag || "New"}
              </div>
              {Array.isArray(item.image_urls) && item.image_urls.length > 1 && (
                <div className="absolute bottom-3 right-3 bg-black/70 backdrop-blur-md text-white text-[10px] px-2 py-1 rounded border border-gray-700 flex items-center gap-1">
                  <ImageIcon size={12} />
                  {item.image_urls.length} Photos
                </div>
              )}
            </div>

            <div className="p-4 space-y-3">
              <div className="flex justify-between items-start gap-2">
                <h3 className="font-semibold text-gray-100 leading-tight">
                  {item.address}
                </h3>
                <span className="text-green-400 font-bold whitespace-nowrap">
                  ${Number(item.price).toLocaleString()}
                </span>
              </div>

              <div className="text-xs text-gray-400 flex items-center gap-3">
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
                  <span>Self-Run Social Studio</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    runListingProspecting(item, "fb_ig_ad_kit");
                  }}
                  className="text-[11px] px-2.5 py-1 rounded bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-blue-300 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Megaphone size={11} />
                  <span>FB &amp; IG Ads</span>
                </button>
                <button
                  type="button"
                  disabled={prospectingId === item.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    runListingProspecting(
                      item,
                      "buyer_blast_only",
                      Number(defaultRepostCount) || 3
                    );
                  }}
                  className="text-[11px] px-2.5 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Send size={10} />
                  <span>
                    {prospectingId === item.id ? "Texting..." : "Blast Buyers"}
                  </span>
                </button>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-gray-800">
                <select
                  value={item.status}
                  onChange={(e) => {
                    e.stopPropagation();
                    handleStatusChange(item.id, e.target.value);
                  }}
                  className={`text-[11px] font-medium px-2 py-1 rounded border outline-none cursor-pointer ${
                    item.status === "Sold"
                      ? "bg-red-500/10 text-red-400 border-red-500/30"
                      : item.status === "Under Contract"
                      ? "bg-yellow-500/10 text-yellow-400 border-yellow-500/30"
                      : "bg-green-500/10 text-green-400 border-green-500/30"
                  }`}
                >
                  <option value="For Sale" className="bg-[#1A1D1F]">
                    For Sale
                  </option>
                  <option value="Under Contract" className="bg-[#1A1D1F]">
                    Under Contract
                  </option>
                  <option value="Sold" className="bg-[#1A1D1F]">
                    Sold
                  </option>
                </select>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    title="Copy Capture Page Link"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigator.clipboard.writeText(
                        `${window.location.origin}/p/${item.id}`
                      );
                      setToast("Property Capture Link Copied!");
                      setTimeout(() => setToast(""), 3000);
                    }}
                    className="text-gray-400 hover:text-green-400 p-1.5 transition-colors cursor-pointer"
                  >
                    <Share2 size={15} />
                  </button>
                  <button
                    type="button"
                    title="Delete Listing"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (confirm("Delete this listing?")) handleDelete(item.id);
                    }}
                    className="text-gray-500 hover:text-red-400 p-1.5 transition-colors cursor-pointer"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            </div>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="col-span-full py-12 text-center text-gray-500 text-sm">
            No properties found matching your search.
          </div>
        )}
      </div>

      <SocialAutoposterModal
        isOpen={Boolean(socialListing)}
        onClose={() => setSocialListing(null)}
        tenantId={tenantId}
        listing={socialListing}
      />

      {/* Facebook & Instagram Paid Ad Kit Modal */}
      {adKitModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAdKitModal(null);
          }}
        >
          <div className="bg-[#1A1D1F] border border-gray-800 rounded-xl w-full max-w-lg p-6 text-white space-y-4">
            <div className="flex justify-between items-center border-b border-gray-800 pb-3">
              <div>
                <h3 className="text-base font-semibold">
                  Facebook &amp; Instagram Ad Launcher —{" "}
                  {adKitModal.listing.address}
                </h3>
                <p className="text-xs text-gray-400">
                  Run as a self-managed organic campaign or launch directly in Meta Ads Manager
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdKitModal(null)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="bg-[#111315] border border-gray-800 rounded-lg p-3 space-y-1">
                <div className="text-gray-400 font-semibold">
                  Buyer Capture Ad Copy:
                </div>
                <p className="text-gray-200 leading-relaxed">
                  {adKitModal.adKit.primaryText}
                </p>
                <div className="text-green-400 pt-1 truncate">
                  Lead Capture URL: {adKitModal.adKit.destinationUrl}
                </div>
              </div>

              <div className="bg-[#111315] border border-gray-800 rounded-lg p-3 space-y-1">
                <div className="text-gray-400 font-semibold">
                  Neighborhood Seller Valuation Ad Copy:
                </div>
                <p className="text-gray-200 leading-relaxed">
                  {adKitModal.adKit.sellerNeighborHook}
                </p>
              </div>
            </div>

            <div className="flex justify-between items-center pt-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(
                    `${adKitModal.adKit.headline}\n\n${adKitModal.adKit.primaryText}\n\n${adKitModal.adKit.destinationUrl}`
                  );
                  setToast("Copied Ad Copy & Capture Link!");
                  setTimeout(() => setToast(""), 3000);
                }}
                className="px-3.5 py-2 rounded-lg bg-gray-800 hover:bg-gray-700 text-xs font-medium cursor-pointer"
              >
                Copy Copy &amp; URL
              </button>
              <a
                href="https://adsmanager.facebook.com/"
                target="_blank"
                rel="noreferrer"
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
              >
                Open Facebook / IG Ads Manager &rarr;
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Add New Listing Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-[#1A1D1F] border border-gray-800 rounded-xl p-6 w-full max-w-lg shadow-2xl overflow-y-auto max-h-[90vh] text-white">
            <h2 className="text-xl font-semibold mb-1">Add New Listing</h2>
            <p className="text-xs text-gray-400 mb-5">
              Automatically builds your photo-unlock capture page, social rotation, and buyer alerts.
            </p>
            <form onSubmit={handleAddListing} className="space-y-4">
              <div>
                <label className="block text-xs text-gray-400 mb-1">
                  Street Address *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g., 123 Main St, Jacksonville, FL 32207"
                  value={newListing.address}
                  onChange={(e) =>
                    setNewListing({ ...newListing, address: e.target.value })
                  }
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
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
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Status
                  </label>
                  <select
                    value={newListing.status}
                    onChange={(e) =>
                      setNewListing({ ...newListing, status: e.target.value })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  >
                    <option value="For Sale">For Sale</option>
                    <option value="Under Contract">Under Contract</option>
                    <option value="Sold">Sold</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Label Tag
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. New, Featured, Price Cut"
                    value={newListing.tag}
                    onChange={(e) =>
                      setNewListing({ ...newListing, tag: e.target.value })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  />
                </div>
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
                <p className="text-[10px] text-gray-500 mt-1">
                  Photo #1 displays publicly; additional photos unlock when a buyer submits your property capture form.
                </p>
              </div>

              {/* Automatic Social Rotation + Self-Run vs FB/IG Ads */}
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
                      Auto-Start Social Posts &amp; Matched Buyer Alerts
                    </div>
                    <p className="text-[10px] text-gray-400 mt-0.5 leading-relaxed">
                      Automatically writes &amp; publishes social posts on your rotation schedule and texts matching buyers in your pipeline.
                    </p>
                  </div>
                </label>

                {newListing.autoPostSocial && (
                  <div className="grid grid-cols-2 gap-2.5 pt-1 text-xs">
                    <div>
                      <label className="block text-[11px] text-gray-400 mb-1">
                        Campaign Mode
                      </label>
                      <select
                        value={newListing.campaignType}
                        onChange={(e) =>
                          setNewListing({
                            ...newListing,
                            campaignType: e.target.value,
                          })
                        }
                        className="w-full bg-[#1A1D1F] border border-gray-700 rounded px-2 py-1.5 text-white"
                      >
                        <option value="organic_only">
                          Self-Run Organic Social Only
                        </option>
                        <option value="organic_plus_ads">
                          Organic + Prepare FB &amp; IG Ad Kit
                        </option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-gray-400 mb-1">
                        Repost Rotation Count
                      </label>
                      <select
                        value={newListing.repostCount}
                        onChange={(e) =>
                          setNewListing({
                            ...newListing,
                            repostCount: e.target.value,
                          })
                        }
                        className="w-full bg-[#1A1D1F] border border-gray-700 rounded px-2 py-1.5 text-white"
                      >
                        <option value="1">1x Post</option>
                        <option value="3">3x Repost Cycle</option>
                        <option value="5">5x Repost Cycle</option>
                        <option value="7">7x Repost Cycle</option>
                      </select>
                    </div>
                  </div>
                )}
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
                    : "Save & Auto-Start Marketing"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
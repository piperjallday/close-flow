"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import AppShell from "../../components/AppShell";
import { createClient } from "../../lib/supabase/client";
import { upgradeToHdUrl, formatDisplayPhone } from "@/lib/hdMedia";
import {
  Globe,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  Phone,
  Building2,
  UserCircle2,
  Sparkles,
  Home,
  Palette,
  X,
  AlertTriangle,
} from "lucide-react";

type LandingStyleId = "classic_clean" | "luxury_editorial" | "split_showcase";

const LANDING_STYLES: Array<{
  id: LandingStyleId;
  name: string;
  subtitle: string;
}> = [
  {
    id: "classic_clean",
    name: "Classic Clean",
    subtitle: "Crisp light layout with full-bleed hero",
  },
  {
    id: "luxury_editorial",
    name: "Luxury Editorial Dark",
    subtitle: "High-contrast obsidian dark showcase",
  },
  {
    id: "split_showcase",
    name: "Bold Split-Hero",
    subtitle: "Photo + dark pricing panel side-by-side",
  },
];

interface LandingPageConfig {
  style: LandingStyleId;
  agent_name: string;
  agent_title: string;
  brokerage_name: string;
  direct_phone: string;
  office_phone: string;
  license_number: string;
  cta_label: string;
  show_office_phone: boolean;
  show_license_number: boolean;
  show_brokerage_logo: boolean;
  valuation_headline: string;
  valuation_subheadline: string;
}

const DEFAULT_CONFIG: LandingPageConfig = {
  style: "classic_clean",
  agent_name: "",
  agent_title: "Licensed Real Estate Agent",
  brokerage_name: "",
  direct_phone: "",
  office_phone: "",
  license_number: "",
  cta_label: "",
  show_office_phone: true,
  show_license_number: true,
  show_brokerage_logo: true,
  valuation_headline: "What's Your Home Worth in Today's Market?",
  valuation_subheadline:
    "Enter your property details below to unlock an instant estimated value range, net-proceeds breakdown, and comparable sales review.",
};

export default function LandingPagesPage() {
  const supabase = useMemo(() => createClient(), []);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [logoLoadFailed, setLogoLoadFailed] = useState(false);
  const [headshotLowResDims, setHeadshotLowResDims] = useState<string>("");

  const [userEmail, setUserEmail] = useState("");
  const [tenantId, setTenantId] = useState("");
  const [brandColor, setBrandColor] = useState("#dc2626");
  const [headshotUrl, setHeadshotUrl] = useState("");
  const [brokerageLogoUrl, setBrokerageLogoUrl] = useState("");
  const [recentListings, setRecentListings] = useState<any[]>([]);
  const [config, setConfig] = useState<LandingPageConfig>(DEFAULT_CONFIG);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) return;
        setUserEmail(user.email || "");

        const { data: profile } = await supabase
          .from("users")
          .select("tenant_id")
          .eq("id", user.id)
          .maybeSingle();

        let resolvedTenantId = profile?.tenant_id || "";
        if (!resolvedTenantId && user.email) {
          const { data: byEmail } = await supabase
            .from("users")
            .select("tenant_id")
            .eq("email", user.email)
            .maybeSingle();
          resolvedTenantId = byEmail?.tenant_id || "";
        }

        if (!resolvedTenantId) return;
        setTenantId(resolvedTenantId);

        const [{ data: tenant }, { data: listings }] = await Promise.all([
          supabase
            .from("tenants")
            .select("*")
            .eq("id", resolvedTenantId)
            .maybeSingle(),
          supabase
            .from("listings")
            .select("id, slug, address, price, image_url, beds, baths")
            .eq("tenant_id", resolvedTenantId)
            .order("created_at", { ascending: false })
            .limit(5),
        ]);

        if (listings) setRecentListings(listings);

        if (tenant) {
          setBrandColor(tenant.brand_color || "#dc2626");
          setHeadshotUrl(upgradeToHdUrl(tenant.agent_headshot_url));
          setBrokerageLogoUrl(upgradeToHdUrl(tenant.brokerage_logo_url));
          setLogoLoadFailed(false);

          const savedLp = tenant.mainline_config?.landing_page || {};
          const fallbackAgent =
            tenant.agent_name || user.email?.split("@")[0] || "Agent";
          const fallbackFirst = fallbackAgent.trim().split(" ")[0] || "Agent";

          const defaultVoicePhone = formatDisplayPhone(
            tenant.mainline_phone_number ||
              tenant.business_phone ||
              tenant.retell_phone_number ||
              tenant.twilio_phone_number ||
              ""
          );

          const validStyle: LandingStyleId =
            savedLp.style === "luxury_editorial" ||
            savedLp.style === "split_showcase"
              ? savedLp.style
              : "classic_clean";

          setConfig({
            style: validStyle,
            agent_name: savedLp.agent_name ?? fallbackAgent,
            agent_title: savedLp.agent_title ?? "Licensed Real Estate Agent",
            brokerage_name:
              savedLp.brokerage_name ??
              tenant.brokerage ??
              tenant.name ??
              "Real Estate",
            direct_phone: formatDisplayPhone(
              savedLp.direct_phone ?? defaultVoicePhone
            ),
            office_phone: formatDisplayPhone(
              savedLp.office_phone ?? tenant.business_phone ?? ""
            ),
            license_number: savedLp.license_number ?? "",
            cta_label: savedLp.cta_label ?? `Contact ${fallbackFirst}`,
            show_office_phone: savedLp.show_office_phone ?? true,
            show_license_number: savedLp.show_license_number ?? true,
            show_brokerage_logo: savedLp.show_brokerage_logo ?? true,
            valuation_headline:
              savedLp.valuation_headline ?? DEFAULT_CONFIG.valuation_headline,
            valuation_subheadline:
              savedLp.valuation_subheadline ??
              DEFAULT_CONFIG.valuation_subheadline,
          });
        }
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [supabase]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenantId) return;
    setSaving(true);
    setSavedMsg("");
    setErrorMsg("");

    try {
      const { data: currentTenant } = await supabase
        .from("tenants")
        .select("mainline_config")
        .eq("id", tenantId)
        .maybeSingle();

      const cleanedConfig = {
        ...config,
        direct_phone: formatDisplayPhone(config.direct_phone),
        office_phone: formatDisplayPhone(config.office_phone),
      };
      setConfig(cleanedConfig);

      const mergedConfig = {
        ...(currentTenant?.mainline_config || {}),
        landing_page: cleanedConfig,
      };

      const { error } = await supabase
        .from("tenants")
        .update({ mainline_config: mergedConfig })
        .eq("id", tenantId);

      if (error) throw error;

      setSavedMsg("Landing page style, contact card & valuation settings saved!");
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not save landing page settings.");
    } finally {
      setSaving(false);
    }
  };

  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://operreach.com";
  const valuationUrl = tenantId ? `${origin}/valuation/${tenantId}` : "";
  const sampleListing = recentListings[0] || null;
  const sampleHeroPhoto = upgradeToHdUrl(sampleListing?.image_url);
  const sampleLivePreviewUrl = sampleListing
    ? `${origin}/p/${sampleListing.slug || sampleListing.id}?style=${config.style}`
    : "";

  const handleCopy = (url: string) => {
    navigator.clipboard.writeText(url);
    setCopiedUrl(url);
    setTimeout(() => setCopiedUrl(null), 2000);
  };

  const firstName =
    (config.agent_name || "Agent").trim().split(" ")[0] || "Agent";
  const previewIsDark = config.style === "luxury_editorial";
  const previewIsSplit = config.style === "split_showcase";

  return (
    <AppShell userEmail={userEmail} searchPlaceholder="Search landing pages...">
      <div className="max-w-6xl space-y-6 pb-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold flex items-center gap-2.5">
              <Globe size={22} style={{ color: brandColor }} />
              <span>Landing Pages &amp; Agent Contact Card</span>
            </h1>
            <p className="text-sm text-gray-400 mt-0.5">
              Choose your property page layout style, phone numbers, title,
              optional license number, and valuation headlines
            </p>
          </div>
          {valuationUrl && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopy(valuationUrl)}
                className="px-3.5 py-2 rounded-lg bg-[#24282B] hover:bg-gray-800 border border-gray-700 text-xs font-semibold text-gray-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedUrl === valuationUrl ? (
                  <Check size={13} className="text-emerald-400" />
                ) : (
                  <Copy size={13} />
                )}
                <span>
                  {copiedUrl === valuationUrl
                    ? "Copied Valuation Link!"
                    : "Copy Home Value Link"}
                </span>
              </button>
              <a
                href={valuationUrl}
                target="_blank"
                rel="noreferrer"
                style={{ backgroundColor: brandColor }}
                className="px-3.5 py-2 rounded-lg text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90"
              >
                <span>Open Home Value Page</span>
                <ExternalLink size={13} />
              </a>
            </div>
          )}
        </div>

        {headshotLowResDims && (
          <div className="bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs px-4 py-3 rounded-xl flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle size={15} className="text-amber-400 shrink-0" />
              <span>
                Your current saved headshot file is{" "}
                <strong>{headshotLowResDims}px</strong> (low-resolution
                thumbnail). Upload a full-size <strong>500×500px+</strong>{" "}
                portrait in Settings for razor-sharp HD cards.
              </span>
            </div>
            <Link
              href="/settings"
              className="px-3 py-1 rounded-lg bg-amber-500 text-slate-950 font-bold"
            >
              Upload HD Headshot →
            </Link>
          </div>
        )}

        {loading ? (
          <div className="bg-[#24282B] border border-gray-800 rounded-xl p-12 text-center text-gray-400 text-sm">
            <Loader2 size={22} className="animate-spin mx-auto mb-2" />
            Loading landing page settings...
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* LEFT: Editor Form (7 cols) */}
            <form
              onSubmit={handleSave}
              className="lg:col-span-7 bg-[#24282B] border border-gray-800 rounded-xl p-6 space-y-5 text-xs text-white"
            >
              <div className="space-y-2.5 border-b border-gray-800 pb-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <Palette size={15} style={{ color: brandColor }} />
                    <span>Property Landing Page Style</span>
                  </div>
                  {sampleLivePreviewUrl && (
                    <a
                      href={sampleLivePreviewUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:underline font-semibold"
                    >
                      <span>Open Full Live Preview</span>
                      <ExternalLink size={11} />
                    </a>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {LANDING_STYLES.map((st) => {
                    const active = config.style === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setConfig({ ...config, style: st.id })}
                        className={`p-3 rounded-xl border text-left cursor-pointer transition ${
                          active
                            ? "bg-emerald-600/15 border-emerald-500 text-white ring-1 ring-emerald-500/40"
                            : "bg-[#111315] border-gray-800 text-gray-300 hover:border-gray-600"
                        }`}
                      >
                        <div className="font-bold text-xs text-white flex items-center justify-between">
                          <span>{st.name}</span>
                          {active && (
                            <Check size={13} className="text-emerald-400" />
                          )}
                        </div>
                        <div className="text-[10px] text-gray-400 mt-0.5">
                          {st.subtitle}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="border-b border-gray-800 pb-3">
                <h2 className="text-base font-semibold">
                  Public Agent Contact Card
                </h2>
                <p className="text-gray-400 mt-0.5">
                  Use your AI Voice Mainline or personal cell here so callers
                  aren&apos;t shown your SMS-only Twilio number.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-gray-300 font-semibold mb-1">
                    Agent Display Name
                  </label>
                  <input
                    type="text"
                    value={config.agent_name}
                    onChange={(e) =>
                      setConfig({ ...config, agent_name: e.target.value })
                    }
                    placeholder="e.g. Frankie Guerrido"
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-gray-300 font-semibold mb-1">
                    Title / Designation
                  </label>
                  <input
                    type="text"
                    value={config.agent_title}
                    onChange={(e) =>
                      setConfig({ ...config, agent_title: e.target.value })
                    }
                    placeholder="Licensed Real Estate Agent"
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-gray-300 font-semibold mb-1">
                    Brokerage Name
                  </label>
                  <input
                    type="text"
                    value={config.brokerage_name}
                    onChange={(e) =>
                      setConfig({ ...config, brokerage_name: e.target.value })
                    }
                    placeholder="RE/MAX Specialists"
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-gray-300 font-semibold mb-1">
                    Contact Button Text
                  </label>
                  <input
                    type="text"
                    value={config.cta_label}
                    onChange={(e) =>
                      setConfig({ ...config, cta_label: e.target.value })
                    }
                    placeholder={`Contact ${firstName}`}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-gray-300 font-semibold mb-1">
                    Direct / Voice Phone
                  </label>
                  <input
                    type="tel"
                    value={config.direct_phone}
                    onChange={(e) =>
                      setConfig({ ...config, direct_phone: e.target.value })
                    }
                    placeholder="(904) 559-1723"
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-gray-300 font-semibold mb-1">
                    Office Phone (Optional)
                  </label>
                  <input
                    type="tel"
                    value={config.office_phone}
                    onChange={(e) =>
                      setConfig({ ...config, office_phone: e.target.value })
                    }
                    placeholder="(904) 746-4643"
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-gray-300 font-semibold mb-1">
                    License Number (Optional)
                  </label>
                  <input
                    type="text"
                    value={config.license_number}
                    onChange={(e) =>
                      setConfig({ ...config, license_number: e.target.value })
                    }
                    placeholder="e.g. SL3456789"
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-1">
                <label className="inline-flex items-center gap-2 text-gray-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.show_office_phone}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        show_office_phone: e.target.checked,
                      })
                    }
                    className="accent-emerald-500"
                  />
                  <span>Show Office Phone</span>
                </label>
                <label className="inline-flex items-center gap-2 text-gray-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.show_license_number}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        show_license_number: e.target.checked,
                      })
                    }
                    className="accent-emerald-500"
                  />
                  <span>Show License Number</span>
                </label>
                <label className="inline-flex items-center gap-2 text-gray-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.show_brokerage_logo}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        show_brokerage_logo: e.target.checked,
                      })
                    }
                    className="accent-emerald-500"
                  />
                  <span>Show Brokerage Logo</span>
                </label>
              </div>

              <div className="border-t border-gray-800 pt-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Sparkles size={15} style={{ color: brandColor }} />
                  <span>Home Valuation Page Copy</span>
                </div>
                <div>
                  <label className="block text-gray-300 font-semibold mb-1">
                    Main Headline
                  </label>
                  <input
                    type="text"
                    value={config.valuation_headline}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        valuation_headline: e.target.value,
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-gray-300 font-semibold mb-1">
                    Subheadline
                  </label>
                  <textarea
                    rows={2}
                    value={config.valuation_subheadline}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        valuation_subheadline: e.target.value,
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-emerald-500 leading-relaxed"
                  />
                </div>
              </div>

              {errorMsg && (
                <div className="bg-red-500/15 border border-red-500/40 text-red-300 px-3 py-2 rounded-lg flex items-center justify-between gap-2">
                  <span>{errorMsg}</span>
                  <button
                    type="button"
                    onClick={() => setErrorMsg("")}
                    className="text-red-200 hover:text-white cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-gray-800">
                <button
                  type="submit"
                  disabled={saving}
                  style={{ backgroundColor: brandColor }}
                  className="px-6 py-2.5 rounded-lg text-white font-semibold text-sm hover:opacity-90 cursor-pointer disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Save Landing Page Settings"}
                </button>
                {savedMsg && (
                  <span className="text-emerald-400 font-semibold inline-flex items-center gap-1.5 bg-emerald-500/15 border border-emerald-500/30 px-3 py-1.5 rounded-lg">
                    <Check size={14} />
                    <span>{savedMsg}</span>
                    <button
                      type="button"
                      onClick={() => setSavedMsg("")}
                      className="text-emerald-200 hover:text-white cursor-pointer ml-1"
                    >
                      <X size={13} />
                    </button>
                  </span>
                )}
              </div>
            </form>

            {/* RIGHT: Crisp HD Live Style Mockup */}
            <div className="lg:col-span-5 space-y-5">
              <div className="bg-[#181B1E] border border-gray-800 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                    Live Style Preview:{" "}
                    <strong className="text-white">
                      {LANDING_STYLES.find((s) => s.id === config.style)?.name}
                    </strong>
                  </span>
                  {sampleLivePreviewUrl && (
                    <a
                      href={sampleLivePreviewUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] text-sky-400 hover:underline inline-flex items-center gap-1 font-semibold"
                    >
                      <span>Open Full Page</span>
                      <ExternalLink size={11} />
                    </a>
                  )}
                </div>

                <div
                  className={`rounded-xl overflow-hidden border transition-all ${
                    previewIsDark
                      ? "bg-[#0B0D10] border-white/15 text-white"
                      : "bg-slate-50 border-slate-300 text-slate-900"
                  }`}
                >
                  <div
                    style={{
                      backgroundColor: previewIsDark ? "#111827" : brandColor,
                    }}
                    className="py-1 px-3 text-center text-[9px] font-extrabold uppercase tracking-widest text-white"
                  >
                    FOR SALE •{" "}
                    {sampleListing?.address?.split(",")[0] ||
                      "209 Greenway Ln"}
                  </div>

                  {previewIsSplit ? (
                    <div className="grid grid-cols-12 bg-slate-950 text-white h-40">
                      <div className="col-span-7 relative bg-slate-800 overflow-hidden">
                        {sampleHeroPhoto && (
                          <img
                            src={sampleHeroPhoto}
                            alt="HD Property Preview"
                            style={{
                              transform: "translateZ(0)",
                              backfaceVisibility: "hidden",
                            }}
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>
                      <div className="col-span-5 p-3 flex flex-col justify-between">
                        <div>
                          <div className="text-[8px] uppercase text-slate-400">
                            Offered At
                          </div>
                          <div className="text-sm font-extrabold">
                            $
                            {Number(
                              sampleListing?.price || 475000
                            ).toLocaleString()}
                          </div>
                          <div className="text-[9px] text-slate-300 mt-0.5">
                            {sampleListing?.beds || 4} bd •{" "}
                            {sampleListing?.baths || 2} ba
                          </div>
                        </div>
                        <span
                          style={{ backgroundColor: brandColor }}
                          className="text-[9px] text-center py-1.5 rounded font-bold text-white"
                        >
                          Follow This Home
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="relative h-44 bg-slate-900 overflow-hidden">
                      {sampleHeroPhoto && (
                        <img
                          src={sampleHeroPhoto}
                          alt="HD Property Preview"
                          style={{
                            transform: "translateZ(0)",
                            backfaceVisibility: "hidden",
                          }}
                          className="w-full h-full object-cover"
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                      <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between text-white gap-2">
                        <div className="min-w-0">
                          <span
                            style={{ backgroundColor: brandColor }}
                            className="text-[8px] font-bold uppercase px-1.5 py-0.5 rounded"
                          >
                            FOR SALE
                          </span>
                          <div className="text-xs font-extrabold truncate mt-1">
                            {sampleListing?.address ||
                              "209 Greenway Ln, St Augustine, FL"}
                          </div>
                        </div>
                        <span
                          style={{ backgroundColor: brandColor }}
                          className="px-2.5 py-1 rounded text-[10px] font-extrabold shrink-0"
                        >
                          $
                          {Number(
                            sampleListing?.price || 475000
                          ).toLocaleString()}
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="p-4 space-y-3">
                    <div className="flex items-center gap-3.5">
                      <div
                        style={{ borderColor: brandColor }}
                        className="w-16 h-16 rounded-2xl border-2 overflow-hidden bg-slate-800 flex items-center justify-center shrink-0 shadow-xs"
                      >
                        {headshotUrl ? (
                          <img
                            src={headshotUrl}
                            alt={config.agent_name}
                            onLoad={(e) => {
                              const el = e.currentTarget;
                              if (
                                el.naturalWidth > 0 &&
                                el.naturalWidth < 240
                              ) {
                                setHeadshotLowResDims(
                                  `${el.naturalWidth}×${el.naturalHeight}`
                                );
                              } else {
                                setHeadshotLowResDims("");
                              }
                            }}
                            style={{
                              transform: "translateZ(0)",
                              backfaceVisibility: "hidden",
                            }}
                            className="w-full h-full object-cover object-top"
                          />
                        ) : (
                          <UserCircle2 size={28} className="text-gray-500" />
                        )}
                      </div>
                      <div className="min-w-0 text-xs space-y-0.5">
                        <div className="font-extrabold text-sm truncate">
                          {config.agent_name || "Your Name"}
                        </div>
                        <div className="text-[11px] opacity-75 truncate">
                          {config.agent_title || "Licensed Real Estate Agent"}
                        </div>
                        <div
                          style={{ color: brandColor }}
                          className="text-[11px] font-bold truncate"
                        >
                          {config.brokerage_name || "Your Brokerage"}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1 text-[11px] opacity-85">
                      {config.direct_phone && (
                        <div className="flex items-center gap-1.5">
                          <Phone size={11} />
                          <span>
                            Phone: {formatDisplayPhone(config.direct_phone)}
                          </span>
                        </div>
                      )}
                      {config.show_office_phone && config.office_phone && (
                        <div className="flex items-center gap-1.5">
                          <Building2 size={11} />
                          <span>
                            Office: {formatDisplayPhone(config.office_phone)}
                          </span>
                        </div>
                      )}
                      {config.show_license_number && config.license_number && (
                        <div>License #: {config.license_number}</div>
                      )}
                    </div>

                    <div
                      style={{ backgroundColor: brandColor }}
                      className="w-full py-2.5 rounded-lg text-center text-white font-bold text-xs"
                    >
                      {config.cta_label || `Contact ${firstName}`}
                    </div>

                    {config.show_brokerage_logo &&
                      brokerageLogoUrl &&
                      !logoLoadFailed && (
                        <div
                          className={`pt-2.5 border-t ${
                            previewIsDark
                              ? "border-white/10"
                              : "border-slate-200"
                          }`}
                        >
                          <img
                            src={brokerageLogoUrl}
                            alt={config.brokerage_name}
                            onError={() => setLogoLoadFailed(true)}
                            style={{
                              transform: "translateZ(0)",
                              backfaceVisibility: "hidden",
                            }}
                            className="h-11 w-auto max-w-[160px] object-contain"
                          />
                        </div>
                      )}
                  </div>
                </div>
              </div>

              <div className="bg-[#24282B] border border-gray-800 rounded-xl p-5 space-y-3 text-xs">
                <div className="font-semibold text-sm flex items-center gap-2">
                  <Home size={15} style={{ color: brandColor }} />
                  <span>Your Live Property Landing Pages</span>
                </div>
                {recentListings.length === 0 ? (
                  <p className="text-gray-400">
                    Add a listing in the Listings tab to generate a
                    single-property landing page automatically.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {recentListings.map((l) => {
                      const url = `${origin}/p/${l.slug || l.id}`;
                      return (
                        <div
                          key={l.id}
                          className="flex items-center justify-between gap-2 bg-[#111315] border border-gray-800 rounded-lg px-3 py-2"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-white truncate">
                              {l.address}
                            </div>
                            <div className="text-[11px] text-emerald-400">
                              ${Number(l.price || 0).toLocaleString()}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleCopy(url)}
                              className="p-1.5 rounded bg-gray-800 hover:bg-gray-700 text-gray-300 cursor-pointer"
                              title="Copy link"
                            >
                              {copiedUrl === url ? (
                                <Check size={12} className="text-emerald-400" />
                              ) : (
                                <Copy size={12} />
                              )}
                            </button>
                            <a
                              href={`${url}?style=${config.style}`}
                              target="_blank"
                              rel="noreferrer"
                              className="p-1.5 rounded bg-gray-800 hover:bg-gray-700 text-sky-400"
                              title="Open property landing page with selected style"
                            >
                              <ExternalLink size={12} />
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
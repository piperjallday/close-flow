"use client";

import { useState, useEffect, useMemo } from "react";
import AppShell from "../../components/AppShell";
import { createClient } from "../../lib/supabase/client";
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
    subtitle: "High-contrast dark showcase for estates",
  },
  {
    id: "split_showcase",
    name: "Bold Split-Hero",
    subtitle: "Photo + price/tour panel side-by-side",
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
            .select("id, slug, address, price")
            .eq("tenant_id", resolvedTenantId)
            .order("created_at", { ascending: false })
            .limit(5),
        ]);

        if (listings) setRecentListings(listings);

        if (tenant) {
          setBrandColor(tenant.brand_color || "#dc2626");
          setHeadshotUrl(tenant.agent_headshot_url || "");
          setBrokerageLogoUrl(tenant.brokerage_logo_url || "");

          const savedLp = tenant.mainline_config?.landing_page || {};
          const fallbackAgent =
            tenant.agent_name || user.email?.split("@")[0] || "Agent";
          const fallbackFirst = fallbackAgent.trim().split(" ")[0] || "Agent";

          const defaultVoicePhone =
            tenant.mainline_phone_number ||
            tenant.business_phone ||
            tenant.retell_phone_number ||
            tenant.twilio_phone_number ||
            "";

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
            direct_phone: savedLp.direct_phone ?? defaultVoicePhone,
            office_phone: savedLp.office_phone ?? tenant.business_phone ?? "",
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

      const mergedConfig = {
        ...(currentTenant?.mainline_config || {}),
        landing_page: config,
      };

      const { error } = await supabase
        .from("tenants")
        .update({ mainline_config: mergedConfig })
        .eq("id", tenantId);

      if (error) throw error;

      setSavedMsg("Landing page style, contact card & valuation settings saved!");
      setTimeout(() => setSavedMsg(""), 4000);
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

  const handleCopy = (url: string) => {
    navigator.clipboard.writeText(url);
    setCopiedUrl(url);
    setTimeout(() => setCopiedUrl(null), 2000);
  };

  const firstName =
    (config.agent_name || "Agent").trim().split(" ")[0] || "Agent";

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
              license/MLS#, and valuation headlines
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
              {/* Layout Style Selector */}
              <div className="space-y-2.5 border-b border-gray-800 pb-4">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Palette size={15} style={{ color: brandColor }} />
                  <span>Property Landing Page Style</span>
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
                            ? "bg-emerald-600/15 border-emerald-500 text-white"
                            : "bg-[#111315] border-gray-800 text-gray-300 hover:border-gray-600"
                        }`}
                      >
                        <div className="font-bold text-xs text-white">
                          {st.name}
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
                    placeholder="REMAX Specialists"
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
                    License / MLS ID (Optional)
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
                  <span>Show License / MLS #</span>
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
                <div className="bg-red-500/15 border border-red-500/40 text-red-300 px-3 py-2 rounded-lg">
                  {errorMsg}
                </div>
              )}

              <div className="flex items-center gap-3 pt-2 border-t border-gray-800">
                <button
                  type="submit"
                  disabled={saving}
                  style={{ backgroundColor: brandColor }}
                  className="px-6 py-2.5 rounded-lg text-white font-semibold text-sm hover:opacity-90 cursor-pointer disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Save Landing Page Settings"}
                </button>
                {savedMsg && (
                  <span className="text-emerald-400 font-semibold inline-flex items-center gap-1">
                    <Check size={14} /> {savedMsg}
                  </span>
                )}
              </div>
            </form>

            {/* RIGHT: Live Preview Card & Quick Links (5 cols) */}
            <div className="lg:col-span-5 space-y-5">
              <div className="bg-[#181B1E] border border-gray-800 rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                    Live Contact Card Preview
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-white/10 text-gray-200 font-semibold">
                    {LANDING_STYLES.find((s) => s.id === config.style)?.name}
                  </span>
                </div>

                <div className="flex items-center gap-4">
                  <div
                    style={{ borderColor: brandColor }}
                    className="w-20 h-20 rounded-2xl border-2 overflow-hidden bg-[#111315] flex items-center justify-center shrink-0"
                  >
                    {headshotUrl ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={headshotUrl}
                        alt={config.agent_name}
                        decoding="async"
                        className="w-full h-full object-cover object-top"
                      />
                    ) : (
                      <UserCircle2 size={32} className="text-gray-500" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-base font-bold text-white truncate">
                      {config.agent_name || "Your Name"}
                    </div>
                    <div className="text-xs text-gray-300 truncate">
                      {config.agent_title || "Licensed Real Estate Agent"}
                    </div>
                    <div
                      style={{ color: brandColor }}
                      className="text-xs font-semibold truncate mt-0.5"
                    >
                      {config.brokerage_name || "Your Brokerage"}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 text-xs text-gray-300 pt-1">
                  {config.direct_phone && (
                    <div className="flex items-center gap-2">
                      <Phone size={12} className="text-gray-400" />
                      <span>Phone: {config.direct_phone}</span>
                    </div>
                  )}
                  {config.show_office_phone && config.office_phone && (
                    <div className="flex items-center gap-2">
                      <Building2 size={12} className="text-gray-400" />
                      <span>Office: {config.office_phone}</span>
                    </div>
                  )}
                  {config.show_license_number && config.license_number && (
                    <div className="text-gray-400">
                      License / MLS#: {config.license_number}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  style={{ backgroundColor: brandColor }}
                  className="w-full py-2.5 rounded-lg text-white font-semibold text-xs"
                >
                  {config.cta_label || `Contact ${firstName}`}
                </button>

                {config.show_brokerage_logo && brokerageLogoUrl && (
                  <div className="pt-3 border-t border-gray-800">
                    <div className="w-14 h-14 rounded-lg bg-white p-1.5 flex items-center justify-center overflow-hidden">
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={brokerageLogoUrl}
                        alt={config.brokerage_name}
                        decoding="async"
                        className="max-w-full max-h-full object-contain"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Active Property Landing Pages */}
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
                              href={url}
                              target="_blank"
                              rel="noreferrer"
                              className="p-1.5 rounded bg-gray-800 hover:bg-gray-700 text-sky-400"
                              title="Open property landing page"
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
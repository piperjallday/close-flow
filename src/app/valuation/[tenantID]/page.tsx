"use client";

import { useState, useEffect, useMemo } from "react";
import { useParams } from "next/navigation";
import {
  TrendingUp,
  CheckCircle2,
  Sparkles,
  ArrowRight,
  Send,
  DollarSign,
  Home,
  Phone,
  ShieldCheck,
  RefreshCw,
  AlertCircle,
} from "lucide-react";
import { createClient } from "../../../lib/supabase/client";
import MoreAvailableListingsGrid, {
  type PublicShowcaseListing,
} from "@/components/MoreAvailableListingsGrid";

interface ValuationBreakdown {
  lowEstimate: number;
  midEstimate: number;
  highEstimate: number;
  estPricePerSqft: number;
  estNetProceeds: number;
  estSellingCosts: number;
  conditionLabel: string;
  sourceLabel?: string;
  confidenceNote: string;
  disclaimer: string;
}

const DEFAULT_DISCLAIMER =
  "Important: This is an automated preliminary estimate only and is not a formal appraisal or CMA. Actual market value may be higher or lower depending on recent upgrades, lot features, and street-level comparable sales.";

function computeFallbackValuation(params: {
  address: string;
  city: string;
  state: string;
  zipCode: string;
  sqft: number;
  beds: number;
  baths: number;
  condition: string;
  ownerEstimate: number;
}): ValuationBreakdown {
  const { city, zipCode, sqft, beds, condition, ownerEstimate } = params;

  const effectiveSqft = sqft > 400 ? sqft : 1500 + (beds >= 4 ? 400 : 100);
  const conditionFactor =
    condition === "Turnkey / Updated"
      ? 1.04
      : condition === "Good / Move-In Ready"
      ? 1.0
      : condition === "Needs Minor Updates"
      ? 0.93
      : 0.84;

  const modeledValue = Math.round(effectiveSqft * 145 * conditionFactor);
  const rawMid =
    ownerEstimate >= 50000
      ? Math.round(ownerEstimate * 0.7 + modeledValue * 0.3)
      : modeledValue;

  const midEstimate = Math.max(50000, Math.round(rawMid / 1000) * 1000);
  const lowEstimate = Math.max(
    45000,
    Math.round((midEstimate * 0.9) / 1000) * 1000
  );
  const highEstimate = Math.round((midEstimate * 1.1) / 1000) * 1000;
  const estPricePerSqft = Math.round(
    midEstimate / Math.max(effectiveSqft, 800)
  );
  const estSellingCosts = Math.round(midEstimate * 0.07);

  return {
    lowEstimate,
    midEstimate,
    highEstimate,
    estPricePerSqft,
    estNetProceeds: midEstimate - estSellingCosts,
    estSellingCosts,
    conditionLabel: condition,
    sourceLabel: "Preliminary Automated Range",
    confidenceNote: `Preliminary automated range for ${
      zipCode ? `ZIP ${zipCode}` : city || "your area"
    } — request a 5-minute CMA review below to verify exact street-level sold comps.`,
    disclaimer: DEFAULT_DISCLAIMER,
  };
}

export default function PropertyValuationLandingPage() {
  const params = useParams();
  const tenantId = String(params?.tenantID || params?.tenantId || "");
  const supabase = useMemo(() => createClient(), []);

  const [brokerageName, setBrokerageName] = useState("RE/MAX Specialists");
  const [agentName, setAgentName] = useState("Listing Specialist");
  const [agentTitle, setAgentTitle] = useState("Licensed Real Estate Agent");
  const [agentHeadshot, setAgentHeadshot] = useState("");
  const [agentPhone, setAgentPhone] = useState("");
  const [officePhone, setOfficePhone] = useState("");
  const [licenseNumber, setLicenseNumber] = useState("");
  const [brandColor, setBrandColor] = useState("#16a34a");
  const [valuationHeadline, setValuationHeadline] = useState(
    "What Is Your Property Worth in Today's Market?"
  );
  const [valuationSubheadline, setValuationSubheadline] = useState(
    "Enter your property details below to unlock an instant estimated value range, net-proceeds breakdown, and comparable sales review."
  );

  const [propertyAddress, setPropertyAddress] = useState("");
  const [city, setCity] = useState("");
  const [stateCode, setStateCode] = useState("FL");
  const [zipCode, setZipCode] = useState("");
  const [beds, setBeds] = useState("3");
  const [baths, setBaths] = useState("2");
  const [sqft, setSqft] = useState("1950");
  const [propertyCondition, setPropertyCondition] =
    useState("Turnkey / Updated");
  const [estimatedValue, setEstimatedValue] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [timeline, setTimeline] = useState("Within 3 months");
  const [tcpaConsent, setTcpaConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const [report, setReport] = useState<ValuationBreakdown | null>(null);
  const [otherListings, setOtherListings] = useState<PublicShowcaseListing[]>(
    []
  );
  const [createdLeadId, setCreatedLeadId] = useState<string | null>(null);
  const [chatHistory, setChatHistory] = useState<
    Array<{ role: "user" | "assistant"; content: string }>
  >([]);
  const [chatInput, setChatInput] = useState("");
  const [sendingChat, setSendingChat] = useState(false);

  const formattedFullAddress = useMemo(() => {
    const street = propertyAddress.trim();
    const cityPart = city.trim();
    const statePart = stateCode.trim().toUpperCase();
    const zipPart = zipCode.trim();
    const tail = [cityPart, [statePart, zipPart].filter(Boolean).join(" ")]
      .filter(Boolean)
      .join(", ");
    if (!tail) return street;
    if (street.toLowerCase().includes(cityPart.toLowerCase()) && cityPart) {
      return street;
    }
    return [street, tail].filter(Boolean).join(", ");
  }, [propertyAddress, city, stateCode, zipCode]);

  useEffect(() => {
    async function loadTenant() {
      if (!tenantId) return;

      const [{ data }, { data: activeRows }] = await Promise.all([
        supabase.from("tenants").select("*").eq("id", tenantId).maybeSingle(),
        supabase
          .from("listings")
          .select(
            "id, slug, address, price, beds, baths, sqft, status, tag, image_url, image_urls, video_walkthrough_url, is_borrowed, courtesy_of"
          )
          .eq("tenant_id", tenantId)
          .order("created_at", { ascending: false })
          .limit(12),
      ]);

      if (data) {
        const lp = data.mainline_config?.landing_page || {};

        setBrokerageName(
          lp.brokerage_name?.trim() ||
            data.brokerage?.trim() ||
            data.name?.trim() ||
            "RE/MAX Specialists"
        );
        if (lp.agent_name || data.agent_name) {
          setAgentName(lp.agent_name || data.agent_name);
        }
        if (lp.agent_title) setAgentTitle(lp.agent_title);
        if (data.agent_headshot_url) setAgentHeadshot(data.agent_headshot_url);
        if (data.brand_color) setBrandColor(data.brand_color);

        const resolvedDirectPhone =
          lp.direct_phone ||
          data.mainline_phone_number ||
          data.business_phone ||
          data.retell_phone_number ||
          data.twilio_phone_number ||
          "";
        setAgentPhone(resolvedDirectPhone);

        if (lp.show_office_phone !== false && lp.office_phone) {
          setOfficePhone(lp.office_phone);
        }
        if (lp.show_license_number !== false && lp.license_number) {
          setLicenseNumber(lp.license_number);
        }
        if (lp.valuation_headline?.trim()) {
          setValuationHeadline(lp.valuation_headline.trim());
        }
        if (lp.valuation_subheadline?.trim()) {
          setValuationSubheadline(lp.valuation_subheadline.trim());
        }
      }

      if (activeRows) {
        setOtherListings(
          activeRows.filter((r) => !/sold/i.test(String(r.status || "")))
        );
      }
    }
    loadTenant();

    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const areaParam = sp.get("address") || sp.get("area") || "";
      const cityParam = sp.get("city") || "";
      const stateParam = sp.get("state") || "";
      const zipParam = sp.get("zip") || "";

      if (areaParam) setPropertyAddress(areaParam);
      if (cityParam) setCity(cityParam);
      if (stateParam) setStateCode(stateParam);
      if (zipParam) setZipCode(zipParam);

      if (sp.get("report") === "1" && areaParam) {
        const midParam = Number(sp.get("mid") || 0);
        const condParam = sp.get("condition") || "Turnkey / Updated";
        const sqftParam = Number(sp.get("sqft") || 1950);
        const computed = computeFallbackValuation({
          address: areaParam,
          city: cityParam,
          state: stateParam,
          zipCode: zipParam,
          sqft: sqftParam,
          beds: Number(sp.get("beds") || 3),
          baths: Number(sp.get("baths") || 2),
          condition: condParam,
          ownerEstimate: midParam,
        });
        setReport(computed);
        setCreatedLeadId(sp.get("leadId") || null);
        setChatHistory([
          {
            role: "assistant",
            content: `Welcome back! Above is your preliminary valuation range ($${computed.lowEstimate.toLocaleString()} – $${computed.highEstimate.toLocaleString()}) for ${areaParam}. Would you like us to text over the 3 closest sold neighborhood comps or schedule a quick 5-minute equity call?`,
          },
        ]);
      }
    }
  }, [tenantId, supabase]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!propertyAddress.trim() || !fullName.trim()) return;

    if (!tcpaConsent) {
      setError(
        "Please check the consent box below before requesting your home value report."
      );
      return;
    }

    setSubmitting(true);
    setError("");

    const estimateInput = {
      address: propertyAddress,
      city,
      state: stateCode,
      zipCode,
      sqft: Number(sqft) || 1950,
      beds: Number(beds) || 3,
      baths: Number(baths) || 2,
      condition: propertyCondition,
      ownerEstimate: Number(estimatedValue) || 0,
    };

    let computed: ValuationBreakdown;
    try {
      const estRes = await fetch("/api/valuation/estimate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(estimateInput),
      });
      if (estRes.ok) {
        const estData = await estRes.json();
        computed = {
          ...estData,
          disclaimer: estData.disclaimer || DEFAULT_DISCLAIMER,
        };
      } else {
        computed = computeFallbackValuation(estimateInput);
      }
    } catch {
      computed = computeFallbackValuation(estimateInput);
    }

    try {
      const origin =
        typeof window !== "undefined"
          ? window.location.origin
          : "https://operreach.com";

      const reportShareUrl = `${origin}/valuation/${tenantId}?report=1&address=${encodeURIComponent(
        formattedFullAddress
      )}&city=${encodeURIComponent(city.trim())}&state=${encodeURIComponent(
        stateCode.trim().toUpperCase()
      )}&zip=${encodeURIComponent(zipCode.trim())}&mid=${
        computed.midEstimate
      }&sqft=${Number(sqft) || 1950}&beds=${Number(beds) || 3}&baths=${
        Number(baths) || 2
      }&condition=${encodeURIComponent(propertyCondition)}`;

      const res = await fetch("/api/capture", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
          fullName,
          email,
          phone,
          sourceType: "Valuation Funnel",
          leadRole: "Seller",
          propertyAddress: formattedFullAddress,
          estimatedValue: computed.midEstimate,
          valuationRangeLow: computed.lowEstimate,
          valuationRangeHigh: computed.highEstimate,
          estimatedNetProceeds: computed.estNetProceeds,
          reportUrl: reportShareUrl,
          inquiryNotes: `Seller Valuation Request: ${formattedFullAddress} | Est. Range $${computed.lowEstimate.toLocaleString()} - $${computed.highEstimate.toLocaleString()} (Mid: $${computed.midEstimate.toLocaleString()}) | ${beds}bd/${baths}ba, ${sqft} sqft | Timeline: ${timeline} | Condition: ${propertyCondition}`,
          tcpaConsent: true,
          consentUrl: reportShareUrl,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate valuation report");
      }

      setReport(computed);
      setCreatedLeadId(data.leadId || null);

      if (typeof window !== "undefined") {
        const finalUrl = data.leadId
          ? `${reportShareUrl}&leadId=${encodeURIComponent(data.leadId)}`
          : reportShareUrl;
        window.history.replaceState({}, "", finalUrl);
      }

      setChatHistory([
        {
          role: "assistant",
          content:
            data.conciergeReply ||
            `Hi ${
              fullName.split(" ")[0]
            }! Your preliminary home value range for ${formattedFullAddress} is $${computed.lowEstimate.toLocaleString()} – $${computed.highEstimate.toLocaleString()} (midpoint ~$${computed.midEstimate.toLocaleString()}). Are you thinking about selling on its own, or planning to buy your next home right after?`,
        },
      ]);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Error submitting valuation"
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendChat = async (quickText?: string) => {
    const msg = (quickText ?? chatInput).trim();
    if (!msg || sendingChat) return;

    const priorHistory = [...chatHistory];
    const nextHistory = [
      ...priorHistory,
      { role: "user" as const, content: msg },
    ];
    setChatHistory(nextHistory);
    setChatInput("");
    setSendingChat(true);

    try {
      if (!createdLeadId) {
        setChatHistory((prev) => [
          ...prev,
          {
            role: "assistant",
            content: `Got it! ${agentName} with ${brokerageName} has your note and will follow up with exact neighborhood sold comps shortly.`,
          },
        ]);
        return;
      }

      const res = await fetch("/api/concierge/respond", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: createdLeadId,
          tenantId,
          message: msg,
          history: priorHistory,
        }),
      });
      const data = await res.json();
      if (data.reply) {
        setChatHistory((prev) => [
          ...prev,
          { role: "assistant", content: data.reply },
        ]);
      }
    } finally {
      setSendingChat(false);
    }
  };

  return (
    <div
      data-theme="dark"
      className="min-h-screen bg-[#111315] text-white flex flex-col justify-between pt-10"
    >
      <div className="max-w-2xl w-full mx-auto px-5 pb-12 space-y-7">
        <div className="text-center space-y-3">
          <div className="inline-flex items-center gap-2 bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold px-3.5 py-1.5 rounded-full">
            <TrendingUp size={14} />
            <span>{brokerageName} • Instant Home Value &amp; Equity Report</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
            {report
              ? `Your Estimated Value for ${formattedFullAddress}`
              : valuationHeadline}
          </h1>
          <p className="text-sm text-gray-400 max-w-lg mx-auto">
            {report
              ? `Prepared by ${agentName} at ${brokerageName}`
              : valuationSubheadline}
          </p>
        </div>

        <div className="bg-[#1A1D1F] border border-gray-800 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-6">
          {report ? (
            <div className="space-y-6">
              <div className="bg-gradient-to-br from-emerald-600/20 via-[#111315] to-teal-600/15 border border-emerald-500/40 rounded-2xl p-5 sm:p-6 text-center space-y-3">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                  <Home size={13} />
                  <span>
                    {report.sourceLabel || "Preliminary Market Value Estimate"}
                  </span>
                </div>

                <div className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight">
                  ${report.midEstimate.toLocaleString()}
                </div>

                <div className="text-xs sm:text-sm text-emerald-300 font-semibold">
                  Estimated Market Range: $
                  {report.lowEstimate.toLocaleString()} – $
                  {report.highEstimate.toLocaleString()}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 text-left">
                  <div className="bg-[#111315]/90 border border-gray-800 rounded-xl p-3.5">
                    <div className="text-[11px] text-gray-400">
                      Est. Sale Proceeds (Before Payoff)
                    </div>
                    <div className="text-lg font-bold text-emerald-400 mt-0.5 flex items-center gap-1">
                      <DollarSign size={15} />
                      <span>{report.estNetProceeds.toLocaleString()}</span>
                    </div>
                  </div>

                  <div className="bg-[#111315]/90 border border-gray-800 rounded-xl p-3.5">
                    <div className="text-[11px] text-gray-400">
                      Modeled Price / SqFt
                    </div>
                    <div className="text-lg font-bold text-white mt-0.5">
                      ${report.estPricePerSqft}/sqft
                    </div>
                  </div>

                  <div className="bg-[#111315]/90 border border-gray-800 rounded-xl p-3.5">
                    <div className="text-[11px] text-gray-400">
                      Condition Tier
                    </div>
                    <div className="text-sm font-bold text-white mt-1 truncate">
                      {report.conditionLabel}
                    </div>
                  </div>
                </div>

                <p className="text-[11px] text-gray-300 pt-1 leading-relaxed">
                  {report.confidenceNote}
                </p>

                <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 text-left flex items-start gap-2 text-[11px] text-amber-200/90 leading-relaxed">
                  <AlertCircle
                    size={14}
                    className="text-amber-400 shrink-0 mt-0.5"
                  />
                  <span>{report.disclaimer || DEFAULT_DISCLAIMER}</span>
                </div>
              </div>

              <div className="bg-[#111315] border border-gray-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  {agentHeadshot ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={agentHeadshot}
                      alt={agentName}
                      className="w-12 h-12 rounded-full object-cover object-top border border-emerald-500/50"
                    />
                  ) : (
                    <div
                      style={{ backgroundColor: brandColor }}
                      className="w-12 h-12 rounded-full flex items-center justify-center font-bold text-sm"
                    >
                      {agentName.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="text-xs space-y-0.5">
                    <div className="font-bold text-sm text-white">
                      {agentName}
                    </div>
                    <div className="text-gray-400">
                      {agentTitle} • {brokerageName}
                    </div>
                    {(officePhone || licenseNumber) && (
                      <div className="text-[11px] text-gray-500">
                        {officePhone ? `Office: ${officePhone}` : ""}
                        {officePhone && licenseNumber ? " • " : ""}
                        {licenseNumber ? `License #: ${licenseNumber}` : ""}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {agentPhone && (
                    <a
                      href={`tel:${agentPhone}`}
                      className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Phone size={13} />
                      <span>Call {agentName.split(" ")[0]}</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setReport(null);
                      setChatHistory([]);
                    }}
                    className="px-3 py-2 rounded-lg bg-[#1A1D1F] hover:bg-gray-800 border border-gray-700 text-gray-300 text-xs inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw size={12} />
                    <span>Edit Specs</span>
                  </button>
                </div>
              </div>

              <div className="space-y-3 pt-2 border-t border-gray-800">
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-emerald-400" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-gray-300">
                    Refine Comps or Book a Custom Equity Review
                  </h2>
                </div>

                <div className="max-h-56 overflow-y-auto space-y-2.5 pr-1">
                  {chatHistory.map((m, i) => (
                    <div
                      key={i}
                      className={`rounded-xl p-3 text-xs leading-relaxed ${
                        m.role === "assistant"
                          ? "bg-[#111315] border border-gray-800 text-gray-200"
                          : "bg-emerald-600 text-white ml-6"
                      }`}
                    >
                      {m.role === "assistant" && (
                        <div className="text-[10px] font-semibold text-emerald-400 mb-1 flex items-center gap-1">
                          <Sparkles size={11} />
                          <span>{brokerageName} Concierge</span>
                        </div>
                      )}
                      {m.content}
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {[
                    "Text me the 3 closest sold comps",
                    "Yes, I'm selling & buying next",
                    "Schedule a quick 5-min pricing call",
                    "We recently updated roof / kitchen",
                  ].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => handleSendChat(chip)}
                      disabled={sendingChat}
                      className="text-[11px] bg-[#111315] hover:bg-gray-800 border border-gray-700 text-gray-200 px-3 py-1.5 rounded-full cursor-pointer transition"
                    >
                      {chip}
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSendChat();
                  }}
                  className="flex gap-2 pt-1"
                >
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Ask about recent neighborhood sales or add upgrades..."
                    className="flex-1 bg-[#111315] border border-gray-700 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none focus:border-emerald-500"
                  />
                  <button
                    type="submit"
                    disabled={sendingChat || !chatInput.trim()}
                    className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Send size={13} />
                  </button>
                </form>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="bg-red-500/10 border border-red-500/30 text-red-400 text-xs p-3 rounded-lg">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs text-gray-400 mb-1">
                  Property Street Address *
                </label>
                <input
                  type="text"
                  required
                  value={propertyAddress}
                  onChange={(e) => setPropertyAddress(e.target.value)}
                  placeholder="1064 Woodstock Ave"
                  className="w-full bg-[#111315] border border-gray-700 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
                />
              </div>

              {/* City, State & Zip Code Row */}
              <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
                <div className="sm:col-span-3">
                  <label className="block text-xs text-gray-400 mb-1">
                    City *
                  </label>
                  <input
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Jacksonville"
                    className="w-full bg-[#111315] border border-gray-700 rounded-xl px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-500"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="block text-xs text-gray-400 mb-1">
                    State *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={2}
                    value={stateCode}
                    onChange={(e) => setStateCode(e.target.value.toUpperCase())}
                    placeholder="FL"
                    className="w-full bg-[#111315] border border-gray-700 rounded-xl px-3 py-2 text-sm text-white uppercase outline-none focus:border-emerald-500"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs text-gray-400 mb-1">
                    Zip Code *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={10}
                    value={zipCode}
                    onChange={(e) => setZipCode(e.target.value)}
                    placeholder="32254"
                    className="w-full bg-[#111315] border border-gray-700 rounded-xl px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Beds
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={beds}
                    onChange={(e) => setBeds(e.target.value)}
                    className="w-full bg-[#111315] border border-gray-700 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Baths
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={1}
                    max={12}
                    value={baths}
                    onChange={(e) => setBaths(e.target.value)}
                    className="w-full bg-[#111315] border border-gray-700 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Approx. SqFt
                  </label>
                  <input
                    type="number"
                    min={400}
                    value={sqft}
                    onChange={(e) => setSqft(e.target.value)}
                    placeholder="1950"
                    className="w-full bg-[#111315] border border-gray-700 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Property Condition
                  </label>
                  <select
                    value={propertyCondition}
                    onChange={(e) => setPropertyCondition(e.target.value)}
                    className="w-full bg-[#111315] border border-gray-700 rounded-xl px-3 py-2.5 text-xs text-gray-200 outline-none focus:border-emerald-500"
                  >
                    <option value="Turnkey / Updated">Turnkey / Updated</option>
                    <option value="Good / Move-In Ready">Move-In Ready</option>
                    <option value="Needs Minor Updates">Needs Minor TLC</option>
                    <option value="Full Renovation">Fixer / Value-Add</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Owner Target Price (Optional)
                  </label>
                  <input
                    type="number"
                    value={estimatedValue}
                    onChange={(e) => setEstimatedValue(e.target.value)}
                    placeholder="Leave blank to auto-calc"
                    className="w-full bg-[#111315] border border-gray-700 rounded-xl px-3 py-2.5 text-xs text-white outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Selling Timeline
                  </label>
                  <select
                    value={timeline}
                    onChange={(e) => setTimeline(e.target.value)}
                    className="w-full bg-[#111315] border border-gray-700 rounded-xl px-3 py-2.5 text-xs text-gray-200 outline-none focus:border-emerald-500"
                  >
                    <option value="Immediately">Immediately</option>
                    <option value="Within 3 months">Within 3 months</option>
                    <option value="3-6 months">3–6 months</option>
                    <option value="Just exploring value">Just exploring</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs text-gray-400 mb-1">
                  Owner / Contact Name *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your Full Name"
                  className="w-full bg-[#111315] border border-gray-700 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Mobile Phone (For SMS Comps) *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="(904) 555-0192"
                    className="w-full bg-[#111315] border border-gray-700 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Email Address (For Full Report) *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full bg-[#111315] border border-gray-700 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <label className="flex items-start gap-2.5 text-[11px] text-gray-300 cursor-pointer select-none bg-[#111315] border border-gray-800 rounded-xl p-3">
                <input
                  type="checkbox"
                  required
                  checked={tcpaConsent}
                  onChange={(e) => {
                    setTcpaConsent(e.target.checked);
                    if (e.target.checked && error) setError("");
                  }}
                  className="mt-0.5 rounded border-gray-600 accent-emerald-600 shrink-0"
                />
                <span>
                  <strong className="text-white">Required:</strong> I agree to
                  receive my automated home value report, comparable sales
                  texts, and calls from {brokerageName}. Reply STOP anytime to
                  opt out.
                </span>
              </label>

              <button
                type="submit"
                disabled={submitting || !tcpaConsent}
                className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed text-white font-bold py-3.5 rounded-xl text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-lg"
              >
                <span>
                  {submitting
                    ? "Looking Up Market Value Estimate..."
                    : "See My Instant Home Value Estimate"}
                </span>
                <ArrowRight size={16} />
              </button>

              <div className="flex items-center justify-center gap-1.5 text-[11px] text-gray-500 pt-1">
                <ShieldCheck size={13} className="text-emerald-500" />
                <span>Free, no-obligation homeowner equity estimate</span>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Bottom Portfolio Showcase Grid */}
      <MoreAvailableListingsGrid
        listings={otherListings}
        brandColor={brandColor}
        agentName={agentName}
        brokerageName={brokerageName}
        heading="Explore Available Homes"
        subheading="Browse active listings from this portfolio while you plan your next move."
      />
    </div>
  );
}
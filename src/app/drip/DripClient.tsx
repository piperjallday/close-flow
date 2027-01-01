"use client";

import { useMemo, useState } from "react";
import {
  MapPin,
  Send,
  Eye,
  CheckCircle2,
  Plus,
  Sparkles,
  ExternalLink,
  RefreshCw,
  DollarSign,
  Home,
} from "lucide-react";
import AppShell from "../../components/AppShell";
import { analyzeTextForLeadProfile, isLandDrip, zeroMatchDiagnostic } from "@/lib/zipDripEngine";
import { licensedGuardDiagnostic } from "@/lib/licensedStateGuard";

export default function DripClient({
  userEmail,
  tenantId,
  initialLeads,
}: {
  userEmail: string;
  tenantId: string;
  initialLeads: any[];
}) {
  const [leads, setLeads] = useState<any[]>(initialLeads || []);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const [addingLeadId, setAddingLeadId] = useState("");
  const [customZipsInput, setCustomZipsInput] = useState("");
  const [editZipsById, setEditZipsById] = useState<Record<string, string>>({});
  const [editMaxPriceById, setEditMaxPriceById] = useState<Record<string, string>>({});

  // Enrolled or detected zip-drip leads
  const dripLeads = useMemo(() => {
    return leads.filter((l) => {
      const zd = l.qualification_data?.zip_drip;
      const ss = l.qualification_data?.saved_search;
      return (
        (Array.isArray(zd?.zipCodes) && zd.zipCodes.length > 0) ||
        (Array.isArray(zd?.cityStateQueries) && zd.cityStateQueries.length > 0) ||
        Boolean(zd?.enabled) ||
        Boolean(ss?.zipCode) ||
        (Array.isArray(zd?.towns) && zd.towns.length > 0)
      );
    });
  }, [leads]);

  const otherEligibleLeads = useMemo(() => {
    const enrolledIds = new Set(dripLeads.map((d) => d.id));
    return leads.filter((l) => !enrolledIds.has(l.id) && l.phone);
  }, [leads, dripLeads]);

  const getZipsString = (lead: any): string => {
    if (editZipsById[lead.id] !== undefined) return editZipsById[lead.id];
    const zd = lead.qualification_data?.zip_drip;
    const ss = lead.qualification_data?.saved_search;
    const arr = Array.isArray(zd?.zipCodes)
      ? zd.zipCodes
      : ss?.zipCode
      ? [ss.zipCode]
      : [];
    return arr.join(", ");
  };

  const getMaxPriceString = (lead: any): string => {
    if (editMaxPriceById[lead.id] !== undefined) return editMaxPriceById[lead.id];
    const zd = lead.qualification_data?.zip_drip;
    const val = zd?.maxPrice || lead.qualification_data?.saved_search?.maxPrice || lead.estimated_value || "";
    return val ? String(val) : "";
  };

  const handlePullAndSend = async (
    lead: any,
    sendSmsNow: boolean,
    wantLandOverride?: boolean
  ) => {
    setSendingId(lead.id);
    setToast("");
    try {
      const rawZips = getZipsString(lead);
      const parsedFromInput = analyzeTextForLeadProfile(rawZips);
      const finalZips =
        parsedFromInput.zipCodes.length > 0
          ? parsedFromInput.zipCodes
          : rawZips
              .split(/[,\s]+/)
              .map((s: string) => s.trim())
              .filter((s: string) => /^\d{5}$/.test(s));

      const maxP = Number(getMaxPriceString(lead).replace(/[^0-9]/g, "")) || undefined;
      const zd = lead.qualification_data?.zip_drip || {};

      const res = await fetch("/api/drip/send-matches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: lead.id,
          tenantId,
          zipCodes: finalZips,
          towns: parsedFromInput.towns.length > 0 ? parsedFromInput.towns : zd.towns || [],
          cityStateQueries:
            parsedFromInput.cityStateQueries.length > 0
              ? parsedFromInput.cityStateQueries
              : zd.cityStateQueries || [],
          wantLand:
            wantLandOverride !== undefined ? wantLandOverride : isLandDrip(zd),
          maxPrice: maxP,
          minBeds: zd.minBeds,
          minBaths: zd.minBaths,
          sortCheapest: Boolean(zd.sortCheapest),
          sendSmsNow,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast(`Error: ${data.error || "Could not pull listings"}`);
        return;
      }

      setLeads((prev) =>
        prev.map((item) =>
          item.id === lead.id
            ? {
                ...item,
                qualification_data: {
                  ...(item.qualification_data || {}),
                  zip_drip: data.zipDrip,
                },
              }
            : item
        )
      );

      if (data.blocked) {
        setToast(data.diagnostic || "Outside your licensed state — confirmation needed before sending.");
        return;
      }
      if (data.matchCount === 0 && data.diagnostic) {
        setToast(data.diagnostic);
        return;
      }
      setToast(
        sendSmsNow
          ? `Pulled ${data.matchCount} active listings & texted tracked ZIP confirmation link to ${
              lead.full_name || lead.phone
            }!`
          : `Refreshed ${data.matchCount} active listings for ${
              lead.full_name || lead.phone
            } (${data.matchPageUrl})`
      );
    } finally {
      setSendingId(null);
    }
  };

  const handleEnrollManualLead = async () => {
    if (!addingLeadId || !customZipsInput.trim()) return;
    const target = leads.find((l) => l.id === addingLeadId);
    if (!target) return;

    const prof = analyzeTextForLeadProfile(customZipsInput);
    const manualZips =
      prof.zipCodes.length > 0
        ? prof.zipCodes
        : customZipsInput
            .split(/[,\s]+/)
            .map((s: string) => s.trim())
            .filter((s: string) => /^\d{5}$/.test(s));

    if (manualZips.length === 0 && prof.cityStateQueries.length === 0) {
      setToast("Enter at least one 5-digit ZIP code, town, or City, ST (e.g. Palatka, 32073, Austin, TX).");
      return;
    }

    setEditZipsById((prev) => ({ ...prev, [target.id]: manualZips.join(", ") }));
    const patchedLead = {
      ...target,
      qualification_data: {
        ...(target.qualification_data || {}),
        zip_drip: {
          enabled: true,
          towns: prof.towns,
          zipCodes: manualZips,
          cityStateQueries: prof.cityStateQueries,
          wantLand: prof.wantLand,
          keywords: prof.keywords,
          maxPrice: prof.maxPrice || null,
          minBeds: prof.minBeds || null,
          minBaths: prof.minBaths || null,
          sortCheapest: Boolean(prof.sortCheapest),
        },
      },
    };
    setLeads((prev) => prev.map((l) => (l.id === target.id ? patchedLead : l)));
    setAddingLeadId("");
    setCustomZipsInput("");
    await handlePullAndSend(patchedLead, false);
  };

  return (
    <AppShell userEmail={userEmail} searchPlaceholder="Search zip drips...">
      <div className="space-y-6 pb-14">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-white flex items-center gap-2.5">
              <Sparkles className="text-emerald-400" size={24} />
              <span>Smart ZIP-Code Listing Drip &amp; Link Tracker</span>
            </h1>
            <p className="text-sm text-gray-300 mt-1">
              Auto-converts town names from SMS replies into 5-digit ZIP codes, pulls live listings, asks leads to confirm their ZIPs, and tracks every link open &amp; clicked home.
            </p>
          </div>
        </div>

        {/* Add Any Lead Bar */}
        <div className="bg-[#1E2226] border border-gray-700 rounded-2xl p-4 flex flex-wrap items-center gap-3">
          <span className="text-xs font-bold text-emerald-300 uppercase tracking-wide">
            + Add Lead to Property Drip:
          </span>
          <select
            value={addingLeadId}
            onChange={(e) => setAddingLeadId(e.target.value)}
            className="bg-[#111315] border border-gray-600 rounded-xl px-3 py-2 text-sm text-white outline-none min-w-[210px]"
          >
            <option value="">Select a lead...</option>
            {otherEligibleLeads.map((l) => (
              <option key={l.id} value={l.id}>
                {l.full_name || l.phone} ({l.lead_role || "Buyer"})
              </option>
            ))}
          </select>
          <input
            type="text"
            value={customZipsInput}
            onChange={(e) => setCustomZipsInput(e.target.value)}
            placeholder="Enter towns, ZIPs, or City, ST (e.g. Palatka, 32073, Austin, TX)"
            className="flex-1 min-w-[250px] bg-[#111315] border border-gray-600 rounded-xl px-3.5 py-2 text-sm text-white outline-none focus:border-emerald-500"
          />
          <button
            type="button"
            onClick={handleEnrollManualLead}
            className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold px-4 py-2 rounded-xl cursor-pointer transition"
          >
            <Plus size={16} />
            <span>Add &amp; Pull Listings</span>
          </button>
        </div>

        {toast && (
          <div className="bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-sm px-4 py-3 rounded-xl">
            {toast}
          </div>
        )}

        {/* Active Zip Drip Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {dripLeads.map((lead) => {
            const zd = lead.qualification_data?.zip_drip || {};
            const opened = Boolean(lead.qualification_data?.photos_link_opened);
            const openCount = Number(lead.qualification_data?.photos_open_count || zd.openCount || 0);
            const viewed: string[] = Array.isArray(zd.viewedAddresses) ? zd.viewedAddresses : [];
            const cachedCount = Array.isArray(zd.cachedMatches) ? zd.cachedMatches.length : 0;
            const keywords: string[] = Array.isArray(zd.keywords) ? zd.keywords : [];

            return (
              <div
                key={lead.id}
                className="bg-[#1B1F24] border border-gray-700 rounded-2xl p-5 space-y-4 shadow-lg"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-white">
                        {lead.full_name || lead.phone}
                      </h3>
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                        {lead.lead_role || "Buyer"}
                      </span>
                      {zd.confirmed ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-sky-500/20 text-sky-300 border border-sky-500/40">
                          <CheckCircle2 size={11} /> ZIPs Confirmed
                        </span>
                      ) : (
                        <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-md bg-amber-500/20 text-amber-300 border border-amber-500/40">
                          Awaiting ZIP Confirmation
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-gray-300 mt-1">
                      {lead.phone} {zd.towns?.length > 0 ? `• Mentioned: ${zd.towns.join(", ")}` : ""}
                    </p>
                  </div>

                  <a
                    href={`/p/matches/${lead.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-sky-300 hover:text-sky-200 bg-sky-500/15 border border-sky-500/30 px-3 py-1.5 rounded-lg"
                  >
                    <span>Preview Link</span>
                    <ExternalLink size={12} />
                  </a>
                </div>

                {/* Criteria Tags */}
                {(zd.minBeds || keywords.length > 0 || zd.sortCheapest) && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {zd.minBeds && (
                      <span className="px-2 py-0.5 rounded bg-gray-800 text-gray-200 border border-gray-700">
                        {zd.minBeds}+ Beds
                      </span>
                    )}
                    {zd.sortCheapest && (
                      <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-200 border border-amber-500/30">
                        Sorted Lowest Price First
                      </span>
                    )}
                    {keywords.map((kw) => (
                      <span
                        key={kw}
                        className="px-2 py-0.5 rounded bg-purple-500/15 text-purple-200 border border-purple-500/30"
                      >
                        {kw}
                      </span>
                    ))}
                  </div>
                )}

                {/* Editable Zips & Max Price */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-gray-300 mb-1">
                      <MapPin size={11} className="inline mr-1 text-emerald-400" />
                      Target 5-Digit ZIP Codes (or Town Names)
                    </label>
                    <input
                      type="text"
                      value={getZipsString(lead)}
                      onChange={(e) =>
                        setEditZipsById((prev) => ({ ...prev, [lead.id]: e.target.value }))
                      }
                      className="w-full bg-[#111315] border border-gray-600 rounded-lg px-3 py-2 text-xs text-white font-medium outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-300 mb-1">
                      <DollarSign size={11} className="inline text-emerald-400" />
                      Max Price Cap
                    </label>
                    <input
                      type="text"
                      placeholder="No cap"
                      value={getMaxPriceString(lead)}
                      onChange={(e) =>
                        setEditMaxPriceById((prev) => ({
                          ...prev,
                          [lead.id]: e.target.value,
                        }))
                      }
                      className="w-full bg-[#111315] border border-gray-600 rounded-lg px-3 py-2 text-xs text-white font-medium outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                {/* Link Open & Clicked Properties Telemetry */}
                <div className="bg-[#121519] border border-gray-800 rounded-xl p-3 text-xs space-y-1.5">
                  <div className="flex items-center justify-between text-gray-200">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <Eye size={13} className={opened ? "text-emerald-400" : "text-gray-500"} />
                      {opened
                        ? `Link Opened ${openCount}x`
                        : "Link Not Opened Yet"}
                    </span>
                    <span className="text-gray-300 inline-flex items-center gap-1">
                      <Home size={12} className="text-sky-400" />
                      {cachedCount} matched listings loaded
                    </span>
                  </div>
                  {viewed.length > 0 && (
                    <div className="text-emerald-300 text-[11px] pt-1 border-t border-gray-800">
                      Clicked Interest On: <strong>{viewed.join(" • ")}</strong>
                    </div>
                  )}
                </div>

                {/* Licensed-state guardrail badge */}
                {licensedGuardDiagnostic(zd) && (
                  <div className="bg-red-500/10 border border-red-500/40 rounded-xl px-3 py-2 text-xs font-semibold text-red-200">
                    {licensedGuardDiagnostic(zd)}
                  </div>
                )}

                {/* Zero-match diagnostic + Land/Homes toggle */}
                {cachedCount === 0 && zd.lastPulledAt && (
                  <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2 text-xs text-amber-200">
                    {zeroMatchDiagnostic(zd)}
                  </div>
                )}
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-gray-300 font-semibold">Search type:</span>
                  <div className="inline-flex rounded-lg border border-gray-600 overflow-hidden">
                    <button
                      type="button"
                      disabled={sendingId === lead.id}
                      onClick={() => handlePullAndSend(lead, false, false)}
                      className={`px-3 py-1.5 font-semibold cursor-pointer ${
                        !isLandDrip(zd)
                          ? "bg-emerald-600 text-white"
                          : "bg-[#111315] text-gray-300 hover:bg-gray-800"
                      }`}
                    >
                      Homes
                    </button>
                    <button
                      type="button"
                      disabled={sendingId === lead.id}
                      onClick={() => handlePullAndSend(lead, false, true)}
                      className={`px-3 py-1.5 font-semibold cursor-pointer ${
                        isLandDrip(zd)
                          ? "bg-emerald-600 text-white"
                          : "bg-[#111315] text-gray-300 hover:bg-gray-800"
                      }`}
                    >
                      Land / Lots
                    </button>
                  </div>
                  {Array.isArray(zd.cityStateQueries) && zd.cityStateQueries.length > 0 && (
                    <span className="text-gray-400">{zd.cityStateQueries.join(", ")}</span>
                  )}
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={sendingId === lead.id}
                    onClick={() => handlePullAndSend(lead, false)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#111315] hover:bg-gray-800 border border-gray-600 text-gray-200 text-xs font-semibold cursor-pointer"
                  >
                    <RefreshCw size={13} className={sendingId === lead.id ? "animate-spin" : ""} />
                    <span>Pull / Refresh ZIP Listings</span>
                  </button>

                  <button
                    type="button"
                    disabled={sendingId === lead.id}
                    onClick={() => handlePullAndSend(lead, true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer transition disabled:opacity-50"
                  >
                    <Send size={13} />
                    <span>
                      {sendingId === lead.id
                        ? "Pulling & Texting..."
                        : zd.confirmed
                        ? "Text Fresh ZIP Listings Link"
                        : "Pull Listings & Text ZIP Confirmation"}
                    </span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}
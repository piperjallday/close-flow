"use client";

import { useState, useEffect } from "react";
import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  DollarSign,
  TrendingUp,
  Percent,
  Pencil,
} from "lucide-react";

function isArchivedOrDnc(lead: any): boolean {
  const st = String(lead?.status || "").toLowerCase();
  return Boolean(
    lead?.opted_out ||
      lead?.sms_opted_out ||
      lead?.qualification_data?.dnc ||
      st === "archived / dnc" ||
      st.includes("dnc")
  );
}

export default function LeadSourceRoiCard({
  leads,
  defaultCommissionPct,
  onChangeCommissionPct,
}: {
  leads: any[];
  defaultCommissionPct?: number;
  onChangeCommissionPct?: (nextPct: number) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [internalPct, setInternalPct] = useState<number>(
    defaultCommissionPct ?? 3.0
  );
  const [editingPct, setEditingPct] = useState(false);
  const [pctDraft, setPctDraft] = useState(
    String(defaultCommissionPct ?? 3.0)
  );

  useEffect(() => {
    if (typeof defaultCommissionPct === "number") {
      setInternalPct(defaultCommissionPct);
      setPctDraft(String(defaultCommissionPct));
      return;
    }
    try {
      const saved = localStorage.getItem("operreach_default_commission_pct");
      if (saved) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed) && parsed > 0 && parsed <= 15) {
          setInternalPct(parsed);
          setPctDraft(String(parsed));
        }
      }
    } catch {}
  }, [defaultCommissionPct]);

  if (!leads || leads.length === 0) return null;

  const activePct =
    typeof defaultCommissionPct === "number"
      ? defaultCommissionPct
      : internalPct;

  const handleSavePct = () => {
    const parsed = Number(pctDraft);
    if (Number.isFinite(parsed) && parsed > 0 && parsed <= 15) {
      const clean = Math.round(parsed * 100) / 100;
      setInternalPct(clean);
      setPctDraft(String(clean));
      try {
        localStorage.setItem("operreach_default_commission_pct", String(clean));
      } catch {}
      onChangeCommissionPct?.(clean);
    } else {
      setPctDraft(String(activePct));
    }
    setEditingPct(false);
  };

  const grouped = new Map<
    string,
    {
      source: string;
      total: number;
      hot: number;
      tours: number;
      closed: number;
      pipelineVolume: number;
      closedVolume: number;
      pipelineGci: number;
      closedGci: number;
    }
  >();

  let activePipelineVolume = 0;
  let activeLeadCount = 0;

  for (const lead of leads) {
    if (isArchivedOrDnc(lead)) continue;

    const rawSource = (
      lead.lead_source ||
      lead.source ||
      lead.tag ||
      "Direct / Manual"
    ).trim();
    const entry = grouped.get(rawSource) || {
      source: rawSource,
      total: 0,
      hot: 0,
      tours: 0,
      closed: 0,
      pipelineVolume: 0,
      closedVolume: 0,
      pipelineGci: 0,
      closedGci: 0,
    };

    const score = Number(
      lead.qualification_score ?? lead.intent_score ?? lead.score ?? 0
    );
    const val = Number(lead.estimated_value || 0);
    const customPct = Number(lead.qualification_data?.commission_pct);
    const leadRate =
      (Number.isFinite(customPct) && customPct > 0 ? customPct : activePct) /
      100;

    entry.total += 1;
    if (score >= 80 || lead.tier === "HOT") entry.hot += 1;
    if (
      lead.status === "Property Tours" ||
      lead.status === "Active Offers" ||
      lead.status === "Fav Offers" ||
      lead.status === "Closed Deals"
    ) {
      entry.tours += 1;
    }
    if (lead.status === "Closed Deals") {
      entry.closed += 1;
      entry.closedVolume += val;
      entry.closedGci += val * leadRate;
    } else {
      activeLeadCount += 1;
      activePipelineVolume += val;
      entry.pipelineVolume += val;
      entry.pipelineGci += val * leadRate;
    }

    grouped.set(rawSource, entry);
  }

  const rows = Array.from(grouped.values()).sort(
    (a, b) =>
      b.closedVolume + b.pipelineVolume - (a.closedVolume + a.pipelineVolume)
  );

  const totalPipelineGci = Math.round(
    rows.reduce((sum, r) => sum + r.pipelineGci, 0)
  );
  const totalClosedGci = Math.round(
    rows.reduce((sum, r) => sum + r.closedGci, 0)
  );

  return (
    <div className="bg-[#24282B] border border-gray-800 rounded-xl p-5 mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="p-2 rounded-lg bg-sky-500/15 text-sky-400">
            <BarChart3 size={16} />
          </span>
          <div>
            <h2 className="text-sm font-bold text-white">
              Lead Source ROI &amp; Projected Commission (GCI)
            </h2>
            <p className="text-xs text-gray-400">
              Active Pipeline:{" "}
              <strong className="text-white">
                ${activePipelineVolume.toLocaleString()}
              </strong>{" "}
              ({activeLeadCount} active) • Honors per-deal commission % overrides
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Editable Default Commission % */}
          <div className="px-2.5 py-1.5 rounded-lg bg-[#14171A] border border-gray-800 text-xs flex items-center gap-1.5">
            <Percent size={12} className="text-emerald-400" />
            <span className="text-gray-400">Rate:</span>
            {editingPct ? (
              <div className="inline-flex items-center gap-1">
                <input
                  type="number"
                  step="0.1"
                  min="0.5"
                  max="15"
                  value={pctDraft}
                  onChange={(e) => setPctDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSavePct();
                  }}
                  className="w-14 bg-[#111315] border border-emerald-500 rounded px-1.5 py-0.5 text-xs text-white outline-none"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={handleSavePct}
                  className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                >
                  Save
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setPctDraft(String(activePct));
                  setEditingPct(true);
                }}
                title="Click to edit default commission % (or override per deal in Edit Lead)"
                className="inline-flex items-center gap-1 font-bold text-emerald-300 hover:text-emerald-200 cursor-pointer"
              >
                <span>{activePct}%</span>
                <Pencil size={10} className="opacity-75" />
              </button>
            )}
          </div>

          <div className="px-3 py-1.5 rounded-lg bg-[#14171A] border border-gray-800 text-xs flex items-center gap-1.5">
            <TrendingUp size={13} className="text-amber-400" />
            <span className="text-gray-400">
              Active Pipeline GCI ({activePct}%):
            </span>
            <span className="font-bold text-white">
              ${totalPipelineGci.toLocaleString()}
            </span>
          </div>

          <div className="px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs flex items-center gap-1.5">
            <DollarSign size={13} className="text-emerald-400" />
            <span className="text-emerald-200/80">Closed GCI:</span>
            <span className="font-bold text-emerald-300">
              ${totalClosedGci.toLocaleString()}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="px-3 py-1.5 rounded-lg bg-[#14171A] hover:bg-gray-800 border border-gray-700 text-xs text-gray-200 font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            <span>{expanded ? "Hide Breakdown" : "Source Breakdown"}</span>
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="mt-4 overflow-x-auto border-t border-gray-800 pt-4">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-gray-400 uppercase text-[10px] border-b border-gray-800">
                <th className="pb-2.5 pr-4">Lead Source</th>
                <th className="pb-2.5 px-3">Leads</th>
                <th className="pb-2.5 px-3">HOT Rate</th>
                <th className="pb-2.5 px-3">Tours+</th>
                <th className="pb-2.5 px-3">Closed</th>
                <th className="pb-2.5 pl-3 text-right">
                  Est. GCI ({activePct}%)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800/70">
              {rows.map((r) => {
                const hotPct = Math.round((r.hot / r.total) * 100);
                const estGci = Math.round(r.closedGci + r.pipelineGci);
                return (
                  <tr key={r.source} className="text-gray-200">
                    <td className="py-2.5 pr-4 font-semibold text-white">
                      {r.source}
                    </td>
                    <td className="py-2.5 px-3">{r.total}</td>
                    <td className="py-2.5 px-3">
                      <span className="text-rose-300 font-medium">
                        {r.hot} ({hotPct}%)
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-indigo-300">{r.tours}</td>
                    <td className="py-2.5 px-3 text-emerald-400 font-semibold">
                      {r.closed}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-bold text-emerald-300">
                      ${estGci.toLocaleString()}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
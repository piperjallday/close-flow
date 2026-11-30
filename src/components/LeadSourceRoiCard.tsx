"use client";

import { useState } from "react";
import { BarChart3, ChevronDown, ChevronUp, DollarSign, TrendingUp } from "lucide-react";

export default function LeadSourceRoiCard({ leads }: { leads: any[] }) {
  const [expanded, setExpanded] = useState(false);

  if (!leads || leads.length === 0) return null;

  const COMMISSION_RATE = 0.025; // 2.5% avg side commission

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
    }
  >();

  for (const lead of leads) {
    const rawSource = (lead.lead_source || lead.tag || "Direct / Manual").trim();
    const entry = grouped.get(rawSource) || {
      source: rawSource,
      total: 0,
      hot: 0,
      tours: 0,
      closed: 0,
      pipelineVolume: 0,
      closedVolume: 0,
    };

    const score = Number(lead.qualification_score ?? lead.intent_score ?? lead.score ?? 0);
    const val = Number(lead.estimated_value || 0);

    entry.total += 1;
    if (score >= 80 || lead.tier === "HOT") entry.hot += 1;
    if (
      lead.status === "Property Tours" ||
      lead.status === "Fav Offers" ||
      lead.status === "Closed Deals"
    ) {
      entry.tours += 1;
    }
    if (lead.status === "Closed Deals") {
      entry.closed += 1;
      entry.closedVolume += val;
    } else {
      entry.pipelineVolume += val;
    }

    grouped.set(rawSource, entry);
  }

  const rows = Array.from(grouped.values()).sort(
    (a, b) => b.closedVolume + b.pipelineVolume - (a.closedVolume + a.pipelineVolume)
  );

  const totalPipelineGci = Math.round(
    rows.reduce((sum, r) => sum + r.pipelineVolume * COMMISSION_RATE, 0)
  );
  const totalClosedGci = Math.round(
    rows.reduce((sum, r) => sum + r.closedVolume * COMMISSION_RATE, 0)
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
              See which QR flyers, website embeds, and ad webhooks turn into tours &amp; closings
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="px-3 py-1.5 rounded-lg bg-[#14171A] border border-gray-800 text-xs flex items-center gap-1.5">
            <TrendingUp size={13} className="text-amber-400" />
            <span className="text-gray-400">Active Pipeline GCI (2.5%):</span>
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
                <th className="pb-2.5 pl-3 text-right">Est. GCI (2.5%)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800/70">
              {rows.map((r) => {
                const hotPct = Math.round((r.hot / r.total) * 100);
                const estGci = Math.round(
                  (r.closedVolume + r.pipelineVolume) * COMMISSION_RATE
                );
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
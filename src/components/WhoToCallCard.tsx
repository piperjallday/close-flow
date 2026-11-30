"use client";

import { Flame, Phone, MessageSquare, Mic, Sparkles, Clock } from "lucide-react";

interface WhoToCallProps {
  leads: any[];
  onOpenSms: (lead: any) => void;
  onOpenVoiceNote: (lead: any) => void;
}

function getPriorityScore(lead: any): number {
  if (lead.status === "Closed Deals") return -1;
  const intent = Number(lead.qualification_score ?? lead.intent_score ?? lead.score ?? 50);
  const lastTouch = lead.last_contacted_at || lead.created_at;
  const hoursSinceTouch = lastTouch
    ? (Date.now() - new Date(lastTouch).getTime()) / (1000 * 60 * 60)
    : 48;

  // Boost HOT leads and leads waiting > 18 hours for follow-up
  const stalenessBoost = Math.min(25, Math.floor(hoursSinceTouch / 6) * 4);
  const unsignedBoost =
    lead.status === "Property Tours" && !lead.agreement_signed ? 12 : 0;

  return intent + stalenessBoost + unsignedBoost;
}

function getSuggestedAction(lead: any): string {
  const score = Number(lead.qualification_score ?? lead.intent_score ?? lead.score ?? 50);
  if (lead.status === "Property Tours" && !lead.agreement_signed) {
    return "Confirm tour time & get Touring Agreement signed";
  }
  if (score >= 80) {
    return "HOT intent — call now to lock in a consultation or showing";
  }
  if (lead.status === "New Leads") {
    return "Speed-to-lead check-in on timeline & financing";
  }
  return "Quick follow-up text or call to keep momentum warm";
}

export default function WhoToCallCard({
  leads,
  onOpenSms,
  onOpenVoiceNote,
}: WhoToCallProps) {
  const topLeads = [...leads]
    .filter((l) => l.status !== "Closed Deals")
    .sort((a, b) => getPriorityScore(b) - getPriorityScore(a))
    .slice(0, 4);

  if (topLeads.length === 0) return null;

  return (
    <div className="bg-gradient-to-r from-[#1E2226] to-[#24282B] border border-emerald-500/30 rounded-xl p-5 mb-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-400">
            <Sparkles size={16} />
          </span>
          <div>
            <h2 className="text-sm font-bold text-white">
              Who to Call Today — Priority Action Digest
            </h2>
            <p className="text-xs text-gray-400">
              Ranked automatically by AI intent score, tour readiness, and time since last touch
            </p>
          </div>
        </div>
        <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
          Top {topLeads.length} Money-Making Follow-Ups
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
        {topLeads.map((lead) => {
          const score = Number(
            lead.qualification_score ?? lead.intent_score ?? lead.score ?? 50
          );
          const name = lead.full_name || lead.name || "Unnamed Lead";
          const lastTouch = lead.last_contacted_at || lead.created_at;
          const hoursAgo = lastTouch
            ? Math.max(
                0,
                Math.round(
                  (Date.now() - new Date(lastTouch).getTime()) / (1000 * 60 * 60)
                )
              )
            : null;

          return (
            <div
              key={lead.id}
              className="bg-[#14171A] border border-gray-800 hover:border-gray-700 rounded-xl p-3.5 flex flex-col justify-between gap-3 transition"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-white text-sm truncate">
                    {name}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                      score >= 80
                        ? "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                        : "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                    }`}
                  >
                    {score >= 80 && <Flame size={10} />}
                    {score}/100
                  </span>
                </div>

                <p className="text-[11px] text-emerald-300/90 leading-snug">
                  {getSuggestedAction(lead)}
                </p>

                {hoursAgo !== null && (
                  <div className="flex items-center gap-1 text-[10px] text-gray-500">
                    <Clock size={10} />
                    <span>
                      {hoursAgo === 0
                        ? "Touched < 1h ago"
                        : `Last touch ${hoursAgo}h ago`}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5 pt-1 border-t border-gray-800/80">
                {lead.phone ? (
                  <a
                    href={`tel:${lead.phone}`}
                    className="flex-1 py-1.5 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition"
                  >
                    <Phone size={11} />
                    <span>Call</span>
                  </a>
                ) : (
                  <span className="flex-1 py-1.5 px-2 rounded-lg bg-gray-800 text-gray-500 text-[11px] text-center">
                    No Phone
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => onOpenSms(lead)}
                  className="py-1.5 px-2.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 text-[11px] font-medium inline-flex items-center gap-1 transition cursor-pointer"
                  title="Open SMS & AI Draft"
                >
                  <MessageSquare size={11} />
                  <span>SMS</span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenVoiceNote(lead)}
                  className="py-1.5 px-2 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 text-purple-300 text-[11px] font-medium inline-flex items-center gap-1 transition cursor-pointer"
                  title="Dictate Call Note"
                >
                  <Mic size={11} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
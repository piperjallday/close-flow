"use client";

import {
  Flame,
  Phone,
  PhoneCall,
  MessageSquare,
  Mic,
  Sparkles,
  Clock,
  Loader2,
} from "lucide-react";

interface WhoToCallProps {
  leads: any[];
  onCallLead?: (lead: any) => void;
  dialingLeadId?: string | null;
  onOpenSms: (lead: any) => void;
  onOpenVoiceNote: (lead: any) => void;
}

function getPriorityScore(lead: any): number {
  if (lead.status === "Closed Deals") return -1;
  const intent = Number(
    lead.qualification_score ?? lead.intent_score ?? lead.score ?? 50
  );
  const lastTouch = lead.last_contacted_at || lead.created_at;
  const hoursSinceTouch = lastTouch
    ? (Date.now() - new Date(lastTouch).getTime()) / (1000 * 60 * 60)
    : 48;

  const stalenessBoost = Math.min(25, Math.floor(hoursSinceTouch / 6) * 4);
  const unsignedBoost =
    lead.status === "Property Tours" && !lead.agreement_signed ? 12 : 0;

  return intent + stalenessBoost + unsignedBoost;
}

function getSuggestedAction(lead: any): string {
  const score = Number(
    lead.qualification_score ?? lead.intent_score ?? lead.score ?? 50
  );
  if (lead.status === "Property Tours" && !lead.agreement_signed) {
    return "Confirm tour time & get Showing Agreement signed";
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
  onCallLead,
  dialingLeadId,
  onOpenSms,
  onOpenVoiceNote,
}: WhoToCallProps) {
  const topLeads = [...leads]
    .filter((l) => l.status !== "Closed Deals")
    .sort((a, b) => getPriorityScore(b) - getPriorityScore(a))
    .slice(0, 4);

  if (topLeads.length === 0) return null;

  return (
    <div className="bg-[#24282B] border border-gray-800 rounded-xl p-5 mb-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="p-1.5 rounded-lg bg-green-500/15 text-green-400">
            <Sparkles size={16} />
          </span>
          <div>
            <h2 className="text-sm font-bold text-white">
              Who to Call Today — Priority Action Digest
            </h2>
            <p className="text-xs text-gray-400">
              Ranked automatically by AI intent score, showing readiness, and time since last touch
            </p>
          </div>
        </div>
        <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-green-500/15 text-green-400 border border-green-500/30">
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
          const isDialing = dialingLeadId === lead.id;
          const isLiveOrRinging =
            lead.last_call_status === "Ringing..." ||
            lead.last_call_status === "Live on Call";

          return (
            <div
              key={lead.id}
              className="bg-[#111315] border border-gray-800 rounded-xl p-3.5 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-white text-sm truncate">
                    {name}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                      score >= 80
                        ? "bg-rose-500/20 text-rose-400 border border-rose-500/40"
                        : "bg-amber-500/20 text-amber-400 border border-amber-500/40"
                    }`}
                  >
                    {score >= 80 && <Flame size={10} />}
                    {score}/100
                  </span>
                </div>

                <p className="text-[11px] text-gray-400 leading-snug">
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

              <div className="flex items-center gap-1.5 pt-2 border-t border-gray-800">
                {lead.phone ? (
                  <>
                    <button
                      type="button"
                      disabled={isDialing || isLiveOrRinging}
                      onClick={() =>
                        onCallLead
                          ? onCallLead(lead)
                          : (window.location.href = `tel:${lead.phone}`)
                      }
                      title={`Dispatch AI Voice ISA to call ${lead.phone}`}
                      className="flex-1 py-1.5 px-2 rounded-lg bg-green-600 hover:bg-green-500 disabled:opacity-70 text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition cursor-pointer"
                    >
                      {isDialing ? (
                        <>
                          <Loader2 size={11} className="animate-spin" />
                          <span>Dialing...</span>
                        </>
                      ) : isLiveOrRinging ? (
                        <>
                          <PhoneCall size={11} className="animate-pulse" />
                          <span>{lead.last_call_status}</span>
                        </>
                      ) : (
                        <>
                          <Phone size={11} />
                          <span>Call</span>
                        </>
                      )}
                    </button>

                    <a
                      href={`tel:${lead.phone}`}
                      title={`Call ${lead.phone} directly from your device`}
                      className="py-1.5 px-2 rounded-lg bg-[#24282B] hover:bg-gray-700 text-gray-300 hover:text-white text-[11px] inline-flex items-center justify-center transition"
                    >
                      <PhoneCall size={11} />
                    </a>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => onCallLead?.(lead)}
                    className="flex-1 py-1.5 px-2 rounded-lg bg-[#24282B] hover:bg-gray-800 text-amber-400 text-[11px] font-medium text-center cursor-pointer"
                  >
                    + Add Phone
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onOpenSms(lead)}
                  className="py-1.5 px-2.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-400 text-[11px] font-medium inline-flex items-center gap-1 transition cursor-pointer"
                  title="Open SMS & AI Draft"
                >
                  <MessageSquare size={11} />
                  <span>SMS</span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenVoiceNote(lead)}
                  className="py-1.5 px-2 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 text-purple-400 text-[11px] font-medium inline-flex items-center gap-1 transition cursor-pointer"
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
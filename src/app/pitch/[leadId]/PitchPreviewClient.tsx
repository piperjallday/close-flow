"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Sparkles,
  Camera,
  Megaphone,
  PhoneCall,
  Calendar,
  Send,
  Home,
} from "lucide-react";

interface PitchProps {
  leadId: string;
  sellerFirstName: string;
  propertyAddress: string;
  streetShort: string;
  priceRange: string;
  frontPhotoUrl: string;
  highlights: string[];
  decisionDayLabel: string;
  agentName: string;
  brokerage: string;
  agentPhone: string;
  agentPhotoUrl: string;
}

export default function PitchPreviewClient(props: PitchProps) {
  const [note, setNote] = useState("");
  const [sentAction, setSentAction] = useState<"ready" | "tweak" | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch("/api/win-listing/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ leadId: props.leadId, eventType: "page_open" }),
    }).catch(() => null);
  }, [props.leadId]);

  const sendFeedback = async (eventType: "ready_to_list" | "net_sheet_request") => {
    setSubmitting(true);
    try {
      await fetch("/api/win-listing/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadId: props.leadId, eventType, note }),
      });
      setSentAction(eventType === "ready_to_list" ? "ready" : "tweak");
      setNote("");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0D1014] text-white">
      {/* Top Branded Header */}
      <header className="border-b border-gray-800/80 bg-[#14181F]/90 backdrop-blur sticky top-0 z-20">
        <div className="max-w-4xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {props.agentPhotoUrl ? (
              <img
                src={props.agentPhotoUrl}
                alt={props.agentName}
                className="w-10 h-10 rounded-full object-cover border border-amber-400/40"
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300 font-bold">
                {props.agentName.slice(0, 1)}
              </div>
            )}
            <div>
              <div className="text-sm font-semibold text-white">{props.agentName}</div>
              <div className="text-xs text-gray-400">
                {props.brokerage || "Private Marketing Launch Preview"}
              </div>
            </div>
          </div>
          {props.agentPhone && (
            <a
              href={`tel:${props.agentPhone}`}
              className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold inline-flex items-center gap-1.5 transition"
            >
              <PhoneCall size={13} />
              <span>{props.agentPhone}</span>
            </a>
          )}
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-8 space-y-8">
        {/* Hero Card */}
        <section className="rounded-2xl overflow-hidden border border-gray-800 bg-[#161B22] shadow-2xl">
          <div className="relative aspect-[16/9] w-full bg-black">
            <img
              src={props.frontPhotoUrl}
              alt={props.propertyAddress}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
            <div className="absolute top-4 left-4 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500 text-black text-xs font-bold uppercase tracking-wide shadow">
              <Sparkles size={13} />
              <span>Private Launch Preview for {props.sellerFirstName}</span>
            </div>
            <div className="absolute bottom-5 left-5 right-5 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-wider text-amber-300 font-semibold">
                  Custom Marketing Gameplan
                </p>
                <h1 className="text-2xl sm:text-3xl font-bold text-white mt-0.5">
                  {props.propertyAddress}
                </h1>
              </div>
              {props.priceRange && (
                <div className="bg-black/70 backdrop-blur border border-amber-400/40 rounded-xl px-4 py-2 text-right">
                  <div className="text-[10px] uppercase tracking-wider text-gray-300">
                    Target Positioning
                  </div>
                  <div className="text-lg font-bold text-amber-300">{props.priceRange}</div>
                </div>
              )}
            </div>
          </div>

          {props.highlights.length > 0 && (
            <div className="p-6 border-t border-gray-800">
              <h2 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-3">
                Standout Features We&apos;ll Spotlight to Buyers
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {props.highlights.map((h, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-2 bg-[#1D232C] border border-gray-800 rounded-lg px-3.5 py-2.5 text-sm text-gray-200"
                  >
                    <CheckCircle2 size={16} className="text-emerald-400 shrink-0 mt-0.5" />
                    <span>{h}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* 7-Day Launch Blueprint */}
        <section className="space-y-4">
          <div>
            <h2 className="text-xl font-bold text-white">How We Launch {props.streetShort}</h2>
            <p className="text-sm text-gray-400 mt-1">
              Most agents put a sign in the yard and wait. Here is our proactive rollout built to maximize first-14-day demand and protect your net price.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-[#161B22] border border-gray-800 rounded-xl p-5 space-y-2">
              <div className="w-9 h-9 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-300">
                <Camera size={18} />
              </div>
              <h3 className="font-semibold text-white">1. Dedicated Property Showcase</h3>
              <p className="text-xs text-gray-400 leading-relaxed">
                High-resolution photography, video walkthroughs, and a dedicated single-property website built solely for {props.streetShort} — zero competing listings on the page.
              </p>
            </div>
            <div className="bg-[#161B22] border border-gray-800 rounded-xl p-5 space-y-2">
              <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-300">
                <Megaphone size={18} />
              </div>
              <h3 className="font-semibold text-white">2. Multi-Channel Buyer Distribution</h3>
              <p className="text-xs text-gray-400 leading-relaxed">
                Targeted Facebook, Instagram, YouTube, and local buyer-database alerts putting your home directly in front of active buyers searching your price range.
              </p>
            </div>
            <div className="bg-[#161B22] border border-gray-800 rounded-xl p-5 space-y-2">
              <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-300">
                <Home size={18} />
              </div>
              <h3 className="font-semibold text-white">3. 24/7 Instant Buyer Response</h3>
              <p className="text-xs text-gray-400 leading-relaxed">
                Every online inquiry, text, and call is answered immediately so serious buyers get disclosures and book private tours before moving on to another home.
              </p>
            </div>
          </div>
        </section>

        {/* Interactive Next-Step Box */}
        <section className="bg-[#161B22] border border-amber-500/30 rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-white">
                Questions Ahead of {props.decisionDayLabel}?
              </h2>
              <p className="text-xs text-gray-400 mt-0.5">
                Want to see net proceeds at a different price point, or ready to lock in launch dates? Tap below and {props.agentName} will get notified right away.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 px-3 py-1 rounded-full">
              <Calendar size={12} />
              <span>Follow-Up: {props.decisionDayLabel}</span>
            </span>
          </div>

          {sentAction ? (
            <div className="bg-emerald-500/15 border border-emerald-500/30 rounded-xl p-4 text-sm text-emerald-200 flex items-center gap-2.5">
              <CheckCircle2 size={18} className="text-emerald-400 shrink-0" />
              <span>
                {sentAction === "ready"
                  ? `Awesome — ${props.agentName} has been notified that you're ready to move forward and will reach out shortly!`
                  : `Got it! Your note has been sent straight to ${props.agentName}.`}
              </span>
            </div>
          ) : (
            <div className="space-y-3">
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional: e.g., 'Can you show me net proceeds at $925k vs $900k?' or 'Call me at 10 AM'"
                className="w-full bg-[#0D1014] border border-gray-700 focus:border-amber-400 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-gray-500 outline-none"
              />
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => sendFeedback("ready_to_list")}
                  className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-black text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition"
                >
                  <CheckCircle2 size={16} />
                  <span>Ready to Move Forward</span>
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => sendFeedback("net_sheet_request")}
                  className="px-4 py-2.5 rounded-xl bg-[#21262D] hover:bg-gray-800 border border-gray-700 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer transition"
                >
                  <Send size={14} />
                  <span>Send Question / Net-Sheet Tweak</span>
                </button>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
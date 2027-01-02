"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Camera,
  Megaphone,
  PhoneCall,
  Calendar,
  Send,
  Home,
  Sparkles,
  Globe,
  ThumbsUp,
  MessageCircle,
  Share2,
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
  agentPhoneRaw: string;
  agentPhoneDisplay: string;
  agentHeadshotUrl: string;
  brokerageLogoUrl: string;
  brandColor: string;
}

export default function PitchPreviewClient(props: PitchProps) {
  const [note, setNote] = useState("");
  const [sentAction, setSentAction] = useState<"ready" | "tweak" | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const accent = props.brandColor || "#1E3A8A";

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
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 antialiased">
      {/* Top Branded Bar */}
      <div className="h-1.5 w-full" style={{ backgroundColor: accent }} />
      <header className="bg-white/95 backdrop-blur border-b border-slate-200/80 sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {props.agentHeadshotUrl ? (
              <img
                src={props.agentHeadshotUrl}
                alt={props.agentName}
                className="w-11 h-11 rounded-full object-cover ring-2 ring-offset-2 shrink-0"
                style={{ ["--tw-ring-color" as any]: accent }}
              />
            ) : (
              <div
                className="w-11 h-11 rounded-full flex items-center justify-center text-white font-bold text-base shrink-0 shadow-sm"
                style={{ backgroundColor: accent }}
              >
                {props.agentName.slice(0, 1)}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-bold text-slate-900 truncate">
                {props.agentName}
              </div>
              <div className="text-xs text-slate-500 truncate">
                {props.brokerage || "Private Listing Marketing Preview"}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {props.brokerageLogoUrl && (
              <img
                src={props.brokerageLogoUrl}
                alt={props.brokerage}
                className="hidden sm:block h-8 max-w-[120px] object-contain"
              />
            )}
            {props.agentPhoneDisplay && (
              <a
                href={`tel:${props.agentPhoneRaw}`}
                style={{ backgroundColor: accent }}
                className="px-3.5 py-2 rounded-full text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm hover:opacity-90 transition"
              >
                <PhoneCall size={13} />
                <span>{props.agentPhoneDisplay}</span>
              </a>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-10">
        {/* Editorial Hero Presentation */}
        <section className="bg-white rounded-3xl overflow-hidden border border-slate-200/90 shadow-xl shadow-slate-200/50">
          {/* Uncluttered Full-Bleed Exterior Photo */}
          <div className="relative aspect-[16/10] sm:aspect-[21/10] w-full bg-slate-900">
            <img
              src={props.frontPhotoUrl}
              alt={props.propertyAddress}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/50 to-transparent" />
            <div
              className="absolute top-4 left-4 sm:top-6 sm:left-6 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-white text-[11px] font-semibold tracking-wide uppercase shadow-md"
              style={{ backgroundColor: accent }}
            >
              <Sparkles size={12} />
              <span>Prepared Exclusively for {props.sellerFirstName}</span>
            </div>
          </div>

          {/* Clean Architectural Title & Positioning Strip */}
          <div className="p-6 sm:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-100">
            <div>
              <p
                className="text-xs font-bold uppercase tracking-widest"
                style={{ color: accent }}
              >
                Custom Launch &amp; Marketing Blueprint
              </p>
              <h1 className="text-2xl sm:text-4xl font-bold text-slate-900 tracking-tight mt-1">
                {props.propertyAddress}
              </h1>
            </div>
            {props.priceRange && (
              <div className="bg-slate-50 border border-slate-200 rounded-2xl px-5 py-3 sm:text-right shrink-0">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Target Positioning
                </div>
                <div
                  className="text-xl sm:text-2xl font-extrabold tracking-tight mt-0.5"
                  style={{ color: accent }}
                >
                  {props.priceRange}
                </div>
              </div>
            )}
          </div>

          {/* Standout Features Grid */}
          {props.highlights.length > 0 && (
            <div className="p-6 sm:p-8 bg-slate-50/60">
              <h2 className="text-xs font-bold uppercase tracking-widest text-slate-500 mb-4">
                Standout Features We&apos;ll Spotlight to Qualified Buyers
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {props.highlights.map((h, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-2.5 bg-white border border-slate-200/80 rounded-xl px-4 py-3 text-sm font-medium text-slate-800 shadow-2xs"
                  >
                    <CheckCircle2
                      size={17}
                      className="shrink-0 mt-0.5"
                      style={{ color: accent }}
                    />
                    <span>{h}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Live Social & Digital Ad Mockup Section */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-5 space-y-4">
            <p
              className="text-xs font-bold uppercase tracking-widest"
              style={{ color: accent }}
            >
              Launch Week Exposure
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              How Buyers Will See {props.streetShort} Online
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Instead of waiting passively on the MLS, we launch targeted social &amp; digital campaigns showcasing your home directly to active buyers in your price tier—driving private tour requests and protecting your net price in the critical first 14 days.
            </p>
          </div>

          <div className="lg:col-span-7">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-lg overflow-hidden max-w-md mx-auto">
              <div className="p-3.5 flex items-center gap-2.5">
                {props.agentHeadshotUrl ? (
                  <img
                    src={props.agentHeadshotUrl}
                    alt={props.agentName}
                    className="w-9 h-9 rounded-full object-cover"
                  />
                ) : (
                  <div
                    className="w-9 h-9 rounded-full flex items-center justify-center text-white text-xs font-bold"
                    style={{ backgroundColor: accent }}
                  >
                    {props.agentName.slice(0, 1)}
                  </div>
                )}
                <div className="leading-tight">
                  <div className="text-xs font-bold text-slate-900">
                    {props.agentName} {props.brokerage ? `• ${props.brokerage}` : ""}
                  </div>
                  <div className="text-[11px] text-slate-500 flex items-center gap-1">
                    <span>Sponsored Showcase</span>
                    <span>•</span>
                    <Globe size={10} />
                  </div>
                </div>
              </div>
              <div className="px-3.5 pb-2.5 text-xs text-slate-700 leading-relaxed">
                <strong>JUST LISTED:</strong> {props.streetShort}
                {props.highlights[0] ? ` — featuring ${props.highlights[0]}` : ""}. Tap below for full HD photo gallery, pricing details &amp; private showing times.
              </div>
              <div className="aspect-[16/10] w-full bg-slate-100 relative">
                <img
                  src={props.frontPhotoUrl}
                  alt={props.streetShort}
                  className="w-full h-full object-cover"
                />
                <div
                  className="absolute bottom-3 left-3 px-2.5 py-1 rounded text-[10px] font-bold uppercase tracking-wider text-white shadow"
                  style={{ backgroundColor: accent }}
                >
                  Just Listed • Private Tour Available
                </div>
              </div>
              <div className="px-3.5 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                    Dedicated Property Site
                  </div>
                  <div className="text-xs font-bold text-slate-900">
                    View Full Gallery &amp; Details
                  </div>
                </div>
                <span
                  className="px-3 py-1.5 rounded-lg text-[11px] font-semibold text-white"
                  style={{ backgroundColor: accent }}
                >
                  Learn More
                </span>
              </div>
              <div className="px-4 py-2 border-t border-slate-100 flex items-center justify-around text-[11px] text-slate-400 font-medium">
                <span className="inline-flex items-center gap-1"><ThumbsUp size={12} /> Like</span>
                <span className="inline-flex items-center gap-1"><MessageCircle size={12} /> Comment</span>
                <span className="inline-flex items-center gap-1"><Share2 size={12} /> Share</span>
              </div>
            </div>
          </div>
        </section>

        {/* 3-Pillar Launch Strategy */}
        <section className="space-y-5">
          <div className="text-center max-w-2xl mx-auto">
            <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
              Our 3-Pillar Launch Strategy
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Built to generate maximum qualified demand during your first 14 days on market.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[
              {
                icon: Camera,
                title: "1. Dedicated Property Website",
                desc: `High-resolution photography, video walkthroughs, and a standalone microsite built exclusively for ${props.streetShort} — zero competing listings on the page.`,
              },
              {
                icon: Megaphone,
                title: "2. Targeted Buyer Distribution",
                desc: "Multi-channel Facebook, Instagram, YouTube, and local buyer-database alerts putting your property directly in front of buyers shopping your price range.",
              },
              {
                icon: Home,
                title: "3. 24/7 Instant Inquiry Response",
                desc: "Every online inquiry, text, and call is answered immediately so serious buyers receive disclosures and book private showings without delay.",
              },
            ].map((card, idx) => (
              <div
                key={idx}
                className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-sm space-y-3"
              >
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center text-white shadow-xs"
                  style={{ backgroundColor: accent }}
                >
                  <card.icon size={19} />
                </div>
                <h3 className="font-bold text-slate-900 text-base">{card.title}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{card.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Interactive Next-Step & Net-Sheet Box */}
        <section className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-lg shadow-slate-200/50 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-slate-900">
                Questions Ahead of {props.decisionDayLabel}?
              </h2>
              <p className="text-sm text-slate-600 mt-0.5">
                Want to compare net proceeds at a different price point, or ready to lock in launch dates? Send a quick note straight to {props.agentName}.
              </p>
            </div>
            <span
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-1.5 rounded-full text-white"
              style={{ backgroundColor: accent }}
            >
              <Calendar size={13} />
              <span>Follow-Up: {props.decisionDayLabel}</span>
            </span>
          </div>

          {sentAction ? (
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 text-sm text-emerald-900 flex items-center gap-2.5">
              <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
              <span>
                {sentAction === "ready"
                  ? `Awesome — ${props.agentName} has been notified that you're ready to move forward and will reach out shortly!`
                  : `Got it! Your note has been sent directly to ${props.agentName}.`}
              </span>
            </div>
          ) : (
            <div className="space-y-3.5">
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional: e.g., 'Can you show me net proceeds at $915k vs $875k?' or 'Call me at 10 AM'"
                className="w-full bg-slate-50 border border-slate-300 focus:border-slate-500 rounded-xl px-4 py-3 text-sm text-slate-900 placeholder-slate-400 outline-none"
              />
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => sendFeedback("ready_to_list")}
                  style={{ backgroundColor: accent }}
                  className="px-5 py-2.5 rounded-xl text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer hover:opacity-90 disabled:opacity-50 transition shadow-sm"
                >
                  <CheckCircle2 size={16} />
                  <span>Ready to Move Forward</span>
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => sendFeedback("net_sheet_request")}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 disabled:opacity-50 text-slate-800 text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition"
                >
                  <Send size={14} />
                  <span>Send Question / Net-Sheet Tweak</span>
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Clean Brokerage Footer */}
        <footer className="pt-4 pb-8 text-center text-xs text-slate-400 space-y-1">
          <div className="font-semibold text-slate-600">
            {props.agentName}
            {props.brokerage ? ` • ${props.brokerage}` : ""}
            {props.agentPhoneDisplay ? ` • ${props.agentPhoneDisplay}` : ""}
          </div>
          <div>Private Marketing Preview • Prepared exclusively for {props.propertyAddress}</div>
        </footer>
      </main>
    </div>
  );
}
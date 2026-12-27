"use client";

import React, { useState } from "react";

interface GuideCaptureClientProps {
  tenantId: string;
  agentName: string;
  brokerageName: string;
  agentHeadshotUrl?: string;
  brandColor: string;
  topicKey: string;
  defaultArea: string;
  bookingUrl?: string;
}

const TOPIC_COPY: Record<
  string,
  { badge: string; headline: string; subhead: string; bullets: string[]; cta: string }
> = {
  credit_score: {
    badge: "FREE BUYER ROADMAP",
    headline: "Flexible-Credit & First-Time Buyer Roadmap",
    subhead:
      "See which loan programs work without an 800 credit score, quick credit-boost moves, and your real monthly numbers.",
    bullets: [
      "Side-by-side flexible credit & low-down-payment loan options",
      "Fastest utilization tweaks to raise your qualifying score before applying",
      "Custom monthly payment comfort-zone worksheet for your target area",
    ],
    cta: "Send My Free Buyer Roadmap",
  },
  down_payment: {
    badge: "LOW-DOWN-PAYMENT GUIDE",
    headline: "Skip the 20% Down Myth: Local Down-Payment Breakdown",
    subhead:
      "Get the real down-payment options, local closing-cost assistance programs, and seller-credit strategies.",
    bullets: [
      "3% – 3.5% down conventional & FHA comparisons + 0%-down eligibility check",
      "Local down-payment & closing-cost credit programs currently open",
      "10-minute monthly payment & cash-to-close estimate",
    ],
    cta: "Send My Low-Down-Payment Breakdown",
  },
  what_money_buys: {
    badge: "CURATED HOME LIST",
    headline: "See What Your Target Monthly Payment Actually Buys Today",
    subhead:
      "Tell us your target price or monthly comfort zone and get a live list of matching homes + financing scenarios.",
    bullets: [
      "Live active homes in your exact price & monthly payment range",
      "Neighborhoods offering the strongest value & seller concessions right now",
      "Updated alerts when price drops hit your target budget",
    ],
    cta: "Send My Matching Homes List",
  },
  seller_mistakes: {
    badge: "SELLER PREP CHECKLIST",
    headline: "High-ROI Seller Prep Checklist & Net Proceeds Guide",
    subhead:
      "Avoid overspending on the wrong renovations—see which low-cost updates add real appraisal & buyer value.",
    bullets: [
      "Top low-cost pre-list upgrades that boost buyer offers & appraisal value",
      "4-point inspection & pricing checklist before hitting the market",
      "Optional complimentary home value & net-proceeds breakdown",
    ],
    cta: "Send My Free Seller Checklist",
  },
  after_offer: {
    badge: "30-DAY CLOSING CHECKLIST",
    headline: "From Offer Accepted to Keys in Hand: 30-Day Roadmap",
    subhead:
      "Every milestone between escrow, inspection, appraisal, underwriting, and closing table—explained step by step.",
    bullets: [
      "Day-by-day escrow deposit, inspection & repair negotiation timeline",
      "Appraisal & final loan underwriting do's and don'ts",
      "Final walkthrough & closing-day preparation checklist",
    ],
    cta: "Send My Closing Checklist",
  },
  default: {
    badge: "FREE LOCAL REAL ESTATE GUIDE",
    headline: "Get Your Custom Local Buyer & Market Game Plan",
    subhead:
      "Request the full guide, current local opportunities, and a zero-pressure breakdown tailored to your timeline.",
    bullets: [
      "Step-by-step local buying, selling, or relocation roadmap",
      "Real monthly payment, loan program & neighborhood comparisons",
      "Direct access to ask questions or book a quick strategy call",
    ],
    cta: "Send My Free Guide Now",
  },
};

export default function GuideCaptureClient({
  tenantId,
  agentName,
  brokerageName,
  agentHeadshotUrl,
  brandColor,
  topicKey,
  defaultArea,
  bookingUrl,
}: GuideCaptureClientProps) {
  const copy = TOPIC_COPY[topicKey] || TOPIC_COPY.default;
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [area, setArea] = useState(defaultArea);
  const [timeline, setTimeline] = useState("Next 3-6 Months");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/guide/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
          fullName,
          phone,
          email,
          area,
          timeline,
          topic: copy.headline,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "Could not submit your request. Please try again.");
        return;
      }
      setSubmitted(true);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0F1215] text-white flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-2xl bg-[#181C20] border border-gray-800 rounded-2xl p-6 sm:p-9 shadow-2xl space-y-6">
        <div className="flex items-center gap-3.5">
          {agentHeadshotUrl ? (
            <img
              src={agentHeadshotUrl}
              alt={agentName}
              className="w-14 h-14 rounded-full object-cover border-2"
              style={{ borderColor: brandColor }}
            />
          ) : (
            <div
              className="w-14 h-14 rounded-full flex items-center justify-center text-lg font-bold text-white"
              style={{ backgroundColor: brandColor }}
            >
              {(agentName || "A")[0]?.toUpperCase()}
            </div>
          )}
          <div>
            <span
              className="inline-block text-[10px] font-bold tracking-wider uppercase px-2.5 py-0.5 rounded-full mb-1"
              style={{ backgroundColor: `${brandColor}25`, color: "#fff", border: `1px solid ${brandColor}66` }}
            >
              {copy.badge}
            </span>
            <div className="text-sm font-semibold text-gray-100">
              {agentName} • <span className="text-gray-400">{brokerageName}</span>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-bold leading-tight">{copy.headline}</h1>
          <p className="text-sm text-gray-300">{copy.subhead}</p>
        </div>

        <ul className="space-y-2 bg-[#111417] border border-gray-800 rounded-xl p-4 text-xs sm:text-sm text-gray-200">
          {copy.bullets.map((b, idx) => (
            <li key={idx} className="flex items-start gap-2.5">
              <span className="font-bold text-emerald-400 mt-0.5">✓</span>
              <span>{b}</span>
            </li>
          ))}
        </ul>

        {submitted ? (
          <div className="bg-emerald-500/15 border border-emerald-500/40 rounded-xl p-5 space-y-3 text-center">
            <div className="text-lg font-bold text-emerald-300">
              You&apos;re all set, {fullName.split(" ")[0]}!
            </div>
            <p className="text-xs sm:text-sm text-gray-200">
              {agentName}&apos;s team received your request for <strong>{copy.headline}</strong> and will text/email your personalized copy right over.
            </p>
            {bookingUrl && (
              <a
                href={bookingUrl}
                target="_blank"
                rel="noreferrer"
                style={{ backgroundColor: brandColor }}
                className="inline-block mt-2 px-5 py-2.5 rounded-lg text-xs font-semibold text-white hover:opacity-90"
              >
                Want answers faster? Book a Quick 10-Min Call →
              </a>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            {error && (
              <div className="bg-red-500/15 border border-red-500/40 text-red-300 text-xs px-3.5 py-2.5 rounded-lg">
                {error}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your Full Name *"
                className="bg-[#111417] border border-gray-700 focus:border-gray-400 rounded-lg px-3.5 py-2.5 text-sm text-white outline-none"
              />
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Mobile Number (for instant text link) *"
                className="bg-[#111417] border border-gray-700 focus:border-gray-400 rounded-lg px-3.5 py-2.5 text-sm text-white outline-none"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email Address (optional)"
                className="bg-[#111417] border border-gray-700 focus:border-gray-400 rounded-lg px-3.5 py-2.5 text-sm text-white outline-none"
              />
              <input
                type="text"
                value={area}
                onChange={(e) => setArea(e.target.value)}
                placeholder="Target City / Area"
                className="bg-[#111417] border border-gray-700 focus:border-gray-400 rounded-lg px-3.5 py-2.5 text-sm text-white outline-none"
              />
            </div>
            <select
              value={timeline}
              onChange={(e) => setTimeline(e.target.value)}
              className="w-full bg-[#111417] border border-gray-700 rounded-lg px-3.5 py-2.5 text-sm text-gray-200 outline-none"
            >
              <option value="ASAP / Next 30-60 Days">Timeline: Ready in the next 30–60 days</option>
              <option value="Next 3-6 Months">Timeline: Planning for the next 3–6 months</option>
              <option value="6-12 Months / Just Researching">Timeline: 6–12 months / Just researching numbers</option>
            </select>
            <button
              type="submit"
              disabled={submitting}
              style={{ backgroundColor: brandColor }}
              className="w-full py-3 rounded-xl text-sm font-bold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer transition"
            >
              {submitting ? "Sending Request..." : copy.cta}
            </button>
            <p className="text-[11px] text-gray-500 text-center">
              Marketed by {agentName} • {brokerageName}. By submitting, you agree to receive your requested guide and helpful follow-up via text/call (reply STOP anytime).
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
'use client';

import { useState } from 'react';
import { ArrowRight, CheckCircle2, Sparkles, ShieldCheck, Loader2 } from 'lucide-react';
import type { LeadIntentType, LpmamaProfile } from '@/utils/leadScoring';

const TIMELINE_LABELS: Record<string, string> = {
  '0_30_DAYS': 'ASAP (Under 30 days)',
  '1_3_MONTHS': 'Within 3 months',
  '3_6_MONTHS': '3-6 months',
  '6_PLUS_MONTHS': 'Just browsing',
};

function parseEstimatedValue(raw: string): number {
  const cleaned = raw.replace(/,/g, '');
  const match = cleaned.match(/(\d+(?:\.\d+)?)\s*(k|m)?/i);
  if (!match) return 0;
  let val = parseFloat(match[1]);
  const suffix = match[2]?.toLowerCase();
  if (suffix === 'k') val *= 1000;
  if (suffix === 'm') val *= 1000000;
  return Math.round(val);
}

export default function LeadCaptureWidget({ source = 'operreach-web' }: { source?: string }) {
  const [step, setStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submittedTier, setSubmittedTier] = useState<string | null>(null);
  const [conciergeReply, setConciergeReply] = useState<string>('');
  const [bookingUrl, setBookingUrl] = useState<string>('');
  const [error, setError] = useState('');

  const [lpmama, setLpmama] = useState<LpmamaProfile>({
    intent: 'BUYER',
    location: '',
    priceRange: '',
    motivation: '',
    hasAgent: false,
    financing: 'UNKNOWN',
    timeline: '1_3_MONTHS',
  });

  const [contact, setContact] = useState({
    name: '',
    phone: '',
    email: '',
    tcpaConsent: false,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contact.name.trim() || !contact.phone.trim()) {
      setError('Please enter your name and mobile number.');
      return;
    }

    setSubmitting(true);
    setError('');

    const timelineText = TIMELINE_LABELS[lpmama.timeline] || lpmama.timeline;
    const inquiryNotes = [
      `Intent: ${lpmama.intent}`,
      lpmama.priceRange ? `Budget/Value: ${lpmama.priceRange}` : '',
      `Timeline: ${timelineText}`,
      `Financing: ${lpmama.financing}`,
      lpmama.motivation ? `Motivation: ${lpmama.motivation}` : '',
      lpmama.hasAgent ? 'Already signed with an agent' : 'Not currently represented',
      contact.tcpaConsent ? 'TCPA SMS Consent: Yes' : 'TCPA SMS Consent: No',
    ]
      .filter(Boolean)
      .join(' | ');

    try {
      const res = await fetch('/api/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: contact.name.trim(),
          email: contact.email.trim(),
          phone: contact.phone.trim(),
          sourceType: lpmama.intent === 'SELLER' ? 'Valuation Funnel' : source,
          propertyAddress: lpmama.location.trim(),
          estimatedValue: parseEstimatedValue(lpmama.priceRange),
          inquiryNotes,
          tcpaConsent: contact.tcpaConsent,
          consentUrl: typeof window !== 'undefined' ? window.location.href : '',
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not submit request.');

      const score = Number(data.qualificationScore ?? 50);
      setSubmittedTier(score >= 80 ? 'HOT' : score >= 50 ? 'WARM' : 'COLD');
      setConciergeReply(data.conciergeReply || '');
      if (data.bookingUrl) setBookingUrl(data.bookingUrl);
    } catch (err: any) {
      setError(err.message || 'Something went wrong.');
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedTier) {
    return (
      <div className="max-w-lg mx-auto bg-slate-900 border border-emerald-500/40 rounded-2xl p-6 text-center space-y-3 shadow-2xl">
        <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
        <h3 className="text-lg font-bold text-white">You&apos;re All Set, {contact.name.split(' ')[0]}!</h3>
        <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-line">
          {conciergeReply || (
            <>
              We&apos;ve matched your criteria for <strong>{lpmama.location || 'your area'}</strong>. Check your phone—we just sent a quick text with next steps.
            </>
          )}
        </p>
        {bookingUrl && (
          <a
            href={bookingUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block mt-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition"
          >
            Book a Quick Call or Tour Now
          </a>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-5 text-xs">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-rose-400">
          <Sparkles className="w-3.5 h-3.5" />
          <span>OperReach Instant Match</span>
        </span>
        <span className="text-[11px] text-slate-400 font-semibold">Step {step + 1} of 5</span>
      </div>

      <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
        <div
          className="h-full bg-rose-500 transition-all duration-300"
          style={{ width: `${((step + 1) / 5) * 100}%` }}
        />
      </div>

      {/* STEP 0: INTENT */}
      {step === 0 && (
        <div className="space-y-3">
          <h3 className="text-base font-bold text-white">What are you looking to do?</h3>
          <div className="grid grid-cols-1 gap-2">
            {(
              [
                { id: 'BUYER', label: 'Buy a Home', sub: 'Get off-market & seller-concession alerts' },
                { id: 'SELLER', label: 'Sell My Property', sub: 'Get an instant equity & net-sheet snapshot' },
                { id: 'INVESTOR', label: 'Invest / Cash Purchase', sub: 'Access high-yield & distressed deals' },
              ] as { id: LeadIntentType; label: string; sub: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setLpmama({ ...lpmama, intent: opt.id });
                  setStep(1);
                }}
                className="p-3.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 hover:border-rose-500/60 text-left flex items-center justify-between transition"
              >
                <div>
                  <div className="font-bold text-white text-sm">{opt.label}</div>
                  <div className="text-[11px] text-slate-400">{opt.sub}</div>
                </div>
                <ArrowRight className="w-4 h-4 text-rose-400" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* STEP 1: LOCATION & BUDGET */}
      {step === 1 && (
        <div className="space-y-3">
          <h3 className="text-base font-bold text-white">
            {lpmama.intent === 'SELLER' ? 'Where is the property located?' : 'Target area & price range?'}
          </h3>
          <input
            type="text"
            placeholder={lpmama.intent === 'SELLER' ? 'Property address or Zip' : 'City, neighborhood, or Zip'}
            value={lpmama.location}
            onChange={(e) => setLpmama({ ...lpmama, location: e.target.value })}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-white"
          />
          <input
            type="text"
            placeholder={lpmama.intent === 'SELLER' ? 'Estimated value (e.g. $450k)' : 'Target budget (e.g. $350k–$500k)'}
            value={lpmama.priceRange}
            onChange={(e) => setLpmama({ ...lpmama, priceRange: e.target.value })}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-white"
          />
          <button
            type="button"
            onClick={() => setStep(2)}
            className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold"
          >
            Continue
          </button>
        </div>
      )}

      {/* STEP 2: TIMELINE */}
      {step === 2 && (
        <div className="space-y-3">
          <h3 className="text-base font-bold text-white">What&apos;s your ideal timeline?</h3>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: '0_30_DAYS', label: '0–30 Days' },
                { id: '1_3_MONTHS', label: '1–3 Months' },
                { id: '3_6_MONTHS', label: '3–6 Months' },
                { id: '6_PLUS_MONTHS', label: '6+ Months' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setLpmama({ ...lpmama, timeline: t.id });
                  setStep(3);
                }}
                className="p-3 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 hover:border-rose-500/60 text-white font-bold transition"
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* STEP 3: FINANCING & AGENT STATUS */}
      {step === 3 && (
        <div className="space-y-3">
          <h3 className="text-base font-bold text-white">Financing &amp; Representation</h3>
          <select
            value={lpmama.financing}
            onChange={(e) => setLpmama({ ...lpmama, financing: e.target.value as any })}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-white"
          >
            <option value="PRE_APPROVED">Pre-Approved for a Mortgage</option>
            <option value="CASH">Cash Purchase</option>
            <option value="NEEDS_LENDER">Need a Lender / Pre-Approval</option>
            <option value="EQUITY_SALE">Selling Current Home First</option>
            <option value="UNKNOWN">Not Sure Yet</option>
          </select>

          <input
            type="text"
            placeholder="What's motivating this move? (e.g. relocating, upsizing)"
            value={lpmama.motivation}
            onChange={(e) => setLpmama({ ...lpmama, motivation: e.target.value })}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-white"
          />

          <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={lpmama.hasAgent}
              onChange={(e) => setLpmama({ ...lpmama, hasAgent: e.target.checked })}
              className="rounded bg-slate-950 border-slate-700"
            />
            <span>I am already signed with a real estate agent</span>
          </label>

          <button
            type="button"
            onClick={() => setStep(4)}
            className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold"
          >
            Almost Done
          </button>
        </div>
      )}

      {/* STEP 4: CONTACT + TCPA CONSENT */}
      {step === 4 && (
        <form onSubmit={handleSubmit} className="space-y-3">
          <h3 className="text-base font-bold text-white">Where should we send your matches?</h3>
          <input
            type="text"
            required
            placeholder="Full Name"
            value={contact.name}
            onChange={(e) => setContact({ ...contact, name: e.target.value })}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-white"
          />
          <input
            type="tel"
            required
            placeholder="Mobile Phone (for instant SMS)"
            value={contact.phone}
            onChange={(e) => setContact({ ...contact, phone: e.target.value })}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-white"
          />
          <input
            type="email"
            placeholder="Email Address (optional)"
            value={contact.email}
            onChange={(e) => setContact({ ...contact, email: e.target.value })}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-white"
          />

          <label className="flex items-start gap-2 text-[11px] text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={contact.tcpaConsent}
              onChange={(e) => setContact({ ...contact, tcpaConsent: e.target.checked })}
              className="mt-0.5 rounded bg-slate-950 border-slate-700"
            />
            <span>
  By checking this box, I consent to receive real estate property updates, showing coordination, and follow-up SMS messages from OperReach. Message frequency varies. Msg &amp; data rates may apply. Reply HELP for help or STOP to opt out. View our{' '}
  <a href="/privacy" target="_blank" rel="noopener noreferrer" className="underline text-slate-300">
    Privacy Policy
  </a>{' '}
  and{' '}
  <a href="/terms" target="_blank" rel="noopener noreferrer" className="underline text-slate-300">
    Terms of Service
  </a>.
</span>
          </label>

          {error && <p className="text-rose-400 font-semibold">{error}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold flex items-center justify-center gap-2"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
            <span>{submitting ? 'Matching...' : 'Get My Instant Snapshot'}</span>
          </button>
        </form>
      )}
    </div>
  );
}
"use client";

import { useState, useEffect } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { CheckCircle2, FileText, ShieldCheck, ExternalLink } from "lucide-react";

export default function PublicBuyerAgreementSignPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const leadId = String(params?.leadId || "");
  const token = searchParams.get("token") || "";

  const [agreement, setAgreement] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [typedSignature, setTypedSignature] = useState("");
  const [agreedCheckbox, setAgreedCheckbox] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [signedStamp, setSignedStamp] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      if (!leadId) return;
      try {
        const res = await fetch(
          `/api/leads/tour-prep?leadId=${encodeURIComponent(leadId)}&token=${encodeURIComponent(token)}`
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Agreement unavailable");
        setAgreement(data.agreement);
        if (data.agreement?.signedAt) {
          setSignedStamp(data.agreement.signedAt);
          setTypedSignature(data.agreement.signedName || "");
        }
      } catch (err: any) {
        setError(err.message || "Could not load agreement.");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [leadId, token]);

  const handleSign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!typedSignature.trim() || !agreedCheckbox) return;
    setSubmitting(true);
    setError("");

    try {
      const res = await fetch("/api/leads/tour-prep", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId,
          token,
          signedName: typedSignature.trim(),
          agreementSigned: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to record signature.");
      setSignedStamp(data.signedAt || new Date().toISOString());
    } catch (err: any) {
      setError(err.message || "Signature failed.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#111315] text-gray-400 flex items-center justify-center text-sm">
        Loading Buyer&apos;s Agreement...
      </div>
    );
  }

  if (error || !agreement) {
    return (
      <div className="min-h-screen bg-[#111315] text-white flex flex-col items-center justify-center p-6 text-center">
        <h1 className="text-lg font-semibold mb-1">Agreement Unavailable</h1>
        <p className="text-xs text-gray-400">{error || "Please check your link."}</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#111315] text-white py-10 px-4">
      <div className="max-w-2xl mx-auto bg-[#1A1D21] border border-gray-800 rounded-2xl p-6 sm:p-8 space-y-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-gray-800 pb-4">
          <div>
            <span className="text-[11px] uppercase tracking-wider text-indigo-400 font-semibold">
              {agreement.brokerageName}
            </span>
            <h1 className="text-xl sm:text-2xl font-bold mt-0.5">
              {agreement.agreementType}
            </h1>
            <p className="text-xs text-gray-400 mt-1">
              Prepared for {agreement.buyerName} ({agreement.buyerEmail})
            </p>
          </div>
          <FileText className="text-indigo-400 shrink-0" size={26} />
        </div>

        {agreement.customPdfUrl && (
          <div className="bg-indigo-500/10 border border-indigo-500/30 rounded-xl p-4 flex items-center justify-between gap-3">
            <div className="text-xs">
              <div className="font-semibold text-white">
                Attached Brokerage Agreement PDF
              </div>
              <p className="text-gray-300">
                Review the full uploaded PDF document before signing below.
              </p>
            </div>
            <a
              href={agreement.customPdfUrl}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
            >
              <span>Open PDF</span>
              <ExternalLink size={13} />
            </a>
          </div>
        )}

        <div className="bg-[#111315] border border-gray-800 rounded-xl p-5 space-y-3 text-xs text-gray-300 leading-relaxed">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-3 border-b border-gray-800">
            <div>
              <span className="text-gray-500 block">Buyer(s)</span>
              <strong className="text-white">{agreement.buyerName}</strong>
            </div>
            <div>
              <span className="text-gray-500 block">Brokerage &amp; Representative</span>
              <strong className="text-white">
                {agreement.brokerageName} ({agreement.agentName})
              </strong>
            </div>
            <div>
              <span className="text-gray-500 block">Target Property / Market Scope</span>
              <strong className="text-white">{agreement.propertyScope}</strong>
            </div>
            <div>
              <span className="text-gray-500 block">Effective Term</span>
              <strong className="text-white">
                {agreement.startDate} to {agreement.endDate || "Completion of Tour"}
              </strong>
            </div>
          </div>

          <p>
            <strong>1. Purpose &amp; Touring Authorization:</strong> Buyer authorizes{" "}
            {agreement.brokerageName} to schedule property showings, provide market
            comparables, and assist Buyer in evaluating residential real estate within{" "}
            <strong>{agreement.propertyScope}</strong> during the term above.
          </p>
          <p>
            <strong>2. Clear Compensation Disclosure (NAR Compliance):</strong>{" "}
            {agreement.compensationTerms}. Broker compensation is not set by law and
            is fully negotiable. Broker will not receive compensation from any source
            that exceeds the amount agreed to herein with Buyer.
          </p>
          <p>
            <strong>3. Florida Brokerage Relationship &amp; Fair Housing:</strong>{" "}
            Where applicable under Florida Statutes Chapter 475, Broker operates as a
            Transaction Broker unless otherwise agreed in writing, dealing honestly
            and fairly, accounting for all funds, using skill, care, and diligence,
            and disclosing all known facts materially affecting the value of
            residential real property not readily observable to the buyer.
          </p>
        </div>

        {signedStamp ? (
          <div className="bg-emerald-500/15 border border-emerald-500/40 rounded-xl p-5 flex items-start gap-3">
            <CheckCircle2 className="text-emerald-400 shrink-0 mt-0.5" size={22} />
            <div className="space-y-1 text-xs">
              <div className="text-sm font-bold text-white">
                Agreement Signed &amp; Timestamped
              </div>
              <p className="text-gray-200">
                Electronically signed by <strong>{typedSignature}</strong>
              </p>
              <p className="text-gray-400">
                Official Timestamp: {new Date(signedStamp).toLocaleString()} (UTC:{" "}
                {signedStamp})
              </p>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSign} className="space-y-4">
            <div>
              <label className="block text-xs text-gray-400 mb-1">
                Type Your Full Legal Name as Electronic Signature *
              </label>
              <input
                type="text"
                required
                value={typedSignature}
                onChange={(e) => setTypedSignature(e.target.value)}
                placeholder={agreement.buyerName}
                className="w-full bg-[#111315] border border-gray-700 rounded-xl px-4 py-3 text-base font-serif italic text-white outline-none focus:border-indigo-500"
              />
            </div>

            <label className="flex items-start gap-2.5 text-xs text-gray-300 cursor-pointer">
              <input
                type="checkbox"
                required
                checked={agreedCheckbox}
                onChange={(e) => setAgreedCheckbox(e.target.checked)}
                className="mt-0.5 accent-indigo-600"
              />
              <span>
                I agree that my typed name above constitutes my binding electronic
                signature on this Buyer&apos;s Agreement, stamped with today&apos;s date
                and time.
              </span>
            </label>

            <button
              type="submit"
              disabled={submitting || !typedSignature.trim() || !agreedCheckbox}
              className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-semibold text-sm cursor-pointer transition"
            >
              {submitting ? "Recording Timestamped Signature..." : "Sign & Timestamp Buyer's Agreement"}
            </button>

            <div className="flex items-center justify-center gap-1.5 text-[11px] text-gray-500">
              <ShieldCheck size={13} />
              <span>ESIGN Act Compliant • Automatic Timestamp &amp; Audit Log</span>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
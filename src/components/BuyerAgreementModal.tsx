"use client";

import { useState } from "react";
import {
  FileSignature,
  Upload,
  X,
  Send,
  CheckCircle2,
  AlertTriangle,
  Loader2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

interface BuyerAgreementModalProps {
  lead: any | null;
  onClose: () => void;
  onSent: (updatedLead: any) => void;
}

export default function BuyerAgreementModal({
  lead,
  onClose,
  onSent,
}: BuyerAgreementModalProps) {
  if (!lead) return null;

  const supabase = createClient();
  const todayIso = new Date().toISOString().slice(0, 10);
  const defaultEndIso = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  const existingAgr = lead.qualification_data?.buyer_agreement || {};

  const [confirmedPrompt, setConfirmedPrompt] = useState(false);
  const [buyerName, setBuyerName] = useState(
    existingAgr.buyerName ||
      String(lead.full_name || lead.name || "").replace(
        /\s*\(SMS Lead\)/i,
        ""
      ) ||
      ""
  );
  const [buyerEmail, setBuyerEmail] = useState(
    existingAgr.buyerEmail || lead.email || ""
  );
  const [propertyScope, setPropertyScope] = useState(
    existingAgr.propertyScope ||
      lead.location ||
      lead.qualification_data?.location ||
      "Florida Residential Properties"
  );
  const [agreementType, setAgreementType] = useState(
    existingAgr.agreementType || "Florida Pre-Tour Showing & Buyer Agreement"
  );
  const [startDate, setStartDate] = useState(existingAgr.startDate || todayIso);
  const [endDate, setEndDate] = useState(existingAgr.endDate || defaultEndIso);
  const [compensationTerms, setCompensationTerms] = useState(
    existingAgr.compensationTerms ||
      "2.5% of gross purchase price (creditable from seller/listing brokerage offer of compensation where applicable)"
  );
  const [customPdfUrl, setCustomPdfUrl] = useState(
    existingAgr.customPdfUrl || ""
  );
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);
  const [sentResult, setSentResult] = useState<{
    signingUrl: string;
    emailed: boolean;
    emailError?: string | null;
    smsSent?: boolean;
  } | null>(null);

  const handleUploadCustomPdf = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPdf(true);
    setError("");

    try {
      const ext = file.name.split(".").pop() || "pdf";
      const filePath = `agreements/${
        lead.tenant_id || "workspace"
      }/${Date.now()}_buyer_agreement.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("branding")
        .upload(filePath, file, { upsert: true });

      if (upErr) {
        throw new Error(
          "Storage bucket upload failed — paste a direct PDF link below or ensure 'branding' bucket is public."
        );
      }
      const { data: pub } = supabase.storage
        .from("branding")
        .getPublicUrl(filePath);
      if (pub?.publicUrl) {
        setCustomPdfUrl(pub.publicUrl);
      }
    } catch (err: any) {
      setError(err.message || "Could not upload PDF.");
    } finally {
      setUploadingPdf(false);
    }
  };

  const handleSendForSignature = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!buyerName.trim() || !buyerEmail.trim()) {
      setError(
        "Buyer's full legal name and verified email address are required."
      );
      return;
    }

    setSending(true);
    setError("");

    try {
      const res = await fetch("/api/leads/tour-prep", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: lead.id,
          buyerName: buyerName.trim(),
          buyerEmail: buyerEmail.trim(),
          propertyScope: propertyScope.trim(),
          agreementType,
          startDate,
          endDate,
          compensationTerms: compensationTerms.trim(),
          customPdfUrl: customPdfUrl.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok)
        throw new Error(data.error || "Failed to send Buyer's Agreement.");

      setSentResult({
        signingUrl: data.signingUrl,
        emailed: Boolean(data.emailed),
        emailError: data.emailError || null,
        smsSent: Boolean(data.smsSent),
      });
      onSent(data.lead);
    } catch (err: any) {
      setError(err.message || "Error preparing Buyer's Agreement.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center z-50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-[#24282B] border border-gray-700 rounded-xl w-full max-w-xl p-6 text-white space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-gray-800 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-lg bg-indigo-500/15 text-indigo-400">
              <FileSignature size={18} />
            </span>
            <div>
              <h3 className="text-base font-semibold">
                Buyer&apos;s Touring &amp; Representation Agreement
              </h3>
              <p className="text-xs text-gray-400">
                Timestamped e-signature packet (Florida template or custom PDF)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-white cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {sentResult ? (
          <div className="space-y-4 py-2">
            {sentResult.emailed ? (
              <div className="bg-emerald-500/15 border border-emerald-500/30 rounded-xl p-4 flex items-start gap-3">
                <CheckCircle2
                  className="text-emerald-400 shrink-0 mt-0.5"
                  size={20}
                />
                <div className="space-y-1 text-xs">
                  <div className="text-sm font-semibold text-white">
                    Buyer&apos;s Agreement Emailed{sentResult.smsSent ? " & Texted" : ""}!
                  </div>
                  <p className="text-gray-300">
                    Delivered to <strong>{buyerEmail}</strong>
                    {sentResult.smsSent ? " and texted to their mobile number" : ""}.
                    You and your team will get an instant email &amp; in-app alert
                    as soon as they sign.
                  </p>
                </div>
              </div>
            ) : (
              <div className="bg-amber-500/15 border border-amber-500/30 rounded-xl p-4 flex items-start gap-3">
                <AlertTriangle
                  className="text-amber-400 shrink-0 mt-0.5"
                  size={20}
                />
                <div className="space-y-1 text-xs">
                  <div className="text-sm font-semibold text-white">
                    Agreement Ready{sentResult.smsSent ? " (Sent via SMS!)" : ""} — Email Provider Notice
                  </div>
                  <p className="text-amber-200">
                    {sentResult.emailError ||
                      "Resend could not deliver the email. Verify operreach.com under Resend -> Domains, or share the direct link below."}
                  </p>
                </div>
              </div>
            )}

            <div className="bg-[#111315] border border-gray-800 rounded-lg p-3 text-xs space-y-1.5">
              <div className="text-gray-400 font-medium">
                Direct E-Signature Link:
              </div>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={sentResult.signingUrl}
                  className="flex-1 bg-transparent text-indigo-300 outline-none text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(sentResult.signingUrl);
                    setCopiedLink(true);
                    setTimeout(() => setCopiedLink(false), 2000);
                  }}
                  className="px-2.5 py-1 rounded bg-gray-800 hover:bg-gray-700 text-white text-[11px] cursor-pointer"
                >
                  {copiedLink ? "✓ Copied" : "Copy Link"}
                </button>
                <a
                  href={sentResult.signingUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold"
                >
                  Preview
                </a>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-green-600 hover:bg-green-500 text-white text-xs font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : !confirmedPrompt ? (
          <div className="space-y-4 py-2">
            <div className="bg-[#111315] border border-gray-800 rounded-xl p-4 space-y-2">
              <p className="text-sm font-medium text-white">
                Do you want to prepare and send a Buyer&apos;s Agreement to{" "}
                <span className="text-green-400">
                  {lead.full_name || lead.name || "this buyer"}
                </span>{" "}
                for electronic signature?
              </p>
              <p className="text-xs text-gray-400 leading-relaxed">
                On the next step you&apos;ll verify their email address, confirm
                the agreement timeframe and property scope, and optionally
                attach your own uploaded Florida / brokerage PDF before sending.
              </p>
              {lead.qualification_data?.buyer_agreement?.signedAt && (
                <p className="text-xs text-emerald-400 font-medium pt-1">
                  ✓ Currently signed on{" "}
                  {new Date(
                    lead.qualification_data.buyer_agreement.signedAt
                  ).toLocaleString()}{" "}
                  by {lead.qualification_data.buyer_agreement.signedName}
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-300 text-xs font-medium cursor-pointer"
              >
                No, Not Yet
              </button>
              <button
                type="button"
                onClick={() => setConfirmedPrompt(true)}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
              >
                Yes, Verify Details &amp; Prepare
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleSendForSignature}
            className="space-y-3.5 text-xs"
          >
            {error && (
              <div className="bg-red-500/10 border border-red-500/30 text-red-400 p-3 rounded-lg">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-gray-400 mb-1">
                  Buyer Full Legal Name *
                </label>
                <input
                  type="text"
                  required
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-gray-400 mb-1">
                  Verified Buyer Email (For E-Sign) *
                </label>
                <input
                  type="email"
                  required
                  value={buyerEmail}
                  onChange={(e) => setBuyerEmail(e.target.value)}
                  placeholder="buyer@email.com"
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-gray-400 mb-1">
                  Agreement Type
                </label>
                <select
                  value={agreementType}
                  onChange={(e) => setAgreementType(e.target.value)}
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-indigo-500"
                >
                  <option value="Florida Pre-Tour Showing & Buyer Agreement">
                    Florida Pre-Tour Showing Agreement
                  </option>
                  <option value="Florida Exclusive Buyer Brokerage Agreement">
                    Florida Exclusive Buyer Brokerage Agreement
                  </option>
                  <option value="Single-Property Showing Agreement">
                    Single-Property Showing Agreement
                  </option>
                  <option value="Custom Uploaded Brokerage Agreement">
                    Custom Uploaded Brokerage Agreement
                  </option>
                </select>
              </div>
              <div>
                <label className="block text-gray-400 mb-1">
                  Target Property / Market Area
                </label>
                <input
                  type="text"
                  value={propertyScope}
                  onChange={(e) => setPropertyScope(e.target.value)}
                  placeholder="e.g. Jacksonville / Duval & St. Johns County"
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-gray-400 mb-1">
                  Effective Start Date
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-gray-400 mb-1">
                  Expiration Date / Timeframe
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-gray-400 mb-1">
                Brokerage Compensation Terms (Required Disclosure)
              </label>
              <textarea
                rows={2}
                value={compensationTerms}
                onChange={(e) => setCompensationTerms(e.target.value)}
                className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-indigo-500"
              />
            </div>

            <div className="bg-[#111315] border border-gray-800 rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-gray-300 font-medium">
                  Optional: Upload Your Own Brokerage / Florida PDF
                </span>
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-gray-800 hover:bg-gray-700 text-gray-200 cursor-pointer">
                  {uploadingPdf ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : (
                    <Upload size={12} />
                  )}
                  <span>{uploadingPdf ? "Uploading..." : "Upload PDF"}</span>
                  <input
                    type="file"
                    accept="application/pdf"
                    onChange={handleUploadCustomPdf}
                    className="hidden"
                  />
                </label>
              </div>
              <input
                type="url"
                value={customPdfUrl}
                onChange={(e) => setCustomPdfUrl(e.target.value)}
                placeholder="Or paste link to your custom Buyer Agreement PDF..."
                className="w-full bg-[#1A1D21] border border-gray-800 rounded px-2.5 py-1.5 text-gray-200 outline-none"
              />
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-gray-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={sending}
                className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {sending ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Send size={13} />
                )}
                <span>
                  {sending
                    ? "Sending Agreement..."
                    : "Send Agreement for E-Signature"}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
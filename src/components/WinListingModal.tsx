"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  X,
  Upload,
  Trophy,
  Calendar,
  Users,
  CheckCircle2,
  Loader2,
  ExternalLink,
  Copy,
  Check,
  Sparkles,
} from "lucide-react";

interface TeamMember {
  id: string;
  email: string;
  role: string;
}

interface WinListingModalProps {
  lead?: any | null;
  tenantId?: string;
  onClose: () => void;
  onSaved: (updatedLead: any, isNew: boolean) => void;
}

function isoDateOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default function WinListingModal({
  lead,
  tenantId,
  onClose,
  onSaved,
}: WinListingModalProps) {
  const supabase = createClient();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const existingWl = lead?.qualification_data?.win_listing || null;

  const [fullName, setFullName] = useState(lead?.full_name || "");
  const [phone, setPhone] = useState(lead?.phone || "");
  const [email, setEmail] = useState(lead?.email || "");
  const [propertyAddress, setPropertyAddress] = useState(
    existingWl?.propertyAddress || lead?.qualification_data?.property_address || lead?.location || ""
  );
  const [priceRange, setPriceRange] = useState(
    existingWl?.priceRange ||
      (lead?.estimated_value ? `$${Number(lead.estimated_value).toLocaleString()}` : "")
  );
  const [frontPhotoUrl, setFrontPhotoUrl] = useState(existingWl?.frontPhotoUrl || "");
  const [highlightsText, setHighlightsText] = useState(
    Array.isArray(existingWl?.highlights) ? existingWl.highlights.join("\n") : ""
  );
  const [appointmentDate, setAppointmentDate] = useState(
    existingWl?.appointmentDate || isoDateOffset(0)
  );
  const [decisionDate, setDecisionDate] = useState(
    existingWl?.decisionDate || isoDateOffset(2)
  );

  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [assigneeEmail, setAssigneeEmail] = useState(
    existingWl?.decisionAssigneeEmail || lead?.assigned_agent_email || ""
  );
  const [tcEmail, setTcEmail] = useState(existingWl?.tcEmail || "");
  const [sendFirstSmsNow, setSendFirstSmsNow] = useState(true);
  const [sendEmailNow, setSendEmailNow] = useState(true);

  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [markingWon, setMarkingWon] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch("/api/leads/assign", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.members)) {
          setTeamMembers(d.members);
        }
      })
      .catch(() => null);
  }, []);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    setUploading(true);
    try {
      const folder = tenantId || lead?.tenant_id || "shared";
      const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const path = `${folder}/win-listing/front-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 7)}.${ext}`;

      const { error: upErr } = await supabase.storage.from("branding").upload(path, file, {
        contentType: file.type || "image/jpeg",
        cacheControl: "31536000",
        upsert: true,
      });
      if (upErr) throw new Error(upErr.message);

      const { data: pub } = supabase.storage.from("branding").getPublicUrl(path);
      if (pub?.publicUrl) setFrontPhotoUrl(pub.publicUrl);
    } catch (err: any) {
      setError(err?.message || "Failed to upload house photo.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleLaunch = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!frontPhotoUrl.trim()) {
      setError("Please upload a front-facing photo of the house first.");
      return;
    }
    setSubmitting(true);
    try {
      const matchedMember = teamMembers.find((m) => m.email === assigneeEmail);
      const res = await fetch("/api/win-listing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: lead?.id || null,
          fullName,
          phone,
          email,
          propertyAddress,
          priceRange,
          frontPhotoUrl,
          highlights: highlightsText
            .split("\n")
            .map((s: string) => s.trim())
            .filter(Boolean),
          appointmentDate,
          decisionDate,
          decisionAssigneeEmail: assigneeEmail || null,
          decisionAssigneeId: matchedMember?.id || null,
          tcEmail: tcEmail.trim() || null,
          sendFirstSmsNow,
          sendEmailNow,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not launch Win the Listing.");
      onSaved(data.lead, !lead?.id);
      onClose();
    } catch (err: any) {
      setError(err?.message || "Launch failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleMarkWon = async () => {
    if (!lead?.id) return;
    setMarkingWon(true);
    try {
      const res = await fetch("/api/win-listing", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadId: lead.id, action: "won" }),
      });
      const data = await res.json();
      if (res.ok && data.lead) {
        onSaved(data.lead, false);
        onClose();
      }
    } finally {
      setMarkingWon(false);
    }
  };

  const hasTeam = teamMembers.length > 1;

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center z-50 p-4 overflow-y-auto">
      <div className="bg-[#1E2226] border border-amber-500/40 rounded-2xl w-full max-w-2xl p-6 text-white my-8 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-gray-800 pb-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
              <Trophy size={14} />
              <span>Win the Listing</span>
            </div>
            <h3 className="text-lg font-bold text-white mt-0.5">
              Post-Appointment Seller Nurture &amp; Marketing Preview
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">
              Builds a private marketing preview page for their home, pauses generic AI cold calls, and schedules personal touches up to their decision day.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-white cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Active Campaign Status Bar */}
        {existingWl?.previewUrl && (
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs space-y-0.5">
              <div className="font-semibold text-amber-200">
                Preview Live • Opened {existingWl.openCount || 0}x
              </div>
              <div className="text-gray-400">
                Decision: {existingWl.decisionDayLabel || existingWl.decisionDate}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={existingWl.previewUrl}
                target="_blank"
                rel="noreferrer"
                className="px-2.5 py-1.5 rounded-lg bg-[#24282B] hover:bg-gray-800 border border-gray-700 text-xs text-gray-200 inline-flex items-center gap-1"
              >
                <ExternalLink size={12} />
                <span>View</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(existingWl.previewUrl);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#24282B] hover:bg-gray-800 border border-gray-700 text-xs text-gray-200 inline-flex items-center gap-1 cursor-pointer"
              >
                {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                <span>{copied ? "Copied" : "Copy Link"}</span>
              </button>
              <button
                type="button"
                disabled={markingWon}
                onClick={handleMarkWon}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <CheckCircle2 size={13} />
                <span>{markingWon ? "Saving..." : "Won the Listing!"}</span>
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="bg-red-500/15 border border-red-500/40 text-red-200 text-xs rounded-lg px-3.5 py-2.5">
            {error}
          </div>
        )}

        <form onSubmit={handleLaunch} className="space-y-4">
          {/* Required Front Photo Upload */}
          <div className="bg-[#14171A] border border-gray-800 rounded-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-amber-300 uppercase tracking-wide">
                1. Front Photo of the House (Required)
              </label>
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {uploading ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
                <span>{frontPhotoUrl ? "Change Photo" : "Upload Front Photo"}</span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoUpload}
                className="hidden"
              />
            </div>
            {frontPhotoUrl ? (
              <div className="relative rounded-lg overflow-hidden border border-gray-700 h-36">
                <img
                  src={frontPhotoUrl}
                  alt="Front exterior preview"
                  className="w-full h-full object-cover"
                />
              </div>
            ) : (
              <div
                onClick={() => fileRef.current?.click()}
                className="border border-dashed border-gray-700 hover:border-amber-400/60 rounded-lg p-5 text-center text-xs text-gray-400 cursor-pointer transition"
              >
                Tap to upload a front-facing photo of the house from your phone or computer.
              </div>
            )}
          </div>

          {/* Seller & Property Details */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Seller Full Name *"
              className="bg-[#14171A] border border-gray-700 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
            />
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Seller Phone (for Preview SMS)"
              className="bg-[#14171A] border border-gray-700 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Seller Email (for Blueprint Gmail)"
              className="bg-[#14171A] border border-gray-700 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={propertyAddress}
              onChange={(e) => setPropertyAddress(e.target.value)}
              placeholder="Property Street Address *"
              className="sm:col-span-2 bg-[#14171A] border border-gray-700 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
            />
            <input
              type="text"
              value={priceRange}
              onChange={(e) => setPriceRange(e.target.value)}
              placeholder="Target Range (e.g. $900k-$935k)"
              className="bg-[#14171A] border border-gray-700 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
            />
          </div>

          {/* Dynamic Appointment & Decision Dates */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#14171A] border border-gray-800 rounded-xl p-3.5">
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-gray-300 flex items-center gap-1.5">
                <Calendar size={12} className="text-amber-300" />
                <span>When Did You Meet?</span>
              </label>
              <div className="flex gap-1.5 mb-1">
                <button
                  type="button"
                  onClick={() => setAppointmentDate(isoDateOffset(0))}
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                    appointmentDate === isoDateOffset(0)
                      ? "bg-amber-500 text-black"
                      : "bg-gray-800 text-gray-300"
                  }`}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setAppointmentDate(isoDateOffset(-1))}
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                    appointmentDate === isoDateOffset(-1)
                      ? "bg-amber-500 text-black"
                      : "bg-gray-800 text-gray-300"
                  }`}
                >
                  Yesterday
                </button>
              </div>
              <input
                type="date"
                value={appointmentDate}
                onChange={(e) => setAppointmentDate(e.target.value)}
                className="w-full bg-[#1E2226] border border-gray-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-gray-300 flex items-center gap-1.5">
                <Calendar size={12} className="text-emerald-400" />
                <span>Seller Decision / Callback Date *</span>
              </label>
              <div className="flex flex-wrap gap-1.5 mb-1">
                {[
                  { label: "Tomorrow", days: 1 },
                  { label: "2 Days", days: 2 },
                  { label: "1 Week", days: 7 },
                  { label: "2 Weeks", days: 14 },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setDecisionDate(isoDateOffset(opt.days))}
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                      decisionDate === isoDateOffset(opt.days)
                        ? "bg-emerald-500 text-black"
                        : "bg-gray-800 text-gray-300"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <input
                type="date"
                required
                value={decisionDate}
                onChange={(e) => setDecisionDate(e.target.value)}
                className="w-full bg-[#1E2226] border border-gray-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
              />
            </div>
          </div>

          {/* Walkthrough Highlights */}
          <div>
            <label className="block text-[11px] font-semibold text-gray-300 mb-1">
              Walkthrough Highlights (1 per line — appears on their preview &amp; email)
            </label>
            <textarea
              rows={3}
              value={highlightsText}
              onChange={(e) => setHighlightsText(e.target.value)}
              placeholder={"Updated chef's kitchen & quartz counters\nPrivate pool & screened lanai\nPrime cul-de-sac lot"}
              className="w-full bg-[#14171A] border border-gray-700 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
            />
          </div>

          {/* Team & Transaction Coordinator Routing (Auto-adapts for Solo vs Team) */}
          <div className="bg-[#14171A] border border-gray-800 rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-sky-300 uppercase tracking-wide">
              <Users size={13} />
              <span>
                {hasTeam ? "Team & Transaction Coordinator Routing" : "Human Follow-Up & Optional TC"}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {hasTeam && (
                <div>
                  <label className="block text-[11px] text-gray-400 mb-1">
                    Decision-Day Call Assignee
                  </label>
                  <select
                    value={assigneeEmail}
                    onChange={(e) => setAssigneeEmail(e.target.value)}
                    className="w-full bg-[#1E2226] border border-gray-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="">Me (Default)</option>
                    {teamMembers.map((m) => (
                      <option key={m.id} value={m.email}>
                        {m.email} ({m.role})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className={hasTeam ? "" : "sm:col-span-2"}>
                <label className="block text-[11px] text-gray-400 mb-1">
                  Loop in Transaction Coordinator / Ops (Optional Email)
                </label>
                <input
                  type="email"
                  value={tcEmail}
                  onChange={(e) => setTcEmail(e.target.value)}
                  placeholder="tc@yourbrokerage.com (gets Pre-Listing Heads-Up task)"
                  className="w-full bg-[#1E2226] border border-gray-700 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-sky-400"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-gray-800">
            <label className="inline-flex items-center gap-2 text-xs text-gray-300 cursor-pointer">
              <input
                type="checkbox"
                checked={sendFirstSmsNow}
                onChange={(e) => setSendFirstSmsNow(e.target.checked)}
                className="rounded border-gray-600"
              />
              <span>Send Preview SMS right now (during daytime hours)</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-gray-300 cursor-pointer">
              <input
                type="checkbox"
                checked={sendEmailNow}
                onChange={(e) => setSendEmailNow(e.target.checked)}
                className="rounded border-gray-600"
              />
              <span>Send Launch Blueprint Email right now</span>
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-gray-800 hover:bg-gray-700 text-xs font-medium text-gray-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || uploading || !frontPhotoUrl}
                className="px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-black text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {submitting ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                <span>{submitting ? "Launching..." : "Launch Win the Listing"}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
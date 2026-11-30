"use client";

import { useEffect, useState } from "react";
import { Calendar, FileSignature, Bell, Check, Loader2 } from "lucide-react";

export default function TourAndAlertSettings() {
  const [tenantId, setTenantId] = useState<string>("");
  const [bookingUrl, setBookingUrl] = useState("");
  const [agreementUrl, setAgreementUrl] = useState("");
  const [alertPhone, setAlertPhone] = useState("");
  const [alertEmail, setAlertEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/settings/automation")
      .then((r) => r.json())
      .then((data) => {
        if (data?.settings) {
          setTenantId(data.settings.id || "");
          setBookingUrl(data.settings.booking_url || "");
          setAgreementUrl(data.settings.touring_agreement_url || "");
          setAlertPhone(data.settings.agent_alert_phone || "");
          setAlertEmail(data.settings.agent_alert_email || "");
        }
      })
      .catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setError("");
    try {
      const res = await fetch("/api/settings/automation", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: tenantId,
          booking_url: bookingUrl,
          touring_agreement_url: agreementUrl,
          agent_alert_phone: alertPhone,
          agent_alert_email: alertEmail,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not save settings.");
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err: any) {
      setError(err.message || "Failed to save.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSave}
      className="bg-[#181B20] border border-gray-800 rounded-xl p-6 space-y-5"
    >
      <div>
        <h2 className="text-base font-bold text-white">
          Booking, Tour Prep &amp; HOT Lead Alerts
        </h2>
        <p className="text-xs text-gray-400 mt-1">
          Plug in your Google Calendar / Calendly link, brokerage Touring Agreement link, and where to alert you when a HOT lead (80+) arrives.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <label className="space-y-1.5 block">
          <span className="text-gray-300 font-medium flex items-center gap-1.5">
            <Calendar size={14} className="text-rose-400" />
            Google Calendar / Booking Link
          </span>
          <input
            type="url"
            placeholder="https://calendar.app.google/..."
            value={bookingUrl}
            onChange={(e) => setBookingUrl(e.target.value)}
            className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-rose-500"
          />
        </label>

        <label className="space-y-1.5 block">
          <span className="text-gray-300 font-medium flex items-center gap-1.5">
            <FileSignature size={14} className="text-emerald-400" />
            Buyer Touring Agreement Link
          </span>
          <input
            type="url"
            placeholder="https://na4.docusign.net/... or Dotloop link"
            value={agreementUrl}
            onChange={(e) => setAgreementUrl(e.target.value)}
            className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-rose-500"
          />
        </label>

        <label className="space-y-1.5 block">
          <span className="text-gray-300 font-medium flex items-center gap-1.5">
            <Bell size={14} className="text-amber-400" />
            Agent Cell Phone (HOT Lead SMS Alerts)
          </span>
          <input
            type="tel"
            placeholder="+19045551234"
            value={alertPhone}
            onChange={(e) => setAlertPhone(e.target.value)}
            className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-rose-500"
          />
        </label>

        <label className="space-y-1.5 block">
          <span className="text-gray-300 font-medium flex items-center gap-1.5">
            <Bell size={14} className="text-amber-400" />
            Agent Email (HOT Lead Email Alerts)
          </span>
          <input
            type="email"
            placeholder="agent@yourbrokerage.com"
            value={alertEmail}
            onChange={(e) => setAlertEmail(e.target.value)}
            className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-rose-500"
          />
        </label>
      </div>

      {error && <p className="text-xs text-rose-400">{error}</p>}

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
        >
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
          <span>{saving ? "Saving..." : "Save Automation Links"}</span>
        </button>
        {saved && <span className="text-xs text-emerald-400 font-medium">Saved!</span>}
      </div>
    </form>
  );
}
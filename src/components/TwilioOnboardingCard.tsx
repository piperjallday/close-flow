"use client";

import React, { useEffect, useState } from "react";
import { MessageSquareText, Check, AlertTriangle } from "lucide-react";
import { createClient } from "../lib/supabase/client";

export function TwilioOnboardingCard({
  tenantId,
  isAdmin = true,
  themeMode = "dark",
  brandColor = "#22c55e",
}: {
  tenantId?: string;
  isAdmin?: boolean;
  themeMode?: string;
  brandColor?: string;
}) {
  const supabase = createClient();

  const [accountSid, setAccountSid] = useState("");
  const [authToken, setAuthToken] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [saving, setSaving] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    async function loadExistingSettings() {
      let activeTenantId = tenantId;

      if (!activeTenantId) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) return;

        const { data: profile } = await supabase
          .from("users")
          .select("tenant_id")
          .eq("id", user.id)
          .maybeSingle();

        activeTenantId = profile?.tenant_id;
      }

      if (!activeTenantId) return;

      const [{ data: settings }, { data: tenantRow }] = await Promise.all([
        supabase
          .from("tenant_voice_settings")
          .select("*")
          .eq("tenant_id", activeTenantId)
          .maybeSingle(),
        supabase
          .from("tenants")
          .select("twilio_phone_number")
          .eq("id", activeTenantId)
          .maybeSingle(),
      ]);

      if (settings) {
        setAccountSid(settings.twilio_account_sid || "");
        setAuthToken(settings.twilio_auth_token || "");
      }
      const existingPhone =
        settings?.twilio_phone_number || tenantRow?.twilio_phone_number || "";
      if (existingPhone) {
        setPhoneNumber(existingPhone);
        setIsConnected(true);
      }
    }

    loadExistingSettings();
  }, [tenantId, supabase]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin) return;
    setSaving(true);
    setStatusMessage(null);

    try {
      const res = await fetch("/api/twilio/sms-setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
          accountSid,
          authToken,
          phoneNumber,
          disableTwilioVoice: true,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setStatusMessage({
          type: "error",
          text: data.error || "Failed to connect SMS line.",
        });
        return;
      }

      setPhoneNumber(data.phoneNumber);
      setIsConnected(true);
      setStatusMessage({
        type: "success",
        text: `SMS Line Connected (${data.phoneNumber})! Legacy Twilio Voice Concierge disabled — all voice calls now run through your AI Call Center.`,
      });
    } catch {
      setStatusMessage({
        type: "error",
        text: "Network error while saving SMS configuration.",
      });
    } finally {
      setSaving(false);
    }
  }

  const isLight = themeMode === "light";

  return (
    <form
      onSubmit={handleSubmit}
      className={`rounded-xl border p-6 space-y-5 transition-colors ${
        isLight
          ? "bg-white border-slate-200 text-slate-900 shadow-xs"
          : "bg-[#24282B] border-gray-800 text-white"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <MessageSquareText size={18} style={{ color: brandColor }} />
          <div>
            <h2 className="text-base font-medium">
              SMS Speed-to-Lead &amp; Two-Way Texting Line (SMS Only)
            </h2>
            <p className={`text-xs ${isLight ? "text-slate-500" : "text-gray-400"}`}>
              Powers instant welcome texts, voicemail SMS follow-ups, and two-way lead texting. (Voice calls are handled by your AI Call Center.)
            </p>
          </div>
        </div>
        <span
          className={`text-[11px] px-2.5 py-1 rounded-full font-medium border ${
            isConnected
              ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-500"
              : isLight
              ? "bg-slate-100 border-slate-200 text-slate-500"
              : "bg-gray-800 border-gray-700 text-gray-400"
          }`}
        >
          {isConnected ? `SMS Active: ${phoneNumber}` : "SMS Not Connected"}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label className={`block text-xs mb-1.5 ${isLight ? "text-slate-500" : "text-gray-400"}`}>
            Twilio Account SID
          </label>
          <input
            type="text"
            required
            disabled={!isAdmin}
            placeholder="ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
            value={accountSid}
            onChange={(e) => setAccountSid(e.target.value)}
            className={`w-full rounded-lg border px-3 py-2 text-xs outline-none disabled:opacity-60 ${
              isLight
                ? "bg-slate-50 border-slate-300 text-slate-900"
                : "bg-[#111315] border-gray-700 text-white"
            }`}
          />
        </div>

        <div>
          <label className={`block text-xs mb-1.5 ${isLight ? "text-slate-500" : "text-gray-400"}`}>
            Twilio Auth Token
          </label>
          <input
            type="password"
            required
            disabled={!isAdmin}
            placeholder="Your Twilio Auth Token"
            value={authToken}
            onChange={(e) => setAuthToken(e.target.value)}
            className={`w-full rounded-lg border px-3 py-2 text-xs outline-none disabled:opacity-60 ${
              isLight
                ? "bg-slate-50 border-slate-300 text-slate-900"
                : "bg-[#111315] border-gray-700 text-white"
            }`}
          />
        </div>

        <div>
          <label className={`block text-xs mb-1.5 ${isLight ? "text-slate-500" : "text-gray-400"}`}>
            SMS Phone Number
          </label>
          <input
            type="tel"
            required
            disabled={!isAdmin}
            placeholder="(904) 555-0199"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
            className={`w-full rounded-lg border px-3 py-2 text-xs outline-none disabled:opacity-60 ${
              isLight
                ? "bg-slate-50 border-slate-300 text-slate-900"
                : "bg-[#111315] border-gray-700 text-white"
            }`}
          />
        </div>
      </div>

      {statusMessage && (
        <div
          className={`rounded-lg p-3 text-xs flex items-center gap-2 border ${
            statusMessage.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-600"
              : "bg-red-500/10 border-red-500/30 text-red-500"
          }`}
        >
          {statusMessage.type === "success" ? (
            <Check size={14} className="shrink-0" />
          ) : (
            <AlertTriangle size={14} className="shrink-0" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      {isAdmin && (
        <div className="flex items-center justify-between gap-3">
          <button
            type="submit"
            disabled={saving}
            style={{ backgroundColor: brandColor }}
            className="text-white text-xs font-semibold px-5 py-2.5 rounded-lg transition-opacity hover:opacity-90 cursor-pointer disabled:opacity-50"
          >
            {saving ? "Saving & Disabling Twilio Voice..." : "Save SMS Number"}
          </button>
          <span className={`text-[11px] ${isLight ? "text-slate-400" : "text-gray-500"}`}>
            Automatically unbinds legacy Twilio Voice so AI Call Center handles all voice calls
          </span>
        </div>
      )}
    </form>
  );
}
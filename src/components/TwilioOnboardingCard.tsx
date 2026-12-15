"use client";

import React, { useEffect, useState } from "react";
import { PhoneCall, Check, AlertTriangle } from "lucide-react";
import { createClient } from "../lib/supabase/client";

const VOICE_OPTIONS = [
  {
    label: "Mark — Natural Male (ElevenLabs)",
    ttsProvider: "ElevenLabs",
    voiceId: "UgBBYS2sOqTuMpoF3BR0",
  },
  {
    label: "Jack John — Support Male (ElevenLabs)",
    ttsProvider: "ElevenLabs",
    voiceId: "7EzWGsX10sAS4c9m9cPf",
  },
  {
    label: "Gregory — Neural Male (Amazon)",
    ttsProvider: "Amazon",
    voiceId: "Gregory-Neural",
  },
  {
    label: "Joanna — Neural Female (Amazon)",
    ttsProvider: "Amazon",
    voiceId: "Joanna-Neural",
  },
];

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
  const [greetingMessage, setGreetingMessage] = useState(
    "Hello, thanks for calling Opper Reach. How can I help you today?"
  );
  const [selectedVoiceKey, setSelectedVoiceKey] = useState(
    "ElevenLabs:UgBBYS2sOqTuMpoF3BR0"
  );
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

      const { data: settings } = await supabase
        .from("tenant_voice_settings")
        .select("*")
        .eq("tenant_id", activeTenantId)
        .maybeSingle();

      if (settings) {
        setAccountSid(settings.twilio_account_sid || "");
        setAuthToken(settings.twilio_auth_token || "");
        setPhoneNumber(settings.twilio_phone_number || "");
        if (settings.twilio_phone_number) setIsConnected(true);
        if (settings.greeting_message) {
          setGreetingMessage(settings.greeting_message);
        }
        if (settings.tts_provider && settings.voice_id) {
          setSelectedVoiceKey(`${settings.tts_provider}:${settings.voice_id}`);
        }
      }
    }

    loadExistingSettings();
  }, [tenantId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin) return;
    setSaving(true);
    setStatusMessage(null);

    const [ttsProvider, voiceId] = selectedVoiceKey.split(":");

    const { data, error } = await supabase.functions.invoke(
      "save-twilio-settings",
      {
        body: {
          tenant_id: tenantId,
          twilio_account_sid: accountSid,
          twilio_auth_token: authToken,
          twilio_phone_number: phoneNumber,
          greeting_message: greetingMessage,
          tts_provider: ttsProvider,
          voice_id: voiceId,
        },
      }
    );

    setSaving(false);

    if (error || data?.error) {
      setStatusMessage({
        type: "error",
        text: data?.error || error?.message || "Failed to connect Twilio.",
      });
      return;
    }

    setIsConnected(true);
    setStatusMessage({
      type: "success",
      text: `Connected ${data.phone_number} and configured the inbound AI voice webhook automatically!`,
    });
  }

  const isLight = themeMode === "light";

  return (
    <form
      onSubmit={handleSubmit}
      className={`rounded-xl border p-6 space-y-5 ${
        isLight
          ? "bg-white border-gray-200 text-gray-900"
          : "bg-[#24282B] border-gray-800 text-white"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <PhoneCall size={18} style={{ color: brandColor }} />
          <div>
            <h2 className="text-base font-medium">
              Twilio AI Voice Concierge & Self-Serve Number Setup
            </h2>
            <p className="text-xs text-gray-400">
              Connect your team&apos;s Twilio number to automate 24/7 inbound AI lead qualification, scoring, and priority tasks
            </p>
          </div>
        </div>
        <span
          className={`text-[11px] px-2.5 py-1 rounded-full font-medium border ${
            isConnected
              ? "bg-green-500/15 border-green-500/30 text-green-400"
              : "bg-gray-800 border-gray-700 text-gray-400"
          }`}
        >
          {isConnected ? `Connected: ${phoneNumber}` : "Not Connected"}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs text-gray-400 mb-1.5">
            Twilio Account SID
          </label>
          <input
            type="text"
            required
            disabled={!isAdmin}
            placeholder="ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
            value={accountSid}
            onChange={(e) => setAccountSid(e.target.value)}
            className={`w-full rounded-lg border px-3 py-2 text-xs outline-none focus:border-green-500 disabled:opacity-60 ${
              isLight
                ? "bg-gray-50 border-gray-300 text-gray-900"
                : "bg-[#111315] border-gray-700 text-white"
            }`}
          />
        </div>

        <div>
          <label className="block text-xs text-gray-400 mb-1.5">
            Twilio Auth Token
          </label>
          <input
            type="password"
            required
            disabled={!isAdmin}
            placeholder="Your Twilio Auth Token"
            value={authToken}
            onChange={(e) => setAuthToken(e.target.value)}
            className={`w-full rounded-lg border px-3 py-2 text-xs outline-none focus:border-green-500 disabled:opacity-60 ${
              isLight
                ? "bg-gray-50 border-gray-300 text-gray-900"
                : "bg-[#111315] border-gray-700 text-white"
            }`}
          />
        </div>

        <div>
          <label className="block text-xs text-gray-400 mb-1.5">
            Twilio Phone Number
          </label>
          <input
            type="tel"
            required
            disabled={!isAdmin}
            placeholder="+19045670787"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
            className={`w-full rounded-lg border px-3 py-2 text-xs outline-none focus:border-green-500 disabled:opacity-60 ${
              isLight
                ? "bg-gray-50 border-gray-300 text-gray-900"
                : "bg-[#111315] border-gray-700 text-white"
            }`}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs text-gray-400 mb-1.5">AI Voice</label>
          <select
            disabled={!isAdmin}
            value={selectedVoiceKey}
            onChange={(e) => setSelectedVoiceKey(e.target.value)}
            className={`w-full rounded-lg border px-3 py-2 text-xs outline-none focus:border-green-500 cursor-pointer disabled:opacity-60 ${
              isLight
                ? "bg-gray-50 border-gray-300 text-gray-900"
                : "bg-[#111315] border-gray-700 text-gray-200"
            }`}
          >
            {VOICE_OPTIONS.map((v) => (
              <option
                key={`${v.ttsProvider}:${v.voiceId}`}
                value={`${v.ttsProvider}:${v.voiceId}`}
              >
                {v.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs text-gray-400 mb-1.5">
            Inbound Call Opening Greeting
          </label>
          <input
            type="text"
            required
            disabled={!isAdmin}
            value={greetingMessage}
            onChange={(e) => setGreetingMessage(e.target.value)}
            className={`w-full rounded-lg border px-3 py-2 text-xs outline-none focus:border-green-500 disabled:opacity-60 ${
              isLight
                ? "bg-gray-50 border-gray-300 text-gray-900"
                : "bg-[#111315] border-gray-700 text-white"
            }`}
          />
        </div>
      </div>

      {statusMessage && (
        <div
          className={`rounded-lg p-3 text-xs flex items-center gap-2 border ${
            statusMessage.type === "success"
              ? "bg-green-500/10 border-green-500/30 text-green-400"
              : "bg-red-500/10 border-red-500/30 text-red-400"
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
            className="text-black text-xs font-semibold px-5 py-2.5 rounded-lg transition-opacity hover:opacity-90 cursor-pointer disabled:opacity-50"
          >
            {saving ? "Connecting & Configuring Webhook..." : "Connect & Configure Twilio"}
          </button>
          <span className="text-[11px] text-gray-500">
            Automatically sets your Twilio number&apos;s inbound Voice URL
          </span>
        </div>
      )}
    </form>
  );
}
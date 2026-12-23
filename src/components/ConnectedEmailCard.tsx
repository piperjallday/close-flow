"use client";

import { useState, useEffect, useMemo } from "react";
import {
  Mail,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Trash2,
  ShieldCheck,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type EmailProviderPreset = "gmail" | "outlook" | "custom";

const PROVIDER_PRESETS: Record<
  EmailProviderPreset,
  { label: string; host: string; port: number; helper: string }
> = {
  gmail: {
    label: "Gmail / Google Workspace",
    host: "smtp.gmail.com",
    port: 465,
    helper:
      "Use your Gmail address and a 16-character Google App Password (myaccount.google.com -> Security -> App Passwords).",
  },
  outlook: {
    label: "Outlook / Microsoft 365",
    host: "smtp.office365.com",
    port: 587,
    helper:
      "Use your Microsoft 365 / Outlook email and password (or App Password if 2FA is enabled).",
  },
  custom: {
    label: "Brokerage / Custom SMTP",
    host: "",
    port: 587,
    helper:
      "Enter your brokerage or domain SMTP host (e.g. mail.yourbrokerage.com), port (465 or 587), and mailbox password.",
  },
};

export default function ConnectedEmailCard({
  tenantId,
  isAdmin = true,
  themeMode = "dark",
  brandColor = "#22c55e",
  defaultFromName = "",
  defaultEmail = "",
}: {
  tenantId: string;
  isAdmin?: boolean;
  themeMode?: string;
  brandColor?: string;
  defaultFromName?: string;
  defaultEmail?: string;
}) {
  const supabase = useMemo(() => createClient(), []);
  const isLight = themeMode === "light";

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [provider, setProvider] = useState<EmailProviderPreset>("gmail");
  const [fromName, setFromName] = useState(defaultFromName);
  const [email, setEmail] = useState(defaultEmail);
  const [appPassword, setAppPassword] = useState("");
  const [smtpHost, setSmtpHost] = useState("smtp.gmail.com");
  const [smtpPort, setSmtpPort] = useState(465);
  const [connectedEmail, setConnectedEmail] = useState<string>("");
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!tenantId) {
      setLoading(false);
      return;
    }
    supabase
      .from("tenants")
      .select("mainline_config")
      .eq("id", tenantId)
      .maybeSingle()
      .then(({ data }) => {
        const saved = data?.mainline_config?.connected_email;
        if (saved && saved.email) {
          setConnectedEmail(saved.email);
          setEmail(saved.email);
          setFromName(saved.from_name || defaultFromName);
          setProvider(saved.provider || "gmail");
          setSmtpHost(saved.smtp_host || "smtp.gmail.com");
          setSmtpPort(Number(saved.smtp_port || 465));
          if (saved.has_password) {
            setAppPassword("••••••••••••••••");
          }
        }
        setLoading(false);
      });
  }, [supabase, tenantId, defaultFromName]);

  const handleProviderChange = (next: EmailProviderPreset) => {
    setProvider(next);
    const preset = PROVIDER_PRESETS[next];
    if (preset.host) setSmtpHost(preset.host);
    setSmtpPort(preset.port);
  };

  const handleSaveMailbox = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenantId || !isAdmin) return;
    setErrorMsg("");
    setStatusMsg("");

    const cleanEmail = email.trim().toLowerCase();
    const cleanHost = smtpHost.trim();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      setErrorMsg("Please enter a valid outreach email address.");
      return;
    }
    if (!cleanHost) {
      setErrorMsg("SMTP host is required (e.g. smtp.gmail.com).");
      return;
    }
    if (!appPassword.trim()) {
      setErrorMsg("Please enter your mailbox password or App Password.");
      return;
    }

    setSaving(true);
    try {
      const { data: current } = await supabase
        .from("tenants")
        .select("mainline_config")
        .eq("id", tenantId)
        .maybeSingle();

      const existingSaved = current?.mainline_config?.connected_email || {};
      const passwordToStore =
        appPassword === "••••••••••••••••"
          ? existingSaved.app_password || ""
          : appPassword.trim();

      const nextConnected = {
        provider,
        email: cleanEmail,
        from_name: fromName.trim() || defaultFromName || cleanEmail,
        smtp_host: cleanHost,
        smtp_port: Number(smtpPort) || 587,
        app_password: passwordToStore,
        has_password: Boolean(passwordToStore),
        connected_at: new Date().toISOString(),
      };

      const nextMainline = {
        ...(current?.mainline_config || {}),
        connected_email: nextConnected,
      };

      const { error } = await supabase
        .from("tenants")
        .update({ mainline_config: nextMainline })
        .eq("id", tenantId);

      if (error) throw error;

      setConnectedEmail(cleanEmail);
      setAppPassword("••••••••••••••••");
      setStatusMsg(
        `Connected ${cleanEmail}! All lead drips & CSV revival emails will send from your own mailbox.`
      );
      setTimeout(() => setStatusMsg(""), 5000);
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not save connected mailbox.");
    } finally {
      setSaving(false);
    }
  };

  const handleDisconnect = async () => {
    if (!tenantId || !isAdmin) return;
    setSaving(true);
    try {
      const { data: current } = await supabase
        .from("tenants")
        .select("mainline_config")
        .eq("id", tenantId)
        .maybeSingle();

      const nextMainline = {
        ...(current?.mainline_config || {}),
        connected_email: null,
      };

      await supabase
        .from("tenants")
        .update({ mainline_config: nextMainline })
        .eq("id", tenantId);

      setConnectedEmail("");
      setAppPassword("");
      setStatusMsg("Outreach mailbox disconnected.");
    } finally {
      setSaving(false);
    }
  };

  const cardSurface = isLight
    ? "bg-white border-slate-200 text-slate-900 shadow-xs"
    : "bg-[#24282B] border-gray-800 text-white";
  const subSurface = isLight
    ? "bg-slate-50 border-slate-200 text-slate-900"
    : "bg-[#1A1D1F] border-gray-800 text-white";
  const inputSurface = isLight
    ? "bg-white border-slate-300 text-slate-900"
    : "bg-[#111315] border-gray-700 text-white";

  return (
    <div className={`border rounded-xl p-6 space-y-4 ${cardSurface}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Mail size={19} style={{ color: brandColor }} className="mt-0.5" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold">
                Connect Your Outreach Email (Gmail, Outlook, or Brokerage SMTP)
              </h2>
              {connectedEmail ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                  <CheckCircle2 size={11} />
                  Connected: {connectedEmail}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-400 border border-amber-500/30">
                  <AlertTriangle size={11} />
                  Required for Lead Drips &amp; CSV Email Revival
                </span>
              )}
            </div>
            <p className="text-xs text-gray-400 mt-0.5">
              Connect your own mailbox so buyers and sellers receive emails
              directly from you (and replies go straight to your inbox).
              OperReach system alerts remain separate.
            </p>
          </div>
        </div>

        {connectedEmail && isAdmin && (
          <button
            type="button"
            disabled={saving}
            onClick={handleDisconnect}
            className="inline-flex items-center gap-1 text-xs text-gray-400 hover:text-red-400 cursor-pointer"
          >
            <Trash2 size={13} />
            <span>Disconnect</span>
          </button>
        )}
      </div>

      {!loading && (
        <form onSubmit={handleSaveMailbox} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(["gmail", "outlook", "custom"] as EmailProviderPreset[]).map(
              (key) => {
                const active = provider === key;
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={!isAdmin}
                    onClick={() => handleProviderChange(key)}
                    className={`p-2.5 rounded-lg border text-left font-semibold cursor-pointer transition ${
                      active
                        ? "border-emerald-500 bg-emerald-500/15 text-emerald-400"
                        : `${subSurface} opacity-80 hover:opacity-100`
                    }`}
                  >
                    {PROVIDER_PRESETS[key].label}
                  </button>
                );
              }
            )}
          </div>

          <p className="text-[11px] text-gray-400 flex items-center gap-1.5">
            <ShieldCheck size={13} className="text-emerald-400 shrink-0" />
            <span>{PROVIDER_PRESETS[provider].helper}</span>
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-gray-400 mb-1">
                Sender Display Name
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                value={fromName}
                onChange={(e) => setFromName(e.target.value)}
                placeholder="e.g. Frankie Guerrido • RE/MAX Specialists"
                className={`w-full border rounded-lg px-3 py-2 text-xs outline-none ${inputSurface}`}
              />
            </div>
            <div>
              <label className="block text-gray-400 mb-1">
                Your Email Address *
              </label>
              <input
                type="email"
                required
                disabled={!isAdmin}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@gmail.com or you@brokerage.com"
                className={`w-full border rounded-lg px-3 py-2 text-xs outline-none ${inputSurface}`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-gray-400 mb-1">
                App Password / SMTP Password *
              </label>
              <input
                type="password"
                required
                disabled={!isAdmin}
                value={appPassword}
                onChange={(e) => setAppPassword(e.target.value)}
                placeholder="16-char Google App Password or mailbox password"
                className={`w-full border rounded-lg px-3 py-2 text-xs outline-none ${inputSurface}`}
              />
            </div>
            <div>
              <label className="block text-gray-400 mb-1">SMTP Host *</label>
              <input
                type="text"
                required
                disabled={!isAdmin}
                value={smtpHost}
                onChange={(e) => setSmtpHost(e.target.value)}
                placeholder="smtp.gmail.com"
                className={`w-full border rounded-lg px-3 py-2 text-xs outline-none ${inputSurface}`}
              />
            </div>
            <div>
              <label className="block text-gray-400 mb-1">Port *</label>
              <input
                type="number"
                required
                disabled={!isAdmin}
                value={smtpPort}
                onChange={(e) => setSmtpPort(Number(e.target.value) || 587)}
                placeholder="465"
                className={`w-full border rounded-lg px-3 py-2 text-xs outline-none ${inputSurface}`}
              />
            </div>
          </div>

          {errorMsg && (
            <div className="bg-red-500/15 border border-red-500/40 text-red-400 px-3 py-2 rounded-lg">
              {errorMsg}
            </div>
          )}
          {statusMsg && (
            <div className="bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 px-3 py-2 rounded-lg flex items-center gap-2 font-medium">
              <CheckCircle2 size={14} />
              <span>{statusMsg}</span>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!isAdmin || saving}
              style={{ backgroundColor: brandColor }}
              className="px-5 py-2 rounded-lg text-white font-semibold text-xs inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer disabled:opacity-50"
            >
              {saving && <Loader2 size={13} className="animate-spin" />}
              <span>
                {saving
                  ? "Saving Mailbox..."
                  : connectedEmail
                  ? "Update Connected Mailbox"
                  : "Connect Outreach Email"}
              </span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
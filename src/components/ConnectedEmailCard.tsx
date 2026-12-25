"use client";

import { useState, useEffect, useMemo } from "react";
import {
  Mail,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Trash2,
  ChevronDown,
  ChevronUp,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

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
  const [showCustomSmtp, setShowCustomSmtp] = useState(false);

  const [fromName, setFromName] = useState(defaultFromName);
  const [email, setEmail] = useState(defaultEmail);
  const [appPassword, setAppPassword] = useState("");
  const [smtpHost, setSmtpHost] = useState("");
  const [smtpPort, setSmtpPort] = useState(587);

  const [connectedEmail, setConnectedEmail] = useState<string>("");
  const [connectedProvider, setConnectedProvider] = useState<string>("");
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const connected = sp.get("email_connected");
      const setupHint = sp.get("email_setup");
      if (connected) {
        setStatusMsg(
          `Connected ${connected}! Your lead drips & follow-ups will send directly from your inbox.`
        );
      } else if (setupHint === "outlook") {
        setErrorMsg(
          "To enable 1-click Microsoft Outlook sign-in, add MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET in Vercel Environment Variables (Redirect URI: https://operreach.com/api/email/outlook/callback) — or use Brokerage / Custom Email below."
        );
      } else if (setupHint === "google") {
        setErrorMsg(
          "To enable 1-click Google Gmail sign-in, add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Vercel Environment Variables (Redirect URI: https://operreach.com/api/email/google/callback) — or use Brokerage / Custom Email below."
        );
      }
    }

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
          setConnectedProvider(saved.provider || "custom");
          setEmail(saved.email);
          setFromName(saved.from_name || defaultFromName);
          setSmtpHost(saved.smtp_host || "");
          setSmtpPort(Number(saved.smtp_port || 587));
          if (saved.has_password) {
            setAppPassword("••••••••••••••••");
          }
        }
        setLoading(false);
      });
  }, [supabase, tenantId, defaultFromName]);

  const handleSaveCustomSmtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenantId || !isAdmin) return;
    setErrorMsg("");
    setStatusMsg("");

    const cleanEmail = email.trim().toLowerCase();
    const cleanHost = smtpHost.trim();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      setErrorMsg("Please enter a valid brokerage email address.");
      return;
    }
    if (!cleanHost) {
      setErrorMsg("SMTP host is required (e.g. mail.yourbrokerage.com).");
      return;
    }
    if (!appPassword.trim()) {
      setErrorMsg("Please enter your mailbox password.");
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
        provider: "custom",
        email: cleanEmail,
        from_name: fromName.trim() || defaultFromName || cleanEmail,
        smtp_host: cleanHost,
        smtp_port: Number(smtpPort) || 587,
        app_password: passwordToStore,
        has_password: Boolean(passwordToStore),
        connected_at: new Date().toISOString(),
      };

      const { error } = await supabase
        .from("tenants")
        .update({
          mainline_config: {
            ...(current?.mainline_config || {}),
            connected_email: nextConnected,
          },
        })
        .eq("id", tenantId);

      if (error) throw error;

      setConnectedEmail(cleanEmail);
      setConnectedProvider("custom");
      setAppPassword("••••••••••••••••");
      setShowCustomSmtp(false);
      setStatusMsg(`Connected ${cleanEmail}!`);
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not save brokerage mailbox.");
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

      await supabase
        .from("tenants")
        .update({
          mainline_config: {
            ...(current?.mainline_config || {}),
            connected_email: null,
          },
        })
        .eq("id", tenantId);

      setConnectedEmail("");
      setConnectedProvider("");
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
                Connect Your Outreach Email
              </h2>
              {connectedEmail ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                  <CheckCircle2 size={11} />
                  Connected: {connectedEmail}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-400 border border-amber-500/30">
                  <AlertTriangle size={11} />
                  Connect to Enable Lead Email Drips
                </span>
              )}
            </div>
            <p className="text-xs text-gray-400 mt-0.5">
              Click once to sign in with Outlook or Gmail so buyers and sellers
              receive emails directly from your inbox.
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

      {errorMsg && (
        <div className="bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs px-3.5 py-2.5 rounded-lg flex items-start justify-between gap-2">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg("")}
            className="text-amber-200 hover:text-white cursor-pointer shrink-0"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {statusMsg && (
        <div className="bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs px-3.5 py-2.5 rounded-lg flex items-center justify-between gap-2 font-medium">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={14} className="shrink-0" />
            <span>{statusMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMsg("")}
            className="text-emerald-200 hover:text-white cursor-pointer shrink-0"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {!loading && (
        <div className="space-y-3 text-xs">
          {/* 1-Click OAuth Login Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <a
              href={`/api/email/outlook/connect?tenantId=${encodeURIComponent(
                tenantId
              )}`}
              className={`py-3 px-4 rounded-xl border font-semibold flex items-center justify-center gap-2.5 transition ${
                connectedProvider === "outlook"
                  ? "bg-blue-600/20 border-blue-500 text-blue-300"
                  : "bg-[#0078D4] hover:bg-[#006CBE] border-transparent text-white shadow-xs"
              }`}
            >
              <Mail size={15} />
              <span>
                {connectedProvider === "outlook"
                  ? `Outlook Connected (${connectedEmail})`
                  : "Sign in with Microsoft Outlook / 365"}
              </span>
            </a>

            <a
              href={`/api/email/google/connect?tenantId=${encodeURIComponent(
                tenantId
              )}`}
              className={`py-3 px-4 rounded-xl border font-semibold flex items-center justify-center gap-2.5 transition ${
                connectedProvider === "google"
                  ? "bg-emerald-600/20 border-emerald-500 text-emerald-300"
                  : `${subSurface} hover:border-gray-500`
              }`}
            >
              <Mail size={15} className="text-red-400" />
              <span>
                {connectedProvider === "google"
                  ? `Gmail Connected (${connectedEmail})`
                  : "Sign in with Google / Gmail"}
              </span>
            </a>
          </div>

          {/* Expandable Brokerage / Custom Domain Email Option */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowCustomSmtp((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs text-gray-400 hover:text-white cursor-pointer font-medium"
            >
              {showCustomSmtp ? (
                <ChevronUp size={14} />
              ) : (
                <ChevronDown size={14} />
              )}
              <span>
                {connectedProvider === "custom"
                  ? `Brokerage / Custom SMTP Connected (${connectedEmail}) — Edit`
                  : "Or connect a Brokerage / Custom Domain Email (SMTP)"}
              </span>
            </button>

            {showCustomSmtp && (
              <form
                onSubmit={handleSaveCustomSmtp}
                className={`mt-3 p-4 rounded-xl border space-y-3 ${subSurface}`}
              >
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
                      Brokerage Email Address *
                    </label>
                    <input
                      type="email"
                      required
                      disabled={!isAdmin}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@yourbrokerage.com"
                      className={`w-full border rounded-lg px-3 py-2 text-xs outline-none ${inputSurface}`}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-gray-400 mb-1">
                      Mailbox Password *
                    </label>
                    <input
                      type="password"
                      required
                      disabled={!isAdmin}
                      value={appPassword}
                      onChange={(e) => setAppPassword(e.target.value)}
                      placeholder="Email password"
                      className={`w-full border rounded-lg px-3 py-2 text-xs outline-none ${inputSurface}`}
                    />
                  </div>
                  <div>
                    <label className="block text-gray-400 mb-1">
                      SMTP Host *
                    </label>
                    <input
                      type="text"
                      required
                      disabled={!isAdmin}
                      value={smtpHost}
                      onChange={(e) => setSmtpHost(e.target.value)}
                      placeholder="mail.yourbrokerage.com"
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
                      onChange={(e) =>
                        setSmtpPort(Number(e.target.value) || 587)
                      }
                      placeholder="587"
                      className={`w-full border rounded-lg px-3 py-2 text-xs outline-none ${inputSurface}`}
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={!isAdmin || saving}
                    style={{ backgroundColor: brandColor }}
                    className="px-4 py-2 rounded-lg text-white font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {saving && <Loader2 size={13} className="animate-spin" />}
                    <span>Save Brokerage Email</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
"use client";

import { useState, useMemo, useEffect } from "react";
import { Mail, Copy, CheckCircle2, Code2, Sparkles } from "lucide-react";

interface EmailSignatureGeneratorCardProps {
  tenantId: string;
  themeMode?: string;
  brandColor?: string;
  defaultName?: string;
  defaultTitle?: string;
  defaultBrokerage?: string;
  defaultLogoUrl?: string;
  defaultPhone?: string;
  defaultEmail?: string;
  defaultWebsite?: string;
  defaultHeadshotUrl?: string;
}

export default function EmailSignatureGeneratorCard({
  tenantId,
  themeMode = "dark",
  brandColor = "#22c55e",
  defaultName = "Frankie Guerrido",
  defaultTitle = "Licensed Real Estate Advisor",
  defaultBrokerage = "RE/MAX Specialists",
  defaultLogoUrl = "",
  defaultPhone = "(904) 746-4643",
  defaultEmail = "",
  defaultWebsite = "",
  defaultHeadshotUrl = "",
}: EmailSignatureGeneratorCardProps) {
  const [fullName, setFullName] = useState(defaultName);
  const [title, setTitle] = useState(defaultTitle);
  const [brokerage, setBrokerage] = useState(defaultBrokerage);
  const [phone, setPhone] = useState(defaultPhone);
  const [email, setEmail] = useState(defaultEmail);
  const [headshotUrl, setHeadshotUrl] = useState(defaultHeadshotUrl);
  const [logoUrl, setLogoUrl] = useState(defaultLogoUrl);
  const [accentColor, setAccentColor] = useState(brandColor || "#10b981");
  const [ctaText, setCtaText] = useState(
    "Curious what your home could sell for right now? Get a Free Instant Valuation →"
  );
  const [copiedRich, setCopiedRich] = useState(false);
  const [copiedHtml, setCopiedHtml] = useState(false);

  // Sync live updates when user edits Workspace Profile above
  useEffect(() => {
    if (defaultName.trim()) setFullName(defaultName);
  }, [defaultName]);

  useEffect(() => {
    if (defaultBrokerage.trim()) setBrokerage(defaultBrokerage);
  }, [defaultBrokerage]);

  useEffect(() => {
    if (defaultLogoUrl.trim()) setLogoUrl(defaultLogoUrl);
  }, [defaultLogoUrl]);

  useEffect(() => {
    if (brandColor) setAccentColor(brandColor);
  }, [brandColor]);

  const isLight = themeMode === "light";
  const cardSurface = isLight
    ? "bg-white border-slate-200 text-slate-900 shadow-xs"
    : "bg-[#24282B] border-gray-800 text-white";
  const inputSurface = isLight
    ? "bg-white border-slate-300 text-slate-900"
    : "bg-[#111315] border-gray-700 text-white";

  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://operreach.com";

  const valuationUrl = useMemo(() => {
    const base = defaultWebsite?.trim() || origin;
    return tenantId
      ? `${base.replace(/\/$/, "")}/valuation/${tenantId}?utm_source=email_signature`
      : `${base.replace(/\/$/, "")}`;
  }, [defaultWebsite, origin, tenantId]);

  const signatureHtml = useMemo(() => {
    const cleanPhoneHref = phone.replace(/[^\d+]/g, "");
    const avatarBlock = headshotUrl.trim()
      ? `<td style="padding-right:14px;vertical-align:top;">
           <img src="${headshotUrl.trim()}" alt="${fullName}" width="64" height="64" style="border-radius:50%;object-fit:cover;display:block;border:2px solid ${accentColor};" />
         </td>`
      : "";

    const logoBlock = logoUrl.trim()
      ? `<div style="margin-top:8px;">
           <img src="${logoUrl.trim()}" alt="${brokerage}" height="26" style="max-height:26px;width:auto;display:block;object-fit:contain;" />
         </div>`
      : "";

    return `<table cellpadding="0" cellspacing="0" border="0" style="font-family:Arial,Helvetica,sans-serif;color:#1f2937;line-height:1.45;max-width:520px;">
  <tr>
    ${avatarBlock}
    <td style="border-left:3px solid ${accentColor};padding-left:14px;vertical-align:top;">
      <div style="font-size:16px;font-weight:700;color:#111827;">${fullName}</div>
      <div style="font-size:12px;color:#4b5563;margin-top:1px;">${title} • <strong>${brokerage}</strong></div>
      <div style="font-size:12px;color:#374151;margin-top:6px;">
        ${
          phone
            ? `<a href="tel:${cleanPhoneHref}" style="color:#111827;text-decoration:none;font-weight:600;">${phone}</a>`
            : ""
        }${phone && email ? " &nbsp;|&nbsp; " : ""}${
          email
            ? `<a href="mailto:${email}" style="color:#374151;text-decoration:none;">${email}</a>`
            : ""
        }
      </div>
      ${logoBlock}
      <div style="margin-top:10px;">
        <a href="${valuationUrl}" target="_blank" rel="noreferrer" style="display:inline-block;padding:7px 12px;background-color:${accentColor};color:#ffffff;font-size:12px;font-weight:700;text-decoration:none;border-radius:6px;">
          ${ctaText}
        </a>
      </div>
    </td>
  </tr>
</table>`;
  }, [
    accentColor,
    brokerage,
    ctaText,
    email,
    fullName,
    headshotUrl,
    logoUrl,
    phone,
    title,
    valuationUrl,
  ]);

  const handleCopyRichSignature = async () => {
    try {
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        const htmlBlob = new Blob([signatureHtml], { type: "text/html" });
        const textBlob = new Blob(
          [`${fullName} | ${title} - ${brokerage}\n${phone}\n${valuationUrl}`],
          { type: "text/plain" }
        );
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/html": htmlBlob,
            "text/plain": textBlob,
          }),
        ]);
      } else {
        await navigator.clipboard.writeText(signatureHtml);
      }
      setCopiedRich(true);
      setTimeout(() => setCopiedRich(false), 2500);
    } catch {
      await navigator.clipboard.writeText(signatureHtml);
      setCopiedRich(true);
      setTimeout(() => setCopiedRich(false), 2500);
    }
  };

  const handleCopyRawHtml = async () => {
    await navigator.clipboard.writeText(signatureHtml);
    setCopiedHtml(true);
    setTimeout(() => setCopiedHtml(false), 2500);
  };

  return (
    <div className={`border rounded-xl p-6 space-y-5 ${cardSurface}`}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-500/20 pb-4">
        <div className="flex items-center gap-2.5">
          <Mail size={18} style={{ color: accentColor }} />
          <div>
            <h2 className="text-base font-medium">
              Lead-Gen Email Signature Generator
            </h2>
            <p className="text-xs text-gray-400">
              Turn every daily Gmail, Outlook, or Apple Mail reply into an automatic Seller Valuation lead capture funnel
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
          <Sparkles size={12} /> Auto-Links to Your Seller Funnel
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
        {/* Left: Customization Inputs */}
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-gray-400 mb-1">Agent Name</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className={`w-full border rounded-lg px-3 py-2 outline-none ${inputSurface}`}
              />
            </div>
            <div>
              <label className="block text-gray-400 mb-1">Title / Role</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={`w-full border rounded-lg px-3 py-2 outline-none ${inputSurface}`}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-gray-400 mb-1">Brokerage</label>
              <input
                type="text"
                value={brokerage}
                onChange={(e) => setBrokerage(e.target.value)}
                className={`w-full border rounded-lg px-3 py-2 outline-none ${inputSurface}`}
              />
            </div>
            <div>
              <label className="block text-gray-400 mb-1">
                Direct / AI Phone Line
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className={`w-full border rounded-lg px-3 py-2 outline-none ${inputSurface}`}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-gray-400 mb-1">Email Address</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@brokerage.com"
                className={`w-full border rounded-lg px-3 py-2 outline-none ${inputSurface}`}
              />
            </div>
            <div>
              <label className="block text-gray-400 mb-1">
                Headshot URL (Optional)
              </label>
              <input
                type="url"
                value={headshotUrl}
                onChange={(e) => setHeadshotUrl(e.target.value)}
                placeholder="https://..."
                className={`w-full border rounded-lg px-3 py-2 outline-none ${inputSurface}`}
              />
            </div>
          </div>

          <div className="grid grid-cols-4 gap-3">
            <div className="col-span-3">
              <label className="block text-gray-400 mb-1">
                Lead Capture Button Text
              </label>
              <input
                type="text"
                value={ctaText}
                onChange={(e) => setCtaText(e.target.value)}
                className={`w-full border rounded-lg px-3 py-2 outline-none ${inputSurface}`}
              />
            </div>
            <div>
              <label className="block text-gray-400 mb-1">Button Color</label>
              <input
                type="color"
                value={accentColor}
                onChange={(e) => setAccentColor(e.target.value)}
                className={`w-full h-9 border rounded-lg p-1 cursor-pointer ${inputSurface}`}
              />
            </div>
          </div>
        </div>

        {/* Right: Live Light-Mode Email Client Preview + Copy Actions */}
        <div className="flex flex-col justify-between space-y-4">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-gray-400 font-semibold mb-2">
              Live Gmail / Outlook Preview
            </div>
            <div className="bg-white rounded-xl p-5 border border-gray-300 shadow-inner overflow-x-auto">
              <div dangerouslySetInnerHTML={{ __html: signatureHtml }} />
            </div>
            <div className="text-[11px] text-gray-400 mt-2 truncate">
              Funnel Link:{" "}
              <span style={{ color: accentColor }} className="font-medium">
                {valuationUrl}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopyRichSignature}
              style={{ backgroundColor: accentColor }}
              className="flex-1 py-2.5 px-4 rounded-lg hover:opacity-90 text-white font-semibold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              {copiedRich ? (
                <>
                  <CheckCircle2 size={14} />
                  <span>Copied! Paste into Gmail / Outlook</span>
                </>
              ) : (
                <>
                  <Copy size={14} />
                  <span>Copy Signature (Gmail / Outlook)</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleCopyRawHtml}
              className={`py-2.5 px-3.5 rounded-lg border font-medium text-xs inline-flex items-center gap-1.5 cursor-pointer transition hover:opacity-90 ${inputSurface}`}
            >
              {copiedHtml ? (
                <>
                  <CheckCircle2 size={14} className="text-emerald-500" />
                  <span>HTML Copied!</span>
                </>
              ) : (
                <>
                  <Code2 size={14} />
                  <span>Copy HTML</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
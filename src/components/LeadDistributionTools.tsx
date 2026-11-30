"use client";

import { useState, useEffect } from "react";
import { Code2, QrCode, Webhook, Copy, Check, Printer } from "lucide-react";

export default function LeadDistributionTools({
  tenantId,
  themeMode = "dark",
  brandColor = "#22c55e",
}: {
  tenantId: string;
  themeMode?: string;
  brandColor?: string;
}) {
  const isLight = themeMode === "light";
  const [origin, setOrigin] = useState("https://operreach.com");
  const [qrSource, setQrSource] = useState("open-house");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  const embedUrl = `${origin}/embed?source=website-embed`;
  const iframeSnippet = `<iframe src="${embedUrl}" width="100%" height="580" style="border:0;border-radius:16px;max-width:520px;" loading="lazy"></iframe>`;
  const qrTargetUrl = `${origin}/capture?source=${encodeURIComponent(qrSource.trim() || "open-house")}`;
  const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(qrTargetUrl)}`;
  const webhookUrl = `${origin}/api/webhooks/leads/${tenantId || "YOUR_TENANT_ID"}`;

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handlePrintQr = () => {
    const win = window.open("", "_blank", "width=500,height=650");
    if (!win) return;
    win.document.write(`
      <html>
        <head><title>OperReach Open House QR</title></head>
        <body style="font-family:Arial,sans-serif;text-align:center;padding:40px;">
          <h2 style="margin-bottom:8px;">Scan for Instant Property Info &amp; Tour Times</h2>
          <p style="color:#555;margin-bottom:24px;">Source: ${qrSource || "open-house"}</p>
          <img src="${qrImageUrl}" width="260" height="260" style="border:12px solid #f3f4f6;border-radius:16px;" />
          <p style="margin-top:20px;font-size:12px;color:#666;">${qrTargetUrl}</p>
          <script>window.onload = () => window.print();</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  const cardClass = isLight
    ? "bg-white border border-gray-200 shadow-xs"
    : "bg-[#24282B] border border-gray-800";
  const dividerClass = isLight ? "border-gray-200" : "border-gray-800";
  const titleClass = isLight ? "text-gray-900" : "text-white";
  const subClass = isLight ? "text-gray-500" : "text-gray-400";
  const labelClass = isLight ? "text-gray-800" : "text-gray-200";
  const codeBoxClass = isLight
    ? "bg-gray-50 border border-gray-200 text-gray-800"
    : "bg-[#111315] border border-gray-800 text-gray-300";
  const inputClass = isLight
    ? "w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-xs text-gray-900 outline-none focus:border-gray-400"
    : "w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-gray-500";
  const secondaryBtnClass = isLight
    ? "px-3 py-2 rounded-lg bg-gray-100 border border-gray-200 hover:bg-gray-200 text-gray-700 text-xs inline-flex items-center gap-1.5 cursor-pointer"
    : "px-3 py-2 rounded-lg bg-[#111315] border border-gray-700 hover:border-gray-500 text-gray-300 text-xs inline-flex items-center gap-1.5 cursor-pointer";

  return (
    <div className={`${cardClass} rounded-xl p-6 space-y-6`}>
      <div>
        <h2 className={`text-base font-bold ${titleClass}`}>
          Lead Capture Distribution (Embed, QR &amp; Webhooks)
        </h2>
        <p className={`text-xs mt-1 ${subClass}`}>
          Drop your widget on any website, print Open House QR flyers, or connect Zillow, Facebook Lead Ads, and Zapier.
        </p>
      </div>

      {/* 1. 1-Line Website Embed */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className={`text-xs font-semibold flex items-center gap-1.5 ${labelClass}`}>
            <Code2 size={14} style={{ color: brandColor }} />
            1-Line Website Embed Snippet
          </span>
          <button
            type="button"
            onClick={() => copyText("embed", iframeSnippet)}
            style={{ color: brandColor }}
            className="text-xs font-medium hover:opacity-80 inline-flex items-center gap-1 cursor-pointer"
          >
            {copiedKey === "embed" ? <Check size={13} /> : <Copy size={13} />}
            <span>{copiedKey === "embed" ? "Copied!" : "Copy Code"}</span>
          </button>
        </div>
        <pre className={`${codeBoxClass} rounded-lg p-3 text-[11px] overflow-x-auto`}>
          {iframeSnippet}
        </pre>
      </div>

      {/* 2. Open House / Yard Sign QR Code */}
      <div className={`border-t ${dividerClass} pt-5 grid grid-cols-1 md:grid-cols-2 gap-4 items-center`}>
        <div className="space-y-2.5">
          <span className={`text-xs font-semibold flex items-center gap-1.5 ${labelClass}`}>
            <QrCode size={14} style={{ color: brandColor }} />
            Open House &amp; Yard Sign QR Generator
          </span>
          <p className={`text-[11px] ${subClass}`}>
            Tag each sign or flyer (e.g. <code>open-house-123-main</code>) to track which marketing piece generates HOT leads.
          </p>
          <input
            type="text"
            value={qrSource}
            onChange={(e) => setQrSource(e.target.value)}
            placeholder="open-house"
            className={inputClass}
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrintQr}
              style={{ backgroundColor: brandColor }}
              className="px-3.5 py-2 rounded-lg hover:opacity-90 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer size={13} />
              <span>Print Flyer QR</span>
            </button>
            <button
              type="button"
              onClick={() => copyText("qr", qrTargetUrl)}
              className={secondaryBtnClass}
            >
              {copiedKey === "qr" ? <Check size={13} /> : <Copy size={13} />}
              <span>{copiedKey === "qr" ? "Copied Link" : "Copy Link"}</span>
            </button>
          </div>
        </div>
        <div className="flex justify-center md:justify-end">
          <div className="bg-white p-3 rounded-xl border border-gray-200 shadow-xs">
            <img
              src={qrImageUrl}
              alt="Open House QR Code"
              width={150}
              height={150}
              className="block"
            />
          </div>
        </div>
      </div>

      {/* 3. Universal Lead Intake Webhook */}
      <div className={`border-t ${dividerClass} pt-5 space-y-2`}>
        <div className="flex items-center justify-between">
          <span className={`text-xs font-semibold flex items-center gap-1.5 ${labelClass}`}>
            <Webhook size={14} style={{ color: brandColor }} />
            Universal Lead Webhook (Zillow, Facebook Ads, Zapier)
          </span>
          <button
            type="button"
            onClick={() => copyText("webhook", webhookUrl)}
            style={{ color: brandColor }}
            className="text-xs font-medium hover:opacity-80 inline-flex items-center gap-1 cursor-pointer"
          >
            {copiedKey === "webhook" ? <Check size={13} /> : <Copy size={13} />}
            <span>{copiedKey === "webhook" ? "Copied!" : "Copy URL"}</span>
          </button>
        </div>
        <div className={`${codeBoxClass} rounded-lg px-3 py-2 text-[11px] font-mono overflow-x-auto`}>
          POST {webhookUrl}
        </div>
        <p className={`text-[11px] ${subClass}`}>
          Accepts JSON with <code>fullName</code>, <code>email</code>, <code>phone</code>, <code>source</code>, <code>location</code>, <code>budget</code>, and <code>notes</code>.
        </p>
      </div>
    </div>
  );
}
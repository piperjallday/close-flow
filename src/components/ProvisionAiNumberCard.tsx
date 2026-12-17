"use client";

import { useState } from "react";

interface ProvisionAiNumberCardProps {
  tenantId: string;
  currentNumber?: string | null;
  includedMinutes?: number;
  usedMinutes?: number;
  creditsCents?: number;
  themeMode?: "dark" | "light";
  brandColor?: string;
  onProvisioned?: (newNumber: string) => void;
}

export default function ProvisionAiNumberCard({
  tenantId,
  currentNumber,
  includedMinutes = 150,
  usedMinutes = 0,
  creditsCents = 0,
  themeMode = "dark",
  brandColor = "#22c55e",
  onProvisioned,
}: ProvisionAiNumberCardProps) {
  const [phoneNumber, setPhoneNumber] = useState<string>(currentNumber || "");
  const [areaCode, setAreaCode] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const isLight = themeMode === "light";
  const remainingIncluded = Math.max(0, includedMinutes - usedMinutes);
  const walletDollars = (creditsCents / 100).toFixed(2);

  async function handleProvision() {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/call-center/provision-number", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
          areaCode: areaCode.replace(/\D/g, "").slice(0, 3) || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(
          data.error || "Could not provision a number. Try a different area code."
        );
        return;
      }

      setPhoneNumber(data.phoneNumber);
      onProvisioned?.(data.phoneNumber);
    } catch {
      setError("Network error while provisioning your AI number.");
    } finally {
      setLoading(false);
    }
  }

  // State 1: Active AI Voice Line
  if (phoneNumber) {
    return (
      <div
        className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 transition-colors ${
          isLight
            ? "bg-white border-slate-200 shadow-xs text-slate-900"
            : "bg-[#1A1D21] border-gray-800 text-white"
        }`}
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span
              style={{ backgroundColor: brandColor }}
              className="inline-block h-2 w-2 rounded-full"
            />
            <span
              style={{ color: brandColor }}
              className="text-xs font-semibold uppercase tracking-wider"
            >
              Voice Connected
            </span>
          </div>
          <p className="text-lg font-bold tracking-tight">{phoneNumber}</p>
          <p className={`text-xs ${isLight ? "text-slate-500" : "text-gray-400"}`}>
            Dedicated AI ISA Line • Inbound &amp; Outbound Active
          </p>
        </div>

        <div className="flex items-center gap-3 text-right">
          <div
            className={`rounded-lg border px-3.5 py-2 ${
              isLight
                ? "bg-slate-50 border-slate-200"
                : "bg-[#111315] border-gray-800"
            }`}
          >
            <p className={`text-[11px] ${isLight ? "text-slate-500" : "text-gray-400"}`}>
              Plan Minutes Left
            </p>
            <p className="text-sm font-bold">{remainingIncluded} min</p>
          </div>
          <div
            className={`rounded-lg border px-3.5 py-2 ${
              isLight
                ? "bg-slate-50 border-slate-200"
                : "bg-[#111315] border-gray-800"
            }`}
          >
            <p className={`text-[11px] ${isLight ? "text-slate-500" : "text-gray-400"}`}>
              Prepaid Wallet
            </p>
            <p style={{ color: brandColor }} className="text-sm font-bold">
              ${walletDollars}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // State 2: 1-Click Onboarding
  return (
    <div
      style={{ borderColor: `${brandColor}55` }}
      className={`rounded-xl border p-5 space-y-4 transition-colors ${
        isLight
          ? "bg-white shadow-xs text-slate-900"
          : "bg-[#1A1D21] text-white"
      }`}
    >
      <div className="space-y-1">
        <h3 className="text-base font-bold">Activate Your AI Voice ISA Number</h3>
        <p className={`text-xs ${isLight ? "text-slate-500" : "text-gray-400"}`}>
          Pick your local area code and get an instant AI calling line—no external phone setup required.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <input
          type="text"
          inputMode="numeric"
          maxLength={3}
          value={areaCode}
          onChange={(e) =>
            setAreaCode(e.target.value.replace(/\D/g, "").slice(0, 3))
          }
          placeholder="Area code (e.g. 904)"
          className={`w-full sm:w-44 rounded-lg border px-3 py-2.5 text-sm focus:outline-none ${
            isLight
              ? "bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400"
              : "bg-[#111315] border-gray-700 text-white placeholder-gray-500"
          }`}
        />

        <button
          type="button"
          onClick={handleProvision}
          disabled={loading}
          style={{ backgroundColor: brandColor }}
          className="inline-flex items-center justify-center rounded-lg hover:opacity-90 disabled:opacity-50 px-5 py-2.5 text-sm font-semibold text-white transition cursor-pointer"
        >
          {loading ? "Provisioning Local Number..." : "Get My AI Number"}
        </button>
      </div>

      {error && (
        <p className="text-xs text-red-500 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">
          {error}
        </p>
      )}
    </div>
  );
}
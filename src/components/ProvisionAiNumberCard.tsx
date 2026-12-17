"use client";

import { useState } from "react";

interface ProvisionAiNumberCardProps {
  tenantId: string;
  currentNumber?: string | null;
  includedMinutes?: number;
  usedMinutes?: number;
  creditsCents?: number;
  onProvisioned?: (newNumber: string) => void;
}

export default function ProvisionAiNumberCard({
  tenantId,
  currentNumber,
  includedMinutes = 150,
  usedMinutes = 0,
  creditsCents = 0,
  onProvisioned,
}: ProvisionAiNumberCardProps) {
  const [phoneNumber, setPhoneNumber] = useState<string>(currentNumber || "");
  const [areaCode, setAreaCode] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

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
        setError(data.error || "Could not provision a number. Try a different area code.");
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

  // State 1: User already has an active AI number
  if (phoneNumber) {
    return (
      <div className="rounded-xl border border-white/10 bg-[#181B20] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="inline-block h-2 w-2 rounded-full bg-emerald-400" />
            <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
              AI Voice Line Active
            </span>
          </div>
          <p className="text-lg font-bold text-white tracking-tight">{phoneNumber}</p>
          <p className="text-xs text-gray-400">
            Connected to OperReach AI ISA • Inbound &amp; Outbound Ready
          </p>
        </div>

        <div className="flex items-center gap-4 text-right">
          <div className="rounded-lg bg-black/30 border border-white/5 px-3 py-2">
            <p className="text-[11px] text-gray-400">Plan Minutes Left</p>
            <p className="text-sm font-bold text-white">{remainingIncluded} min</p>
          </div>
          <div className="rounded-lg bg-black/30 border border-white/5 px-3 py-2">
            <p className="text-[11px] text-gray-400">Prepaid Wallet</p>
            <p className="text-sm font-bold text-emerald-400">${walletDollars}</p>
          </div>
        </div>
      </div>
    );
  }

  // State 2: 1-Click Onboarding (No number yet)
  return (
    <div className="rounded-xl border border-rose-500/30 bg-[#181B20] p-5 space-y-4">
      <div className="space-y-1">
        <h3 className="text-base font-bold text-white">
          Activate Your AI Voice ISA Number
        </h3>
        <p className="text-xs text-gray-400">
          Pick your local area code and get an instant AI calling line—no Twilio or technical setup required.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <input
          type="text"
          inputMode="numeric"
          maxLength={3}
          value={areaCode}
          onChange={(e) => setAreaCode(e.target.value.replace(/\D/g, "").slice(0, 3))}
          placeholder="Area code (e.g. 904)"
          className="w-full sm:w-44 rounded-lg border border-white/10 bg-[#111315] px-3 py-2.5 text-sm text-white placeholder-gray-500 focus:border-rose-500 focus:outline-none"
        />

        <button
          type="button"
          onClick={handleProvision}
          disabled={loading}
          className="inline-flex items-center justify-center rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 px-5 py-2.5 text-sm font-semibold text-white transition"
        >
          {loading ? "Provisioning Local Number..." : "Get My AI Number"}
        </button>
      </div>

      {error && (
        <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-2">
          {error}
        </p>
      )}
    </div>
  );
}
"use client";

import Link from "next/link";
import { X, Lock, ExternalLink, AlertTriangle } from "lucide-react";
import {
  OperReachLead,
  getOperDealMissingFields,
  sendLeadToOperDeal,
} from "@/utils/operdealHandoff";

export default function OperDealHandoffModal({
  lead,
  hasBothApps,
  onClose,
}: {
  lead: OperReachLead | null;
  hasBothApps: boolean;
  onClose: () => void;
}) {
  if (!lead) return null;

  const displayName = lead.full_name || lead.name || "Lead";
  const missingFields = getOperDealMissingFields(lead);
  const estValue =
    Number(lead.budget_max || lead.estimated_value || 0).toLocaleString();

  return (
    <div
      className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center z-50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-[#24282B] border border-gray-700 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <span
            className={`text-xs font-bold uppercase tracking-wider px-2.5 py-1 rounded-full border ${
              hasBothApps
                ? "bg-green-600/20 border-green-500/40 text-green-400"
                : "bg-amber-500/15 border-amber-500/40 text-amber-400"
            }`}
          >
            {hasBothApps ? "OperDeal • Offer Handoff" : "Both Paid Apps Required"}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-white cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {!hasBothApps ? (
          <>
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-white font-semibold text-base">
                <Lock size={16} className="text-amber-400 shrink-0" />
                <h3>OperDeal Subscription Required</h3>
              </div>
              <p className="text-xs text-gray-300 leading-relaxed">
                Sending qualified leads directly into <strong>OperDeal</strong> and syncing
                offer status back to your OperReach timeline requires an active paid{" "}
                <strong>OperReach</strong> subscription and an active paid{" "}
                <strong>OperDeal</strong> subscription on this workspace.
              </p>
              <ul className="text-xs text-gray-400 space-y-1 list-disc pl-4 pt-1">
                <li>Pre-fills buyer, property, price, and financing with zero retyping</li>
                <li>Syncs offer status (drafted, submitted, accepted) back to this timeline</li>
                <li>Unlocks the 20% both-apps bundle discount in Settings</li>
              </ul>
            </div>

            <div className="flex flex-col gap-2 pt-2">
              <Link
                href="/settings"
                onClick={onClose}
                className="w-full bg-green-600 hover:bg-green-500 text-white text-xs font-semibold py-2.5 px-4 rounded-xl text-center transition-colors"
              >
                Add OperDeal in Settings (20% Bundle Savings) →
              </Link>
              <button
                type="button"
                onClick={onClose}
                className="w-full text-xs text-gray-400 hover:text-white py-1.5 cursor-pointer"
              >
                Stay in OperReach
              </button>
            </div>
          </>
        ) : (
          <>
            <div>
              <h3 className="text-lg font-semibold text-white">
                Send {displayName} to OperDeal
              </h3>
              <p className="text-xs text-gray-400 mt-1 leading-relaxed">
                Opens OperDeal pre-filled with this lead&apos;s contact, target price, area,
                and financing details.
              </p>
            </div>

            {missingFields.length > 0 && (
              <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 text-xs text-amber-300 flex items-start gap-2">
                <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-400" />
                <div>
                  <div className="font-semibold">Missing readiness details:</div>
                  <div className="text-amber-200/80">{missingFields.join(", ")}</div>
                </div>
              </div>
            )}

            <div className="bg-[#111315] border border-gray-800 rounded-xl p-3.5 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-gray-400">Client:</span>
                <span className="font-semibold text-white">{displayName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Target Price:</span>
                <span className="font-semibold text-white">${estValue}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-400">Financing:</span>
                <span className="font-semibold text-white capitalize">
                  {(lead.financing_status || lead.financing || lead.lpmama_data?.mortgage || "Unknown").replace(/_/g, " ")}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  sendLeadToOperDeal(lead);
                  onClose();
                }}
                className="w-full bg-green-600 hover:bg-green-500 text-white text-xs font-semibold py-2.5 px-4 rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <ExternalLink size={14} />
                <span>Launch Pre-Filled Offer in OperDeal →</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-full text-xs text-gray-400 hover:text-white py-1.5 cursor-pointer"
              >
                Keep in OperReach Pipeline
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
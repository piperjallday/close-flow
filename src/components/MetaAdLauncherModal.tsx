"use client";

import { useState, useEffect } from "react";
import { Megaphone, X, Loader2, CheckCircle2, KeyRound } from "lucide-react";

interface MetaAdLauncherModalProps {
  isOpen: boolean;
  onClose: () => void;
  tenantId: string;
  listing: any | null;
  adKit: any | null;
}

export default function MetaAdLauncherModal({
  isOpen,
  onClose,
  tenantId,
  listing,
  adKit,
}: MetaAdLauncherModalProps) {
  const [dailyBudget, setDailyBudget] = useState("15");
  const [headline, setHeadline] = useState("");
  const [primaryText, setPrimaryText] = useState("");
  const [showCreds, setShowCreds] = useState(false);
  const [metaAdAccountId, setMetaAdAccountId] = useState("");
  const [metaPageId, setMetaPageId] = useState("");
  const [metaAccessToken, setMetaAccessToken] = useState("");
  const [launching, setLaunching] = useState(false);
  const [error, setError] = useState("");
  const [launchedCampaign, setLaunchedCampaign] = useState<any | null>(null);

  useEffect(() => {
    if (isOpen && adKit) {
      setHeadline(adKit.headline || "");
      setPrimaryText(adKit.primaryText || "");
      setError("");
      setLaunchedCampaign(null);
    }
  }, [isOpen, adKit]);

  if (!isOpen || !listing || !adKit) return null;

  const handleLaunchViaMetaApi = async (e: React.FormEvent) => {
    e.preventDefault();
    setLaunching(true);
    setError("");

    try {
      const res = await fetch("/api/meta/ads/launch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
          listingId: listing.id,
          dailyBudgetDollars: Number(dailyBudget) || 15,
          headline,
          primaryText,
          destinationUrl: adKit.destinationUrl,
          ...(metaAccessToken ? { metaAccessToken } : {}),
          ...(metaAdAccountId ? { metaAdAccountId } : {}),
          ...(metaPageId ? { metaPageId } : {}),
          saveCredentials: Boolean(
            metaAccessToken || metaAdAccountId || metaPageId
          ),
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        if (data.needsCredentials) setShowCreds(true);
        throw new Error(data.error || "Meta API campaign launch failed.");
      }

      setLaunchedCampaign(data);
    } catch (err: any) {
      setError(err.message || "Could not launch Meta campaign.");
    } finally {
      setLaunching(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-[#1A1D1F] border border-gray-800 rounded-xl w-full max-w-lg p-6 text-white space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex justify-between items-center border-b border-gray-800 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-lg bg-blue-500/15 text-blue-400">
              <Megaphone size={18} />
            </span>
            <div>
              <h3 className="text-base font-semibold">
                1-Click Facebook &amp; Instagram Ad API
              </h3>
              <p className="text-xs text-gray-400">
                Special Ad Category (Housing • 15mi Radius) → {listing.address}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-white cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {launchedCampaign ? (
          <div className="space-y-4 py-2">
            <div className="bg-emerald-500/15 border border-emerald-500/30 rounded-xl p-4 flex items-start gap-3">
              <CheckCircle2
                className="text-emerald-400 shrink-0 mt-0.5"
                size={20}
              />
              <div className="text-xs space-y-1">
                <div className="text-sm font-semibold text-white">
                  Facebook &amp; Instagram Campaign Live!
                </div>
                <p className="text-gray-300">
                  Campaign ID: <strong>{launchedCampaign.campaignId}</strong> •
                  Budget:{" "}
                  <strong>${launchedCampaign.dailyBudgetDollars}/day</strong>
                </p>
                <p className="text-gray-400">
                  Every click routes buyers into your photo-unlock capture page,
                  where OperReach texts &amp; calls them automatically.
                </p>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-green-600 hover:bg-green-500 text-white text-xs font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleLaunchViaMetaApi} className="space-y-3.5 text-xs">
            {error && (
              <div className="bg-amber-500/15 border border-amber-500/30 text-amber-200 p-3 rounded-lg">
                {error}
              </div>
            )}

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-gray-400 mb-1">Ad Headline</label>
                <input
                  type="text"
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-gray-400 mb-1">
                  Daily Budget ($)
                </label>
                <input
                  type="number"
                  min={5}
                  value={dailyBudget}
                  onChange={(e) => setDailyBudget(e.target.value)}
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-gray-400 mb-1">
                Primary Ad Copy (Auto-Links to {adKit.destinationUrl})
              </label>
              <textarea
                rows={3}
                value={primaryText}
                onChange={(e) => setPrimaryText(e.target.value)}
                className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-blue-500"
              />
            </div>

            <div className="border-t border-gray-800 pt-2">
              <button
                type="button"
                onClick={() => setShowCreds((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-[11px] text-blue-400 hover:underline cursor-pointer"
              >
                <KeyRound size={12} />
                <span>
                  {showCreds
                    ? "Hide Meta Ad Account Settings"
                    : "Connect / Update Meta Ad Account Credentials"}
                </span>
              </button>

              {showCreds && (
                <div className="space-y-2.5 mt-2.5 bg-[#111315] border border-gray-800 rounded-lg p-3">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-gray-400 mb-1">
                        Ad Account ID (act_...)
                      </label>
                      <input
                        type="text"
                        placeholder="act_123456789"
                        value={metaAdAccountId}
                        onChange={(e) => setMetaAdAccountId(e.target.value)}
                        className="w-full bg-[#1A1D1F] border border-gray-700 rounded px-2.5 py-1.5 text-white outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-gray-400 mb-1">
                        Facebook Page ID
                      </label>
                      <input
                        type="text"
                        placeholder="10987654321"
                        value={metaPageId}
                        onChange={(e) => setMetaPageId(e.target.value)}
                        className="w-full bg-[#1A1D1F] border border-gray-700 rounded px-2.5 py-1.5 text-white outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-gray-400 mb-1">
                      Meta Access Token (ads_management scope)
                    </label>
                    <input
                      type="password"
                      placeholder="EAA..."
                      value={metaAccessToken}
                      onChange={(e) => setMetaAccessToken(e.target.value)}
                      className="w-full bg-[#1A1D1F] border border-gray-700 rounded px-2.5 py-1.5 text-white outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap justify-between items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() =>
                  navigator.clipboard.writeText(
                    `${headline}\n\n${primaryText}\n\n${adKit.destinationUrl}`
                  )
                }
                className="px-3 py-2 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-200 cursor-pointer"
              >
                Copy Self-Run Text
              </button>

              <button
                type="submit"
                disabled={launching}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {launching && <Loader2 size={13} className="animate-spin" />}
                <span>
                  {launching
                    ? "Publishing to Meta API..."
                    : "Launch FB & IG Ad Now"}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
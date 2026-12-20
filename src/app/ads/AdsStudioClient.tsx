"use client";

import { useState, useMemo, useEffect, useCallback } from "react";
import {
  Wallet,
  Megaphone,
  AlertTriangle,
  Plus,
  Sparkles,
  CheckCircle2,
  MapPin,
  Loader2,
  TrendingUp,
  Image as ImageIcon,
  Link2,
  RefreshCw,
} from "lucide-react";
import AppShell from "../../components/AppShell";

interface AdsStudioClientProps {
  userEmail: string;
  initialTenant: any;
  initialListings: any[];
  initialCampaigns: any[];
  initialTransactions: any[];
}

interface MetaAdAccountOption {
  id: string;
  actId: string;
  name: string;
  status: number;
  currency: string;
}

interface MetaPageOption {
  id: string;
  name: string;
  instagram: { id: string; username: string } | null;
}

interface MetaInstagramOption {
  id: string;
  username: string;
  pageId: string;
}

export default function AdsStudioClient({
  userEmail,
  initialTenant,
  initialListings,
  initialCampaigns,
  initialTransactions,
}: AdsStudioClientProps) {
  const [balanceCents, setBalanceCents] = useState<number>(
    Number(initialTenant?.ad_bank_balance_cents || 0)
  );
  const lowAlertCents = Number(initialTenant?.ad_bank_low_alert_cents ?? 1500);
  const marginPct = Number(initialTenant?.ad_bank_margin_pct ?? 20);

  const [campaigns, setCampaigns] = useState<any[]>(initialCampaigns || []);
  const [transactions, setTransactions] = useState<any[]>(
    initialTransactions || []
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [toppingUp, setToppingUp] = useState<number | null>(null);
  const [launching, setLaunching] = useState(false);
  const [banner, setBanner] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  // Meta OAuth + Ad Account / Page / Instagram Picker State
  const [metaConnected, setMetaConnected] = useState<boolean>(
    Boolean(initialTenant?.meta_access_token)
  );
  const [metaUserName, setMetaUserName] = useState<string>(
    initialTenant?.meta_user_name || ""
  );
  const [loadingMeta, setLoadingMeta] = useState<boolean>(false);
  const [savingMetaDefaults, setSavingMetaDefaults] = useState<boolean>(false);
  const [disconnectingMeta, setDisconnectingMeta] = useState<boolean>(false);
  const [adAccounts, setAdAccounts] = useState<MetaAdAccountOption[]>([]);
  const [pages, setPages] = useState<MetaPageOption[]>([]);
  const [instagramAccounts, setInstagramAccounts] = useState<
    MetaInstagramOption[]
  >([]);
  const [selectedAdAccountId, setSelectedAdAccountId] = useState<string>(
    initialTenant?.meta_ad_account_id || ""
  );
  const [selectedPageId, setSelectedPageId] = useState<string>(
    initialTenant?.meta_page_id || ""
  );
  const [selectedPageName, setSelectedPageName] = useState<string>(
    initialTenant?.meta_page_name || ""
  );
  const [selectedInstagramId, setSelectedInstagramId] = useState<string>(
    initialTenant?.meta_instagram_id || ""
  );
  const [selectedInstagramUsername, setSelectedInstagramUsername] =
    useState<string>(initialTenant?.meta_instagram_username || "");

  // Split-screen Ad Builder State
  const firstListing = initialListings?.[0] || null;
  const [selectedListingId, setSelectedListingId] = useState<string>(
    firstListing?.id || ""
  );
  const [leadTargetType, setLeadTargetType] = useState<"Buyer" | "Seller">(
    "Buyer"
  );
  const [budgetDollars, setBudgetDollars] = useState<number>(35);
  const [durationDays, setDurationDays] = useState<number>(7);
  const [radiusMiles, setRadiusMiles] = useState<number>(15);
  const [locationLabel, setLocationLabel] = useState<string>(
    firstListing?.address || "Jacksonville, FL"
  );
  const [headline, setHeadline] = useState<string>(
    firstListing
      ? `Just Listed: ${firstListing.address} — See Photos & Price!`
      : "Just Listed in Jacksonville — Tap to See Photos & Price!"
  );
  const [primaryText, setPrimaryText] = useState<string>(
    firstListing
      ? `Check out this ${firstListing.beds || 3} bed / ${
          firstListing.baths || 2
        } bath home at ${firstListing.address}. Tap below for full interior photos, 4-point details, and private tour times!`
      : "Looking to buy or sell in Jacksonville? Tap below for instant property details, private tours, or a free home valuation."
  );

  const selectedListing = useMemo(
    () => initialListings.find((l) => l.id === selectedListingId) || null,
    [initialListings, selectedListingId]
  );

  const isLowBalance = balanceCents < lowAlertCents;
  const platformFeeDollars = Number(
    ((budgetDollars * marginPct) / 100).toFixed(2)
  );
  const mediaSpendDollars = Number(
    (budgetDollars - platformFeeDollars).toFixed(2)
  );

  const loadMetaAccounts = useCallback(async () => {
    setLoadingMeta(true);
    try {
      const res = await fetch("/api/social/meta/accounts");
      const data = await res.json();
      if (!res.ok) {
        if (data.error) setErrorMsg(data.error);
        return;
      }

      if (data.tokenExpired) {
        setMetaConnected(false);
        setErrorMsg(
          data.error || "Facebook session expired. Please reconnect."
        );
        return;
      }

      setMetaConnected(Boolean(data.connected));
      if (data.connected) {
        setMetaUserName(data.userName || "Connected Facebook User");
        setAdAccounts(data.adAccounts || []);
        setPages(data.pages || []);
        setInstagramAccounts(data.instagramAccounts || []);

        if (data.selected) {
          setSelectedAdAccountId(
            data.selected.adAccountId || data.adAccounts?.[0]?.id || ""
          );
          setSelectedPageId(
            data.selected.pageId || data.pages?.[0]?.id || ""
          );
          setSelectedPageName(
            data.selected.pageName || data.pages?.[0]?.name || ""
          );
          setSelectedInstagramId(
            data.selected.instagramId ||
              data.pages?.[0]?.instagram?.id ||
              ""
          );
          setSelectedInstagramUsername(
            data.selected.instagramUsername ||
              data.pages?.[0]?.instagram?.username ||
              ""
          );
        }
      }
    } catch {
      // Non-fatal on initial load if routes aren't deployed yet
    } finally {
      setLoadingMeta(false);
    }
  }, []);

  const handleListingChange = (id: string) => {
    setSelectedListingId(id);
    const found = initialListings.find((l) => l.id === id);
    if (found) {
      setLocationLabel(found.address || "Jacksonville, FL");
      setHeadline(
        leadTargetType === "Seller"
          ? `Thinking of Selling Near ${found.address.split(",")[0]}?`
          : `Just Listed: ${found.address.split(",")[0]} — $${Number(
              found.price || 0
            ).toLocaleString()}`
      );
      setPrimaryText(
        leadTargetType === "Seller"
          ? `Buyer demand is heating up around ${found.address.split(",")[0]}! Tap below to see what your home could sell for in today's market.`
          : `Tour ${found.address} (${found.beds || 3} bd • ${
              found.baths || 2
            } ba). Tap below to unlock all photos and book a private showing!`
      );
    }
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const paramListingId = params.get("listingId");
    if (paramListingId && initialListings.some((l) => l.id === paramListingId)) {
      handleListingChange(paramListingId);
    }
    const topupStatus = params.get("topup");
    const topupAmount = params.get("amount");
    if (topupStatus === "success" && topupAmount) {
      setBanner(
        `Stripe payment received! $${topupAmount} is being credited to your Prepaid Ad Bank.`
      );
    }
    if (params.get("meta") === "connected") {
      setBanner(
        "Facebook connected! Confirm your Ad Account, Facebook Page, and Instagram profile below."
      );
    }
    const metaErr = params.get("meta_error");
    if (metaErr) {
      setErrorMsg(`Facebook Connection: ${metaErr}`);
    }

    loadMetaAccounts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePageSelect = (newPageId: string) => {
    setSelectedPageId(newPageId);
    const foundPage = pages.find((p) => p.id === newPageId);
    setSelectedPageName(foundPage?.name || "");
    if (foundPage?.instagram) {
      setSelectedInstagramId(foundPage.instagram.id);
      setSelectedInstagramUsername(foundPage.instagram.username);
    } else {
      setSelectedInstagramId("");
      setSelectedInstagramUsername("");
    }
  };

  const handleInstagramSelect = (newIgId: string) => {
    setSelectedInstagramId(newIgId);
    const foundIg = instagramAccounts.find((ig) => ig.id === newIgId);
    setSelectedInstagramUsername(foundIg?.username || "");
  };

  const handleSaveMetaDefaults = async () => {
    setSavingMetaDefaults(true);
    setErrorMsg("");
    setBanner("");
    try {
      const res = await fetch("/api/social/meta/accounts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adAccountId: selectedAdAccountId,
          pageId: selectedPageId,
          pageName: selectedPageName,
          instagramId: selectedInstagramId,
          instagramUsername: selectedInstagramUsername,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not save ad defaults.");
      setBanner(
        "Saved your default Facebook Ad Account, Page, and Instagram profile!"
      );
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to save Meta defaults.");
    } finally {
      setSavingMetaDefaults(false);
    }
  };

  const handleDisconnectMeta = async () => {
    if (!confirm("Disconnect your Facebook Ad Account from OperReach?")) return;
    setDisconnectingMeta(true);
    setErrorMsg("");
    setBanner("");
    try {
      const res = await fetch("/api/social/meta/accounts", {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not disconnect.");
      setMetaConnected(false);
      setMetaUserName("");
      setAdAccounts([]);
      setPages([]);
      setInstagramAccounts([]);
      setSelectedAdAccountId("");
      setSelectedPageId("");
      setSelectedPageName("");
      setSelectedInstagramId("");
      setSelectedInstagramUsername("");
      setBanner("Facebook Ad Account disconnected.");
    } catch (err: any) {
      setErrorMsg(err.message || "Disconnect failed.");
    } finally {
      setDisconnectingMeta(false);
    }
  };

  const handleTopUp = async (amountDollars: number, instantCredit = false) => {
    setToppingUp(amountDollars);
    setErrorMsg("");
    setBanner("");
    try {
      const res = await fetch("/api/ads/wallet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountDollars, instantCredit }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Top-up failed.");

      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }
      if (typeof data.balanceCents === "number") {
        setBalanceCents(data.balanceCents);
      }
      if (data.transaction) {
        setTransactions((prev) => [data.transaction, ...prev]);
      }
      setBanner(`Added $${amountDollars} to your Prepaid Ad Bank!`);
    } catch (err: any) {
      setErrorMsg(err.message || "Could not top up Ad Bank.");
    } finally {
      setToppingUp(null);
    }
  };

  const handleLaunchCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setLaunching(true);
    setErrorMsg("");
    setBanner("");
    try {
      const origin =
        typeof window !== "undefined"
          ? window.location.origin
          : "https://operreach.com";
      const destinationUrl = selectedListing
        ? `${origin}/p/${selectedListing.id}`
        : `${origin}/valuation/${initialTenant?.id || ""}`;

      const res = await fetch("/api/ads/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          listingId: selectedListing?.id || null,
          name: `${leadTargetType} Ad — ${
            selectedListing?.address?.split(",")[0] || locationLabel
          }`,
          leadTargetType,
          budgetDollars,
          durationDays,
          radiusMiles,
          locationLabel,
          headline,
          primaryText,
          destinationUrl,
          imageUrl: selectedListing?.image_url || null,
          metaAdAccountId: selectedAdAccountId || null,
          metaPageId: selectedPageId || null,
          metaInstagramId: selectedInstagramId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not launch campaign.");

      if (typeof data.balanceCents === "number") {
        setBalanceCents(data.balanceCents);
      }
      if (data.campaign) setCampaigns((prev) => [data.campaign, ...prev]);
      if (data.transaction)
        setTransactions((prev) => [data.transaction, ...prev]);
      setBanner(
        `Campaign "${data.campaign.name}" is ${
          data.campaign.status || "ACTIVE"
        }!`
      );
    } catch (err: any) {
      setErrorMsg(err.message || "Launch failed.");
    } finally {
      setLaunching(false);
    }
  };

  const brokerageDisplay =
    initialTenant?.brokerage || initialTenant?.name || "RE/MAX Specialists";
  const agentDisplay =
    selectedPageName ||
    initialTenant?.agent_name ||
    userEmail.split("@")[0];

  return (
    <AppShell
      userEmail={userEmail}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search ad campaigns..."
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-semibold">
            Ad Studio &amp; Facebook Ad Account
          </h1>
          <p className="text-sm text-gray-400">
            Connect your Facebook Ad Account once and launch Special Housing compliant Facebook &amp; Instagram lead ads in 30 seconds
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border ${
              metaConnected && selectedAdAccountId
                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                : "bg-amber-500/15 text-amber-300 border-amber-500/30"
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                metaConnected && selectedAdAccountId
                  ? "bg-emerald-400"
                  : "bg-amber-400"
              }`}
            />
            {metaConnected && selectedAdAccountId
              ? `Ad Account Active (${selectedAdAccountId})`
              : "Facebook Ad Account Not Connected"}
          </span>
        </div>
      </div>

      {errorMsg && (
        <div className="mb-5 bg-red-500/15 border border-red-500/40 text-red-300 text-xs px-4 py-3 rounded-xl">
          {errorMsg}
        </div>
      )}
      {banner && (
        <div className="mb-5 bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs px-4 py-3 rounded-xl flex items-center gap-2">
          <CheckCircle2 size={16} className="shrink-0" />
          <span>{banner}</span>
        </div>
      )}

      {/* Listings-to-Leads Style Facebook Ad Account Connection Card */}
      <div className="bg-[#24282B] border border-gray-800 rounded-xl p-5 mb-6 text-white space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-800 pb-3.5">
          <div>
            <div className="text-xs text-gray-400 uppercase tracking-wider font-semibold">
              Facebook Ad Account &amp; Default Pages
            </div>
            <p className="text-xs text-gray-400 mt-0.5">
              Campaigns automatically apply Meta&apos;s{" "}
              <strong className="text-gray-200">
                Housing Special Ad Category
              </strong>{" "}
              and 15-mile minimum Fair Housing radius.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {metaConnected ? (
              <>
                <span className="px-3.5 py-2 rounded-lg bg-[#1877F2] text-white text-xs font-semibold inline-flex items-center gap-2">
                  <Link2 size={14} />
                  <span>
                    Connected as {metaUserName || "Facebook Account"}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={loadMetaAccounts}
                  disabled={loadingMeta}
                  title="Refresh Ad Accounts & Pages from Facebook"
                  className="p-2 rounded-lg bg-[#111315] hover:bg-gray-800 border border-gray-700 text-gray-300 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw
                    size={14}
                    className={loadingMeta ? "animate-spin" : ""}
                  />
                </button>
                <button
                  type="button"
                  onClick={handleDisconnectMeta}
                  disabled={disconnectingMeta}
                  className="text-xs text-gray-400 hover:text-rose-400 underline cursor-pointer disabled:opacity-50"
                >
                  {disconnectingMeta ? "Disconnecting..." : "Disconnect"}
                </button>
              </>
            ) : (
              <a
                href="/api/social/meta/connect"
                className="px-4 py-2.5 rounded-lg bg-[#1877F2] hover:bg-[#166FE5] text-white text-xs font-semibold inline-flex items-center gap-2 transition"
              >
                <Link2 size={14} />
                <span>Connect Facebook Ad Account</span>
              </a>
            )}
          </div>
        </div>

        {metaConnected && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end text-xs">
            <div>
              <label className="block text-gray-400 mb-1">
                Select Ad Account
              </label>
              <select
                value={selectedAdAccountId}
                onChange={(e) => setSelectedAdAccountId(e.target.value)}
                className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-blue-500"
              >
                {adAccounts.length === 0 && (
                  <option value={selectedAdAccountId}>
                    {selectedAdAccountId
                      ? `${selectedAdAccountId}`
                      : "No Ad Accounts found"}
                  </option>
                )}
                {adAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.id})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-gray-400 mb-1">
                Default Facebook Page
              </label>
              <select
                value={selectedPageId}
                onChange={(e) => handlePageSelect(e.target.value)}
                className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-blue-500"
              >
                {pages.length === 0 && (
                  <option value={selectedPageId}>
                    {selectedPageName || "Select Facebook Page"}
                  </option>
                )}
                {pages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-gray-400 mb-1">
                Instagram Account
              </label>
              <select
                value={selectedInstagramId}
                onChange={(e) => handleInstagramSelect(e.target.value)}
                className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-blue-500"
              >
                <option value="">
                  {selectedInstagramUsername
                    ? `@${selectedInstagramUsername}`
                    : "Automatic (Use Page Identity)"}
                </option>
                {instagramAccounts.map((ig) => (
                  <option key={ig.id} value={ig.id}>
                    @{ig.username}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSaveMetaDefaults}
                disabled={savingMetaDefaults}
                className="w-full py-2 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold cursor-pointer transition"
              >
                {savingMetaDefaults ? "Saving..." : "Save Defaults"}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Prepaid Ad Bank Wallet Card */}
      <div className="bg-[#24282B] border border-gray-800 rounded-xl p-5 mb-6 text-white flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
            <Wallet size={24} />
          </div>
          <div>
            <div className="text-xs text-gray-400 uppercase tracking-wider font-semibold">
              Prepaid Ad Bank Balance (Optional Managed Billing)
            </div>
            <div className="flex items-center gap-3 mt-0.5">
              <span className="text-3xl font-bold text-white">
                ${(balanceCents / 100).toFixed(2)}
              </span>
              {isLowBalance && !metaConnected && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                  <AlertTriangle size={12} /> Low Balance (&lt;$
                  {(lowAlertCents / 100).toFixed(0)})
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[50, 100, 250, 500].map((amt) => (
            <button
              key={amt}
              type="button"
              disabled={toppingUp !== null}
              onClick={() => handleTopUp(amt, false)}
              className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition"
            >
              {toppingUp === amt ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Plus size={13} />
              )}
              <span>Add ${amt}</span>
            </button>
          ))}
          <button
            type="button"
            disabled={toppingUp !== null}
            onClick={() => handleTopUp(100, true)}
            title="Instant test credit without Stripe redirect"
            className="px-3 py-2 rounded-lg bg-[#111315] hover:bg-gray-800 border border-gray-700 text-gray-300 text-xs font-medium cursor-pointer"
          >
            + $100 Test Credit
          </button>
        </div>
      </div>

      {/* Split-Screen Branded Ad Builder */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        {/* Left: Controls */}
        <form
          onSubmit={handleLaunchCampaign}
          className="bg-[#24282B] border border-gray-800 rounded-xl p-5 text-white space-y-4 text-xs"
        >
          <div className="flex items-center justify-between border-b border-gray-800 pb-3">
            <div className="flex items-center gap-2">
              <Megaphone size={16} className="text-blue-400" />
              <h2 className="text-base font-semibold">
                1. Build Branded FB &amp; IG Lead Ad
              </h2>
            </div>
            <span className="text-[11px] text-emerald-400">
              Housing Category • 15-mi Min
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-gray-400 mb-1">
                Promote Listing (Optional)
              </label>
              <select
                value={selectedListingId}
                onChange={(e) => handleListingChange(e.target.value)}
                className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-green-500"
              >
                <option value="">General Brand / Seller Funnel</option>
                {initialListings.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.address}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-gray-400 mb-1">Lead Target</label>
              <div className="grid grid-cols-2 gap-2">
                {(["Buyer", "Seller"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setLeadTargetType(t)}
                    className={`py-2 rounded-lg font-semibold border cursor-pointer ${
                      leadTargetType === t
                        ? "bg-blue-600 border-blue-500 text-white"
                        : "bg-[#111315] border-gray-700 text-gray-400"
                    }`}
                  >
                    {t} Leads
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-gray-400 mb-1">
                Total Budget ($)
              </label>
              <select
                value={budgetDollars}
                onChange={(e) => setBudgetDollars(Number(e.target.value))}
                className="w-full bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
              >
                <option value={35}>$35 Starter</option>
                <option value={75}>$75 Growth</option>
                <option value={150}>$150 Blitz</option>
                <option value={300}>$300 Market Dominator</option>
              </select>
            </div>
            <div>
              <label className="block text-gray-400 mb-1">Duration</label>
              <select
                value={durationDays}
                onChange={(e) => setDurationDays(Number(e.target.value))}
                className="w-full bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
              >
                <option value={5}>5 Days</option>
                <option value={7}>7 Days</option>
                <option value={14}>14 Days</option>
              </select>
            </div>
            <div>
              <label className="block text-gray-400 mb-1">
                Radius (Min 15mi)
              </label>
              <input
                type="number"
                min={15}
                max={50}
                value={radiusMiles}
                onChange={(e) =>
                  setRadiusMiles(Math.max(15, Number(e.target.value) || 15))
                }
                className="w-full bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-2 text-white outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-gray-400 mb-1">Target City / Pin</label>
            <div className="relative">
              <MapPin
                size={13}
                className="absolute left-3 top-2.5 text-gray-500"
              />
              <input
                type="text"
                value={locationLabel}
                onChange={(e) => setLocationLabel(e.target.value)}
                className="w-full bg-[#111315] border border-gray-700 rounded-lg pl-8 pr-3 py-2 text-white outline-none focus:border-green-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-gray-400 mb-1">Ad Headline</label>
            <input
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-green-500"
            />
          </div>

          <div>
            <label className="block text-gray-400 mb-1">Primary Ad Copy</label>
            <textarea
              rows={3}
              value={primaryText}
              onChange={(e) => setPrimaryText(e.target.value)}
              className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-green-500"
            />
          </div>

          {/* Transparent Spend Breakdown */}
          {metaConnected && selectedAdAccountId ? (
            <div className="bg-[#111315] border border-blue-500/30 rounded-lg p-3 space-y-1 text-[11px] text-gray-300">
              <div className="flex justify-between">
                <span>Billing Method:</span>
                <span className="text-blue-300 font-semibold">
                  Direct to Meta Ad Account ({selectedAdAccountId})
                </span>
              </div>
              <div className="flex justify-between">
                <span>Publishing Identity:</span>
                <span className="text-gray-200 truncate max-w-[220px]">
                  {selectedPageName || agentDisplay}
                  {selectedInstagramUsername
                    ? ` + @${selectedInstagramUsername}`
                    : ""}
                </span>
              </div>
            </div>
          ) : (
            <div className="bg-[#111315] border border-gray-800 rounded-lg p-3 space-y-1 text-[11px] text-gray-400">
              <div className="flex justify-between">
                <span>Meta Media Spend:</span>
                <span className="text-gray-200">
                  ${mediaSpendDollars.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>
                  OperReach Automation &amp; Lead Routing ({marginPct}%):
                </span>
                <span className="text-gray-200">
                  ${platformFeeDollars.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between border-t border-gray-800 pt-1.5 font-semibold text-white">
                <span>Total Deducted from Ad Bank:</span>
                <span className="text-emerald-400">
                  ${budgetDollars.toFixed(2)}
                </span>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={launching}
            className="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {launching ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <Sparkles size={15} />
            )}
            <span>
              {launching
                ? "Launching Campaign..."
                : `Launch ${leadTargetType} Ad ($${budgetDollars})`}
            </span>
          </button>
        </form>

        {/* Right: Live Branded Facebook / Instagram Ad Preview */}
        <div className="bg-[#24282B] border border-gray-800 rounded-xl p-5 text-white flex flex-col justify-between">
          <div>
            <div className="text-xs uppercase tracking-wider text-gray-400 font-semibold mb-3">
              2. Live Meta Feed Preview
            </div>

            <div className="bg-[#18191A] border border-gray-700 rounded-xl overflow-hidden max-w-md mx-auto shadow-xl">
              <div className="p-3 flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-emerald-600 flex items-center justify-center text-xs font-bold text-white">
                  {agentDisplay.slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <div className="text-xs font-semibold text-white">
                    {selectedPageName
                      ? selectedPageName
                      : `${agentDisplay} • ${brokerageDisplay}`}
                  </div>
                  <div className="text-[10px] text-gray-400">
                    Sponsored • {radiusMiles}mi around{" "}
                    {locationLabel.split(",")[0]}
                    {selectedInstagramUsername
                      ? ` • IG @${selectedInstagramUsername}`
                      : ""}
                  </div>
                </div>
              </div>

              <div className="px-3 pb-3 text-xs text-gray-200 leading-relaxed whitespace-pre-line">
                {primaryText}
              </div>

              <div className="h-56 bg-[#111315] relative flex items-center justify-center">
                {selectedListing?.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={selectedListing.image_url}
                    alt={selectedListing.address}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="text-center text-gray-500 space-y-1">
                    <ImageIcon size={28} className="mx-auto" />
                    <div className="text-xs">
                      Select a listing to preview photo
                    </div>
                  </div>
                )}
              </div>

              <div className="p-3 bg-[#242526] flex items-center justify-between gap-2 border-t border-gray-800">
                <div className="min-w-0">
                  <div className="text-[10px] text-gray-400 uppercase">
                    OPERREACH.COM
                  </div>
                  <div className="text-xs font-semibold text-white truncate">
                    {headline}
                  </div>
                </div>
                <span className="shrink-0 px-3 py-1.5 rounded bg-gray-700 text-white text-[11px] font-semibold">
                  Learn More
                </span>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-gray-400 text-center mt-4">
            Every lead captured from this ad flows directly into your OperReach Leads Directory with instant AI SMS + Voice follow-up.
          </p>
        </div>
      </div>

      {/* Active Campaigns & Ad Bank Ledger */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-[#24282B] border border-gray-800 rounded-xl p-5 text-white">
          <div className="flex items-center gap-2 mb-4">
            <TrendingUp size={16} className="text-emerald-400" />
            <h2 className="text-base font-semibold">
              Active &amp; Recent Campaigns ({campaigns.length})
            </h2>
          </div>

          {campaigns.length === 0 ? (
            <p className="text-xs text-gray-500 py-8 text-center">
              No campaigns launched yet. Connect your Facebook Ad Account or fund your Ad Bank above to launch your first ad!
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-gray-800 text-gray-400 uppercase">
                    <th className="py-2.5 pr-4">Campaign</th>
                    <th className="py-2.5 px-3">Target</th>
                    <th className="py-2.5 px-3">Budget</th>
                    <th className="py-2.5 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-800">
                  {campaigns.map((c) => (
                    <tr key={c.id}>
                      <td className="py-3 pr-4">
                        <div className="font-semibold text-white">{c.name}</div>
                        <div className="text-[11px] text-gray-400">
                          {c.location_label} ({c.radius_miles}mi)
                          {c.meta_campaign_id
                            ? ` • Meta ID: ${c.meta_campaign_id}`
                            : ""}
                        </div>
                      </td>
                      <td className="py-3 px-3">{c.lead_target_type}</td>
                      <td className="py-3 px-3 text-emerald-400 font-semibold">
                        ${(Number(c.total_charged_cents || 0) / 100).toFixed(2)}
                      </td>
                      <td className="py-3 px-3">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                          {c.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-[#24282B] border border-gray-800 rounded-xl p-5 text-white">
          <h2 className="text-base font-semibold mb-4">Ad Bank Ledger</h2>
          {transactions.length === 0 ? (
            <p className="text-xs text-gray-500 py-8 text-center">
              No wallet transactions yet.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1 text-xs">
              {transactions.map((tx) => {
                const isCredit = Number(tx.amount_cents) >= 0;
                return (
                  <div
                    key={tx.id}
                    className="bg-[#111315] border border-gray-800 rounded-lg p-3 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-gray-200 truncate">
                        {tx.description || tx.tx_type}
                      </div>
                      <div className="text-[10px] text-gray-500">
                        Bal: $
                        {(Number(tx.balance_after_cents || 0) / 100).toFixed(2)}
                      </div>
                    </div>
                    <span
                      className={`font-semibold whitespace-nowrap ${
                        isCredit ? "text-emerald-400" : "text-rose-400"
                      }`}
                    >
                      {isCredit ? "+" : "-"}$
                      {(Math.abs(Number(tx.amount_cents || 0)) / 100).toFixed(
                        2
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
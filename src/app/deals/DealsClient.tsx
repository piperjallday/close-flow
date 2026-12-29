"use client";

import { useState, useMemo, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Plus,
  Sparkles,
  Lock,
  CheckCircle2,
  Building2,
  Calendar,
  X,
  ExternalLink,
  Trash2,
  RefreshCw,
  MessageSquare,
  Clock,
  Phone,
  Mail,
  FileText,
} from "lucide-react";
import AppShell from "../../components/AppShell";
import { createClient } from "../../lib/supabase/client";

interface DealsClientProps {
  userEmail: string;
  tenantId: string;
  themeMode: string;
  brandColor: string;
  hasOperDealSubscription: boolean;
  isFounderUnlimited?: boolean;
  initialAutoCongratsSms?: boolean;
  initialDeals: any[];
  listings: any[];
  teamEmails: string[];
}

export default function DealsClient({
  userEmail,
  tenantId,
  themeMode,
  hasOperDealSubscription,
  isFounderUnlimited = false,
  initialAutoCongratsSms = true,
  initialDeals,
  listings,
  teamEmails,
}: DealsClientProps) {
  const supabase = useMemo(() => createClient(), []);
  const [deals, setDeals] = useState<any[]>(initialDeals || []);
  const [searchQuery, setSearchQuery] = useState("");
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [syncingOperDeal, setSyncingOperDeal] = useState(false);
  const [syncBanner, setSyncBanner] = useState("");
  const [syncErrorBanner, setSyncErrorBanner] = useState("");
  const [liveBridgeEntitled, setLiveBridgeEntitled] = useState<boolean>(
    hasOperDealSubscription
  );
  const [autoCongratsSms, setAutoCongratsSms] = useState<boolean>(
    initialAutoCongratsSms
  );
  const [togglingAutoSms, setTogglingAutoSms] = useState(false);
  const [sendingCongratsId, setSendingCongratsId] = useState<string | null>(
    null
  );
  const [receiptModalDeal, setReceiptModalDeal] = useState<any | null>(null);

  const [form, setForm] = useState({
    selectedListingId: "",
    clientName: "",
    clientEmail: "",
    clientPhone: "",
    hasSecondClient: false,
    secondClientName: "",
    secondClientEmail: "",
    secondClientPhone: "",
    clientsMarried: false,
    propertyAddress: "",
    dealValue: "",
    mlsNumber: "",
    dealSide: "Buyer",
    stage: "Active Offers",
    closingDate: "",
    assignedAgentEmail: userEmail || "",
    notes: "",
  });

  const isLight = themeMode === "light";
  const cardSurface = isLight
    ? "bg-white border-slate-200 text-slate-900 shadow-xs"
    : "bg-[#24282B] border-gray-800 text-white";
  const subSurface = isLight
    ? "bg-slate-50 border-slate-200 text-slate-900"
    : "bg-[#1A1D1F] border-gray-800 text-white";
  const inputSurface = isLight
    ? "bg-white border-slate-300 text-slate-900"
    : "bg-[#111315] border-gray-700 text-white";
  const mutedText = isLight ? "text-slate-500" : "text-gray-400";

  const handleSyncOperDeal = useCallback(async (silent = false) => {
    setSyncingOperDeal(true);
    if (!silent) {
      setSyncBanner("");
      setSyncErrorBanner("");
    }
    try {
      const res = await fetch("/api/integrations/operdeal/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "pull" }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.status === 403 || data?.code === "BOTH_APPS_SUBSCRIPTION_REQUIRED") {
        setLiveBridgeEntitled(false);
        if (!silent) {
          setSyncErrorBanner(
            data?.error ||
              "Both Paid Apps Required: You must have an active paid subscription to both OperReach and OperDeal to sync deal cards and send automated milestone texts."
          );
        }
        return;
      }

      if (data?.ok) {
        setLiveBridgeEntitled(true);
      }
      if (Array.isArray(data?.deals)) {
        setDeals(data.deals);
      }

      // If any outbound congrats SMS went out during this sync, surface receipt banner even on auto-sync!
      if (Array.isArray(data?.receipts) && data.receipts.length > 0) {
        const latest = data.receipts[0];
        const copyNote = latest.agentSmsReceiptTo
          ? ` (SMS receipt copy sent to ${latest.agentSmsReceiptTo})`
          : latest.agentEmailReceiptTo
          ? ` (Email receipt copy sent to ${latest.agentEmailReceiptTo})`
          : "";
        setSyncBanner(
          `Receipt ✓ Sent ${latest.recipientSide}-Side ${latest.milestoneLabel} text to ${latest.toName} (${latest.toPhone}) for ${latest.propertyAddress}${copyNote}.`
        );
      } else if (!silent) {
        if (data?.ok) {
          const smsNote =
            data.smsQueued > 0
              ? ` • ${data.smsQueued} congrats SMS queued for 9 AM.`
              : "";
          setSyncBanner(
            `Synced ${data.processed || 0} active deal card(s) & associated clients from OperDeal${smsNote}`
          );
        } else if (data?.error) {
          setSyncErrorBanner(data.error);
        }
      }
    } catch {
      if (!silent) {
        setSyncErrorBanner("Could not reach OperDeal right now.");
      }
    } finally {
      setSyncingOperDeal(false);
    }
  }, []);

  useEffect(() => {
    if (hasOperDealSubscription || isFounderUnlimited) {
      handleSyncOperDeal(true);
    }
  }, [handleSyncOperDeal, hasOperDealSubscription, isFounderUnlimited]);

  useEffect(() => {
    if (!tenantId) return;
    const channel = supabase
      .channel(`operreach-deals-${tenantId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "leads",
          filter: `tenant_id=eq.${tenantId}`,
        },
        async () => {
          const { data } = await supabase
            .from("leads")
            .select("*")
            .eq("tenant_id", tenantId)
            .in("status", ["Active Offers", "Fav Offers", "Closed Deals"])
            .order("created_at", { ascending: false });
          if (data) {
            setDeals(
              data.map((d) => ({
                ...d,
                status: d.status === "Fav Offers" ? "Active Offers" : d.status,
              }))
            );
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, tenantId]);

  const handleToggleAutoCongrats = async () => {
    if (togglingAutoSms) return;
    const nextVal = !autoCongratsSms;
    setAutoCongratsSms(nextVal);
    setTogglingAutoSms(true);
    try {
      const res = await fetch("/api/integrations/operdeal/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle_auto_sms", enabled: nextVal }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAutoCongratsSms(!nextVal);
        setSyncErrorBanner(
          data?.error ||
            "Both Paid Apps Required: Subscribe to both OperReach and OperDeal to enable automated milestone congratulation texts."
        );
        return;
      }
      setSyncErrorBanner("");
      setSyncBanner(
        nextVal
          ? "Side-aware milestone congratulation texts & agent SMS receipts enabled (9 AM – 7 PM)."
          : "Automated milestone congratulation texts paused."
      );
    } finally {
      setTogglingAutoSms(false);
    }
  };

  const handleSendCongratsManual = async (
    deal: any,
    milestoneOverride?: "under_contract" | "clear_to_close" | "closed"
  ) => {
    const qual = deal.qualification_data || {};
    const inferredMilestone =
      milestoneOverride ||
      (deal.status === "Closed Deals" || qual.operdeal_status === "Closed"
        ? "closed"
        : qual.operdeal_substage === "Clear to Close"
        ? "clear_to_close"
        : "under_contract");

    setSendingCongratsId(deal.id);
    setSyncBanner("");
    setSyncErrorBanner("");
    try {
      const res = await fetch("/api/integrations/operdeal/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_congrats",
          dealId: deal.id,
          milestone: inferredMilestone,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSyncErrorBanner(
          data?.error || "Could not send congratulation SMS."
        );
        return;
      }
      const updatedDeal = {
        ...deal,
        qualification_data: data.qualification_data,
      };
      setDeals((prev) =>
        prev.map((d) => (d.id === deal.id ? updatedDeal : d))
      );
      if (data?.receipt) {
        const rc = data.receipt;
        const copyWhere = rc.agentSmsReceiptTo
          ? ` • Receipt copy texted to you (${rc.agentSmsReceiptTo})`
          : rc.agentEmailReceiptTo
          ? ` • Receipt copy emailed to ${rc.agentEmailReceiptTo}`
          : "";
        setSyncBanner(
          `Receipt ✓ Sent ${rc.recipientSide}-Side ${rc.milestoneLabel} text to ${rc.toName} (${rc.toPhone})${copyWhere}.`
        );
        setReceiptModalDeal(updatedDeal);
      }
    } finally {
      setSendingCongratsId(null);
    }
  };

  const handleSelectWorkspaceListing = (listingId: string) => {
    if (!listingId) {
      setForm((prev) => ({ ...prev, selectedListingId: "" }));
      return;
    }
    const found = listings.find((l) => l.id === listingId);
    if (!found) return;

    setForm((prev) => ({
      ...prev,
      selectedListingId: found.id,
      propertyAddress: found.address || prev.propertyAddress,
      dealValue: found.price ? String(found.price) : prev.dealValue,
      mlsNumber: found.mls_number || prev.mlsNumber,
      dealSide: found.is_borrowed ? "Buyer" : "Seller",
      stage: found.status === "Sold" ? "Closed Deals" : "Active Offers",
      clientName: found.seller_contacts?.primary?.name || prev.clientName,
      clientEmail: found.seller_contacts?.primary?.email || prev.clientEmail,
      clientPhone: found.seller_contacts?.primary?.phone || prev.clientPhone,
      hasSecondClient: Boolean(found.seller_contacts?.has_second_seller || found.seller_contacts?.secondary?.name),
      secondClientName: found.seller_contacts?.secondary?.name || prev.secondClientName,
      secondClientEmail: found.seller_contacts?.secondary?.email || prev.secondClientEmail,
      secondClientPhone: found.seller_contacts?.secondary?.phone || prev.secondClientPhone,
      clientsMarried: Boolean(found.seller_contacts?.married),
    }));
  };

  const handleAddManualDeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.clientName.trim() || !form.propertyAddress.trim()) {
      setErrorMsg("Client Name and Property Address are required.");
      return;
    }

    setSaving(true);
    setErrorMsg("");

    try {
      const nowIso = new Date().toISOString();
      const dealValueNum = Number(form.dealValue) || 0;
      const tagLabel = `${form.dealSide} Deal${
        form.mlsNumber ? ` • MLS #${form.mlsNumber}` : ""
      }`;

      const payload: Record<string, any> = {
        ...(tenantId ? { tenant_id: tenantId } : {}),
        full_name: form.clientName.trim(),
        email: form.clientEmail.trim() || null,
        phone: form.clientPhone.trim() || null,
        location: form.propertyAddress.trim(),
        estimated_value: dealValueNum,
        lead_role: form.dealSide === "Seller" ? "Seller" : "Buyer",
        status: form.stage,
        tag: tagLabel,
        source: hasOperDealSubscription
          ? "OperDeal Synced Deal"
          : "Manual Deal Entry",
        added_via: hasOperDealSubscription ? "OperDeal" : "Manual Deal",
        assigned_agent_email: form.assignedAgentEmail || userEmail || null,
        ...(form.stage === "Closed Deals" ? { closed_at: nowIso } : {}),
        notes: form.notes.trim() || null,
        qualification_data: {
          manual_deal: !hasOperDealSubscription,
          operdeal_synced: hasOperDealSubscription,
          operdeal_status:
            form.stage === "Closed Deals" ? "Closed" : "Under Contract",
          listing_id: form.selectedListingId || null,
          property_address: form.propertyAddress.trim(),
          mls_number: form.mlsNumber.trim() || null,
          deal_side: form.dealSide,
          closing_date: form.closingDate || null,
          co_client: form.hasSecondClient && (form.secondClientName.trim() || form.secondClientEmail.trim() || form.secondClientPhone.trim())
            ? {
                name: form.secondClientName.trim(),
                email: form.secondClientEmail.trim(),
                phone: form.secondClientPhone.trim(),
                married: Boolean(form.clientsMarried),
              }
            : null,
        },
        last_activity_label:
          form.stage === "Closed Deals" ? "Deal Closed" : "Active Offer Added",
        last_activity_at: nowIso,
      };

      const { data, error } = await supabase
        .from("leads")
        .insert([payload])
        .select()
        .single();

      if (error || !data) {
        throw new Error(error?.message || "Could not save deal.");
      }

      setDeals((prev) => [data, ...prev]);
      setIsAddOpen(false);

      if (autoCongratsSms && data.phone && (isFounderUnlimited || liveBridgeEntitled)) {
        void handleSendCongratsManual(
          data,
          form.stage === "Closed Deals" ? "closed" : "under_contract"
        );
      }

      setForm({
        selectedListingId: "",
        clientName: "",
        clientEmail: "",
        clientPhone: "",
    hasSecondClient: false,
    secondClientName: "",
    secondClientEmail: "",
    secondClientPhone: "",
    clientsMarried: false,
        propertyAddress: "",
        dealValue: "",
        mlsNumber: "",
        dealSide: "Buyer",
        stage: "Active Offers",
        closingDate: "",
        assignedAgentEmail: userEmail || "",
        notes: "",
      });
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to save deal.");
    } finally {
      setSaving(false);
    }
  };

  const handleStageToggle = async (deal: any, nextStage: string) => {
    const nowIso = new Date().toISOString();
    const nextOdStatus =
      nextStage === "Closed Deals" ? "Closed" : "Under Contract";
    const updatedQual = {
      ...(deal.qualification_data || {}),
      operdeal_status: nextOdStatus,
    };

    setDeals((prev) =>
      prev.map((d) =>
        d.id === deal.id
          ? { ...d, status: nextStage, qualification_data: updatedQual }
          : d
      )
    );
    await supabase
      .from("leads")
      .update({
        status: nextStage,
        ...(nextStage === "Closed Deals" ? { closed_at: nowIso } : {}),
        qualification_data: updatedQual,
        last_activity_label: `Moved to ${nextStage}`,
        last_activity_at: nowIso,
      })
      .eq("id", deal.id);

    if (
      nextStage === "Closed Deals" &&
      autoCongratsSms &&
      deal.phone &&
      (isFounderUnlimited || liveBridgeEntitled)
    ) {
      const sentArr: string[] = Array.isArray(updatedQual.operdeal_congrats_sent)
        ? updatedQual.operdeal_congrats_sent
        : [];
      const alreadyClosedTexted = sentArr.some((k) =>
        String(k).startsWith("closed:")
      );
      if (!alreadyClosedTexted) {
        void handleSendCongratsManual(
          { ...deal, status: nextStage, qualification_data: updatedQual },
          "closed"
        );
      }
    }
  };

  const handleDeleteDeal = async (id: string) => {
    if (!confirm("Remove this deal from the pipeline?")) return;
    setDeals((prev) => prev.filter((d) => d.id !== id));
    await supabase.from("leads").delete().eq("id", id);
  };

  const filteredDeals = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return deals;
    return deals.filter((d) => {
      const addr =
        d.qualification_data?.property_address || d.location || "";
      const side = d.qualification_data?.deal_side || d.lead_role || "";
      return (
        String(d.full_name || d.name || "")
          .toLowerCase()
          .includes(q) ||
        String(addr).toLowerCase().includes(q) ||
        String(d.tag || "").toLowerCase().includes(q) ||
        String(side).toLowerCase().includes(q)
      );
    });
  }, [deals, searchQuery]);

  const closedVolume = deals
    .filter((d) => d.status === "Closed Deals")
    .reduce((sum, d) => sum + Number(d.estimated_value || 0), 0);

  const pendingVolume = deals
    .filter((d) => d.status === "Active Offers")
    .reduce((sum, d) => sum + Number(d.estimated_value || 0), 0);

  const hasAnySyncedDeal = isFounderUnlimited || liveBridgeEntitled;

  const agentOptions = Array.from(
    new Set([userEmail, ...teamEmails].filter(Boolean))
  );

  const modalReceipts: any[] = Array.isArray(
    receiptModalDeal?.qualification_data?.operdeal_sms_receipts
  )
    ? receiptModalDeal.qualification_data.operdeal_sms_receipts
    : [];

  return (
    <AppShell
      userEmail={userEmail}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search deals by client, property address, side, or tag..."
    >
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <div>
          <h1 className="text-2xl font-semibold">
            Deals &amp; Closing Pipeline
          </h1>
          <p className={`text-sm ${mutedText}`}>
            {hasAnySyncedDeal
              ? "Active & awaiting OperDeal contracts synced with our associated clients, milestones & SMS receipts"
              : "Track active offers and closed transaction volume manually, or connect OperDeal to automate"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={syncingOperDeal}
            onClick={() => handleSyncOperDeal(false)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/40 text-purple-200 transition cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              size={13}
              className={`text-purple-400 ${
                syncingOperDeal ? "animate-spin" : ""
              }`}
            />
            <span>
              {syncingOperDeal ? "Syncing OperDeal..." : "Sync OperDeal Now"}
            </span>
          </button>

          <button
            type="button"
            disabled={togglingAutoSms}
            onClick={handleToggleAutoCongrats}
            title="Automatically send side-aware congratulation texts + agent SMS/email receipt copy"
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition cursor-pointer ${
              autoCongratsSms
                ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                : "bg-gray-800 border-gray-700 text-gray-400"
            }`}
          >
            <MessageSquare size={13} />
            <span>
              Auto-Congrats &amp; Receipt: {autoCongratsSms ? "ON" : "OFF"}
            </span>
          </button>

          {!hasAnySyncedDeal && (
            <Link
              href="/settings"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 transition"
            >
              <Lock size={13} />
              <span>Unlock OperDeal Bundle (Save 20%)</span>
            </Link>
          )}

          <button
            type="button"
            onClick={() => {
              setErrorMsg("");
              setIsAddOpen(true);
            }}
            className="inline-flex items-center gap-1.5 bg-green-600 hover:bg-green-500 text-white text-xs sm:text-sm font-semibold px-4 py-2 rounded-lg transition cursor-pointer"
          >
            <Plus size={16} />
            <span>Add Deal</span>
          </button>
        </div>
      </div>

      {syncErrorBanner && (
        <div className="mb-4 rounded-xl bg-red-500/15 border border-red-500/40 px-4 py-3 text-xs text-red-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Lock size={14} className="text-red-400 shrink-0" />
            <span>{syncErrorBanner}</span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/settings"
              className="px-3 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white font-semibold"
            >
              Manage Subscriptions in Settings →
            </Link>
            <button
              type="button"
              onClick={() => setSyncErrorBanner("")}
              className="text-red-300 hover:text-white cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {syncBanner && (
        <div className="mb-4 rounded-xl bg-emerald-500/15 border border-emerald-500/35 px-4 py-2.5 text-xs text-emerald-200 flex items-center justify-between gap-2">
          <span>{syncBanner}</span>
          <button
            type="button"
            onClick={() => setSyncBanner("")}
            className="text-emerald-300 hover:text-white cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {hasAnySyncedDeal ? (
        <div className="mb-6 bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 text-emerald-400">
            <CheckCircle2 size={17} className="shrink-0" />
            <span>
              <strong>OperDeal Live Feed Connected (Web, iOS &amp; Android):</strong>{" "}
              Pulls active &amp; awaiting-acceptance deals, matches{" "}
              <strong>our Contract Party</strong> (Buyer or Seller), tracks
              milestones, and sends you a receipt copy whenever a text goes out.
            </span>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 font-semibold">
            {isFounderUnlimited
              ? "Founder Unlimited • Both Apps Active"
              : "2-App Bundle Active"}
          </span>
        </div>
      ) : (
        <div className="mb-6 bg-purple-500/10 border border-purple-500/35 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-start gap-3 max-w-3xl">
            <Sparkles size={18} className="text-purple-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold text-sm text-purple-200">
                Subscribe to OperDeal for Automated Live Deal &amp; Closing Tracking
              </div>
              <p className={mutedText}>
                You can manually add deals below, or subscribe to both{" "}
                <strong>OperReach</strong> and <strong>OperDeal</strong> to sync
                live deals across Web, iOS, and Android.
              </p>
            </div>
          </div>
          <Link
            href="/settings"
            className="px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-semibold shrink-0 inline-flex items-center gap-1.5"
          >
            <span>Subscribe to OperDeal</span>
            <ExternalLink size={13} />
          </Link>
        </div>
      )}

      {/* Volume Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <div className={`p-6 rounded-xl border ${cardSurface}`}>
          <div className={`text-sm mb-1 ${mutedText}`}>Closed Volume</div>
          <div className="text-3xl font-bold text-emerald-500">
            ${closedVolume.toLocaleString()}
          </div>
        </div>
        <div className={`p-6 rounded-xl border ${cardSurface}`}>
          <div className={`text-sm mb-1 ${mutedText}`}>
            Active &amp; Awaiting Volume
          </div>
          <div className="text-3xl font-bold text-amber-500">
            ${pendingVolume.toLocaleString()}
          </div>
        </div>
        <div className={`p-6 rounded-xl border ${cardSurface}`}>
          <div className={`text-sm mb-1 ${mutedText}`}>
            Tracked Deals in Pipeline
          </div>
          <div className="text-3xl font-bold">{deals.length}</div>
        </div>
      </div>

      {/* Deals Table */}
      <div className={`rounded-xl border overflow-x-auto ${cardSurface}`}>
        <table className="w-full text-left border-collapse">
          <thead>
            <tr
              className={`border-b text-xs uppercase ${
                isLight
                  ? "border-slate-200 text-slate-500"
                  : "border-gray-800 text-gray-400"
              }`}
            >
              <th className="py-3.5 px-6">Our Client &amp; Property</th>
              <th className="py-3.5 px-4">Deal Value</th>
              <th className="py-3.5 px-4">Our Side</th>
              <th className="py-3.5 px-4">Milestones &amp; SMS Receipt</th>
              <th className="py-3.5 px-4">Est. Closing</th>
              <th className="py-3.5 px-4">Stage</th>
              <th className="py-3.5 px-6 text-right">Actions</th>
            </tr>
          </thead>
          <tbody
            className={`divide-y text-sm ${
              isLight ? "divide-slate-100" : "divide-gray-800"
            }`}
          >
            {filteredDeals.length === 0 ? (
              <tr>
                <td colSpan={7} className={`py-10 text-center ${mutedText}`}>
                  No active or awaiting deals yet. Click{" "}
                  <strong>Sync OperDeal Now</strong> or{" "}
                  <strong>+ Add Deal</strong> above.
                </td>
              </tr>
            ) : (
              filteredDeals.map((deal) => {
                const qual = deal.qualification_data || {};
                const propAddr = qual.property_address || deal.location || "—";
                const closingDate =
                  qual.closing_date ||
                  (deal.closed_at ? String(deal.closed_at).slice(0, 10) : "");
                const side = qual.deal_side || deal.lead_role || "Buyer";
                const roleBadge = qual.operdeal_client_role || "";
                const isSynced = Boolean(
                  qual.operdeal_synced ||
                    String(deal.source || "")
                      .toLowerCase()
                      .includes("operdeal")
                );

                const odStage =
                  qual.operdeal_substage ||
                  qual.operdeal_status ||
                  (deal.status === "Closed Deals" ? "Closed" : "Under Contract");

                const sentList: string[] = Array.isArray(
                  qual.operdeal_congrats_sent
                )
                  ? qual.operdeal_congrats_sent
                      .map(String)
                      .filter((s: string) => !s.endsWith(":historical"))
                  : [];
                const queuedList: any[] = Array.isArray(
                  qual.operdeal_queued_sms
                )
                  ? qual.operdeal_queued_sms
                  : [];
                const dealReceipts: any[] = Array.isArray(
                  qual.operdeal_sms_receipts
                )
                  ? qual.operdeal_sms_receipts
                  : [];

                const lastSentLabel = sentList.some((s) =>
                  s.startsWith("closed:")
                )
                  ? "Closing Congrats Sent"
                  : sentList.some((s) => s.startsWith("clear_to_close:"))
                  ? "Clear-to-Close SMS Sent"
                  : sentList.some((s) => s.startsWith("under_contract:"))
                  ? "Under Contract SMS Sent"
                  : "";

                const sideBadgeColor =
                  side === "Seller"
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                    : side === "Dual"
                    ? "bg-amber-500/15 text-amber-300 border-amber-500/35"
                    : "bg-sky-500/15 text-sky-300 border-sky-500/35";

                const clientDisplayPhone =
                  qual.our_client_phone || deal.phone || "";
                const clientDisplayEmail =
                  qual.our_client_email || deal.email || "";

                return (
                  <tr
                    key={deal.id}
                    className={
                      isLight
                        ? "hover:bg-slate-50 transition-colors"
                        : "hover:bg-[#2A2E32]/60 transition-colors"
                    }
                  >
                    <td className="py-4 px-6">
                      <div className="font-semibold">
                        {deal.full_name || deal.name || "Unnamed Client"}
                      </div>
                      <div className={`text-xs mt-0.5 ${mutedText}`}>
                        {propAddr}
                      </div>
                      {(clientDisplayPhone || clientDisplayEmail) && (
                        <div className="text-[11px] text-gray-300 mt-1 flex flex-wrap items-center gap-3">
                          {clientDisplayPhone && (
                            <span className="inline-flex items-center gap-1">
                              <Phone size={11} className="text-emerald-400" />
                              {clientDisplayPhone}
                            </span>
                          )}
                          {clientDisplayEmail && (
                            <span className="inline-flex items-center gap-1">
                              <Mail size={11} className="text-sky-400" />
                              {clientDisplayEmail}
                            </span>
                          )}
                        </div>
                      )}
                      {(qual.operdeal_financing ||
                        qual.title_company ||
                        qual.co_broke_agent) && (
                        <div className="text-[11px] text-gray-400 mt-1 flex flex-wrap gap-2">
                          {qual.operdeal_financing && (
                            <span className="px-1.5 py-0.5 rounded bg-gray-700/50 text-gray-300">
                              {qual.operdeal_financing}
                            </span>
                          )}
                          {qual.title_company && (
                            <span>Title: {qual.title_company}</span>
                          )}
                          {qual.co_broke_agent && (
                            <span>Co-Broke: {qual.co_broke_agent}</span>
                          )}
                        </div>
                      )}
                    </td>

                    <td className="py-4 px-4 text-emerald-500 font-semibold">
                      ${Number(deal.estimated_value || 0).toLocaleString()}
                    </td>

                    <td className="py-4 px-4 text-xs">
                      <span
                        className={`inline-block font-semibold px-2.5 py-0.5 rounded-full border ${sideBadgeColor}`}
                      >
                        {side} Side
                      </span>
                      {roleBadge && (
                        <div className={`text-[11px] mt-1 ${mutedText}`}>
                          {roleBadge}
                        </div>
                      )}
                      <span
                        className={`inline-block mt-1 text-[10px] px-2 py-0.5 rounded-full ${
                          isSynced
                            ? "bg-purple-500/15 text-purple-300 border border-purple-500/30"
                            : "bg-gray-500/15 text-gray-400"
                        }`}
                      >
                        {isSynced ? "OperDeal Synced" : "Manual Entry"}
                      </span>
                    </td>

                    <td className="py-4 px-4 text-xs space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-md font-semibold text-[11px] ${
                            odStage === "Closed"
                              ? "bg-emerald-500/20 text-emerald-300"
                              : odStage === "Awaiting Acceptance"
                              ? "bg-amber-500/20 text-amber-300"
                              : odStage === "Clear to Close"
                              ? "bg-sky-500/20 text-sky-300"
                              : "bg-emerald-500/15 text-emerald-300"
                          }`}
                        >
                          {odStage}
                        </span>
                        {Number(qual.operdeal_milestones_total || 0) > 0 &&
                          odStage !== "Awaiting Acceptance" && (
                            <span className={`text-[11px] ${mutedText}`}>
                              {qual.operdeal_milestones_done || 0}/
                              {qual.operdeal_milestones_total} done
                            </span>
                          )}
                      </div>

                      {odStage !== "Awaiting Acceptance" &&
                        qual.operdeal_next_milestone && (
                          <div className="text-[11px] text-sky-300">
                            Next: {qual.operdeal_next_milestone}
                          </div>
                        )}

                      {dealReceipts.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => setReceiptModalDeal(deal)}
                          className="text-[11px] text-emerald-400 hover:text-emerald-300 underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <FileText size={12} />
                          <span>
                            Receipt ✓ View Sent Copy ({dealReceipts.length})
                          </span>
                        </button>
                      ) : lastSentLabel ? (
                        <div className="text-[11px] text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 size={12} />
                          <span>{lastSentLabel}</span>
                        </div>
                      ) : queuedList.length > 0 ? (
                        <div className="text-[11px] text-amber-300 flex items-center gap-1">
                          <Clock size={12} />
                          <span>Congrats Queued (9 AM + Receipt)</span>
                        </div>
                      ) : odStage === "Awaiting Acceptance" ? (
                        <div className={`text-[11px] ${mutedText}`}>
                          Waiting on acceptance before texting
                        </div>
                      ) : null}
                    </td>

                    <td className={`py-4 px-4 text-xs ${mutedText}`}>
                      {closingDate ? (
                        <span className="inline-flex items-center gap-1">
                          <Calendar size={12} />
                          {closingDate}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>

                    <td className="py-4 px-4">
                      <select
                        value={
                          deal.status === "Closed Deals"
                            ? "Closed Deals"
                            : "Active Offers"
                        }
                        onChange={(e) =>
                          handleStageToggle(deal, e.target.value)
                        }
                        className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg border outline-none cursor-pointer ${
                          deal.status === "Closed Deals"
                            ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-400"
                            : "bg-amber-500/15 border-amber-500/30 text-amber-400"
                        }`}
                      >
                        <option
                          value="Active Offers"
                          className="bg-[#1A1D1F] text-white"
                        >
                          {odStage === "Awaiting Acceptance"
                            ? "Awaiting Acceptance"
                            : "Under Contract"}
                        </option>
                        <option
                          value="Closed Deals"
                          className="bg-[#1A1D1F] text-white"
                        >
                          Closed Deals
                        </option>
                      </select>
                    </td>

                    <td className="py-4 px-6 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {odStage !== "Awaiting Acceptance" && (
                          <button
                            type="button"
                            disabled={sendingCongratsId === deal.id}
                            onClick={() => handleSendCongratsManual(deal)}
                            title={`Send ${side}-side congratulation text + agent receipt copy`}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/35 text-emerald-300 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                          >
                            {sendingCongratsId === deal.id
                              ? "Sending..."
                              : "Send Congrats"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteDeal(deal.id)}
                          title="Remove deal"
                          className="text-gray-400 hover:text-red-400 p-1.5 rounded-lg cursor-pointer"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* SENT SMS RECEIPT / COPY MODAL */}
      {receiptModalDeal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setReceiptModalDeal(null);
          }}
        >
          <div
            className={`w-full max-w-lg rounded-2xl border p-6 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto ${cardSurface}`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                  Outbound SMS Delivery Receipt &amp; Copy
                </span>
                <h3 className="text-base font-semibold mt-0.5">
                  {receiptModalDeal.full_name || "Client"} •{" "}
                  {receiptModalDeal.qualification_data?.property_address ||
                    receiptModalDeal.location}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReceiptModalDeal(null)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {modalReceipts.length === 0 ? (
              <p className={`text-xs ${mutedText}`}>
                No congratulation SMS receipts recorded for this deal yet.
              </p>
            ) : (
              <div className="space-y-3">
                {modalReceipts.map((rc: any, idx: number) => (
                  <div
                    key={rc.id || idx}
                    className={`rounded-xl border p-3.5 text-xs space-y-2 ${subSurface}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-semibold">
                        ✓ {rc.recipientSide} Side • {rc.milestoneLabel}
                      </span>
                      <span className={mutedText}>
                        {rc.sentAt
                          ? new Date(rc.sentAt).toLocaleString()
                          : ""}
                      </span>
                    </div>
                    <div className="text-[11px] text-gray-300 space-y-0.5">
                      <div>
                        <strong>Sent To Client:</strong> {rc.toName} (
                        {rc.toPhone})
                      </div>
                      {rc.agentSmsReceiptTo && (
                        <div className="text-emerald-400">
                          <strong>Agent SMS Copy Sent To:</strong>{" "}
                          {rc.agentSmsReceiptTo}
                        </div>
                      )}
                      {rc.agentEmailReceiptTo && (
                        <div className="text-sky-400">
                          <strong>Agent Email Copy Sent To:</strong>{" "}
                          {rc.agentEmailReceiptTo}
                        </div>
                      )}
                    </div>
                    <div className="rounded-lg bg-black/30 border border-gray-700/70 p-3 text-xs leading-relaxed text-gray-100">
                      &ldquo;{rc.body}&rdquo;
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ADD DEAL MODAL */}
      {isAddOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            className={`w-full max-w-lg rounded-2xl border p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto ${cardSurface}`}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold">Add Deal to Pipeline</h2>
                <p className={`text-xs ${mutedText}`}>
                  Select a listing in your system to auto-populate property
                  details, or enter a custom property below
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddOpen(false)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={19} />
              </button>
            </div>

            <form onSubmit={handleAddManualDeal} className="space-y-3.5 text-xs">
              <div className={`p-3 rounded-xl border ${subSurface}`}>
                <label className="block font-semibold mb-1.5 flex items-center gap-1.5">
                  <Building2 size={13} className="text-emerald-400" />
                  <span>
                    Select Listing in System to Auto-Populate (Optional)
                  </span>
                </label>
                <select
                  value={form.selectedListingId}
                  onChange={(e) =>
                    handleSelectWorkspaceListing(e.target.value)
                  }
                  className={`w-full border rounded-lg px-3 py-2 outline-none ${inputSurface}`}
                >
                  <option value="">
                    — Custom / Off-System Property (Enter Manually) —
                  </option>
                  {listings.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.address} ($
                      {Number(item.price || 0).toLocaleString()}
                      {item.mls_number ? ` • MLS #${item.mls_number}` : ""})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={`block mb-1 ${mutedText}`}>
                    Client Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Jordan Taylor"
                    value={form.clientName}
                    onChange={(e) =>
                      setForm({ ...form, clientName: e.target.value })
                    }
                    className={`w-full border rounded-lg px-3 py-2 outline-none ${inputSurface}`}
                  />
                </div>
                <div>
                  <label className={`block mb-1 ${mutedText}`}>
                    Representation Side
                  </label>
                  <select
                    value={form.dealSide}
                    onChange={(e) =>
                      setForm({ ...form, dealSide: e.target.value })
                    }
                    className={`w-full border rounded-lg px-3 py-2 outline-none ${inputSurface}`}
                  >
                    <option value="Buyer">Buyer Side</option>
                    <option value="Seller">Listing / Seller Side</option>
                    <option value="Dual">Dual / Both Sides</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={`block mb-1 ${mutedText}`}>
                    Client Phone
                  </label>
                  <input
                    type="tel"
                    placeholder="(904) 555-0199"
                    value={form.clientPhone}
                    onChange={(e) =>
                      setForm({ ...form, clientPhone: e.target.value })
                    }
                    className={`w-full border rounded-lg px-3 py-2 outline-none ${inputSurface}`}
                  />
                </div>
                <div>
                  <label className={`block mb-1 ${mutedText}`}>
                    Client Email
                  </label>
                  <input
                    type="email"
                    placeholder="client@email.com"
                    value={form.clientEmail}
                    onChange={(e) =>
                      setForm({ ...form, clientEmail: e.target.value })
                    }
                    className={`w-full border rounded-lg px-3 py-2 outline-none ${inputSurface}`}
                  />
                </div>
              </div>

              <div>
                <label className={`block mb-1 ${mutedText}`}>
                  Property Address *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. 2121 Flesher Ave, Jacksonville, FL 32207"
                  value={form.propertyAddress}
                  onChange={(e) =>
                    setForm({ ...form, propertyAddress: e.target.value })
                  }
                  className={`w-full border rounded-lg px-3 py-2 outline-none ${inputSurface}`}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={`block mb-1 ${mutedText}`}>
                    Contract / Deal Price ($) *
                  </label>
                  <input
                    type="number"
                    required
                    placeholder="385000"
                    value={form.dealValue}
                    onChange={(e) =>
                      setForm({ ...form, dealValue: e.target.value })
                    }
                    className={`w-full border rounded-lg px-3 py-2 outline-none ${inputSurface}`}
                  />
                </div>
                <div>
                  <label className={`block mb-1 ${mutedText}`}>
                    MLS # (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="2177959"
                    value={form.mlsNumber}
                    onChange={(e) =>
                      setForm({ ...form, mlsNumber: e.target.value })
                    }
                    className={`w-full border rounded-lg px-3 py-2 outline-none ${inputSurface}`}
                  />
                </div>
                <div>
                  <label className={`block mb-1 ${mutedText}`}>
                    Est. Closing Date
                  </label>
                  <input
                    type="date"
                    value={form.closingDate}
                    onChange={(e) =>
                      setForm({ ...form, closingDate: e.target.value })
                    }
                    className={`w-full border rounded-lg px-3 py-2 outline-none ${inputSurface}`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={`block mb-1 ${mutedText}`}>
                    Pipeline Stage
                  </label>
                  <select
                    value={form.stage}
                    onChange={(e) =>
                      setForm({ ...form, stage: e.target.value })
                    }
                    className={`w-full border rounded-lg px-3 py-2 outline-none ${inputSurface}`}
                  >
                    <option value="Active Offers">
                      Active Offers / Under Contract
                    </option>
                    <option value="Closed Deals">Closed Deals</option>
                  </select>
                </div>
                <div>
                  <label className={`block mb-1 ${mutedText}`}>
                    Assigned Agent
                  </label>
                  <select
                    value={form.assignedAgentEmail}
                    onChange={(e) =>
                      setForm({ ...form, assignedAgentEmail: e.target.value })
                    }
                    className={`w-full border rounded-lg px-3 py-2 outline-none ${inputSurface}`}
                  >
                    {agentOptions.map((em) => (
                      <option key={em} value={em}>
                        {em}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {errorMsg && (
                <div className="bg-red-500/15 border border-red-500/40 text-red-400 p-2.5 rounded-lg">
                  {errorMsg}
                </div>
              )}

              <div className="flex justify-end gap-2.5 pt-2 border-t border-gray-800">
                <button
                  type="button"
                  onClick={() => setIsAddOpen(false)}
                  className="px-4 py-2 text-gray-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-lg bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white font-semibold cursor-pointer"
                >
                  {saving ? "Saving Deal..." : "Save Deal"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
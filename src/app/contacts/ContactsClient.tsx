"use client";

import { useState, useMemo, useEffect, useCallback } from "react";
import {
  Plus,
  Mail,
  Phone,
  Trash2,
  X,
  UserCheck,
  Tag,
  CheckCircle2,
  Link2,
  Unlink,
  Pencil,
  PauseCircle,
  PlayCircle,
  Briefcase,
  HelpCircle,
} from "lucide-react";
import AppShell from "../../components/AppShell";
import { createClient } from "../../lib/supabase/client";

const STAGES = [
  "New Leads",
  "Contacted",
  "Property Tours",
  "Active Offers",
  "Closed Deals",
  "Co-Broke / Agent",
  "Archived / DNC",
];

const LEAD_ROLES = [
  "Unclassified",
  "Buyer",
  "Seller",
  "Buyer & Seller",
  "Investor",
  "Co-Broke / Agent",
] as const;

const ROLE_FILTERS = [
  "All",
  "Buyer",
  "Seller",
  "Buyer & Seller",
  "Investor",
  "Co-Broke / Agent",
  "Unclassified",
] as const;

type LeadRole = (typeof LEAD_ROLES)[number];

const KNOWN_BROKERAGE_TAG_REGEX =
  /\b(berkshire\s+hathaway|bhhs|re\s*\/?\s*max|keller\s+williams|coldwell\s+banker|century\s*21|compass|exp\s+realty|sotheby|watson\s+realty|florida\s+homes|exit\s+realty|fathom|lpt\s+realty|dalton\s+wade|co-?broke|buyer'?s?\s+agent)\b/i;

function isBuyersAgentRecord(contact: any): boolean {
  if (!contact) return false;
  if (contact.status === "Co-Broke / Agent") return true;
  if (contact.qualification_data?.is_cobroke_agent) return true;
  const roleStr = String(contact.lead_role || "").toLowerCase();
  if (
    roleStr.includes("agent") ||
    roleStr.includes("co-broke") ||
    roleStr.includes("cobroke") ||
    roleStr.includes("broker")
  ) {
    return true;
  }
  if (KNOWN_BROKERAGE_TAG_REGEX.test(String(contact.tag || ""))) {
    return true;
  }
  return false;
}

function isAiPaused(contact: any): boolean {
  return Boolean(
    contact?.qualification_data?.ai_paused ||
      contact?.qualification_data?.outreach_track === "paused" ||
      contact?.outreach_track === "paused"
  );
}

function resolveLeadRole(contact: any): LeadRole {
  if (isBuyersAgentRecord(contact)) return "Co-Broke / Agent";

  const explicit = String(contact?.lead_role || "").trim().toLowerCase();
  if (explicit && explicit !== "unclassified" && explicit !== "unknown") {
    if (
      explicit.includes("buyer & seller") ||
      explicit.includes("buyer and seller") ||
      (explicit.includes("buyer") && explicit.includes("seller")) ||
      explicit === "both"
    ) {
      return "Buyer & Seller";
    }
    if (explicit.includes("seller") || explicit.includes("listing")) {
      return "Seller";
    }
    if (explicit.includes("invest")) return "Investor";
    if (explicit.includes("buyer")) return "Buyer";
  }

  const assetType = String(
    contact?.qualification_data?.asset_type || ""
  ).toLowerCase();
  const confirmedInQual = Boolean(
    contact?.qualification_data?.lead_role_confirmed
  );
  const tagStr = String(contact?.tag || "").toLowerCase();
  const raw = confirmedInQual ? `${assetType} ${tagStr}` : tagStr;

  if (
    raw.includes("buyer & seller") ||
    raw.includes("buyer and seller") ||
    (raw.includes("buyer") && raw.includes("seller")) ||
    raw === "both"
  ) {
    return "Buyer & Seller";
  }
  if (/\bseller\b/.test(raw)) return "Seller";
  if (/\binvest(or|ment)?\b/.test(raw)) return "Investor";
  if (/\bbuyer\b/.test(raw)) return "Buyer";

  // Keep unconfirmed / imported contacts as Unclassified instead of guessing Buyer
  return "Unclassified";
}

function normalizeEmail(email?: string | null): string {
  return (email || "").trim().toLowerCase();
}

function normalizePhone(phone?: string | null): string {
  return (phone || "").replace(/\D/g, "");
}

export default function ContactsClient({
  userEmail,
  tenantId,
  initialGmailConnected,
  initialContacts,
}: {
  userEmail: string;
  tenantId: string;
  initialGmailConnected: boolean;
  initialContacts: any[];
}) {
  const supabase = useMemo(() => createClient(), []);
  const [contacts, setContacts] = useState(
    (initialContacts || []).map((c) =>
      c.status === "Fav Offers" ? { ...c, status: "Active Offers" } : c
    )
  );
  const [gmailConnected, setGmailConnected] = useState(initialGmailConnected);
  const [gmailBusy, setGmailBusy] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [stageFilter, setStageFilter] = useState("All");
  const [roleFilter, setRoleFilter] = useState<string>("All");
  const [pausingId, setPausingId] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [duplicateError, setDuplicateError] = useState("");
  const [newContact, setNewContact] = useState<{
    full_name: string;
    email: string;
    phone: string;
    lead_role: LeadRole;
    tag: string;
    status: string;
    estimated_value: string;
  }>({
    full_name: "",
    email: "",
    phone: "",
    lead_role: "Unclassified",
    tag: "Client",
    status: "New Leads",
    estimated_value: "",
  });

  const [editingContact, setEditingContact] = useState<any | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState("");

  const refreshContacts = useCallback(async () => {
    const query = supabase
      .from("leads")
      .select("*")
      .order("created_at", { ascending: false });
    const { data } = tenantId
      ? await query.eq("tenant_id", tenantId)
      : await query;
    if (data) {
      setContacts(
        data.map((c) =>
          c.status === "Fav Offers" ? { ...c, status: "Active Offers" } : c
        )
      );
    }
  }, [supabase, tenantId]);

  useEffect(() => {
    refreshContacts();

    const channel = supabase
      .channel("operreach-contacts-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "leads" },
        (payload) => {
          if (payload.eventType === "INSERT") {
            const row =
              payload.new.status === "Fav Offers"
                ? { ...payload.new, status: "Active Offers" }
                : payload.new;
            setContacts((prev) =>
              prev.some((c) => c.id === row.id) ? prev : [row, ...prev]
            );
          } else if (payload.eventType === "UPDATE") {
            const row =
              payload.new.status === "Fav Offers"
                ? { ...payload.new, status: "Active Offers" }
                : payload.new;
            setContacts((prev) =>
              prev.map((c) => (c.id === row.id ? { ...c, ...row } : c))
            );
          } else if (payload.eventType === "DELETE") {
            setContacts((prev) => prev.filter((c) => c.id !== payload.old?.id));
          }
        }
      )
      .subscribe();

    const onFocus = () => refreshContacts();
    window.addEventListener("focus", onFocus);

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener("focus", onFocus);
    };
  }, [supabase, refreshContacts]);

  const { dedupedContacts, duplicatesHidden } = useMemo(() => {
    const seenEmails = new Set<string>();
    const seenPhones = new Set<string>();
    const sortedByNewest = [...contacts].sort(
      (a, b) =>
        new Date(
          b.last_activity_at || b.updated_at || b.created_at || 0
        ).getTime() -
        new Date(
          a.last_activity_at || a.updated_at || a.created_at || 0
        ).getTime()
    );

    const unique: any[] = [];
    for (const c of sortedByNewest) {
      const emailKey = normalizeEmail(c.email);
      const phoneKey = normalizePhone(c.phone).slice(-10);

      if (emailKey && seenEmails.has(emailKey)) continue;
      if (phoneKey && phoneKey.length >= 7 && seenPhones.has(phoneKey))
        continue;

      if (emailKey) seenEmails.add(emailKey);
      if (phoneKey && phoneKey.length >= 7) seenPhones.add(phoneKey);
      unique.push(c);
    }

    unique.sort((a, b) =>
      (a.full_name || a.name || "").localeCompare(b.full_name || b.name || "")
    );

    return {
      dedupedContacts: unique,
      duplicatesHidden: contacts.length - unique.length,
    };
  }, [contacts]);

  const roleCounts = useMemo(() => {
    const counts: Record<(typeof ROLE_FILTERS)[number], number> = {
      All: dedupedContacts.length,
      Buyer: 0,
      Seller: 0,
      "Buyer & Seller": 0,
      Investor: 0,
      "Co-Broke / Agent": 0,
      Unclassified: 0,
    };
    for (const c of dedupedContacts) {
      const r = resolveLeadRole(c);
      counts[r] += 1;
    }
    return counts;
  }, [dedupedContacts]);

  const handleTogglePauseAi = async (contact: any) => {
    const nextPaused = !isAiPaused(contact);
    const nextQual = {
      ...(contact.qualification_data || {}),
      ai_paused: nextPaused,
      outreach_track: nextPaused ? "paused" : "active",
    };

    setPausingId(contact.id);
    setContacts((prev) =>
      prev.map((c) =>
        c.id === contact.id ? { ...c, qualification_data: nextQual } : c
      )
    );

    try {
      const res = await fetch("/api/leads/update", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: contact.id,
          full_name: contact.full_name || contact.name || "Contact",
          ai_paused: nextPaused,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok && data.lead) {
        setContacts((prev) =>
          prev.map((c) => (c.id === contact.id ? { ...c, ...data.lead } : c))
        );
      } else {
        await supabase
          .from("leads")
          .update({ qualification_data: nextQual })
          .eq("id", contact.id);
      }
    } catch {
      await supabase
        .from("leads")
        .update({ qualification_data: nextQual })
        .eq("id", contact.id);
    } finally {
      setPausingId(null);
    }
  };

  const handleStageChange = async (contact: any, nextStatus: string) => {
    const nowIso = new Date().toISOString();
    const movingToAgent = nextStatus === "Co-Broke / Agent";
    const nextQual = movingToAgent
      ? {
          ...(contact.qualification_data || {}),
          is_cobroke_agent: true,
          ai_paused: true,
          outreach_track: "paused",
        }
      : contact.qualification_data;

    setContacts((prev) =>
      prev.map((c) =>
        c.id === contact.id
          ? {
              ...c,
              status: nextStatus,
              ...(movingToAgent ? { lead_role: "Co-Broke Agent" } : {}),
              qualification_data: nextQual,
              last_activity_label: `Moved to ${nextStatus}`,
              last_activity_at: nowIso,
            }
          : c
      )
    );

    await supabase
      .from("leads")
      .update({
        status: nextStatus,
        ...(movingToAgent
          ? { lead_role: "Co-Broke Agent", qualification_data: nextQual }
          : {}),
        ...(nextStatus === "Closed Deals" ? { closed_at: nowIso } : {}),
        last_activity_label: `Moved to ${nextStatus}`,
        last_activity_at: nowIso,
      })
      .eq("id", contact.id);
  };

  const handleConnectGmail = async () => {
    setGmailBusy(true);
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=/contacts`,
        queryParams: { prompt: "select_account" },
      },
    });
    setGmailBusy(false);
  };

  const handleDisconnectGmail = async () => {
    setGmailBusy(true);
    const { error } = await supabase.auth.updateUser({
      data: { gmail_disconnected: true },
    });
    if (!error) setGmailConnected(false);
    setGmailBusy(false);
  };

  const getEmailHref = (contact: any) => {
    const to = (contact.email || "").trim();
    if (!to) return "#";
    if (gmailConnected) {
      const firstName = (contact.full_name || contact.name || "").split(" ")[0];
      const subject = `Following up — ${
        contact.location ||
        contact.full_name ||
        contact.name ||
        "Real Estate Inquiry"
      }`;
      const body = firstName ? `Hi ${firstName},\n\n` : "Hi,\n\n";
      return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
        to
      )}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    }
    return `mailto:${to}`;
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContact.full_name.trim()) return;
    setDuplicateError("");

    const emailKey = normalizeEmail(newContact.email);
    const phoneKey = normalizePhone(newContact.phone).slice(-10);

    const existing = dedupedContacts.find(
      (c) =>
        (emailKey && normalizeEmail(c.email) === emailKey) ||
        (phoneKey &&
          phoneKey.length >= 7 &&
          normalizePhone(c.phone).slice(-10) === phoneKey)
    );

    if (existing) {
      setDuplicateError(
        `A contact with this ${
          emailKey && normalizeEmail(existing.email) === emailKey
            ? "email"
            : "phone number"
        } already exists (${existing.full_name || existing.name}).`
      );
      return;
    }

    setIsSaving(true);
    const isAgent = newContact.lead_role === "Co-Broke / Agent";
    const dbRole = isAgent
      ? "Co-Broke Agent"
      : newContact.lead_role || "Unclassified";

    const payload: Record<string, any> = {
      full_name: newContact.full_name.trim(),
      email: newContact.email.trim() || null,
      phone: newContact.phone.trim() || null,
      lead_role: dbRole,
      tag:
        newContact.tag.trim() || (isAgent ? "Co-Broke / Agent" : "Client"),
      status: isAgent ? "Co-Broke / Agent" : newContact.status,
      estimated_value: Number(newContact.estimated_value) || 0,
      qualification_data: isAgent
        ? {
            is_cobroke_agent: true,
            ai_paused: true,
            outreach_track: "paused",
          }
        : dbRole !== "Unclassified"
        ? { lead_role_confirmed: true, asset_type: dbRole }
        : {},
    };
    if (tenantId) payload.tenant_id = tenantId;

    const { data, error } = await supabase
      .from("leads")
      .insert([payload])
      .select()
      .single();

    setIsSaving(false);
    if (!error && data) {
      setContacts((prev) =>
        prev.some((c) => c.id === data.id) ? prev : [data, ...prev]
      );
      setNewContact({
        full_name: "",
        email: "",
        phone: "",
        lead_role: "Unclassified",
        tag: "Client",
        status: "New Leads",
        estimated_value: "",
      });
      setIsModalOpen(false);
    }
  };

  const handleOpenEdit = (contact: any) => {
    setEditError("");
    setEditingContact({
      id: contact.id,
      full_name: contact.full_name || contact.name || "",
      email: contact.email || "",
      phone: contact.phone || "",
      location: contact.location || "",
      estimated_value: contact.estimated_value || "",
      lead_role: resolveLeadRole(contact),
      tag: contact.tag || "Client",
      status:
        contact.status === "Fav Offers"
          ? "Active Offers"
          : contact.status || "New Leads",
      notes: contact.notes || "",
      assigned_agent_email: contact.assigned_agent_email || "",
      qualification_data: contact.qualification_data || {},
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingContact) return;
    setSavingEdit(true);
    setEditError("");

    const isAgent =
      editingContact.lead_role === "Co-Broke / Agent" ||
      editingContact.status === "Co-Broke / Agent";
    const dbRole = isAgent
      ? "Co-Broke Agent"
      : editingContact.lead_role || "Unclassified";
    const nextStatus = isAgent ? "Co-Broke / Agent" : editingContact.status;
    const nextQual = {
      ...(editingContact.qualification_data || {}),
      ...(isAgent
        ? {
            is_cobroke_agent: true,
            ai_paused: true,
            outreach_track: "paused",
          }
        : {
            is_cobroke_agent: false,
            ...(dbRole !== "Unclassified"
              ? { lead_role_confirmed: true, asset_type: dbRole }
              : {}),
          }),
    };

    try {
      const { data: updatedRow, error: directErr } = await supabase
        .from("leads")
        .update({
          full_name: editingContact.full_name.trim(),
          email: editingContact.email.trim() || null,
          phone: editingContact.phone.trim() || null,
          lead_role: dbRole,
          tag: editingContact.tag.trim() || null,
          status: nextStatus,
          qualification_data: nextQual,
        })
        .eq("id", editingContact.id)
        .select()
        .single();

      if (directErr) {
        setEditError(directErr.message || "Could not update contact.");
        return;
      }

      setContacts((prev) =>
        prev.map((c) =>
          c.id === editingContact.id ? { ...c, ...updatedRow } : c
        )
      );
      setEditingContact(null);
    } catch {
      setEditError("Network error while updating contact.");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (id: string) => {
    setContacts((prev) => prev.filter((c) => c.id !== id));
    await supabase.from("leads").delete().eq("id", id);
  };

  const renderRoleBadge = (contact: any) => {
    const role = resolveLeadRole(contact);
    if (role === "Co-Broke / Agent") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-cyan-500/15 text-cyan-300 border border-cyan-500/35">
          <Briefcase size={10} />
          Co-Broke / Agent
        </span>
      );
    }
    if (role === "Buyer & Seller") {
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-purple-500/15 text-purple-300 border border-purple-500/30">
          Buyer &amp; Seller
        </span>
      );
    }
    if (role === "Seller") {
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
          Seller
        </span>
      );
    }
    if (role === "Investor") {
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
          Investor
        </span>
      );
    }
    if (role === "Buyer") {
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30">
          Buyer
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-gray-700/50 text-gray-300 border border-gray-600">
        <HelpCircle size={10} />
        Unclassified
      </span>
    );
  };

  const filtered = dedupedContacts.filter((c) => {
    const name = (c.full_name || c.name || "").toLowerCase();
    const role = resolveLeadRole(c);
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      name.includes(q) ||
      role.toLowerCase().includes(q) ||
      c.email?.toLowerCase().includes(q) ||
      c.phone?.toLowerCase().includes(q) ||
      c.location?.toLowerCase().includes(q) ||
      c.tag?.toLowerCase().includes(q);

    const matchesStage = stageFilter === "All" || c.status === stageFilter;
    const matchesRole = roleFilter === "All" || role === roleFilter;
    return matchesSearch && matchesStage && matchesRole;
  });

  return (
    <AppShell
      userEmail={userEmail}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search contacts by name, role, brokerage, property, email, phone, or tag..."
    >
      <div className="flex flex-wrap justify-between items-center gap-4 mb-5">
        <div>
          <h1 className="text-2xl font-semibold">Contacts Directory</h1>
          <p className="text-sm text-gray-400">
            {dedupedContacts.length} unique contacts synced live with Leads, Ads &amp; Voice Triage
            {duplicatesHidden > 0
              ? ` (${duplicatesHidden} duplicate${
                  duplicatesHidden === 1 ? "" : "s"
                } merged)`
              : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {gmailConnected ? (
            <div className="inline-flex items-center gap-2 bg-green-500/10 border border-green-500/30 rounded-lg px-3 py-1.5 text-xs">
              <CheckCircle2 size={14} className="text-green-400 shrink-0" />
              <span className="text-green-300 font-medium">
                Gmail Synced ({userEmail})
              </span>
              <button
                type="button"
                disabled={gmailBusy}
                onClick={handleDisconnectGmail}
                title="Disconnect Gmail"
                className="text-gray-400 hover:text-red-400 ml-1 cursor-pointer disabled:opacity-50"
              >
                <Unlink size={13} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={gmailBusy}
              onClick={handleConnectGmail}
              className="inline-flex items-center gap-2 bg-[#24282B] hover:bg-gray-800 border border-gray-700 text-gray-200 text-xs font-medium px-3 py-2 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              <Link2 size={14} className="text-green-400" />
              <span>{gmailBusy ? "Connecting..." : "Connect Gmail"}</span>
            </button>
          )}

          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value)}
            className="bg-[#24282B] border border-gray-700 rounded-lg px-3 py-2 text-xs text-gray-200 outline-none focus:border-green-500 cursor-pointer"
          >
            <option value="All">All Stages ({dedupedContacts.length})</option>
            {STAGES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <button
            onClick={() => {
              setDuplicateError("");
              setIsModalOpen(true);
            }}
            className="flex items-center gap-2 bg-green-600 hover:bg-green-500 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors cursor-pointer"
          >
            <Plus size={16} />
            <span>Add Contact</span>
          </button>
        </div>
      </div>

      {/* Role Filter Pills */}
      <div className="flex flex-wrap gap-2 mb-5">
        {ROLE_FILTERS.map((role) => (
          <button
            key={role}
            type="button"
            onClick={() => setRoleFilter(role)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
              roleFilter === role
                ? role === "Co-Broke / Agent"
                  ? "bg-cyan-600 text-white"
                  : "bg-indigo-600 text-white"
                : "bg-[#24282B] text-gray-300 hover:text-white border border-gray-800"
            }`}
          >
            <span>{role}</span>
            <span className="text-[10px] opacity-75">
              ({roleCounts[role]})
            </span>
          </button>
        ))}
      </div>

      <div className="bg-[#24282B] border border-gray-800 rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-gray-800 text-xs text-gray-400 uppercase bg-[#1A1D1F]">
              <th className="py-3.5 px-6">Contact</th>
              <th className="py-3.5 px-6">Email</th>
              <th className="py-3.5 px-6">Phone</th>
              <th className="py-3.5 px-6">Role &amp; Tag</th>
              <th className="py-3.5 px-6">Status / Stage</th>
              <th className="py-3.5 px-6 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-800 text-sm">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-gray-500">
                  No matching contacts found.
                </td>
              </tr>
            ) : (
              filtered.map((contact) => {
                const displayName =
                  contact.full_name || contact.name || "Unnamed";
                const isAgent = isBuyersAgentRecord(contact);
                const paused = isAiPaused(contact);
                const isDnc = Boolean(
                  contact.opted_out ||
                    contact.sms_opted_out ||
                    contact.status === "Archived / DNC"
                );

                return (
                  <tr
                    key={contact.id}
                    className="hover:bg-[#2A2E32]/60 transition-colors"
                  >
                    <td className="py-4 px-6 font-medium text-white flex items-center gap-3">
                      <div
                        className={`w-8 h-8 rounded-full border flex items-center justify-center text-xs font-bold uppercase shrink-0 ${
                          isAgent
                            ? "bg-cyan-600/20 border-cyan-500/30 text-cyan-300"
                            : "bg-green-600/20 border-green-500/30 text-green-400"
                        }`}
                      >
                        {displayName.charAt(0) || "?"}
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span>{displayName}</span>
                          {!isAgent && paused && !isDnc && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                              AI Paused
                            </span>
                          )}
                        </div>
                        {contact.location && (
                          <div className="text-[11px] text-gray-400">
                            {isAgent ? "Inquired: " : ""}
                            {contact.location}
                          </div>
                        )}
                        {contact.last_activity_label && (
                          <div className="text-[10px] text-gray-500">
                            {contact.last_activity_label}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="py-4 px-6 text-gray-300">
                      {contact.email ? (
                        <a
                          href={getEmailHref(contact)}
                          target={gmailConnected ? "_blank" : undefined}
                          rel={
                            gmailConnected ? "noopener noreferrer" : undefined
                          }
                          title={
                            gmailConnected
                              ? "Compose in Gmail"
                              : "Compose with default mail app"
                          }
                          className="inline-flex items-center gap-1.5 hover:text-green-400 transition-colors"
                        >
                          <Mail size={14} className="text-gray-500" />
                          {contact.email}
                        </a>
                      ) : (
                        <span className="text-gray-600">—</span>
                      )}
                    </td>
                    <td className="py-4 px-6 text-gray-300">
                      {contact.phone ? (
                        <a
                          href={`tel:${contact.phone}`}
                          className="inline-flex items-center gap-1.5 hover:text-green-400 transition-colors"
                        >
                          <Phone size={14} className="text-gray-500" />
                          {contact.phone}
                        </a>
                      ) : (
                        <span className="text-gray-600">—</span>
                      )}
                    </td>
                    <td className="py-4 px-6">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {renderRoleBadge(contact)}
                        {contact.tag &&
                          contact.tag !== "Buyer's Agent" &&
                          contact.tag !== "Co-Broke / Agent" && (
                            <span className="inline-flex items-center gap-1 bg-green-500/15 text-green-400 text-xs px-2 py-0.5 rounded">
                              <Tag size={10} />
                              {contact.tag}
                            </span>
                          )}
                      </div>
                    </td>
                    <td className="py-4 px-6 text-xs text-gray-400">
                      {isAgent ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border bg-cyan-500/10 border-cyan-500/30 text-cyan-300">
                          <UserCheck size={12} className="text-cyan-400" />
                          Co-Broke (No Drips)
                        </span>
                      ) : (
                        <select
                          value={contact.status || "New Leads"}
                          onChange={(e) =>
                            handleStageChange(contact, e.target.value)
                          }
                          className="bg-[#111315] text-gray-200 text-xs border border-gray-700 rounded-lg px-2.5 py-1.5 outline-none focus:border-green-500 cursor-pointer"
                        >
                          {STAGES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td className="py-4 px-6 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {!isAgent && !isDnc && (
                          <button
                            type="button"
                            disabled={pausingId === contact.id}
                            onClick={() => handleTogglePauseAi(contact)}
                            title={
                              paused
                                ? "AI nurturing is paused — click to resume"
                                : "Pause automated AI drips for this contact"
                            }
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-50 ${
                              paused
                                ? "bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300"
                                : "bg-[#111315] hover:bg-gray-800 border border-gray-700 text-gray-300 hover:text-white"
                            }`}
                          >
                            {paused ? (
                              <>
                                <PlayCircle size={13} />
                                <span>Resume AI</span>
                              </>
                            ) : (
                              <>
                                <PauseCircle size={13} />
                                <span>Pause AI</span>
                              </>
                            )}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleOpenEdit(contact)}
                          className="text-gray-300 hover:text-white bg-gray-800 hover:bg-gray-700 px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 transition cursor-pointer"
                          title="Edit contact"
                        >
                          <Pencil size={13} />
                          <span>Edit</span>
                        </button>
                        <button
                          onClick={() => handleDelete(contact.id)}
                          className="text-gray-500 hover:text-red-400 p-1.5 rounded transition-colors cursor-pointer"
                          title="Delete contact"
                        >
                          <Trash2 size={16} />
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

      {/* Edit Contact Modal */}
      {editingContact && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-[#24282B] border border-gray-700 rounded-xl w-full max-w-md p-6 text-white">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-semibold">Edit Contact</h3>
              <button
                onClick={() => setEditingContact(null)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-3.5 text-sm">
              <div className="grid grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Full Name *"
                  value={editingContact.full_name}
                  onChange={(e) =>
                    setEditingContact({
                      ...editingContact,
                      full_name: e.target.value,
                    })
                  }
                  className="col-span-2 bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                />
                <select
                  value={editingContact.lead_role || "Unclassified"}
                  onChange={(e) =>
                    setEditingContact({
                      ...editingContact,
                      lead_role: e.target.value,
                      ...(e.target.value === "Co-Broke / Agent"
                        ? { status: "Co-Broke / Agent" }
                        : {}),
                    })
                  }
                  className="bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-2 text-sm text-white outline-none focus:border-green-500 cursor-pointer"
                >
                  {LEAD_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="email"
                  placeholder="Email Address"
                  value={editingContact.email}
                  onChange={(e) =>
                    setEditingContact({
                      ...editingContact,
                      email: e.target.value,
                    })
                  }
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                />
                <input
                  type="text"
                  placeholder="Phone Number"
                  value={editingContact.phone}
                  onChange={(e) =>
                    setEditingContact({
                      ...editingContact,
                      phone: e.target.value,
                    })
                  }
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="Tag (Brokerage, VIP, etc.)"
                  value={editingContact.tag}
                  onChange={(e) =>
                    setEditingContact({
                      ...editingContact,
                      tag: e.target.value,
                    })
                  }
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                />
                <select
                  value={editingContact.status}
                  onChange={(e) =>
                    setEditingContact({
                      ...editingContact,
                      status: e.target.value,
                    })
                  }
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500 cursor-pointer"
                >
                  {STAGES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              {editError && (
                <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
                  {editError}
                </p>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingContact(null)}
                  className="px-4 py-2 text-sm text-gray-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="bg-green-600 hover:bg-green-500 text-white text-sm font-semibold px-4 py-2 rounded-lg cursor-pointer"
                >
                  {savingEdit ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Contact Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-[#24282B] border border-gray-700 rounded-xl w-full max-w-md p-6">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-semibold">Add New Contact</h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>
            {duplicateError && (
              <div className="mb-3 p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs">
                {duplicateError}
              </div>
            )}
            <form onSubmit={handleAddContact} className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Full Name *"
                  value={newContact.full_name}
                  onChange={(e) =>
                    setNewContact({ ...newContact, full_name: e.target.value })
                  }
                  className="col-span-2 bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                />
                <select
                  value={newContact.lead_role}
                  onChange={(e) =>
                    setNewContact({
                      ...newContact,
                      lead_role: e.target.value as LeadRole,
                    })
                  }
                  className="bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-2 text-sm text-white outline-none focus:border-green-500"
                >
                  {LEAD_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="email"
                  placeholder="Email Address"
                  value={newContact.email}
                  onChange={(e) =>
                    setNewContact({ ...newContact, email: e.target.value })
                  }
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                />
                <input
                  type="text"
                  placeholder="Phone Number"
                  value={newContact.phone}
                  onChange={(e) =>
                    setNewContact({ ...newContact, phone: e.target.value })
                  }
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="Tag (Brokerage, VIP, etc.)"
                  value={newContact.tag}
                  onChange={(e) =>
                    setNewContact({ ...newContact, tag: e.target.value })
                  }
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                />
                <select
                  value={newContact.status}
                  onChange={(e) =>
                    setNewContact({ ...newContact, status: e.target.value })
                  }
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                >
                  {STAGES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-sm text-gray-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="bg-green-600 hover:bg-green-500 text-white text-sm font-medium px-4 py-2 rounded-lg cursor-pointer"
                >
                  {isSaving ? "Saving..." : "Save Contact"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
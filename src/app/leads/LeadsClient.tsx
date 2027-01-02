"use client";

import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import TeamRoutingLeaderboardCard from "@/components/TeamRoutingLeaderboardCard";
import {
  Plus,
  Pencil,
  Trash2,
  Mail,
  Phone,
  X,
  Flame,
  ThermometerSun,
  Snowflake,
  MessageSquare,
  ExternalLink,
  Lock,
  Sparkles,
  Send,
  FileSignature,
  FileCheck2,
  Download,
  CheckCircle2,
  Mic,
  MicOff,
  Loader2,
  Wand2,
  Upload,
  Brain,
  UserCheck,
  UserX,
  Clock,
  Copy,
  Check,
  PauseCircle,
  PlayCircle,
  AlertTriangle,
  Trophy,
} from "lucide-react";
import AppShell from "../../components/AppShell";
import { createClient } from "../../lib/supabase/client";
import LeadCaptureWidget from "@/components/LeadCaptureWidget";
import WhoToCallCard from "@/components/WhoToCallCard";
import LeadSourceRoiCard from "@/components/LeadSourceRoiCard";
import CsvImportModal from "@/components/CsvImportModal";
import OperDealHandoffModal from "@/components/OperDealHandoffModal";
import BuyerAgreementModal from "@/components/BuyerAgreementModal";
import WinListingModal from "@/components/WinListingModal";
import { formatE164 } from "@/lib/formatE164";
import {
  canContactLeadNow,
  getNextAllowedOutreachIso,
} from "@/lib/complianceSchedule";

const STAGES = [
  "All",
  "New Leads",
  "Contacted",
  "Property Tours",
  "Active Offers",
  "Closed Deals",
  "Archived / DNC",
];
const EDIT_STAGES = [
  "New Leads",
  "Contacted",
  "Property Tours",
  "Active Offers",
  "Closed Deals",
  "Archived / DNC",
];
const ROLE_FILTERS = [
  "All",
  "Unclassified",
  "Buyer",
  "Seller",
  "Buyer & Seller",
  "Investor",
] as const;
const LEAD_ROLES = [
  "Unclassified",
  "Buyer",
  "Seller",
  "Buyer & Seller",
  "Investor",
] as const;

type LeadRole = (typeof LEAD_ROLES)[number];

interface LeadMessage {
  id: string;
  created_at: string;
  lead_id: string;
  direction: "INBOUND" | "OUTBOUND";
  body: string;
}

function isBuyersAgentRecord(lead: any): boolean {
  if (!lead) return false;
  if (lead.status === "Co-Broke / Agent") return true;
  if (lead.qualification_data?.is_cobroke_agent) return true;
  const roleStr = String(lead.lead_role || "").toLowerCase();
  return roleStr.includes("agent");
}

function isAiPaused(lead: any): boolean {
  return Boolean(
    lead?.qualification_data?.ai_paused || lead?.outreach_track === "paused"
  );
}

function isSpamOrRobocall(lead: any): boolean {
  return Boolean(
    lead?.qualification_data?.is_spam_robocall ||
      /spam|robocall/i.test(String(lead?.tag || "")) ||
      /spam|robocall/i.test(String(lead?.last_call_status || ""))
  );
}

function isLeadArchivedDnc(lead: any): boolean {
  if (!lead) return false;
  const st = String(lead.status || "").toLowerCase();
  return Boolean(
    lead.opted_out ||
      lead.sms_opted_out ||
      lead.qualification_data?.dnc ||
      st === "archived / dnc" ||
      st.includes("dnc") ||
      st.includes("do not call")
  );
}

function resolveLeadRole(lead: any): LeadRole {
  const rawRole = String(lead?.lead_role || "").trim().toLowerCase();
  if (rawRole === "unclassified" || rawRole === "unknown") {
    return "Unclassified";
  }

  const raw = String(
    lead?.lead_role ||
      lead?.qualification_data?.asset_type ||
      lead?.tag ||
      ""
  ).toLowerCase();

  if (
    raw.includes("buyer & seller") ||
    raw.includes("buyer and seller") ||
    (raw.includes("buyer") && raw.includes("seller")) ||
    raw === "both"
  ) {
    return "Buyer & Seller";
  }
  if (
    raw.includes("seller") ||
    raw.includes("listing") ||
    raw.includes("valuation")
  ) {
    return "Seller";
  }
  if (raw.includes("invest")) return "Investor";
  if (raw.includes("buyer") || raw.includes("property inquiry")) {
    return "Buyer";
  }
  return "Unclassified";
}

function formatRelativeTime(iso?: string | null): string {
  if (!iso) return "No activity yet";
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return "No activity yet";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(ts).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function formatScheduledNextStepDate(iso?: string | null): string {
  if (!iso) return "";
  const rawDate = new Date(iso);
  if (Number.isNaN(rawDate.getTime())) return "";
  const check = canContactLeadNow(rawDate);
  const d = check.allowed
    ? rawDate
    : new Date(getNextAllowedOutreachIso(rawDate));
  const now = new Date();
  const isToday =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (isToday) {
    return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function LeadsClient({
  userEmail,
  initialLeads,
  hasOperDealSubscription,
}: {
  userEmail: string;
  initialLeads: any[];
  hasOperDealSubscription: boolean;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [leads, setLeads] = useState(
    (initialLeads || []).map((l) =>
      l.status === "Fav Offers" ? { ...l, status: "Active Offers" } : l
    )
  );
  const [tenantId, setTenantId] = useState<string>(
    initialLeads?.[0]?.tenant_id || ""
  );
  const [teamMembers, setTeamMembers] = useState<Array<{ email: string }>>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [stageFilter, setStageFilter] = useState("All");
  const [roleFilter, setRoleFilter] = useState<string>("All");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [showCaptureModal, setShowCaptureModal] = useState(false);
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [operDealLead, setOperDealLead] = useState<any | null>(null);
  const [agreementLead, setAgreementLead] = useState<any | null>(null);
  const [winListingTarget, setWinListingTarget] = useState<{ open: boolean; lead: any | null }>({ open: false, lead: null });
  const [signedAlertBanner, setSignedAlertBanner] = useState<string>("");
  const [pausedAlertBanner, setPausedAlertBanner] = useState<string>("");
  const [isSaving, setIsSaving] = useState(false);
  const [addError, setAddError] = useState("");
  const [pausingLeadId, setPausingLeadId] = useState<string | null>(null);

  // Synced Default Commission % (3.0% default, edited inside LeadSourceRoiCard)
  const [defaultCommissionPct, setDefaultCommissionPct] = useState<number>(3.0);

  // Edit & Assign Lead Modal state
  const [editingLead, setEditingLead] = useState<any | null>(null);
  const [editError, setEditError] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  // SMS History + AI Draft Modal state
  const [smsLead, setSmsLead] = useState<any | null>(null);
  const smsLeadIdRef = useRef<string | null>(null);
  smsLeadIdRef.current = smsLead?.id || null;
  const [smsMessages, setSmsMessages] = useState<LeadMessage[]>([]);
  const [loadingSms, setLoadingSms] = useState(false);
  const [smsDraft, setSmsDraft] = useState("");
  const [sendingSms, setSendingSms] = useState(false);
  const [draftingAiSms, setDraftingAiSms] = useState(false);
  const [smsError, setSmsError] = useState("");

  // Voice-to-Text Call Notes + AI Client Memory Modal state
  const [noteLead, setNoteLead] = useState<any | null>(null);
  const [noteText, setNoteText] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [refreshingMemory, setRefreshingMemory] = useState(false);
  const [voiceError, setVoiceError] = useState("");
  const [copiedNotes, setCopiedNotes] = useState(false);
  const recognitionRef = useRef<any>(null);

  // Instant AI Call state
  const [dialingLeadId, setDialingLeadId] = useState<string | null>(null);

  const [newLead, setNewLead] = useState({
    full_name: "",
    email: "",
    phone: "",
    location: "",
    estimated_value: "",
    commission_pct: "",
    lead_role: "Unclassified",
    status: "New Leads",
    tag: "New",
    assigned_agent_email: userEmail || "",
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem("operreach_default_commission_pct");
      if (saved) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed) && parsed > 0 && parsed <= 15) {
          setDefaultCommissionPct(parsed);
        }
      }
    } catch {}
  }, []);

  // Only actual sales pipeline leads (excludes Buyer's Agents / Co-Broke contacts)
  const pipelineLeads = useMemo(
    () => leads.filter((l) => !isBuyersAgentRecord(l)),
    [leads]
  );

  const dncCount = useMemo(
    () => pipelineLeads.filter((l) => isLeadArchivedDnc(l)).length,
    [pipelineLeads]
  );

  const blockIfPaused = (lead: any, serviceName: string): boolean => {
    if (isAiPaused(lead)) {
      const name = lead.full_name || lead.name || "This lead";
      setPausedAlertBanner(
        `${name} is currently paused. Click "Resume" (unpause) first to use ${serviceName}.`
      );
      setTimeout(() => setPausedAlertBanner(""), 6500);
      return true;
    }
    return false;
  };

  useEffect(() => {
    async function loadWorkspaceContext() {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        const { data: profile } = await supabase
          .from("users")
          .select("tenant_id")
          .eq("id", user.id)
          .maybeSingle();

        let resolvedTenantId = profile?.tenant_id;
        if (!resolvedTenantId && user.email) {
          const { data: byEmail } = await supabase
            .from("users")
            .select("tenant_id")
            .eq("email", user.email)
            .maybeSingle();
          resolvedTenantId = byEmail?.tenant_id;
        }
        if (resolvedTenantId) setTenantId(resolvedTenantId);
      }

      const { data } = await supabase.from("users").select("email");
      if (data && data.length > 0) {
        setTeamMembers(data.filter((u) => Boolean(u.email)));
      } else if (userEmail) {
        setTeamMembers([{ email: userEmail }]);
      }
    }
    loadWorkspaceContext();
  }, [supabase, userEmail]);

  const refreshLeads = useCallback(async () => {
    const { data } = await supabase
      .from("leads")
      .select("*")
      .order("created_at", { ascending: false });
    if (data) {
      setLeads((prev) => {
        const prevMap = new Map(prev.map((item) => [item.id, item]));
        for (const row of data) {
          const oldRow = prevMap.get(row.id);
          if (oldRow) {
            const wasSigned = Boolean(
              oldRow.agreement_signed ||
                oldRow.qualification_data?.buyer_agreement?.signedAt
            );
            const nowSigned = Boolean(
              row.agreement_signed ||
                row.qualification_data?.buyer_agreement?.signedAt
            );
            if (!wasSigned && nowSigned) {
              const signer =
                row.qualification_data?.buyer_agreement?.signedName ||
                row.full_name ||
                "Buyer";
              setSignedAlertBanner(
                `Buyer's Agreement signed by ${signer} — they are cleared to tour!`
              );
              setTimeout(() => setSignedAlertBanner(""), 10000);
            }
          }
        }

        return data.map((l) =>
          l.status === "Fav Offers" ? { ...l, status: "Active Offers" } : l
        );
      });
    }

    const openSmsId = smsLeadIdRef.current;
    if (openSmsId) {
      const { data: msgs } = await supabase
        .from("lead_messages")
        .select("*")
        .eq("lead_id", openSmsId)
        .order("created_at", { ascending: true });
      if (msgs) setSmsMessages(msgs as LeadMessage[]);
    }
  }, [supabase]);

  useEffect(() => {
    const channel = supabase
      .channel("operreach-leads-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "leads" },
        () => {
          refreshLeads();
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "lead_messages" },
        (payload) => {
          const msg = payload.new as LeadMessage;
          if (msg?.lead_id && msg.lead_id === smsLeadIdRef.current) {
            setSmsMessages((prev) =>
              prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
            );
          }
          refreshLeads();
        }
      )
      .subscribe();

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        refreshLeads();
      }
    }, 15000);

    const onFocus = () => refreshLeads();
    window.addEventListener("focus", onFocus);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [supabase, refreshLeads]);

  const handleTogglePauseAi = async (lead: any) => {
    const nextPaused = !isAiPaused(lead);
    const existingStep = lead?.qualification_data?.next_step;
    const stepPastDue =
      !existingStep?.scheduled_at ||
      new Date(existingStep.scheduled_at).getTime() < Date.now() ||
      existingStep?.status === "paused" ||
      existingStep?.status === "stopped";
    const resumedNextStep =
      !nextPaused && stepPastDue
        ? {
            ...(existingStep || {}),
            label:
              existingStep?.label && !/paused|archived/i.test(existingStep.label)
                ? existingStep.label
                : "AI Follow-Up SMS Check-In",
            channel: existingStep?.channel && existingStep.channel !== "None" ? existingStep.channel : "SMS",
            scheduled_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
            status: "scheduled",
          }
        : existingStep;
    const nextQual = {
      ...(lead.qualification_data || {}),
      ai_paused: nextPaused,
      ...(resumedNextStep ? { next_step: resumedNextStep } : {}),
    };
    const nextTrack = nextPaused ? "paused" : "active";

    setPausingLeadId(lead.id);
    setLeads((prev) =>
      prev.map((l) =>
        l.id === lead.id
          ? { ...l, qualification_data: nextQual, outreach_track: nextTrack }
          : l
      )
    );

    try {
      const res = await fetch("/api/leads/update", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: lead.id,
          full_name: lead.full_name || lead.name || "Prospect",
          ai_paused: nextPaused,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.lead) {
        setLeads((prev) =>
          prev.map((l) => (l.id === lead.id ? { ...l, ...data.lead } : l))
        );
      } else {
        await supabase
          .from("leads")
          .update({
            qualification_data: nextQual,
            outreach_track: nextTrack,
          })
          .eq("id", lead.id);
      }
    } catch {
      await supabase
        .from("leads")
        .update({
          qualification_data: nextQual,
          outreach_track: nextTrack,
        })
        .eq("id", lead.id);
    } finally {
      setPausingLeadId(null);
    }
  };

  const handleOpenEdit = (lead: any) => {
    setEditError("");
    setEditingLead({
      id: lead.id,
      full_name: lead.full_name || lead.name || "",
      email: lead.email || "",
      phone: lead.phone || "",
      location: lead.location || lead.qualification_data?.location || "",
      estimated_value: lead.estimated_value || "",
      commission_pct:
        lead.qualification_data?.commission_pct != null
          ? String(lead.qualification_data.commission_pct)
          : "",
      lead_role: resolveLeadRole(lead),
      status:
        lead.status === "Fav Offers"
          ? "Active Offers"
          : lead.status || "New Leads",
      tag: lead.tag || "New",
      notes: lead.notes || "",
      assigned_agent_email: lead.assigned_agent_email || "",
      qualification_data: lead.qualification_data || {},
    });
  };

  const handleAiCallLead = async (lead: any) => {
    if (blockIfPaused(lead, "AI Call")) return;

    if (!lead?.phone) {
      handleOpenEdit(lead);
      return;
    }

    let activeTenant = lead.tenant_id || tenantId;
    if (!activeTenant) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        const { data: profile } = await supabase
          .from("users")
          .select("tenant_id")
          .eq("id", user.id)
          .maybeSingle();
        activeTenant = profile?.tenant_id || "";
        if (activeTenant) setTenantId(activeTenant);
      }
    }

    if (!activeTenant) {
      alert("Workspace still loading — please try again in a moment.");
      return;
    }

    setDialingLeadId(lead.id);
    try {
      const res = await fetch("/api/call-center/dial", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId: activeTenant,
          leadIds: [lead.id],
          sessionName: `Priority Call: ${
            lead.full_name || lead.name || lead.phone
          }`,
          userEmail,
          simulate: false,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not place AI call.");

      const nowIso = new Date().toISOString();
      await supabase
        .from("leads")
        .update({
          last_contacted_at: nowIso,
          last_activity_label: "AI Call Placed",
          last_activity_at: nowIso,
        })
        .eq("id", lead.id);

      setLeads((prev) =>
        prev.map((l) =>
          l.id === lead.id
            ? {
                ...l,
                last_call_status: "Ringing...",
                last_contacted_at: nowIso,
                last_activity_label: "AI Call Placed",
                last_activity_at: nowIso,
              }
            : l
        )
      );
    } catch (err: any) {
      alert(err.message || "Failed to launch AI call.");
    } finally {
      setDialingLeadId(null);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLead) return;
    setSavingEdit(true);
    setEditError("");

    const parsedCustomPct = editingLead.commission_pct
      ? Number(editingLead.commission_pct)
      : null;
    const updatedQualData = {
      ...(editingLead.qualification_data || {}),
      lead_role_confirmed: editingLead.lead_role !== "Unclassified",
      asset_type: editingLead.lead_role,
      ...(parsedCustomPct &&
      Number.isFinite(parsedCustomPct) &&
      parsedCustomPct > 0
        ? { commission_pct: parsedCustomPct }
        : { commission_pct: null }),
    };

    try {
      const res = await fetch("/api/leads/update", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: editingLead.id,
          ...editingLead,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setEditError(data.error || "Could not update lead.");
        return;
      }

      await supabase
        .from("leads")
        .update({
          qualification_data: updatedQualData,
          lead_role: editingLead.lead_role,
        })
        .eq("id", editingLead.id);

      setLeads((prev) =>
        prev.map((l) =>
          l.id === editingLead.id
            ? {
                ...l,
                ...data.lead,
                lead_role: editingLead.lead_role,
                qualification_data: updatedQualData,
              }
            : l
        )
      );
      setEditingLead(null);
    } catch {
      setEditError("Network error while updating lead.");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleAssignOrUnassign = async (
    lead: any,
    targetEmail: string | null
  ) => {
    const nowIso = targetEmail ? new Date().toISOString() : null;
    setLeads((prev) =>
      prev.map((l) =>
        l.id === lead.id
          ? {
              ...l,
              claimed_at: nowIso,
              assigned_agent_email: targetEmail,
            }
          : l
      )
    );
    await fetch("/api/leads/update", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        leadId: lead.id,
        full_name: lead.full_name || lead.name || "Prospect",
        email: lead.email,
        phone: lead.phone,
        location: lead.location,
        estimated_value: lead.estimated_value,
        lead_role: resolveLeadRole(lead),
        status: lead.status,
        tag: lead.tag,
        notes: lead.notes,
        assigned_agent_email: targetEmail,
      }),
    });
  };

  const handleOpenSms = async (lead: any) => {
    if (blockIfPaused(lead, "SMS")) return;

    setSmsLead(lead);
    setSmsDraft("");
    setSmsError("");
    setLoadingSms(true);
    try {
      const res = await fetch(`/api/leads/messages?leadId=${encodeURIComponent(lead.id)}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (Array.isArray(json.messages)) {
        setSmsMessages(json.messages as LeadMessage[]);
      } else {
        const { data } = await supabase
          .from("lead_messages")
          .select("*")
          .eq("lead_id", lead.id)
          .order("created_at", { ascending: true });
        setSmsMessages((data as LeadMessage[]) || []);
      }
    } catch {
      const { data } = await supabase
        .from("lead_messages")
        .select("*")
        .eq("lead_id", lead.id)
        .order("created_at", { ascending: true });
      setSmsMessages((data as LeadMessage[]) || []);
    }
    setLoadingSms(false);
  };

  const handleAiDraftSms = async () => {
    if (!smsLead) return;
    if (blockIfPaused(smsLead, "AI SMS Draft")) return;

    setDraftingAiSms(true);
    setSmsError("");
    try {
      const res = await fetch("/api/sms/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadId: smsLead.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not generate AI draft");
      if (data.draft) setSmsDraft(data.draft);
    } catch (err: any) {
      setSmsError(err.message || "AI draft failed.");
    } finally {
      setDraftingAiSms(false);
    }
  };

  const handleSendSms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!smsLead?.phone || !smsDraft.trim()) return;
    if (blockIfPaused(smsLead, "SMS")) return;

    setSendingSms(true);
    setSmsError("");

    try {
      const res = await fetch("/api/sms/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: smsLead.id,
          to: smsLead.phone,
          body: smsDraft.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send SMS");

      if (data.message) {
        setSmsMessages((prev) =>
          prev.some((m) => m.id === data.message.id)
            ? prev
            : [...prev, data.message]
        );
      }
      const nowIso = new Date().toISOString();
      await supabase
        .from("leads")
        .update({
          last_contacted_at: nowIso,
          last_activity_label: "SMS Sent",
          last_activity_at: nowIso,
        })
        .eq("id", smsLead.id);

      setLeads((prev) =>
        prev.map((l) =>
          l.id === smsLead.id
            ? {
                ...l,
                last_contacted_at: nowIso,
                last_activity_label: "SMS Sent",
                last_activity_at: nowIso,
              }
            : l
        )
      );
      setSmsDraft("");
    } catch (err: any) {
      setSmsError(err.message || "Could not send message.");
    } finally {
      setSendingSms(false);
    }
  };

  const handleOpenVoiceNote = (lead: any) => {
    if (blockIfPaused(lead, "Call Notes & AI Memory")) return;

    setNoteLead(lead);
    setNoteText("");
    setVoiceError("");
    setIsRecording(false);
    setCopiedNotes(false);
  };

  const handleCopyNotes = async (lead: any) => {
    if (!lead?.notes) return;
    const header = `Lead: ${lead.full_name || lead.name || "Prospect"}${
      lead.phone ? ` (${lead.phone})` : ""
    }\nRole: ${resolveLeadRole(lead)} | Stage: ${
      lead.status || "New Leads"
    }\n\n`;
    await navigator.clipboard.writeText(`${header}${lead.notes}`);
    setCopiedNotes(true);
    setTimeout(() => setCopiedNotes(false), 2000);
  };

  const stopRecording = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
    }
    setIsRecording(false);
  };

  const toggleVoiceRecording = () => {
    if (isRecording) {
      stopRecording();
      return;
    }

    const SpeechRecognition =
      typeof window !== "undefined"
        ? (window as any).SpeechRecognition ||
          (window as any).webkitSpeechRecognition
        : null;

    if (!SpeechRecognition) {
      setVoiceError("Browser voice dictation requires Chrome, Edge, or Safari.");
      return;
    }

    setVoiceError("");
    const recognition = new SpeechRecognition();
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.continuous = true;

    recognition.onresult = (event: any) => {
      let transcript = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          transcript += event.results[i][0].transcript + " ";
        }
      }
      if (transcript.trim()) {
        setNoteText((prev) =>
          prev ? `${prev.trim()} ${transcript.trim()}` : transcript.trim()
        );
      }
    };

    recognition.onerror = () => {
      setIsRecording(false);
      setVoiceError("Microphone access blocked or interrupted.");
    };

    recognition.onend = () => {
      setIsRecording(false);
    };

    recognitionRef.current = recognition;
    recognition.start();
    setIsRecording(true);
  };

  const refreshClientMemory = async (leadId: string) => {
    setRefreshingMemory(true);
    try {
      const res = await fetch("/api/leads/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadId }),
      });
      const data = await res.json();
      if (res.ok && data.client_memory) {
        setLeads((prev) =>
          prev.map((l) =>
            l.id === leadId ? { ...l, client_memory: data.client_memory } : l
          )
        );
        setNoteLead((prev: any) =>
          prev && prev.id === leadId
            ? { ...prev, client_memory: data.client_memory }
            : prev
        );
      }
    } finally {
      setRefreshingMemory(false);
    }
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteLead || !noteText.trim()) return;
    stopRecording();
    setSavingNote(true);
    setVoiceError("");

    try {
      const targetId = noteLead.id;
      const res = await fetch("/api/leads/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadId: targetId, note: noteText.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save note.");

      const nowIso = data.last_contacted_at || new Date().toISOString();
      await supabase
        .from("leads")
        .update({
          last_activity_label: "Call / Note Logged",
          last_activity_at: nowIso,
        })
        .eq("id", targetId);

      setLeads((prev) =>
        prev.map((l) =>
          l.id === targetId
            ? {
                ...l,
                notes: data.notes,
                last_contacted_at: nowIso,
                last_activity_label: "Call / Note Logged",
                last_activity_at: nowIso,
              }
            : l
        )
      );
      setNoteLead((prev: any) => (prev ? { ...prev, notes: data.notes } : null));
      setNoteText("");
      await refreshClientMemory(targetId);
    } catch (err: any) {
      setVoiceError(err.message || "Could not save note.");
    } finally {
      setSavingNote(false);
    }
  };

  const handleToggleAgreement = async (lead: any) => {
    if (blockIfPaused(lead, "Buyer's Agreement")) return;

    const isCurrentlySigned = Boolean(
      lead.agreement_signed || lead.qualification_data?.buyer_agreement?.signedAt
    );
    const nextVal = !isCurrentlySigned;
    setLeads((prev: any[]) =>
      prev.map((l) =>
        l.id === lead.id ? { ...l, agreement_signed: nextVal } : l
      )
    );
    await fetch("/api/leads/tour-prep", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ leadId: lead.id, agreementSigned: nextVal }),
    });
  };

  const handleAddLead = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError("");
    if (!newLead.full_name.trim()) {
      setAddError("Full Name is required.");
      return;
    }

    const rawPhone = newLead.phone.trim();
    const formattedPhone = rawPhone ? formatE164(rawPhone) : null;
    if (rawPhone && !formattedPhone) {
      setAddError("Please enter a valid 10-digit phone number.");
      return;
    }

    setIsSaving(true);

    try {
      let activeTenantId = tenantId;
      if (!activeTenantId) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (user) {
          const { data: profile } = await supabase
            .from("users")
            .select("tenant_id")
            .eq("id", user.id)
            .maybeSingle();
          activeTenantId = profile?.tenant_id || "";
          if (!activeTenantId && user.email) {
            const { data: byEmail } = await supabase
              .from("users")
              .select("tenant_id")
              .eq("email", user.email)
              .maybeSingle();
            activeTenantId = byEmail?.tenant_id || "";
          }
          if (activeTenantId) setTenantId(activeTenantId);
        }
      }

      const assignee = newLead.assigned_agent_email.trim() || null;
      const nowIso = new Date().toISOString();
      const customPct = newLead.commission_pct
        ? Number(newLead.commission_pct)
        : null;

      const payload: Record<string, any> = {
        full_name: newLead.full_name.trim(),
        email: newLead.email.trim() || null,
        phone: formattedPhone,
        location: newLead.location.trim() || null,
        estimated_value: Number(newLead.estimated_value) || 0,
        lead_role: newLead.lead_role || "Unclassified",
        status: newLead.status,
        tag: newLead.tag.trim() || "New",
        source: "Manual Entry",
        added_via: "Manual Entry",
        tcpa_consent: true,
        tcpa_consent_at: nowIso,
        sms_opted_out: false,
        last_activity_label: "Lead Created",
        last_activity_at: nowIso,
        assigned_agent_email: assignee,
        claimed_at: assignee ? nowIso : null,
        qualification_data: {
          lead_role_confirmed: newLead.lead_role !== "Unclassified",
          ...(customPct && Number.isFinite(customPct) && customPct > 0
            ? { commission_pct: customPct }
            : {}),
        },
      };
      if (activeTenantId) {
        payload.tenant_id = activeTenantId;
      }

      const { data, error } = await supabase
        .from("leads")
        .insert([payload])
        .select()
        .single();

      if (error || !data) {
        setAddError(error?.message || "Could not save lead. Please try again.");
        return;
      }

      setLeads((prev) =>
        prev.some((l) => l.id === data.id) ? prev : [data, ...prev]
      );

      // Automatically trigger matching stage workflows for the newly added lead
      if (activeTenantId && data.status !== "Archived / DNC") {
        fetch("/api/workflows/trigger", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tenantId: activeTenantId,
            leadId: data.id,
            stage: data.status,
          }),
        }).catch(() => {});
      }

      setNewLead({
        full_name: "",
        email: "",
        phone: "",
        location: "",
        estimated_value: "",
        commission_pct: "",
        lead_role: "Unclassified",
        status: "New Leads",
        tag: "New",
        assigned_agent_email: userEmail || "",
      });
      setIsModalOpen(false);
    } catch (err: any) {
      setAddError(err?.message || "Unexpected error while saving lead.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleStageChange = async (id: string, status: string) => {
    const targetLead = leads.find((l) => l.id === id);
    const nowIso = new Date().toISOString();
    const closedPatch = status === "Closed Deals" ? { closed_at: nowIso } : {};
    const dncPatch =
      status === "Archived / DNC"
        ? { opted_out: true, sms_opted_out: true, outreach_track: "paused" }
        : {};
    const activityPatch = {
      last_activity_label: `Moved to ${status}`,
      last_activity_at: nowIso,
    };
    setLeads((prev) =>
      prev.map((l) =>
        l.id === id
          ? { ...l, status, ...closedPatch, ...dncPatch, ...activityPatch }
          : l
      )
    );
    await supabase
      .from("leads")
      .update({ status, ...closedPatch, ...dncPatch, ...activityPatch })
      .eq("id", id);

    // Fire matching active workflow when a lead moves into a new pipeline stage
    const activeTenant = targetLead?.tenant_id || tenantId;
    if (
      activeTenant &&
      status !== "Archived / DNC" &&
      !isAiPaused(targetLead)
    ) {
      fetch("/api/workflows/trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId: activeTenant,
          leadId: id,
          stage: status,
        }),
      }).catch(() => {});
    }
  };

  const handleDelete = async (id: string) => {
    const prevLeads = leads;
    setLeads((prev) => prev.filter((l) => l.id !== id));
    try {
      const res = await fetch("/api/leads/delete", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadId: id }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setLeads(prevLeads);
        alert(data.error || "Could not permanently delete lead.");
      }
    } catch {
      setLeads(prevLeads);
      alert("Network error while deleting lead.");
    }
  };

  const renderRoleBadge = (lead: any) => {
    const role = resolveLeadRole(lead);
    if (role === "Unclassified") {
      return (
        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-slate-500/20 text-slate-300 border border-slate-500/35 whitespace-nowrap">
          Unclassified
        </span>
      );
    }
    if (role === "Buyer & Seller") {
      return (
        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-purple-500/15 text-purple-300 border border-purple-500/30 whitespace-nowrap">
          Buyer &amp; Seller
        </span>
      );
    }
    if (role === "Seller") {
      return (
        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 whitespace-nowrap">
          Seller
        </span>
      );
    }
    if (role === "Investor") {
      return (
        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30 whitespace-nowrap">
          Investor
        </span>
      );
    }
    return (
      <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30 whitespace-nowrap">
        Buyer
      </span>
    );
  };

  const renderTierBadge = (lead: any) => {
    if (isSpamOrRobocall(lead)) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-500/20 text-red-300 border border-red-500/40 whitespace-nowrap">
          Spam / Bot
        </span>
      );
    }
    if (isLeadArchivedDnc(lead)) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/20 text-rose-300 border border-rose-500/40 whitespace-nowrap">
          DNC
        </span>
      );
    }
    const rawScore =
      lead.qualification_score ?? lead.intent_score ?? lead.score;
    const score = rawScore != null ? Number(rawScore) : undefined;
    const tier =
      lead.tier ||
      (score != null
        ? score >= 80
          ? "HOT"
          : score >= 50
          ? "WARM"
          : "COLD"
        : undefined);

    if (!tier && score == null) {
      return <span className="text-xs text-gray-500">—</span>;
    }
    const label = score != null ? `${tier} (${score})` : tier;
    if (tier === "HOT") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/20 text-rose-400 border border-rose-500/40 whitespace-nowrap">
          <Flame size={11} /> {label}
        </span>
      );
    }
    if (tier === "WARM") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/20 text-amber-400 border border-amber-500/40 whitespace-nowrap">
          <ThermometerSun size={11} /> {label}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-500/20 text-sky-400 border border-sky-500/40 whitespace-nowrap">
        <Snowflake size={11} /> {label}
      </span>
    );
  };

  const roleCounts = useMemo(() => {
    const counts: Record<(typeof ROLE_FILTERS)[number], number> = {
      All: 0,
      Unclassified: 0,
      Buyer: 0,
      Seller: 0,
      "Buyer & Seller": 0,
      Investor: 0,
    };
    for (const l of pipelineLeads) {
      if (isLeadArchivedDnc(l)) continue;
      counts.All += 1;
      const r = resolveLeadRole(l);
      counts[r] += 1;
    }
    return counts;
  }, [pipelineLeads]);

  const filtered = pipelineLeads.filter((l) => {
    const displayName = (l.full_name || l.name || "").toLowerCase();
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      displayName.includes(q) ||
      l.email?.toLowerCase().includes(q) ||
      l.phone?.toLowerCase().includes(q) ||
      l.tag?.toLowerCase().includes(q) ||
      l.location?.toLowerCase().includes(q) ||
      l.added_via?.toLowerCase().includes(q) ||
      l.source?.toLowerCase().includes(q) ||
      l.last_activity_label?.toLowerCase().includes(q) ||
      l.notes?.toLowerCase().includes(q);
    const isArchivedDnc = isLeadArchivedDnc(l);
    const matchesStage =
      stageFilter === "Archived / DNC"
        ? isArchivedDnc
        : stageFilter === "All"
        ? !isArchivedDnc
        : l.status === stageFilter && !isArchivedDnc;
    const matchesRole =
      roleFilter === "All" || resolveLeadRole(l) === roleFilter;
    return matchesSearch && matchesStage && matchesRole;
  });

  return (
    <AppShell
      userEmail={userEmail}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search leads by name, phone, email, area, source, activity, or notes..."
    >
      <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-semibold">Leads Directory</h1>
          <p className="text-sm text-gray-400">
            Unclassified / Buyer / Seller / Investor pipeline, editable GCI %,
            1-click AI Pause, SMS, and Buyer&apos;s Agreements
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowCsvModal(true)}
            className="flex items-center gap-2 bg-[#24282B] hover:bg-gray-800 border border-gray-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors cursor-pointer"
          >
            <Upload size={16} />
            <span>Import &amp; Revive CSV</span>
          </button>
          <button
            onClick={() => setShowCaptureModal(true)}
            className="flex items-center gap-2 bg-rose-600 hover:bg-rose-500 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors cursor-pointer"
          >
            <Sparkles size={16} />
            <span>Test Capture Widget</span>
          </button>
          <button
            onClick={() => setWinListingTarget({ open: true, lead: null })}
            className="flex items-center gap-2 bg-amber-500 hover:bg-amber-400 text-black text-sm font-bold px-4 py-2 rounded-lg transition-colors cursor-pointer"
          >
            <Trophy size={16} />
            <span>Win the Listing</span>
          </button>
          <button
            onClick={() => {
              setAddError("");
              setIsModalOpen(true);
            }}
            className="flex items-center gap-2 bg-green-600 hover:bg-green-500 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors cursor-pointer"
          >
            <Plus size={16} />
            <span>Add Lead</span>
          </button>
        </div>
      </div>

      {signedAlertBanner && (
        <div className="mb-5 bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-semibold px-4 py-3 rounded-xl flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
            <span>{signedAlertBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setSignedAlertBanner("")}
            className="text-gray-400 hover:text-white cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {pausedAlertBanner && (
        <div className="mb-5 bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs font-semibold px-4 py-3 rounded-xl flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle size={16} className="text-amber-400 shrink-0" />
            <span>{pausedAlertBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setPausedAlertBanner("")}
            className="text-gray-400 hover:text-white cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>
      )}

      <WhoToCallCard
        leads={pipelineLeads}
        onCallLead={handleAiCallLead}
        dialingLeadId={dialingLeadId}
        onOpenSms={handleOpenSms}
        onOpenVoiceNote={handleOpenVoiceNote}
      />

      {/* Single Unified ROI & Editable 3% GCI Card */}
      <LeadSourceRoiCard
        leads={pipelineLeads}
        defaultCommissionPct={defaultCommissionPct}
        onChangeCommissionPct={(nextPct) => setDefaultCommissionPct(nextPct)}
      />

      <TeamRoutingLeaderboardCard
        leads={pipelineLeads}
        onLeadsReassigned={(updates) => {
          const map = new Map(updates.map((u) => [u.id, u]));
          setLeads((prev) =>
            prev.map((l) => (map.has(l.id) ? { ...l, ...map.get(l.id) } : l))
          );
        }}
      />

      {/* Role + Stage Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="flex flex-wrap gap-2">
          {ROLE_FILTERS.map((role) => (
            <button
              key={role}
              onClick={() => setRoleFilter(role)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                roleFilter === role
                  ? "bg-indigo-600 text-white"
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

        <div className="flex flex-wrap gap-2">
          {STAGES.map((stage) => (
            <button
              key={stage}
              onClick={() => setStageFilter(stage)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                stageFilter === stage
                  ? stage === "Archived / DNC"
                    ? "bg-rose-600 text-white"
                    : "bg-green-600 text-white"
                  : "bg-[#24282B] text-gray-400 hover:text-white border border-gray-800"
              }`}
            >
              {stage}
              {stage === "Archived / DNC" && dncCount > 0
                ? ` (${dncCount})`
                : ""}
            </button>
          ))}
        </div>
      </div>

      {/* Full-Fit Leads Table */}
      <div className="bg-[#24282B] rounded-xl border border-gray-800 overflow-hidden text-white">
        <table className="w-full lg:table-fixed text-left border-collapse">
          <thead>
            <tr className="border-b border-gray-800 text-[11px] text-gray-400 uppercase bg-[#1A1D1F]">
              <th className="py-3 px-3.5 lg:w-[22%]">Lead &amp; Assignment</th>
              <th className="py-3 px-2.5 lg:w-[15%]">Contact</th>
              <th className="py-3 px-2.5 lg:w-[17%]">Activity &amp; Source</th>
              <th className="py-3 px-2 lg:w-[9%]">Intent</th>
              <th className="py-3 px-2 lg:w-[8%]">Est. Value</th>
              <th className="py-3 px-2 lg:w-[11%]">Stage</th>
              <th className="py-3 px-3.5 lg:w-[18%] text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-800 text-xs">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-gray-500">
                  No leads match your current filter.
                </td>
              </tr>
            ) : (
              filtered.map((lead) => {
                const displayName =
                  lead.full_name || lead.name || "Unnamed Lead";
                const valueDisplay = lead.price_range
                  ? lead.price_range
                  : `$${Number(lead.estimated_value || 0).toLocaleString()}`;
                const customPct = Number(
                  lead.qualification_data?.commission_pct
                );
                const hasCustomPct =
                  Number.isFinite(customPct) && customPct > 0;
                const isSigned = Boolean(
                  lead.agreement_signed ||
                    lead.qualification_data?.buyer_agreement?.signedAt
                );
                const wasSent = Boolean(
                  lead.tour_prep_sent_at ||
                    lead.qualification_data?.buyer_agreement?.sentAt
                );
                const isSpam = isSpamOrRobocall(lead);
                const isDnc = isLeadArchivedDnc(lead);
                const dncReason =
                  lead.opt_out_reason ||
                  lead.qualification_data?.dnc_reason ||
                  "";
                const paused = isAiPaused(lead);
                const activityTs =
                  lead.last_activity_at ||
                  lead.last_contacted_at ||
                  lead.created_at;
                const activityLabel =
                  lead.last_activity_label ||
                  (lead.last_call_status
                    ? `Call: ${lead.last_call_status}`
                    : "Lead Created");
                const addedViaLabel =
                  lead.added_via || lead.source || "Direct Entry";

                return (
                  <tr
                    key={lead.id}
                    className="hover:bg-[#2A2E32]/60 transition-colors align-top"
                  >
                    <td className="py-3.5 px-3.5 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className="font-semibold text-sm text-white truncate max-w-[165px]"
                          title={displayName}
                        >
                          {displayName}
                        </span>
                        {renderRoleBadge(lead)}
                        {paused && !isDnc && (
                          <span className="px-1.5 py-0.5 rounded-full text-[9px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                            Paused
                          </span>
                        )}
                        {isSpam && (
                          <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-red-500/25 text-red-300 border border-red-500/40">
                            Robocall / Spam
                          </span>
                        )}
                        {isDnc && !isSpam && (
                          <span
                            title={dncReason || "Do Not Call / Archived"}
                            className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-red-500/20 text-red-400 border border-red-500/40"
                          >
                            DNC ({lead.opt_out_channel || lead.tag || "Stop"})
                          </span>
                        )}
                      </div>
                      {isDnc && dncReason && (
                        <div
                          className="text-[11px] text-rose-300/90 mt-0.5 line-clamp-2"
                          title={dncReason}
                        >
                          Reason: {dncReason}
                        </div>
                      )}
                      {lead.location && (
                        <div
                          className="text-[11px] text-gray-400 mt-0.5 truncate"
                          title={lead.location}
                        >
                          {lead.location}
                        </div>
                      )}
                      {lead.notes && (
                        <div
                          className="text-[11px] text-gray-500 mt-0.5 line-clamp-1"
                          title={lead.notes.split("\n")[0]}
                        >
                          {lead.notes.split("\n")[0]}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        {lead.assigned_agent_email ? (
                          <>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#111315] border border-gray-700 text-gray-300 truncate max-w-[120px]">
                              Owner: {lead.assigned_agent_email.split("@")[0]}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleAssignOrUnassign(lead, null)
                              }
                              title="Unassign lead back to open pool"
                              className="text-[10px] px-1.5 py-0.5 rounded bg-gray-800 hover:bg-red-500/20 border border-gray-700 hover:border-red-500/40 text-gray-400 hover:text-red-300 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <UserX size={10} />
                              <span>Unassign</span>
                            </button>
                          </>
                        ) : (
                          lead.status !== "Closed Deals" &&
                          !isDnc && (
                            <button
                              type="button"
                              onClick={() =>
                                handleAssignOrUnassign(lead, userEmail)
                              }
                              className="text-[10px] px-2 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-400 font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <UserCheck size={10} />
                              <span>Claim Lead</span>
                            </button>
                          )
                        )}
                      </div>
                    </td>

                    <td className="py-3.5 px-2.5 text-[11px] text-gray-400 space-y-1 min-w-0">
                      {lead.email && (
                        <div
                          className="flex items-center gap-1.5 truncate"
                          title={lead.email}
                        >
                          <Mail size={11} className="shrink-0 text-gray-500" />
                          <span className="truncate">{lead.email}</span>
                        </div>
                      )}
                      {lead.phone && (
                        <div className="flex items-center gap-1.5 whitespace-nowrap">
                          <Phone size={11} className="shrink-0 text-gray-500" />
                          <span>{lead.phone}</span>
                        </div>
                      )}
                      {!lead.email && !lead.phone && (
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(lead)}
                          className="text-amber-400 hover:underline cursor-pointer"
                        >
                          + Add contact
                        </button>
                      )}
                    </td>

                    <td className="py-3.5 px-2.5 text-[11px] space-y-0.5 min-w-0">
                      <div
                        className="text-gray-200 font-medium truncate"
                        title={activityLabel}
                      >
                        {activityLabel}
                      </div>
                      <div className="flex items-center gap-1 text-[10px] text-gray-400">
                        <Clock size={10} className="shrink-0" />
                        <span>{formatRelativeTime(activityTs)}</span>
                        <span className="text-gray-600">•</span>
                        <span className="truncate" title={addedViaLabel}>
                          {addedViaLabel}
                        </span>
                      </div>
                      {lead.qualification_data?.next_step?.label &&
                        !isDnc &&
                        !isSpam && (
                          <div
                            className={`mt-1 inline-flex flex-wrap items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold max-w-full ${
                              paused
                                ? "bg-amber-500/15 border-amber-500/30 text-amber-300"
                                : "bg-sky-500/15 border-sky-500/30 text-sky-300"
                            }`}
                          >
                            <span className="truncate">
                              Next: {lead.qualification_data.next_step.label}
                            </span>
                            {lead.qualification_data.next_step.scheduled_at && (
                              <span className="opacity-80 font-normal whitespace-nowrap">
                                •{" "}
                                {formatScheduledNextStepDate(
                                  lead.qualification_data.next_step.scheduled_at
                                )}
                              </span>
                            )}
                          </div>
                        )}
                    </td>

                    <td className="py-3.5 px-2">{renderTierBadge(lead)}</td>

                    <td className="py-3.5 px-2 whitespace-nowrap">
                      <div className="text-green-400 font-semibold">
                        {valueDisplay}
                      </div>
                      {hasCustomPct && (
                        <div className="text-[10px] text-emerald-300/80">
                          {customPct}% comm.
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-2">
                      <select
                        value={
                          lead.status === "Fav Offers"
                            ? "Active Offers"
                            : lead.status || "New Leads"
                        }
                        onChange={(e) =>
                          handleStageChange(lead.id, e.target.value)
                        }
                        className="w-full bg-[#111315] text-gray-200 text-[11px] border border-gray-700 rounded-lg px-2 py-1.5 outline-none focus:border-green-500 cursor-pointer"
                      >
                        {EDIT_STAGES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="py-3 px-3.5 text-right">
                      <div className="flex flex-col items-end gap-1.5">
                        <div className="flex flex-wrap items-center justify-end gap-1">
                          {!isDnc && (
                            <button
                              type="button"
                              disabled={pausingLeadId === lead.id}
                              onClick={() => handleTogglePauseAi(lead)}
                              title={
                                paused
                                  ? "All services paused for this lead — click to resume"
                                  : "Pause all automated & manual services for this lead"
                              }
                              className={`px-2 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-50 ${
                                paused
                                  ? "bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300"
                                  : "bg-[#111315] hover:bg-gray-800 border border-gray-700 text-gray-300 hover:text-white"
                              }`}
                            >
                              {paused ? (
                                <>
                                  <PlayCircle size={12} />
                                  <span>Resume</span>
                                </>
                              ) : (
                                <>
                                  <PauseCircle size={12} />
                                  <span>Pause</span>
                                </>
                              )}
                            </button>
                          )}

                          <button
                            onClick={() => handleOpenSms(lead)}
                            className={`px-2 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition cursor-pointer ${
                              paused
                                ? "bg-gray-800/60 text-gray-500 hover:text-amber-300"
                                : "text-sky-400 hover:text-sky-300 bg-sky-500/10 hover:bg-sky-500/20"
                            }`}
                            title={
                              paused
                                ? "Lead is paused — click Resume first"
                                : "View SMS & AI Draft"
                            }
                          >
                            <MessageSquare size={12} />
                            <span>SMS</span>
                          </button>

                          <button
                            onClick={() => handleOpenVoiceNote(lead)}
                            className={`px-2 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition cursor-pointer ${
                              paused
                                ? "bg-gray-800/60 text-gray-500 hover:text-amber-300"
                                : "text-purple-400 hover:text-purple-300 bg-purple-500/15 hover:bg-purple-500/25"
                            }`}
                            title={
                              paused
                                ? "Lead is paused — click Resume first"
                                : "Client Memory & Voice Call Notes"
                            }
                          >
                            <Mic size={12} />
                            <span>Note</span>
                          </button>

                          <button
                            onClick={() => handleOpenEdit(lead)}
                            className="text-gray-300 hover:text-white bg-gray-800 hover:bg-gray-700 p-1.5 rounded-md transition cursor-pointer"
                            title="Edit Contact Info, Commission % & Assigned Agent"
                          >
                            <Pencil size={12} />
                          </button>

                          <button
                            onClick={() => handleDelete(lead.id)}
                            className="text-gray-500 hover:text-red-400 p-1.5 rounded-md hover:bg-gray-800 transition-colors cursor-pointer"
                            title="Delete lead"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-1">
                          <button
                            onClick={() => {
                              if (blockIfPaused(lead, "OperDeal")) return;
                              setOperDealLead(lead);
                            }}
                            className={`px-2 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer ${
                              paused
                                ? "bg-gray-800/60 text-gray-500 hover:text-amber-300"
                                : hasOperDealSubscription
                                ? "bg-emerald-600 hover:bg-emerald-500 text-white"
                                : "bg-[#111315] hover:bg-gray-800 text-amber-400 border border-amber-500/40"
                            }`}
                          >
                            {hasOperDealSubscription ? (
                              <>
                                <ExternalLink size={11} />
                                <span>OperDeal</span>
                              </>
                            ) : (
                              <>
                                <Lock size={11} />
                                <span>Upgrade</span>
                              </>
                            )}
                          </button>

                          <button
                            onClick={() => {
                              if (blockIfPaused(lead, "Buyer's Agreement"))
                                return;
                              setAgreementLead(lead);
                            }}
                            title={
                              paused
                                ? "Lead is paused — click Resume first"
                                : "Prepare & send Buyer's Agreement for timestamped e-signature"
                            }
                            className={`px-2 py-1 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 transition cursor-pointer ${
                              paused
                                ? "bg-gray-800/60 border-gray-700 text-gray-500 hover:text-amber-300"
                                : "bg-indigo-600/20 hover:bg-indigo-600/30 border-indigo-500/30 text-indigo-300"
                            }`}
                          >
                            <FileSignature size={11} />
                            <span>{wasSent ? "Resend Agr." : "Agreement"}</span>
                          </button>
                          <button
                            onClick={() => setWinListingTarget({ open: true, lead })}
                            title="Launch Win the Listing Marketing Preview & Seller Nurture"
                            className="px-2 py-1 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 transition cursor-pointer bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/40 text-amber-300"
                          >
                            <Trophy size={11} />
                            <span>{lead.qualification_data?.win_listing?.active ? "Pitch Live" : "Win Listing"}</span>
                          </button>

                          {isSigned ? (
                            <a
                              href={`/api/leads/tour-prep?leadId=${encodeURIComponent(
                                lead.id
                              )}&download=1`}
                              target="_blank"
                              rel="noreferrer"
                              title="Download signed & timestamped Buyer's Agreement PDF"
                              className="px-2 py-1 rounded-md border bg-emerald-600/20 hover:bg-emerald-600/30 border-emerald-500/40 text-emerald-300 text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer"
                            >
                              <Download size={11} />
                              <span>Signed</span>
                            </a>
                          ) : (
                            <button
                              onClick={() => handleToggleAgreement(lead)}
                              title="Click to mark manually signed, or wait for buyer e-signature"
                              className="px-2 py-1 rounded-md border bg-[#111315] border-gray-700 text-gray-400 hover:text-white text-[11px] font-medium inline-flex items-center gap-1 transition cursor-pointer"
                            >
                              <FileCheck2 size={11} />
                              <span>Unsigned</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Embedded Buyer's Agreement E-Signature Modal */}
      {agreementLead && (
        <BuyerAgreementModal
          lead={agreementLead}
          onClose={() => setAgreementLead(null)}
          onSent={(updatedLead) => {
            setLeads((prev) =>
              prev.map((l) =>
                l.id === updatedLead.id ? { ...l, ...updatedLead } : l
              )
            );
          }}
        />
      )}

      {/* Win the Listing Modal */}
      {winListingTarget.open && (
        <WinListingModal
          lead={winListingTarget.lead}
          onClose={() => setWinListingTarget({ open: false, lead: null })}
          onSaved={(updatedLead, isNew) => {
            if (isNew) {
              setLeads((prev) => [updatedLead, ...prev]);
            } else {
              setLeads((prev) => prev.map((l) => (l.id === updatedLead.id ? { ...l, ...updatedLead } : l)));
            }
          }}
        />
      )}

      {/* Edit Lead & Assign/Unassign Modal */}
      {editingLead && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-[#24282B] border border-gray-700 rounded-xl w-full max-w-lg p-6 text-white">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-semibold">
                Edit Lead &amp; Deal Settings
              </h3>
              <button
                onClick={() => setEditingLead(null)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3.5 text-sm">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs text-gray-400 mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={editingLead.full_name}
                    onChange={(e) =>
                      setEditingLead({
                        ...editingLead,
                        full_name: e.target.value,
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Lead Role
                  </label>
                  <select
                    value={editingLead.lead_role || "Unclassified"}
                    onChange={(e) =>
                      setEditingLead({
                        ...editingLead,
                        lead_role: e.target.value,
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500 cursor-pointer"
                  >
                    {LEAD_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Phone Number (Auto-formats +1)
                  </label>
                  <input
                    type="tel"
                    value={editingLead.phone}
                    onChange={(e) =>
                      setEditingLead({ ...editingLead, phone: e.target.value })
                    }
                    placeholder="(904) 555-0199"
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    value={editingLead.email}
                    onChange={(e) =>
                      setEditingLead({ ...editingLead, email: e.target.value })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Target Area / Address
                  </label>
                  <input
                    type="text"
                    value={editingLead.location}
                    onChange={(e) =>
                      setEditingLead({
                        ...editingLead,
                        location: e.target.value,
                      })
                    }
                    placeholder="e.g. Jacksonville, FL"
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Estimated Value ($)
                  </label>
                  <input
                    type="number"
                    value={editingLead.estimated_value}
                    onChange={(e) =>
                      setEditingLead({
                        ...editingLead,
                        estimated_value: e.target.value,
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Deal Comm. % (Optional)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.5"
                    max="15"
                    value={editingLead.commission_pct}
                    onChange={(e) =>
                      setEditingLead({
                        ...editingLead,
                        commission_pct: e.target.value,
                      })
                    }
                    placeholder={`${defaultCommissionPct}%`}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Assigned Agent
                  </label>
                  <select
                    value={editingLead.assigned_agent_email || ""}
                    onChange={(e) =>
                      setEditingLead({
                        ...editingLead,
                        assigned_agent_email: e.target.value,
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500 cursor-pointer"
                  >
                    <option value="">Unassigned (Open Pool)</option>
                    {teamMembers.map((m) => (
                      <option key={m.email} value={m.email}>
                        {m.email}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Pipeline Stage
                  </label>
                  <select
                    value={editingLead.status}
                    onChange={(e) =>
                      setEditingLead({ ...editingLead, status: e.target.value })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500 cursor-pointer"
                  >
                    {EDIT_STAGES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs text-gray-400 mb-1">
                  Lead Notes
                </label>
                <textarea
                  rows={3}
                  value={editingLead.notes}
                  onChange={(e) =>
                    setEditingLead({ ...editingLead, notes: e.target.value })
                  }
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-green-500"
                />
              </div>

              {editError && (
                <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
                  {editError}
                </p>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingLead(null)}
                  className="px-4 py-2 text-sm text-gray-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="bg-green-600 hover:bg-green-500 text-white text-sm font-semibold px-5 py-2 rounded-lg cursor-pointer"
                >
                  {savingEdit ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CSV Cold Lead Upload & Revival Modal */}
      {showCsvModal && (
        <CsvImportModal
          onClose={() => setShowCsvModal(false)}
          onImported={(newRows) => setLeads((prev) => [...newRows, ...prev])}
        />
      )}

      {/* Add Lead Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-[#24282B] border border-gray-700 rounded-xl w-full max-w-md p-6 text-white">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-semibold">Add New Lead</h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleAddLead} className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Full Name *"
                  value={newLead.full_name}
                  onChange={(e) =>
                    setNewLead({ ...newLead, full_name: e.target.value })
                  }
                  className="col-span-2 bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                />
                <select
                  value={newLead.lead_role}
                  onChange={(e) =>
                    setNewLead({ ...newLead, lead_role: e.target.value })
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
                  placeholder="Email"
                  value={newLead.email}
                  onChange={(e) =>
                    setNewLead({ ...newLead, email: e.target.value })
                  }
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                />
                <input
                  type="text"
                  placeholder="Phone (10 digits)"
                  value={newLead.phone}
                  onChange={(e) =>
                    setNewLead({ ...newLead, phone: e.target.value })
                  }
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <input
                  type="text"
                  placeholder="Location / City"
                  value={newLead.location}
                  onChange={(e) =>
                    setNewLead({ ...newLead, location: e.target.value })
                  }
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                />
                <input
                  type="number"
                  placeholder="Est. Value ($)"
                  value={newLead.estimated_value}
                  onChange={(e) =>
                    setNewLead({ ...newLead, estimated_value: e.target.value })
                  }
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                />
                <input
                  type="number"
                  step="0.1"
                  min="0.5"
                  max="15"
                  placeholder={`${defaultCommissionPct}% comm.`}
                  value={newLead.commission_pct}
                  onChange={(e) =>
                    setNewLead({ ...newLead, commission_pct: e.target.value })
                  }
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={newLead.assigned_agent_email}
                  onChange={(e) =>
                    setNewLead({
                      ...newLead,
                      assigned_agent_email: e.target.value,
                    })
                  }
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                >
                  <option value="">Unassigned (Open Pool)</option>
                  {teamMembers.map((m) => (
                    <option key={m.email} value={m.email}>
                      {m.email}
                    </option>
                  ))}
                </select>

                <select
                  value={newLead.status}
                  onChange={(e) =>
                    setNewLead({ ...newLead, status: e.target.value })
                  }
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                >
                  {EDIT_STAGES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              {addError && (
                <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
                  {addError}
                </p>
              )}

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
                  {isSaving ? "Saving..." : "Save Lead"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Test Capture Widget Modal */}
      {showCaptureModal && (
        <div
          className="fixed inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center z-50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowCaptureModal(false);
              refreshLeads();
            }
          }}
        >
          <div className="w-full max-w-lg relative">
            <button
              type="button"
              onClick={() => {
                setShowCaptureModal(false);
                refreshLeads();
              }}
              className="absolute -top-3 -right-3 z-10 p-1.5 rounded-full bg-[#24282B] hover:bg-gray-700 text-white border border-gray-700 cursor-pointer"
            >
              <X size={16} />
            </button>
            <LeadCaptureWidget source="operreach-leads-test" />
          </div>
        </div>
      )}

      {/* Two-Way SMS Modal */}
      {smsLead && (
        <div
          className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center z-50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSmsLead(null);
          }}
        >
          <div className="bg-[#24282B] border border-gray-700 rounded-xl w-full max-w-lg p-5 space-y-4 text-white">
            <div className="flex items-center justify-between border-b border-gray-800 pb-3">
              <div>
                <h3 className="text-base font-semibold">
                  SMS History — {smsLead.full_name || smsLead.name}
                </h3>
                <p className="text-xs text-gray-400">
                  {smsLead.phone || "No phone on file"}
                </p>
              </div>
              <button
                onClick={() => setSmsLead(null)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {loadingSms ? (
              <p className="text-xs text-gray-400 text-center py-6">
                Loading messages...
              </p>
            ) : smsMessages.length === 0 ? (
              <p className="text-xs text-gray-500 text-center py-6">
                No SMS messages logged yet for this lead. Click &ldquo;AI Draft
                Reply&rdquo; below to write a tailored opener.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {smsMessages.map((msg) => {
                  const isInbound = msg.direction === "INBOUND";
                  return (
                    <div
                      key={msg.id}
                      className={`flex ${
                        isInbound ? "justify-start" : "justify-end"
                      }`}
                    >
                      <div
                        className={`max-w-[80%] rounded-xl px-3.5 py-2 text-xs leading-relaxed ${
                          isInbound
                            ? "bg-[#111315] text-gray-100"
                            : "bg-green-600 text-white"
                        }`}
                      >
                        <p className="whitespace-pre-line">{msg.body}</p>
                        <span className="block text-[10px] opacity-70 mt-1">
                          {isInbound ? "Lead" : "OperReach"} •{" "}
                          {new Date(msg.created_at).toLocaleTimeString([], {
                            hour: "numeric",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <form
              onSubmit={handleSendSms}
              className="border-t border-gray-800 pt-3 space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-gray-400">
                  Reply via SMS Line
                </span>
                <button
                  type="button"
                  onClick={handleAiDraftSms}
                  disabled={draftingAiSms}
                  className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-400 text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-50"
                >
                  {draftingAiSms ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : (
                    <Wand2 size={12} />
                  )}
                  <span>{draftingAiSms ? "Drafting..." : "AI Draft Reply"}</span>
                </button>
              </div>

              {smsError && <p className="text-xs text-rose-400">{smsError}</p>}

              <div className="flex items-end gap-2">
                <textarea
                  rows={2}
                  value={smsDraft}
                  onChange={(e) => setSmsDraft(e.target.value)}
                  disabled={!smsLead?.phone || sendingSms}
                  placeholder={
                    smsLead?.phone
                      ? `Text ${smsLead.full_name || smsLead.name}...`
                      : "No phone number on file"
                  }
                  className="flex-1 bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-green-500 disabled:opacity-50 resize-none"
                />
                <button
                  type="submit"
                  disabled={!smsLead?.phone || !smsDraft.trim() || sendingSms}
                  className="bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white px-3.5 py-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Send size={13} />
                  <span>{sendingSms ? "Sending..." : "Send"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Voice-to-Text Call Notes + AI Client Memory Modal */}
      {noteLead && (
        <div
          className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center z-50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              stopRecording();
              setNoteLead(null);
            }
          }}
        >
          <div className="bg-[#24282B] border border-gray-700 rounded-xl w-full max-w-lg p-5 space-y-4 text-white">
            <div className="flex items-center justify-between border-b border-gray-800 pb-3">
              <div>
                <h3 className="text-base font-semibold">
                  Voice &amp; Call Notes — {noteLead.full_name || noteLead.name}
                </h3>
                <p className="text-xs text-gray-400">
                  Tap the mic right after a call or showing to dictate
                  hands-free notes
                </p>
              </div>
              <button
                onClick={() => {
                  stopRecording();
                  setNoteLead(null);
                }}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="bg-[#111315] border border-purple-500/30 rounded-lg p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-purple-400 flex items-center gap-1.5">
                  <Brain size={13} />
                  <span>AI Client Memory — What Matters Most</span>
                </span>
                <button
                  type="button"
                  onClick={() => refreshClientMemory(noteLead.id)}
                  disabled={refreshingMemory}
                  className="text-[11px] text-purple-300 hover:text-white underline cursor-pointer disabled:opacity-50"
                >
                  {refreshingMemory
                    ? "Updating..."
                    : noteLead.client_memory
                    ? "Refresh Brief"
                    : "Generate Brief"}
                </button>
              </div>
              {noteLead.client_memory ? (
                <ul className="text-xs text-gray-300 space-y-1.5 list-disc pl-4">
                  <li>
                    <strong>Story &amp; Criteria:</strong>{" "}
                    {noteLead.client_memory.motivation_and_criteria}
                  </li>
                  <li>
                    <strong>Budget &amp; Financing:</strong>{" "}
                    {noteLead.client_memory.budget_and_financing}
                  </li>
                  <li>
                    <strong>Next Move:</strong>{" "}
                    {noteLead.client_memory.next_best_move}
                  </li>
                </ul>
              ) : (
                <p className="text-xs text-gray-500">
                  Click &ldquo;Generate Brief&rdquo; (or save a voice note) to
                  build a 3-bullet pre-call summary.
                </p>
              )}
            </div>

            {noteLead.notes && (
              <div className="bg-[#111315] border border-gray-800 rounded-lg p-3 max-h-44 overflow-y-auto space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">
                    Timeline &amp; Saved Notes
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyNotes(noteLead)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-400 hover:text-sky-300 cursor-pointer"
                  >
                    {copiedNotes ? (
                      <>
                        <Check size={12} className="text-emerald-400" />
                        <span className="text-emerald-400">Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy size={12} />
                        <span>Copy Notes</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="text-xs text-gray-300 whitespace-pre-line leading-relaxed">
                  {noteLead.notes}
                </p>
              </div>
            )}

            <form onSubmit={handleSaveNote} className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-gray-300 font-medium">
                  New Call / Showing Note
                </span>
                <button
                  type="button"
                  onClick={toggleVoiceRecording}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer ${
                    isRecording
                      ? "bg-rose-600 text-white animate-pulse"
                      : "bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/40 text-purple-300"
                  }`}
                >
                  {isRecording ? <MicOff size={13} /> : <Mic size={13} />}
                  <span>
                    {isRecording ? "Listening... Tap to Stop" : "Tap to Dictate"}
                  </span>
                </button>
              </div>

              <textarea
                rows={3}
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="Speak or type key takeaways..."
                className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-purple-500"
              />

              {voiceError && (
                <p className="text-xs text-rose-400">{voiceError}</p>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    stopRecording();
                    setNoteLead(null);
                  }}
                  className="px-3.5 py-2 text-xs text-gray-400 hover:text-white cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={!noteText.trim() || savingNote}
                  className="px-4 py-2 rounded-lg bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                >
                  {savingNote ? "Saving..." : "Save Note"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <OperDealHandoffModal
        lead={operDealLead}
        hasBothApps={hasOperDealSubscription}
        onClose={() => setOperDealLead(null)}
      />
    </AppShell>
  );
}
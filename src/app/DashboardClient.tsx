"use client";

import AiConciergeDrawer, { LeadRecord } from "../components/AiConciergeDrawer";
import SocialAutoposterModal from "../components/SocialAutoposterModal";
import OperDealHandoffModal from "../components/OperDealHandoffModal";
import AppShell from "../components/AppShell";
import { useState, useEffect, useMemo } from "react";
import {
  Users,
  Mail,
  Home,
  Star,
  Plus,
  X,
  Trash2,
  Share2,
  Sparkles,
  Play,
  Power,
  Megaphone,
  MapPin,
} from "lucide-react";
import { AreaChart } from "@tremor/react";
import { createClient } from "../lib/supabase/client";
import ListingsMap from "../components/ListingsMap";
import { formatE164 } from "@/lib/formatE164";

const barChartData = [
  { name: "Jan", "Active Leads": 100 },
  { name: "Feb", "Active Leads": 150 },
  { name: "Mar", "Active Leads": 200 },
  { name: "Apr", "Active Leads": 300 },
  { name: "May", "Active Leads": 250 },
  { name: "Jun", "Active Leads": 280 },
];

const areaChartData = [
  { name: "Jan", "Deals Closed": 50 },
  { name: "Feb", "Deals Closed": 80 },
  { name: "Mar", "Deals Closed": 60 },
  { name: "Apr", "Deals Closed": 90 },
  { name: "May", "Deals Closed": 120 },
  { name: "Jun", "Deals Closed": 150 },
];

const sparkDataActive = [
  { month: "Jan", Performance: 4000 },
  { month: "Feb", Performance: 3000 },
  { month: "Mar", Performance: 2000 },
  { month: "Apr", Performance: 2780 },
  { month: "May", Performance: 1890 },
  { month: "Jun", Performance: 2390 },
];

const sparkDataPaused = [
  { month: "Jan", Performance: 1000 },
  { month: "Feb", Performance: 1000 },
  { month: "Mar", Performance: 1000 },
  { month: "Apr", Performance: 1000 },
];

const PIPELINE_STAGES = [
  "New Leads",
  "Contacted",
  "Property Tours",
  "Active Offers",
  "Closed Deals",
];

const LISTING_STATUSES = ["For Sale", "Under Contract", "Sold"];

const normalizeLeadStage = (lead: any) =>
  lead?.status === "Fav Offers" ? { ...lead, status: "Active Offers" } : lead;

export type LeadRole = "Buyer" | "Seller" | "Buyer & Seller" | "Investor";

export function resolveLeadRole(lead: any): LeadRole {
  // Always honor explicit lead_role saved from Leads / Contacts first
  const explicit = String(lead?.lead_role || "").trim().toLowerCase();
  if (explicit) {
    if (
      explicit.includes("buyer & seller") ||
      explicit.includes("buyer and seller") ||
      (explicit.includes("buyer") && explicit.includes("seller")) ||
      explicit === "both"
    ) {
      return "Buyer & Seller";
    }
    if (explicit.includes("invest")) return "Investor";
    if (explicit.includes("seller") || explicit.includes("listing")) {
      return "Seller";
    }
    if (explicit.includes("buyer")) return "Buyer";
  }

  const combined = [
    lead?.lead_type,
    lead?.intent_type,
    lead?.qualification_data?.asset_type,
    lead?.qualification_data?.lead_type,
    lead?.qualification_data?.goal,
    lead?.tag,
    lead?.source,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  if (
    combined.includes("invest") ||
    combined.includes("flip") ||
    combined.includes("rental")
  ) {
    return "Investor";
  }
  if (
    combined.includes("seller") ||
    combined.includes("selling") ||
    combined.includes("valuation") ||
    combined.includes("list my")
  ) {
    return "Seller";
  }
  return "Buyer";
}

interface DashboardProps {
  userEmail: string;
  agentName?: string;
  userRole?: string;
  tenantId: string;
  themeMode?: string;
  brandColor?: string;
  leads: any[];
  listings: any[];
  workflows: any[];
  partnerLenders?: any[];
  hasOperDealSubscription?: boolean;
}

export default function DashboardClient({
  userEmail,
  agentName: initialAgentName = "",
  tenantId,
  leads: initialLeads,
  listings: initialListings,
  workflows: initialWorkflows,
  hasOperDealSubscription = false,
}: DashboardProps) {
  const supabase = useMemo(() => createClient(), []);
  const [today, setToday] = useState("");
  const [agentName, setAgentName] = useState<string>(initialAgentName);
  const [leads, setLeads] = useState<any[]>(
    (initialLeads || []).map(normalizeLeadStage)
  );
  const [listings, setListings] = useState<any[]>(initialListings);
  const [workflows, setWorkflows] = useState<any[]>(initialWorkflows);
  const [searchQuery, setSearchQuery] = useState("");

  const [automationEnabled, setAutomationEnabled] = useState<boolean>(true);

  const [monthlyQuota, setMonthlyQuota] = useState<number>(500000);
  const [isEditingQuota, setIsEditingQuota] = useState(false);
  const [quotaInput, setQuotaInput] = useState("500000");
  const [quotaError, setQuotaError] = useState("");

  const [instantLeadToast, setInstantLeadToast] = useState<any | null>(null);
  const [mlsDripToast, setMlsDripToast] = useState<string>("");
  const [workflowToast, setWorkflowToast] = useState<string>("");
  const [runningWorkflowId, setRunningWorkflowId] = useState<string | null>(
    null
  );

  const [activeConciergeLead, setActiveConciergeLead] =
    useState<LeadRecord | null>(null);
  const [isConciergeOpen, setIsConciergeOpen] = useState(false);

  const [operDealOfferLead, setOperDealOfferLead] = useState<any | null>(null);

  const [socialListing, setSocialListing] = useState<any | null>(null);
  const [adKitModal, setAdKitModal] = useState<any | null>(null);
  const [blastingMapListingId, setBlastingMapListingId] = useState<
    string | null
  >(null);

  const [selectedListingId, setSelectedListingId] = useState<string | null>(
    initialListings[0]?.id || null
  );

  const [draggedLeadId, setDraggedLeadId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<string | null>(null);
  const [copiedLinkKey, setCopiedLinkKey] = useState<string | null>(null);

  useEffect(() => {
    if (!tenantId) return;
    const savedQuota = localStorage.getItem(`operreach_quota_${tenantId}`);
    if (savedQuota && Number(savedQuota) > 0) {
      setMonthlyQuota(Number(savedQuota));
      setQuotaInput(String(Number(savedQuota)));
    }

    const savedAuto = localStorage.getItem(`operreach_automation_${tenantId}`);
    if (savedAuto !== null) {
      setAutomationEnabled(savedAuto !== "false");
    }

    supabase
      .from("tenants")
      .select("*")
      .eq("id", tenantId)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) return;
        if (typeof data.agent_name === "string") {
          setAgentName(data.agent_name);
        }
        if (Number(data.monthly_quota) > 0) {
          setMonthlyQuota(Number(data.monthly_quota));
          setQuotaInput(String(Number(data.monthly_quota)));
        }
        if (typeof data.automation_enabled === "boolean") {
          setAutomationEnabled(data.automation_enabled);
        }
      });

    const handleSettingsBroadcast = (e: Event) => {
      const custom = e as CustomEvent;
      if (typeof custom.detail?.agentName === "string") {
        setAgentName(custom.detail.agentName);
      }
    };
    window.addEventListener("operreach:theme-updated", handleSettingsBroadcast);
    window.addEventListener("closeflow:theme-updated", handleSettingsBroadcast);
    return () => {
      window.removeEventListener(
        "operreach:theme-updated",
        handleSettingsBroadcast
      );
      window.removeEventListener(
        "closeflow:theme-updated",
        handleSettingsBroadcast
      );
    };
  }, [tenantId, supabase]);

  const handleToggleMasterAutomation = async () => {
    const next = !automationEnabled;
    setAutomationEnabled(next);
    if (tenantId) {
      localStorage.setItem(`operreach_automation_${tenantId}`, String(next));
      await supabase
        .from("tenants")
        .update({ automation_enabled: next })
        .eq("id", tenantId);
    }
    setMlsDripToast(
      next
        ? "Master AI Automation ON — New leads & listings will auto-engage."
        : "Master AI Automation PAUSED — No automated texts, calls, or social posts will fire."
    );
    setTimeout(() => setMlsDripToast(""), 4500);
  };

  const handleSaveQuota = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuotaError("");
    const cleaned = String(quotaInput || "").replace(/[^0-9.]/g, "");
    const parsed = Math.round(Number(cleaned));

    if (!Number.isFinite(parsed) || parsed <= 0) {
      setQuotaError("Enter a valid dollar amount above $0 (e.g. 500000).");
      return;
    }

    setMonthlyQuota(parsed);
    setQuotaInput(String(parsed));
    if (tenantId) {
      localStorage.setItem(`operreach_quota_${tenantId}`, String(parsed));
      await supabase
        .from("tenants")
        .update({ monthly_quota: parsed })
        .eq("id", tenantId);
    }
    setIsEditingQuota(false);
    setMlsDripToast(`Monthly quota updated to $${parsed.toLocaleString()}!`);
    setTimeout(() => setMlsDripToast(""), 3500);
  };

  // Real-time Team Sync + immediate mount & focus refresh across Leads, Listings & Workflows
  useEffect(() => {
    if (!tenantId) return;

    const refreshLiveDashboard = async () => {
      const [
        { data: freshLeads },
        { data: freshWorkflows },
        { data: freshListings },
        { data: freshEnrolls },
      ] = await Promise.all([
        supabase
          .from("leads")
          .select("*")
          .eq("tenant_id", tenantId)
          .order("created_at", { ascending: false }),
        supabase
          .from("workflows")
          .select("*")
          .eq("tenant_id", tenantId)
          .order("created_at", { ascending: true }),
        supabase
          .from("listings")
          .select("*")
          .eq("tenant_id", tenantId)
          .order("created_at", { ascending: false }),
        supabase
          .from("workflow_enrollments")
          .select("workflow_id")
          .eq("tenant_id", tenantId),
      ]);

      if (freshLeads) setLeads(freshLeads.map(normalizeLeadStage));
      if (freshWorkflows) {
        const countMap = new Map<string, number>();
        for (const e of freshEnrolls || []) {
          if (e?.workflow_id) {
            countMap.set(e.workflow_id, (countMap.get(e.workflow_id) || 0) + 1);
          }
        }
        setWorkflows(
          freshWorkflows.map((wf: any) => {
            const enrolled = countMap.get(wf.id) || 0;
            const sent = Number(wf.triggers_count || 0);
            return {
              ...wf,
              enrolled_count: enrolled,
              triggers_count: Math.max(sent, enrolled),
            };
          })
        );
      }
      if (freshListings) setListings(freshListings);
    };

    refreshLiveDashboard();

    const channelName = `dashboard-live-${tenantId}`;
    const existingChannel = supabase
      .getChannels()
      .find((ch) => ch.topic === `realtime:${channelName}`);
    if (existingChannel) {
      supabase.removeChannel(existingChannel);
    }

    const channel = supabase
      .channel(channelName)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "tenants",
          filter: `id=eq.${tenantId}`,
        },
        (payload) => {
          const nextAgent = (payload.new as any)?.agent_name;
          if (typeof nextAgent === "string" || nextAgent === null) {
            setAgentName(nextAgent || "");
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "leads",
          filter: `tenant_id=eq.${tenantId}`,
        },
        (payload) => {
          if (payload.eventType === "INSERT") {
            const incoming = normalizeLeadStage(payload.new);
            setLeads((prev) =>
              prev.some((l) => l.id === incoming.id)
                ? prev
                : [incoming, ...prev]
            );
            setInstantLeadToast(incoming);
            setTimeout(() => setInstantLeadToast(null), 8000);
          } else if (payload.eventType === "UPDATE") {
            const updated = normalizeLeadStage(payload.new);
            setLeads((prev) =>
              prev.map((l) => (l.id === updated.id ? { ...l, ...updated } : l))
            );
          } else if (payload.eventType === "DELETE") {
            setLeads((prev) => prev.filter((l) => l.id !== payload.old.id));
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "listings",
          filter: `tenant_id=eq.${tenantId}`,
        },
        () => refreshLiveDashboard()
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "workflows",
          filter: `tenant_id=eq.${tenantId}`,
        },
        () => refreshLiveDashboard()
      )
      .subscribe();

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        refreshLiveDashboard();
      }
    }, 15000);

    const onFocus = () => refreshLiveDashboard();
    window.addEventListener("focus", onFocus);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [tenantId, supabase]);

  // Add Lead Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [newLead, setNewLead] = useState<{
    full_name: string;
    email: string;
    phone: string;
    estimated_value: string;
    lead_role: LeadRole;
    status: string;
    tag: string;
  }>({
    full_name: "",
    email: "",
    phone: "",
    estimated_value: "",
    lead_role: "Buyer",
    status: "New Leads",
    tag: "Buyer",
  });

  // Add Workflow Modal State
  const [isWorkflowModalOpen, setIsWorkflowModalOpen] = useState(false);
  const [isSavingWorkflow, setIsSavingWorkflow] = useState(false);
  const [workflowError, setWorkflowError] = useState("");
  const [newWorkflow, setNewWorkflow] = useState({
    title: "",
    icon_name: "mail",
    status: "Active",
    trigger_stage: "New Leads",
    subtext: "triggered today",
  });

  // Add Listing Modal State
  const [isListingModalOpen, setIsListingModalOpen] = useState(false);
  const [isSavingListing, setIsSavingListing] = useState(false);
  const [listingError, setListingError] = useState("");
  const [newListing, setNewListing] = useState({
    address: "",
    price: "",
    beds: "3",
    baths: "2",
    sqft: "",
    status: "For Sale",
    tag: "New",
    image_url: "",
    description: "",
    autoLaunchMarketing: true,
    repostCount: "3",
  });

  useEffect(() => {
    setToday(
      new Date().toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    );
  }, []);

  const copyPublicLink = (key: string, path: string) => {
    const fullUrl = `${window.location.origin}${path}`;
    navigator.clipboard.writeText(fullUrl);
    setCopiedLinkKey(key);
    setTimeout(() => setCopiedLinkKey(null), 2000);
  };

  const handleCopyMlsDripEmail = (lead: any) => {
    const inboundDomain =
      process.env.NEXT_PUBLIC_INBOUND_DRIP_DOMAIN || "inbound.operreach.com";
    const uniqueMlsEmail = `drip+${lead.id}@${inboundDomain}`;

    navigator.clipboard.writeText(uniqueMlsEmail);
    setCopiedLinkKey(`mls_${lead.id}`);
    setMlsDripToast(
      `Copied ${uniqueMlsEmail}! Paste into your MLS drip CC/Forward field for ${
        lead.full_name || lead.name
      }.`
    );
    setTimeout(() => setCopiedLinkKey(null), 2500);
    setTimeout(() => setMlsDripToast(""), 6000);
  };

  const openConciergeForLead = async (lead: any) => {
    const baseLead = {
      id: lead.id,
      name: lead.full_name || lead.name || "Prospect",
      email: lead.email,
      phone: lead.phone,
      status: lead.status,
      source: lead.lead_source || lead.source,
      notes: lead.notes,
      qualification_score: lead.qualification_score ?? lead.intent_score ?? 0,
      qualification_data: lead.qualification_data || lead.lpmama_data || {},
      conversation_history: lead.conversation_history || [],
    };
    setActiveConciergeLead(baseLead);
    setIsConciergeOpen(true);

    try {
      const res = await fetch(`/api/leads/messages?leadId=${encodeURIComponent(lead.id)}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (Array.isArray(json.messages) && json.messages.length > 0) {
        const mapped = json.messages.map((m: any) => ({
          role: String(m.direction || "").toUpperCase() === "INBOUND" ? "lead" : "ai",
          sender: String(m.direction || "").toUpperCase() === "INBOUND" ? "lead" : "ai",
          text: m.body,
          message: m.body,
          timestamp: m.created_at,
        }));
        setActiveConciergeLead((prev: any) =>
          prev?.id === lead.id ? { ...prev, conversation_history: mapped } : prev
        );
      }
    } catch {}
  };

  const handleAddLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLead.full_name.trim()) return;

    const rawPhone = newLead.phone.trim();
    const formattedPhone = rawPhone ? formatE164(rawPhone) : null;
    if (rawPhone && !formattedPhone) {
      setFormError("Please enter a valid 10-digit phone number.");
      return;
    }

    setIsSaving(true);
    setFormError("");

    const customTag = newLead.tag.trim();
    const tagWithRole =
      customTag &&
      !customTag.toLowerCase().includes(newLead.lead_role.toLowerCase())
        ? `${newLead.lead_role} • ${customTag}`
        : customTag || newLead.lead_role;

    const { data, error } = await supabase
      .from("leads")
      .insert([
        {
          tenant_id: tenantId,
          full_name: newLead.full_name.trim(),
          email: newLead.email.trim() || null,
          phone: formattedPhone,
          estimated_value: Number(newLead.estimated_value) || 0,
          lead_role: newLead.lead_role,
          status: newLead.status,
          tag: tagWithRole,
          qualification_data: {
            lead_type: newLead.lead_role,
          },
          last_contacted_at: new Date().toISOString(),
        },
      ])
      .select()
      .single();

    setIsSaving(false);

    if (error) {
      setFormError(error.message);
      return;
    }

    if (data) {
      setLeads((prev) =>
        prev.some((l) => l.id === data.id)
          ? prev
          : [normalizeLeadStage(data), ...prev]
      );
      if (automationEnabled) {
        fetch("/api/concierge/respond", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            leadId: data.id,
            tenantId,
            startOutreach: true,
          }),
        }).catch(() => {});
      }

      setNewLead({
        full_name: "",
        email: "",
        phone: "",
        estimated_value: "",
        lead_role: "Buyer",
        status: "New Leads",
        tag: "Buyer",
      });
      setIsAddModalOpen(false);
    }
  };

  const handleStageChange = async (leadId: string, newStatus: string) => {
    const previousLeads = [...leads];
    const targetLead = leads.find((l) => l.id === leadId);
    const nowIso = new Date().toISOString();

    setLeads((prev) =>
      prev.map((l) => (l.id === leadId ? { ...l, status: newStatus } : l))
    );

    if (newStatus === "Active Offers" && targetLead) {
      setOperDealOfferLead({ ...targetLead, status: newStatus });
    }

    const { error } = await supabase
      .from("leads")
      .update({
        status: newStatus,
        last_activity_label: `Moved to ${newStatus}`,
        last_activity_at: nowIso,
        ...(newStatus === "Closed Deals" ? { closed_at: nowIso } : {}),
      })
      .eq("id", leadId);

    if (error) {
      setLeads(previousLeads);
      return;
    }

    if (automationEnabled) {
      fetch("/api/workflows/trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
          leadId,
          stage: newStatus,
        }),
      })
        .then(async (r) => {
          if (!r.ok) return;
          const d = await r.json();
          if (d.triggered > 0) {
            setWorkflows((prev) =>
              prev.map((wf) =>
                wf.trigger_stage === newStatus && wf.status === "Active"
                  ? {
                      ...wf,
                      triggers_count: Number(wf.triggers_count || 0) + 1,
                    }
                  : wf
              )
            );
          }
        })
        .catch(() => {});
    }
  };

  const handleDeleteLead = async (leadId: string) => {
    const previousLeads = [...leads];
    setLeads((prev) => prev.filter((l) => l.id !== leadId));

    const { error } = await supabase.from("leads").delete().eq("id", leadId);
    if (error) {
      setLeads(previousLeads);
    }
  };

  const handleToggleWorkflow = async (
    workflowId: string,
    currentStatus: string
  ) => {
    const nextStatus = currentStatus === "Active" ? "Paused" : "Active";
    const previousWorkflows = [...workflows];

    setWorkflows((prev) =>
      prev.map((wf) =>
        wf.id === workflowId ? { ...wf, status: nextStatus } : wf
      )
    );

    const { error } = await supabase
      .from("workflows")
      .update({ status: nextStatus })
      .eq("id", workflowId);

    if (error) {
      setWorkflows(previousWorkflows);
    }
  };

  const handleCleanDuplicateWorkflows = async () => {
    const seenTitles = new Set<string>();
    const duplicateIds: string[] = [];

    for (const wf of workflows) {
      const key = String(wf.title || "").trim().toLowerCase();
      if (seenTitles.has(key)) {
        duplicateIds.push(wf.id);
      } else {
        seenTitles.add(key);
      }
    }

    if (duplicateIds.length === 0) {
      setWorkflowToast("No duplicate workflows found.");
      setTimeout(() => setWorkflowToast(""), 3000);
      return;
    }

    setWorkflows((prev) => prev.filter((wf) => !duplicateIds.includes(wf.id)));
    await supabase.from("workflows").delete().in("id", duplicateIds);
    setWorkflowToast(
      `Cleaned up ${duplicateIds.length} duplicate seeded workflows!`
    );
    setTimeout(() => setWorkflowToast(""), 4000);
  };

  const handleRunWorkflow = async (wf: any) => {
    setRunningWorkflowId(wf.id);
    setWorkflowToast("");
    try {
      const res = await fetch("/api/workflows/trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
          workflowId: wf.id,
          manualRun: true,
        }),
      });
      const data = await res.json();
      const firedCount = Number(data?.triggered || 0);

      if (!res.ok) {
        setWorkflowToast(`Error: ${data.error || "Could not run workflow"}`);
        return;
      }

      const bump = Math.max(1, firedCount);
      const nextCount = Number(wf.triggers_count || 0) + bump;

      await supabase
        .from("workflows")
        .update({ triggers_count: nextCount })
        .eq("id", wf.id);

      setWorkflows((prev) =>
        prev.map((item) =>
          item.id === wf.id ? { ...item, triggers_count: nextCount } : item
        )
      );

      setWorkflowToast(
        firedCount > 0
          ? `Ran "${wf.title}" across ${firedCount} matching lead(s)!`
          : `Executed "${wf.title}" test run (+1 logged).`
      );
      setTimeout(() => setWorkflowToast(""), 4000);
    } finally {
      setRunningWorkflowId(null);
    }
  };

  const handleAddWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWorkflow.title.trim()) return;

    setIsSavingWorkflow(true);
    setWorkflowError("");

    const { data, error } = await supabase
      .from("workflows")
      .insert([
        {
          tenant_id: tenantId,
          title: newWorkflow.title.trim(),
          icon_name: newWorkflow.icon_name,
          status: newWorkflow.status,
          trigger_stage: newWorkflow.trigger_stage,
          triggers_count: 0,
          subtext:
            newWorkflow.subtext.trim() || `On "${newWorkflow.trigger_stage}"`,
          steps: [
            {
              day: 0,
              channel: "SMS",
              delay_label: "Instant (0m)",
              message:
                "Hi {{first_name}}, thanks for connecting with {{workspace_name}}! How can we help with your property search?",
            },
          ],
        },
      ])
      .select()
      .single();

    setIsSavingWorkflow(false);

    if (error) {
      setWorkflowError(error.message);
      return;
    }

    if (data) {
      setWorkflows((prev) => [...prev, data]);
      setNewWorkflow({
        title: "",
        icon_name: "mail",
        status: "Active",
        trigger_stage: "New Leads",
        subtext: "triggered today",
      });
      setIsWorkflowModalOpen(false);
    }
  };

  const launchListingProspecting = async (
    listingObj: any,
    mode: "organic_and_matched_buyers" | "buyer_blast_only" | "fb_ig_ad_kit",
    repostCount = 3
  ) => {
    const localBlastPref =
      typeof window !== "undefined" && tenantId
        ? localStorage.getItem(`operreach_buyerblast_${tenantId}`)
        : null;
    const isBuyerBlastOff = localBlastPref === "false";

    if (
      (mode === "buyer_blast_only" || mode === "organic_and_matched_buyers") &&
      isBuyerBlastOff
    ) {
      setMlsDripToast(
        "Blocked: 'Text Buyers' is currently turned OFF in Listings. Turn 'Text Buyers: ON' in Listings first."
      );
      setTimeout(() => setMlsDripToast(""), 5500);
      return;
    }

    setBlastingMapListingId(listingObj.id);
    try {
      const res = await fetch("/api/listings/prospect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
          listingId: listingObj.id,
          repostCount,
          campaignMode: mode,
          buyerBlastEnabled: !isBuyerBlastOff,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error || data.skippedReason) {
        setMlsDripToast(
          data.error ||
            data.skippedReason ||
            "Text Matched Buyers is turned OFF in Listings."
        );
        setTimeout(() => setMlsDripToast(""), 5500);
        return;
      }
      if (mode === "fb_ig_ad_kit" && data.adKit) {
        setAdKitModal({ listing: listingObj, adKit: data.adKit });
      } else if (data.success) {
        setMlsDripToast(
          `Auto-Prospecting live for ${listingObj.address}: ${
            data.socialPublished || 0
          } social channel(s) queued (${repostCount}x rotation) & ${
            data.buyersNotified || 0
          } matched buyer(s) texted!`
        );
        setTimeout(() => setMlsDripToast(""), 5500);
      }
    } finally {
      setBlastingMapListingId(null);
    }
  };

  const handleAddListing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListing.address.trim()) return;

    setIsSavingListing(true);
    setListingError("");

    const offset = (listings.length + 1) * 0.012;
    const { data, error } = await supabase
      .from("listings")
      .insert([
        {
          tenant_id: tenantId,
          address: newListing.address.trim(),
          price: Number(newListing.price) || 0,
          beds: Number(newListing.beds) || 0,
          baths: Number(newListing.baths) || 0,
          sqft: Number(newListing.sqft) || 0,
          status: newListing.status,
          tag: newListing.tag.trim() || "New",
          image_url: newListing.image_url.trim() || null,
          description: newListing.description.trim() || null,
          latitude: 30.3322 + offset,
          longitude: -81.6557 - offset,
        },
      ])
      .select()
      .single();

    setIsSavingListing(false);

    if (error) {
      setListingError(error.message);
      return;
    }

    if (data) {
      setListings((prev) => [data, ...prev]);
      setSelectedListingId(data.id);

      if (automationEnabled && newListing.autoLaunchMarketing) {
        launchListingProspecting(
          data,
          "organic_and_matched_buyers",
          Number(newListing.repostCount) || 3
        );
      }

      setNewListing({
        address: "",
        price: "",
        beds: "3",
        baths: "2",
        sqft: "",
        status: "For Sale",
        tag: "New",
        image_url: "",
        description: "",
        autoLaunchMarketing: true,
        repostCount: "3",
      });
      setIsListingModalOpen(false);
    }
  };

  const handleListingStatusChange = async (
    listingId: string,
    nextStatus: string
  ) => {
    const target = listings.find((item) => item.id === listingId);

    // Automatically remove borrowed courtesy listings if they go Under Contract or Sold
    if (
      target?.is_borrowed &&
      (nextStatus === "Under Contract" ||
        nextStatus === "Pending" ||
        nextStatus === "Sold")
    ) {
      const updated = listings.filter((item) => item.id !== listingId);
      setListings(updated);
      if (selectedListingId === listingId) {
        setSelectedListingId(updated[0]?.id || null);
      }
      await supabase.from("listings").delete().eq("id", listingId);
      setMlsDripToast(
        `Courtesy listing "${target.address}" went ${nextStatus} and was automatically removed from your active listings.`
      );
      setTimeout(() => setMlsDripToast(""), 5500);
      return;
    }

    const previousListings = [...listings];
    const nextTag =
      nextStatus === "Sold"
        ? "Sold"
        : nextStatus === "Under Contract"
        ? "Under Contract"
        : "Active";

    setListings((prev) =>
      prev.map((item) =>
        item.id === listingId
          ? { ...item, status: nextStatus, tag: nextTag }
          : item
      )
    );

    const { error } = await supabase
      .from("listings")
      .update({ status: nextStatus, tag: nextTag })
      .eq("id", listingId);

    if (error) {
      setListings(previousListings);
    }
  };

  const handleDeleteListing = async (listingId: string) => {
    const previousListings = [...listings];
    const updatedListings = listings.filter((item) => item.id !== listingId);
    setListings(updatedListings);

    if (selectedListingId === listingId) {
      setSelectedListingId(updatedListings[0]?.id || null);
    }

    const { error } = await supabase
      .from("listings")
      .delete()
      .eq("id", listingId);

    if (error) {
      setListings(previousListings);
    }
  };

  const filteredLeads = leads.filter((l) => {
    const q = searchQuery.toLowerCase();
    const role = resolveLeadRole(l).toLowerCase();
    return (
      (l.full_name || l.name)?.toLowerCase().includes(q) ||
      l.tag?.toLowerCase().includes(q) ||
      role.includes(q)
    );
  });

  const activeLeadsCount = leads.filter((l: any) => {
    const st = String(l?.status || "").toLowerCase();
    const tg = String(l?.tag || "").toLowerCase();
    return !(
      l?.opted_out ||
      l?.sms_opted_out ||
      l?.qualification_data?.dnc ||
      l?.qualification_data?.is_cobroke_agent ||
      st.includes("archived") ||
      st.includes("dnc") ||
      st.includes("do not call") ||
      st.includes("co-broke") ||
      st.includes("closed") ||
      tg === "do not call"
    );
  }).length;
  const newListingsCount = listings.filter(
    (item) => item.status !== "Sold"
  ).length;
  const closedDeals = leads.filter((l) => l.status === "Closed Deals");
  const dealsClosedCount = closedDeals.length;
  const totalRevenue = closedDeals.reduce(
    (sum, deal) => sum + Number(deal.estimated_value || 0),
    0
  );

  const progressedLeadsCount = leads.filter(
    (l) => l.status && l.status !== "New Leads"
  ).length;
  const pipelinePct =
    leads.length > 0
      ? Math.min(100, Math.round((progressedLeadsCount / leads.length) * 100))
      : 0;

  const quotaPct =
    monthlyQuota > 0
      ? Math.min(100, Math.round((totalRevenue / monthlyQuota) * 100))
      : 0;

  const formattedRevenue =
    totalRevenue >= 1_000_000
      ? `$${(totalRevenue / 1_000_000).toFixed(2)}M`
      : `$${totalRevenue.toLocaleString()}`;

  const hasCustomAgentName = Boolean(agentName && agentName.trim());
  const displayName = hasCustomAgentName
    ? agentName.trim()
    : userEmail.split("@")[0];

  const selectedListing =
    listings.find((item) => item.id === selectedListingId) || listings[0];

  const duplicateWorkflowCount = (() => {
    const seen = new Set<string>();
    let dupes = 0;
    for (const wf of workflows) {
      const k = String(wf.title || "").trim().toLowerCase();
      if (seen.has(k)) dupes++;
      else seen.add(k);
    }
    return dupes;
  })();

  const getWorkflowIcon = (iconName: string) => {
    switch (iconName) {
      case "home":
        return <Home size={16} />;
      case "users":
        return <Users size={16} />;
      case "star":
        return <Star size={16} />;
      default:
        return <Mail size={16} />;
    }
  };

  return (
    <AppShell
      userEmail={userEmail}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search leads by name, Buyer/Seller/Investor, or tag..."
      headerActions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleMasterAutomation}
            title="Master switch for all automated AI SMS, Voice Calls, and Listing Auto-Posts"
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
              automationEnabled
                ? "bg-emerald-600/15 hover:bg-emerald-600/25 text-emerald-400 border-emerald-500/30"
                : "bg-amber-500/15 hover:bg-amber-500/25 text-amber-400 border-amber-500/30"
            }`}
          >
            <Power size={13} />
            <span>
              {automationEnabled ? "Auto-Pilot: ON" : "Auto-Pilot: PAUSED"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              const mostRecentLead = leads[0] || null;
              if (mostRecentLead) {
                openConciergeForLead(mostRecentLead);
              } else {
                setActiveConciergeLead(null);
                setIsConciergeOpen(true);
              }
            }}
            title="Open live 2-way SMS & AI Qualification feed"
            className="bg-green-600/15 hover:bg-green-600/25 text-green-400 border border-green-500/30 px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
          >
            <span className="w-2 h-2 rounded-full bg-green-600 animate-pulse" />
            Live SMS &amp; AI Feed
          </button>
        </div>
      }
    >
      <div className="pb-8">
        <h1
          className={`text-2xl font-semibold mb-1 ${
            hasCustomAgentName ? "" : "capitalize"
          }`}
        >
          Dashboard: Welcome back, {displayName}!
        </h1>
        <div className="flex flex-wrap items-center gap-3 mb-8">
          <p className="text-gray-400 text-sm">
            {today ? `${today} | ` : ""}Live OperReach Workspace Overview
          </p>
          <span className="bg-green-500/15 border border-green-500/30 text-green-400 text-[11px] px-2.5 py-0.5 rounded-full">
            Live Team Sync
          </span>
        </div>

        {/* Top Row: Metrics & Kanban */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mb-6 items-start">
          {/* Key Metrics Overview Card */}
          <div className="bg-[#24282B] rounded-xl p-6 border border-gray-800 flex flex-col text-white">
            <div className="flex justify-between items-center mb-6">
              <div>
                <h2 className="text-lg font-medium text-gray-200">
                  Key Metrics Overview
                </h2>
                <p className="text-[11px] text-gray-400">
                  Monthly Quota Goal: ${monthlyQuota.toLocaleString()} (
                  {quotaPct}% met from Closed Deals)
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setQuotaError("");
                  setQuotaInput(String(monthlyQuota));
                  setIsEditingQuota(true);
                }}
                className="text-xs text-green-400 hover:underline cursor-pointer"
              >
                Edit Quota
              </button>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
              <Metric
                label="Active Leads"
                value={activeLeadsCount.toString()}
                trend="Live DB"
              />
              <Metric
                label="Active Listings"
                value={newListingsCount.toString()}
                trend="Live DB"
              />
              <Metric
                label="Deals Closed"
                value={dealsClosedCount.toString()}
                trend="Live DB"
              />
              <Metric
                label="Closed Volume"
                value={formattedRevenue}
                trend={`of $${(monthlyQuota / 1000).toFixed(0)}k goal`}
              />
            </div>

            <div className="grid grid-cols-3 gap-4 items-end pt-2">
              <div className="col-span-1 flex flex-col justify-end h-32">
                <div className="flex items-end justify-between gap-1.5 h-24 px-1">
                  {barChartData.map((d) => {
                    const heightPct = Math.round(
                      (d["Active Leads"] / 300) * 100
                    );
                    return (
                      <div
                        key={d.name}
                        className="flex-1 flex flex-col items-center gap-1 h-full justify-end"
                      >
                        <div
                          style={{ height: `${heightPct}%` }}
                          className="w-full bg-green-600 rounded-t transition-all"
                          title={`${d.name}: ${d["Active Leads"]} leads`}
                        />
                      </div>
                    );
                  })}
                </div>
                <div className="flex justify-between text-[10px] text-gray-400 mt-1.5 px-1">
                  {barChartData.map((d) => (
                    <span key={d.name}>{d.name}</span>
                  ))}
                </div>
              </div>

              <div className="col-span-1 flex flex-col justify-end h-32">
                <svg
                  viewBox="0 0 180 80"
                  className="w-full h-24 overflow-visible"
                >
                  <defs>
                    <linearGradient
                      id="emeraldArea"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="0%"
                        stopColor="var(--brand-color)"
                        stopOpacity="0.45"
                      />
                      <stop
                        offset="100%"
                        stopColor="var(--brand-color)"
                        stopOpacity="0.02"
                      />
                    </linearGradient>
                  </defs>
                  <polygon
                    fill="url(#emeraldArea)"
                    points="0,80 0,53 36,37 72,48 108,32 144,16 180,4 180,80"
                  />
                  <polyline
                    fill="none"
                    stroke="var(--brand-color)"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points="0,53 36,37 72,48 108,32 144,16 180,4"
                  />
                </svg>
                <div className="flex justify-between text-[10px] text-gray-400 mt-1.5 px-1">
                  {areaChartData.map((d) => (
                    <span key={d.name}>{d.name}</span>
                  ))}
                </div>
              </div>

              <div className="col-span-1 flex justify-around items-center h-32">
                <MetricRing
                  value={pipelinePct}
                  label="Pipeline"
                  title={`${progressedLeadsCount} of ${leads.length} leads progressed`}
                />
                <button
                  type="button"
                  onClick={() => {
                    setQuotaError("");
                    setQuotaInput(String(monthlyQuota));
                    setIsEditingQuota(true);
                  }}
                  className="cursor-pointer hover:opacity-85 transition"
                  title={`Click to edit monthly quota ($${monthlyQuota.toLocaleString()})`}
                >
                  <MetricRing value={quotaPct} label="Quota ✎" />
                </button>
              </div>
            </div>
          </div>

          {/* Lead Pipeline (Kanban) */}
          <div className="bg-[#24282B] rounded-xl p-6 border border-gray-800 flex flex-col text-white">
            <div className="flex flex-wrap justify-between items-center gap-2 mb-6">
              <h2 className="text-lg font-medium text-gray-200">
                Lead Pipeline (Kanban)
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    copyPublicLink("valuation", `/valuation/${tenantId}`)
                  }
                  className="text-xs bg-[#111315] hover:bg-gray-800 border border-gray-700 text-gray-100 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                >
                  {copiedLinkKey === "valuation"
                    ? "✓ Valuation Link Copied!"
                    : "Copy Property Valuation Link"}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSocialListing({
                      address: "Free Home & Property Valuation Report",
                      tag: "Seller Valuation Funnel",
                      description:
                        "Curious what your home or investment property is worth in today's market? Get a custom market report and comparable sales breakdown.",
                    })
                  }
                  className="inline-flex items-center gap-1 bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/30 text-purple-300 text-xs font-medium px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
                >
                  <Share2 size={12} />
                  <span>Autopost Valuation</span>
                </button>
                <button
                  onClick={() => setIsAddModalOpen(true)}
                  className="flex items-center gap-1.5 bg-green-600 hover:bg-green-500 text-white text-xs font-medium px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Add Lead</span>
                </button>
              </div>
            </div>

            <div className="flex gap-4 overflow-x-auto overflow-y-auto max-h-[420px] pb-2 pr-1">
              {PIPELINE_STAGES.map((stage) => {
                const stageLeads = filteredLeads.filter(
                  (l) => l.status === stage
                );
                return (
                  <KanbanColumn
                    key={stage}
                    title={stage}
                    leads={stageLeads}
                    isDragOver={dragOverStage === stage}
                    copiedLinkKey={copiedLinkKey}
                    onDragStartLead={(leadId) => setDraggedLeadId(leadId)}
                    onDragOverStage={() => setDragOverStage(stage)}
                    onDragLeaveStage={() =>
                      setDragOverStage((curr) => (curr === stage ? null : curr))
                    }
                    onDropLead={() => {
                      if (draggedLeadId) {
                        handleStageChange(draggedLeadId, stage);
                      }
                      setDraggedLeadId(null);
                      setDragOverStage(null);
                    }}
                    onStageChange={handleStageChange}
                    onDeleteLead={handleDeleteLead}
                    onOpenConcierge={openConciergeForLead}
                    onOpenOperDealOffer={(lead) => setOperDealOfferLead(lead)}
                    onCopyMlsDrip={handleCopyMlsDripEmail}
                  />
                );
              })}
            </div>
          </div>
        </div>

        {/* Bottom Row: Workflows & Listings */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <div className="bg-[#24282B] rounded-xl p-6 border border-gray-800 text-white">
            <div className="flex flex-wrap justify-between items-center gap-2 mb-4">
              <div>
                <h2 className="text-lg font-medium text-gray-200">
                  Automated Stage &amp; Drip Workflows
                </h2>
                <p className="text-[11px] text-gray-500">
                  Fires automatically when leads enter a stage or when you click Run
                </p>
              </div>
              <div className="flex items-center gap-2">
                {duplicateWorkflowCount > 0 && (
                  <button
                    type="button"
                    onClick={handleCleanDuplicateWorkflows}
                    className="text-xs bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 px-2.5 py-1.5 rounded-lg cursor-pointer"
                  >
                    Clean {duplicateWorkflowCount} Duplicates
                  </button>
                )}
                <button
                  onClick={() => setIsWorkflowModalOpen(true)}
                  className="flex items-center gap-1.5 bg-[#1A1D1F] hover:bg-gray-800 border border-gray-700 text-gray-200 text-xs font-medium px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Workflow</span>
                </button>
              </div>
            </div>

            {workflowToast && (
              <div className="mb-4 text-xs bg-green-500/15 border border-green-500/30 text-green-400 px-3 py-2 rounded-lg">
                {workflowToast}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[380px] overflow-y-auto pr-1">
              {workflows.map((wf) => (
                <WorkflowCard
                  key={wf.id}
                  title={wf.title}
                  icon={getWorkflowIcon(wf.icon_name)}
                  status={!automationEnabled ? "Paused" : wf.status}
                  triggers={String(Math.max(Number(wf.enrolled_count || 0), Number(wf.triggers_count || 0)))}
                  subtext={`${wf.enrolled_count || 0} enrolled • Stage: ${wf.trigger_stage || "Active"}`}
                  data={
                    wf.status === "Paused" || !automationEnabled
                      ? sparkDataPaused
                      : sparkDataActive
                  }
                  color={
                    wf.status === "Paused" || !automationEnabled
                      ? "slate"
                      : "green"
                  }
                  isRunning={runningWorkflowId === wf.id}
                  onToggle={() => handleToggleWorkflow(wf.id, wf.status)}
                  onRun={() => handleRunWorkflow(wf)}
                />
              ))}
            </div>
          </div>

          <div className="bg-[#24282B] rounded-xl p-6 border border-gray-800 flex flex-col text-white">
            <div className="flex justify-between items-center mb-4">
              <div>
                <h2 className="text-lg font-medium text-gray-200">
                  Recent Listings &amp; Map Lead Generation
                </h2>
                <p className="text-[11px] text-gray-400">
                  Click any map pin to launch neighborhood seller/buyer prospecting or FB/IG ads
                </p>
              </div>
              <a
                href="/listings"
                className="flex items-center gap-1.5 bg-green-600 hover:bg-green-500 text-white text-xs font-medium px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
              >
                <Plus size={14} />
                <span>Add Listing</span>
              </a>
            </div>

            {selectedListing && (
              <div className="mb-4 bg-[#1A1D1F] border border-gray-700 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <MapPin size={14} className="text-green-400 shrink-0" />
                  <span className="truncate font-medium text-gray-200">
                    Map Focus: {selectedListing.address}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={blastingMapListingId === selectedListing.id}
                    onClick={() =>
                      launchListingProspecting(
                        selectedListing,
                        "buyer_blast_only"
                      )
                    }
                    className="px-2.5 py-1 rounded bg-green-600/20 hover:bg-green-600/30 border border-green-500/40 text-green-300 text-[11px] font-medium cursor-pointer"
                  >
                    {blastingMapListingId === selectedListing.id
                      ? "Texting..."
                      : "Text Matched Buyers"}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      launchListingProspecting(selectedListing, "fb_ig_ad_kit")
                    }
                    className="px-2.5 py-1 rounded bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-blue-300 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Megaphone size={11} />
                    <span>FB &amp; IG Ad Kit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      copyPublicLink(
                        `map_val_${selectedListing.id}`,
                        `/valuation/${tenantId}?area=${encodeURIComponent(
                          selectedListing.address
                        )}`
                      )
                    }
                    className="px-2.5 py-1 rounded bg-[#111315] hover:bg-gray-800 border border-gray-700 text-gray-200 text-[11px] cursor-pointer"
                  >
                    {copiedLinkKey === `map_val_${selectedListing.id}`
                      ? "✓ Seller Link Copied"
                      : "Neighbor Seller Link"}
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-4 flex-1">
              <div className="sm:w-1/2 h-80 bg-[#1A1D1F] rounded-lg border border-gray-700 overflow-hidden relative">
                <ListingsMap
                  listings={listings}
                  selectedListingId={selectedListing?.id || null}
                  onSelectListing={(id) => setSelectedListingId(id)}
                />
              </div>
              <div className="sm:w-1/2 flex flex-col gap-3 justify-start max-h-80 overflow-y-auto pr-1">
                {listings.map((item, idx) => (
                  <div key={item.id}>
                    <ListingItem
                      address={item.address}
                      price={`$${Number(item.price).toLocaleString()}`}
                      specs={`${item.beds}bd/${item.baths}ba`}
                      status={item.status}
                      tag={item.tag}
                      isSelected={selectedListing?.id === item.id}
                      isLinkCopied={copiedLinkKey === `listing_${item.id}`}
                      onCopyLink={() =>
                        copyPublicLink(
                          `listing_${item.id}`,
                          `/p/${item.slug || item.id}`
                        )
                      }
                      onAutopost={() => setSocialListing(item)}
                      onAdKit={() =>
                        launchListingProspecting(item, "fb_ig_ad_kit")
                      }
                      onSelect={() => setSelectedListingId(item.id)}
                      onStatusChange={(nextStatus) =>
                        handleListingStatusChange(item.id, nextStatus)
                      }
                      onDelete={() => handleDeleteListing(item.id)}
                    />
                    {idx < listings.length - 1 && (
                      <div className="h-px bg-gray-800 my-2"></div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Monthly Revenue Quota Modal */}
      {isEditingQuota && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-[#24282B] border border-gray-700 rounded-xl w-full max-w-sm p-6 shadow-2xl">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-base font-semibold text-white">
                Set Monthly Revenue Quota
              </h3>
              <button
                onClick={() => setIsEditingQuota(false)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveQuota} noValidate className="space-y-4">
              <div>
                <label className="block text-xs text-gray-400 mb-1">
                  Target Monthly Closed Volume ($)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={quotaInput}
                  onChange={(e) => setQuotaInput(e.target.value)}
                  placeholder="e.g. 500000"
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                />
                <p className="text-[11px] text-gray-500 mt-1">
                  Current closed volume: ${totalRevenue.toLocaleString()}
                </p>
                {quotaError && (
                  <p className="text-xs text-red-400 mt-1.5">{quotaError}</p>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditingQuota(false)}
                  className="px-3 py-1.5 text-xs text-gray-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-green-600 hover:bg-green-500 text-white text-xs font-semibold px-4 py-1.5 rounded-lg cursor-pointer"
                >
                  Save Quota
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Facebook & Instagram Ad Kit Modal */}
      {adKitModal && (
        <div
          className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center z-50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAdKitModal(null);
          }}
        >
          <div className="bg-[#24282B] border border-gray-700 rounded-xl w-full max-w-lg p-6 text-white space-y-4">
            <div className="flex justify-between items-center border-b border-gray-800 pb-3">
              <div>
                <h3 className="text-base font-semibold">
                  Facebook &amp; Instagram Ad Campaign Kit
                </h3>
                <p className="text-xs text-gray-400">
                  Ready-to-run Special Ad Category (Housing) copy &amp; capture URLs for{" "}
                  {adKitModal.listing.address}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdKitModal(null)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="bg-[#111315] border border-gray-800 rounded-lg p-3 space-y-1">
                <div className="text-gray-400 font-semibold">
                  Buyer Lead-Gen Ad Copy:
                </div>
                <p className="text-gray-200 leading-relaxed">
                  {adKitModal.adKit.primaryText}
                </p>
                <div className="pt-1 text-green-400 truncate">
                  Landing URL: {adKitModal.adKit.destinationUrl}
                </div>
              </div>

              <div className="bg-[#111315] border border-gray-800 rounded-lg p-3 space-y-1">
                <div className="text-gray-400 font-semibold">
                  Neighborhood Seller Valuation Ad Copy:
                </div>
                <p className="text-gray-200 leading-relaxed">
                  {adKitModal.adKit.sellerNeighborHook}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap justify-between items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(
                    `${adKitModal.adKit.headline}\n\n${adKitModal.adKit.primaryText}\n\n${adKitModal.adKit.destinationUrl}`
                  );
                  setMlsDripToast("Copied Ad Copy + Capture Link!");
                  setTimeout(() => setMlsDripToast(""), 3500);
                }}
                className="px-3.5 py-2 rounded-lg bg-gray-800 hover:bg-gray-700 text-xs font-medium cursor-pointer"
              >
                Copy Ad Copy &amp; Link
              </button>
              <a
                href="https://adsmanager.facebook.com/"
                target="_blank"
                rel="noreferrer"
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
              >
                Launch in Meta Ads Manager &rarr;
              </a>
            </div>
          </div>
        </div>
      )}

      {mlsDripToast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-[#24282B] border border-green-500 rounded-2xl px-4 py-3 shadow-2xl max-w-lg text-xs text-white flex items-center gap-3">
          <span className="font-semibold">{mlsDripToast}</span>
          <button
            type="button"
            onClick={() => setMlsDripToast("")}
            className="text-gray-400 hover:text-white cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {instantLeadToast && (
        <div className="fixed bottom-5 right-5 z-50 bg-[#24282B] border border-green-500 rounded-2xl p-4 shadow-2xl max-w-sm flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-green-600 text-white flex items-center justify-center shrink-0">
            <Sparkles size={18} />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-bold text-white">
              New Lead Captured!
            </div>
            <p className="text-xs text-gray-300 mt-0.5 truncate">
              <strong>{instantLeadToast.full_name || "Prospect"}</strong> •{" "}
              {instantLeadToast.source || "Live Feed"}
            </p>
            <div className="mt-2 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  openConciergeForLead(instantLeadToast);
                  setInstantLeadToast(null);
                }}
                className="bg-green-600 text-white text-[11px] font-semibold px-3 py-1 rounded-lg cursor-pointer"
              >
                View Live AI Thread
              </button>
              <button
                type="button"
                onClick={() => setInstantLeadToast(null)}
                className="text-[11px] text-gray-400 hover:text-white cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      <OperDealHandoffModal
        lead={operDealOfferLead}
        hasBothApps={hasOperDealSubscription}
        onClose={() => setOperDealOfferLead(null)}
      />

      <AiConciergeDrawer
        lead={activeConciergeLead}
        isOpen={isConciergeOpen}
        onClose={() => setIsConciergeOpen(false)}
        onLeadUpdated={(updated) => {
          setLeads((prev) =>
            prev.map((item) =>
              item.id === updated.id
                ? {
                    ...item,
                    qualification_score: updated.qualification_score,
                    intent_score: updated.qualification_score,
                    qualification_data: updated.qualification_data,
                    conversation_history: updated.conversation_history,
                    notes: updated.notes,
                  }
                : item
            )
          );
          setActiveConciergeLead((prev) =>
            prev && prev.id === updated.id ? { ...prev, ...updated } : prev
          );
        }}
      />

      <SocialAutoposterModal
        isOpen={Boolean(socialListing)}
        onClose={() => setSocialListing(null)}
        tenantId={tenantId}
        listing={socialListing}
      />

      {/* Add Lead Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-[#24282B] border border-gray-700 rounded-xl w-full max-w-md p-6 shadow-2xl">
            <div className="flex justify-between items-center mb-5">
              <h3 className="text-lg font-semibold text-white">Add New Lead</h3>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            {formError && (
              <div className="bg-red-500/10 border border-red-500/40 text-red-400 text-xs p-3 rounded-lg mb-4">
                {formError}
              </div>
            )}

            <form onSubmit={handleAddLead} className="space-y-4">
              <div>
                <label className="block text-xs text-gray-400 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={newLead.full_name}
                  onChange={(e) =>
                    setNewLead({ ...newLead, full_name: e.target.value })
                  }
                  placeholder="e.g. Jordan Taylor"
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    value={newLead.email}
                    onChange={(e) =>
                      setNewLead({ ...newLead, email: e.target.value })
                    }
                    placeholder="jordan@email.com"
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Phone
                  </label>
                  <input
                    type="text"
                    value={newLead.phone}
                    onChange={(e) =>
                      setNewLead({ ...newLead, phone: e.target.value })
                    }
                    placeholder="(904) 555-0199"
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Lead Type (Buyer / Seller / Investor)
                  </label>
                  <select
                    value={newLead.lead_role}
                    onChange={(e) => {
                      const role = e.target.value as LeadRole;
                      setNewLead({
                        ...newLead,
                        lead_role: role,
                        tag:
                          newLead.tag === "Buyer" ||
                          newLead.tag === "Seller" ||
                          newLead.tag === "Buyer & Seller" ||
                          newLead.tag === "Investor"
                            ? role
                            : newLead.tag,
                      });
                    }}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  >
                    <option value="Buyer">Buyer</option>
                    <option value="Seller">Seller</option>
                    <option value="Buyer & Seller">Buyer &amp; Seller</option>
                    <option value="Investor">Investor</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Estimated Value ($)
                  </label>
                  <input
                    type="number"
                    value={newLead.estimated_value}
                    onChange={(e) =>
                      setNewLead({
                        ...newLead,
                        estimated_value: e.target.value,
                      })
                    }
                    placeholder="550000"
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Pipeline Stage
                  </label>
                  <select
                    value={newLead.status}
                    onChange={(e) =>
                      setNewLead({ ...newLead, status: e.target.value })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  >
                    {PIPELINE_STAGES.map((stage) => (
                      <option key={stage} value={stage}>
                        {stage}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">Tag</label>
                  <input
                    type="text"
                    value={newLead.tag}
                    onChange={(e) =>
                      setNewLead({ ...newLead, tag: e.target.value })
                    }
                    placeholder="Hot, Pre-Approved, Cash"
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-sm text-gray-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors cursor-pointer"
                >
                  {isSaving ? "Saving..." : "Save Lead"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Workflow Modal */}
      {isWorkflowModalOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-[#24282B] border border-gray-700 rounded-xl w-full max-w-md p-6 shadow-2xl">
            <div className="flex justify-between items-center mb-5">
              <h3 className="text-lg font-semibold text-white">
                Create Automated Workflow
              </h3>
              <button
                onClick={() => setIsWorkflowModalOpen(false)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            {workflowError && (
              <div className="bg-red-500/10 border border-red-500/40 text-red-400 text-xs p-3 rounded-lg mb-4">
                {workflowError}
              </div>
            )}

            <form onSubmit={handleAddWorkflow} className="space-y-4">
              <div>
                <label className="block text-xs text-gray-400 mb-1">
                  Workflow Name *
                </label>
                <input
                  type="text"
                  required
                  value={newWorkflow.title}
                  onChange={(e) =>
                    setNewWorkflow({ ...newWorkflow, title: e.target.value })
                  }
                  placeholder="e.g. Open House Follow-up"
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Trigger Stage
                  </label>
                  <select
                    value={newWorkflow.trigger_stage}
                    onChange={(e) =>
                      setNewWorkflow({
                        ...newWorkflow,
                        trigger_stage: e.target.value,
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  >
                    {PIPELINE_STAGES.map((stage) => (
                      <option key={stage} value={stage}>
                        {stage}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Initial Status
                  </label>
                  <select
                    value={newWorkflow.status}
                    onChange={(e) =>
                      setNewWorkflow({ ...newWorkflow, status: e.target.value })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  >
                    <option value="Active">Active</option>
                    <option value="Paused">Paused</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Icon
                  </label>
                  <select
                    value={newWorkflow.icon_name}
                    onChange={(e) =>
                      setNewWorkflow({
                        ...newWorkflow,
                        icon_name: e.target.value,
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  >
                    <option value="mail">Email / SMS (Mail)</option>
                    <option value="home">Property (Home)</option>
                    <option value="users">Nurture (Users)</option>
                    <option value="star">Review (Star)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Trigger Subtext
                  </label>
                  <input
                    type="text"
                    value={newWorkflow.subtext}
                    onChange={(e) =>
                      setNewWorkflow({
                        ...newWorkflow,
                        subtext: e.target.value,
                      })
                    }
                    placeholder="triggered today"
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsWorkflowModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-sm text-gray-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingWorkflow}
                  className="bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors cursor-pointer"
                >
                  {isSavingWorkflow ? "Saving..." : "Create Workflow"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Listing Modal */}
      {isListingModalOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-[#24282B] border border-gray-700 rounded-xl w-full max-w-md p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-5">
              <h3 className="text-lg font-semibold text-white">
                Add Property Listing
              </h3>
              <button
                onClick={() => setIsListingModalOpen(false)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            {listingError && (
              <div className="bg-red-500/10 border border-red-500/40 text-red-400 text-xs p-3 rounded-lg mb-4">
                {listingError}
              </div>
            )}

            <form onSubmit={handleAddListing} className="space-y-4">
              <div>
                <label className="block text-xs text-gray-400 mb-1">
                  Property Address *
                </label>
                <input
                  type="text"
                  required
                  value={newListing.address}
                  onChange={(e) =>
                    setNewListing({ ...newListing, address: e.target.value })
                  }
                  placeholder="e.g. 500 Brickell Ave, Miami, FL 33131"
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Price ($) *
                  </label>
                  <input
                    type="number"
                    required
                    value={newListing.price}
                    onChange={(e) =>
                      setNewListing({ ...newListing, price: e.target.value })
                    }
                    placeholder="925000"
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Square Feet (SqFt)
                  </label>
                  <input
                    type="number"
                    value={newListing.sqft}
                    onChange={(e) =>
                      setNewListing({ ...newListing, sqft: e.target.value })
                    }
                    placeholder="2450"
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Beds / Units
                  </label>
                  <input
                    type="number"
                    value={newListing.beds}
                    onChange={(e) =>
                      setNewListing({ ...newListing, beds: e.target.value })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Baths
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    value={newListing.baths}
                    onChange={(e) =>
                      setNewListing({ ...newListing, baths: e.target.value })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-gray-400 mb-1">
                  Hero Photo URL (Optional)
                </label>
                <input
                  type="url"
                  value={newListing.image_url}
                  onChange={(e) =>
                    setNewListing({ ...newListing, image_url: e.target.value })
                  }
                  placeholder="https://images.unsplash.com/..."
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                />
              </div>

              <div className="bg-[#111315] border border-purple-500/30 rounded-lg p-3 space-y-2">
                <label className="flex items-center justify-between text-xs text-white font-medium cursor-pointer">
                  <span>Auto-Start Social Posts &amp; Buyer Match Texts</span>
                  <input
                    type="checkbox"
                    checked={newListing.autoLaunchMarketing}
                    onChange={(e) =>
                      setNewListing({
                        ...newListing,
                        autoLaunchMarketing: e.target.checked,
                      })
                    }
                    className="accent-purple-500 w-4 h-4"
                  />
                </label>
                {newListing.autoLaunchMarketing && (
                  <div className="flex items-center justify-between text-[11px] text-gray-400 pt-1">
                    <span>Social Repost Rotation Cycles:</span>
                    <select
                      value={newListing.repostCount}
                      onChange={(e) =>
                        setNewListing({
                          ...newListing,
                          repostCount: e.target.value,
                        })
                      }
                      className="bg-[#24282B] border border-gray-700 rounded px-2 py-0.5 text-white"
                    >
                      <option value="1">1x (Initial Post Only)</option>
                      <option value="3">3x Rotation</option>
                      <option value="5">5x Rotation</option>
                      <option value="7">7x Weekly Rotation</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsListingModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-sm text-gray-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingListing}
                  className="bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors cursor-pointer"
                >
                  {isSavingListing ? "Launching..." : "Save & Start Prospecting"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}

// Reusable Components
function Metric({
  label,
  value,
  trend,
}: {
  label: string;
  value: string;
  trend: string;
}) {
  return (
    <div className="flex flex-col">
      <span className="text-gray-400 text-sm mb-1">{label}</span>
      <span className="text-2xl font-semibold mb-1">{value}</span>
      <span className="text-green-400 text-xs font-medium">{trend}</span>
    </div>
  );
}

function LeadRoleBadge({ role }: { role: LeadRole }) {
  const styles =
    role === "Buyer & Seller"
      ? "bg-purple-500/15 text-purple-300 border-purple-500/30"
      : role === "Seller"
      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
      : role === "Investor"
      ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
      : "bg-sky-500/15 text-sky-300 border-sky-500/30";

  return (
    <span
      className={`text-[10px] px-2 py-0.5 rounded font-semibold border ${styles}`}
      title={`Lead Intent: ${role}`}
    >
      {role}
    </span>
  );
}

function KanbanColumn({
  title,
  leads,
  isDragOver = false,
  copiedLinkKey = null,
  onDragStartLead,
  onDragOverStage,
  onDragLeaveStage,
  onDropLead,
  onStageChange,
  onDeleteLead,
  onOpenConcierge,
  onOpenOperDealOffer,
  onCopyMlsDrip,
}: {
  title: string;
  leads: any[];
  isDragOver?: boolean;
  copiedLinkKey?: string | null;
  onDragStartLead: (leadId: string) => void;
  onDragOverStage: () => void;
  onDragLeaveStage: () => void;
  onDropLead: () => void;
  onStageChange: (leadId: string, newStatus: string) => void;
  onDeleteLead: (leadId: string) => void;
  onOpenConcierge: (lead: any) => void;
  onOpenOperDealOffer: (lead: any) => void;
  onCopyMlsDrip: (lead: any) => void;
}) {
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        onDragOverStage();
      }}
      onDragLeave={onDragLeaveStage}
      onDrop={(e) => {
        e.preventDefault();
        onDropLead();
      }}
      className={`flex-1 min-w-[235px] flex flex-col gap-3 rounded-lg p-2.5 transition-colors ${
        isDragOver
          ? "bg-green-500/10 border border-dashed border-green-500/60"
          : "border border-transparent"
      }`}
    >
      <div className="flex justify-between items-center text-sm mb-1">
        <span className="text-gray-300 font-medium">{title}</span>
        <span className="bg-[#111315] text-gray-200 text-[10px] px-2 py-0.5 rounded-full border border-gray-700">
          {leads.length}
        </span>
      </div>
      {leads.length === 0 ? (
        <div className="text-xs text-gray-600 italic border border-dashed border-gray-800 rounded p-3 text-center">
          Drop lead here
        </div>
      ) : (
        leads.map((lead) => {
          const score = Number(
            lead.qualification_score ?? lead.intent_score ?? 25
          );
          const isHot = score >= 75;
          const role = resolveLeadRole(lead);
          const msgCount = Array.isArray(lead.conversation_history)
            ? lead.conversation_history.length
            : 0;

          return (
            <div
              key={lead.id}
              draggable
              onDragStart={() => onDragStartLead(lead.id)}
              className="bg-[#2A2E32] p-3.5 rounded-lg border border-gray-700 hover:border-green-500/60 transition-colors flex flex-col gap-2.5 cursor-grab active:cursor-grabbing"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-gray-100 truncate mb-0.5">
                    {lead.full_name || lead.name}
                  </div>
                  <div className="text-[11px] text-gray-400">
                    ${Number(lead.estimated_value || 0).toLocaleString()}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <LeadRoleBadge role={role} />
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded font-semibold ${
                      isHot
                        ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                        : "bg-[#111315] text-gray-300 border border-gray-700"
                    }`}
                    title="AI Readiness Score"
                  >
                    {isHot ? `🔥 ${score}%` : `${score}%`}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteLead(lead.id);
                    }}
                    title={`Delete ${lead.full_name || lead.name}`}
                    className="text-gray-500 hover:text-red-400 p-0.5 rounded transition-colors cursor-pointer"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-1.5 pt-2 border-t border-gray-700/60">
                <button
                  type="button"
                  onClick={() => onOpenConcierge(lead)}
                  className="w-full bg-green-600/20 hover:bg-green-600/30 text-gray-100 border border-green-500/30 text-[11px] py-1 px-2.5 rounded transition-colors cursor-pointer font-medium text-center"
                >
                  {msgCount > 0
                    ? `Live SMS & AI Thread (${msgCount})`
                    : "Start AI SMS Concierge"}
                </button>
                <button
                  type="button"
                  onClick={() => onCopyMlsDrip(lead)}
                  className="w-full bg-[#1A1D1F] hover:bg-gray-800 text-gray-100 border border-gray-700 text-[11px] py-1 px-2.5 rounded transition-colors cursor-pointer font-medium text-center"
                >
                  {copiedLinkKey === `mls_${lead.id}`
                    ? "✓ MLS Drip Email Copied!"
                    : "Set MLS Drip (Copy CC Email)"}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenOperDealOffer(lead)}
                  className="w-full bg-[#111315] hover:bg-gray-800 text-gray-100 border border-gray-700 text-[11px] py-1 px-2.5 rounded transition-colors cursor-pointer font-medium text-center"
                >
                  Write Offer • OperDeal →
                </button>
                <select
                  value={lead.status}
                  onChange={(e) => onStageChange(lead.id, e.target.value)}
                  aria-label={`Move ${lead.full_name || lead.name} to stage`}
                  className="w-full bg-[#1A1D1F] text-gray-200 text-[11px] border border-gray-700 rounded px-2 py-1 outline-none focus:border-green-500 cursor-pointer"
                >
                  {PIPELINE_STAGES.map((stage) => (
                    <option key={stage} value={stage}>
                      {stage}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}

function MetricRing({
  value,
  label,
  title,
}: {
  value: number;
  label: string;
  title?: string;
}) {
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (value / 100) * circumference;

  return (
    <div className="flex flex-col items-center gap-1" title={title}>
      <div className="relative w-16 h-16 flex items-center justify-center">
        <svg className="w-16 h-16 -rotate-90" viewBox="0 0 64 64">
          <circle
            cx="32"
            cy="32"
            r={radius}
            stroke="#1A1D1F"
            strokeWidth="6"
            fill="transparent"
          />
          <circle
            cx="32"
            cy="32"
            r={radius}
            stroke="var(--brand-color)"
            strokeWidth="6"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            fill="transparent"
          />
        </svg>
        <span className="absolute text-xs font-semibold text-white">
          {value}%
        </span>
      </div>
      <span className="text-[10px] text-gray-400">{label}</span>
    </div>
  );
}

function WorkflowCard({
  title,
  icon,
  status,
  triggers,
  subtext,
  data,
  color = "green",
  isRunning = false,
  onToggle,
  onRun,
}: {
  title: string;
  icon: React.ReactNode;
  status: string;
  triggers: string;
  subtext: string;
  data: any[];
  color?: string;
  isRunning?: boolean;
  onToggle: () => void;
  onRun: () => void;
}) {
  const isPaused = status === "Paused";
  return (
    <div className="bg-[#1A1D1F] p-4 rounded-lg border border-gray-800 flex flex-col">
      <div className="flex items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2 text-sm font-medium text-gray-300 truncate">
          <span className="text-gray-500 shrink-0">{icon}</span>
          <span className="truncate">{title}</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onRun}
            disabled={isRunning}
            title="Run Step 1 now"
            className="text-[10px] px-2 py-0.5 rounded bg-[#111315] hover:bg-gray-800 border border-gray-700 text-green-400 font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <Play size={9} />
            <span>{isRunning ? "..." : "Run"}</span>
          </button>
          <button
            type="button"
            onClick={onToggle}
            title="Click to toggle Active / Paused"
            className={`text-[10px] px-2.5 py-0.5 rounded font-medium transition-colors cursor-pointer ${
              isPaused
                ? "bg-gray-800 hover:bg-gray-700 text-gray-400"
                : "bg-green-500/20 hover:bg-green-500/30 text-gray-100 border border-green-500/30"
            }`}
          >
            {status}
          </button>
        </div>
      </div>
      <div className="flex items-end justify-between">
        <div>
          <div className="text-2xl font-semibold">{triggers}</div>
          <div className="text-xs text-gray-500">{subtext}</div>
        </div>
        <div className="w-20">
          <AreaChart
            className="h-10 mt-2"
            data={data}
            index="month"
            categories={["Performance"]}
            colors={[color as any]}
            showYAxis={false}
            showXAxis={false}
            showLegend={false}
            showGridLines={false}
            customTooltip={() => null}
          />
        </div>
      </div>
    </div>
  );
}

function ListingItem({
  address,
  price,
  specs,
  status,
  tag,
  isSelected = false,
  isLinkCopied = false,
  onCopyLink,
  onAutopost,
  onAdKit,
  onSelect,
  onStatusChange,
  onDelete,
}: {
  address: string;
  price: string;
  specs: string;
  status: string;
  tag: string;
  isSelected?: boolean;
  isLinkCopied?: boolean;
  onCopyLink: () => void;
  onAutopost: () => void;
  onAdKit: () => void;
  onSelect: () => void;
  onStatusChange: (nextStatus: string) => void;
  onDelete: () => void;
}) {
  const badgeClasses =
    status === "Sold"
      ? "bg-red-500/20 text-red-400"
      : status === "Under Contract"
      ? "bg-yellow-500/20 text-yellow-400"
      : "bg-green-500/20 text-gray-100 border border-green-500/30";

  return (
    <div
      onClick={onSelect}
      className={`flex flex-col gap-1.5 text-sm p-2 rounded-lg transition-colors cursor-pointer ${
        isSelected
          ? "bg-[#1A1D1F] border border-gray-700"
          : "hover:bg-[#1A1D1F]/60"
      }`}
    >
      <div className="flex justify-between items-center gap-2 text-gray-200">
        <span className="font-medium truncate">{address}</span>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className={`${badgeClasses} text-[10px] px-1.5 py-0.5 rounded`}>
            {tag}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            title={`Delete ${address}`}
            className="text-gray-500 hover:text-red-400 p-0.5 rounded transition-colors cursor-pointer"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div>
          <span className="text-gray-300 font-medium">{price}</span>
          <span className="text-gray-500 ml-2">{specs}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAutopost();
            }}
            className="inline-flex items-center gap-1 text-[10px] bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/30 text-purple-300 px-2 py-0.5 rounded transition-colors cursor-pointer"
          >
            <Share2 size={10} />
            <span>Autopost</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAdKit();
            }}
            className="inline-flex items-center gap-1 text-[10px] bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-blue-300 px-2 py-0.5 rounded transition-colors cursor-pointer"
          >
            <Megaphone size={10} />
            <span>FB/IG Ad</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCopyLink();
            }}
            className="text-[10px] bg-[#111315] hover:bg-gray-800 border border-gray-700 text-gray-100 px-2 py-0.5 rounded transition-colors cursor-pointer"
          >
            {isLinkCopied ? "✓ Copied" : "Capture Link"}
          </button>
          <select
            value={status}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => onStatusChange(e.target.value)}
            aria-label={`Change status for ${address}`}
            className="bg-[#111315] text-gray-300 text-[10px] border border-gray-700 rounded px-1.5 py-0.5 outline-none focus:border-green-500 cursor-pointer"
          >
            {LISTING_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}
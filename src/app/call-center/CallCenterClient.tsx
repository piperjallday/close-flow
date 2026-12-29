"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import {
  PhoneCall,
  PhoneForwarded,
  PhoneIncoming,
  Voicemail,
  CheckCircle2,
  Sparkles,
  Settings,
  Play,
  FileText,
  Volume2,
  X,
  CheckSquare,
  Square,
  Upload,
  ChevronDown,
  ChevronUp,
  ShieldAlert,
  MessageSquare,
  Clock,
  Info,
} from "lucide-react";
import AppShell from "../../components/AppShell";
import ProvisionAiNumberCard from "../../components/ProvisionAiNumberCard";
import CsvImportModal from "@/components/CsvImportModal";
import MainlineTriageSettingsModal from "@/components/MainlineTriageSettingsModal";
import { createClient } from "../../lib/supabase/client";
import {
  canContactLeadNow,
  getNextAllowedOutreachIso,
} from "@/lib/complianceSchedule";

interface CallCenterClientProps {
  userEmail: string;
  tenantId: string;
  initialTenant: any;
  initialLeads: any[];
  initialSessions: any[];
  initialCallLogs: any[];
}

function formatCompliantNextStepTime(iso?: string | null): string {
  if (!iso) return "";
  const rawDate = new Date(iso);
  if (Number.isNaN(rawDate.getTime())) return "";
  const check = canContactLeadNow(rawDate);
  const safeDate = check.allowed
    ? rawDate
    : new Date(getNextAllowedOutreachIso(rawDate));
  return safeDate.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatExactLogTime(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function isLeadDncOrArchived(lead: any): boolean {
  if (!lead) return true;
  const st = String(lead.status || "").toLowerCase();
  return Boolean(
    lead.opted_out ||
      lead.sms_opted_out ||
      lead.qualification_data?.dnc ||
      st === "archived / dnc" ||
      st.includes("dnc") ||
      st.includes("do not call") ||
      st === "co-broke / agent" ||
      lead.qualification_data?.is_cobroke_agent
  );
}

export default function CallCenterClient({
  userEmail,
  tenantId,
  initialTenant,
  initialLeads,
  initialSessions,
  initialCallLogs,
}: CallCenterClientProps) {
  const supabase = useMemo(() => createClient(), []);
  const [tenantState, setTenantState] = useState<any>(initialTenant || {});
  const [themeMode, setThemeMode] = useState<"dark" | "light">(
    initialTenant?.theme_mode === "light" ? "light" : "dark"
  );
  const [brandColor, setBrandColor] = useState<string>(
    initialTenant?.brand_color || "#22c55e"
  );

  const [leads, setLeads] = useState<any[]>(
    (initialLeads || [])
      .map((l) =>
        l.status === "Fav Offers" ? { ...l, status: "Active Offers" } : l
      )
      .filter((l) => !isLeadDncOrArchived(l))
  );
  const [sessions, setSessions] = useState<any[]>(initialSessions || []);
  const [callLogs, setCallLogs] = useState<any[]>(initialCallLogs || []);
  // Start unchecked so nothing is highlighted on the left Lead Queue by default
  const [selectedLeadIds, setSelectedLeadIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [sessionName, setSessionName] = useState("AI ISA Outbound Blitz");
  const [isLaunching, setIsLaunching] = useState(false);
  const [errorBanner, setErrorBanner] = useState("");
  const [queuedNoticeBanner, setQueuedNoticeBanner] = useState("");
  const [sessionDoneBanner, setSessionDoneBanner] = useState<any | null>(null);
  const [activeTranscriptLog, setActiveTranscriptLog] = useState<any | null>(
    null
  );

  // Highlight state lives on the RIGHT side (2. Live Call Stream)
  const [highlightedLogId, setHighlightedLogId] = useState<string | null>(null);
  const [pinnedLogId, setPinnedLogId] = useState<string | null>(null);

  // Modals
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [isMainlineModalOpen, setIsMainlineModalOpen] = useState(false);
  const [isTeamLeadCc, setIsTeamLeadCc] = useState(true);
  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data?.user?.id) return;
      const { data: prof } = await supabase.from("users").select("role").eq("id", data.user.id).maybeSingle();
      if (prof?.role) {
        setIsTeamLeadCc(["admin", "owner", "team_lead"].includes(String(prof.role).toLowerCase()));
      }
    });
  }, [supabase]);
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [showAdvancedKeys, setShowAdvancedKeys] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);

  const [voiceConfig, setVoiceConfig] = useState({
    agent_name:
      initialTenant?.agent_name ||
      userEmail?.split("@")[0]?.replace(/[._]/g, " ") ||
      "",
    brokerage: initialTenant?.brokerage || initialTenant?.name || "",
    agent_transfer_phone: initialTenant?.agent_transfer_phone || "",
    retell_from_number:
      initialTenant?.mainline_phone_number ||
      initialTenant?.retell_from_number ||
      initialTenant?.twilio_phone_number ||
      "",
    retell_api_key: initialTenant?.retell_api_key || "",
    retell_agent_id: initialTenant?.retell_agent_id || "",
  });

  const initHrs = initialTenant?.mainline_config?.outreach_hours || {};
  const [outreachHoursConfig, setOutreachHoursConfig] = useState({
    timeZone: initHrs.timeZone || initialTenant?.timezone || "America/New_York",
    weekdayStartHour: typeof initHrs.weekdayStartHour === "number" ? initHrs.weekdayStartHour : 9,
    weekdayEndHour: typeof initHrs.weekdayEndHour === "number" ? initHrs.weekdayEndHour : 19,
    allowSunday: initHrs.allowSunday !== undefined ? Boolean(initHrs.allowSunday) : true,
    sundayStartHour: typeof initHrs.sundayStartHour === "number" ? initHrs.sundayStartHour : 11,
    sundayEndHour: typeof initHrs.sundayEndHour === "number" ? initHrs.sundayEndHour : 18,
  });
  const fmtHr = (h: number) => {
    const s = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:00 ${s}`;
  };

  const isLight = themeMode === "light";

  const activeVoiceLine =
    tenantState?.mainline_phone_number ||
    voiceConfig.retell_from_number ||
    tenantState?.retell_from_number ||
    "";

  const hasCustomKey = Boolean(
    voiceConfig.retell_api_key &&
      voiceConfig.retell_agent_id &&
      activeVoiceLine
  );
  const hasMasterVoiceLine = Boolean(
    tenantState?.mainline_phone_number || tenantState?.retell_from_number
  );
  const isVoiceConnected = hasCustomKey || hasMasterVoiceLine;

  const liveWindowStatus = useMemo(() => {
    const now = new Date();
    const check = canContactLeadNow(now, tenantState?.mainline_config?.outreach_hours?.timeZone || tenantState?.timezone || "America/New_York", tenantState?.mainline_config?.outreach_hours);
    const nextIso = getNextAllowedOutreachIso(now, tenantState?.mainline_config?.outreach_hours?.timeZone || tenantState?.timezone || "America/New_York", tenantState?.mainline_config?.outreach_hours);
    return {
      allowed: check.allowed,
      reason: check.reason || "",
      nextIso,
    };
  }, [tenantState]);

  const priorCallsByLead = useMemo(() => {
    const byLeadId = new Map<string, any[]>();
    const byPhone10 = new Map<string, any[]>();

    for (const log of callLogs) {
      if (log.lead_id) {
        const arr = byLeadId.get(log.lead_id) || [];
        arr.push(log);
        byLeadId.set(log.lead_id, arr);
      }
      const p10 = String(log.phone_dialed || "")
        .replace(/\D/g, "")
        .slice(-10);
      if (p10.length === 10) {
        const arr = byPhone10.get(p10) || [];
        arr.push(log);
        byPhone10.set(p10, arr);
      }
    }
    return { byLeadId, byPhone10 };
  }, [callLogs]);

  const getPriorCallsForLead = useCallback(
    (lead: any): any[] => {
      const direct = priorCallsByLead.byLeadId.get(lead.id) || [];
      if (direct.length > 0) return direct;
      const p10 = String(lead.phone || "")
        .replace(/\D/g, "")
        .slice(-10);
      if (p10.length === 10) {
        return priorCallsByLead.byPhone10.get(p10) || [];
      }
      return [];
    },
    [priorCallsByLead]
  );

  useEffect(() => {
    const handleThemeEvent = (e: Event) => {
      const custom = e as CustomEvent;
      if (custom.detail?.themeMode) {
        setThemeMode(custom.detail.themeMode === "light" ? "light" : "dark");
      }
      if (custom.detail?.brandColor) {
        setBrandColor(custom.detail.brandColor);
      }
    };
    window.addEventListener("operreach:theme-updated", handleThemeEvent);
    window.addEventListener("closeflow:theme-updated", handleThemeEvent);
    return () => {
      window.removeEventListener("operreach:theme-updated", handleThemeEvent);
      window.removeEventListener("closeflow:theme-updated", handleThemeEvent);
    };
  }, []);

  const [todayOutreachTotals, setTodayOutreachTotals] = useState({
    calls: 0,
    sms: 0,
    emails: 0,
  });

  const refreshCallCenterData = useCallback(async () => {
    if (!tenantId) return;
    const [
      { data: latestSessions },
      { data: latestLogs },
      { data: latestLeads },
      { data: latestTenant },
    ] = await Promise.all([
      supabase
        .from("call_sessions")
        .select("*")
        .eq("tenant_id", tenantId)
        .order("created_at", { ascending: false })
        .limit(10),
      supabase
        .from("call_logs")
        .select("*, leads(id, full_name, phone, email, status, qualification_score)")
        .eq("tenant_id", tenantId)
        .order("created_at", { ascending: false })
        .limit(120),
      supabase
        .from("leads")
        .select("*")
        .eq("tenant_id", tenantId)
        .neq("status", "Closed Deals")
        .neq("status", "Archived / DNC")
        .order("created_at", { ascending: false })
        .limit(300),
      supabase.from("tenants").select("*").eq("id", tenantId).maybeSingle(),
    ]);

    const leadById = new Map((latestLeads || []).map((l: any) => [l.id, l]));
    const leadIds = Array.from(leadById.keys());

    let syntheticMsgLogs: any[] = [];
    let smsTodayCount = 0;
    let emailTodayCount = 0;
    const startOfTodayMs = new Date().setHours(0, 0, 0, 0);

    if (leadIds.length > 0) {
      const { data: recentMsgs } = await supabase
        .from("lead_messages")
        .select("id, lead_id, direction, body, created_at")
        .in("lead_id", leadIds.slice(0, 250))
        .eq("direction", "OUTBOUND")
        .order("created_at", { ascending: false })
        .limit(80);

      for (const m of recentMsgs || []) {
        const matchedLead: any = leadById.get(m.lead_id);
        if (!matchedLead) continue;
        const bodyStr = String(m.body || "");
        const isEmail = /\[Connected Gmail Sent/i.test(bodyStr);
        const createdMs = new Date(m.created_at).getTime();
        if (!Number.isNaN(createdMs) && createdMs >= startOfTodayMs) {
          if (isEmail) emailTodayCount++;
          else smsTodayCount++;
        }
        syntheticMsgLogs.push({
          id: `${isEmail ? "email" : "sms"}-${m.id}`,
          tenant_id: tenantId,
          lead_id: m.lead_id,
          phone_dialed: isEmail ? matchedLead.email || matchedLead.phone : matchedLead.phone,
          status: isEmail ? "email_sent" : "sms_sent",
          outcome: isEmail ? "✉️ Gmail Sent" : "💬 Auto SMS Sent",
          duration_seconds: 0,
          summary: bodyStr,
          transcript: bodyStr,
          created_at: m.created_at,
          is_message_activity: true,
          leads: {
            id: matchedLead.id,
            full_name: matchedLead.full_name || matchedLead.name,
            phone: matchedLead.phone,
            status: matchedLead.status,
          },
        });
      }
    }

    const callsTodayCount = (latestLogs || []).filter((c: any) => {
      const ms = new Date(c.created_at).getTime();
      return !Number.isNaN(ms) && ms >= startOfTodayMs;
    }).length;

    setTodayOutreachTotals({
      calls: callsTodayCount,
      sms: smsTodayCount,
      emails: emailTodayCount,
    });

    if (latestSessions) setSessions(latestSessions);
    const mergedStream = [...(latestLogs || []), ...syntheticMsgLogs].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    setCallLogs(mergedStream.slice(0, 160));
    if (latestLeads) {
      const activeOnly = latestLeads
        .map((l: any) =>
          l.status === "Fav Offers" ? { ...l, status: "Active Offers" } : l
        )
        .filter((l: any) => !isLeadDncOrArchived(l));
      setLeads(activeOnly);
    }
    if (latestTenant) setTenantState(latestTenant);
  }, [tenantId, supabase]);

  useEffect(() => {
    if (!tenantId) return;

    const channel = supabase
      .channel(`call-center-${tenantId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "call_logs",
          filter: `tenant_id=eq.${tenantId}`,
        },
        async (payload) => {
          if (payload.eventType === "INSERT" || payload.eventType === "UPDATE") {
            const { data } = await supabase
              .from("call_logs")
              .select(
                "*, leads(id, full_name, phone, status, qualification_score)"
              )
              .eq("id", payload.new.id)
              .single();
            if (data) {
              setCallLogs((prev) =>
                prev.some((c) => c.id === data.id)
                  ? prev.map((c) => (c.id === data.id ? data : c))
                  : [data, ...prev]
              );
            }
          } else if (payload.eventType === "DELETE") {
            setCallLogs((prev) =>
              prev.filter((c) => c.id !== payload.old?.id)
            );
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "call_sessions",
          filter: `tenant_id=eq.${tenantId}`,
        },
        (payload) => {
          if (payload.eventType === "INSERT") {
            setSessions((prev) =>
              prev.some((s) => s.id === payload.new.id)
                ? prev
                : [payload.new, ...prev]
            );
          } else if (payload.eventType === "UPDATE") {
            setSessions((prev) =>
              prev.map((s) =>
                s.id === payload.new.id ? { ...s, ...payload.new } : s
              )
            );
            if (payload.new.status === "completed") {
              setSessionDoneBanner(payload.new);
              refreshCallCenterData();
            }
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
            const normalized =
              payload.new.status === "Fav Offers"
                ? { ...payload.new, status: "Active Offers" }
                : payload.new;
            if (
              normalized.status !== "Closed Deals" &&
              !isLeadDncOrArchived(normalized)
            ) {
              setLeads((prev) =>
                prev.some((l) => l.id === normalized.id)
                  ? prev
                  : [normalized, ...prev]
              );
            }
          } else if (payload.eventType === "UPDATE") {
            const normalized =
              payload.new.status === "Fav Offers"
                ? { ...payload.new, status: "Active Offers" }
                : payload.new;
            const removeFromActiveQueue =
              normalized.status === "Closed Deals" ||
              isLeadDncOrArchived(normalized);
            setLeads((prev) =>
              removeFromActiveQueue
                ? prev.filter((l) => l.id !== normalized.id)
                : prev.map((l) =>
                    l.id === normalized.id ? { ...l, ...normalized } : l
                  )
            );
            if (removeFromActiveQueue) {
              setSelectedLeadIds((prev) =>
                prev.filter((id) => id !== normalized.id)
              );
            }
          } else if (payload.eventType === "DELETE") {
            setLeads((prev) => prev.filter((l) => l.id !== payload.old?.id));
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "tenants",
          filter: `id=eq.${tenantId}`,
        },
        (payload) => {
          setTenantState((prev: any) => ({ ...prev, ...payload.new }));
        }
      )
      .subscribe();

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        refreshCallCenterData();
      }
    }, 15000);

    const onFocus = () => refreshCallCenterData();
    window.addEventListener("focus", onFocus);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [tenantId, supabase, refreshCallCenterData]);

  const toggleLead = (id: string) => {
    setSelectedLeadIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const focusCallInStream = (logId: string, pin = false) => {
    setHighlightedLogId(logId);
    if (pin) {
      setPinnedLogId(logId);
      document
        .getElementById(`call-log-${logId}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  const handleLaunchDialer = async (simulateOverride = false) => {
    if (!isTeamLeadCc) return;
    if (selectedLeadIds.length === 0 || isLaunching) return;
    setIsLaunching(true);
    setErrorBanner("");
    setQueuedNoticeBanner("");
    setSessionDoneBanner(null);

    const now = new Date();
    const nowCheck = canContactLeadNow(now, tenantState?.mainline_config?.outreach_hours?.timeZone || tenantState?.timezone || "America/New_York", tenantState?.mainline_config?.outreach_hours);
    const effectiveScheduledIso = nowCheck.allowed
      ? null
      : getNextAllowedOutreachIso(now, tenantState?.mainline_config?.outreach_hours?.timeZone || tenantState?.timezone || "America/New_York", tenantState?.mainline_config?.outreach_hours);

    const displayWindowText = formatExactLogTime(
      effectiveScheduledIso || now.toISOString()
    );
    const formattedBlitzLabel = `${
      sessionName.trim() || "AI ISA Outbound Blitz"
    } (${displayWindowText})`;

    try {
      const res = await fetch("/api/call-center/dial", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
          leadIds: selectedLeadIds,
          sessionName: formattedBlitzLabel,
          scheduledFor: effectiveScheduledIso,
          userEmail,
          simulate: simulateOverride || !isVoiceConnected,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorBanner(data.error || "Could not start AI Call Center session.");
      } else {
        if (effectiveScheduledIso) {
          setQueuedNoticeBanner(
            `Queued ${selectedLeadIds.length} lead(s) for ${formatExactLogTime(
              effectiveScheduledIso
            )} (${
              nowCheck.reason || "9:00 AM – 7:00 PM non-holiday window"
            }).`
          );
        }
        await refreshCallCenterData();
      }
    } catch (err: unknown) {
      setErrorBanner(
        err instanceof Error ? err.message : "Failed to contact dialer API."
      );
    } finally {
      setIsLaunching(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    const updates = {
      agent_name: voiceConfig.agent_name.trim() || null,
      brokerage: voiceConfig.brokerage.trim() || null,
      agent_transfer_phone: voiceConfig.agent_transfer_phone.trim() || null,
      retell_from_number: voiceConfig.retell_from_number.trim() || null,
      retell_api_key: voiceConfig.retell_api_key.trim() || null,
      retell_agent_id: voiceConfig.retell_agent_id.trim() || null,
    };

    const safeWeekEnd = Math.max(outreachHoursConfig.weekdayStartHour + 1, outreachHoursConfig.weekdayEndHour);
    const safeSunEnd = Math.max(outreachHoursConfig.sundayStartHour + 1, outreachHoursConfig.sundayEndHour);
    const mergedMainline = {
      ...(tenantState?.mainline_config || {}),
      outreach_hours: {
        ...outreachHoursConfig,
        weekdayEndHour: safeWeekEnd,
        sundayEndHour: safeSunEnd,
      },
    };
    const fullUpdates: Record<string, any> = {
      ...updates,
      timezone: outreachHoursConfig.timeZone,
      mainline_config: mergedMainline,
    };

    await supabase.from("tenants").update(fullUpdates).eq("id", tenantId);
    setTenantState((prev: any) => ({ ...prev, ...fullUpdates }));
    setSavingConfig(false);
    setIsConfigOpen(false);

    // Immediately trigger due SMS drips & scheduled calls in case new hours opened the window
    Promise.all([
      fetch("/api/cron/run-scheduled-blitz", { cache: "no-store" }).catch(() => null),
      fetch("/api/cron/drip", { cache: "no-store" }).catch(() => null),
    ]).then(() => refreshCallCenterData());
  };

  // Initial hydrate with SMS + Gmail stream
  useEffect(() => { refreshCallCenterData(); }, [refreshCallCenterData]);

  // Live 60-second heartbeat so due Voice Retries AND overdue SMS Drips fire & advance automatically
  useEffect(() => {
    if (!tenantId) return;
    const tick = async () => {
      try {
        const [blitzRes, dripRes] = await Promise.all([
          fetch("/api/cron/run-scheduled-blitz", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
          fetch("/api/cron/drip", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        ]);
        if (
          (blitzRes?.processedCount || 0) > 0 ||
          (dripRes?.scheduledNextStepSmsSent || 0) > 0 ||
          (dripRes?.queuedRevivalSmsSent || 0) > 0
        ) {
          refreshCallCenterData();
        }
      } catch {}
    };
    tick();
    const timer = setInterval(tick, 60 * 1000);
    return () => clearInterval(timer);
  }, [tenantId, refreshCallCenterData]);

  const filteredLeads = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const base = !q
      ? leads
      : leads.filter((l) => {
          const prior = getPriorCallsForLead(l);
          const latestLog = prior[0];
          return (
            (l.full_name || l.name || "").toLowerCase().includes(q) ||
            (l.phone || "").toLowerCase().includes(q) ||
            (l.last_call_status || "").toLowerCase().includes(q) ||
            (l.last_call_summary || "").toLowerCase().includes(q) ||
            (latestLog?.outcome || "").toLowerCase().includes(q) ||
            (latestLog?.summary || "").toLowerCase().includes(q)
          );
        });

    const getQueueSortRank = (lead: any): number => {
      const ns = lead?.qualification_data?.next_step;
      const st = String(ns?.status || "").toLowerCase();
      if (
        !ns?.scheduled_at ||
        st === "completed" ||
        st === "stopped" ||
        st === "cancelled" ||
        st === "failed"
      ) {
        return Number.MAX_SAFE_INTEGER;
      }
      const ms = new Date(ns.scheduled_at).getTime();
      if (Number.isNaN(ms)) return Number.MAX_SAFE_INTEGER;
      const ch = String(ns.channel || "").toLowerCase();
      const lbl = String(ns.label || "").toLowerCase();
      const isCallStep =
        ch.includes("call") ||
        ch.includes("voice") ||
        (/(call|dial|blitz|retry|callback|voice)/i.test(lbl) && !/(sms|text)/i.test(lbl));
      // Tier 1: All scheduled Voice/Call retries float to top chronologically.
      // Tier 2 (+100 years offset): Automated SMS drips sit cleanly below active voice calls so SMS queues don't bury due phone calls.
      const TIER2_SMS_OFFSET = 100 * 365 * 24 * 60 * 60 * 1000;
      return isCallStep ? ms : ms + TIER2_SMS_OFFSET;
    };

    return [...base].sort((a, b) => {
      const rankA = getQueueSortRank(a);
      const rankB = getQueueSortRank(b);
      if (rankA !== rankB) return rankA - rankB;
      const createdA = new Date(a.created_at || 0).getTime();
      const createdB = new Date(b.created_at || 0).getTime();
      return createdB - createdA;
    });
  }, [leads, searchQuery, getPriorCallsForLead]);

  const filteredCallLogs = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return callLogs;
    return callLogs.filter(
      (log) =>
        (log.leads?.full_name || "").toLowerCase().includes(q) ||
        (log.phone_dialed || "").toLowerCase().includes(q) ||
        (log.outcome || "").toLowerCase().includes(q) ||
        (log.summary || "").toLowerCase().includes(q)
    );
  }, [callLogs, searchQuery]);

  const activeSession = sessions[0] || null;

  const activeSessionMetrics = useMemo(() => {
    if (!activeSession) {
      return { voicemailsLeft: 0, smsSent: 0 };
    }
    const sessionLogs = callLogs.filter(
      (c) => c.session_id === activeSession.id
    );
    const voicemailsLeft =
      sessionLogs.length > 0
        ? sessionLogs.filter((c) => c.status === "voicemail").length
        : Number(activeSession.voicemail_count || 0);
    const smsSent =
      typeof activeSession.sms_sent_count === "number"
        ? activeSession.sms_sent_count
        : sessionLogs.length > 0
        ? sessionLogs.filter(
            (c) =>
              c.status === "voicemail" ||
              c.outcome === "Voicemail + SMS" ||
              c.outcome === "Missed / Silent Call"
          ).length
        : Number(activeSession.voicemail_count || 0);

    return { voicemailsLeft, smsSent };
  }, [activeSession, callLogs]);

  const cardSurface = isLight
    ? "bg-white border-slate-200 text-slate-900 shadow-xs"
    : "bg-[#1A1D21] border-gray-800 text-white";

  const subSurface = isLight
    ? "bg-slate-50 border-slate-200 text-slate-900"
    : "bg-[#111315] border-gray-800 text-white";

  const mutedText = isLight ? "text-slate-500" : "text-gray-400";

  const statusBadge = (status: string, outcome?: string) => {
    if (status === "spam" || outcome === "Spam / Robocall") {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-red-500/15 text-red-400 border border-red-500/30">
          <ShieldAlert size={11} />
          Spam / Robocall
        </span>
      );
    }
    if (status === "in_progress" || status === "ringing") {
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30 animate-pulse">
          <PhoneCall size={11} />
          {status === "ringing" ? "Ringing..." : "Live on Call"}
        </span>
      );
    }
    if (
      outcome === "Hot Appointment" ||
      outcome === "Tour Requested" ||
      outcome === "Offer Ready"
    ) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30">
          <Sparkles size={11} />
          {outcome}
        </span>
      );
    }
    if (status === "transferred" || outcome === "Lender Transfer") {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/30">
          <PhoneForwarded size={11} />
          {outcome || "Transferred"}
        </span>
      );
    }
    if (status === "voicemail" || outcome === "Voicemail + SMS") {
      return (
        <span
          className={`inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${
            isLight
              ? "bg-slate-100 text-slate-600 border-slate-200"
              : "bg-gray-800 text-gray-300 border-gray-700"
          }`}
        >
          <Voicemail size={11} />
          {outcome || "Voicemail Left"}
        </span>
      );
    }
    return (
      <span
        className={`inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${
          isLight
            ? "bg-slate-100 text-slate-600 border-slate-200"
            : "bg-gray-800 text-gray-300 border-gray-700"
        }`}
      >
        {outcome || status}
      </span>
    );
  };

  return (
    <AppShell
      userEmail={userEmail}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search lead name, phone, or prior call outcome..."
    >
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-4 mb-6">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold">AI Call Center Floor</h1>
            <span
              className={`text-[11px] px-2.5 py-0.5 rounded-full font-semibold border ${
                isVoiceConnected
                  ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-500"
                  : "bg-amber-500/15 border-amber-500/30 text-amber-500"
              }`}
            >
              {isVoiceConnected ? "Voice Connected" : "Simulator Mode"}
            </span>
            {activeVoiceLine && (
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 rounded-full font-semibold border ${
                  isLight
                    ? "bg-slate-100 border-slate-300 text-slate-700"
                    : "bg-[#1A1D21] border-gray-700 text-gray-200"
                }`}
              >
                <PhoneCall size={11} style={{ color: brandColor }} />
                <span>Voice Line: {activeVoiceLine}</span>
              </span>
            )}
            {!liveWindowStatus.allowed && (
              <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full font-semibold bg-amber-500/15 border border-amber-500/30 text-amber-400">
                <Clock size={11} />
                <span>
                  {liveWindowStatus.reason} — Auto-Queues for{" "}
                  {formatExactLogTime(liveWindowStatus.nextIso)}
                </span>
              </span>
            )}
          </div>
          <p className={`text-sm mt-0.5 ${mutedText}`}>
            Autonomous outbound voice ISA (9:00 AM – 7:00 PM • Major US Holidays
            auto-paused) — hover or click any call badge to highlight it in the
            Live Call Stream.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setShowCsvModal(true)}
            className={`flex items-center gap-1.5 border text-xs font-medium px-3.5 py-2 rounded-lg cursor-pointer transition-colors ${
              isLight
                ? "bg-white hover:bg-slate-50 border-slate-300 text-slate-700"
                : "bg-[#1A1D21] hover:bg-gray-800 border-gray-700 text-gray-200"
            }`}
          >
            <Upload size={14} />
            <span>Import CSV Leads</span>
          </button>

          <button
            type="button"
            onClick={() => setIsMainlineModalOpen(true)}
            className={`flex items-center gap-2 border text-xs font-semibold px-3.5 py-2 rounded-lg cursor-pointer transition-colors ${
              isLight
                ? "bg-emerald-50 hover:bg-emerald-100 border-emerald-300 text-emerald-700"
                : "bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/40 text-emerald-300"
            }`}
          >
            <PhoneForwarded size={15} />
            <span>Mainline Receptionist</span>
          </button>

          <button
            type="button"
            onClick={() => setIsConfigOpen(true)}
            className={`flex items-center gap-2 border text-xs font-medium px-3.5 py-2 rounded-lg cursor-pointer transition-colors ${
              isLight
                ? "bg-white hover:bg-slate-50 border-slate-300 text-slate-700"
                : "bg-[#1A1D21] hover:bg-gray-800 border-gray-700 text-gray-200"
            }`}
          >
            <Settings size={15} />
            <span>Voice Settings</span>
          </button>

          <button
            type="button"
            disabled={isLaunching || selectedLeadIds.length === 0}
            onClick={() => handleLaunchDialer(false)}
            style={{ backgroundColor: brandColor }}
            className="flex items-center gap-2 hover:opacity-90 disabled:opacity-50 text-white text-sm font-semibold px-4 py-2 rounded-lg cursor-pointer transition"
          >
            <Play size={15} />
            <span>
              {isLaunching
                ? "Queueing..."
                : !liveWindowStatus.allowed
                ? `Queue for Business Hours (${selectedLeadIds.length})`
                : `${isVoiceConnected ? "Dial" : "Simulate Dial"} (${
                    selectedLeadIds.length
                  } Leads)`}
            </span>
          </button>
        </div>
      </div>

      {/* 1-Click AI Number Provisioning & Minutes/Wallet Card */}
      {tenantId && (
        <div className="mb-6">
          {isTeamLeadCc && <ProvisionAiNumberCard
            tenantId={tenantId}
            currentNumber={activeVoiceLine}
            includedMinutes={tenantState?.included_voice_minutes ?? 150}
            usedMinutes={tenantState?.used_voice_minutes ?? 0}
            creditsCents={tenantState?.voice_credits_cents ?? 0}
            themeMode={themeMode}
            brandColor={brandColor}
            onProvisioned={(newNumber) => {
              setTenantState((prev: any) => ({
                ...prev,
                retell_from_number: newNumber,
                mainline_phone_number: prev?.mainline_phone_number || newNumber,
              }));
              setVoiceConfig((prev) => ({
                ...prev,
                retell_from_number: newNumber,
              }));
            }}
          />}
        </div>
      )}

      {errorBanner && (
        <div className="mb-6 bg-red-500/15 border border-red-500/40 text-red-500 text-xs px-4 py-3 rounded-xl flex items-center justify-between">
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner("")}
            className="hover:opacity-80 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {queuedNoticeBanner && (
        <div className="mb-6 bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 text-xs font-semibold px-4 py-3 rounded-xl flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} className="shrink-0" />
            <span>{queuedNoticeBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setQueuedNoticeBanner("")}
            className="hover:opacity-80 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {sessionDoneBanner && (
        <div className="mb-6 bg-emerald-500/15 border border-emerald-500/40 rounded-xl p-4 flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2
              className="text-emerald-500 shrink-0 mt-0.5"
              size={20}
            />
            <div>
              <div className="text-sm font-semibold">
                Session Complete: {sessionDoneBanner.name}
              </div>
              <p className={`text-xs mt-0.5 ${mutedText}`}>
                Dialed <strong>{sessionDoneBanner.total_leads}</strong> leads •{" "}
                <strong>{sessionDoneBanner.connected_count}</strong> live
                conversations •{" "}
                <strong>{sessionDoneBanner.voicemail_count}</strong> voicemails
                left •{" "}
                <strong>
                  {sessionDoneBanner.sms_sent_count ??
                    sessionDoneBanner.voicemail_count ??
                    0}
                </strong>{" "}
                SMS sent •{" "}
                <strong>{sessionDoneBanner.hot_handoffs_count}</strong> hot
                handoffs routed to Tasks / Lender.
              </p>
            </div>
          </div>
          <button
            onClick={() => setSessionDoneBanner(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>
      )}

      {/* Active Session Live Progress Bar */}
      {activeSession && (
        <div className={`border rounded-xl p-4 mb-6 ${cardSurface}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">
                Latest Session: {activeSession.name}
              </span>
              <span
                className={`text-[10px] uppercase px-2 py-0.5 rounded border ${subSurface}`}
              >
                {activeSession.status} ({activeSession.mode})
              </span>
              {activeSession.created_at && (
                <span className={`text-[11px] ${mutedText}`}>
                  • {formatExactLogTime(activeSession.created_at)}
                </span>
              )}
            </div>
            <div
              className={`flex flex-wrap items-center gap-4 text-xs ${mutedText}`}
            >
              <span>
                Progress:{" "}
                <strong className={isLight ? "text-slate-900" : "text-white"}>
                  {activeSession.completed_calls}/{activeSession.total_leads}
                </strong>
              </span>
              <span className="text-emerald-500 font-medium">
                Connected: <strong>{activeSession.connected_count}</strong>
              </span>
              <span className="inline-flex items-center gap-1">
                <Voicemail size={12} />
                Voicemails Left:{" "}
                <strong className={isLight ? "text-slate-900" : "text-white"}>
                  {activeSessionMetrics.voicemailsLeft}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1 text-sky-400 font-medium">
                <MessageSquare size={12} />
                Today SMS Sent: <strong>{Math.max(activeSessionMetrics.smsSent, todayOutreachTotals.sms)}</strong> • <span className="text-purple-400">Gmail Sent: <strong>{todayOutreachTotals.emails}</strong></span>
              </span>
              <span className="text-amber-500 font-medium">
                Hot Handoffs:{" "}
                <strong>{activeSession.hot_handoffs_count}</strong>
              </span>
            </div>
          </div>
          <div
            className={`w-full h-2 rounded-full overflow-hidden ${
              isLight ? "bg-slate-100" : "bg-[#111315]"
            }`}
          >
            <div
              style={{
                backgroundColor: brandColor,
                width: `${
                  activeSession.total_leads > 0
                    ? Math.min(
                        100,
                        Math.round(
                          (activeSession.completed_calls /
                            activeSession.total_leads) *
                            100
                        )
                      )
                    : 0
                }%`,
              }}
              className="h-full transition-all duration-500"
            />
          </div>
        </div>
      )}

      {/* 2-Column Floor */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Left: Clean Lead Queue (No loud left-side highlight or useless calendar) */}
        <div className={`border rounded-xl p-5 flex flex-col ${cardSurface}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold">
                1. Lead Queue ({selectedLeadIds.length} Selected)
              </h2>
              <p className={`text-xs ${mutedText}`}>
                Check leads to dial — hover or click any call outcome pill to
                highlight it on the right
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={sessionName}
                onChange={(e) => setSessionName(e.target.value)}
                placeholder="Session name..."
                className={`border rounded-lg px-2.5 py-1 text-xs outline-none w-44 ${subSurface}`}
              />
              {filteredLeads.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setSelectedLeadIds(
                      selectedLeadIds.length === filteredLeads.length
                        ? []
                        : filteredLeads.map((l) => l.id)
                    )
                  }
                  style={{ color: brandColor }}
                  className="text-xs font-medium hover:underline cursor-pointer"
                >
                  {selectedLeadIds.length === filteredLeads.length
                    ? "Clear All"
                    : "Select All"}
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
            {filteredLeads.length === 0 ? (
              <div
                className={`text-center text-xs py-14 border border-dashed rounded-xl space-y-2.5 ${
                  isLight
                    ? "border-slate-300 text-slate-500"
                    : "border-gray-800 text-gray-400"
                }`}
              >
                <p>No active leads match your current search.</p>
                <button
                  type="button"
                  onClick={() => setShowCsvModal(true)}
                  style={{ backgroundColor: brandColor }}
                  className="inline-block text-white font-semibold px-3.5 py-1.5 rounded-lg cursor-pointer"
                >
                  Import CSV Leads Here →
                </button>
              </div>
            ) : (
              filteredLeads.map((lead) => {
                const checked = selectedLeadIds.includes(lead.id);
                const priorLogs = getPriorCallsForLead(lead);
                const latestCallLog = priorLogs[0] || null;
                const isInboundOnly =
                  priorLogs.length > 0 &&
                  priorLogs.every(
                    (c) =>
                      String(c.direction || "").toLowerCase() === "inbound" ||
                      /^inbound/i.test(String(lead.full_name || ""))
                  );
                const wasAlreadyCalled = Boolean(
                  latestCallLog ||
                    lead.last_called_at ||
                    (lead.last_call_status && lead.last_call_status !== "Idle")
                );

                const outcomeLabel =
                  latestCallLog?.outcome ||
                  lead.last_call_status ||
                  latestCallLog?.status ||
                  "Idle";

                return (
                  <div
                    key={lead.id}
                    onClick={() => toggleLead(lead.id)}
                    className={`p-3 rounded-lg border flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                      checked
                        ? isLight
                          ? "bg-slate-100 border-slate-400"
                          : "bg-white/[0.04] border-gray-600"
                        : isLight
                        ? "bg-slate-50 border-slate-200 hover:border-slate-300"
                        : "bg-[#14171A] border-gray-800 hover:border-gray-700"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {checked ? (
                        <CheckSquare
                          size={17}
                          style={{ color: brandColor }}
                          className="shrink-0"
                        />
                      ) : (
                        <Square size={17} className="text-gray-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-medium truncate">
                            {lead.full_name || lead.name || "Unnamed Lead"}
                          </span>
                          {priorLogs.length > 0 && (
                            <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 font-semibold">
                              {isInboundOnly ? (
                                <>
                                  <PhoneIncoming size={9} />
                                  <span>
                                    Inbound ({priorLogs.length})
                                  </span>
                                </>
                              ) : (
                                <span>Called {priorLogs.length}×</span>
                              )}
                            </span>
                          )}
                        </div>
                        <div className={`text-xs truncate ${mutedText}`}>
                          {lead.phone || "No phone"} • {lead.status}
                          {lead.last_call_summary
                            ? ` • ${lead.last_call_summary}`
                            : ""}
                        </div>
                        {lead.qualification_data?.next_step?.label && (() => {
                          const ns = lead.qualification_data?.next_step || {};
                          const schedIso = ns.scheduled_at;
                          const schedMs = schedIso ? new Date(schedIso).getTime() : NaN;
                          const ch = String(ns.channel || "").toLowerCase();
                          const lbl = String(ns.label || "");
                          const isVoiceStep =
                            ch.includes("call") ||
                            ch.includes("voice") ||
                            (/(call|dial|blitz|retry|callback|voice)/i.test(lbl) && !/(sms|text)/i.test(lbl));
                          const isImminentOrDue = !Number.isNaN(schedMs) && schedMs <= Date.now() + 60 * 60 * 1000;
                          return (
                          <div className={`mt-1 inline-flex items-center gap-1.5 text-[10px] font-semibold px-2 py-0.5 rounded border ${
                            isVoiceStep && isImminentOrDue
                              ? "bg-amber-500/15 text-amber-300 border-amber-500/40"
                              : !isVoiceStep
                              ? "bg-purple-500/15 text-purple-300 border-purple-500/30"
                              : "bg-sky-500/15 text-sky-400 border-sky-500/30"
                          }`}>
                            <span>
                              {isVoiceStep
                                ? isImminentOrDue
                                  ? "⚡ UP NEXT CALL: "
                                  : "📞 Next Call: "
                                : "💬 SMS Drip: "}
                              {lbl}
                            </span>
                            {lead.qualification_data.next_step.scheduled_at && (
                              <span className="opacity-85">
                                •{" "}
                                {formatCompliantNextStepTime(
                                  lead.qualification_data.next_step.scheduled_at
                                )}
                              </span>
                            )}
                          </div>
                          );
                        })()}
                      </div>
                    </div>

                    {/* Clicking or hovering this pill highlights the matching card in Section 2 on the RIGHT */}
                    <div
                      className="shrink-0"
                      onMouseEnter={() => {
                        if (latestCallLog) {
                          focusCallInStream(latestCallLog.id, false);
                        }
                      }}
                      onMouseLeave={() => {
                        if (latestCallLog && pinnedLogId !== latestCallLog.id) {
                          setHighlightedLogId(null);
                        }
                      }}
                      onClick={(e) => {
                        if (!latestCallLog) return;
                        e.stopPropagation();
                        focusCallInStream(latestCallLog.id, true);
                      }}
                    >
                      {wasAlreadyCalled ? (
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/30 cursor-pointer transition"
                          title="Click or hover to highlight this call in the Live Call Stream"
                        >
                          <Info size={11} />
                          <span>{outcomeLabel}</span>
                        </button>
                      ) : (
                        statusBadge("idle", "In Queue / Not Called")
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Live Call Activity (Active highlight lives HERE) */}
        <div className={`border rounded-xl p-5 flex flex-col ${cardSurface}`}>
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold">
                2. Live Call, SMS &amp; Gmail Stream (
                {filteredCallLogs.length})
              </h2>
              <p className={`text-xs ${mutedText}`}>
                Live feed of AI voice calls (with audio & transcripts), automated SMS drips, and Connected Gmail follow-ups
              </p>
            </div>
            {pinnedLogId && (
              <button
                type="button"
                onClick={() => {
                  setPinnedLogId(null);
                  setHighlightedLogId(null);
                }}
                className="text-[11px] text-gray-400 hover:text-white underline cursor-pointer"
              >
                Clear highlight
              </button>
            )}
          </div>

          <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
            {filteredCallLogs.length === 0 ? (
              <div
                className={`text-center text-xs py-14 border border-dashed rounded-xl px-4 ${
                  isLight
                    ? "border-slate-300 text-slate-500"
                    : "border-gray-800 text-gray-400"
                }`}
              >
                No matching call logs found. Select leads on the left and click{" "}
                <strong>{isVoiceConnected ? "Dial" : "Simulate Dial"}</strong>{" "}
                to watch your AI ISA work live.
              </div>
            ) : (
              filteredCallLogs.map((log) => {
                const isHighlighted =
                  highlightedLogId === log.id || pinnedLogId === log.id;
                return (
                  <div
                    id={`call-log-${log.id}`}
                    key={log.id}
                    onClick={() =>
                      setPinnedLogId((curr) =>
                        curr === log.id ? null : log.id
                      )
                    }
                    style={
                      isHighlighted
                        ? {
                            borderColor: brandColor,
                            boxShadow: `0 0 0 1px ${brandColor}`,
                          }
                        : undefined
                    }
                    className={`border rounded-xl p-3.5 space-y-2 transition-all cursor-pointer ${subSurface} ${
                      isHighlighted
                        ? isLight
                          ? "bg-emerald-50/40"
                          : "bg-white/[0.04]"
                        : "hover:border-gray-600"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-medium text-sm truncate">
                        {log.leads?.full_name || "Prospect"}{" "}
                        <span className={`text-xs font-normal ${mutedText}`}>
                          ({log.phone_dialed})
                        </span>
                      </div>
                      {statusBadge(log.status, log.outcome)}
                    </div>

                    <p
                      className={`text-xs leading-relaxed ${
                        isLight ? "text-slate-600" : "text-gray-300"
                      }`}
                    >
                      {log.summary || "Waiting for call update..."}
                    </p>

                    {log.extracted_data?.next_step?.label && (
                      <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-sky-500/15 text-sky-400 border border-sky-500/30">
                        <span>
                          Next Step: {log.extracted_data.next_step.label}
                        </span>
                        {log.extracted_data.next_step.scheduled_at && (
                          <span className="opacity-85 font-normal">
                            •{" "}
                            {formatCompliantNextStepTime(
                              log.extracted_data.next_step.scheduled_at
                            )}
                          </span>
                        )}
                      </div>
                    )}

                    <div
                      className={`flex items-center justify-between text-[11px] pt-1 ${mutedText}`}
                    >
                      <span>
                        Duration: {log.duration_seconds || 0}s •{" "}
                        {formatExactLogTime(log.created_at)}
                      </span>
                      <div
                        className="flex items-center gap-3"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {log.recording_url && (
                          <a
                            href={log.recording_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-indigo-500 hover:underline font-medium"
                          >
                            <Volume2 size={12} />
                            <span>Audio</span>
                          </a>
                        )}
                        {log.transcript && (
                          <button
                            type="button"
                            onClick={() => setActiveTranscriptLog(log)}
                            style={{ color: brandColor }}
                            className="inline-flex items-center gap-1 hover:underline font-medium cursor-pointer"
                          >
                            <FileText size={12} />
                            <span>Transcript</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* In-Page CSV Upload Modal */}
      {showCsvModal && (
        <CsvImportModal
          onClose={() => setShowCsvModal(false)}
          onImported={(newRows) => {
            const activeNew = (newRows || []).filter(
              (r: any) => !isLeadDncOrArchived(r)
            );
            setLeads((prev) => [...activeNew, ...prev]);
            setSelectedLeadIds(activeNew.map((r: any) => r.id).filter(Boolean));
            setShowCsvModal(false);
          }}
        />
      )}

      {/* AI Mainline Receptionist & Team Routing Modal */}
      <MainlineTriageSettingsModal
        isOpen={isMainlineModalOpen}
        onClose={() => setIsMainlineModalOpen(false)}
      />

      {/* Transcript Modal */}
      {activeTranscriptLog && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div
            className={`border rounded-xl w-full max-w-lg p-6 space-y-4 ${cardSurface}`}
          >
            <div className="flex justify-between items-center">
              <h3 className="text-base font-semibold">
                Call Transcript —{" "}
                {activeTranscriptLog.leads?.full_name || "Lead"}
              </h3>
              <button
                onClick={() => setActiveTranscriptLog(null)}
                className="opacity-60 hover:opacity-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <div
              className={`border rounded-lg p-4 text-xs whitespace-pre-wrap max-h-80 overflow-y-auto leading-relaxed ${subSurface}`}
            >
              {activeTranscriptLog.transcript}
            </div>
          </div>
        </div>
      )}

      {/* White-Labeled Voice Settings Modal */}
      {isConfigOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div
            className={`border rounded-xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6 ${cardSurface}`}
          >
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-semibold">AI Voice ISA Settings</h3>
              <button
                onClick={() => setIsConfigOpen(false)}
                className="opacity-60 hover:opacity-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveConfig} className="space-y-3.5 text-xs">
              <div>
                <label className={`block mb-1 font-medium ${mutedText}`}>
                  Your Full Name (AI calls on your behalf)
                </label>
                <input
                  type="text"
                  value={voiceConfig.agent_name}
                  onChange={(e) =>
                    setVoiceConfig({
                      ...voiceConfig,
                      agent_name: e.target.value,
                    })
                  }
                  placeholder="e.g. Frankie Guerrido"
                  className={`w-full border rounded-lg px-3 py-2 outline-none ${subSurface}`}
                />
              </div>

              <div>
                <label className={`block mb-1 font-medium ${mutedText}`}>
                  Brokerage Name Spoken on Calls
                </label>
                <input
                  type="text"
                  value={voiceConfig.brokerage}
                  onChange={(e) =>
                    setVoiceConfig({
                      ...voiceConfig,
                      brokerage: e.target.value,
                    })
                  }
                  placeholder="e.g. RE/MAX Specialists"
                  className={`w-full border rounded-lg px-3 py-2 outline-none ${subSurface}`}
                />
                <p className={`text-[11px] mt-1 ${mutedText}`}>
                  AI says: &ldquo;Calling on behalf of{" "}
                  <strong>{voiceConfig.agent_name || "Your Name"}</strong> with{" "}
                  <strong>{voiceConfig.brokerage || "Your Brokerage"}</strong>
                  &rdquo;
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={`block mb-1 font-medium ${mutedText}`}>
                    Your Live-Transfer Cell
                  </label>
                  <input
                    type="text"
                    value={voiceConfig.agent_transfer_phone}
                    onChange={(e) =>
                      setVoiceConfig({
                        ...voiceConfig,
                        agent_transfer_phone: e.target.value,
                      })
                    }
                    placeholder="(904) 555-0100"
                    className={`w-full border rounded-lg px-3 py-2 outline-none ${subSurface}`}
                  />
                </div>
                <div>
                  <label className={`block mb-1 font-medium ${mutedText}`}>
                    AI Caller ID Number
                  </label>
                  <input
                    type="text"
                    value={voiceConfig.retell_from_number}
                    onChange={(e) =>
                      setVoiceConfig({
                        ...voiceConfig,
                        retell_from_number: e.target.value,
                      })
                    }
                    placeholder="+19045591723"
                    className={`w-full border rounded-lg px-3 py-2 outline-none ${subSurface}`}
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-gray-500/20">
                <button
                  type="button"
                  onClick={() => setShowAdvancedKeys((prev) => !prev)}
                  className={`flex items-center justify-between w-full text-[11px] font-medium py-1 cursor-pointer ${mutedText}`}
                >
                  <span>Advanced: Custom Voice API Override (Optional)</span>
                  {showAdvancedKeys ? (
                    <ChevronUp size={14} />
                  ) : (
                    <ChevronDown size={14} />
                  )}
                </button>

                {showAdvancedKeys && (
                  <div className="space-y-3 pt-2">
                    <p className={`text-[11px] ${mutedText}`}>
                      Leave these blank to use your included OperReach plan
                      minutes and wallet.
                    </p>
                    <div>
                      <label className={`block mb-1 ${mutedText}`}>
                        Custom Voice API Key
                      </label>
                      <input
                        type="password"
                        value={voiceConfig.retell_api_key}
                        onChange={(e) =>
                          setVoiceConfig({
                            ...voiceConfig,
                            retell_api_key: e.target.value,
                          })
                        }
                        placeholder="Leave blank for OperReach Managed Voice"
                        className={`w-full border rounded-lg px-3 py-2 outline-none ${subSurface}`}
                      />
                    </div>
                    <div>
                      <label className={`block mb-1 ${mutedText}`}>
                        Custom Voice Agent ID
                      </label>
                      <input
                        type="text"
                        value={voiceConfig.retell_agent_id}
                        onChange={(e) =>
                          setVoiceConfig({
                            ...voiceConfig,
                            retell_agent_id: e.target.value,
                          })
                        }
                        placeholder="Leave blank for OperReach Master Agent"
                        className={`w-full border rounded-lg px-3 py-2 outline-none ${subSurface}`}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-gray-700/50 space-y-2.5">
                <div className="font-semibold text-xs flex items-center justify-between">
                  <span>Calling &amp; Automated SMS Working Hours</span>
                  <span className={`text-[10px] font-normal ${mutedText}`}>8 AM – 8 PM TCPA safe range</span>
                </div>

                <div>
                  <label className={`block mb-1 font-medium ${mutedText}`}>Timezone</label>
                  <select
                    value={outreachHoursConfig.timeZone}
                    onChange={(e) =>
                      setOutreachHoursConfig({ ...outreachHoursConfig, timeZone: e.target.value })
                    }
                    className={`w-full border rounded-lg px-2.5 py-1.5 outline-none ${subSurface}`}
                  >
                    <option value="America/New_York">Eastern Time (ET)</option>
                    <option value="America/Chicago">Central Time (CT)</option>
                    <option value="America/Denver">Mountain Time (MT)</option>
                    <option value="America/Phoenix">Arizona Time (MST)</option>
                    <option value="America/Los_Angeles">Pacific Time (PT)</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className={`block mb-1 font-medium ${mutedText}`}>Mon–Sat Start</label>
                    <select
                      value={outreachHoursConfig.weekdayStartHour}
                      onChange={(e) =>
                        setOutreachHoursConfig({
                          ...outreachHoursConfig,
                          weekdayStartHour: Number(e.target.value),
                        })
                      }
                      className={`w-full border rounded-lg px-2.5 py-1.5 outline-none ${subSurface}`}
                    >
                      {Array.from({ length: 12 }, (_, i) => i + 7).map((h) => (
                        <option key={h} value={h}>{fmtHr(h)}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={`block mb-1 font-medium ${mutedText}`}>Mon–Sat End</label>
                    <select
                      value={outreachHoursConfig.weekdayEndHour}
                      onChange={(e) =>
                        setOutreachHoursConfig({
                          ...outreachHoursConfig,
                          weekdayEndHour: Number(e.target.value),
                        })
                      }
                      className={`w-full border rounded-lg px-2.5 py-1.5 outline-none ${subSurface}`}
                    >
                      {Array.from({ length: 13 }, (_, i) => i + 8)
                        .filter((h) => h > outreachHoursConfig.weekdayStartHour)
                        .map((h) => (
                          <option key={h} value={h}>{fmtHr(h)}</option>
                        ))}
                    </select>
                  </div>
                </div>

                <label className="flex items-center gap-2 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={outreachHoursConfig.allowSunday}
                    onChange={(e) =>
                      setOutreachHoursConfig({
                        ...outreachHoursConfig,
                        allowSunday: e.target.checked,
                      })
                    }
                  />
                  <span className="font-semibold">Allow Sunday AI Calls &amp; Texts</span>
                </label>

                {outreachHoursConfig.allowSunday && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className={`block mb-1 font-medium ${mutedText}`}>Sunday Start</label>
                      <select
                        value={outreachHoursConfig.sundayStartHour}
                        onChange={(e) =>
                          setOutreachHoursConfig({
                            ...outreachHoursConfig,
                            sundayStartHour: Number(e.target.value),
                          })
                        }
                        className={`w-full border rounded-lg px-2.5 py-1.5 outline-none ${subSurface}`}
                      >
                        {Array.from({ length: 12 }, (_, i) => i + 7).map((h) => (
                          <option key={h} value={h}>{fmtHr(h)}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={`block mb-1 font-medium ${mutedText}`}>Sunday End</label>
                      <select
                        value={outreachHoursConfig.sundayEndHour}
                        onChange={(e) =>
                          setOutreachHoursConfig({
                            ...outreachHoursConfig,
                            sundayEndHour: Number(e.target.value),
                          })
                        }
                        className={`w-full border rounded-lg px-2.5 py-1.5 outline-none ${subSurface}`}
                      >
                        {Array.from({ length: 13 }, (_, i) => i + 8)
                          .filter((h) => h > outreachHoursConfig.sundayStartHour)
                          .map((h) => (
                            <option key={h} value={h}>{fmtHr(h)}</option>
                          ))}
                      </select>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setIsConfigOpen(false)}
                  className={`px-3 py-2 cursor-pointer ${mutedText}`}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingConfig}
                  style={{ backgroundColor: brandColor }}
                  className="text-white font-semibold px-4 py-2 rounded-lg cursor-pointer hover:opacity-90"
                >
                  {savingConfig ? "Saving..." : "Save Voice Settings"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  PhoneCall,
  PhoneForwarded,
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
} from "lucide-react";
import AppShell from "../../components/AppShell";
import ProvisionAiNumberCard from "../../components/ProvisionAiNumberCard";
import { createClient } from "../../lib/supabase/client";

interface CallCenterClientProps {
  userEmail: string;
  tenantId: string;
  initialTenant: any;
  initialLeads: any[];
  initialSessions: any[];
  initialCallLogs: any[];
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
  const [leads, setLeads] = useState<any[]>(initialLeads || []);
  const [sessions, setSessions] = useState<any[]>(initialSessions || []);
  const [callLogs, setCallLogs] = useState<any[]>(initialCallLogs || []);
  const [selectedLeadIds, setSelectedLeadIds] = useState<string[]>(
    (initialLeads || []).slice(0, 5).map((l) => l.id)
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [sessionName, setSessionName] = useState("Morning AI ISA Blitz");
  const [isLaunching, setIsLaunching] = useState(false);
  const [errorBanner, setErrorBanner] = useState("");
  const [sessionDoneBanner, setSessionDoneBanner] = useState<any | null>(null);
  const [activeTranscriptLog, setActiveTranscriptLog] = useState<any | null>(
    null
  );

  // BYOK Retell Config Modal
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [retellConfig, setRetellConfig] = useState({
    brokerage: initialTenant?.brokerage || initialTenant?.name || "",
    retell_api_key: initialTenant?.retell_api_key || "",
    retell_agent_id: initialTenant?.retell_agent_id || "",
    retell_from_number:
      initialTenant?.retell_from_number ||
      initialTenant?.twilio_phone_number ||
      "",
    agent_transfer_phone: initialTenant?.agent_transfer_phone || "",
  });

  const activeFromNumber =
    retellConfig.retell_from_number || tenantState?.retell_from_number || "";

  const hasByokRetell = Boolean(
    retellConfig.retell_api_key &&
      retellConfig.retell_agent_id &&
      activeFromNumber
  );

  const hasMasterRetellLine = Boolean(tenantState?.retell_from_number);
  const hasLiveRetell = hasByokRetell || hasMasterRetellLine;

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
          if (payload.eventType === "INSERT") {
            const { data } = await supabase
              .from("call_logs")
              .select(
                "*, leads(id, full_name, phone, status, qualification_score)"
              )
              .eq("id", payload.new.id)
              .single();
            if (data) {
              setCallLogs((prev) =>
                prev.some((c) => c.id === data.id) ? prev : [data, ...prev]
              );
            }
          } else if (payload.eventType === "UPDATE") {
            setCallLogs((prev) =>
              prev.map((c) =>
                c.id === payload.new.id ? { ...c, ...payload.new } : c
              )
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
            }
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "leads",
          filter: `tenant_id=eq.${tenantId}`,
        },
        (payload) => {
          setLeads((prev) =>
            prev.map((l) =>
              l.id === payload.new.id ? { ...l, ...payload.new } : l
            )
          );
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [tenantId, supabase]);

  const toggleLead = (id: string) => {
    setSelectedLeadIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const refreshCallCenterData = async () => {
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
        .select("*, leads(id, full_name, phone, status, qualification_score)")
        .eq("tenant_id", tenantId)
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("leads")
        .select("*")
        .eq("tenant_id", tenantId)
        .neq("status", "Closed Deals")
        .order("created_at", { ascending: false })
        .limit(200),
      supabase.from("tenants").select("*").eq("id", tenantId).maybeSingle(),
    ]);

    if (latestSessions) {
      setSessions(latestSessions);
      if (latestSessions[0]?.status === "completed") {
        setSessionDoneBanner(latestSessions[0]);
      }
    }
    if (latestLogs) setCallLogs(latestLogs);
    if (latestLeads) setLeads(latestLeads);
    if (latestTenant) setTenantState(latestTenant);
  };

  const handleLaunchDialer = async (simulateOverride = false) => {
    if (selectedLeadIds.length === 0 || isLaunching) return;
    setIsLaunching(true);
    setErrorBanner("");
    setSessionDoneBanner(null);

    try {
      const res = await fetch("/api/call-center/dial", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
          leadIds: selectedLeadIds,
          sessionName,
          userEmail,
          simulate: simulateOverride || !hasLiveRetell,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorBanner(data.error || "Could not start AI Call Center session.");
      } else {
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
      brokerage: retellConfig.brokerage.trim() || null,
      retell_api_key: retellConfig.retell_api_key.trim() || null,
      retell_agent_id: retellConfig.retell_agent_id.trim() || null,
      retell_from_number: retellConfig.retell_from_number.trim() || null,
      agent_transfer_phone: retellConfig.agent_transfer_phone.trim() || null,
    };

    await supabase.from("tenants").update(updates).eq("id", tenantId);
    setTenantState((prev: any) => ({ ...prev, ...updates }));
    setSavingConfig(false);
    setIsConfigOpen(false);
  };

  const filteredLeads = leads.filter((l) => {
    const q = searchQuery.toLowerCase();
    return (
      (l.full_name || l.name || "").toLowerCase().includes(q) ||
      (l.phone || "").toLowerCase().includes(q) ||
      (l.last_call_status || "").toLowerCase().includes(q)
    );
  });

  const activeSession = sessions[0] || null;

  const statusBadge = (status: string, outcome?: string) => {
    if (status === "in_progress" || status === "ringing") {
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 animate-pulse">
          <PhoneCall size={11} />
          {status === "ringing" ? "Ringing..." : "Live on Call"}
        </span>
      );
    }
    if (outcome === "Hot Appointment" || outcome === "Offer Ready") {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
          <Sparkles size={11} />
          {outcome}
        </span>
      );
    }
    if (status === "transferred" || outcome === "Lender Transfer") {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/40">
          <PhoneForwarded size={11} />
          Lender Transfer
        </span>
      );
    }
    if (status === "voicemail") {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-gray-800 text-gray-300 border border-gray-700">
          <Voicemail size={11} />
          Voicemail + Auto-SMS
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-gray-800 text-gray-300 border border-gray-700">
        {outcome || status}
      </span>
    );
  };

  return (
    <AppShell
      userEmail={userEmail}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search call queue, phone numbers, or outcomes..."
    >
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-4 mb-6">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold">AI Call Center Floor</h1>
            <span
              className={`text-[11px] px-2.5 py-0.5 rounded-full font-medium border ${
                hasLiveRetell
                  ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-400"
                  : "bg-amber-500/15 border-amber-500/30 text-amber-400"
              }`}
            >
              {hasByokRetell
                ? "Live Retell Voice Connected (BYOK)"
                : hasMasterRetellLine
                ? "Live Retell Voice Ready (Included & Wallet Minutes)"
                : "Simulator Mode Ready (Get AI Number or Connect Key)"}
            </span>
          </div>
          <p className="text-sm text-gray-400 mt-0.5">
            Autonomous outbound voice ISA — dials lists, drops voicemails + SMS, warm-transfers lenders, and alerts you when complete.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/leads"
            className="flex items-center gap-1.5 bg-[#24282B] hover:bg-gray-800 border border-gray-700 text-gray-200 text-xs font-medium px-3.5 py-2 rounded-lg"
          >
            <Upload size={14} />
            <span>Upload CSV / Add Leads</span>
          </Link>

          <button
            type="button"
            onClick={() => setIsConfigOpen(true)}
            className="flex items-center gap-2 bg-[#24282B] hover:bg-gray-800 border border-gray-700 text-gray-200 text-xs font-medium px-3.5 py-2 rounded-lg cursor-pointer"
          >
            <Settings size={15} />
            <span>Voice &amp; BYOK Settings</span>
          </button>

          <button
            type="button"
            disabled={isLaunching || selectedLeadIds.length === 0}
            onClick={() => handleLaunchDialer(false)}
            className="flex items-center gap-2 bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white text-sm font-semibold px-4 py-2 rounded-lg cursor-pointer"
          >
            <Play size={15} />
            <span>
              {isLaunching
                ? "Dialing Queue..."
                : `${hasLiveRetell ? "Dial" : "Simulate Dial"} (${
                    selectedLeadIds.length
                  } Leads)`}
            </span>
          </button>
        </div>
      </div>

      {/* 1-Click AI Number Provisioning & Minutes/Wallet Card */}
      {tenantId && (
        <div className="mb-6">
          <ProvisionAiNumberCard
            tenantId={tenantId}
            currentNumber={tenantState?.retell_from_number}
            includedMinutes={tenantState?.included_voice_minutes ?? 150}
            usedMinutes={tenantState?.used_voice_minutes ?? 0}
            creditsCents={tenantState?.voice_credits_cents ?? 0}
            onProvisioned={(newNumber) => {
              setTenantState((prev: any) => ({
                ...prev,
                retell_from_number: newNumber,
              }));
              setRetellConfig((prev) => ({
                ...prev,
                retell_from_number: newNumber,
              }));
            }}
          />
        </div>
      )}

      {errorBanner && (
        <div className="mb-6 bg-red-500/15 border border-red-500/40 text-red-300 text-xs px-4 py-3 rounded-xl flex items-center justify-between">
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner("")}
            className="text-red-200 hover:text-white cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Session Complete Real-Time Notification Banner */}
      {sessionDoneBanner && (
        <div className="mb-6 bg-emerald-600/20 border border-emerald-500/50 rounded-xl p-4 flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="text-emerald-400 shrink-0 mt-0.5" size={20} />
            <div>
              <div className="text-sm font-semibold">
                Session Complete: {sessionDoneBanner.name}
              </div>
              <p className="text-xs text-gray-300 mt-0.5">
                Dialed <strong>{sessionDoneBanner.total_leads}</strong> leads •{" "}
                <strong>{sessionDoneBanner.connected_count}</strong> live conversations •{" "}
                <strong>{sessionDoneBanner.voicemail_count}</strong> voicemails + auto-SMS •{" "}
                <strong>{sessionDoneBanner.hot_handoffs_count}</strong> hot handoffs routed to Tasks / Lender.
              </p>
            </div>
          </div>
          <button
            onClick={() => setSessionDoneBanner(null)}
            className="text-gray-300 hover:text-white cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>
      )}

      {/* Active Session Live Progress Bar */}
      {activeSession && (
        <div className="bg-[#24282B] border border-gray-800 rounded-xl p-4 mb-6 text-white">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold">
                Latest Session: {activeSession.name}
              </span>
              <span className="text-[10px] uppercase px-2 py-0.5 rounded bg-[#111315] border border-gray-700 text-gray-300">
                {activeSession.status} ({activeSession.mode})
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-gray-300">
              <span>
                Progress:{" "}
                <strong>
                  {activeSession.completed_calls}/{activeSession.total_leads}
                </strong>
              </span>
              <span className="text-emerald-400">
                Connected: <strong>{activeSession.connected_count}</strong>
              </span>
              <span className="text-gray-400">
                Voicemail + SMS: <strong>{activeSession.voicemail_count}</strong>
              </span>
              <span className="text-amber-300">
                Hot Handoffs: <strong>{activeSession.hot_handoffs_count}</strong>
              </span>
            </div>
          </div>
          <div className="w-full h-2 bg-[#111315] rounded-full overflow-hidden">
            <div
              className="h-full bg-green-500 transition-all duration-500"
              style={{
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
            />
          </div>
        </div>
      )}

      {/* 2-Column Floor: Left = Lead Dial Queue, Right = Live Call Feed & Transcripts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Left: Select Leads to Dial */}
        <div className="bg-[#24282B] border border-gray-800 rounded-xl p-5 flex flex-col text-white">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold">
                1. Lead Queue ({selectedLeadIds.length} Selected)
              </h2>
              <p className="text-xs text-gray-400">
                Check leads from CSV uploads, ads, or manual entry to dial
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={sessionName}
                onChange={(e) => setSessionName(e.target.value)}
                placeholder="Session name..."
                className="bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-1 text-xs text-white outline-none focus:border-green-500"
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
                  className="text-xs text-green-400 hover:underline cursor-pointer"
                >
                  {selectedLeadIds.length === filteredLeads.length
                    ? "Clear All"
                    : "Select All"}
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
            {filteredLeads.length === 0 ? (
              <div className="text-center text-xs text-gray-400 py-14 border border-dashed border-gray-800 rounded-xl space-y-2">
                <p>No active leads in your dial queue yet.</p>
                <Link
                  href="/leads"
                  className="inline-block bg-green-600 text-white font-semibold px-3.5 py-1.5 rounded-lg"
                >
                  Upload CSV or Add Leads →
                </Link>
              </div>
            ) : (
              filteredLeads.map((lead) => {
                const checked = selectedLeadIds.includes(lead.id);
                return (
                  <div
                    key={lead.id}
                    onClick={() => toggleLead(lead.id)}
                    className={`p-3 rounded-lg border flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                      checked
                        ? "bg-green-600/10 border-green-500/40"
                        : "bg-[#1A1D1F] border-gray-800 hover:border-gray-700"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {checked ? (
                        <CheckSquare
                          size={17}
                          className="text-green-400 shrink-0"
                        />
                      ) : (
                        <Square size={17} className="text-gray-500 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-white truncate">
                          {lead.full_name || lead.name || "Unnamed Lead"}
                        </div>
                        <div className="text-xs text-gray-400 truncate">
                          {lead.phone || "No phone"} • {lead.status}
                          {lead.last_call_summary
                            ? ` • ${lead.last_call_summary}`
                            : ""}
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0">
                      {statusBadge(
                        lead.last_call_status === "Live on Call"
                          ? "in_progress"
                          : lead.last_call_status === "Ringing..."
                          ? "ringing"
                          : "idle",
                        lead.last_call_status || "Idle"
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Live Per-Lead Call Activity & Outcomes */}
        <div className="bg-[#24282B] border border-gray-800 rounded-xl p-5 flex flex-col text-white">
          <div className="mb-4">
            <h2 className="text-base font-semibold">
              2. Live Call Stream &amp; Post-Call Summaries
            </h2>
            <p className="text-xs text-gray-400">
              Updates automatically as each call connects, transfers, or finishes
            </p>
          </div>

          <div className="space-y-3 max-h-[520px] overflow-y-auto pr-1">
            {callLogs.length === 0 ? (
              <div className="text-center text-xs text-gray-400 py-14 border border-dashed border-gray-800 rounded-xl px-4">
                No calls placed yet. Select leads on the left and click{" "}
                <strong className="text-white">Simulate Dial</strong> (or get an AI number / connect your Retell key) to watch the AI Call Center work live.
              </div>
            ) : (
              callLogs.map((log) => (
                <div
                  key={log.id}
                  className="bg-[#1A1D1F] border border-gray-800 rounded-xl p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-medium text-sm text-white truncate">
                      {log.leads?.full_name || "Prospect"}{" "}
                      <span className="text-xs text-gray-400 font-normal">
                        ({log.phone_dialed})
                      </span>
                    </div>
                    {statusBadge(log.status, log.outcome)}
                  </div>

                  <p className="text-xs text-gray-300 leading-relaxed">
                    {log.summary || "Waiting for call update..."}
                  </p>

                  <div className="flex items-center justify-between text-[11px] text-gray-400 pt-1">
                    <span>
                      Duration: {log.duration_seconds || 0}s •{" "}
                      {new Date(log.created_at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    <div className="flex items-center gap-3">
                      {log.recording_url && (
                        <a
                          href={log.recording_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-indigo-300 hover:text-indigo-200"
                        >
                          <Volume2 size={12} />
                          <span>Audio</span>
                        </a>
                      )}
                      {log.transcript && (
                        <button
                          type="button"
                          onClick={() => setActiveTranscriptLog(log)}
                          className="inline-flex items-center gap-1 text-green-400 hover:text-green-300 cursor-pointer"
                        >
                          <FileText size={12} />
                          <span>Transcript</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Transcript Modal */}
      {activeTranscriptLog && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-[#24282B] border border-gray-700 rounded-xl w-full max-w-lg p-6 space-y-4 text-white">
            <div className="flex justify-between items-center">
              <h3 className="text-base font-semibold">
                Call Transcript — {activeTranscriptLog.leads?.full_name || "Lead"}
              </h3>
              <button
                onClick={() => setActiveTranscriptLog(null)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="bg-[#111315] border border-gray-800 rounded-lg p-4 text-xs text-gray-200 whitespace-pre-wrap max-h-80 overflow-y-auto leading-relaxed">
              {activeTranscriptLog.transcript}
            </div>
          </div>
        </div>
      )}

      {/* Agent-Funded Retell BYOK Settings Modal */}
      {isConfigOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-[#24282B] border border-gray-700 rounded-xl w-full max-w-md p-6 text-white">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-semibold">
                Voice ISA &amp; Agent-Funded Retell Keys
              </h3>
              <button
                onClick={() => setIsConfigOpen(false)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveConfig} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-gray-400 mb-1">
                  Brokerage Name Spoken on Calls
                </label>
                <input
                  type="text"
                  value={retellConfig.brokerage}
                  onChange={(e) =>
                    setRetellConfig({
                      ...retellConfig,
                      brokerage: e.target.value,
                    })
                  }
                  placeholder="e.g. RE/MAX Specialists"
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-green-500"
                />
              </div>
              <div>
                <label className="block text-gray-400 mb-1">
                  Agent&apos;s Retell API Key (Optional — leave blank to use included plan minutes)
                </label>
                <input
                  type="password"
                  value={retellConfig.retell_api_key}
                  onChange={(e) =>
                    setRetellConfig({
                      ...retellConfig,
                      retell_api_key: e.target.value,
                    })
                  }
                  placeholder="key_..."
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-green-500"
                />
              </div>
              <div>
                <label className="block text-gray-400 mb-1">
                  Retell Agent ID (Optional — defaults to Master ISA Agent)
                </label>
                <input
                  type="text"
                  value={retellConfig.retell_agent_id}
                  onChange={(e) =>
                    setRetellConfig({
                      ...retellConfig,
                      retell_agent_id: e.target.value,
                    })
                  }
                  placeholder="agent_..."
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-green-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-400 mb-1">
                    Outbound Caller ID (+1...)
                  </label>
                  <input
                    type="text"
                    value={retellConfig.retell_from_number}
                    onChange={(e) =>
                      setRetellConfig({
                        ...retellConfig,
                        retell_from_number: e.target.value,
                      })
                    }
                    placeholder="+19045550199"
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-green-500"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 mb-1">
                    Agent Live-Transfer Cell
                  </label>
                  <input
                    type="text"
                    value={retellConfig.agent_transfer_phone}
                    onChange={(e) =>
                      setRetellConfig({
                        ...retellConfig,
                        agent_transfer_phone: e.target.value,
                      })
                    }
                    placeholder="+19045550100"
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-white outline-none focus:border-green-500"
                  />
                </div>
              </div>

              <p className="text-[11px] text-gray-400 pt-1">
                In Retell, set your Agent Webhook URL to:{" "}
                <code className="text-green-400">
                  {typeof window !== "undefined" ? window.location.origin : ""}
                  /api/call-center/webhook
                </code>
              </p>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsConfigOpen(false)}
                  className="px-3 py-2 text-gray-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="bg-green-600 hover:bg-green-500 text-white font-semibold px-4 py-2 rounded-lg cursor-pointer"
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
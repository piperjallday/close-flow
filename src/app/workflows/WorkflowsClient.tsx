"use client";

import { useState, useEffect, useMemo } from "react";
import {
  Workflow,
  Plus,
  Play,
  Pause,
  Trash2,
  MessageSquare,
  Mail,
  PhoneCall,
  Clock,
  Zap,
  CheckCircle2,
  X,
  Save,
  User,
  Users,
  ArrowRight,
  RefreshCw,
} from "lucide-react";
import AppShell from "../../components/AppShell";
import { createClient } from "../../lib/supabase/client";

const PIPELINE_STAGES = [
  "New Leads",
  "Contacted",
  "Long-Term Nurture",
  "Sphere",
  "Property Tours",
  "Active Offers",
  "Closed Deals",
];

interface DripStep {
  day: number;
  channel: "SMS" | "Email" | "Call";
  subject?: string;
  delay_label?: string;
  message: string;
}

function getStepTimingLabel(step: DripStep): string {
  if (step.delay_label && step.delay_label.trim()) return step.delay_label;
  if (Number(step.day || 0) === 0) {
    return step.channel === "Email" ? "Instant (24/7)" : "Instant (Daytime)";
  }
  return `Day ${step.day}`;
}

function getAudienceBadge(wf: any): { label: string; colorClass: string } {
  const t = String(wf?.title || "").toLowerCase();
  if (t.includes("revival")) {
    return {
      label: "OLD LEAD REVIVAL",
      colorClass: "bg-amber-500/20 text-amber-300 border-amber-500/40",
    };
  }
  if (t.includes("sphere of influence")) {
    return {
      label: "SPHERE / REFERRALS",
      colorClass: "bg-purple-500/20 text-purple-300 border-purple-500/40",
    };
  }
  if (t.includes("36-touch")) {
    return {
      label: "LONG-TERM NURTURE",
      colorClass: "bg-cyan-500/20 text-cyan-300 border-cyan-500/40",
    };
  }
  if (t.includes("past-seller")) {
    return {
      label: "PAST SELLER",
      colorClass: "bg-orange-500/20 text-orange-300 border-orange-500/40",
    };
  }
  if (t.includes("past-buyer")) {
    return {
      label: "PAST BUYER",
      colorClass: "bg-teal-500/20 text-teal-300 border-teal-500/40",
    };
  }
  if (t.includes("seller")) {
    return {
      label: "SELLER LEADS",
      colorClass: "bg-rose-500/20 text-rose-300 border-rose-500/40",
    };
  }
  if (t.includes("investor")) {
    return {
      label: "INVESTOR LEADS",
      colorClass: "bg-indigo-500/20 text-indigo-300 border-indigo-500/40",
    };
  }
  return {
    label: "BUYER LEADS",
    colorClass: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
  };
}

function getNormalizedSteps(wf: any): DripStep[] {
  if (Array.isArray(wf?.steps) && wf.steps.length > 0) {
    return wf.steps;
  }
  return [
    {
      day: 0,
      channel: "Email",
      subject: "Quick follow-up from {{agent_name}}",
      delay_label: "Instant (24/7)",
      message:
        "Hi {{first_name}}, thanks for connecting with {{workspace_name}}! How can we help with your move in {{area}}?",
    },
  ];
}

function formatLogStatusBadge(status: string): { text: string; cls: string } {
  const s = String(status || "").toLowerCase();
  if (s === "sent_gmail" || s === "sent_email") {
    return { text: "EMAIL SENT", cls: "bg-sky-500/20 text-sky-300 border border-sky-500/40" };
  }
  if (s === "sent_sms") {
    return { text: "SMS SENT", cls: "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40" };
  }
  if (s === "alex_call_launched") {
    return { text: "AI CALL DIALED", cls: "bg-purple-500/20 text-purple-300 border border-purple-500/40" };
  }
  if (s.includes("failed")) {
    return { text: s.toUpperCase(), cls: "bg-red-500/20 text-red-300 border border-red-500/40" };
  }
  return { text: s.replace(/_/g, " ").toUpperCase(), cls: "bg-gray-700 text-gray-200" };
}

export default function WorkflowsClient({
  userEmail,
  tenantId,
  initialWorkflows,
  initialLogs,
}: {
  userEmail: string;
  tenantId: string;
  initialWorkflows: any[];
  initialLogs: any[];
}) {
  const supabase = useMemo(() => createClient(), []);
  const [workflows, setWorkflows] = useState<any[]>(initialWorkflows || []);
  const [logs, setLogs] = useState<any[]>(initialLogs || []);
  const [leads, setLeads] = useState<any[]>([]);
  const [testLeadId, setTestLeadId] = useState<string>("");

  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string | null>(
    initialWorkflows?.[0]?.id || null
  );

  const [editTitle, setEditTitle] = useState("");
  const [editTriggerStage, setEditTriggerStage] = useState("New Leads");
  const [editSteps, setEditSteps] = useState<DripStep[]>([]);
  const [savingEdits, setSavingEdits] = useState(false);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [savingNew, setSavingNew] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [enrollingId, setEnrollingId] = useState<string | null>(null);
  const [runningCronNow, setRunningCronNow] = useState(false);
  const [toast, setToast] = useState("");

  const [newCampaign, setNewCampaign] = useState<{
    title: string;
    trigger_stage: string;
    steps: DripStep[];
  }>({
    title: "",
    trigger_stage: "New Leads",
    steps: [
      {
        day: 0,
        channel: "Email",
        subject: "Quick real estate follow-up in {{area}}",
        delay_label: "Instant (24/7)",
        message:
          "Hi {{first_name}}, thanks for reaching out! Are you thinking about making a move in {{area}} over the next few months?",
      },
      {
        day: 1,
        channel: "SMS",
        delay_label: "Day 1",
        message:
          "Hi {{first_name}}, it's {{agent_name}} checking in — any specific homes or questions in {{area}} I can help with?",
      },
    ],
  });

  const selectedWorkflow =
    workflows.find((w) => w.id === selectedWorkflowId) || workflows[0] || null;

  useEffect(() => {
    if (!tenantId) return;
    supabase
      .from("leads")
      .select("id, full_name, name, email, phone, status, lead_role")
      .eq("tenant_id", tenantId)
      .neq("status", "Archived / DNC")
      .order("created_at", { ascending: false })
      .limit(200)
      .then(({ data }) => {
        if (data && data.length > 0) {
          setLeads(data);
          setTestLeadId(data[0].id);
        }
      });
  }, [tenantId, supabase]);

  useEffect(() => {
    if (!selectedWorkflow) return;
    setEditTitle(selectedWorkflow.title || "");
    setEditTriggerStage(selectedWorkflow.trigger_stage || "New Leads");
    setEditSteps(getNormalizedSteps(selectedWorkflow));
  }, [selectedWorkflow?.id]);

  const handleToggleStatus = async (wf: any) => {
    const nextStatus = wf.status === "Active" ? "Paused" : "Active";
    setWorkflows((prev) =>
      prev.map((item) =>
        item.id === wf.id ? { ...item, status: nextStatus } : item
      )
    );
    await supabase
      .from("workflows")
      .update({ status: nextStatus })
      .eq("id", wf.id);
  };

  const handleDeleteWorkflow = async (wfId: string) => {
    if (!window.confirm("Delete this workflow?")) return;
    const remaining = workflows.filter((w) => w.id !== wfId);
    setWorkflows(remaining);
    if (selectedWorkflowId === wfId) {
      setSelectedWorkflowId(remaining[0]?.id || null);
    }
    await supabase.from("workflows").delete().eq("id", wfId);
  };

  const handleSaveSelectedEdits = async () => {
    if (!selectedWorkflow || !editTitle.trim()) return;
    setSavingEdits(true);

    const patch = {
      title: editTitle.trim(),
      trigger_stage: editTriggerStage,
      steps: editSteps,
    };

    const { error } = await supabase
      .from("workflows")
      .update(patch)
      .eq("id", selectedWorkflow.id);

    setSavingEdits(false);

    if (!error) {
      setWorkflows((prev) =>
        prev.map((w) =>
          w.id === selectedWorkflow.id ? { ...w, ...patch } : w
        )
      );
      setToast(`Saved changes to "${patch.title}"!`);
    } else {
      setToast(`Error saving: ${error.message}`);
    }
  };

  const handleRunDueDripsNow = async () => {
    setRunningCronNow(true);
    try {
      const res = await fetch("/api/cron/drip");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setToast(data.error || "Could not run drip engine.");
      } else {
        setToast(
          `Drip pass complete: ${data.workflowStepsSent || 0} workflow step(s) processed, ${
            data.connectedEmailsSent || 0
          } email(s) sent immediately!${
            !data.canSendSmsNow
              ? " (SMS/Calls held for daytime non-holiday window; Emails active 24/7)"
              : ""
          }`
        );
        window.location.reload();
      }
    } finally {
      setRunningCronNow(false);
    }
  };

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCampaign.title.trim()) return;
    setSavingNew(true);

    const { data, error } = await supabase
      .from("workflows")
      .insert([
        {
          tenant_id: tenantId,
          title: newCampaign.title.trim(),
          icon_name: "mail",
          status: "Active",
          trigger_stage: newCampaign.trigger_stage,
          triggers_count: 0,
          steps: newCampaign.steps,
        },
      ])
      .select()
      .single();

    setSavingNew(false);

    if (!error && data) {
      setWorkflows((prev) => [{ ...data, enrolled_count: 0 }, ...prev]);
      setSelectedWorkflowId(data.id);
      setIsModalOpen(false);
      setToast(`Created "${data.title}"!`);
    }
  };

  const handleTestCampaign = async (wf: any) => {
    setTestingId(wf.id);
    try {
      const res = await fetch("/api/workflows/trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
          workflowId: wf.id,
          ...(testLeadId ? { leadId: testLeadId } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast(`Error: ${data.error || "Could not trigger workflow"}`);
        return;
      }
      if (data.logs?.length > 0) {
        setLogs((prev) => [...data.logs, ...prev]);
      }
      if (data.triggered > 0) {
        setWorkflows((prev) =>
          prev.map((item) =>
            item.id === wf.id
              ? {
                  ...item,
                  triggers_count: Number(item.triggers_count || 0) + 1,
                }
              : item
          )
        );
        const targetLead = leads.find((l) => l.id === testLeadId);
        const leadLabel = targetLead
          ? targetLead.full_name || targetLead.name
          : "Test Prospect";
        setToast(
          `Fired Step 1 of "${wf.title}" for ${leadLabel}!`
        );
      } else {
        setToast(data.skippedReason || `No steps fired for "${wf.title}".`);
      }
    } finally {
      setTestingId(null);
    }
  };

  const handleEnrollMatchingLeads = async (wf: any) => {
    setEnrollingId(wf.id);
    try {
      const res = await fetch("/api/workflows/trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId,
          workflowId: wf.id,
          enrollExisting: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast(`Error: ${data.error || "Could not enroll leads."}`);
        return;
      }
      if (data.logs?.length > 0) {
        setLogs((prev) => [...data.logs, ...prev]);
      }
      const totalAdded = Math.max(data.triggered || 0, data.enrolled || 0);
      if (totalAdded > 0) {
        setWorkflows((prev) =>
          prev.map((item) =>
            item.id === wf.id
              ? {
                  ...item,
                  enrolled_count: Number(item.enrolled_count || 0) + totalAdded,
                  triggers_count:
                    Number(item.triggers_count || 0) + (data.triggered || 0),
                }
              : item
          )
        );
        setToast(
          `Enrolled ${totalAdded} matching lead(s) into "${wf.title}"! (Emails fire immediately 24/7; SMS/Calls fire during 9 AM – 7 PM window)`
        );
      } else {
        setToast(
          data.skippedReason ||
            `All matching leads are already enrolled in "${wf.title}".`
        );
      }
    } finally {
      setEnrollingId(null);
    }
  };

  const updateEditStep = (idx: number, field: keyof DripStep, value: any) => {
    setEditSteps((prev) =>
      prev.map((s, i) => (i === idx ? { ...s, [field]: value } : s))
    );
  };

  const addEditStep = () => {
    const nextDay = (editSteps[editSteps.length - 1]?.day || 0) + 3;
    setEditSteps((prev) => [
      ...prev,
      {
        day: nextDay,
        channel: "SMS",
        delay_label: `Day ${nextDay}`,
        message:
          "Hi {{first_name}}, quick check-in on {{area}} — any questions I can help answer?",
      },
    ]);
  };

  const removeEditStep = (idx: number) => {
    if (editSteps.length <= 1) return;
    setEditSteps((prev) => prev.filter((_, i) => i !== idx));
  };

  return (
    <AppShell userEmail={userEmail} searchPlaceholder="Search workflows...">
      <div className="space-y-6 pb-14">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-white">
              Automated Drip Campaigns &amp; Conversion Workflows
            </h1>
            <p className="text-sm text-gray-300 mt-1">
              Emails send <span className="text-sky-300 font-semibold">24/7 immediately</span> • SMS &amp; AI Voice Calls fire inside the{" "}
              <span className="text-emerald-300 font-semibold">9 AM – 7 PM non-holiday window</span> • Auto-pauses the instant a lead replies
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={runningCronNow}
              onClick={handleRunDueDripsNow}
              className="inline-flex items-center gap-2 bg-[#1A1D1F] hover:bg-gray-800 border border-gray-600 text-gray-100 text-sm font-semibold px-4 py-2.5 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={15} className={runningCronNow ? "animate-spin text-sky-400" : "text-sky-400"} />
              <span>{runningCronNow ? "Running Engine..." : "Run Due Emails & Drips Now"}</span>
            </button>
            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold px-4 py-2.5 rounded-xl transition-colors cursor-pointer"
            >
              <Plus size={16} />
              <span>New Custom Drip</span>
            </button>
          </div>
        </div>

        {toast && (
          <div className="bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-sm px-4 py-3.5 rounded-xl flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 size={17} className="shrink-0 text-emerald-400" />
              <span>{toast}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast("")}
              className="text-emerald-300 hover:text-white cursor-pointer shrink-0"
            >
              <X size={16} />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Clean High-Contrast Campaign Cards */}
          <div className="lg:col-span-5 space-y-3.5">
            {workflows.map((wf) => {
              const isSelected = selectedWorkflow?.id === wf.id;
              const isActive = wf.status === "Active";
              const wfSteps = getNormalizedSteps(wf);
              const badge = getAudienceBadge(wf);
              const emailCount = wfSteps.filter((s) => s.channel === "Email").length;
              const smsCount = wfSteps.filter((s) => s.channel === "SMS").length;
              const callCount = wfSteps.filter((s) => s.channel === "Call").length;

              return (
                <div
                  key={wf.id}
                  onClick={() => setSelectedWorkflowId(wf.id)}
                  className={`p-4 rounded-xl border-2 transition-all cursor-pointer space-y-3 ${
                    isSelected
                      ? "bg-[#22272B] border-emerald-500 shadow-lg"
                      : "bg-[#181B1E] border-gray-800 hover:border-gray-600"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <span
                        className={`inline-block text-[11px] font-bold tracking-wide px-2.5 py-0.5 rounded-md border ${badge.colorClass}`}
                      >
                        {badge.label}
                      </span>
                      <h3 className="text-[15px] font-bold text-white leading-snug">
                        {wf.title}
                      </h3>
                      <p className="text-xs text-gray-300">
                        Stage Trigger:{" "}
                        <span className="text-emerald-300 font-semibold">
                          {wf.trigger_stage || "New Leads"}
                        </span>
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleStatus(wf);
                        }}
                        className={`inline-flex items-center gap-1 text-xs font-semibold px-3 py-1 rounded-full cursor-pointer ${
                          isActive
                            ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                            : "bg-gray-800 text-gray-300 border border-gray-700"
                        }`}
                      >
                        {isActive ? <Play size={11} /> : <Pause size={11} />}
                        <span>{wf.status}</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteWorkflow(wf.id);
                        }}
                        className="text-gray-400 hover:text-red-400 p-1.5 cursor-pointer"
                        title="Delete workflow"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>

                  {/* Clean readable channel summary pills */}
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {emailCount > 0 && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-500/15 border border-sky-500/30 text-sky-200 font-medium">
                        <Mail size={12} className="text-sky-400" />
                        {emailCount} Email{emailCount > 1 ? "s" : ""} (24/7)
                      </span>
                    )}
                    {smsCount > 0 && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 font-medium">
                        <MessageSquare size={12} className="text-emerald-400" />
                        {smsCount} Text{smsCount > 1 ? "s" : ""}
                      </span>
                    )}
                    {callCount > 0 && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-purple-500/15 border border-purple-500/30 text-purple-200 font-medium">
                        <PhoneCall size={12} className="text-purple-400" />
                        {callCount} Alex Call{callCount > 1 ? "s" : ""}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-xs text-gray-300 pt-2.5 border-t border-gray-700/70">
                    <span className="font-medium">
                      {wfSteps.length} steps (Day {wfSteps[0]?.day ?? 0} → Day{" "}
                      {wfSteps[wfSteps.length - 1]?.day ?? 0})
                    </span>
                    <div className="flex items-center gap-3 font-semibold">
                      <span className="text-sky-300">
                        {wf.enrolled_count || 0} enrolled
                      </span>
                      <span className="text-emerald-300">
                        {wf.triggers_count || 0} sent
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right: Crisp Step-by-Step Message Reviewer & Editor */}
          <div className="lg:col-span-7 space-y-6">
            {selectedWorkflow && (
              <div className="bg-[#1E2226] border border-gray-700 rounded-2xl p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-700 pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <Zap size={18} className="text-emerald-400" />
                      <h2 className="text-lg font-bold text-white">
                        Review &amp; Edit Messages
                      </h2>
                    </div>
                    {selectedWorkflow.subtext && (
                      <p className="text-xs text-gray-300 mt-1">
                        {selectedWorkflow.subtext}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={enrollingId === selectedWorkflow.id}
                      onClick={() =>
                        handleEnrollMatchingLeads(selectedWorkflow)
                      }
                      className="bg-sky-600/25 hover:bg-sky-600/35 border border-sky-400/50 text-sky-200 text-xs font-semibold px-3.5 py-2 rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40"
                    >
                      <Users size={14} />
                      <span>
                        {enrollingId === selectedWorkflow.id
                          ? "Enrolling..."
                          : "Enroll Matching Leads Now"}
                      </span>
                    </button>

                    <div className="inline-flex items-center gap-1.5 bg-[#111315] border border-gray-600 rounded-lg px-2.5 py-1.5 text-xs">
                      <User size={13} className="text-gray-300" />
                      <select
                        value={testLeadId}
                        onChange={(e) => setTestLeadId(e.target.value)}
                        className="bg-transparent text-white outline-none cursor-pointer max-w-[150px]"
                      >
                        <option value="">Simulated Prospect</option>
                        {leads.map((l) => (
                          <option
                            key={l.id}
                            value={l.id}
                            className="bg-[#111315]"
                          >
                            {l.full_name || l.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="button"
                      disabled={testingId === selectedWorkflow.id}
                      onClick={() => handleTestCampaign(selectedWorkflow)}
                      className="bg-[#111315] hover:bg-gray-800 border border-gray-600 text-emerald-300 text-xs font-semibold px-3.5 py-2 rounded-lg transition-colors cursor-pointer"
                    >
                      {testingId === selectedWorkflow.id
                        ? "Sending..."
                        : "Test Step 1"}
                    </button>

                    <button
                      type="button"
                      disabled={savingEdits}
                      onClick={handleSaveSelectedEdits}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-4 py-2 rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Save size={14} />
                      <span>{savingEdits ? "Saving..." : "Save Changes"}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-200 mb-1.5">
                      Workflow Title
                    </label>
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="w-full bg-[#111315] border border-gray-600 rounded-lg px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-200 mb-1.5">
                      Primary Pipeline Trigger Stage
                    </label>
                    <select
                      value={editTriggerStage}
                      onChange={(e) => setEditTriggerStage(e.target.value)}
                      className="w-full bg-[#111315] border border-gray-600 rounded-lg px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-500 cursor-pointer"
                    >
                      {PIPELINE_STAGES.map((stage) => (
                        <option key={stage} value={stage}>
                          {stage}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Visual Timeline Bar */}
                <div className="bg-[#111315] border border-gray-700 rounded-xl p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-sky-300">
                    <Clock size={14} />
                    <span>
                      Cadence Timeline (Emails send 24/7 • Texts &amp; Calls fire 9 AM – 7 PM)
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {editSteps.map((step, idx) => (
                      <div key={idx} className="inline-flex items-center gap-1.5">
                        {idx > 0 && (
                          <ArrowRight size={13} className="text-gray-500" />
                        )}
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1E2226] border border-gray-600 text-white">
                          {step.channel === "SMS" ? (
                            <MessageSquare size={12} className="text-emerald-400" />
                          ) : step.channel === "Call" ? (
                            <PhoneCall size={12} className="text-purple-400" />
                          ) : (
                            <Mail size={12} className="text-sky-400" />
                          )}
                          <span className="font-semibold">
                            {getStepTimingLabel(step)}
                          </span>
                          <span className="text-gray-300">({step.channel})</span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Step Cards */}
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-gray-200">
                      Merge Tags: {"{{first_name}}"}, {"{{area}}"},{" "}
                      {"{{property_address}}"}, {"{{agent_name}}"},{" "}
                      {"{{capture_link}}"}, {"{{booking_link}}"}
                    </span>
                    <button
                      type="button"
                      onClick={addEditStep}
                      className="text-xs bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25 font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
                    >
                      + Add Step
                    </button>
                  </div>

                  {editSteps.map((step, idx) => (
                    <div
                      key={idx}
                      className="bg-[#121518] border border-gray-700 rounded-xl p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold px-2.5 py-1 rounded-md">
                            Step {idx + 1}
                          </span>
                          <select
                            value={step.channel}
                            onChange={(e) =>
                              updateEditStep(
                                idx,
                                "channel",
                                e.target.value as "SMS" | "Email" | "Call"
                              )
                            }
                            className="bg-[#1E2226] border border-gray-600 rounded-lg px-3 py-1.5 text-xs font-semibold text-white"
                          >
                            <option value="Email">Email (24/7)</option>
                            <option value="SMS">SMS Text</option>
                            <option value="Call">Alex AI Call</option>
                          </select>
                          <div className="inline-flex items-center gap-1.5 text-gray-200">
                            <Clock size={13} className="text-sky-400" />
                            <span className="font-medium">Day</span>
                            <input
                              type="number"
                              min={0}
                              value={step.day}
                              onChange={(e) => {
                                const d = Math.max(
                                  0,
                                  Number(e.target.value) || 0
                                );
                                updateEditStep(idx, "day", d);
                                updateEditStep(
                                  idx,
                                  "delay_label",
                                  d === 0
                                    ? step.channel === "Email"
                                      ? "Instant (24/7)"
                                      : "Instant (Daytime)"
                                    : `Day ${d}`
                                );
                              }}
                              className="w-16 bg-[#1E2226] border border-gray-600 rounded-lg px-2.5 py-1 text-xs font-semibold text-white"
                            />
                            <span className="text-xs text-sky-300 font-medium">
                              ({getStepTimingLabel(step)})
                            </span>
                          </div>
                        </div>

                        {editSteps.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeEditStep(idx)}
                            className="text-gray-400 hover:text-red-400 p-1 cursor-pointer"
                            title="Remove step"
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>

                      {step.channel === "Email" && (
                        <div>
                          <label className="block text-[11px] font-semibold text-sky-300 mb-1">
                            Email Subject Line
                          </label>
                          <input
                            type="text"
                            value={step.subject || ""}
                            onChange={(e) =>
                              updateEditStep(idx, "subject", e.target.value)
                            }
                            placeholder="e.g. Quick update on homes in {{area}}"
                            className="w-full bg-[#1A1E22] border border-gray-600 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-sky-400"
                          />
                        </div>
                      )}

                      <textarea
                        rows={step.channel === "Email" ? 5 : 3}
                        value={step.message}
                        onChange={(e) =>
                          updateEditStep(idx, "message", e.target.value)
                        }
                        className="w-full bg-[#1A1E22] border border-gray-600 rounded-lg px-3.5 py-2.5 text-sm leading-relaxed text-gray-100 outline-none focus:border-emerald-500"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Live Execution Log */}
            <div className="bg-[#1E2226] border border-gray-700 rounded-2xl p-6 space-y-4">
              <h3 className="text-base font-bold text-white">
                Recent Automation Activity
              </h3>
              {logs.length === 0 ? (
                <p className="text-sm text-gray-300">
                  No automated messages logged yet. Click &ldquo;Run Due Emails &amp; Drips Now&rdquo; or &ldquo;Enroll Matching Leads Now&rdquo; above.
                </p>
              ) : (
                <div className="divide-y divide-gray-700/80 bg-[#121518] border border-gray-700 rounded-xl overflow-hidden">
                  {logs.slice(0, 20).map((log) => {
                    const badge = formatLogStatusBadge(log.status);
                    return (
                      <div key={log.id} className="p-4 text-sm space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-white inline-flex items-center gap-2">
                            {log.channel === "SMS" ? (
                              <MessageSquare size={14} className="text-emerald-400" />
                            ) : log.channel === "Call" ? (
                              <PhoneCall size={14} className="text-purple-400" />
                            ) : (
                              <Mail size={14} className="text-sky-400" />
                            )}
                            {log.lead_name || "Prospect"} • Step {log.step_index} ({log.channel})
                          </span>
                          <div className="flex items-center gap-2.5 shrink-0">
                            {log.created_at && (
                              <span className="text-xs text-gray-300">
                                {new Date(log.created_at).toLocaleString([], {
                                  month: "short",
                                  day: "numeric",
                                  hour: "numeric",
                                  minute: "2-digit",
                                })}
                              </span>
                            )}
                            <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-md ${badge.cls}`}>
                              {badge.text}
                            </span>
                          </div>
                        </div>
                        <p className="text-gray-200 text-xs leading-relaxed whitespace-pre-line line-clamp-3">
                          {log.message_sent}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Create Custom Drip Modal */}
        {isModalOpen && (
          <div className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-[#1E2226] border border-gray-600 rounded-2xl w-full max-w-xl p-6 shadow-2xl space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-white">
                  Build Custom Drip Campaign
                </h3>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="text-gray-300 hover:text-white cursor-pointer"
                >
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleCreateCampaign} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-200 mb-1">
                      Campaign Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={newCampaign.title}
                      onChange={(e) =>
                        setNewCampaign({
                          ...newCampaign,
                          title: e.target.value,
                        })
                      }
                      placeholder="e.g. Open House Follow-Up"
                      className="w-full bg-[#111315] border border-gray-600 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-200 mb-1">
                      Trigger Stage
                    </label>
                    <select
                      value={newCampaign.trigger_stage}
                      onChange={(e) =>
                        setNewCampaign({
                          ...newCampaign,
                          trigger_stage: e.target.value,
                        })
                      }
                      className="w-full bg-[#111315] border border-gray-600 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
                    >
                      {PIPELINE_STAGES.map((stage) => (
                        <option key={stage} value={stage}>
                          {stage}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-2 text-sm text-gray-300 hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingNew}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold px-5 py-2.5 rounded-xl transition-colors cursor-pointer"
                  >
                    {savingNew ? "Saving..." : "Create & Edit Steps"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
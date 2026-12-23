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
  Clock,
  Zap,
  CheckCircle2,
  X,
  Save,
  Sparkles,
  User,
  Users,
  ArrowRight,
} from "lucide-react";
import AppShell from "../../components/AppShell";
import { createClient } from "../../lib/supabase/client";

const PIPELINE_STAGES = [
  "New Leads",
  "Contacted",
  "Property Tours",
  "Active Offers",
  "Closed Deals",
];

interface DripStep {
  day: number;
  channel: "SMS" | "Email";
  delay_label: string;
  message: string;
}

const WORKFLOW_TEMPLATES: Array<{
  label: string;
  title: string;
  trigger_stage: string;
  steps: DripStep[];
}> = [
  {
    label: "Speed-to-Lead (New)",
    title: "New Buyer 5-Day Speed-to-Lead",
    trigger_stage: "New Leads",
    steps: [
      {
        day: 0,
        channel: "SMS",
        delay_label: "Instant (0m)",
        message:
          "Hi {{first_name}}, thanks for connecting with {{workspace_name}}! Are you looking to tour homes in the next 30-60 days, or still browsing?",
      },
      {
        day: 2,
        channel: "Email",
        delay_label: "Day 2",
        message:
          "Hi {{first_name}}, I pulled a few off-market and price-reduced homes that match what buyers are asking for right now. Reply with your must-haves and I'll send them over!",
      },
      {
        day: 5,
        channel: "SMS",
        delay_label: "Day 5",
        message:
          "Hey {{first_name}}, want to grab a quick 10-minute call this week? You can pick a time here: {{booking_url}}",
      },
    ],
  },
  {
    label: "Showing Prep",
    title: "Showing Confirmation & Agreement Prep",
    trigger_stage: "Property Tours",
    steps: [
      {
        day: 0,
        channel: "SMS",
        delay_label: "Instant (0m)",
        message:
          "Excited to tour homes with you, {{first_name}}! Please confirm your preferred showing slot here: {{booking_url}}",
      },
      {
        day: 1,
        channel: "Email",
        delay_label: "Day 1",
        message:
          "Hi {{first_name}}, here is a quick reminder before our showing — let me know if any other properties caught your eye so I can add them to our route!",
      },
    ],
  },
  {
    label: "Post-Close Review",
    title: "Closed Deal Review & Referral Check-In",
    trigger_stage: "Closed Deals",
    steps: [
      {
        day: 0,
        channel: "Email",
        delay_label: "Instant (0m)",
        message:
          "Congratulations again on closing, {{first_name}}! It was an honor helping you. If you have 60 seconds, a quick review means the world to our team at {{workspace_name}}.",
      },
      {
        day: 14,
        channel: "SMS",
        delay_label: "Day 14",
        message:
          "Hey {{first_name}}, hope you're settling in! Need any local contractor, painter, or mover recommendations?",
      },
    ],
  },
];

function getStepTimingLabel(step: DripStep): string {
  if (step.delay_label && step.delay_label.trim()) return step.delay_label;
  return Number(step.day || 0) === 0 ? "Instant (0m)" : `Day ${step.day}`;
}

function getNormalizedSteps(wf: any): DripStep[] {
  if (Array.isArray(wf?.steps) && wf.steps.length > 0) {
    return wf.steps;
  }
  return [
    {
      day: 0,
      channel: "SMS",
      delay_label: "Instant (0m)",
      message:
        "Hi {{first_name}}, thanks for connecting with {{workspace_name}}! How can we help with your property search?",
    },
  ];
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
  const [workflows, setWorkflows] = useState<any[]>(
    (initialWorkflows || []).map((w) =>
      w.trigger_stage === "Fav Offers"
        ? { ...w, trigger_stage: "Active Offers" }
        : w
    )
  );
  const [logs, setLogs] = useState<any[]>(initialLogs || []);
  const [leads, setLeads] = useState<any[]>([]);
  const [testLeadId, setTestLeadId] = useState<string>("");

  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string | null>(
    initialWorkflows?.[0]?.id || null
  );

  // Inline Editor State for the selected workflow
  const [editTitle, setEditTitle] = useState("");
  const [editTriggerStage, setEditTriggerStage] = useState("New Leads");
  const [editSteps, setEditSteps] = useState<DripStep[]>([]);
  const [savingEdits, setSavingEdits] = useState(false);

  // Create Modal & Runner State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [savingNew, setSavingNew] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [enrollingId, setEnrollingId] = useState<string | null>(null);
  const [toast, setToast] = useState("");

  const [newCampaign, setNewCampaign] = useState<{
    title: string;
    trigger_stage: string;
    steps: DripStep[];
  }>({
    title: "",
    trigger_stage: "New Leads",
    steps: WORKFLOW_TEMPLATES[0].steps,
  });

  const selectedWorkflow =
    workflows.find((w) => w.id === selectedWorkflowId) || workflows[0] || null;

  useEffect(() => {
    if (!tenantId) return;
    supabase
      .from("leads")
      .select("id, full_name, name, email, phone, status")
      .eq("tenant_id", tenantId)
      .neq("status", "Archived / DNC")
      .order("created_at", { ascending: false })
      .limit(100)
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
    setEditTriggerStage(
      selectedWorkflow.trigger_stage === "Fav Offers"
        ? "Active Offers"
        : selectedWorkflow.trigger_stage || "New Leads"
    );
    setEditSteps(getNormalizedSteps(selectedWorkflow));
  }, [selectedWorkflow?.id]);

  const showToast = (msg: string) => {
    setToast(msg);
  };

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
      subtext: `On "${editTriggerStage}"`,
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
      showToast(`Saved changes to "${patch.title}"!`);
    } else {
      showToast(`Error saving: ${error.message}`);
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
          subtext: `On "${newCampaign.trigger_stage}"`,
          steps: newCampaign.steps,
        },
      ])
      .select()
      .single();

    setSavingNew(false);

    if (!error && data) {
      setWorkflows((prev) => [data, ...prev]);
      setSelectedWorkflowId(data.id);
      setIsModalOpen(false);
      setNewCampaign({
        title: "",
        trigger_stage: "New Leads",
        steps: WORKFLOW_TEMPLATES[0].steps,
      });
      showToast(`Created "${data.title}"!`);
    }
  };

  const handleQuickTemplate = async (
    tpl: (typeof WORKFLOW_TEMPLATES)[number]
  ) => {
    const { data, error } = await supabase
      .from("workflows")
      .insert([
        {
          tenant_id: tenantId,
          title: tpl.title,
          icon_name: "mail",
          status: "Active",
          trigger_stage: tpl.trigger_stage,
          triggers_count: 0,
          subtext: `On "${tpl.trigger_stage}"`,
          steps: tpl.steps,
        },
      ])
      .select()
      .single();

    if (!error && data) {
      setWorkflows((prev) => [data, ...prev]);
      setSelectedWorkflowId(data.id);
      showToast(`Installed "${tpl.title}" template!`);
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
        showToast(`Error: ${data.error || "Could not trigger workflow"}`);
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
        showToast(
          `Fired Step 1 of "${wf.title}" for ${leadLabel}${
            data.enrolled > 0 ? " & enrolled for follow-up steps!" : "!"
          }`
        );
      } else {
        showToast(data.skippedReason || `No steps fired for "${wf.title}".`);
      }
    } finally {
      setTestingId(null);
    }
  };

  const handleEnrollExistingStageLeads = async (wf: any) => {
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
        showToast(`Error: ${data.error || "Could not enroll leads."}`);
        return;
      }
      if (data.logs?.length > 0) {
        setLogs((prev) => [...data.logs, ...prev]);
      }
      if (data.queuedForBusinessHours > 0) {
        showToast(
          `Enrolled ${data.queuedForBusinessHours} existing "${wf.trigger_stage}" lead(s) — queued for next business morning (9 AM – 7 PM, non-holiday)!`
        );
      } else if (data.triggered > 0 || data.enrolled > 0) {
        setWorkflows((prev) =>
          prev.map((item) =>
            item.id === wf.id
              ? {
                  ...item,
                  triggers_count:
                    Number(item.triggers_count || 0) + (data.triggered || 0),
                }
              : item
          )
        );
        showToast(
          `Enrolled ${Math.max(data.triggered || 0, data.enrolled || 0)} existing "${
            wf.trigger_stage
          }" lead(s) into "${wf.title}"!`
        );
      } else {
        showToast(
          data.skippedReason ||
            `All eligible "${wf.trigger_stage}" leads are already enrolled in "${wf.title}".`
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
          "Hi {{first_name}}, checking in to see if you have any questions!",
      },
    ]);
  };

  const removeEditStep = (idx: number) => {
    if (editSteps.length <= 1) return;
    setEditSteps((prev) => prev.filter((_, i) => i !== idx));
  };

  const matchingStageLeadCount = useMemo(() => {
    if (!selectedWorkflow) return 0;
    return leads.filter(
      (l) => l.status === (editTriggerStage || selectedWorkflow.trigger_stage)
    ).length;
  }, [leads, selectedWorkflow, editTriggerStage]);

  return (
    <AppShell userEmail={userEmail} searchPlaceholder="Search workflows...">
      <div className="space-y-6 pb-12">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold">
              Automated Drip Campaigns &amp; Workflows
            </h1>
            <p className="text-sm text-gray-400">
              Auto-triggers whenever leads enter a stage (9 AM – 7 PM non-holiday
              window), or enroll existing stage leads in 1 click
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="inline-flex items-center gap-2 bg-green-600 hover:bg-green-500 text-white text-sm font-semibold px-4 py-2.5 rounded-xl transition-colors cursor-pointer"
          >
            <Plus size={16} />
            <span>New Drip Campaign</span>
          </button>
        </div>

        {/* 1-Click Real Estate Templates Bar */}
        <div className="bg-[#24282B] border border-gray-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-gray-300 font-medium">
            <Sparkles size={15} className="text-green-400" />
            <span>1-Click Real Estate Templates:</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {WORKFLOW_TEMPLATES.map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                onClick={() => handleQuickTemplate(tpl)}
                className="px-3 py-1.5 rounded-lg bg-[#111315] hover:bg-gray-800 border border-gray-700 text-xs text-gray-200 font-medium transition cursor-pointer"
              >
                + {tpl.label}
              </button>
            ))}
          </div>
        </div>

        {toast && (
          <div className="bg-green-500/15 border border-green-500/30 text-green-400 text-xs px-4 py-3 rounded-xl flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 size={15} className="shrink-0" />
              <span>{toast}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast("")}
              className="text-green-300 hover:text-white cursor-pointer shrink-0"
            >
              <X size={15} />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Campaign List */}
          <div className="lg:col-span-4 space-y-3">
            {workflows.map((wf) => {
              const isSelected = selectedWorkflow?.id === wf.id;
              const isActive = wf.status === "Active";
              const wfSteps = getNormalizedSteps(wf);
              return (
                <div
                  key={wf.id}
                  onClick={() => setSelectedWorkflowId(wf.id)}
                  className={`p-4 rounded-xl border transition-colors cursor-pointer space-y-3 ${
                    isSelected
                      ? "bg-[#24282B] border-green-500/60"
                      : "bg-[#1A1D1F] border-gray-800 hover:border-gray-700"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-green-500/15 text-green-400 flex items-center justify-center shrink-0">
                        <Workflow size={16} />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-white truncate">
                          {wf.title}
                        </h3>
                        <p className="text-[11px] text-gray-400">
                          Trigger:{" "}
                          <span className="text-green-400">
                            {wf.trigger_stage || "New Leads"}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleStatus(wf);
                        }}
                        className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2.5 py-1 rounded-full cursor-pointer ${
                          isActive
                            ? "bg-green-500/20 text-green-400"
                            : "bg-gray-800 text-gray-400"
                        }`}
                      >
                        {isActive ? <Play size={10} /> : <Pause size={10} />}
                        <span>{wf.status}</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteWorkflow(wf.id);
                        }}
                        className="text-gray-500 hover:text-red-400 p-1 cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {wfSteps.map((step, i) => (
                      <div
                        key={i}
                        className="inline-flex items-center gap-1 text-[10px]"
                      >
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#111315] border border-gray-700 text-gray-300 font-medium">
                          {step.channel === "SMS" ? (
                            <MessageSquare size={9} className="text-green-400" />
                          ) : (
                            <Mail size={9} className="text-sky-400" />
                          )}
                          <span>{getStepTimingLabel(step)}</span>
                        </span>
                        {i < wfSteps.length - 1 && (
                          <ArrowRight size={10} className="text-gray-600" />
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between text-xs text-gray-400 pt-2 border-t border-gray-800/80">
                    <span>{wfSteps.length} automated step(s)</span>
                    <span className="text-gray-300 font-medium">
                      {wf.triggers_count || 0} runs
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right: Inline Workflow Editor, Enroll Existing Leads, Test Runner & Logs */}
          <div className="lg:col-span-8 space-y-6">
            {selectedWorkflow && (
              <div className="bg-[#24282B] border border-gray-800 rounded-xl p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-800 pb-4">
                  <div className="flex items-center gap-2">
                    <Zap size={16} className="text-green-400" />
                    <h2 className="text-base font-semibold text-white">
                      Edit Sequence &amp; Runner
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={
                        enrollingId === selectedWorkflow.id ||
                        matchingStageLeadCount === 0
                      }
                      onClick={() =>
                        handleEnrollExistingStageLeads(selectedWorkflow)
                      }
                      className="bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-sky-300 text-xs font-semibold px-3 py-2 rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40"
                    >
                      <Users size={13} />
                      <span>
                        {enrollingId === selectedWorkflow.id
                          ? "Enrolling..."
                          : `Enroll Existing "${editTriggerStage}" (${matchingStageLeadCount})`}
                      </span>
                    </button>

                    <div className="inline-flex items-center gap-1.5 bg-[#111315] border border-gray-700 rounded-lg px-2.5 py-1.5 text-xs">
                      <User size={12} className="text-gray-400" />
                      <select
                        value={testLeadId}
                        onChange={(e) => setTestLeadId(e.target.value)}
                        className="bg-transparent text-gray-200 outline-none cursor-pointer max-w-[140px]"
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
                      className="bg-[#111315] hover:bg-gray-800 border border-gray-700 text-green-400 text-xs font-semibold px-3 py-2 rounded-lg transition-colors cursor-pointer"
                    >
                      {testingId === selectedWorkflow.id
                        ? "Running..."
                        : "Test Now"}
                    </button>

                    <button
                      type="button"
                      disabled={savingEdits}
                      onClick={handleSaveSelectedEdits}
                      className="bg-green-600 hover:bg-green-500 text-white text-xs font-semibold px-3.5 py-2 rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Save size={13} />
                      <span>{savingEdits ? "Saving..." : "Save"}</span>
                    </button>
                  </div>
                </div>

                {/* Inline Title & Trigger Stage */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] text-gray-400 mb-1">
                      Workflow Name
                    </label>
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-green-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-gray-400 mb-1">
                      Trigger When Lead Enters Stage
                    </label>
                    <select
                      value={editTriggerStage}
                      onChange={(e) => setEditTriggerStage(e.target.value)}
                      className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-xs text-gray-200 outline-none focus:border-green-500 cursor-pointer"
                    >
                      {PIPELINE_STAGES.map((stage) => (
                        <option key={stage} value={stage}>
                          {stage}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Visual Firing Schedule Preview */}
                <div className="bg-[#111315] border border-sky-500/25 rounded-xl p-3.5 space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-400">
                    <Clock size={12} />
                    <span>
                      Live Firing Schedule Preview (9 AM – 7 PM Non-Holiday)
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-semibold">
                      Trigger: {editTriggerStage}
                    </span>
                    {editSteps.map((step, idx) => (
                      <div key={idx} className="inline-flex items-center gap-2">
                        <ArrowRight size={13} className="text-gray-500" />
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1A1D1F] border border-gray-700 text-gray-200">
                          {step.channel === "SMS" ? (
                            <MessageSquare
                              size={11}
                              className="text-green-400"
                            />
                          ) : (
                            <Mail size={11} className="text-sky-400" />
                          )}
                          <span className="font-semibold">
                            {getStepTimingLabel(step)}
                          </span>
                          <span className="text-gray-400">
                            ({step.channel})
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Editable Steps */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-gray-300">
                      Sequence Steps (Variables: {"{{first_name}}"},{" "}
                      {"{{workspace_name}}"}, {"{{booking_url}}"})
                    </span>
                    <button
                      type="button"
                      onClick={addEditStep}
                      className="text-xs text-green-400 hover:text-green-300 font-medium cursor-pointer"
                    >
                      + Add Step
                    </button>
                  </div>

                  {editSteps.map((step, idx) => (
                    <div
                      key={idx}
                      className="bg-[#111315] border border-gray-800 rounded-xl p-4 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="bg-green-500/20 text-green-400 font-bold px-2 py-0.5 rounded">
                            Step {idx + 1}
                          </span>
                          <select
                            value={step.channel}
                            onChange={(e) =>
                              updateEditStep(
                                idx,
                                "channel",
                                e.target.value as "SMS" | "Email"
                              )
                            }
                            className="bg-[#1A1D1F] border border-gray-700 rounded-lg px-2 py-1 text-xs text-white"
                          >
                            <option value="SMS">SMS</option>
                            <option value="Email">Email</option>
                          </select>
                          <div className="inline-flex items-center gap-1 text-gray-400">
                            <Clock size={12} />
                            <span>Day</span>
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
                                  d === 0 ? "Instant (0m)" : `Day ${d}`
                                );
                              }}
                              className="w-14 bg-[#1A1D1F] border border-gray-700 rounded px-2 py-0.5 text-xs text-white"
                            />
                            <span className="text-[11px] text-sky-400 ml-1">
                              ({getStepTimingLabel(step)})
                            </span>
                          </div>
                        </div>

                        {editSteps.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeEditStep(idx)}
                            className="text-gray-500 hover:text-red-400 p-1 cursor-pointer"
                            title="Remove step"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>

                      <textarea
                        rows={2}
                        value={step.message}
                        onChange={(e) =>
                          updateEditStep(idx, "message", e.target.value)
                        }
                        className="w-full bg-[#1A1D1F] border border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-200 outline-none focus:border-green-500"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Live Execution Log */}
            <div className="bg-[#24282B] border border-gray-800 rounded-xl p-6 space-y-4">
              <h3 className="text-sm font-semibold text-white">
                Recent Automation Activity
              </h3>
              {logs.length === 0 ? (
                <p className="text-xs text-gray-500">
                  No automated messages dispatched yet. Click &ldquo;Enroll
                  Existing&rdquo; or &ldquo;Test Now&rdquo; above.
                </p>
              ) : (
                <div className="divide-y divide-gray-800 bg-[#111315] border border-gray-800 rounded-xl overflow-hidden">
                  {logs.slice(0, 15).map((log) => (
                    <div key={log.id} className="p-3.5 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-gray-200 inline-flex items-center gap-1.5">
                          {log.channel === "SMS" ? (
                            <MessageSquare
                              size={12}
                              className="text-green-400"
                            />
                          ) : (
                            <Mail size={12} className="text-blue-400" />
                          )}
                          {log.lead_name || "Prospect"} • Step {log.step_index}{" "}
                          ({log.channel})
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          {log.created_at && (
                            <span className="text-[10px] text-gray-500">
                              {new Date(log.created_at).toLocaleString([], {
                                month: "short",
                                day: "numeric",
                                hour: "numeric",
                                minute: "2-digit",
                              })}
                            </span>
                          )}
                          <span className="text-[10px] bg-green-500/15 text-green-400 px-2 py-0.5 rounded uppercase">
                            {log.status}
                          </span>
                        </div>
                      </div>
                      <p className="text-gray-400 truncate">
                        {log.message_sent}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Create New Campaign Modal */}
        {isModalOpen && (
          <div className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-[#24282B] border border-gray-700 rounded-2xl w-full max-w-xl p-6 shadow-2xl space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-white">
                  Build Multi-Step Drip Campaign
                </h3>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="text-gray-400 hover:text-white cursor-pointer"
                >
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleCreateCampaign} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs text-gray-400 mb-1">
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
                      className="w-full bg-[#111315] border border-gray-700 rounded-xl px-3.5 py-2 text-sm text-white outline-none focus:border-green-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-gray-400 mb-1">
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
                      className="w-full bg-[#111315] border border-gray-700 rounded-xl px-3.5 py-2 text-sm text-gray-200 outline-none focus:border-green-500"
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
                    className="px-4 py-2 text-sm text-gray-400 hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingNew}
                    className="bg-green-600 hover:bg-green-500 text-white text-sm font-semibold px-5 py-2 rounded-xl transition-colors cursor-pointer"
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
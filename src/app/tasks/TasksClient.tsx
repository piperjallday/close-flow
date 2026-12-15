"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  Plus,
  Trash2,
  CheckCircle2,
  Circle,
  Calendar,
  Sparkles,
  UserCheck,
  Lock,
  ArrowRight,
  X,
  AlertCircle,
  ExternalLink,
} from "lucide-react";
import AppShell from "../../components/AppShell";
import OperDealHandoffModal from "../../components/OperDealHandoffModal";
import { createClient } from "../../lib/supabase/client";

interface TasksClientProps {
  userEmail: string;
  tenantId: string;
  hasClearCloseAI: boolean;
  initialTasks: any[];
  initialLeads: any[];
  teamMembers: any[];
}

function getDefaultDueDate(): string {
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
  tomorrow.setHours(9, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(
    tomorrow.getDate()
  )}T${pad(tomorrow.getHours())}:${pad(tomorrow.getMinutes())}`;
}

function isTrueOperDealOfferTask(task: any): boolean {
  const title = (task.title || "").trim().toLowerCase();
  if (title.startsWith("call ")) return false;
  return (
    Boolean(task.is_clearclose_handoff) &&
    (task.task_type === "OperDeal Handoff" ||
      task.task_type === "ClearClose AI Handoff")
  );
}

function getPlainReason(task: any): string {
  const stage = task.leads?.status;
  if (isTrueOperDealOfferTask(task)) {
    return "Offer-ready lead queued for contract drafting in OperDeal.";
  }
  if (task.task_type === "Showing") {
    return stage
      ? `Prepare tour logistics while lead is in ${stage}.`
      : "Confirm showing time, access instructions, and buyer agreement.";
  }
  if (task.task_type === "Offer Prep") {
    return "Verify financing, price, and terms before writing the offer.";
  }
  return stage
    ? `Keep momentum with this lead in ${stage}.`
    : "Scheduled follow-up reminder to prevent lead drop-off.";
}

export default function TasksClient({
  userEmail,
  tenantId,
  hasClearCloseAI,
  initialTasks,
  initialLeads,
  teamMembers,
}: TasksClientProps) {
  const supabase = useMemo(() => createClient(), []);
  const [tasks, setTasks] = useState<any[]>(initialTasks);
  const [leads, setLeads] = useState<any[]>(initialLeads);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterTab, setFilterTab] = useState<
    "Pending" | "All" | "Completed" | "OperDeal"
  >("Pending");

  // New Task Modal
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [newTask, setNewTask] = useState({
    title: "",
    task_type: "Follow-Up",
    priority: "Medium",
    due_date: getDefaultDueDate(),
    lead_id: "",
    assigned_to_email: userEmail,
  });

  // OperDeal Offer Handoff Modal
  const openLeads = useMemo(
    () => leads.filter((l) => l.status !== "Closed Deals"),
    [leads]
  );
  const [isHandoffModalOpen, setIsHandoffModalOpen] = useState(false);
  const [selectedHandoffLeadId, setSelectedHandoffLeadId] = useState(
    openLeads[0]?.id || ""
  );
  const [offerNotes, setOfferNotes] = useState("");
  const [isHandingOff, setIsHandingOff] = useState(false);
  const [handoffBanner, setHandoffBanner] = useState("");
  const [launchOperDealLead, setLaunchOperDealLead] = useState<any | null>(null);

  // Real-time Team Sync across all logged-in teammates in this tenant
  useEffect(() => {
    if (!tenantId) return;

    const channel = supabase
      .channel(`team-tasks-${tenantId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "tasks",
          filter: `tenant_id=eq.${tenantId}`,
        },
        async (payload) => {
          if (payload.eventType === "DELETE") {
            setTasks((prev) => prev.filter((t) => t.id !== payload.old.id));
          } else if (payload.eventType === "INSERT") {
            const { data } = await supabase
              .from("tasks")
              .select("*, leads(id, full_name, status, estimated_value)")
              .eq("id", payload.new.id)
              .single();
            if (data) {
              setTasks((prev) =>
                prev.some((t) => t.id === data.id) ? prev : [data, ...prev]
              );
            }
          } else if (payload.eventType === "UPDATE") {
            setTasks((prev) =>
              prev.map((t) =>
                t.id === payload.new.id ? { ...t, ...payload.new } : t
              )
            );
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [tenantId, supabase]);

  // Create regular task or follow-up reminder (enforces 1 open task per obligation + mandatory due date & owner)
  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");

    const cleanTitle = newTask.title.trim();
    if (!cleanTitle) {
      setFormError("Please enter a task description.");
      return;
    }
    if (!newTask.due_date) {
      setFormError("A due date and time is required.");
      return;
    }
    if (!newTask.assigned_to_email) {
      setFormError("Please assign an owner for this task.");
      return;
    }

    // Deduplication check: 1 open task per (lead + category) or (lead + same title)
    const duplicate = tasks.find((t) => {
      if (t.completed) return false;
      const sameLead = (t.lead_id || "") === (newTask.lead_id || "");
      const sameCategory =
        newTask.lead_id && t.task_type === newTask.task_type;
      const sameTitle =
        (t.title || "").trim().toLowerCase() === cleanTitle.toLowerCase();
      return sameLead && (sameCategory || sameTitle);
    });

    if (duplicate) {
      setFormError(
        `An open "${duplicate.task_type}" task already exists for this obligation ("${duplicate.title}"). Complete or update it instead of creating a duplicate.`
      );
      return;
    }

    setIsSaving(true);
    const isHandoffType = newTask.task_type === "OperDeal Handoff";

    const payload: Record<string, any> = {
      title: cleanTitle,
      task_type: newTask.task_type,
      priority: newTask.priority,
      due_date: new Date(newTask.due_date).toISOString(),
      lead_id: newTask.lead_id || null,
      assigned_to_email: newTask.assigned_to_email,
      created_by_email: userEmail,
      is_clearclose_handoff: isHandoffType,
    };
    if (tenantId) payload.tenant_id = tenantId;

    const { data, error } = await supabase
      .from("tasks")
      .insert([payload])
      .select("*, leads(id, full_name, status, estimated_value)")
      .single();

    setIsSaving(false);

    if (error) {
      setFormError(error.message);
      return;
    }

    if (data) {
      setTasks((prev) =>
        prev.some((t) => t.id === data.id) ? prev : [data, ...prev]
      );
      setNewTask({
        title: "",
        task_type: "Follow-Up",
        priority: "Medium",
        due_date: getDefaultDueDate(),
        lead_id: "",
        assigned_to_email: userEmail,
      });
      setIsAddModalOpen(false);
    }
  };

  // Toggle Task Completion (syncs across team)
  const handleToggleComplete = async (task: any) => {
    const nextCompleted = !task.completed;
    setTasks((prev) =>
      prev.map((t) =>
        t.id === task.id ? { ...t, completed: nextCompleted } : t
      )
    );
    await supabase
      .from("tasks")
      .update({ completed: nextCompleted })
      .eq("id", task.id);
  };

  // Delete Task (deletes across team)
  const handleDeleteTask = async (taskId: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    await supabase.from("tasks").delete().eq("id", taskId);
  };

  // Transition Lead Ready for Offer -> OperDeal
  const handleOperDealTransition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasClearCloseAI || !selectedHandoffLeadId) return;

    // Prevent duplicate open OperDeal handoff task for the same lead
    const existingHandoff = tasks.find(
      (t) =>
        !t.completed &&
        t.lead_id === selectedHandoffLeadId &&
        isTrueOperDealOfferTask(t)
    );
    if (existingHandoff) {
      setHandoffBanner(
        `An open OperDeal handoff task already exists for this lead ("${existingHandoff.title}").`
      );
      setIsHandoffModalOpen(false);
      return;
    }

    setIsHandingOff(true);
    const targetLead = leads.find((l) => l.id === selectedHandoffLeadId);

    await supabase
      .from("leads")
      .update({ status: "Fav Offers", tag: "OperDeal" })
      .eq("id", selectedHandoffLeadId);

    setLeads((prev) =>
      prev.map((l) =>
        l.id === selectedHandoffLeadId
          ? { ...l, status: "Fav Offers", tag: "OperDeal" }
          : l
      )
    );

    const taskTitle = `OperDeal Offer Package: ${targetLead?.full_name || "Lead"}${
      offerNotes.trim() ? ` — ${offerNotes.trim()}` : ""
    }`;

    const handoffPayload: Record<string, any> = {
      title: taskTitle,
      task_type: "OperDeal Handoff",
      priority: "High",
      due_date: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      lead_id: selectedHandoffLeadId,
      assigned_to_email: userEmail,
      created_by_email: userEmail,
      is_clearclose_handoff: true,
    };
    if (tenantId) handoffPayload.tenant_id = tenantId;

    const { data: createdTask } = await supabase
      .from("tasks")
      .insert([handoffPayload])
      .select("*, leads(id, full_name, status, estimated_value)")
      .single();

    setIsHandingOff(false);

    if (createdTask) {
      setTasks((prev) =>
        prev.some((t) => t.id === createdTask.id) ? prev : [createdTask, ...prev]
      );
      setHandoffBanner(
        `${targetLead?.full_name} moved to Fav Offers and queued for OperDeal.`
      );
      setOfferNotes("");
      setIsHandoffModalOpen(false);
    }
  };

  const filteredTasks = tasks.filter((task) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      task.title?.toLowerCase().includes(q) ||
      task.leads?.full_name?.toLowerCase().includes(q) ||
      task.assigned_to_email?.toLowerCase().includes(q);

    if (filterTab === "Pending") return matchesSearch && !task.completed;
    if (filterTab === "Completed") return matchesSearch && task.completed;
    if (filterTab === "OperDeal")
      return matchesSearch && isTrueOperDealOfferTask(task);
    return matchesSearch;
  });

  const pendingCount = tasks.filter((t) => !t.completed).length;

  return (
    <AppShell
      userEmail={userEmail}
      notificationCount={pendingCount}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search team tasks, leads, or assignees..."
    >
      {/* Header & Action Buttons */}
      <div className="flex flex-wrap justify-between items-center gap-4 mb-6">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold">Team Tasks &amp; Follow-Ups</h1>
            <span className="bg-green-500/15 border border-green-500/30 text-green-400 text-[11px] px-2.5 py-0.5 rounded-full">
              {pendingCount} Open
            </span>
          </div>
          <p className="text-sm text-gray-400 mt-0.5">
            1 task per obligation with required due dates, owners, and auto-close on Closed Deals
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setIsHandoffModalOpen(true)}
            className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors cursor-pointer"
          >
            <Sparkles size={16} className="text-white" />
            <span>Offer Ready → OperDeal</span>
          </button>

          <button
            onClick={() => {
              setFormError("");
              setNewTask((prev) => ({
                ...prev,
                due_date: prev.due_date || getDefaultDueDate(),
              }));
              setIsAddModalOpen(true);
            }}
            className="flex items-center gap-2 bg-green-600 hover:bg-green-500 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors cursor-pointer"
          >
            <Plus size={16} />
            <span>New Task</span>
          </button>
        </div>
      </div>

      {/* Handoff Confirmation Banner */}
      {handoffBanner && (
        <div className="bg-indigo-600 border border-indigo-500 text-white text-sm px-4 py-3 rounded-xl mb-6 flex items-center justify-between shadow-sm">
          <div className="flex items-center gap-2">
            <Sparkles size={16} className="text-white shrink-0" />
            <span>{handoffBanner}</span>
          </div>
          <button
            onClick={() => setHandoffBanner("")}
            className="text-indigo-100 hover:text-white cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex gap-2 mb-6">
        {(["Pending", "All", "Completed", "OperDeal"] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setFilterTab(tab)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              filterTab === tab
                ? "bg-green-600 text-white"
                : "bg-[#24282B] text-gray-400 hover:text-white border border-gray-800"
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Team Task List */}
      <div className="space-y-3">
        {filteredTasks.length === 0 ? (
          <div className="bg-[#24282B] border border-dashed border-gray-800 rounded-xl p-10 text-center text-gray-500 text-sm">
            No tasks in this view. Click <strong>New Task</strong> to schedule a follow-up.
          </div>
        ) : (
          filteredTasks.map((task) => {
            const isOfferTask = isTrueOperDealOfferTask(task);
            const isOverdue =
              !task.completed &&
              task.due_date &&
              new Date(task.due_date) < new Date();
            return (
              <div
                key={task.id}
                className={`bg-[#24282B] border rounded-xl p-4 flex items-center justify-between gap-4 transition-colors ${
                  isOfferTask
                    ? "border-indigo-500/40"
                    : isOverdue
                    ? "border-red-500/40"
                    : "border-gray-800 hover:border-gray-700"
                }`}
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <button
                    onClick={() => handleToggleComplete(task)}
                    className="mt-0.5 text-gray-400 hover:text-green-400 transition-colors cursor-pointer shrink-0"
                    title={task.completed ? "Reopen task" : "Mark complete"}
                  >
                    {task.completed ? (
                      <CheckCircle2 size={20} className="text-green-500" />
                    ) : (
                      <Circle size={20} />
                    )}
                  </button>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-sm font-medium ${
                          task.completed
                            ? "line-through text-gray-500"
                            : "text-white"
                        }`}
                      >
                        {task.title}
                      </span>

                      {isOfferTask && (
                        <span className="inline-flex items-center gap-1 bg-indigo-600 text-white text-[10px] px-2 py-0.5 rounded font-semibold">
                          <Sparkles size={10} /> Offer Ready
                        </span>
                      )}

                      <span
                        className={`text-[10px] px-2 py-0.5 rounded ${
                          task.priority === "High"
                            ? "bg-red-500/20 text-red-400"
                            : task.priority === "Low"
                            ? "bg-gray-800 text-gray-400"
                            : "bg-yellow-500/20 text-yellow-400"
                        }`}
                      >
                        {task.priority}
                      </span>
                    </div>

                    <p className="text-xs text-gray-400 mt-1">
                      {getPlainReason(task)}
                    </p>

                    <div className="flex flex-wrap items-center gap-4 text-xs text-gray-400 mt-2">
                      <span className="bg-[#111315] px-2 py-0.5 rounded border border-gray-800">
                        {task.task_type}
                      </span>

                      {task.leads?.full_name && (
                        <span className="text-green-400 font-medium">
                          Lead: {task.leads.full_name}
                        </span>
                      )}

                      <span className="flex items-center gap-1">
                        <UserCheck size={12} />
                        Owner:{" "}
                        {(task.assigned_to_email || userEmail).split("@")[0]}
                      </span>

                      {task.due_date && (
                        <span
                          className={`flex items-center gap-1 ${
                            isOverdue ? "text-red-400 font-medium" : ""
                          }`}
                        >
                          <Calendar size={12} />
                          {new Date(task.due_date).toLocaleString([], {
                            month: "short",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                          {isOverdue && " (Overdue)"}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {isOfferTask && task.leads && (
                    <button
                      type="button"
                      onClick={() => setLaunchOperDealLead(task.leads)}
                      className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                    >
                      <ExternalLink size={13} />
                      <span>Launch in OperDeal</span>
                    </button>
                  )}

                  <button
                    onClick={() => handleDeleteTask(task.id)}
                    className="text-gray-500 hover:text-red-400 p-2 rounded-lg transition-colors cursor-pointer"
                    title="Delete across team"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Modal 1: Add Task */}
      {isAddModalOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-[#24282B] border border-gray-700 rounded-xl w-full max-w-md p-6">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-semibold">New Team Task</h3>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            {formError && (
              <div className="mb-4 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs flex items-start gap-2">
                <AlertCircle size={15} className="shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleAddTask} className="space-y-4">
              <div>
                <label className="block text-xs text-gray-400 mb-1">
                  Task Description *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Call Elena about Saturday tour feedback"
                  value={newTask.title}
                  onChange={(e) =>
                    setNewTask({ ...newTask, title: e.target.value })
                  }
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Category
                  </label>
                  <select
                    value={newTask.task_type}
                    onChange={(e) =>
                      setNewTask({ ...newTask, task_type: e.target.value })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  >
                    <option value="Follow-Up">Follow-Up</option>
                    <option value="Showing">Property Showing</option>
                    <option value="Offer Prep">Offer Prep</option>
                    {hasClearCloseAI && (
                      <option value="OperDeal Handoff">OperDeal Handoff</option>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Priority
                  </label>
                  <select
                    value={newTask.priority}
                    onChange={(e) =>
                      setNewTask({ ...newTask, priority: e.target.value })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Related Lead
                  </label>
                  <select
                    value={newTask.lead_id}
                    onChange={(e) =>
                      setNewTask({ ...newTask, lead_id: e.target.value })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  >
                    <option value="">-- None --</option>
                    {openLeads.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.full_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Owner *
                  </label>
                  <select
                    required
                    value={newTask.assigned_to_email}
                    onChange={(e) =>
                      setNewTask({
                        ...newTask,
                        assigned_to_email: e.target.value,
                      })
                    }
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                  >
                    {teamMembers.length > 0 ? (
                      teamMembers.map((m) => (
                        <option key={m.id} value={m.email}>
                          {m.email.split("@")[0]}
                        </option>
                      ))
                    ) : (
                      <option value={userEmail}>
                        {userEmail.split("@")[0]}
                      </option>
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs text-gray-400 mb-1">
                  Due Date &amp; Time *
                </label>
                <input
                  type="datetime-local"
                  required
                  value={newTask.due_date}
                  onChange={(e) =>
                    setNewTask({ ...newTask, due_date: e.target.value })
                  }
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 text-sm text-gray-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="bg-green-600 hover:bg-green-500 text-white text-sm font-medium px-4 py-2 rounded-lg cursor-pointer"
                >
                  {isSaving ? "Saving..." : "Save Task"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Transition Lead to OperDeal */}
      {isHandoffModalOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-[#24282B] border border-indigo-500/40 rounded-xl w-full max-w-md p-6 shadow-2xl">
            <div className="flex justify-between items-center mb-4">
              <div className="flex items-center gap-2">
                <Sparkles size={18} className="text-indigo-400" />
                <h3 className="text-lg font-semibold">OperDeal Offer Handoff</h3>
              </div>
              <button
                onClick={() => setIsHandoffModalOpen(false)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            {!hasClearCloseAI ? (
              <div className="space-y-4">
                <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-lg p-4 flex items-start gap-3">
                  <Lock
                    size={18}
                    className="text-yellow-400 shrink-0 mt-0.5"
                  />
                  <div className="text-xs text-gray-300 space-y-1">
                    <p className="font-semibold text-yellow-300">
                      Both Paid Apps Required
                    </p>
                    <p>
                      Handing off offer-ready leads to OperDeal requires an active
                      OperReach and OperDeal subscription on this workspace.
                    </p>
                  </div>
                </div>
                <div className="flex justify-end gap-3">
                  <button
                    onClick={() => setIsHandoffModalOpen(false)}
                    className="px-4 py-2 text-sm text-gray-400 hover:text-white cursor-pointer"
                  >
                    Close
                  </button>
                  <Link
                    href="/settings"
                    onClick={() => setIsHandoffModalOpen(false)}
                    className="bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium px-4 py-2 rounded-lg"
                  >
                    Manage in Settings →
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={handleOperDealTransition} className="space-y-4">
                <p className="text-xs text-gray-400">
                  Select an offer-ready lead. OperReach will move them to{" "}
                  <strong className="text-white">Fav Offers</strong> and create a
                  shared offer-prep task for your team.
                </p>

                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Select Offer-Ready Lead *
                  </label>
                  <select
                    required
                    value={selectedHandoffLeadId}
                    onChange={(e) => setSelectedHandoffLeadId(e.target.value)}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-indigo-500"
                  >
                    {openLeads.map((lead) => (
                      <option key={lead.id} value={lead.id}>
                        {lead.full_name} ({lead.status} — $
                        {Number(lead.estimated_value || 0).toLocaleString()})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Offer Details / Property Address (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. $875k offer on 1245 Maple Ave, 21-day close"
                    value={offerNotes}
                    onChange={(e) => setOfferNotes(e.target.value)}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsHandoffModalOpen(false)}
                    className="px-4 py-2 text-sm text-gray-400 hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isHandingOff}
                    className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium px-4 py-2 rounded-lg cursor-pointer"
                  >
                    <span>
                      {isHandingOff ? "Transitioning..." : "Queue for OperDeal"}
                    </span>
                    <ArrowRight size={15} />
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Launch Pre-Filled Offer in OperDeal Modal */}
      <OperDealHandoffModal
        lead={launchOperDealLead}
        hasBothApps={hasClearCloseAI}
        onClose={() => setLaunchOperDealLead(null)}
      />
    </AppShell>
  );
}
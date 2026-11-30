"use client";

import { useState } from "react";
import {
  Plus,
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
  CalendarCheck,
  FileCheck2,
} from "lucide-react";
import AppShell from "../../components/AppShell";
import { createClient } from "../../lib/supabase/client";
import LeadCaptureWidget from "@/components/LeadCaptureWidget";
import { sendLeadToOperDeal } from "@/utils/operdealHandoff";

const STAGES = ["All", "New Leads", "Contacted", "Property Tours", "Fav Offers", "Closed Deals"];
const EDIT_STAGES = ["New Leads", "Contacted", "Property Tours", "Fav Offers", "Closed Deals"];
const OPERDEAL_URL = process.env.NEXT_PUBLIC_OPERDEAL_URL || "https://operdeal.com";

interface LeadMessage {
  id: string;
  created_at: string;
  lead_id: string;
  direction: "INBOUND" | "OUTBOUND";
  body: string;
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
  const supabase = createClient();
  const [leads, setLeads] = useState(initialLeads);
  const [searchQuery, setSearchQuery] = useState("");
  const [stageFilter, setStageFilter] = useState("All");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [showCaptureModal, setShowCaptureModal] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // SMS History Modal state
  const [smsLead, setSmsLead] = useState<any | null>(null);
  const [smsMessages, setSmsMessages] = useState<LeadMessage[]>([]);
  const [loadingSms, setLoadingSms] = useState(false);
const [smsDraft, setSmsDraft] = useState("");
const [sendingSms, setSendingSms] = useState(false);
const [smsError, setSmsError] = useState("");

const handleSendSms = async (e: React.FormEvent) => {
  e.preventDefault();
  if (!smsLead?.phone || !smsDraft.trim()) return;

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
      setSmsMessages((prev) => [...prev, data.message]);
    }
    setSmsDraft("");
  } catch (err: any) {
    setSmsError(err.message || "Could not send message.");
  } finally {
    setSendingSms(false);
  }
};
const [sendingTourPrepId, setSendingTourPrepId] = useState<string | null>(null);

const handleSendTourPrep = async (lead: any) => {
  setSendingTourPrepId(lead.id);
  try {
    const res = await fetch("/api/leads/tour-prep", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ leadId: lead.id }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to send Tour Prep");
    setLeads((prev: any[]) =>
      prev.map((l) =>
        l.id === lead.id
          ? { ...l, status: "Property Tours", tour_prep_sent_at: data.tour_prep_sent_at }
          : l
      )
    );
    alert(`Tour Prep sent via ${data.sentChannels?.join(" & ") || "log"}!`);
  } catch (err: any) {
    alert(err.message || "Could not send Tour Prep.");
  } finally {
    setSendingTourPrepId(null);
  }
};

const handleToggleAgreement = async (lead: any) => {
  const nextVal = !Boolean(lead.agreement_signed);
  setLeads((prev: any[]) =>
    prev.map((l) => (l.id === lead.id ? { ...l, agreement_signed: nextVal } : l))
  );
  await fetch("/api/leads/tour-prep", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ leadId: lead.id, agreementSigned: nextVal }),
  });
};
  const [newLead, setNewLead] = useState({
    full_name: "",
    email: "",
    phone: "",
    estimated_value: "",
    status: "New Leads",
    tag: "New",
  });

  const refreshLeads = async () => {
    const { data } = await supabase
      .from("leads")
      .select("*")
      .order("created_at", { ascending: false });
    if (data) setLeads(data);
  };

  const handleOpenSms = async (lead: any) => {
    setSmsLead(lead);
    setLoadingSms(true);
    const { data } = await supabase
      .from("lead_messages")
      .select("*")
      .eq("lead_id", lead.id)
      .order("created_at", { ascending: true });
    setSmsMessages((data as LeadMessage[]) || []);
    setLoadingSms(false);
  };

  const handleSendToOperDeal = (lead: any) => {
    if (!hasOperDealSubscription) {
      window.open(`${OPERDEAL_URL}/?action=upgrade&from=operreach`, "_blank", "noopener,noreferrer");
      return;
    }

    sendLeadToOperDeal({
      id: lead.id,
      name: lead.full_name || lead.name || "Lead",
      email: lead.email,
      phone: lead.phone,
      intent: lead.intent || "BUYER",
      location: lead.location || "",
      price_range: lead.price_range || (lead.estimated_value ? String(lead.estimated_value) : ""),
      financing: lead.financing || "",
      motivation: lead.motivation || "",
      timeline: lead.timeline || "",
    });
  };

  const handleAddLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLead.full_name.trim()) return;
    setIsSaving(true);

    const { data, error } = await supabase
      .from("leads")
      .insert([
        {
          full_name: newLead.full_name.trim(),
          email: newLead.email.trim() || null,
          phone: newLead.phone.trim() || null,
          estimated_value: Number(newLead.estimated_value) || 0,
          status: newLead.status,
          tag: newLead.tag.trim() || "New",
        },
      ])
      .select()
      .single();

    setIsSaving(false);
    if (!error && data) {
      setLeads((prev) => [data, ...prev]);
      setNewLead({
        full_name: "",
        email: "",
        phone: "",
        estimated_value: "",
        status: "New Leads",
        tag: "New",
      });
      setIsModalOpen(false);
    }
  };

  const handleStageChange = async (id: string, status: string) => {
    setLeads((prev) => prev.map((l) => (l.id === id ? { ...l, status } : l)));
    await supabase.from("leads").update({ status }).eq("id", id);
  };

  const handleDelete = async (id: string) => {
    setLeads((prev) => prev.filter((l) => l.id !== id));
    await supabase.from("leads").delete().eq("id", id);
  };

  const renderTierBadge = (tier?: string, score?: number) => {
    if (!tier && score == null) {
      return <span className="text-xs text-gray-500">—</span>;
    }
    const label = score != null ? `${tier || "SCORE"} (${score})` : tier;
    if (tier === "HOT") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-500/20 text-rose-300 border border-rose-500/40">
          <Flame size={12} /> {label}
        </span>
      );
    }
    if (tier === "WARM") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/40">
          <ThermometerSun size={12} /> {label}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sky-500/20 text-sky-300 border border-sky-500/40">
        <Snowflake size={12} /> {label}
      </span>
    );
  };

  const filtered = leads.filter((l) => {
    const displayName = (l.full_name || l.name || "").toLowerCase();
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      displayName.includes(q) ||
      l.email?.toLowerCase().includes(q) ||
      l.tag?.toLowerCase().includes(q) ||
      l.location?.toLowerCase().includes(q);
    const matchesStage = stageFilter === "All" || l.status === stageFilter;
    return matchesSearch && matchesStage;
  });

  return (
    <AppShell
      userEmail={userEmail}
      notificationCount={leads.length}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search leads by name, email, area, or tag..."
    >
      <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-semibold">Leads Directory</h1>
          <p className="text-sm text-gray-400">
            Instant intent scoring, speed-to-lead SMS, and one-click OperDeal handoff
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowCaptureModal(true)}
            className="flex items-center gap-2 bg-rose-600 hover:bg-rose-500 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors cursor-pointer"
          >
            <Sparkles size={16} />
            <span>Test Capture Widget</span>
          </button>
          <button
            onClick={() => setIsModalOpen(true)}
            className="flex items-center gap-2 bg-green-600 hover:bg-green-500 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors cursor-pointer"
          >
            <Plus size={16} />
            <span>Add Lead</span>
          </button>
        </div>
      </div>

      {/* Stage Filter Pills */}
      <div className="flex gap-2 mb-6 overflow-x-auto pb-1">
        {STAGES.map((stage) => (
          <button
            key={stage}
            onClick={() => setStageFilter(stage)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              stageFilter === stage
                ? "bg-green-600 text-white"
                : "bg-[#24282B] text-gray-400 hover:text-white border border-gray-800"
            }`}
          >
            {stage}
          </button>
        ))}
      </div>

      {/* Leads Table */}
      <div className="bg-[#24282B] rounded-xl border border-gray-800 overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-gray-800 text-xs text-gray-400 uppercase">
              <th className="py-3.5 px-6">Lead Name</th>
              <th className="py-3.5 px-6">Contact</th>
              <th className="py-3.5 px-6">Intent Score</th>
              <th className="py-3.5 px-6">Est. Value</th>
              <th className="py-3.5 px-6">Pipeline Stage</th>
              <th className="py-3.5 px-6 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-800 text-sm">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-gray-500">
                  No leads match your current filter.
                </td>
              </tr>
            ) : (
              filtered.map((lead) => {
                const displayName = lead.full_name || lead.name || "Unnamed Lead";
                const valueDisplay = lead.price_range
                  ? lead.price_range
                  : `$${Number(lead.estimated_value || 0).toLocaleString()}`;

                return (
                  <tr key={lead.id} className="hover:bg-[#2A2E32]/60 transition-colors">
                    <td className="py-4 px-6">
                      <div className="font-medium text-white">{displayName}</div>
                      {lead.location && (
                        <div className="text-xs text-gray-400 mt-0.5">{lead.location}</div>
                      )}
                    </td>
                    <td className="py-4 px-6 text-xs text-gray-400 space-y-1">
                      {lead.email && (
                        <div className="flex items-center gap-1.5">
                          <Mail size={12} /> {lead.email}
                        </div>
                      )}
                      {lead.phone && (
                        <div className="flex items-center gap-1.5">
                          <Phone size={12} /> {lead.phone}
                        </div>
                      )}
                    </td>
                    <td className="py-4 px-6">
                      {renderTierBadge(lead.tier, lead.score)}
                    </td>
                    <td className="py-4 px-6 text-green-400 font-medium">{valueDisplay}</td>
                    <td className="py-4 px-6">
                      <select
                        value={lead.status || "New Leads"}
                        onChange={(e) => handleStageChange(lead.id, e.target.value)}
                        className="bg-[#111315] text-gray-200 text-xs border border-gray-700 rounded-lg px-2.5 py-1.5 outline-none focus:border-green-500 cursor-pointer"
                      >
                        {EDIT_STAGES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-4 px-6 text-right">
                      <div className="inline-flex items-center justify-end gap-2">
                        <button
                          onClick={() => handleOpenSms(lead)}
                          className="text-sky-400 hover:text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 transition cursor-pointer"
                          title="View SMS History"
                        >
                          <MessageSquare size={13} />
                          <span>SMS</span>
                        </button>

                        <button
                          onClick={() => handleSendToOperDeal(lead)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition cursor-pointer ${
                            hasOperDealSubscription
                              ? "bg-emerald-600 hover:bg-emerald-500 text-white"
                              : "bg-[#111315] hover:bg-gray-800 text-amber-300 border border-amber-500/40"
                          }`}
                          title={
                            hasOperDealSubscription
                              ? "Send lead to OperDeal"
                              : "Upgrade to send leads to OperDeal"
                          }
                        >
                          {hasOperDealSubscription ? (
                            <>
                              <ExternalLink size={13} />
                              <span>OperDeal</span>
                            </>
                          ) : (
                            <>
                              <Lock size={13} />
                              <span>Upgrade</span>
                            </>
                          )}
                        </button>
<button
  onClick={() => handleSendTourPrep(lead)}
  disabled={sendingTourPrepId === lead.id}
  title="Send Google Calendar Booking Link + Touring Agreement"
  className="px-2.5 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/30 text-indigo-300 text-xs font-medium inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-50"
>
  <CalendarCheck size={13} />
  <span>{sendingTourPrepId === lead.id ? "Sending..." : lead.tour_prep_sent_at ? "Resend Tour" : "Tour Prep"}</span>
</button>

<button
  onClick={() => handleToggleAgreement(lead)}
  title="Toggle Buyer Touring Agreement Signed"
  className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1 transition cursor-pointer ${
    lead.agreement_signed
      ? "bg-emerald-600/20 border-emerald-500/40 text-emerald-300"
      : "bg-gray-800/60 border-gray-700 text-gray-400 hover:text-white"
  }`}
>
  <FileCheck2 size={13} />
  <span>{lead.agreement_signed ? "Signed" : "Unsigned"}</span>
</button>
                        <button
                          onClick={() => handleDelete(lead.id)}
                          className="text-gray-500 hover:text-red-400 p-1.5 rounded transition-colors cursor-pointer"
                          title="Delete lead"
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

      {/* Add Lead Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-[#24282B] border border-gray-700 rounded-xl w-full max-w-md p-6">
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
              <input
                type="text"
                required
                placeholder="Full Name *"
                value={newLead.full_name}
                onChange={(e) => setNewLead({ ...newLead, full_name: e.target.value })}
                className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="email"
                  placeholder="Email"
                  value={newLead.email}
                  onChange={(e) => setNewLead({ ...newLead, email: e.target.value })}
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                />
                <input
                  type="text"
                  placeholder="Phone"
                  value={newLead.phone}
                  onChange={(e) => setNewLead({ ...newLead, phone: e.target.value })}
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  placeholder="Est. Value ($)"
                  value={newLead.estimated_value}
                  onChange={(e) => setNewLead({ ...newLead, estimated_value: e.target.value })}
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                />
                <input
                  type="text"
                  placeholder="Tag (Hot, Buyer)"
                  value={newLead.tag}
                  onChange={(e) => setNewLead({ ...newLead, tag: e.target.value })}
                  className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
                />
              </div>
              <select
                value={newLead.status}
                onChange={(e) => setNewLead({ ...newLead, status: e.target.value })}
                className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500"
              >
                {EDIT_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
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

      {/* Two-Way SMS History Modal */}
      {smsLead && (
        <div
          className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center z-50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSmsLead(null);
          }}
        >
          <div className="bg-[#24282B] border border-gray-700 rounded-xl w-full max-w-lg p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-800 pb-3">
              <div>
                <h3 className="text-base font-semibold text-white">
                  SMS History — {smsLead.full_name || smsLead.name}
                </h3>
                <p className="text-xs text-gray-400">{smsLead.phone || "No phone on file"}</p>
              </div>
              <button
                onClick={() => setSmsLead(null)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {loadingSms ? (
              <p className="text-xs text-gray-400 text-center py-6">Loading messages...</p>
            ) : smsMessages.length === 0 ? (
              <p className="text-xs text-gray-500 text-center py-6">
                No SMS messages logged yet for this lead.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {smsMessages.map((msg) => {
                  const isInbound = msg.direction === "INBOUND";
                  return (
                    <div
                      key={msg.id}
                      className={`flex ${isInbound ? "justify-start" : "justify-end"}`}
                    >
                      <div
                        className={`max-w-[80%] rounded-xl px-3.5 py-2 text-xs leading-relaxed ${
                          isInbound
                            ? "bg-[#111315] text-gray-100"
                            : "bg-green-600 text-white"
                        }`}
                      >
                        <p>{msg.body}</p>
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
            {/* Manual SMS Reply Box */}
         <form
           onSubmit={handleSendSms}
           className="border-t border-gray-800 pt-3 space-y-2"
         >
           {smsError && (
             <p className="text-xs text-rose-400">{smsError}</p>
           )}
           <div className="flex items-center gap-2">
             <input
               type="text"
               value={smsDraft}
               onChange={(e) => setSmsDraft(e.target.value)}
               disabled={!smsLead.phone || sendingSms}
               placeholder={
                 smsLead.phone
                   ? `Text ${smsLead.full_name || smsLead.name}...`
                   : "No phone number on file"
               }
               className="flex-1 bg-[#111315] border border-gray-700 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-green-500 disabled:opacity-50"
             />
             <button
               type="submit"
               disabled={!smsLead.phone || !smsDraft.trim() || sendingSms}
               className="bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer"
             >
               <Send size={13} />
               <span>{sendingSms ? "Sending..." : "Send"}</span>
             </button>
           </div>
         </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
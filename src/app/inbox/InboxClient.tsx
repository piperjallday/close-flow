"use client";

import React, { useMemo, useState } from "react";
import AppShell from "@/components/AppShell";
import { MessageSquare, Send, Search, AlertCircle } from "lucide-react";

type Msg = {
  id: string;
  lead_id: string;
  direction: string;
  body: string;
  created_at: string;
};

type Thread = {
  leadId: string;
  fullName: string;
  phone: string;
  email: string;
  status: string;
  leadRole: string;
  location: string;
  tag: string;
  optedOut: boolean;
  lastMessage: string;
  lastDirection: string;
  lastAt: string;
  hasInbound: boolean;
  messages: Msg[];
};

function isStopOnly(body: string): boolean {
  return /^\s*(stop|unsubscribe|cancel|end|quit)\s*[.!]*$/i.test(body || "");
}

function isDncThread(t: Thread): boolean {
  const st = String(t.status || "").toLowerCase();
  return Boolean(
    t.optedOut ||
      st.includes("dnc") ||
      st.includes("archived") ||
      t.messages.some((m) => m.direction === "INBOUND" && isStopOnly(m.body))
  );
}

function fmtTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export default function InboxClient({
  userEmail,
  initialThreads,
}: {
  userEmail: string;
  initialThreads: Thread[];
}) {
  const [threads, setThreads] = useState<Thread[]>(initialThreads);
  const [selectedId, setSelectedId] = useState<string>(initialThreads[0]?.leadId || "");
  const [filter, setFilter] = useState<"needs_reply" | "inbound" | "all">("inbound");
  const [hideStops, setHideStops] = useState(true);
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const visibleThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return threads.filter((t) => {
      if (hideStops && (isDncThread(t) || isStopOnly(t.lastMessage))) return false;
      if (filter === "needs_reply" && t.lastDirection !== "INBOUND") return false;
      if (filter === "inbound" && !t.hasInbound) return false;
      if (q) {
        const hay = `${t.fullName} ${t.phone} ${t.email} ${t.location} ${t.lastMessage}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [threads, filter, hideStops, search]);

  const activeThread = useMemo(
    () =>
      threads.find((t) => t.leadId === selectedId) ||
      visibleThreads[0] ||
      null,
    [threads, visibleThreads, selectedId]
  );

  const needsReplyCount = useMemo(
    () =>
      threads.filter((t) => t.lastDirection === "INBOUND" && (!hideStops || (!isDncThread(t) && !isStopOnly(t.lastMessage))))
        .length,
    [threads, hideStops]
  );

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !draft.trim() || sending) return;
    setSending(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/sms/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: activeThread.leadId,
          to: activeThread.phone,
          body: draft.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to send SMS.");

      const newMsg: Msg = {
        id: `local-${Date.now()}`,
        lead_id: activeThread.leadId,
        direction: "OUTBOUND",
        body: draft.trim(),
        created_at: new Date().toISOString(),
      };

      setThreads((prev) =>
        [
          ...prev.map((t) =>
            t.leadId === activeThread.leadId
              ? {
                  ...t,
                  lastMessage: newMsg.body,
                  lastDirection: "OUTBOUND",
                  lastAt: newMsg.created_at,
                  messages: [...t.messages, newMsg],
                }
              : t
          ),
        ].sort((a, b) => new Date(b.lastAt).getTime() - new Date(a.lastAt).getTime())
      );

      setDraft("");
      setFeedback({ type: "ok", text: "Reply sent!" });
      setTimeout(() => setFeedback(null), 3000);
    } catch (err: any) {
      setFeedback({ type: "err", text: err.message || "Error sending SMS." });
    } finally {
      setSending(false);
    }
  };

  return (
    <AppShell
      userEmail={userEmail}
      searchQuery={search}
      onSearchChange={setSearch}
      searchPlaceholder="Search SMS inbox by name, phone, address, or message..."
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-2xl font-semibold flex items-center gap-2">
            <MessageSquare className="w-6 h-6 text-emerald-400" />
            SMS Inbox
            {needsReplyCount > 0 && (
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                {needsReplyCount} Unanswered
              </span>
            )}
          </h1>
          <p className="text-sm text-gray-400">
            All active buyer &amp; seller text threads sorted by newest reply first
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setFilter("needs_reply")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
              filter === "needs_reply"
                ? "bg-emerald-600 text-white"
                : "bg-[#24282B] text-gray-400 hover:text-white border border-gray-800"
            }`}
          >
            Unanswered ({needsReplyCount})
          </button>
          <button
            onClick={() => setFilter("inbound")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
              filter === "inbound"
                ? "bg-emerald-600 text-white"
                : "bg-[#24282B] text-gray-400 hover:text-white border border-gray-800"
            }`}
          >
            All Replied
          </button>
          <button
            onClick={() => setFilter("all")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
              filter === "all"
                ? "bg-emerald-600 text-white"
                : "bg-[#24282B] text-gray-400 hover:text-white border border-gray-800"
            }`}
          >
            All Threads ({threads.length})
          </button>
          <label className="flex items-center gap-1.5 text-xs text-gray-400 ml-2 cursor-pointer">
            <input
              type="checkbox"
              checked={hideStops}
              onChange={(e) => setHideStops(e.target.checked)}
              className="accent-emerald-500"
            />
            Hide STOP / DNC
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[600px]">
        {/* Left thread list */}
        <div className="lg:col-span-4 bg-[#24282B] border border-gray-800 rounded-xl overflow-hidden flex flex-col max-h-[70vh]">
          <div className="p-3 border-b border-gray-800 relative">
            <Search className="w-4 h-4 text-gray-500 absolute left-5 top-5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter conversations..."
              className="w-full bg-[#1A1D1F] border border-gray-800 rounded-lg pl-8 pr-3 py-1.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-emerald-500"
            />
          </div>
          <div className="overflow-y-auto flex-1 divide-y divide-gray-800/80">
            {visibleThreads.length === 0 ? (
              <div className="p-6 text-center text-sm text-gray-500">
                No conversations match this filter.
              </div>
            ) : (
              visibleThreads.map((t) => {
                const isSelected = activeThread?.leadId === t.leadId;
                const needsReply = t.lastDirection === "INBOUND" && !isStopOnly(t.lastMessage);
                return (
                  <button
                    key={t.leadId}
                    onClick={() => setSelectedId(t.leadId)}
                    className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                      isSelected ? "bg-[#2F3438]" : "hover:bg-[#2A2E32]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-sm text-white truncate">
                        {t.fullName}
                      </span>
                      <span className="text-[11px] text-gray-500 shrink-0">
                        {fmtTime(t.lastAt)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 mt-1">
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-gray-800 text-gray-300">
                        {t.leadRole}
                      </span>
                      {needsReply && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-semibold">
                          Reply
                        </span>
                      )}
                      {t.optedOut && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300">
                          DNC
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-gray-400 mt-1.5 line-clamp-2">
                      {t.lastDirection === "OUTBOUND" ? "You: " : ""}
                      {t.lastMessage}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right active conversation */}
        <div className="lg:col-span-8 bg-[#24282B] border border-gray-800 rounded-xl flex flex-col max-h-[70vh]">
          {!activeThread ? (
            <div className="flex-1 flex items-center justify-center text-gray-500 text-sm p-8">
              Select a conversation on the left to read and reply.
            </div>
          ) : (
            <>
              <div className="p-4 border-b border-gray-800 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-white">{activeThread.fullName}</h2>
                  <p className="text-xs text-gray-400">
                    {activeThread.phone}
                    {activeThread.email ? ` • ${activeThread.email}` : ""}
                    {activeThread.location ? ` • ${activeThread.location}` : ""}
                  </p>
                </div>
                <span className="text-xs px-2.5 py-1 rounded-full bg-gray-800 text-gray-300">
                  {activeThread.status || "Active"}
                </span>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#1A1D1F]/50">
                {activeThread.messages.map((m) => {
                  const isIn = m.direction === "INBOUND";
                  return (
                    <div
                      key={m.id}
                      className={`flex ${isIn ? "justify-start" : "justify-end"}`}
                    >
                      <div
                        className={`max-w-[78%] rounded-xl px-3.5 py-2 text-sm ${
                          isIn
                            ? "bg-[#2C3136] text-white border border-gray-700"
                            : "bg-emerald-600/90 text-white"
                        }`}
                      >
                        <p className="whitespace-pre-wrap">{m.body}</p>
                        <div className="text-[10px] opacity-70 mt-1 text-right">
                          {fmtTime(m.created_at)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <form onSubmit={handleSend} className="p-3 border-t border-gray-800 space-y-2">
                {activeThread.optedOut && (
                  <div className="flex items-center gap-1.5 text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-1.5">
                    <AlertCircle className="w-3.5 h-3.5" />
                    This lead is marked opted-out / DNC. Only message them if they requested follow-up.
                  </div>
                )}
                <div className="flex gap-2">
                  <input
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={`Reply to ${activeThread.fullName}...`}
                    className="flex-1 bg-[#1A1D1F] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="submit"
                    disabled={sending || !draft.trim()}
                    className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg cursor-pointer transition-colors"
                  >
                    <Send className="w-4 h-4" />
                    {sending ? "Sending..." : "Send"}
                  </button>
                </div>
                {feedback && (
                  <p className={`text-xs ${feedback.type === "ok" ? "text-emerald-400" : "text-rose-400"}`}>
                    {feedback.text}
                  </p>
                )}
              </form>
            </>
          )}
        </div>
      </div>
    </AppShell>
  );
}
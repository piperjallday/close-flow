"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import {
  ScrollText,
  RefreshCw,
  MessageSquare,
  Mail,
  PhoneCall,
  CheckCircle2,
  Ban,
  Share2,
  ExternalLink,
} from "lucide-react";

interface ActivityLogRow {
  id: string;
  lead_id?: string | null;
  lead_name?: string | null;
  lead_phone?: string | null;
  category: string;
  title: string;
  detail?: string | null;
  status?: string;
  href?: string;
  created_at: string;
}

const FILTERS = [
  { key: "all", label: "All Activity" },
  { key: "sms", label: "SMS Sent & Replies" },
  { key: "email_outbound", label: "Emails Sent" },
  { key: "ai_call", label: "AI Voice Calls" },
  { key: "deal_congrats", label: "Deal Milestones" },
  { key: "dnc_optout", label: "Opt-Outs & DNC" },
];

export default function LogsClient({ userEmail }: { userEmail: string }) {
  const [logs, setLogs] = useState<ActivityLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const loadLogs = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/logs?limit=350", { cache: "no-store" });
      const data = await res.json();
      if (Array.isArray(data.logs)) {
        setLogs(data.logs);
      }
    } catch {}
    setLoading(false);
  };

  useEffect(() => {
    loadLogs();
  }, []);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return logs.filter((row) => {
      if (activeFilter === "sms" && !row.category.startsWith("sms")) return false;
      if (activeFilter !== "all" && activeFilter !== "sms" && row.category !== activeFilter) {
        return false;
      }
      if (!q) return true;
      return (
        String(row.lead_name || "").toLowerCase().includes(q) ||
        String(row.lead_phone || "").toLowerCase().includes(q) ||
        String(row.title || "").toLowerCase().includes(q) ||
        String(row.detail || "").toLowerCase().includes(q)
      );
    });
  }, [logs, searchQuery, activeFilter]);

  const badgeForCategory = (cat: string) => {
    if (cat === "sms_inbound") {
      return {
        label: "Inbound SMS",
        cls: "bg-sky-500/15 text-sky-300 border-sky-500/30",
        Icon: MessageSquare,
      };
    }
    if (cat === "sms_outbound") {
      return {
        label: "Outbound SMS",
        cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
        Icon: MessageSquare,
      };
    }
    if (cat === "email_outbound") { return { label: "Email Sent", cls: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30", Icon: Mail }; }
    if (cat === "deal_congrats") {
      return {
        label: "Deal SMS",
        cls: "bg-purple-500/15 text-purple-300 border-purple-500/30",
        Icon: CheckCircle2,
      };
    }
    if (cat === "ai_call") {
      return {
        label: "AI Call",
        cls: "bg-amber-500/15 text-amber-300 border-amber-500/30",
        Icon: PhoneCall,
      };
    }
    if (cat === "dnc_optout") {
      return {
        label: "Archived / DNC",
        cls: "bg-red-500/15 text-red-300 border-red-500/30",
        Icon: Ban,
      };
    }
    return {
      label: "Automation",
      cls: "bg-gray-500/15 text-gray-300 border-gray-500/30",
      Icon: Share2,
    };
  };

  return (
    <AppShell
      userEmail={userEmail}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search activity logs by lead name, phone, address, or SMS text..."
    >
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <div>
          <h1 className="text-2xl font-semibold flex items-center gap-2.5">
            <ScrollText size={22} className="text-emerald-400" />
            <span>Activity &amp; Outreach Logs</span>
          </h1>
          <p className="text-xs text-gray-400 mt-1">
            Live audit trail of automated &amp; manual SMS messages, AI calls, deal milestone alerts, and opt-outs. Auto-rotates the newest 1,000 events so storage stays lean.
          </p>
        </div>

        <button
          type="button"
          onClick={loadLogs}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#24282B] hover:bg-gray-800 border border-gray-700 text-xs font-semibold text-gray-200 cursor-pointer"
        >
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          <span>{loading ? "Refreshing..." : "Refresh Logs"}</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-4">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setActiveFilter(f.key)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer transition ${
              activeFilter === f.key
                ? "bg-emerald-600 border-emerald-500 text-white"
                : "bg-[#1A1D1F] border-gray-800 text-gray-300 hover:border-gray-600"
            }`}
          >
            {f.label}
          </button>
        ))}
        <span className="text-xs text-gray-400 ml-auto">
          Showing {filteredLogs.length} of {logs.length} recent events
        </span>
      </div>

      <div className="bg-[#1A1D1F] border border-gray-800 rounded-2xl overflow-hidden">
        {loading && logs.length === 0 ? (
          <div className="p-8 text-center text-xs text-gray-400">
            Loading workspace activity logs...
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="p-8 text-center text-xs text-gray-400">
            No matching activity logs found. Outbound texts, AI calls, and deal alerts appear here automatically as they fire.
          </div>
        ) : (
          <div className="divide-y divide-gray-800">
            {filteredLogs.map((row) => {
              const badge = badgeForCategory(row.category);
              const BadgeIcon = badge.Icon;
              const isExpanded = expandedId === row.id;
              return (
                <div
                  key={row.id}
                  onClick={() => setExpandedId(isExpanded ? null : row.id)}
                  className="p-4 hover:bg-white/[0.03] transition cursor-pointer"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border shrink-0 ${badge.cls}`}
                      >
                        <BadgeIcon size={12} />
                        <span>{badge.label}</span>
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-gray-100 flex flex-wrap items-center gap-2">
                          <span>{row.title}</span>
                          {row.lead_phone && (
                            <span className="text-xs font-normal text-gray-400">
                              ({row.lead_phone})
                            </span>
                          )}
                        </div>
                        {row.detail && (
                          <p
                            className={`text-xs text-gray-300 mt-1 whitespace-pre-line ${
                              isExpanded ? "" : "line-clamp-2"
                            }`}
                          >
                            {row.detail}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-[11px] text-gray-400">
                        {new Date(row.created_at).toLocaleString([], {
                          month: "short",
                          day: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                        })}
                      </span>
                      <Link
                        href={row.href || "/leads"}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#24282B] hover:bg-gray-700 border border-gray-700 text-[11px] font-semibold text-emerald-300"
                      >
                        <span>Open</span>
                        <ExternalLink size={11} />
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
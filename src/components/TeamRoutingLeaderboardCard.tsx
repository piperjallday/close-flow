"use client";

import { useEffect, useState } from "react";
import {
  Users,
  Timer,
  Trophy,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  AlertCircle,
} from "lucide-react";

export default function TeamRoutingLeaderboardCard({
  leads,
  onLeadsReassigned,
}: {
  leads: any[];
  onLeadsReassigned: (
    updates: Array<{
      id: string;
      assigned_to: string;
      assigned_agent_email: string;
      assigned_at: string;
    }>
  ) => void;
}) {
  const [members, setMembers] = useState<any[]>([]);
  const [roundRobin, setRoundRobin] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    fetch("/api/leads/assign")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data?.members)) setMembers(data.members);
        setRoundRobin(Boolean(data?.roundRobinEnabled));
      })
      .catch(() => {});
  }, []);

  const toggleRoundRobin = async () => {
    const nextVal = !roundRobin;
    setRoundRobin(nextVal);
    await fetch("/api/leads/assign", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roundRobinEnabled: nextVal }),
    });
  };

  const handleRotateOverdue = async () => {
    setRotating(true);
    setNotice("");
    try {
      const res = await fetch("/api/leads/assign", { method: "POST" });
      const data = await res.json();
      if (data?.updates?.length > 0) {
        onLeadsReassigned(data.updates);
        setNotice(`Reassigned ${data.reassignedCount} unclaimed lead(s) to next agent!`);
      } else {
        setNotice(data?.message || "No unclaimed overdue leads to rotate.");
      }
      setTimeout(() => setNotice(""), 4000);
    } finally {
      setRotating(false);
    }
  };

  const nowMs = Date.now();
  const overdueUnclaimedCount = leads.filter((l) => {
    if (l.status === "Closed Deals" || l.claimed_at) return false;
    const createdMs = l.created_at ? new Date(l.created_at).getTime() : nowMs;
    return nowMs - createdMs > 5 * 60 * 1000;
  }).length;

  // Build Speed-to-Lead Leaderboard
  const statsMap = new Map<
    string,
    { email: string; assigned: number; claimed: number; closed: number; totalRespMins: number; respSamples: number }
  >();

  for (const m of members) {
    statsMap.set(m.email, {
      email: m.email,
      assigned: 0,
      claimed: 0,
      closed: 0,
      totalRespMins: 0,
      respSamples: 0,
    });
  }

  for (const l of leads) {
    const email = l.assigned_agent_email;
    if (!email) continue;
    const row = statsMap.get(email) || {
      email,
      assigned: 0,
      claimed: 0,
      closed: 0,
      totalRespMins: 0,
      respSamples: 0,
    };
    row.assigned += 1;
    if (l.claimed_at) {
      row.claimed += 1;
      const baseTime = l.assigned_at || l.created_at;
      if (baseTime) {
        const mins = Math.max(
          1,
          Math.round(
            (new Date(l.claimed_at).getTime() - new Date(baseTime).getTime()) /
              60000
          )
        );
        row.totalRespMins += mins;
        row.respSamples += 1;
      }
    }
    if (l.status === "Closed Deals") row.closed += 1;
    statsMap.set(email, row);
  }

  const leaderboard = Array.from(statsMap.values()).sort((a, b) => {
    const aAvg = a.respSamples ? a.totalRespMins / a.respSamples : 9999;
    const bAvg = b.respSamples ? b.totalRespMins / b.respSamples : 9999;
    return b.closed - a.closed || aAvg - bAvg;
  });

  return (
    <div className="bg-[#24282B] border border-gray-800 rounded-xl p-5 mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="p-2 rounded-lg bg-purple-500/15 text-purple-400">
            <Users size={16} />
          </span>
          <div>
            <h2 className="text-sm font-bold text-white">
              Team Round-Robin Routing &amp; 5-Min Speed-to-Lead Accountability
            </h2>
            <p className="text-xs text-gray-400">
              Auto-assign new leads across agents and reassign leads left unclaimed past 5 minutes
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={toggleRoundRobin}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
              roundRobin
                ? "bg-green-500/15 border-green-500/40 text-green-400"
                : "bg-[#111315] border-gray-700 text-gray-400 hover:text-white"
            }`}
          >
            Round-Robin: {roundRobin ? "ON" : "OFF"}
          </button>

          {overdueUnclaimedCount > 0 && (
            <button
              type="button"
              onClick={handleRotateOverdue}
              disabled={rotating}
              className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-400 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw size={12} className={rotating ? "animate-spin" : ""} />
              <span>Rotate {overdueUnclaimedCount} Unclaimed (&gt;5m)</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="px-3 py-1.5 rounded-lg bg-[#111315] hover:bg-gray-800 border border-gray-700 text-xs text-gray-200 font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            <Trophy size={13} className="text-amber-400" />
            <span>{expanded ? "Hide Leaderboard" : "Team Leaderboard"}</span>
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      </div>

      {notice && (
        <div className="mt-3 text-xs text-green-400 flex items-center gap-1.5">
          <AlertCircle size={13} />
          <span>{notice}</span>
        </div>
      )}

      {expanded && (
        <div className="mt-4 border-t border-gray-800 pt-4 overflow-x-auto">
          {leaderboard.length === 0 ? (
            <p className="text-xs text-gray-400">
              Invite teammates in Settings to track agent response times and closed deals.
            </p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-gray-400 uppercase text-[10px] border-b border-gray-800">
                  <th className="pb-2 pr-4">Agent</th>
                  <th className="pb-2 px-3">Assigned</th>
                  <th className="pb-2 px-3">Claimed</th>
                  <th className="pb-2 px-3">Avg Speed-to-Lead</th>
                  <th className="pb-2 pl-3 text-right">Closed Deals</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/70">
                {leaderboard.map((row, idx) => {
                  const avgMins = row.respSamples
                    ? Math.round(row.totalRespMins / row.respSamples)
                    : null;
                  return (
                    <tr key={row.email} className="text-gray-200">
                      <td className="py-2.5 pr-4 font-semibold text-white">
                        #{idx + 1} {row.email}
                      </td>
                      <td className="py-2.5 px-3">{row.assigned}</td>
                      <td className="py-2.5 px-3 text-sky-400">{row.claimed}</td>
                      <td className="py-2.5 px-3">
                        {avgMins !== null ? (
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              avgMins <= 5 ? "text-green-400" : "text-amber-400"
                            }`}
                          >
                            <Timer size={12} />
                            {avgMins}m
                          </span>
                        ) : (
                          <span className="text-gray-500">Unclaimed</span>
                        )}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-bold text-green-400">
                        {row.closed}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
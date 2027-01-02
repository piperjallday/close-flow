"use client";

import { useMemo, useState } from "react";
import { BarChart, DonutChart } from "@tremor/react";
import {
  DollarSign,
  TrendingUp,
  CheckCircle2,
  Building2,
  PhoneCall,
  MessageSquare,
  CalendarCheck,
  Clock,
  Filter,
  Users,
  Eye,
} from "lucide-react";
import AppShell from "../../components/AppShell";

const STAGES = [
  "New Leads",
  "Contacted",
  "Property Tours",
  "Active Offers",
  "Closed Deals",
];

function formatDurationMinutes(minutes: number | null): string {
  if (minutes === null || !Number.isFinite(minutes)) return "—";
  if (minutes < 1) return "< 1 min";
  if (minutes < 60) return `${Math.round(minutes)} min`;
  const hrs = minutes / 60;
  if (hrs < 24) return `${hrs.toFixed(1)} hrs`;
  return `${(hrs / 24).toFixed(1)} days`;
}

export default function ReportsClient({
  userEmail,
  leads,
  listings,
  tasks,
  callLogs = [],
  leadMessages = [],
}: {
  userEmail: string;
  leads: any[];
  listings: any[];
  tasks: any[];
  callLogs?: any[];
  leadMessages?: any[];
}) {
  const [dateRange, setDateRange] = useState<"all" | "7d" | "30d" | "90d">("30d");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [agentFilter, setAgentFilter] = useState<string>("all");
  const [cohortFilter, setCohortFilter] = useState<"all" | "fresh_inbound" | "bulk_import">("all");

  const sourceOptions = useMemo(() => {
    const set = new Set<string>();
    for (const l of leads) {
      const src = String(l.source || l.added_via || "").trim();
      if (src) set.add(src);
    }
    return Array.from(set).sort();
  }, [leads]);

  const agentOptions = useMemo(() => {
    const set = new Set<string>();
    for (const l of leads) {
      const ag = String(l.assigned_agent_email || l.assigned_to || "").trim();
      if (ag) set.add(ag);
    }
    return Array.from(set).sort();
  }, [leads]);

  const filteredLeads = useMemo(() => {
    const nowMs = Date.now();
    const cutoffMs =
      dateRange === "7d"
        ? nowMs - 7 * 24 * 60 * 60 * 1000
        : dateRange === "30d"
        ? nowMs - 30 * 24 * 60 * 60 * 1000
        : dateRange === "90d"
        ? nowMs - 90 * 24 * 60 * 60 * 1000
        : 0;

    return leads.filter((l) => {
      if (cutoffMs > 0) {
        const createdMs = l.created_at ? new Date(l.created_at).getTime() : 0;
        const activeMs = l.last_activity_at
          ? new Date(l.last_activity_at).getTime()
          : l.last_contacted_at
          ? new Date(l.last_contacted_at).getTime()
          : 0;
        const latestMs = Math.max(
          Number.isFinite(createdMs) ? createdMs : 0,
          Number.isFinite(activeMs) ? activeMs : 0
        );
        if (latestMs > 0 && latestMs < cutoffMs) return false;
      }
      if (roleFilter !== "all") {
        const lr = String(l.lead_role || l.qualification_data?.asset_type || "Unclassified").toLowerCase();
        if (!lr.includes(roleFilter.toLowerCase())) return false;
      }
      if (sourceFilter !== "all") {
        const src = String(l.source || l.added_via || "").trim();
        if (src !== sourceFilter) return false;
      }
      if (agentFilter !== "all") {
        const ag = String(l.assigned_agent_email || l.assigned_to || "").trim();
        if (ag !== agentFilter) return false;
      }
      if (cohortFilter !== "all") {
        const hay = `${l.source || ""} ${l.added_via || ""} ${l.tag || ""}`.toLowerCase();
        const isBulk = /\b(csv|import|bulk|revival|cold|spreadsheet)\b/.test(hay);
        if (cohortFilter === "fresh_inbound" && isBulk) return false;
        if (cohortFilter === "bulk_import" && !isBulk) return false;
      }
      return true;
    });
  }, [leads, dateRange, roleFilter, sourceFilter, agentFilter, cohortFilter]);

  const funnel = useMemo(() => {
    const leadIdSet = new Set(filteredLeads.map((l) => l.id));
    const scopedCalls = callLogs.filter((c) => !c.lead_id || leadIdSet.has(c.lead_id));
    const scopedMsgs = leadMessages.filter((m) => leadIdSet.has(m.lead_id));

    const totalLeads = filteredLeads.length;
    const callsInitiated = scopedCalls.length;

    const voicemails = scopedCalls.filter(
      (c) =>
        c.status === "voicemail" ||
        /voicemail/i.test(String(c.outcome || ""))
    ).length;

    const noEngagement = scopedCalls.filter(
      (c) =>
        c.status === "no_engagement" ||
        /no engagement|missed \/ silent/i.test(String(c.outcome || ""))
    ).length;

    const meaningfulConversations = scopedCalls.filter((c) => {
      const st = String(c.status || "");
      const out = String(c.outcome || "");
      if (["voicemail", "failed", "spam", "no_engagement", "ringing"].includes(st)) {
        return false;
      }
      if (/no engagement|missed \/ silent|voicemail|spam|bad number/i.test(out)) {
        return false;
      }
      if (st === "transferred") return true;
      return Number(c.duration_seconds || 0) >= 20 || /tour|appointment|offer|inquiry|transfer/i.test(out);
    }).length;

    const answered = meaningfulConversations + noEngagement;

    const smsOutbound = scopedMsgs.filter(
      (m) => m.direction === "OUTBOUND" && !String(m.body || "").startsWith("[Connected Gmail")
    ).length;

    const inboundMsgRows = scopedMsgs.filter(
      (m) =>
        String(m.direction || "").toUpperCase() === "INBOUND" &&
        !String(m.body || "").startsWith("[Link Opened]")
    );
    const leadsWithMsgTableInbound = new Set(inboundMsgRows.map((m) => m.lead_id));
    let historyFallbackInbound = 0;
    for (const l of filteredLeads) {
      if (leadsWithMsgTableInbound.has(l.id)) continue;
      const hist = Array.isArray(l.conversation_history) ? l.conversation_history : [];
      const userTurns = hist.filter((h: any) => h?.role === "user").length;
      if (userTurns > 0) historyFallbackInbound += userTurns;
    }
    const smsInbound = inboundMsgRows.length + historyFallbackInbound;

    const photoLinksOpened = filteredLeads.filter(
      (l) => Boolean(l.qualification_data?.photos_link_opened)
    ).length;

    const qualifiedLeads = filteredLeads.filter((l) => {
      if (l.status === "Archived / DNC" || l.opted_out) return false;
      const score = Number(l.qualification_score ?? l.intent_score ?? 0);
      const stageQual = ["Property Tours", "Active Offers", "Fav Offers", "Closed Deals"].includes(
        String(l.status || "")
      );
      const outQual = /tour|appointment|offer|lender transfer|warm transfer/i.test(
        String(l.last_call_status || "")
      );
      return stageQual || outQual || score >= 65;
    }).length;

    const appointmentsBooked = filteredLeads.filter((l) => {
      const stageHit = ["Property Tours", "Active Offers", "Fav Offers", "Closed Deals"].includes(
        String(l.status || "")
      );
      const callHit = /tour requested|hot appointment|offer ready/i.test(
        String(l.last_call_status || "")
      );
      return stageHit || callHit;
    }).length;

    const trueConversionPct =
      totalLeads > 0 ? Number(((appointmentsBooked / totalLeads) * 100).toFixed(1)) : 0;

    // Average time to first contact (minutes)
    const firstTouchByLead = new Map<string, number>();
    for (const c of scopedCalls) {
      if (!c.lead_id || !c.created_at) continue;
      const t = new Date(c.created_at).getTime();
      if (!Number.isFinite(t)) continue;
      const prev = firstTouchByLead.get(c.lead_id);
      if (prev === undefined || t < prev) firstTouchByLead.set(c.lead_id, t);
    }
    for (const m of scopedMsgs) {
      if (!m.lead_id || m.direction !== "OUTBOUND" || !m.created_at) continue;
      const t = new Date(m.created_at).getTime();
      if (!Number.isFinite(t)) continue;
      const prev = firstTouchByLead.get(m.lead_id);
      if (prev === undefined || t < prev) firstTouchByLead.set(m.lead_id, t);
    }

    const deltasMin: number[] = [];
    for (const l of filteredLeads) {
      if (!l.created_at) continue;
      const createdMs = new Date(l.created_at).getTime();
      const touchMs =
        firstTouchByLead.get(l.id) ??
        (l.last_contacted_at ? new Date(l.last_contacted_at).getTime() : undefined);
      if (Number.isFinite(createdMs) && touchMs && touchMs >= createdMs) {
        const diffMin = (touchMs - createdMs) / 60000;
        if (diffMin <= 60 * 24 * 14) deltasMin.push(diffMin);
      }
    }
    const avgFirstContactMin =
      deltasMin.length > 0
        ? deltasMin.reduce((a, b) => a + b, 0) / deltasMin.length
        : null;

    const funnelChartData = [
      { stage: "Total Leads", Count: totalLeads },
      { stage: "Calls Initiated", Count: callsInitiated },
      { stage: "Answered", Count: answered },
      { stage: "Meaningful Conv.", Count: meaningfulConversations },
      { stage: "SMS Replies", Count: smsInbound },
      { stage: "Qualified", Count: qualifiedLeads },
      { stage: "Appointments", Count: appointmentsBooked },
    ];

    return {
      totalLeads,
      callsInitiated,
      answered,
      noEngagement,
      voicemails,
      meaningfulConversations,
      smsOutbound,
      smsInbound,
      photoLinksOpened,
      qualifiedLeads,
      appointmentsBooked,
      trueConversionPct,
      avgFirstContactMin,
      funnelChartData,
    };
  }, [filteredLeads, callLogs, leadMessages]);

  const totalPipelineValue = filteredLeads.reduce(
    (sum, l) => sum + Number(l.estimated_value || 0),
    0
  );

  const closedDeals = filteredLeads.filter((l) => l.status === "Closed Deals");
  const closedRevenue = closedDeals.reduce(
    (sum, l) => sum + Number(l.estimated_value || 0),
    0
  );

  const winRate =
    filteredLeads.length > 0
      ? Math.round((closedDeals.length / filteredLeads.length) * 100)
      : 0;

  const completedTasks = tasks.filter(
    (t) => Boolean(t.completed) || t.status === "Completed"
  ).length;
  const taskCompletionRate =
    tasks.length > 0 ? Math.round((completedTasks / tasks.length) * 100) : 0;

  const activeInventoryValue = listings
    .filter((item) => item.status !== "Sold")
    .reduce((sum, item) => sum + Number(item.price || 0), 0);

  const pipelineChartData = STAGES.map((stage) => {
    const stageLeads = filteredLeads.filter((l) =>
      stage === "Active Offers"
        ? l.status === "Active Offers" || l.status === "Fav Offers"
        : l.status === stage
    );
    return {
      stage,
      "Pipeline Value ($)": stageLeads.reduce(
        (sum, l) => sum + Number(l.estimated_value || 0),
        0
      ),
      "Lead Count": stageLeads.length,
    };
  });

  const listingStatusData = [
    {
      status: "For Sale",
      count: listings.filter((l) => l.status === "For Sale" || l.status === "Active").length,
    },
    {
      status: "Under Contract",
      count: listings.filter((l) => l.status === "Under Contract").length,
    },
    {
      status: "Sold",
      count: listings.filter((l) => l.status === "Sold").length,
    },
  ];

  const galleryStats = useMemo(() => {
    const inboundSet = new Set(
      leadMessages
        .filter((m) => String(m.direction || "").toUpperCase() === "INBOUND")
        .map((m) => m.lead_id)
    );
    const isBookedOrTour = (l: any) =>
      ["Property Tours", "Active Offers", "Closed Deals"].includes(String(l.status || "")) ||
      Boolean(l.qualification_data?.appointment_booked_at);

    const opened = filteredLeads.filter((l) => Boolean(l.qualification_data?.photos_link_opened));
    const unopened = filteredLeads.filter((l) => !l.qualification_data?.photos_link_opened);
    const repeatOpens = opened.filter((l) => Number(l.qualification_data?.photos_open_count || 0) >= 2);

    const openedReplied = opened.filter((l) => inboundSet.has(l.id)).length;
    const unopenedReplied = unopened.filter((l) => inboundSet.has(l.id)).length;

    const openedBooked = opened.filter(isBookedOrTour).length;
    const unopenedBooked = unopened.filter(isBookedOrTour).length;

    const pct = (num: number, den: number) => (den > 0 ? ((num / den) * 100).toFixed(1) : "0.0");

    return {
      total: filteredLeads.length,
      openedCount: opened.length,
      unopenedCount: unopened.length,
      repeatCount: repeatOpens.length,
      openRatePct: pct(opened.length, filteredLeads.length),
      openedReplyPct: pct(openedReplied, opened.length),
      unopenedReplyPct: pct(unopenedReplied, unopened.length),
      openedBookedPct: pct(openedBooked, opened.length),
      unopenedBookedPct: pct(unopenedBooked, unopened.length),
    };
  }, [filteredLeads, leadMessages]);


  // SMS reply / positive-reply / appointment rates by campaign, from the
  // bracketed send labels already stored in lead_messages (e.g.
  // "[Zip Drip Link-Click Follow-Up] ..."). A reply counts when a real
  // inbound text lands within 7 days after that campaign's send to the lead.
  // Positive = interest/timeline/tour language, excluding opt-outs and
  // plain negatives. No per-template IDs exist yet, so campaign label is
  // the finest honest grain.
  const smsCampaignStats = useMemo(() => {
    const leadById = new Map(filteredLeads.map((l: any) => [l.id, l]));
    const inboundByLead = new Map<string, { t: number; body: string }[]>();
    for (const m of leadMessages) {
      if (String(m.direction || "").toUpperCase() !== "INBOUND") continue;
      const body = String(m.body || "");
      if (body.startsWith("[Link Opened]")) continue;
      const t = new Date(m.created_at).getTime();
      if (!Number.isFinite(t)) continue;
      const arr = inboundByLead.get(m.lead_id) || [];
      arr.push({ t, body });
      inboundByLead.set(m.lead_id, arr);
    }
    const isPositive = (body: string) =>
      !/\b(stop|unsubscribe|not interested|no thanks|leave me alone)\b/i.test(body) &&
      /\b(yes|yeah|sure|interested|tour|visit|call me|price|location|space|bed|bath|buy|sell|value|timeline|month|week|favorite|like|love|send|details)\b/i.test(body);
    const isBooked = (l: any) =>
      ["Property Tours", "Active Offers", "Fav Offers", "Closed Deals"].includes(String(l?.status || "")) ||
      Boolean(l?.qualification_data?.appointment_booked_at);

    const byCampaign = new Map<string, { sent: number; leads: Set<string>; replied: Set<string>; positive: Set<string> }>();
    for (const m of leadMessages) {
      if (String(m.direction || "").toUpperCase() !== "OUTBOUND") continue;
      const body = String(m.body || "");
      if (body.startsWith("[Connected Gmail")) continue;
      if (!leadById.has(m.lead_id)) continue;
      const labelMatch = body.match(/^\[([^\]]+)\]/);
      const campaign = labelMatch ? labelMatch[1].trim() : "Direct / other SMS";
      const row = byCampaign.get(campaign) || { sent: 0, leads: new Set(), replied: new Set(), positive: new Set() };
      row.sent++;
      row.leads.add(m.lead_id);
      const sentMs = new Date(m.created_at).getTime();
      if (Number.isFinite(sentMs)) {
        for (const inb of inboundByLead.get(m.lead_id) || []) {
          if (inb.t > sentMs && inb.t - sentMs <= 7 * 24 * 3600 * 1000) {
            row.replied.add(m.lead_id);
            if (isPositive(inb.body)) row.positive.add(m.lead_id);
          }
        }
      }
      byCampaign.set(campaign, row);
    }
    const pct = (n: number, d: number) => (d > 0 ? ((n / d) * 100).toFixed(1) : "0.0");
    return Array.from(byCampaign.entries())
      .map(([campaign, r]) => {
        const booked = Array.from(r.leads).filter((id) => isBooked(leadById.get(id))).length;
        return {
          campaign,
          sent: r.sent,
          leads: r.leads.size,
          replyPct: pct(r.replied.size, r.leads.size),
          positivePct: pct(r.positive.size, r.leads.size),
          appointmentPct: pct(booked, r.leads.size),
        };
      })
      .sort((a, b) => b.sent - a.sent)
      .slice(0, 10);
  }, [filteredLeads, leadMessages]);

  return (    <AppShell userEmail={userEmail} searchPlaceholder="Executive reports...">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-semibold">Conversion Analytics &amp; Executive Reports</h1>
          <p className="text-sm text-gray-400">
            End-to-end lead conversion funnel, AI calling performance, SMS engagement, and brokerage revenue
          </p>
        </div>

        {/* Funnel Filters */}
        <div className="flex flex-wrap items-center gap-2 bg-[#24282B] border border-gray-800 rounded-xl p-2.5 text-xs">
          <span className="inline-flex items-center gap-1 text-gray-400 px-1.5 font-medium">
            <Filter size={13} /> Filters:
          </span>
          <select
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value as any)}
            className="bg-[#181B1D] border border-gray-700 rounded-lg px-2.5 py-1.5 text-gray-200 outline-none cursor-pointer"
          >
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            <option value="90d">Last 90 Days</option>
            <option value="all">All Time</option>
          </select>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="bg-[#181B1D] border border-gray-700 rounded-lg px-2.5 py-1.5 text-gray-200 outline-none cursor-pointer"
          >
            <option value="all">All Roles (Buyers &amp; Sellers)</option>
            <option value="buyer">Buyers</option>
            <option value="seller">Sellers</option>
            <option value="investor">Investors</option>
          </select>

          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="bg-[#181B1D] border border-gray-700 rounded-lg px-2.5 py-1.5 text-gray-200 outline-none cursor-pointer max-w-[190px]"
          >
            <option value="all">All Sources / Campaigns</option>
            {sourceOptions.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          {agentOptions.length > 0 && (
            <select
              value={agentFilter}
              onChange={(e) => setAgentFilter(e.target.value)}
              className="bg-[#181B1D] border border-gray-700 rounded-lg px-2.5 py-1.5 text-gray-200 outline-none cursor-pointer max-w-[180px]"
            >
              <option value="all">All Team Agents</option>
              {agentOptions.map((ag) => (
                <option key={ag} value={ag}>
                  {ag}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Conversion Funnel KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 mb-6">
        <div className="bg-[#24282B] border border-gray-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-gray-400 text-[11px] mb-1.5">
            <span>Total Leads</span>
            <Users size={14} className="text-sky-400" />
          </div>
          <div className="text-2xl font-bold text-white">{funnel.totalLeads}</div>
          <div className="text-[11px] text-gray-400 mt-1">
            {funnel.qualifiedLeads} qualified
          </div>
        </div>

        <div className="bg-[#24282B] border border-gray-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-gray-400 text-[11px] mb-1.5">
            <span>AI Calls Dialed</span>
            <PhoneCall size={14} className="text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-white">{funnel.callsInitiated}</div>
          <div className="text-[11px] text-gray-400 mt-1">
            {funnel.answered} ans &bull; {funnel.voicemails} VM &bull; {funnel.noEngagement} silent
          </div>
        </div>

        <div className="bg-[#24282B] border border-gray-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-gray-400 text-[11px] mb-1.5">
            <span>Live Conversations</span>
            <PhoneCall size={14} className="text-green-400" />
          </div>
          <div className="text-2xl font-bold text-white">{funnel.meaningfulConversations}</div>
          <div className="text-[11px] text-emerald-400 mt-1">
            Excludes silent &amp; VM
          </div>
        </div>

        <div className="bg-[#24282B] border border-gray-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-gray-400 text-[11px] mb-1.5">
            <span>SMS &amp; Photo Opens</span>
            <MessageSquare size={14} className="text-purple-400" />
          </div>
          <div className="text-2xl font-bold text-white">{funnel.smsInbound} replies</div>
          <div className="text-[11px] text-gray-400 mt-1 flex items-center gap-1">
            <span>{funnel.smsOutbound} sent</span> &bull;
            <Eye size={11} className="inline text-sky-400" />
            <span>{funnel.photoLinksOpened} photos</span>
          </div>
        </div>

        <div className="bg-[#24282B] border border-gray-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-gray-400 text-[11px] mb-1.5">
            <span>Appointments</span>
            <CalendarCheck size={14} className="text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-white">{funnel.appointmentsBooked}</div>
          <div className="text-[11px] text-amber-400 mt-1">
            {funnel.trueConversionPct}% of total leads
          </div>
        </div>

        <div className="bg-[#24282B] border border-gray-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-gray-400 text-[11px] mb-1.5">
            <span>Avg Speed-to-Lead</span>
            <Clock size={14} className="text-cyan-400" />
          </div>
          <div className="text-2xl font-bold text-white">
            {formatDurationMinutes(funnel.avgFirstContactMin)}
          </div>
          <div className="text-[11px] text-gray-400 mt-1">
            Time to first touch
          </div>
        </div>
      </div>

      {/* Lead-to-Appointment Funnel Chart */}
      <div className="bg-[#24282B] border border-gray-800 rounded-xl p-6 mb-8">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-lg font-medium">Lead-to-Appointment Conversion Funnel</h2>
            <p className="text-xs text-gray-400">
              True conversion rate ({funnel.trueConversionPct}%) calculated against total leads — silent calls and voicemails separated from live conversations
            </p>
          </div>
        </div>
        <div className="[&_text]:!fill-gray-200 [&_.recharts-cartesian-axis-tick-value]:!fill-gray-200 [&_.recharts-legend-item-text]:!text-gray-200">
          <BarChart
            className="h-64"
            data={funnel.funnelChartData}
            index="stage"
            categories={["Count"]}
            colors={["emerald"]}
            yAxisWidth={52}
            showGridLines={false}
          />
        </div>
      </div>

      {/* Gallery Engagement vs. Non-Open Conversion Tile */}
      <div className="bg-[#24282B] border border-gray-800 rounded-xl p-5 mb-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <Eye size={16} className="text-emerald-400" />
            <div>
              <h2 className="text-base font-medium text-white">Property Gallery Engagement &amp; Lift</h2>
              <p className="text-xs text-gray-400">
                Tracks gallery opens and repeat visits separately from SMS replies &amp; booked tours
              </p>
            </div>
          </div>
          <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/30">
            {galleryStats.openRatePct}% Open Rate ({galleryStats.openedCount} / {galleryStats.total})
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-[#1C2023] border border-gray-800 rounded-lg p-3.5">
            <div className="text-[11px] text-gray-400 mb-1">Opened Gallery</div>
            <div className="text-xl font-bold text-white">{galleryStats.openedCount}</div>
            <div className="text-[11px] text-emerald-400 mt-0.5">
              {galleryStats.repeatCount} repeat visits (2x+)
            </div>
          </div>
          <div className="bg-[#1C2023] border border-gray-800 rounded-lg p-3.5">
            <div className="text-[11px] text-gray-400 mb-1">SMS Reply Rate (Opened)</div>
            <div className="text-xl font-bold text-emerald-400">{galleryStats.openedReplyPct}%</div>
            <div className="text-[11px] text-gray-400 mt-0.5">
              vs. {galleryStats.unopenedReplyPct}% never opened
            </div>
          </div>
          <div className="bg-[#1C2023] border border-gray-800 rounded-lg p-3.5">
            <div className="text-[11px] text-gray-400 mb-1">Tour / Booked Rate (Opened)</div>
            <div className="text-xl font-bold text-sky-400">{galleryStats.openedBookedPct}%</div>
            <div className="text-[11px] text-gray-400 mt-0.5">
              vs. {galleryStats.unopenedBookedPct}% never opened
            </div>
          </div>
          <div className="bg-[#1C2023] border border-gray-800 rounded-lg p-3.5">
            <div className="text-[11px] text-gray-400 mb-1">Unopened Leads</div>
            <div className="text-xl font-bold text-gray-300">{galleryStats.unopenedCount}</div>
            <div className="text-[11px] text-gray-500 mt-0.5">
              Did not click /photos link
            </div>
          </div>
        </div>
      </div>


      {/* SMS Reply & Appointment Rates by Campaign */}
      <div className="bg-[#24282B] border border-gray-800 rounded-xl p-5 mb-6">
        <div className="flex items-center gap-2 mb-1">
          <MessageSquare size={16} className="text-sky-400" />
          <h2 className="text-base font-medium text-white">SMS Replies &amp; Appointments by Campaign</h2>
        </div>
        <p className="text-xs text-gray-400 mb-4">
          Reply = real inbound text within 7 days of that campaign&apos;s send. Judge texts by replies and booked appointments, not sends.
        </p>
        {smsCampaignStats.length === 0 ? (
          <p className="text-sm text-gray-500">No outbound SMS in the current filter yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-gray-500 border-b border-gray-800">
                  <th className="py-2 pr-4 font-medium">Campaign</th>
                  <th className="py-2 pr-4 font-medium">Sent</th>
                  <th className="py-2 pr-4 font-medium">Leads</th>
                  <th className="py-2 pr-4 font-medium">Reply rate</th>
                  <th className="py-2 pr-4 font-medium">Positive replies</th>
                  <th className="py-2 font-medium">Appointment rate</th>
                </tr>
              </thead>
              <tbody>
                {smsCampaignStats.map((r) => (
                  <tr key={r.campaign} className="border-b border-gray-800/60 text-gray-200">
                    <td className="py-2 pr-4">{r.campaign}</td>
                    <td className="py-2 pr-4">{r.sent}</td>
                    <td className="py-2 pr-4">{r.leads}</td>
                    <td className="py-2 pr-4 text-emerald-400">{r.replyPct}%</td>
                    <td className="py-2 pr-4 text-emerald-300">{r.positivePct}%</td>
                    <td className="py-2 text-sky-400">{r.appointmentPct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Executive Revenue & Inventory KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        <div className="bg-[#24282B] border border-gray-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-gray-400 text-xs mb-2">
            <span>Closed Revenue</span>
            <DollarSign size={16} className="text-green-400" />
          </div>
          <div className="text-2xl font-bold text-white">
            ${closedRevenue.toLocaleString()}
          </div>
          <div className="text-xs text-green-400 mt-1">
            {closedDeals.length} closed deals
          </div>
        </div>

        <div className="bg-[#24282B] border border-gray-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-gray-400 text-xs mb-2">
            <span>Total Pipeline Volume</span>
            <TrendingUp size={16} className="text-blue-400" />
          </div>
          <div className="text-2xl font-bold text-white">
            ${totalPipelineValue.toLocaleString()}
          </div>
          <div className="text-xs text-gray-400 mt-1">
            {winRate}% close conversion rate
          </div>
        </div>

        <div className="bg-[#24282B] border border-gray-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-gray-400 text-xs mb-2">
            <span>Active Listing Inventory</span>
            <Building2 size={16} className="text-yellow-400" />
          </div>
          <div className="text-2xl font-bold text-white">
            ${activeInventoryValue.toLocaleString()}
          </div>
          <div className="text-xs text-gray-400 mt-1">
            {listings.length} total properties tracked
          </div>
        </div>

        <div className="bg-[#24282B] border border-gray-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-gray-400 text-xs mb-2">
            <span>Task Execution Rate</span>
            <CheckCircle2 size={16} className="text-purple-400" />
          </div>
          <div className="text-2xl font-bold text-white">
            {taskCompletionRate}%
          </div>
          <div className="text-xs text-gray-400 mt-1">
            {completedTasks} of {tasks.length} tasks completed
          </div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-[#24282B] border border-gray-800 rounded-xl p-6">
          <h2 className="text-lg font-medium mb-1">Pipeline Value by Stage</h2>
          <p className="text-xs text-gray-400 mb-6">
            Estimated deal volume across each Kanban stage
          </p>
          <div className="[&_text]:!fill-gray-200 [&_.recharts-cartesian-axis-tick-value]:!fill-gray-200 [&_.recharts-legend-item-text]:!text-gray-200">
            <BarChart
              className="h-72"
              data={pipelineChartData}
              index="stage"
              categories={["Pipeline Value ($)"]}
              colors={["emerald"]}
              yAxisWidth={72}
              valueFormatter={(num) => {
                if (num >= 1_000_000) return `$${(num / 1_000_000).toFixed(1)}M`;
                if (num >= 1_000) return `$${Math.round(num / 1_000)}k`;
                return `$${num}`;
              }}
              showGridLines={false}
            />
          </div>
        </div>

        <div className="bg-[#24282B] border border-gray-800 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <h2 className="text-lg font-medium mb-1">Listings Breakdown</h2>
            <p className="text-xs text-gray-400 mb-6">
              Distribution by property status
            </p>
            <div className="[&_text]:!fill-white [&_.recharts-text]:!fill-white">
              <DonutChart
                className="h-52"
                data={listingStatusData}
                category="count"
                index="status"
                colors={["emerald", "amber", "blue"]}
              />
            </div>
          </div>
          <div className="mt-6 space-y-2 text-xs">
            {listingStatusData.map((row) => (
              <div key={row.status} className="flex items-center justify-between text-gray-300">
                <span>{row.status}</span>
                <span className="font-semibold text-white">{row.count}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
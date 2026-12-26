import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { canContactLeadNow } from "@/lib/complianceSchedule";

export const dynamic = "force-dynamic";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || "";

function isDncOrPaused(lead: any): boolean {
  if (!lead) return true;
  const statusStr = String(lead.status || "").toLowerCase();
  const tagStr = String(lead.tag || "").toLowerCase();
  const roleStr = String(lead.lead_role || "").toLowerCase();
  return Boolean(
    lead.opted_out ||
      lead.sms_opted_out ||
      lead.qualification_data?.dnc ||
      lead.qualification_data?.ai_paused ||
      lead.qualification_data?.is_cobroke_agent ||
      lead.outreach_track === "paused" ||
      statusStr.includes("dnc") ||
      statusStr.includes("archived") ||
      statusStr.includes("do not call") ||
      tagStr.includes("dnc") ||
      tagStr.includes("co-broke") ||
      roleStr.includes("agent")
  );
}

function isDueScheduledLeadCall(lead: any, nowMs: number): boolean {
  if (isDncOrPaused(lead) || !String(lead.phone || "").trim()) return false;

  const qd = lead.qualification_data || {};

  // 1) Holiday / overnight revival call queue
  const revival = qd.revival_queue || {};
  if (revival.call_status === "queued") {
    if (!revival.scheduled_at) return true;
    const ms = new Date(revival.scheduled_at).getTime();
    if (!Number.isNaN(ms) && ms <= nowMs) return true;
  }

  // 2) Scheduled call stamped on qualification_data.next_step
  const nextStep = qd.next_step;
  if (nextStep && nextStep.scheduled_at) {
    const stepStatus = String(nextStep.status || "").toLowerCase();
    if (
      stepStatus === "completed" ||
      stepStatus === "dialed" ||
      stepStatus === "sent" ||
      stepStatus === "cancelled"
    ) {
      return false;
    }

    const schedMs = new Date(nextStep.scheduled_at).getTime();
    if (Number.isNaN(schedMs) || schedMs > nowMs) return false;

    const channel = String(nextStep.channel || "").toLowerCase();
    const label = String(nextStep.label || "").toLowerCase();

    const isExplicitCall =
      channel.includes("call") || channel.includes("voice");
    const isInferredCall =
      !channel &&
      /(call|dial|blitz|speed-to-lead|callback)/i.test(label) &&
      !/(sms|text|email|auto-drip)/i.test(label);

    return isExplicitCall || isInferredCall;
  }

  return false;
}

export async function GET(request: NextRequest) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret) {
      const authHeader = request.headers.get("authorization");
      const querySecret = request.nextUrl.searchParams.get("secret");
      if (
        authHeader !== `Bearer ${cronSecret}` &&
        querySecret !== cronSecret
      ) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
    }

    const nowDate = new Date();
    const nowIso = nowDate.toISOString();
    const nowMs = nowDate.getTime();

    const contactWindow = canContactLeadNow(nowDate);
    if (!contactWindow.allowed) {
      return NextResponse.json({
        ok: true,
        paused: true,
        reason: contactWindow.reason || "Outside calling hours",
        checkedAt: nowIso,
      });
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    const origin = SITE_URL || request.nextUrl.origin;
    const launched: Array<{
      source: "session" | "lead_queue";
      sessionId: string | null;
      tenantId: string;
      dialedWave: number;
      remaining: number;
    }> = [];
    const errors: string[] = [];

    // PART A: Process due scheduled or multi-wave call_sessions
    const { data: dueSessions, error: sessErr } = await supabase
      .from("call_sessions")
      .select("*")
      .in("status", ["scheduled", "running"])
      .lte("scheduled_for", nowIso)
      .order("scheduled_for", { ascending: true })
      .limit(5);

    if (sessErr) {
      return NextResponse.json({ error: sessErr.message }, { status: 500 });
    }

    for (const session of dueSessions || []) {
      const pendingLeadIds: string[] = Array.isArray(session.lead_ids)
        ? session.lead_ids
        : [];

      if (pendingLeadIds.length === 0) {
        if (session.status === "scheduled") {
          await supabase
            .from("call_sessions")
            .update({ status: "completed", completed_at: nowIso })
            .eq("id", session.id);
        }
        continue;
      }

      const waveIds = pendingLeadIds.slice(0, 25);
      const leftoverIds = pendingLeadIds.slice(25);

      await supabase
        .from("call_sessions")
        .update({
          status: "running",
          lead_ids: leftoverIds,
          scheduled_for:
            leftoverIds.length > 0
              ? new Date(Date.now() + 3 * 60 * 1000).toISOString()
              : null,
        })
        .eq("id", session.id);

      const dialRes = await fetch(`${origin}/api/call-center/dial`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId: session.tenant_id,
          leadIds: waveIds,
          sessionName: session.name,
          existingSessionId: session.id,
          userEmail: session.created_by_email || "",
          simulate: session.mode === "simulated",
        }),
      }).catch(() => null);

      const dialData = dialRes ? await dialRes.json().catch(() => ({})) : {};
      if (!dialRes || !dialRes.ok) {
        // Restore pendingLeadIds so the wave is not silently dropped
        await supabase
          .from("call_sessions")
          .update({
            status: session.status,
            lead_ids: pendingLeadIds,
            scheduled_for: session.scheduled_for,
          })
          .eq("id", session.id);
        errors.push(
          `Session ${session.id}: ${dialData.error || `HTTP ${dialRes?.status || "network error"}`}`
        );
        continue;
      }

      launched.push({
        source: "session",
        sessionId: session.id,
        tenantId: session.tenant_id,
        dialedWave: dialData.queuedCount || waveIds.length,
        remaining: leftoverIds.length,
      });
    }

    // PART B: Pick up due scheduled calls stored directly on leads (holiday / follow-up queue)
    const { data: candidateLeads, error: leadsErr } = await supabase
      .from("leads")
      .select("id, tenant_id, phone, status, tag, lead_role, opted_out, sms_opted_out, outreach_track, qualification_data")
      .neq("status", "Archived / DNC")
      .order("created_at", { ascending: false })
      .limit(300);

    if (leadsErr) {
      errors.push(`Leads scan failed: ${leadsErr.message}`);
    } else {
      const dueLeadMap = new Map<string, any[]>();
      for (const lead of candidateLeads || []) {
        if (!lead.tenant_id) continue;
        if (!isDueScheduledLeadCall(lead, nowMs)) continue;
        const arr = dueLeadMap.get(lead.tenant_id) || [];
        arr.push(lead);
        dueLeadMap.set(lead.tenant_id, arr);
      }

      for (const [tenantId, tenantLeads] of Array.from(dueLeadMap.entries())) {
        const wave = tenantLeads.slice(0, 25);
        const waveIds = wave.map((l) => l.id);

        const dialRes = await fetch(`${origin}/api/call-center/dial`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tenantId,
            leadIds: waveIds,
            sessionName: "Auto Scheduled AI Call Queue",
          }),
        }).catch(() => null);

        const dialData = dialRes ? await dialRes.json().catch(() => ({})) : {};
        if (!dialRes || !dialRes.ok) {
          errors.push(
            `Tenant ${tenantId} lead queue: ${dialData.error || `HTTP ${dialRes?.status || "network error"}`}`
          );
          continue;
        }

        // Mark these leads' queued call steps as dialed so the next 5-min tick doesn't re-dial them
        await Promise.all(
          wave.map((l) => {
            const qd = { ...(l.qualification_data || {}) };
            if (qd.next_step) {
              qd.next_step = {
                ...qd.next_step,
                status: "dialed",
                dialed_at: nowIso,
              };
            }
            if (qd.revival_queue?.call_status === "queued") {
              qd.revival_queue = {
                ...qd.revival_queue,
                call_status: "dialed",
                call_dialed_at: nowIso,
              };
            }
            return supabase
              .from("leads")
              .update({ qualification_data: qd })
              .eq("id", l.id);
          })
        );

        launched.push({
          source: "lead_queue",
          sessionId: dialData.sessionId || null,
          tenantId,
          dialedWave: dialData.queuedCount || waveIds.length,
          remaining: Math.max(0, tenantLeads.length - wave.length),
        });
      }
    }

    return NextResponse.json({
      ok: true,
      checkedAt: nowIso,
      processedCount: launched.length,
      launched,
      errors,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Scheduled blitz runner failed" },
      { status: 500 }
    );
  }
}
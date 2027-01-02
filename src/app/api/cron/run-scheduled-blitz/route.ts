import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient as createServerSupabase } from "@/lib/supabase/server";
import { canContactLeadNow } from "@/lib/complianceSchedule";
import {
  resolveLeadDripTrack,
  buildNextTrackStep,
  DRIP_TRACK_LABELS,
} from "@/lib/dripTracks";
import { POST as dialLeadsPost } from "@/app/api/call-center/dial/route";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function isAuthorizedCronOrUser(request: NextRequest): Promise<boolean> {
  const rawSecret = process.env.CRON_SECRET;
  if (!rawSecret) return true;

  const trimmed = rawSecret.trim().replace(/^["']|["']$/g, "");
  const authHeader = (request.headers.get("authorization") || "").trim();
  const querySecret = (request.nextUrl.searchParams.get("secret") || "").trim();

  if (
    authHeader === `Bearer ${rawSecret}` ||
    authHeader === `Bearer ${trimmed}` ||
    querySecret === trimmed
  ) {
    return true;
  }

  try {
    const serverSupabase = await createServerSupabase();
    const {
      data: { user },
    } = await serverSupabase.auth.getUser();
    if (user) return true;
  } catch {}

  return false;
}

async function invokeDialInProcess(payload: Record<string, any>) {
  const req = new Request("https://operreach.com/api/call-center/dial", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const res = await dialLeadsPost(req);
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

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
      Boolean(lead.qualification_data?.win_listing) ||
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

function evaluateLeadCallEligibility(
  lead: any,
  nowMs: number
): { due: boolean; reason: string; hasPastSchedule: boolean } {
  const qd = lead?.qualification_data || {};
  const nextStep = qd.next_step;
  const schedMs = nextStep?.scheduled_at
    ? new Date(nextStep.scheduled_at).getTime()
    : NaN;
  const hasPastSchedule = !Number.isNaN(schedMs) && schedMs <= nowMs;

  if (isDncOrPaused(lead)) {
    return { due: false, reason: "dnc_or_paused", hasPastSchedule };
  }
  if (!String(lead?.phone || "").trim()) {
    return { due: false, reason: "missing_phone", hasPastSchedule };
  }

  if (lead.last_called_at) {
    const lastCallMs = new Date(lead.last_called_at).getTime();
    if (!Number.isNaN(lastCallMs) && nowMs - lastCallMs < 45 * 60 * 1000) {
      return { due: false, reason: "called_within_45m", hasPastSchedule };
    }
  }

  const revival = qd.revival_queue || {};
  if (revival.call_status === "queued") {
    if (!revival.scheduled_at) {
      return { due: true, reason: "revival_call_queued", hasPastSchedule: true };
    }
    const rMs = new Date(revival.scheduled_at).getTime();
    if (!Number.isNaN(rMs) && rMs <= nowMs) {
      return { due: true, reason: "revival_call_due", hasPastSchedule: true };
    }
  }

  if (!nextStep || !nextStep.scheduled_at) {
    return { due: false, reason: "no_scheduled_next_step", hasPastSchedule: false };
  }

  const stepStatus = String(nextStep.status || "").toLowerCase();
  if (
    stepStatus === "completed" ||
    stepStatus === "dialed" ||
    stepStatus === "sent" ||
    stepStatus === "cancelled" ||
    stepStatus === "stopped" ||
    stepStatus === "paused" ||
    stepStatus === "failed"
  ) {
    return { due: false, reason: `status_${stepStatus}`, hasPastSchedule };
  }

  if (Number.isNaN(schedMs) || schedMs > nowMs) {
    return { due: false, reason: "scheduled_in_future", hasPastSchedule: false };
  }

  const channel = String(nextStep.channel || "").toLowerCase();
  const label = String(nextStep.label || "").toLowerCase();

  if (
    channel === "agent" ||
    channel === "manual" ||
    channel === "none" ||
    /confirm showing|operdeal|co-broke|archived|blocked|paused|transferred live/i.test(
      label
    )
  ) {
    return { due: false, reason: "agent_or_manual_task", hasPastSchedule: true };
  }

  if (channel.includes("call") || channel.includes("voice")) {
    return { due: true, reason: "explicit_call_channel", hasPastSchedule: true };
  }

  if (
    /ai follow-up call|queued for next business window|queued overnight|speed-to-lead|scheduled:.*blitz|outbound call|voice check-in/i.test(
      label
    )
  ) {
    return {
      due: true,
      reason: "matched_call_or_wakeup_label",
      hasPastSchedule: true,
    };
  }

  if (channel === "sms" || channel === "email") {
    return { due: false, reason: `handled_by_${channel}_drip`, hasPastSchedule: true };
  }

  const isCallKeyword =
    /(call|dial|blitz|callback|voice)/i.test(label) &&
    !/(sms|text|email|auto-drip)/i.test(label);

  return {
    due: isCallKeyword,
    reason: isCallKeyword ? "call_keyword" : "handled_by_sms_drip",
    hasPastSchedule: true,
  };
}

export async function GET(request: NextRequest) {
  try {
    if (!(await isAuthorizedCronOrUser(request))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const nowDate = new Date();
    const nowIso = nowDate.toISOString();
    const nowMs = nowDate.getTime();

    const supabase = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    const { data: tenants } = await supabase
      .from("tenants")
      .select("id, timezone, mainline_config")
      .order("created_at", { ascending: true })
      .limit(50);

    const tenantWindowMap = new Map<string, { allowed: boolean; reason?: string }>();
    for (const t of tenants || []) {
      const hrs = t?.mainline_config?.outreach_hours || {};
      const tz = hrs.timeZone || t?.timezone || "America/New_York";
      tenantWindowMap.set(t.id, canContactLeadNow(nowDate, tz, hrs));
    }
    const anyTenantOpen =
      tenantWindowMap.size === 0
        ? canContactLeadNow(nowDate).allowed
        : Array.from(tenantWindowMap.values()).some((w) => w.allowed);

    if (!anyTenantOpen) {
      const firstReason =
        Array.from(tenantWindowMap.values())[0]?.reason || "Outside calling hours";
      return NextResponse.json({
        ok: true,
        paused: true,
        reason: firstReason,
        checkedAt: nowIso,
      });
    }
    const fallbackTenantId = tenants?.[0]?.id || "";

    const launched: Array<{
      source: "session" | "lead_queue";
      sessionId: string | null;
      tenantId: string;
      dialedWave: number;
      leadNames?: string[];
      remaining: number;
    }> = [];
    const errors: string[] = [];
    const skippedPastDueSample: Array<Record<string, any>> = [];

    // PART A: Due call_sessions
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
      if (session.tenant_id && tenantWindowMap.get(session.tenant_id)?.allowed === false) continue;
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

      // If this is a 10-minute delayed Speed-to-Lead call, skip any lead who ALREADY replied via SMS!
      let filteredWaveIds = waveIds;
      if (/speed-to-lead/i.test(String(session.name || "")) && waveIds.length > 0) {
        const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
        const { data: recentReplies } = await supabase
          .from("lead_messages")
          .select("lead_id")
          .in("lead_id", waveIds)
          .eq("direction", "INBOUND")
          .gte("created_at", twoHoursAgo);
        const repliedIds = new Set((recentReplies || []).map((r: any) => String(r.lead_id)));
        if (repliedIds.size > 0) {
          filteredWaveIds = waveIds.filter((id) => !repliedIds.has(String(id)));
        }
      }

      if (filteredWaveIds.length === 0) {
        await supabase
          .from("call_sessions")
          .update({
            status: leftoverIds.length > 0 ? "running" : "completed",
            lead_ids: leftoverIds,
            completed_at: leftoverIds.length > 0 ? null : nowIso,
          })
          .eq("id", session.id);
        continue;
      }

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

      const dialResult = await invokeDialInProcess({
        tenantId: session.tenant_id,
        leadIds: filteredWaveIds,
        sessionName: session.name,
        existingSessionId: session.id,
        userEmail: session.created_by_email || "",
        simulate: session.mode === "simulated",
      }).catch((e: any) => ({
        ok: false,
        status: 500,
        data: { error: e?.message || "In-process dial exception" },
      }));

      if (!dialResult.ok) {
        await supabase
          .from("call_sessions")
          .update({
            status: session.status,
            lead_ids: pendingLeadIds,
            scheduled_for: session.scheduled_for,
          })
          .eq("id", session.id);
        errors.push(
          `Session ${session.id}: ${dialResult.data?.error || `HTTP ${dialResult.status}`}`
        );
        continue;
      }

      launched.push({
        source: "session",
        sessionId: session.id,
        tenantId: session.tenant_id,
        dialedWave: dialResult.data?.queuedCount || waveIds.length,
        remaining: leftoverIds.length,
      });
    }

    // PART B: Due lead call queues
    const { data: candidateLeads, error: leadsErr } = await supabase
      .from("leads")
      .select("*")
      .neq("status", "Archived / DNC")
      .order("created_at", { ascending: false })
      .limit(1000);

    if (leadsErr) {
      errors.push(`Leads scan failed: ${leadsErr.message}`);
    } else {
      const dueLeadMap = new Map<string, any[]>();
      for (const lead of candidateLeads || []) {
        const effectiveTenantId = lead.tenant_id || fallbackTenantId;
        if (effectiveTenantId && tenantWindowMap.get(effectiveTenantId)?.allowed === false) continue;
        if (!effectiveTenantId) continue;

        const evalRes = evaluateLeadCallEligibility(lead, nowMs);
        if (!evalRes.due) {
          if (evalRes.hasPastSchedule && skippedPastDueSample.length < 15) {
            skippedPastDueSample.push({
              name: lead.full_name || lead.name || lead.id,
              reason: evalRes.reason,
              label: lead.qualification_data?.next_step?.label || null,
              channel: lead.qualification_data?.next_step?.channel || null,
              scheduledAt: lead.qualification_data?.next_step?.scheduled_at || null,
            });
          }
          continue;
        }

        const arr = dueLeadMap.get(effectiveTenantId) || [];
        arr.push(lead);
        dueLeadMap.set(effectiveTenantId, arr);
      }

      for (const [tenantId, tenantLeads] of Array.from(dueLeadMap.entries())) {
        const rawWave = tenantLeads.slice(0, 25);
        const rawWaveIds = rawWave.map((l) => l.id);

        // Skip any lead who ALREADY replied via SMS in the last 2 hours
        const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
        const { data: recentInbound } = await supabase
          .from("lead_messages")
          .select("lead_id")
          .in("lead_id", rawWaveIds)
          .eq("direction", "INBOUND")
          .gte("created_at", twoHoursAgo);

        const repliedSet = new Set(
          (recentInbound || []).map((r: any) => String(r.lead_id))
        );

        const repliedLeads = rawWave.filter((l) => repliedSet.has(String(l.id)));
        if (repliedLeads.length > 0) {
          await Promise.all(
            repliedLeads.map((l) => {
              const oldQd = l.qualification_data || {};
              return supabase
                .from("leads")
                .update({
                  last_activity_label: "Skipped AI Call — Lead Replied via SMS",
                  last_activity_at: nowIso,
                  qualification_data: {
                    ...oldQd,
                    next_step: {
                      ...(oldQd.next_step || {}),
                      label: "Skipped AI Call — Lead Replied via SMS",
                      status: "completed",
                      completed_at: nowIso,
                    },
                  },
                })
                .eq("id", l.id);
            })
          );
        }

        const wave = rawWave.filter((l) => !repliedSet.has(String(l.id)));
        if (wave.length === 0) continue;
        const waveIds = wave.map((l) => l.id);

        const prevSnapshots = new Map<string, any>();
        await Promise.all(
          wave.map((l) => {
            const oldQd = l.qualification_data || {};
            prevSnapshots.set(l.id, oldQd);

            const track = resolveLeadDripTrack(l);
            const prevAttempts = Number(oldQd.call_attempts || 0);
            const isInitialUncalled = !l.last_called_at && prevAttempts === 0;
            const currentStepIdx = isInitialUncalled
              ? -1
              : Number(
                  oldQd.next_step?.step_index ?? oldQd.drip_step_index ?? 0
                );

            const fallbackNext = buildNextTrackStep({
              lead: l,
              track,
              stepIndex: currentStepIdx < 0 ? 0 : currentStepIdx + 1,
              nowMs,
              callAttempts: prevAttempts + 1,
            });

            const updatedQd = {
              ...oldQd,
              drip_track: track,
              drip_track_label: DRIP_TRACK_LABELS[track],
              active_call_step_index: currentStepIdx,
              drip_step_index: fallbackNext.step_index,
              next_step: {
                ...fallbackNext,
                dial_launched_at: nowIso,
              },
              ...(oldQd.revival_queue
                ? {
                    revival_queue: {
                      ...oldQd.revival_queue,
                      call_status: "dialed",
                      call_dialed_at: nowIso,
                    },
                  }
                : {}),
            };

            return supabase
              .from("leads")
              .update({
                ...(l.tenant_id ? {} : { tenant_id: tenantId }),
                qualification_data: updatedQd,
              })
              .eq("id", l.id);
          })
        );

        const dialResult = await invokeDialInProcess({
          tenantId,
          leadIds: waveIds,
          sessionName: "Auto Scheduled Track AI Call",
        }).catch((e: any) => ({
          ok: false,
          status: 500,
          data: { error: e?.message || "In-process dial exception" },
        }));

        if (!dialResult.ok) {
          await Promise.all(
            wave.map((l) =>
              supabase
                .from("leads")
                .update({ qualification_data: prevSnapshots.get(l.id) || {} })
                .eq("id", l.id)
            )
          );
          errors.push(
            `Tenant ${tenantId} lead queue: ${dialResult.data?.error || `HTTP ${dialResult.status}`}`
          );
          continue;
        }

        launched.push({
          source: "lead_queue",
          sessionId: dialResult.data?.sessionId || null,
          tenantId,
          dialedWave: dialResult.data?.queuedCount || waveIds.length,
          leadNames: wave.map((l) => l.full_name || l.name || l.id),
          remaining: Math.max(0, tenantLeads.length - wave.length),
        });
      }
    }

    return NextResponse.json({
      ok: true,
      checkedAt: nowIso,
      totalLeadsScanned: candidateLeads?.length || 0,
      dueSessionsFound: dueSessions?.length || 0,
      processedCount: launched.length,
      launched,
      skippedPastDueSample,
      errors,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Scheduled blitz runner failed" },
      { status: 500 }
    );
  }
}
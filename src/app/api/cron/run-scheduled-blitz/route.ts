import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { canContactLeadNow } from "@/lib/complianceSchedule";
import {
  resolveLeadDripTrack,
  buildNextTrackStep,
  DRIP_TRACK_LABELS,
} from "@/lib/dripTracks";

export const dynamic = "force-dynamic";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
  "https://operreach.com";

function isAuthorizedCron(request: NextRequest): boolean {
  const rawSecret = process.env.CRON_SECRET;
  if (!rawSecret) return true;
  const trimmed = rawSecret.trim();
  const authHeader = (request.headers.get("authorization") || "").trim();
  const querySecret = (request.nextUrl.searchParams.get("secret") || "").trim();
  return (
    authHeader === `Bearer ${rawSecret}` ||
    authHeader === `Bearer ${trimmed}` ||
    querySecret === trimmed
  );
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

  // 45-minute anti-duplicate guard (allows +4h Speed-to-Lead retries on time)
  if (lead.last_called_at) {
    const lastCallMs = new Date(lead.last_called_at).getTime();
    if (!Number.isNaN(lastCallMs) && nowMs - lastCallMs < 45 * 60 * 1000) {
      return false;
    }
  }

  const qd = lead.qualification_data || {};

  const revival = qd.revival_queue || {};
  if (revival.call_status === "queued") {
    if (!revival.scheduled_at) return true;
    const ms = new Date(revival.scheduled_at).getTime();
    if (!Number.isNaN(ms) && ms <= nowMs) return true;
  }

  const nextStep = qd.next_step;
  if (nextStep && nextStep.scheduled_at) {
    const stepStatus = String(nextStep.status || "").toLowerCase();
    if (
      stepStatus === "completed" ||
      stepStatus === "dialed" ||
      stepStatus === "sent" ||
      stepStatus === "cancelled" ||
      stepStatus === "stopped" ||
      stepStatus === "failed"
    ) {
      return false;
    }

    const schedMs = new Date(nextStep.scheduled_at).getTime();
    if (Number.isNaN(schedMs) || schedMs > nowMs) return false;

    const channel = String(nextStep.channel || "").toLowerCase();
    const label = String(nextStep.label || "").toLowerCase();

    if (channel === "sms" || channel === "email" || channel === "agent") {
      return false;
    }
    if (channel.includes("call") || channel.includes("voice")) return true;

    if (/queued for next business window/i.test(label) && !lead.last_called_at) {
      return true;
    }

    const isCallLabel =
      /(call|dial|blitz|speed-to-lead|callback|voice)/i.test(label) &&
      !/(sms|text|email|auto-drip)/i.test(label);

    return isCallLabel;
  }

  return false;
}

export async function GET(request: NextRequest) {
  try {
    if (!isAuthorizedCron(request)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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

    // PART B: Due track-based & business-window lead calls
    const { data: candidateLeads, error: leadsErr } = await supabase
      .from("leads")
      .select("*")
      .neq("status", "Archived / DNC")
      .order("created_at", { ascending: false })
      .limit(500);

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

        // Pre-stamp active_call_step_index + fallback next_step BEFORE dialing so webhook & simulated runs never race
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
              .update({ qualification_data: updatedQd })
              .eq("id", l.id);
          })
        );

        const dialRes = await fetch(`${origin}/api/call-center/dial`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tenantId,
            leadIds: waveIds,
            sessionName: "Auto Scheduled Track AI Call",
          }),
        }).catch(() => null);

        const dialData = dialRes ? await dialRes.json().catch(() => ({})) : {};
        if (!dialRes || !dialRes.ok) {
          // Restore previous qualification_data if dial endpoint errored
          await Promise.all(
            wave.map((l) =>
              supabase
                .from("leads")
                .update({ qualification_data: prevSnapshots.get(l.id) || {} })
                .eq("id", l.id)
            )
          );
          errors.push(
            `Tenant ${tenantId} lead queue: ${dialData.error || `HTTP ${dialRes?.status || "network error"}`}`
          );
          continue;
        }

        launched.push({
          source: "lead_queue",
          sessionId: dialData.sessionId || null,
          tenantId,
          dialedWave: dialData.queuedCount || waveIds.length,
          remaining: Math.max(0, tenantLeads.length - wave.length),
        });
      }
    }

    console.log("[cron/run-scheduled-blitz]", {
      checkedAt: nowIso,
      processedCount: launched.length,
      launched,
      errors,
    });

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
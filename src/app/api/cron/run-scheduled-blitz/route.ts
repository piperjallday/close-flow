import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    // Optional CRON_SECRET verification (supports both Vercel Cron & external 5-min pingers)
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

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    const nowIso = new Date().toISOString();

    // Find due scheduled blitzes OR running multi-wave blitzes with remaining lead_ids
    const { data: dueSessions, error } = await supabase
      .from("call_sessions")
      .select("*")
      .in("status", ["scheduled", "running"])
      .lte("scheduled_for", nowIso)
      .order("scheduled_for", { ascending: true })
      .limit(5);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const origin = request.nextUrl.origin;
    const launched: Array<{ sessionId: string; dialedWave: number; remaining: number }> = [];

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

      // Advance scheduled_for for next wave (or clear if finished launching all waves)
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
      launched.push({
        sessionId: session.id,
        dialedWave: dialData.queuedCount || waveIds.length,
        remaining: leftoverIds.length,
      });
    }

    return NextResponse.json({
      ok: true,
      checkedAt: nowIso,
      processedCount: launched.length,
      launched,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Scheduled blitz runner failed" },
      { status: 500 }
    );
  }
}
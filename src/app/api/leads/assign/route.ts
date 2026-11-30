import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

async function resolveWorkspace(supabase: any, userId: string) {
  const { data: profile } = await supabase
    .from("users")
    .select("tenant_id, role")
    .eq("id", userId)
    .maybeSingle();

  let tenantId = profile?.tenant_id || null;
  if (!tenantId) {
    const { data: firstTenant } = await supabase
      .from("tenants")
      .select("id")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    tenantId = firstTenant?.id || null;
  }
  return { tenantId, role: profile?.role || "agent" };
}

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { tenantId } = await resolveWorkspace(supabase, user.id);
  if (!tenantId) return NextResponse.json({ members: [], roundRobinEnabled: false });

  const [{ data: tenant }, { data: members }] = await Promise.all([
    supabase
      .from("tenants")
      .select("round_robin_enabled, last_assigned_user_id")
      .eq("id", tenantId)
      .maybeSingle(),
    supabase
      .from("users")
      .select("id, email, role")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: true }),
  ]);

  return NextResponse.json({
    members: members || [],
    roundRobinEnabled: Boolean(tenant?.round_robin_enabled),
  });
}

export async function PUT(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { roundRobinEnabled } = await request.json();
  const { tenantId } = await resolveWorkspace(supabase, user.id);
  if (!tenantId) {
    return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
  }

  const { error } = await supabase
    .from("tenants")
    .update({ round_robin_enabled: Boolean(roundRobinEnabled) })
    .eq("id", tenantId);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ success: true, roundRobinEnabled: Boolean(roundRobinEnabled) });
}

export async function PATCH(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { leadId, assignedTo, assignedEmail, claimNow } = await request.json();
  if (!leadId) return NextResponse.json({ error: "leadId required" }, { status: 400 });

  const nowIso = new Date().toISOString();
  const patch: Record<string, any> = {};

  if (claimNow) {
    patch.claimed_at = nowIso;
    patch.last_contacted_at = nowIso;
    patch.assigned_to = assignedTo || user.id;
    patch.assigned_agent_email = assignedEmail || user.email || null;
    if (!patch.assigned_at) patch.assigned_at = nowIso;
  } else {
    patch.assigned_to = assignedTo || null;
    patch.assigned_agent_email = assignedEmail || null;
    patch.assigned_at = assignedTo ? nowIso : null;
    patch.claimed_at = null;
  }

  const { error } = await supabase.from("leads").update(patch).eq("id", leadId);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({ success: true, patch });
}

export async function POST() {
  // Reassign unclaimed leads waiting > 5 minutes to the next agent in Round-Robin
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { tenantId } = await resolveWorkspace(supabase, user.id);
  if (!tenantId) return NextResponse.json({ reassignedCount: 0 });

  const { data: members } = await supabase
    .from("users")
    .select("id, email")
    .eq("tenant_id", tenantId)
    .order("created_at", { ascending: true });

  if (!members || members.length < 2) {
    return NextResponse.json({
      reassignedCount: 0,
      message: "Add at least 2 team members in Settings to rotate unclaimed leads.",
    });
  }

  const fiveMinsAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  const { data: overdueLeads } = await supabase
    .from("leads")
    .select("id, assigned_to")
    .eq("tenant_id", tenantId)
    .is("claimed_at", null)
    .neq("status", "Closed Deals")
    .lt("created_at", fiveMinsAgo)
    .limit(50);

  if (!overdueLeads || overdueLeads.length === 0) {
    return NextResponse.json({ reassignedCount: 0, updates: [] });
  }

  const nowIso = new Date().toISOString();
  const updates: Array<{ id: string; assigned_to: string; assigned_agent_email: string; assigned_at: string }> = [];

  for (let i = 0; i < overdueLeads.length; i++) {
    const lead = overdueLeads[i];
    const currentIdx = members.findIndex((m) => m.id === lead.assigned_to);
    const nextMember = members[(currentIdx + 1 + i) % members.length];

    await supabase
      .from("leads")
      .update({
        assigned_to: nextMember.id,
        assigned_agent_email: nextMember.email,
        assigned_at: nowIso,
      })
      .eq("id", lead.id);

    updates.push({
      id: lead.id,
      assigned_to: nextMember.id,
      assigned_agent_email: nextMember.email,
      assigned_at: nowIso,
    });
  }

  return NextResponse.json({ reassignedCount: updates.length, updates });
}
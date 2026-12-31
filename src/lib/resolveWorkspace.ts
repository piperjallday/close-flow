import { createClient as createAdminClient, type SupabaseClient } from "@supabase/supabase-js";

export interface ResolvedWorkspace {
  adminDb: SupabaseClient;
  tenantId: string;
  userRole: string;
}

export async function resolveUserWorkspace(params: {
  userId: string;
  userEmail: string;
  fallbackSupabase: SupabaseClient;
}): Promise<ResolvedWorkspace> {
  const { userId, fallbackSupabase } = params;
  const cleanEmail = String(params.userEmail || "").trim().toLowerCase();

  const adminDb =
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
      ? createAdminClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL,
          process.env.SUPABASE_SERVICE_ROLE_KEY
        )
      : fallbackSupabase;

  let tenantId = "";
  let userRole = "agent";

  // 1. Check for any pending invite in tenant_invites or workspace_invites and auto-accept to Active
  if (cleanEmail) {
    const [{ data: tInv }, { data: wInv }] = await Promise.all([
      adminDb
        .from("tenant_invites")
        .select("id, tenant_id, role, status")
        .ilike("email", cleanEmail)
        .ilike("status", "pending")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      adminDb
        .from("workspace_invites")
        .select("id, tenant_id, role, status")
        .ilike("email", cleanEmail)
        .ilike("status", "pending")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    const matchedInvite = tInv?.tenant_id
      ? { ...tInv, table: "tenant_invites" as const }
      : wInv?.tenant_id
      ? { ...wInv, table: "workspace_invites" as const }
      : null;

    if (matchedInvite?.tenant_id) {
      tenantId = matchedInvite.tenant_id;
      userRole = matchedInvite.role || "agent";

      // Ensure users row points to the inviting team's tenant_id
      const { data: existingUser } = await adminDb
        .from("users")
        .select("id")
        .eq("id", userId)
        .maybeSingle();

      if (existingUser) {
        await adminDb
          .from("users")
          .update({ tenant_id: tenantId, role: userRole, email: cleanEmail })
          .eq("id", userId);
      } else {
        await adminDb.from("users").insert([
          {
            id: userId,
            email: cleanEmail,
            tenant_id: tenantId,
            role: userRole,
          },
        ]);
      }

      // Flip Pending -> Active across both invite tables for this email & tenant
      await Promise.all([
        adminDb
          .from("tenant_invites")
          .update({ status: "Active" })
          .eq("tenant_id", tenantId)
          .ilike("email", cleanEmail),
        adminDb
          .from("workspace_invites")
          .update({ status: "Active" })
          .eq("tenant_id", tenantId)
          .ilike("email", cleanEmail),
      ]);

      return { adminDb, tenantId, userRole };
    }
  }

  // 2. Otherwise resolve from users table (by id, then by email)
  const { data: profileById } = await adminDb
    .from("users")
    .select("tenant_id, role")
    .eq("id", userId)
    .maybeSingle();

  if (profileById?.tenant_id) {
    tenantId = profileById.tenant_id;
    userRole = profileById.role || "agent";
  } else if (cleanEmail) {
    const { data: profileByEmail } = await adminDb
      .from("users")
      .select("tenant_id, role")
      .ilike("email", cleanEmail)
      .maybeSingle();
    if (profileByEmail?.tenant_id) {
      tenantId = profileByEmail.tenant_id;
      userRole = profileByEmail.role || "agent";
    }
  }

  // 3. Also auto-heal any lingering "Pending" invite row for an already-linked active member
  if (tenantId && cleanEmail) {
    await Promise.all([
      adminDb
        .from("tenant_invites")
        .update({ status: "Active" })
        .eq("tenant_id", tenantId)
        .ilike("email", cleanEmail)
        .ilike("status", "pending"),
      adminDb
        .from("workspace_invites")
        .update({ status: "Active" })
        .eq("tenant_id", tenantId)
        .ilike("email", cleanEmail)
        .ilike("status", "pending"),
    ]);
  }

  return { adminDb, tenantId, userRole };
}
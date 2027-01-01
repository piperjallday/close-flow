import { NextResponse } from "next/server";
import { createClient } from "../../../lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

const UNLIMITED_TEAM_EMAILS = ["frankieguerridoworks@gmail.com", "frankieguerridworks@gmail.com"];

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const nextPath = searchParams.get("next");
  const safeNext =
    nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")
      ? nextPath
      : "/dashboard";

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error && data.user) {
      const userEmail = (data.user.email || "").toLowerCase().trim();
      const isInternalFounder = UNLIMITED_TEAM_EMAILS.map((e) =>
        e.toLowerCase()
      ).includes(userEmail);

      // If signed in via Google, ensure gmail_disconnected is cleared
      const hasGoogle =
        data.user.app_metadata?.provider === "google" ||
        data.user.identities?.some((id) => id.provider === "google");
      if (hasGoogle && data.user.user_metadata?.gmail_disconnected) {
        await supabase.auth.updateUser({ data: { gmail_disconnected: false } });
      }

      const adminSupabase = createAdminClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!
      );

      const { data: existingProfile } = await adminSupabase
        .from("users")
        .select("id")
        .eq("id", data.user.id)
        .maybeSingle();

      if (!existingProfile) {
        // Check tenant_invites (used by Settings) first, then fallback to workspace_invites
        const { data: tenantInvite } = await adminSupabase
          .from("tenant_invites")
          .select("id, tenant_id, role")
          .eq("email", userEmail)
          .ilike("status", "pending")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        let matchedInvite: {
          id: string;
          tenant_id: string;
          role?: string;
          table: "tenant_invites" | "workspace_invites";
        } | null = tenantInvite?.tenant_id
          ? { ...tenantInvite, table: "tenant_invites" }
          : null;

        if (!matchedInvite) {
          const { data: legacyInvite } = await adminSupabase
            .from("workspace_invites")
            .select("id, tenant_id, role")
            .eq("email", userEmail)
            .ilike("status", "pending")
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          if (legacyInvite?.tenant_id) {
            matchedInvite = { ...legacyInvite, table: "workspace_invites" };
          }
        }

        if (matchedInvite?.tenant_id) {
          await adminSupabase.from("users").insert([
            {
              id: data.user.id,
              email: userEmail,
              tenant_id: matchedInvite.tenant_id,
              role: matchedInvite.role || "agent",
            },
          ]);

          await adminSupabase
            .from(matchedInvite.table)
            .update({
              status:
                matchedInvite.table === "tenant_invites"
                  ? "Accepted"
                  : "accepted",
            })
            .eq("id", matchedInvite.id);
        } else if (!isInternalFounder && process.env.ALLOW_PUBLIC_SIGNUPS !== "true") {
          // Invite-only private access: block uninvited Google/Email sign-ups from creating new workspaces
          await supabase.auth.signOut().catch(() => {});
          await adminSupabase.auth.admin.deleteUser(data.user.id).catch(() => {});
          return NextResponse.redirect(`${origin}/login?error=invite_only`);
        } else {
          const fullNameFromMeta =
            data.user.user_metadata?.full_name?.trim() || "";
          const displayName =
            fullNameFromMeta || userEmail.split("@")[0] || "Agent";

          const trialEndsAt = new Date(
            Date.now() + 14 * 24 * 60 * 60 * 1000
          ).toISOString();

          const { data: newTenant } = await adminSupabase
            .from("tenants")
            .insert([
              {
                name: `${displayName}'s Brokerage`,
                brokerage: `${displayName}'s Brokerage`,
                agent_name: fullNameFromMeta || null,
                plan_tier: isInternalFounder ? "brokerage" : "agent",
                subscription_status: isInternalFounder ? "active" : "trialing",
                trial_ends_at: isInternalFounder ? null : trialEndsAt,
                is_unlimited: isInternalFounder,
              },
            ])
            .select()
            .single();

          if (newTenant) {
            await adminSupabase.from("users").insert([
              {
                id: data.user.id,
                email: userEmail,
                tenant_id: newTenant.id,
                role: "admin",
              },
            ]);
          }
        }
      }

      // Route through the post-login welcome transition screen before opening safeNext
      const welcomeUrl = new URL("/login", origin);
      welcomeUrl.searchParams.set("welcome", "1");
      welcomeUrl.searchParams.set("next", safeNext);
      return NextResponse.redirect(welcomeUrl.toString());
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
}
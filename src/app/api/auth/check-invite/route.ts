import { NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

const FOUNDER_EMAILS = new Set([
  "frankieguerridoworks@gmail.com",
  "frankieguerridworks@gmail.com",
]);

export async function POST(request: Request) {
  try {
    if (process.env.ALLOW_PUBLIC_SIGNUPS === "true") {
      return NextResponse.json({ allowed: true });
    }

    const { email } = await request.json();
    const cleanEmail = String(email || "").trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      return NextResponse.json({ allowed: false, reason: "Invalid email address." });
    }

    if (FOUNDER_EMAILS.has(cleanEmail)) {
      return NextResponse.json({ allowed: true });
    }

    const adminDb = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const [{ data: existingUser }, { data: tInvite }, { data: wInvite }] =
      await Promise.all([
        adminDb
          .from("users")
          .select("id")
          .ilike("email", cleanEmail)
          .limit(1)
          .maybeSingle(),
        adminDb
          .from("tenant_invites")
          .select("id")
          .ilike("email", cleanEmail)
          .limit(1)
          .maybeSingle(),
        adminDb
          .from("workspace_invites")
          .select("id")
          .ilike("email", cleanEmail)
          .limit(1)
          .maybeSingle(),
      ]);

    const allowed = Boolean(existingUser?.id || tInvite?.id || wInvite?.id);
    return NextResponse.json({
      allowed,
      reason: allowed
        ? undefined
        : "OperReach is currently invite-only. Please ask Frankie to invite your email in Settings before creating an account.",
    });
  } catch {
    return NextResponse.json(
      { allowed: false, reason: "Could not verify invite status." },
      { status: 500 }
    );
  }
}
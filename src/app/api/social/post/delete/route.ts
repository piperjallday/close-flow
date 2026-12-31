import { NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient as createServerSupabase } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { postId, tenantId } = await request.json().catch(() => ({}));
    const id = String(postId || "").trim();
    if (!id || id.startsWith("next-")) {
      return NextResponse.json({ ok: true, skippedDb: true });
    }

    const adminDb =
      process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
        ? createAdminClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL,
            process.env.SUPABASE_SERVICE_ROLE_KEY
          )
        : supabase;

    let query = adminDb.from("social_posts").delete().eq("id", id);
    if (tenantId) query = query.eq("tenant_id", tenantId);
    await query;

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to delete post" },
      { status: 500 }
    );
  }
}
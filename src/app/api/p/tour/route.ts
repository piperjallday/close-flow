import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { formatE164 } from "@/lib/formatE164";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      listingId,
      tenantId,
      address,
      fullName,
      email,
      phone,
      preferredDate,
      preferredTime,
      tourType,
      requestType,
    } = body;

    if (!fullName || (!phone && !email)) {
      return NextResponse.json(
        { error: "Name and either a phone number or email are required." },
        { status: 400 }
      );
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    const formattedPhone = phone ? formatE164(phone) || String(phone).trim() : null;
    const nowIso = new Date().toISOString();
    const isTour = requestType === "tour";
    const noteLine = isTour
      ? `[Property Website Tour Request] ${address || "Listing"} — ${
          tourType || "In-Person"
        } tour requested for ${preferredDate || "ASAP"} (${
          preferredTime || "Flexible"
        }).`
      : `[Property Website Photo Unlock] Unlocked full photo gallery for ${
          address || "Listing"
        }.`;

    const payload: Record<string, any> = {
      ...(tenantId ? { tenant_id: tenantId } : {}),
      full_name: String(fullName).trim(),
      email: email ? String(email).trim() : null,
      phone: formattedPhone,
      location: address || null,
      lead_role: "Buyer",
      status: isTour ? "Property Tours" : "New Leads",
      tag: isTour ? "Tour Requested" : "Photo Unlock",
      source: "Single Property Website",
      added_via: "Single Property Website",
      qualification_score: isTour ? 90 : 65,
      tier: isTour ? "HOT" : "WARM",
      last_activity_label: isTour ? "Requested Property Tour" : "Unlocked Listing Photos",
      last_activity_at: nowIso,
      notes: noteLine,
      qualification_data: {
        listing_id: listingId || null,
        property_address: address || null,
        tour_type: tourType || null,
        preferred_date: preferredDate || null,
        preferred_time: preferredTime || null,
      },
    };

    const { data: lead, error } = await supabase
      .from("leads")
      .insert([payload])
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json({ success: true, leadId: lead?.id });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Could not submit request." },
      { status: 500 }
    );
  }
}
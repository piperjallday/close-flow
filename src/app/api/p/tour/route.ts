import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { formatE164 } from "@/lib/formatE164";

export const dynamic = "force-dynamic";

async function sendTwilioSms(params: {
  from: string;
  to: string;
  body: string;
}) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const auth = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !auth || !params.from || !params.to) return;

  const form = new URLSearchParams();
  form.set("From", params.from);
  form.set("To", params.to);
  form.set("Body", params.body);

  await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
      sid
    )}/Messages.json`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${sid}:${auth}`).toString(
          "base64"
        )}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
    }
  );
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      listingId,
      tenantId: rawTenantId,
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

    // Resolve tenantId from listing if not supplied
    let tenantId: string | null = rawTenantId || null;
    if (!tenantId && listingId) {
      const { data: listingRow } = await supabase
        .from("listings")
        .select("tenant_id")
        .eq("id", listingId)
        .maybeSingle();
      tenantId = listingRow?.tenant_id || null;
    }

    const cleanName = String(fullName).trim();
    const firstName = cleanName.split(/\s+/)[0] || "there";
    const cleanEmail = email ? String(email).trim().toLowerCase() : null;
    const formattedPhone = phone
      ? formatE164(phone) || String(phone).trim()
      : null;

    const nowIso = new Date().toISOString();
    const isTour = requestType === "tour";
    const propertyLabel = address || "this property";
    const noteLine = isTour
      ? `[Property Website Tour Request] ${propertyLabel} — ${
          tourType || "In-Person Tour"
        } requested for ${preferredDate || "ASAP"} (${
          preferredTime || "Flexible"
        }).`
      : `[Property Website Photo Unlock] Unlocked full photo gallery for ${propertyLabel}.`;

    // Check for an existing lead by phone or email within this tenant
    let existingLead: any = null;
    if (tenantId && (formattedPhone || cleanEmail)) {
      let query = supabase
        .from("leads")
        .select("id, notes, qualification_data")
        .eq("tenant_id", tenantId);

      if (formattedPhone && cleanEmail) {
        query = query.or(
          `phone.eq.${formattedPhone},email.eq.${cleanEmail}`
        );
      } else if (formattedPhone) {
        query = query.eq("phone", formattedPhone);
      } else if (cleanEmail) {
        query = query.eq("email", cleanEmail);
      }

      const { data: matched } = await query.limit(1).maybeSingle();
      existingLead = matched || null;
    }

    const qualificationData = {
      ...(existingLead?.qualification_data || {}),
      listing_id: listingId || null,
      property_address: address || null,
      tour_type: tourType || null,
      preferred_date: preferredDate || null,
      preferred_time: preferredTime || null,
    };

    let leadId: string | null = null;

    if (existingLead?.id) {
      const mergedNotes = existingLead.notes
        ? `${existingLead.notes}\n${noteLine}`
        : noteLine;

      const { data: updated, error: updErr } = await supabase
        .from("leads")
        .update({
          full_name: cleanName,
          email: cleanEmail || undefined,
          phone: formattedPhone || undefined,
          location: address || undefined,
          status: isTour ? "Property Tours" : undefined,
          tag: isTour ? "Tour Requested" : "Photo Unlock",
          qualification_score: isTour ? 90 : 65,
          tier: isTour ? "HOT" : "WARM",
          last_activity_label: isTour
            ? "Requested Property Tour"
            : "Unlocked Listing Photos",
          last_activity_at: nowIso,
          notes: mergedNotes,
          qualification_data: qualificationData,
        })
        .eq("id", existingLead.id)
        .select("id")
        .single();

      if (updErr) throw updErr;
      leadId = updated?.id || existingLead.id;
    } else {
      const payload: Record<string, any> = {
        ...(tenantId ? { tenant_id: tenantId } : {}),
        full_name: cleanName,
        email: cleanEmail,
        phone: formattedPhone,
        location: address || null,
        lead_role: "Buyer",
        status: isTour ? "Property Tours" : "New Leads",
        tag: isTour ? "Tour Requested" : "Photo Unlock",
        source: "Single Property Website",
        added_via: "Single Property Website",
        qualification_score: isTour ? 90 : 65,
        tier: isTour ? "HOT" : "WARM",
        last_activity_label: isTour
          ? "Requested Property Tour"
          : "Unlocked Listing Photos",
        last_activity_at: nowIso,
        notes: noteLine,
        qualification_data: qualificationData,
      };

      const { data: lead, error: insErr } = await supabase
        .from("leads")
        .insert([payload])
        .select("id")
        .single();

      if (insErr) throw insErr;
      leadId = lead?.id || null;
    }

    // Best-effort instant SMS to buyer + hot-lead alert to agent
    if (tenantId) {
      try {
        const { data: tenant } = await supabase
          .from("tenants")
          .select(
            "agent_name, brokerage, name, twilio_phone_number, agent_transfer_phone, business_phone"
          )
          .eq("id", tenantId)
          .maybeSingle();

        const fromNumber =
          tenant?.twilio_phone_number || process.env.TWILIO_PHONE_NUMBER || "";
        const agentPhoneRaw =
          tenant?.agent_transfer_phone || tenant?.business_phone || "";
        const agentPhone = agentPhoneRaw
          ? formatE164(agentPhoneRaw) || agentPhoneRaw
          : "";
        const agentName = tenant?.agent_name || "Your Agent";

        const smsTasks: Promise<any>[] = [];

        if (fromNumber && formattedPhone) {
          smsTasks.push(
            sendTwilioSms({
              from: fromNumber,
              to: formattedPhone,
              body: isTour
                ? `Hi ${firstName}! This is ${agentName}. I received your ${
                    tourType || "private tour"
                  } request for ${propertyLabel} (${
                    preferredDate || "soon"
                  }, ${
                    preferredTime || "flexible"
                  }). I'll confirm availability shortly—feel free to reply here with any questions!`
                : `Hi ${firstName}! This is ${agentName}. Your photos for ${propertyLabel} are unlocked—reply here anytime if you'd like to schedule a private tour or see pricing details.`,
            })
          );
        }

        if (fromNumber && agentPhone && agentPhone !== formattedPhone) {
          smsTasks.push(
            sendTwilioSms({
              from: fromNumber,
              to: agentPhone,
              body: `🔥 New ${isTour ? "Tour Request" : "Photo Unlock"}: ${cleanName} (${
                formattedPhone || cleanEmail
              }) for ${propertyLabel}. ${
                isTour
                  ? `${tourType || "In-Person"} on ${preferredDate || "ASAP"} (${
                      preferredTime || "Flexible"
                    }).`
                  : ""
              }`,
            })
          );
        }

        if (smsTasks.length > 0) {
          await Promise.allSettled(smsTasks);
        }
      } catch {
        // Never fail the lead submission if SMS delivery fails
      }
    }

    return NextResponse.json({ success: true, leadId });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Could not submit request." },
      { status: 500 }
    );
  }
}
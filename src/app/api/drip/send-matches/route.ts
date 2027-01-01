import { NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { pullLiveMatchesForZipDrip, isLandDrip, zeroMatchDiagnostic } from "@/lib/zipDripEngine";
import { sendTwilioSms } from "@/lib/autonomous-fulfillment";
import { formatE164 } from "@/lib/formatE164";
import {
  licensedStatesFromTenant,
  evaluateLicensedStateGuard,
  applyLicensedGuardToZipDrip,
  buildLocationConfirmationMessage,
  licensedGuardDiagnostic,
  ensureLicensedStateTask,
} from "@/lib/licensedStateGuard";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || "https://operreach.com";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      leadId,
      tenantId,
      zipCodes = [],
      towns = [],
      cityStateQueries = [],
      wantLand: wantLandInput,
      maxPrice,
      minBeds,
      minBaths,
      sortCheapest = false,
      frequencyDays = 3,
      sendSmsNow = true,
      previewOnly = false,
    } = body;

    if (!leadId || !tenantId) {
      return NextResponse.json(
        { error: "leadId and tenantId are required" },
        { status: 400 }
      );
    }

    const supabase = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const [{ data: lead }, { data: tenant }] = await Promise.all([
      supabase.from("leads").select("*").eq("id", leadId).single(),
      supabase.from("tenants").select("*").eq("id", tenantId).single(),
    ]);

    if (!lead) {
      return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    }

    const cleanZips = Array.from(
      new Set(
        (Array.isArray(zipCodes) ? zipCodes : String(zipCodes || "").split(/[,\s]+/))
          .map((z: any) => String(z || "").trim())
          .filter((z: string) => /^\d{5}$/.test(z))
      )
    );

    const cleanCityStates = Array.from(
      new Set(
        (Array.isArray(cityStateQueries) ? cityStateQueries : [])
          .map((c: any) => String(c || "").trim())
          .filter((c: string) => c.length >= 3)
      )
    ).slice(0, 4);

    if (cleanZips.length === 0 && cleanCityStates.length === 0) {
      return NextResponse.json(
        { error: "Add at least one 5-digit ZIP code or a City, ST before pulling listings." },
        { status: 400 }
      );
    }

    const existingDrip = (lead.qualification_data?.zip_drip || {}) as Record<string, any>;
    const wantLand =
      typeof wantLandInput === "boolean" ? wantLandInput : isLandDrip(existingDrip);
    const effectiveCityStates =
      cleanCityStates.length > 0
        ? cleanCityStates
        : Array.isArray(existingDrip.cityStateQueries)
          ? existingDrip.cityStateQueries
          : [];

    // Licensed-state guardrail: never send listings outside the workspace's
    // licensed state(s). Flag the lead, alert the agent, and return the
    // confirmation wording instead of pulling/sending.
    const licensedStates = licensedStatesFromTenant(tenant);
    const guard = evaluateLicensedStateGuard({
      licensedStates,
      zipDrip: {
        ...existingDrip,
        zipCodes: cleanZips,
        cityStateQueries: effectiveCityStates,
      },
      locationText: lead.location,
    });
    if (guard.status === "out-of-area" && !previewOnly) {
      const flaggedDrip: Record<string, any> = {
        ...applyLicensedGuardToZipDrip(
          {
            ...existingDrip,
            zipCodes: cleanZips,
            cityStateQueries: effectiveCityStates,
          },
          guard
        ),
        confirmationSentAt:
          existingDrip.confirmationSentAt || new Date().toISOString(),
      };
      await supabase
        .from("leads")
        .update({
          qualification_data: {
            ...(lead.qualification_data || {}),
            zip_drip: flaggedDrip,
          },
        })
        .eq("id", lead.id);
      await ensureLicensedStateTask(supabase, {
        tenantId,
        lead,
        detectedState: guard.outStates[0],
        licensedStates,
        stage: flaggedDrip.referralNeeded
          ? "referral-needed"
          : "confirmation-sent",
      });
      return NextResponse.json({
        ok: false,
        blocked: true,
        smsSent: false,
        matchCount: 0,
        matches: [],
        diagnostic: licensedGuardDiagnostic(flaggedDrip),
        confirmationMessage: buildLocationConfirmationMessage({
          detectedState: guard.outStates[0],
          licensedStates,
        }),
        zipDrip: flaggedDrip,
      });
    }

    const matches = await pullLiveMatchesForZipDrip({
      supabase,
      tenantId,
      zipCodes: cleanZips,
      cityStateQueries: effectiveCityStates,
      maxPrice: Number(maxPrice || 0) || undefined,
      minBeds: Number(minBeds || 0) || undefined,
      minBaths: Number(minBaths || 0) || undefined,
      sortCheapest: Boolean(sortCheapest),
      wantLand,
      limit: 16,
    });

    if (previewOnly) {
      return NextResponse.json({
        ok: true,
        count: matches.length,
        matches,
        diagnostic:
          matches.length === 0
            ? zeroMatchDiagnostic({
                ...existingDrip,
                zipCodes: cleanZips,
                cityStateQueries: effectiveCityStates,
                maxPrice: Number(maxPrice || 0) || existingDrip.maxPrice,
                wantLand,
              })
            : null,
      });
    }

    const nowIso = new Date().toISOString();
    const matchPageUrl = `${SITE_URL}/p/matches/${lead.id}`;
    const nextSendIso = new Date(
      Date.now() + Math.max(1, Number(frequencyDays || 3)) * 86400 * 1000
    ).toISOString();

    const updatedZipDrip = {
      ...existingDrip,
      enabled: true,
      towns: Array.isArray(towns) && towns.length > 0 ? towns : existingDrip.towns || [],
      zipCodes: cleanZips,
      cityStateQueries: effectiveCityStates,
      wantLand,
      keywords: wantLand
        ? Array.from(new Set([...(existingDrip.keywords || []), "Land / Acreage"]))
        : (existingDrip.keywords || []).filter((k: string) => !/land|acreage/i.test(k)),
      maxPrice: Number(maxPrice || 0) || null,
      minBeds: Number(minBeds || 0) || null,
      minBaths: Number(minBaths || 0) || null,
      sortCheapest: Boolean(sortCheapest),
      frequencyDays: Math.max(1, Number(frequencyDays || 3)),
      cachedMatches: matches,
      matchPageUrl,
      lastPulledAt: nowIso,
      lastSentAt: sendSmsNow ? nowIso : existingDrip.lastSentAt || null,
      next_send_at: nextSendIso,
      sendsCount: Number(existingDrip.sendsCount || 0) + (sendSmsNow ? 1 : 0),
    };

    const areaDisplay =
      updatedZipDrip.towns?.length > 0
        ? `${updatedZipDrip.towns.slice(0, 3).join(", ")} (ZIPs: ${cleanZips.join(", ")})`
        : cleanZips.length > 0
          ? `ZIP ${cleanZips.join(", ")}`
          : effectiveCityStates.join(", ");

    let smsSent = false;
    let smsBody = "";

    if (sendSmsNow && lead.phone && !lead.sms_opted_out && lead.status !== "Archived / DNC") {
      const rawFirst = String(lead.full_name || "").trim().split(/\s+/)[0] || "";
      const firstName =
        !rawFirst || /^(sms|inbound|unnamed|lead|prospect)/i.test(rawFirst)
          ? "there"
          : rawFirst;
      const agentName = tenant?.agent_name || tenant?.brokerage || "our team";

      const isConfirmed = Boolean(existingDrip.confirmed);
      const countNote = matches.length > 0 ? `${matches.length} active properties` : "current homes";

      smsBody = isConfirmed
        ? `Hi ${firstName}! ${agentName} here — I pulled ${countNote} with photos & prices in ${areaDisplay}: ${matchPageUrl} Tap any home you like and let me know which ones catch your eye! (Reply STOP to opt out)`
        : `Hi ${firstName}! It's ${agentName}'s team — I put together ${countNote} with photos & prices in ${areaDisplay}: ${matchPageUrl} Do these zip codes (${cleanZips.join(", ")}) cover everywhere you want, or should I add/remove any? (Reply STOP to opt out)`;

      const fromPhone =
        formatE164(
          tenant?.twilio_phone_number ||
            tenant?.mainline_phone_number ||
            process.env.TWILIO_PHONE_NUMBER
        ) || "";
      const toPhone = formatE164(lead.phone) || String(lead.phone).trim();

      if (fromPhone && toPhone) {
        smsSent = await sendTwilioSms({ to: toPhone, from: fromPhone, body: smsBody });
        if (smsSent) {
          await supabase.from("lead_messages").insert([
            {
              lead_id: lead.id,
              direction: "OUTBOUND",
              body: `[Zip Property Drip • ${cleanZips.join(", ")}] ${smsBody}`,
            },
          ]);
        }
      }
    }

    const nextQual = {
      ...(lead.qualification_data || {}),
      location: updatedZipDrip.towns?.join(", ") || `ZIP ${cleanZips.join(", ")}`,
      saved_search: {
        ...(lead.qualification_data?.saved_search || {}),
        zipCode: cleanZips[0],
        zipCodes: cleanZips,
        maxPrice: updatedZipDrip.maxPrice,
        minBeds: updatedZipDrip.minBeds,
      },
      zip_drip: updatedZipDrip,
      next_step: {
        label: `Zip Property Drip (${cleanZips.slice(0, 3).join(", ")})`,
        channel: "SMS",
        scheduled_at: nextSendIso,
        status: "scheduled",
      },
    };

    await supabase
      .from("leads")
      .update({
        lead_role:
          !lead.lead_role || lead.lead_role === "Unclassified"
            ? "Buyer"
            : lead.lead_role,
        location: lead.location || nextQual.location,
        ...(updatedZipDrip.maxPrice && !lead.estimated_value
          ? { estimated_value: updatedZipDrip.maxPrice }
          : {}),
        qualification_data: nextQual,
        ...(smsSent
          ? {
              last_contacted_at: nowIso,
              last_activity_label: `Zip Drip Sent (${matches.length} homes in ${cleanZips.join(", ")})`,
              last_activity_at: nowIso,
            }
          : {}),
      })
      .eq("id", lead.id);

    return NextResponse.json({
      ok: true,
      smsSent,
      matchCount: matches.length,
      diagnostic: matches.length === 0 ? zeroMatchDiagnostic(updatedZipDrip) : null,
      matchPageUrl,
      matches,
      zipDrip: updatedZipDrip,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to pull and send zip matches" },
      { status: 500 }
    );
  }
}
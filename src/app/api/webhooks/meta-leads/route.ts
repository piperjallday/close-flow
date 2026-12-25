import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { formatE164 } from "@/lib/formatE164";
import { sendTwilioSms } from "@/lib/autonomous-fulfillment";
import {
  canContactLeadNow,
  getNextAllowedOutreachIso,
} from "@/lib/complianceSchedule";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const GRAPH_VERSION = "v21.0";

// GET /api/webhooks/meta-leads -> Meta Developer Dashboard Webhook Verification
export async function GET(req: NextRequest) {
  const mode = (req.nextUrl.searchParams.get("hub.mode") || "").trim();
  const token = (req.nextUrl.searchParams.get("hub.verify_token") || "").trim();
  const challenge = req.nextUrl.searchParams.get("hub.challenge");

  const envToken = (process.env.META_WEBHOOK_VERIFY_TOKEN || "").trim();
  const validTokens = new Set(
    [envToken, "operreach_meta_leads_2026"].filter(Boolean)
  );

  if (mode === "subscribe" && validTokens.has(token) && challenge !== null) {
    return new NextResponse(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }

  return NextResponse.json(
    { error: "Webhook verification failed." },
    { status: 403 }
  );
}

function extractField(
  fieldData: Array<{ name?: string; values?: string[] }>,
  patterns: RegExp[]
): string {
  for (const pat of patterns) {
    const hit = fieldData.find((f) => pat.test(String(f?.name || "")));
    const val = hit?.values?.[0]?.trim();
    if (val) return val;
  }
  return "";
}

// POST /api/webhooks/meta-leads -> Instant Form Lead Capture & AI Nurture Trigger
export async function POST(req: NextRequest) {
  try {
    const payload = await req.json();

    if (payload?.object !== "page" || !Array.isArray(payload?.entry)) {
      return NextResponse.json({ received: true, ignored: true });
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    const results: Array<Record<string, any>> = [];

    for (const entry of payload.entry) {
      const pageId = String(entry?.id || "").trim();
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];

      for (const change of changes) {
        if (change?.field !== "leadgen") continue;
        const val = change?.value || {};
        const leadgenId = String(val.leadgen_id || "").trim();
        const formId = String(val.form_id || "").trim();
        const adId = String(val.ad_id || "").trim();
        const eventPageId = String(val.page_id || pageId).trim();

        if (!leadgenId) continue;

        // 1. Resolve matching workspace tenant by meta_page_id or campaign form_id
        let tenant: any = null;

        if (eventPageId) {
          const { data } = await supabase
            .from("tenants")
            .select("*")
            .eq("meta_page_id", eventPageId)
            .limit(1)
            .maybeSingle();
          tenant = data;
        }

        let matchedCampaign: any = null;
        if (formId || adId) {
          const orFilters = [
            formId ? `meta_form_id.eq.${formId}` : "",
            adId ? `meta_ad_id.eq.${adId}` : "",
          ]
            .filter(Boolean)
            .join(",");

          if (orFilters) {
            const { data: camp } = await supabase
              .from("ad_campaigns")
              .select("*")
              .or(orFilters)
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle();
            matchedCampaign = camp;

            if (!tenant && camp?.tenant_id) {
              const { data: campTenant } = await supabase
                .from("tenants")
                .select("*")
                .eq("id", camp.tenant_id)
                .maybeSingle();
              tenant = campTenant;
            }
          }
        }

        if (!tenant) {
          const { data: fallbackTenant } = await supabase
            .from("tenants")
            .select("*")
            .not("meta_access_token", "is", null)
            .order("created_at", { ascending: true })
            .limit(1)
            .maybeSingle();
          tenant = fallbackTenant;
        }

        if (!tenant) {
          results.push({ leadgenId, error: "No matching workspace tenant" });
          continue;
        }

        // 2. Fetch full lead details from Meta Graph API
        const accessToken =
          tenant.meta_page_access_token ||
          tenant.meta_access_token ||
          process.env.META_SYSTEM_USER_TOKEN ||
          "";

        let fullName = "";
        let email = "";
        let rawPhone = "";
        let formName = matchedCampaign?.name || "Facebook Instant Form";

        if (accessToken) {
          const leadRes = await fetch(
            `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(
              leadgenId
            )}?fields=created_time,field_data,ad_name,campaign_name,form_id&access_token=${encodeURIComponent(
              accessToken
            )}`,
            { cache: "no-store" }
          );
          const leadJson = await leadRes.json().catch(() => ({}));

          if (Array.isArray(leadJson?.field_data)) {
            const fields = leadJson.field_data;
            fullName = extractField(fields, [/^full_name$/i, /name/i]);
            if (!fullName) {
              const first = extractField(fields, [/^first_name$/i]);
              const last = extractField(fields, [/^last_name$/i]);
              fullName = [first, last].filter(Boolean).join(" ").trim();
            }
            email = extractField(fields, [/^email$/i, /email/i]).toLowerCase();
            rawPhone = extractField(fields, [
              /^phone_number$/i,
              /^phone$/i,
              /phone/i,
            ]);
          }

          if (leadJson?.campaign_name && !matchedCampaign?.name) {
            formName = String(leadJson.campaign_name);
          }
        }

        const formattedPhone = formatE164(rawPhone) || rawPhone.trim() || null;
        const displayFullName =
          fullName ||
          (email ? email.split("@")[0] : "") ||
          (formattedPhone
            ? `Facebook Lead (${formattedPhone})`
            : "Facebook Ad Lead");

        const leadRole =
          matchedCampaign?.lead_target_type === "Seller" ? "Seller" : "Buyer";
        const locationLabel = matchedCampaign?.location_label || null;
        const tz = tenant.timezone || "America/New_York";
        const nowIso = new Date().toISOString();

        // Schedule compliant follow-up inside 9 AM - 7 PM non-holiday window
        const contactCheck = canContactLeadNow(new Date(), tz);
        const nextAllowedIso = contactCheck.allowed
          ? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
          : getNextAllowedOutreachIso(new Date(), tz);

        const nextStep = contactCheck.allowed
          ? {
              label: "Instant SMS Sent — Next AI Follow-Up Queued",
              channel: "SMS",
              scheduled_at: getNextAllowedOutreachIso(
                new Date(Date.now() + 24 * 60 * 60 * 1000),
                tz
              ),
              status: "scheduled",
            }
          : {
              label: "Queued for Next Business Window (Holiday / Quiet Hours)",
              channel: "SMS",
              scheduled_at: nextAllowedIso,
              status: "scheduled",
            };

        const stamp = new Date().toLocaleString("en-US", {
          timeZone: tz,
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        });

        const intakeNote = `[${stamp} • Meta Lead Ad Captured] Form/Campaign: ${formName}${
          locationLabel ? ` (${locationLabel})` : ""
        } • Leadgen ID: ${leadgenId}`;

        // 3. Deduplicate against existing workspace leads by phone or email
        let existingLead: any = null;
        const digits10 = (formattedPhone || "").replace(/\D/g, "").slice(-10);

        if (digits10.length === 10 || email) {
          const dedupeClauses = [
            formattedPhone ? `phone.eq.${formattedPhone}` : "",
            digits10.length === 10 ? `phone.ilike.%${digits10}` : "",
            email ? `email.ilike.${email}` : "",
          ]
            .filter(Boolean)
            .join(",");

          const { data: found } = await supabase
            .from("leads")
            .select("*")
            .eq("tenant_id", tenant.id)
            .or(dedupeClauses)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          existingLead = found;
        }

        let savedLeadId: string | null = null;
        const isDnc = Boolean(
          existingLead?.opted_out ||
            existingLead?.sms_opted_out ||
            existingLead?.status === "Archived / DNC"
        );

        if (existingLead?.id) {
          savedLeadId = existingLead.id;
          const prevQual = existingLead.qualification_data || {};
          await supabase
            .from("leads")
            .update({
              full_name:
                /^(inbound caller|sms lead|facebook)/i.test(
                  String(existingLead.full_name || "")
                ) && fullName
                  ? fullName
                  : existingLead.full_name,
              ...(email && !existingLead.email ? { email } : {}),
              ...(formattedPhone && !existingLead.phone
                ? { phone: formattedPhone }
                : {}),
              ...(locationLabel && !existingLead.location
                ? { location: locationLabel }
                : {}),
              ...(!existingLead.lead_role ||
              existingLead.lead_role === "Unclassified"
                ? { lead_role: leadRole }
                : {}),
              qualification_score: Math.max(
                Number(existingLead.qualification_score || 0),
                80
              ),
              intent_score: Math.max(
                Number(existingLead.intent_score || 0),
                80
              ),
              last_activity_label: `Meta Ad Lead: ${formName.slice(0, 38)}`,
              last_activity_at: nowIso,
              qualification_data: {
                ...prevQual,
                meta_leadgen_id: leadgenId,
                meta_form_id: formId || null,
                meta_ad_id: adId || null,
                campaign_name: formName,
                ...(!isDnc ? { next_step: nextStep } : {}),
              },
              notes: [intakeNote, existingLead.notes || ""]
                .filter(Boolean)
                .join("\n"),
            })
            .eq("id", existingLead.id);
        } else {
          const insertPayload: Record<string, any> = {
            tenant_id: tenant.id,
            full_name: displayFullName,
            email: email || null,
            phone: formattedPhone,
            location: locationLabel,
            lead_role: leadRole,
            status: "New Leads",
            tag: `Meta Ad • ${leadRole}`,
            source: "Facebook & Instagram Ad",
            added_via: formName.slice(0, 60),
            qualification_score: 82,
            intent_score: 82,
            last_activity_label: `Captured from ${formName.slice(0, 36)}`,
            last_activity_at: nowIso,
            qualification_data: {
              lead_role_confirmed: true,
              asset_type: leadRole,
              meta_leadgen_id: leadgenId,
              meta_form_id: formId || null,
              meta_ad_id: adId || null,
              campaign_name: formName,
              routing_lane: "NURTURE_DRIP",
              next_step: nextStep,
            },
            notes: intakeNote,
          };

          const { data: created, error: insErr } = await supabase
            .from("leads")
            .insert([insertPayload])
            .select("id")
            .single();

          if (insErr && !created) {
            const retry = await supabase
              .from("leads")
              .insert([
                {
                  tenant_id: tenant.id,
                  full_name: displayFullName,
                  email: email || null,
                  phone: formattedPhone,
                  status: "New Leads",
                  tag: `Meta Ad • ${leadRole}`,
                },
              ])
              .select("id")
              .single();
            savedLeadId = retry.data?.id || null;
          } else {
            savedLeadId = created?.id || null;
          }
        }

        // 4. Instant Speed-to-Lead Welcome SMS (Only during compliant non-holiday hours)
        const fromPhone = formatE164(
          tenant.twilio_phone_number || process.env.TWILIO_PHONE_NUMBER
        );
        const toLeadPhone = formatE164(formattedPhone || "");

        if (
          savedLeadId &&
          !isDnc &&
          contactCheck.allowed &&
          tenant.automation_enabled !== false &&
          fromPhone &&
          toLeadPhone
        ) {
          const firstName = displayFullName.split(" ")[0] || "there";
          const assistantName = String(
            tenant.ai_assistant_name || "Alex"
          ).trim();
          const agentName = String(tenant.agent_name || "our team").trim();
          const brokerage = String(
            tenant.brokerage || tenant.name || ""
          ).trim();

          const welcomeSms =
            leadRole === "Seller"
              ? `Hi ${firstName}! This is ${assistantName} with ${agentName}${
                  brokerage ? ` at ${brokerage}` : ""
                }. We just received your home valuation inquiry${
                  locationLabel ? ` around ${locationLabel}` : ""
                }! Are you thinking about selling soon, or mainly checking your updated equity? (Reply STOP to opt out)`
              : `Hi ${firstName}! This is ${assistantName} with ${agentName}${
                  brokerage ? ` at ${brokerage}` : ""
                }. Thanks for checking out our property${
                  locationLabel ? ` in ${locationLabel}` : ""
                } on Facebook! Would you like the full details or to set up a time to see it? (Reply STOP to opt out)`;

          const sent = await sendTwilioSms({
            to: toLeadPhone,
            from: fromPhone,
            body: welcomeSms,
          });

          if (sent) {
            await supabase
              .from("leads")
              .update({
                status: "Contacted",
                last_contacted_at: nowIso,
                last_activity_label: "Instant Ad Welcome SMS Sent",
                last_activity_at: nowIso,
              })
              .eq("id", savedLeadId);

            await supabase.from("lead_messages").insert([
              {
                lead_id: savedLeadId,
                direction: "OUTBOUND",
                body: `[Meta Ad Speed-to-Lead SMS] ${welcomeSms}`,
              },
            ]);
          }
        }

        // 5. Notify Agent via SMS
        const agentPhone = formatE164(
          tenant.agent_alert_phone || tenant.agent_transfer_phone
        );
        if (agentPhone && fromPhone) {
          await sendTwilioSms({
            to: agentPhone,
            from: fromPhone,
            body: `[NEW META AD LEAD] ${displayFullName} (${
              formattedPhone || email || "No phone"
            }) from "${formName.slice(0, 45)}". ${
              contactCheck.allowed
                ? "AI welcome text sent!"
                : "Queued for next business window."
            }`,
          });
        }

        results.push({
          leadgenId,
          leadId: savedLeadId,
          fullName: displayFullName,
          queuedFor: nextStep.scheduled_at,
        });
      }
    }

    return NextResponse.json({ received: true, processed: results });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Meta leadgen webhook error" },
      { status: 500 }
    );
  }
}
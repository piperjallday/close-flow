import { cleanHumanAreaName } from "@/lib/cleanArea";
import { sendConnectedEmail } from "@/lib/connectedEmail";
import { recordActivityLog } from "@/lib/activityLogger";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { formatE164 } from "@/lib/formatE164";
import { sendTwilioSms } from "@/lib/autonomous-fulfillment";
import {
  canContactLeadNow,
  getNextAllowedOutreachIso,
} from "@/lib/complianceSchedule";
import {
  resolveLeadDripTrack,
  buildNextTrackStep,
  DRIP_TRACK_LABELS,
} from "@/lib/dripTracks";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const GRAPH_VERSION = "v21.0";
const SITE_URL =
  process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
  "https://operreach.com";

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

        const accessToken =
          tenant.meta_page_access_token ||
          tenant.meta_access_token ||
          process.env.META_SYSTEM_USER_TOKEN ||
          "";

        let fullName = "";
        let email = "";
        let rawPhone = "";
        let formTimeline = "";
        let formAddress = "";
        let formBudget = "";
        let formFinancing = "";
        let formSellerIntent = "";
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
            formTimeline = extractField(fields, [
              /timeline/i,
              /time_frame/i,
              /when/i,
              /move/i,
            ]);
            formAddress = extractField(fields, [
              /street_address/i,
              /property_address/i,
              /address/i,
              /city/i,
              /zip/i,
            ]);
            formBudget = extractField(fields, [
              /budget/i,
              /price/i,
              /home_value/i,
            ]);
            formFinancing = extractField(fields, [
              /financing_status/i,
              /financing/i,
              /pre_approved/i,
              /purchase/i,
            ]);
            formSellerIntent = extractField(fields, [
              /seller_intent/i,
              /looking_for/i,
              /selling/i,
            ]);
            if (!formTimeline && formSellerIntent) {
              formTimeline = formSellerIntent;
            }
          }

          if (!matchedCampaign?.name && (leadJson?.campaign_name || leadJson?.ad_name)) {
            formName = [leadJson.campaign_name, leadJson.ad_name]
              .filter(Boolean)
              .join(" — ");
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
        const rawLocLabel = formAddress || matchedCampaign?.location_label || null;
        const locationLabel = rawLocLabel ? cleanHumanAreaName(rawLocLabel, "Northeast Florida") : null;
        const parsedBudget =
          Number(String(formBudget || "").replace(/[^0-9]/g, "")) || 0;
        const tz = tenant.timezone || "America/New_York";
        const nowDate = new Date();
        const nowIso = nowDate.toISOString();
        const nowMs = nowDate.getTime();

        const contactCheck = canContactLeadNow(nowDate, tz);
        const nextAllowedIso = getNextAllowedOutreachIso(nowDate, tz);

        // Keep new paid ad leads on ad_speed (multi-call retries) unless they explicitly selected a 6-12+ month timeline
        const syntheticAdLead = {
          source: "Facebook & Instagram Ad",
          added_via: formName,
          tag: `Meta Ad - ${leadRole}`,
          qualification_score: 50,
          qualification_data: {
            leadgen_id: leadgenId,
            ad_id: adId || null,
            form_id: formId || null,
            campaign_name: formName,
            form_timeline: formTimeline || null,
          },
        };

        const resolvedTrack = /\b(6\s*-\s*12|12\s*\+?\s*months?|next\s*year|just\s*browsing)\b/i.test(
          formTimeline
        )
          ? resolveLeadDripTrack(syntheticAdLead, { timeline: formTimeline })
          : "ad_speed";

        const daytimeTrackNextStep = buildNextTrackStep({
          lead: syntheticAdLead,
          track: resolvedTrack,
          stepIndex: 0,
          nowMs,
          timeZone: tz,
          callAttempts: 0,
        });

        const nextStep = contactCheck.allowed
          ? daytimeTrackNextStep
          : {
              label: "Queued Ad Speed-to-Lead Morning Call & SMS",
              channel: formattedPhone ? "Call" : "SMS",
              scheduled_at: nextAllowedIso,
              status: "scheduled",
              track: resolvedTrack,
              step_index: 0,
            };

        const revivalQueue = !contactCheck.allowed && formattedPhone
          ? {
              sms_status: "queued",
              call_status: "queued",
              scheduled_at: nextAllowedIso,
              queued_at: nowIso,
            }
          : undefined;

        const stamp = nowDate.toLocaleString("en-US", {
          timeZone: tz,
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        });

        const intakeNote = `[${stamp} \u2022 Meta Lead Ad Captured] Form/Campaign: ${formName}${
          locationLabel ? ` (${locationLabel})` : ""
        }${formTimeline ? ` \u2022 Timeline/Intent: ${formTimeline}` : ""}${
          formFinancing ? ` \u2022 Financing: ${formFinancing}` : ""
        } \u2022 Leadgen ID: ${leadgenId}`;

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
              ...(parsedBudget && !existingLead.estimated_value
                ? { estimated_value: parsedBudget }
                : {}),
              ...(!existingLead.lead_role ||
              existingLead.lead_role === "Unclassified"
                ? { lead_role: leadRole }
                : {}),
              ...(!isDnc ? { tcpa_consent: true, tcpa_consent_at: nowIso } : {}),
              qualification_score: Math.max(
                Number(existingLead.qualification_score || 0),
                84
              ),
              intent_score: Math.max(
                Number(existingLead.intent_score || 0),
                84
              ),
              last_activity_label: `Meta Ad Lead: ${formName.slice(0, 38)}`,
              last_activity_at: nowIso,
              qualification_data: {
                ...prevQual,
                leadgen_id: leadgenId,
                meta_leadgen_id: leadgenId,
                meta_form_id: formId || null,
                meta_ad_id: adId || null,
                campaign_name: formName,
                ...(formTimeline ? { timeline: formTimeline } : {}), ...(formFinancing ? { financing_status: formFinancing } : {}), ...(formSellerIntent ? { seller_intent: formSellerIntent } : {}),
                ...(formBudget ? { budget: formBudget } : {}),
                ...(!isDnc
                  ? {
                      drip_track: resolvedTrack,
                      drip_track_label: DRIP_TRACK_LABELS[resolvedTrack],
                      drip_step_index: 0,
                      next_step: nextStep,
                      ...(revivalQueue ? { revival_queue: revivalQueue } : {}),
                    }
                  : {}),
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
            ...(parsedBudget ? { estimated_value: parsedBudget } : {}),
            lead_role: leadRole,
            status: "New Leads",
            tag: `Meta Ad \u2022 ${leadRole}`,
            source: "Facebook & Instagram Ad",
            added_via: formName.slice(0, 60),
            tcpa_consent: true,
            tcpa_consent_at: nowIso,
            sms_opted_out: false,
            qualification_score: 50,
            intent_score: 50,
            last_activity_label: `Captured from ${formName.slice(0, 36)}`,
            last_activity_at: nowIso,
            qualification_data: {
              lead_role_confirmed: true,
              asset_type: leadRole,
              leadgen_id: leadgenId,
              meta_leadgen_id: leadgenId,
              meta_form_id: formId || null,
              meta_ad_id: adId || null,
              campaign_name: formName,
              ...(formTimeline ? { timeline: formTimeline } : {}), ...(formFinancing ? { financing_status: formFinancing } : {}), ...(formSellerIntent ? { seller_intent: formSellerIntent } : {}),
              ...(formBudget ? { budget: formBudget } : {}),
              drip_track: resolvedTrack,
              drip_track_label: DRIP_TRACK_LABELS[resolvedTrack],
              drip_step_index: 0,
              routing_lane: "NURTURE_DRIP",
              next_step: nextStep,
              ...(revivalQueue ? { revival_queue: revivalQueue } : {}),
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
                  tag: `Meta Ad \u2022 ${leadRole}`,
                  qualification_data: insertPayload.qualification_data,
                },
              ])
              .select("id")
              .single();
            savedLeadId = retry.data?.id || null;
          } else {
            savedLeadId = created?.id || null;
          }
        }

        const fromPhone = formatE164(
          tenant.twilio_phone_number || process.env.TWILIO_PHONE_NUMBER
        );
        const toLeadPhone = formatE164(formattedPhone || "");
        let welcomeSmsSent = false;
        let autoCallLaunched = false;

        // 4A. Instant Speed-to-Lead Welcome SMS (Business Hours)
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

          // Match the exact listing from campaign or formName so we can include a tracked property photo link
          let matchedListingId: string | null = matchedCampaign?.listing_id || null;
          let matchedListingAddress: string = "";
          if (matchedListingId) {
            const { data: lRow } = await supabase
              .from("listings")
              .select("id, address")
              .eq("id", matchedListingId)
              .maybeSingle();
            if (lRow?.id) matchedListingAddress = String(lRow.address || "");
          } else {
            const { data: tenantListings } = await supabase
              .from("listings")
              .select("id, address")
              .eq("tenant_id", tenant.id)
              .order("created_at", { ascending: false })
              .limit(40);
            const needle = `${formName} ${formAddress || ""}`.toLowerCase();
            const hit = (tenantListings || []).find((l: any) => {
              const street = String(l.address || "").split(",")[0].trim().toLowerCase();
              return street.length >= 6 && needle.includes(street);
            });
            if (hit?.id) {
              matchedListingId = hit.id;
              matchedListingAddress = String(hit.address || "");
            }
          }

          const trackedPhotoUrl = matchedListingId
            ? `${SITE_URL}/p/${matchedListingId}/photos?lead=${savedLeadId}`
            : "";
          const photoLine = trackedPhotoUrl
            ? ` Here are the photos & full details: ${trackedPhotoUrl}`
            : "";

          const platformLabel = /instagram|\big\b/i.test(String(formName || "")) ? "Instagram" : "Facebook";
          const welcomeSms =
            leadRole === "Seller"
              ? `Hi ${firstName}! Thanks for reaching out about your property! This is ${assistantName} with ${agentName}'s team${
                  brokerage ? ` at ${brokerage}` : ""
                }. I'd be happy to help you get a better idea of what your home could be worth. Are you mainly curious about its current value, or have you been thinking about selling? Reply STOP to opt out.`
              : `Hi ${firstName}! Thanks for checking out ${
                  matchedListingAddress ? matchedListingAddress : "our property"
                } on ${platformLabel}! This is ${assistantName} with ${agentName}'s team${
                  brokerage ? ` at ${brokerage}` : ""
                }.${
                  trackedPhotoUrl
                    ? ` Here's the full photo gallery and property details: ${trackedPhotoUrl}.`
                    : ""
                } Quick question: Would you like to know more about this home, or are you looking at a few different options? Reply STOP to opt out.`;

          welcomeSmsSent = await sendTwilioSms({
            to: toLeadPhone,
            from: fromPhone,
            body: welcomeSms,
          });

          if (welcomeSmsSent) {
            await Promise.all([
              supabase
                .from("leads")
                .update({
                  status: "Contacted",
                  last_contacted_at: nowIso,
                  last_activity_label: "Instant Ad Speed-to-Lead SMS Sent",
                  last_activity_at: nowIso,
                })
                .eq("id", savedLeadId),
              supabase.from("lead_messages").insert([
                {
                  lead_id: savedLeadId,
                  direction: "OUTBOUND",
                  body: `[Meta Ad Speed-to-Lead SMS] ${welcomeSms}`,
                },
              ]),
              recordActivityLog({
                tenantId: tenant.id,
                leadId: savedLeadId,
                leadName: displayFullName,
                leadPhone: toLeadPhone,
                category: "sms_outbound",
                title: `Ad Speed-to-Lead SMS Sent to ${displayFullName}`,
                detail: welcomeSms,
                href: "/leads",
              }),
            ]);
          }

          // Also fire immediate Connected Gmail if lead has email & Gmail is attached
          if (email && tenant.mainline_config?.connected_email?.access_token) {
            const cleanAreaForEmail = cleanHumanAreaName(locationLabel, "Northeast Florida");
            const bookingUrlForEmail = String(
              tenant.booking_url || tenant.mainline_config?.booking_url || ""
            ).trim();
            const emailSubj =
              leadRole === "Seller"
                ? `Your ${cleanAreaForEmail} Home Value & Sold Comps — ${agentName}`
                : `${cleanAreaForEmail} Homes & Off-Market Matches — ${agentName}`;
            const emailBody = [
              `Hi ${firstName},`,
              "",
              leadRole === "Seller"
                ? `Thanks for requesting an updated look at home values in ${cleanAreaForEmail}! I'm pulling together the closest recent neighborhood sales so you have an accurate pricing baseline.`
                : `Thanks for checking out our ${cleanAreaForEmail} listings! Whether you're actively house-hunting or just keeping an eye on prices, we'd love to send you only the homes that actually fit what you want.`,
              "",
              leadRole === "Seller"
                ? "Reply directly to this email with any upgrades you've made recently, or let me know your ideal timeline."
                : "Reply to this email with your ideal price range, bedroom count, or must-haves and I'll narrow your shortlist right away.",
              bookingUrlForEmail
                ? `\nWant to hop on a quick 10-minute strategy call with ${agentName}? Pick any open time on the calendar here:\n${bookingUrlForEmail}`
                : "",
            ]
              .filter(Boolean)
              .join("\n");

            const emRes = await sendConnectedEmail({
              supabase,
              tenant,
              toEmail: email,
              toName: displayFullName,
              subject: emailSubj,
              textBody: emailBody,
            });
            if (emRes.ok) {
              await Promise.all([
                supabase.from("lead_messages").insert([
                  {
                    lead_id: savedLeadId,
                    direction: "OUTBOUND",
                    body: `[Connected Gmail Sent • Speed-to-Lead] To ${email}: ${emailBody}`,
                  },
                ]),
                recordActivityLog({
                  tenantId: tenant.id,
                  leadId: savedLeadId,
                  leadName: displayFullName,
                  leadPhone: email,
                  category: "email_outbound",
                  title: `Connected Gmail Sent to ${displayFullName}`,
                  detail: `Subject: ${emailSubj}\n\n${emailBody}`,
                  href: "/leads",
                }),
              ]);
            }
          }
        }

        // 4B. Instant Speed-to-Lead Outbound AI Phone Call (Sub-60s during Business Hours)
        const hasLiveVoice = Boolean(
          (tenant.retell_api_key || process.env.RETELL_API_KEY) &&
            (tenant.retell_agent_id ||
              process.env.RETELL_MASTER_AGENT_ID ||
              process.env.RETELL_AGENT_ID) &&
            (tenant.mainline_phone_number ||
              tenant.retell_from_number ||
              tenant.twilio_phone_number ||
              process.env.TWILIO_PHONE_NUMBER)
        );

        if (
          savedLeadId &&
          !isDnc &&
          contactCheck.allowed &&
          tenant.automation_enabled !== false &&
          hasLiveVoice &&
          toLeadPhone
        ) {
          const dialRes = await fetch(`${SITE_URL}/api/call-center/dial`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              tenantId: tenant.id,
              leadIds: [savedLeadId],
              sessionName: `Auto Speed-to-Lead (Meta Ad: ${formName.slice(0, 32)})`,
              scheduledFor: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
              simulate: false,
            }),
          }).catch(() => null);

          autoCallLaunched = Boolean(dialRes?.ok);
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
                ? autoCallLaunched
                  ? "AI Speed-to-Lead call + welcome SMS launched!"
                  : "AI welcome SMS sent!"
                : "Queued for 9:05 AM Speed-to-Lead call & SMS."
            }`,
          });
        }

        results.push({
          leadgenId,
          leadId: savedLeadId,
          fullName: displayFullName,
          dripTrack: resolvedTrack,
          welcomeSmsSent,
          autoCallLaunched,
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
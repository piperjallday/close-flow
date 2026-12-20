import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { sendTwilioSms } from "@/lib/autonomous-fulfillment";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || "https://operreach.com";

function isWithinTcpaHours(): boolean {
  const estHour = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      hour: "numeric",
      hour12: false,
    }).format(new Date())
  );
  return estHour >= 9 && estHour < 19;
}

function isCobrokeAgent(lead: any): boolean {
  if (!lead) return false;
  if (lead.qualification_data?.is_cobroke_agent) return true;
  if (lead.outreach_track === "paused") return true;
  const roleStr = String(lead.lead_role || "").toLowerCase();
  const tagStr = String(lead.tag || "").toLowerCase();
  return (
    roleStr.includes("agent") ||
    tagStr.includes("co-broke") ||
    tagStr.includes("agent")
  );
}

export async function GET(request: Request) {
  try {
    const authHeader = request.headers.get("authorization");
    if (
      process.env.CRON_SECRET &&
      authHeader !== `Bearer ${process.env.CRON_SECRET}`
    ) {
      return NextResponse.json({ error: "Unauthorized cron call" }, { status: 401 });
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseKey) {
      return NextResponse.json({ error: "Missing Supabase credentials" }, { status: 500 });
    }

    const supabase = createClient(supabaseUrl, supabaseKey);

    const [{ data: tenants }, { data: leads, error: leadsErr }, { data: allListings }] =
      await Promise.all([
        supabase
          .from("tenants")
          .select("id, name, brokerage, twilio_phone_number, booking_url"),
        supabase.from("leads").select("*").eq("sms_opted_out", false).limit(250),
        supabase
          .from("listings")
          .select("id, tenant_id, address, price, beds, baths, sqft, status, created_at")
          .order("created_at", { ascending: false })
          .limit(300),
      ]);

    if (leadsErr || !leads) {
      return NextResponse.json(
        { error: leadsErr?.message || "Could not load leads" },
        { status: 500 }
      );
    }

    const tenantMap = new Map((tenants || []).map((t) => [t.id, t]));
    const fallbackTenant = tenants?.[0];

    const listingsByTenant = new Map<string, any[]>();
    for (const l of allListings || []) {
      if (!l.tenant_id) continue;
      const arr = listingsByTenant.get(l.tenant_id) || [];
      arr.push(l);
      listingsByTenant.set(l.tenant_id, arr);
    }

    const nowMs = Date.now();
    const nowIso = new Date().toISOString();
    const canSendSmsNow = isWithinTcpaHours();

    let ghostDripsSent = 0;
    let anniversariesSent = 0;
    let propertyAlertsSent = 0;

    for (const lead of leads) {
      // Never auto-drip over opted-out leads, leads that requested a human, or fellow real estate agents
      if (
        lead.opted_out ||
        lead.status === "Archived / DNC" ||
        lead.qualification_data?.ai_paused ||
        isCobrokeAgent(lead)
      ) {
        continue;
      }

      const tenant = (lead.tenant_id && tenantMap.get(lead.tenant_id)) || fallbackTenant;
      const workspaceName = tenant?.brokerage || tenant?.name || "OperReach Real Estate";
      const bookingUrl = tenant?.booking_url || "";
      const fromPhone =
        tenant?.twilio_phone_number || process.env.TWILIO_PHONE_NUMBER || "";
      const firstName = (lead.full_name || lead.name || "there").trim().split(" ")[0];
      const area = lead.location || lead.qualification_data?.location || "your target area";

      // ==========================================================
      // A) CLOSED DEALS: 6-Month Equity & 1-Year Anniversary Drip
      // ==========================================================
      if (lead.status === "Closed Deals" && lead.email && process.env.RESEND_API_KEY) {
        const closedBase = lead.closed_at || lead.last_contacted_at || lead.created_at;
        const daysSinceClose = closedBase
          ? (nowMs - new Date(closedBase).getTime()) / (1000 * 60 * 60 * 24)
          : 0;
        const annStage = Number(lead.anniversary_stage || 0);

        let subject = "";
        let bodyHtml = "";
        let nextAnnStage = annStage;

        if (annStage === 0 && daysSinceClose >= 180) {
          nextAnnStage = 1;
          subject = `6-Month Home Equity Check-In — ${workspaceName}`;
          bodyHtml = `<p>Hi ${firstName},</p>
            <p>Happy 6 months in your home! Values around <strong>${area}</strong> have shifted recently — reply to this email if you'd like a quick, no-pressure equity &amp; neighborhood sales snapshot.</p>
            <p>And if any friends or coworkers mention buying or selling this year, I'd love to take great care of them!</p>
            <p style="font-size:12px;color:#6b7280;margin-top:20px;">— ${workspaceName}</p>`;
        } else if (annStage === 1 && daysSinceClose >= 365) {
          nextAnnStage = 2;
          subject = `Happy 1-Year Homeversary, ${firstName}!`;
          bodyHtml = `<p>Hi ${firstName},</p>
            <p>Can you believe it's been a full year? Hope everything with the home has been amazing.</p>
            <p>Want your updated 1-year home valuation or homestead/tax-exemption reminder checklist? Just hit reply and I'll send it right over.</p>
            <p style="font-size:12px;color:#6b7280;margin-top:20px;">— ${workspaceName}</p>`;
        }

        if (nextAnnStage > annStage) {
          const emailRes = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              from:
                process.env.RESEND_FROM_EMAIL ||
                `${workspaceName} <concierge@operreach.com>`,
              to: [lead.email.trim()],
              subject,
              html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;color:#111827;line-height:1.6;">${bodyHtml}</div>`,
            }),
          }).catch(() => null);

          if (emailRes?.ok) {
            anniversariesSent++;
            await supabase
              .from("leads")
              .update({
                anniversary_stage: nextAnnStage,
                last_drip_sent_at: nowIso,
              })
              .eq("id", lead.id);
          }
        }
        continue;
      }

      if (lead.status === "Closed Deals" || lead.status === "Active Offers" || lead.status === "Fav Offers") {
        continue;
      }

      // ==========================================================
      // B) AUTOMATED ZIP-CODE / SAVED-SEARCH PROPERTY ALERTS (Sold & Active)
      // ==========================================================
      const savedSearch = lead.qualification_data?.saved_search;
      if (
        savedSearch &&
        canSendSmsNow &&
        Boolean(lead.tcpa_consent) &&
        lead.phone &&
        fromPhone &&
        lead.tenant_id
      ) {
        const lastAlertAt = lead.qualification_data?.last_property_alert_at;
        const hoursSinceAlert = lastAlertAt
          ? (nowMs - new Date(lastAlertAt).getTime()) / (1000 * 60 * 60)
          : 999;

        if (hoursSinceAlert >= 24) {
          const alreadySentIds = new Set<string>(
            Array.isArray(lead.qualification_data?.sent_listing_ids)
              ? lead.qualification_data.sent_listing_ids
              : []
          );
          const wantSold = savedSearch.listingType === "sold";
          const tenantListings = listingsByTenant.get(lead.tenant_id) || [];

          const freshMatches = tenantListings.filter((l) => {
            if (alreadySentIds.has(l.id)) return false;
            const st = String(l.status || "").toLowerCase();
            const isSold = st.includes("sold") || st.includes("closed");
            if (wantSold && !isSold) return false;
            if (!wantSold && isSold) return false;

            const addr = String(l.address || "").toLowerCase();
            if (savedSearch.zipCode && !addr.includes(String(savedSearch.zipCode))) {
              return false;
            }
            if (
              savedSearch.city &&
              !addr.includes(String(savedSearch.city).toLowerCase())
            ) {
              return false;
            }
            if (savedSearch.minBeds && Number(l.beds || 0) < Number(savedSearch.minBeds)) {
              return false;
            }
            if (savedSearch.maxPrice && Number(l.price || 0) > Number(savedSearch.maxPrice)) {
              return false;
            }
            return true;
          });

          if (freshMatches.length > 0) {
            const top = freshMatches.slice(0, 3);
            const areaLabel = savedSearch.zipCode
              ? `zip ${savedSearch.zipCode}`
              : savedSearch.city || area;
            const lines = top.map((l) => {
              const priceStr = l.price
                ? `$${Number(l.price).toLocaleString()}`
                : "Call for price";
              const specs = [
                l.beds ? `${l.beds}bd` : "",
                l.baths ? `${l.baths}ba` : "",
              ]
                .filter(Boolean)
                .join("/");
              const link = wantSold ? "" : ` ${SITE_URL}/p/${l.id}`;
              return `• ${l.address} — ${priceStr}${specs ? ` (${specs})` : ""}${link}`;
            });

            const alertSms = wantSold
              ? `Hi ${firstName}! New sold comps just posted in ${areaLabel}:\n${lines.join("\n")}\nReply with your address if you'd like an updated value estimate! (Reply STOP to opt out)`
              : `Hi ${firstName}! New homes matching your ${areaLabel} search just hit the market:\n${lines.join("\n")}\nReply with a day/time if you want to tour any of these! (Reply STOP to opt out)`;

            const sent = await sendTwilioSms({
              to: String(lead.phone).trim(),
              from: fromPhone,
              body: alertSms,
            });

            if (sent) {
              propertyAlertsSent++;
              const updatedIds = [...alreadySentIds, ...top.map((l) => l.id)];
              await Promise.all([
                supabase.from("lead_messages").insert([
                  {
                    lead_id: lead.id,
                    direction: "OUTBOUND",
                    body: `[Auto Property Alert] ${alertSms}`,
                  },
                ]),
                supabase
                  .from("leads")
                  .update({
                    last_contacted_at: nowIso,
                    qualification_data: {
                      ...(lead.qualification_data || {}),
                      sent_listing_ids: updatedIds,
                      last_property_alert_at: nowIso,
                    },
                  })
                  .eq("id", lead.id),
              ]);
              continue;
            }
          }
        }
      }

      // ==========================================================
      // C) GHOST FOLLOW-UP DRIP: 24h (Stage 1), 3d (Stage 2), 7d (Stage 3)
      // ==========================================================
      const stage = Number(lead.drip_stage || 0);
      if (stage >= 3) continue;

      const { count: inboundCount } = await supabase
        .from("lead_messages")
        .select("id", { count: "exact", head: true })
        .eq("lead_id", lead.id)
        .eq("direction", "INBOUND");

      if ((inboundCount || 0) > 0) continue;

      const anchorTime = lead.last_drip_sent_at || lead.last_contacted_at || lead.created_at;
      const hoursElapsed = anchorTime
        ? (nowMs - new Date(anchorTime).getTime()) / (1000 * 60 * 60)
        : 0;

      let targetStage = 0;
      let dripText = "";
      let emailSubject = "";

      if (stage === 0 && hoursElapsed >= 24) {
        targetStage = 1;
        emailSubject = `Quick question on ${area}`;
        dripText = `Hi ${firstName}, just making sure my last note didn't get buried! Are you still looking around ${area}, or want me to text you recent sold comps or homes for sale?${
          bookingUrl ? ` Grab a quick 10-min slot anytime here: ${bookingUrl}` : ""
        }`;
      } else if (stage === 1 && hoursElapsed >= 48) {
        targetStage = 2;
        emailSubject = `Off-market & price-drop picks in ${area}`;
        dripText = `Hey ${firstName} — I'm pulling a fresh list of price reductions and recent sales in ${area} today. Reply with your zip code or budget and I'll send the top matches automatically!`;
      } else if (stage === 2 && hoursElapsed >= 96) {
        targetStage = 3;
        emailSubject = `Should I pause updates for ${area}?`;
        dripText = `Hi ${firstName}, I never want to spam you! Have you put your move on hold for now, or would you still like occasional alerts when great deals pop up in ${area}?`;
      }

      if (!targetStage) continue;

      let sentAny = false;
      const score = Number(lead.qualification_score ?? lead.intent_score ?? 50);

      if (lead.email && process.env.RESEND_API_KEY) {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from:
              process.env.RESEND_FROM_EMAIL ||
              `${workspaceName} <concierge@operreach.com>`,
            to: [lead.email.trim()],
            subject: emailSubject,
            html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;color:#111827;line-height:1.6;">
              <p>${dripText}</p>
              <p style="font-size:12px;color:#6b7280;margin-top:20px;">— ${workspaceName}</p>
            </div>`,
          }),
        }).catch(() => null);
        if (res?.ok) sentAny = true;
      }

      if (
        canSendSmsNow &&
        Boolean(lead.tcpa_consent) &&
        score >= 50 &&
        lead.phone &&
        fromPhone
      ) {
        const sent = await sendTwilioSms({
          to: String(lead.phone).trim(),
          from: fromPhone,
          body: `${dripText} (Reply STOP to opt out)`,
        });

        if (sent) {
          sentAny = true;
          await supabase.from("lead_messages").insert([
            {
              lead_id: lead.id,
              direction: "OUTBOUND",
              body: `[Auto-Drip Step ${targetStage}] ${dripText}`,
            },
          ]);
        }
      }

      if (sentAny) {
        ghostDripsSent++;
        await supabase
          .from("leads")
          .update({
            drip_stage: targetStage,
            last_drip_sent_at: nowIso,
          })
          .eq("id", lead.id);
      }
    }

    // ==========================================================
    // D) MULTI-STEP WORKFLOW ENROLLMENTS (Step 2, Step 3, ...)
    // ==========================================================
    let workflowStepsSent = 0;
    try {
      const { data: dueEnrollments } = await supabase
        .from("workflow_enrollments")
        .select("*")
        .eq("status", "active")
        .lte("next_run_at", nowIso)
        .limit(100);

      for (const enrollment of dueEnrollments || []) {
        const [{ data: wf }, { data: lead }] = await Promise.all([
          supabase.from("workflows").select("*").eq("id", enrollment.workflow_id).single(),
          supabase.from("leads").select("*").eq("id", enrollment.lead_id).single(),
        ]);

        if (
          !wf ||
          wf.status !== "Active" ||
          !lead ||
          lead.sms_opted_out ||
          lead.opted_out ||
          lead.qualification_data?.ai_paused ||
          isCobrokeAgent(lead)
        ) {
          await supabase
            .from("workflow_enrollments")
            .update({ status: "stopped", updated_at: nowIso })
            .eq("id", enrollment.id);
          continue;
        }

        const { count: repliesSinceEnroll } = await supabase
          .from("lead_messages")
          .select("id", { count: "exact", head: true })
          .eq("lead_id", lead.id)
          .eq("direction", "INBOUND")
          .gte("created_at", enrollment.enrolled_at);

        if ((repliesSinceEnroll || 0) > 0) {
          await supabase
            .from("workflow_enrollments")
            .update({ status: "replied_stopped", updated_at: nowIso })
            .eq("id", enrollment.id);
          continue;
        }

        const steps = Array.isArray(wf.steps) ? wf.steps : [];
        const stepIdx = Number(enrollment.current_step_index || 1);
        const step = steps[stepIdx];

        if (!step) {
          await supabase
            .from("workflow_enrollments")
            .update({ status: "completed", updated_at: nowIso })
            .eq("id", enrollment.id);
          continue;
        }

        const tenant = tenantMap.get(enrollment.tenant_id) || fallbackTenant;
        const workspaceName = tenant?.brokerage || tenant?.name || "OperReach Real Estate";
        const fromPhone =
          tenant?.twilio_phone_number || process.env.TWILIO_PHONE_NUMBER || "";
        const firstName = (lead.full_name || lead.name || "there").split(" ")[0];
        const rendered = String(step.message || "")
          .replace(/\{\{first_name\}\}/gi, firstName)
          .replace(/\{\{workspace_name\}\}/gi, workspaceName)
          .replace(/\{\{booking_url\}\}/gi, tenant?.booking_url || "");

        let statusLabel = "simulated_sent";
        if (step.channel === "SMS" && canSendSmsNow && lead.phone && fromPhone) {
          const sent = await sendTwilioSms({
            to: String(lead.phone).trim(),
            from: fromPhone,
            body: `${rendered} (Reply STOP to opt out)`,
          });
          statusLabel = sent ? "sent_sms" : "sms_failed";
        } else if (step.channel === "Email" && lead.email && process.env.RESEND_API_KEY) {
          const emailRes = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              from:
                process.env.RESEND_FROM_EMAIL ||
                `${workspaceName} <concierge@operreach.com>`,
              to: [String(lead.email).trim()],
              subject: `${wf.title} — ${workspaceName}`,
              html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;color:#111827;line-height:1.6;"><p>${rendered}</p><p style="font-size:12px;color:#6b7280;margin-top:20px;">— ${workspaceName}</p></div>`,
            }),
          }).catch(() => null);
          statusLabel = emailRes?.ok ? "sent_email" : "email_failed";
        }

        await supabase.from("workflow_logs").insert([
          {
            tenant_id: enrollment.tenant_id,
            workflow_id: wf.id,
            lead_id: lead.id,
            lead_name: lead.full_name || lead.name || "Prospect",
            step_index: stepIdx + 1,
            channel: step.channel,
            message_sent: rendered,
            status: statusLabel,
          },
        ]);

        workflowStepsSent++;

        const nextStep = steps[stepIdx + 1];
        if (nextStep) {
          const deltaDays = Math.max(
            1,
            Number(nextStep.day || stepIdx + 2) - Number(step.day || 0)
          );
          await supabase
            .from("workflow_enrollments")
            .update({
              current_step_index: stepIdx + 1,
              next_run_at: new Date(
                nowMs + deltaDays * 24 * 60 * 60 * 1000
              ).toISOString(),
              updated_at: nowIso,
            })
            .eq("id", enrollment.id);
        } else {
          await supabase
            .from("workflow_enrollments")
            .update({ status: "completed", updated_at: nowIso })
            .eq("id", enrollment.id);
        }
      }
    } catch {
      // Safe fallback if workflow_enrollments table isn't created yet
    }

    return NextResponse.json({
      success: true,
      ghostDripsSent,
      anniversariesSent,
      propertyAlertsSent,
      workflowStepsSent,
      checkedAt: nowIso,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Cron drip failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
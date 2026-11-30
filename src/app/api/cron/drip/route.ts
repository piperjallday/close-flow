import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

function isWithinTcpaHours(): boolean {
  // Check 9:00 AM – 7:30 PM America/New_York safe window
  const estHour = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      hour: "numeric",
      hour12: false,
    }).format(new Date())
  );
  return estHour >= 9 && estHour < 19;
}

export async function GET(request: Request) {
  try {
    // Optional Vercel Cron / Bearer token check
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

    const { data: tenants } = await supabase
      .from("tenants")
      .select("id, name, twilio_phone_number, booking_url");

    const tenantMap = new Map((tenants || []).map((t) => [t.id, t]));
    const fallbackTenant = tenants?.[0];

    const { data: leads, error: leadsErr } = await supabase
      .from("leads")
      .select("*")
      .eq("sms_opted_out", false)
      .limit(200);

    if (leadsErr || !leads) {
      return NextResponse.json(
        { error: leadsErr?.message || "Could not load leads" },
        { status: 500 }
      );
    }

    const nowMs = Date.now();
    const nowIso = new Date().toISOString();
    const canSendSmsNow = isWithinTcpaHours();

    let ghostDripsSent = 0;
    let anniversariesSent = 0;

    for (const lead of leads) {
      const tenant = (lead.tenant_id && tenantMap.get(lead.tenant_id)) || fallbackTenant;
      const workspaceName = tenant?.name || "OperReach Real Estate";
      const bookingUrl = tenant?.booking_url || "";
      const fromPhone =
        tenant?.twilio_phone_number || process.env.TWILIO_PHONE_NUMBER || "";
      const firstName = (lead.full_name || lead.name || "there").trim().split(" ")[0];
      const area = lead.location || "your target area";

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
            <p>Happy 6 months in your home! Values around <strong>${area}</strong> have shifted recently—reply to this email if you'd like a quick, no-pressure equity &amp; neighborhood sales snapshot.</p>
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
                `${workspaceName} <onboarding@resend.dev>`,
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

      // ==========================================================
      // B) GHOST FOLLOW-UP DRIP: 24h (Stage 1), 3d (Stage 2), 7d (Stage 3)
      // ==========================================================
      if (lead.status === "Closed Deals" || lead.status === "Fav Offers") continue;

      const stage = Number(lead.drip_stage || 0);
      if (stage >= 3) continue;

      // Skip if the lead has already replied via inbound SMS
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
        dripText = `Hi ${firstName}, just making sure my last note didn't get buried! Are you still looking around ${area}, or just keeping an eye on prices for now?${
          bookingUrl ? ` Grab a quick 10-min slot anytime here: ${bookingUrl}` : ""
        }`;
      } else if (stage === 1 && hoursElapsed >= 48) {
        // 24h + 48h = Day 3
        targetStage = 2;
        emailSubject = `Off-market & price-drop picks in ${area}`;
        dripText = `Hey ${firstName} — I'm pulling a fresh list of price reductions and seller-credit homes in ${area} today. Want me to send over the top 3 that fit your budget?`;
      } else if (stage === 2 && hoursElapsed >= 96) {
        // Day 3 + 96h = Day 7
        targetStage = 3;
        emailSubject = `Should I pause updates for ${area}?`;
        dripText = `Hi ${firstName}, I never want to spam you! Have you put your move on hold for now, or would you still like occasional alerts when great deals pop up in ${area}?`;
      }

      if (!targetStage) continue;

      let sentAny = false;
      const score = Number(lead.qualification_score ?? lead.intent_score ?? 50);

      // 1. Email-first via Resend (low cost, 24/7 safe)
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
              `${workspaceName} <onboarding@resend.dev>`,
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

      // 2. SMS via Twilio for opted-in WARM/HOT leads (score >= 60) during TCPA safe hours
      if (
        canSendSmsNow &&
        Boolean(lead.tcpa_consent) &&
        score >= 60 &&
        lead.phone &&
        fromPhone &&
        process.env.TWILIO_ACCOUNT_SID &&
        process.env.TWILIO_AUTH_TOKEN
      ) {
        const sid = process.env.TWILIO_ACCOUNT_SID;
        const token = process.env.TWILIO_AUTH_TOKEN;
        const smsRes = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
          {
            method: "POST",
            headers: {
              Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
              "Content-Type": "application/x-www-form-urlencoded",
            },
            body: new URLSearchParams({
              To: lead.phone.trim(),
              From: fromPhone,
              Body: `${dripText} (Reply STOP to opt out)`,
            }),
          }
        ).catch(() => null);

        if (smsRes?.ok) {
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
    // C) MULTI-STEP WORKFLOW ENROLLMENTS (Step 2, Step 3, ...)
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

        if (!wf || wf.status !== "Active" || !lead || lead.sms_opted_out) {
          await supabase
            .from("workflow_enrollments")
            .update({ status: "stopped", updated_at: nowIso })
            .eq("id", enrollment.id);
          continue;
        }

        // Auto-stop if lead replied since enrollment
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
        const workspaceName = tenant?.name || "OperReach Real Estate";
        const fromPhone =
          tenant?.twilio_phone_number || process.env.TWILIO_PHONE_NUMBER || "";
        const firstName = (lead.full_name || lead.name || "there").split(" ")[0];
        const rendered = String(step.message || "")
          .replace(/\{\{first_name\}\}/gi, firstName)
          .replace(/\{\{workspace_name\}\}/gi, workspaceName)
          .replace(/\{\{booking_url\}\}/gi, tenant?.booking_url || "");

        let statusLabel = "simulated_sent";
        if (
          step.channel === "SMS" &&
          canSendSmsNow &&
          lead.phone &&
          fromPhone &&
          process.env.TWILIO_ACCOUNT_SID &&
          process.env.TWILIO_AUTH_TOKEN
        ) {
          const sid = process.env.TWILIO_ACCOUNT_SID;
          const token = process.env.TWILIO_AUTH_TOKEN;
          const smsRes = await fetch(
            `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
            {
              method: "POST",
              headers: {
                Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
                "Content-Type": "application/x-www-form-urlencoded",
              },
              body: new URLSearchParams({
                To: String(lead.phone).trim(),
                From: fromPhone,
                Body: `${rendered} (Reply STOP to opt out)`,
              }),
            }
          ).catch(() => null);
          statusLabel = smsRes?.ok ? "sent_sms" : "sms_failed";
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
          const deltaDays = Math.max(1, Number(nextStep.day || stepIdx + 2) - Number(step.day || 0));
          await supabase
            .from("workflow_enrollments")
            .update({
              current_step_index: stepIdx + 1,
              next_run_at: new Date(nowMs + deltaDays * 24 * 60 * 60 * 1000).toISOString(),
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
      checkedAt: nowIso,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Cron drip failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
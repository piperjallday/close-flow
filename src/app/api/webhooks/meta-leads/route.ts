import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { formatE164 } from "@/lib/formatE164";

const GRAPH_VERSION = "v21.0";

function getAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createAdminClient(url, serviceKey);
}

function verifyMetaSignature(rawBody: string, signatureHeader: string | null): boolean {
  const appSecret = process.env.META_APP_SECRET;
  // If META_APP_SECRET is not set yet during initial setup, allow testing payloads
  if (!appSecret) return true;
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) return false;

  const expected =
    "sha256=" +
    crypto.createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");

  try {
    return crypto.timingSafeEqual(
      Buffer.from(signatureHeader),
      Buffer.from(expected)
    );
  } catch {
    return false;
  }
}

function parseFieldData(
  fieldData: Array<{ name: string; values?: string[] }> = []
) {
  const map: Record<string, string> = {};
  const extraNotes: string[] = [];

  for (const item of fieldData) {
    const key = String(item?.name || "").toLowerCase().trim();
    const val = String(item?.values?.[0] || "").trim();
    if (!key || !val) continue;
    map[key] = val;

    if (
      ![
        "full_name",
        "first_name",
        "last_name",
        "email",
        "phone_number",
        "phone",
        "city",
        "street_address",
        "state",
        "zip_code",
        "post_code",
      ].includes(key)
    ) {
      extraNotes.push(`${item.name}: ${val}`);
    }
  }

  const fullName =
    map["full_name"] ||
    [map["first_name"], map["last_name"]].filter(Boolean).join(" ").trim() ||
    "Facebook Ad Prospect";

  const email = map["email"] || null;
  const rawPhone = map["phone_number"] || map["phone"] || "";
  const phone = rawPhone ? formatE164(rawPhone) || rawPhone : null;

  const locationParts = [
    map["street_address"],
    map["city"],
    map["state"],
    map["zip_code"] || map["post_code"],
  ].filter(Boolean);
  const location = locationParts.length > 0 ? locationParts.join(", ") : null;

  return {
    fullName,
    email,
    phone,
    location,
    extraNotes,
    rawMap: map,
  };
}

async function sendInstantSmsGreeting(params: {
  db: any;
  tenant: any;
  lead: any;
  sourceLabel: string;
}) {
  const { db, tenant, lead, sourceLabel } = params;
  if (!lead?.phone) return;

  const accountSid =
    tenant?.twilio_account_sid || process.env.TWILIO_ACCOUNT_SID;
  const authToken =
    tenant?.twilio_auth_token || process.env.TWILIO_AUTH_TOKEN;
  const fromPhone =
    tenant?.twilio_phone_number ||
    tenant?.business_phone ||
    process.env.TWILIO_PHONE_NUMBER;

  if (!accountSid || !authToken || !fromPhone) return;

  const firstName =
    String(lead.full_name || "there")
      .trim()
      .split(/\s+/)[0] || "there";
  const agentName =
    tenant?.agent_name || tenant?.name || "our real estate team";
  const brokerage = tenant?.name || "";

  const template =
    tenant?.ai_opening_script?.trim() ||
    `Hi {{first_name}}, thanks for reaching out via {{source_label}}! This is ${agentName}${
      brokerage && brokerage !== agentName ? ` with ${brokerage}` : ""
    }. Are you looking to tour soon or curious about pricing & details? Reply STOP to opt out.`;

  const body = template
    .replace(/\{\{\s*first_name\s*\}\}/gi, firstName)
    .replace(/\{\{\s*source_label\s*\}\}/gi, sourceLabel);

  try {
    const form = new URLSearchParams();
    form.set("To", lead.phone);
    form.set("From", fromPhone);
    form.set("Body", body);

    const basicAuth = Buffer.from(`${accountSid}:${authToken}`).toString(
      "base64"
    );
    const twilioRes = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${basicAuth}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: form,
      }
    );

    if (twilioRes.ok) {
      const nowIso = new Date().toISOString();
      await db.from("lead_messages").insert([
        {
          lead_id: lead.id,
          direction: "OUTBOUND",
          body,
        },
      ]);
      await db
        .from("leads")
        .update({
          status: "Contacted",
          last_contacted_at: nowIso,
          last_activity_label: "Instant AI SMS Sent (Meta Lead)",
          last_activity_at: nowIso,
        })
        .eq("id", lead.id);
    }
  } catch {
    // Non-fatal: lead is still safely stored in Supabase
  }
}

// 1. Meta Webhook Verification Challenge
export async function GET(req: NextRequest) {
  const mode = req.nextUrl.searchParams.get("hub.mode");
  const token = req.nextUrl.searchParams.get("hub.verify_token");
  const challenge = req.nextUrl.searchParams.get("hub.challenge");

  const expectedToken =
    process.env.META_WEBHOOK_VERIFY_TOKEN || "operreach_meta_leads_verify";

  if (mode === "subscribe" && token === expectedToken && challenge) {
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

// 2. Receive Real-Time Facebook & Instagram Instant Form Leads
export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const signature = req.headers.get("x-hub-signature-256");

  if (!verifyMetaSignature(rawBody, signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let payload: any;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (payload?.object !== "page" || !Array.isArray(payload?.entry)) {
    return NextResponse.json({ received: true, ignored: true });
  }

  const db = getAdminSupabase();
  if (!db) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY is required for webhooks." },
      { status: 500 }
    );
  }

  let importedCount = 0;

  for (const entry of payload.entry) {
    const pageId = String(entry?.id || "");
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];

    for (const change of changes) {
      if (change?.field !== "leadgen") continue;
      const val = change?.value || {};
      const leadgenId = String(val.leadgen_id || "");
      const formId = val.form_id ? String(val.form_id) : null;
      const adId = val.ad_id ? String(val.ad_id) : null;
      const effectivePageId = String(val.page_id || pageId || "");

      if (!leadgenId || !effectivePageId) continue;

      // Find matching tenant workspace by connected Facebook Page ID
      const { data: tenant } = await db
        .from("tenants")
        .select("*")
        .eq("meta_page_id", effectivePageId)
        .maybeSingle();

      if (!tenant) continue;

      // Check deduplication before calling Graph API
      const { data: existing } = await db
        .from("leads")
        .select("id")
        .eq("tenant_id", tenant.id)
        .eq("meta_leadgen_id", leadgenId)
        .maybeSingle();

      if (existing) continue;

      const accessToken =
        tenant.meta_page_access_token ||
        tenant.meta_access_token ||
        process.env.META_SYSTEM_USER_TOKEN;

      let fullName = "Facebook Instant Form Lead";
      let email: string | null = null;
      let phone: string | null = null;
      let location: string | null = null;
      let extraNotes: string[] = [];
      let adName = "";
      let campaignName = "";

      if (accessToken) {
        try {
          const graphRes = await fetch(
            `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(
              leadgenId
            )}?fields=created_time,field_data,ad_id,ad_name,campaign_id,campaign_name,form_id,platform&access_token=${encodeURIComponent(
              accessToken
            )}`
          );
          const leadJson = await graphRes.json();
          if (graphRes.ok && leadJson) {
            const parsed = parseFieldData(leadJson.field_data || []);
            fullName = parsed.fullName;
            email = parsed.email;
            phone = parsed.phone;
            location = parsed.location;
            extraNotes = parsed.extraNotes;
            adName = leadJson.ad_name || "";
            campaignName = leadJson.campaign_name || "";
          }
        } catch {
          // Proceed with fallback metadata if Graph call fails
        }
      }

      // Check if lead ties back to an OperReach Ad Studio campaign
      let leadRole: "Buyer" | "Seller" = "Buyer";
      let sourceLabel = "Facebook & IG Lead Ad";

      if (adId) {
        const { data: matchedCampaign } = await db
          .from("ad_campaigns")
          .select("name, lead_target_type, location_label")
          .eq("tenant_id", tenant.id)
          .eq("meta_ad_id", adId)
          .maybeSingle();

        if (matchedCampaign) {
          if (matchedCampaign.lead_target_type === "Seller") {
            leadRole = "Seller";
          }
          sourceLabel = matchedCampaign.name || sourceLabel;
          if (!location && matchedCampaign.location_label) {
            location = matchedCampaign.location_label;
          }
        }
      }

      if (
        leadRole === "Buyer" &&
        /seller|valuation|home value|cash offer|worth/i.test(
          `${campaignName} ${adName} ${extraNotes.join(" ")}`
        )
      ) {
        leadRole = "Seller";
      }

      const nowIso = new Date().toISOString();
      const notesLines = [
        `Captured via Meta Instant Form (${campaignName || sourceLabel})`,
        ...extraNotes,
      ].filter(Boolean);

      const { data: insertedLead, error: insertErr } = await db
        .from("leads")
        .insert([
          {
            tenant_id: tenant.id,
            full_name: fullName,
            email,
            phone,
            location,
            lead_role: leadRole,
            status: "New Leads",
            tag: "Meta Ad",
            tier: "HOT",
            qualification_score: 85,
            source: "Meta Lead Ad",
            added_via: sourceLabel,
            notes: notesLines.join("\n"),
            last_activity_label: "Submitted Meta Instant Form",
            last_activity_at: nowIso,
            meta_leadgen_id: leadgenId,
            meta_form_id: formId,
            meta_ad_id: adId,
          },
        ])
        .select()
        .single();

      if (!insertErr && insertedLead) {
        importedCount += 1;
        await sendInstantSmsGreeting({
          db,
          tenant,
          lead: insertedLead,
          sourceLabel,
        });
      }
    }
  }

  return NextResponse.json({ received: true, importedCount });
}
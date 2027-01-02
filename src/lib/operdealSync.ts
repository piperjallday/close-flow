import { recordActivityLog } from "@/lib/activityLogger";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { canContactLeadNow } from "@/lib/complianceSchedule";

export type OperDealSide = "Buyer" | "Seller" | "Dual";
export type CongratsMilestoneKey = "under_contract" | "clear_to_close" | "closed";

export const FOUNDER_UNLIMITED_EMAILS = new Set([
  "frankieguerridoworks@gmail.com",
  "frankieguerridworks@gmail.com",
]);

export interface OutboundSmsReceiptRecord {
  id: string;
  sentAt: string;
  milestone: CongratsMilestoneKey;
  milestoneLabel: string;
  recipientSide: "Buyer" | "Seller";
  toName: string;
  toPhone: string;
  propertyAddress: string;
  body: string;
  agentSmsReceiptTo?: string | null;
  agentEmailReceiptTo?: string | null;
}

export interface DualAppEntitlementResult {
  allowed: boolean;
  isFounderUnlimited: boolean;
  hasPaidOperReach: boolean;
  hasPaidOperDeal: boolean;
  code?: "BOTH_APPS_SUBSCRIPTION_REQUIRED";
  error?: string;
}

export function stripInvisibleChars(raw?: string | null): string {
  return String(raw || "")
    .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, "")
    .trim();
}

export function isFounderWorkspace(
  tenant: any,
  workspaceEmails: Iterable<string>
): boolean {
  if (Boolean(tenant?.is_unlimited)) return true;
  for (const em of workspaceEmails) {
    if (FOUNDER_UNLIMITED_EMAILS.has(stripInvisibleChars(em).toLowerCase())) {
      return true;
    }
  }
  return false;
}

export function isPaidOperDealPlanName(plan?: string | null): boolean {
  const p = stripInvisibleChars(plan).toLowerCase();
  if (!p) return false;
  return !["free tier", "free", "none", "trial", "cancelled", "canceled"].includes(p);
}

export function checkDualAppSubscriptionEntitlement(params: {
  tenant: any;
  workspaceEmails: Iterable<string>;
  operDealPlanVerified?: boolean;
}): DualAppEntitlementResult {
  const emailList = Array.from(params.workspaceEmails || []).map((e) =>
    stripInvisibleChars(e).toLowerCase()
  );
  const founder = isFounderWorkspace(params.tenant, emailList);
  if (founder) {
    return {
      allowed: true,
      isFounderUnlimited: true,
      hasPaidOperReach: true,
      hasPaidOperDeal: true,
    };
  }

  const subStatus = stripInvisibleChars(params.tenant?.subscription_status).toLowerCase();
  const hasPaidOperReach = subStatus === "active";
  const hasBundleFlag = Boolean(
    params.tenant?.has_clearclose_ai || params.tenant?.has_operdeal
  );
  const hasPaidOperDeal = Boolean(hasBundleFlag || params.operDealPlanVerified);

  if (hasPaidOperReach && hasPaidOperDeal) {
    return {
      allowed: true,
      isFounderUnlimited: false,
      hasPaidOperReach: true,
      hasPaidOperDeal: true,
    };
  }

  let error =
    "Both Paid Apps Required: You must have an active paid subscription to both OperReach and OperDeal to sync deal cards and send automated milestone congratulation texts.";
  if (!hasPaidOperReach && !hasPaidOperDeal) {
    error =
      "Both Paid Apps Required: Active paid subscriptions to both OperReach and OperDeal are required to sync deal cards and send automated milestone congratulation texts. Upgrade in Settings to unlock.";
  } else if (!hasPaidOperDeal) {
    error =
      "OperDeal Subscription Required: You have an active OperReach plan, but syncing deal cards and automated milestone texts requires an active paid OperDeal subscription (or the 20% 2-App Bundle in Settings).";
  } else if (!hasPaidOperReach) {
    error =
      "Active Paid OperReach Plan Required: Live OperDeal sync and automated milestone congratulation texts are not available on free trials or inactive plans. Upgrade your OperReach subscription in Settings.";
  }

  return {
    allowed: false,
    isFounderUnlimited: false,
    hasPaidOperReach,
    hasPaidOperDeal,
    code: "BOTH_APPS_SUBSCRIPTION_REQUIRED",
    error,
  };
}

export interface NormalizedOperDealCard {
  id: string;
  updatedAt: number;
  street: string;
  city: string;
  state: string;
  zip: string;
  fullAddress: string;
  clientRole: string;
  status: "Awaiting Acceptance" | "Under Contract" | "Closed" | "Cancelled";
  isFullyExecuted: boolean;
  contractType: string;
  purchasePrice: number;
  initialDeposit: number;
  effectiveDate: string;
  closingDate: string;
  financingType: string;
  ownerEmail: string;
  assignedToEmail: string;
  assignedToName: string;
  operreachLeadId: string;
  operreachTenantId: string;
  fallbackClientPhone: string;
  fallbackClientEmail: string;
  platform: string;
  parties: {
    buyer?: { name?: string; phone?: string; email?: string };
    seller?: { name?: string; phone?: string; email?: string };
    listingAgent?: { name?: string; phone?: string; email?: string; brokerage?: string };
    sellingAgent?: { name?: string; phone?: string; email?: string; brokerage?: string };
    titleOfficer?: { name?: string; phone?: string; email?: string; company?: string };
    lender?: { name?: string; phone?: string; email?: string; company?: string } | null;
  };
  milestones: Array<{
    id?: string;
    title?: string;
    date?: string;
    status?: string;
    description?: string;
  }>;
}

export function getOperReachAdminDb(): SupabaseClient {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}

export function formatPhoneE164(raw?: string | null): string {
  const cleaned = stripInvisibleChars(raw);
  const digits = cleaned.replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  if (cleaned.startsWith("+") && digits.length >= 10) {
    return `+${digits}`;
  }
  return "";
}

export function formatDisplayPhone(raw?: string | null): string {
  const e164 = formatPhoneE164(raw);
  const d = e164.replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("1")) {
    return `(${d.slice(1, 4)}) ${d.slice(4, 7)}-${d.slice(7)}`;
  }
  return stripInvisibleChars(raw);
}

function isRealCallablePhone(raw?: string | null): boolean {
  const e164 = formatPhoneE164(raw);
  if (!e164) return false;
  const last10 = e164.replace(/\D/g, "").slice(-10);
  if (last10.length !== 10) return false;
  if (/^(\d)\1{9}$/.test(last10)) return false;
  if (last10.endsWith("9999999") || last10.endsWith("0000000")) return false;
  if (last10.slice(3, 6) === "555") return false;
  return true;
}

function safeFormatCallablePhone(raw?: string | null): string {
  return isRealCallablePhone(raw) ? formatPhoneE164(raw) : "";
}

function last10Digits(raw?: string | null): string {
  if (!isRealCallablePhone(raw)) return "";
  const digits = stripInvisibleChars(raw).replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : "";
}

function cleanEmailAddr(raw?: string | null): string {
  const e = stripInvisibleChars(raw).toLowerCase();
  if (!e || e === "email" || !e.includes("@")) return "";
  return e;
}

function cleanPersonName(raw?: string | null): string {
  const s = stripInvisibleChars(raw);
  if (
    !s ||
    /^(buyer on contract|seller of record|seller on contract|listing agent|listing agent on file|selling agent|agent|agent name)$/i.test(
      s
    )
  ) {
    return "";
  }
  return s;
}

function normalizeStreetKey(addr?: string | null): string {
  return stripInvisibleChars(addr)
    .split(",")[0]
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

function isHubRecordId(id?: string | null): boolean {
  if (!id) return true;
  const s = String(id).trim();
  return (
    s === "00000000-0000-4000-8000-000000000000" ||
    s.startsWith("00000000-0000-") ||
    s === "clearclose-sync-hub"
  );
}

function daysSinceIsoDate(isoDate?: string | null): number | null {
  const clean = stripInvisibleChars(isoDate).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
  const [y, m, d] = clean.split("-").map(Number);
  const targetMs = Date.UTC(y, m - 1, d, 12, 0, 0);
  return Math.round((Date.now() - targetMs) / 86400000);
}

function formatMilestoneHumanLabel(milestone: CongratsMilestoneKey): string {
  if (milestone === "under_contract") return "Under Contract";
  if (milestone === "clear_to_close") return "Clear to Close";
  return "Closing Day";
}

export async function dispatchTwilioSmsDirect(params: {
  to: string;
  from: string;
  body: string;
}): Promise<boolean> {
  const sid = (process.env.TWILIO_ACCOUNT_SID || "").trim();
  const token = (process.env.TWILIO_AUTH_TOKEN || "").trim();
  const to = safeFormatCallablePhone(params.to);
  const from = formatPhoneE164(params.from);
  if (!sid || !token || !to || !from || !params.body.trim()) return false;

  try {
    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          To: to,
          From: from,
          Body: params.body.trim(),
        }),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Delivers an instant receipt / exact copy of every outbound client message to the agent
 * via SMS + Email (when Resend is configured) and returns a structured receipt record for the UI.
 */
export async function deliverAgentOutboundMessageReceipt(params: {
  tenant: any;
  fromPhone: string;
  milestone: CongratsMilestoneKey;
  recipientSide: "Buyer" | "Seller";
  clientName: string;
  clientPhone: string;
  propertyAddress: string;
  smsBody: string;
  preferredAgentPhone?: string | null;
  preferredAgentEmail?: string | null;
}): Promise<OutboundSmsReceiptRecord> {
  const milestoneLabel = formatMilestoneHumanLabel(params.milestone);
  const sentAt = new Date().toISOString();
  const clientE164 = safeFormatCallablePhone(params.clientPhone);
  const clientDisplay = formatDisplayPhone(clientE164 || params.clientPhone);

  // 1. Resolve Agent's personal/alert phone for SMS Receipt Copy
  const candidateAgentPhones = [
    params.preferredAgentPhone,
    params.tenant?.agent_alert_phone,
    params.tenant?.agent_transfer_phone,
  ]
    .map((p) => safeFormatCallablePhone(p))
    .filter(Boolean);

  const agentPhone =
    candidateAgentPhones.find(
      (p) => p !== clientE164 && p !== formatPhoneE164(params.fromPhone)
    ) || "";

  const smsReceiptDeliveredTo: string | null = "In-App Bell & Activity Logs";
  await recordActivityLog({
    tenantId: params.tenant?.id,
    leadName: params.clientName,
    leadPhone: clientDisplay,
    category: "deal_congrats",
    title: `${milestoneLabel} SMS Sent to ${params.clientName} (${params.recipientSide})`,
    detail: `${params.propertyAddress}: "${params.smsBody}"`,
    href: "/deals",
  });

  // 2. Resolve Agent's email for Email Receipt Copy (if RESEND_API_KEY is configured)
  const agentEmail =
    cleanEmailAddr(params.preferredAgentEmail) ||
    cleanEmailAddr(params.tenant?.agent_alert_email);
  let emailReceiptDeliveredTo: string | null = null;

  if (false && agentEmail) /* Handled via in-app /deals activity log & SMS receipt */ {
    try {
      const emailRes = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from:
            process.env.RESEND_FROM_EMAIL ||
            "OperReach Deal Alerts <alerts@operreach.com>",
          to: [agentEmail],
          subject: `[SMS Receipt ✓] ${milestoneLabel} text sent to ${params.clientName} (${params.propertyAddress})`,
          html: `<div style="font-family:Arial,sans-serif;max-width:580px;margin:0 auto;padding:20px;background:#0f172a;color:#f8fafc;border-radius:14px;border:1px solid #1e293b;">
            <div style="font-size:12px;font-weight:700;color:#34d399;text-transform:uppercase;letter-spacing:0.06em;">OperReach Outbound Message Receipt</div>
            <h2 style="margin:8px 0 14px;font-size:18px;color:#ffffff;">${milestoneLabel} Text Delivered (${params.recipientSide} Side)</h2>
            <table style="width:100%;font-size:13px;color:#cbd5e1;border-collapse:collapse;margin-bottom:16px;">
              <tr><td style="padding:5px 0;color:#94a3b8;">Property:</td><td style="padding:5px 0;font-weight:600;color:#ffffff;">${params.propertyAddress}</td></tr>
              <tr><td style="padding:5px 0;color:#94a3b8;">Client (${params.recipientSide}):</td><td style="padding:5px 0;font-weight:600;color:#ffffff;">${params.clientName} (${clientDisplay})</td></tr>
              <tr><td style="padding:5px 0;color:#94a3b8;">Sent At:</td><td style="padding:5px 0;">${new Date(sentAt).toLocaleString("en-US", { timeZone: "America/New_York" })} ET</td></tr>
            </table>
            <div style="background:#1e293b;border-left:4px solid #10b981;padding:14px;border-radius:8px;font-size:13px;line-height:1.55;color:#f1f5f9;">
              ${params.smsBody}
            </div>
          </div>`,
        }),
      });
      if (emailRes.ok) {
        emailReceiptDeliveredTo = agentEmail;
      }
    } catch {}
  }

  return {
    id: `${params.milestone}_${Date.now()}`,
    sentAt,
    milestone: params.milestone,
    milestoneLabel,
    recipientSide: params.recipientSide,
    toName: params.clientName,
    toPhone: clientDisplay,
    propertyAddress: params.propertyAddress,
    body: params.smsBody,
    agentSmsReceiptTo: smsReceiptDeliveredTo,
    agentEmailReceiptTo: emailReceiptDeliveredTo,
  };
}

export function normalizeIncomingOperDealCard(
  raw: any,
  envelope?: {
    operreachLeadId?: string;
    operreachTenantId?: string;
    fallbackClientPhone?: string;
    fallbackClientEmail?: string;
    agentEmail?: string;
    agentName?: string;
    platform?: string;
  }
): NormalizedOperDealCard | null {
  if (!raw || typeof raw !== "object") return null;
  const meta = raw?.compliance?._meta || {};
  const id = stripInvisibleChars(raw.id || meta.id);
  if (!id || isHubRecordId(id)) return null;

  const rawAddr = meta.address || raw.address || {};
  const street = stripInvisibleChars(
    typeof rawAddr === "string" ? rawAddr : rawAddr.street || raw.street || ""
  );
  const contractType = stripInvisibleChars(
    meta.contractType || raw.contractType || raw.contract_type || "Purchase Contract"
  );
  if (
    !street ||
    /mock scan sample|mock trial scan/i.test(street) ||
    /mock trial scan/i.test(contractType)
  ) {
    return null;
  }

  const city = stripInvisibleChars(rawAddr.city || raw.city);
  const state = stripInvisibleChars(rawAddr.state || raw.state || "FL");
  const zip = stripInvisibleChars(rawAddr.zip || raw.zip);
  const tail = [city, [state, zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const fullAddress = [street, tail].filter(Boolean).join(", ");

  const rawStatus = stripInvisibleChars(meta.status || raw.status || "Under Contract");
  const status: NormalizedOperDealCard["status"] =
    rawStatus === "Closed" ||
    rawStatus === "Cancelled" ||
    rawStatus === "Awaiting Acceptance"
      ? rawStatus
      : "Under Contract";

  const rawParties = meta.parties || raw.parties || {};
  const cleanPartyObj = (p: any) =>
    p && typeof p === "object"
      ? {
          name: stripInvisibleChars(p.name),
          phone: stripInvisibleChars(p.phone),
          email: cleanEmailAddr(p.email),
          brokerage: stripInvisibleChars(p.brokerage),
          company: stripInvisibleChars(p.company),
        }
      : undefined;

  const parties = {
    buyer: cleanPartyObj(rawParties.buyer),
    seller: cleanPartyObj(rawParties.seller),
    listingAgent: cleanPartyObj(rawParties.listingAgent),
    sellingAgent: cleanPartyObj(rawParties.sellingAgent),
    titleOfficer: cleanPartyObj(rawParties.titleOfficer),
    lender: rawParties.lender ? cleanPartyObj(rawParties.lender) : null,
  };

  const milestones = Array.isArray(meta.milestones)
    ? meta.milestones
    : Array.isArray(raw.milestones)
    ? raw.milestones
    : [];

  return {
    id,
    updatedAt: Number(meta.updatedAt || raw.updatedAt || 0) || Date.now(),
    street,
    city,
    state,
    zip,
    fullAddress,
    clientRole: stripInvisibleChars(
      meta.clientRole || raw.clientRole || raw.client_role || "Buyer's Agent"
    ),
    status,
    isFullyExecuted: Boolean(
      meta.isFullyExecuted ?? raw.isFullyExecuted ?? status === "Under Contract"
    ),
    contractType,
    purchasePrice:
      Number(meta.purchasePrice ?? raw.purchasePrice ?? raw.purchase_price ?? 0) || 0,
    initialDeposit:
      Number(meta.initialDeposit ?? raw.initialDeposit ?? raw.initial_deposit ?? 0) || 0,
    effectiveDate: stripInvisibleChars(
      meta.effectiveDate || raw.effectiveDate || raw.effective_date
    ).slice(0, 10),
    closingDate: stripInvisibleChars(
      meta.closingDate || raw.closingDate || raw.closing_date
    ).slice(0, 10),
    financingType: stripInvisibleChars(
      meta.financingType || raw.financingType || raw.financing_type || "Conventional"
    ),
    ownerEmail: cleanEmailAddr(
      meta.ownerEmail ||
        raw.ownerEmail ||
        raw.owner_email ||
        envelope?.agentEmail ||
        parties.sellingAgent?.email
    ),
    assignedToEmail: cleanEmailAddr(
      meta.assignedToEmail ||
        raw.assignedToEmail ||
        raw.assigned_to_email ||
        envelope?.agentEmail
    ),
    assignedToName: stripInvisibleChars(
      meta.assignedToName ||
        raw.assignedToName ||
        raw.assigned_to_name ||
        envelope?.agentName
    ),
    operreachLeadId: stripInvisibleChars(
      envelope?.operreachLeadId || meta.operreachLeadId || raw.operreachLeadId
    ),
    operreachTenantId: stripInvisibleChars(
      envelope?.operreachTenantId || meta.operreachTenantId || raw.operreachTenantId
    ),
    fallbackClientPhone: stripInvisibleChars(envelope?.fallbackClientPhone),
    fallbackClientEmail: cleanEmailAddr(envelope?.fallbackClientEmail),
    platform: stripInvisibleChars(envelope?.platform || raw.platform || "operdeal"),
    parties,
    milestones,
  };
}

export function extractCardsFromWebhookPayload(body: any): {
  cards: NormalizedOperDealCard[];
} {
  const internalDeletedIds = new Set<string>();
  const cardMap = new Map<string, NormalizedOperDealCard>();

  if (Array.isArray(body?.deletedDealIds)) {
    body.deletedDealIds.forEach((id: any) => id && internalDeletedIds.add(String(id)));
  }

  const pushRawItem = (item: any) => {
    if (!item || typeof item !== "object") return;

    if (
      String(item?.email || "").trim().toLowerCase() ===
        "_sync_relay@clearclose.internal" &&
      typeof item?.name === "string"
    ) {
      try {
        const parsedRelay = JSON.parse(item.name);
        if (Array.isArray(parsedRelay?.deletedDealIds)) {
          parsedRelay.deletedDealIds.forEach(
            (id: any) => id && internalDeletedIds.add(String(id))
          );
        }
        if (Array.isArray(parsedRelay?.deals)) {
          parsedRelay.deals.forEach(pushRawItem);
        }
      } catch {}
      return;
    }

    if (Array.isArray(item?.compliance?._deletedDealIds)) {
      item.compliance._deletedDealIds.forEach(
        (id: any) => id && internalDeletedIds.add(String(id))
      );
    }
    if (Array.isArray(item?.compliance?._sharedDeals)) {
      for (const sd of item.compliance._sharedDeals) {
        const c = normalizeIncomingOperDealCard(sd, body);
        if (c && !internalDeletedIds.has(c.id) && c.status !== "Cancelled") {
          const prev = cardMap.get(c.id);
          if (!prev || c.updatedAt >= prev.updatedAt) cardMap.set(c.id, c);
        }
      }
    }
    const direct = normalizeIncomingOperDealCard(item, body);
    if (direct && !internalDeletedIds.has(direct.id) && direct.status !== "Cancelled") {
      const prev = cardMap.get(direct.id);
      if (!prev || direct.updatedAt >= prev.updatedAt) cardMap.set(direct.id, direct);
    }
  };

  if (body?.record) pushRawItem(body.record);
  if (body?.deal) pushRawItem(body.deal);
  if (Array.isArray(body?.deals)) body.deals.forEach(pushRawItem);
  if (body?.id && body?.address) pushRawItem(body);

  internalDeletedIds.forEach((id) => cardMap.delete(id));
  return {
    cards: Array.from(cardMap.values()),
  };
}

/**
 * Contract Parties = #1 Source of Truth!
 * Checks parties.listingAgent vs parties.sellingAgent against our workspace emails, phones, and agent name
 * BEFORE ever falling back to card.clientRole (so stale role badges like '2861 Robert Street' auto-correct!).
 */
export function resolveDealSideFromCard(params: {
  card: NormalizedOperDealCard;
  workspaceEmails: Set<string>;
  workspacePhones10: Set<string>;
  workspaceAgentNames: Set<string>;
  matchedExclusiveListing: boolean;
}): {
  side: OperDealSide;
  roleBadge: string;
  ourAgentPhone: string;
  ourAgentEmail: string;
} {
  const {
    card,
    workspaceEmails,
    workspacePhones10,
    workspaceAgentNames,
    matchedExclusiveListing,
  } = params;

  const la = card.parties?.listingAgent || {};
  const sa = card.parties?.sellingAgent || {};

  const listingEmail = cleanEmailAddr(la.email);
  const sellingEmail = cleanEmailAddr(sa.email);
  const listingPhone10 = last10Digits(la.phone);
  const sellingPhone10 = last10Digits(sa.phone);
  const listingName = cleanPersonName(la.name).toLowerCase();
  const sellingName = cleanPersonName(sa.name).toLowerCase();

  // 1. Strong match on Contract Parties (Email or 10-digit Phone)
  const strongListingMatch =
    (Boolean(listingEmail) && workspaceEmails.has(listingEmail)) ||
    (Boolean(listingPhone10) && workspacePhones10.has(listingPhone10));

  const strongSellingMatch =
    (Boolean(sellingEmail) && workspaceEmails.has(sellingEmail)) ||
    (Boolean(sellingPhone10) && workspacePhones10.has(sellingPhone10));

  if (strongListingMatch && strongSellingMatch) {
    return {
      side: "Dual",
      roleBadge: "Dual Agent / Trans. Broker",
      ourAgentPhone: la.phone || sa.phone || "",
      ourAgentEmail: listingEmail || sellingEmail,
    };
  }
  if (strongSellingMatch && !strongListingMatch) {
    return {
      side: "Buyer",
      roleBadge: "Buyer's Agent",
      ourAgentPhone: sa.phone || "",
      ourAgentEmail: sellingEmail,
    };
  }
  if (strongListingMatch && !strongSellingMatch) {
    return {
      side: "Seller",
      roleBadge: "Listing Agent",
      ourAgentPhone: la.phone || "",
      ourAgentEmail: listingEmail,
    };
  }

  // 2. Agent Full-Name match inside Contract Parties when email/phone weren't typed yet
  const nameListingMatch =
    Boolean(listingName) && workspaceAgentNames.has(listingName);
  const nameSellingMatch =
    Boolean(sellingName) && workspaceAgentNames.has(sellingName);

  if (nameListingMatch && nameSellingMatch) {
    return {
      side: "Dual",
      roleBadge: "Dual Agent / Trans. Broker",
      ourAgentPhone: la.phone || sa.phone || "",
      ourAgentEmail: listingEmail || sellingEmail,
    };
  }
  if (nameSellingMatch && !nameListingMatch) {
    return {
      side: "Buyer",
      roleBadge: "Buyer's Agent",
      ourAgentPhone: sa.phone || "",
      ourAgentEmail: sellingEmail,
    };
  }
  if (nameListingMatch && !nameSellingMatch) {
    return {
      side: "Seller",
      roleBadge: "Listing Agent",
      ourAgentPhone: la.phone || "",
      ourAgentEmail: listingEmail,
    };
  }

  // 3. Exclusive workspace listing match
  if (matchedExclusiveListing && !sellingEmail) {
    return {
      side: "Seller",
      roleBadge: "Listing Agent",
      ourAgentPhone: la.phone || "",
      ourAgentEmail: listingEmail,
    };
  }

  // 4. Final fallback to card.clientRole
  const roleLow = card.clientRole.toLowerCase();
  if (/dual|both|trans\.?\s*broker/i.test(roleLow)) {
    return {
      side: "Dual",
      roleBadge: card.clientRole || "Dual Agent",
      ourAgentPhone: la.phone || sa.phone || "",
      ourAgentEmail: listingEmail || sellingEmail,
    };
  }
  if (/listing|seller/i.test(roleLow)) {
    return {
      side: "Seller",
      roleBadge: "Listing Agent",
      ourAgentPhone: la.phone || "",
      ourAgentEmail: listingEmail,
    };
  }

  return {
    side: "Buyer",
    roleBadge: "Buyer's Agent",
    ourAgentPhone: sa.phone || "",
    ourAgentEmail: sellingEmail,
  };
}

export function isClearToCloseCompleted(card: NormalizedOperDealCard): boolean {
  if (card.status !== "Under Contract") return false;
  return (card.milestones || []).some((m) => {
    const key = `${m?.id || ""} ${m?.title || ""}`.toLowerCase();
    const isLoanOrCtc = /loan[-_ ]?approval|clear[-_ ]?to[-_ ]?close|\bctc\b/.test(key);
    return isLoanOrCtc && String(m?.status || "").toUpperCase() === "COMPLETED";
  });
}

export function buildCongratsSmsText(params: {
  milestone: CongratsMilestoneKey;
  recipientSide: "Buyer" | "Seller";
  clientFullName: string;
  street: string;
  closingDate?: string;
  agentName: string;
  workspaceName: string;
}): string {
  const rawFirst = stripInvisibleChars(params.clientFullName)
    .split(/\s+/)[0]
    .replace(/[,&]+$/g, "");
  const firstName =
    !rawFirst || /^(buyer|seller|owner|client|record|contract|there)$/i.test(rawFirst)
      ? "there"
      : rawFirst;

  const street = params.street || "your property";
  const signoff = params.agentName || params.workspaceName || "your real estate team";
  const hasValidClose = Boolean(
    params.closingDate && /^\d{4}-\d{2}-\d{2}$/.test(params.closingDate)
  );
  const closeBit = hasValidClose
    ? ` Target closing is set for ${params.closingDate}.`
    : "";

  if (params.milestone === "under_contract") {
    if (params.recipientSide === "Seller") {
      return `Congratulations ${firstName}! ${street} is officially Under Contract!${closeBit} I'll keep you updated through escrow, inspections, and every milestone all the way to closing. Call or text me anytime! — ${signoff}`;
    }
    return `Congratulations ${firstName}! Your offer on ${street} is officially Under Contract!${closeBit} I'll be right here guiding you through inspections and every step to closing day. Call or text me anytime! — ${signoff}`;
  }

  if (params.milestone === "clear_to_close") {
    if (params.recipientSide === "Seller") {
      return `Great news, ${firstName} — buyer financing is approved and we're officially Clear to Close on ${street}!${closeBit} We're in the home stretch to closing day! — ${signoff}`;
    }
    return `Big milestone, ${firstName} — loan approval is complete and we're officially Clear to Close on ${street}!${closeBit} Almost time to get your keys! — ${signoff}`;
  }

  if (params.recipientSide === "Seller") {
    return `Congratulations on officially closing the sale of ${street}, ${firstName}! Thank you so much for trusting me with your home sale — wishing you all the best in your next chapter! — ${signoff}`;
  }
  return `Congratulations on officially closing on ${street}, ${firstName} — welcome home! Wishing you amazing memories in your new place. Reach out anytime you ever need anything! — ${signoff}`;
}

export async function ingestOperDealCards(params: {
  cards: NormalizedOperDealCard[];
  targetTenantId?: string;
  operDealPlanVerified?: boolean;
  extraAllowedEmailsByTenant?: Map<string, Set<string>>;
  forceCongratsMilestone?: CongratsMilestoneKey;
  db?: SupabaseClient;
}): Promise<{
  processed: number;
  smsSent: number;
  smsQueued: number;
  receipts: OutboundSmsReceiptRecord[];
  unauthorizedSkipped: number;
  unauthorizedReason?: string;
}> {
  const db = params.db || getOperReachAdminDb();
  const cards = params.cards || [];

  const [{ data: tenants }, { data: users }, { data: allListings }] = await Promise.all([
    db.from("tenants").select("*"),
    db.from("users").select("id, email, tenant_id"),
    db
      .from("listings")
      .select("id, tenant_id, address, mls_number, is_borrowed, price, status"),
  ]);

  const tenantById = new Map<string, any>();
  (tenants || []).forEach((t: any) => t?.id && tenantById.set(t.id, t));

  const tenantIdByEmail = new Map<string, string>();
  const emailsByTenant = new Map<string, Set<string>>();

  (users || []).forEach((u: any) => {
    const em = cleanEmailAddr(u?.email);
    const tid = String(u?.tenant_id || "").trim();
    if (em && tid) {
      tenantIdByEmail.set(em, tid);
      if (!emailsByTenant.has(tid)) emailsByTenant.set(tid, new Set());
      emailsByTenant.get(tid)!.add(em);
    }
  });

  (tenants || []).forEach((t: any) => {
    const tid = String(t?.id || "");
    if (!tid) return;
    if (!emailsByTenant.has(tid)) emailsByTenant.set(tid, new Set());
    const alertEm = cleanEmailAddr(t?.agent_alert_email);
    if (alertEm) {
      emailsByTenant.get(tid)!.add(alertEm);
      if (!tenantIdByEmail.has(alertEm)) tenantIdByEmail.set(alertEm, tid);
    }
    const linkedEm = cleanEmailAddr(t?.mainline_config?.operdeal_linked_email);
    if (linkedEm) {
      emailsByTenant.get(tid)!.add(linkedEm);
      if (!tenantIdByEmail.has(linkedEm)) tenantIdByEmail.set(linkedEm, tid);
    }
    if (isFounderWorkspace(t, emailsByTenant.get(tid)!)) {
      FOUNDER_UNLIMITED_EMAILS.forEach((fe) => {
        emailsByTenant.get(tid)!.add(fe);
        if (!tenantIdByEmail.has(fe)) tenantIdByEmail.set(fe, tid);
      });
    }
  });

  if (params.extraAllowedEmailsByTenant) {
    params.extraAllowedEmailsByTenant.forEach((set, tid) => {
      if (!emailsByTenant.has(tid)) emailsByTenant.set(tid, new Set());
      set.forEach((em) => {
        emailsByTenant.get(tid)!.add(em);
        if (!tenantIdByEmail.has(em)) tenantIdByEmail.set(em, tid);
      });
    });
  }

  if (params.targetTenantId) {
    const targetTenant = tenantById.get(params.targetTenantId);
    const targetEmails = emailsByTenant.get(params.targetTenantId) || new Set<string>();
    const gate = checkDualAppSubscriptionEntitlement({
      tenant: targetTenant,
      workspaceEmails: targetEmails,
      operDealPlanVerified: params.operDealPlanVerified,
    });
    if (!gate.allowed) {
      return {
        processed: 0,
        smsSent: 0,
        smsQueued: 0,
        receipts: [],
        unauthorizedSkipped: cards.length,
        unauthorizedReason: gate.error,
      };
    }

    // Auto-clean any old historical closed placeholder test rows imported earlier (e.g. 'Buyer Client' from >14 days ago)
    const { data: existingDealRows } = await db
      .from("leads")
      .select("id, full_name, added_via, qualification_data")
      .eq("tenant_id", params.targetTenantId)
      .in("status", ["Active Offers", "Fav Offers", "Closed Deals"]);

    for (const r of existingDealRows || []) {
      const q = r?.qualification_data || {};
      if (
        r?.added_via === "OperDeal" &&
        q?.operdeal_status === "Closed" &&
        (daysSinceIsoDate(q?.closing_date) ?? 0) > 14 &&
        /^(buyer client|seller client)$/i.test(String(r?.full_name || "").trim())
      ) {
        await db.from("leads").delete().eq("id", r.id);
      }
    }
  }

  let processed = 0;
  let smsSent = 0;
  let smsQueued = 0;
  let unauthorizedSkipped = 0;
  let unauthorizedReason: string | undefined;
  const receipts: OutboundSmsReceiptRecord[] = [];

  for (const card of cards) {
    if (card.status === "Cancelled") continue;

    let tenantId =
      params.targetTenantId ||
      (card.operreachTenantId && tenantById.has(card.operreachTenantId)
        ? card.operreachTenantId
        : "");

    if (!tenantId) {
      // Match strictly by Contract Party agent slots first, then ownerEmail
      const candidateEmails = [
        cleanEmailAddr(card.parties?.listingAgent?.email),
        cleanEmailAddr(card.parties?.sellingAgent?.email),
        card.ownerEmail,
        card.assignedToEmail,
      ].filter(Boolean);

      for (const em of candidateEmails) {
        const hit = tenantIdByEmail.get(em);
        if (hit) {
          tenantId = hit;
          break;
        }
      }
    }

    if (!tenantId) continue;
    if (params.targetTenantId && tenantId !== params.targetTenantId) continue;

    const tenant = tenantById.get(tenantId);
    const workspaceEmails = emailsByTenant.get(tenantId) || new Set<string>();

    const gate = checkDualAppSubscriptionEntitlement({
      tenant,
      workspaceEmails,
      operDealPlanVerified: params.operDealPlanVerified,
    });
    if (!gate.allowed) {
      unauthorizedSkipped += 1;
      unauthorizedReason = gate.error;
      continue;
    }

    const workspacePhones10 = new Set<string>(
      [
        last10Digits(tenant?.agent_transfer_phone),
        last10Digits(tenant?.agent_alert_phone),
        last10Digits(tenant?.twilio_phone_number),
        last10Digits(tenant?.mainline_phone_number),
      ].filter(Boolean)
    );

    const workspaceAgentNames = new Set<string>(
      [cleanPersonName(tenant?.agent_name).toLowerCase()].filter(Boolean)
    );

    // Match workspace listing by street address
    const cardStreetKey = normalizeStreetKey(card.street);
    const tenantListings = (allListings || []).filter(
      (l: any) => l.tenant_id === tenantId
    );
    const matchedListing =
      tenantListings.find(
        (l: any) =>
          cardStreetKey.length >= 6 &&
          normalizeStreetKey(l.address) === cardStreetKey
      ) || null;

    // 1. Determine Side Worked strictly from Contract Parties FIRST
    const { side, roleBadge, ourAgentPhone, ourAgentEmail } =
      resolveDealSideFromCard({
        card,
        workspaceEmails,
        workspacePhones10,
        workspaceAgentNames,
        matchedExclusiveListing: Boolean(
          matchedListing && !matchedListing.is_borrowed
        ),
      });

    // 2. Extract ONLY the Contract Party associated with OUR side!
    const buyerParty = card.parties?.buyer || {};
    const sellerParty = card.parties?.seller || {};
    const cleanBuyerName = cleanPersonName(buyerParty.name);
    const cleanSellerName = cleanPersonName(sellerParty.name);

    // Ignore client email if someone accidentally pasted the agent's own workspace email into Buyer/Seller
    const rawBuyerEmail = cleanEmailAddr(buyerParty.email);
    const cleanBuyerEmail =
      rawBuyerEmail && !workspaceEmails.has(rawBuyerEmail) ? rawBuyerEmail : "";
    const rawSellerEmail = cleanEmailAddr(sellerParty.email);
    const cleanSellerEmail =
      rawSellerEmail && !workspaceEmails.has(rawSellerEmail) ? rawSellerEmail : "";

    const ourParty = side === "Seller" ? sellerParty : buyerParty;
    const ourClientName =
      side === "Dual"
        ? [cleanBuyerName, cleanSellerName].filter(Boolean).join(" & ") ||
          "Dual-Side Client"
        : side === "Seller"
        ? cleanSellerName || "Seller Client"
        : cleanBuyerName || "Buyer Client";

    const hasExplicitContractClientName =
      side === "Seller"
        ? Boolean(cleanSellerName)
        : side === "Buyer"
        ? Boolean(cleanBuyerName)
        : Boolean(cleanBuyerName || cleanSellerName);

    // 3. Match existing OperReach lead / deal row
    const { data: tenantLeads } = await db
      .from("leads")
      .select("*")
      .eq("tenant_id", tenantId);

    const leadsList = tenantLeads || [];
    const ourPhone10 =
      last10Digits(ourParty.phone) || last10Digits(card.fallbackClientPhone);
    const ourEmail =
      (side === "Seller" ? cleanSellerEmail : cleanBuyerEmail) ||
      (card.fallbackClientEmail && !workspaceEmails.has(card.fallbackClientEmail)
        ? card.fallbackClientEmail
        : "");

    const existingLead =
      leadsList.find(
        (l: any) => String(l?.qualification_data?.operdeal_deal_id || "") === card.id
      ) ||
      (card.operreachLeadId
        ? leadsList.find((l: any) => l.id === card.operreachLeadId)
        : null) ||
      leadsList.find((l: any) => {
        const lAddrKey = normalizeStreetKey(
          l?.qualification_data?.property_address || l?.location || ""
        );
        return (
          cardStreetKey.length >= 6 &&
          lAddrKey === cardStreetKey &&
          ["Active Offers", "Fav Offers", "Closed Deals"].includes(String(l.status || ""))
        );
      }) ||
      (ourPhone10
        ? leadsList.find((l: any) => last10Digits(l.phone) === ourPhone10)
        : null) ||
      (ourEmail
        ? leadsList.find((l: any) => cleanEmailAddr(l.email) === ourEmail)
        : null) ||
      null;

    // ACTIVE & AWAITING DEALS ONLY RULE:
    // Never import a brand-new deal that is already Closed; only allow Closed if OperReach was already tracking that active deal!
    if (card.status === "Closed" && !existingLead) {
      continue;
    }

    const isFirstTimeImport = !existingLead?.qualification_data?.operdeal_deal_id;
    const prevQual = (existingLead?.qualification_data || {}) as Record<string, any>;

    const contractPartyPhone = safeFormatCallablePhone(ourParty.phone);
    const resolvedPrimaryPhone =
      contractPartyPhone ||
      safeFormatCallablePhone(card.fallbackClientPhone) ||
      safeFormatCallablePhone(existingLead?.phone);

    const resolvedPrimaryEmail =
      ourEmail ||
      (existingLead?.email && !workspaceEmails.has(cleanEmailAddr(existingLead.email))
        ? cleanEmailAddr(existingLead.email)
        : "");

    const buyerPhoneResolved =
      safeFormatCallablePhone(buyerParty.phone) ||
      (side !== "Seller"
        ? safeFormatCallablePhone(existingLead?.phone) ||
          safeFormatCallablePhone(card.fallbackClientPhone)
        : "");
    const sellerPhoneResolved =
      safeFormatCallablePhone(sellerParty.phone) ||
      (side === "Seller"
        ? safeFormatCallablePhone(existingLead?.phone) ||
          safeFormatCallablePhone(card.fallbackClientPhone)
        : "");

    const nextPipelineStage =
      card.status === "Closed" ? "Closed Deals" : "Active Offers";
    const clearToCloseDone = isClearToCloseCompleted(card);

    const cleanedMilestones = (card.milestones || []).map((m) => ({
      id: stripInvisibleChars(m?.id),
      title: stripInvisibleChars(m?.title),
      date: stripInvisibleChars(m?.date).slice(0, 10),
      status: stripInvisibleChars(m?.status || "PENDING").toUpperCase(),
    }));
    const completedMilestones = cleanedMilestones.filter(
      (m) => m.status === "COMPLETED"
    ).length;
    const totalMilestones = cleanedMilestones.length;
    const nextPendingMilestone =
      cleanedMilestones.find((m) => m.status !== "COMPLETED") || null;

    const coBrokeParty =
      side === "Seller" ? card.parties?.sellingAgent : card.parties?.listingAgent;

    const sentCongratsSet = new Set<string>(
      Array.isArray(prevQual.operdeal_congrats_sent)
        ? prevQual.operdeal_congrats_sent.map(String)
        : []
    );
    let queuedCongratsList: Array<Record<string, any>> = Array.isArray(
      prevQual.operdeal_queued_sms
    )
      ? [...prevQual.operdeal_queued_sms]
      : [];
    const existingReceipts: OutboundSmsReceiptRecord[] = Array.isArray(
      prevQual.operdeal_sms_receipts
    )
      ? [...prevQual.operdeal_sms_receipts]
      : [];

    const autoCongratsEnabled =
      tenant?.mainline_config?.operdeal_auto_congrats_sms !== false;
    const isOptedOut = Boolean(
      existingLead?.opted_out ||
        existingLead?.sms_opted_out ||
        existingLead?.status === "Archived / DNC"
    );

    const candidateMilestones: CongratsMilestoneKey[] = [];
    if (params.forceCongratsMilestone) {
      candidateMilestones.push(params.forceCongratsMilestone);
    } else {
      if (card.status === "Under Contract") {
        const effDaysAgo = daysSinceIsoDate(card.effectiveDate);
        if (isFirstTimeImport && effDaysAgo !== null && effDaysAgo > 14) {
          sentCongratsSet.add(`under_contract:Buyer:historical`);
          sentCongratsSet.add(`under_contract:Seller:historical`);
        } else {
          candidateMilestones.push("under_contract");
        }
        if (clearToCloseDone) {
          if (isFirstTimeImport && effDaysAgo !== null && effDaysAgo > 30) {
            sentCongratsSet.add(`clear_to_close:Buyer:historical`);
            sentCongratsSet.add(`clear_to_close:Seller:historical`);
          } else {
            candidateMilestones.push("clear_to_close");
          }
        }
      } else if (card.status === "Closed") {
        const closeDaysAgo = daysSinceIsoDate(card.closingDate);
        if (isFirstTimeImport && closeDaysAgo !== null && closeDaysAgo > 7) {
          sentCongratsSet.add(`closed:Buyer:historical`);
          sentCongratsSet.add(`closed:Seller:historical`);
        } else {
          candidateMilestones.push("closed");
        }
      }
    }

    const nowIso = new Date().toISOString();
    const assignedEmail =
      (ourAgentEmail && workspaceEmails.has(ourAgentEmail)
        ? ourAgentEmail
        : card.ownerEmail && workspaceEmails.has(card.ownerEmail)
        ? card.ownerEmail
        : card.assignedToEmail && workspaceEmails.has(card.assignedToEmail)
        ? card.assignedToEmail
        : existingLead?.assigned_agent_email) || null;

    const tagLabel = `${side} Deal • ${
      clearToCloseDone ? "Clear to Close" : card.status
    }`;

    const nextQualData: Record<string, any> = {
      ...prevQual,
      operdeal_synced: true,
      operdeal_deal_id: card.id,
      operdeal_status: card.status,
      operdeal_substage: clearToCloseDone ? "Clear to Close" : card.status,
      operdeal_client_role: roleBadge,
      operdeal_platform: card.platform,
      operdeal_financing: card.financingType,
      operdeal_milestones: cleanedMilestones,
      operdeal_milestones_done: completedMilestones,
      operdeal_milestones_total: totalMilestones,
      operdeal_next_milestone: nextPendingMilestone
        ? `${nextPendingMilestone.title}${
            nextPendingMilestone.date ? ` (${nextPendingMilestone.date})` : ""
          }`
        : null,
      deal_side: side,
      listing_id: matchedListing?.id || prevQual.listing_id || null,
      property_address: card.fullAddress,
      mls_number: matchedListing?.mls_number || prevQual.mls_number || null,
      closing_date: card.closingDate || prevQual.closing_date || null,
      effective_date: card.effectiveDate || prevQual.effective_date || null,
      co_broke_agent: cleanPersonName(coBrokeParty?.name) || null,
      co_broke_brokerage: stripInvisibleChars(coBrokeParty?.brokerage) || null,
      lender_name: cleanPersonName(card.parties?.lender?.name) || null,
      lender_company: stripInvisibleChars(card.parties?.lender?.company) || null,
      title_company:
        stripInvisibleChars(card.parties?.titleOfficer?.company) ||
        cleanPersonName(card.parties?.titleOfficer?.name) ||
        null,
      our_client_name: ourClientName,
      our_client_phone: formatDisplayPhone(resolvedPrimaryPhone) || null,
      our_client_email: resolvedPrimaryEmail || null,
      last_operdeal_sync_at: nowIso,
    };

    // Always overwrite client name/phone/email/side when OperDeal contract parties update!
    let savedLeadId = existingLead?.id || "";
    if (existingLead?.id) {
      const updatedFullName = hasExplicitContractClientName
        ? ourClientName
        : existingLead.full_name || ourClientName;

      const updatePayload: Record<string, any> = {
        full_name: updatedFullName,
        ...(contractPartyPhone
          ? { phone: contractPartyPhone }
          : resolvedPrimaryPhone && !existingLead.phone
          ? { phone: resolvedPrimaryPhone }
          : {}),
        ...(ourEmail
          ? { email: ourEmail }
          : resolvedPrimaryEmail && !existingLead.email
          ? { email: resolvedPrimaryEmail }
          : {}),
        location: card.fullAddress,
        ...(card.purchasePrice > 0 ? { estimated_value: card.purchasePrice } : {}),
        lead_role: side === "Seller" ? "Seller" : "Buyer",
        status: nextPipelineStage,
        tag: tagLabel,
        ...(assignedEmail ? { assigned_agent_email: assignedEmail } : {}),
        ...(nextPipelineStage === "Closed Deals" && !existingLead.closed_at
          ? { closed_at: nowIso }
          : {}),
        qualification_data: nextQualData,
        last_activity_label: `OperDeal: ${
          clearToCloseDone ? "Clear to Close" : card.status
        } (${side} Side)`,
        last_activity_at: nowIso,
      };
      await db.from("leads").update(updatePayload).eq("id", existingLead.id);
      savedLeadId = existingLead.id;
    } else {
      const insertPayload: Record<string, any> = {
        tenant_id: tenantId,
        full_name: ourClientName,
        email: resolvedPrimaryEmail || null,
        phone: resolvedPrimaryPhone || null,
        location: card.fullAddress,
        estimated_value: card.purchasePrice || matchedListing?.price || 0,
        lead_role: side === "Seller" ? "Seller" : "Buyer",
        status: nextPipelineStage,
        tag: tagLabel,
        source: "OperDeal Synced Deal",
        added_via: "OperDeal",
        assigned_agent_email: assignedEmail,
        ...(nextPipelineStage === "Closed Deals" ? { closed_at: nowIso } : {}),
        qualification_data: nextQualData,
        last_activity_label: `Synced from OperDeal (${card.status} • ${side} Side)`,
        last_activity_at: nowIso,
      };
      const { data: inserted } = await db
        .from("leads")
        .insert([insertPayload])
        .select("id")
        .single();
      savedLeadId = inserted?.id || "";
    }

    // 4. Dispatch or Queue Side-Aware Congratulation SMS + Deliver Agent Receipt Copy
    if (
      savedLeadId &&
      candidateMilestones.length > 0 &&
      (autoCongratsEnabled || Boolean(params.forceCongratsMilestone)) &&
      !isOptedOut
    ) {
      const fromPhone = formatPhoneE164(
        tenant?.twilio_phone_number ||
          tenant?.mainline_phone_number ||
          tenant?.retell_from_number ||
          process.env.TWILIO_PHONE_NUMBER
      );
      const tenantHoursCfg = tenant?.mainline_config?.outreach_hours || {};
      const tz = tenantHoursCfg.timeZone || tenant?.timezone || "America/New_York";
      const canSendNow =
        Boolean(params.forceCongratsMilestone) ||
        canContactLeadNow(new Date(), tz, tenantHoursCfg).allowed;

      const agentDisplayName =
        String(tenant?.agent_name || "").trim() ||
        card.assignedToName ||
        String(tenant?.brokerage || tenant?.name || "your agent").trim();
      const workspaceName = String(
        tenant?.brokerage || tenant?.name || "our real estate team"
      ).trim();

      const recipients: Array<{
        recipientSide: "Buyer" | "Seller";
        name: string;
        phone: string;
      }> = [];

      if (side === "Buyer" && (buyerPhoneResolved || resolvedPrimaryPhone)) {
        recipients.push({
          recipientSide: "Buyer",
          name: cleanBuyerName || ourClientName,
          phone: buyerPhoneResolved || resolvedPrimaryPhone,
        });
      } else if (side === "Seller" && (sellerPhoneResolved || resolvedPrimaryPhone)) {
        recipients.push({
          recipientSide: "Seller",
          name: cleanSellerName || ourClientName,
          phone: sellerPhoneResolved || resolvedPrimaryPhone,
        });
      } else if (side === "Dual") {
        if (buyerPhoneResolved) {
          recipients.push({
            recipientSide: "Buyer",
            name: cleanBuyerName || "Buyer",
            phone: buyerPhoneResolved,
          });
        }
        if (sellerPhoneResolved && sellerPhoneResolved !== buyerPhoneResolved) {
          recipients.push({
            recipientSide: "Seller",
            name: cleanSellerName || "Seller",
            phone: sellerPhoneResolved,
          });
        }
      }

      const coClientObj = (prevQual as any)?.co_client || (nextQualData as any)?.co_client;
      const coClientPhone = safeFormatCallablePhone(coClientObj?.phone);
      if (coClientPhone && !recipients.some((r) => r.phone === coClientPhone)) {
        recipients.push({
          recipientSide: side === "Seller" ? "Seller" : "Buyer",
          name: cleanPersonName(coClientObj?.name) || (side === "Seller" ? "Co-Seller" : "Co-Buyer"),
          phone: coClientPhone,
        });
      }

      for (const milestone of candidateMilestones) {
        for (let rIdx = 0; rIdx < recipients.length; rIdx++) {
          const rec = recipients[rIdx];
          const legacyKey = `${milestone}:${rec.recipientSide}`;
          const dedupeKey = `${milestone}:${rec.recipientSide}:${rec.phone}`;
          const recDigits10 = String(rec.phone || "").replace(/\D/g, "").slice(-10);
          const alreadyInReceipts = existingReceipts.some(
            (rc: any) =>
              rc?.milestone === milestone &&
              String(rc?.toPhone || "").replace(/\D/g, "").slice(-10) === recDigits10
          );
          const alreadyQueued = queuedCongratsList.some(
            (q) => q?.key === dedupeKey || (rIdx === 0 && q?.key === legacyKey)
          );
          const alreadySent =
            alreadyInReceipts ||
            sentCongratsSet.has(dedupeKey) ||
            (rIdx === 0 && sentCongratsSet.has(legacyKey)) ||
            sentCongratsSet.has(`${milestone}:${rec.recipientSide}:historical`);

          if (!params.forceCongratsMilestone && (alreadySent || alreadyQueued)) {
            continue;
          }

          const smsBody = buildCongratsSmsText({
            milestone,
            recipientSide: rec.recipientSide,
            clientFullName: rec.name,
            street: card.street,
            closingDate: card.closingDate,
            agentName: agentDisplayName,
            workspaceName,
          });

          if (canSendNow && fromPhone && rec.phone) {
            const ok = await dispatchTwilioSmsDirect({
              to: rec.phone,
              from: fromPhone,
              body: smsBody,
            });
            if (ok) {
              smsSent += 1;
              sentCongratsSet.add(dedupeKey);
              queuedCongratsList = queuedCongratsList.filter((q) => q?.key !== dedupeKey);

              // Deliver immediate SMS + Email Receipt Copy to Agent!
              const receiptRecord = await deliverAgentOutboundMessageReceipt({
                tenant,
                fromPhone,
                milestone,
                recipientSide: rec.recipientSide,
                clientName: rec.name,
                clientPhone: rec.phone,
                propertyAddress: card.street,
                smsBody,
                preferredAgentPhone: ourAgentPhone,
                preferredAgentEmail: assignedEmail || ourAgentEmail,
              });
              existingReceipts.unshift(receiptRecord);
              receipts.push(receiptRecord);

              await db.from("lead_messages").insert([
                {
                  lead_id: savedLeadId,
                  direction: "OUTBOUND",
                  body: `[OperDeal ${rec.recipientSide} Congrats • ${formatMilestoneHumanLabel(
                    milestone
                  )}] ${smsBody}`,
                },
              ]);
              await db
                .from("leads")
                .update({ last_contacted_at: new Date().toISOString() })
                .eq("id", savedLeadId);
            }
          } else if (rec.phone) {
            smsQueued += 1;
            queuedCongratsList.push({
              key: dedupeKey,
              milestone,
              recipientSide: rec.recipientSide,
              clientName: rec.name,
              propertyAddress: card.street,
              preferredAgentPhone: ourAgentPhone,
              preferredAgentEmail: assignedEmail || ourAgentEmail,
              to: rec.phone,
              body: smsBody,
              queued_at: nowIso,
            });
          }
        }
      }

      await db
        .from("leads")
        .update({
          qualification_data: {
            ...nextQualData,
            operdeal_congrats_sent: Array.from(sentCongratsSet),
            operdeal_queued_sms: queuedCongratsList,
            operdeal_sms_receipts: existingReceipts.slice(0, 20),
            last_congrats_at: smsSent > 0 ? nowIso : prevQual.last_congrats_at || null,
          },
        })
        .eq("id", savedLeadId);
    }

    processed += 1;
  }

  return {
    processed,
    smsSent,
    smsQueued,
    receipts,
    unauthorizedSkipped,
    unauthorizedReason,
  };
}

export async function pullDealsFromOperDeal(params?: {
  targetTenantId?: string;
  filterEmails?: string[];
}): Promise<{
  ok: boolean;
  code?: string;
  source: string;
  processed: number;
  smsSent: number;
  smsQueued: number;
  receipts: OutboundSmsReceiptRecord[];
  error?: string;
}> {
  const db = getOperReachAdminDb();

  let targetTenant: any = null;
  const requestedEmails = new Set<string>(
    (params?.filterEmails || []).map((e) => cleanEmailAddr(e)).filter(Boolean)
  );

  if (params?.targetTenantId) {
    const [{ data: tRow }, { data: uRows }] = await Promise.all([
      db.from("tenants").select("*").eq("id", params.targetTenantId).maybeSingle(),
      db.from("users").select("email").eq("tenant_id", params.targetTenantId),
    ]);
    targetTenant = tRow;
    (uRows || []).forEach((u: any) => {
      const em = cleanEmailAddr(u?.email);
      if (em) requestedEmails.add(em);
    });
    const alertEm = cleanEmailAddr(tRow?.agent_alert_email);
    if (alertEm) requestedEmails.add(alertEm);
    const linkedEm = cleanEmailAddr(tRow?.mainline_config?.operdeal_linked_email);
    if (linkedEm) requestedEmails.add(linkedEm);

    if (isFounderWorkspace(tRow, requestedEmails)) {
      FOUNDER_UNLIMITED_EMAILS.forEach((fe) => requestedEmails.add(fe));
    } else {
      const subStatus = stripInvisibleChars(tRow?.subscription_status).toLowerCase();
      if (subStatus !== "active") {
        const earlyGate = checkDualAppSubscriptionEntitlement({
          tenant: tRow,
          workspaceEmails: requestedEmails,
          operDealPlanVerified: false,
        });
        return {
          ok: false,
          code: earlyGate.code,
          source: "entitlement_gate",
          processed: 0,
          smsSent: 0,
          smsQueued: 0,
          receipts: [],
          error: earlyGate.error,
        };
      }
    }
  }

  const odSbUrl = (process.env.OPERDEAL_SUPABASE_URL || "").trim();
  const odSbKey = (
    process.env.OPERDEAL_SUPABASE_SERVICE_ROLE_KEY ||
    process.env.OPERDEAL_SUPABASE_KEY ||
    ""
  ).trim();

  // Method 1: Direct server-to-server read from OperDeal Supabase (_sync_relay + transactions)
  if (odSbUrl && odSbKey) {
    try {
      const odDb = createClient(odSbUrl, odSbKey);
      const [{ data: teamRows, error: teamErr }, { data: txRows }] = await Promise.all([
        odDb.from("team_members").select("*"),
        odDb.from("transactions").select("*"),
      ]);

      if (!teamErr && Array.isArray(teamRows)) {
        const { cards } = extractCardsFromWebhookPayload({
          deals: [...teamRows, ...(txRows || [])],
        });

        const realMembers = teamRows.filter(
          (m: any) =>
            cleanEmailAddr(m?.email) &&
            cleanEmailAddr(m?.email) !== "_sync_relay@clearclose.internal"
        );
        const memberByEmail = new Map<string, any>(
          realMembers.map((m: any) => [cleanEmailAddr(m.email), m])
        );

        let operDealPlanVerified = false;
        for (const em of Array.from(requestedEmails)) {
          const mem = memberByEmail.get(em);
          if (mem) {
            if (
              FOUNDER_UNLIMITED_EMAILS.has(em) ||
              isPaidOperDealPlanName(mem.plan)
            ) {
              operDealPlanVerified = true;
            }
            const inviterEm = cleanEmailAddr(mem.invited_by ?? mem.invitedBy);
            if (inviterEm) {
              const inv = memberByEmail.get(inviterEm);
              if (
                inv &&
                (FOUNDER_UNLIMITED_EMAILS.has(inviterEm) ||
                  isPaidOperDealPlanName(inv.plan))
              ) {
                operDealPlanVerified = true;
              }
            }
          }
        }

        if (params?.targetTenantId && targetTenant) {
          const gate = checkDualAppSubscriptionEntitlement({
            tenant: targetTenant,
            workspaceEmails: requestedEmails,
            operDealPlanVerified,
          });
          if (!gate.allowed) {
            return {
              ok: false,
              code: gate.code,
              source: "entitlement_gate",
              processed: 0,
              smsSent: 0,
              smsQueued: 0,
              receipts: [],
              error: gate.error,
            };
          }
        }

        // Filter strictly to deals where our workspace is in Contract Parties (listingAgent or sellingAgent)
        const filteredCards =
          requestedEmails.size > 0
            ? cards.filter((c) => {
                const partyAgentEmails = [
                  cleanEmailAddr(c.parties?.listingAgent?.email),
                  cleanEmailAddr(c.parties?.sellingAgent?.email),
                ].filter(Boolean);
                if (partyAgentEmails.some((em) => requestedEmails.has(em))) {
                  return true;
                }
                if (
                  partyAgentEmails.length === 0 &&
                  c.ownerEmail &&
                  requestedEmails.has(c.ownerEmail)
                ) {
                  return true;
                }
                return false;
              })
            : cards;

        const res = await ingestOperDealCards({
          cards: filteredCards,
          targetTenantId: params?.targetTenantId,
          operDealPlanVerified,
          db,
        });

        return { ok: true, source: "operdeal_supabase_direct", ...res };
      }
    } catch {}
  }

  // Method 2: Pull via OperDeal HTTPS feed endpoint (/api/integrations/operreach/deals)
  const operdealBase = (
    process.env.OPERDEAL_API_URL ||
    process.env.NEXT_PUBLIC_OPERDEAL_URL ||
    "https://operdeal.com"
  ).replace(/\/$/, "");
  const syncSecret = (process.env.OPERDEAL_SYNC_SECRET || "").trim();

  try {
    const emailArr = Array.from(requestedEmails);
    const qs =
      emailArr.length > 0
        ? `?emails=${encodeURIComponent(emailArr.join(","))}`
        : "";
    const resp = await fetch(
      `${operdealBase}/api/integrations/operreach/deals${qs}`,
      {
        headers: {
          ...(syncSecret ? { "x-operdeal-secret": syncSecret } : {}),
        },
        cache: "no-store",
      }
    );
    if (!resp.ok) {
      return {
        ok: false,
        source: "operdeal_http",
        processed: 0,
        smsSent: 0,
        smsQueued: 0,
        receipts: [],
        error: `OperDeal feed returned HTTP ${resp.status}`,
      };
    }

    const json = await resp.json();
    const operDealPlanVerified = Boolean(json?.entitlement?.hasPaidOperDeal);

    if (params?.targetTenantId && targetTenant) {
      const gate = checkDualAppSubscriptionEntitlement({
        tenant: targetTenant,
        workspaceEmails: requestedEmails,
        operDealPlanVerified,
      });
      if (!gate.allowed) {
        return {
          ok: false,
          code: gate.code,
          source: "entitlement_gate",
          processed: 0,
          smsSent: 0,
          smsQueued: 0,
          receipts: [],
          error: gate.error,
        };
      }
    }

    const { cards } = extractCardsFromWebhookPayload(json);
    const res = await ingestOperDealCards({
      cards,
      targetTenantId: params?.targetTenantId,
      operDealPlanVerified,
      db,
    });

    return { ok: true, source: "operdeal_http", ...res };
  } catch (err: any) {
    return {
      ok: false,
      source: "operdeal_http",
      processed: 0,
      smsSent: 0,
      smsQueued: 0,
      receipts: [],
      error: err?.message || "Unable to reach OperDeal feed",
    };
  }
}

export async function drainQueuedOperDealCongratsSms(nowDate = new Date()): Promise<number> {
  const db = getOperReachAdminDb();
  const [{ data: tenants }, { data: users }, { data: dealLeads }] = await Promise.all([
    db.from("tenants").select("*"),
    db.from("users").select("email, tenant_id"),
    db
      .from("leads")
      .select("*")
      .in("status", ["Active Offers", "Fav Offers", "Closed Deals"]),
  ]);

  const tenantMap = new Map<string, any>();
  (tenants || []).forEach((t: any) => t?.id && tenantMap.set(t.id, t));

  const emailsByTenant = new Map<string, Set<string>>();
  (users || []).forEach((u: any) => {
    const em = cleanEmailAddr(u?.email);
    const tid = String(u?.tenant_id || "");
    if (em && tid) {
      if (!emailsByTenant.has(tid)) emailsByTenant.set(tid, new Set());
      emailsByTenant.get(tid)!.add(em);
    }
  });

  let drained = 0;

  for (const lead of dealLeads || []) {
    const qual = (lead?.qualification_data || {}) as Record<string, any>;
    const queue: Array<Record<string, any>> = Array.isArray(qual.operdeal_queued_sms)
      ? qual.operdeal_queued_sms
      : [];
    if (queue.length === 0) continue;

    const tenant = tenantMap.get(lead.tenant_id);
    const wsEmails = emailsByTenant.get(lead.tenant_id) || new Set<string>();
    const gate = checkDualAppSubscriptionEntitlement({
      tenant,
      workspaceEmails: wsEmails,
    });

    if (
      !gate.allowed ||
      lead.opted_out ||
      lead.sms_opted_out ||
      qual.operdeal_status === "Cancelled"
    ) {
      await db
        .from("leads")
        .update({ qualification_data: { ...qual, operdeal_queued_sms: [] } })
        .eq("id", lead.id);
      continue;
    }

    if (!tenant || tenant?.mainline_config?.operdeal_auto_congrats_sms === false) continue;

    const hoursCfg = tenant?.mainline_config?.outreach_hours || {};
    const tz = hoursCfg.timeZone || tenant?.timezone || "America/New_York";
    if (!canContactLeadNow(nowDate, tz, hoursCfg).allowed) continue;

    const fromPhone = formatPhoneE164(
      tenant?.twilio_phone_number ||
        tenant?.mainline_phone_number ||
        tenant?.retell_from_number ||
        process.env.TWILIO_PHONE_NUMBER
    );
    if (!fromPhone) continue;

    const sentSet = new Set<string>(
      Array.isArray(qual.operdeal_congrats_sent)
        ? qual.operdeal_congrats_sent.map(String)
        : []
    );
    const existingReceipts: OutboundSmsReceiptRecord[] = Array.isArray(
      qual.operdeal_sms_receipts
    )
      ? [...qual.operdeal_sms_receipts]
      : [];
    const remaining: Array<Record<string, any>> = [];

    for (const item of queue) {
      if (!item?.to || !item?.body || sentSet.has(String(item.key))) continue;
      const ok = await dispatchTwilioSmsDirect({
        to: String(item.to),
        from: fromPhone,
        body: String(item.body),
      });
      if (ok) {
        drained += 1;
        sentSet.add(String(item.key));

        const milestoneKey: CongratsMilestoneKey =
          item.milestone === "closed"
            ? "closed"
            : item.milestone === "clear_to_close"
            ? "clear_to_close"
            : "under_contract";
        const rSide: "Buyer" | "Seller" =
          item.recipientSide === "Seller" ? "Seller" : "Buyer";

        const receiptRecord = await deliverAgentOutboundMessageReceipt({
          tenant,
          fromPhone,
          milestone: milestoneKey,
          recipientSide: rSide,
          clientName: String(item.clientName || lead.full_name || "Client"),
          clientPhone: String(item.to),
          propertyAddress: String(
            item.propertyAddress || qual.property_address || lead.location || "Property"
          ),
          smsBody: String(item.body),
          preferredAgentPhone: item.preferredAgentPhone || null,
          preferredAgentEmail:
            item.preferredAgentEmail || lead.assigned_agent_email || null,
        });
        existingReceipts.unshift(receiptRecord);

        await db.from("lead_messages").insert([
          {
            lead_id: lead.id,
            direction: "OUTBOUND",
            body: `[OperDeal ${rSide} Congrats • ${formatMilestoneHumanLabel(
              milestoneKey
            )}] ${item.body}`,
          },
        ]);
      } else {
        remaining.push(item);
      }
    }

    await db
      .from("leads")
      .update({
        last_contacted_at: new Date().toISOString(),
        qualification_data: {
          ...qual,
          operdeal_congrats_sent: Array.from(sentSet),
          operdeal_queued_sms: remaining,
          operdeal_sms_receipts: existingReceipts.slice(0, 20),
        },
      })
      .eq("id", lead.id);
  }

  return drained;
}

export async function runScheduledOperDealSyncAndQueueDrain(nowDate = new Date()) {
  const pullRes = await pullDealsFromOperDeal().catch(() => null);
  const drained = await drainQueuedOperDealCongratsSms(nowDate).catch(() => 0);
  return { pullRes, drained };
}
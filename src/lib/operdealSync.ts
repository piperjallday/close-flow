import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { canContactLeadNow } from "@/lib/complianceSchedule";

export type OperDealSide = "Buyer" | "Seller" | "Dual";
export type CongratsMilestoneKey = "under_contract" | "clear_to_close" | "closed";

export const FOUNDER_UNLIMITED_EMAILS = new Set([
  "frankieguerridoworks@gmail.com",
  "frankieguerridworks@gmail.com",
]);

export interface DualAppEntitlementResult {
  allowed: boolean;
  isFounderUnlimited: boolean;
  hasPaidOperReach: boolean;
  hasPaidOperDeal: boolean;
  code?: "BOTH_APPS_SUBSCRIPTION_REQUIRED";
  error?: string;
}

export function isFounderWorkspace(
  tenant: any,
  workspaceEmails: Iterable<string>
): boolean {
  if (Boolean(tenant?.is_unlimited)) return true;
  for (const em of workspaceEmails) {
    if (FOUNDER_UNLIMITED_EMAILS.has(String(em || "").trim().toLowerCase())) {
      return true;
    }
  }
  return false;
}

export function isPaidOperDealPlanName(plan?: string | null): boolean {
  const p = String(plan || "").trim().toLowerCase();
  if (!p) return false;
  return !["free tier", "free", "none", "trial", "cancelled", "canceled"].includes(p);
}

export function checkDualAppSubscriptionEntitlement(params: {
  tenant: any;
  workspaceEmails: Iterable<string>;
  operDealPlanVerified?: boolean;
}): DualAppEntitlementResult {
  const emailList = Array.from(params.workspaceEmails || []).map((e) =>
    String(e || "").trim().toLowerCase()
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

  const subStatus = String(params.tenant?.subscription_status || "")
    .trim()
    .toLowerCase();
  // Trialing, canceled, past_due, unpaid, or empty do NOT qualify as an active paid OperReach plan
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
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  if (String(raw || "").trim().startsWith("+") && digits.length >= 10) {
    return `+${digits}`;
  }
  return "";
}

function isRealCallablePhone(raw?: string | null): boolean {
  const e164 = formatPhoneE164(raw);
  if (!e164) return false;
  const last10 = e164.replace(/\D/g, "").slice(-10);
  if (last10.length !== 10) return false;
  // Block placeholder / fictional numbers like 904-999-9999, 904-555-xxxx, 000-000-0000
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
  const digits = String(raw || "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : "";
}

function cleanEmailAddr(raw?: string | null): string {
  const e = String(raw || "").trim().toLowerCase();
  if (!e || e === "email" || !e.includes("@")) return "";
  return e;
}

function normalizeStreetKey(addr?: string | null): string {
  return String(addr || "")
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
  const clean = String(isoDate || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
  const [y, m, d] = clean.split("-").map(Number);
  const targetMs = Date.UTC(y, m - 1, d, 12, 0, 0);
  return Math.round((Date.now() - targetMs) / 86400000);
}

async function dispatchTwilioSmsDirect(params: {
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
  const id = String(raw.id || meta.id || "").trim();
  if (!id || isHubRecordId(id)) return null;

  const rawAddr = meta.address || raw.address || {};
  const street = String(
    typeof rawAddr === "string" ? rawAddr : rawAddr.street || raw.street || ""
  ).trim();
  const contractType = String(
    meta.contractType || raw.contractType || raw.contract_type || "Purchase Contract"
  );
  if (
    !street ||
    /mock scan sample|mock trial scan/i.test(street) ||
    /mock trial scan/i.test(contractType)
  ) {
    return null;
  }

  const city = String(rawAddr.city || raw.city || "").trim();
  const state = String(rawAddr.state || raw.state || "FL").trim();
  const zip = String(rawAddr.zip || raw.zip || "").trim();
  const tail = [city, [state, zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const fullAddress = [street, tail].filter(Boolean).join(", ");

  const rawStatus = String(meta.status || raw.status || "Under Contract").trim();
  const status: NormalizedOperDealCard["status"] =
    rawStatus === "Closed" ||
    rawStatus === "Cancelled" ||
    rawStatus === "Awaiting Acceptance"
      ? rawStatus
      : "Under Contract";

  const parties = meta.parties || raw.parties || {};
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
    clientRole: String(
      meta.clientRole || raw.clientRole || raw.client_role || "Buyer's Agent"
    ).trim(),
    status,
    isFullyExecuted: Boolean(
      meta.isFullyExecuted ?? raw.isFullyExecuted ?? status === "Under Contract"
    ),
    contractType,
    purchasePrice:
      Number(meta.purchasePrice ?? raw.purchasePrice ?? raw.purchase_price ?? 0) || 0,
    initialDeposit:
      Number(meta.initialDeposit ?? raw.initialDeposit ?? raw.initial_deposit ?? 0) || 0,
    effectiveDate: String(
      meta.effectiveDate || raw.effectiveDate || raw.effective_date || ""
    ).slice(0, 10),
    closingDate: String(
      meta.closingDate || raw.closingDate || raw.closing_date || ""
    ).slice(0, 10),
    financingType: String(
      meta.financingType || raw.financingType || raw.financing_type || "Conventional"
    ),
    ownerEmail: cleanEmailAddr(
      meta.ownerEmail ||
        raw.ownerEmail ||
        raw.owner_email ||
        envelope?.agentEmail ||
        parties?.sellingAgent?.email
    ),
    assignedToEmail: cleanEmailAddr(
      meta.assignedToEmail ||
        raw.assignedToEmail ||
        raw.assigned_to_email ||
        envelope?.agentEmail
    ),
    assignedToName: String(
      meta.assignedToName ||
        raw.assignedToName ||
        raw.assigned_to_name ||
        envelope?.agentName ||
        ""
    ).trim(),
    operreachLeadId: String(
      envelope?.operreachLeadId || meta.operreachLeadId || raw.operreachLeadId || ""
    ).trim(),
    operreachTenantId: String(
      envelope?.operreachTenantId || meta.operreachTenantId || raw.operreachTenantId || ""
    ).trim(),
    fallbackClientPhone: String(envelope?.fallbackClientPhone || "").trim(),
    fallbackClientEmail: cleanEmailAddr(envelope?.fallbackClientEmail),
    platform: String(envelope?.platform || raw.platform || "operdeal").trim(),
    parties,
    milestones,
  };
}

export function extractCardsFromWebhookPayload(body: any): {
  cards: NormalizedOperDealCard[];
  deletedDealIds: string[];
} {
  const deletedSet = new Set<string>();
  const cardMap = new Map<string, NormalizedOperDealCard>();

  if (Array.isArray(body?.deletedDealIds)) {
    body.deletedDealIds.forEach((id: any) => id && deletedSet.add(String(id)));
  }

  if (body?.type === "DELETE" && body?.old_record?.id && !isHubRecordId(body.old_record.id)) {
    deletedSet.add(String(body.old_record.id));
  }

  const pushRawItem = (item: any) => {
    if (!item || typeof item !== "object") return;

    // Support Supabase webhook on team_members _sync_relay@clearclose.internal row!
    if (
      String(item?.email || "").trim().toLowerCase() ===
        "_sync_relay@clearclose.internal" &&
      typeof item?.name === "string"
    ) {
      try {
        const parsedRelay = JSON.parse(item.name);
        if (Array.isArray(parsedRelay?.deletedDealIds)) {
          parsedRelay.deletedDealIds.forEach((id: any) => id && deletedSet.add(String(id)));
        }
        if (Array.isArray(parsedRelay?.deals)) {
          parsedRelay.deals.forEach(pushRawItem);
        }
      } catch {}
      return;
    }

    if (Array.isArray(item?.compliance?._deletedDealIds)) {
      item.compliance._deletedDealIds.forEach((id: any) => id && deletedSet.add(String(id)));
    }
    if (Array.isArray(item?.compliance?._sharedDeals)) {
      for (const sd of item.compliance._sharedDeals) {
        const c = normalizeIncomingOperDealCard(sd, body);
        if (c) {
          const prev = cardMap.get(c.id);
          if (!prev || c.updatedAt >= prev.updatedAt) cardMap.set(c.id, c);
        }
      }
    }
    const direct = normalizeIncomingOperDealCard(item, body);
    if (direct) {
      const prev = cardMap.get(direct.id);
      if (!prev || direct.updatedAt >= prev.updatedAt) cardMap.set(direct.id, direct);
    }
  };

  if (body?.record) pushRawItem(body.record);
  if (body?.deal) pushRawItem(body.deal);
  if (Array.isArray(body?.deals)) body.deals.forEach(pushRawItem);
  if (body?.id && body?.address) pushRawItem(body);

  deletedSet.forEach((id) => cardMap.delete(id));
  return {
    cards: Array.from(cardMap.values()),
    deletedDealIds: Array.from(deletedSet),
  };
}

export function resolveDealSideFromCard(params: {
  card: NormalizedOperDealCard;
  workspaceEmails: Set<string>;
  workspacePhones10: Set<string>;
  matchedExclusiveListing: boolean;
}): {
  side: OperDealSide;
  roleBadge: string;
} {
  const { card, workspaceEmails, workspacePhones10, matchedExclusiveListing } = params;
  const roleLow = card.clientRole.toLowerCase();

  const listingEmail = cleanEmailAddr(card.parties?.listingAgent?.email);
  const sellingEmail = cleanEmailAddr(card.parties?.sellingAgent?.email);
  const listingPhone10 = last10Digits(card.parties?.listingAgent?.phone);
  const sellingPhone10 = last10Digits(card.parties?.sellingAgent?.phone);

  const matchesListingSlot =
    (Boolean(listingEmail) && workspaceEmails.has(listingEmail)) ||
    (Boolean(listingPhone10) && workspacePhones10.has(listingPhone10));

  const matchesSellingSlot =
    (Boolean(sellingEmail) && workspaceEmails.has(sellingEmail)) ||
    (Boolean(sellingPhone10) && workspacePhones10.has(sellingPhone10));

  const sellingIsExternal =
    Boolean(sellingEmail) && !workspaceEmails.has(sellingEmail);

  if (/dual|both|trans\.?\s*broker/i.test(roleLow)) {
    return { side: "Dual", roleBadge: card.clientRole || "Dual Agent" };
  }
  if (/listing|seller/i.test(roleLow)) {
    return { side: "Seller", roleBadge: card.clientRole || "Listing Agent" };
  }
  if ((matchesListingSlot || matchedExclusiveListing) && !matchesSellingSlot && sellingIsExternal) {
    return { side: "Seller", roleBadge: "Listing Agent" };
  }
  if (matchedExclusiveListing && !sellingEmail && !matchesSellingSlot) {
    return { side: "Seller", roleBadge: "Listing Agent" };
  }

  return { side: "Buyer", roleBadge: card.clientRole || "Buyer's Agent" };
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
  const rawFirst = String(params.clientFullName || "")
    .trim()
    .split(/\s+/)[0];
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
  deletedDealIds?: string[];
  targetTenantId?: string;
  operDealPlanVerified?: boolean;
  extraAllowedEmailsByTenant?: Map<string, Set<string>>;
  forceCongratsMilestone?: CongratsMilestoneKey;
  db?: SupabaseClient;
}): Promise<{
  processed: number;
  deleted: number;
  smsSent: number;
  smsQueued: number;
  unauthorizedSkipped: number;
  unauthorizedReason?: string;
}> {
  const db = params.db || getOperReachAdminDb();
  const cards = params.cards || [];
  const deletedDealIds = params.deletedDealIds || [];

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
    // Unify founder email spellings ONLY for founder workspace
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

  // If a specific tenant requested sync, enforce dual-app subscription gate upfront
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
        deleted: 0,
        smsSent: 0,
        smsQueued: 0,
        unauthorizedSkipped: cards.length,
        unauthorizedReason: gate.error,
      };
    }
  }

  let deletedCount = 0;
  if (deletedDealIds.length > 0) {
    const { data: syncedLeads } = await db
      .from("leads")
      .select("id, tenant_id, qualification_data")
      .in("status", ["Active Offers", "Fav Offers", "Closed Deals"]);

    for (const row of syncedLeads || []) {
      const odId = String(row?.qualification_data?.operdeal_deal_id || "");
      if (odId && deletedDealIds.includes(odId)) {
        if (params.targetTenantId && row.tenant_id !== params.targetTenantId) continue;
        const rowTenant = tenantById.get(row.tenant_id);
        const rowEmails = emailsByTenant.get(row.tenant_id) || new Set<string>();
        const gate = checkDualAppSubscriptionEntitlement({
          tenant: rowTenant,
          workspaceEmails: rowEmails,
          operDealPlanVerified: params.operDealPlanVerified,
        });
        if (!gate.allowed) continue;
        await db.from("leads").delete().eq("id", row.id);
        deletedCount += 1;
      }
    }
  }

  let processed = 0;
  let smsSent = 0;
  let smsQueued = 0;
  let unauthorizedSkipped = 0;
  let unauthorizedReason: string | undefined;

  for (const card of cards) {
    // 1. Resolve target OperReach tenant strictly by workspace email / explicit handoff ID (NEVER fallback to random tenant!)
    let tenantId =
      params.targetTenantId ||
      (card.operreachTenantId && tenantById.has(card.operreachTenantId)
        ? card.operreachTenantId
        : "");

    if (!tenantId) {
      const candidateEmails = [
        card.assignedToEmail,
        card.ownerEmail,
        cleanEmailAddr(card.parties?.sellingAgent?.email),
        cleanEmailAddr(card.parties?.listingAgent?.email),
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

    // Enforce Dual-App Paid Subscription Gate (Founder = Unlimited)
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

    // 2. Match workspace listing by street address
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

    // 3. Determine Side Worked (Buyer | Seller | Dual) from the OperDeal card
    const { side, roleBadge } = resolveDealSideFromCard({
      card,
      workspaceEmails,
      workspacePhones10,
      matchedExclusiveListing: Boolean(
        matchedListing && !matchedListing.is_borrowed
      ),
    });

    const buyerParty = card.parties?.buyer || {};
    const sellerParty = card.parties?.seller || {};
    const cleanBuyerName =
      buyerParty.name && !/^(buyer on contract)$/i.test(buyerParty.name.trim())
        ? buyerParty.name.trim()
        : "";
    const cleanSellerName =
      sellerParty.name &&
      !/^(seller of record|seller on contract)$/i.test(sellerParty.name.trim())
        ? sellerParty.name.trim()
        : "";

    const primaryParty = side === "Seller" ? sellerParty : buyerParty;
    const primaryClientName =
      side === "Dual"
        ? [cleanBuyerName, cleanSellerName].filter(Boolean).join(" & ") ||
          cleanBuyerName ||
          cleanSellerName ||
          "Dual-Side Client"
        : side === "Seller"
        ? cleanSellerName || cleanBuyerName || "Seller Client"
        : cleanBuyerName || cleanSellerName || "Buyer Client";

    // 4. Match existing OperReach lead / deal row
    const { data: tenantLeads } = await db
      .from("leads")
      .select("*")
      .eq("tenant_id", tenantId);

    const leadsList = tenantLeads || [];
    const primaryPhone10 =
      last10Digits(primaryParty.phone) || last10Digits(card.fallbackClientPhone);
    const primaryEmail = cleanEmailAddr(
      primaryParty.email || card.fallbackClientEmail
    );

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
      (primaryPhone10
        ? leadsList.find((l: any) => last10Digits(l.phone) === primaryPhone10)
        : null) ||
      (primaryEmail
        ? leadsList.find((l: any) => cleanEmailAddr(l.email) === primaryEmail)
        : null) ||
      null;

    const isFirstTimeImport = !existingLead?.qualification_data?.operdeal_deal_id;
    const prevQual = (existingLead?.qualification_data || {}) as Record<string, any>;

    // Handle Cancelled deals cleanly without inflating active deal count
    if (card.status === "Cancelled") {
      if (existingLead) {
        await db
          .from("leads")
          .update({
            status: existingLead.added_via === "OperDeal" ? "Contacted" : existingLead.status,
            last_activity_label: "OperDeal Contract Cancelled",
            last_activity_at: new Date().toISOString(),
            qualification_data: {
              ...prevQual,
              operdeal_synced: true,
              operdeal_deal_id: card.id,
              operdeal_status: "Cancelled",
              operdeal_queued_sms: [],
            },
          })
          .eq("id", existingLead.id);
      }
      continue;
    }

    const resolvedPrimaryPhone =
      safeFormatCallablePhone(primaryParty.phone) ||
      safeFormatCallablePhone(card.fallbackClientPhone) ||
      safeFormatCallablePhone(existingLead?.phone);

    const resolvedPrimaryEmail =
      primaryEmail || cleanEmailAddr(existingLead?.email);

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
    const completedMilestones = (card.milestones || []).filter(
      (m) => String(m?.status || "").toUpperCase() === "COMPLETED"
    ).length;
    const totalMilestones = (card.milestones || []).length;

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
      (card.assignedToEmail && workspaceEmails.has(card.assignedToEmail)
        ? card.assignedToEmail
        : card.ownerEmail && workspaceEmails.has(card.ownerEmail)
        ? card.ownerEmail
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
      operdeal_milestones_done: completedMilestones,
      operdeal_milestones_total: totalMilestones,
      deal_side: side,
      listing_id: matchedListing?.id || prevQual.listing_id || null,
      property_address: card.fullAddress,
      mls_number: matchedListing?.mls_number || prevQual.mls_number || null,
      closing_date: card.closingDate || prevQual.closing_date || null,
      effective_date: card.effectiveDate || prevQual.effective_date || null,
      co_broke_agent: coBrokeParty?.name || null,
      co_broke_brokerage: coBrokeParty?.brokerage || null,
      buyer_name: cleanBuyerName || null,
      seller_name: cleanSellerName || null,
      last_operdeal_sync_at: nowIso,
    };

    let savedLeadId = existingLead?.id || "";
    if (existingLead?.id) {
      const updatePayload: Record<string, any> = {
        full_name: existingLead.full_name || primaryClientName,
        ...(resolvedPrimaryPhone && !existingLead.phone
          ? { phone: resolvedPrimaryPhone }
          : {}),
        ...(resolvedPrimaryEmail && !existingLead.email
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
        full_name: primaryClientName,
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

    // 6. Dispatch or Queue Side-Aware Congratulation SMS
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
        card.assignedToName ||
        String(tenant?.agent_name || "").trim() ||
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
          name: cleanBuyerName || primaryClientName,
          phone: buyerPhoneResolved || resolvedPrimaryPhone,
        });
      } else if (side === "Seller" && (sellerPhoneResolved || resolvedPrimaryPhone)) {
        recipients.push({
          recipientSide: "Seller",
          name: cleanSellerName || primaryClientName,
          phone: sellerPhoneResolved || resolvedPrimaryPhone,
        });
      } else if (side === "Dual") {
        if (buyerPhoneResolved) {
          recipients.push({
            recipientSide: "Buyer",
            name: cleanBuyerName || "there",
            phone: buyerPhoneResolved,
          });
        }
        if (sellerPhoneResolved && sellerPhoneResolved !== buyerPhoneResolved) {
          recipients.push({
            recipientSide: "Seller",
            name: cleanSellerName || "there",
            phone: sellerPhoneResolved,
          });
        }
      }

      for (const milestone of candidateMilestones) {
        for (const rec of recipients) {
          const dedupeKey = `${milestone}:${rec.recipientSide}`;
          const alreadyQueued = queuedCongratsList.some((q) => q?.key === dedupeKey);
          const alreadySent =
            sentCongratsSet.has(dedupeKey) ||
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
              await db.from("lead_messages").insert([
                {
                  lead_id: savedLeadId,
                  direction: "OUTBOUND",
                  body: `[OperDeal ${rec.recipientSide} Congrats • ${milestone.replace(/_/g, " ")}] ${smsBody}`,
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
            last_congrats_at: smsSent > 0 ? nowIso : prevQual.last_congrats_at || null,
          },
        })
        .eq("id", savedLeadId);
    }

    processed += 1;
  }

  return {
    processed,
    deleted: deletedCount,
    smsSent,
    smsQueued,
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
  deleted: number;
  smsSent: number;
  smsQueued: number;
  error?: string;
}> {
  const db = getOperReachAdminDb();

  // Pre-load target tenant & emails so we can verify 2-app subscription before ingesting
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
      // Block immediately if OperReach plan itself is free trial / canceled / inactive
      const subStatus = String(tRow?.subscription_status || "").trim().toLowerCase();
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
          deleted: 0,
          smsSent: 0,
          smsQueued: 0,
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

  // Method 1: Direct server-to-server read from OperDeal Supabase (team_members _sync_relay + transactions)
  if (odSbUrl && odSbKey) {
    try {
      const odDb = createClient(odSbUrl, odSbKey);
      const [{ data: teamRows, error: teamErr }, { data: txRows }] = await Promise.all([
        odDb.from("team_members").select("*"),
        odDb.from("transactions").select("*"),
      ]);

      if (!teamErr && Array.isArray(teamRows)) {
        const { cards, deletedDealIds } = extractCardsFromWebhookPayload({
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
        const expandedEmails = new Set<string>(requestedEmails);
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
            workspaceEmails: expandedEmails,
            operDealPlanVerified,
          });
          if (!gate.allowed) {
            return {
              ok: false,
              code: gate.code,
              source: "entitlement_gate",
              processed: 0,
              deleted: 0,
              smsSent: 0,
              smsQueued: 0,
              error: gate.error,
            };
          }
        }

        // Include invited team roster members under a paid/founder Team Lead
        for (const m of realMembers) {
          const mEm = cleanEmailAddr(m.email);
          const invEm = cleanEmailAddr(m.invited_by ?? m.invitedBy);
          if (mEm && invEm && expandedEmails.has(invEm)) {
            expandedEmails.add(mEm);
          }
        }

        const extraMap = new Map<string, Set<string>>();
        if (params?.targetTenantId) {
          extraMap.set(params.targetTenantId, expandedEmails);
        }

        const filteredCards =
          expandedEmails.size > 0
            ? cards.filter((c) => {
                const cEmails = [
                  c.ownerEmail,
                  c.assignedToEmail,
                  cleanEmailAddr(c.parties?.sellingAgent?.email),
                  cleanEmailAddr(c.parties?.listingAgent?.email),
                ].filter(Boolean);
                return cEmails.some((em) => expandedEmails.has(em));
              })
            : cards;

        const res = await ingestOperDealCards({
          cards: filteredCards,
          deletedDealIds,
          targetTenantId: params?.targetTenantId,
          operDealPlanVerified,
          extraAllowedEmailsByTenant: extraMap,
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
        deleted: 0,
        smsSent: 0,
        smsQueued: 0,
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
          deleted: 0,
          smsSent: 0,
          smsQueued: 0,
          error: gate.error,
        };
      }
    }

    const { cards, deletedDealIds } = extractCardsFromWebhookPayload(json);

    // Collect any team-roster emails present on returned cards for this verified tenant
    const extraMap = new Map<string, Set<string>>();
    if (params?.targetTenantId) {
      const expanded = new Set<string>(requestedEmails);
      cards.forEach((c) => {
        if (c.ownerEmail) expanded.add(c.ownerEmail);
        if (c.assignedToEmail) expanded.add(c.assignedToEmail);
      });
      extraMap.set(params.targetTenantId, expanded);
    }

    const res = await ingestOperDealCards({
      cards,
      deletedDealIds,
      targetTenantId: params?.targetTenantId,
      operDealPlanVerified,
      extraAllowedEmailsByTenant: extraMap,
      db,
    });

    return { ok: true, source: "operdeal_http", ...res };
  } catch (err: any) {
    return {
      ok: false,
      source: "operdeal_http",
      processed: 0,
      deleted: 0,
      smsSent: 0,
      smsQueued: 0,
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
        await db.from("lead_messages").insert([
          {
            lead_id: lead.id,
            direction: "OUTBOUND",
            body: `[OperDeal ${item.recipientSide || ""} Congrats • ${String(
              item.milestone || ""
            ).replace(/_/g, " ")}] ${item.body}`,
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
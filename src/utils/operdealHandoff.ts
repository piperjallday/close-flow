declare const process: { env: Record<string, string | undefined> };

const OPERDEAL_URL = process.env.NEXT_PUBLIC_OPERDEAL_URL || "https://operdeal.com";

export interface OperReachLead {
  id: string;
  tenant_id?: string | null;
  full_name?: string | null;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  intent?: string | null;
  location?: string | null;
  price_range?: string | null;
  estimated_value?: number | string | null;
  budget_max?: number | null;
  financing?: string | null;
  financing_status?: string | null;
  motivation?: string | null;
  timeline?: string | null;
  lpmama_data?: {
    location?: string;
    price?: string;
    motivation?: string;
    mortgage?: string;
  } | null;
}

function mapFinancingToOperDeal(raw?: string | null): string {
  const val = (raw || "").toLowerCase();
  if (val.includes("cash") || val.includes("proof_of_funds")) return "Cash";
  if (val.includes("fha")) return "FHA";
  if (val.includes("va")) return "VA";
  return "Conventional";
}

function parseNumericPrice(lead: OperReachLead): string {
  if (lead.budget_max && Number(lead.budget_max) > 0) return String(Math.round(Number(lead.budget_max)));
  if (lead.estimated_value && Number(lead.estimated_value) > 0) return String(Math.round(Number(lead.estimated_value)));

  const raw = lead.price_range || lead.lpmama_data?.price || "";
  const match = raw.toLowerCase().match(/(\d[\d,.]*)\s*(k|m)?/);
  if (!match) return "";
  let num = parseFloat(match[1].replace(/,/g, ""));
  if (match[2] === "k") num *= 1000;
  if (match[2] === "m") num *= 1_000_000;
  return Number.isNaN(num) ? "" : String(Math.round(num));
}

export function getOperDealMissingFields(lead: OperReachLead): string[] {
  const missing: string[] = [];
  if (!(lead.full_name || lead.name)) missing.push("Client name");
  if (!lead.email && !lead.phone) missing.push("Email or phone");
  if (!parseNumericPrice(lead)) missing.push("Target price / budget");
  if (!(lead.financing || lead.financing_status || lead.lpmama_data?.mortgage)) {
    missing.push("Financing status");
  }
  return missing;
}

export function sendLeadToOperDeal(lead: OperReachLead) {
  const displayName = lead.full_name || lead.name || "Lead";
  const isSeller = (lead.intent || "").toUpperCase() === "SELLER" || (lead.intent || "").toLowerCase() === "sell";
  const location = lead.location || lead.lpmama_data?.location || "";
  const financing = mapFinancingToOperDeal(lead.financing || lead.financing_status || lead.lpmama_data?.mortgage);
  const price = parseNumericPrice(lead);
  const motivation = lead.motivation || lead.lpmama_data?.motivation || "";

  const params = new URLSearchParams({
    action: "write_offer",
    from: "operreach",
    source: "operreach",
    leadId: lead.id,
    tenantId: lead.tenant_id || "",
    street: location,
    financing,
    purchasePrice: price,
    price,
    lead_name: displayName,
    email: lead.email || "",
    phone: lead.phone || "",
    additionalTerms: [
      motivation ? `Motivation: ${motivation}` : "",
      lead.timeline ? `Timeline: ${lead.timeline.replace(/_/g, " ")}` : "",
      lead.phone ? `Lead Phone: ${lead.phone}` : "",
    ]
      .filter(Boolean)
      .join(" | "),
  });

  if (isSeller) {
    params.set("sellerName", displayName);
    if (lead.email) params.set("sellerEmail", lead.email);
    if (lead.phone) params.set("sellerPhone", lead.phone);
  } else {
    params.set("buyerName", displayName);
    if (lead.email) params.set("buyerEmail", lead.email);
    if (lead.phone) params.set("buyerPhone", lead.phone);
  }

  window.open(`${OPERDEAL_URL}/?${params.toString()}`, "_blank", "noopener,noreferrer");
}
declare const process: { env: Record<string, string | undefined> };

const OPERDEAL_URL = process.env.NEXT_PUBLIC_OPERDEAL_URL || 'https://operdeal.com';

interface OperReachLead {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  intent?: 'BUYER' | 'SELLER' | 'INVESTOR' | string;
  location?: string | null;
  price_range?: string | null;
  financing?: string | null;
  motivation?: string | null;
  timeline?: string | null;
}

function mapFinancingToOperDeal(financing?: string | null): string {
  switch (financing) {
    case 'CASH':
      return 'Cash';
    case 'PRE_APPROVED':
    case 'NEEDS_LENDER':
    case 'EQUITY_SALE':
    default:
      return 'Conventional';
  }
}

function parseNumericPrice(priceRange?: string | null): string {
  if (!priceRange) return '';
  // Extracts the first number (e.g. "$450k" -> "450000", "$350,000 - $400,000" -> "350000")
  const match = priceRange.toLowerCase().match(/(\d[\d,.]*)\s*(k|m)?/);
  if (!match) return '';
  let num = parseFloat(match[1].replace(/,/g, ''));
  if (match[2] === 'k') num *= 1000;
  if (match[2] === 'm') num *= 1_000_000;
  return Number.isNaN(num) ? '' : String(Math.round(num));
}

export function sendLeadToOperDeal(lead: OperReachLead) {
  const isSeller = lead.intent === 'SELLER';
  const params = new URLSearchParams({
    action: 'write_offer',
    from: 'operreach',
    street: lead.location || '',
    financing: mapFinancingToOperDeal(lead.financing),
    purchasePrice: parseNumericPrice(lead.price_range),
    additionalTerms: [
      lead.motivation ? `Motivation: ${lead.motivation}` : '',
      lead.timeline ? `Timeline: ${lead.timeline.replace(/_/g, ' ')}` : '',
      lead.phone ? `Lead Phone: ${lead.phone}` : '',
    ]
      .filter(Boolean)
      .join(' | '),
  });

  if (isSeller) {
    params.set('sellerName', lead.name);
    if (lead.email) params.set('sellerEmail', lead.email);
  } else {
    params.set('buyerName', lead.name);
    if (lead.email) params.set('buyerEmail', lead.email);
  }

  window.open(`${OPERDEAL_URL}/?${params.toString()}`, '_blank', 'noopener,noreferrer');
}
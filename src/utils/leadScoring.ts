export type LeadIntentType = 'BUYER' | 'SELLER' | 'INVESTOR';
export type LeadTier = 'HOT' | 'WARM' | 'COLD';

export interface LpmamaProfile {
  intent: LeadIntentType;
  location: string; // Target zip, city, or property address
  priceRange: string; // Budget or estimated home value
  motivation: string; // Reason for moving / investing
  hasAgent: boolean; // Already working with an agent?
  financing: 'CASH' | 'PRE_APPROVED' | 'NEEDS_LENDER' | 'EQUITY_SALE' | 'UNKNOWN';
  timeline: '0_30_DAYS' | '1_3_MONTHS' | '3_6_MONTHS' | '6_PLUS_MONTHS';
}

export interface LeadCapturePayload {
  name: string;
  phone: string;
  email: string;
  tcpaConsent: boolean;
  source?: string;
  lpmama: LpmamaProfile;
}

export interface LeadScoreResult {
  score: number; // 0 - 100
  tier: LeadTier;
  reasons: string[];
  recommendedAction: string;
}

export function scoreLead(lpmama: LpmamaProfile): LeadScoreResult {
  let score = 15; // Base score for completing conversational intake
  const reasons: string[] = [];

  // 1. Timeline (up to +35 pts)
  switch (lpmama.timeline) {
    case '0_30_DAYS':
      score += 35;
      reasons.push('Immediate timeline (0–30 days)');
      break;
    case '1_3_MONTHS':
      score += 25;
      reasons.push('Near-term timeline (1–3 months)');
      break;
    case '3_6_MONTHS':
      score += 12;
      reasons.push('Mid-term timeline (3–6 months)');
      break;
    default:
      score += 3;
      reasons.push('Long-term nurture (6+ months)');
  }

  // 2. Financing / Readiness (up to +25 pts)
  switch (lpmama.financing) {
    case 'CASH':
      score += 25;
      reasons.push('Cash buyer / investor');
      break;
    case 'PRE_APPROVED':
      score += 22;
      reasons.push('Mortgage pre-approved');
      break;
    case 'EQUITY_SALE':
      score += 18;
      reasons.push('Homeowner with equity to sell');
      break;
    case 'NEEDS_LENDER':
      score += 12;
      reasons.push('Needs lender intro');
      break;
    default:
      score += 5;
  }

  // 3. Agent Representation (+15 pts if unrepresented, -25 if already represented)
  if (!lpmama.hasAgent) {
    score += 15;
    reasons.push('Not currently working with an agent');
  } else {
    score -= 25;
    reasons.push('Already represented by an agent');
  }

  // 4. Specificity: Location & Motivation (up to +10 pts)
  if (lpmama.location.trim().length >= 3) score += 5;
  if (lpmama.motivation.trim().length >= 4) score += 5;

  const clamped = Math.max(0, Math.min(100, score));

  let tier: LeadTier = 'COLD';
  let recommendedAction = 'Enroll in automated AI SMS/email long-term drip.';

  if (clamped >= 75) {
    tier = 'HOT';
    recommendedAction = 'Call immediately (under 5 min) + send instant SMS & booking link.';
  } else if (clamped >= 45) {
    tier = 'WARM';
    recommendedAction = 'Trigger AI SMS qualifier + 7-day multi-touch follow-up.';
  }

  return { score: clamped, tier, reasons, recommendedAction };
}

/**
 * Enforces TCPA quiet hours (8:00 AM – 9:00 PM) in the target IANA timezone.
 */
export function isWithinTcpQuietHours(timeZone = 'America/New_York'): boolean {
  const hourStr = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    hour12: false,
    timeZone,
  }).format(new Date());
  const hour = Number(hourStr);
  return hour < 8 || hour >= 21;
}
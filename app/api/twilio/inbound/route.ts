import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function twimlResponse(message?: string) {
  const xml = message
    ? `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${escapeXml(message)}</Message></Response>`
    : `<?xml version="1.0" encoding="UTF-8"?><Response></Response>`;

  return new NextResponse(xml, {
    status: 200,
    headers: { 'Content-Type': 'text/xml; charset=utf-8' },
  });
}

function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  return raw.trim();
}

/**
 * Extracts quick qualification signals from a lead's SMS reply
 * and returns a score boost + tailored next question.
 */
function analyzeReply(body: string, leadName: string) {
  const text = body.toLowerCase();
  const firstName = leadName.trim().split(' ')[0] || 'there';

  let scoreBoost = 10; // Any reply shows active engagement
  let nextStatus: 'ENGAGED' | 'QUALIFIED' = 'ENGAGED';
  let financingUpdate: string | null = null;
  let timelineUpdate: string | null = null;

  // Detect financing readiness
  if (/\bcash\b/.test(text)) {
    scoreBoost += 20;
    financingUpdate = 'CASH';
  } else if (/pre[-\s]?approv|lender|mortgage ready/.test(text)) {
    scoreBoost += 15;
    financingUpdate = 'PRE_APPROVED';
  }

  // Detect urgency / call readiness
  if (/call|now|today|asap|this week|tomorrow|ready/.test(text)) {
    scoreBoost += 20;
    timelineUpdate = '0_30_DAYS';
    nextStatus = 'QUALIFIED';
  }

  // Build tailored auto-reply
  let replyText = `Thanks ${firstName}! Got it—I'm noting that down for your search. What's the best time today or tomorrow for a quick 5-minute call to go over your options?`;

  if (nextStatus === 'QUALIFIED') {
    replyText = `Awesome ${firstName}! I'm flagging this as priority right now—an advisor will call you shortly, or you can text your preferred time here.`;
  } else if (/\btext\b|\bsms\b/.test(text)) {
    replyText = `Texting works great, ${firstName}! Are you already pre-approved (or paying cash), or would you like a quick intro to a local lender?`;
  }

  return { scoreBoost, nextStatus, financingUpdate, timelineUpdate, replyText };
}

export async function POST(req: Request) {
  try {
    // Twilio sends inbound webhooks as application/x-www-form-urlencoded
    const formData = await req.formData();
    const fromRaw = String(formData.get('From') || '');
    const bodyRaw = String(formData.get('Body') || '').trim();

    if (!fromRaw) {
      return twimlResponse();
    }

    const fromPhone = normalizePhone(fromRaw);
    const upperBody = bodyRaw.toUpperCase();

    const supabase =
      supabaseUrl && supabaseServiceKey
        ? createClient(supabaseUrl, supabaseServiceKey)
        : null;

    // 1. Handle TCPA Opt-Out immediately
    const isOptOut = ['STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT'].includes(upperBody);
    if (isOptOut) {
      if (supabase) {
        await supabase
          .from('leads')
          .update({ tcpa_consent: false, status: 'OPTED_OUT' })
          .or(`phone.eq.${fromPhone},phone.eq.${fromRaw}`);
      }
      // Return empty TwiML; Twilio automatically sends the standard opt-out confirmation
      return twimlResponse();
    }

    // 2. Find matching lead in Supabase
    let lead: any = null;
    if (supabase) {
      const { data } = await supabase
        .from('leads')
        .select('*')
        .or(`phone.eq.${fromPhone},phone.eq.${fromRaw}`)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      lead = data;
    }

    // 3. Analyze reply & compute updated score/tier
    const { scoreBoost, nextStatus, financingUpdate, timelineUpdate, replyText } = analyzeReply(
      bodyRaw,
      lead?.name || ''
    );

    if (supabase && lead) {
      const newScore = Math.min(100, (Number(lead.score) || 0) + scoreBoost);
      const newTier = newScore >= 75 ? 'HOT' : newScore >= 45 ? 'WARM' : 'COLD';

      const updates: Record<string, any> = {
        score: newScore,
        tier: newTier,
        status: nextStatus,
      };
      if (financingUpdate) updates.financing = financingUpdate;
      if (timelineUpdate) updates.timeline = timelineUpdate;

      await supabase.from('leads').update(updates).eq('id', lead.id);

      // Log inbound + outbound messages if lead_messages table exists
      await supabase.from('lead_messages').insert([
        { lead_id: lead.id, direction: 'INBOUND', body: bodyRaw },
        { lead_id: lead.id, direction: 'OUTBOUND', body: replyText },
      ]);
    }

    return twimlResponse(replyText);
  } catch (err) {
    console.error('Twilio inbound webhook error:', err);
    return twimlResponse();
  }
}
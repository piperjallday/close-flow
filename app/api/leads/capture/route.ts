import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  scoreLead,
  isWithinTcpQuietHours,
  type LeadCapturePayload,
} from '@/utils/leadScoring';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

function buildSpeedToLeadSms(payload: LeadCapturePayload, tier: string): string {
  const firstName = payload.name.trim().split(' ')[0] || 'there';
  const area = payload.lpmama.location || 'your area';

  if (tier === 'HOT') {
    return `Hi ${firstName}! Just saw your ${payload.lpmama.intent.toLowerCase()} request for ${area}. Since you're looking to move soon, do you have 2 minutes for a quick call, or prefer texting here? Reply STOP to opt out.`;
  }
  return `Hi ${firstName}, thanks for reaching out about ${area}! I'm pulling together a custom snapshot for you now. Are there any must-have features I should include? Reply STOP to opt out.`;
}

async function sendTwilioSms(to: string, body: string) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_PHONE;

  if (!sid || !token || !from) return { sent: false, reason: 'Twilio env vars missing' };

  const auth = Buffer.from(`${sid}:${token}`).toString('base64');
  const form = new URLSearchParams({ To: to, From: from, Body: body });

  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
  });

  if (!res.ok) {
    const errText = await res.text();
    return { sent: false, reason: errText.slice(0, 120) };
  }
  return { sent: true };
}

export async function POST(req: Request) {
  try {
    const payload = (await req.json()) as LeadCapturePayload;

    if (!payload?.name || !payload?.phone || !payload?.lpmama) {
      return NextResponse.json({ error: 'Missing required lead fields.' }, { status: 400 });
    }

    const qualification = scoreLead(payload.lpmama);
    const quietHours = isWithinTcpQuietHours('America/New_York');

    // 1. Save to Supabase `leads` table if configured
    if (supabaseUrl && supabaseServiceKey) {
      const supabase = createClient(supabaseUrl, supabaseServiceKey);
      await supabase.from('leads').insert([
        {
          name: payload.name.trim(),
          phone: payload.phone.trim(),
          email: payload.email?.trim().toLowerCase() || null,
          source: payload.source || 'closeflow-web',
          tcpa_consent: Boolean(payload.tcpaConsent),
          intent: payload.lpmama.intent,
          location: payload.lpmama.location,
          price_range: payload.lpmama.priceRange,
          motivation: payload.lpmama.motivation,
          has_agent: payload.lpmama.hasAgent,
          financing: payload.lpmama.financing,
          timeline: payload.lpmama.timeline,
          score: qualification.score,
          tier: qualification.tier,
          status: 'NEW',
        },
      ]);
    }

    // 2. Fire instant Speed-to-Lead SMS (only with consent & outside quiet hours)
    let smsStatus: { sent: boolean; reason?: string } = { sent: false, reason: 'No TCPA consent' };
    if (payload.tcpaConsent) {
      if (quietHours) {
        smsStatus = { sent: false, reason: 'Queued for 8:00 AM (TCPA quiet hours)' };
      } else {
        const message = buildSpeedToLeadSms(payload, qualification.tier);
        smsStatus = await sendTwilioSms(payload.phone.trim(), message);
      }
    }

    return NextResponse.json({
      ok: true,
      qualification,
      smsStatus,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Lead capture failed.' },
      { status: 500 }
    );
  }
}
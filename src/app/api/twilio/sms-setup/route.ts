import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { formatE164 } from "@/lib/formatE164";

export async function POST(request: Request) {
  try {
    const {
      tenantId,
      accountSid,
      authToken,
      phoneNumber,
      disableTwilioVoice = true,
    } = await request.json();

    const formattedPhone = formatE164(phoneNumber);
    if (!tenantId || !accountSid || !authToken || !formattedPhone) {
      return NextResponse.json(
        { error: "Valid Twilio SID, Auth Token, and 10-digit phone number are required." },
        { status: 400 }
      );
    }

    const authHeader = `Basic ${Buffer.from(`${accountSid.trim()}:${authToken.trim()}`).toString("base64")}`;

    // 1. Look up the IncomingPhoneNumber SID in Twilio & clear VoiceUrl so Twilio Voice Concierge is disabled
    if (disableTwilioVoice) {
      const listRes = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${accountSid.trim()}/IncomingPhoneNumbers.json?PhoneNumber=${encodeURIComponent(formattedPhone)}`,
        { headers: { Authorization: authHeader } }
      );

      if (!listRes.ok) {
        return NextResponse.json(
          { error: "Could not verify Twilio credentials. Check Account SID and Auth Token." },
          { status: 400 }
        );
      }

      const listData = await listRes.json();
      const numberRecord = listData?.incoming_phone_numbers?.[0];

      if (numberRecord?.sid) {
        // Clear VoiceUrl so old Twilio AI Voice Concierge stops answering calls
        await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${accountSid.trim()}/IncomingPhoneNumbers/${numberRecord.sid}.json`,
          {
            method: "POST",
            headers: {
              Authorization: authHeader,
              "Content-Type": "application/x-www-form-urlencoded",
            },
            body: new URLSearchParams({
              VoiceUrl: "",
              VoiceFallbackUrl: "",
            }),
          }
        );
      }
    }

    // 2. Save SMS number to tenants & tenant_voice_settings
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    await Promise.all([
      supabase
        .from("tenants")
        .update({ twilio_phone_number: formattedPhone })
        .eq("id", tenantId),
      supabase.from("tenant_voice_settings").upsert(
        {
          tenant_id: tenantId,
          twilio_account_sid: accountSid.trim(),
          twilio_auth_token: authToken.trim(),
          twilio_phone_number: formattedPhone,
        },
        { onConflict: "tenant_id" }
      ),
    ]);

    return NextResponse.json({
      success: true,
      phoneNumber: formattedPhone,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to save SMS settings";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
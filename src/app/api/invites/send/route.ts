import { NextResponse } from "next/server";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
  "https://operreach.com";

export async function POST(request: Request) {
  try {
    const { email, role = "agent", workspaceName = "OperReach", invitedBy = "" } =
      await request.json();

    const cleanEmail = String(email || "").trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      return NextResponse.json({ sent: false, error: "Invalid email" }, { status: 400 });
    }

    const inviteUrl = `${SITE_URL}/login?invite=${encodeURIComponent(cleanEmail)}`;
    const roleLabel =
      role === "admin"
        ? "Team Lead / Admin"
        : role === "tc"
        ? "Transaction Coordinator"
        : role === "assistant"
        ? "Assistant"
        : "Agent";

    if (!process.env.RESEND_API_KEY) {
      return NextResponse.json({ sent: false, inviteUrl });
    }

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from:
          process.env.RESEND_FROM_EMAIL ||
          "OperReach Team <invites@operreach.com>",
        to: [cleanEmail],
        subject: `You're invited to join ${workspaceName} on OperReach`,
        html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0f172a;border:1px solid #e2e8f0;border-radius:12px;">
          <h2 style="margin:0 0 12px;">Join ${workspaceName} on OperReach</h2>
          <p style="font-size:14px;line-height:1.5;color:#334155;">
            ${invitedBy ? `<strong>${invitedBy}</strong> invited you` : "You have been invited"} to join <strong>${workspaceName}</strong> as a <strong>${roleLabel}</strong>.
          </p>
          <p style="margin:20px 0;">
            <a href="${inviteUrl}" style="display:inline-block;background:#16a34a;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:8px;">
              Accept Invite &amp; Sign In
            </a>
          </p>
          <p style="font-size:12px;color:#64748b;">
            Or copy this link into your browser: ${inviteUrl}
          </p>
        </div>`,
      }),
    });

    return NextResponse.json({ sent: res.ok, inviteUrl });
  } catch (err: any) {
    return NextResponse.json(
      { sent: false, error: err?.message || "Invite email failed" },
      { status: 500 }
    );
  }
}
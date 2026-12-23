import Link from "next/link";
import { ArrowLeft, Lock } from "lucide-react";
import OperReachLogo from "../../components/OperReachLogo";

export const metadata = {
  title: "OperReach — Privacy Policy",
  description:
    "Official Privacy Policy and data protection practices for OperReach (https://operreach.com).",
};

export default function PrivacyPolicyPage() {
  return (
    <main
      data-theme="dark"
      style={{ backgroundColor: "#050914", color: "#E2E8F0" }}
      className="min-h-screen py-14 px-6"
    >
      <div className="max-w-3xl mx-auto space-y-8">
        <div
          style={{ borderColor: "rgba(255,255,255,0.08)" }}
          className="flex items-center justify-between border-b pb-6"
        >
          <Link href="/?home=1" className="inline-flex items-center gap-2.5">
            <OperReachLogo size="sm" forceWhiteText />
          </Link>
          <Link
            href="/?home=1"
            style={{ color: "#94A3B8" }}
            className="inline-flex items-center gap-1.5 text-xs hover:opacity-100 transition-opacity"
          >
            <ArrowLeft size={14} />
            <span>Back to OperReach Home</span>
          </Link>
        </div>

        <div className="space-y-3">
          <div
            style={{
              backgroundColor: "rgba(34, 197, 94, 0.12)",
              borderColor: "rgba(34, 197, 94, 0.32)",
              color: "#86EFAC",
            }}
            className="inline-flex items-center gap-1.5 text-xs border px-3 py-1 rounded-full font-medium"
          >
            <Lock size={13} />
            <span>OperReach Data Protection &amp; OAuth Privacy</span>
          </div>
          <h1 style={{ color: "#FFFFFF" }} className="text-3xl font-bold">
            OperReach Privacy Policy
          </h1>
          <p style={{ color: "#94A3B8" }} className="text-xs">
            Last Updated: December 23, 2026 • Application: OperReach (https://operreach.com) • Operated by Guerrido Labs
          </p>
        </div>

        <div
          style={{
            backgroundColor: "#0C1326",
            borderColor: "rgba(255,255,255,0.09)",
            color: "#CBD5E1",
          }}
          className="space-y-6 text-sm leading-relaxed border rounded-2xl p-7"
        >
          <section className="space-y-2">
            <h2 style={{ color: "#FFFFFF" }} className="text-base font-semibold">
              1. Who We Are &amp; Scope of This Policy
            </h2>
            <p>
              In this Privacy Policy,{" "}
              <strong style={{ color: "#FFFFFF" }}>&ldquo;OperReach,&rdquo;</strong>{" "}
              <strong style={{ color: "#FFFFFF" }}>&ldquo;we,&rdquo;</strong>{" "}
              <strong style={{ color: "#FFFFFF" }}>&ldquo;us,&rdquo;</strong> and{" "}
              <strong style={{ color: "#FFFFFF" }}>&ldquo;our&rdquo;</strong>{" "}
              refer to <strong style={{ color: "#FFFFFF" }}>OperReach</strong>{" "}
              (operated by Guerrido Labs), the provider of the OperReach
              platform at{" "}
              <strong style={{ color: "#FFFFFF" }}>https://operreach.com</strong>.
              This Privacy Policy explains how we collect, use, store, and
              protect your information when you use OperReach or connect
              third-party services to your OperReach workspace.
            </p>
          </section>

          <section className="space-y-2">
            <h2 style={{ color: "#FFFFFF" }} className="text-base font-semibold">
              2. Information We Collect
            </h2>
            <p>
              We collect workspace account details (such as your name, work
              email address, phone number, brokerage name, headshot, and
              brokerage marketing logo), CRM lead and property listing records
              managed within your isolated tenant workspace, call and SMS
              qualification logs, connected email sending credentials, and OAuth
              authorization tokens for third-party social accounts you choose to
              connect.
            </p>
          </section>

          <section className="space-y-2">
            <h2 style={{ color: "#FFFFFF" }} className="text-base font-semibold">
              3. How We Use TikTok, Meta &amp; Social OAuth Data
            </h2>
            <p>
              When you connect your TikTok account to OperReach via TikTok Login
              Kit, we request only the minimum scopes required to authenticate
              your profile and publish user-initiated video posts (
              <code style={{ color: "#86EFAC" }}>user.info.basic</code>,{" "}
              <code style={{ color: "#86EFAC" }}>video.upload</code>, and{" "}
              <code style={{ color: "#86EFAC" }}>video.publish</code>).
            </p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                We do not upload or publish content to TikTok or any connected
                social platform unless you initiate or configure that post inside
                OperReach.
              </li>
              <li>
                We do not sell, rent, or trade your personal data, CRM leads,
                email credentials, or OAuth tokens to third-party data brokers
                or advertisers.
              </li>
              <li>
                Multi-tenant database isolation restricts workspace records to
                authorized members of your team.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 style={{ color: "#FFFFFF" }} className="text-base font-semibold">
              4. SMS, Voice &amp; Email Communications Privacy
            </h2>
            <p>
              Mobile phone numbers, email addresses, and opt-in consent
              collected through OperReach property and home valuation capture
              forms are used solely by the designated real estate workspace to
              respond to consumer inquiries and are not shared with unaffiliated
              third parties for marketing purposes. Recipients may opt out of
              SMS or voice outreach at any time by replying STOP or requesting
              removal, which moves their record to Archived / Do Not Contact.
            </p>
          </section>

          <section className="space-y-2">
            <h2 style={{ color: "#FFFFFF" }} className="text-base font-semibold">
              5. Revoking Access &amp; Data Deletion Requests
            </h2>
            <p>
              You can disconnect linked social accounts or email mailboxes at
              any time inside{" "}
              <strong style={{ color: "#FFFFFF" }}>
                OperReach Workspace Settings
              </strong>{" "}
              or revoke OperReach directly from your TikTok, Google, or Meta
              account security settings. To request complete account and
              workspace data deletion, contact us via our{" "}
              <Link
                href="/support"
                style={{ color: "#4ADE80" }}
                className="hover:underline font-medium"
              >
                OperReach Support page
              </Link>{" "}
              or email{" "}
              <strong style={{ color: "#FFFFFF" }}>support@operreach.com</strong>.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
import Link from "next/link";
import { ArrowLeft, Lock } from "lucide-react";
import OperReachLogo from "../../components/OperReachLogo";

export const metadata = {
  title: "Privacy Policy — OperReach",
  description: "Privacy Policy and data protection practices for OperReach.",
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
          <Link href="/?home=1">
            <OperReachLogo size="sm" forceWhiteText />
          </Link>
          <Link
            href="/?home=1"
            style={{ color: "#94A3B8" }}
            className="inline-flex items-center gap-1.5 text-xs hover:opacity-100 transition-opacity"
          >
            <ArrowLeft size={14} />
            <span>Back to Overview</span>
          </Link>
        </div>

        <div className="space-y-3">
          <div
            style={{
              backgroundColor: "rgba(244, 63, 94, 0.12)",
              borderColor: "rgba(244, 63, 94, 0.32)",
              color: "#FDA4AF",
            }}
            className="inline-flex items-center gap-1.5 text-xs border px-3 py-1 rounded-full font-medium"
          >
            <Lock size={13} />
            <span>Data Protection &amp; OAuth Privacy</span>
          </div>
          <h1 style={{ color: "#FFFFFF" }} className="text-3xl font-bold">
            Privacy Policy
          </h1>
          <p style={{ color: "#94A3B8" }} className="text-xs">
            Last Updated: December 18, 2026 • Operated by Guerrido Labs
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
              1. Information We Collect
            </h2>
            <p>
              OperReach collects workspace account details (such as your name,
              work email, brokerage name, and brokerage marketing logo), CRM
              lead and property listing records managed within your isolated
              tenant workspace, call and SMS qualification logs, and OAuth
              authorization tokens for third-party services you choose to
              connect.
            </p>
          </section>

          <section className="space-y-2">
            <h2 style={{ color: "#FFFFFF" }} className="text-base font-semibold">
              2. How We Use TikTok &amp; Social OAuth Data
            </h2>
            <p>
              When you connect your TikTok account via TikTok Login Kit,
              OperReach requests only the minimum scopes required to authenticate
              your profile and deliver user-initiated video posts (
              <code style={{ color: "#FDA4AF" }}>user.info.basic</code>,{" "}
              <code style={{ color: "#FDA4AF" }}>video.upload</code>, and{" "}
              <code style={{ color: "#FDA4AF" }}>video.publish</code>).
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                We never post or upload content to TikTok without explicit user
                action inside the OperReach Social &amp; Video Autoposter Studio.
              </li>
              <li>
                We do not sell, rent, or share your personal data, CRM leads, or
                OAuth tokens with third-party data brokers or advertisers.
              </li>
              <li>
                Multi-tenant database isolation ensures your workspace records
                are restricted strictly to authorized members of your team.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 style={{ color: "#FFFFFF" }} className="text-base font-semibold">
              3. SMS &amp; Voice Communications Privacy
            </h2>
            <p>
              Mobile phone numbers and opt-in consent collected through
              OperReach property and home valuation capture forms are used
              solely by the designated real estate workspace to respond to
              property inquiries and are never shared with unaffiliated third
              parties for marketing purposes. Recipients may opt out of SMS at
              any time by replying STOP.
            </p>
          </section>

          <section className="space-y-2">
            <h2 style={{ color: "#FFFFFF" }} className="text-base font-semibold">
              4. Revoking Access &amp; Data Deletion Requests
            </h2>
            <p>
              You can remove connected social access tokens at any time in{" "}
              <strong style={{ color: "#FFFFFF" }}>Workspace Settings</strong> or
              revoke OperReach directly inside your TikTok account security
              settings. To request full account and workspace data deletion,
              submit a request on our{" "}
              <Link
                href="/support"
                style={{ color: "#FB7185" }}
                className="hover:underline font-medium"
              >
                Support page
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
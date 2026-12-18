import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import OperReachLogo from "../../components/OperReachLogo";

export const metadata = {
  title: "Terms of Service — OperReach",
  description:
    "Terms of Service for the OperReach Real Estate CRM & Marketing Platform.",
};

export default function TermsOfServicePage() {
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
            <ShieldCheck size={13} />
            <span>Legal &amp; Platform Terms</span>
          </div>
          <h1 style={{ color: "#FFFFFF" }} className="text-3xl font-bold">
            Terms of Service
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
              1. Acceptance of Terms
            </h2>
            <p>
              By accessing or using OperReach at{" "}
              <strong style={{ color: "#FFFFFF" }}>https://operreach.com</strong>{" "}
              (&ldquo;Service&rdquo;), operated by Guerrido Labs, you agree to
              be bound by these Terms of Service and all applicable laws and
              regulations governing real estate marketing and communications.
            </p>
          </section>

          <section className="space-y-2">
            <h2 style={{ color: "#FFFFFF" }} className="text-base font-semibold">
              2. Platform Capabilities &amp; User Responsibilities
            </h2>
            <p>
              OperReach provides customer relationship management (CRM), lead
              capture pages, AI-assisted voice and SMS lead qualification, and
              short-form social media video creation and publishing tools for
              real estate professionals and brokerages.
            </p>
            <p>
              You are responsible for ensuring that all outbound calls, SMS
              messages, and published marketing materials comply with applicable
              telecommunications regulations (including TCPA and Do-Not-Call
              rules), Fair Housing guidelines, and state real estate commission
              advertising rules (such as displaying your licensed brokerage name
              and logo).
            </p>
          </section>

          <section className="space-y-2">
            <h2 style={{ color: "#FFFFFF" }} className="text-base font-semibold">
              3. Third-Party Social Integrations (TikTok, Meta, LinkedIn)
            </h2>
            <p>
              When you connect third-party accounts—including TikTok via TikTok
              Login Kit and Content Posting API—you authorize OperReach to
              upload or publish only the videos, images, and captions that you
              explicitly create, review, or schedule within your workspace. You
              retain ownership of your content and agree to comply with TikTok
              Community Guidelines and Terms of Service. You may disconnect your
              account at any time from Workspace Settings.
            </p>
          </section>

          <section className="space-y-2">
            <h2 style={{ color: "#FFFFFF" }} className="text-base font-semibold">
              4. Subscriptions, Trials &amp; Usage Billing
            </h2>
            <p>
              Workspace subscriptions begin with any applicable free trial
              period displayed at signup and renew monthly according to your
              selected plan tier unless canceled prior to renewal. Included plan
              voice minutes and optional wallet top-ups apply to active voice
              sessions in your workspace.
            </p>
          </section>

          <section className="space-y-2">
            <h2 style={{ color: "#FFFFFF" }} className="text-base font-semibold">
              5. Limitation of Liability &amp; Contact
            </h2>
            <p>
              The Service is provided on an &ldquo;as is&rdquo; and &ldquo;as
              available&rdquo; basis. For account, billing, or legal questions,
              reach our team via the{" "}
              <Link
                href="/support"
                style={{ color: "#FB7185" }}
                className="hover:underline font-medium"
              >
                OperReach Support Center
              </Link>{" "}
              or at{" "}
              <strong style={{ color: "#FFFFFF" }}>support@operreach.com</strong>.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
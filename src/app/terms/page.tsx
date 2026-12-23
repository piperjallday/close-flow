import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import OperReachLogo from "../../components/OperReachLogo";

export const metadata = {
  title: "OperReach — Terms of Service",
  description:
    "Official Terms of Service for OperReach (https://operreach.com), the real estate CRM, AI lead qualification, and social media marketing platform.",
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
            <ShieldCheck size={13} />
            <span>OperReach Legal &amp; Platform Terms</span>
          </div>
          <h1 style={{ color: "#FFFFFF" }} className="text-3xl font-bold">
            OperReach Terms of Service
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
              1. Definitions &amp; Acceptance of Terms
            </h2>
            <p>
              In these Terms of Service,{" "}
              <strong style={{ color: "#FFFFFF" }}>&ldquo;OperReach,&rdquo;</strong>{" "}
              <strong style={{ color: "#FFFFFF" }}>&ldquo;we,&rdquo;</strong>{" "}
              <strong style={{ color: "#FFFFFF" }}>&ldquo;us,&rdquo;</strong> and{" "}
              <strong style={{ color: "#FFFFFF" }}>&ldquo;our&rdquo;</strong>{" "}
              refer to <strong style={{ color: "#FFFFFF" }}>OperReach</strong>{" "}
              (operated by Guerrido Labs), the owner and operator of the
              OperReach web application and services located at{" "}
              <strong style={{ color: "#FFFFFF" }}>https://operreach.com</strong>{" "}
              (collectively, the &ldquo;Service&rdquo;).{" "}
              <strong style={{ color: "#FFFFFF" }}>&ldquo;You&rdquo;</strong> and{" "}
              <strong style={{ color: "#FFFFFF" }}>&ldquo;your&rdquo;</strong>{" "}
              refer to the individual user, licensed real estate agent, team, or
              brokerage accessing or using OperReach.
            </p>
            <p>
              By creating an account, connecting a social media profile, or
              using OperReach, you agree to be bound by these Terms of Service
              and all applicable laws and regulations governing real estate
              marketing and electronic communications.
            </p>
          </section>

          <section className="space-y-2">
            <h2 style={{ color: "#FFFFFF" }} className="text-base font-semibold">
              2. OperReach Platform Capabilities &amp; User Responsibilities
            </h2>
            <p>
              OperReach provides customer relationship management (CRM), property
              and home valuation landing pages, AI-assisted voice and SMS lead
              qualification during standard business hours, and social media
              photo and video publishing tools for real estate professionals and
              brokerages.
            </p>
            <p>
              You are responsible for ensuring that all outbound calls, SMS
              messages, emails, and published marketing materials sent through
              your OperReach workspace comply with applicable telecommunications
              regulations (including TCPA and Do-Not-Call rules), Fair Housing
              guidelines, and state real estate commission advertising rules
              (such as displaying your licensed brokerage name and logo).
            </p>
          </section>

          <section className="space-y-2">
            <h2 style={{ color: "#FFFFFF" }} className="text-base font-semibold">
              3. Third-Party Social Integrations (TikTok, Meta, YouTube, LinkedIn)
            </h2>
            <p>
              When you connect third-party social accounts to OperReach —
              including TikTok via TikTok Login Kit and Content Posting API,
              Meta (Facebook and Instagram), YouTube, or LinkedIn — you
              authorize us (OperReach) to upload or publish only the videos,
              images, and captions that you explicitly create, review, or
              configure within your OperReach workspace. You retain full
              ownership of your content and agree to comply with TikTok
              Community Guidelines, TikTok Terms of Service, and all other
              connected platform policies. You may disconnect any linked social
              account at any time from your OperReach Workspace Settings.
            </p>
          </section>

          <section className="space-y-2">
            <h2 style={{ color: "#FFFFFF" }} className="text-base font-semibold">
              4. Subscriptions, Free Trials &amp; Usage Billing
            </h2>
            <p>
              OperReach workspace subscriptions begin with any applicable free
              trial period displayed at signup and renew monthly according to
              your selected plan tier unless canceled prior to renewal. Included
              plan voice minutes and optional wallet credits apply to active
              voice calls placed or received by your workspace.
            </p>
          </section>

          <section className="space-y-2">
            <h2 style={{ color: "#FFFFFF" }} className="text-base font-semibold">
              5. Limitation of Liability &amp; Contact Information
            </h2>
            <p>
              OperReach provides the Service on an &ldquo;as is&rdquo; and
              &ldquo;as available&rdquo; basis. If you have questions regarding
              these Terms of Service, your account, or billing, please contact
              us through the{" "}
              <Link
                href="/support"
                style={{ color: "#4ADE80" }}
                className="hover:underline font-medium"
              >
                OperReach Support Center
              </Link>{" "}
              or email us directly at{" "}
              <strong style={{ color: "#FFFFFF" }}>support@operreach.com</strong>.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
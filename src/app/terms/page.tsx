import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";

export const metadata = {
  title: "Terms of Service — OperReach",
  description: "Terms of Service for the OperReach Real Estate CRM & Marketing Platform.",
};

export default function TermsOfServicePage() {
  return (
    <main className="min-h-screen bg-[#0E1012] text-gray-200 py-14 px-6">
      <div className="max-w-3xl mx-auto space-y-8">
        <div className="flex items-center justify-between border-b border-gray-800 pb-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-white text-[#0E1012] font-extrabold text-sm flex items-center justify-center">
              O
            </div>
            <span className="font-bold text-lg text-white">OperReach</span>
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs text-gray-400 hover:text-white transition-colors"
          >
            <ArrowLeft size={14} />
            <span>Back to Home</span>
          </Link>
        </div>

        <div className="space-y-3">
          <div className="inline-flex items-center gap-1.5 text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-3 py-1 rounded-full">
            <ShieldCheck size={13} />
            <span>Legal &amp; Platform Terms</span>
          </div>
          <h1 className="text-3xl font-bold text-white">Terms of Service</h1>
          <p className="text-xs text-gray-400">
            Last Updated: December 18, 2026 • Operated by Guerrido Labs
          </p>
        </div>

        <div className="space-y-6 text-sm text-gray-300 leading-relaxed bg-[#15181C] border border-gray-800 rounded-2xl p-7">
          <section className="space-y-2">
            <h2 className="text-base font-semibold text-white">
              1. Acceptance of Terms
            </h2>
            <p>
              By accessing or using OperReach at{" "}
              <span className="text-white">https://operreach.com</span>{" "}
              (&ldquo;Service&rdquo;), operated by Guerrido Labs, you agree to
              be bound by these Terms of Service and all applicable laws and
              regulations governing real estate marketing and communications.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-white">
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
            <h2 className="text-base font-semibold text-white">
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
            <h2 className="text-base font-semibold text-white">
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
            <h2 className="text-base font-semibold text-white">
              5. Limitation of Liability &amp; Contact
            </h2>
            <p>
              The Service is provided on an &ldquo;as is&rdquo; and &ldquo;as
              available&rdquo; basis. For account, billing, or legal questions,
              reach our team via the{" "}
              <Link href="/support" className="text-emerald-400 hover:underline">
                OperReach Support Center
              </Link>{" "}
              or at <span className="text-white">support@operreach.com</span>.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
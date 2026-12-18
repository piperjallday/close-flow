import Link from "next/link";
import { ArrowLeft, Lock } from "lucide-react";

export const metadata = {
  title: "Privacy Policy — OperReach",
  description: "Privacy Policy and data protection practices for OperReach.",
};

export default function PrivacyPolicyPage() {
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
            <Lock size={13} />
            <span>Data Protection &amp; OAuth Privacy</span>
          </div>
          <h1 className="text-3xl font-bold text-white">Privacy Policy</h1>
          <p className="text-xs text-gray-400">
            Last Updated: December 18, 2026 • Operated by Guerrido Labs
          </p>
        </div>

        <div className="space-y-6 text-sm text-gray-300 leading-relaxed bg-[#15181C] border border-gray-800 rounded-2xl p-7">
          <section className="space-y-2">
            <h2 className="text-base font-semibold text-white">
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
            <h2 className="text-base font-semibold text-white">
              2. How We Use TikTok &amp; Social OAuth Data
            </h2>
            <p>
              When you connect your TikTok account via TikTok Login Kit,
              OperReach requests only the minimum scopes required to authenticate
              your profile and deliver user-initiated video posts (
              <code>user.info.basic</code>, <code>video.upload</code>, and{" "}
              <code>video.publish</code>).
            </p>
            <ul className="list-disc pl-5 space-y-1 text-gray-300">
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
            <h2 className="text-base font-semibold text-white">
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
            <h2 className="text-base font-semibold text-white">
              4. Revoking Access &amp; Data Deletion Requests
            </h2>
            <p>
              You can remove connected social access tokens at any time in{" "}
              <span className="text-white">Workspace Settings</span> or revoke
              OperReach directly inside your TikTok account security settings.
              To request full account and workspace data deletion, submit a
              request on our{" "}
              <Link href="/support" className="text-emerald-400 hover:underline">
                Support page
              </Link>{" "}
              or email <span className="text-white">support@operreach.com</span>.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
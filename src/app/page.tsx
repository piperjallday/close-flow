import Link from "next/link";
import {
  Zap,
  ShieldCheck,
  Smartphone,
  Sparkles,
  ArrowRight,
  PhoneCall,
  Video,
  Kanban,
  QrCode,
  Landmark,
  Check,
} from "lucide-react";

const FEATURES = [
  {
    icon: PhoneCall,
    title: "Autonomous AI Voice & SMS ISA",
    description:
      "Instant speed-to-lead outbound qualification and 24/7 inbound receptionist that speaks your agent and brokerage name naturally.",
  },
  {
    icon: Video,
    title: "9:16 AI Video & TikTok Auto-Poster",
    description:
      "Generate scroll-stopping vertical property tour videos stamped with your Florida brokerage compliance logo and auto-post directly to TikTok & Reels.",
  },
  {
    icon: QrCode,
    title: "Property & Home Valuation Funnels",
    description:
      "Replace third-party capture and valuation tools with instant QR flyers, seller equity pages, and live MLS drip ingestion.",
  },
  {
    icon: Landmark,
    title: "Partner Lender Warm-Transfer Routing",
    description:
      "Unapproved buyers warm-transfer live to your active loan officer rotation with automatic referral tracking.",
  },
  {
    icon: Kanban,
    title: "Real-Time Team Kanban & OperDeal Sync",
    description:
      "Track Buyers, Sellers, and Investors across stages with live multi-agent sync and 1-click Active Offer handoffs to OperDeal.",
  },
  {
    icon: ShieldCheck,
    title: "White-Label Brokerage Workspace",
    description:
      "Isolated multi-tenant security with custom Dark/Light mode, brand accent colors, and role-based team permissions.",
  },
];

const TIERS = [
  {
    name: "Solo Agent",
    price: "$99",
    bundle: "$79",
    desc: "For independent producing agents automating capture, voice qualification, and social video.",
    perks: [
      "14-day free trial, up to 2 seats",
      "Property & Home Valuation Capture Pages",
      "Autonomous AI Voice & SMS Qualifier",
      "9:16 AI Video & TikTok Auto-Poster Studio",
    ],
  },
  {
    name: "Pro Team",
    popular: true,
    price: "$299",
    bundle: "$239",
    desc: "Multi-agent pipeline sync, round-robin lead routing, and live partner lender warm transfers.",
    perks: [
      "14-day free trial, up to 10 team seats",
      "Real-Time Multi-User Pipeline Sync",
      "Partner Lender Warm-Transfer Rotation",
      "Priority Lead Scoring & Tour Alerts",
    ],
  },
  {
    name: "White-Label Brokerage",
    price: "$599",
    bundle: "$479",
    desc: "Full white-label workspace with custom branding and unlimited agent seats across your office.",
    perks: [
      "Unlimited agent & admin seats",
      "Custom Dark/Light Theme & Brand Colors",
      "Brokerage Compliance Logo Watermarking",
      "Dedicated Onboarding & Priority Support",
    ],
  },
];

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#0E1012] text-white selection:bg-emerald-500/30">
      {/* Top Navigation — Clean single Sign In link + single Trial CTA */}
      <header className="sticky top-0 z-40 border-b border-white/5 bg-[#0E1012]/85 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-white text-[#0E1012] font-extrabold text-sm flex items-center justify-center shadow-sm">
              O
            </div>
            <span className="font-bold text-lg tracking-tight">OperReach</span>
            <span className="hidden sm:inline-block text-[10px] uppercase tracking-wider px-2 py-0.5 rounded bg-white/5 border border-white/10 text-gray-400 font-semibold">
              Guerrido Labs
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-xs font-medium text-gray-300">
            <a href="#platform" className="hover:text-white transition-colors">
              Platform
            </a>
            <a href="#pricing" className="hover:text-white transition-colors">
              Pricing
            </a>
            <a href="#operdeal" className="hover:text-white transition-colors">
              OperDeal Bundle
            </a>
          </nav>

          <div className="flex items-center gap-4">
            <Link
              href="/login?mode=login"
              className="text-xs font-semibold text-gray-300 hover:text-white transition-colors"
            >
              Sign In
            </Link>
            <Link
              href="/login?mode=signup"
              className="bg-emerald-500 hover:bg-emerald-400 text-[#08120C] text-xs font-bold px-4 py-2 rounded-lg transition-colors"
            >
              Start 14-Day Trial
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section — Single Primary Conversion CTA (No duplicate login buttons) */}
      <section className="max-w-5xl mx-auto px-6 pt-20 pb-24 text-center">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 text-xs font-medium mb-7">
          <Zap size={13} />
          <span>14-Day Free Trial • Autonomous Real Estate CRM, AI Voice &amp; TikTok Studio</span>
        </div>

        <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight leading-[1.1] mb-6">
          Capture, Qualify &amp; Close Leads{" "}
          <span className="text-emerald-400">On Autopilot</span>
        </h1>

        <p className="max-w-2xl mx-auto text-sm sm:text-base text-gray-400 leading-relaxed mb-9">
          OperReach combines public Property &amp; Home Valuation capture pages,
          autonomous AI voice &amp; SMS qualification, branded 9:16 TikTok video
          auto-posting, partner lender routing, and real-time team Kanban sync in
          one white-label workspace.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3.5 mb-9">
          <Link
            href="/login?mode=signup"
            className="inline-flex items-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-[#08120C] font-bold text-sm px-6 py-3.5 rounded-xl transition-colors shadow-lg shadow-emerald-500/15"
          >
            <span>Start Your 14-Day Free Trial</span>
            <ArrowRight size={16} />
          </Link>
          <a
            href="#platform"
            className="inline-flex items-center gap-2 bg-[#171A1D] hover:bg-[#1F2428] border border-gray-800 text-gray-200 font-semibold text-sm px-6 py-3.5 rounded-xl transition-colors"
          >
            Explore Platform
          </a>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-6 text-xs text-gray-400">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck size={14} className="text-emerald-400" />
            Isolated Multi-Tenant Security
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Smartphone size={14} className="text-emerald-400" />
            Web &amp; Android Play Store Ready
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Sparkles size={14} className="text-purple-400" />
            20% Off When Bundled With OperDeal
          </span>
        </div>
      </section>

      {/* Platform Features Grid */}
      <section
        id="platform"
        className="border-t border-white/5 bg-[#121518] py-20 px-6"
      >
        <div className="max-w-6xl mx-auto">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <h2 className="text-2xl sm:text-3xl font-bold mb-3">
              Replace Disconnected Lead, Voice &amp; Social Tools
            </h2>
            <p className="text-sm text-gray-400">
              Capture buyers, sellers, and investors from TikTok, Reels, and QR
              codes, qualify them automatically by AI voice and SMS, and hand off
              contract-ready deals to OperDeal.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="bg-[#181C20] border border-gray-800/90 rounded-2xl p-6 space-y-3 hover:border-emerald-500/40 transition-colors"
                >
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center">
                    <Icon size={18} />
                  </div>
                  <h3 className="font-semibold text-base text-white">
                    {feat.title}
                  </h3>
                  <p className="text-xs text-gray-400 leading-relaxed">
                    {feat.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Pricing Section */}
      <section id="pricing" className="py-20 px-6 border-t border-white/5">
        <div className="max-w-6xl mx-auto">
          <div className="text-center max-w-xl mx-auto mb-14">
            <h2 className="text-2xl sm:text-3xl font-bold mb-3">
              Transparent Plans That Scale With Your Production
            </h2>
            <p className="text-sm text-gray-400">
              Every plan starts with a 14-day free trial. Bundle with OperDeal at
              any time for 20% off.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {TIERS.map((tier) => (
              <div
                key={tier.name}
                className={`rounded-2xl p-6 border flex flex-col justify-between ${
                  tier.popular
                    ? "bg-[#181C20] border-emerald-500 shadow-lg shadow-emerald-500/10"
                    : "bg-[#14171A] border-gray-800"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="font-semibold text-base">{tier.name}</span>
                    {tier.popular && (
                      <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                        Most Popular
                      </span>
                    )}
                  </div>
                  <div className="flex items-baseline gap-1.5 mb-1">
                    <span className="text-3xl font-extrabold">{tier.price}</span>
                    <span className="text-xs text-gray-400">/month</span>
                  </div>
                  <p className="text-xs text-emerald-400 font-medium mb-4">
                    Or {tier.bundle}/mo with OperDeal Bundle (20% Off)
                  </p>
                  <p className="text-xs text-gray-400 leading-relaxed mb-5">
                    {tier.desc}
                  </p>
                  <ul className="space-y-2.5 text-xs text-gray-300 mb-6">
                    {tier.perks.map((p) => (
                      <li key={p} className="flex items-start gap-2">
                        <Check
                          size={14}
                          className="text-emerald-400 shrink-0 mt-0.5"
                        />
                        <span>{p}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  href="/login?mode=signup"
                  className={`w-full py-2.5 rounded-xl text-xs font-bold text-center transition-colors ${
                    tier.popular
                      ? "bg-emerald-500 hover:bg-emerald-400 text-[#08120C]"
                      : "bg-[#22272C] hover:bg-[#2B3137] text-white"
                  }`}
                >
                  Start 14-Day Free Trial
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* OperDeal Bundle Callout */}
      <section
        id="operdeal"
        className="py-16 px-6 border-t border-white/5 bg-[#121518]"
      >
        <div className="max-w-5xl mx-auto bg-gradient-to-r from-purple-500/15 via-[#181C20] to-emerald-500/15 border border-purple-500/30 rounded-2xl p-8 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-purple-300">
              <Sparkles size={14} />
              <span>OperReach + OperDeal Ecosystem</span>
            </div>
            <h3 className="text-xl font-bold">
              From First Click to Closing Table — Save 20% Bundled
            </h3>
            <p className="text-xs text-gray-300 max-w-xl leading-relaxed">
              Move a lead into Active Offers in OperReach and launch your contract
              workflow directly inside OperDeal with zero duplicate data entry.
            </p>
          </div>
          <Link
            href="/login?mode=signup"
            className="shrink-0 bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold px-5 py-3 rounded-xl transition-colors"
          >
            Claim 20% Bundle Trial
          </Link>
        </div>
      </section>

      {/* Footer with Terms, Privacy & Support Links for TikTok / Carrier Compliance */}
      <footer className="border-t border-white/5 py-10 px-6 text-xs text-gray-500">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="w-5 h-5 rounded-full bg-white text-[#0E1012] font-bold text-[10px] flex items-center justify-center">
              O
            </div>
            <span className="text-gray-300 font-semibold">OperReach</span>
            <span>© {new Date().getFullYear()} Guerrido Labs. All rights reserved.</span>
          </div>
          <div className="flex items-center gap-6 text-gray-400">
            <Link href="/terms" className="hover:text-white transition-colors">
              Terms of Service
            </Link>
            <Link href="/privacy" className="hover:text-white transition-colors">
              Privacy Policy
            </Link>
            <Link href="/support" className="hover:text-white transition-colors">
              Support
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
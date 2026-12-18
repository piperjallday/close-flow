import Link from "next/link";
import OperReachLogo from "../components/OperReachLogo";
import {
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
      "Generate vertical property tour videos stamped with your Florida brokerage compliance logo and auto-post directly to TikTok & Reels.",
  },
  {
    icon: QrCode,
    title: "Property & Home Valuation Funnels",
    description:
      "Replace standalone capture and valuation tools with instant QR flyers, seller equity pages, and live MLS drip ingestion.",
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
    <div
      data-theme="dark"
      style={{ backgroundColor: "#050914", color: "#F8FAFC" }}
      className="min-h-screen selection:bg-rose-500/30"
    >
      {/* Top Navigation — Mirrors OperDeal Header Layout & Colors */}
      <header
        style={{
          backgroundColor: "rgba(5, 9, 20, 0.88)",
          borderBottom: "1px solid rgba(255, 255, 255, 0.07)",
        }}
        className="sticky top-0 z-40 backdrop-blur-md"
      >
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <Link href="/?home=1" className="flex items-center gap-2.5 shrink-0">
            <OperReachLogo size="sm" forceWhiteText />
          </Link>

          <nav className="hidden lg:flex items-center gap-6 text-xs font-medium">
            <a
              href="#overview"
              style={{ color: "#F43F5E" }}
              className="font-semibold transition-opacity hover:opacity-85"
            >
              Overview
            </a>
            <a
              href="#platform"
              style={{ color: "#CBD5E1" }}
              className="hover:opacity-100 transition-opacity"
            >
              What We Do
            </a>
            <a
              href="#pricing"
              style={{ color: "#CBD5E1" }}
              className="hover:opacity-100 transition-opacity"
            >
              Pricing &amp; Plans
            </a>
            <a
              href="#operdeal"
              style={{ color: "#CBD5E1" }}
              className="hover:opacity-100 transition-opacity"
            >
              OperDeal Bundle
            </a>
            <Link
              href="/terms"
              style={{ color: "#94A3B8" }}
              className="hover:opacity-100 transition-opacity"
            >
              Terms &amp; Conditions
            </Link>
            <Link
              href="/privacy"
              style={{ color: "#94A3B8" }}
              className="hover:opacity-100 transition-opacity"
            >
              Privacy Policy
            </Link>
            <Link
              href="/support"
              style={{ color: "#94A3B8" }}
              className="hover:opacity-100 transition-opacity"
            >
              Support
            </Link>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              href="/login?mode=login"
              style={{
                backgroundColor: "#111827",
                color: "#F8FAFC",
                borderColor: "rgba(255,255,255,0.12)",
              }}
              className="border text-xs font-semibold px-3.5 py-2 rounded-lg hover:opacity-90 transition-opacity"
            >
              Sign In
            </Link>
            <Link
              href="/login?mode=signup"
              style={{
                background: "linear-gradient(135deg, #F43F5E 0%, #E11D48 100%)",
                color: "#FFFFFF",
              }}
              className="text-xs font-bold px-4 py-2 rounded-lg shadow-md shadow-rose-500/20 hover:opacity-95 transition-opacity"
            >
              Start Free Trial
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section — Paired Directly With OperDeal's Center Tile & Typography */}
      <section
        id="overview"
        style={{
          background:
            "radial-gradient(circle at 50% 18%, rgba(244, 63, 94, 0.13), transparent 52%)",
        }}
        className="max-w-5xl mx-auto px-6 pt-16 pb-24 text-center"
      >
        {/* OperDeal-Matching App Emblem Tile */}
        <div className="mb-5">
          <OperReachLogo size="hero" forceWhiteText />
        </div>

        <div
          style={{
            backgroundColor: "rgba(244, 63, 94, 0.12)",
            borderColor: "rgba(244, 63, 94, 0.32)",
            color: "#FDA4AF",
          }}
          className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full border text-[11px] font-semibold mb-6"
        >
          <Sparkles size={12} />
          <span>AI Real Estate Lead &amp; Marketing Engine • Companion to OperDeal</span>
        </div>

        <h1
          style={{ color: "#FFFFFF" }}
          className="text-4xl sm:text-6xl font-extrabold tracking-tight leading-[1.12] mb-6 max-w-4xl mx-auto"
        >
          Capture, Qualify &amp; Convert Real Estate Leads with Precision
        </h1>

        <p
          style={{ color: "#94A3B8" }}
          className="max-w-2xl mx-auto text-sm sm:text-base leading-relaxed mb-9"
        >
          Turn every inquiry into a booked appointment. OperReach answers and dials
          leads instantly with AI voice &amp; SMS, generates branded 9:16 TikTok
          property videos, routes unapproved buyers to partner lenders, and hands
          contract-ready deals straight to OperDeal.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3.5 mb-10">
          <Link
            href="/login?mode=signup"
            style={{
              background: "linear-gradient(135deg, #F43F5E 0%, #E11D48 100%)",
              color: "#FFFFFF",
            }}
            className="inline-flex items-center gap-2 font-bold text-sm px-6 py-3.5 rounded-xl transition-opacity hover:opacity-95 shadow-lg shadow-rose-500/25"
          >
            <span>Get Started Free</span>
            <ArrowRight size={16} />
          </Link>
          <a
            href="#pricing"
            style={{
              backgroundColor: "#111827",
              color: "#F1F5F9",
              borderColor: "rgba(255,255,255,0.12)",
            }}
            className="inline-flex items-center gap-2 border font-semibold text-sm px-6 py-3.5 rounded-xl hover:opacity-90 transition-opacity"
          >
            View Pricing Plans
          </a>
        </div>

        <div
          style={{ color: "#94A3B8" }}
          className="flex flex-wrap items-center justify-center gap-6 text-xs"
        >
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck size={14} style={{ color: "#F43F5E" }} />
            Isolated Multi-Tenant Security
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Smartphone size={14} style={{ color: "#FB923C" }} />
            Web &amp; Android Play Store Ready
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Sparkles size={14} style={{ color: "#F43F5E" }} />
            Save 20% Bundled With OperDeal
          </span>
        </div>
      </section>

      {/* Platform Features Grid */}
      <section
        id="platform"
        style={{
          backgroundColor: "#080E1E",
          borderTop: "1px solid rgba(255,255,255,0.06)",
        }}
        className="py-20 px-6"
      >
        <div className="max-w-6xl mx-auto">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <h2
              style={{ color: "#FFFFFF" }}
              className="text-2xl sm:text-3xl font-bold mb-3"
            >
              Replace Disconnected Lead, Voice &amp; Social Tools
            </h2>
            <p style={{ color: "#94A3B8" }} className="text-sm">
              Capture buyers, sellers, and investors from TikTok, Reels, and QR
              codes, qualify them automatically by AI voice and SMS, and hand off
              active offers directly into OperDeal.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  style={{
                    backgroundColor: "#0D1528",
                    borderColor: "rgba(255,255,255,0.08)",
                  }}
                  className="border rounded-2xl p-6 space-y-3 transition-transform hover:-translate-y-0.5"
                >
                  <div
                    style={{
                      backgroundColor: "rgba(244, 63, 94, 0.14)",
                      borderColor: "rgba(244, 63, 94, 0.3)",
                      color: "#FB7185",
                    }}
                    className="w-10 h-10 rounded-xl border flex items-center justify-center"
                  >
                    <Icon size={18} />
                  </div>
                  <h3
                    style={{ color: "#FFFFFF" }}
                    className="font-semibold text-base"
                  >
                    {feat.title}
                  </h3>
                  <p
                    style={{ color: "#94A3B8" }}
                    className="text-xs leading-relaxed"
                  >
                    {feat.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Pricing Section */}
      <section
        id="pricing"
        style={{
          backgroundColor: "#050914",
          borderTop: "1px solid rgba(255,255,255,0.06)",
        }}
        className="py-20 px-6"
      >
        <div className="max-w-6xl mx-auto">
          <div className="text-center max-w-xl mx-auto mb-14">
            <h2
              style={{ color: "#FFFFFF" }}
              className="text-2xl sm:text-3xl font-bold mb-3"
            >
              Transparent Plans Built for Real Estate Teams
            </h2>
            <p style={{ color: "#94A3B8" }} className="text-sm">
              Every plan includes a 14-day free trial. Pair with OperDeal anytime
              for 20% bundle savings.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {TIERS.map((tier) => (
              <div
                key={tier.name}
                style={{
                  backgroundColor: tier.popular ? "#0E172D" : "#0A1122",
                  borderColor: tier.popular
                    ? "#F43F5E"
                    : "rgba(255,255,255,0.08)",
                }}
                className="rounded-2xl p-6 border flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span
                      style={{ color: "#FFFFFF" }}
                      className="font-semibold text-base"
                    >
                      {tier.name}
                    </span>
                    {tier.popular && (
                      <span
                        style={{
                          backgroundColor: "rgba(244, 63, 94, 0.16)",
                          color: "#FDA4AF",
                          borderColor: "rgba(244, 63, 94, 0.35)",
                        }}
                        className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full border"
                      >
                        Most Popular
                      </span>
                    )}
                  </div>
                  <div className="flex items-baseline gap-1.5 mb-1">
                    <span
                      style={{ color: "#FFFFFF" }}
                      className="text-3xl font-extrabold"
                    >
                      {tier.price}
                    </span>
                    <span style={{ color: "#94A3B8" }} className="text-xs">
                      /month
                    </span>
                  </div>
                  <p
                    style={{ color: "#FB7185" }}
                    className="text-xs font-medium mb-4"
                  >
                    Or {tier.bundle}/mo bundled with OperDeal (20% Off)
                  </p>
                  <p
                    style={{ color: "#94A3B8" }}
                    className="text-xs leading-relaxed mb-5"
                  >
                    {tier.desc}
                  </p>
                  <ul
                    style={{ color: "#CBD5E1" }}
                    className="space-y-2.5 text-xs mb-6"
                  >
                    {tier.perks.map((p) => (
                      <li key={p} className="flex items-start gap-2">
                        <Check
                          size={14}
                          style={{ color: "#F43F5E" }}
                          className="shrink-0 mt-0.5"
                        />
                        <span>{p}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  href="/login?mode=signup"
                  style={
                    tier.popular
                      ? {
                          background:
                            "linear-gradient(135deg, #F43F5E 0%, #E11D48 100%)",
                          color: "#FFFFFF",
                        }
                      : {
                          backgroundColor: "#162038",
                          color: "#FFFFFF",
                        }
                  }
                  className="w-full py-2.5 rounded-xl text-xs font-bold text-center hover:opacity-90 transition-opacity"
                >
                  Start 14-Day Free Trial
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* OperDeal Ecosystem Banner */}
      <section
        id="operdeal"
        style={{
          backgroundColor: "#080E1E",
          borderTop: "1px solid rgba(255,255,255,0.06)",
        }}
        className="py-16 px-6"
      >
        <div
          style={{
            background:
              "linear-gradient(135deg, rgba(244,63,94,0.14) 0%, #0D1528 55%, rgba(251,146,60,0.12) 100%)",
            borderColor: "rgba(244,63,94,0.3)",
          }}
          className="max-w-5xl mx-auto border rounded-2xl p-8 flex flex-col md:flex-row items-center justify-between gap-6"
        >
          <div className="space-y-2">
            <div
              style={{ color: "#FDA4AF" }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold"
            >
              <Sparkles size={14} />
              <span>Guerrido Labs Real Estate Suite • OperReach + OperDeal</span>
            </div>
            <h3 style={{ color: "#FFFFFF" }} className="text-xl font-bold">
              From First Lead Touch to Contract Closing — Save 20% Bundled
            </h3>
            <p
              style={{ color: "#CBD5E1" }}
              className="text-xs max-w-xl leading-relaxed"
            >
              OperReach captures and qualifies your buyers and sellers on
              autopilot; when they are ready to write an offer, hand the deal
              straight into OperDeal to calculate critical contingency deadlines
              and close with precision.
            </p>
          </div>
          <Link
            href="/login?mode=signup"
            style={{
              background: "linear-gradient(135deg, #F43F5E 0%, #E11D48 100%)",
              color: "#FFFFFF",
            }}
            className="shrink-0 text-xs font-bold px-5 py-3 rounded-xl hover:opacity-95 transition-opacity"
          >
            Claim 20% Bundle Trial
          </Link>
        </div>
      </section>

      {/* Footer Matching OperDeal Footer */}
      <footer
        style={{
          backgroundColor: "#050914",
          borderTop: "1px solid rgba(255,255,255,0.07)",
          color: "#64748B",
        }}
        className="py-8 px-6 text-xs"
      >
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <OperReachLogo size="sm" forceWhiteText />
            <span>
              • Copyright © {new Date().getFullYear()} Guerrido Labs. All rights
              reserved.
            </span>
          </div>
          <div
            style={{ color: "#94A3B8" }}
            className="flex items-center gap-6"
          >
            <a href="#platform" className="hover:opacity-80">
              What We Do
            </a>
            <Link href="/terms" className="hover:opacity-80">
              Terms &amp; Conditions
            </Link>
            <Link href="/privacy" className="hover:opacity-80">
              Privacy Policy
            </Link>
            <Link href="/support" className="hover:opacity-80">
              Support
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
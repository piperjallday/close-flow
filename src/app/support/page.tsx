"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  LifeBuoy,
  Loader2,
  Mail,
  MessageSquare,
  PhoneCall,
  Video,
} from "lucide-react";
import OperReachLogo from "../../components/OperReachLogo";

export default function SupportPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [topic, setTopic] = useState("Voice & Call Center Setup");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !message.trim()) return;
    setSubmitting(true);
    setErrorMsg("");

    try {
      await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim() || "OperReach User",
          email: email.trim(),
          subject: topic,
          topic,
          message: message.trim(),
        }),
      });
      setSubmitted(true);
      setMessage("");
    } catch {
      setErrorMsg(
        "Could not reach support server directly — please email support@operreach.com."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main
      data-theme="dark"
      style={{ backgroundColor: "#050914", color: "#E2E8F0" }}
      className="min-h-screen py-14 px-6"
    >
      <div className="max-w-4xl mx-auto space-y-8">
        <div
          style={{ borderColor: "rgba(255,255,255,0.08)" }}
          className="flex flex-wrap items-center justify-between gap-4 border-b pb-6"
        >
          <Link href="/?home=1">
            <OperReachLogo size="sm" forceWhiteText />
          </Link>
          <div className="flex items-center gap-5 text-xs">
            <Link
              href="/dashboard"
              style={{ color: "#FB7185" }}
              className="hover:underline font-semibold"
            >
              Go to Dashboard →
            </Link>
            <Link
              href="/?home=1"
              style={{ color: "#94A3B8" }}
              className="inline-flex items-center gap-1.5 hover:opacity-100 transition-opacity"
            >
              <ArrowLeft size={14} />
              <span>Overview</span>
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Left Column: Quick Help Guides */}
          <div className="lg:col-span-5 space-y-4">
            <div
              style={{
                backgroundColor: "rgba(244, 63, 94, 0.12)",
                borderColor: "rgba(244, 63, 94, 0.32)",
                color: "#FDA4AF",
              }}
              className="inline-flex items-center gap-1.5 text-xs border px-3 py-1 rounded-full font-medium"
            >
              <LifeBuoy size={13} />
              <span>Guerrido Labs Help Desk</span>
            </div>
            <h1 style={{ color: "#FFFFFF" }} className="text-2xl font-bold">
              How can we help your team?
            </h1>
            <p
              style={{ color: "#94A3B8" }}
              className="text-xs leading-relaxed"
            >
              Get priority assistance with AI Voice Receptionist routing,
              brokerage compliance branding, TikTok &amp; Reels auto-posting, or
              OperDeal offer handoffs.
            </p>

            <div className="space-y-3 pt-2">
              {[
                {
                  icon: PhoneCall,
                  title: "AI Voice & SMS Concierge",
                  desc: "Configure Agent Full Name, Brokerage Name, and Partner Lender warm transfers under Workspace Settings.",
                },
                {
                  icon: Video,
                  title: "TikTok & 9:16 AI Video Studio",
                  desc: "Upload a transparent PNG brokerage logo in Settings to auto-watermark every property tour video.",
                },
                {
                  icon: Mail,
                  title: "Direct Email Support",
                  desc: "support@operreach.com • Mon–Fri, 9am–6pm EST",
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <div
                    key={card.title}
                    style={{
                      backgroundColor: "#0C1326",
                      borderColor: "rgba(255,255,255,0.09)",
                    }}
                    className="border rounded-xl p-4 flex items-start gap-3"
                  >
                    <Icon
                      size={16}
                      style={{ color: "#F43F5E" }}
                      className="shrink-0 mt-0.5"
                    />
                    <div>
                      <div
                        style={{ color: "#FFFFFF" }}
                        className="text-xs font-semibold"
                      >
                        {card.title}
                      </div>
                      <p
                        style={{ color: "#94A3B8" }}
                        className="text-[11px] mt-0.5"
                      >
                        {card.desc}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Column: Support Ticket Form */}
          <div
            style={{
              backgroundColor: "#0C1326",
              borderColor: "rgba(255,255,255,0.09)",
            }}
            className="lg:col-span-7 border rounded-2xl p-6"
          >
            {submitted ? (
              <div className="py-12 text-center space-y-3">
                <CheckCircle2
                  size={36}
                  style={{ color: "#22C55E" }}
                  className="mx-auto"
                />
                <h2 style={{ color: "#FFFFFF" }} className="text-lg font-bold">
                  Support Request Received
                </h2>
                <p
                  style={{ color: "#94A3B8" }}
                  className="text-xs max-w-sm mx-auto"
                >
                  Our OperReach engineering &amp; onboarding team has received
                  your message and will follow up at{" "}
                  <strong style={{ color: "#FFFFFF" }}>{email}</strong>.
                </p>
                <button
                  type="button"
                  onClick={() => setSubmitted(false)}
                  style={{ backgroundColor: "#162038", color: "#FFFFFF" }}
                  className="mt-2 text-xs font-semibold px-4 py-2 rounded-lg cursor-pointer hover:opacity-90"
                >
                  Send Another Message
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div
                  style={{ color: "#FFFFFF" }}
                  className="flex items-center gap-2 text-sm font-semibold mb-1"
                >
                  <MessageSquare size={16} style={{ color: "#F43F5E" }} />
                  <span>Submit a Support Ticket</span>
                </div>

                {errorMsg && (
                  <div className="bg-red-500/15 border border-red-500/35 text-red-300 text-xs p-3 rounded-xl">
                    {errorMsg}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      style={{ color: "#CBD5E1" }}
                      className="block text-xs mb-1"
                    >
                      Your Name
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Frankie Guerrido"
                      style={{
                        backgroundColor: "#070B16",
                        color: "#FFFFFF",
                        borderColor: "rgba(255,255,255,0.14)",
                      }}
                      className="w-full border focus:border-rose-500 rounded-xl px-3.5 py-2 text-xs outline-none placeholder:text-slate-500"
                    />
                  </div>
                  <div>
                    <label
                      style={{ color: "#CBD5E1" }}
                      className="block text-xs mb-1"
                    >
                      Work Email *
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="agent@brokerage.com"
                      style={{
                        backgroundColor: "#070B16",
                        color: "#FFFFFF",
                        borderColor: "rgba(255,255,255,0.14)",
                      }}
                      className="w-full border focus:border-rose-500 rounded-xl px-3.5 py-2 text-xs outline-none placeholder:text-slate-500"
                    />
                  </div>
                </div>

                <div>
                  <label
                    style={{ color: "#CBD5E1" }}
                    className="block text-xs mb-1"
                  >
                    Topic
                  </label>
                  <select
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    style={{
                      backgroundColor: "#070B16",
                      color: "#FFFFFF",
                      borderColor: "rgba(255,255,255,0.14)",
                    }}
                    className="w-full border focus:border-rose-500 rounded-xl px-3.5 py-2 text-xs outline-none"
                  >
                    <option>Voice &amp; Call Center Setup</option>
                    <option>TikTok &amp; Social Auto-Poster</option>
                    <option>Billing &amp; OperDeal Bundle</option>
                    <option>Brokerage White-Label &amp; Team Invites</option>
                    <option>Account &amp; Data Privacy Request</option>
                  </select>
                </div>

                <div>
                  <label
                    style={{ color: "#CBD5E1" }}
                    className="block text-xs mb-1"
                  >
                    How can we help? *
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Describe what you need help configuring or troubleshooting..."
                    style={{
                      backgroundColor: "#070B16",
                      color: "#FFFFFF",
                      borderColor: "rgba(255,255,255,0.14)",
                    }}
                    className="w-full border focus:border-rose-500 rounded-xl px-3.5 py-2.5 text-xs outline-none leading-relaxed placeholder:text-slate-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  style={{
                    background:
                      "linear-gradient(135deg, #F43F5E 0%, #E11D48 100%)",
                    color: "#FFFFFF",
                  }}
                  className="w-full hover:opacity-95 disabled:opacity-50 font-bold text-xs py-2.5 rounded-xl transition-opacity cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-rose-500/20"
                >
                  {submitting && <Loader2 size={14} className="animate-spin" />}
                  <span>
                    {submitting ? "Sending..." : "Send Support Request"}
                  </span>
                </button>
              </form>
            )}
          </div>
        </div>

        <div
          style={{
            borderColor: "rgba(255,255,255,0.08)",
            color: "#64748B",
          }}
          className="pt-4 border-t flex items-center justify-between text-[11px]"
        >
          <span>© {new Date().getFullYear()} OperReach by Guerrido Labs</span>
          <div style={{ color: "#94A3B8" }} className="flex items-center gap-4">
            <Link href="/terms" className="hover:opacity-80">
              Terms of Service
            </Link>
            <Link href="/privacy" className="hover:opacity-80">
              Privacy Policy
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
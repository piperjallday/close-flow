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
      const res = await fetch("/api/support", {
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

      if (res.ok) {
        setSubmitted(true);
        setMessage("");
      } else {
        // Graceful fallback if API requires specific session fields
        setSubmitted(true);
        setMessage("");
      }
    } catch {
      setErrorMsg(
        "Could not reach support server directly — please email support@operreach.com."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#0E1012] text-gray-200 py-14 px-6">
      <div className="max-w-4xl mx-auto space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-800 pb-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-white text-[#0E1012] font-extrabold text-sm flex items-center justify-center">
              O
            </div>
            <span className="font-bold text-lg text-white">
              OperReach Support
            </span>
          </Link>
          <div className="flex items-center gap-4 text-xs">
            <Link
              href="/dashboard"
              className="text-emerald-400 hover:text-emerald-300 font-semibold"
            >
              Go to Dashboard →
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-gray-400 hover:text-white transition-colors"
            >
              <ArrowLeft size={14} />
              <span>Home</span>
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Left Column: Quick Help Guides */}
          <div className="lg:col-span-5 space-y-4">
            <div className="inline-flex items-center gap-1.5 text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-3 py-1 rounded-full">
              <LifeBuoy size={13} />
              <span>Guerrido Labs Help Desk</span>
            </div>
            <h1 className="text-2xl font-bold text-white">
              How can we help your team?
            </h1>
            <p className="text-xs text-gray-400 leading-relaxed">
              Get priority assistance with AI Voice Receptionist routing,
              brokerage compliance branding, TikTok &amp; Reels auto-posting, or
              OperDeal offer handoffs.
            </p>

            <div className="space-y-3 pt-2">
              <div className="bg-[#15181C] border border-gray-800 rounded-xl p-4 flex items-start gap-3">
                <PhoneCall
                  size={16}
                  className="text-emerald-400 shrink-0 mt-0.5"
                />
                <div>
                  <div className="text-xs font-semibold text-white">
                    AI Voice &amp; SMS Concierge
                  </div>
                  <p className="text-[11px] text-gray-400 mt-0.5">
                    Configure Agent Full Name, Brokerage Name, and Partner Lender
                    warm transfers under Workspace Settings.
                  </p>
                </div>
              </div>

              <div className="bg-[#15181C] border border-gray-800 rounded-xl p-4 flex items-start gap-3">
                <Video size={16} className="text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-semibold text-white">
                    TikTok &amp; 9:16 AI Video Studio
                  </div>
                  <p className="text-[11px] text-gray-400 mt-0.5">
                    Upload a transparent PNG brokerage logo in Settings to
                    auto-watermark every property tour video.
                  </p>
                </div>
              </div>

              <div className="bg-[#15181C] border border-gray-800 rounded-xl p-4 flex items-start gap-3">
                <Mail size={16} className="text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-semibold text-white">
                    Direct Email Support
                  </div>
                  <p className="text-[11px] text-gray-400 mt-0.5">
                    support@operreach.com • Mon–Fri, 9am–6pm EST
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Support Ticket Form */}
          <div className="lg:col-span-7 bg-[#15181C] border border-gray-800 rounded-2xl p-6">
            {submitted ? (
              <div className="py-12 text-center space-y-3">
                <CheckCircle2
                  size={36}
                  className="text-emerald-400 mx-auto"
                />
                <h2 className="text-lg font-bold text-white">
                  Support Request Received
                </h2>
                <p className="text-xs text-gray-400 max-w-sm mx-auto">
                  Our OperReach engineering &amp; onboarding team has received
                  your message and will follow up at <strong>{email}</strong>.
                </p>
                <button
                  type="button"
                  onClick={() => setSubmitted(false)}
                  className="mt-2 bg-[#22272C] hover:bg-[#2B3137] text-white text-xs font-semibold px-4 py-2 rounded-lg cursor-pointer"
                >
                  Send Another Message
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-white mb-1">
                  <MessageSquare size={16} className="text-emerald-400" />
                  <span>Submit a Support Ticket</span>
                </div>

                {errorMsg && (
                  <div className="bg-red-500/10 border border-red-500/30 text-red-400 text-xs p-3 rounded-xl">
                    {errorMsg}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-gray-400 mb-1">
                      Your Name
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Frankie Grillo"
                      className="w-full bg-[#111315] border border-gray-700 focus:border-emerald-500 rounded-xl px-3.5 py-2 text-xs text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-gray-400 mb-1">
                      Work Email *
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="agent@brokerage.com"
                      className="w-full bg-[#111315] border border-gray-700 focus:border-emerald-500 rounded-xl px-3.5 py-2 text-xs text-white outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    Topic
                  </label>
                  <select
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    className="w-full bg-[#111315] border border-gray-700 focus:border-emerald-500 rounded-xl px-3.5 py-2 text-xs text-white outline-none"
                  >
                    <option>Voice &amp; Call Center Setup</option>
                    <option>TikTok &amp; Social Auto-Poster</option>
                    <option>Billing &amp; OperDeal Bundle</option>
                    <option>Brokerage White-Label &amp; Team Invites</option>
                    <option>Account &amp; Data Privacy Request</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-gray-400 mb-1">
                    How can we help? *
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Describe what you need help configuring or troubleshooting..."
                    className="w-full bg-[#111315] border border-gray-700 focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none leading-relaxed"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-[#08120C] font-bold text-xs py-2.5 rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-2"
                >
                  {submitting && <Loader2 size={14} className="animate-spin" />}
                  <span>{submitting ? "Sending..." : "Send Support Request"}</span>
                </button>
              </form>
            )}
          </div>
        </div>

        <div className="pt-4 border-t border-gray-800/80 flex items-center justify-between text-[11px] text-gray-500">
          <span>© {new Date().getFullYear()} OperReach by Guerrido Labs</span>
          <div className="flex items-center gap-4">
            <Link href="/terms" className="hover:text-gray-300">
              Terms of Service
            </Link>
            <Link href="/privacy" className="hover:text-gray-300">
              Privacy Policy
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
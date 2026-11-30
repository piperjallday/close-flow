"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Mail,
  MessageSquare,
  CheckCircle2,
  Loader2,
  HelpCircle,
  ShieldCheck,
  ArrowLeft,
} from "lucide-react";

const TOPICS = [
  "Account & Billing",
  "SMS / Twilio & A2P",
  "Lead Capture, QR & Webhooks",
  "Showing Prep & Workflows",
  "SMS Opt-Out / Privacy Request",
];

const FAQS = [
  {
    q: "How do I opt out of SMS messages or get help via text?",
    a: "Reply STOP, UNSUBSCRIBE, CANCEL, END, or QUIT to any OperReach text to unsubscribe immediately. Reply HELP for support details. Message and data rates may apply.",
  },
  {
    q: "How do I connect Zillow, Facebook Lead Ads, or Zapier?",
    a: "Go to Settings → Lead Capture Distribution, copy your Universal Lead Webhook URL, and send a POST request with JSON fields like fullName, email, phone, source, location, and notes.",
  },
  {
    q: "Where do I add my Google Calendar link and Showing Agreement link?",
    a: "Open Settings → Booking, Tour Prep & HOT Lead Alerts to save your calendar booking link, Showing Agreement URL, and HOT lead alert phone/email.",
  },
];

export default function SupportPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [topic, setTopic] = useState(TOPICS[0]);
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !message.trim()) {
      setError("Please fill out your name, email, and message.");
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      const res = await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          topic,
          message: message.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not send your request.");
      }

      setSubmitted(true);
      setName("");
      setEmail("");
      setMessage("");
    } catch (err: any) {
      setError(err.message || "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#111315] text-gray-200 py-12 px-4">
      <div className="max-w-4xl mx-auto space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-green-400 hover:underline"
          >
            <ArrowLeft size={14} />
            <span>Back to OperReach</span>
          </Link>
          <div className="flex items-center gap-4 text-xs text-gray-400">
            <Link href="/privacy" className="hover:text-white underline">
              Privacy Policy
            </Link>
            <Link href="/terms" className="hover:text-white underline">
              Terms of Service
            </Link>
          </div>
        </div>

        <div className="bg-[#24282B] border border-gray-800 rounded-2xl p-6 md:p-8">
          <div className="flex items-start gap-3">
            <span className="p-2.5 rounded-xl bg-green-500/15 text-green-400 shrink-0">
              <HelpCircle size={22} />
            </span>
            <div>
              <h1 className="text-2xl font-bold text-white">OperReach Support</h1>
              <p className="text-sm text-gray-400 mt-1">
                Need help with lead capture, workflows, SMS automation, or account access? Send us a note and our team will follow up.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Contact Form */}
          <div className="lg:col-span-2 bg-[#24282B] border border-gray-800 rounded-2xl p-6">
            {submitted ? (
              <div className="py-10 text-center space-y-3">
                <CheckCircle2 size={40} className="text-green-400 mx-auto" />
                <h2 className="text-lg font-bold text-white">Support Request Received</h2>
                <p className="text-xs text-gray-300 max-w-md mx-auto leading-relaxed">
                  Thanks for reaching out to OperReach. We have logged your message and will reply to your email as soon as possible.
                </p>
                <button
                  type="button"
                  onClick={() => setSubmitted(false)}
                  className="mt-2 px-4 py-2 rounded-lg bg-green-600 hover:bg-green-500 text-white text-xs font-semibold transition cursor-pointer"
                >
                  Send Another Message
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4 text-xs">
                <h2 className="text-base font-bold text-white">Send a Message</h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block space-y-1.5">
                    <span className="text-gray-300 font-medium">Your Name *</span>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Alex Morgan"
                      className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3.5 py-2.5 text-white outline-none focus:border-green-500"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-gray-300 font-medium">Email Address *</span>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="alex@brokerage.com"
                      className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3.5 py-2.5 text-white outline-none focus:border-green-500"
                    />
                  </label>
                </div>

                <label className="block space-y-1.5">
                  <span className="text-gray-300 font-medium">Topic</span>
                  <select
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3.5 py-2.5 text-white outline-none focus:border-green-500"
                  >
                    {TOPICS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-gray-300 font-medium">How can we help? *</span>
                  <textarea
                    rows={5}
                    required
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Describe your question, workflow issue, or request..."
                    className="w-full bg-[#111315] border border-gray-700 rounded-lg px-3.5 py-2.5 text-white outline-none focus:border-green-500"
                  />
                </label>

                {error && <p className="text-rose-400 font-medium">{error}</p>}

                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-lg bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-2 transition cursor-pointer"
                >
                  {submitting && <Loader2 size={14} className="animate-spin" />}
                  <span>{submitting ? "Sending..." : "Submit Support Request"}</span>
                </button>
              </form>
            )}
          </div>

          {/* Direct Channels & SMS Help Info */}
          <div className="space-y-4 text-xs">
            <div className="bg-[#24282B] border border-gray-800 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-white">Direct Contact</h3>
              <div className="flex items-start gap-2.5 text-gray-300">
                <Mail size={15} className="text-green-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-white">Support Email</div>
                  <a
                    href="mailto:support@operreach.com"
                    className="text-green-400 hover:underline"
                  >
                    support@operreach.com
                  </a>
                </div>
              </div>
              <div className="flex items-start gap-2.5 text-gray-300">
                <MessageSquare size={15} className="text-sky-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-white">SMS Help &amp; Opt-Out</div>
                  <p className="text-gray-400 mt-0.5 leading-relaxed">
                    Reply <strong>HELP</strong> for assistance or <strong>STOP</strong> to opt out of SMS messages at any time.
                  </p>
                </div>
              </div>
            </div>

            <div className="bg-[#24282B] border border-gray-800 rounded-2xl p-5 space-y-2">
              <div className="flex items-center gap-1.5 text-sm font-bold text-white">
                <ShieldCheck size={16} className="text-green-400" />
                <span>Compliance &amp; Policies</span>
              </div>
              <p className="text-gray-400 leading-relaxed">
                SMS consent records and opt-out preferences are honored automatically. Read our{" "}
                <Link href="/privacy" className="text-green-400 underline">
                  Privacy Policy
                </Link>{" "}
                and{" "}
                <Link href="/terms" className="text-green-400 underline">
                  Terms of Service
                </Link>{" "}
                for full details.
              </p>
            </div>
          </div>
        </div>

        {/* Quick FAQs */}
        <div className="bg-[#24282B] border border-gray-800 rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-bold text-white">Frequently Asked Questions</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            {FAQS.map((item) => (
              <div
                key={item.q}
                className="bg-[#111315] border border-gray-800 rounded-xl p-4 space-y-1.5"
              >
                <div className="font-semibold text-white">{item.q}</div>
                <p className="text-gray-400 leading-relaxed">{item.a}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
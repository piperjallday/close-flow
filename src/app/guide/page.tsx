"use client";

import { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Megaphone,
  Building2,
  PhoneCall,
  Users,
  Share2,
  ShieldCheck,
  Sparkles,
  CheckCircle2,
  ArrowRight,
  HelpCircle,
  Handshake,
} from "lucide-react";
import AppShell from "../../components/AppShell";
import { createClient } from "../../lib/supabase/client";

type GuideCategory =
  | "All"
  | "Getting Started"
  | "Win the Listing & Smart Drips"
  | "Listings & Courtesy Listings"
  | "Social Video & Connected Email"
  | "Ad Studio & Meta Ads"
  | "AI Call Center & Routing"
  | "Leads & Pause AI"
  | "Glossary & Best Practices";

interface GuideEntry {
  id: string;
  category: Exclude<GuideCategory, "All">;
  title: string;
  summary: string;
  steps: string[];
  bestPractice: string;
  actionLabel?: string;
  actionHref?: string;
}

const CATEGORIES: GuideCategory[] = [
  "All",
  "Getting Started",
  "Win the Listing & Smart Drips",
  "Listings & Courtesy Listings",
  "Social Video & Connected Email",
  "Ad Studio & Meta Ads",
  "AI Call Center & Routing",
  "Leads & Pause AI",
  "Glossary & Best Practices",
];

const GUIDE_ENTRIES: GuideEntry[] = [
  {
    id: "first-15-minutes",
    category: "Getting Started",
    title: "5-Minute Workspace Setup Checklist (Do This First)",
    summary:
      "Get your headshot, brokerage compliance logo, Facebook Ad Account, and social auto-posting ready so every ad and landing page looks sharp.",
    steps: [
      "Open Settings and enter your Agent Full Name and Brokerage / Team Name.",
      "Upload a high-resolution Agent Headshot (at least 400x400px) and your transparent Brokerage Logo so ad banners and property websites render crisp.",
      "In Settings -> Connect Social Media Accounts, connect Facebook/Instagram and toggle ON the channels where you want new listings to auto-post.",
      "Scroll to Partner Lender Network in Settings and add at least one loan officer so unapproved buyers can be warm-transferred during AI calls.",
      "Connect your Gmail or Outlook account in Settings -> Outreach Email so all lead emails, tour confirmations, and signed agreements send from your own inbox.",
      "Set your Licensed State(s) (e.g., FL or FL, GA) in Settings -> Workspace Settings so out-of-state listing sends pause automatically.",
      "Click Save Workspace Settings at the bottom of the form.",
    ],
    bestPractice:
      "Use a bright, chest-up headshot at 500x500px or larger. Small thumbnail images (under 220px) can look blurry when stamped onto 1200x628 Facebook ad banners.",
    actionLabel: "Open Settings",
    actionHref: "/settings",
  },
  {
    id: "win-the-listing",
    category: "Win the Listing & Smart Drips",
    title: "Win the Listing: Post-Appointment Seller Nurture & Marketing Preview",
    summary:
      "Turn hesitant listing appointments into signed agreements with a private Marketing Launch Preview page, dynamic timeframe touches, and solo or team/TC routing.",
    steps: [
      "After a listing appointment where the seller needs time to think, open Leads Directory and click the gold 'Win the Listing' button at the top (or 'Win Listing' on an existing lead row).",
      "Upload a front-facing photo of the house (required) straight from your phone camera roll or computer.",
      "Enter the property address, target price range, 2-3 walkthrough highlights, When You Met (Today, Yesterday, or custom), and the Seller's Decision / Callback Date (Tomorrow, 2 Days, 1 Week, 2 Weeks, or exact date).",
      "If you have a team, pick the Decision-Day Call Assignee and optionally enter a Transaction Coordinator (TC) email for an instant Pre-Listing Heads-Up task. Solo agents default automatically to themselves.",
      "Click Launch Win the Listing. OperReach pauses generic AI cold calls, texts the seller their private /pitch/[leadId] preview, schedules a midpoint Connected Gmail Launch Blueprint, and texts you in real time when they open it.",
      "Once they say yes on your decision call, open their Win the Listing modal and click 'Won the Listing!' to move the deal forward and trigger a TC Listing Onboarding task.",
    ],
    bestPractice:
      "Snap a clean exterior photo from the driveway before you leave the appointment so you can launch their personalized preview within 30 minutes while you are still top-of-mind.",
    actionLabel: "Open Leads Directory",
    actionHref: "/leads",
  },
  {
    id: "smart-zip-drip-guardrail",
    category: "Win the Listing & Smart Drips",
    title: "Smart ZIP-Code Listing Drip & Licensed-State Guardrail",
    summary:
      "Send live nationwide property matches by ZIP code or City, ST, toggle between Homes and Land/Lots, and automatically pause out-of-state requests.",
    steps: [
      "Go to Smart Listing Drip (/drip) to see buyers auto-enrolled from inbound texts, or manually enroll any lead using 5-digit ZIP codes or 'City, ST' anywhere in the US.",
      "Use the Homes | Land / Lots toggle on any lead card to switch property types and re-pull matches immediately.",
      "Whenever a lead is actively receiving the ZIP Listing Drip, OperReach automatically defers generic SMS track and workflow texts by 7 days so you never re-ask for their budget or ZIP code.",
      "If you configured Licensed State(s) in Settings and a lead asks for homes outside your licensed state, OperReach pauses listing sends, asks the lead to confirm their state, and creates a High-priority task for you to refer them out if confirmed.",
    ],
    bestPractice:
      "Set your Licensed State(s) in Settings even if you only work in one state — it prevents sending out-of-state listings and turns out-of-area inquiries into clean referral opportunities.",
    actionLabel: "Open Smart Listing Drip",
    actionHref: "/drip",
  },
  {
    id: "conversation-sms-reports",
    category: "Win the Listing & Smart Drips",
    title: "Conversation-First SMS, Behavior Alerts & Campaign Reply Metrics",
    summary:
      "Understand how automated texts stay short, respect daily/weekly caps, alert you on hot repeat viewers, and track real replies in Reports.",
    steps: [
      "All automated drips speak consistently as your assistant on behalf of your team, include a single opt-out footer, and respect a shared 1-per-20-hour and 3-per-7-day marketing SMS cap.",
      "When a buyer clicks a home on their match page, OperReach sends a short behavior-aware check-in; if they view 3+ distinct homes or open their list 3+ times, OperReach creates a High-priority 'Hot Lead Follow-Up' task for a personal call.",
      "Prospecting drips automatically pause when a lead replies, books an appointment, or moves to Under Contract / Closed Deals.",
      "Open Reports (/reports) and scroll to 'SMS Replies & Appointments by Campaign' to see sent counts, 7-day reply rates, positive-reply rates, and appointments by campaign.",
    ],
    bestPractice:
      "Check Reports weekly to see which campaigns generate the highest positive-reply rate, and jump in personally whenever a 'Hot Lead Follow-Up' task appears.",
    actionLabel: "View Reports",
    actionHref: "/reports",
  },
  {
    id: "connected-gmail-outlook",
    category: "Social Video & Connected Email",
    title: "Connected Gmail & Outlook Outreach (HTML + Signed PDFs)",
    summary:
      "Route all lead emails, tour confirmations, MLS drips, and signed Buyer's Agreements through your own Gmail or Outlook inbox.",
    steps: [
      "Go to Settings -> Connect Your Outreach Email and authorize your Google (Gmail) or Microsoft (Outlook) account.",
      "Once connected, OperReach sends outbound lead emails—including HTML tour confirmations, Win the Listing blueprints, and executed Buyer's Agreement PDFs—directly from your email address so replies land in your real inbox.",
      "Internal team notifications (new leads, signed agreements, and alerts) stay inside OperReach Activity Logs and Tasks so your email quota is never wasted on internal pings.",
    ],
    bestPractice:
      "Verify your Connected Gmail/Outlook badge shows Active in Settings before launching a Win the Listing campaign or sending Buyer's Agreements.",
    actionLabel: "Connect Email in Settings",
    actionHref: "/settings",
  },
  {
    id: "ai-digital-twin-setup",
    category: "Social Video & Connected Email",
    title: "How to Set Up Your AI Digital Twin (One-Time Setup)",
    summary:
      "Train your personal AI video avatar directly inside OperReach—no separate video account or login required.",
    steps: [
      "Open Social Media (/social-media) and click AI Video Studio, then open the Digital Twin setup panel.",
      "Record and upload a 2-minute waist-up video of yourself speaking naturally in a bright, well-lit room with normal hand gestures.",
      "Record and upload a 10-second verbal consent clip reading the exact on-screen authorization sentence.",
      "Click Submit Digital Twin. Training runs automatically in the background and typically finishes in 5-15 minutes.",
      "Once complete, your avatar looks and poses load automatically into AI Video Studio—just pick a topic, approve your spoken script, choose a pose (or Auto-Rotate / 100% Dynamic B-Roll + Cloned Voice), and click Render AI Video.",
    ],
    bestPractice:
      "Record your 2-minute training clip facing a window or ring light with a clean background and clear audio—good lighting and audio make every future AI video look natural.",
    actionLabel: "Open Social Media Studio",
    actionHref: "/social-media",
  },
  {
    id: "heygen-video-studio",
    category: "Social Video & Connected Email",
    title: "HeyGen AI Video Studio: Separate Spoken Script vs. Property Caption",
    summary:
      "Render multi-scene AI avatar videos while keeping your social post caption and hashtags focused on the linked property.",
    steps: [
      "Open Social Media (/social-media), select a linked listing and Post Template (such as Just Listed or Price Reduced), and confirm your property caption and hashtags.",
      "Open AI Video Studio, pick a Video Topic, fill in any [bracketed] details in Step 1, and click 'Generate Spoken Script' to preview what your avatar will say in Step 2.",
      "Approve the script and click Render AI Video. Rendering or clicking 'Use in Post' will never overwrite your linked property's caption or hashtags with spoken avatar dialogue.",
      "If you ever want to paste the spoken script into the caption box manually, use the optional 'Copy Script to Post Caption' link under Step 2.",
    ],
    bestPractice:
      "Keep the avatar script conversational (20-30 seconds) while letting the written caption carry the property specs, tour link, and local hashtags.",
    actionLabel: "Open Social Media Studio",
    actionHref: "/social-media",
  },
  {
    id: "add-own-listing",
    category: "Listings & Courtesy Listings",
    title: "How to Add Your Own Listing, Custom Vanity Link & 4-Point Mechanics",
    summary:
      "Create a photo-unlock capture website, auto-post to social media, and arm your AI Receptionist with roof/HVAC answers in one step.",
    steps: [
      "Go to Listings and click the green Add Listing button (this is strictly for your own listings).",
      "Type the Street Address — OperReach automatically generates a free custom vanity link (like /p/2121-flesher-ave), or you can type your own custom slug (like /p/best-beach-home).",
      "Choose your Status (Coming Soon, New Listing, For Sale, Non-MLS Listing, Pending, Under Contract, or Sold). Any New Listing automatically transitions to For Sale after 7 days.",
      "Fill in the 4-Point Mechanics box (Roof age, HVAC age, Water Heater, Electrical, Plumbing, HOA, and Showing Instructions) so your AI Receptionist can answer buyer and agent questions on inbound calls.",
      "Upload at least 3-5 photos. Photo #1 displays publicly; the remaining interior photos unlock when a buyer enters their contact info.",
      "Click Save & Auto-Post Listing.",
    ],
    bestPractice:
      "Upload 4+ interior photos on every listing. Photo-unlock gates typically convert higher when buyers want to see the kitchen and backyard.",
    actionLabel: "Go to Listings",
    actionHref: "/listings",
  },
  {
    id: "courtesy-listings",
    category: "Listings & Courtesy Listings",
    title: "How to Use 'Find Courtesy Listings' (Auto-Stamps 'Listing Courtesy Of')",
    summary:
      "Don't have an active listing right now? Use the separate Courtesy Listings button so OperReach automatically stamps the listing agent credit on your landing page and ads.",
    steps: [
      "Recommended: Check active listings from your own brokerage/office first, and always get quick written/text permission from the listing agent before advertising their home.",
      "Go to Listings and click the amber 'Find Courtesy Listings' button (right next to Add Listing).",
      "Enter your target city or brokerage name and click 'Find High-Lead Listings'. The AI surfaces properties in strong buyer-demand price points (typically 3-4 bed homes with high click potential).",
      "Click 'Use This Courtesy Listing' on any suggestion (or paste a Zillow/MLS listing in the Quick Courtesy Import tab). Confirm the Listing Agent & Brokerage name.",
      "OperReach automatically marks it as a Courtesy Listing and stamps 'Listing courtesy of [Agent / Brokerage]' on the property website and your Facebook/Instagram ad copy — nothing extra to check or remember!",
    ],
    bestPractice:
      "Mid-priced 3-4 bedroom single-family homes in popular commuter neighborhoods usually generate the highest volume of qualified buyer leads.",
    actionLabel: "Find Courtesy Listings",
    actionHref: "/listings",
  },
  {
    id: "launch-meta-ad",
    category: "Ad Studio & Meta Ads",
    title: "How to Launch a High-Converting Facebook & Instagram Lead Ad",
    summary:
      "Publish Housing-compliant buyer or seller ads directly to your Meta Ad Account.",
    steps: [
      "Go to Ad Studio (or click Market Listing next to any property in Listings).",
      "Confirm your Facebook Ad Account & Business Page are connected. Only the Workspace Owner/Admin can launch or edit paid ads.",
      "Select your Listing, choose Buyer Leads or Seller Leads, and pick a Status Transition.",
      "Choose an Ad Layout Template (Classic Ribbon, 3-Photo Collage, Framed Showcase, etc.) and click 'Change Image / Carousel' to upload up to 5 photos from your device.",
      "Under Target Cities / Counties, start typing any city or county and click the verified autocomplete match (Housing ads prohibit zip codes and require a 15-mile minimum radius).",
      "Set your budget and duration, then publish. You'll receive an email confirmation when submitted and when Meta marks it LIVE.",
    ],
    bestPractice:
      "Use Just Listed or Price Reduced for Buyer Leads, and Under Contract or Just Sold + Seller Leads to capture neighborhood homeowners curious about their home value.",
    actionLabel: "Open Ad Studio",
    actionHref: "/ads",
  },
  {
    id: "edit-extend-pause-ads",
    category: "Ad Studio & Meta Ads",
    title: "How to Pause, Edit, Extend, or Delete an Ad Campaign",
    summary:
      "Control live Meta spend, extend dates or budget on ended campaigns, or delete old campaigns.",
    steps: [
      "Click Sync Live Stats in Ad Studio to refresh delivery, views, leads, and spend.",
      "Click the ON / OFF pill on any campaign card to pause or resume spend immediately.",
      "Click the Pencil (Edit) icon (or 'Extend / Add Budget' on an Ended card) to add budget, extend duration days, or update ad copy, then click Save & Update Ad.",
      "Click the Trash icon to delete a campaign from OperReach and Meta Ads Manager.",
    ],
    bestPractice:
      "When an ad produces low-cost leads, extend its budget and duration rather than starting from scratch so Meta retains campaign optimization.",
    actionLabel: "Manage Campaigns",
    actionHref: "/ads",
  },
  {
    id: "pause-ai-single-lead",
    category: "Leads & Pause AI",
    title: "How to Stop AI Nurturing on One Lead Manually (Without Marking DNC)",
    summary:
      "Take over personal follow-up for an active client while keeping them in your sales pipeline.",
    steps: [
      "Open Leads Directory and locate the client.",
      "Click 'Pause AI' in the Actions column to display the 'AI Paused' badge and stop automated drips and property blasts for that person.",
      "Continue manual SMS, voice notes, or Buyer's Agreements as usual.",
      "Click 'Resume AI' anytime if you want automated nurturing to restart.",
    ],
    bestPractice:
      "Use Pause AI once you are actively touring or negotiating; reserve Archived / DNC strictly for people who opted out.",
    actionLabel: "Open Leads Directory",
    actionHref: "/leads",
  },
  {
    id: "buyers-agent-calls",
    category: "AI Call Center & Routing",
    title: "How Mainline AI Handles Buyer's Agents vs. Real Buyer/Seller Leads",
    summary:
      "Keep co-broke agents separated from buyer drips while routing showing questions to your team.",
    steps: [
      "Configure your routing roster in AI Call Center.",
      "Fill in 4-Point Mechanics on your listings so the AI answers roof, HVAC, HOA, and showing questions accurately.",
      "Co-broke Realtors are automatically saved in Contacts Directory under the 'Buyer's Agent' badge (hidden from Leads Directory) with marketing drips disabled.",
    ],
    bestPractice:
      "Keep sensitive lockbox codes out of public descriptions and put showing instructions in the dedicated Showing Instructions field.",
    actionLabel: "Open AI Call Center",
    actionHref: "/call-center",
  },
  {
    id: "glossary-dictionary",
    category: "Glossary & Best Practices",
    title: "Quick Real Estate Ad & AI Dictionary",
    summary:
      "Plain-English definitions for key OperReach terms.",
    steps: [
      "Courtesy Listing: Marketing another agent's active listing (ideally from your own office, with permission) to generate buyer leads. OperReach automatically stamps 'Listing courtesy of...' for compliance.",
      "Housing Special Ad Category: Meta's mandatory real estate ad category requiring city/county + 15-mile minimum radius targeting (no zip codes).",
      "Meta Native Instant Form: On-Facebook/Instagram lead form that pre-fills Name, Phone, and Email.",
      "CPL (Cost Per Lead): Ad spend divided by leads captured.",
      "Vanity Slug (/p/custom-name): Free human-readable property website link.",
      "Plan Listing Allowances: Solo Agent (10 listings) • Pro Team (50 listings) • White-Label Brokerage (Unlimited listings).",
    ],
    bestPractice:
      "Check 'Who To Call First' in Leads Directory daily to prioritize leads with high Intent Scores.",
  },
];

export default function GuidePage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [userEmail, setUserEmail] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] =
    useState<GuideCategory>("All");

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) {
        router.push("/login");
      } else {
        setUserEmail(data.user.email || "");
      }
    });
  }, [supabase, router]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return GUIDE_ENTRIES.filter((entry) => {
      const matchesCat =
        selectedCategory === "All" || entry.category === selectedCategory;
      if (!matchesCat) return false;
      if (!q) return true;
      const haystack = [
        entry.title,
        entry.category,
        entry.summary,
        entry.bestPractice,
        ...entry.steps,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [searchQuery, selectedCategory]);

  return (
    <AppShell
      userEmail={userEmail}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search how-to steps, ads, courtesy listings, pause AI, CPL..."
    >
      <div className="max-w-5xl space-y-6 pb-12">
        <div className="bg-gradient-to-r from-emerald-600/20 via-blue-600/15 to-purple-600/20 border border-emerald-500/30 rounded-2xl p-6 text-white">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
                <BookOpen size={15} />
                <span>Step-by-Step Playbook &amp; Dictionary</span>
              </div>
              <h1 className="text-2xl font-bold">
                OperReach How-To Guide &amp; Agent Best Practices
              </h1>
              <p className="text-sm text-gray-300 max-w-2xl">
                Search any feature below for plain-English definitions and exact step-by-step instructions.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Link
                href="/listings"
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Building2 size={14} />
                <span>Go to Listings</span>
              </Link>
              <Link
                href="/ads"
                className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Megaphone size={14} />
                <span>Open Ad Studio</span>
              </Link>
            </div>
          </div>

          <div className="mt-5">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Type what you want to do (e.g. 'courtesy listing', 'pause AI', 'extend ad', 'vanity link')..."
              className="w-full bg-[#111315]/90 border border-gray-700 focus:border-emerald-500 rounded-xl px-4 py-3 text-sm text-white placeholder-gray-400 outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                  active
                    ? "bg-emerald-600 border-emerald-500 text-white"
                    : "bg-[#24282B] border-gray-800 text-gray-300 hover:text-white"
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {filteredEntries.length === 0 ? (
          <div className="bg-[#24282B] border border-gray-800 rounded-xl p-10 text-center text-gray-400 space-y-2">
            <HelpCircle size={28} className="mx-auto text-gray-500" />
            <div className="text-sm font-semibold text-white">
              No guide articles matched &ldquo;{searchQuery}&rdquo;
            </div>
            <p className="text-xs">
              Try searching for <strong>ads</strong>, <strong>courtesy</strong>,{" "}
              <strong>pause</strong>, <strong>social</strong>, or{" "}
              <strong>call center</strong>.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredEntries.map((entry) => (
              <div
                key={entry.id}
                className="bg-[#24282B] border border-gray-800 rounded-xl p-5 text-white space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-blue-500/15 text-blue-300 border border-blue-500/30">
                      {entry.category === "Ad Studio & Meta Ads" && (
                        <Megaphone size={11} />
                      )}
                      {entry.category === "Listings & Courtesy Listings" && (
                        <Handshake size={11} />
                      )}
                      {entry.category === "AI Call Center & Routing" && (
                        <PhoneCall size={11} />
                      )}
                      {entry.category === "Leads & Pause AI" && (
                        <Users size={11} />
                      )}
                      {entry.category === "Getting Started" && (
                        <Share2 size={11} />
                      )}
                      {entry.category === "Glossary & Best Practices" && (
                        <ShieldCheck size={11} />
                      )}
                      <span>{entry.category}</span>
                    </span>
                    <h2 className="text-base font-bold text-white">
                      {entry.title}
                    </h2>
                    <p className="text-xs text-gray-400">{entry.summary}</p>
                  </div>

                  {entry.actionHref && entry.actionLabel && (
                    <Link
                      href={entry.actionHref}
                      className="px-3.5 py-1.5 rounded-lg bg-[#111315] hover:bg-gray-800 border border-gray-700 text-xs font-semibold text-emerald-400 inline-flex items-center gap-1.5 shrink-0"
                    >
                      <span>{entry.actionLabel}</span>
                      <ArrowRight size={13} />
                    </Link>
                  )}
                </div>

                <ol className="space-y-2 text-xs text-gray-200">
                  {entry.steps.map((step, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 bg-[#1A1D1F] border border-gray-800/80 rounded-lg px-3.5 py-2.5 leading-relaxed"
                    >
                      <span className="w-5 h-5 rounded-full bg-emerald-600/25 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>

                <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-emerald-200">
                  <Sparkles
                    size={15}
                    className="text-emerald-400 shrink-0 mt-0.5"
                  />
                  <div>
                    <strong className="text-emerald-300">Best Practice: </strong>
                    <span>{entry.bestPractice}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="bg-[#24282B] border border-gray-800 rounded-xl p-5 text-xs text-gray-300 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
            <span>
              <strong>Listing &amp; Landing Page Allowances:</strong> Solo Agent (10 listings) • Pro Team (50 listings) • White-Label Brokerage (Unlimited listings &amp; custom branding)
            </span>
          </div>
          <Link
            href="/settings"
            className="text-emerald-400 hover:underline font-semibold"
          >
            Manage Plan in Settings -&gt;
          </Link>
        </div>
      </div>
    </AppShell>
  );
}
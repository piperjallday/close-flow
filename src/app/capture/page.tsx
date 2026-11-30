import type { Metadata } from "next";
import LeadCaptureWidget from "@/components/LeadCaptureWidget";

export const metadata: Metadata = {
  title: "OperReach — Get Your Instant Home Match",
  description: "Answer a few quick questions to get matched with local properties, off-market deals, or an instant home valuation.",
};

export default async function PublicCapturePage({
  searchParams,
}: {
  searchParams: Promise<{ source?: string }>;
}) {
  const params = await searchParams;
  const source = params.source || "operreach-public-link";

  return (
    <main className="min-h-screen bg-[#111315] text-white flex flex-col items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-lg space-y-6">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-semibold">
            OperReach Instant Match
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            Find Your Next Move in 60 Seconds
          </h1>
          <p className="text-sm text-gray-400">
            Tell us what you&apos;re looking for and get personalized options texted to you immediately.
          </p>
        </div>

        {/* Conversational Capture Widget */}
        <LeadCaptureWidget source={source} />

        {/* Footer */}
        <p className="text-center text-[11px] text-gray-500">
          Powered by OperReach • Secure &amp; Private • Reply STOP anytime to opt out
        </p>
      </div>
    </main>
  );
}
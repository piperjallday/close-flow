import Link from "next/link";

export const metadata = {
  title: "Privacy Policy | OperReach",
  description: "Privacy Policy and SMS Data Protection Standards for OperReach.",
};

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen bg-[#111315] text-gray-200 py-14 px-4">
      <div className="max-w-3xl mx-auto bg-[#24282B] border border-gray-800 rounded-2xl p-8 md:p-10 space-y-6 text-sm leading-relaxed">
        <div className="border-b border-gray-800 pb-5">
          <Link href="/" className="text-xs text-green-400 hover:underline">
            &larr; Back to OperReach
          </Link>
          <h1 className="text-2xl font-bold text-white mt-2">Privacy Policy</h1>
          <p className="text-xs text-gray-400 mt-1">
            Effective Date: November 30, 2026
          </p>
        </div>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-white">1. Overview</h2>
          <p className="text-gray-300">
            OperReach (&ldquo;OperReach,&rdquo; &ldquo;we,&rdquo; &ldquo;us,&rdquo; or &ldquo;our&rdquo;) provides real estate lead qualification, property matching, and showing coordination software at <strong>operreach.com</strong>. This Privacy Policy explains how we collect, use, and safeguard your personal information when you submit a property inquiry, interact with our SMS/email concierge, or use our platform.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-white">2. Information We Collect</h2>
          <ul className="list-disc pl-5 space-y-1 text-gray-300">
            <li><strong>Contact Information:</strong> Full name, mobile phone number, and email address submitted via our inquiry forms.</li>
            <li><strong>Real Estate Preferences:</strong> Target neighborhoods, property addresses, estimated budget or home value, financing readiness, and moving timeline.</li>
            <li><strong>Communications &amp; Consent Records:</strong> SMS and email replies, call notes, and timestamps/URLs of your TCPA opt-in consent.</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-white">3. How We Use Your Information</h2>
          <p className="text-gray-300">
            We use the information collected to match you with relevant real estate listings, provide home valuation snapshots, schedule property showings, send requested follow-up updates via SMS or email, and connect you with licensed real estate professionals in your requested market.
          </p>
        </section>

        <section className="bg-[#111315] border border-green-500/30 rounded-xl p-4 space-y-2">
          <h2 className="text-base font-semibold text-white">
            4. Mobile Messaging &amp; SMS Privacy Protection (No Third-Party Sharing)
          </h2>
          <p className="text-gray-300">
            <strong>No mobile information will be shared with third parties or affiliates for marketing or promotional purposes.</strong> Information sharing to subcontractors in support services, such as customer service or telecommunications delivery providers, is permitted solely to deliver the services you requested. All other categories exclude text messaging originator opt-in data and consent; <strong>this SMS opt-in data and consent information will not be shared, rented, or sold to any third parties under any circumstances.</strong>
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-white">5. Opt-Out &amp; Your Choices</h2>
          <p className="text-gray-300">
            You may opt out of SMS communications from OperReach at any time by replying <strong>STOP</strong>, <strong>UNSUBSCRIBE</strong>, <strong>CANCEL</strong>, <strong>END</strong>, or <strong>QUIT</strong> to any text message you receive from us. For assistance, reply <strong>HELP</strong> or email us directly. You may also request access to or deletion of your personal data by contacting us below.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-white">6. Data Security</h2>
          <p className="text-gray-300">
            We implement industry-standard encryption, role-based access controls, and isolated workspace security to protect personal information against unauthorized access, alteration, or disclosure.
          </p>
        </section>

        <section className="space-y-2 border-t border-gray-800 pt-4">
          <h2 className="text-base font-semibold text-white">7. Contact Us</h2>
          <p className="text-gray-300">
            Questions regarding this Privacy Policy or your privacy rights may be directed to:{" "}
            <a href="mailto:support@operreach.com" className="text-green-400 underline">
              support@operreach.com
            </a>
          </p>
        </section>
      </div>
    </main>
  );
}
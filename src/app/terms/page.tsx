import Link from "next/link";

export const metadata = {
  title: "Terms of Service | OperReach",
  description: "Terms of Service and SMS Messaging Terms for OperReach.",
};

export default function TermsOfServicePage() {
  return (
    <main className="min-h-screen bg-[#111315] text-gray-200 py-14 px-4">
      <div className="max-w-3xl mx-auto bg-[#24282B] border border-gray-800 rounded-2xl p-8 md:p-10 space-y-6 text-sm leading-relaxed">
        <div className="border-b border-gray-800 pb-5">
          <Link href="/" className="text-xs text-green-400 hover:underline">
            &larr; Back to OperReach
          </Link>
          <h1 className="text-2xl font-bold text-white mt-2">Terms of Service</h1>
          <p className="text-xs text-gray-400 mt-1">
            Effective Date: November 30, 2026
          </p>
        </div>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-white">1. Acceptance of Terms</h2>
          <p className="text-gray-300">
            By accessing or using <strong>operreach.com</strong>, submitting a real estate inquiry form, or opting into SMS notifications, you agree to these Terms of Service and our{" "}
            <Link href="/privacy" className="text-green-400 underline">
              Privacy Policy
            </Link>.
          </p>
        </section>

        <section className="bg-[#111315] border border-green-500/30 rounded-xl p-4 space-y-2.5">
          <h2 className="text-base font-semibold text-white">
            2. OperReach SMS Messaging Program Terms
          </h2>
          <ul className="list-disc pl-5 space-y-1.5 text-gray-300">
            <li>
              <strong>Program Description:</strong> When you opt in via our online property capture forms or text <strong>START</strong> to an OperReach number, you consent to receive conversational real estate inquiry follow-ups, property matching alerts, home valuation snapshots, and showing scheduling coordination via SMS from OperReach.
            </li>
            <li>
              <strong>Opt-Out Instructions:</strong> You can cancel the SMS service at any time. Simply text <strong>STOP</strong> to the number from which you received messages. After you send <strong>STOP</strong>, we will send you one final SMS message to confirm that you have been unsubscribed, after which you will receive no further SMS messages unless you text <strong>START</strong> to opt back in.
            </li>
            <li>
              <strong>Help &amp; Support:</strong> If you experience issues with the messaging program, reply with the keyword <strong>HELP</strong> for assistance, or contact us directly at{" "}
              <a href="mailto:support@operreach.com" className="text-green-400 underline">
                support@operreach.com
              </a>.
            </li>
            <li>
              <strong>Carrier Disclaimer:</strong> Wireless carriers are not liable for delayed or undelivered messages.
            </li>
            <li>
              <strong>Rates &amp; Frequency:</strong> Message and data rates may apply for any messages sent to you from us and to us from you. Message frequency varies based on your real estate inquiry activity and scheduled showings. Contact your wireless provider for questions about your text or data plan.
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-white">3. Real Estate Services Disclaimer</h2>
          <p className="text-gray-300">
            OperReach provides communication, qualification, and scheduling technology for licensed real estate agents and brokerages. Automated property estimates and snapshots are informational only and do not constitute a formal appraisal.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-semibold text-white">4. Acceptable Use</h2>
          <p className="text-gray-300">
            Users and subscribing real estate professionals agree to comply with all applicable federal and state telecommunications laws, including the Telephone Consumer Protection Act (TCPA) and CTIA Messaging Principles, and may only send SMS communications to contacts who have provided valid consent.
          </p>
        </section>

        <section className="space-y-2 border-t border-gray-800 pt-4">
          <h2 className="text-base font-semibold text-white">5. Contact Information</h2>
          <p className="text-gray-300">
            For questions regarding these Terms, contact OperReach Support at{" "}
            <a href="mailto:support@operreach.com" className="text-green-400 underline">
              support@operreach.com
            </a>.
          </p>
        </section>
      </div>
    </main>
  );
}
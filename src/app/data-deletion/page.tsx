export default function DataDeletionPage() {
  return (
    <main className="min-h-screen bg-[#111315] text-gray-100 px-6 py-16">
      <div className="max-w-2xl mx-auto bg-[#1A1D1F] border border-gray-800 rounded-2xl p-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-white">
            OperReach User Data Deletion Instructions
          </h1>
          <p className="text-xs text-gray-400 mt-1">
            Effective Date: December 19, 2026
          </p>
        </div>

        <section className="space-y-3 text-sm text-gray-300 leading-relaxed">
          <h2 className="text-base font-semibold text-white">
            How to Disconnect Facebook &amp; Delete Your Data
          </h2>
          <p>
            If you connected your Facebook account, Facebook Page, Instagram
            Business Profile, or Meta Ad Account to <strong>OperReach</strong>,
            you may revoke access and request permanent deletion of your stored
            Meta tokens and identifiers at any time:
          </p>
          <ol className="list-decimal pl-5 space-y-2">
            <li>
              <strong>Disconnect Inside OperReach:</strong> Sign in to OperReach,
              open <em>Ad Studio (/ads)</em> or <em>Settings</em>, and click{" "}
              <strong>Disconnect</strong> under your Facebook Ad Account card to
              clear your stored tokens and account IDs immediately.
            </li>
            <li>
              <strong>Revoke via Facebook Settings:</strong> In Facebook, go to{" "}
              <em>Settings &amp; Privacy → Settings → Apps and Websites</em>,
              locate <strong>OperReach</strong>, and click{" "}
              <strong>Remove</strong>.
            </li>
            <li>
              <strong>Email Request for Full Purge:</strong> Email{" "}
              <a
                href="mailto:support@operreach.com"
                className="text-emerald-400 underline"
              >
                support@operreach.com
              </a>{" "}
              with the subject line <em>&ldquo;Meta Data Deletion Request&rdquo;</em>{" "}
              from the email address associated with your OperReach workspace.
            </li>
          </ol>
        </section>

        <section className="space-y-2 text-sm text-gray-300 leading-relaxed border-t border-gray-800 pt-4">
          <h2 className="text-base font-semibold text-white">
            Processing Timeline
          </h2>
          <p>
            In-app disconnection clears stored Meta access tokens and selected
            Ad Account / Page / Instagram IDs right away. Manual email deletion
            requests are completed within <strong>7 business days</strong> with
            written confirmation sent to your email address.
          </p>
        </section>
      </div>
    </main>
  );
}
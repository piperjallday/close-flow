import { redirect } from "next/navigation";
import { createClient } from "../../lib/supabase/server";
import AppShell from "../../components/AppShell";

export const dynamic = "force-dynamic";

export default async function DealsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  // Resolve active tenant + saved theme mode
  let tenantId = "";
  const { data: profileById } = await supabase
    .from("users")
    .select("tenant_id")
    .eq("id", user.id)
    .maybeSingle();

  tenantId = profileById?.tenant_id || "";

  if (!tenantId && user.email) {
    const { data: profileByEmail } = await supabase
      .from("users")
      .select("tenant_id")
      .eq("email", user.email)
      .maybeSingle();
    tenantId = profileByEmail?.tenant_id || "";
  }

  const [{ data: tenant }, { data: leads }] = await Promise.all([
    tenantId
      ? supabase
          .from("tenants")
          .select("theme_mode, brand_color")
          .eq("id", tenantId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    tenantId
      ? supabase
          .from("leads")
          .select("*")
          .eq("tenant_id", tenantId)
          .in("status", ["Active Offers", "Fav Offers", "Closed Deals"])
          .order("created_at", { ascending: false })
      : supabase
          .from("leads")
          .select("*")
          .in("status", ["Active Offers", "Fav Offers", "Closed Deals"])
          .order("created_at", { ascending: false }),
  ]);

  const isLight = tenant?.theme_mode === "light";
  const cardSurface = isLight
    ? "bg-white border-slate-200 text-slate-900 shadow-xs"
    : "bg-[#24282B] border-gray-800 text-white";
  const mutedText = isLight ? "text-slate-500" : "text-gray-400";

  const deals = (leads || []).map((d) => ({
    ...d,
    status: d.status === "Fav Offers" ? "Active Offers" : d.status,
  }));

  const closedVolume = deals
    .filter((d) => d.status === "Closed Deals")
    .reduce((sum, d) => sum + Number(d.estimated_value || 0), 0);

  const pendingVolume = deals
    .filter((d) => d.status === "Active Offers")
    .reduce((sum, d) => sum + Number(d.estimated_value || 0), 0);

  return (
    <AppShell
      userEmail={user.email || ""}
      searchPlaceholder="Deals & Active Offers..."
    >
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">Deals &amp; Closing Pipeline</h1>
        <p className={`text-sm ${mutedText}`}>
          Track active offers and closed transaction volume
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <div className={`p-6 rounded-xl border ${cardSurface}`}>
          <div className={`text-sm mb-1 ${mutedText}`}>Closed Volume</div>
          <div className="text-3xl font-bold text-emerald-500">
            ${closedVolume.toLocaleString()}
          </div>
        </div>
        <div className={`p-6 rounded-xl border ${cardSurface}`}>
          <div className={`text-sm mb-1 ${mutedText}`}>Active Offers Volume</div>
          <div className="text-3xl font-bold text-amber-500">
            ${pendingVolume.toLocaleString()}
          </div>
        </div>
        <div className={`p-6 rounded-xl border ${cardSurface}`}>
          <div className={`text-sm mb-1 ${mutedText}`}>
            Total Active &amp; Closed Deals
          </div>
          <div className="text-3xl font-bold">{deals.length}</div>
        </div>
      </div>

      <div className={`rounded-xl border overflow-x-auto ${cardSurface}`}>
        <table className="w-full text-left border-collapse">
          <thead>
            <tr
              className={`border-b text-xs uppercase ${
                isLight
                  ? "border-slate-200 text-slate-500"
                  : "border-gray-800 text-gray-400"
              }`}
            >
              <th className="py-3.5 px-6">Client</th>
              <th className="py-3.5 px-6">Deal Value</th>
              <th className="py-3.5 px-6">Assigned Agent</th>
              <th className="py-3.5 px-6">Stage</th>
              <th className="py-3.5 px-6">Tag</th>
            </tr>
          </thead>
          <tbody
            className={`divide-y text-sm ${
              isLight ? "divide-slate-100" : "divide-gray-800"
            }`}
          >
            {deals.length === 0 ? (
              <tr>
                <td colSpan={5} className={`py-10 text-center ${mutedText}`}>
                  No active offers or closed deals yet. Move a lead to{" "}
                  <strong>Active Offers</strong> or <strong>Closed Deals</strong>{" "}
                  on the Leads page to track it here.
                </td>
              </tr>
            ) : (
              deals.map((deal) => (
                <tr
                  key={deal.id}
                  className={
                    isLight
                      ? "hover:bg-slate-50 transition-colors"
                      : "hover:bg-[#2A2E32]/60 transition-colors"
                  }
                >
                  <td className="py-4 px-6 font-medium">
                    {deal.full_name || deal.name || "Unnamed Client"}
                  </td>
                  <td className="py-4 px-6 text-emerald-500 font-semibold">
                    ${Number(deal.estimated_value || 0).toLocaleString()}
                  </td>
                  <td className={`py-4 px-6 text-xs ${mutedText}`}>
                    {deal.assigned_agent_email
                      ? deal.assigned_agent_email.split("@")[0]
                      : "Unassigned"}
                  </td>
                  <td className="py-4 px-6">
                    <span
                      className={`text-xs font-medium px-2.5 py-1 rounded ${
                        deal.status === "Closed Deals"
                          ? "bg-emerald-500/15 text-emerald-500"
                          : "bg-amber-500/15 text-amber-500"
                      }`}
                    >
                      {deal.status}
                    </span>
                  </td>
                  <td className={`py-4 px-6 ${mutedText}`}>
                    {deal.tag || "—"}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
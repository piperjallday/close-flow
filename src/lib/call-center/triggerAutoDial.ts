export async function triggerAutoDial({
  origin,
  tenantId,
  leadIds,
  sessionName,
  userEmail = "",
  simulate = false,
}: {
  origin: string;
  tenantId: string;
  leadIds: string[];
  sessionName: string;
  userEmail?: string;
  simulate?: boolean;
}) {
  if (!tenantId || !leadIds.length) return null;

  try {
    const res = await fetch(`${origin}/api/call-center/dial`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tenantId,
        leadIds,
        sessionName,
        userEmail,
        simulate,
      }),
    });
    return await res.json();
  } catch (err) {
    console.error("Auto-dial trigger failed:", err);
    return null;
  }
}
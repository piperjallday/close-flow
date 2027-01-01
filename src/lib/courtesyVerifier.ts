import { isSameBrokerage } from "@/lib/socialFormatting";
import { recordActivityLog } from "@/lib/activityLogger";

const DESKTOP_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

function detectInactiveListingStatus(html: string): string | null {
  const sample = String(html || "").slice(0, 180000);
  if (!sample || sample.length < 400) return null;

  // Ignore captcha/bot-block pages so we NEVER falsely delete an active listing
  if (/verify you are human|captcha|access denied|px-captcha|enable javascript/i.test(sample)) {
    return null;
  }

  // 1. Check structured JSON / meta status fields (Zillow, Redfin, Homes.com, Realtor, MLS IDX)
  const jsonStatusPatterns: Array<{ re: RegExp; label: string }> = [
    { re: /"(?:homeStatus|listingStatus|mlsStatus|status|propertyStatus)"\s*:\s*"(?:PENDING|UNDER[_\s-]?CONTRACT|CONTINGENT|ACCEPTING[_\s-]?BACKUPS|SOLD|CLOSED|OFF[_\s-]?MARKET)"/i, label: "Under Contract / Pending / Off-Market" },
    { re: /"availability"\s*:\s*"https?:\/\/schema\.org\/(?:SoldOut|OutOfStock|Discontinued)"/i, label: "Off-Market / Sold" },
    { re: /<title[^>]*>[^<]*\b(?:Pending|Under Contract|Contingent|Sold|Off Market)\b[^<]*<\/title>/i, label: "Pending / Under Contract / Sold" },
    { re: /<meta[^>]+property=["']og:title["'][^>]+content=["'][^"']*\b(?:Pending|Under Contract|Contingent|Sold|Off Market)\b[^"']*["']/i, label: "Pending / Under Contract / Sold" },
  ];

  for (const pat of jsonStatusPatterns) {
    if (pat.re.test(sample)) return pat.label;
  }

  return null;
}

export async function runDailyCourtesyListingCheck(params: {
  supabase: any;
  force?: boolean;
}): Promise<{
  checked: number;
  removed: Array<{ id: string; address: string; reason: string }>;
  scrubbedOwnOffice: number;
}> {
  const { supabase, force = false } = params;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const ONE_DAY_MS = 23 * 60 * 60 * 1000;

  const [{ data: tenants }, { data: listings }] = await Promise.all([
    supabase.from("tenants").select("id, name, brokerage"),
    supabase
      .from("listings")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(300),
  ]);

  const tenantBrokMap = new Map<string, string>();
  for (const t of tenants || []) {
    tenantBrokMap.set(t.id, String(t.brokerage || t.name || "").trim());
  }

  let checked = 0;
  let scrubbedOwnOffice = 0;
  const removed: Array<{ id: string; address: string; reason: string }> = [];

  for (const listing of listings || []) {
    const ownBrok = tenantBrokMap.get(listing.tenant_id) || "";
    const courtesyVal = String(
      listing.courtesy_of ||
        listing.listing_courtesy_of ||
        listing.listing_brokerage ||
        ""
    ).trim();

    // A) Scrub same-office courtesy_of tags (e.g., RE/MAX Specialists listing shouldn't say "Listing courtesy of REMAX Specialists")
    if (courtesyVal && ownBrok && isSameBrokerage(courtesyVal, ownBrok)) {
      await supabase
        .from("listings")
        .update({
          ...(listing.courtesy_of !== undefined ? { courtesy_of: null } : {}),
          ...(listing.is_courtesy !== undefined ? { is_courtesy: false } : {}),
        })
        .eq("id", listing.id)
        .then(() => {}, () => {});
      scrubbedOwnOffice++;
      continue;
    }

    const isCourtesy =
      Boolean(listing.is_courtesy) ||
      Boolean(listing.is_courtesy_listing) ||
      Boolean(courtesyVal) ||
      /\/courtesy_/i.test(String(listing.image_url || "")) ||
      /listing courtesy of/i.test(String(listing.description || ""));

    if (!isCourtesy) continue;

    // If manually marked Under Contract / Pending / Sold, remove immediately from active courtesy inventory
    if (/\b(under\s*contract|pending|contingent|sold|closed|off\s*market)\b/i.test(String(listing.status || ""))) {
      await supabase
        .from("social_posts")
        .update({ status: "cancelled_under_contract" })
        .eq("listing_id", listing.id)
        .in("status", ["scheduled", "scheduled_direct", "queued"]);
      await supabase.from("listings").delete().eq("id", listing.id);
      removed.push({
        id: listing.id,
        address: listing.address || "Courtesy Listing",
        reason: `Status changed to ${listing.status}`,
      });
      continue;
    }

    // Throttle remote source checks to once every 24 hours per courtesy listing
    const qd = (listing.qualification_data || {}) as Record<string, any>;
    const lastCheckedIso = qd.courtesy_last_verified_at || listing.courtesy_last_verified_at;
    if (!force && lastCheckedIso) {
      const elapsed = nowMs - new Date(lastCheckedIso).getTime();
      if (Number.isFinite(elapsed) && elapsed < ONE_DAY_MS) {
        continue;
      }
    }

    const sourceUrl = String(
      listing.source_url ||
        listing.listing_url ||
        listing.zillow_url ||
        listing.external_url ||
        qd.source_url ||
        qd.listing_url ||
        qd.zillow_url ||
        ""
    ).trim();

    if (!/^https?:\/\//i.test(sourceUrl)) continue;

    checked++;
    let inactiveReason: string | null = null;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      const res = await fetch(sourceUrl, {
        headers: {
          "User-Agent": DESKTOP_UA,
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
        redirect: "follow",
        signal: controller.signal,
        cache: "no-store",
      }).finally(() => clearTimeout(timer));

      if (res.status === 404 || res.status === 410) {
        inactiveReason = "Source listing removed (404/410)";
      } else if (res.ok) {
        const html = await res.text();
        inactiveReason = detectInactiveListingStatus(html);
      }
    } catch {
      // Network timeout -> keep listing active and retry next cycle
    }

    if (inactiveReason) {
      // Cancel any queued social posts & remove courtesy listing so it is no longer promoted!
      await supabase
        .from("social_posts")
        .update({ status: "cancelled_under_contract" })
        .eq("listing_id", listing.id)
        .in("status", ["scheduled", "scheduled_direct", "queued"]);

      await supabase.from("listings").delete().eq("id", listing.id);

      await recordActivityLog({
        tenantId: listing.tenant_id,
        category: "listing_sync" as any,
        title: `Courtesy Listing Removed: ${listing.address || "Property"}`,
        detail: `Daily source verification detected "${inactiveReason}" at ${sourceUrl}. Automatically removed from active listings & stopped promotion.`,
        href: "/listings",
      }).catch(() => {});

      removed.push({
        id: listing.id,
        address: listing.address || "Courtesy Listing",
        reason: inactiveReason,
      });
    } else if (listing.qualification_data !== undefined) {
      await supabase
        .from("listings")
        .update({
          qualification_data: {
            ...qd,
            courtesy_last_verified_at: nowIso,
          },
        })
        .eq("id", listing.id)
        .then(() => {}, () => {});
    }
  }

  return { checked, removed, scrubbedOwnOffice };
}
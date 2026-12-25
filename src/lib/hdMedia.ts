export function upgradeToHdUrl(rawUrl?: string | null): string {
  const clean = String(rawUrl || "").trim();
  if (!clean) return "";

  // 1. Realtor.com (rdcpix.com) thumbnails -> 1920x1440 HD
  if (/rdcpix\.com/i.test(clean)) {
    return clean
      .replace(/od-w\d+_h\d+(_x\d+)?/i, "od-w1920_h1440_x2")
      .replace(/(-m\d+)s\.jpg$/i, "$1od-w1920_h1440_x2.webp");
  }

  // 2. Zillow (zillowstatic.com) thumbnails -> 1536px HD
  if (/zillowstatic\.com/i.test(clean)) {
    return clean
      .replace(/-(cc_ft_\d+|p_[a-f])\.(jpg|webp|png)/i, "-cc_ft_1536.$2");
  }

  // 3. Supabase Storage / CDN resize params -> full original object
  try {
    const u = new URL(clean);
    if (u.pathname.includes("/storage/v1/render/image/public/")) {
      u.pathname = u.pathname.replace(
        "/storage/v1/render/image/public/",
        "/storage/v1/object/public/"
      );
      u.search = "";
      return u.toString();
    }
    if (u.searchParams.has("width") && Number(u.searchParams.get("width")) < 1200) {
      u.searchParams.delete("width");
      u.searchParams.delete("height");
      u.searchParams.delete("quality");
      u.searchParams.delete("resize");
    }
    return u.toString();
  } catch {
    return clean;
  }
}

export function formatDisplayPhone(raw?: string | null): string {
  const str = String(raw || "").trim();
  if (!str) return "";
  const digits = str.replace(/\D/g, "");
  const d10 =
    digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (d10.length === 10) {
    return `(${d10.slice(0, 3)}) ${d10.slice(3, 6)}-${d10.slice(6)}`;
  }
  return str;
}
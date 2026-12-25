"use client";

import Link from "next/link";
import {
  BedDouble,
  Bath,
  Maximize2,
  ArrowUpRight,
  Film,
  Building2,
  MapPin,
} from "lucide-react";

export interface PublicShowcaseListing {
  id: string;
  slug?: string | null;
  address: string;
  price?: number | null;
  beds?: number | null;
  baths?: number | null;
  sqft?: number | null;
  status?: string | null;
  tag?: string | null;
  image_url?: string | null;
  image_urls?: string[] | null;
  video_walkthrough_url?: string | null;
  is_borrowed?: boolean | null;
  courtesy_of?: string | null;
}

function getStatusBadgeStyle(status?: string | null) {
  const s = String(status || "For Sale").trim();
  if (/sold/i.test(s)) {
    return "bg-rose-600/95 text-white border-rose-400/40";
  }
  if (/contract|pending/i.test(s)) {
    return "bg-amber-500/95 text-slate-950 border-amber-300/50";
  }
  if (/coming soon/i.test(s)) {
    return "bg-purple-600/95 text-white border-purple-400/40";
  }
  if (/reduced|cut|improved/i.test(s)) {
    return "bg-emerald-600/95 text-white border-emerald-400/40";
  }
  return "bg-blue-600/95 text-white border-blue-400/40";
}

export default function MoreAvailableListingsGrid({
  listings,
  currentListingId,
  brandColor = "#2563eb",
  agentName,
  brokerageName,
  heading = "Explore More Available Homes",
  subheading = "Click any property below to view full interior photos, pricing details, and tour availability.",
}: {
  listings: PublicShowcaseListing[];
  currentListingId?: string | null;
  brandColor?: string;
  agentName?: string;
  brokerageName?: string;
  heading?: string;
  subheading?: string;
}) {
  const visible = (listings || [])
    .filter((item) => item && item.id !== currentListingId)
    .slice(0, 9);

  if (visible.length === 0) return null;

  return (
    <section className="w-full py-12 px-4 sm:px-6 lg:px-8 border-t border-slate-200/80 dark:border-gray-800 bg-slate-50/70 dark:bg-[#111315]">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <span
              style={{ color: brandColor }}
              className="text-xs font-bold uppercase tracking-wider"
            >
              {brokerageName || agentName
                ? `Featured Portfolio • ${[agentName, brokerageName]
                    .filter(Boolean)
                    .join(" • ")}`
                : "Featured Portfolio"}
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white mt-1">
              {heading}
            </h2>
            <p className="text-sm text-slate-600 dark:text-gray-400 mt-1">
              {subheading}
            </p>
          </div>
          <span className="text-xs font-semibold px-3 py-1.5 rounded-full bg-white dark:bg-[#1A1D1F] border border-slate-200 dark:border-gray-800 text-slate-700 dark:text-gray-300 shadow-2xs">
            {visible.length} Active{" "}
            {visible.length === 1 ? "Property" : "Properties"}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {visible.map((item) => {
            const heroImg =
              item.image_url ||
              (Array.isArray(item.image_urls) ? item.image_urls[0] : "") ||
              "";
            const href = `/p/${item.slug || item.id}`;
            const priceLabel =
              Number(item.price) > 0
                ? `$${Number(item.price).toLocaleString()}`
                : "Request Price";
            const statusLabel = item.status || item.tag || "For Sale";
            const hasVideo = Boolean(
              item.video_walkthrough_url &&
                String(item.video_walkthrough_url).trim()
            );
            const parts = String(item.address || "").split(",");
            const street = parts[0]?.trim() || item.address;
            const cityState = parts.slice(1).join(",").trim();

            return (
              <Link
                key={item.id}
                href={href}
                className="group bg-white dark:bg-[#1A1D1F] border border-slate-200/90 dark:border-gray-800 rounded-2xl overflow-hidden shadow-sm hover:shadow-xl hover:-translate-y-0.5 transition-all duration-200 flex flex-col justify-between"
              >
                <div>
                  {/* Hero Photo + Price & Status Pills */}
                  <div className="relative aspect-[16/10] bg-slate-900 overflow-hidden">
                    {heroImg ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={heroImg}
                        alt={item.address}
                        decoding="async"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-slate-500">
                        <Building2 size={30} />
                        <span className="text-xs mt-1">Photo Coming Soon</span>
                      </div>
                    )}

                    <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/10 to-transparent pointer-events-none" />

                    {/* Top-Left Price Pill */}
                    <span className="absolute top-3 left-3 px-3 py-1 rounded-lg bg-slate-950/85 backdrop-blur-md text-white text-sm font-extrabold tracking-tight border border-white/15 shadow">
                      {priceLabel}
                    </span>

                    {/* Top-Right Status Pill */}
                    <span
                      className={`absolute top-3 right-3 px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase tracking-wide border shadow ${getStatusBadgeStyle(
                        statusLabel
                      )}`}
                    >
                      {statusLabel}
                    </span>

                    {hasVideo && (
                      <span className="absolute bottom-3 left-3 px-2.5 py-1 rounded-md bg-sky-600/90 text-white text-[10px] font-bold inline-flex items-center gap-1 shadow">
                        <Film size={11} />
                        <span>Virtual Tour</span>
                      </span>
                    )}

                    <span className="absolute bottom-3 right-3 w-8 h-8 rounded-full bg-white/95 text-slate-900 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow">
                      <ArrowUpRight size={16} />
                    </span>
                  </div>

                  {/* Address & Courtesy Credit */}
                  <div className="p-4 pb-3 space-y-1.5">
                    <h3 className="font-bold text-base text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-sky-400 transition-colors truncate">
                      {street}
                    </h3>
                    {cityState && (
                      <div className="text-xs text-slate-500 dark:text-gray-400 flex items-center gap-1 truncate">
                        <MapPin size={12} className="shrink-0" />
                        <span className="truncate">{cityState}</span>
                      </div>
                    )}
                    {item.is_borrowed && item.courtesy_of && (
                      <p className="text-[11px] text-amber-700 dark:text-amber-300/90 truncate pt-0.5">
                        Listing courtesy of {item.courtesy_of}
                      </p>
                    )}
                  </div>
                </div>

                {/* Specs Footer */}
                <div className="px-4 py-3 border-t border-slate-100 dark:border-gray-800/90 bg-slate-50/70 dark:bg-[#15181A] flex items-center justify-between text-xs text-slate-600 dark:text-gray-300 font-medium">
                  <div className="flex items-center gap-3.5">
                    {Number(item.beds) > 0 && (
                      <span className="inline-flex items-center gap-1">
                        <BedDouble size={14} className="text-slate-400" />
                        <span>{item.beds} Beds</span>
                      </span>
                    )}
                    {Number(item.baths) > 0 && (
                      <span className="inline-flex items-center gap-1">
                        <Bath size={14} className="text-slate-400" />
                        <span>{item.baths} Baths</span>
                      </span>
                    )}
                    {Number(item.sqft) > 0 && (
                      <span className="inline-flex items-center gap-1">
                        <Maximize2 size={13} className="text-slate-400" />
                        <span>{Number(item.sqft).toLocaleString()} SqFt</span>
                      </span>
                    )}
                  </div>
                  <span
                    style={{ color: brandColor }}
                    className="text-[11px] font-bold group-hover:underline shrink-0"
                  >
                    View Photos →
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
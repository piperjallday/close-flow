import React from "react";

interface OperReachLogoProps {
  size?: "sm" | "md" | "lg" | "hero";
  showSubtext?: boolean;
  forceWhiteText?: boolean;
}

export default function OperReachLogo({
  size = "md",
  showSubtext = false,
  forceWhiteText = false,
}: OperReachLogoProps) {
  if (size === "hero") {
    return (
      <div
        style={{
          background: "linear-gradient(145deg, #0D1529 0%, #070C18 100%)",
          borderColor: "rgba(255,255,255,0.09)",
        }}
        className="mx-auto w-28 h-28 rounded-2xl border shadow-2xl flex flex-col items-center justify-center p-3 select-none"
      >
        <svg
          viewBox="0 0 64 46"
          className="w-14 h-11 mb-1"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="operRoofHero" x1="8" y1="6" x2="56" y2="42" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FF7A45" />
              <stop offset="55%" stopColor="#F43F5E" />
              <stop offset="100%" stopColor="#E11D48" />
            </linearGradient>
          </defs>
          {/* Signal / Reach Arcs echoing out from the roof peak */}
          <path
            d="M23 11C28 6.5 36 6.5 41 11"
            stroke="#FF7A45"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <path
            d="M17.5 6.5C25.5 0 38.5 0 46.5 6.5"
            stroke="#F43F5E"
            strokeOpacity="0.65"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          {/* OperDeal-style Precision Roofline */}
          <path
            d="M10 32L32 14L54 32H46.5L32 20.2L17.5 32H10Z"
            fill="url(#operRoofHero)"
          />
          {/* Inner Architectural Window / Chimney Accent */}
          <rect x="28.5" y="26.5" width="3" height="3" rx="0.6" fill="#FF7A45" />
          <rect x="32.5" y="26.5" width="3" height="3" rx="0.6" fill="#FF7A45" />
          <rect x="28.5" y="30.5" width="3" height="3" rx="0.6" fill="#F43F5E" />
          <rect x="32.5" y="30.5" width="3" height="3" rx="0.6" fill="#F43F5E" />
        </svg>
        <div
          style={{ color: "#FFFFFF" }}
          className="text-sm font-extrabold tracking-tight leading-none"
        >
          <span>Oper</span>
          <span style={{ color: "#FF6B4A" }}>Reach</span>
        </div>
      </div>
    );
  }

  const iconBoxSize =
    size === "sm" ? "w-8 h-8" : size === "lg" ? "w-11 h-11" : "w-9 h-9";
  const svgSize =
    size === "sm" ? "w-5 h-5" : size === "lg" ? "w-7 h-7" : "w-6 h-6";
  const textSize =
    size === "sm" ? "text-base" : size === "lg" ? "text-xl" : "text-lg";

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        style={{
          background: "linear-gradient(145deg, #111A30 0%, #090E1C 100%)",
          borderColor: "rgba(255,255,255,0.12)",
        }}
        className={`${iconBoxSize} rounded-xl border flex items-center justify-center shrink-0 shadow-md`}
      >
        <svg
          viewBox="0 0 48 40"
          className={svgSize}
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="operRoofInline" x1="6" y1="6" x2="42" y2="34" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FF7A45" />
              <stop offset="60%" stopColor="#F43F5E" />
              <stop offset="100%" stopColor="#E11D48" />
            </linearGradient>
          </defs>
          <path
            d="M16.5 9.5C20.8 6 27.2 6 31.5 9.5"
            stroke="#FF7A45"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <path
            d="M6 28.5L24 13.5L42 28.5H35.8L24 18.8L12.2 28.5H6Z"
            fill="url(#operRoofInline)"
          />
          <rect x="21" y="23.5" width="2.5" height="2.5" rx="0.5" fill="#FF7A45" />
          <rect x="24.5" y="23.5" width="2.5" height="2.5" rx="0.5" fill="#FF7A45" />
          <rect x="21" y="27" width="2.5" height="2.5" rx="0.5" fill="#F43F5E" />
          <rect x="24.5" y="27" width="2.5" height="2.5" rx="0.5" fill="#F43F5E" />
        </svg>
      </div>

      <div className="flex flex-col leading-none">
        <span
          style={forceWhiteText ? { color: "#FFFFFF" } : undefined}
          className={`${textSize} font-extrabold tracking-tight`}
        >
          <span>Oper</span>
          <span style={{ color: "#F43F5E" }}>Reach</span>
        </span>
        {showSubtext && (
          <span
            style={forceWhiteText ? { color: "#94A3B8" } : undefined}
            className="text-[10px] font-medium tracking-wider uppercase mt-0.5 text-slate-400"
          >
            Guerrido Labs
          </span>
        )}
      </div>
    </div>
  );
}
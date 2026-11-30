"use client";

interface OperReachLogoProps {
  size?: "sm" | "md" | "lg";
  showSubtext?: boolean;
  className?: string;
}

export default function OperReachLogo({
  size = "md",
  showSubtext = true,
  className = "",
}: OperReachLogoProps) {
  const iconDims =
    size === "sm" ? 28 : size === "lg" ? 44 : 36;
  const wordmarkClass =
    size === "sm"
      ? "text-base"
      : size === "lg"
      ? "text-2xl"
      : "text-lg";

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={iconDims}
        height={iconDims}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="operreachRoofGrad" x1="8" y1="8" x2="56" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FF7A00" />
            <stop offset="55%" stopColor="#F94800" />
            <stop offset="100%" stopColor="#D91E00" />
          </linearGradient>
        </defs>

        {/* Pitched roof apex + chimney */}
        <path
          d="M10 34L32 10L54 34H46.5L32 18L17.5 34H10Z"
          fill="url(#operreachRoofGrad)"
        />
        <rect
          x="42"
          y="12"
          width="7"
          height="11"
          rx="1"
          fill="url(#operreachRoofGrad)"
        />

        {/* Lower arch / reach curve */}
        <path
          d="M12 48C12 37.5 20.5 29 31 29C35.8 29 40.2 30.8 43.5 33.8L38.8 38.5C36.8 36.6 34.1 35.5 31 35.5C24.2 35.5 18.8 40.8 18.5 47.5L12 48Z"
          fill="url(#operreachRoofGrad)"
        />

        {/* Inner diamond accent */}
        <rect
          x="33.5"
          y="25.5"
          width="8.5"
          height="8.5"
          rx="1.5"
          transform="rotate(45 33.5 25.5)"
          fill="url(#operreachRoofGrad)"
        />
      </svg>

      <div className="leading-none">
        <div className={`${wordmarkClass} font-extrabold tracking-tight flex items-baseline`}>
          <span className="text-white">Oper</span>
          <span className="text-[#FF5A00]">Reach</span>
        </div>
        {showSubtext && (
          <div className="text-[9px] font-semibold tracking-[0.14em] text-gray-400 uppercase mt-1">
            REAL ESTATE SOFTWARE
          </div>
        )}
      </div>
    </div>
  );
}
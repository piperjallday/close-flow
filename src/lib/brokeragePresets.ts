export interface BrokeragePreset {
  id: string;
  name: string;
  primaryColor: string;
  accentColor: string;
  tagline: string;
}

export const BROKERAGE_PRESETS: BrokeragePreset[] = [
  { id: "remax", name: "RE/MAX", primaryColor: "#DC1C2E", accentColor: "#003DA5", tagline: "Above the Crowd" },
  { id: "kw", name: "Keller Williams", primaryColor: "#B40101", accentColor: "#1F2937", tagline: "Where Entrepreneurs Thrive" },
  { id: "coldwell", name: "Coldwell Banker", primaryColor: "#012169", accentColor: "#0072CE", tagline: "Guiding You Home" },
  { id: "c21", name: "Century 21", primaryColor: "#BEAF87", accentColor: "#252526", tagline: "Relentless" },
  { id: "exp", name: "eXp Realty", primaryColor: "#1B4C98", accentColor: "#F47920", tagline: "The Cloud Brokerage" },
  { id: "compass", name: "Compass", primaryColor: "#000000", accentColor: "#4B5563", tagline: "Find Your Place" },
  { id: "sothebys", name: "Sotheby's International Realty", primaryColor: "#002349", accentColor: "#999999", tagline: "Nothing Compares" },
  { id: "bhhs", name: "Berkshire Hathaway HomeServices", primaryColor: "#552448", accentColor: "#8C6D83", tagline: "Good to Know" },
  { id: "elliman", name: "Douglas Elliman", primaryColor: "#00A3E0", accentColor: "#002B49", tagline: "The Next Move Is Yours" },
  { id: "redfin", name: "Redfin", primaryColor: "#A02021", accentColor: "#333333", tagline: "Redefining Real Estate" },
  { id: "realtyone", name: "Realty ONE Group", primaryColor: "#B1953A", accentColor: "#111111", tagline: "Unlocking Possibilities" },
  { id: "exit", name: "EXIT Realty", primaryColor: "#00829B", accentColor: "#1E293B", tagline: "Focus on Good Health" },
  { id: "bhgre", name: "Better Homes & Gardens Real Estate", primaryColor: "#69923A", accentColor: "#1F2937", tagline: "Expect Better" },
  { id: "engel", name: "Engel & Völkers", primaryColor: "#D11241", accentColor: "#1F2937", tagline: "Private Office" },
  { id: "howardhanna", name: "Howard Hanna", primaryColor: "#006341", accentColor: "#F2A900", tagline: "Home Happens Here" },
  { id: "weichert", name: "Weichert, Realtors", primaryColor: "#FFCC00", accentColor: "#111827", tagline: "People Buy People" },
  { id: "longfoster", name: "Long & Foster", primaryColor: "#002F6C", accentColor: "#C8102E", tagline: "For the Love of Home" },
  { id: "homesmart", name: "HomeSmart", primaryColor: "#E31837", accentColor: "#003087", tagline: "Smart Real Estate" },
  { id: "real", name: "Real Broker", primaryColor: "#0F172A", accentColor: "#38BDF8", tagline: "Work Hard, Be Kind" },
  { id: "lpt", name: "LPT Realty", primaryColor: "#005EB8", accentColor: "#00A859", tagline: "Listing Power Tools" },
  { id: "independent", name: "Independent / Custom Brand", primaryColor: "#22C55E", accentColor: "#0F172A", tagline: "Local Real Estate Experts" },
];

export function matchBrokeragePreset(brokerageName?: string | null): BrokeragePreset {
  const q = String(brokerageName || "").toLowerCase();
  const found = BROKERAGE_PRESETS.find(
    (p) => p.id !== "independent" && q.includes(p.name.toLowerCase().split(" ")[0])
  );
  return found || BROKERAGE_PRESETS[BROKERAGE_PRESETS.length - 1];
}
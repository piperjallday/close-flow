"use client";

import { useEffect, useState } from "react";
import { MapPin, Bed, Bath, Maximize, CheckCircle2, MessageSquare, Phone, ExternalLink, Home } from "lucide-react";

export default function MatchGalleryClient({
  leadId,
  firstName,
  agentName,
  brokerageName,
  agentPhone,
  brandColor,
  zipCodes,
  towns,
  initialConfirmed,
  matches,
}: {
  leadId: string;
  firstName: string;
  agentName: string;
  brokerageName: string;
  agentPhone: string;
  brandColor: string;
  zipCodes: string[];
  towns: string[];
  initialConfirmed: boolean;
  matches: any[];
}) {
  const [confirmed, setConfirmed] = useState(initialConfirmed);
  const [clickedIds, setClickedIds] = useState<Record<string, boolean>>({});
  const [liveMatches, setLiveMatches] = useState<any[]>(matches || []);
  const [liveZips, setLiveZips] = useState<string[]>(zipCodes || []);
  const [liveTowns, setLiveTowns] = useState<string[]>(towns || []);
  const [showAreaEditor, setShowAreaEditor] = useState(false);
  const [cityInput, setCityInput] = useState("");
  const [stateInput, setStateInput] = useState("FL");
  const [zipsInput, setZipsInput] = useState((zipCodes || []).join(", "));
  const [updatingArea, setUpdatingArea] = useState(false);
  const [areaError, setAreaError] = useState("");

  const US_STATES = [
    "AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA","HI","ID","IL","IN","IA",
    "KS","KY","LA","ME","MD","MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ",
    "NM","NY","NC","ND","OH","OK","OR","PA","RI","SC","SD","TN","TX","UT","VT",
    "VA","WA","WV","WI","WY","DC"
  ];

  const handleUpdateArea = async (e: React.FormEvent) => {
    e.preventDefault();
    setUpdatingArea(true);
    setAreaError("");
    try {
      const res = await fetch("/api/drip/update-location", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId,
          city: cityInput.trim(),
          state: stateInput,
          zipCodesRaw: cityInput.trim() ? "" : zipsInput,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAreaError(data.error || "Could not update search area.");
        return;
      }
      setLiveMatches(data.matches || []);
      setLiveZips(data.zipCodes || []);
      setLiveTowns(data.towns || []);
      setZipsInput((data.zipCodes || []).join(", "));
      setConfirmed(true);
      setShowAreaEditor(false);
    } finally {
      setUpdatingArea(false);
    }
  };

  useEffect(() => {
    fetch("/api/drip/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ leadId, eventType: "page_open" }),
    }).catch(() => {});
  }, [leadId]);

  const handleConfirmZips = async () => {
    setConfirmed(true);
    await fetch("/api/drip/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ leadId, eventType: "confirm_zips", confirmZips: true }),
    }).catch(() => {});
  };

  const handlePropertyInterest = async (m: any) => {
    setClickedIds((prev) => ({ ...prev, [m.id]: true }));
    await fetch("/api/drip/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        leadId,
        eventType: "property_interest",
        address: m.address,
        price: m.price,
      }),
    }).catch(() => {});
  };

  return (
    <div className="min-h-screen bg-[#0B0E14] text-white pb-16">
      <header className="border-b border-gray-800 bg-[#12161F] px-4 py-5">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-400">
              Personalized Home Search {firstName ? `for ${firstName}` : ""}
            </p>
            <h1 className="text-xl sm:text-2xl font-bold text-white mt-0.5">
              Homes for Sale in {liveTowns.length > 0 ? liveTowns.join(", ") : `ZIP ${liveZips.join(", ")}`}
            </h1>
            <p className="text-xs text-gray-300 mt-1">
              Prepared by <span className="font-semibold text-white">{agentName}</span> • {brokerageName}
            </p>
          </div>
          {agentPhone && (
            <a
              href={`sms:${agentPhone}`}
              style={{ backgroundColor: brandColor }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold text-white shadow-lg"
            >
              <Phone size={15} />
              <span>Text {agentName.split(" ")[0] || "Us"}</span>
            </a>
          )}
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 pt-6 space-y-6">
        {/* Zip Confirmation Banner */}
        <div className="bg-[#161B26] border border-emerald-500/40 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-white">Target ZIP Codes:</span>
              {liveZips.map((z) => (
                <span
                  key={z}
                  className="px-2.5 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold"
                >
                  {z}
                </span>
              ))}
            </div>
            <p className="text-xs text-gray-300">
              {confirmed
                ? "Your ZIP code watchlist is confirmed! Tap any property below if you want extra photos or condition details."
                : "Do these ZIP codes match the areas you want to watch? Confirm below or reply to our text to add/remove areas."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAreaEditor((v) => !v)}
              className="bg-[#11151E] hover:bg-gray-800 border border-gray-600 text-gray-200 text-xs font-semibold px-3.5 py-2.5 rounded-xl cursor-pointer transition"
            >
              {showAreaEditor ? "Close Area Picker" : "Not Sure on ZIPs? Choose City & State"}
            </button>
            {confirmed ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-4 py-2 rounded-xl">
                <CheckCircle2 size={15} /> Search Area Confirmed
              </span>
            ) : (
              <button
                type="button"
                onClick={handleConfirmZips}
                className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-4 py-2.5 rounded-xl cursor-pointer transition"
              >
                ✓ Confirm These ZIP Codes
              </button>
            )}
          </div>

          {showAreaEditor && (
            <form
              onSubmit={handleUpdateArea}
              className="w-full pt-4 mt-2 border-t border-gray-700/80 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
            >
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-gray-300 mb-1">
                  City Name (anywhere in the US)
                </label>
                <input
                  type="text"
                  value={cityInput}
                  onChange={(e) => setCityInput(e.target.value)}
                  placeholder="e.g. Palatka, Miami, Austin, Dallas"
                  className="w-full bg-[#0E121A] border border-gray-600 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-gray-300 mb-1">
                  State
                </label>
                <select
                  value={stateInput}
                  onChange={(e) => setStateInput(e.target.value)}
                  className="w-full bg-[#0E121A] border border-gray-600 rounded-xl px-3 py-2 text-xs text-white outline-none"
                >
                  {US_STATES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <button
                  type="submit"
                  disabled={updatingArea}
                  className="w-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-4 py-2 rounded-xl cursor-pointer transition disabled:opacity-50"
                >
                  {updatingArea ? "Updating Homes..." : "Update Search Area"}
                </button>
              </div>
              {areaError && (
                <div className="sm:col-span-4 text-xs text-red-400">{areaError}</div>
              )}
            </form>
          )}
        </div>

        {/* Property Grid */}
        {liveMatches.length === 0 ? (
          <div className="bg-[#161B26] border border-gray-800 rounded-2xl p-10 text-center space-y-2">
            <p className="text-base font-semibold text-white">
              Refreshing inventory for ZIPs {liveZips.join(", ")}...
            </p>
            <p className="text-xs text-gray-400">
              Reply to our text message anytime if you want us to widen the price range or add nearby towns!
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {liveMatches.map((m) => {
              const isClicked = Boolean(clickedIds[m.id]);
              return (
                <div
                  key={m.id}
                  className="bg-[#161B26] border border-gray-800 rounded-2xl overflow-hidden flex flex-col justify-between shadow-lg"
                >
                  <div>
                    <a
                      href={m.listingUrl || `https://www.google.com/search?q=${encodeURIComponent(m.address || "")}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block relative h-52 bg-gradient-to-br from-slate-800 to-slate-900 group overflow-hidden"
                    >
                      {m.imageUrl ? (
                        <img
                          src={m.imageUrl}
                          alt={m.street}
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).style.display = "none";
                          }}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-xs text-gray-400">
                          <Home size={24} className="text-gray-500" />
                          <span>Click to View Listing Photos</span>
                        </div>
                      )}
                      <div className="absolute top-3 left-3 bg-black/80 backdrop-blur-xs px-3 py-1 rounded-lg text-base font-extrabold text-white">
                        ${Number(m.price || 0).toLocaleString()}
                      </div>
                      {m.zipCode && (
                        <div className="absolute top-3 right-3 bg-emerald-600/90 px-2.5 py-0.5 rounded-md text-[11px] font-bold text-white">
                          ZIP {m.zipCode}
                        </div>
                      )}
                    </a>

                    <div className="p-4 space-y-2.5">
                      <a
                        href={m.listingUrl || `https://www.google.com/search?q=${encodeURIComponent(m.address || "")}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-start gap-1.5 text-sm font-semibold text-white hover:text-emerald-300 transition-colors"
                      >
                        <MapPin size={15} className="text-emerald-400 shrink-0 mt-0.5" />
                        <span>{m.address}</span>
                        <ExternalLink size={13} className="text-gray-400 shrink-0 mt-0.5 ml-auto" />
                      </a>

                      <div className="flex items-center gap-4 text-xs text-gray-300">
                        {m.beds > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <Bed size={13} className="text-gray-400" /> {m.beds} Beds
                          </span>
                        )}
                        {m.baths > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <Bath size={13} className="text-gray-400" /> {m.baths} Baths
                          </span>
                        )}
                        {m.sqft > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <Maximize size={13} className="text-gray-400" />{" "}
                            {Number(m.sqft).toLocaleString()} SqFt
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="px-4 pb-4">
                    <button
                      type="button"
                      onClick={() => handlePropertyInterest(m)}
                      className={`w-full py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                        isClicked
                          ? "bg-emerald-500/20 border border-emerald-500/40 text-emerald-300"
                          : "bg-white text-gray-950 hover:bg-gray-200"
                      }`}
                    >
                      {isClicked ? (
                        <>
                          <CheckCircle2 size={14} />
                          <span>Sent! We&apos;ll Text You Full Details</span>
                        </>
                      ) : (
                        <>
                          <MessageSquare size={14} />
                          <span>Send Me More Pictures &amp; Info on This One</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
"use client";

import React, { useEffect, useState } from "react";
import { Clock, CheckCircle2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { formatHour12, OutreachHoursConfig } from "@/lib/complianceSchedule";

interface Props {
  tenantId: string;
  isAdmin: boolean;
  themeMode?: string;
  brandColor?: string;
}

const HOUR_OPTIONS = Array.from({ length: 14 }, (_, i) => i + 7); // 7 AM .. 8 PM (20)

export default function OutreachHoursCard({
  tenantId,
  isAdmin,
  themeMode = "dark",
  brandColor = "#0EA5E9",
}: Props) {
  const supabase = createClient();
  const isLight = themeMode === "light";
  const [timeZone, setTimeZone] = useState("America/New_York");
  const [weekdayStartHour, setWeekdayStartHour] = useState(9);
  const [weekdayEndHour, setWeekdayEndHour] = useState(19);
  const [allowSunday, setAllowSunday] = useState(true);
  const [sundayStartHour, setSundayStartHour] = useState(11);
  const [sundayEndHour, setSundayEndHour] = useState(18);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");

  useEffect(() => {
    if (!tenantId) return;
    supabase
      .from("tenants")
      .select("timezone, mainline_config")
      .eq("id", tenantId)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) return;
        const hrs: OutreachHoursConfig = data.mainline_config?.outreach_hours || {};
        setTimeZone(hrs.timeZone || data.timezone || "America/New_York");
        if (typeof hrs.weekdayStartHour === "number") setWeekdayStartHour(hrs.weekdayStartHour);
        if (typeof hrs.weekdayEndHour === "number") setWeekdayEndHour(hrs.weekdayEndHour);
        if (hrs.allowSunday !== undefined) setAllowSunday(Boolean(hrs.allowSunday));
        if (typeof hrs.sundayStartHour === "number") setSundayStartHour(hrs.sundayStartHour);
        if (typeof hrs.sundayEndHour === "number") setSundayEndHour(hrs.sundayEndHour);
      });
  }, [tenantId, supabase]);

  const handleSave = async () => {
    if (!tenantId || !isAdmin) return;
    setSaving(true);
    setSavedMsg("");
    try {
      const { data: existing } = await supabase
        .from("tenants")
        .select("mainline_config")
        .eq("id", tenantId)
        .maybeSingle();

      const safeEnd = Math.max(weekdayStartHour + 1, weekdayEndHour);
      const safeSunEnd = Math.max(sundayStartHour + 1, sundayEndHour);

      const nextCfg = {
        ...(existing?.mainline_config || {}),
        outreach_hours: {
          timeZone,
          weekdayStartHour,
          weekdayEndHour: safeEnd,
          allowSunday,
          sundayStartHour,
          sundayEndHour: safeSunEnd,
        },
      };

      await supabase
        .from("tenants")
        .update({ timezone: timeZone, mainline_config: nextCfg })
        .eq("id", tenantId);

      setWeekdayEndHour(safeEnd);
      setSundayEndHour(safeSunEnd);
      setSavedMsg("AI Call Center & SMS hours saved!");
      setTimeout(() => setSavedMsg(""), 3500);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className={`border rounded-xl p-5 space-y-4 ${
        isLight
          ? "bg-white border-slate-200 text-slate-900"
          : "bg-[#1A1D21] border-gray-800 text-white"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Clock size={17} style={{ color: brandColor }} />
            <h3 className="text-base font-semibold">
              AI Call Center &amp; Automated SMS Working Hours
            </h3>
          </div>
          <p className={`text-xs mt-0.5 ${isLight ? "text-slate-500" : "text-gray-400"}`}>
            Customize when your AI ISA places outbound calls and sends automated drip texts (note: federal/state telemarketing rules typically restrict automated outreach to 8:00 AM – 8:00 PM recipient local time).
          </p>
        </div>
        {savedMsg && (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
            <CheckCircle2 size={14} />
            {savedMsg}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <div>
          <label className="block font-semibold mb-1 text-gray-300">Workspace Timezone</label>
          <select
            disabled={!isAdmin}
            value={timeZone}
            onChange={(e) => setTimeZone(e.target.value)}
            className={`w-full border rounded-lg px-3 py-2 outline-none ${
              isLight ? "bg-slate-50 border-slate-300 text-slate-900" : "bg-[#111315] border-gray-700 text-white"
            }`}
          >
            <option value="America/New_York">Eastern Time (ET)</option>
            <option value="America/Chicago">Central Time (CT)</option>
            <option value="America/Denver">Mountain Time (MT)</option>
            <option value="America/Phoenix">Arizona Time (MST)</option>
            <option value="America/Los_Angeles">Pacific Time (PT)</option>
          </select>
        </div>

        <div>
          <label className="block font-semibold mb-1 text-gray-300">Mon – Sat Start Time</label>
          <select
            disabled={!isAdmin}
            value={weekdayStartHour}
            onChange={(e) => setWeekdayStartHour(Number(e.target.value))}
            className={`w-full border rounded-lg px-3 py-2 outline-none ${
              isLight ? "bg-slate-50 border-slate-300 text-slate-900" : "bg-[#111315] border-gray-700 text-white"
            }`}
          >
            {HOUR_OPTIONS.filter((h) => h <= 18).map((h) => (
              <option key={h} value={h}>
                {formatHour12(h)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block font-semibold mb-1 text-gray-300">Mon – Sat End Time</label>
          <select
            disabled={!isAdmin}
            value={weekdayEndHour}
            onChange={(e) => setWeekdayEndHour(Number(e.target.value))}
            className={`w-full border rounded-lg px-3 py-2 outline-none ${
              isLight ? "bg-slate-50 border-slate-300 text-slate-900" : "bg-[#111315] border-gray-700 text-white"
            }`}
          >
            {HOUR_OPTIONS.filter((h) => h > weekdayStartHour).map((h) => (
              <option key={h} value={h}>
                {formatHour12(h)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end text-xs pt-1">
        <label className="flex items-center gap-2 py-2 cursor-pointer">
          <input
            type="checkbox"
            disabled={!isAdmin}
            checked={allowSunday}
            onChange={(e) => setAllowSunday(e.target.checked)}
          />
          <span className="font-semibold">Allow Sunday AI Calls &amp; Texts</span>
        </label>

        {allowSunday && (
          <>
            <div>
              <label className="block font-semibold mb-1 text-gray-300">Sunday Start Time</label>
              <select
                disabled={!isAdmin}
                value={sundayStartHour}
                onChange={(e) => setSundayStartHour(Number(e.target.value))}
                className={`w-full border rounded-lg px-3 py-2 outline-none ${
                  isLight ? "bg-slate-50 border-slate-300 text-slate-900" : "bg-[#111315] border-gray-700 text-white"
                }`}
              >
                {HOUR_OPTIONS.filter((h) => h <= 18).map((h) => (
                  <option key={h} value={h}>
                    {formatHour12(h)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1 text-gray-300">Sunday End Time</label>
              <select
                disabled={!isAdmin}
                value={sundayEndHour}
                onChange={(e) => setSundayEndHour(Number(e.target.value))}
                className={`w-full border rounded-lg px-3 py-2 outline-none ${
                  isLight ? "bg-slate-50 border-slate-300 text-slate-900" : "bg-[#111315] border-gray-700 text-white"
                }`}
              >
                {HOUR_OPTIONS.filter((h) => h > sundayStartHour).map((h) => (
                  <option key={h} value={h}>
                    {formatHour12(h)}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}
      </div>

      {isAdmin && (
        <div className="flex justify-end pt-1">
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            style={{ backgroundColor: brandColor }}
            className="px-4 py-2 rounded-lg text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {saving ? "Saving Hours..." : "Save Working Hours"}
          </button>
        </div>
      )}
    </div>
  );
}
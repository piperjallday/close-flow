/**
 * Editable Business Hours (defaults to 9:00 AM - 7:00 PM Mon-Sat, 11:00 AM - 6:00 PM Sun)
 * + Major US Holidays Guard for Outbound Calls, SMS & Drips.
 */

export interface OutreachHoursConfig {
  timeZone?: string;
  weekdayStartHour?: number; // 0-23, default 9
  weekdayEndHour?: number;   // 1-24, default 19 (7 PM)
  allowSunday?: boolean;     // default true
  sundayStartHour?: number;  // default 11
  sundayEndHour?: number;    // default 18 (6 PM)
}

export function formatHour12(hour24: number): string {
  const h = ((hour24 % 24) + 24) % 24;
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:00 ${suffix}`;
}

function getZonedParts(date: Date, timeZone = "America/New_York") {
  let safeTz = timeZone || "America/New_York";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: safeTz });
  } catch {
    safeTz = "America/New_York";
  }

  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: safeTz,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    weekday: "short",
    hour: "numeric",
    minute: "numeric",
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }

  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const hour = Number(map.hour === "24" ? 0 : map.hour);
  const minute = Number(map.minute);
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const weekday = weekdayMap[map.weekday] ?? 0;

  return { year, month, day, weekday, hour, minute };
}

function isNthWeekdayOfMonth(
  day: number,
  weekday: number,
  targetWeekday: number,
  nth: number
): boolean {
  if (weekday !== targetWeekday) return false;
  return Math.floor((day - 1) / 7) + 1 === nth;
}

function isLastMondayOfMay(month: number, day: number, weekday: number): boolean {
  return month === 5 && weekday === 1 && day >= 25;
}

export function getMajorUsHolidayName(
  date: Date = new Date(),
  timeZone = "America/New_York"
): string | null {
  const { month, day, weekday } = getZonedParts(date, timeZone);

  if (month === 1 && day === 1) return "New Year's Day";
  if (month === 6 && day === 19) return "Juneteenth";
  if (month === 7 && day === 4) return "Independence Day";
  if (month === 11 && day === 11) return "Veterans Day";
  if (month === 12 && day === 24) return "Christmas Eve";
  if (month === 12 && day === 25) return "Christmas Day";
  if (month === 12 && day === 31) return "New Year's Eve";

  if (month === 1 && isNthWeekdayOfMonth(day, weekday, 1, 3)) {
    return "Martin Luther King Jr. Day";
  }
  if (month === 2 && isNthWeekdayOfMonth(day, weekday, 1, 3)) {
    return "Presidents' Day";
  }
  if (isLastMondayOfMay(month, day, weekday)) {
    return "Memorial Day";
  }
  if (month === 9 && isNthWeekdayOfMonth(day, weekday, 1, 1)) {
    return "Labor Day";
  }
  if (month === 11 && isNthWeekdayOfMonth(day, weekday, 4, 4)) {
    return "Thanksgiving Day";
  }

  return null;
}

function normalizeHours(
  timeZoneOrConfig?: string | OutreachHoursConfig,
  maybeConfig?: OutreachHoursConfig
) {
  const cfg: OutreachHoursConfig =
    typeof timeZoneOrConfig === "object" && timeZoneOrConfig !== null
      ? timeZoneOrConfig
      : maybeConfig || {};
  const tz =
    (typeof timeZoneOrConfig === "string" && timeZoneOrConfig) ||
    cfg.timeZone ||
    "America/New_York";

  const weekdayStart =
    typeof cfg.weekdayStartHour === "number" ? cfg.weekdayStartHour : 9;
  const weekdayEnd =
    typeof cfg.weekdayEndHour === "number" ? cfg.weekdayEndHour : 19;
  const allowSunday = cfg.allowSunday !== undefined ? Boolean(cfg.allowSunday) : true;
  const sundayStart =
    typeof cfg.sundayStartHour === "number" ? cfg.sundayStartHour : 11;
  const sundayEnd =
    typeof cfg.sundayEndHour === "number" ? cfg.sundayEndHour : 18;

  return {
    tz,
    weekdayStart,
    weekdayEnd: Math.max(weekdayStart + 1, weekdayEnd),
    allowSunday,
    sundayStart,
    sundayEnd: Math.max(sundayStart + 1, sundayEnd),
  };
}

export function canContactLeadNow(
  date: Date = new Date(),
  timeZoneOrConfig: string | OutreachHoursConfig = "America/New_York",
  maybeConfig?: OutreachHoursConfig
): { allowed: boolean; reason?: string } {
  const h = normalizeHours(timeZoneOrConfig, maybeConfig);
  const holiday = getMajorUsHolidayName(date, h.tz);
  if (holiday) {
    return { allowed: false, reason: `Paused for ${holiday}` };
  }

  const { weekday, hour } = getZonedParts(date, h.tz);
  if (weekday === 0 && !h.allowSunday) {
    return {
      allowed: false,
      reason: `Sunday outreach paused (Active Mon–Sat ${formatHour12(h.weekdayStart)} – ${formatHour12(h.weekdayEnd)})`,
    };
  }

  const startHour = weekday === 0 ? h.sundayStart : h.weekdayStart;
  const endHour = weekday === 0 ? h.sundayEnd : h.weekdayEnd;

  if (hour < startHour || hour >= endHour) {
    const dayLabel = weekday === 0 ? "Sunday " : "";
    return {
      allowed: false,
      reason: `Outside ${dayLabel}calling/texting hours (${formatHour12(startHour)} – ${formatHour12(endHour)})`,
    };
  }

  return { allowed: true };
}

export function getNextAllowedOutreachIso(
  fromDate: Date = new Date(),
  timeZoneOrConfig: string | OutreachHoursConfig = "America/New_York",
  maybeConfig?: OutreachHoursConfig
): string {
  const probe = new Date(fromDate.getTime());
  const immediate = canContactLeadNow(probe, timeZoneOrConfig, maybeConfig);
  if (immediate.allowed) {
    return probe.toISOString();
  }

  for (let i = 1; i <= 480; i++) {
    const candidate = new Date(fromDate.getTime() + i * 30 * 60 * 1000);
    const check = canContactLeadNow(candidate, timeZoneOrConfig, maybeConfig);
    if (check.allowed) {
      return new Date(candidate.getTime() + 5 * 60 * 1000).toISOString();
    }
  }

  return new Date(fromDate.getTime() + 14 * 60 * 60 * 1000).toISOString();
}
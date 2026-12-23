/**
 * Business Hours (9:00 AM – 7:00 PM America/New_York by default)
 * + Major US Holidays Guard for Outbound Calls, SMS & Drips.
 */

function getZonedParts(date: Date, timeZone = "America/New_York") {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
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
  const month = Number(map.month); // 1-12
  const day = Number(map.day); // 1-31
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

/**
 * Returns the holiday name if `date` falls on a Major US Holiday
 * when real estate cold calls / automated SMS drips should NOT fire.
 */
export function getMajorUsHolidayName(
  date: Date = new Date(),
  timeZone = "America/New_York"
): string | null {
  const { month, day, weekday } = getZonedParts(date, timeZone);

  // Fixed-date major holidays
  if (month === 1 && day === 1) return "New Year's Day";
  if (month === 6 && day === 19) return "Juneteenth";
  if (month === 7 && day === 4) return "Independence Day";
  if (month === 11 && day === 11) return "Veterans Day";
  if (month === 12 && day === 24) return "Christmas Eve";
  if (month === 12 && day === 25) return "Christmas Day";
  if (month === 12 && day === 31) return "New Year's Eve";

  // Floating major US holidays
  // MLK Day: 3rd Monday in January
  if (month === 1 && isNthWeekdayOfMonth(day, weekday, 1, 3)) {
    return "Martin Luther King Jr. Day";
  }
  // Presidents' Day: 3rd Monday in February
  if (month === 2 && isNthWeekdayOfMonth(day, weekday, 1, 3)) {
    return "Presidents' Day";
  }
  // Memorial Day: Last Monday in May
  if (isLastMondayOfMay(month, day, weekday)) {
    return "Memorial Day";
  }
  // Labor Day: 1st Monday in September
  if (month === 9 && isNthWeekdayOfMonth(day, weekday, 1, 1)) {
    return "Labor Day";
  }
  // Thanksgiving Day + Day After Thanksgiving: 4th Thursday (and Friday) in November
  if (month === 11 && isNthWeekdayOfMonth(day, weekday, 4, 4)) {
    return "Thanksgiving Day";
  }

  return null;
}

/**
 * Checks whether automated outbound calls / SMS are allowed right now:
 * - Between 9:00 AM and 7:00 PM local time (Mon-Sat; Sunday starts at 10:00 AM - 6:00 PM)
 * - Not on any Major US Holiday
 */
export function canContactLeadNow(
  date: Date = new Date(),
  timeZone = "America/New_York"
): { allowed: boolean; reason?: string } {
  const holiday = getMajorUsHolidayName(date, timeZone);
  if (holiday) {
    return { allowed: false, reason: `Paused for ${holiday}` };
  }

  const { weekday, hour } = getZonedParts(date, timeZone);
  const startHour = weekday === 0 ? 11 : 9; // Sunday 11am, Mon-Sat 9am
  const endHour = weekday === 0 ? 18 : 19; // Sunday 6pm, Mon-Sat 7pm

  if (hour < startHour || hour >= endHour) {
    return {
      allowed: false,
      reason: "Outside allowed calling/texting hours (9:00 AM – 7:00 PM)",
    };
  }

  return { allowed: true };
}

/**
 * Computes the next legal business window (9:05 AM local time on a non-holiday)
 * so overnight leads, late-night CSV uploads, and holiday leads queue cleanly.
 */
export function getNextAllowedOutreachIso(
  fromDate: Date = new Date(),
  timeZone = "America/New_York"
): string {
  // Step forward in 30-minute increments up to 10 days until we hit an allowed window
  const probe = new Date(fromDate.getTime());
  const immediate = canContactLeadNow(probe, timeZone);
  if (immediate.allowed) {
    return probe.toISOString();
  }

  for (let i = 1; i <= 480; i++) {
    const candidate = new Date(fromDate.getTime() + i * 30 * 60 * 1000);
    const check = canContactLeadNow(candidate, timeZone);
    if (check.allowed) {
      // Add 5 minutes buffer past the top of the hour (e.g. 9:05 AM)
      return new Date(candidate.getTime() + 5 * 60 * 1000).toISOString();
    }
  }

  return new Date(fromDate.getTime() + 14 * 60 * 60 * 1000).toISOString();
}
// One authoritative simulation clock. All systems read `tick`; nothing else
// keeps time. A tick is a fixed step of both motion and calendar time.
//
// Time compression (as in The Sims / Project Zomboid): at 1x speed one real
// second shows 30 ticks; each tick moves bodies by MOTION_DT seconds of
// motion and advances the calendar by TICK_SECONDS. A game day therefore
// lasts 48 real minutes at 1x (one game minute = two real seconds).

export const TICKS_PER_REAL_SECOND = 30;
export const MOTION_DT = 1 / TICKS_PER_REAL_SECOND;
export const TICK_SECONDS = 1;
export const TICKS_PER_MINUTE = 60 / TICK_SECONDS; // 60
export const TICKS_PER_HOUR = TICKS_PER_MINUTE * 60; // 3600
export const TICKS_PER_DAY = TICKS_PER_HOUR * 24; // 86400

/** Days from civil date (proleptic Gregorian); 1970-01-01 is day 0. */
export function daysFromCivil(y: number, m: number, d: number): number {
  y -= m <= 2 ? 1 : 0;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

export function civilFromDays(z: number): { y: number; m: number; d: number } {
  z += 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  return { y: m <= 2 ? y + 1 : y, m, d };
}

/** The world's tick 0 is midnight at the start of this civil day. */
export const EPOCH_DAY = daysFromCivil(2026, 4, 6); // a Monday

export const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export interface DateTime {
  tick: number;
  /** Whole days since tick 0. */
  day: number;
  /** 0 = Monday … 6 = Sunday. */
  dow: number;
  y: number;
  m: number;
  d: number;
  hour: number;
  minute: number;
  /** Hours since midnight as a fraction, e.g. 13.5 */
  hourF: number;
}

export function dateTimeOf(tick: number): DateTime {
  const day = Math.floor(tick / TICKS_PER_DAY);
  const inDay = tick - day * TICKS_PER_DAY;
  const minutes = Math.floor(inDay / TICKS_PER_MINUTE);
  const civil = civilFromDays(EPOCH_DAY + day);
  // 1970-01-01 was a Thursday (dow 3 with Monday = 0).
  const dow = (((EPOCH_DAY + day + 3) % 7) + 7) % 7;
  return { tick, day, dow, ...civil, hour: Math.floor(minutes / 60), minute: minutes % 60, hourF: inDay / TICKS_PER_HOUR };
}

export function tickAt(day: number, hourF: number): number {
  return day * TICKS_PER_DAY + Math.round(hourF * TICKS_PER_HOUR);
}

export function formatClock(dt: DateTime, twelveHour = true): string {
  const mm = String(dt.minute).padStart(2, "0");
  if (!twelveHour) return `${String(dt.hour).padStart(2, "0")}:${mm}`;
  const h = dt.hour % 12 === 0 ? 12 : dt.hour % 12;
  return `${h}:${mm} ${dt.hour < 12 ? "AM" : "PM"}`;
}

export function formatDate(dt: DateTime): string {
  return `${DAY_NAMES[dt.dow]!.slice(0, 3)}, ${MONTH_NAMES[dt.m - 1]!.slice(0, 3)} ${dt.d}`;
}

export interface CivilDate {
  y: number;
  m: number;
  d: number;
}

/** Completed years of age on the given world day. */
export function ageOn(birth: CivilDate, day: number): number {
  const now = civilFromDays(EPOCH_DAY + day);
  let age = now.y - birth.y;
  if (now.m < birth.m || (now.m === birth.m && now.d < birth.d)) age--;
  return age;
}

/** World day index of the next birthday strictly after `day`. */
export function nextBirthdayDay(birth: CivilDate, day: number): number {
  const now = civilFromDays(EPOCH_DAY + day);
  for (let y = now.y; y <= now.y + 8; y++) {
    const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    // People born on Feb 29 celebrate on Feb 28 in common years.
    const d = birth.m === 2 && birth.d === 29 && !leap ? 28 : birth.d;
    const cand = daysFromCivil(y, birth.m, d) - EPOCH_DAY;
    if (cand > day) return cand;
  }
  return day + 365;
}

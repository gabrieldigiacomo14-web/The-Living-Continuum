// Weather is a pure function of the world seed and the clock, so it is never
// saved and is identical in fine and day-level simulation. The climate is a
// northern lake town: cold winters, mild springs, warm humid summers.
// Monthly normals are typical published values for the Great Lakes region;
// day-to-day variation and rain come from hashed noise.

import { mixSeed } from "../core/rng";
import { TICKS_PER_DAY, TICKS_PER_HOUR, dateTimeOf } from "../core/time";

/** Mean daily high and low in °C, January … December. */
const HIGH = [-2, 0, 6, 12, 18, 24, 27, 26, 22, 15, 8, 1];
const LOW = [-9, -8, -3, 3, 8, 14, 17, 17, 12, 6, 0, -6];
/** Share of days with measurable precipitation. */
const WET_DAYS = [0.34, 0.31, 0.36, 0.38, 0.37, 0.34, 0.31, 0.29, 0.29, 0.3, 0.33, 0.35];

export interface Weather {
  /** Air temperature outdoors, °C. */
  tempC: number;
  /** 0 dry … 1 heavy. */
  rain: number;
  /** True when precipitation falls as snow. */
  snow: boolean;
  /** 0 clear … 1 overcast. */
  cloud: number;
  /** One or two words for the HUD: "Clear", "Light rain"… */
  label: string;
  icon: string;
}

function unit(seed: number, ...k: Array<string | number>): number {
  return mixSeed(seed, ...k) / 4294967296;
}

/** Smoothly interpolated monthly value for a day of the year. */
function monthly(table: number[], m: number, d: number): number {
  // Blend towards the neighbouring month around the middle of each month.
  const pos = (d - 15) / 30;
  const other = pos < 0 ? (m + 10) % 12 : m % 12;
  const w = Math.abs(pos);
  return table[m - 1]! * (1 - w) + table[other]! * w;
}

interface DayWeather {
  high: number;
  low: number;
  wet: boolean;
  /** Start hour and length of the wet spell, and its strength. */
  from: number;
  hours: number;
  strength: number;
  cloud: number;
}

const cache = new Map<string, DayWeather>();

function dayWeather(seed: number, day: number): DayWeather {
  const key = `${seed}:${day}`;
  let w = cache.get(key);
  if (w) return w;
  const dt = dateTimeOf(day * TICKS_PER_DAY);
  // A slow wave (weather systems last a few days) plus daily noise.
  const front = Math.sin((day + unit(seed, "front") * 9) / 2.7) * 3 + Math.sin(day / 6.1 + unit(seed, "front2") * 6) * 2;
  const noise = (unit(seed, "t", day) - 0.5) * 5;
  const wet = unit(seed, "wet", day) < WET_DAYS[dt.m - 1]! + (front < -2 ? 0.12 : 0);
  const high = monthly(HIGH, dt.m, dt.d) + front + noise - (wet ? 2 : 0);
  const low = monthly(LOW, dt.m, dt.d) + front * 0.7 + noise * 0.6 + (wet ? 1 : 0);
  w = {
    high, low: Math.min(low, high - 2), wet,
    from: Math.floor(unit(seed, "from", day) * 20), hours: 2 + Math.floor(unit(seed, "len", day) * 7), strength: 0.25 + unit(seed, "str", day) * 0.75,
    cloud: wet ? 0.85 : unit(seed, "cloud", day) * 0.7,
  };
  if (cache.size > 800) cache.clear();
  cache.set(key, w);
  return w;
}

export function weatherAt(seed: number, tick: number): Weather {
  const day = Math.floor(tick / TICKS_PER_DAY);
  const hour = (tick - day * TICKS_PER_DAY) / TICKS_PER_HOUR;
  const w = dayWeather(seed, day);
  // Coldest about 05:00, warmest about 15:00.
  const phase = Math.cos(((hour - 15) / 24) * 2 * Math.PI);
  const tempC = (w.high + w.low) / 2 + ((w.high - w.low) / 2) * phase;
  let rain = 0;
  if (w.wet && hour >= w.from && hour < w.from + w.hours) {
    // Showers build and fade inside the spell.
    const x = (hour - w.from) / w.hours;
    rain = w.strength * Math.sin(Math.PI * x) ** 0.6;
  }
  const snow = rain > 0 && tempC <= 0.5;
  const cloud = rain > 0 ? 1 : w.cloud;
  let label = cloud < 0.25 ? "Clear" : cloud < 0.6 ? "Partly cloudy" : "Overcast";
  let icon = cloud < 0.25 ? "☀️" : cloud < 0.6 ? "⛅" : "☁️";
  if (rain > 0) {
    label = snow ? (rain > 0.5 ? "Snow" : "Light snow") : rain > 0.6 ? "Heavy rain" : rain > 0.25 ? "Rain" : "Drizzle";
    icon = snow ? "🌨️" : "🌧️";
  }
  if ((hour < 6 || hour >= 20.5) && rain === 0 && cloud < 0.6) icon = "🌙";
  return { tempC, rain, snow, cloud, label, icon };
}

/** Mean outdoor temperature over a civil day, for day-level simulation. */
export function dayMeanTemp(seed: number, day: number): number {
  const w = dayWeather(seed, day);
  return (w.high + w.low) / 2;
}

export function isWetDay(seed: number, day: number): boolean {
  return dayWeather(seed, day).wet;
}

/** How strongly respiratory viruses circulate in a month (1 = yearly mean). */
export function respiratorySeason(month: number): number {
  return [1.7, 1.6, 1.3, 1.0, 0.7, 0.5, 0.4, 0.45, 0.8, 1.1, 1.4, 1.6][month - 1]!;
}

/** Influenza circulates mainly October–March in the northern hemisphere. */
export function fluSeason(month: number): number {
  return [1.6, 1.8, 1.1, 0.3, 0.05, 0, 0, 0, 0.05, 0.3, 0.8, 1.3][month - 1]!;
}

export function formatTemp(c: number, fahrenheit: boolean): string {
  return fahrenheit ? `${Math.round((c * 9) / 5 + 32)}°F` : `${Math.round(c)}°C`;
}

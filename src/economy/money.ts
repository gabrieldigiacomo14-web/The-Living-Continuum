// Currency-denominated money. Amounts are integers in the currency's minor
// unit (cents, pence; yen has none). Prices are authored per country — they
// are never converted by swapping a symbol.

export interface Currency {
  code: string;
  symbol: string;
  name: string;
  /** Number of minor-unit digits (USD 2, JPY 0). */
  decimals: number;
  symbolAfter?: boolean;
  thousands: string;
  decimalMark: string;
}

export const CURRENCIES: Record<string, Currency> = {
  USD: { code: "USD", symbol: "$", name: "US dollar", decimals: 2, thousands: ",", decimalMark: "." },
  JPY: { code: "JPY", symbol: "¥", name: "Japanese yen", decimals: 0, thousands: ",", decimalMark: "." },
  GBP: { code: "GBP", symbol: "£", name: "Pound sterling", decimals: 2, thousands: ",", decimalMark: "." },
  EUR: { code: "EUR", symbol: "€", name: "Euro", decimals: 2, thousands: ".", decimalMark: ",", symbolAfter: true },
  CAD: { code: "CAD", symbol: "CA$", name: "Canadian dollar", decimals: 2, thousands: ",", decimalMark: "." },
  MXN: { code: "MXN", symbol: "MX$", name: "Mexican peso", decimals: 2, thousands: ",", decimalMark: "." },
};

export interface Country {
  code: string;
  name: string;
  currency: string;
  /**
   * Local price of one "reference dollar" of everyday goods, in the local
   * minor unit per US cent. This encodes actual local price levels (a loaf is
   * about ¥200 in Japan, not $3.49 relabelled), and is used only when a
   * country has no hand-authored price for an item.
   */
  priceLevel: number;
  /** Typical hourly wage for entry-level work, local minor units. */
  entryWage: number;
  /** Round shelf prices to this many minor units (e.g. 1 = exact, 10 = ¥10). */
  priceRounding: number;
  /** Psychological price ending in minor units, or -1 for none. */
  priceEnding: number;
}

export const COUNTRIES: Record<string, Country> = {
  US: { code: "US", name: "United States", currency: "USD", priceLevel: 1, entryWage: 1750, priceRounding: 10, priceEnding: 9 },
  JP: { code: "JP", name: "Japan", currency: "JPY", priceLevel: 0.62, entryWage: 1180, priceRounding: 10, priceEnding: 8 },
  GB: { code: "GB", name: "United Kingdom", currency: "GBP", priceLevel: 0.55, entryWage: 1221, priceRounding: 5, priceEnding: -1 },
  DE: { code: "DE", name: "Germany", currency: "EUR", priceLevel: 0.7, entryWage: 1282, priceRounding: 10, priceEnding: 9 },
};

export function formatMoney(minor: number, currencyCode: string): string {
  const c = CURRENCIES[currencyCode];
  if (!c) return `${minor} ${currencyCode}`;
  const neg = minor < 0;
  const abs = Math.abs(Math.round(minor));
  const scale = 10 ** c.decimals;
  const whole = Math.floor(abs / scale);
  const frac = abs % scale;
  const wholeStr = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, c.thousands);
  const body = c.decimals > 0 ? `${wholeStr}${c.decimalMark}${String(frac).padStart(c.decimals, "0")}` : wholeStr;
  const s = c.symbolAfter ? `${body} ${c.symbol}` : `${c.symbol}${body}`;
  return neg ? `-${s}` : s;
}

/** Shelf price in a country for a good whose US reference price is given. */
export function localPrice(usCents: number, country: Country): number {
  if (country.code === "US") return usCents;
  const raw = usCents * country.priceLevel;
  const r = country.priceRounding;
  let p = Math.max(r, Math.round(raw / r) * r);
  if (country.priceEnding >= 0 && r >= 10) p = Math.max(country.priceEnding, p - (r - country.priceEnding) % r);
  return p;
}

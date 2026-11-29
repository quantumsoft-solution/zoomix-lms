/**
 * Formatting helpers (docs/07 §5). Money is integer minor units (piasters). Dates are UTC in storage and
 * displayed in the academy timezone.
 */
export const DEFAULT_TZ = 'Africa/Cairo';

export type Digits = 'latin' | 'arab';

function nu(digits: Digits) {
  return digits === 'arab' ? 'arab' : 'latn';
}

// Intl formatter construction is expensive (~0.1–0.5 ms each); a week schedule or report formats thousands of
// values. Formatters are immutable and safe to share, so cache them per (locale, options) — Phase 5 perf pass.
const nfCache = new Map<string, Intl.NumberFormat>();
const dfCache = new Map<string, Intl.DateTimeFormat>();
function nf(locale: string, opts: Intl.NumberFormatOptions) {
  const k = `${locale}|${JSON.stringify(opts)}`;
  let f = nfCache.get(k);
  if (!f) {
    if (nfCache.size > 500) nfCache.clear();
    nfCache.set(k, (f = new Intl.NumberFormat(locale, opts)));
  }
  return f;
}
function df(locale: string, opts: Intl.DateTimeFormatOptions) {
  const k = `${locale}|${JSON.stringify(opts)}`;
  let f = dfCache.get(k);
  if (!f) {
    if (dfCache.size > 500) dfCache.clear();
    dfCache.set(k, (f = new Intl.DateTimeFormat(locale, opts)));
  }
  return f;
}

export function formatMoney(minor: number, locale: string, currency = 'EGP', digits: Digits = 'latin'): string {
  return nf(`${locale}-u-nu-${nu(digits)}`, {
    style: 'currency',
    currency,
    maximumFractionDigits: minor % 100 === 0 ? 0 : 2,
    minimumFractionDigits: minor % 100 === 0 ? 0 : 2,
  }).format(minor / 100);
}

export function formatNumber(n: number, locale: string, digits: Digits = 'latin', fractionDigits = 0): string {
  return nf(`${locale}-u-nu-${nu(digits)}`, {
    maximumFractionDigits: fractionDigits,
  }).format(n);
}

export function formatPercent(ratio: number, locale: string, digits: Digits = 'latin'): string {
  return nf(`${locale}-u-nu-${nu(digits)}`, { style: 'percent', maximumFractionDigits: 0 }).format(
    ratio,
  );
}

export function formatDate(
  d: Date | string,
  locale: string,
  opts: Intl.DateTimeFormatOptions = { dateStyle: 'medium' },
  tz = DEFAULT_TZ,
  digits: Digits = 'latin',
): string {
  return df(`${locale}-u-nu-${nu(digits)}`, { timeZone: tz, ...opts }).format(new Date(d));
}

export function formatTime(d: Date | string, locale: string, tz = DEFAULT_TZ): string {
  return df(`${locale}-u-nu-latn`, {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(d));
}

/** Parts of a UTC instant in the academy timezone. */
export function zonedParts(d: Date, tz = DEFAULT_TZ) {
  const f = df('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    weekday: 'short',
  });
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday);
  return {
    year: Number(p.year),
    month: Number(p.month),
    day: Number(p.day),
    hour: Number(p.hour) % 24,
    minute: Number(p.minute),
    weekday: wd,
  };
}

/** Convert academy-local wall time (y-m-d hh:mm in tz) to a UTC Date. Handles DST via offset probing. */
export function zonedTimeToUtc(year: number, month: number, day: number, hhmm: string, tz = DEFAULT_TZ): Date {
  const [h, m] = hhmm.split(':').map(Number);
  const guess = Date.UTC(year, month - 1, day, h, m);
  // offset = local(guess) - guess
  const p = zonedParts(new Date(guess), tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  const offset = asUtc - guess;
  const result = new Date(guess - offset);
  // second pass for DST boundaries
  const p2 = zonedParts(result, tz);
  const asUtc2 = Date.UTC(p2.year, p2.month - 1, p2.day, p2.hour, p2.minute);
  const offset2 = asUtc2 - result.getTime();
  return offset2 === offset ? result : new Date(guess - offset2);
}

/** Arabic words for an amount in whole pounds (receipts). */
export function amountInArabicWords(pounds: number): string {
  const ones = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة'];
  const teens = ['عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
  const tens = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
  const hundreds = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];
  const under1000 = (n: number): string => {
    const parts: string[] = [];
    const h = Math.floor(n / 100);
    const r = n % 100;
    if (h) parts.push(hundreds[h]);
    if (r) {
      if (r < 10) parts.push(ones[r]);
      else if (r < 20) parts.push(teens[r - 10]);
      else {
        const o = r % 10;
        parts.push(o ? `${ones[o]} و${tens[Math.floor(r / 10)]}` : tens[Math.floor(r / 10)]);
      }
    }
    return parts.join(' و');
  };
  if (pounds === 0) return 'صفر جنيه';
  const parts: string[] = [];
  const millions = Math.floor(pounds / 1_000_000);
  const thousands = Math.floor((pounds % 1_000_000) / 1000);
  const rest = pounds % 1000;
  if (millions) parts.push(millions === 1 ? 'مليون' : millions === 2 ? 'مليونان' : `${under1000(millions)} مليون`);
  if (thousands) {
    parts.push(
      thousands === 1
        ? 'ألف'
        : thousands === 2
          ? 'ألفان'
          : thousands <= 10
            ? `${under1000(thousands)} آلاف`
            : `${under1000(thousands)} ألف`,
    );
  }
  if (rest) parts.push(under1000(rest));
  return `${parts.join(' و')} جنيه مصري لا غير`;
}

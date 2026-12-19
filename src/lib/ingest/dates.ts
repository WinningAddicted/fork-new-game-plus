const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

export type DayFirst = boolean | "unknown";

export interface ParsedDate {
  iso: string;
  hour: number | null;
  /** True when dd/mm and mm/dd were both possible and nothing settled it. */
  ambiguous: boolean;
}

export function toIso(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

const fullYear = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));

function parseHour(text: string): number | null {
  const m = text.match(/(?:T|\s|^)(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?/i);
  if (!m) return null;
  let h = Number(m[1]);
  if (m[3]) h = (h % 12) + (m[3].toLowerCase() === "pm" ? 12 : 0);
  return h < 24 ? h : null;
}

/** Parses a date at the start of `text`. Calendar-invalid dates return null, never a rollover. */
export function parseDate(text: string, dayFirst: DayFirst = "unknown"): ParsedDate | null {
  const t = text.trim();
  const hour = parseHour(t);
  const done = (iso: string | null, ambiguous = false) => (iso ? { iso, hour, ambiguous } : null);

  let m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/);
  if (m) return done(toIso(+m[1], +m[2], +m[3]));

  m = t.match(/^(\d{4})(\d{2})(\d{2})(?:T|$)/);
  if (m) return done(toIso(+m[1], +m[2], +m[3]));

  m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/);
  if (m) {
    const [a, b, y] = [+m[1], +m[2], fullYear(m[3])];
    if (a > 12) return done(toIso(y, b, a));
    if (b > 12) return done(toIso(y, a, b));
    if (dayFirst === "unknown") return done(toIso(y, b, a), a !== b);
    return done(dayFirst ? toIso(y, b, a) : toIso(y, a, b));
  }

  m = t.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-z]{3})[a-z]*\.?,?[\s-]+(\d{4})/i);
  if (m && MONTHS.includes(m[2].toLowerCase())) return done(toIso(+m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]));

  m = t.match(/^([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/i);
  if (m && MONTHS.includes(m[1].toLowerCase())) return done(toIso(+m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2]));

  return null;
}

/** Looks at a whole column: one unambiguous value settles the order for the rest. */
export function detectDayFirst(values: string[]): DayFirst {
  let day = false;
  let month = false;
  for (const v of values) {
    const m = v.trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/);
    if (!m) continue;
    if (+m[1] > 12) day = true;
    if (+m[2] > 12) month = true;
  }
  return day === month ? "unknown" : day;
}

export const monthOf = (iso: string | null): number | null => (iso ? Number(iso.slice(5, 7)) : null);

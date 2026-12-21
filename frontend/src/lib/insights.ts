import { addDays, format, parseISO, startOfWeek } from "date-fns";

/** Local calendar date as YYYY-MM-DD. */
export const toDateKey = (date: Date) => format(date, "yyyy-MM-dd");
export const todayKey = () => toDateKey(new Date());
export const daysAgoKey = (days: number, from: Date = new Date()) =>
  toDateKey(addDays(from, -days));

export function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export const round1 = (value: number | null) =>
  value === null ? null : Math.round(value * 10) / 10;

type Dated = { entry_date: string };

/** Averages of one number per week (weeks start on Monday) or per month, oldest first. */
export function periodAverages<T extends Dated>(
  rows: T[],
  period: "week" | "month",
  value: (row: T) => number,
): { period: string; average: number; days: number }[] {
  const groups = new Map<string, number[]>();
  for (const row of rows) {
    const date = parseISO(row.entry_date);
    const key =
      period === "week"
        ? toDateKey(startOfWeek(date, { weekStartsOn: 1 }))
        : row.entry_date.slice(0, 7);
    groups.set(key, [...(groups.get(key) ?? []), value(row)]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, values]) => ({
      period: key,
      average: Math.round((average(values) ?? 0) * 100) / 100,
      days: values.length,
    }));
}

/** Days in the last `days` days (today excluded) with no check-in, newest first. */
export function missingDates(
  checkedDates: string[],
  days: number,
  startedOn: string | null,
  now: Date = new Date(),
): string[] {
  const have = new Set(checkedDates);
  const missing: string[] = [];
  for (let i = 1; i <= days; i++) {
    const key = daysAgoKey(i, now);
    if (startedOn !== null && key < startedOn) break;
    if (!have.has(key)) missing.push(key);
  }
  return missing;
}

/** Pearson correlation; null when there are fewer than 2 points or no variation. */
export function correlation(pairs: [number, number][]): number | null {
  const n = pairs.length;
  if (n < 2) return null;
  const mx = pairs.reduce((s, p) => s + p[0], 0) / n;
  const my = pairs.reduce((s, p) => s + p[1], 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (const [x, y] of pairs) {
    sxy += (x - mx) * (y - my);
    sxx += (x - mx) ** 2;
    syy += (y - my) ** 2;
  }
  if (sxx === 0 || syy === 0) return null;
  return sxy / Math.sqrt(sxx * syy);
}

export const MIN_DAYS_FOR_PATTERN = 7;

/** Words a relationship as a possible pattern, never as a cause or a diagnosis. */
export function describeAssociation(factor: string, pairs: [number, number][]): string {
  if (pairs.length < MIN_DAYS_FOR_PATTERN) {
    return `Not enough days with both ${factor} and a check-in yet (${pairs.length} of ${MIN_DAYS_FOR_PATTERN}).`;
  }
  const r = correlation(pairs);
  if (r === null || Math.abs(r) < 0.3) {
    return `No clear pattern between ${factor} and your score so far.`;
  }
  const direction = r > 0 ? "higher" : "lower";
  const strength = Math.abs(r) >= 0.6 ? "tended to be" : "was sometimes";
  return `Possible pattern: on days with more ${factor}, your score ${strength} ${direction}. This is an association in your own entries, not a cause.`;
}

/** Parses a usage file the user chose: lines of date,minutes[,sessions], with an optional header. */
export function parseUsageCsv(text: string): {
  rows: { entry_date: string; minutes: number; sessions: number | null }[];
  skipped: number;
} {
  const rows: { entry_date: string; minutes: number; sessions: number | null }[] = [];
  let skipped = 0;
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === "") continue;
    const [date = "", minutes = "", sessions = ""] = line.split(/[,;\t]/).map((c) => c.trim());
    const m = Number(minutes);
    const s = sessions === "" ? null : Number(sessions);
    const ok =
      /^\d{4}-\d{2}-\d{2}$/.test(date) &&
      !Number.isNaN(Date.parse(date)) &&
      Number.isInteger(m) &&
      m >= 1 &&
      m <= 1440 &&
      (s === null || (Number.isInteger(s) && s >= 0 && s <= 5000));
    if (ok) rows.push({ entry_date: date, minutes: m, sessions: s });
    else if (!/date/i.test(date)) skipped++;
  }
  return { rows, skipped };
}

export const formatMinutes = (minutes: number) =>
  minutes < 60
    ? `${minutes} min`
    : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`;

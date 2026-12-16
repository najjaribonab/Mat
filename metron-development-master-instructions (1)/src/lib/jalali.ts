import * as jalaali from "jalaali-js";

export const FA_WEEKDAYS = [
  "شنبه",
  "یکشنبه",
  "دوشنبه",
  "سه‌شنبه",
  "چهارشنبه",
  "پنجشنبه",
  "جمعه",
];
export const FA_WEEKDAYS_SHORT = ["ش", "ی", "د", "س", "چ", "پ", "ج"];
export const FA_MONTHS = [
  "فروردین",
  "اردیبهشت",
  "خرداد",
  "تیر",
  "مرداد",
  "شهریور",
  "مهر",
  "آبان",
  "آذر",
  "دی",
  "بهمن",
  "اسفند",
];

export const DEFAULT_TIMEZONE = "Asia/Tehran";

export function toFaDigits(s: string | number): string {
  return String(s).replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function extractGregorianParts(
  input: string | Date,
  timeZone = DEFAULT_TIMEZONE
): { gy: number; gm: number; gd: number; wd: number; hh?: number; mm?: number } | null {
  if (!input) return null;

  // Date-only YYYY-MM-DD: parse directly without UTC offset shifting
  if (typeof input === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    const [gy, gm, gd] = input.trim().split("-").map(Number);
    const local = new Date(Date.UTC(gy, gm - 1, gd, 12, 0, 0));
    if (isNaN(local.getTime())) return null;
    const wd = (local.getUTCDay() + 1) % 7;
    return { gy, gm, gd, wd };
  }

  const d = typeof input === "string" ? new Date(input) : input;
  if (isNaN(d.getTime())) return null;

  try {
    const fmt = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    const parts = fmt.formatToParts(d);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);
    const gy = get("year");
    const gm = get("month");
    const gd = get("day");
    const hh = get("hour");
    const mm = get("minute");
    const mid = new Date(Date.UTC(gy, gm - 1, gd, 12, 0, 0));
    const wd = (mid.getUTCDay() + 1) % 7;
    return { gy, gm, gd, wd, hh, mm };
  } catch {
    const gy = d.getFullYear();
    const gm = d.getMonth() + 1;
    const gd = d.getDate();
    const wd = (d.getDay() + 1) % 7;
    return { gy, gm, gd, wd, hh: d.getHours(), mm: d.getMinutes() };
  }
}

export function gregorianToJalali(date: Date) {
  const parts = extractGregorianParts(date);
  if (!parts) return jalaali.toJalaali(date.getFullYear(), date.getMonth() + 1, date.getDate());
  return jalaali.toJalaali(parts.gy, parts.gm, parts.gd);
}

export function dateOnlyToJalali(dateStr: string): { jy: number; jm: number; jd: number } | null {
  const parts = extractGregorianParts(dateStr);
  if (!parts) return null;
  return jalaali.toJalaali(parts.gy, parts.gm, parts.gd);
}

export function jalaliToGregorianDateOnly(jy: number, jm: number, jd: number): string {
  const g = jalaali.toGregorian(jy, jm, jd);
  return `${g.gy}-${pad2(g.gm)}-${pad2(g.gd)}`;
}

export function jalaliMonthFirstWeekday(jy: number, jm: number): number {
  const g = jalaali.toGregorian(jy, jm, 1);
  const d = new Date(Date.UTC(g.gy, g.gm - 1, g.gd, 12, 0, 0));
  return (d.getUTCDay() + 1) % 7; // 0 = شنبه, ..., 6 = جمعه
}

export function jalaliMonthLength(jy: number, jm: number): number {
  return jalaali.jalaaliMonthLength(jy, jm);
}

export function formatJalali(dateStr: string | Date): string {
  const parts = extractGregorianParts(dateStr);
  if (!parts) return "";
  const j = jalaali.toJalaali(parts.gy, parts.gm, parts.gd);
  return toFaDigits(`${j.jy}/${pad2(j.jm)}/${pad2(j.jd)}`);
}

export function formatJalaliDateTime(dateStr: string | Date): string {
  const parts = extractGregorianParts(dateStr);
  if (!parts) return "";
  const j = jalaali.toJalaali(parts.gy, parts.gm, parts.gd);
  const datePart = `${j.jy}/${pad2(j.jm)}/${pad2(j.jd)}`;
  if (parts.hh === undefined || parts.mm === undefined) return toFaDigits(datePart);
  return toFaDigits(`${datePart} — ${pad2(parts.hh)}:${pad2(parts.mm)}`);
}

export function formatJalaliLong(dateStr: string | Date): string {
  const parts = extractGregorianParts(dateStr);
  if (!parts) return "";
  const j = jalaali.toJalaali(parts.gy, parts.gm, parts.gd);
  const wd = FA_WEEKDAYS[parts.wd];
  return `${wd} ${toFaDigits(j.jd)} ${FA_MONTHS[j.jm - 1]} ${toFaDigits(j.jy)}`;
}

export function jalaliMonthRange(
  jy: number,
  jm: number
): { start: Date; end: Date; startDateOnly: string; endDateOnly: string; days: number } {
  const first = jalaali.toGregorian(jy, jm, 1);
  const days = jalaali.jalaaliMonthLength(jy, jm);
  const last = jalaali.toGregorian(jy, jm, days);
  return {
    start: new Date(first.gy, first.gm - 1, first.gd),
    end: new Date(last.gy, last.gm - 1, last.gd),
    startDateOnly: `${first.gy}-${pad2(first.gm)}-${pad2(first.gd)}`,
    endDateOnly: `${last.gy}-${pad2(last.gm)}-${pad2(last.gd)}`,
    days,
  };
}

export function eachDay(start: Date, end: Date): Date[] {
  const out: Date[] = [];
  const cur = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const last = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  while (cur <= last) {
    out.push(new Date(cur));
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}

export function toDateOnly(d: Date): string {
  const y = d.getFullYear();
  const m = pad2(d.getMonth() + 1);
  const day = pad2(d.getDate());
  return `${y}-${m}-${day}`;
}

export function todayTehranDateOnly(): string {
  const parts = extractGregorianParts(new Date());
  if (!parts) return toDateOnly(new Date());
  return `${parts.gy}-${pad2(parts.gm)}-${pad2(parts.gd)}`;
}

export function parseTimeToMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function shiftDurationMinutes(start: string, end: string): number {
  let s = parseTimeToMinutes(start);
  let e = parseTimeToMinutes(end);
  if (e <= s) e += 24 * 60;
  return e - s;
}

export function buildShiftInterval(
  dateOnly: string,
  startTime: string,
  endTime: string
): { startAt: Date; endAt: Date } {
  const [y, m, d] = dateOnly.split("-").map(Number);
  const [sh, sm] = startTime.split(":").map(Number);
  const [eh, em] = endTime.split(":").map(Number);
  const startAt = new Date(y, m - 1, d, sh, sm, 0);
  const endAt = new Date(y, m - 1, d, eh, em, 0);
  if (endAt <= startAt) endAt.setDate(endAt.getDate() + 1);
  return { startAt, endAt };
}

export function nowJalali(): { jy: number; jm: number; jd: number } {
  return gregorianToJalali(new Date());
}

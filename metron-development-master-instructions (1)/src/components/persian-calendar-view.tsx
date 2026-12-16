"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, ChevronLeft, ChevronRight, Plus, Trash2 } from "lucide-react";
import {
  FA_MONTHS,
  FA_WEEKDAYS,
  formatJalali,
  formatJalaliLong,
  jalaliMonthFirstWeekday,
  jalaliMonthLength,
  jalaliToGregorianDateOnly,
  nowJalali,
  toFaDigits,
  todayTehranDateOnly,
} from "@/lib/jalali";
import { callAction } from "@/components/action-form";

export type CalendarHoliday = {
  id: number;
  date: string;
  title: string;
  isOfficial: boolean;
};

export type CalendarShiftEvent = {
  id: number;
  date: string;
  personnelName: string;
  shiftName: string;
  shiftColor: string;
  unitName: string;
};

export default function PersianCalendarView({
  initialHolidays,
  events,
  canManageHolidays,
}: {
  initialHolidays: CalendarHoliday[];
  events: CalendarShiftEvent[];
  canManageHolidays: boolean;
}) {
  const router = useRouter();
  const cur = useMemo(() => nowJalali(), []);
  const todayGreg = useMemo(() => todayTehranDateOnly(), []);

  const [viewYear, setViewYear] = useState(cur.jy);
  const [viewMonth, setViewMonth] = useState(cur.jm);
  const [selectedDate, setSelectedDate] = useState(todayGreg);

  const [holidayList, setHolidayList] = useState<CalendarHoliday[]>(initialHolidays);
  const [newTitle, setNewTitle] = useState("");
  const [isOfficial, setIsOfficial] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const daysInMonth = jalaliMonthLength(viewYear, viewMonth);
  const firstWeekday = jalaliMonthFirstWeekday(viewYear, viewMonth);

  const years = useMemo(() => {
    const arr: number[] = [];
    for (let y = 1415; y >= 1395; y--) arr.push(y);
    return arr;
  }, []);

  const cells: (number | null)[] = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  function prevMonth() {
    if (viewMonth === 1) {
      setViewYear((y) => y - 1);
      setViewMonth(12);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 12) {
      setViewYear((y) => y + 1);
      setViewMonth(1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function goToday() {
    const n = nowJalali();
    setViewYear(n.jy);
    setViewMonth(n.jm);
    setSelectedDate(todayGreg);
  }

  const holidaysByDate = useMemo(() => {
    const map = new Map<string, CalendarHoliday[]>();
    for (const h of holidayList) {
      const arr = map.get(h.date) || [];
      arr.push(h);
      map.set(h.date, arr);
    }
    return map;
  }, [holidayList]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarShiftEvent[]>();
    for (const ev of events) {
      const arr = map.get(ev.date) || [];
      arr.push(ev);
      map.set(ev.date, arr);
    }
    return map;
  }, [events]);

  const selectedHolidays = holidaysByDate.get(selectedDate) || [];
  const selectedEvents = eventsByDate.get(selectedDate) || [];

  async function addHolidayForSelected(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setSaving(true);
    setMsg(null);
    const res = await callAction("holiday.create", {
      date: selectedDate,
      title: newTitle.trim(),
      isOfficial,
    });
    setSaving(false);
    if (!res.ok) {
      setMsg({ type: "err", text: res.error || "خطا در ثبت تعطیلی" });
      return;
    }
    const created = res.holiday as CalendarHoliday | undefined;
    if (created) {
      setHolidayList((prev) => [created, ...prev]);
    }
    setNewTitle("");
    setMsg({ type: "ok", text: res.message || "مناسبت/تعطیلی ثبت شد" });
    router.refresh();
  }

  async function deleteHoliday(id: number) {
    setMsg(null);
    const res = await callAction("holiday.delete", { id });
    if (!res.ok) {
      setMsg({ type: "err", text: res.error || "خطا در حذف تعطیلی" });
      return;
    }
    setHolidayList((prev) => prev.filter((h) => h.id !== id));
    setMsg({ type: "ok", text: "تعطیلی حذف شد" });
    router.refresh();
  }

  return (
    <div className="grid gap-5 xl:grid-cols-3">
      {/* Main Monthly Jalali Calendar */}
      <div className="space-y-4 rounded-2xl bg-white p-5 shadow-sm xl:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-teal-600" />
            <h2 className="text-lg font-black">
              {FA_MONTHS[viewMonth - 1]} {toFaDigits(viewYear)}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={goToday}
              className="rounded-xl bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-700 hover:bg-teal-100"
            >
              امروز ({formatJalali(todayGreg)})
            </button>
            <button
              type="button"
              onClick={prevMonth}
              className="rounded-xl border p-2 hover:bg-slate-50"
              title="ماه قبل"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <select
              value={viewMonth}
              onChange={(e) => setViewMonth(Number(e.target.value))}
              className="rounded-xl border bg-slate-50 px-2.5 py-1.5 text-sm font-bold"
            >
              {FA_MONTHS.map((m, idx) => (
                <option key={m} value={idx + 1}>
                  {m}
                </option>
              ))}
            </select>
            <select
              value={viewYear}
              onChange={(e) => setViewYear(Number(e.target.value))}
              className="rounded-xl border bg-slate-50 px-2.5 py-1.5 text-sm font-bold"
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {toFaDigits(y)}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={nextMonth}
              className="rounded-xl border p-2 hover:bg-slate-50"
              title="ماه بعد"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Weekday Headers */}
        <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-bold">
          {FA_WEEKDAYS.map((wd, idx) => (
            <div
              key={wd}
              className={`rounded-xl py-2 ${
                idx === 6 ? "bg-red-50 text-red-600" : "bg-slate-50 text-slate-600"
              }`}
            >
              {wd}
            </div>
          ))}
        </div>

        {/* Day Cells */}
        <div className="grid grid-cols-7 gap-1.5">
          {cells.map((day, idx) => {
            if (day === null) return <div key={`empty-${idx}`} className="min-h-20" />;
            const greg = jalaliToGregorianDateOnly(viewYear, viewMonth, day);
            const isFriday = idx % 7 === 6;
            const isToday = greg === todayGreg;
            const isSelected = greg === selectedDate;
            const dayHolidays = holidaysByDate.get(greg) || [];
            const dayEvents = eventsByDate.get(greg) || [];
            const isHoliday = isFriday || dayHolidays.length > 0;

            return (
              <button
                key={day}
                type="button"
                onClick={() => setSelectedDate(greg)}
                className={`flex min-h-20 flex-col items-stretch justify-between rounded-xl border p-2 text-right transition ${
                  isSelected
                    ? "border-teal-600 bg-teal-50/70 ring-2 ring-teal-500/30"
                    : isToday
                      ? "border-teal-400 bg-teal-50/30"
                      : isHoliday
                        ? "border-red-100 bg-red-50/40 hover:bg-red-50"
                        : "border-slate-100 bg-white hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`text-sm font-black ${
                      isHoliday ? "text-red-600" : "text-slate-800"
                    }`}
                  >
                    {toFaDigits(day)}
                  </span>
                  {dayEvents.length > 0 && (
                    <span className="rounded-full bg-teal-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {toFaDigits(dayEvents.length)}
                    </span>
                  )}
                </div>

                <div className="mt-1 space-y-0.5">
                  {dayHolidays.slice(0, 1).map((h) => (
                    <div
                      key={h.id}
                      className="truncate rounded bg-red-100 px-1 py-0.5 text-[10px] font-medium text-red-700"
                      title={h.title}
                    >
                      {h.title}
                    </div>
                  ))}
                  {dayEvents.slice(0, 2).map((ev) => (
                    <div
                      key={ev.id}
                      className="truncate rounded px-1 py-0.5 text-[10px] text-white"
                      style={{ background: ev.shiftColor }}
                      title={`${ev.personnelName} — ${ev.shiftName}`}
                    >
                      {ev.shiftName}: {ev.personnelName}
                    </div>
                  ))}
                  {dayEvents.length > 2 && (
                    <div className="text-[10px] text-slate-400">
                      +{toFaDigits(dayEvents.length - 2)} شیفت دیگر
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-4 border-t pt-3 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-red-100 border border-red-300" />
            جمعه و تعطیلات رسمی/بیمارستانی
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-teal-600" />
            تعداد شیفت‌های برنامه‌ریزی‌شده
          </span>
        </div>
      </div>

      {/* Selected Day Details Sidebar */}
      <div className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
        <div className="border-b pb-3">
          <div className="text-xs text-slate-500">جزئیات روز انتخاب‌شده</div>
          <div className="mt-1 text-base font-black text-teal-800">
            {formatJalaliLong(selectedDate)}
          </div>
        </div>

        {msg && (
          <div
            className={`rounded-xl px-3 py-2 text-xs font-medium ${
              msg.type === "ok"
                ? "bg-emerald-50 text-emerald-700"
                : "bg-red-50 text-red-700"
            }`}
          >
            {msg.text}
          </div>
        )}

        <div className="space-y-2">
          <h3 className="text-sm font-bold text-slate-800">تعطیلات و مناسبت‌ها</h3>
          {selectedHolidays.length === 0 && (
            <p className="text-xs text-slate-400">
              مناسبت یا تعطیلی ثبت‌شده‌ای برای این روز وجود ندارد.
            </p>
          )}
          {selectedHolidays.map((h) => (
            <div
              key={h.id}
              className="flex items-center justify-between rounded-xl bg-red-50 px-3 py-2 text-xs text-red-800"
            >
              <div>
                <div className="font-bold">{h.title}</div>
                <div className="text-[11px] text-red-600">
                  {h.isOfficial ? "تعطیل رسمی ایران" : "تعطیل اختصاصی بیمارستان"}
                </div>
              </div>
              {canManageHolidays && (
                <button
                  type="button"
                  onClick={() => deleteHoliday(h.id)}
                  className="rounded-lg p-1 text-red-600 hover:bg-red-100"
                  title="حذف"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>

        {canManageHolidays && (
          <form
            onSubmit={addHolidayForSelected}
            className="space-y-2 rounded-xl border bg-slate-50 p-3"
          >
            <div className="flex items-center gap-1 text-xs font-bold text-slate-700">
              <Plus className="h-3.5 w-3.5 text-teal-600" />
              افزودن تعطیلی یا مناسبت برای این روز
            </div>
            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              required
              placeholder="عنوان تعطیلی یا مناسبت..."
              className="w-full rounded-xl border bg-white px-3 py-2 text-xs"
            />
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={isOfficial}
                onChange={(e) => setIsOfficial(e.target.checked)}
              />
              تعطیل رسمی تقویم ایران
            </label>
            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-xl bg-teal-600 py-2 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50"
            >
              {saving ? "در حال ثبت..." : "ثبت در تقویم شمسی"}
            </button>
          </form>
        )}

        <div className="space-y-2 border-t pt-3">
          <h3 className="text-sm font-bold text-slate-800">
            شیفت‌های برنامه‌ریزی‌شده ({toFaDigits(selectedEvents.length)})
          </h3>
          {selectedEvents.length === 0 && (
            <p className="text-xs text-slate-400">
              در این روز شیفتی در جدول ثبت نشده است.
            </p>
          )}
          <div className="space-y-1.5">
            {selectedEvents.map((ev) => (
              <div
                key={ev.id}
                className="flex items-center justify-between rounded-xl border bg-slate-50 px-3 py-2 text-xs"
              >
                <div>
                  <div className="font-bold text-slate-800">{ev.personnelName}</div>
                  <div className="text-[11px] text-slate-500">{ev.unitName}</div>
                </div>
                <span
                  className="rounded-lg px-2 py-1 text-[11px] font-bold text-white"
                  style={{ background: ev.shiftColor }}
                >
                  {ev.shiftName}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

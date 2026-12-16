"use client";

import { useMemo, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight, X } from "lucide-react";
import {
  FA_MONTHS,
  FA_WEEKDAYS_SHORT,
  dateOnlyToJalali,
  formatJalali,
  formatJalaliLong,
  jalaliMonthFirstWeekday,
  jalaliMonthLength,
  jalaliToGregorianDateOnly,
  nowJalali,
  toFaDigits,
  todayTehranDateOnly,
} from "@/lib/jalali";

type JalaliDatePickerProps = {
  name: string;
  label?: string;
  placeholder?: string;
  defaultValue?: string;
  value?: string;
  onChange?: (gregorianDate: string) => void;
  required?: boolean;
  className?: string;
  minYear?: number;
  maxYear?: number;
};

export default function JalaliDatePicker({
  name,
  label,
  placeholder = "انتخاب تاریخ (شمسی)",
  defaultValue = "",
  value: controlledValue,
  onChange,
  required = false,
  className = "",
  minYear = 1340,
  maxYear = 1425,
}: JalaliDatePickerProps) {
  const isControlled = controlledValue !== undefined;
  const [internalValue, setInternalValue] = useState(defaultValue || "");
  const selectedGregorian = isControlled ? controlledValue || "" : internalValue;

  const [open, setOpen] = useState(false);

  const initialView = useMemo(() => {
    const parsed = selectedGregorian ? dateOnlyToJalali(selectedGregorian) : null;
    if (parsed) return { jy: parsed.jy, jm: parsed.jm };
    const n = nowJalali();
    return { jy: n.jy, jm: n.jm };
  }, [selectedGregorian]);

  const [viewYear, setViewYear] = useState(initialView.jy);
  const [viewMonth, setViewMonth] = useState(initialView.jm);

  function openPicker() {
    const parsed = selectedGregorian ? dateOnlyToJalali(selectedGregorian) : null;
    if (parsed) {
      setViewYear(parsed.jy);
      setViewMonth(parsed.jm);
    } else {
      const n = nowJalali();
      setViewYear(n.jy);
      setViewMonth(n.jm);
    }
    setOpen(true);
  }

  const todayGreg = useMemo(() => todayTehranDateOnly(), []);
  const selectedJalali = useMemo(
    () => (selectedGregorian ? dateOnlyToJalali(selectedGregorian) : null),
    [selectedGregorian]
  );

  function setDate(nextGregorian: string) {
    if (!isControlled) setInternalValue(nextGregorian);
    onChange?.(nextGregorian);
  }

  function prevMonth() {
    if (viewMonth === 1) {
      setViewYear((y) => Math.max(minYear, y - 1));
      setViewMonth(12);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 12) {
      setViewYear((y) => Math.min(maxYear, y + 1));
      setViewMonth(1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  const daysInMonth = jalaliMonthLength(viewYear, viewMonth);
  const firstWeekday = jalaliMonthFirstWeekday(viewYear, viewMonth);

  const years = useMemo(() => {
    const arr: number[] = [];
    for (let y = maxYear; y >= minYear; y--) arr.push(y);
    return arr;
  }, [minYear, maxYear]);

  const cells: (number | null)[] = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  const displayValue = selectedGregorian ? formatJalali(selectedGregorian) : "";
  const displayLong = selectedGregorian ? formatJalaliLong(selectedGregorian) : "";

  return (
    <div className={className}>
      {label && (
        <label className="mb-1 block text-xs font-medium text-slate-600">
          {label}
          {required && <span className="mr-0.5 text-red-500">*</span>}
        </label>
      )}
      <input
        type="hidden"
        name={name}
        value={selectedGregorian}
        data-jalali-required={required ? "true" : undefined}
        data-jalali-label={label || placeholder}
      />
      <button
        type="button"
        onClick={openPicker}
        className="flex w-full items-center justify-between gap-2 rounded-xl border bg-white px-3 py-2 text-right text-sm hover:border-teal-500 focus:border-teal-600 focus:outline-none"
      >
        <span className={displayValue ? "font-medium text-slate-800" : "text-slate-400"}>
          {displayValue || placeholder}
        </span>
        <Calendar className="h-4 w-4 shrink-0 text-teal-600" />
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <div className="text-sm font-black text-slate-800">
                  {label || "انتخاب تاریخ هجری شمسی"}
                </div>
                {displayLong && (
                  <div className="mt-0.5 text-xs text-teal-700">{displayLong}</div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                aria-label="بستن تقویم"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={prevMonth}
                className="rounded-xl border p-2 hover:bg-slate-50"
                title="ماه قبل"
              >
                <ChevronRight className="h-4 w-4" />
              </button>

              <div className="flex flex-1 items-center justify-center gap-2">
                <select
                  value={viewMonth}
                  onChange={(e) => setViewMonth(Number(e.target.value))}
                  className="rounded-xl border bg-slate-50 px-2 py-1.5 text-sm font-bold"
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
                  className="rounded-xl border bg-slate-50 px-2 py-1.5 text-sm font-bold"
                >
                  {years.map((y) => (
                    <option key={y} value={y}>
                      {toFaDigits(y)}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={nextMonth}
                className="rounded-xl border p-2 hover:bg-slate-50"
                title="ماه بعد"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 grid grid-cols-7 gap-1 text-center text-xs font-bold">
              {FA_WEEKDAYS_SHORT.map((w, idx) => (
                <div
                  key={w}
                  className={`py-1 ${idx === 6 ? "text-red-500" : "text-slate-500"}`}
                >
                  {w}
                </div>
              ))}
            </div>

            <div className="mt-1 grid grid-cols-7 gap-1 text-center">
              {cells.map((day, idx) => {
                if (day === null) return <div key={`empty-${idx}`} />;
                const greg = jalaliToGregorianDateOnly(viewYear, viewMonth, day);
                const isSelected =
                  selectedJalali?.jy === viewYear &&
                  selectedJalali?.jm === viewMonth &&
                  selectedJalali?.jd === day;
                const isToday = greg === todayGreg;
                const isFriday = idx % 7 === 6;

                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => {
                      setDate(greg);
                      setOpen(false);
                    }}
                    className={`h-9 rounded-xl text-sm font-medium transition ${
                      isSelected
                        ? "bg-teal-600 font-bold text-white shadow"
                        : isToday
                          ? "border border-teal-500 bg-teal-50 font-bold text-teal-800"
                          : isFriday
                            ? "text-red-600 hover:bg-red-50"
                            : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {toFaDigits(day)}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex items-center justify-between gap-2 border-t pt-3">
              <button
                type="button"
                onClick={() => {
                  setDate(todayGreg);
                  setOpen(false);
                }}
                className="rounded-xl bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-700 hover:bg-teal-100"
              >
                امروز ({formatJalali(todayGreg)})
              </button>
              <div className="flex gap-2">
                {!required && selectedGregorian && (
                  <button
                    type="button"
                    onClick={() => {
                      setDate("");
                      setOpen(false);
                    }}
                    className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-200"
                  >
                    پاک کردن
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-xl border px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
                >
                  بستن
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

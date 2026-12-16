"use client";

import { useState } from "react";
import { toFaDigits } from "@/lib/jalali";

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES = ["00", "15", "30", "45"];

export default function PersianTimePicker({
  name,
  label,
  defaultValue = "07:00",
}: {
  name: string;
  label: string;
  defaultValue?: string;
}) {
  const [initH, initM] = defaultValue.split(":");
  const [hour, setHour] = useState(initH?.padStart(2, "0") || "07");
  const [minute, setMinute] = useState(
    MINUTES.includes(initM?.padStart(2, "0") || "00")
      ? initM.padStart(2, "0")
      : "00"
  );

  return (
    <div>
      <label className="mb-1 block text-xs text-slate-600">{label}</label>
      <input type="hidden" name={name} value={`${hour}:${minute}`} />
      <div className="flex items-center gap-1" dir="ltr">
        <select
          aria-label={`${label} - ساعت`}
          value={hour}
          onChange={(e) => setHour(e.target.value)}
          className="w-full rounded-xl border bg-white px-2 py-2 text-center text-sm font-medium"
        >
          {HOURS.map((h) => (
            <option key={h} value={h}>
              {toFaDigits(h)}
            </option>
          ))}
        </select>
        <span className="font-bold text-slate-500">:</span>
        <select
          aria-label={`${label} - دقیقه`}
          value={minute}
          onChange={(e) => setMinute(e.target.value)}
          className="w-full rounded-xl border bg-white px-2 py-2 text-center text-sm font-medium"
        >
          {MINUTES.map((m) => (
            <option key={m} value={m}>
              {toFaDigits(m)}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

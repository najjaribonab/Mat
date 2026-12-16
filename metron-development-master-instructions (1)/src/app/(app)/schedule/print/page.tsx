import { db } from "@/db";
import {
  assignments,
  holidays,
  personnel,
  planningPeriods,
  requests,
  shiftTypes,
  units,
} from "@/db/schema";
import { eq } from "drizzle-orm";
import { formatJalali, formatJalaliLong, toFaDigits, eachDay, toDateOnly } from "@/lib/jalali";
import { redirect } from "next/navigation";
import { appendFallbackSession, canAccessUnit, getSessionContext } from "@/lib/auth";
import { getShiftPolicy } from "@/lib/shift-policy";
import {
  calculateProductivityBreakdown,
  calculateShiftEffectiveMinutes,
  countEffectiveLeaveDays,
} from "@/lib/shift-policy-shared";
import PrintButton from "@/components/print-button";

export default async function PrintSchedulePage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  const { user, fallbackToken } = await getSessionContext();
  if (!user) return null;
  const params = await searchParams;
  const periodId = params.period ? Number(params.period) : null;
  if (!periodId) redirect(appendFallbackSession("/schedule", fallbackToken));

  const [periodRows, allAssignments, allPersonnel, allShifts, allUnits, allHolidays, approvedReqs, policy] =
    await Promise.all([
      db.select().from(planningPeriods).where(eq(planningPeriods.id, periodId)).limit(1),
      db.select().from(assignments).where(eq(assignments.periodId, periodId)),
      db.select().from(personnel),
      db.select().from(shiftTypes),
      db.select().from(units),
      db.select().from(holidays),
      db.select().from(requests).where(eq(requests.status, "approved")),
      getShiftPolicy(),
    ]);
  const period = periodRows[0];
  if (!period || !canAccessUnit(user, period.unitId)) {
    redirect(appendFallbackSession("/schedule", fallbackToken));
  }

  const days = eachDay(
    new Date(period.startDate + "T00:00:00"),
    new Date(period.endDate + "T00:00:00")
  );
  const unitStaff = allPersonnel.filter((p) => p.unitId === period.unitId && p.status === "active");
  const unit = allUnits.find((u) => u.id === period.unitId);
  const holidaySet = new Set(allHolidays.map((h) => h.date));
  const officialHolidaySet = new Set(allHolidays.filter((h) => h.isOfficial).map((h) => h.date));
  const shiftMap = new Map(allShifts.map((s) => [s.id, s]));

  // Precompute leave days per person inside period (ماده ۷۷)
  const leaveDaysMap = new Map<number, number>();
  for (const r of approvedReqs) {
    if (r.type !== "leave" || !r.startDate || !r.endDate) continue;
    const cs = r.startDate < period.startDate ? period.startDate : r.startDate;
    const ce = r.endDate > period.endDate ? period.endDate : r.endDate;
    if (ce < cs) continue;
    const isEarned = !(r.leaveSubtype || r.title).includes("استعلاجی");
    const eff = countEffectiveLeaveDays({
      startDate: cs,
      endDate: ce,
      officialHolidaySet,
      excludeOfficialHolidays: policy.excludeOfficialHolidaysFromLeave,
      isEarnedLeave: isEarned,
    }).effectiveDays;
    leaveDaysMap.set(r.personnelId, (leaveDaysMap.get(r.personnelId) || 0) + eff);
  }

  const staffRows = unitStaff.map((p) => {
    const pAssigns = allAssignments.filter((a) => a.personnelId === p.id);
    let rawHrs = 0;
    let effHrs = 0;
    let nights = 0;
    for (const a of pAssigns) {
      const sh = shiftMap.get(a.shiftTypeId);
      const isHol = holidaySet.has(a.date) || formatJalaliLong(a.date).startsWith("جمعه");
      const eff = calculateShiftEffectiveMinutes({
        durationMinutes: sh?.durationMinutes || 0,
        shiftType: sh?.type || "morning",
        isHoliday: isHol,
        policy,
      });
      rawHrs += eff.rawMinutes / 60;
      effHrs += eff.effectiveMinutes / 60;
      if (sh?.type === "night") nights++;
    }
    const prod = calculateProductivityBreakdown({
      baseMonthlyHours: p.requiredHoursMonthly,
      yearsOfService: p.yearsOfService || 0,
      hardshipReductionHours:
        p.hardshipReductionHours !== null && p.hardshipReductionHours !== undefined
          ? p.hardshipReductionHours
          : unit?.hardshipReductionHours ?? 1,
      isRotatingShift: p.isRotatingShift ?? true,
      nursingPassHoursMonthly: p.nursingPassHoursMonthly || 0,
      approvedLeaveDaysInMonth: leaveDaysMap.get(p.id) || 0,
      personProductivityEnabled: p.productivityLawEnabled ?? true,
      policy,
    });
    const rawR = Math.round(rawHrs * 10) / 10;
    const effR = Math.round(effHrs * 10) / 10;
    const diff = Math.round((effR - prod.netMonthlyRequiredHours) * 10) / 10;

    return {
      person: p,
      assigns: pAssigns,
      count: pAssigns.length,
      nights,
      rawHours: rawR,
      effectiveHours: effR,
      netRequired: prod.netMonthlyRequiredHours,
      diff,
    };
  });

  const grandShifts = staffRows.reduce((acc, r) => acc + r.count, 0);
  const grandRawHours = staffRows.reduce((acc, r) => acc + r.rawHours, 0);
  const grandEffectiveHours = staffRows.reduce((acc, r) => acc + r.effectiveHours, 0);
  const grandNetRequired = staffRows.reduce((acc, r) => acc + r.netRequired, 0);
  const grandOvertime = staffRows.reduce((acc, r) => acc + (r.diff > 0 ? r.diff : 0), 0);

  return (
    <div className="space-y-4 bg-white p-6">
      <div className="no-print flex items-center justify-between">
        <a
          href={appendFallbackSession(`/schedule?period=${period.id}`, fallbackToken)}
          className="rounded-xl bg-slate-100 px-4 py-2 text-sm"
        >
          بازگشت به جدول
        </a>
        <PrintButton
          label="چاپ / ذخیره PDF"
          className="rounded-xl bg-teal-600 px-4 py-2 text-sm text-white"
        />
      </div>
      <div className="text-center">
        <h1 className="text-xl font-black">برنامه شیفت‌بندی — {period.title}</h1>
        <p className="text-sm text-slate-500">
          واحد: {unit?.name || "همه"} • از {formatJalaliLong(period.startDate)} تا{" "}
          {formatJalaliLong(period.endDate)} • نسخه {toFaDigits(period.version)}
        </p>
        <p className="mt-1 text-[11px] text-slate-500">
          ضریب شب ×{toFaDigits(policy.nightCoefficient)} • ضریب تعطیل ×
          {toFaDigits(policy.holidayCoefficient)} • سقف کار متوالی{" "}
          {toFaDigits(policy.maxConsecutiveWorkHours)} ساعت • سقف اضافه‌کاری{" "}
          {toFaDigits(policy.maxMonthlyOvertimeHours)} ساعت/ماه
        </p>
      </div>
      <table className="w-full border-collapse text-[11px]">
        <thead>
          <tr className="bg-slate-50">
            <th className="border p-2">پرسنل</th>
            {days.map((d) => {
              const ds = toDateOnly(d);
              const isHol = holidaySet.has(ds) || formatJalaliLong(ds).startsWith("جمعه");
              return (
                <th
                  key={ds}
                  className={`border p-1 text-center ${isHol ? "bg-red-50 text-red-700" : ""}`}
                >
                  {formatJalali(ds).split("/")[2]}
                </th>
              );
            })}
            <th className="border bg-teal-50 p-1.5 text-center font-black">جمع کل (با ضریب)</th>
          </tr>
        </thead>
        <tbody>
          {staffRows.map((row) => (
            <tr key={row.person.id}>
              <td className="border p-1.5 font-medium">
                {row.person.firstName} {row.person.lastName}
              </td>
              {days.map((d) => {
                const ds = toDateOnly(d);
                const dayAssign = row.assigns.filter((a) => a.date === ds);
                return (
                  <td key={ds} className="border p-0.5 text-center">
                    {dayAssign.map((a) => {
                      const s = shiftMap.get(a.shiftTypeId);
                      return (
                        <div
                          key={a.id}
                          className="rounded px-0.5 py-0.5 text-[10px] text-white"
                          style={{ background: s?.color || "#64748b" }}
                        >
                          {s?.name}
                        </div>
                      );
                    })}
                  </td>
                );
              })}
              <td className="border bg-teal-50/40 p-1 text-center">
                <div className="font-black text-teal-900">
                  {toFaDigits(row.effectiveHours)} س
                </div>
                <div className="text-[9px] text-slate-500">
                  {toFaDigits(row.count)} ش ({toFaDigits(row.nights)} شب) • موظفی{" "}
                  {toFaDigits(row.netRequired)}
                </div>
                <div className="text-[9px] font-bold">
                  {row.diff > 0
                    ? `+${toFaDigits(row.diff)} اضافه‌کار`
                    : `${toFaDigits(Math.abs(row.diff))} کسر`}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="bg-slate-100 font-black">
            <td className="border p-2">جمع کل بخش</td>
            {days.map((d) => {
              const ds = toDateOnly(d);
              const cnt = allAssignments.filter((a) => a.date === ds).length;
              return (
                <td key={ds} className="border p-1 text-center">
                  {toFaDigits(cnt)}
                </td>
              );
            })}
            <td className="border bg-teal-100 p-1.5 text-center text-teal-950">
              <div>{toFaDigits(Math.round(grandEffectiveHours * 10) / 10)} س (با ضریب)</div>
              <div className="text-[9px] font-normal">
                {toFaDigits(grandShifts)} شیفت • خام {toFaDigits(Math.round(grandRawHours * 10) / 10)} • موظفی{" "}
                {toFaDigits(Math.round(grandNetRequired * 10) / 10)} • +
                {toFaDigits(Math.round(grandOvertime * 10) / 10)} اضافه‌کار
              </div>
            </td>
          </tr>
        </tfoot>
      </table>
      <p className="text-center text-xs text-slate-400">
        سامانه مترون — چاپ‌شده در {formatJalaliLong(new Date())}
      </p>
    </div>
  );
}

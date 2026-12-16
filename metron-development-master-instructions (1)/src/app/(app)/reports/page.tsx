import { db } from "@/db";
import {
  assignments,
  attendanceRecords,
  holidays,
  personnel,
  planningPeriods,
  requests,
  shiftTypes,
  units,
} from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { formatJalaliLong, toFaDigits } from "@/lib/jalali";
import {
  getFallbackSessionToken,
  getSessionUser,
  getUserUnitScope,
  hasPermission,
} from "@/lib/auth";
import { getShiftPolicy } from "@/lib/shift-policy";
import {
  calculateProductivityBreakdown,
  calculateShiftEffectiveMinutes,
  countEffectiveLeaveDays,
} from "@/lib/shift-policy-shared";
import PrintButton from "@/components/print-button";
import AttendanceReportPanel from "@/components/attendance-report-panel";

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  const [params, fallbackToken, me] = await Promise.all([
    searchParams,
    getFallbackSessionToken(),
    getSessionUser(),
  ]);
  const scope = getUserUnitScope(me);
  if (scope.missingUnit) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 shadow-sm">
        <h1 className="text-lg font-black text-amber-900">بخش شما در حساب کاربری مشخص نشده است</h1>
        <p className="mt-2 text-sm text-amber-800">
          برای مشاهده گزارش کارکرد بخش خود، مدیر سامانه باید واحد شما را تعیین کند.
        </p>
      </div>
    );
  }

  const [
    rawPeriods,
    rawAssignments,
    rawPersonnel,
    allShifts,
    allUnits,
    allHolidays,
    approvedReqs,
    allAttendance,
    policy,
  ] = await Promise.all([
    db.select().from(planningPeriods).orderBy(desc(planningPeriods.createdAt)),
    db.select().from(assignments),
    db.select().from(personnel),
    db.select().from(shiftTypes),
    db.select().from(units),
    db.select().from(holidays),
    db.select().from(requests).where(eq(requests.status, "approved")),
    db.select().from(attendanceRecords),
    getShiftPolicy(),
  ]);

  const allPeriods = scope.restricted
    ? rawPeriods.filter((p) => p.unitId === scope.unitId)
    : rawPeriods;
  const allPersonnel = scope.restricted
    ? rawPersonnel.filter((p) => p.unitId === scope.unitId)
    : rawPersonnel;
  const allAssignments = scope.restricted
    ? rawAssignments.filter((a) => a.unitId === scope.unitId)
    : rawAssignments;

  const periodId = params.period ? Number(params.period) : allPeriods[0]?.id || null;
  const selectedPeriod = allPeriods.find((p) => p.id === periodId) || null;
  const filtered = periodId
    ? allAssignments.filter((a) => a.periodId === periodId)
    : allAssignments;

  const holidaySet = new Set(allHolidays.map((h) => h.date));
  const officialHolidaySet = new Set(allHolidays.filter((h) => h.isOfficial).map((h) => h.date));
  const unitMap = new Map(allUnits.map((u) => [u.id, u]));
  const shiftMap = new Map(allShifts.map((s) => [s.id, s]));
  const attMap = new Map(
    allAttendance
      .filter((r) => !periodId || r.periodId === periodId)
      .map((r) => [r.personnelId, r])
  );

  // Effective approved leave days per person inside the selected period (ماده ۷۷)
  const leaveDaysByPerson = new Map<number, number>();
  for (const r of approvedReqs) {
    if (r.type !== "leave" || !r.startDate || !r.endDate) continue;
    const clampedStart =
      selectedPeriod && r.startDate < selectedPeriod.startDate
        ? selectedPeriod.startDate
        : r.startDate;
    const clampedEnd =
      selectedPeriod && r.endDate > selectedPeriod.endDate ? selectedPeriod.endDate : r.endDate;
    if (clampedEnd < clampedStart) continue;
    const isEarned = !(r.leaveSubtype || r.title).includes("استعلاجی");
    const eff = countEffectiveLeaveDays({
      startDate: clampedStart,
      endDate: clampedEnd,
      officialHolidaySet,
      excludeOfficialHolidays: policy.excludeOfficialHolidaysFromLeave,
      isEarnedLeave: isEarned,
    }).effectiveDays;
    leaveDaysByPerson.set(r.personnelId, (leaveDaysByPerson.get(r.personnelId) || 0) + eff);
  }

  const byPerson = new Map<
    number,
    { rawHours: number; effectiveHours: number; count: number; nights: number; holidays: number }
  >();

  for (const a of filtered) {
    const s = shiftMap.get(a.shiftTypeId);
    const isHol = holidaySet.has(a.date) || formatJalaliLong(a.date).startsWith("جمعه");
    const eff = calculateShiftEffectiveMinutes({
      durationMinutes: s?.durationMinutes || 0,
      shiftType: s?.type || "morning",
      isHoliday: isHol,
      policy,
    });
    const cur = byPerson.get(a.personnelId) || {
      rawHours: 0,
      effectiveHours: 0,
      count: 0,
      nights: 0,
      holidays: 0,
    };
    cur.rawHours += eff.rawMinutes / 60;
    cur.effectiveHours += eff.effectiveMinutes / 60;
    cur.count += 1;
    if (s?.type === "night") cur.nights += 1;
    if (isHol) cur.holidays += 1;
    byPerson.set(a.personnelId, cur);
  }

  const reportRows = [...byPerson.entries()].map(([pid, v]) => {
    const p = allPersonnel.find((x) => x.id === pid);
    const unitHardship = p?.unitId ? unitMap.get(p.unitId)?.hardshipReductionHours ?? 1 : 1;
    const leaveDays = leaveDaysByPerson.get(pid) || 0;
    const prod = calculateProductivityBreakdown({
      baseMonthlyHours: p?.requiredHoursMonthly || 176,
      yearsOfService: p?.yearsOfService || 0,
      hardshipReductionHours:
        p && p.hardshipReductionHours !== null && p.hardshipReductionHours !== undefined
          ? p.hardshipReductionHours
          : unitHardship,
      isRotatingShift: p?.isRotatingShift ?? true,
      nursingPassHoursMonthly: p?.nursingPassHoursMonthly || 0,
      approvedLeaveDaysInMonth: leaveDays,
      personProductivityEnabled: p?.productivityLawEnabled ?? true,
      policy,
    });
    const att = attMap.get(pid);
    return {
      personnelId: pid,
      personnelCode: p?.personnelCode || "",
      fullName: p ? `${p.firstName} ${p.lastName}` : String(pid),
      yearsOfService: p?.yearsOfService || 0,
      weeklyReduction: prod.totalWeeklyReduction,
      shiftCount: v.count,
      nights: v.nights,
      holidayShifts: v.holidays,
      rawHours: Math.round(v.rawHours * 10) / 10,
      effectiveHours: Math.round(v.effectiveHours * 10) / 10,
      netRequiredHours: prod.netMonthlyRequiredHours,
      leaveDaysInMonth: leaveDays,
      actualWorkedHours:
        att?.actualWorkedHours !== null && att?.actualWorkedHours !== undefined
          ? att.actualWorkedHours
          : null,
      delayMinutes: att?.delayMinutes || 0,
      status: att?.status || "draft",
      notes: att?.notes || null,
    };
  });

  const byShift = new Map<number, number>();
  for (const a of filtered) byShift.set(a.shiftTypeId, (byShift.get(a.shiftTypeId) || 0) + 1);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black">گزارش و تحلیل کارکرد (مطابق آیین‌نامه بهره‌وری)</h1>
          <p className="text-xs text-slate-500">
            محاسبه ساعات واقعی، ساعات با ضریب شب و تعطیلات، ثبت تأخیر ماهانه، کسر بهره‌وری، تأیید مسئول و خروجی حقوق و دستمزد
          </p>
        </div>
        <form className="no-print flex flex-wrap gap-2">
          {fallbackToken && <input type="hidden" name="_ms" value={fallbackToken} />}
          <select
            name="period"
            className="rounded-xl border bg-white px-3 py-2 text-sm"
            defaultValue={periodId || ""}
          >
            {allPeriods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <button className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-bold text-white">
            نمایش
          </button>
          <PrintButton />
        </form>
      </div>

      {/* Active Policy Banner */}
      <div className="flex flex-wrap gap-2 rounded-2xl border border-teal-200 bg-teal-50/60 p-3.5 text-xs text-teal-950">
        <span>
          ضریب شب: <b>×{toFaDigits(policy.nightCoefficient)}</b>
        </span>
        <span>
          • ضریب تعطیل:{" "}
          <b>
            {policy.holidayCalcMode === "fixed_hours"
              ? `ثابت (${toFaDigits(policy.holidayDayShiftFixedHours)} / ${toFaDigits(policy.holidayNightShiftFixedHours)} س)`
              : `×${toFaDigits(policy.holidayCoefficient)}`}
          </b>
        </span>
        {policy.eveningCoefficient > 1 && (
          <span>
            • ضریب عصر: <b>×{toFaDigits(policy.eveningCoefficient)}</b>
          </span>
        )}
        <span>
          • زمان تحویل شیفت:{" "}
          <b>
            {toFaDigits(policy.handoverMinutes)} دقیقه (
            {policy.includeHandoverInWorkedHours ? "لحاظ در کارکرد" : "جدا از کارکرد"})
          </b>
        </span>
        <span>
          • سقف اضافه‌کاری ماهانه: <b>{toFaDigits(policy.maxMonthlyOvertimeHours)} ساعت</b>
        </span>
        <span>
          • تأخیر مجاز ماهانه: <b>{toFaDigits(policy.allowedMonthlyDelayMinutes)} دقیقه</b>
        </span>
        {policy.excludeOfficialHolidaysFromLeave && (
          <span>
            • ماده ۷۷: <b>عدم کسر تعطیلات رسمی در مرخصی استحقاقی</b>
          </span>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <AttendanceReportPanel
          periodId={periodId}
          rows={reportRows}
          policy={policy}
          canEdit={hasPermission(me, "schedule.manage") || hasPermission(me, "personnel.manage")}
          canApprove={hasPermission(me, "schedule.approve") || hasPermission(me, "personnel.manage")}
        />

        <div className="rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="font-bold">توزیع انواع شیفت</h2>
          <div className="mt-3 space-y-2">
            {[...byShift.entries()].map(([sid, c]) => {
              const s = shiftMap.get(sid);
              const total = filtered.length || 1;
              const pct = Math.round((c / total) * 100);
              return (
                <div key={sid}>
                  <div className="flex justify-between text-sm">
                    <span>{s?.name}</span>
                    <span>
                      {toFaDigits(c)} ({toFaDigits(pct)}٪)
                    </span>
                  </div>
                  <div className="mt-1 h-2 rounded-full bg-slate-100">
                    <div
                      className="h-2 rounded-full"
                      style={{ width: `${pct}%`, background: s?.color || "#3b82f6" }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-4 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">
            مبالغ ریالی و احکام حقوقی بدون فرمول مصوب کارگزینی محاسبه نمی‌شود؛ این گزارش و خروجی Excel صرفاً ساعات واقعی، ساعات با ضرایب بهره‌وری، تأخیرها و اضافه‌کاری را برای واحد حقوق و دستمزد آماده می‌کند.
          </p>
        </div>
      </div>
    </div>
  );
}

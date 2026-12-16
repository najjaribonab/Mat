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
import { getSessionUser, getUserUnitScope, hasPermission } from "@/lib/auth";
import { getShiftPolicy } from "@/lib/shift-policy";
import {
  calculateDelayImpact,
  calculateProductivityBreakdown,
  calculateShiftEffectiveMinutes,
  countEffectiveLeaveDays,
} from "@/lib/shift-policy-shared";
import { formatJalaliLong } from "@/lib/jalali";
import * as XLSX from "xlsx";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await getSessionUser(req);
  if (!user) return new Response("احراز هویت لازم است", { status: 401 });
  if (!hasPermission(user, "reports.view") && !hasPermission(user, "personnel.manage")) {
    return new Response("دسترسی ندارید", { status: 403 });
  }

  const scope = getUserUnitScope(user);
  if (scope.missingUnit) return new Response("واحد شما تعیین نشده است", { status: 403 });

  const url = new URL(req.url);
  const reqPeriodId = url.searchParams.get("period")
    ? Number(url.searchParams.get("period"))
    : null;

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
  const unitAssignments = scope.restricted
    ? rawAssignments.filter((a) => a.unitId === scope.unitId)
    : rawAssignments;

  const periodId = reqPeriodId || allPeriods[0]?.id || null;
  const selectedPeriod = periodId ? allPeriods.find((p) => p.id === periodId) || null : null;
  const filtered = periodId
    ? unitAssignments.filter((a) => a.periodId === periodId)
    : unitAssignments;

  const holidaySet = new Set(allHolidays.map((h) => h.date));
  const officialHolidaySet = new Set(allHolidays.filter((h) => h.isOfficial).map((h) => h.date));
  const shiftMap = new Map(allShifts.map((s) => [s.id, s]));
  const unitMap = new Map(allUnits.map((u) => [u.id, u]));
  const attMap = new Map(
    allAttendance
      .filter((r) => !periodId || r.periodId === periodId)
      .map((r) => [r.personnelId, r])
  );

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

  const rows = [...byPerson.entries()].map(([pid, v]) => {
    const p = allPersonnel.find((x) => x.id === pid);
    const unit = p?.unitId ? unitMap.get(p.unitId) : null;
    const att = attMap.get(pid);
    const prod = calculateProductivityBreakdown({
      baseMonthlyHours: p?.requiredHoursMonthly || 176,
      yearsOfService: p?.yearsOfService || 0,
      hardshipReductionHours:
        p && p.hardshipReductionHours !== null && p.hardshipReductionHours !== undefined
          ? p.hardshipReductionHours
          : unit?.hardshipReductionHours ?? 1,
      isRotatingShift: p?.isRotatingShift ?? true,
      nursingPassHoursMonthly: p?.nursingPassHoursMonthly || 0,
      approvedLeaveDaysInMonth: leaveDaysByPerson.get(pid) || 0,
      personProductivityEnabled: p?.productivityLawEnabled ?? true,
      policy,
    });
    const delayImpact = calculateDelayImpact(att?.delayMinutes || 0, policy);
    const baseWorked =
      att?.actualWorkedHours !== null && att?.actualWorkedHours !== undefined
        ? att.actualWorkedHours
        : Math.round(v.effectiveHours * 10) / 10;
    const finalWorked = Math.max(
      0,
      Math.round((baseWorked - delayImpact.deductedFromWorkHours) * 10) / 10
    );
    const diff = Math.round((finalWorked - prod.netMonthlyRequiredHours) * 10) / 10;

    return {
      "دوره": selectedPeriod?.title || "کل دوره‌ها",
      "کد پرسنلی": p?.personnelCode || "",
      "نام و نام خانوادگی": p ? `${p.firstName} ${p.lastName}` : String(pid),
      "بخش": unit?.name || "",
      "سنوات (سال)": p?.yearsOfService || 0,
      "تعداد شیفت": v.count,
      "تعداد شب": v.nights,
      "شیفت تعطیل": v.holidays,
      "ساعات خام": Math.round(v.rawHours * 10) / 10,
      "ساعات با ضریب بهره‌وری": Math.round(v.effectiveHours * 10) / 10,
      "موظفی خالص ماه": prod.netMonthlyRequiredHours,
      "تأخیر ماهانه (دقیقه)": delayImpact.delayMinutes,
      "انتقال تأخیر به مرخصی (دقیقه)": delayImpact.chargedToLeaveMinutes,
      "کسر تأخیر از کارکرد (ساعت)": delayImpact.deductedFromWorkHours,
      "کارکرد نهایی مؤثر (ساعت)": finalWorked,
      "اضافه‌کاری (ساعت)": diff > 0 ? diff : 0,
      "کسر کار (ساعت)": diff < 0 ? Math.abs(diff) : 0,
      "وضعیت تأیید": att?.status === "approved" ? "تأییدشده" : "پیش‌نویس",
    };
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  ws["!cols"] = [
    { wch: 24 },
    { wch: 12 },
    { wch: 20 },
    { wch: 16 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 12 },
    { wch: 18 },
    { wch: 14 },
    { wch: 16 },
    { wch: 20 },
    { wch: 18 },
    { wch: 18 },
    { wch: 14 },
    { wch: 14 },
    { wch: 12 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "کارکرد حقوق و دستمزد");
  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

  return new Response(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": "attachment; filename=metron-payroll-attendance.xlsx",
    },
  });
}

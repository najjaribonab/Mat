import { NextResponse } from "next/server";
import { db } from "@/db";
import {
  assignments,
  holidays,
  hospitals,
  jobGroups,
  personnel,
  planningPeriods,
  requests,
  shiftTypes,
  staffingNeeds,
  units,
} from "@/db/schema";
import { and, desc, eq } from "drizzle-orm";
import {
  canAccessUnit,
  getSessionUser,
  getUserUnitScope,
  hasPermission,
} from "@/lib/auth";
import { dateOnlyToJalali, jalaliMonthRange, nowJalali } from "@/lib/jalali";
import { getExternalAssignmentsForStaff } from "@/lib/schedule-queries";
import { getUnitProposalsForMonth } from "@/lib/nurse-queries";
import { getShiftPolicy } from "@/lib/shift-policy";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const me = await getSessionUser(req);
  if (!me) {
    return NextResponse.json({ ok: false, error: "احراز هویت لازم است" }, { status: 401 });
  }
  if (me.role === "staff" && !hasPermission(me, "schedule.manage")) {
    return NextResponse.json(
      { ok: false, error: "پرستاران جهت مشاهده شیفت‌های نهایی‌شده از کارتابل پرستار استفاده نمایند" },
      { status: 403 }
    );
  }
  if (!hasPermission(me, "schedule.view") && !hasPermission(me, "schedule.manage")) {
    return NextResponse.json({ ok: false, error: "دسترسی ندارید" }, { status: 403 });
  }

  const scope = getUserUnitScope(me);
  if (scope.missingUnit) {
    return NextResponse.json(
      { ok: false, error: "بخش (واحد) شما در حساب کاربری مشخص نشده است" },
      { status: 403 }
    );
  }

  const url = new URL(req.url);
  const reqUnitId = url.searchParams.get("unitId") ? Number(url.searchParams.get("unitId")) : null;
  const reqPeriodId = url.searchParams.get("periodId")
    ? Number(url.searchParams.get("periodId"))
    : null;
  const jy = url.searchParams.get("jy") ? Number(url.searchParams.get("jy")) : null;
  const jm = url.searchParams.get("jm") ? Number(url.searchParams.get("jm")) : null;

  const [allUnits, allHospitals] = await Promise.all([
    db.select().from(units).where(eq(units.isActive, true)),
    db.select().from(hospitals),
  ]);
  const unitId = scope.restricted
    ? scope.unitId!
    : reqUnitId || allUnits[0]?.id || null;

  if (!unitId || !canAccessUnit(me, unitId)) {
    return NextResponse.json({ ok: false, error: "شما به این بخش دسترسی ندارید" }, { status: 403 });
  }

  const currentUnit = allUnits.find((u) => u.id === unitId);
  const currentHospitalId = currentUnit?.hospitalId || 0;
  const hospitalMap = new Map(allHospitals.map((h) => [h.id, h.name]));

  const [unitPeriods, unitStaff, allShifts, allJobGroups, unitNeeds, allHolidays, approvedReqs] =
    await Promise.all([
      db
        .select()
        .from(planningPeriods)
        .where(eq(planningPeriods.unitId, unitId))
        .orderBy(desc(planningPeriods.startDate)),
      db
        .select()
        .from(personnel)
        .where(and(eq(personnel.unitId, unitId), eq(personnel.status, "active")))
        .orderBy(personnel.id),
      db.select().from(shiftTypes).where(eq(shiftTypes.isActive, true)).orderBy(shiftTypes.id),
      db.select().from(jobGroups),
      db.select().from(staffingNeeds).where(eq(staffingNeeds.unitId, unitId)),
      db.select().from(holidays),
      db.select().from(requests).where(eq(requests.status, "approved")),
    ]);

  let activePeriod: (typeof planningPeriods.$inferSelect) | null = null;
  if (reqPeriodId) {
    activePeriod = unitPeriods.find((p) => p.id === reqPeriodId) || null;
  } else if (jy && jm && jm >= 1 && jm <= 12) {
    const range = jalaliMonthRange(jy, jm);
    activePeriod =
      unitPeriods.find(
        (p) => p.startDate === range.startDateOnly && p.endDate === range.endDateOnly
      ) || null;
  } else {
    activePeriod = unitPeriods[0] || null;
  }

  const rangeFallback =
    jy && jm && jm >= 1 && jm <= 12
      ? jalaliMonthRange(jy, jm)
      : (() => {
          const n = nowJalali();
          return jalaliMonthRange(n.jy, n.jm);
        })();
  const rangeStart = activePeriod ? activePeriod.startDate : rangeFallback.startDateOnly;
  const rangeEnd = activePeriod ? activePeriod.endDate : rangeFallback.endDateOnly;

  const effectiveJalali = activePeriod
    ? dateOnlyToJalali(activePeriod.startDate) || nowJalali()
    : jy && jm
      ? { jy, jm }
      : nowJalali();

  const staffIdsList = unitStaff.map((s) => s.id);
  const [periodAssignments, externalAssignments, unitProposals, shiftPolicy] = await Promise.all([
    activePeriod
      ? db.select().from(assignments).where(eq(assignments.periodId, activePeriod.id))
      : Promise.resolve([]),
    getExternalAssignmentsForStaff({
      personnelIds: staffIdsList,
      currentUnitId: unitId,
      currentHospitalId,
      startDate: rangeStart,
      endDate: rangeEnd,
    }),
    getUnitProposalsForMonth({
      unitId,
      jy: effectiveJalali.jy,
      jm: effectiveJalali.jm,
    }),
    getShiftPolicy(),
  ]);

  const staffIds = new Set(staffIdsList);
  const jobMap = new Map(allJobGroups.map((g) => [g.id, g.name]));

  return NextResponse.json(
    {
      ok: true,
      unitId,
      hospitalName: hospitalMap.get(currentHospitalId) || "",
      periods: unitPeriods,
      activePeriod,
      staff: unitStaff.map((p) => ({
        id: p.id,
        personnelCode: p.personnelCode,
        firstName: p.firstName,
        lastName: p.lastName,
        unitId: p.unitId,
        jobGroupName: p.jobGroupId ? jobMap.get(p.jobGroupId) || "پرستار" : "پرستار",
        requiredHoursMonthly: p.requiredHoursMonthly,
        maxConsecutiveShifts: p.maxConsecutiveShifts,
        minRestHours: p.minRestHours,
        maxNightPerMonth: p.maxNightPerMonth,
        yearsOfService: p.yearsOfService,
        hardshipReductionHours: p.hardshipReductionHours,
        isRotatingShift: p.isRotatingShift,
        nursingPassHoursMonthly: p.nursingPassHoursMonthly,
        productivityLawEnabled: p.productivityLawEnabled,
        allowedShiftTypeIds: (p.allowedShiftTypeIds as number[] | null) || [],
      })),
      shifts: allShifts.map((s) => ({
        id: s.id,
        name: s.name,
        code: s.code,
        startTime: s.startTime.slice(0, 5),
        endTime: s.endTime.slice(0, 5),
        durationMinutes: s.durationMinutes,
        type: s.type,
        color: s.color,
      })),
      assignments: periodAssignments.map((a) => ({
        id: a.id,
        periodId: a.periodId,
        personnelId: a.personnelId,
        unitId: a.unitId,
        shiftTypeId: a.shiftTypeId,
        date: a.date,
        status: a.status,
        notes: a.notes,
      })),
      externalAssignments,
      proposals: unitProposals,
      policy: shiftPolicy,
      needs: unitNeeds.map((n) => ({
        id: n.id,
        unitId: n.unitId,
        shiftTypeId: n.shiftTypeId,
        date: n.date,
        minCount: n.minCount,
        targetCount: n.targetCount,
      })),
      holidays: allHolidays.map((h) => ({
        date: h.date,
        title: h.title,
        isOfficial: h.isOfficial,
      })),
      approvedLeaves: approvedReqs
        .filter((r) => staffIds.has(r.personnelId) && (r.type === "leave" || r.type === "no_assign"))
        .map((r) => ({
          id: r.id,
          personnelId: r.personnelId,
          type: r.type,
          title: r.title,
          startDate: r.startDate,
          endDate: r.endDate,
          targetDate: r.targetDate,
        })),
    },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

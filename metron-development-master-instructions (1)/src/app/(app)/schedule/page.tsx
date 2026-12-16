import { db } from "@/db";
import {
  planningPeriods,
  hospitals,
  units,
  personnel,
  shiftTypes,
  assignments,
  staffingNeeds,
  holidays,
  jobGroups,
  requests,
} from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import {
  getSessionUser,
  getUserUnitScope,
  hasPermission,
} from "@/lib/auth";
import { dateOnlyToJalali, jalaliMonthRange, nowJalali } from "@/lib/jalali";
import { getExternalAssignmentsForStaff } from "@/lib/schedule-queries";
import { getNursePortalData, getUnitProposalsForMonth } from "@/lib/nurse-queries";
import { getShiftPolicy } from "@/lib/shift-policy";
import HeadNurseScheduler from "@/components/head-nurse-scheduler";
import NurseWorkbench from "@/components/nurse-workbench";

export default async function SchedulePage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; unit?: string }>;
}) {
  const [params, me] = await Promise.all([searchParams, getSessionUser()]);
  if (!me) return null;

  if (me.role === "staff" && !hasPermission(me, "schedule.manage")) {
    if (!me.personnelId) {
      return (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 shadow-sm">
          <h1 className="text-lg font-black text-amber-900">
            حساب کاربری شما به پرونده پرسنلی متصل نشده است
          </h1>
        </div>
      );
    }
    const cur = nowJalali();
    const nurseData = await getNursePortalData({
      personnelId: me.personnelId,
      jy: cur.jy,
      jm: cur.jm,
    });
    if (nurseData) {
      return <NurseWorkbench initialData={nurseData} initialTab="finalized" />;
    }
    return null;
  }

  const scope = getUserUnitScope(me);

  if (!hasPermission(me, "schedule.view") && !hasPermission(me, "schedule.manage")) {
    return (
      <div className="rounded-2xl bg-white p-6 text-center shadow-sm">
        <h1 className="text-lg font-black text-slate-800">عدم دسترسی به جدول شیفت‌بندی</h1>
        <p className="mt-2 text-sm text-slate-500">
          گروه دسترسی شما مجوز مشاهده یا ثبت برنامه شیفت را ندارد.
        </p>
      </div>
    );
  }

  if (scope.missingUnit) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 shadow-sm">
        <h1 className="text-lg font-black text-amber-900">
          بخش (واحد) شما هنوز در حساب کاربری تعیین نشده است
        </h1>
        <p className="mt-2 text-sm leading-7 text-amber-800">
          برای رعایت امنیت و تفکیک بخش‌ها، هر سرپرستار فقط پرستاران بخش خودش را شیفت‌بندی می‌کند. لطفاً از مدیر سامانه بخواهید در «تنظیمات و دسترسی‌ها ← ویرایش کاربر»، بخش تحت سرپرستی شما را مشخص کند.
        </p>
      </div>
    );
  }

  const [
    allHospitals,
    allUnits,
    allActivePersonnel,
    allShifts,
    allJobGroups,
    allHolidays,
    allApprovedReqs,
  ] = await Promise.all([
    db.select().from(hospitals).orderBy(hospitals.id),
    db.select().from(units).where(eq(units.isActive, true)).orderBy(units.id),
    db.select().from(personnel).where(eq(personnel.status, "active")).orderBy(personnel.id),
    db.select().from(shiftTypes).where(eq(shiftTypes.isActive, true)).orderBy(shiftTypes.id),
    db.select().from(jobGroups),
    db.select().from(holidays),
    db.select().from(requests).where(eq(requests.status, "approved")),
  ]);

  const hospitalMap = new Map(allHospitals.map((h) => [h.id, h.name]));
  const visibleUnits = scope.restricted
    ? allUnits.filter((u) => u.id === scope.unitId)
    : allUnits;

  if (visibleUnits.length === 0) {
    return (
      <div className="rounded-2xl bg-white p-6 text-center shadow-sm">
        <h1 className="text-lg font-black text-slate-800">هیچ بخش فعالی یافت نشد</h1>
        <p className="mt-2 text-sm text-slate-500">
          ابتدا در بخش «واحدها و بیمارستان» حداقل یک واحد فعال تعریف کنید.
        </p>
      </div>
    );
  }

  const requestedPeriodId = params.period ? Number(params.period) : null;
  const requestedUnitId = params.unit ? Number(params.unit) : null;

  let initialUnitId = scope.restricted
    ? scope.unitId!
    : visibleUnits.find((u) => u.id === requestedUnitId)?.id || visibleUnits[0].id;

  let requestedPeriodRow: (typeof planningPeriods.$inferSelect) | null = null;
  if (requestedPeriodId) {
    const pRows = await db
      .select()
      .from(planningPeriods)
      .where(eq(planningPeriods.id, requestedPeriodId))
      .limit(1);
    const candidate = pRows[0] || null;
    if (candidate) {
      if (!scope.restricted || candidate.unitId === scope.unitId) {
        requestedPeriodRow = candidate;
        if (candidate.unitId && visibleUnits.some((u) => u.id === candidate.unitId)) {
          initialUnitId = candidate.unitId;
        }
      }
    }
  }

  const unitPeriods = await db
    .select()
    .from(planningPeriods)
    .where(eq(planningPeriods.unitId, initialUnitId))
    .orderBy(desc(planningPeriods.startDate));

  const curJalali = nowJalali();
  const curMonthRange = jalaliMonthRange(curJalali.jy, curJalali.jm);
  const initialActivePeriod =
    requestedPeriodRow ||
    unitPeriods.find(
      (p) => p.startDate === curMonthRange.startDateOnly && p.endDate === curMonthRange.endDateOnly
    ) ||
    unitPeriods[0] ||
    null;

  const initialUnitRow = visibleUnits.find((u) => u.id === initialUnitId);
  const unitStaff = allActivePersonnel.filter((p) => p.unitId === initialUnitId);
  const unitStaffIdsList = unitStaff.map((p) => p.id);
  const unitStaffIds = new Set(unitStaffIdsList);

  const rangeStart = initialActivePeriod
    ? initialActivePeriod.startDate
    : curMonthRange.startDateOnly;
  const rangeEnd = initialActivePeriod
    ? initialActivePeriod.endDate
    : curMonthRange.endDateOnly;

  const activeJalali = initialActivePeriod
    ? dateOnlyToJalali(initialActivePeriod.startDate) || curJalali
    : curJalali;

  const [initialAssignments, initialNeeds, initialExternalAssignments, initialProposals, shiftPolicy] =
    await Promise.all([
      initialActivePeriod
        ? db.select().from(assignments).where(eq(assignments.periodId, initialActivePeriod.id))
        : Promise.resolve([]),
      db.select().from(staffingNeeds).where(eq(staffingNeeds.unitId, initialUnitId)),
      getExternalAssignmentsForStaff({
        personnelIds: unitStaffIdsList,
        currentUnitId: initialUnitId,
        currentHospitalId: initialUnitRow?.hospitalId || 0,
        startDate: rangeStart,
        endDate: rangeEnd,
      }),
      getUnitProposalsForMonth({
        unitId: initialUnitId,
        jy: activeJalali.jy,
        jm: activeJalali.jm,
      }),
      getShiftPolicy(),
    ]);

  const jobMap = new Map(allJobGroups.map((g) => [g.id, g.name]));

  const unitOptions = visibleUnits.map((u) => ({
    id: u.id,
    hospitalId: u.hospitalId,
    hospitalName: hospitalMap.get(u.hospitalId) || "بیمارستان",
    name: u.name,
    code: u.code,
    minStaff: u.minStaff,
    hardshipReductionHours: u.hardshipReductionHours,
    isSpecialWard: u.isSpecialWard,
    staffCount: allActivePersonnel.filter((p) => p.unitId === u.id).length,
  }));

  return (
    <HeadNurseScheduler
      units={unitOptions}
      initialUnitId={initialUnitId}
      isUnitLocked={scope.restricted}
      initialPeriods={unitPeriods.map((p) => ({
        id: p.id,
        title: p.title,
        hospitalId: p.hospitalId,
        unitId: p.unitId,
        startDate: p.startDate,
        endDate: p.endDate,
        status: p.status,
        version: p.version,
      }))}
      initialActivePeriod={
        initialActivePeriod
          ? {
              id: initialActivePeriod.id,
              title: initialActivePeriod.title,
              hospitalId: initialActivePeriod.hospitalId,
              unitId: initialActivePeriod.unitId,
              startDate: initialActivePeriod.startDate,
              endDate: initialActivePeriod.endDate,
              status: initialActivePeriod.status,
              version: initialActivePeriod.version,
            }
          : null
      }
      initialStaff={unitStaff.map((p) => ({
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
      }))}
      shifts={allShifts.map((s) => ({
        id: s.id,
        name: s.name,
        code: s.code,
        startTime: s.startTime.slice(0, 5),
        endTime: s.endTime.slice(0, 5),
        durationMinutes: s.durationMinutes,
        type: s.type,
        color: s.color,
      }))}
      initialAssignments={initialAssignments.map((a) => ({
        id: a.id,
        periodId: a.periodId,
        personnelId: a.personnelId,
        unitId: a.unitId,
        shiftTypeId: a.shiftTypeId,
        date: a.date,
        status: a.status,
        notes: a.notes,
      }))}
      initialExternalAssignments={initialExternalAssignments}
      initialProposals={initialProposals}
      initialNeeds={initialNeeds.map((n) => ({
        id: n.id,
        unitId: n.unitId,
        shiftTypeId: n.shiftTypeId,
        date: n.date,
        minCount: n.minCount,
        targetCount: n.targetCount,
      }))}
      holidays={allHolidays.map((h) => ({
        date: h.date,
        title: h.title,
        isOfficial: h.isOfficial,
      }))}
      initialLeaves={allApprovedReqs
        .filter(
          (r) =>
            unitStaffIds.has(r.personnelId) &&
            (r.type === "leave" || r.type === "no_assign")
        )
        .map((r) => ({
          id: r.id,
          personnelId: r.personnelId,
          type: r.type,
          title: r.title,
          startDate: r.startDate,
          endDate: r.endDate,
          targetDate: r.targetDate,
        }))}
      policy={shiftPolicy}
      canManage={hasPermission(me, "schedule.manage")}
      canApprove={hasPermission(me, "schedule.approve")}
      canPublish={hasPermission(me, "schedule.publish")}
    />
  );
}

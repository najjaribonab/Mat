import { db } from "@/db";
import { requests, personnel, shiftTypes, units } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { getSessionUser, getUserUnitScope, hasPermission } from "@/lib/auth";
import { getShiftPolicy } from "@/lib/shift-policy";
import RequestsWorkbench from "@/components/requests-workbench";

export default async function RequestsPage() {
  const me = await getSessionUser();
  const scope = getUserUnitScope(me);

  if (scope.missingUnit) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 shadow-sm">
        <h1 className="text-lg font-black text-amber-900">بخش شما در حساب کاربری مشخص نشده است</h1>
        <p className="mt-2 text-sm text-amber-800">
          برای مشاهده و ثبت درخواست‌های پرستاران بخش خود، مدیر سامانه باید واحد شما را تعیین کند.
        </p>
      </div>
    );
  }

  const [allRequests, rawPersonnel, allUnits, allShifts, policy] = await Promise.all([
    db.select().from(requests).orderBy(desc(requests.createdAt)),
    db.select().from(personnel).orderBy(personnel.id),
    db.select().from(units),
    db.select().from(shiftTypes).where(eq(shiftTypes.isActive, true)).orderBy(shiftTypes.id),
    getShiftPolicy(),
  ]);

  const unitMap = new Map(allUnits.map((u) => [u.id, u.name]));
  const canNursingApprove = hasPermission(me, "requests.nursing_approve");

  // Nursing Office sees all hospital requests; unit-restricted head nurse sees only their unit's requests; staff sees own requests
  const visiblePersonnel =
    scope.restricted && !canNursingApprove
      ? rawPersonnel.filter((p) => p.unitId === scope.unitId)
      : rawPersonnel;
  const allowedPersonnelIds = new Set(visiblePersonnel.map((p) => p.id));

  const visibleRequests =
    me?.role === "staff" && me.personnelId
      ? allRequests.filter((r) => r.personnelId === me.personnelId)
      : scope.restricted && !canNursingApprove
        ? allRequests.filter((r) => allowedPersonnelIds.has(r.personnelId))
        : allRequests;

  return (
    <RequestsWorkbench
      initialRequests={visibleRequests.map((r) => ({
        id: r.id,
        personnelId: r.personnelId,
        type: r.type,
        title: r.title,
        description: r.description,
        startDate: r.startDate,
        endDate: r.endDate,
        targetDate: r.targetDate,
        replacementPersonnelId: r.replacementPersonnelId,
        requestedShiftTypeId: r.requestedShiftTypeId,
        leaveSubtype: r.leaveSubtype,
        hourlyLeaveHours: r.hourlyLeaveHours,
        status: r.status,
        reviewNote: r.reviewNote,
        appliedAt: r.appliedAt ? r.appliedAt.toISOString() : null,
        appliedSummary: r.appliedSummary,
        createdAt: r.createdAt.toISOString(),
      }))}
      personnel={visiblePersonnel.map((p) => ({
        id: p.id,
        name: `${p.firstName} ${p.lastName}`,
        personnelCode: p.personnelCode,
        unitName: p.unitId ? unitMap.get(p.unitId) || "—" : "بدون بخش",
      }))}
      shifts={allShifts.map((s) => ({
        id: s.id,
        name: s.name,
        startTime: s.startTime.slice(0, 5),
        endTime: s.endTime.slice(0, 5),
      }))}
      selfPersonnelId={me?.personnelId || null}
      maxHourlyLeaveHours={policy.maxHourlyLeaveHoursPerShift}
      canCreate={hasPermission(me, "requests.create")}
      canNursingApprove={canNursingApprove}
    />
  );
}

import { db } from "@/db";
import { assignments, holidays, personnel, planningPeriods, shiftTypes, units } from "@/db/schema";
import { desc } from "drizzle-orm";
import { getSessionUser, getUserUnitScope, hasPermission } from "@/lib/auth";
import PersianCalendarView from "@/components/persian-calendar-view";

export default async function CalendarPage() {
  const [me, allHolidays, rawAssignments, allPeriods, allPersonnel, allShifts, allUnits] =
    await Promise.all([
      getSessionUser(),
      db.select().from(holidays).orderBy(desc(holidays.date)),
      db.select().from(assignments),
      db.select().from(planningPeriods),
      db.select().from(personnel),
      db.select().from(shiftTypes),
      db.select().from(units),
    ]);

  const finalizedPeriodIds = new Set(
    allPeriods
      .filter((pr) => pr.status === "published" || pr.status === "locked")
      .map((pr) => pr.id)
  );

  const scope = getUserUnitScope(me);
  const isStaffOnly = me?.role === "staff" && !hasPermission(me, "schedule.manage");
  const allAssignments = isStaffOnly
    ? me?.personnelId
      ? rawAssignments.filter(
          (a) => a.personnelId === me.personnelId && finalizedPeriodIds.has(a.periodId)
        )
      : []
    : scope.restricted
      ? scope.unitId
        ? rawAssignments.filter((a) => a.unitId === scope.unitId)
        : []
      : rawAssignments;

  const canManageHolidays = hasPermission(me, "settings.manage");

  const events = allAssignments.map((a) => {
    const p = allPersonnel.find((x) => x.id === a.personnelId);
    const s = allShifts.find((x) => x.id === a.shiftTypeId);
    const u = allUnits.find((x) => x.id === a.unitId);
    return {
      id: a.id,
      date: a.date,
      personnelName: p ? `${p.firstName} ${p.lastName}` : "نامشخص",
      shiftName: s?.name || "شیفت",
      shiftColor: s?.color || "#0d9488",
      unitName: u?.name || "واحد",
    };
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black">تقویم هجری شمسی و تعطیلات</h1>
        <p className="text-sm text-slate-500">
          مشاهده تقویم رسمی ایران، تعطیلات اختصاصی بیمارستان و برنامه شیفت‌های هر روز به تاریخ شمسی
        </p>
      </div>
      <PersianCalendarView
        initialHolidays={allHolidays.map((h) => ({
          id: h.id,
          date: h.date,
          title: h.title,
          isOfficial: h.isOfficial,
        }))}
        events={events}
        canManageHolidays={canManageHolidays}
      />
    </div>
  );
}

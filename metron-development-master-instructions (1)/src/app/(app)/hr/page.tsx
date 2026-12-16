import { db } from "@/db";
import {
  hospitals,
  jobGroups,
  personnel,
  personnelTransfers,
  shiftTypes,
  skills,
  units,
} from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { getSessionUser, hasPermission } from "@/lib/auth";
import HrWorkbench from "@/components/hr-workbench";

export default async function HrPage() {
  const me = await getSessionUser();

  if (!hasPermission(me, "personnel.manage")) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 shadow-sm">
        <h1 className="text-lg font-black text-amber-900">
          دسترسی به کارتابل کارگزینی مجاز نیست
        </h1>
        <p className="mt-2 text-sm leading-7 text-amber-800">
          ثبت مشخصات، اضافه کردن پرسنل جدید، ویرایش پرونده و انتقال بین بخش‌ها مخصوص واحد <b>کارگزینی / منابع انسانی</b> است. سرپرستاران می‌توانند پرسنل بخش خود را در بخش «پرستاران و پرسنل» مشاهده نمایند.
        </p>
      </div>
    );
  }

  const [allPersonnel, allTransfers, allHospitals, allUnits, allGroups, allSkills, allShifts] =
    await Promise.all([
      db.select().from(personnel).orderBy(desc(personnel.createdAt)),
      db.select().from(personnelTransfers).orderBy(desc(personnelTransfers.createdAt)),
      db.select().from(hospitals).orderBy(hospitals.id),
      db.select().from(units).orderBy(units.id),
      db.select().from(jobGroups).orderBy(jobGroups.id),
      db.select().from(skills).orderBy(skills.id),
      db.select().from(shiftTypes).where(eq(shiftTypes.isActive, true)).orderBy(shiftTypes.id),
    ]);

  return (
    <HrWorkbench
      initialPersonnel={allPersonnel.map((p) => ({
        id: p.id,
        personnelCode: p.personnelCode,
        firstName: p.firstName,
        lastName: p.lastName,
        nationalCode: p.nationalCode,
        specialty: p.specialty,
        phone: p.phone,
        emergencyPhone: p.emergencyPhone,
        jobGroupId: p.jobGroupId,
        unitId: p.unitId,
        employmentType: p.employmentType,
        status: p.status,
        hireDate: p.hireDate,
        requiredHoursMonthly: p.requiredHoursMonthly,
        maxConsecutiveShifts: p.maxConsecutiveShifts,
        minRestHours: p.minRestHours,
        maxNightPerMonth: p.maxNightPerMonth,
        yearsOfService: p.yearsOfService,
        hardshipReductionHours: p.hardshipReductionHours,
        isRotatingShift: p.isRotatingShift,
        nursingPassHoursMonthly: p.nursingPassHoursMonthly,
        productivityLawEnabled: p.productivityLawEnabled,
        overtimeConsent: p.overtimeConsent,
        allowedShiftTypeIds: (p.allowedShiftTypeIds as number[] | null) || [],
        skillIds: (p.skillIds as number[] | null) || [],
        notes: p.notes,
      }))}
      initialTransfers={allTransfers.map((t) => ({
        id: t.id,
        personnelId: t.personnelId,
        fromUnitId: t.fromUnitId,
        toUnitId: t.toUnitId,
        effectiveDate: t.effectiveDate,
        reason: t.reason,
        createdAt: t.createdAt.toISOString(),
      }))}
      hospitals={allHospitals.map((h) => ({ id: h.id, name: h.name }))}
      units={allUnits.map((u) => ({
        id: u.id,
        hospitalId: u.hospitalId,
        name: u.name,
        code: u.code,
      }))}
      jobGroups={allGroups.map((g) => ({ id: g.id, name: g.name, code: g.code }))}
      skills={allSkills.map((s) => ({ id: s.id, name: s.name, code: s.code }))}
      shifts={allShifts.map((s) => ({ id: s.id, name: s.name, code: s.code }))}
    />
  );
}

import "server-only";
import { db } from "@/db";
import {
  assignments,
  auditLogs,
  holidays,
  hospitals,
  personnel,
  planningPeriods,
  requests,
  shiftTypes,
  staffingNeeds,
  units,
  users,
} from "@/db/schema";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import { eachDay, formatJalaliLong, jalaliMonthRange, toDateOnly } from "./jalali";
import { getShiftPolicy } from "./shift-policy";
import {
  calculateProductivityBreakdown,
  calculateShiftEffectiveMinutes,
  countEffectiveLeaveDays,
  type ShiftPolicyConfig,
} from "./shift-policy-shared";

export type UnitOversightRow = {
  hospitalId: number;
  hospitalName: string;
  unitId: number;
  unitName: string;
  unitCode: string;
  managerName: string | null;
  minStaff: number;
  hardshipReductionHours: number;
  isSpecialWard: boolean;
  activeStaffCount: number;
  periodId: number | null;
  periodTitle: string | null;
  periodStatus: string | null;
  periodVersion: number | null;
  totalShifts: number;
  morningShifts: number;
  eveningShifts: number;
  nightShifts: number;
  holidayShifts: number;
  totalRawHours: number;
  totalEffectiveHours: number;
  totalNetRequiredHours: number;
  totalOvertimeHours: number;
  totalDeficitHours: number;
  shortageDaysCount: number;
  overLimitStaffCount: number;
  pendingRequestsCount: number;
  overrideCount: number;
};

export type HospitalOversightSummary = {
  hospitalId: number;
  hospitalName: string;
  hospitalCode: string;
  phone: string | null;
  unitsCount: number;
  activeStaffCount: number;
  finalizedPlansCount: number;
  unfinalizedPlansCount: number;
  totalShifts: number;
  nightShifts: number;
  holidayShifts: number;
  totalRawHours: number;
  totalEffectiveHours: number;
  totalNetRequiredHours: number;
  totalOvertimeHours: number;
  shortageDaysCount: number;
  overLimitStaffCount: number;
  pendingRequestsCount: number;
  overrideCount: number;
  units: UnitOversightRow[];
};

export type DualEmploymentRow = {
  personnelId: number;
  personnelCode: string;
  fullName: string;
  primaryHospitalName: string;
  primaryUnitName: string;
  hospitalCount: number;
  unitCount: number;
  locations: {
    hospitalId: number;
    hospitalName: string;
    unitId: number;
    unitName: string;
    shiftCount: number;
    rawHours: number;
  }[];
  totalShifts: number;
  totalRawHours: number;
  totalEffectiveHours: number;
  netRequiredHours: number;
  overtimeHours: number;
  exceedsOvertimeLimit: boolean;
  hasSameDayOverlap: boolean;
};

export type ComplianceAlertRow = {
  personnelId: number;
  personnelCode: string;
  fullName: string;
  hospitalId: number;
  hospitalName: string;
  unitId: number;
  unitName: string;
  effectiveHours: number;
  netRequiredHours: number;
  overtimeHours: number;
  nightsCount: number;
  maxNightLimit: number;
  exceedsOvertime: boolean;
  exceedsNightLimit: boolean;
};

export type AuditedOverrideRow = {
  id: number;
  createdAt: string;
  actorName: string;
  personnelName: string;
  hospitalName: string;
  unitName: string;
  date: string | null;
  reason: string;
};

export type OversightDashboardData = {
  jy: number;
  jm: number;
  rangeStart: string;
  rangeEnd: string;
  daysCount: number;
  policy: ShiftPolicyConfig;
  allHospitalOptions: { id: number; name: string; code: string }[];
  selectedHospitalId: number | null;
  hospitals: HospitalOversightSummary[];
  totals: {
    hospitalsCount: number;
    unitsCount: number;
    activeStaffCount: number;
    finalizedPlansCount: number;
    unfinalizedPlansCount: number;
    totalShifts: number;
    totalRawHours: number;
    totalEffectiveHours: number;
    totalNetRequiredHours: number;
    totalOvertimeHours: number;
    shortageDaysCount: number;
    overLimitStaffCount: number;
    pendingRequestsCount: number;
    dualHospitalStaffCount: number;
    dualUnitStaffCount: number;
    overrideCount: number;
  };
  dualEmployment: DualEmploymentRow[];
  complianceAlerts: ComplianceAlertRow[];
  auditedOverrides: AuditedOverrideRow[];
};

export async function getExecutiveOversightData(opts: {
  jy: number;
  jm: number;
  hospitalIdFilter?: number | null;
}): Promise<OversightDashboardData> {
  const range = jalaliMonthRange(opts.jy, opts.jm);
  const monthDays = eachDay(range.start, range.end);
  const monthDateList = monthDays.map((d) => toDateOnly(d));

  const [
    allHospitals,
    allUnits,
    allPersonnel,
    allShifts,
    allPeriods,
    monthAssignments,
    allNeeds,
    allHolidays,
    allRequests,
    allUsers,
    forceAuditLogs,
    policy,
  ] = await Promise.all([
    db.select().from(hospitals).where(eq(hospitals.isActive, true)).orderBy(hospitals.id),
    db.select().from(units).where(eq(units.isActive, true)).orderBy(units.id),
    db.select().from(personnel).orderBy(personnel.id),
    db.select().from(shiftTypes),
    db.select().from(planningPeriods).orderBy(desc(planningPeriods.createdAt)),
    db
      .select()
      .from(assignments)
      .where(
        and(gte(assignments.date, range.startDateOnly), lte(assignments.date, range.endDateOnly))
      ),
    db
      .select()
      .from(staffingNeeds)
      .where(
        and(
          gte(staffingNeeds.date, range.startDateOnly),
          lte(staffingNeeds.date, range.endDateOnly)
        )
      ),
    db.select().from(holidays),
    db.select().from(requests).orderBy(desc(requests.createdAt)),
    db.select().from(users),
    db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, "create_force"))
      .orderBy(desc(auditLogs.createdAt))
      .limit(50),
    getShiftPolicy(),
  ]);

  const hospitalMap = new Map(allHospitals.map((h) => [h.id, h]));
  const unitMap = new Map(allUnits.map((u) => [u.id, u]));
  const shiftMap = new Map(allShifts.map((s) => [s.id, s]));
  const personMap = new Map(allPersonnel.map((p) => [p.id, p]));
  const userMap = new Map(allUsers.map((u) => [u.id, u]));
  const holidaySet = new Set(allHolidays.map((h) => h.date));
  const officialHolidaySet = new Set(allHolidays.filter((h) => h.isOfficial).map((h) => h.date));

  const scopedHospitals = opts.hospitalIdFilter
    ? allHospitals.filter((h) => h.id === opts.hospitalIdFilter)
    : allHospitals;
  const scopedHospitalIds = new Set(scopedHospitals.map((h) => h.id));

  // Precompute effective approved leave days in this Jalali month per person (ماده ۷۷)
  const leaveDaysByPerson = new Map<number, number>();
  const pendingReqByPerson = new Map<number, number>();
  for (const r of allRequests) {
    if (r.status === "pending_nursing" || r.status === "pending") {
      pendingReqByPerson.set(r.personnelId, (pendingReqByPerson.get(r.personnelId) || 0) + 1);
    }
    if (r.status === "approved" && r.type === "leave" && r.startDate && r.endDate) {
      const cs = r.startDate < range.startDateOnly ? range.startDateOnly : r.startDate;
      const ce = r.endDate > range.endDateOnly ? range.endDateOnly : r.endDate;
      if (ce >= cs) {
        const isEarned = !(r.leaveSubtype || r.title).includes("استعلاجی");
        const eff = countEffectiveLeaveDays({
          startDate: cs,
          endDate: ce,
          officialHolidaySet,
          excludeOfficialHolidays: policy.excludeOfficialHolidaysFromLeave,
          isEarnedLeave: isEarned,
        }).effectiveDays;
        leaveDaysByPerson.set(r.personnelId, (leaveDaysByPerson.get(r.personnelId) || 0) + eff);
      }
    }
  }

  // Per-person monthly stats across ALL hospitals (important for dual-employment & 80h overtime check!)
  const personGlobalStats = new Map<
    number,
    {
      totalShifts: number;
      rawHours: number;
      effectiveHours: number;
      nights: number;
      holidays: number;
      netRequiredHours: number;
      overtimeHours: number;
      byUnit: Map<number, { shiftCount: number; rawHours: number }>;
      intervals: { start: number; end: number }[];
      hasSameDayOverlap: boolean;
    }
  >();

  for (const p of allPersonnel) {
    if (p.status !== "active") continue;
    const primaryUnit = p.unitId ? unitMap.get(p.unitId) : null;
    const prod = calculateProductivityBreakdown({
      baseMonthlyHours: p.requiredHoursMonthly,
      yearsOfService: p.yearsOfService || 0,
      hardshipReductionHours:
        p.hardshipReductionHours !== null && p.hardshipReductionHours !== undefined
          ? p.hardshipReductionHours
          : primaryUnit?.hardshipReductionHours ?? 1,
      isRotatingShift: p.isRotatingShift ?? true,
      nursingPassHoursMonthly: p.nursingPassHoursMonthly || 0,
      approvedLeaveDaysInMonth: leaveDaysByPerson.get(p.id) || 0,
      personProductivityEnabled: p.productivityLawEnabled ?? true,
      policy,
    });
    personGlobalStats.set(p.id, {
      totalShifts: 0,
      rawHours: 0,
      effectiveHours: 0,
      nights: 0,
      holidays: 0,
      netRequiredHours: prod.netMonthlyRequiredHours,
      overtimeHours: 0,
      byUnit: new Map(),
      intervals: [],
      hasSameDayOverlap: false,
    });
  }

  for (const a of monthAssignments) {
    const st = personGlobalStats.get(a.personnelId);
    if (!st) continue;
    const sh = shiftMap.get(a.shiftTypeId);
    const isHol = holidaySet.has(a.date) || formatJalaliLong(a.date).startsWith("جمعه");
    const eff = calculateShiftEffectiveMinutes({
      durationMinutes: sh?.durationMinutes || 480,
      shiftType: sh?.type || "morning",
      isHoliday: isHol,
      policy,
    });
    const rawH = eff.rawMinutes / 60;
    const effH = eff.effectiveMinutes / 60;

    st.totalShifts += 1;
    st.rawHours += rawH;
    st.effectiveHours += effH;
    if (sh?.type === "night") st.nights += 1;
    if (isHol) st.holidays += 1;

    const uBucket = st.byUnit.get(a.unitId) || { shiftCount: 0, rawHours: 0 };
    uBucket.shiftCount += 1;
    uBucket.rawHours += rawH;
    st.byUnit.set(a.unitId, uBucket);

    const startMs = new Date(a.startAt).getTime();
    const endMs = new Date(a.endAt).getTime();
    for (const prev of st.intervals) {
      if (startMs < prev.end && endMs > prev.start) {
        st.hasSameDayOverlap = true;
        break;
      }
    }
    st.intervals.push({ start: startMs, end: endMs });
  }

  for (const st of personGlobalStats.values()) {
    st.rawHours = Math.round(st.rawHours * 10) / 10;
    st.effectiveHours = Math.round(st.effectiveHours * 10) / 10;
    st.overtimeHours = Math.round((st.effectiveHours - st.netRequiredHours) * 10) / 10;
  }

  // Audited overrides in this month
  const auditedOverrides: AuditedOverrideRow[] = [];
  const overrideCountByUnit = new Map<number, number>();
  for (const log of forceAuditLogs) {
    const after = (log.after as Record<string, unknown> | null) || {};
    const dateVal = typeof after.date === "string" ? after.date : null;
    if (dateVal && (dateVal < range.startDateOnly || dateVal > range.endDateOnly)) continue;
    const pid = Number(after.personnelId || 0);
    const p = pid ? personMap.get(pid) : null;
    const u = p?.unitId ? unitMap.get(p.unitId) : null;
    const h = u ? hospitalMap.get(u.hospitalId) : null;
    if (opts.hospitalIdFilter && h && h.id !== opts.hospitalIdFilter) continue;
    if (u) overrideCountByUnit.set(u.id, (overrideCountByUnit.get(u.id) || 0) + 1);
    const actor = log.userId ? userMap.get(log.userId) : null;
    auditedOverrides.push({
      id: log.id,
      createdAt: log.createdAt.toISOString(),
      actorName: actor?.fullName || "کاربر سامانه",
      personnelName: p ? `${p.firstName} ${p.lastName}` : "نامشخص",
      hospitalName: h?.name || "—",
      unitName: u?.name || "—",
      date: dateVal,
      reason: log.reason || "ثبت استثنای مجاز",
    });
  }

  // Build per-hospital & per-unit summaries
  const hospitalSummaries: HospitalOversightSummary[] = [];
  const complianceAlerts: ComplianceAlertRow[] = [];

  for (const h of scopedHospitals) {
    const hUnits = allUnits.filter((u) => u.hospitalId === h.id);
    const unitRows: UnitOversightRow[] = [];

    for (const u of hUnits) {
      const uStaff = allPersonnel.filter((p) => p.unitId === u.id && p.status === "active");
      const uPeriod =
        allPeriods.find(
          (pr) =>
            pr.unitId === u.id &&
            pr.startDate <= range.endDateOnly &&
            pr.endDate >= range.startDateOnly
        ) || null;
      const uAssigns = monthAssignments.filter((a) => a.unitId === u.id);
      const uNeeds = allNeeds.filter((n) => n.unitId === u.id);

      let morningShifts = 0;
      let eveningShifts = 0;
      let nightShifts = 0;
      let holidayShifts = 0;
      let totalRawHours = 0;
      let totalEffectiveHours = 0;

      const byDateShift = new Map<string, number>();
      const byDateTotal = new Map<string, number>();

      for (const a of uAssigns) {
        const sh = shiftMap.get(a.shiftTypeId);
        const isHol = holidaySet.has(a.date) || formatJalaliLong(a.date).startsWith("جمعه");
        const eff = calculateShiftEffectiveMinutes({
          durationMinutes: sh?.durationMinutes || 480,
          shiftType: sh?.type || "morning",
          isHoliday: isHol,
          policy,
        });
        totalRawHours += eff.rawMinutes / 60;
        totalEffectiveHours += eff.effectiveMinutes / 60;
        if (sh?.type === "morning") morningShifts++;
        else if (sh?.type === "evening") eveningShifts++;
        else if (sh?.type === "night") nightShifts++;
        if (isHol) holidayShifts++;

        byDateTotal.set(a.date, (byDateTotal.get(a.date) || 0) + 1);
        const key = `${a.date}|${a.shiftTypeId}`;
        byDateShift.set(key, (byDateShift.get(key) || 0) + 1);
      }

      // Count shortage days for this unit
      let shortageDaysCount = 0;
      const needByDate = new Map<string, typeof staffingNeeds.$inferSelect[]>();
      for (const n of uNeeds) {
        const arr = needByDate.get(n.date) || [];
        arr.push(n);
        needByDate.set(n.date, arr);
      }
      for (const ds of monthDateList) {
        const dayNeeds = (needByDate.get(ds) || []).filter((n) => n.minCount > 0);
        if (dayNeeds.length > 0) {
          const short = dayNeeds.some(
            (n) => (byDateShift.get(`${ds}|${n.shiftTypeId}`) || 0) < n.minCount
          );
          if (short) shortageDaysCount++;
        } else if ((byDateTotal.get(ds) || 0) < u.minStaff) {
          shortageDaysCount++;
        }
      }

      let totalNetRequiredHours = 0;
      let totalOvertimeHours = 0;
      let totalDeficitHours = 0;
      let overLimitStaffCount = 0;
      let pendingRequestsCount = 0;

      for (const p of uStaff) {
        const st = personGlobalStats.get(p.id);
        pendingRequestsCount += pendingReqByPerson.get(p.id) || 0;
        if (!st) continue;
        totalNetRequiredHours += st.netRequiredHours;
        if (st.overtimeHours > 0) totalOvertimeHours += st.overtimeHours;
        else totalDeficitHours += Math.abs(st.overtimeHours);

        const exceedsOvertime =
          policy.enforceMonthlyOvertimeLimit && st.overtimeHours > policy.maxMonthlyOvertimeHours;
        const exceedsNightLimit = st.nights > (p.maxNightPerMonth || 10);
        if (exceedsOvertime || exceedsNightLimit) {
          overLimitStaffCount++;
          complianceAlerts.push({
            personnelId: p.id,
            personnelCode: p.personnelCode,
            fullName: `${p.firstName} ${p.lastName}`,
            hospitalId: h.id,
            hospitalName: h.name,
            unitId: u.id,
            unitName: u.name,
            effectiveHours: st.effectiveHours,
            netRequiredHours: st.netRequiredHours,
            overtimeHours: st.overtimeHours,
            nightsCount: st.nights,
            maxNightLimit: p.maxNightPerMonth || 10,
            exceedsOvertime,
            exceedsNightLimit,
          });
        }
      }

      unitRows.push({
        hospitalId: h.id,
        hospitalName: h.name,
        unitId: u.id,
        unitName: u.name,
        unitCode: u.code,
        managerName: u.managerName,
        minStaff: u.minStaff,
        hardshipReductionHours: u.hardshipReductionHours,
        isSpecialWard: u.isSpecialWard,
        activeStaffCount: uStaff.length,
        periodId: uPeriod?.id || null,
        periodTitle: uPeriod?.title || null,
        periodStatus: uPeriod?.status || null,
        periodVersion: uPeriod?.version || null,
        totalShifts: uAssigns.length,
        morningShifts,
        eveningShifts,
        nightShifts,
        holidayShifts,
        totalRawHours: Math.round(totalRawHours * 10) / 10,
        totalEffectiveHours: Math.round(totalEffectiveHours * 10) / 10,
        totalNetRequiredHours: Math.round(totalNetRequiredHours * 10) / 10,
        totalOvertimeHours: Math.round(totalOvertimeHours * 10) / 10,
        totalDeficitHours: Math.round(totalDeficitHours * 10) / 10,
        shortageDaysCount,
        overLimitStaffCount,
        pendingRequestsCount,
        overrideCount: overrideCountByUnit.get(u.id) || 0,
      });
    }

    const finalizedPlansCount = unitRows.filter(
      (r) => r.periodStatus === "published" || r.periodStatus === "locked"
    ).length;

    hospitalSummaries.push({
      hospitalId: h.id,
      hospitalName: h.name,
      hospitalCode: h.code,
      phone: h.phone,
      unitsCount: unitRows.length,
      activeStaffCount: unitRows.reduce((a, b) => a + b.activeStaffCount, 0),
      finalizedPlansCount,
      unfinalizedPlansCount: unitRows.length - finalizedPlansCount,
      totalShifts: unitRows.reduce((a, b) => a + b.totalShifts, 0),
      nightShifts: unitRows.reduce((a, b) => a + b.nightShifts, 0),
      holidayShifts: unitRows.reduce((a, b) => a + b.holidayShifts, 0),
      totalRawHours: Math.round(unitRows.reduce((a, b) => a + b.totalRawHours, 0) * 10) / 10,
      totalEffectiveHours:
        Math.round(unitRows.reduce((a, b) => a + b.totalEffectiveHours, 0) * 10) / 10,
      totalNetRequiredHours:
        Math.round(unitRows.reduce((a, b) => a + b.totalNetRequiredHours, 0) * 10) / 10,
      totalOvertimeHours:
        Math.round(unitRows.reduce((a, b) => a + b.totalOvertimeHours, 0) * 10) / 10,
      shortageDaysCount: unitRows.reduce((a, b) => a + b.shortageDaysCount, 0),
      overLimitStaffCount: unitRows.reduce((a, b) => a + b.overLimitStaffCount, 0),
      pendingRequestsCount: unitRows.reduce((a, b) => a + b.pendingRequestsCount, 0),
      overrideCount: unitRows.reduce((a, b) => a + b.overrideCount, 0),
      units: unitRows,
    });
  }

  // Dual-employment (working across >1 hospital OR >1 unit)
  const dualEmployment: DualEmploymentRow[] = [];
  for (const [pid, st] of personGlobalStats.entries()) {
    if (st.byUnit.size < 2) continue;
    const p = personMap.get(pid);
    if (!p) continue;
    const primaryUnit = p.unitId ? unitMap.get(p.unitId) : null;
    const primaryHospital = primaryUnit ? hospitalMap.get(primaryUnit.hospitalId) : null;

    const locations = [...st.byUnit.entries()].map(([uId, info]) => {
      const u = unitMap.get(uId);
      const h = u ? hospitalMap.get(u.hospitalId) : null;
      return {
        hospitalId: h?.id || 0,
        hospitalName: h?.name || "بیمارستان",
        unitId: uId,
        unitName: u?.name || "بخش",
        shiftCount: info.shiftCount,
        rawHours: Math.round(info.rawHours * 10) / 10,
      };
    });

    // If hospitalIdFilter is set, include nurse only if primary or any location belongs to that hospital
    if (
      opts.hospitalIdFilter &&
      primaryHospital?.id !== opts.hospitalIdFilter &&
      !locations.some((loc) => loc.hospitalId === opts.hospitalIdFilter)
    ) {
      continue;
    }

    const uniqueHospitals = new Set(locations.map((l) => l.hospitalId).filter(Boolean));
    dualEmployment.push({
      personnelId: p.id,
      personnelCode: p.personnelCode,
      fullName: `${p.firstName} ${p.lastName}`,
      primaryHospitalName: primaryHospital?.name || "—",
      primaryUnitName: primaryUnit?.name || "—",
      hospitalCount: uniqueHospitals.size,
      unitCount: locations.length,
      locations,
      totalShifts: st.totalShifts,
      totalRawHours: st.rawHours,
      totalEffectiveHours: st.effectiveHours,
      netRequiredHours: st.netRequiredHours,
      overtimeHours: st.overtimeHours,
      exceedsOvertimeLimit:
        policy.enforceMonthlyOvertimeLimit && st.overtimeHours > policy.maxMonthlyOvertimeHours,
      hasSameDayOverlap: st.hasSameDayOverlap,
    });
  }

  dualEmployment.sort((a, b) => b.hospitalCount - a.hospitalCount || b.totalEffectiveHours - a.totalEffectiveHours);

  const totals = {
    hospitalsCount: hospitalSummaries.length,
    unitsCount: hospitalSummaries.reduce((a, b) => a + b.unitsCount, 0),
    activeStaffCount: hospitalSummaries.reduce((a, b) => a + b.activeStaffCount, 0),
    finalizedPlansCount: hospitalSummaries.reduce((a, b) => a + b.finalizedPlansCount, 0),
    unfinalizedPlansCount: hospitalSummaries.reduce((a, b) => a + b.unfinalizedPlansCount, 0),
    totalShifts: hospitalSummaries.reduce((a, b) => a + b.totalShifts, 0),
    totalRawHours: Math.round(hospitalSummaries.reduce((a, b) => a + b.totalRawHours, 0) * 10) / 10,
    totalEffectiveHours:
      Math.round(hospitalSummaries.reduce((a, b) => a + b.totalEffectiveHours, 0) * 10) / 10,
    totalNetRequiredHours:
      Math.round(hospitalSummaries.reduce((a, b) => a + b.totalNetRequiredHours, 0) * 10) / 10,
    totalOvertimeHours:
      Math.round(hospitalSummaries.reduce((a, b) => a + b.totalOvertimeHours, 0) * 10) / 10,
    shortageDaysCount: hospitalSummaries.reduce((a, b) => a + b.shortageDaysCount, 0),
    overLimitStaffCount: hospitalSummaries.reduce((a, b) => a + b.overLimitStaffCount, 0),
    pendingRequestsCount: hospitalSummaries.reduce((a, b) => a + b.pendingRequestsCount, 0),
    dualHospitalStaffCount: dualEmployment.filter((d) => d.hospitalCount >= 2).length,
    dualUnitStaffCount: dualEmployment.length,
    overrideCount: auditedOverrides.length,
  };

  return {
    jy: opts.jy,
    jm: opts.jm,
    rangeStart: range.startDateOnly,
    rangeEnd: range.endDateOnly,
    daysCount: monthDays.length,
    policy,
    allHospitalOptions: allHospitals
      .filter((h) => !opts.hospitalIdFilter || scopedHospitalIds.has(h.id))
      .map((h) => ({ id: h.id, name: h.name, code: h.code })),
    selectedHospitalId: opts.hospitalIdFilter || null,
    hospitals: hospitalSummaries,
    totals,
    dualEmployment,
    complianceAlerts,
    auditedOverrides,
  };
}

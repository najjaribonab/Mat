import "server-only";
import { db } from "@/db";
import {
  assignments,
  holidays,
  hospitals,
  jobGroups,
  personnel,
  planningPeriods,
  requests,
  shiftProposals,
  shiftTypes,
  units,
  type ShiftProposalEntry,
} from "@/db/schema";
import { and, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { jalaliMonthRange, jalaliToGregorianDateOnly, todayTehranDateOnly } from "./jalali";
import { getShiftPolicy } from "./shift-policy";
import {
  calculateProductivityBreakdown,
  countEffectiveLeaveDays,
  type ShiftPolicyConfig,
} from "./shift-policy-shared";

export const FINALIZED_PERIOD_STATUSES = ["published", "locked"] as const;

export type NurseFinalizedShiftDTO = {
  id: number;
  date: string;
  periodId: number;
  periodTitle: string;
  periodStatus: string;
  unitId: number;
  unitName: string;
  hospitalId: number;
  hospitalName: string;
  isPrimaryUnit: boolean;
  shiftTypeId: number;
  shiftName: string;
  shiftType: string;
  shiftColor: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  notes: string | null;
};

export type NurseProposalDTO = {
  id: number;
  personnelId: number;
  unitId: number;
  jalaliYear: number;
  jalaliMonth: number;
  entries: Record<string, ShiftProposalEntry>;
  note: string | null;
  status: string;
  reviewNote: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  updatedAt: string;
};

export type UnitProposalDTO = NurseProposalDTO & {
  personnelName: string;
  personnelCode: string;
};

export type NursePortalData = {
  person: {
    id: number;
    personnelCode: string;
    firstName: string;
    lastName: string;
    unitId: number | null;
    unitName: string;
    hospitalName: string;
    jobGroupName: string;
    requiredHoursMonthly: number;
    maxConsecutiveShifts: number;
    minRestHours: number;
    maxNightPerMonth: number;
    yearsOfService: number;
    hardshipReductionHours: number;
    isRotatingShift: boolean;
    isSpecialWard: boolean;
    nursingPassHoursMonthly: number;
    productivityLawEnabled: boolean;
    netMonthlyRequiredHours: number;
    weeklyReductionHours: number;
    allowedShiftTypeIds: number[];
  };
  policy: ShiftPolicyConfig;
  annualLeaveSummary: {
    jalaliYear: number;
    approvedEarnedDays: number;
    approvedEmergencyDays: number;
    approvedSickDays: number;
    annualEarnedCeiling: number;
    specialWardExtraDays: number;
    emergencyCeiling: number;
  };
  jy: number;
  jm: number;
  rangeStart: string;
  rangeEnd: string;
  unitPeriodStatus: string | null;
  unitPeriodTitle: string | null;
  isMonthFinalized: boolean;
  finalizedShifts: NurseFinalizedShiftDTO[];
  upcomingShift: NurseFinalizedShiftDTO | null;
  publishedMonths: { jy: number; jm: number; title: string; status: string }[];
  proposal: NurseProposalDTO | null;
  coworkers: { id: number; name: string; personnelCode: string }[];
  shifts: {
    id: number;
    name: string;
    code: string;
    startTime: string;
    endTime: string;
    durationMinutes: number;
    type: string;
    color: string;
  }[];
  holidays: { date: string; title: string; isOfficial: boolean }[];
  requests: {
    id: number;
    personnelId: number;
    type: string;
    title: string;
    description: string | null;
    startDate: string | null;
    endDate: string | null;
    targetDate: string | null;
    replacementPersonnelId: number | null;
    requestedShiftTypeId: number | null;
    leaveSubtype: string | null;
    hourlyLeaveHours: number | null;
    status: string;
    reviewNote: string | null;
    appliedAt: string | null;
    appliedSummary: string | null;
    createdAt: string;
  }[];
};

export async function getNursePortalData(opts: {
  personnelId: number;
  jy: number;
  jm: number;
}): Promise<NursePortalData | null> {
  const [personRows, allUnits, allHospitals, allJobGroups, allShifts, allHolidays, policy] =
    await Promise.all([
      db.select().from(personnel).where(eq(personnel.id, opts.personnelId)).limit(1),
      db.select().from(units),
      db.select().from(hospitals),
      db.select().from(jobGroups),
      db.select().from(shiftTypes).where(eq(shiftTypes.isActive, true)).orderBy(shiftTypes.id),
      db.select().from(holidays),
      getShiftPolicy(),
    ]);

  const p = personRows[0];
  if (!p) return null;

  const unitMap = new Map(allUnits.map((u) => [u.id, u]));
  const hospitalMap = new Map(allHospitals.map((h) => [h.id, h.name]));
  const jobMap = new Map(allJobGroups.map((g) => [g.id, g.name]));
  const shiftMap = new Map(allShifts.map((s) => [s.id, s]));

  const primaryUnit = p.unitId ? unitMap.get(p.unitId) || null : null;
  const primaryHospitalName = primaryUnit
    ? hospitalMap.get(primaryUnit.hospitalId) || "بیمارستان"
    : "—";

  const range = jalaliMonthRange(opts.jy, opts.jm);
  const todayStr = todayTehranDateOnly();

  const [
    allPeriods,
    monthAssignments,
    futureAssignments,
    proposalRows,
    personRequests,
    coworkersRows,
  ] = await Promise.all([
    db.select().from(planningPeriods).orderBy(desc(planningPeriods.startDate)),
    db
      .select()
      .from(assignments)
      .where(
        and(
          eq(assignments.personnelId, p.id),
          gte(assignments.date, range.startDateOnly),
          lte(assignments.date, range.endDateOnly)
        )
      ),
    db
      .select()
      .from(assignments)
      .where(and(eq(assignments.personnelId, p.id), gte(assignments.date, todayStr))),
    db
      .select()
      .from(shiftProposals)
      .where(
        and(
          eq(shiftProposals.personnelId, p.id),
          eq(shiftProposals.jalaliYear, opts.jy),
          eq(shiftProposals.jalaliMonth, opts.jm)
        )
      )
      .limit(1),
    db
      .select()
      .from(requests)
      .where(eq(requests.personnelId, p.id))
      .orderBy(desc(requests.createdAt)),
    p.unitId
      ? db
          .select()
          .from(personnel)
          .where(and(eq(personnel.unitId, p.unitId), eq(personnel.status, "active")))
          .orderBy(personnel.id)
      : Promise.resolve([]),
  ]);

  const periodMap = new Map(allPeriods.map((pr) => [pr.id, pr]));
  const isFinal = (status?: string | null) =>
    status === "published" || status === "locked";

  // Find primary unit's period covering this Jalali month
  const unitMonthPeriod = p.unitId
    ? allPeriods.find(
        (pr) =>
          pr.unitId === p.unitId &&
          pr.startDate <= range.endDateOnly &&
          pr.endDate >= range.startDateOnly
      ) || null
    : null;

  function toShiftDTO(a: typeof assignments.$inferSelect): NurseFinalizedShiftDTO | null {
    const pr = periodMap.get(a.periodId);
    if (!pr || !isFinal(pr.status)) return null;
    const u = unitMap.get(a.unitId);
    const s = shiftMap.get(a.shiftTypeId);
    return {
      id: a.id,
      date: a.date,
      periodId: pr.id,
      periodTitle: pr.title,
      periodStatus: pr.status,
      unitId: a.unitId,
      unitName: u?.name || "بخش",
      hospitalId: u?.hospitalId || 0,
      hospitalName: u ? hospitalMap.get(u.hospitalId) || "بیمارستان" : "بیمارستان",
      isPrimaryUnit: a.unitId === p.unitId,
      shiftTypeId: a.shiftTypeId,
      shiftName: s?.name || "شیفت",
      shiftType: s?.type || "morning",
      shiftColor: s?.color || "#0d9488",
      startTime: s ? s.startTime.slice(0, 5) : "",
      endTime: s ? s.endTime.slice(0, 5) : "",
      durationMinutes: s?.durationMinutes || 480,
      notes: a.notes,
    };
  }

  const finalizedShifts = monthAssignments
    .map(toShiftDTO)
    .filter((x): x is NurseFinalizedShiftDTO => x !== null)
    .sort((a, b) => a.date.localeCompare(b.date));

  const upcomingFinalized = futureAssignments
    .map(toShiftDTO)
    .filter((x): x is NurseFinalizedShiftDTO => x !== null)
    .sort((a, b) => a.date.localeCompare(b.date));

  // Discover all published/locked periods for this nurse's unit (or where they have finalized shifts)
  const { dateOnlyToJalali } = await import("./jalali");
  const publishedMonthsMap = new Map<
    string,
    { jy: number; jm: number; title: string; status: string }
  >();
  for (const pr of allPeriods) {
    if (!isFinal(pr.status)) continue;
    if (p.unitId && pr.unitId && pr.unitId !== p.unitId) continue;
    const j = dateOnlyToJalali(pr.startDate);
    if (!j) continue;
    const key = `${j.jy}-${j.jm}`;
    if (!publishedMonthsMap.has(key)) {
      publishedMonthsMap.set(key, {
        jy: j.jy,
        jm: j.jm,
        title: pr.title,
        status: pr.status,
      });
    }
  }

  const prop = proposalRows[0] || null;

  // Compute approved leave days in this Jalali month & current Jalali year (ماده ۷۷: excluding official holidays for earned leave)
  const officialHolidaySet = new Set(allHolidays.filter((h) => h.isOfficial).map((h) => h.date));
  const yearStart = jalaliToGregorianDateOnly(opts.jy, 1, 1);
  const yearEnd = jalaliMonthRange(opts.jy, 12).endDateOnly;

  let monthApprovedLeaveDays = 0;
  let approvedEarnedDays = 0;
  let approvedEmergencyDays = 0;
  let approvedSickDays = 0;

  for (const r of personRequests) {
    if (r.status !== "approved" || r.type !== "leave" || !r.startDate || !r.endDate) continue;
    const label = `${r.leaveSubtype || ""} ${r.title}`;
    const isSick = label.includes("استعلاجی");
    const isEmergency = label.includes("اضطراری");
    const isHourly = label.includes("ساعتی") || (r.hourlyLeaveHours !== null && r.hourlyLeaveHours > 0);
    const isEarned = !isSick && !isEmergency && !label.includes("بدون حقوق") && !label.includes("مأموریت") && !label.includes("زایمان");

    // Month overlap
    const mStart = r.startDate < range.startDateOnly ? range.startDateOnly : r.startDate;
    const mEnd = r.endDate > range.endDateOnly ? range.endDateOnly : r.endDate;
    if (mEnd >= mStart) {
      if (isHourly && r.hourlyLeaveHours) {
        monthApprovedLeaveDays += Math.round((r.hourlyLeaveHours / 7.33) * 100) / 100;
      } else {
        monthApprovedLeaveDays += countEffectiveLeaveDays({
          startDate: mStart,
          endDate: mEnd,
          officialHolidaySet,
          excludeOfficialHolidays: policy.excludeOfficialHolidaysFromLeave,
          isEarnedLeave: isEarned,
        }).effectiveDays;
      }
    }

    // Current Jalali year overlap
    const yStart = r.startDate < yearStart ? yearStart : r.startDate;
    const yEnd = r.endDate > yearEnd ? yearEnd : r.endDate;
    if (yEnd >= yStart) {
      const daysVal =
        isHourly && r.hourlyLeaveHours
          ? Math.round((r.hourlyLeaveHours / 7.33) * 100) / 100
          : countEffectiveLeaveDays({
              startDate: yStart,
              endDate: yEnd,
              officialHolidaySet,
              excludeOfficialHolidays: policy.excludeOfficialHolidaysFromLeave,
              isEarnedLeave: isEarned,
            }).effectiveDays;
      if (isSick) approvedSickDays += daysVal;
      else if (isEmergency) approvedEmergencyDays += daysVal;
      else if (isEarned) approvedEarnedDays += daysVal;
    }
  }

  const hardshipHours =
    p.hardshipReductionHours !== null && p.hardshipReductionHours !== undefined
      ? p.hardshipReductionHours
      : primaryUnit?.hardshipReductionHours ?? 1;
  const prod = calculateProductivityBreakdown({
    baseMonthlyHours: p.requiredHoursMonthly,
    yearsOfService: p.yearsOfService || 0,
    hardshipReductionHours: hardshipHours,
    isRotatingShift: p.isRotatingShift ?? true,
    nursingPassHoursMonthly: p.nursingPassHoursMonthly || 0,
    approvedLeaveDaysInMonth: monthApprovedLeaveDays,
    personProductivityEnabled: p.productivityLawEnabled ?? true,
    policy,
  });

  const isSpecialWard = Boolean(primaryUnit?.isSpecialWard);

  return {
    person: {
      id: p.id,
      personnelCode: p.personnelCode,
      firstName: p.firstName,
      lastName: p.lastName,
      unitId: p.unitId,
      unitName: primaryUnit?.name || "تعیین‌نشده",
      hospitalName: primaryHospitalName,
      jobGroupName: p.jobGroupId ? jobMap.get(p.jobGroupId) || "پرستار" : "پرستار",
      requiredHoursMonthly: p.requiredHoursMonthly,
      maxConsecutiveShifts: p.maxConsecutiveShifts,
      minRestHours: p.minRestHours,
      maxNightPerMonth: p.maxNightPerMonth,
      yearsOfService: p.yearsOfService || 0,
      hardshipReductionHours: hardshipHours,
      isRotatingShift: p.isRotatingShift ?? true,
      isSpecialWard,
      nursingPassHoursMonthly: p.nursingPassHoursMonthly || 0,
      productivityLawEnabled: p.productivityLawEnabled ?? true,
      netMonthlyRequiredHours: prod.netMonthlyRequiredHours,
      weeklyReductionHours: prod.totalWeeklyReduction,
      allowedShiftTypeIds: (p.allowedShiftTypeIds as number[] | null) || [],
    },
    policy,
    annualLeaveSummary: {
      jalaliYear: opts.jy,
      approvedEarnedDays: Math.round(approvedEarnedDays * 10) / 10,
      approvedEmergencyDays: Math.round(approvedEmergencyDays * 10) / 10,
      approvedSickDays: Math.round(approvedSickDays * 10) / 10,
      annualEarnedCeiling:
        policy.annualEarnedLeaveDays + (isSpecialWard ? policy.specialWardExtraLeaveDays : 0),
      specialWardExtraDays: isSpecialWard ? policy.specialWardExtraLeaveDays : 0,
      emergencyCeiling: policy.emergencyFamilyLeaveDays,
    },
    jy: opts.jy,
    jm: opts.jm,
    rangeStart: range.startDateOnly,
    rangeEnd: range.endDateOnly,
    unitPeriodStatus: unitMonthPeriod?.status || null,
    unitPeriodTitle: unitMonthPeriod?.title || null,
    isMonthFinalized: Boolean(
      (unitMonthPeriod && isFinal(unitMonthPeriod.status)) || finalizedShifts.length > 0
    ),
    finalizedShifts,
    upcomingShift: upcomingFinalized[0] || null,
    publishedMonths: [...publishedMonthsMap.values()],
    proposal: prop
      ? {
          id: prop.id,
          personnelId: prop.personnelId,
          unitId: prop.unitId,
          jalaliYear: prop.jalaliYear,
          jalaliMonth: prop.jalaliMonth,
          entries: (prop.entries as Record<string, ShiftProposalEntry>) || {},
          note: prop.note,
          status: prop.status,
          reviewNote: prop.reviewNote,
          submittedAt: prop.submittedAt ? prop.submittedAt.toISOString() : null,
          reviewedAt: prop.reviewedAt ? prop.reviewedAt.toISOString() : null,
          updatedAt: prop.updatedAt.toISOString(),
        }
      : null,
    coworkers: coworkersRows
      .filter((c) => c.id !== p.id)
      .map((c) => ({
        id: c.id,
        name: `${c.firstName} ${c.lastName}`,
        personnelCode: c.personnelCode,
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
    holidays: allHolidays.map((h) => ({
      date: h.date,
      title: h.title,
      isOfficial: h.isOfficial,
    })),
    requests: personRequests.map((r) => ({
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
    })),
  };
}

export async function getUnitProposalsForMonth(opts: {
  unitId: number;
  jy: number;
  jm: number;
}): Promise<UnitProposalDTO[]> {
  const rows = await db
    .select()
    .from(shiftProposals)
    .where(
      and(
        eq(shiftProposals.unitId, opts.unitId),
        eq(shiftProposals.jalaliYear, opts.jy),
        eq(shiftProposals.jalaliMonth, opts.jm),
        inArray(shiftProposals.status, ["submitted", "reviewed", "applied", "rejected"])
      )
    )
    .orderBy(desc(shiftProposals.updatedAt));

  if (rows.length === 0) return [];

  const personIds = rows.map((r) => r.personnelId);
  const staffRows = await db
    .select()
    .from(personnel)
    .where(inArray(personnel.id, personIds));
  const staffMap = new Map(staffRows.map((p) => [p.id, p]));

  return rows.map((r) => {
    const p = staffMap.get(r.personnelId);
    return {
      id: r.id,
      personnelId: r.personnelId,
      personnelName: p ? `${p.firstName} ${p.lastName}` : `پرسنل #${r.personnelId}`,
      personnelCode: p?.personnelCode || "",
      unitId: r.unitId,
      jalaliYear: r.jalaliYear,
      jalaliMonth: r.jalaliMonth,
      entries: (r.entries as Record<string, ShiftProposalEntry>) || {},
      note: r.note,
      status: r.status,
      reviewNote: r.reviewNote,
      submittedAt: r.submittedAt ? r.submittedAt.toISOString() : null,
      reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
      updatedAt: r.updatedAt.toISOString(),
    };
  });
}

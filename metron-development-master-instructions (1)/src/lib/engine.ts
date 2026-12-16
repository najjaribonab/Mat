import { db } from "@/db";
import {
  personnel,
  shiftTypes,
  assignments,
  staffingNeeds,
  requests,
  planningPeriods,
  units,
  hospitals,
  holidays,
  rules,
  shiftProposals,
  type ShiftProposalEntry,
} from "@/db/schema";
import { eq, and, gte, lte, inArray, ne } from "drizzle-orm";
import {
  buildShiftInterval,
  toDateOnly,
  eachDay,
  formatJalali,
  formatJalaliLong,
  toFaDigits,
  dateOnlyToJalali,
  jalaliMonthRange,
} from "./jalali";
import { getShiftPolicy } from "./shift-policy";
import {
  calculateProductivityBreakdown,
  calculateShiftEffectiveMinutes,
  countEffectiveLeaveDays,
  type ShiftPolicyConfig,
} from "./shift-policy-shared";

export type Conflict = {
  personnelId: number;
  personnelName: string;
  date: string;
  message: string;
  severity: "mandatory" | "warning";
};

export type SmartScheduleResult = {
  created: number;
  proposalsChecked: number;
  proposalsHonored: number;
  restPreferencesHonored: number;
  proposalsSkipped: string[];
  leavesRespected: number;
  externalShiftsAvoided: number;
  shortages: string[];
  conflicts: Conflict[];
};

function shiftDateString(dateOnly: string, deltaDays: number): string {
  const [y, m, d] = dateOnly.split("-").map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  return toDateOnly(dt);
}

function isHolidayDate(dateStr: string, holidaySet: Set<string>): boolean {
  return holidaySet.has(dateStr) || formatJalaliLong(dateStr).startsWith("جمعه");
}

function maxContinuousBlockHours(
  intervals: { start: Date; end: Date }[]
): number {
  if (intervals.length === 0) return 0;
  const sorted = [...intervals].sort((a, b) => a.start.getTime() - b.start.getTime());
  // Adjacent shifts with gap <= 60 min (handover window) form a single continuous work block
  const adjacencyMs = 60 * 60 * 1000;
  let blockStart = sorted[0].start.getTime();
  let blockEnd = sorted[0].end.getTime();
  let maxMs = blockEnd - blockStart;

  for (let i = 1; i < sorted.length; i++) {
    const s = sorted[i].start.getTime();
    const e = sorted[i].end.getTime();
    if (s - blockEnd <= adjacencyMs) {
      blockEnd = Math.max(blockEnd, e);
    } else {
      blockStart = s;
      blockEnd = e;
    }
    maxMs = Math.max(maxMs, blockEnd - blockStart);
  }
  return Math.round((maxMs / 3600000) * 10) / 10;
}

function checkForbiddenTransition(
  prevType: string,
  prevDate: string,
  nextType: string,
  nextDate: string,
  policy: ShiftPolicyConfig
): string | null {
  const diffDays = Math.round(
    (new Date(nextDate + "T00:00:00").getTime() - new Date(prevDate + "T00:00:00").getTime()) /
      86400000
  );
  if (diffDays === 1) {
    if (policy.forbidNightToMorning && prevType === "night" && nextType === "morning") {
      return "ترکیب غیرمجاز شیفت: تخصیص «صبح» بلافاصله پس از شیفت «شب» مجاز نیست";
    }
    if (policy.forbidNightToEvening && prevType === "night" && nextType === "evening") {
      return "ترکیب غیرمجاز شیفت: تخصیص «عصر» بلافاصله پس از شیفت «شب» مجاز نیست";
    }
    if (policy.forbidEveningToMorning && prevType === "evening" && nextType === "morning") {
      return "ترکیب غیرمجاز شیفت: تخصیص «صبح» بلافاصله پس از شیفت «عصر» مجاز نیست";
    }
  }
  // Off days after night block when returning to non-night shift
  if (
    policy.minOffDaysAfterNightBlock > 0 &&
    prevType === "night" &&
    nextType !== "night" &&
    diffDays > 0 &&
    diffDays <= policy.minOffDaysAfterNightBlock
  ) {
    return `پس از شیفت شب، حداقل ${toFaDigits(policy.minOffDaysAfterNightBlock)} روز استراحت (آف) پیش از شروع شیفت غیرشب لازم است`;
  }
  return null;
}

type ScopedRuleOverrides = {
  maxConsecutiveShifts?: number;
  minRestHours?: number;
  maxNightPerMonth?: number;
  maxConsecutiveNightShifts?: number;
  maxConsecutiveLongShifts?: number;
  maxMonthlyOvertimeHours?: number;
  requiredSkillIds: number[];
};

function computeScopedRuleOverrides(
  activeRules: (typeof rules.$inferSelect)[],
  ctx: { hospitalId: number; unitId: number; jobGroupId: number | null; personnelId: number }
): ScopedRuleOverrides {
  const out: ScopedRuleOverrides = { requiredSkillIds: [] };
  const matching = activeRules
    .filter((r) => {
      if (!r.isActive || r.severity !== "mandatory") return false;
      if (r.scope === "hospital") return !r.scopeId || r.scopeId === ctx.hospitalId;
      if (r.scope === "unit") return !r.scopeId || r.scopeId === ctx.unitId;
      if (r.scope === "jobGroup") return !r.scopeId || r.scopeId === ctx.jobGroupId;
      if (r.scope === "person") return !r.scopeId || r.scopeId === ctx.personnelId;
      return false;
    })
    .sort((a, b) => (a.priority || 1) - (b.priority || 1));

  for (const r of matching) {
    const cfg = (r.config as Record<string, unknown> | null) || {};
    const limit = Number(cfg.limit);
    if (r.type === "max_consecutive" && Number.isFinite(limit) && limit > 0) {
      out.maxConsecutiveShifts =
        out.maxConsecutiveShifts !== undefined ? Math.min(out.maxConsecutiveShifts, limit) : limit;
    } else if (r.type === "min_rest" && Number.isFinite(limit) && limit >= 0) {
      out.minRestHours = out.minRestHours !== undefined ? Math.max(out.minRestHours, limit) : limit;
    } else if (r.type === "max_night" && Number.isFinite(limit) && limit >= 0) {
      out.maxNightPerMonth =
        out.maxNightPerMonth !== undefined ? Math.min(out.maxNightPerMonth, limit) : limit;
    } else if (r.type === "max_consecutive_night" && Number.isFinite(limit) && limit > 0) {
      out.maxConsecutiveNightShifts =
        out.maxConsecutiveNightShifts !== undefined
          ? Math.min(out.maxConsecutiveNightShifts, limit)
          : limit;
    } else if (r.type === "max_long_shifts" && Number.isFinite(limit) && limit > 0) {
      out.maxConsecutiveLongShifts =
        out.maxConsecutiveLongShifts !== undefined
          ? Math.min(out.maxConsecutiveLongShifts, limit)
          : limit;
    } else if (r.type === "max_overtime" && Number.isFinite(limit) && limit >= 0) {
      out.maxMonthlyOvertimeHours =
        out.maxMonthlyOvertimeHours !== undefined
          ? Math.min(out.maxMonthlyOvertimeHours, limit)
          : limit;
    } else if (r.type === "skill_required" && Number.isFinite(limit) && limit > 0) {
      if (!out.requiredSkillIds.includes(limit)) out.requiredSkillIds.push(limit);
    }
  }
  return out;
}

export async function validateAssignment(opts: {
  personnelId: number;
  unitId: number;
  shiftTypeId: number;
  date: string;
  periodId: number;
  excludeAssignmentId?: number;
  excludeAssignmentIds?: number[];
}): Promise<Conflict[]> {
  const conflicts: Conflict[] = [];
  const [pRows, allShifts, allUnits, allHospitals, allHolidays, activeRules, policy] =
    await Promise.all([
      db.select().from(personnel).where(eq(personnel.id, opts.personnelId)).limit(1),
      db.select().from(shiftTypes),
      db.select().from(units),
      db.select().from(hospitals),
      db.select().from(holidays),
      db.select().from(rules).where(eq(rules.isActive, true)),
      getShiftPolicy(),
    ]);
  const p = pRows[0];
  const s = allShifts.find((x) => x.id === opts.shiftTypeId);
  if (!p || !s) {
    return [
      {
        personnelId: opts.personnelId,
        personnelName: "",
        date: opts.date,
        message: "پرسنل یا نوع شیفت یافت نشد",
        severity: "mandatory",
      },
    ];
  }
  const name = `${p.firstName} ${p.lastName}`;
  const shiftMap = new Map(allShifts.map((st) => [st.id, st]));
  const unitMap = new Map(allUnits.map((u) => [u.id, u]));
  const hospitalMap = new Map(allHospitals.map((h) => [h.id, h]));
  const holidaySet = new Set(allHolidays.map((h) => h.date));
  const officialHolidaySet = new Set(allHolidays.filter((h) => h.isOfficial).map((h) => h.date));
  const unitHospitalId = unitMap.get(opts.unitId)?.hospitalId || 0;
  const scopedRules = computeScopedRuleOverrides(activeRules, {
    hospitalId: unitHospitalId,
    unitId: opts.unitId,
    jobGroupId: p.jobGroupId,
    personnelId: p.id,
  });

  if (scopedRules.requiredSkillIds.length > 0) {
    const pSkills = (p.skillIds as number[] | null) || [];
    if (!scopedRules.requiredSkillIds.every((sk) => pSkills.includes(sk))) {
      conflicts.push({
        personnelId: p.id,
        personnelName: name,
        date: opts.date,
        message: "مهارت الزامی تعریف‌شده در قوانین اختصاصی این واحد را ندارد",
        severity: "mandatory",
      });
    }
  }

  function formatLocation(uId: number): string {
    const u = unitMap.get(uId);
    if (!u) return "";
    const h = hospitalMap.get(u.hospitalId);
    return h ? `${u.name} (${h.name})` : u.name;
  }

  if (p.status !== "active") {
    conflicts.push({
      personnelId: p.id,
      personnelName: name,
      date: opts.date,
      message: "این پرسنل در وضعیت غیرفعال است",
      severity: "mandatory",
    });
  }

  const allowed = (p.allowedShiftTypeIds as number[] | null) || [];
  if (allowed.length > 0 && !allowed.includes(s.id)) {
    conflicts.push({
      personnelId: p.id,
      personnelName: name,
      date: opts.date,
      message: `شیفت «${s.name}» در فهرست شیفت‌های مجاز ${name} نیست`,
      severity: "mandatory",
    });
  }

  // Approved leaves & no_assign requests
  const leaveReqs = await db
    .select()
    .from(requests)
    .where(and(eq(requests.personnelId, p.id), eq(requests.status, "approved")));
  for (const r of leaveReqs) {
    if (
      r.type === "leave" &&
      r.startDate &&
      r.endDate &&
      opts.date >= r.startDate &&
      opts.date <= r.endDate
    ) {
      conflicts.push({
        personnelId: p.id,
        personnelName: name,
        date: opts.date,
        message: `مرخصی تأییدشده («${r.title}») در تاریخ ${formatJalali(opts.date)} دارد`,
        severity: "mandatory",
      });
    }
    if (r.type === "no_assign" && r.targetDate === opts.date) {
      conflicts.push({
        personnelId: p.id,
        personnelName: name,
        date: opts.date,
        message: `درخواست عدم تخصیص تأییدشده در تاریخ ${formatJalali(opts.date)} دارد`,
        severity: "mandatory",
      });
    }
  }

  const { startAt, endAt } = buildShiftInterval(opts.date, s.startTime, s.endTime);

  // Check across ALL units/hospitals in ±35 day window
  const windowStart = shiftDateString(opts.date, -35);
  const windowEnd = shiftDateString(opts.date, 35);
  const existing = await db
    .select()
    .from(assignments)
    .where(
      and(
        eq(assignments.personnelId, p.id),
        gte(assignments.date, windowStart),
        lte(assignments.date, windowEnd)
      )
    );

  const excluded = new Set<number>(opts.excludeAssignmentIds || []);
  if (opts.excludeAssignmentId) excluded.add(opts.excludeAssignmentId);
  const others = existing.filter((a) => !excluded.has(a.id));

  // 1. Time overlap (including across other units & other hospitals)
  for (const a of others) {
    const aStart = new Date(a.startAt);
    const aEnd = new Date(a.endAt);
    if (startAt < aEnd && endAt > aStart) {
      const otherShiftName = shiftMap.get(a.shiftTypeId)?.name || "شیفت";
      const locMsg = a.unitId !== opts.unitId ? ` در بخش ${formatLocation(a.unitId)}` : "";
      conflicts.push({
        personnelId: p.id,
        personnelName: name,
        date: opts.date,
        message: `تداخل زمانی با شیفت «${otherShiftName}»${locMsg} در تاریخ ${formatJalali(a.date)} دارد`,
        severity: "mandatory",
      });
      break;
    }
  }

  // 2. Max consecutive continuous work hours (ماده ۵ آیین‌نامه ارتقای بهره‌وری: پیش‌فرض ۱۲ ساعت)
  if (policy.enforceMaxConsecutiveWorkHours) {
    const nearIntervals = [
      ...others
        .filter((a) => {
          const diff = Math.abs(
            new Date(a.date + "T00:00:00").getTime() - new Date(opts.date + "T00:00:00").getTime()
          );
          return diff <= 2 * 86400000;
        })
        .map((a) => ({ start: new Date(a.startAt), end: new Date(a.endAt) })),
      { start: startAt, end: endAt },
    ];
    const continuousHrs = maxContinuousBlockHours(nearIntervals);
    if (continuousHrs > policy.maxConsecutiveWorkHours) {
      conflicts.push({
        personnelId: p.id,
        personnelName: name,
        date: opts.date,
        message: `ساعات کار متوالی (${toFaDigits(continuousHrs)} ساعت) از سقف مجاز آیین‌نامه (${toFaDigits(policy.maxConsecutiveWorkHours)} ساعت متوالی) بیشتر است`,
        severity: "mandatory",
      });
    }
  }

  // 3. Forbidden shift transitions & minimum rest after night/evening
  const sorted = [
    ...others.map((a) => ({
      start: new Date(a.startAt),
      end: new Date(a.endAt),
      date: a.date,
      unitId: a.unitId,
      shiftTypeId: a.shiftTypeId,
      shiftType: shiftMap.get(a.shiftTypeId)?.type || "morning",
    })),
    {
      start: startAt,
      end: endAt,
      date: opts.date,
      unitId: opts.unitId,
      shiftTypeId: opts.shiftTypeId,
      shiftType: s.type,
    },
  ].sort((x, y) => x.start.getTime() - y.start.getTime());

  let transitionReported = false;
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (prev.date !== opts.date && curr.date !== opts.date) continue;
    const trMsg = checkForbiddenTransition(prev.shiftType, prev.date, curr.shiftType, curr.date, policy);
    if (trMsg) {
      conflicts.push({
        personnelId: p.id,
        personnelName: name,
        date: opts.date,
        message: trMsg,
        severity: "mandatory",
      });
      transitionReported = true;
      break;
    }
  }

  // 4. Minimum rest gap between shifts
  const minRestHours = Math.max(
    p.minRestHours || 0,
    policy.minRestHours || 0,
    scopedRules.minRestHours || 0
  );
  const minRestMs = minRestHours * 3600 * 1000;
  if (!transitionReported && minRestMs > 0) {
    for (let i = 1; i < sorted.length; i++) {
      const gap = sorted[i].start.getTime() - sorted[i - 1].end.getTime();
      if (gap >= 0 && gap < minRestMs) {
        const actualHours = Math.round((gap / 3600000) * 10) / 10;
        const otherUnit =
          sorted[i].unitId !== opts.unitId
            ? sorted[i].unitId
            : sorted[i - 1].unitId !== opts.unitId
              ? sorted[i - 1].unitId
              : null;
        const crossNote = otherUnit ? ` (با شیفت ثبت‌شده در ${formatLocation(otherUnit)})` : "";
        conflicts.push({
          personnelId: p.id,
          personnelName: name,
          date: opts.date,
          message: `فاصله استراحت بین دو شیفت (${toFaDigits(actualHours)} ساعت) کمتر از حداقل مجاز (${toFaDigits(minRestHours)} ساعت) است${crossNote}`,
          severity: "mandatory",
        });
        break;
      }
    }
  }

  // 5. Consecutive working days check around opts.date
  const dates = new Set(others.map((a) => a.date));
  dates.add(opts.date);
  let streak = 1;
  let back = -1;
  while (dates.has(shiftDateString(opts.date, back))) {
    streak++;
    back--;
  }
  let fwd = 1;
  while (dates.has(shiftDateString(opts.date, fwd))) {
    streak++;
    fwd++;
  }
  const maxConsecutive = Math.min(
    p.maxConsecutiveShifts || 5,
    scopedRules.maxConsecutiveShifts ?? 99
  );
  if (streak > maxConsecutive) {
    conflicts.push({
      personnelId: p.id,
      personnelName: name,
      date: opts.date,
      message: `تعداد روزهای کاری متوالی (${toFaDigits(streak)} روز) از سقف مجاز (${toFaDigits(maxConsecutive)} روز) بیشتر می‌شود`,
      severity: "mandatory",
    });
  }

  // 6. Consecutive long shifts check (مقاله زونیکس: حداکثر ۳ روز شیفت طولانی متوالی)
  const longThresholdMin = policy.longShiftThresholdHours * 60;
  if (policy.enforceMaxConsecutiveLongShifts && s.durationMinutes >= longThresholdMin) {
    const longDates = new Set<string>([opts.date]);
    for (const a of others) {
      const sh = shiftMap.get(a.shiftTypeId);
      if (sh && sh.durationMinutes >= longThresholdMin) longDates.add(a.date);
    }
    let longStreak = 1;
    let b = -1;
    while (longDates.has(shiftDateString(opts.date, b))) {
      longStreak++;
      b--;
    }
    let f = 1;
    while (longDates.has(shiftDateString(opts.date, f))) {
      longStreak++;
      f++;
    }
    const maxLongLimit = Math.min(
      policy.maxConsecutiveLongShifts,
      scopedRules.maxConsecutiveLongShifts ?? 99
    );
    if (longStreak > maxLongLimit) {
      conflicts.push({
        personnelId: p.id,
        personnelName: name,
        date: opts.date,
        message: `تعداد شیفت‌های طولانی متوالی (${toFaDigits(longStreak)} روز) از سقف مجاز (${toFaDigits(maxLongLimit)} روز) بیشتر است`,
        severity: "mandatory",
      });
    }
  }

  // 7. Consecutive night shifts check
  if (policy.enforceMaxConsecutiveNightShifts && s.type === "night") {
    const nightDates = new Set<string>([opts.date]);
    for (const a of others) {
      if (shiftMap.get(a.shiftTypeId)?.type === "night") nightDates.add(a.date);
    }
    let nightStreak = 1;
    let b = -1;
    while (nightDates.has(shiftDateString(opts.date, b))) {
      nightStreak++;
      b--;
    }
    let f = 1;
    while (nightDates.has(shiftDateString(opts.date, f))) {
      nightStreak++;
      f++;
    }
    const maxNightStreak = Math.min(
      policy.maxConsecutiveNightShifts,
      scopedRules.maxConsecutiveNightShifts ?? 99
    );
    if (nightStreak > maxNightStreak) {
      conflicts.push({
        personnelId: p.id,
        personnelName: name,
        date: opts.date,
        message: `تعداد شیفت‌های شب متوالی (${toFaDigits(nightStreak)} شب) از سقف مجاز (${toFaDigits(maxNightStreak)} شب) بیشتر است`,
        severity: "mandatory",
      });
    }
  }

  // 8. Monthly night shift count & monthly overtime ceiling (ماده ۵ آیین‌نامه: سقف ۸۰ ساعت اضافه‌کاری با ضرایب بهره‌وری)
  const jDate = dateOnlyToJalali(opts.date);
  if (jDate) {
    const range = jalaliMonthRange(jDate.jy, jDate.jm);
    const monthOthers = others.filter(
      (a) => a.date >= range.startDateOnly && a.date <= range.endDateOnly
    );

    if (s.type === "night") {
      const nightCount =
        monthOthers.filter((a) => shiftMap.get(a.shiftTypeId)?.type === "night").length + 1;
      const maxNight = Math.min(p.maxNightPerMonth || 10, scopedRules.maxNightPerMonth ?? 99);
      if (nightCount > maxNight) {
        conflicts.push({
          personnelId: p.id,
          personnelName: name,
          date: opts.date,
          message: `تعداد شیفت شب در این ماه شمسی (${toFaDigits(nightCount)}) از سقف مجاز (${toFaDigits(maxNight)}) بیشتر است`,
          severity: "mandatory",
        });
      }
    }

    if (policy.enforceMonthlyOvertimeLimit) {
      let effectiveMin = 0;
      for (const a of monthOthers) {
        const sh = shiftMap.get(a.shiftTypeId);
        if (!sh) continue;
        effectiveMin += calculateShiftEffectiveMinutes({
          durationMinutes: sh.durationMinutes,
          shiftType: sh.type,
          isHoliday: isHolidayDate(a.date, holidaySet),
          policy,
        }).effectiveMinutes;
      }
      effectiveMin += calculateShiftEffectiveMinutes({
        durationMinutes: s.durationMinutes,
        shiftType: s.type,
        isHoliday: isHolidayDate(opts.date, holidaySet),
        policy,
      }).effectiveMinutes;

      // Count effective approved leave days in this Jalali month (ماده ۷۷: عدم کسر تعطیلات رسمی در استحقاقی)
      let leaveDaysInMonth = 0;
      for (const r of leaveReqs) {
        if (r.type === "leave" && r.startDate && r.endDate) {
          const clampedStart = r.startDate < range.startDateOnly ? range.startDateOnly : r.startDate;
          const clampedEnd = r.endDate > range.endDateOnly ? range.endDateOnly : r.endDate;
          if (clampedEnd >= clampedStart) {
            const isEarned = !(r.leaveSubtype || r.title).includes("استعلاجی");
            leaveDaysInMonth += countEffectiveLeaveDays({
              startDate: clampedStart,
              endDate: clampedEnd,
              officialHolidaySet,
              excludeOfficialHolidays: policy.excludeOfficialHolidaysFromLeave,
              isEarnedLeave: isEarned,
            }).effectiveDays;
          }
        }
      }

      const unitHardship = p.unitId ? unitMap.get(p.unitId)?.hardshipReductionHours ?? 1 : 1;
      const prod = calculateProductivityBreakdown({
        baseMonthlyHours: p.requiredHoursMonthly,
        yearsOfService: p.yearsOfService || 0,
        hardshipReductionHours:
          p.hardshipReductionHours !== null && p.hardshipReductionHours !== undefined
            ? p.hardshipReductionHours
            : unitHardship,
        isRotatingShift: p.isRotatingShift ?? true,
        nursingPassHoursMonthly: p.nursingPassHoursMonthly || 0,
        approvedLeaveDaysInMonth: leaveDaysInMonth,
        personProductivityEnabled: p.productivityLawEnabled ?? true,
        policy,
      });

      const effectiveHours = Math.round((effectiveMin / 60) * 10) / 10;
      const overtimeHours = Math.round((effectiveHours - prod.netMonthlyRequiredHours) * 10) / 10;
      const maxOtLimit = Math.min(
        policy.maxMonthlyOvertimeHours,
        scopedRules.maxMonthlyOvertimeHours ?? 999
      );
      if (overtimeHours > maxOtLimit) {
        conflicts.push({
          personnelId: p.id,
          personnelName: name,
          date: opts.date,
          message: `اضافه‌کاری محاسباتی ماهانه (${toFaDigits(overtimeHours)} ساعت) از سقف مجاز آیین‌نامه (${toFaDigits(maxOtLimit)} ساعت در ماه) بیشتر می‌شود`,
          severity: "mandatory",
        });
      }
    }
  }

  return conflicts;
}

/**
 * شیفت‌بندی هوشمند سه‌مرحله‌ای مطابق آیین‌نامه ارتقای بهره‌وری و تنظیمات مدیر:
 * ۱) بررسی پیشنهادهای ارسال‌شده پرستاران (شیفت پیشنهادی و روزهای استراحت درخواستی)
 * ۲) بررسی مرخصی‌ها و عدم تخصیص‌های تأییدشده + شیفت‌های سایر بخش‌ها و بیمارستان‌ها
 * ۳) اولویت‌دهی به پیشنهادهای مجاز و تکمیل عادلانه باقی‌مانده برنامه با رعایت کامل قوانین آیین‌نامه
 */
export async function generateSchedule(
  periodId: number,
  unitId: number,
  options?: {
    personnelIds?: number[];
    dailyTargets?: Record<number, number>;
    reviewerId?: number;
  }
): Promise<SmartScheduleResult> {
  const [periodRows, policy] = await Promise.all([
    db.select().from(planningPeriods).where(eq(planningPeriods.id, periodId)).limit(1),
    getShiftPolicy(),
  ]);
  const period = periodRows[0];
  if (!period) throw new Error("دوره برنامه‌ریزی یافت نشد");
  if (period.status === "published" || period.status === "locked") {
    throw new Error("برنامه منتشر یا قفل‌شده را نمی‌توان بازتولید کرد");
  }

  const start = new Date(period.startDate + "T00:00:00");
  const end = new Date(period.endDate + "T00:00:00");
  const days = eachDay(start, end);
  const periodDateSet = new Set(days.map((d) => toDateOnly(d)));
  const jPeriod = dateOnlyToJalali(period.startDate);

  const [allUnitStaff, shifts, needs, allHolidays, allUnits, allHospitals, activeRules] =
    await Promise.all([
      db
        .select()
        .from(personnel)
        .where(and(eq(personnel.unitId, unitId), eq(personnel.status, "active")))
        .orderBy(personnel.id),
      db.select().from(shiftTypes).where(eq(shiftTypes.isActive, true)).orderBy(shiftTypes.id),
      db.select().from(staffingNeeds).where(eq(staffingNeeds.unitId, unitId)),
      db.select().from(holidays),
      db.select().from(units),
      db.select().from(hospitals),
      db.select().from(rules).where(eq(rules.isActive, true)),
    ]);

  const requestedIds =
    options?.personnelIds && options.personnelIds.length > 0
      ? new Set(options.personnelIds)
      : null;
  const staff = requestedIds
    ? allUnitStaff.filter((p) => requestedIds.has(p.id))
    : allUnitStaff;

  if (staff.length === 0) {
    throw new Error("در این بخش پرسنل فعالی برای شیفت‌بندی انتخاب نشده است");
  }

  const staffIds = staff.map((p) => p.id);
  const staffMap = new Map(staff.map((p) => [p.id, p]));
  const shiftMap = new Map(shifts.map((s) => [s.id, s]));
  const holidaySet = new Set(allHolidays.map((h) => h.date));
  const officialHolidaySet = new Set(allHolidays.filter((h) => h.isOfficial).map((h) => h.date));
  const unitMap = new Map(allUnits.map((u) => [u.id, u]));
  const hospitalMap = new Map(allHospitals.map((h) => [h.id, h.name]));
  const unitHospitalId = unitMap.get(unitId)?.hospitalId || period.hospitalId;
  const scopedRulesByPerson = new Map<number, ScopedRuleOverrides>();
  for (const p of staff) {
    scopedRulesByPerson.set(
      p.id,
      computeScopedRuleOverrides(activeRules, {
        hospitalId: unitHospitalId,
        unitId,
        jobGroupId: p.jobGroupId,
        personnelId: p.id,
      })
    );
  }

  const customTargets = options?.dailyTargets || null;
  const hasCustomTargets =
    customTargets !== null && Object.values(customTargets).some((v) => Number(v) > 0);

  if (hasCustomTargets && customTargets) {
    for (const s of shifts) {
      const cnt = Math.max(0, Number(customTargets[s.id] ?? 0));
      for (const d of days) {
        const ds = toDateOnly(d);
        await db
          .insert(staffingNeeds)
          .values({ unitId, shiftTypeId: s.id, date: ds, minCount: cnt, targetCount: cnt })
          .onConflictDoUpdate({
            target: [staffingNeeds.unitId, staffingNeeds.shiftTypeId, staffingNeeds.date],
            set: { minCount: cnt, targetCount: cnt },
          });
      }
    }
  }

  // ========== PHASE 1: LOAD NURSE PROPOSALS ==========
  const activeProposals = jPeriod
    ? await db
        .select()
        .from(shiftProposals)
        .where(
          and(
            eq(shiftProposals.unitId, unitId),
            eq(shiftProposals.jalaliYear, jPeriod.jy),
            eq(shiftProposals.jalaliMonth, jPeriod.jm),
            inArray(shiftProposals.personnelId, staffIds),
            inArray(shiftProposals.status, ["submitted", "reviewed", "applied"])
          )
        )
    : [];

  const preferredRestSet = new Set<string>();
  const proposedShifts: {
    proposalId: number;
    personnelId: number;
    date: string;
    shiftTypeId: number;
    note?: string;
  }[] = [];

  for (const prop of activeProposals) {
    const entries = (prop.entries as Record<string, ShiftProposalEntry>) || {};
    for (const [ds, entry] of Object.entries(entries)) {
      if (!periodDateSet.has(ds) || !entry) continue;
      if (entry.mode === "rest") {
        preferredRestSet.add(`${prop.personnelId}|${ds}`);
      } else if (entry.mode === "shift" && entry.shiftTypeId && shiftMap.has(entry.shiftTypeId)) {
        proposedShifts.push({
          proposalId: prop.id,
          personnelId: prop.personnelId,
          date: ds,
          shiftTypeId: entry.shiftTypeId,
          note: entry.note,
        });
      }
    }
  }
  proposedShifts.sort((a, b) => a.date.localeCompare(b.date));

  // ========== PHASE 2: LOAD APPROVED LEAVES & EXTERNAL SHIFTS ==========
  const extWindowStart = shiftDateString(period.startDate, -2);
  const extWindowEnd = shiftDateString(period.endDate, 2);
  const [approvedReqs, externalRows] = await Promise.all([
    db
      .select()
      .from(requests)
      .where(and(inArray(requests.personnelId, staffIds), eq(requests.status, "approved"))),
    db
      .select()
      .from(assignments)
      .where(
        and(
          inArray(assignments.personnelId, staffIds),
          ne(assignments.unitId, unitId),
          gte(assignments.date, extWindowStart),
          lte(assignments.date, extWindowEnd)
        )
      ),
  ]);

  const leaveReasonMap = new Map<string, string>();
  const leaveDaysByPerson = new Map<number, number>();
  for (const r of approvedReqs) {
    if (r.type === "leave" && r.startDate && r.endDate) {
      const s = new Date(r.startDate + "T00:00:00");
      const e = new Date(r.endDate + "T00:00:00");
      for (const d of eachDay(s, e)) {
        const ds = toDateOnly(d);
        if (periodDateSet.has(ds)) {
          leaveReasonMap.set(`${r.personnelId}|${ds}`, `مرخصی تأییدشده («${r.title}»)`);
        }
      }
      const clampedStart = r.startDate < period.startDate ? period.startDate : r.startDate;
      const clampedEnd = r.endDate > period.endDate ? period.endDate : r.endDate;
      if (clampedEnd >= clampedStart) {
        const isEarned = !(r.leaveSubtype || r.title).includes("استعلاجی");
        const effDays = countEffectiveLeaveDays({
          startDate: clampedStart,
          endDate: clampedEnd,
          officialHolidaySet,
          excludeOfficialHolidays: policy.excludeOfficialHolidaysFromLeave,
          isEarnedLeave: isEarned,
        }).effectiveDays;
        leaveDaysByPerson.set(r.personnelId, (leaveDaysByPerson.get(r.personnelId) || 0) + effDays);
      }
    }
    if (r.type === "no_assign" && r.targetDate && periodDateSet.has(r.targetDate)) {
      leaveReasonMap.set(`${r.personnelId}|${r.targetDate}`, `عدم تخصیص تأییدشده («${r.title}»)`);
    }
  }

  // Clear existing draft assignments for this period + unit
  await db
    .delete(assignments)
    .where(and(eq(assignments.periodId, periodId), eq(assignments.unitId, unitId)));

  // Per-nurse net monthly required hours according to Productivity Law
  const netRequiredMap = new Map<number, number>();
  const effectiveHoursMap = new Map<number, number>();
  const nightMap = new Map<number, number>();
  const holidayCountMap = new Map<number, number>();
  const personAssignments = new Map<
    number,
    {
      date: string;
      startAt: Date;
      endAt: Date;
      shiftTypeId: number;
      shiftType: string;
      durationMinutes: number;
      unitId: number;
      isExternal: boolean;
    }[]
  >();

  const unitDefaultHardship = unitMap.get(unitId)?.hardshipReductionHours ?? 1;
  for (const p of staff) {
    const prod = calculateProductivityBreakdown({
      baseMonthlyHours: p.requiredHoursMonthly,
      yearsOfService: p.yearsOfService || 0,
      hardshipReductionHours:
        p.hardshipReductionHours !== null && p.hardshipReductionHours !== undefined
          ? p.hardshipReductionHours
          : unitDefaultHardship,
      isRotatingShift: p.isRotatingShift ?? true,
      nursingPassHoursMonthly: p.nursingPassHoursMonthly || 0,
      approvedLeaveDaysInMonth: leaveDaysByPerson.get(p.id) || 0,
      personProductivityEnabled: p.productivityLawEnabled ?? true,
      policy,
    });
    netRequiredMap.set(p.id, prod.netMonthlyRequiredHours);
    effectiveHoursMap.set(p.id, 0);
    nightMap.set(p.id, 0);
    holidayCountMap.set(p.id, 0);
    personAssignments.set(p.id, []);
  }

  for (const ext of externalRows) {
    const list = personAssignments.get(ext.personnelId);
    if (!list) continue;
    const sh = shiftMap.get(ext.shiftTypeId);
    const durMin = sh?.durationMinutes || 480;
    const shType = sh?.type || "morning";
    list.push({
      date: ext.date,
      startAt: new Date(ext.startAt),
      endAt: new Date(ext.endAt),
      shiftTypeId: ext.shiftTypeId,
      shiftType: shType,
      durationMinutes: durMin,
      unitId: ext.unitId,
      isExternal: true,
    });
    if (periodDateSet.has(ext.date)) {
      const eff = calculateShiftEffectiveMinutes({
        durationMinutes: durMin,
        shiftType: shType,
        isHoliday: isHolidayDate(ext.date, holidaySet),
        policy,
      });
      effectiveHoursMap.set(
        ext.personnelId,
        (effectiveHoursMap.get(ext.personnelId) || 0) + eff.effectiveMinutes / 60
      );
      if (shType === "night") {
        nightMap.set(ext.personnelId, (nightMap.get(ext.personnelId) || 0) + 1);
      }
    }
  }

  const needMap = new Map<string, typeof staffingNeeds.$inferSelect>();
  for (const n of needs) needMap.set(`${n.date}|${n.shiftTypeId}`, n);
  const hasExplicitNeeds =
    !hasCustomTargets && needs.some((n) => periodDateSet.has(n.date) && n.targetCount > 0);
  const coreShiftTypes = new Set(["morning", "evening", "night"]);

  function getTargetFor(ds: string, shift: typeof shiftTypes.$inferSelect): number {
    if (hasCustomTargets && customTargets) {
      return Math.max(0, Number(customTargets[shift.id] ?? 0));
    }
    if (hasExplicitNeeds) {
      return needMap.get(`${ds}|${shift.id}`)?.targetCount || 0;
    }
    return coreShiftTypes.has(shift.type) ? 1 : 0;
  }

  const filledMap = new Map<string, number>();
  const unitAssignedDatesByPerson = new Map<number, Set<string>>();
  for (const p of staff) unitAssignedDatesByPerson.set(p.id, new Set());

  let created = 0;
  let proposalsHonored = 0;
  let externalShiftsAvoided = 0;
  const proposalsSkipped: string[] = [];
  const shortages: string[] = [];
  const conflicts: Conflict[] = [];
  const proposalStatsById = new Map<number, { honored: number; skipped: number }>();
  for (const prop of activeProposals) {
    proposalStatsById.set(prop.id, { honored: 0, skipped: 0 });
  }

  function formatExternalLoc(uId: number): string {
    const u = unitMap.get(uId);
    if (!u) return "بخش دیگر";
    const h = hospitalMap.get(u.hospitalId);
    return h ? `${u.name} (${h})` : u.name;
  }

  function checkCandidate(
    cand: typeof personnel.$inferSelect,
    dateStr: string,
    shift: typeof shiftTypes.$inferSelect,
    requiredSkillIds: number[]
  ):
    | { ok: true; startAt: Date; endAt: Date; effectiveHoursAdded: number }
    | { ok: false; reason: string; dueToExternal?: boolean } {
    const cellKey = `${cand.id}|${dateStr}`;
    const leaveReason = leaveReasonMap.get(cellKey);
    if (leaveReason) return { ok: false, reason: leaveReason };

    const allowed = (cand.allowedShiftTypeIds as number[] | null) || [];
    if (allowed.length > 0 && !allowed.includes(shift.id)) {
      return { ok: false, reason: `شیفت «${shift.name}» در شیفت‌های مجاز این پرستار نیست` };
    }

    const sc = scopedRulesByPerson.get(cand.id) || { requiredSkillIds: [] };
    const allReqSkills = Array.from(new Set([...requiredSkillIds, ...sc.requiredSkillIds]));
    const candSkills = (cand.skillIds as number[] | null) || [];
    if (allReqSkills.length > 0 && !allReqSkills.every((sk) => candSkills.includes(sk))) {
      return { ok: false, reason: "مهارت الزامی این شیفت یا واحد را ندارد" };
    }

    const maxNightLimit = Math.min(cand.maxNightPerMonth || 10, sc.maxNightPerMonth ?? 99);
    if (shift.type === "night" && (nightMap.get(cand.id) || 0) >= maxNightLimit) {
      return {
        ok: false,
        reason: `سقف شب‌کاری ماهانه (${toFaDigits(maxNightLimit)}) تکمیل شده`,
      };
    }

    const { startAt, endAt } = buildShiftInterval(dateStr, shift.startTime, shift.endTime);
    const curList = personAssignments.get(cand.id) || [];
    const minRestHours = Math.max(
      cand.minRestHours || 0,
      policy.minRestHours || 0,
      sc.minRestHours || 0
    );
    const minRestMs = minRestHours * 3600 * 1000;

    // Overlap & rest checks
    for (const a of curList) {
      if (startAt < a.endAt && endAt > a.startAt) {
        if (a.isExternal) {
          return {
            ok: false,
            reason: `تداخل با شیفت ثبت‌شده در ${formatExternalLoc(a.unitId)}`,
            dueToExternal: true,
          };
        }
        return { ok: false, reason: "تداخل زمانی با شیفت دیگر در همین روز" };
      }
      const gapAfter = startAt.getTime() - a.endAt.getTime();
      const gapBefore = a.startAt.getTime() - endAt.getTime();
      if (minRestMs > 0 && ((gapAfter >= 0 && gapAfter < minRestMs) || (gapBefore >= 0 && gapBefore < minRestMs))) {
        if (a.isExternal) {
          return {
            ok: false,
            reason: `فاصله استراحت ناکافی با شیفت ${formatExternalLoc(a.unitId)}`,
            dueToExternal: true,
          };
        }
        return { ok: false, reason: `فاصله استراحت کمتر از ${toFaDigits(minRestHours)} ساعت` };
      }
    }

    // Forbidden transitions & off days after night block
    const sortedWithNew = [
      ...curList.map((a) => ({ date: a.date, start: a.startAt, shiftType: a.shiftType })),
      { date: dateStr, start: startAt, shiftType: shift.type },
    ].sort((x, y) => x.start.getTime() - y.start.getTime());
    for (let i = 1; i < sortedWithNew.length; i++) {
      const prev = sortedWithNew[i - 1];
      const curr = sortedWithNew[i];
      if (prev.date !== dateStr && curr.date !== dateStr) continue;
      const trMsg = checkForbiddenTransition(prev.shiftType, prev.date, curr.shiftType, curr.date, policy);
      if (trMsg) return { ok: false, reason: trMsg };
    }

    // Max consecutive continuous work hours (12h)
    if (policy.enforceMaxConsecutiveWorkHours) {
      const near = [
        ...curList
          .filter(
            (a) =>
              Math.abs(
                new Date(a.date + "T00:00:00").getTime() - new Date(dateStr + "T00:00:00").getTime()
              ) <=
              2 * 86400000
          )
          .map((a) => ({ start: a.startAt, end: a.endAt })),
        { start: startAt, end: endAt },
      ];
      if (maxContinuousBlockHours(near) > policy.maxConsecutiveWorkHours) {
        return {
          ok: false,
          reason: `بیش از سقف ${toFaDigits(policy.maxConsecutiveWorkHours)} ساعت کار متوالی`,
        };
      }
    }

    // Consecutive working days
    const dateSet = new Set(curList.map((a) => a.date));
    dateSet.add(dateStr);
    let streak = 1;
    let back = -1;
    while (dateSet.has(shiftDateString(dateStr, back))) {
      streak++;
      back--;
    }
    let fwd = 1;
    while (dateSet.has(shiftDateString(dateStr, fwd))) {
      streak++;
      fwd++;
    }
    const maxConsecLimit = Math.min(
      cand.maxConsecutiveShifts || 5,
      sc.maxConsecutiveShifts ?? 99
    );
    if (streak > maxConsecLimit) {
      return {
        ok: false,
        reason: `بیش از سقف روزهای کاری متوالی (${toFaDigits(maxConsecLimit)} روز)`,
      };
    }

    // Consecutive long shifts (3 days)
    const longThresholdMin = policy.longShiftThresholdHours * 60;
    if (policy.enforceMaxConsecutiveLongShifts && shift.durationMinutes >= longThresholdMin) {
      const longSet = new Set<string>([dateStr]);
      for (const a of curList) {
        if (a.durationMinutes >= longThresholdMin) longSet.add(a.date);
      }
      let lStreak = 1;
      let b = -1;
      while (longSet.has(shiftDateString(dateStr, b))) {
        lStreak++;
        b--;
      }
      let f = 1;
      while (longSet.has(shiftDateString(dateStr, f))) {
        lStreak++;
        f++;
      }
      const maxLongLimit = Math.min(
        policy.maxConsecutiveLongShifts,
        sc.maxConsecutiveLongShifts ?? 99
      );
      if (lStreak > maxLongLimit) {
        return {
          ok: false,
          reason: `بیش از سقف ${toFaDigits(maxLongLimit)} روز شیفت طولانی متوالی`,
        };
      }
    }

    // Consecutive night shifts
    if (policy.enforceMaxConsecutiveNightShifts && shift.type === "night") {
      const nightSet = new Set<string>([dateStr]);
      for (const a of curList) {
        if (a.shiftType === "night") nightSet.add(a.date);
      }
      let nStreak = 1;
      let b = -1;
      while (nightSet.has(shiftDateString(dateStr, b))) {
        nStreak++;
        b--;
      }
      let f = 1;
      while (nightSet.has(shiftDateString(dateStr, f))) {
        nStreak++;
        f++;
      }
      const maxNightStreak = Math.min(
        policy.maxConsecutiveNightShifts,
        sc.maxConsecutiveNightShifts ?? 99
      );
      if (nStreak > maxNightStreak) {
        return {
          ok: false,
          reason: `بیش از سقف ${toFaDigits(maxNightStreak)} شب متوالی`,
        };
      }
    }

    // Monthly overtime ceiling & voluntary overtime consent
    const eff = calculateShiftEffectiveMinutes({
      durationMinutes: shift.durationMinutes,
      shiftType: shift.type,
      isHoliday: isHolidayDate(dateStr, holidaySet),
      policy,
    });
    const effHoursAdded = eff.effectiveMinutes / 60;
    const projectedHours = (effectiveHoursMap.get(cand.id) || 0) + effHoursAdded;
    const netRequired = netRequiredMap.get(cand.id) ?? cand.requiredHoursMonthly;
    const projectedOvertime = projectedHours - netRequired;

    if (policy.overtimeRequiresConsent && cand.overtimeConsent === false && projectedOvertime > 0.5) {
      return {
        ok: false,
        reason: "بدون رضایت اضافه‌کاری (تکمیل سقف موظفی ماهانه)",
      };
    }

    const maxOtLimit = Math.min(
      policy.maxMonthlyOvertimeHours,
      sc.maxMonthlyOvertimeHours ?? 999
    );
    if (policy.enforceMonthlyOvertimeLimit && projectedOvertime > maxOtLimit) {
      return {
        ok: false,
        reason: `عبور از سقف ${toFaDigits(maxOtLimit)} ساعت اضافه‌کاری ماهانه`,
      };
    }

    return { ok: true, startAt, endAt, effectiveHoursAdded: effHoursAdded };
  }

  async function commitAssignment(
    cand: typeof personnel.$inferSelect,
    dateStr: string,
    shift: typeof shiftTypes.$inferSelect,
    startAt: Date,
    endAt: Date,
    effectiveHoursAdded: number,
    note: string
  ) {
    await db.insert(assignments).values({
      periodId,
      personnelId: cand.id,
      unitId,
      shiftTypeId: shift.id,
      date: dateStr,
      startAt,
      endAt,
      status: "planned",
      notes: note,
      createdBy: options?.reviewerId || null,
    });

    const curList = personAssignments.get(cand.id) || [];
    curList.push({
      date: dateStr,
      startAt,
      endAt,
      shiftTypeId: shift.id,
      shiftType: shift.type,
      durationMinutes: shift.durationMinutes,
      unitId,
      isExternal: false,
    });
    personAssignments.set(cand.id, curList);
    unitAssignedDatesByPerson.get(cand.id)?.add(dateStr);

    effectiveHoursMap.set(cand.id, (effectiveHoursMap.get(cand.id) || 0) + effectiveHoursAdded);
    if (shift.type === "night") nightMap.set(cand.id, (nightMap.get(cand.id) || 0) + 1);
    if (isHolidayDate(dateStr, holidaySet)) {
      holidayCountMap.set(cand.id, (holidayCountMap.get(cand.id) || 0) + 1);
    }

    const slotKey = `${dateStr}|${shift.id}`;
    filledMap.set(slotKey, (filledMap.get(slotKey) || 0) + 1);
    created++;
  }

  // ========== PHASE 3A: PRIORITY PLACEMENT OF NURSE PROPOSALS ==========
  for (const ps of proposedShifts) {
    const cand = staffMap.get(ps.personnelId);
    const shift = shiftMap.get(ps.shiftTypeId);
    if (!cand || !shift) continue;
    const pName = `${cand.firstName} ${cand.lastName}`;
    const pStat = proposalStatsById.get(ps.proposalId);

    const target = getTargetFor(ps.date, shift);
    const slotKey = `${ps.date}|${shift.id}`;
    const curFilled = filledMap.get(slotKey) || 0;
    if (target <= 0 || curFilled >= target) {
      proposalsSkipped.push(
        `${formatJalali(ps.date)} — ${pName} (${shift.name}): ظرفیت مورد نیاز این شیفت پر یا صفر بود`
      );
      if (pStat) pStat.skipped++;
      continue;
    }

    const reqSkills = (needMap.get(slotKey)?.requiredSkillIds as number[] | null) || [];
    const check = checkCandidate(cand, ps.date, shift, reqSkills);
    if (!check.ok) {
      if (check.dueToExternal) externalShiftsAvoided++;
      proposalsSkipped.push(
        `${formatJalali(ps.date)} — ${pName} (${shift.name}): ${check.reason}`
      );
      if (pStat) pStat.skipped++;
      continue;
    }

    const noteText = ps.note
      ? `شیفت‌بندی هوشمند (پیشنهاد پرستار: ${ps.note})`
      : "شیفت‌بندی هوشمند (مطابق پیشنهاد پرستار)";
    await commitAssignment(
      cand,
      ps.date,
      shift,
      check.startAt,
      check.endAt,
      check.effectiveHoursAdded,
      noteText
    );
    proposalsHonored++;
    if (pStat) pStat.honored++;
  }

  // ========== PHASE 3B: FAIR COMPLETION OF REMAINING SLOTS ==========
  for (const day of days) {
    const dateStr = toDateOnly(day);
    const isHolDay = isHolidayDate(dateStr, holidaySet);

    for (const shift of shifts) {
      const target = getTargetFor(dateStr, shift);
      if (target <= 0) continue;
      const slotKey = `${dateStr}|${shift.id}`;
      let filled = filledMap.get(slotKey) || 0;
      if (filled >= target) continue;

      const reqSkills = (needMap.get(slotKey)?.requiredSkillIds as number[] | null) || [];

      const candidates = [...staff].sort((a, b) => {
        const restA = preferredRestSet.has(`${a.id}|${dateStr}`) ? 1 : 0;
        const restB = preferredRestSet.has(`${b.id}|${dateStr}`) ? 1 : 0;
        if (restA !== restB) return restA - restB;

        const reqA = Math.max(1, netRequiredMap.get(a.id) ?? a.requiredHoursMonthly);
        const reqB = Math.max(1, netRequiredMap.get(b.id) ?? b.requiredHoursMonthly);
        const ratioA = (effectiveHoursMap.get(a.id) || 0) / reqA;
        const ratioB = (effectiveHoursMap.get(b.id) || 0) / reqB;
        if (Math.abs(ratioA - ratioB) > 0.01) return ratioA - ratioB;

        if (shift.type === "night") {
          const na = nightMap.get(a.id) || 0;
          const nb = nightMap.get(b.id) || 0;
          if (na !== nb) return na - nb;
        }

        if (isHolDay) {
          const ha = holidayCountMap.get(a.id) || 0;
          const hb = holidayCountMap.get(b.id) || 0;
          if (ha !== hb) return ha - hb;
        }

        return (effectiveHoursMap.get(a.id) || 0) - (effectiveHoursMap.get(b.id) || 0);
      });

      for (const cand of candidates) {
        if (filled >= target) break;
        const check = checkCandidate(cand, dateStr, shift, reqSkills);
        if (!check.ok) {
          if (check.dueToExternal) externalShiftsAvoided++;
          continue;
        }
        const usedRestPref = preferredRestSet.has(`${cand.id}|${dateStr}`);
        const noteText = usedRestPref
          ? "شیفت‌بندی هوشمند (جبران کمبود در روز استراحت پیشنهادی)"
          : "شیفت‌بندی هوشمند";
        await commitAssignment(
          cand,
          dateStr,
          shift,
          check.startAt,
          check.endAt,
          check.effectiveHoursAdded,
          noteText
        );
        filled++;
      }

      if (filled < target) {
        shortages.push(
          `${formatJalali(dateStr)} — شیفت «${shift.name}»: نیاز ${toFaDigits(target)} نفر، تأمین ${toFaDigits(filled)} نفر (کمبود ${toFaDigits(target - filled)} نفر)`
        );
      }
    }
  }

  let restPreferencesHonored = 0;
  for (const key of preferredRestSet) {
    const [pidStr, ds] = key.split("|");
    if (!unitAssignedDatesByPerson.get(Number(pidStr))?.has(ds)) {
      restPreferencesHonored++;
    }
  }

  const now = new Date();
  for (const prop of activeProposals) {
    const stat = proposalStatsById.get(prop.id) || { honored: 0, skipped: 0 };
    const reviewNote = `در شیفت‌بندی هوشمند بررسی شد: ${toFaDigits(stat.honored)} شیفت پیشنهادی لحاظ گردید${stat.skipped > 0 ? ` و ${toFaDigits(stat.skipped)} مورد به‌علت مرخصی، قوانین آیین‌نامه یا تکمیل ظرفیت تغییر کرد` : ""}.`;
    await db
      .update(shiftProposals)
      .set({
        status: stat.honored > 0 ? "applied" : "reviewed",
        reviewerId: options?.reviewerId || null,
        reviewNote,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(shiftProposals.id, prop.id));
  }

  return {
    created,
    proposalsChecked: activeProposals.length,
    proposalsHonored,
    restPreferencesHonored,
    proposalsSkipped,
    leavesRespected: leaveReasonMap.size,
    externalShiftsAvoided,
    shortages,
    conflicts,
  };
}

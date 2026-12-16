export type HolidayCalcMode = "coefficient" | "fixed_hours";
export type NightHolidayCombineMode = "max" | "multiply";

export type ShiftPolicyConfig = {
  // === 1. ساعات موظفی و قانون ارتقای بهره‌وری (ماده ۲ آیین‌نامه + فرمول زونیکس) ===
  productivityLawEnabled: boolean;
  baseWeeklyHours: number; // ۴۴ ساعت پایه هفتگی
  maxWeeklyReductionHours: number; // حداکثر ۸ ساعت تقلیل در هفته (کف ۳۶ ساعت)
  weeksPerMonthFactor: number; // پیش‌فرض ۴.۳۳ هفته در ماه (یا ۴ برای تقریب ماهانه)
  seniority0to4Reduction: number; // ۰ تا ۴ سال: ۱ ساعت
  seniority4to8Reduction: number; // ۴ تا ۸ سال: ۲ ساعت
  seniority8to12Reduction: number; // ۸ تا ۱۲ سال: ۳ ساعت
  seniority12to16Reduction: number; // ۱۲ تا ۱۶ سال: ۴ ساعت
  seniority16PlusReduction: number; // بالای ۱۶ سال: ۵ ساعت
  maxHardshipReductionHours: number; // حداکثر ۲ ساعت بابت صعوبت کار بخش
  rotatingShiftReductionHours: number; // ۱ ساعت بابت نوبت‌کاری در گردش
  deductApprovedLeaveFromRequired: boolean; // کسر مرخصی تأییدشده از موظفی ماه
  deductNursingPassFromRequired: boolean; // کسر پاس شیر از موظفی ماه

  // === 2. ضرایب شیفت شب، عصر، تعطیلات و زمان تحویل شیفت (ماده ۵ آیین‌نامه + زونیکس) ===
  nightCoefficient: number; // ضریب ۱.۵ شب‌کاری
  holidayCoefficient: number; // ضریب ۱.۵ ایام تعطیل و جمعه‌ها
  eveningCoefficient: number; // ضریب عصر (۱.۰ پیش‌فرض؛ قابل تنظیم تا ۱.۲)
  nightHolidayCombineMode: NightHolidayCombineMode; // بیشینه (۱.۵) یا تجمیعی
  holidayCalcMode: HolidayCalcMode; // بر اساس ضریب ۱.۵ یا ساعات ثابت تعطیلات (زونیکس)
  holidayDayShiftFixedHours: number; // ۱۰ ساعت برای شیفت صبح/عصر در روز تعطیل (مقاله زونیکس)
  holidayNightShiftFixedHours: number; // ۱۹ ساعت برای شیفت شب در روز تعطیل (مقاله زونیکس)
  handoverMinutes: number; // ۶۰ دقیقه زمان تغییر و تحول شیفت (تبصره ماده ۵ + زونیکس)
  includeHandoverInWorkedHours: boolean; // محاسبه زمان تحویل در ساعت کارکرد
  noSleepDuringNightHoliday: boolean; // یادآوری ممنوعیت زمان خواب در شیفت شب و تعطیل (ماده ۵)

  // === 3. محدودیت‌های اجباری شیفت‌بندی، استراحت و اضافه‌کاری (ماده ۵ + زونیکس + دیوان عدالت) ===
  enforceMaxConsecutiveWorkHours: boolean;
  maxConsecutiveWorkHours: number; // حداکثر ۱۲ ساعت کار متوالی (ماده ۵ آیین‌نامه)
  enforceMaxConsecutiveLongShifts: boolean;
  longShiftThresholdHours: number; // آستانه شیفت طولانی/لانگ (۱۲ ساعت)
  maxConsecutiveLongShifts: number; // حداکثر ۳ روز شیفت طولانی متوالی (زونیکس)
  enforceMaxConsecutiveNightShifts: boolean;
  maxConsecutiveNightShifts: number; // حداکثر ۳ شب متوالی
  minRestHours: number; // حداقل استراحت بین دو شیفت (۱۱ ساعت)
  minOffDaysAfterNightBlock: number; // حداقل روز آف پس از شیفت شب در شیفت چرخشی (۱ روز پیش‌فرض)
  forbidNightToMorning: boolean; // ممنوعیت شیفت صبح بلافاصله پس از شب
  forbidNightToEvening: boolean; // ممنوعیت شیفت عصر بلافاصله پس از شب
  forbidEveningToMorning: boolean; // ممنوعیت شیفت صبح بلافاصله پس از عصر
  enforceMonthlyOvertimeLimit: boolean;
  maxMonthlyOvertimeHours: number; // سقف ۸۰ ساعت اضافه‌کاری ماهانه (ماده ۵ آیین‌نامه)
  overtimeRequiresConsent: boolean; // عدم اجبار اضافه‌کاری بدون رضایت پرسنل (رأی دیوان عدالت اداری)

  // === 4. قوانین مرخصی و تأخیر (آیین‌نامه اداری استخدامی علوم پزشکی مواد ۷۱ تا ۷۹ + زونیکس + ماده ۳) ===
  maxHourlyLeaveHoursPerShift: number; // حداکثر ۳ ساعت مرخصی ساعتی در هر شیفت (ماده ۷۶ / زونیکس)
  annualEarnedLeaveDays: number; // ۳۰ روز مرخصی استحقاقی سالانه (ماده ۷۱)
  maxAnnualCarryoverLeaveDays: number; // حداکثر ذخیره مرخصی استحقاقی سالانه (ماده ۷۱: ۱۵ روز)
  emergencyFamilyLeaveDays: number; // مرخصی اضطراری خانواده مازاد بر استحقاقی (ماده ۷۴: ۷ روز)
  specialWardExtraLeaveDays: number; // تا ۳۰ روز مرخصی اضافه محیط‌های غیرمتعارف روانی/سوختگی (ماده ۳)
  excludeOfficialHolidaysFromLeave: boolean; // تعطیلات رسمی بین مرخصی استحقاقی کسر نشود (ماده ۷۷)
  sickLeaveMedicalCouncilThresholdDays: number; // مرخصی استعلاجی بیش از ۳ روز نیازمند شورای پزشکی (ماده ۷۹)
  enforceLeaveNoticeDays: boolean; // الزام ثبت مرخصی غیر استعلاجی از چند روز قبل
  minLeaveNoticeDays: number; // حداقل ۲ روز قبل از شروع مرخصی
  allowedMonthlyDelayMinutes: number; // حداکثر ۱۲۰ دقیقه (۲ ساعت) تأخیر مجاز ماهانه
  delayExceedsDeductAll: boolean; // اگر تأخیر از سقف بیشتر شود، کل ساعات تأخیر از کارکرد کسر شود (زونیکس)
};

export const SHIFT_POLICY_SETTINGS_KEY = "shift_policy_config";

export const DEFAULT_SHIFT_POLICY: ShiftPolicyConfig = {
  // 1. موظفی و ارتقای بهره‌وری
  productivityLawEnabled: true,
  baseWeeklyHours: 44,
  maxWeeklyReductionHours: 8,
  weeksPerMonthFactor: 4,
  seniority0to4Reduction: 1,
  seniority4to8Reduction: 2,
  seniority8to12Reduction: 3,
  seniority12to16Reduction: 4,
  seniority16PlusReduction: 5,
  maxHardshipReductionHours: 2,
  rotatingShiftReductionHours: 1,
  deductApprovedLeaveFromRequired: true,
  deductNursingPassFromRequired: true,

  // 2. ضرایب و تحویل شیفت
  nightCoefficient: 1.5,
  holidayCoefficient: 1.5,
  eveningCoefficient: 1.0,
  nightHolidayCombineMode: "max",
  holidayCalcMode: "coefficient",
  holidayDayShiftFixedHours: 10,
  holidayNightShiftFixedHours: 19,
  handoverMinutes: 60,
  includeHandoverInWorkedHours: false,
  noSleepDuringNightHoliday: true,

  // 3. محدودیت‌های ایمنی و اضافه‌کاری
  enforceMaxConsecutiveWorkHours: true,
  maxConsecutiveWorkHours: 12,
  enforceMaxConsecutiveLongShifts: true,
  longShiftThresholdHours: 12,
  maxConsecutiveLongShifts: 3,
  enforceMaxConsecutiveNightShifts: true,
  maxConsecutiveNightShifts: 3,
  minRestHours: 11,
  minOffDaysAfterNightBlock: 1,
  forbidNightToMorning: true,
  forbidNightToEvening: true,
  forbidEveningToMorning: true,
  enforceMonthlyOvertimeLimit: true,
  maxMonthlyOvertimeHours: 80,
  overtimeRequiresConsent: true,

  // 4. مرخصی و تأخیر
  maxHourlyLeaveHoursPerShift: 3,
  annualEarnedLeaveDays: 30,
  maxAnnualCarryoverLeaveDays: 15,
  emergencyFamilyLeaveDays: 7,
  specialWardExtraLeaveDays: 30,
  excludeOfficialHolidaysFromLeave: true,
  sickLeaveMedicalCouncilThresholdDays: 3,
  enforceLeaveNoticeDays: false,
  minLeaveNoticeDays: 2,
  allowedMonthlyDelayMinutes: 120,
  delayExceedsDeductAll: true,
};

function clampNum(v: unknown, fallback: number, min: number, max: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function asBool(v: unknown, fallback: boolean): boolean {
  if (typeof v === "boolean") return v;
  if (v === "true" || v === "on" || v === "1" || v === 1) return true;
  if (v === "false" || v === "0" || v === 0) return false;
  return fallback;
}

export function sanitizeShiftPolicy(raw: unknown): ShiftPolicyConfig {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const d = DEFAULT_SHIFT_POLICY;

  return {
    productivityLawEnabled: asBool(obj.productivityLawEnabled, d.productivityLawEnabled),
    baseWeeklyHours: clampNum(obj.baseWeeklyHours, d.baseWeeklyHours, 20, 60),
    maxWeeklyReductionHours: clampNum(obj.maxWeeklyReductionHours, d.maxWeeklyReductionHours, 0, 20),
    weeksPerMonthFactor: clampNum(obj.weeksPerMonthFactor, d.weeksPerMonthFactor, 3.5, 4.5),
    seniority0to4Reduction: clampNum(obj.seniority0to4Reduction, d.seniority0to4Reduction, 0, 8),
    seniority4to8Reduction: clampNum(obj.seniority4to8Reduction, d.seniority4to8Reduction, 0, 8),
    seniority8to12Reduction: clampNum(obj.seniority8to12Reduction, d.seniority8to12Reduction, 0, 8),
    seniority12to16Reduction: clampNum(obj.seniority12to16Reduction, d.seniority12to16Reduction, 0, 8),
    seniority16PlusReduction: clampNum(obj.seniority16PlusReduction, d.seniority16PlusReduction, 0, 8),
    maxHardshipReductionHours: clampNum(obj.maxHardshipReductionHours, d.maxHardshipReductionHours, 0, 4),
    rotatingShiftReductionHours: clampNum(obj.rotatingShiftReductionHours, d.rotatingShiftReductionHours, 0, 4),
    deductApprovedLeaveFromRequired: asBool(obj.deductApprovedLeaveFromRequired, d.deductApprovedLeaveFromRequired),
    deductNursingPassFromRequired: asBool(obj.deductNursingPassFromRequired, d.deductNursingPassFromRequired),

    nightCoefficient: clampNum(obj.nightCoefficient, d.nightCoefficient, 1, 3),
    holidayCoefficient: clampNum(obj.holidayCoefficient, d.holidayCoefficient, 1, 3),
    eveningCoefficient: clampNum(obj.eveningCoefficient, d.eveningCoefficient, 1, 2),
    nightHolidayCombineMode:
      obj.nightHolidayCombineMode === "multiply" ? "multiply" : "max",
    holidayCalcMode:
      obj.holidayCalcMode === "fixed_hours" ? "fixed_hours" : "coefficient",
    holidayDayShiftFixedHours: clampNum(obj.holidayDayShiftFixedHours, d.holidayDayShiftFixedHours, 6, 20),
    holidayNightShiftFixedHours: clampNum(obj.holidayNightShiftFixedHours, d.holidayNightShiftFixedHours, 8, 30),
    handoverMinutes: clampNum(obj.handoverMinutes, d.handoverMinutes, 0, 120),
    includeHandoverInWorkedHours: asBool(obj.includeHandoverInWorkedHours, d.includeHandoverInWorkedHours),
    noSleepDuringNightHoliday: asBool(obj.noSleepDuringNightHoliday, d.noSleepDuringNightHoliday),

    enforceMaxConsecutiveWorkHours: asBool(obj.enforceMaxConsecutiveWorkHours, d.enforceMaxConsecutiveWorkHours),
    maxConsecutiveWorkHours: clampNum(obj.maxConsecutiveWorkHours, d.maxConsecutiveWorkHours, 6, 24),
    enforceMaxConsecutiveLongShifts: asBool(obj.enforceMaxConsecutiveLongShifts, d.enforceMaxConsecutiveLongShifts),
    longShiftThresholdHours: clampNum(obj.longShiftThresholdHours, d.longShiftThresholdHours, 8, 24),
    maxConsecutiveLongShifts: clampNum(obj.maxConsecutiveLongShifts, d.maxConsecutiveLongShifts, 1, 10),
    enforceMaxConsecutiveNightShifts: asBool(obj.enforceMaxConsecutiveNightShifts, d.enforceMaxConsecutiveNightShifts),
    maxConsecutiveNightShifts: clampNum(obj.maxConsecutiveNightShifts, d.maxConsecutiveNightShifts, 1, 10),
    minRestHours: clampNum(obj.minRestHours, d.minRestHours, 0, 48),
    minOffDaysAfterNightBlock: clampNum(obj.minOffDaysAfterNightBlock, d.minOffDaysAfterNightBlock, 0, 4),
    forbidNightToMorning: asBool(obj.forbidNightToMorning, d.forbidNightToMorning),
    forbidNightToEvening: asBool(obj.forbidNightToEvening, d.forbidNightToEvening),
    forbidEveningToMorning: asBool(obj.forbidEveningToMorning, d.forbidEveningToMorning),
    enforceMonthlyOvertimeLimit: asBool(obj.enforceMonthlyOvertimeLimit, d.enforceMonthlyOvertimeLimit),
    maxMonthlyOvertimeHours: clampNum(obj.maxMonthlyOvertimeHours, d.maxMonthlyOvertimeHours, 0, 200),
    overtimeRequiresConsent: asBool(obj.overtimeRequiresConsent, d.overtimeRequiresConsent),

    maxHourlyLeaveHoursPerShift: clampNum(obj.maxHourlyLeaveHoursPerShift, d.maxHourlyLeaveHoursPerShift, 1, 12),
    annualEarnedLeaveDays: clampNum(obj.annualEarnedLeaveDays, d.annualEarnedLeaveDays, 0, 60),
    maxAnnualCarryoverLeaveDays: clampNum(obj.maxAnnualCarryoverLeaveDays, d.maxAnnualCarryoverLeaveDays, 0, 30),
    emergencyFamilyLeaveDays: clampNum(obj.emergencyFamilyLeaveDays, d.emergencyFamilyLeaveDays, 0, 30),
    specialWardExtraLeaveDays: clampNum(obj.specialWardExtraLeaveDays, d.specialWardExtraLeaveDays, 0, 60),
    excludeOfficialHolidaysFromLeave: asBool(obj.excludeOfficialHolidaysFromLeave, d.excludeOfficialHolidaysFromLeave),
    sickLeaveMedicalCouncilThresholdDays: clampNum(
      obj.sickLeaveMedicalCouncilThresholdDays,
      d.sickLeaveMedicalCouncilThresholdDays,
      1,
      30
    ),
    enforceLeaveNoticeDays: asBool(obj.enforceLeaveNoticeDays, d.enforceLeaveNoticeDays),
    minLeaveNoticeDays: clampNum(obj.minLeaveNoticeDays, d.minLeaveNoticeDays, 0, 30),
    allowedMonthlyDelayMinutes: clampNum(obj.allowedMonthlyDelayMinutes, d.allowedMonthlyDelayMinutes, 0, 600),
    delayExceedsDeductAll: asBool(obj.delayExceedsDeductAll, d.delayExceedsDeductAll),
  };
}

/**
 * ماده ۷۷ آیین‌نامه اداری استخدامی دانشگاه‌های علوم پزشکی:
 * تعطیلات رسمی واقع در بین مرخصی استحقاقی جزو مرخصی محسوب نمی‌شوند.
 */
export function countEffectiveLeaveDays(opts: {
  startDate: string;
  endDate: string;
  officialHolidaySet: Set<string>;
  excludeOfficialHolidays: boolean;
  isEarnedLeave?: boolean;
}): { calendarDays: number; excludedHolidays: number; effectiveDays: number } {
  const start = new Date(opts.startDate + "T00:00:00");
  const end = new Date(opts.endDate + "T00:00:00");
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) {
    return { calendarDays: 0, excludedHolidays: 0, effectiveDays: 0 };
  }
  let calendarDays = 0;
  let excludedHolidays = 0;
  const cur = new Date(start);
  while (cur <= end) {
    calendarDays++;
    const y = cur.getFullYear();
    const m = String(cur.getMonth() + 1).padStart(2, "0");
    const d = String(cur.getDate()).padStart(2, "0");
    const ds = `${y}-${m}-${d}`;
    const isFriday = cur.getDay() === 5;
    if (
      opts.excludeOfficialHolidays &&
      opts.isEarnedLeave !== false &&
      (isFriday || opts.officialHolidaySet.has(ds))
    ) {
      excludedHolidays++;
    }
    cur.setDate(cur.getDate() + 1);
  }
  return {
    calendarDays,
    excludedHolidays,
    effectiveDays: Math.max(0, calendarDays - excludedHolidays),
  };
}

/**
 * قانون تأخیر مجاز ماهانه (مقاله زونیکس):
 * تا سقف ۲ ساعت (۱۲۰ دقیقه) در ماه به مرخصی استحقاقی منتقل می‌شود؛
 * در صورت عبور از سقف، کل ساعات تأخیر از کارکرد ماهانه کسر می‌گردد.
 */
export function calculateDelayImpact(delayMinutes: number, policy: ShiftPolicyConfig): {
  delayMinutes: number;
  withinLimit: boolean;
  chargedToLeaveMinutes: number;
  deductedFromWorkHours: number;
} {
  const mins = Math.max(0, Math.round(delayMinutes || 0));
  if (mins === 0) {
    return { delayMinutes: 0, withinLimit: true, chargedToLeaveMinutes: 0, deductedFromWorkHours: 0 };
  }
  if (mins <= policy.allowedMonthlyDelayMinutes) {
    return {
      delayMinutes: mins,
      withinLimit: true,
      chargedToLeaveMinutes: mins,
      deductedFromWorkHours: 0,
    };
  }
  const deductMins = policy.delayExceedsDeductAll
    ? mins
    : mins - policy.allowedMonthlyDelayMinutes;
  return {
    delayMinutes: mins,
    withinLimit: false,
    chargedToLeaveMinutes: policy.delayExceedsDeductAll ? 0 : policy.allowedMonthlyDelayMinutes,
    deductedFromWorkHours: Math.round((deductMins / 60) * 100) / 100,
  };
}

export function getSeniorityReductionHours(
  yearsOfService: number,
  policy: ShiftPolicyConfig
): number {
  const y = Math.max(0, yearsOfService || 0);
  if (y <= 4) return policy.seniority0to4Reduction;
  if (y <= 8) return policy.seniority4to8Reduction;
  if (y <= 12) return policy.seniority8to12Reduction;
  if (y <= 16) return policy.seniority12to16Reduction;
  return policy.seniority16PlusReduction;
}

export function calculateProductivityBreakdown(opts: {
  baseMonthlyHours?: number;
  yearsOfService: number;
  hardshipReductionHours: number;
  isRotatingShift: boolean;
  nursingPassHoursMonthly: number;
  approvedLeaveDaysInMonth: number;
  personProductivityEnabled: boolean;
  policy: ShiftPolicyConfig;
}) {
  const { policy } = opts;
  const rawMonthlyBase =
    opts.baseMonthlyHours && opts.baseMonthlyHours > 0
      ? opts.baseMonthlyHours
      : Math.round(policy.baseWeeklyHours * policy.weeksPerMonthFactor);

  if (!policy.productivityLawEnabled || !opts.personProductivityEnabled) {
    const leaveDeduct = policy.deductApprovedLeaveFromRequired
      ? opts.approvedLeaveDaysInMonth * Math.round((policy.baseWeeklyHours / 6) * 10) / 10
      : 0;
    const passDeduct = policy.deductNursingPassFromRequired
      ? Math.max(0, opts.nursingPassHoursMonthly || 0)
      : 0;
    const netMonthlyRequired = Math.max(0, Math.round((rawMonthlyBase - leaveDeduct - passDeduct) * 10) / 10);
    return {
      weeklyBase: policy.baseWeeklyHours,
      seniorityReduction: 0,
      hardshipReduction: 0,
      rotatingReduction: 0,
      totalWeeklyReduction: 0,
      effectiveWeeklyHours: policy.baseWeeklyHours,
      monthlyReductionHours: 0,
      leaveDeductionHours: Math.round(leaveDeduct * 10) / 10,
      nursingPassDeductionHours: passDeduct,
      netMonthlyRequiredHours: netMonthlyRequired,
    };
  }

  const seniorityReduction = getSeniorityReductionHours(opts.yearsOfService, policy);
  const hardshipReduction = Math.min(
    policy.maxHardshipReductionHours,
    Math.max(0, opts.hardshipReductionHours || 0)
  );
  const rotatingReduction = opts.isRotatingShift ? policy.rotatingShiftReductionHours : 0;

  const totalWeeklyReduction = Math.min(
    policy.maxWeeklyReductionHours,
    seniorityReduction + hardshipReduction + rotatingReduction
  );
  const effectiveWeeklyHours = Math.max(
    policy.baseWeeklyHours - policy.maxWeeklyReductionHours,
    policy.baseWeeklyHours - totalWeeklyReduction
  );

  // Formula: موظفی ماه = موظفی پایه - کسری با اعمال طرح بهره‌وری - (پاس شیر + مرخصی)
  const monthlyReductionHours = Math.round(totalWeeklyReduction * policy.weeksPerMonthFactor * 10) / 10;
  const dailyEquivalentHours = effectiveWeeklyHours / 6;
  const leaveDeductionHours = policy.deductApprovedLeaveFromRequired
    ? Math.round(opts.approvedLeaveDaysInMonth * dailyEquivalentHours * 10) / 10
    : 0;
  const nursingPassDeductionHours = policy.deductNursingPassFromRequired
    ? Math.max(0, opts.nursingPassHoursMonthly || 0)
    : 0;

  const netMonthlyRequiredHours = Math.max(
    0,
    Math.round(
      (rawMonthlyBase - monthlyReductionHours - leaveDeductionHours - nursingPassDeductionHours) * 10
    ) / 10
  );

  return {
    weeklyBase: policy.baseWeeklyHours,
    seniorityReduction,
    hardshipReduction,
    rotatingReduction,
    totalWeeklyReduction,
    effectiveWeeklyHours,
    monthlyReductionHours,
    leaveDeductionHours,
    nursingPassDeductionHours,
    netMonthlyRequiredHours,
  };
}

export function calculateShiftEffectiveMinutes(opts: {
  durationMinutes: number;
  shiftType: string;
  isHoliday: boolean;
  policy: ShiftPolicyConfig;
}): {
  rawMinutes: number;
  effectiveMinutes: number;
  appliedMultiplier: number;
  usedFixedHolidayHours: boolean;
} {
  const { durationMinutes, shiftType, isHoliday, policy } = opts;
  const handover = policy.includeHandoverInWorkedHours ? policy.handoverMinutes : 0;
  const baseMinutes = Math.max(0, durationMinutes) + handover;

  if (isHoliday && policy.holidayCalcMode === "fixed_hours") {
    const fixedHrs =
      shiftType === "night"
        ? policy.holidayNightShiftFixedHours
        : policy.holidayDayShiftFixedHours;
    const effectiveMinutes = Math.round(fixedHrs * 60);
    return {
      rawMinutes: durationMinutes,
      effectiveMinutes,
      appliedMultiplier:
        durationMinutes > 0 ? Math.round((effectiveMinutes / durationMinutes) * 100) / 100 : 1,
      usedFixedHolidayHours: true,
    };
  }

  let mult = 1;
  const isNight = shiftType === "night";
  const isEvening = shiftType === "evening";

  if (isNight && isHoliday) {
    mult =
      policy.nightHolidayCombineMode === "multiply"
        ? Math.round(policy.nightCoefficient * policy.holidayCoefficient * 100) / 100
        : Math.max(policy.nightCoefficient, policy.holidayCoefficient);
  } else if (isNight) {
    mult = policy.nightCoefficient;
  } else if (isHoliday) {
    mult = policy.holidayCoefficient;
  } else if (isEvening) {
    mult = policy.eveningCoefficient;
  }

  return {
    rawMinutes: durationMinutes,
    effectiveMinutes: Math.round(baseMinutes * mult),
    appliedMultiplier: mult,
    usedFixedHolidayHours: false,
  };
}

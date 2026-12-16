"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns3,
  FileSpreadsheet,
  Lock,
  Printer,
  Rows3,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import {
  FA_MONTHS,
  FA_WEEKDAYS_SHORT,
  dateOnlyToJalali,
  eachDay,
  formatJalali,
  formatJalaliLong,
  jalaliMonthRange,
  nowJalali,
  toDateOnly,
  toFaDigits,
} from "@/lib/jalali";
import { callAction } from "@/components/action-form";
import {
  getFallbackSession,
  useFallbackToken,
  withFallbackToken,
} from "@/components/session-sync";
import type { UnitProposalDTO } from "@/lib/nurse-queries";
import type { ShiftProposalEntry } from "@/db/schema";
import type { SmartScheduleResult } from "@/lib/engine";
import {
  DEFAULT_SHIFT_POLICY,
  calculateProductivityBreakdown,
  calculateShiftEffectiveMinutes,
  type ShiftPolicyConfig,
} from "@/lib/shift-policy-shared";

export type UnitOption = {
  id: number;
  hospitalId: number;
  hospitalName: string;
  name: string;
  code: string;
  minStaff: number;
  hardshipReductionHours?: number;
  isSpecialWard?: boolean;
  staffCount: number;
};

export type StaffMember = {
  id: number;
  personnelCode: string;
  firstName: string;
  lastName: string;
  unitId: number | null;
  jobGroupName: string;
  requiredHoursMonthly: number;
  maxConsecutiveShifts: number;
  minRestHours: number;
  maxNightPerMonth: number;
  yearsOfService?: number;
  hardshipReductionHours?: number;
  isRotatingShift?: boolean;
  nursingPassHoursMonthly?: number;
  productivityLawEnabled?: boolean;
  allowedShiftTypeIds: number[];
};

export type ShiftTypeItem = {
  id: number;
  name: string;
  code: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  type: string;
  color: string;
};

export type PeriodItem = {
  id: number;
  title: string;
  hospitalId: number;
  unitId: number | null;
  startDate: string;
  endDate: string;
  status: string;
  version: number;
};

export type AssignmentItem = {
  id: number;
  periodId: number;
  personnelId: number;
  unitId: number;
  shiftTypeId: number;
  date: string;
  status: string;
  notes: string | null;
};

export type ExternalAssignmentItem = {
  id: number;
  personnelId: number;
  date: string;
  unitId: number;
  unitName: string;
  hospitalId: number;
  hospitalName: string;
  isOtherHospital: boolean;
  shiftTypeId: number;
  shiftName: string;
  shiftColor: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  notes: string | null;
};

export type NeedItem = {
  id: number;
  unitId: number;
  shiftTypeId: number;
  date: string;
  minCount: number;
  targetCount: number;
};

export type HolidayItem = {
  date: string;
  title: string;
  isOfficial: boolean;
};

export type ApprovedLeaveItem = {
  id: number;
  personnelId: number;
  type: string;
  title: string;
  startDate: string | null;
  endDate: string | null;
  targetDate: string | null;
};

const STATUS_META: Record<string, { label: string; cls: string }> = {
  draft: { label: "پیش‌نویس", cls: "bg-slate-100 text-slate-700" },
  review: { label: "ارسال‌شده به دفتر پرستاری", cls: "bg-amber-100 text-amber-800" },
  approved: { label: "تأییدشده", cls: "bg-sky-100 text-sky-800" },
  published: { label: "نهایی و منتشرشده", cls: "bg-emerald-100 text-emerald-800" },
  locked: { label: "نهایی و قفل‌شده", cls: "bg-purple-100 text-purple-800" },
};

function deriveInitialRowStaffIds(
  staffList: StaffMember[],
  assigns: AssignmentItem[]
): number[] {
  const assignedSet = new Set(assigns.map((a) => a.personnelId));
  const withShifts = staffList.filter((p) => assignedSet.has(p.id)).map((p) => p.id);
  // If period already has shifts, show those nurses so existing plan is visible (and remaining nurses stay in the bottom selectbox).
  // If period is empty, start with 0 rows so the nurse selectbox appears right under "پرستار بخش" to add nurses one by one!
  return withShifts;
}

export default function HeadNurseScheduler({
  units,
  initialUnitId,
  isUnitLocked,
  initialPeriods,
  initialActivePeriod,
  initialStaff,
  shifts,
  initialAssignments,
  initialExternalAssignments,
  initialProposals = [],
  initialNeeds,
  holidays,
  initialLeaves,
  policy = DEFAULT_SHIFT_POLICY,
  canManage,
  canApprove,
  canPublish,
}: {
  units: UnitOption[];
  initialUnitId: number;
  isUnitLocked: boolean;
  initialPeriods: PeriodItem[];
  initialActivePeriod: PeriodItem | null;
  initialStaff: StaffMember[];
  shifts: ShiftTypeItem[];
  initialAssignments: AssignmentItem[];
  initialExternalAssignments: ExternalAssignmentItem[];
  initialProposals?: UnitProposalDTO[];
  initialNeeds: NeedItem[];
  holidays: HolidayItem[];
  initialLeaves: ApprovedLeaveItem[];
  policy?: ShiftPolicyConfig;
  canManage: boolean;
  canApprove: boolean;
  canPublish: boolean;
}) {
  const initialJalali = useMemo(() => {
    if (initialActivePeriod) {
      const parsed = dateOnlyToJalali(initialActivePeriod.startDate);
      if (parsed) return { jy: parsed.jy, jm: parsed.jm };
    }
    const n = nowJalali();
    return { jy: n.jy, jm: n.jm };
  }, [initialActivePeriod]);

  const [unitId, setUnitId] = useState<number>(initialUnitId);
  const [viewYear, setViewYear] = useState<number>(initialJalali.jy);
  const [viewMonth, setViewMonth] = useState<number>(initialJalali.jm);

  const [periods, setPeriods] = useState<PeriodItem[]>(initialPeriods);
  const [activePeriod, setActivePeriod] = useState<PeriodItem | null>(initialActivePeriod);
  const [staff, setStaff] = useState<StaffMember[]>(initialStaff);
  const [assignmentsList, setAssignmentsList] = useState<AssignmentItem[]>(initialAssignments);
  const [externalAssignments, setExternalAssignments] = useState<ExternalAssignmentItem[]>(
    initialExternalAssignments
  );
  const [proposalsList, setProposalsList] = useState<UnitProposalDTO[]>(initialProposals);
  const [proposalSkipNotes, setProposalSkipNotes] = useState<string[]>([]);
  const [needsList, setNeedsList] = useState<NeedItem[]>(initialNeeds);
  const [leavesList, setLeavesList] = useState<ApprovedLeaveItem[]>(initialLeaves);
  const [livePolicy, setLivePolicy] = useState<ShiftPolicyConfig>(policy);

  // Ordered nurse rows added to the roster via the bottom selectbox under "پرستار بخش"
  const [tableStaffIds, setTableStaffIds] = useState<number[]>(() =>
    deriveInitialRowStaffIds(initialStaff, initialAssignments)
  );

  // Default to horizontal roster table so "پرستار بخش" column + bottom-moving selectbox is front & center
  const [layoutMode, setLayoutMode] = useState<"horizontal" | "vertical">("horizontal");
  const [dayFilter, setDayFilter] = useState<"all" | "holidays" | "shortages" | "external">("all");

  // Smart scheduling settings (ALWAYS VISIBLE — never hidden!)
  const [patternCounts, setPatternCounts] = useState<Record<number, number>>(() => {
    const obj: Record<number, number> = {};
    for (const s of shifts) {
      obj[s.id] = s.type === "morning" || s.type === "evening" || s.type === "night" ? 1 : 0;
    }
    return obj;
  });
  const [smartScope, setSmartScope] = useState<"all" | "selected">("all");
  const [smartReport, setSmartReport] = useState<SmartScheduleResult | null>(null);

  // Second shift / note modal
  const [cellModal, setCellModal] = useState<{
    personnelId: number;
    date: string;
  } | null>(null);
  const [cellNote, setCellNote] = useState("");
  const [cellModalShiftId, setCellModalShiftId] = useState<string>(
    shifts[0]?.id ? String(shifts[0].id) : ""
  );
  const [cellAddMode, setCellAddMode] = useState<"replace" | "add">("add");

  // Conflict override modal
  const [conflictModal, setConflictModal] = useState<{
    personnelId: number;
    personnelName: string;
    date: string;
    shiftTypeId: number;
    shiftName: string;
    mode: "replace" | "add";
    notes: string;
    messages: string[];
  } | null>(null);
  const [overrideReason, setOverrideReason] = useState("");

  // Loading & feedback
  const [loadingBoard, setLoadingBoard] = useState(false);
  const [busyCellKey, setBusyCellKey] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [toast, setToast] = useState<{ type: "ok" | "err" | "warn"; text: string } | null>(null);

  const fallbackToken = useFallbackToken();

  const currentUnit = useMemo(
    () => units.find((u) => u.id === unitId) || units[0],
    [units, unitId]
  );

  const staffMap = useMemo(() => new Map(staff.map((p) => [p.id, p])), [staff]);
  const shiftMap = useMemo(() => new Map(shifts.map((s) => [s.id, s])), [shifts]);
  const holidayMap = useMemo(() => new Map(holidays.map((h) => [h.date, h])), [holidays]);

  const canEdit =
    canManage &&
    Boolean(activePeriod) &&
    activePeriod?.status !== "published" &&
    activePeriod?.status !== "locked";

  const days = useMemo(() => {
    if (activePeriod) {
      return eachDay(
        new Date(activePeriod.startDate + "T00:00:00"),
        new Date(activePeriod.endDate + "T00:00:00")
      );
    }
    const r = jalaliMonthRange(viewYear, viewMonth);
    return eachDay(r.start, r.end);
  }, [activePeriod, viewYear, viewMonth]);

  // Ordered StaffMember objects currently added as rows in the table
  const addedStaff = useMemo(() => {
    const out: StaffMember[] = [];
    for (const id of tableStaffIds) {
      const found = staffMap.get(id);
      if (found) out.push(found);
    }
    return out;
  }, [tableStaffIds, staffMap]);

  // Remaining unit nurses NOT yet added to the table -> populates the bottom selectbox under "پرستار بخش"
  const remainingStaff = useMemo(() => {
    const addedSet = new Set(tableStaffIds);
    return staff.filter((p) => !addedSet.has(p.id));
  }, [staff, tableStaffIds]);

  // Index unit assignments by `${personnelId}|${date}`
  const assignByCell = useMemo(() => {
    const map = new Map<string, AssignmentItem[]>();
    for (const a of assignmentsList) {
      const key = `${a.personnelId}|${a.date}`;
      const arr = map.get(key) || [];
      arr.push(a);
      map.set(key, arr);
    }
    return map;
  }, [assignmentsList]);

  // Index external (other ward / other hospital) assignments by `${personnelId}|${date}`
  const extByCell = useMemo(() => {
    const map = new Map<string, ExternalAssignmentItem[]>();
    for (const a of externalAssignments) {
      const key = `${a.personnelId}|${a.date}`;
      const arr = map.get(key) || [];
      arr.push(a);
      map.set(key, arr);
    }
    return map;
  }, [externalAssignments]);

  // Index nurse proposals by `${personnelId}|${date}`
  const proposalByCell = useMemo(() => {
    const map = new Map<string, ShiftProposalEntry>();
    for (const prop of proposalsList) {
      if (prop.status === "rejected") continue;
      for (const [dateKey, entry] of Object.entries(prop.entries || {})) {
        if (entry && entry.mode !== "any") {
          map.set(`${prop.personnelId}|${dateKey}`, entry);
        }
      }
    }
    return map;
  }, [proposalsList]);

  const proposalsByPersonId = useMemo(() => {
    const map = new Map<number, UnitProposalDTO>();
    for (const p of proposalsList) {
      if (p.status !== "rejected") map.set(p.personnelId, p);
    }
    return map;
  }, [proposalsList]);

  // Approved leaves index
  const leaveByCell = useMemo(() => {
    const map = new Map<string, ApprovedLeaveItem>();
    for (const l of leavesList) {
      if (l.type === "leave" && l.startDate && l.endDate) {
        const s = new Date(l.startDate + "T00:00:00");
        const e = new Date(l.endDate + "T00:00:00");
        for (const d of eachDay(s, e)) {
          map.set(`${l.personnelId}|${toDateOnly(d)}`, l);
        }
      } else if (l.type === "no_assign" && l.targetDate) {
        map.set(`${l.personnelId}|${l.targetDate}`, l);
      }
    }
    return map;
  }, [leavesList]);

  // Count approved leave days inside this period for the Smart Scheduler summary bar
  const periodLeaveDaysCount = useMemo(() => {
    const dateSet = new Set(days.map((d) => toDateOnly(d)));
    let cnt = 0;
    for (const key of leaveByCell.keys()) {
      const ds = key.split("|")[1];
      if (dateSet.has(ds)) cnt++;
    }
    return cnt;
  }, [days, leaveByCell]);

  // Per-nurse stats (raw hours + productivity-weighted effective hours + net required hours + shift breakdown)
  const nurseStats = useMemo(() => {
    const map = new Map<
      number,
      {
        unitHours: number;
        extHours: number;
        effectiveHours: number;
        netRequiredHours: number;
        weeklyReduction: number;
        count: number;
        extCount: number;
        mornings: number;
        evenings: number;
        nights: number;
        longs: number;
        holidays: number;
      }
    >();
    const periodDateSet = new Set(days.map((d) => toDateOnly(d)));
    const leaveDaysByPid = new Map<number, number>();
    for (const [key, lv] of leaveByCell.entries()) {
      const [pidStr, ds] = key.split("|");
      if (!periodDateSet.has(ds)) continue;
      const isEarned = !(lv.title || "").includes("استعلاجی");
      const isOffHol =
        formatJalaliLong(ds).startsWith("جمعه") || Boolean(holidayMap.get(ds)?.isOfficial);
      if (livePolicy.excludeOfficialHolidaysFromLeave && isEarned && isOffHol) continue;
      const pid = Number(pidStr);
      leaveDaysByPid.set(pid, (leaveDaysByPid.get(pid) || 0) + 1);
    }

    for (const p of staff) {
      const prod = calculateProductivityBreakdown({
        baseMonthlyHours: p.requiredHoursMonthly,
        yearsOfService: p.yearsOfService || 0,
        hardshipReductionHours:
          p.hardshipReductionHours !== undefined
            ? p.hardshipReductionHours
            : currentUnit?.hardshipReductionHours ?? 1,
        isRotatingShift: p.isRotatingShift ?? true,
        nursingPassHoursMonthly: p.nursingPassHoursMonthly || 0,
        approvedLeaveDaysInMonth: leaveDaysByPid.get(p.id) || 0,
        personProductivityEnabled: p.productivityLawEnabled ?? true,
        policy: livePolicy,
      });
      map.set(p.id, {
        unitHours: 0,
        extHours: 0,
        effectiveHours: 0,
        netRequiredHours: prod.netMonthlyRequiredHours,
        weeklyReduction: prod.totalWeeklyReduction,
        count: 0,
        extCount: 0,
        mornings: 0,
        evenings: 0,
        nights: 0,
        longs: 0,
        holidays: 0,
      });
    }
    for (const a of assignmentsList) {
      const st = map.get(a.personnelId);
      if (!st) continue;
      const sh = shiftMap.get(a.shiftTypeId);
      const isHol = holidayMap.has(a.date) || formatJalaliLong(a.date).startsWith("جمعه");
      const eff = calculateShiftEffectiveMinutes({
        durationMinutes: sh?.durationMinutes || 0,
        shiftType: sh?.type || "morning",
        isHoliday: isHol,
        policy: livePolicy,
      });
      st.unitHours += eff.rawMinutes / 60;
      st.effectiveHours += eff.effectiveMinutes / 60;
      st.count += 1;
      if (sh?.type === "morning") st.mornings += 1;
      else if (sh?.type === "evening") st.evenings += 1;
      else if (sh?.type === "night") st.nights += 1;
      else st.longs += 1;
      if (isHol) st.holidays += 1;
    }
    for (const ea of externalAssignments) {
      const st = map.get(ea.personnelId);
      if (!st) continue;
      const sh = shiftMap.get(ea.shiftTypeId);
      const isHol = holidayMap.has(ea.date) || formatJalaliLong(ea.date).startsWith("جمعه");
      const eff = calculateShiftEffectiveMinutes({
        durationMinutes: ea.durationMinutes || 480,
        shiftType: sh?.type || "morning",
        isHoliday: isHol,
        policy: livePolicy,
      });
      st.extHours += eff.rawMinutes / 60;
      st.effectiveHours += eff.effectiveMinutes / 60;
      st.extCount += 1;
      if (sh?.type === "night") st.nights += 1;
      if (isHol) st.holidays += 1;
    }
    return map;
  }, [staff, assignmentsList, externalAssignments, shiftMap, holidayMap, days, leaveByCell, currentUnit, livePolicy]);

  // Grand Totals across all rows in table (ستون و ردیف جمع کل)
  const sectionTotals = useMemo(() => {
    let totalShifts = 0;
    let totalMornings = 0;
    let totalEvenings = 0;
    let totalNights = 0;
    let totalLongs = 0;
    let totalHolidays = 0;
    let totalRawHours = 0;
    let totalEffectiveHours = 0;
    let totalNetRequiredHours = 0;
    let totalOvertimeHours = 0;
    let totalDeficitHours = 0;
    let overLimitNurses = 0;

    for (const p of addedStaff) {
      const st = nurseStats.get(p.id);
      if (!st) continue;
      totalShifts += st.count;
      totalMornings += st.mornings;
      totalEvenings += st.evenings;
      totalNights += st.nights;
      totalLongs += st.longs;
      totalHolidays += st.holidays;
      totalRawHours += st.unitHours + st.extHours;
      totalEffectiveHours += st.effectiveHours;
      totalNetRequiredHours += st.netRequiredHours;
      const diff = st.effectiveHours - st.netRequiredHours;
      if (diff > 0) {
        totalOvertimeHours += diff;
        if (livePolicy.enforceMonthlyOvertimeLimit && diff > livePolicy.maxMonthlyOvertimeHours) {
          overLimitNurses++;
        }
      } else {
        totalDeficitHours += Math.abs(diff);
      }
    }

    return {
      totalShifts,
      totalMornings,
      totalEvenings,
      totalNights,
      totalLongs,
      totalHolidays,
      totalRawHours: Math.round(totalRawHours * 10) / 10,
      totalEffectiveHours: Math.round(totalEffectiveHours * 10) / 10,
      totalNetRequiredHours: Math.round(totalNetRequiredHours * 10) / 10,
      totalOvertimeHours: Math.round(totalOvertimeHours * 10) / 10,
      totalDeficitHours: Math.round(totalDeficitHours * 10) / 10,
      overLimitNurses,
    };
  }, [addedStaff, nurseStats, livePolicy]);

  // Daily coverage & shortages
  const dailyCoverage = useMemo(() => {
    const needMap = new Map<string, NeedItem>();
    for (const n of needsList) needMap.set(`${n.date}|${n.shiftTypeId}`, n);

    const map = new Map<
      string,
      {
        byShift: Map<number, number>;
        total: number;
        hasShortage: boolean;
        shortageLabels: string[];
      }
    >();

    for (const d of days) {
      const ds = toDateOnly(d);
      const byShift = new Map<number, number>();
      let total = 0;
      for (const a of assignmentsList) {
        if (a.date === ds) {
          byShift.set(a.shiftTypeId, (byShift.get(a.shiftTypeId) || 0) + 1);
          total++;
        }
      }

      const shortageLabels: string[] = [];
      let checkedExplicit = false;
      for (const s of shifts) {
        const n = needMap.get(`${ds}|${s.id}`);
        if (n && n.minCount > 0) {
          checkedExplicit = true;
          const actual = byShift.get(s.id) || 0;
          if (actual < n.minCount) {
            shortageLabels.push(`${s.name}: ${toFaDigits(actual)} از ${toFaDigits(n.minCount)}`);
          }
        }
      }

      if (!checkedExplicit && currentUnit && total < currentUnit.minStaff) {
        shortageLabels.push(
          `جمع روز: ${toFaDigits(total)} از حداقل ${toFaDigits(currentUnit.minStaff)} نفر`
        );
      }

      map.set(ds, {
        byShift,
        total,
        hasShortage: shortageLabels.length > 0,
        shortageLabels,
      });
    }
    return map;
  }, [days, assignmentsList, needsList, shifts, currentUnit]);

  const shortageDaysCount = useMemo(() => {
    let count = 0;
    for (const v of dailyCoverage.values()) if (v.hasShortage) count++;
    return count;
  }, [dailyCoverage]);

  const visibleDays = useMemo(() => {
    if (dayFilter === "all") return days;
    return days.filter((d) => {
      const ds = toDateOnly(d);
      const isFriday = formatJalaliLong(ds).startsWith("جمعه");
      const isHoliday = isFriday || holidayMap.has(ds);
      if (dayFilter === "holidays") return isHoliday;
      if (dayFilter === "shortages") return Boolean(dailyCoverage.get(ds)?.hasShortage);
      if (dayFilter === "external") {
        return addedStaff.some((p) => (extByCell.get(`${p.id}|${ds}`) || []).length > 0);
      }
      return true;
    });
  }, [days, dayFilter, holidayMap, dailyCoverage, addedStaff, extByCell]);

  const years = useMemo(() => {
    const arr: number[] = [];
    for (let y = 1410; y >= 1403; y--) arr.push(y);
    return arr;
  }, []);

  // Add nurse from the bottom selectbox under "پرستار بخش" (selectbox automatically moves down!)
  function addNurseRow(pidStr: string) {
    if (!pidStr) return;
    const pid = Number(pidStr);
    if (!pid || tableStaffIds.includes(pid)) return;
    setTableStaffIds((prev) => [...prev, pid]);
  }

  function removeNurseRow(pid: number) {
    setTableStaffIds((prev) => prev.filter((id) => id !== pid));
  }

  function addAllUnitNurses() {
    setTableStaffIds(staff.map((p) => p.id));
  }

  function clearTableRows() {
    setTableStaffIds([]);
  }

  async function fetchBoardData(opts: {
    nextUnitId: number;
    nextJy?: number;
    nextJm?: number;
    nextPeriodId?: number;
  }) {
    setLoadingBoard(true);
    setToast(null);
    setSmartReport(null);
    setProposalSkipNotes([]);
    try {
      const params = new URLSearchParams();
      params.set("unitId", String(opts.nextUnitId));
      if (opts.nextPeriodId) {
        params.set("periodId", String(opts.nextPeriodId));
      } else if (opts.nextJy && opts.nextJm) {
        params.set("jy", String(opts.nextJy));
        params.set("jm", String(opts.nextJm));
      }
      const url = withFallbackToken(`/api/schedule-data?${params.toString()}`, getFallbackSession());
      const res = await fetch(url, { credentials: "include", cache: "no-store" });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setToast({ type: "err", text: data.error || "خطا در بارگذاری اطلاعات بخش" });
        setLoadingBoard(false);
        return;
      }
      setUnitId(data.unitId);
      setPeriods(data.periods || []);
      setActivePeriod(data.activePeriod || null);
      const nextStaff: StaffMember[] = data.staff || [];
      const nextAssigns: AssignmentItem[] = data.assignments || [];
      setStaff(nextStaff);
      setAssignmentsList(nextAssigns);
      setTableStaffIds(deriveInitialRowStaffIds(nextStaff, nextAssigns));
      setExternalAssignments(data.externalAssignments || []);
      setProposalsList(data.proposals || []);
      if (data.policy) setLivePolicy(data.policy as ShiftPolicyConfig);
      setNeedsList(data.needs || []);
      setLeavesList(data.approvedLeaves || []);
      if (data.activePeriod) {
        const parsed = dateOnlyToJalali(data.activePeriod.startDate);
        if (parsed) {
          setViewYear(parsed.jy);
          setViewMonth(parsed.jm);
        }
      }
    } catch {
      setToast({ type: "err", text: "خطا در ارتباط با سرور" });
    }
    setLoadingBoard(false);
  }

  async function handleUnitChange(nextUnitId: number) {
    if (isUnitLocked || nextUnitId === unitId) return;
    await fetchBoardData({ nextUnitId, nextJy: viewYear, nextJm: viewMonth });
  }

  async function handleMonthChange(nextJy: number, nextJm: number) {
    setViewYear(nextJy);
    setViewMonth(nextJm);
    await fetchBoardData({ nextUnitId: unitId, nextJy, nextJm });
  }

  function stepMonth(delta: number) {
    let jm = viewMonth + delta;
    let jy = viewYear;
    while (jm < 1) {
      jm += 12;
      jy -= 1;
    }
    while (jm > 12) {
      jm -= 12;
      jy += 1;
    }
    handleMonthChange(jy, jm);
  }

  async function handleEnsureMonth() {
    setBusyAction(true);
    setToast(null);
    const res = await callAction("period.ensureMonth", {
      unitId,
      jy: viewYear,
      jm: viewMonth,
    });
    setBusyAction(false);
    if (!res.ok) {
      setToast({ type: "err", text: res.error || "خطا در ایجاد برنامه ماهانه" });
      return;
    }
    const createdPeriod = res.period as PeriodItem;
    const nextAssigns = (res.assignments as AssignmentItem[]) || [];
    setActivePeriod(createdPeriod);
    setPeriods((prev) =>
      prev.some((p) => p.id === createdPeriod.id) ? prev : [createdPeriod, ...prev]
    );
    setAssignmentsList(nextAssigns);
    setTableStaffIds(deriveInitialRowStaffIds(staff, nextAssigns));
    setExternalAssignments((res.externalAssignments as ExternalAssignmentItem[]) || []);
    setNeedsList((res.needs as NeedItem[]) || []);
    setToast({ type: "ok", text: res.message || "برنامه ماهانه آماده شد" });
  }

  async function submitCellShift(opts: {
    personnelId: number;
    date: string;
    shiftTypeId: number | null;
    mode?: "replace" | "add";
    notes?: string;
    force?: boolean;
    reason?: string;
  }) {
    if (!activePeriod || !canEdit) return;
    const cellKey = `${opts.personnelId}|${opts.date}`;
    setBusyCellKey(cellKey);
    setToast(null);

    const res = await callAction("assignment.set", {
      periodId: activePeriod.id,
      personnelId: opts.personnelId,
      unitId,
      date: opts.date,
      shiftTypeId: opts.shiftTypeId,
      mode: opts.mode || "replace",
      notes: opts.notes || "",
      force: Boolean(opts.force),
      reason: opts.reason || "",
    });

    setBusyCellKey(null);

    if (!res.ok) {
      if (res.canOverride && opts.shiftTypeId) {
        const person = staffMap.get(opts.personnelId);
        const shift = shiftMap.get(opts.shiftTypeId);
        const conflictList = Array.isArray(res.conflicts)
          ? (res.conflicts as { message: string }[]).map((c) => c.message)
          : [res.error || "تعارض با قوانین شیفت‌بندی"];
        setConflictModal({
          personnelId: opts.personnelId,
          personnelName: person ? `${person.firstName} ${person.lastName}` : "",
          date: opts.date,
          shiftTypeId: opts.shiftTypeId,
          shiftName: shift?.name || "",
          mode: opts.mode || "replace",
          notes: opts.notes || "",
          messages: conflictList,
        });
        setOverrideReason("");
        return;
      }
      setToast({ type: "err", text: res.error || "خطا در ثبت شیفت" });
      return;
    }

    const removedIds = new Set<number>((res.removedIds as number[]) || []);
    const newAssignment = (res.assignment as AssignmentItem | null) || null;

    setAssignmentsList((prev) => {
      const kept = prev.filter((a) => !removedIds.has(a.id));
      return newAssignment ? [...kept, newAssignment] : kept;
    });

    setCellModal(null);
    setConflictModal(null);
    setOverrideReason("");
    setToast({ type: "ok", text: res.message || "ثبت شد" });
  }

  async function deleteSingleAssignment(id: number, personnelId: number, date: string) {
    if (!activePeriod || !canEdit) return;
    setBusyCellKey(`${personnelId}|${date}`);
    const res = await callAction("assignment.delete", {
      id,
      periodId: activePeriod.id,
    });
    setBusyCellKey(null);
    if (!res.ok) {
      setToast({ type: "err", text: res.error || "خطا در حذف شیفت" });
      return;
    }
    setAssignmentsList((prev) => prev.filter((a) => a.id !== id));
    setToast({ type: "ok", text: "شیفت حذف شد" });
  }

  async function handleSmartSchedule() {
    if (!activePeriod || !canEdit) return;
    if (smartScope === "selected" && tableStaffIds.length === 0) {
      setToast({
        type: "err",
        text: "برای شیفت‌بندی روی پرستاران انتخاب‌شده، ابتدا حداقل یک پرستار از سلکت‌باکس زیر «پرستار بخش» اضافه کنید یا گزینه «همه پرستاران بخش» را انتخاب نمایید",
      });
      return;
    }
    if (
      assignmentsList.length > 0 &&
      !window.confirm(
        "شیفت‌بندی هوشمند ابتدا پیشنهادهای پرستاران و مرخصی‌های تأییدشده را بررسی می‌کند و سپس شیفت‌های پیش‌نویس این ماه را بازچینی می‌نماید. ادامه می‌دهید؟"
      )
    ) {
      return;
    }

    setBusyAction(true);
    setToast(null);
    setSmartReport(null);

    const res = await callAction("period.generate", {
      periodId: activePeriod.id,
      unitId,
      personnelIds: smartScope === "selected" ? tableStaffIds : [],
      dailyTargets: patternCounts,
    });

    setBusyAction(false);
    if (!res.ok) {
      setToast({ type: "err", text: res.error || "خطا در اجرای شیفت‌بندی هوشمند" });
      return;
    }

    const nextAssigns = (res.assignments as AssignmentItem[]) || [];
    setAssignmentsList(nextAssigns);
    if (Array.isArray(res.needs)) setNeedsList(res.needs as NeedItem[]);
    if (Array.isArray(res.proposals)) setProposalsList(res.proposals as UnitProposalDTO[]);

    // Automatically ensure every nurse who got scheduled appears in the table rows
    const scheduledIds = new Set(nextAssigns.map((a) => a.personnelId));
    setTableStaffIds((prev) => {
      const merged = [...prev];
      for (const p of staff) {
        if (scheduledIds.has(p.id) && !merged.includes(p.id)) {
          merged.push(p.id);
        }
      }
      return merged;
    });

    const genResult = (res.result as SmartScheduleResult | undefined) || null;
    setSmartReport(genResult);
    setToast({
      type: genResult && genResult.shortages.length > 0 ? "warn" : "ok",
      text: res.message || "شیفت‌بندی هوشمند انجام شد",
    });
  }

  async function handleChangePeriodStatus(nextStatus: string) {
    if (!activePeriod) return;
    setBusyAction(true);
    setToast(null);
    const res = await callAction("period.status", {
      id: activePeriod.id,
      status: nextStatus,
    });
    setBusyAction(false);
    if (!res.ok) {
      setToast({ type: "err", text: res.error || "خطا در تغییر وضعیت دوره" });
      return;
    }
    const updated = res.period as PeriodItem;
    setActivePeriod(updated);
    setPeriods((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    setToast({ type: "ok", text: res.message || "وضعیت برنامه تغییر کرد" });
  }

  async function handleApplyProposal(proposalId: number, personnelId: number) {
    if (!activePeriod || !canEdit) return;
    setBusyAction(true);
    setToast(null);
    setProposalSkipNotes([]);
    const res = await callAction("proposal.applyToSchedule", {
      proposalId,
      periodId: activePeriod.id,
    });
    setBusyAction(false);
    if (!res.ok) {
      setToast({ type: "err", text: res.error || "خطا در اعمال پیشنهاد پرستار" });
      return;
    }
    if (Array.isArray(res.assignments)) {
      setAssignmentsList(res.assignments as AssignmentItem[]);
    }
    setTableStaffIds((prev) => (prev.includes(personnelId) ? prev : [...prev, personnelId]));
    const updProp = res.proposal as Partial<UnitProposalDTO> | undefined;
    if (updProp) {
      setProposalsList((prev) =>
        prev.map((x) => (x.id === proposalId ? { ...x, ...updProp } : x))
      );
    }
    const skipped = Array.isArray(res.skipped) ? (res.skipped as string[]) : [];
    setProposalSkipNotes(skipped);
    setToast({
      type: skipped.length > 0 ? "warn" : "ok",
      text: res.message || "پیشنهاد شیفت‌بندی پرستار اعمال شد",
    });
  }

  async function handleReviewProposal(proposalId: number, status: "reviewed" | "rejected") {
    const note =
      status === "rejected"
        ? window.prompt("دلیل رد یا اصلاح پیشنهاد پرستار را بنویسید:") || ""
        : "پیشنهاد شما توسط سرپرستار بررسی شد";
    if (status === "rejected" && !note.trim()) return;
    setBusyAction(true);
    setToast(null);
    const res = await callAction("proposal.review", {
      id: proposalId,
      status,
      reviewNote: note.trim(),
    });
    setBusyAction(false);
    if (!res.ok) {
      setToast({ type: "err", text: res.error || "خطا در ثبت نظر" });
      return;
    }
    const updProp = res.proposal as Partial<UnitProposalDTO> | undefined;
    if (updProp) {
      setProposalsList((prev) =>
        prev.map((x) => (x.id === proposalId ? { ...x, ...updProp } : x))
      );
    }
    setToast({ type: "ok", text: res.message || "پاسخ سرپرستار ثبت شد" });
  }

  const statusInfo = activePeriod
    ? STATUS_META[activePeriod.status] || { label: activePeriod.status, cls: "bg-slate-100" }
    : null;

  const modalStaff = cellModal ? staffMap.get(cellModal.personnelId) : null;
  const modalAssignments = cellModal
    ? assignByCell.get(`${cellModal.personnelId}|${cellModal.date}`) || []
    : [];
  const modalExternal = cellModal
    ? extByCell.get(`${cellModal.personnelId}|${cellModal.date}`) || []
    : [];

  return (
    <div className="space-y-5">
      {/* TOP BAR: UNIT & JALALI MONTH */}
      <div className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-black text-slate-900 sm:text-2xl">
                کارتابل شیفت‌بندی بخش {currentUnit?.name || ""}
              </h1>
              {currentUnit?.hospitalName && (
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
                  {currentUnit.hospitalName}
                </span>
              )}
              {isUnitLocked && (
                <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-3 py-1 text-xs font-bold text-teal-800">
                  <Lock className="h-3.5 w-3.5" />
                  بخش تحت سرپرستی شما
                </span>
              )}
              {statusInfo && activePeriod && (
                <span className={`rounded-full px-3 py-1 text-xs font-bold ${statusInfo.cls}`}>
                  {statusInfo.label} • نسخه {toFaDigits(activePeriod.version)}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              در ستون «پرستار بخش»، پرستار را از سلکت‌باکس انتخاب کنید تا به جدول اضافه شود و سلکت‌باکس برای انتخاب نیروی بعدی به سطر پایین منتقل گردد؛ یا از «شیفت‌بندی هوشمند» استفاده کنید.
            </p>
          </div>

          {/* Jalali Month Switcher */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => stepMonth(-1)}
              disabled={loadingBoard}
              className="rounded-xl border bg-white p-2 hover:bg-slate-50 disabled:opacity-50"
              title="ماه قبل"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <select
              value={viewMonth}
              disabled={loadingBoard}
              onChange={(e) => handleMonthChange(viewYear, Number(e.target.value))}
              className="rounded-xl border bg-slate-50 px-3 py-2 text-sm font-bold"
            >
              {FA_MONTHS.map((m, idx) => (
                <option key={m} value={idx + 1}>
                  {m}
                </option>
              ))}
            </select>
            <select
              value={viewYear}
              disabled={loadingBoard}
              onChange={(e) => handleMonthChange(Number(e.target.value), viewMonth)}
              className="rounded-xl border bg-slate-50 px-3 py-2 text-sm font-bold"
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {toFaDigits(y)}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => stepMonth(1)}
              disabled={loadingBoard}
              className="rounded-xl border bg-white p-2 hover:bg-slate-50 disabled:opacity-50"
              title="ماه بعد"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Active Iranian Productivity & Shift Policy Strip */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-teal-100 bg-teal-50/50 px-3 py-2 text-[11px] text-teal-950">
          <span className="font-black text-teal-800">قوانین فعال آیین‌نامه:</span>
          {livePolicy.enforceMaxConsecutiveWorkHours && (
            <span className="rounded-full border bg-white px-2 py-0.5 font-bold">
              سقف کار متوالی: {toFaDigits(livePolicy.maxConsecutiveWorkHours)} س
            </span>
          )}
          {livePolicy.enforceMaxConsecutiveLongShifts && (
            <span className="rounded-full border bg-white px-2 py-0.5 font-bold">
              سقف شیفت لانگ: {toFaDigits(livePolicy.maxConsecutiveLongShifts)} روز
            </span>
          )}
          <span className="rounded-full border bg-white px-2 py-0.5 font-bold">
            ضریب شب/تعطیل: ×{toFaDigits(livePolicy.nightCoefficient)} /{" "}
            {livePolicy.holidayCalcMode === "fixed_hours"
              ? `${toFaDigits(livePolicy.holidayDayShiftFixedHours)}-${toFaDigits(livePolicy.holidayNightShiftFixedHours)} س`
              : `×${toFaDigits(livePolicy.holidayCoefficient)}`}
          </span>
          {livePolicy.enforceMonthlyOvertimeLimit && (
            <span className="rounded-full border bg-white px-2 py-0.5 font-bold">
              سقف اضافه‌کاری: {toFaDigits(livePolicy.maxMonthlyOvertimeHours)} س/ماه
            </span>
          )}
          <span className="rounded-full border bg-white px-2 py-0.5 font-bold">
            تحویل شیفت: {toFaDigits(livePolicy.handoverMinutes)} دقیقه
          </span>
          {livePolicy.noSleepDuringNightHoliday && (
            <span className="text-slate-600">
              • ماده ۵: بدون زمان خواب در شیفت شب و تعطیل
            </span>
          )}
        </div>

        {/* Unit Selector for multi-unit roles */}
        {!isUnitLocked && units.length > 1 && (
          <div className="flex flex-wrap items-center gap-3 border-t pt-3">
            <label className="text-xs font-bold text-slate-600">انتخاب بیمارستان و بخش:</label>
            <select
              value={unitId}
              disabled={loadingBoard}
              onChange={(e) => handleUnitChange(Number(e.target.value))}
              className="min-w-64 rounded-xl border bg-slate-50 px-3 py-2 text-sm font-bold text-slate-800"
            >
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.hospitalName} — {u.name} ({toFaDigits(u.staffCount)} پرستار)
                </option>
              ))}
            </select>
            {periods.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {periods.slice(0, 4).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => fetchBoardData({ nextUnitId: unitId, nextPeriodId: p.id })}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                      activePeriod?.id === p.id
                        ? "bg-teal-100 text-teal-900"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {p.title}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* TOAST FEEDBACK */}
      {toast && (
        <div
          className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-sm font-medium shadow-sm ${
            toast.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : toast.type === "warn"
                ? "border-amber-200 bg-amber-50 text-amber-900"
                : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="rounded-lg p-1 hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 1-CLICK START WHEN MONTH HAS NO PERIOD YET */}
      {!activePeriod && (
        <div className="space-y-4 rounded-2xl border-2 border-dashed border-teal-300 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-teal-50 text-teal-700">
            <CalendarDays className="h-7 w-7" />
          </div>
          <div>
            <h2 className="text-lg font-black text-slate-800">
              برنامه ماهانه {FA_MONTHS[viewMonth - 1]} {toFaDigits(viewYear)} برای بخش{" "}
              {currentUnit?.name} هنوز ایجاد نشده است
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              تعداد پرستاران فعال این بخش: <b>{toFaDigits(staff.length)} نفر</b> • با یک کلیک جدول شیفت‌بندی کامل این ماه شمسی ایجاد می‌شود.
            </p>
          </div>
          {canManage ? (
            <button
              type="button"
              onClick={handleEnsureMonth}
              disabled={busyAction || loadingBoard}
              className="rounded-xl bg-teal-600 px-7 py-3 text-sm font-bold text-white shadow hover:bg-teal-700 disabled:opacity-50"
            >
              {busyAction
                ? "در حال آماده‌سازی..."
                : `شروع شیفت‌بندی ${FA_MONTHS[viewMonth - 1]} ${toFaDigits(viewYear)}`}
            </button>
          ) : (
            <p className="text-xs text-slate-400">
              برای ایجاد دوره شیفت‌بندی جدید نیاز به مجوز «ثبت و ویرایش شیفت‌ها» دارید.
            </p>
          )}
        </div>
      )}

      {/* MAIN WORKBENCH */}
      {activePeriod && (
        <>
          {/* PROMINENT SMART SCHEDULING CARD (ALWAYS VISIBLE — 3-STAGE PIPELINE) */}
          {canEdit && (
            <section className="space-y-3 rounded-2xl border-2 border-emerald-200 bg-gradient-to-l from-emerald-50/70 via-white to-teal-50/50 p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-emerald-600 text-white shadow-sm">
                    <Sparkles className="h-6 w-6" />
                  </div>
                  <div>
                    <h2 className="text-base font-black text-slate-900">
                      شیفت‌بندی هوشمند بخش {currentUnit?.name}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-600">
                      ترتیب هوشمند: <b>۱) بررسی پیشنهادهای پرستاران</b> ←{" "}
                      <b>۲) کنترل مرخصی‌های تأییدشده و شیفت‌های سایر بخش‌ها/بیمارستان‌ها</b> ←{" "}
                      <b>۳) چیدمان عادلانه شیفت‌ها با رعایت قوانین استراحت و سقف شب‌کاری</b>
                    </p>
                  </div>
                </div>

                {/* Live Input Indicators */}
                <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
                  <span className="rounded-full bg-sky-100 px-2.5 py-1 text-sky-900">
                    پیشنهاد پرستاران: {toFaDigits(proposalsList.filter((p) => p.status !== "rejected").length)}
                  </span>
                  <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-900">
                    روزهای مرخصی تأییدشده: {toFaDigits(periodLeaveDaysCount)}
                  </span>
                  <span className="rounded-full bg-purple-100 px-2.5 py-1 text-purple-900">
                    شیفت سایر بخش‌ها/بیمارستان‌ها: {toFaDigits(externalAssignments.length)}
                  </span>
                </div>
              </div>

              {/* Daily Shift Targets + Scope + Run Button */}
              <div className="flex flex-wrap items-end gap-3 border-t border-emerald-100 pt-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-slate-600">نیاز نیروی روزانه:</span>
                  {shifts.map((s) => (
                    <label
                      key={s.id}
                      className="inline-flex items-center gap-1.5 rounded-xl border bg-white px-2.5 py-1.5 text-xs"
                    >
                      <span className="font-bold" style={{ color: s.color }}>
                        {s.name}
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={30}
                        aria-label={`نیاز روزانه شیفت ${s.name}`}
                        value={patternCounts[s.id] ?? 0}
                        onChange={(e) =>
                          setPatternCounts((prev) => ({
                            ...prev,
                            [s.id]: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        className="w-12 rounded-lg border bg-slate-50 px-1.5 py-0.5 text-center text-xs font-black"
                      />
                    </label>
                  ))}
                </div>

                <select
                  value={smartScope}
                  onChange={(e) => setSmartScope(e.target.value as "all" | "selected")}
                  className="rounded-xl border bg-white px-3 py-2 text-xs font-bold text-slate-700"
                >
                  <option value="all">
                    اعمال روی همه پرستاران بخش ({toFaDigits(staff.length)} نفر)
                  </option>
                  <option value="selected">
                    فقط پرستاران اضافه‌شده به جدول ({toFaDigits(addedStaff.length)} نفر)
                  </option>
                </select>

                <button
                  type="button"
                  disabled={busyAction || staff.length === 0}
                  onClick={handleSmartSchedule}
                  className="mr-auto inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-black text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Sparkles className="h-4 w-4" />
                  {busyAction ? "در حال شیفت‌بندی هوشمند..." : "اجرای شیفت‌بندی هوشمند"}
                </button>
              </div>

              {/* 3-Step Smart Schedule Report */}
              {smartReport && (
                <div className="space-y-2.5 rounded-xl border border-emerald-200 bg-white p-4 text-xs">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 font-black text-emerald-900">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      گزارش اجرای شیفت‌بندی هوشمند
                    </div>
                    <button
                      type="button"
                      onClick={() => setSmartReport(null)}
                      className="rounded p-1 text-slate-400 hover:bg-slate-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-3">
                    <div className="rounded-xl bg-sky-50 p-2.5 text-sky-900">
                      <div className="font-bold">۱) پیشنهادهای پرستاران</div>
                      <div className="mt-1">
                        بررسی‌شده: <b>{toFaDigits(smartReport.proposalsChecked)}</b> • شیفت
                        لحاظ‌شده: <b>{toFaDigits(smartReport.proposalsHonored)}</b> • استراحت
                        رعایت‌شده: <b>{toFaDigits(smartReport.restPreferencesHonored)}</b>
                      </div>
                    </div>
                    <div className="rounded-xl bg-amber-50 p-2.5 text-amber-900">
                      <div className="font-bold">۲) مرخصی‌ها و سایر بخش‌ها</div>
                      <div className="mt-1">
                        روز مرخصی رعایت‌شده: <b>{toFaDigits(smartReport.leavesRespected)}</b> •
                        تداخل بخش/بیمارستان دیگر پیشگیری‌شده:{" "}
                        <b>{toFaDigits(smartReport.externalShiftsAvoided)}</b>
                      </div>
                    </div>
                    <div className="rounded-xl bg-emerald-50 p-2.5 text-emerald-900">
                      <div className="font-bold">۳) نتیجه شیفت‌بندی</div>
                      <div className="mt-1">
                        کل شیفت ثبت‌شده: <b>{toFaDigits(smartReport.created)}</b> • کمبود نیرو:{" "}
                        <b
                          className={
                            smartReport.shortages.length > 0 ? "text-red-700" : "text-emerald-700"
                          }
                        >
                          {toFaDigits(smartReport.shortages.length)} مورد
                        </b>
                      </div>
                    </div>
                  </div>

                  {smartReport.proposalsSkipped.length > 0 && (
                    <div className="max-h-28 overflow-y-auto rounded-xl bg-slate-50 p-2.5 text-[11px] text-slate-700">
                      <div className="mb-1 font-bold text-slate-900">
                        پیشنهادهایی که به‌علت مرخصی، قوانین یا تکمیل ظرفیت اعمال نشدند (
                        {toFaDigits(smartReport.proposalsSkipped.length)}):
                      </div>
                      {smartReport.proposalsSkipped.map((line, i) => (
                        <div key={i}>• {line}</div>
                      ))}
                    </div>
                  )}

                  {smartReport.shortages.length > 0 && (
                    <div className="max-h-28 overflow-y-auto rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                      <div className="mb-1 font-bold">
                        گزارش شفاف کمبود نیرو ({toFaDigits(smartReport.shortages.length)} مورد):
                      </div>
                      {smartReport.shortages.map((line, i) => (
                        <div key={i}>• {line}</div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* MAIN ROSTER SECTION WITH PROGRESSIVE NURSE SELECTBOX UNDER "پرستار بخش" */}
          <section className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
              <div>
                <h2 className="font-black text-slate-900">
                  جدول شیفت‌بندی — {activePeriod.title}
                </h2>
                <p className="text-xs text-slate-500">
                  {formatJalaliLong(activePeriod.startDate)} تا{" "}
                  {formatJalaliLong(activePeriod.endDate)} ({toFaDigits(days.length)} روز) •{" "}
                  {toFaDigits(addedStaff.length)} از {toFaDigits(staff.length)} پرستار بخش در جدول
                </p>
              </div>

              {/* View Mode + Quick Add All / Clear + Export */}
              <div className="flex flex-wrap items-center gap-2">
                {remainingStaff.length > 0 && (
                  <button
                    type="button"
                    onClick={addAllUnitNurses}
                    className="inline-flex items-center gap-1 rounded-xl border border-teal-300 bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-800 hover:bg-teal-100"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    افزودن همه پرستاران ({toFaDigits(remainingStaff.length)})
                  </button>
                )}
                {addedStaff.length > 0 && (
                  <button
                    type="button"
                    onClick={clearTableRows}
                    className="rounded-xl border bg-white px-2.5 py-1.5 text-xs text-slate-500 hover:bg-slate-50"
                    title="خالی کردن انتخاب ردیف‌ها برای چیدمان مجدد تک‌به‌تک (شیفت‌های ذخیره‌شده پاک نمی‌شوند)"
                  >
                    انتخاب تک‌به‌تک از اول
                  </button>
                )}

                <div className="inline-flex rounded-xl border bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setLayoutMode("horizontal")}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      layoutMode === "horizontal"
                        ? "bg-teal-600 text-white shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Columns3 className="h-3.5 w-3.5" />
                    جدول افقی (یک خط)
                  </button>
                  <button
                    type="button"
                    onClick={() => setLayoutMode("vertical")}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      layoutMode === "vertical"
                        ? "bg-teal-600 text-white shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Rows3 className="h-3.5 w-3.5" />
                    تقویم عمودی (یک خط)
                  </button>
                </div>

                <a
                  href={withFallbackToken(
                    `/api/export/schedule?period=${activePeriod.id}`,
                    fallbackToken
                  )}
                  className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Excel
                </a>
                <a
                  href={withFallbackToken(
                    `/schedule/print?period=${activePeriod.id}`,
                    fallbackToken
                  )}
                  className="inline-flex items-center gap-1 rounded-xl bg-teal-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-700"
                >
                  <Printer className="h-3.5 w-3.5" />
                  چاپ / PDF
                </a>
              </div>
            </div>

            {staff.length === 0 ? (
              <div className="rounded-2xl border border-dashed bg-amber-50 p-6 text-center text-sm text-amber-900">
                هیچ پرستار فعالی در بخش «{currentUnit?.name}» ثبت نشده است. ثبت و اضافه کردن پرسنل از طریق «کارتابل کارگزینی» انجام می‌شود.
              </div>
            ) : layoutMode === "horizontal" ? (
              /* ==================== HORIZONTAL ROSTER WITH BOTTOM-MOVING NURSE SELECTBOX ==================== */
              <div className="overflow-x-auto rounded-2xl border">
                <table className="w-full min-w-[1120px] border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 text-right">
                      <th className="sticky right-0 z-20 min-w-52 border-b border-l bg-slate-50 p-3 text-xs font-black">
                        پرستار بخش
                      </th>
                      {days.map((d) => {
                        const ds = toDateOnly(d);
                        const longLabel = formatJalaliLong(ds);
                        const dayNum = formatJalali(ds).split("/")[2];
                        const wdShort =
                          FA_WEEKDAYS_SHORT[(d.getDay() + 1) % 7] ||
                          longLabel.split(" ")[0].slice(0, 1);
                        const holiday = holidayMap.get(ds);
                        const isHoliday = longLabel.startsWith("جمعه") || Boolean(holiday);
                        return (
                          <th
                            key={ds}
                            title={holiday ? `${longLabel} — ${holiday.title}` : longLabel}
                            className={`min-w-20 border-b border-l p-1.5 text-center ${
                              isHoliday ? "bg-red-50 text-red-700" : "text-slate-700"
                            }`}
                          >
                            <div className="text-sm font-black">{dayNum}</div>
                            <div className={isHoliday ? "text-red-500" : "text-slate-400"}>
                              {wdShort}
                            </div>
                          </th>
                        );
                      })}
                      <th className="min-w-24 border-b border-r bg-slate-50 p-2 text-center font-black">
                        تفکیک شیفت
                        <div className="text-[9px] font-normal text-slate-400">ص / ع / ش / ت</div>
                      </th>
                      <th className="min-w-36 border-b border-r-2 border-teal-300 bg-teal-50 p-2 text-center font-black text-teal-950">
                        جمع کل
                        <div className="text-[9px] font-medium text-teal-700">
                          با ضریب / موظفی / اضافه‌کار
                        </div>
                      </th>
                    </tr>
                  </thead>

                  <tbody>
                    {/* Existing Added Nurse Rows */}
                    {addedStaff.map((p, rowIdx) => {
                      const st = nurseStats.get(p.id) || {
                        unitHours: 0,
                        extHours: 0,
                        effectiveHours: 0,
                        netRequiredHours: p.requiredHoursMonthly,
                        weeklyReduction: 0,
                        count: 0,
                        extCount: 0,
                        mornings: 0,
                        evenings: 0,
                        nights: 0,
                        longs: 0,
                        holidays: 0,
                      };
                      const rawTotal = Math.round((st.unitHours + st.extHours) * 10) / 10;
                      const effRounded = Math.round(st.effectiveHours * 10) / 10;
                      const overHrs = Math.round((effRounded - st.netRequiredHours) * 10) / 10;
                      const overLimit =
                        livePolicy.enforceMonthlyOvertimeLimit &&
                        overHrs > livePolicy.maxMonthlyOvertimeHours;
                      const nightOverLimit = st.nights > (p.maxNightPerMonth || 10);
                      const hasProp = proposalsByPersonId.has(p.id);

                      return (
                        <tr key={p.id} className="border-t hover:bg-slate-50/40">
                          <td className="sticky right-0 z-10 border-l bg-white p-2.5">
                            <div className="flex items-start justify-between gap-1.5">
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-teal-50 text-[10px] font-black text-teal-800">
                                    {toFaDigits(rowIdx + 1)}
                                  </span>
                                  <span className="font-bold text-slate-900">
                                    {p.firstName} {p.lastName}
                                  </span>
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] text-slate-400">
                                  <span>
                                    {p.personnelCode} • {p.jobGroupName}
                                  </span>
                                  {hasProp && (
                                    <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[9px] font-bold text-sky-800">
                                      دارای پیشنهاد
                                    </span>
                                  )}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => removeNurseRow(p.id)}
                                title="برداشتن از نمایش جدول"
                                className="rounded p-1 text-slate-300 hover:bg-slate-100 hover:text-red-600"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>

                          {days.map((d) => {
                            const ds = toDateOnly(d);
                            const cellKey = `${p.id}|${ds}`;
                            const cellAssigns = assignByCell.get(cellKey) || [];
                            const primaryAssign = cellAssigns[0] || null;
                            const primaryShift = primaryAssign
                              ? shiftMap.get(primaryAssign.shiftTypeId)
                              : null;
                            const extAssigns = extByCell.get(cellKey) || [];
                            const propEntry = proposalByCell.get(cellKey) || null;
                            const propShift =
                              propEntry?.mode === "shift" && propEntry.shiftTypeId
                                ? shiftMap.get(propEntry.shiftTypeId)
                                : null;
                            const leave = leaveByCell.get(cellKey);
                            const isHoliday =
                              formatJalaliLong(ds).startsWith("جمعه") || holidayMap.has(ds);
                            const isBusy = busyCellKey === cellKey;

                            return (
                              <td
                                key={ds}
                                className={`border-l p-1 text-center align-top ${
                                  isHoliday ? "bg-red-50/30" : ""
                                }`}
                              >
                                <div className="flex flex-col gap-1">
                                  <select
                                    aria-label={`شیفت ${p.firstName} ${p.lastName} در ${formatJalali(ds)}`}
                                    disabled={!canEdit || isBusy}
                                    value={primaryAssign ? String(primaryAssign.shiftTypeId) : ""}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      submitCellShift({
                                        personnelId: p.id,
                                        date: ds,
                                        shiftTypeId: val ? Number(val) : null,
                                        mode: "replace",
                                      });
                                    }}
                                    style={
                                      primaryShift
                                        ? {
                                            backgroundColor: primaryShift.color,
                                            borderColor: primaryShift.color,
                                            color: "#ffffff",
                                          }
                                        : undefined
                                    }
                                    className="w-full rounded-lg border border-slate-200 bg-white px-1 py-1 text-center text-[11px] font-bold focus:outline-none disabled:opacity-60"
                                  >
                                    <option value="" className="bg-white text-slate-700">
                                      —
                                    </option>
                                    {shifts.map((s) => (
                                      <option
                                        key={s.id}
                                        value={String(s.id)}
                                        className="bg-white text-slate-900"
                                      >
                                        {s.name}
                                      </option>
                                    ))}
                                  </select>

                                  {leave && (
                                    <span
                                      className="rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold text-amber-800"
                                      title={leave.title}
                                    >
                                      مرخصی
                                    </span>
                                  )}

                                  {propEntry && !leave && (
                                    <span
                                      className={`rounded px-1 py-0.5 text-[9px] font-bold ${
                                        propEntry.mode === "rest"
                                          ? "bg-amber-50 text-amber-800 border border-amber-200"
                                          : "bg-sky-50 text-sky-800 border border-sky-200"
                                      }`}
                                      title={
                                        propEntry.mode === "rest"
                                          ? "پیشنهاد پرستار: ترجیحاً استراحت"
                                          : `پیشنهاد پرستار: ${propShift?.name || ""}`
                                      }
                                    >
                                      {propEntry.mode === "rest"
                                        ? "پیشنهاد: آف"
                                        : `پ: ${propShift?.name || ""}`}
                                    </span>
                                  )}

                                  {extAssigns.map((ex) => (
                                    <span
                                      key={ex.id}
                                      className={`block truncate rounded px-1 py-0.5 text-[9px] font-bold ${
                                        ex.isOtherHospital
                                          ? "bg-fuchsia-100 text-fuchsia-900"
                                          : "bg-purple-100 text-purple-900"
                                      }`}
                                      title={`${ex.hospitalName} — ${ex.unitName}: شیفت ${ex.shiftName} (${ex.startTime}-${ex.endTime})`}
                                    >
                                      {ex.isOtherHospital ? ex.hospitalName : ex.unitName}:{" "}
                                      {ex.shiftName}
                                    </span>
                                  ))}
                                </div>
                              </td>
                            );
                          })}

                          <td className="border-r p-2 text-center">
                            <div className="font-black text-slate-800">
                              {toFaDigits(st.count)} شیفت
                            </div>
                            <div className="mt-0.5 text-[10px] text-slate-500">
                              <span className="text-blue-600">{toFaDigits(st.mornings)}</span> /{" "}
                              <span className="text-amber-600">{toFaDigits(st.evenings)}</span> /{" "}
                              <span
                                className={
                                  nightOverLimit ? "font-black text-red-600" : "text-indigo-700"
                                }
                              >
                                {toFaDigits(st.nights)}
                              </span>{" "}
                              / <span className="text-rose-600">{toFaDigits(st.holidays)}</span>
                            </div>
                            {st.extCount > 0 && (
                              <div className="mt-0.5 text-[9px] font-bold text-purple-700">
                                +{toFaDigits(st.extCount)} سایر بخش‌ها
                              </div>
                            )}
                          </td>

                          {/* LAST COLUMN: GRAND TOTAL WITH PRODUCTIVITY LAW APPLIED */}
                          <td className="border-r-2 border-teal-200 bg-teal-50/40 p-2 text-center">
                            <div className="text-xs font-black text-teal-900">
                              {toFaDigits(effRounded)} ساعت
                            </div>
                            <div className="text-[10px] text-slate-500">
                              خام: {toFaDigits(rawTotal)} • موظفی: {toFaDigits(st.netRequiredHours)}
                            </div>
                            <div
                              className={`mt-0.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                overLimit
                                  ? "bg-red-100 text-red-700"
                                  : overHrs > 0
                                    ? "bg-emerald-100 text-emerald-800"
                                    : overHrs < 0
                                      ? "bg-slate-100 text-slate-600"
                                      : "bg-teal-100 text-teal-800"
                              }`}
                            >
                              {overHrs > 0
                                ? `+${toFaDigits(overHrs)} س اضافه‌کار${overLimit ? " (عبور از سقف!)" : ""}`
                                : overHrs < 0
                                  ? `${toFaDigits(Math.abs(overHrs))} س کسر`
                                  : "تکمیل دقیق موظفی"}
                            </div>
                          </td>
                        </tr>
                      );
                    })}

                    {/* BOTTOM ROW: DYNAMIC NURSE SELECTBOX THAT MOVES DOWN AFTER EACH SELECTION! */}
                    <tr className="border-t-2 border-dashed border-teal-300 bg-teal-50/40">
                      <td className="sticky right-0 z-10 border-l bg-teal-50/90 p-2.5">
                        {remainingStaff.length > 0 ? (
                          <div className="space-y-1">
                            <label className="block text-[10px] font-bold text-teal-800">
                              انتخاب نیروی جدید ({toFaDigits(remainingStaff.length)} نفر باقی‌مانده):
                            </label>
                            <select
                              aria-label="انتخاب پرستار جدید برای افزودن به جدول"
                              value=""
                              onChange={(e) => addNurseRow(e.target.value)}
                              className="w-full rounded-xl border-2 border-teal-500 bg-white px-2.5 py-2 text-xs font-bold text-slate-900 focus:border-teal-700 focus:outline-none"
                            >
                              <option value="">+ انتخاب پرستار بخش...</option>
                              {remainingStaff.map((p) => (
                                <option key={p.id} value={String(p.id)}>
                                  {p.firstName} {p.lastName} ({p.personnelCode})
                                  {proposalsByPersonId.has(p.id) ? " ★ دارای پیشنهاد" : ""}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <div className="py-1 text-center text-[11px] font-bold text-emerald-700">
                            ✓ همه پرستاران بخش ({toFaDigits(staff.length)} نفر) انتخاب شدند
                          </div>
                        )}
                      </td>
                      <td
                        colSpan={days.length + 2}
                        className="p-3 text-right text-xs text-teal-800/80"
                      >
                        {remainingStaff.length > 0
                          ? "با انتخاب هر پرستار از سلکت‌باکس ستون «پرستار بخش»، ردیف شیفت‌بندی آن پرستار باز می‌شود و سلکت‌باکس برای انتخاب نیروی بعدی به سطر پایین منتقل می‌گردد."
                          : "تمام پرستاران این بخش در جدول حضور دارند."}
                      </td>
                    </tr>
                  </tbody>

                  <tfoot>
                    {shifts
                      .filter(
                        (s) =>
                          s.type === "morning" ||
                          s.type === "evening" ||
                          s.type === "night" ||
                          assignmentsList.some((a) => a.shiftTypeId === s.id)
                      )
                      .map((s) => {
                        const monthShiftTotal = assignmentsList.filter(
                          (a) => a.shiftTypeId === s.id
                        ).length;
                        return (
                          <tr key={s.id} className="border-t bg-slate-50/80 text-[11px]">
                            <td
                              className="sticky right-0 z-10 border-l bg-slate-50 px-3 py-1.5 font-bold"
                              style={{ color: s.color }}
                            >
                              جمع شیفت {s.name}
                            </td>
                            {days.map((d) => {
                              const ds = toDateOnly(d);
                              const count = dailyCoverage.get(ds)?.byShift.get(s.id) || 0;
                              const need = needsList.find(
                                (n) => n.date === ds && n.shiftTypeId === s.id
                              );
                              const short = need && need.minCount > 0 && count < need.minCount;
                              return (
                                <td
                                  key={ds}
                                  className={`border-l p-1 text-center font-bold ${
                                    short ? "bg-red-100 text-red-700" : "text-slate-600"
                                  }`}
                                >
                                  {toFaDigits(count)}
                                </td>
                              );
                            })}
                            <td className="border-r p-1 text-center font-bold text-slate-700">
                              {toFaDigits(monthShiftTotal)}
                            </td>
                            <td className="border-r-2 border-teal-200 bg-teal-50/40 p-1 text-center text-[10px] font-bold text-slate-600">
                              {toFaDigits(
                                Math.round(((monthShiftTotal * s.durationMinutes) / 60) * 10) / 10
                              )}{" "}
                              س خام
                            </td>
                          </tr>
                        );
                      })}

                    {/* GRAND TOTAL SECTION ROW */}
                    <tr className="border-t-2 border-teal-400 bg-teal-900 text-white">
                      <td className="sticky right-0 z-10 border-l border-teal-700 bg-teal-900 px-3 py-2.5 text-xs font-black">
                        جمع کل بخش (با قوانین بهره‌وری)
                      </td>
                      {days.map((d) => {
                        const ds = toDateOnly(d);
                        const cov = dailyCoverage.get(ds);
                        const totalDay = cov?.total || 0;
                        return (
                          <td
                            key={ds}
                            className={`border-l border-teal-800 p-1 text-center text-xs font-black ${
                              cov?.hasShortage ? "bg-red-700 text-white" : ""
                            }`}
                            title={
                              cov?.hasShortage
                                ? `کمبود نیرو: ${cov.shortageLabels.join(" | ")}`
                                : `جمع نیروی روز: ${toFaDigits(totalDay)} نفر`
                            }
                          >
                            {toFaDigits(totalDay)}
                          </td>
                        );
                      })}
                      <td className="border-r border-teal-700 p-2 text-center text-[11px] font-black">
                        <div>{toFaDigits(sectionTotals.totalShifts)} شیفت</div>
                        <div className="text-[10px] font-normal text-teal-200">
                          {toFaDigits(sectionTotals.totalMornings)}/
                          {toFaDigits(sectionTotals.totalEvenings)}/
                          {toFaDigits(sectionTotals.totalNights)}/
                          {toFaDigits(sectionTotals.totalHolidays)}
                        </div>
                      </td>
                      <td className="border-r-2 border-teal-400 bg-teal-950 p-2 text-center text-[11px]">
                        <div className="text-xs font-black text-emerald-300">
                          {toFaDigits(sectionTotals.totalEffectiveHours)} س (با ضریب)
                        </div>
                        <div className="text-[10px] text-teal-200">
                          خام: {toFaDigits(sectionTotals.totalRawHours)} • موظفی:{" "}
                          {toFaDigits(sectionTotals.totalNetRequiredHours)}
                        </div>
                        <div className="mt-0.5 text-[10px] font-bold text-amber-300">
                          +{toFaDigits(sectionTotals.totalOvertimeHours)} اضافه‌کار
                          {sectionTotals.totalDeficitHours > 0 &&
                            ` • ${toFaDigits(sectionTotals.totalDeficitHours)} کسر`}
                        </div>
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            ) : (
              /* ==================== VERTICAL SINGLE-LINE VIEW WITH SAME PROGRESSIVE SELECTBOX ==================== */
              <div className="space-y-4">
                {/* Progressive Nurse Picker Bar for Vertical View */}
                <div className="space-y-2.5 rounded-2xl border border-teal-200 bg-teal-50/40 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-black text-teal-900">
                      پرستاران بخش انتخاب‌شده برای تقویم عمودی ({toFaDigits(addedStaff.length)} از{" "}
                      {toFaDigits(staff.length)} نفر):
                    </div>
                    <select
                      value={dayFilter}
                      onChange={(e) =>
                        setDayFilter(
                          e.target.value as "all" | "holidays" | "shortages" | "external"
                        )
                      }
                      className="rounded-xl border bg-white px-2.5 py-1.5 text-xs font-bold"
                    >
                      <option value="all">همه روزهای ماه ({toFaDigits(days.length)})</option>
                      <option value="external">روزهای دارای شیفت در بخش/بیمارستان دیگر</option>
                      <option value="shortages">
                        فقط روزهای دارای کمبود ({toFaDigits(shortageDaysCount)})
                      </option>
                      <option value="holidays">فقط جمعه‌ها و تعطیلات</option>
                    </select>
                  </div>

                  {/* Stack of added nurses, with selectbox moving below them */}
                  <div className="space-y-1.5">
                    {addedStaff.map((p, idx) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded-xl border bg-white px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-teal-600 text-[10px] font-black text-white">
                            {toFaDigits(idx + 1)}
                          </span>
                          <span className="font-bold text-slate-900">
                            {p.firstName} {p.lastName}
                          </span>
                          <span className="text-slate-400">({p.personnelCode})</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeNurseRow(p.id)}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}

                    {remainingStaff.length > 0 && (
                      <select
                        aria-label="انتخاب پرستار جدید برای تقویم عمودی"
                        value=""
                        onChange={(e) => addNurseRow(e.target.value)}
                        className="w-full rounded-xl border-2 border-teal-500 bg-white px-3 py-2 text-xs font-bold text-slate-900"
                      >
                        <option value="">
                          + انتخاب پرستار جدید از بخش ({toFaDigits(remainingStaff.length)} نفر
                          باقی‌مانده)...
                        </option>
                        {remainingStaff.map((p) => (
                          <option key={p.id} value={String(p.id)}>
                            {p.firstName} {p.lastName} ({p.personnelCode})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>

                {addedStaff.length === 0 ? (
                  <div className="rounded-xl bg-slate-50 p-6 text-center text-xs text-slate-500">
                    از سلکت‌باکس بالا پرستار(های) مورد نظر را انتخاب کنید تا زیر هر روز تقویم عمودی نمایش داده شوند.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {visibleDays.map((d) => {
                      const ds = toDateOnly(d);
                      const longLabel = formatJalaliLong(ds);
                      const dayNum = formatJalali(ds).split("/")[2];
                      const weekdayName = longLabel.split(" ")[0];
                      const holiday = holidayMap.get(ds);
                      const isHoliday = weekdayName === "جمعه" || Boolean(holiday);
                      const cov = dailyCoverage.get(ds);

                      return (
                        <div
                          key={ds}
                          className={`rounded-2xl border p-3 ${
                            isHoliday
                              ? "border-red-200 bg-red-50/40"
                              : "border-slate-200 bg-white"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex h-8 min-w-8 items-center justify-center rounded-xl px-2 text-sm font-black text-white ${
                                  isHoliday ? "bg-red-600" : "bg-teal-600"
                                }`}
                              >
                                {dayNum}
                              </span>
                              <div className="flex flex-wrap items-center gap-1.5 text-sm font-black text-slate-900">
                                <span>{longLabel}</span>
                                {holiday && (
                                  <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700">
                                    {holiday.title}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              {shifts
                                .filter(
                                  (s) =>
                                    s.type === "morning" ||
                                    s.type === "evening" ||
                                    s.type === "night"
                                )
                                .map((s) => (
                                  <span
                                    key={s.id}
                                    className="rounded-full border bg-white px-2 py-0.5 font-bold"
                                    style={{ borderColor: s.color, color: s.color }}
                                  >
                                    {s.name}: {toFaDigits(cov?.byShift.get(s.id) || 0)}
                                  </span>
                                ))}
                              {cov?.hasShortage && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-bold text-amber-900">
                                  <AlertTriangle className="h-3 w-3" />
                                  کمبود نیرو
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="mt-2.5 divide-y divide-slate-100">
                            {addedStaff.map((p) => {
                              const cellKey = `${p.id}|${ds}`;
                              const cellAssigns = assignByCell.get(cellKey) || [];
                              const primaryAssign = cellAssigns[0] || null;
                              const primaryShift = primaryAssign
                                ? shiftMap.get(primaryAssign.shiftTypeId)
                                : null;
                              const extAssigns = extByCell.get(cellKey) || [];
                              const propEntry = proposalByCell.get(cellKey) || null;
                              const propShift =
                                propEntry?.mode === "shift" && propEntry.shiftTypeId
                                  ? shiftMap.get(propEntry.shiftTypeId)
                                  : null;
                              const leave = leaveByCell.get(cellKey);
                              const isBusy = busyCellKey === cellKey;

                              return (
                                <div
                                  key={p.id}
                                  className="flex flex-col gap-2 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                                >
                                  <div className="space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="text-sm font-bold text-slate-900">
                                        {p.firstName} {p.lastName}
                                      </span>
                                      <span className="text-[11px] text-slate-400">
                                        ({p.personnelCode})
                                      </span>
                                      {leave && (
                                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                          {leave.type === "leave"
                                            ? `مرخصی: ${leave.title}`
                                            : "عدم تخصیص"}
                                        </span>
                                      )}
                                      {propEntry && (
                                        <span className="rounded-lg border border-sky-300 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-900">
                                          {propEntry.mode === "rest"
                                            ? "پیشنهاد پرستار: استراحت"
                                            : `پیشنهاد پرستار: ${propShift?.name || ""}`}
                                        </span>
                                      )}
                                    </div>
                                    {extAssigns.length > 0 && (
                                      <div className="flex flex-wrap gap-1.5">
                                        {extAssigns.map((ex) => (
                                          <span
                                            key={ex.id}
                                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-0.5 text-[11px] font-bold ${
                                              ex.isOtherHospital
                                                ? "border-fuchsia-300 bg-fuchsia-50 text-fuchsia-900"
                                                : "border-purple-300 bg-purple-50 text-purple-900"
                                            }`}
                                          >
                                            <Building2 className="h-3 w-3" />
                                            {ex.isOtherHospital
                                              ? `${ex.hospitalName} — ${ex.unitName}`
                                              : ex.unitName}
                                            : {ex.shiftName}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2">
                                    <select
                                      aria-label={`انتخاب شیفت ${p.firstName} ${p.lastName} در ${formatJalali(ds)}`}
                                      disabled={!canEdit || isBusy}
                                      value={primaryAssign ? String(primaryAssign.shiftTypeId) : ""}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        submitCellShift({
                                          personnelId: p.id,
                                          date: ds,
                                          shiftTypeId: val ? Number(val) : null,
                                          mode: "replace",
                                        });
                                      }}
                                      style={
                                        primaryShift
                                          ? {
                                              borderColor: primaryShift.color,
                                              backgroundColor: `${primaryShift.color}16`,
                                            }
                                          : undefined
                                      }
                                      className="min-w-48 rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-xs font-bold focus:border-teal-600 focus:outline-none disabled:opacity-60"
                                    >
                                      <option value="">— استراحت / بدون شیفت —</option>
                                      {shifts.map((s) => (
                                        <option key={s.id} value={String(s.id)}>
                                          {s.name} ({toFaDigits(s.startTime)} تا{" "}
                                          {toFaDigits(s.endTime)})
                                        </option>
                                      ))}
                                    </select>
                                    {canEdit && (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => {
                                          setCellNote(primaryAssign?.notes || "");
                                          setCellModalShiftId(
                                            shifts[0]?.id ? String(shifts[0].id) : ""
                                          );
                                          setCellAddMode(
                                            cellAssigns.length > 0 ? "add" : "replace"
                                          );
                                          setCellModal({ personnelId: p.id, date: ds });
                                        }}
                                        className="rounded-xl border border-dashed border-slate-300 px-2.5 py-2 text-[11px] text-slate-600 hover:border-teal-500 hover:text-teal-700"
                                      >
                                        + دوشیفت / توضیح
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}

                    {/* GRAND TOTAL SUMMARY TABLE BELOW VERTICAL VIEW */}
                    <div className="overflow-x-auto rounded-2xl border-2 border-teal-200 bg-white">
                      <div className="border-b bg-teal-50 px-4 py-2.5 text-xs font-black text-teal-900">
                        جدول جمع کل پرستاران و جمع کل بخش (با اعمال کامل قوانین آیین‌نامه ارتقای بهره‌وری)
                      </div>
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b bg-slate-50 text-right text-slate-600">
                            <th className="p-2.5">پرستار بخش</th>
                            <th className="p-2.5 text-center">شیفت (ص/ع/ش/ت)</th>
                            <th className="p-2.5 text-center">ساعات خام</th>
                            <th className="p-2.5 text-center">موظفی خالص ماه</th>
                            <th className="bg-teal-50/70 p-2.5 text-center font-black text-teal-900">
                              جمع کل (با ضریب بهره‌وری)
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {addedStaff.map((p) => {
                            const st = nurseStats.get(p.id);
                            if (!st) return null;
                            const rawTotal = Math.round((st.unitHours + st.extHours) * 10) / 10;
                            const effRounded = Math.round(st.effectiveHours * 10) / 10;
                            const overHrs =
                              Math.round((effRounded - st.netRequiredHours) * 10) / 10;
                            const overLimit =
                              livePolicy.enforceMonthlyOvertimeLimit &&
                              overHrs > livePolicy.maxMonthlyOvertimeHours;
                            return (
                              <tr key={p.id} className="border-t">
                                <td className="p-2.5 font-bold text-slate-900">
                                  {p.firstName} {p.lastName}
                                </td>
                                <td className="p-2.5 text-center">
                                  {toFaDigits(st.count)} ({toFaDigits(st.mornings)}/
                                  {toFaDigits(st.evenings)}/{toFaDigits(st.nights)}/
                                  {toFaDigits(st.holidays)})
                                </td>
                                <td className="p-2.5 text-center">{toFaDigits(rawTotal)} س</td>
                                <td className="p-2.5 text-center font-bold">
                                  {toFaDigits(st.netRequiredHours)} س
                                </td>
                                <td className="bg-teal-50/40 p-2.5 text-center">
                                  <span className="font-black text-teal-900">
                                    {toFaDigits(effRounded)} س
                                  </span>{" "}
                                  <span
                                    className={`mr-1 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                      overLimit
                                        ? "bg-red-100 text-red-700"
                                        : overHrs > 0
                                          ? "bg-emerald-100 text-emerald-800"
                                          : "bg-slate-100 text-slate-600"
                                    }`}
                                  >
                                    {overHrs > 0
                                      ? `+${toFaDigits(overHrs)} اضافه‌کار`
                                      : `${toFaDigits(Math.abs(overHrs))} کسر`}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          <tr className="border-t-2 border-teal-400 bg-teal-900 font-black text-white">
                            <td className="p-2.5">جمع کل بخش</td>
                            <td className="p-2.5 text-center">
                              {toFaDigits(sectionTotals.totalShifts)} شیفت
                            </td>
                            <td className="p-2.5 text-center">
                              {toFaDigits(sectionTotals.totalRawHours)} س
                            </td>
                            <td className="p-2.5 text-center">
                              {toFaDigits(sectionTotals.totalNetRequiredHours)} س
                            </td>
                            <td className="bg-teal-950 p-2.5 text-center text-emerald-300">
                              {toFaDigits(sectionTotals.totalEffectiveHours)} س (+
                              {toFaDigits(sectionTotals.totalOvertimeHours)} اضافه‌کار)
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* WORKFLOW FOOTER */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 font-bold">
                  <Users className="h-3.5 w-3.5 text-teal-600" />
                  پرستاران جدول: {toFaDigits(addedStaff.length)} از {toFaDigits(staff.length)}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-3 py-1 font-bold text-teal-800">
                  <UserCheck className="h-3.5 w-3.5" />
                  شیفت‌های ثبت‌شده بخش: {toFaDigits(assignmentsList.length)}
                </span>
                {shortageDaysCount > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 font-bold text-amber-900">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    روزهای کمبود نیرو: {toFaDigits(shortageDaysCount)} روز
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { st: "draft", label: "پیش‌نویس", allowed: canManage },
                  { st: "review", label: "ارسال به دفتر پرستاری", allowed: canManage || canApprove },
                  { st: "approved", label: "تأیید نهایی", allowed: canApprove },
                  { st: "published", label: "انتشار برای پرستاران", allowed: canPublish },
                  { st: "locked", label: "قفل برنامه", allowed: canPublish },
                ]
                  .filter((b) => b.allowed)
                  .map((b) => (
                    <button
                      key={b.st}
                      type="button"
                      disabled={busyAction || activePeriod.status === b.st}
                      onClick={() => handleChangePeriodStatus(b.st)}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition disabled:opacity-50 ${
                        activePeriod.status === b.st
                          ? "border-teal-600 bg-teal-600 text-white"
                          : "bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
              </div>
            </div>
          </section>

          {/* NURSE SHIFT PROPOSALS PANEL */}
          {proposalsList.length > 0 && (
            <section className="space-y-3 rounded-2xl border border-sky-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2">
                <div className="grid h-9 w-9 place-items-center rounded-xl bg-sky-100 text-sky-800">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-black text-slate-900">
                    پیشنهادهای شیفت‌بندی ارسال‌شده توسط پرستاران بخش {currentUnit?.name} (
                    {toFaDigits(proposalsList.length)} مورد)
                  </h2>
                  <p className="text-xs text-slate-500">
                    شیفت‌بندی هوشمند این پیشنهادها را در اولویت اول بررسی می‌کند؛ همچنین می‌توانید پیشنهاد هر پرستار را به‌صورت جداگانه اعمال یا رد نمایید.
                  </p>
                </div>
              </div>

              {proposalSkipNotes.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <div className="font-bold">روزهایی که به‌علت تعارض قوانین اعمال نشدند:</div>
                  {proposalSkipNotes.map((s, i) => (
                    <div key={i}>• {s}</div>
                  ))}
                </div>
              )}

              <div className="grid gap-3 md:grid-cols-2">
                {proposalsList.map((prop) => {
                  const entriesArr = Object.values(prop.entries || {});
                  const shiftDays = entriesArr.filter((e) => e.mode === "shift").length;
                  const restDays = entriesArr.filter((e) => e.mode === "rest").length;
                  return (
                    <div
                      key={prop.id}
                      className="space-y-2 rounded-xl border bg-slate-50/70 p-3.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="text-sm font-black text-slate-900">
                            {prop.personnelName}
                          </span>{" "}
                          <span className="text-slate-400">({prop.personnelCode})</span>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            prop.status === "applied"
                              ? "bg-emerald-100 text-emerald-800"
                              : prop.status === "rejected"
                                ? "bg-red-100 text-red-700"
                                : "bg-amber-100 text-amber-900"
                          }`}
                        >
                          {prop.status === "applied"
                            ? "اعمال‌شده"
                            : prop.status === "reviewed"
                              ? "بررسی‌شده"
                              : prop.status === "rejected"
                                ? "ردشده"
                                : "ارسال‌شده به شما"}
                        </span>
                      </div>
                      <div className="text-slate-600">
                        پیشنهاد: <b>{toFaDigits(shiftDays)} شیفت</b> و{" "}
                        <b>{toFaDigits(restDays)} روز استراحت</b>
                      </div>
                      {prop.note && (
                        <div className="rounded-lg border bg-white px-2.5 py-1.5 text-slate-700">
                          <b>توضیح پرستار:</b> {prop.note}
                        </div>
                      )}
                      {prop.reviewNote && (
                        <div className="text-[11px] text-teal-800">
                          پاسخ ثبت‌شده: {prop.reviewNote}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => addNurseRow(String(prop.personnelId))}
                          className="rounded-lg border bg-white px-2.5 py-1.5 font-bold text-slate-700 hover:bg-slate-100"
                        >
                          افزودن به جدول
                        </button>
                        {canEdit && (
                          <>
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => handleApplyProposal(prop.id, prop.personnelId)}
                              className="rounded-lg bg-teal-600 px-3 py-1.5 font-bold text-white hover:bg-teal-700 disabled:opacity-50"
                            >
                              اعمال در جدول
                            </button>
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => handleReviewProposal(prop.id, "rejected")}
                              className="rounded-lg border border-red-200 bg-white px-2.5 py-1.5 font-bold text-red-700 hover:bg-red-50 disabled:opacity-50"
                            >
                              رد پیشنهاد
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* EXTERNAL WARDS & HOSPITALS VISIBILITY PANEL */}
          <section className="space-y-3 rounded-2xl border border-purple-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2">
              <div className="grid h-9 w-9 place-items-center rounded-xl bg-purple-100 text-purple-800">
                <Building2 className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-black text-slate-900">
                  شیفت‌های پرسنل بخش {currentUnit?.name} در سایر بخش‌ها و بیمارستان‌ها (
                  {toFaDigits(externalAssignments.length)} مورد)
                </h2>
                <p className="text-xs text-slate-500">
                  شیفت‌های پرستاران بخش شما در سایر بخش‌های همین بیمارستان یا بیمارستان‌های دیگر اینجا نمایش داده می‌شوند و شیفت‌بندی هوشمند به‌طور خودکار از تداخل با آن‌ها جلوگیری می‌کند.
                </p>
              </div>
            </div>

            {externalAssignments.length === 0 ? (
              <div className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500">
                در این ماه شمسی، شیفتی برای پرستاران بخش شما در سایر بخش‌ها یا بیمارستان‌ها ثبت نشده است.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-right text-xs text-slate-500">
                      <th className="p-2">پرستار</th>
                      <th className="p-2">تاریخ (شمسی)</th>
                      <th className="p-2">بیمارستان</th>
                      <th className="p-2">بخش / واحد</th>
                      <th className="p-2">نوع شیفت و ساعت</th>
                      <th className="p-2">نوع محل</th>
                    </tr>
                  </thead>
                  <tbody>
                    {externalAssignments.map((ex) => {
                      const p = staffMap.get(ex.personnelId);
                      return (
                        <tr key={ex.id} className="border-b last:border-b-0">
                          <td className="p-2 font-bold text-slate-800">
                            {p ? `${p.firstName} ${p.lastName}` : "—"}
                          </td>
                          <td className="p-2 text-xs font-medium">
                            {formatJalaliLong(ex.date)}
                          </td>
                          <td className="p-2 text-xs">{ex.hospitalName}</td>
                          <td className="p-2 text-xs font-bold">{ex.unitName}</td>
                          <td className="p-2">
                            <span
                              className="inline-block rounded-lg px-2 py-0.5 text-xs font-bold text-white"
                              style={{ background: ex.shiftColor }}
                            >
                              {ex.shiftName} ({toFaDigits(ex.startTime)} تا{" "}
                              {toFaDigits(ex.endTime)})
                            </span>
                          </td>
                          <td className="p-2">
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                ex.isOtherHospital
                                  ? "bg-fuchsia-100 text-fuchsia-800"
                                  : "bg-purple-100 text-purple-800"
                              }`}
                            >
                              {ex.isOtherHospital ? "بیمارستان دیگر" : "بخش دیگر همین بیمارستان"}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {/* SECOND SHIFT / NOTE MODAL */}
      {cellModal && modalStaff && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
          onClick={() => setCellModal(null)}
        >
          <div
            className="w-full max-w-md space-y-4 rounded-2xl bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b pb-3">
              <div>
                <div className="text-base font-black text-slate-900">
                  {modalStaff.firstName} {modalStaff.lastName}
                </div>
                <div className="mt-0.5 text-xs font-medium text-teal-700">
                  {formatJalaliLong(cellModal.date)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCellModal(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {modalExternal.length > 0 && (
              <div className="space-y-1 rounded-xl border border-purple-200 bg-purple-50 p-3 text-xs text-purple-900">
                <div className="font-bold">شیفت‌های ثبت‌شده در سایر بخش‌ها/بیمارستان‌ها:</div>
                {modalExternal.map((ex) => (
                  <div key={ex.id}>
                    • {ex.hospitalName} — {ex.unitName}: {ex.shiftName}
                  </div>
                ))}
              </div>
            )}

            {modalAssignments.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {modalAssignments.map((a) => {
                  const sh = shiftMap.get(a.shiftTypeId);
                  return (
                    <span
                      key={a.id}
                      className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-xs font-bold text-white"
                      style={{ background: sh?.color || "#64748b" }}
                    >
                      <span>{sh?.name}</span>
                      <button
                        type="button"
                        onClick={() =>
                          deleteSingleAssignment(a.id, cellModal.personnelId, cellModal.date)
                        }
                        className="rounded bg-black/20 px-1 hover:bg-black/40"
                      >
                        ×
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            <div className="space-y-2.5">
              <select
                value={cellAddMode}
                onChange={(e) => setCellAddMode(e.target.value as "replace" | "add")}
                className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
              >
                <option value="add">افزودن شیفت دوم (مثلاً صبح + عصر)</option>
                <option value="replace">جایگزینی شیفت روز</option>
              </select>
              <select
                value={cellModalShiftId}
                onChange={(e) => setCellModalShiftId(e.target.value)}
                className="w-full rounded-xl border bg-white px-3 py-2 text-sm font-bold"
              >
                {shifts.map((s) => (
                  <option key={s.id} value={String(s.id)}>
                    {s.name} ({toFaDigits(s.startTime)} تا {toFaDigits(s.endTime)})
                  </option>
                ))}
              </select>
              <input
                value={cellNote}
                onChange={(e) => setCellNote(e.target.value)}
                placeholder="توضیح اختیاری..."
                className="w-full rounded-xl border px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 border-t pt-3">
              <button
                type="button"
                onClick={() => setCellModal(null)}
                className="rounded-xl border px-4 py-2 text-xs font-bold text-slate-600"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={() =>
                  submitCellShift({
                    personnelId: cellModal.personnelId,
                    date: cellModal.date,
                    shiftTypeId: cellModalShiftId ? Number(cellModalShiftId) : null,
                    mode: cellAddMode,
                    notes: cellNote,
                  })
                }
                className="rounded-xl bg-teal-600 px-5 py-2 text-xs font-bold text-white hover:bg-teal-700"
              >
                ثبت شیفت
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONFLICT & AUDITED OVERRIDE MODAL */}
      {conflictModal && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
          onClick={() => setConflictModal(null)}
        >
          <div
            className="w-full max-w-md space-y-4 rounded-2xl bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 text-red-700">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <h3 className="text-base font-black">تعارض با قوانین اجباری شیفت‌بندی</h3>
            </div>
            <div className="text-xs text-slate-600">
              تخصیص شیفت <b>«{conflictModal.shiftName}»</b> برای{" "}
              <b>{conflictModal.personnelName}</b> در تاریخ{" "}
              <b>{formatJalaliLong(conflictModal.date)}</b> دارای تعارض است:
            </div>
            <ul className="space-y-1.5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
              {conflictModal.messages.map((m, idx) => (
                <li key={idx}>• {m}</li>
              ))}
            </ul>

            <div className="space-y-2 border-t pt-3">
              <label className="block text-xs font-bold text-slate-700">
                دلیل ثبت استثنای مجاز (در گزارش حسابرسی ثبت می‌شود):
              </label>
              <input
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="مثلاً کمبود اضطراری نیرو در بخش"
                className="w-full rounded-xl border px-3 py-2 text-sm"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConflictModal(null)}
                className="rounded-xl border px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                انصراف و اصلاح
              </button>
              <button
                type="button"
                disabled={overrideReason.trim().length < 3}
                onClick={() =>
                  submitCellShift({
                    personnelId: conflictModal.personnelId,
                    date: conflictModal.date,
                    shiftTypeId: conflictModal.shiftTypeId,
                    mode: conflictModal.mode,
                    notes: conflictModal.notes,
                    force: true,
                    reason: overrideReason.trim(),
                  })
                }
                className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-40"
              >
                ثبت با استثنای مجاز
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

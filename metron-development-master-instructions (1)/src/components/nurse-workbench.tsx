"use client";

import { useMemo, useState } from "react";
import {
  Building2,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  FileText,
  Printer,
  Send,
  Sparkles,
  UserCircle2,
  X,
  XCircle,
} from "lucide-react";
import {
  FA_MONTHS,
  eachDay,
  formatJalali,
  formatJalaliDateTime,
  formatJalaliLong,
  jalaliMonthRange,
  toDateOnly,
  toFaDigits,
} from "@/lib/jalali";
import type { NursePortalData, NurseProposalDTO } from "@/lib/nurse-queries";
import type { ShiftProposalEntry } from "@/db/schema";
import JalaliDatePicker from "@/components/jalali-date-picker";
import { callAction } from "@/components/action-form";
import {
  getFallbackSession,
  useFallbackToken,
  withFallbackToken,
} from "@/components/session-sync";
import { calculateShiftEffectiveMinutes } from "@/lib/shift-policy-shared";

const REQUEST_TYPE_LABELS: Record<string, string> = {
  leave: "مرخصی",
  swap: "جابه‌جایی شیفت",
  shift_change: "تغییر نوع شیفت",
  preference: "ترجیح شیفت",
  no_assign: "عدم تخصیص در روز مشخص",
};

const LEAVE_SUBTYPES = [
  "مرخصی استحقاقی",
  "مرخصی ساعتی",
  "مرخصی اضطراری خانواده (ماده ۷۴)",
  "مرخصی استعلاجی",
  "مرخصی بدون حقوق",
  "مرخصی تشویقی",
  "مرخصی زایمان",
  "مأموریت اداری / آموزشی",
];

const PROPOSAL_STATUS_META: Record<string, { label: string; cls: string }> = {
  draft: { label: "ذخیره‌شده به‌صورت پیش‌نویس (هنوز ارسال نشده)", cls: "bg-slate-100 text-slate-700 border-slate-200" },
  submitted: { label: "ارسال‌شده به سرپرستار بخش (در انتظار بررسی)", cls: "bg-amber-50 text-amber-900 border-amber-200" },
  reviewed: { label: "بررسی‌شده توسط سرپرستار", cls: "bg-sky-50 text-sky-900 border-sky-200" },
  applied: { label: "تأیید و اعمال‌شده توسط سرپرستار", cls: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  rejected: { label: "نیازمند اصلاح / ردشده توسط سرپرستار", cls: "bg-red-50 text-red-700 border-red-200" },
};

const PERIOD_STATUS_LABELS: Record<string, string> = {
  draft: "در حال تنظیم توسط سرپرستار (پیش‌نویس)",
  review: "ارسال‌شده به دفتر پرستاری برای بررسی",
  approved: "تأییدشده — در انتظار انتشار نهایی",
  published: "نهایی و منتشرشده",
  locked: "نهایی و قفل‌شده",
};

function requestStatusMeta(status: string) {
  if (status === "approved") {
    return {
      label: "تأیید دفتر پرستاری و اعمال‌شده روی شیفت",
      cls: "bg-emerald-50 text-emerald-800 border-emerald-200",
    };
  }
  if (status === "rejected") {
    return { label: "ردشده توسط دفتر پرستاری", cls: "bg-red-50 text-red-700 border-red-200" };
  }
  if (status === "cancelled") {
    return { label: "لغوشده", cls: "bg-slate-100 text-slate-600 border-slate-200" };
  }
  return {
    label: "ارسال‌شده به دفتر پرستاری (در انتظار تأیید)",
    cls: "bg-amber-50 text-amber-900 border-amber-200",
  };
}

export default function NurseWorkbench({
  initialData,
  initialTab = "finalized",
  previewPersonnelOptions,
}: {
  initialData: NursePortalData;
  initialTab?: "finalized" | "proposal" | "requests";
  previewPersonnelOptions?: { id: number; name: string; unitName: string }[];
}) {
  const [data, setData] = useState<NursePortalData>(initialData);
  const [activeTab, setActiveTab] = useState<"finalized" | "proposal" | "requests">(initialTab);
  const [viewYear, setViewYear] = useState<number>(initialData.jy);
  const [viewMonth, setViewMonth] = useState<number>(initialData.jm);
  const [loadingMonth, setLoadingMonth] = useState(false);

  // Proposal editor state
  const [draftEntries, setDraftEntries] = useState<Record<string, ShiftProposalEntry>>(
    initialData.proposal?.entries || {}
  );
  const [proposalNote, setProposalNote] = useState<string>(initialData.proposal?.note || "");
  const [savingProposal, setSavingProposal] = useState(false);

  // Leave / swap / change request state
  const [reqType, setReqType] = useState<string>("leave");
  const [leaveSubtype, setLeaveSubtype] = useState<string>(LEAVE_SUBTYPES[0]);
  const [hourlyLeaveHours, setHourlyLeaveHours] = useState<string>("2");
  const [reqTitle, setReqTitle] = useState<string>("");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");
  const [targetDate, setTargetDate] = useState<string>("");
  const [replacementId, setReplacementId] = useState<string>("");
  const [requestedShiftId, setRequestedShiftId] = useState<string>(
    initialData.shifts[0]?.id ? String(initialData.shifts[0].id) : ""
  );
  const [reqDesc, setReqDesc] = useState<string>("");
  const [submittingReq, setSubmittingReq] = useState(false);
  const [cancellingId, setCancellingId] = useState<number | null>(null);

  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const fallbackToken = useFallbackToken();

  const shiftMap = useMemo(() => new Map(data.shifts.map((s) => [s.id, s])), [data.shifts]);
  const holidayMap = useMemo(
    () => new Map(data.holidays.map((h) => [h.date, h])),
    [data.holidays]
  );
  const coworkerMap = useMemo(
    () => new Map(data.coworkers.map((c) => [c.id, c])),
    [data.coworkers]
  );

  // Allowed shifts for this nurse (if empty, all active shifts are allowed)
  const nurseAllowedShifts = useMemo(() => {
    const allowed = data.person.allowedShiftTypeIds || [];
    if (allowed.length === 0) return data.shifts;
    return data.shifts.filter((s) => allowed.includes(s.id));
  }, [data.person.allowedShiftTypeIds, data.shifts]);

  const monthDays = useMemo(() => {
    const r = jalaliMonthRange(viewYear, viewMonth);
    return eachDay(r.start, r.end);
  }, [viewYear, viewMonth]);

  // Finalized monthly stats (raw + productivity-weighted effective hours vs net required hours)
  const finalizedStats = useMemo(() => {
    let rawHours = 0;
    let effectiveHours = 0;
    let nights = 0;
    let holidayShifts = 0;
    for (const s of data.finalizedShifts) {
      const isFri = formatJalaliLong(s.date).startsWith("جمعه");
      const isHol = isFri || holidayMap.has(s.date);
      const eff = calculateShiftEffectiveMinutes({
        durationMinutes: s.durationMinutes,
        shiftType: s.shiftType,
        isHoliday: isHol,
        policy: data.policy,
      });
      rawHours += eff.rawMinutes / 60;
      effectiveHours += eff.effectiveMinutes / 60;
      if (s.shiftType === "night") nights++;
      if (isHol) holidayShifts++;
    }
    const effRounded = Math.round(effectiveHours * 10) / 10;
    return {
      count: data.finalizedShifts.length,
      hours: Math.round(rawHours * 10) / 10,
      effectiveHours: effRounded,
      nights,
      holidayShifts,
      diff: Math.round((effRounded - data.person.netMonthlyRequiredHours) * 10) / 10,
    };
  }, [data.finalizedShifts, data.person.netMonthlyRequiredHours, data.policy, holidayMap]);

  // Proposal live stats
  const proposalStats = useMemo(() => {
    let shiftCount = 0;
    let restCount = 0;
    let hours = 0;
    let nights = 0;
    for (const entry of Object.values(draftEntries)) {
      if (entry.mode === "rest") {
        restCount++;
      } else if (entry.mode === "shift" && entry.shiftTypeId) {
        shiftCount++;
        const sh = shiftMap.get(entry.shiftTypeId);
        if (sh) {
          hours += sh.durationMinutes / 60;
          if (sh.type === "night") nights++;
        }
      }
    }
    return { shiftCount, restCount, hours: Math.round(hours), nights };
  }, [draftEntries, shiftMap]);

  const pendingReqCount = useMemo(
    () =>
      data.requests.filter((r) => r.status === "pending_nursing" || r.status === "pending")
        .length,
    [data.requests]
  );

  const years = useMemo(() => {
    const arr: number[] = [];
    for (let y = 1410; y >= 1403; y--) arr.push(y);
    return arr;
  }, []);

  async function loadMonth(nextJy: number, nextJm: number, nextPid?: number) {
    setLoadingMonth(true);
    setToast(null);
    try {
      const pid = nextPid || data.person.id;
      const params = new URLSearchParams({
        jy: String(nextJy),
        jm: String(nextJm),
        personnelId: String(pid),
      });
      const url = withFallbackToken(`/api/nurse-data?${params.toString()}`, getFallbackSession());
      const res = await fetch(url, { credentials: "include", cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setToast({ type: "err", text: json.error || "خطا در بارگذاری اطلاعات ماه انتخاب‌شده" });
        setLoadingMonth(false);
        return;
      }
      const nextData = json.data as NursePortalData;
      setData(nextData);
      setViewYear(nextData.jy);
      setViewMonth(nextData.jm);
      setDraftEntries(nextData.proposal?.entries || {});
      setProposalNote(nextData.proposal?.note || "");
    } catch {
      setToast({ type: "err", text: "خطا در ارتباط با سرور" });
    }
    setLoadingMonth(false);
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
    loadMonth(jy, jm);
  }

  function setDayProposalValue(dateStr: string, selectVal: string) {
    setDraftEntries((prev) => {
      const next = { ...prev };
      const existingNote = prev[dateStr]?.note;
      if (!selectVal) {
        if (existingNote) {
          next[dateStr] = { mode: "any", shiftTypeId: null, note: existingNote };
        } else {
          delete next[dateStr];
        }
      } else if (selectVal === "rest") {
        next[dateStr] = {
          mode: "rest",
          shiftTypeId: null,
          ...(existingNote ? { note: existingNote } : {}),
        };
      } else {
        next[dateStr] = {
          mode: "shift",
          shiftTypeId: Number(selectVal),
          ...(existingNote ? { note: existingNote } : {}),
        };
      }
      return next;
    });
  }

  async function saveProposal(status: "draft" | "submitted") {
    setSavingProposal(true);
    setToast(null);
    const res = await callAction("proposal.save", {
      personnelId: data.person.id,
      jalaliYear: viewYear,
      jalaliMonth: viewMonth,
      entries: draftEntries,
      note: proposalNote.trim(),
      status,
    });
    setSavingProposal(false);
    if (!res.ok) {
      setToast({ type: "err", text: res.error || "خطا در ثبت پیشنهاد شیفت‌بندی" });
      return;
    }
    const saved = res.proposal as NurseProposalDTO;
    setData((prev) => ({ ...prev, proposal: saved }));
    setDraftEntries(saved.entries || {});
    setToast({ type: "ok", text: res.message || "پیشنهاد شیفت‌بندی با موفقیت ثبت شد" });
  }

  async function submitRequest(e: React.FormEvent) {
    e.preventDefault();
    setToast(null);
    setSubmittingReq(true);

    const computedTitle =
      reqType === "leave"
        ? reqTitle.trim() || leaveSubtype
        : reqTitle.trim();

    const isHourlyLeave = reqType === "leave" && leaveSubtype.includes("ساعتی");
    const res = await callAction("request.create", {
      personnelId: data.person.id,
      type: reqType,
      title: computedTitle,
      description: reqDesc.trim(),
      leaveSubtype: reqType === "leave" ? leaveSubtype : null,
      hourlyLeaveHours: isHourlyLeave ? Number(hourlyLeaveHours) : null,
      startDate: reqType === "leave" ? startDate : null,
      endDate: reqType === "leave" ? (isHourlyLeave ? startDate : endDate) : null,
      targetDate: reqType !== "leave" ? targetDate : null,
      replacementPersonnelId: reqType === "swap" && replacementId ? Number(replacementId) : null,
      requestedShiftTypeId:
        (reqType === "shift_change" || reqType === "preference") && requestedShiftId
          ? Number(requestedShiftId)
          : null,
    });

    setSubmittingReq(false);
    if (!res.ok) {
      setToast({ type: "err", text: res.error || "خطا در ثبت درخواست" });
      return;
    }

    const created = res.request as NursePortalData["requests"][number] | undefined;
    if (created) {
      setData((prev) => ({ ...prev, requests: [created, ...prev.requests] }));
    }
    setReqTitle("");
    setReqDesc("");
    setStartDate("");
    setEndDate("");
    setTargetDate("");
    setReplacementId("");
    setToast({
      type: "ok",
      text: res.message || "درخواست شما ثبت و برای دفتر پرستاری ارسال شد",
    });
  }

  async function cancelRequest(id: number) {
    if (!window.confirm("آیا از لغو این درخواست مطمئن هستید؟")) return;
    setCancellingId(id);
    setToast(null);
    const res = await callAction("request.cancel", { id });
    setCancellingId(null);
    if (!res.ok) {
      setToast({ type: "err", text: res.error || "خطا در لغو درخواست" });
      return;
    }
    const updated = res.request as NursePortalData["requests"][number] | undefined;
    if (updated) {
      setData((prev) => ({
        ...prev,
        requests: prev.requests.map((r) => (r.id === updated.id ? updated : r)),
      }));
    }
    setToast({ type: "ok", text: "درخواست لغو شد" });
  }

  const propStatusMeta = data.proposal
    ? PROPOSAL_STATUS_META[data.proposal.status] || {
        label: data.proposal.status,
        cls: "bg-slate-100 text-slate-700 border-slate-200",
      }
    : null;

  return (
    <div className="space-y-5">
      {/* HEADER: NURSE PROFILE + MONTH SWITCHER */}
      <div className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-teal-600 text-white">
              <UserCircle2 className="h-7 w-7" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-black text-slate-900 sm:text-2xl">
                  کارتابل پرستار — {data.person.firstName} {data.person.lastName}
                </h1>
                <span className="rounded-full bg-teal-50 px-3 py-0.5 text-xs font-bold text-teal-800">
                  بخش {data.person.unitName} ({data.person.hospitalName})
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                کد پرسنلی: <b>{data.person.personnelCode}</b> • گروه شغلی:{" "}
                <b>{data.person.jobGroupName}</b> • ساعات موظفی ماهانه:{" "}
                <b>{toFaDigits(data.person.requiredHoursMonthly)} ساعت</b>
              </p>
            </div>
          </div>

          {/* Admin preview switcher (only shown for admin/nursing_manager inspecting /nurse) */}
          {previewPersonnelOptions && previewPersonnelOptions.length > 0 && (
            <div className="flex items-center gap-2">
              <label className="text-xs font-bold text-slate-500">مشاهده کارتابل پرستار:</label>
              <select
                value={String(data.person.id)}
                disabled={loadingMonth}
                onChange={(e) => loadMonth(viewYear, viewMonth, Number(e.target.value))}
                className="rounded-xl border bg-slate-50 px-3 py-2 text-xs font-bold"
              >
                {previewPersonnelOptions.map((opt) => (
                  <option key={opt.id} value={String(opt.id)}>
                    {opt.name} ({opt.unitName})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Upcoming Next Finalized Shift Highlight + Quick Metrics */}
        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-2xl border border-teal-200 bg-teal-50/50 p-4">
            <div className="text-xs font-bold text-teal-700">شیفت نهایی‌شده بعدی شما</div>
            {data.upcomingShift ? (
              <div className="mt-1.5 space-y-1">
                <div className="flex items-center gap-2">
                  <span
                    className="rounded-lg px-2.5 py-0.5 text-xs font-black text-white"
                    style={{ background: data.upcomingShift.shiftColor }}
                  >
                    {data.upcomingShift.shiftName} ({toFaDigits(data.upcomingShift.startTime)} تا{" "}
                    {toFaDigits(data.upcomingShift.endTime)})
                  </span>
                </div>
                <div className="text-xs font-bold text-slate-800">
                  {formatJalaliLong(data.upcomingShift.date)}
                </div>
                <div className="text-[11px] text-slate-500">
                  {data.upcomingShift.hospitalName} — بخش {data.upcomingShift.unitName}
                </div>
              </div>
            ) : (
              <p className="mt-1.5 text-xs text-slate-500">
                شیفت نهایی‌شده آینده‌ای برای شما منتشر نشده است.
              </p>
            )}
          </div>

          <div className="rounded-2xl border bg-slate-50 p-4">
            <div className="text-xs font-bold text-slate-500">
              وضعیت پیشنهاد شیفت {FA_MONTHS[viewMonth - 1]} {toFaDigits(viewYear)}
            </div>
            <div className="mt-1.5 text-sm font-black text-slate-900">
              {propStatusMeta ? propStatusMeta.label : "هنوز پیشنهادی ارسال نکرده‌اید"}
            </div>
            {data.proposal?.reviewNote && (
              <div className="mt-1 text-[11px] text-teal-800">
                پاسخ سرپرستار: {data.proposal.reviewNote}
              </div>
            )}
          </div>

          <div className="rounded-2xl border bg-slate-50 p-4">
            <div className="text-xs font-bold text-slate-500">درخواست‌های مرخصی و جابه‌جایی</div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="text-2xl font-black text-amber-700">
                {toFaDigits(pendingReqCount)}
              </span>
              <span className="text-xs text-slate-600">در انتظار تأیید دفتر پرستاری</span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              کل درخواست‌های ثبت‌شده شما: {toFaDigits(data.requests.length)} مورد
            </div>
          </div>
        </div>

        {/* 3 MAIN CARTEBL TABS + JALALI MONTH BAR */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveTab("finalized");
                setToast(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-bold transition ${
                activeTab === "finalized"
                  ? "border-teal-600 bg-teal-600 text-white shadow-sm"
                  : "bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <CalendarCheck2 className="h-4 w-4" />
              شیفت‌های نهایی‌شده من
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("proposal");
                setToast(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-bold transition ${
                activeTab === "proposal"
                  ? "border-teal-600 bg-teal-600 text-white shadow-sm"
                  : "bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <CalendarClock className="h-4 w-4" />
              ارسال پیشنهاد شیفت به سرپرستار
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("requests");
                setToast(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-bold transition ${
                activeTab === "requests"
                  ? "border-teal-600 bg-teal-600 text-white shadow-sm"
                  : "bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <FileText className="h-4 w-4" />
              درخواست مرخصی و جابه‌جایی ({toFaDigits(data.requests.length)})
            </button>
          </div>

          {activeTab !== "requests" && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={loadingMonth}
                onClick={() => stepMonth(-1)}
                className="rounded-xl border bg-white p-2 hover:bg-slate-50 disabled:opacity-50"
                title="ماه قبل"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <select
                value={viewMonth}
                disabled={loadingMonth}
                onChange={(e) => loadMonth(viewYear, Number(e.target.value))}
                className="rounded-xl border bg-slate-50 px-3 py-2 text-xs font-bold"
              >
                {FA_MONTHS.map((m, idx) => (
                  <option key={m} value={idx + 1}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                value={viewYear}
                disabled={loadingMonth}
                onChange={(e) => loadMonth(Number(e.target.value), viewMonth)}
                className="rounded-xl border bg-slate-50 px-3 py-2 text-xs font-bold"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {toFaDigits(y)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={loadingMonth}
                onClick={() => stepMonth(1)}
                className="rounded-xl border bg-white p-2 hover:bg-slate-50 disabled:opacity-50"
                title="ماه بعد"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* TOAST */}
      {toast && (
        <div
          className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-sm font-medium ${
            toast.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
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

      {/* ==================== TAB 1: FINALIZED SHIFTS ONLY ==================== */}
      {activeTab === "finalized" && (
        <section className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
            <div>
              <h2 className="text-lg font-black text-slate-900">
                شیفت‌های نهایی‌شده من — {FA_MONTHS[viewMonth - 1]} {toFaDigits(viewYear)}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                وضعیت برنامه بخش {data.person.unitName} در این ماه:{" "}
                <b className="text-slate-800">
                  {data.unitPeriodStatus
                    ? PERIOD_STATUS_LABELS[data.unitPeriodStatus] || data.unitPeriodStatus
                    : "هنوز برنامه‌ای برای این ماه منتشر نشده است"}
                </b>
              </p>
            </div>

            <div className="no-print flex flex-wrap gap-2">
              {data.publishedMonths.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-500">ماه‌های نهایی‌شده:</span>
                  {data.publishedMonths.slice(0, 4).map((pm) => {
                    const active = pm.jy === viewYear && pm.jm === viewMonth;
                    return (
                      <button
                        key={`${pm.jy}-${pm.jm}`}
                        type="button"
                        onClick={() => loadMonth(pm.jy, pm.jm)}
                        className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                          active
                            ? "bg-emerald-600 text-white"
                            : "bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                        }`}
                      >
                        {FA_MONTHS[pm.jm - 1]} {toFaDigits(pm.jy)}
                      </button>
                    );
                  })}
                </div>
              )}
              {data.finalizedShifts.length > 0 && (
                <>
                  <a
                    href={withFallbackToken("/api/export/schedule", fallbackToken)}
                    className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    Excel
                  </a>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1 rounded-xl border bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    چاپ
                  </button>
                </>
              )}
            </div>
          </div>

          {!data.isMonthFinalized ? (
            <div className="space-y-4 rounded-2xl border-2 border-dashed border-amber-300 bg-amber-50/50 p-6 text-center">
              <Clock className="mx-auto h-10 w-10 text-amber-600" />
              <div>
                <div className="text-base font-black text-amber-900">
                  برنامه شیفت {FA_MONTHS[viewMonth - 1]} {toFaDigits(viewYear)} هنوز نهایی و منتشر نشده است
                </div>
                <p className="mt-1 text-xs leading-6 text-amber-800">
                  جهت جلوگیری از سردرگمی، برنامه‌های پیش‌نویس نمایش داده نمی‌شوند. به محض انتشار یا قفل شدن برنامه توسط سرپرستار و دفتر پرستاری، شیفت‌های نهایی شما در این بخش ظاهر خواهند شد.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab("proposal")}
                  className="rounded-xl bg-teal-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-teal-700"
                >
                  ارسال پیشنهاد شیفت‌بندی {FA_MONTHS[viewMonth - 1]} {toFaDigits(viewYear)} به سرپرستار
                </button>
                {data.publishedMonths[0] && (
                  <button
                    type="button"
                    onClick={() =>
                      loadMonth(data.publishedMonths[0].jy, data.publishedMonths[0].jm)
                    }
                    className="rounded-xl border bg-white px-4 py-2.5 text-xs font-bold text-emerald-800 hover:bg-emerald-50"
                  >
                    مشاهده آخرین ماه نهایی‌شده ({FA_MONTHS[data.publishedMonths[0].jm - 1]}{" "}
                    {toFaDigits(data.publishedMonths[0].jy)})
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Monthly Finalized Stats (with Productivity Law Coefficients) */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border bg-slate-50 p-3">
                  <div className="text-xs text-slate-500">تعداد شیفت نهایی</div>
                  <div className="mt-1 text-2xl font-black text-teal-700">
                    {toFaDigits(finalizedStats.count)}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    خام: {toFaDigits(finalizedStats.hours)} س
                  </div>
                </div>
                <div className="rounded-xl border bg-slate-50 p-3">
                  <div className="text-xs text-slate-500">ساعات با ضریب / موظفی خالص</div>
                  <div className="mt-1 text-2xl font-black text-slate-900">
                    {toFaDigits(finalizedStats.effectiveHours)}{" "}
                    <span className="text-xs font-medium text-slate-500">
                      / {toFaDigits(data.person.netMonthlyRequiredHours)} س
                    </span>
                  </div>
                  <div className="text-[11px] font-bold text-teal-700">
                    {finalizedStats.diff > 0
                      ? `+${toFaDigits(finalizedStats.diff)} س اضافه‌کاری`
                      : `${toFaDigits(Math.abs(finalizedStats.diff))} س مانده موظفی`}
                  </div>
                </div>
                <div className="rounded-xl border bg-slate-50 p-3">
                  <div className="text-xs text-slate-500">تعداد شب‌کاری (×{toFaDigits(data.policy.nightCoefficient)})</div>
                  <div className="mt-1 text-2xl font-black text-indigo-700">
                    {toFaDigits(finalizedStats.nights)}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    تقلیل بهره‌وری: {toFaDigits(data.person.weeklyReductionHours)} س/هفته
                  </div>
                </div>
                <div className="rounded-xl border bg-slate-50 p-3">
                  <div className="text-xs text-slate-500">شیفت جمعه و تعطیل</div>
                  <div className="mt-1 text-2xl font-black text-rose-700">
                    {toFaDigits(finalizedStats.holidayShifts)}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    تحویل شیفت: {toFaDigits(data.policy.handoverMinutes)} دقیقه
                  </div>
                </div>
              </div>

              {/* Single-line vertical list of finalized shifts */}
              <div className="space-y-2">
                {data.finalizedShifts.length === 0 ? (
                  <p className="rounded-xl bg-slate-50 p-5 text-center text-xs text-slate-500">
                    در برنامه نهایی‌شده این ماه، شیفتی برای شما ثبت نشده است.
                  </p>
                ) : (
                  data.finalizedShifts.map((s) => {
                    const holiday = holidayMap.get(s.date);
                    const longLabel = formatJalaliLong(s.date);
                    const isHol = longLabel.startsWith("جمعه") || Boolean(holiday);
                    return (
                      <div
                        key={s.id}
                        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 ${
                          isHol ? "border-red-200 bg-red-50/40" : "border-slate-200 bg-white"
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span
                            className={`inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-xs font-black text-white ${
                              isHol ? "bg-red-600" : "bg-teal-600"
                            }`}
                          >
                            {formatJalali(s.date).split("/")[2]}
                          </span>
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5 text-sm font-black text-slate-900">
                              <span>{longLabel}</span>
                              {holiday && (
                                <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
                                  {holiday.title}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                              <span className="inline-flex items-center gap-1">
                                <Building2 className="h-3.5 w-3.5" />
                                {s.hospitalName} — بخش {s.unitName}
                              </span>
                              {!s.isPrimaryUnit && (
                                <span className="rounded-full bg-purple-100 px-2 py-0.5 text-[10px] font-bold text-purple-800">
                                  شیفت در بخش/بیمارستان دیگر
                                </span>
                              )}
                              {s.notes && <span>• {s.notes}</span>}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <span
                            className="rounded-xl px-3.5 py-1.5 text-xs font-black text-white shadow-xs"
                            style={{ background: s.shiftColor }}
                          >
                            {s.shiftName} ({toFaDigits(s.startTime)} تا {toFaDigits(s.endTime)})
                          </span>
                          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                            {s.periodStatus === "locked" ? "نهایی و قفل" : "نهایی و منتشر"}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}
        </section>
      )}

      {/* ==================== TAB 2: SHIFT PROPOSAL TO HEAD NURSE ==================== */}
      {activeTab === "proposal" && (
        <section className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
            <div>
              <h2 className="text-lg font-black text-slate-900">
                پیشنهاد شیفت‌بندی {FA_MONTHS[viewMonth - 1]} {toFaDigits(viewYear)} برای سرپرستار بخش{" "}
                {data.person.unitName}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                برای هر روزِ ماه شمسی شیفت پیشنهادی یا روز استراحت دلخواه خود را از لیست بازشو انتخاب کنید و برای سرپرستار بخش ارسال نمایید.
              </p>
            </div>
            {propStatusMeta && (
              <span className={`rounded-full border px-3 py-1 text-xs font-bold ${propStatusMeta.cls}`}>
                {propStatusMeta.label}
              </span>
            )}
          </div>

          {data.proposal?.reviewNote && (
            <div className="flex items-start gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-xs font-medium text-teal-900">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
              <div>
                <b>پاسخ سرپرستار بخش:</b> {data.proposal.reviewNote}
                {data.proposal.reviewedAt && (
                  <span className="mr-2 text-[11px] text-teal-700">
                    ({formatJalaliDateTime(data.proposal.reviewedAt)})
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Live summary of nurse's own proposal */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-slate-50 px-4 py-3 text-xs">
            <div className="flex flex-wrap gap-4">
              <span>
                شیفت‌های پیشنهادی: <b>{toFaDigits(proposalStats.shiftCount)} شیفت</b>
              </span>
              <span>
                ساعات پیشنهادی:{" "}
                <b className="text-teal-800">
                  {toFaDigits(proposalStats.hours)} /{" "}
                  {toFaDigits(data.person.requiredHoursMonthly)} ساعت
                </b>
              </span>
              <span>
                شب‌کاری پیشنهادی: <b className="text-indigo-700">{toFaDigits(proposalStats.nights)}</b>
              </span>
              <span>
                روزهای استراحت درخواستی: <b>{toFaDigits(proposalStats.restCount)} روز</b>
              </span>
            </div>
            <button
              type="button"
              onClick={() => setDraftEntries({})}
              className="rounded-lg border bg-white px-3 py-1 text-xs text-slate-600 hover:bg-slate-100"
            >
              پاک کردن همه انتخاب‌ها
            </button>
          </div>

          {/* Single-line vertical Jalali calendar with SELECTBOX per day */}
          <div className="space-y-2">
            {monthDays.map((d) => {
              const ds = toDateOnly(d);
              const longLabel = formatJalaliLong(ds);
              const dayNum = formatJalali(ds).split("/")[2];
              const holiday = holidayMap.get(ds);
              const isHol = longLabel.startsWith("جمعه") || Boolean(holiday);
              const entry = draftEntries[ds];
              const selectVal =
                entry?.mode === "rest"
                  ? "rest"
                  : entry?.mode === "shift" && entry.shiftTypeId
                    ? String(entry.shiftTypeId)
                    : "";
              const chosenShift =
                entry?.mode === "shift" && entry.shiftTypeId
                  ? shiftMap.get(entry.shiftTypeId)
                  : null;

              return (
                <div
                  key={ds}
                  className={`flex flex-col gap-2 rounded-xl border p-2.5 sm:flex-row sm:items-center sm:justify-between ${
                    isHol ? "border-red-200 bg-red-50/40" : "border-slate-200 bg-white"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-xs font-black text-white ${
                        isHol ? "bg-red-600" : "bg-teal-600"
                      }`}
                    >
                      {dayNum}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-slate-900">
                      <span>{longLabel}</span>
                      {holiday && (
                        <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
                          {holiday.title}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      aria-label={`پیشنهاد شیفت ${formatJalali(ds)}`}
                      value={selectVal}
                      onChange={(e) => setDayProposalValue(ds, e.target.value)}
                      style={
                        chosenShift
                          ? {
                              borderColor: chosenShift.color,
                              backgroundColor: `${chosenShift.color}18`,
                            }
                          : entry?.mode === "rest"
                            ? { borderColor: "#f59e0b", backgroundColor: "#fffbeb" }
                            : undefined
                      }
                      className="min-w-52 rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-xs font-bold focus:border-teal-600 focus:outline-none"
                    >
                      <option value="">— بدون ترجیح —</option>
                      <option value="rest">ترجیحاً استراحت (آف)</option>
                      {nurseAllowedShifts.map((s) => (
                        <option key={s.id} value={String(s.id)}>
                          {s.name} ({toFaDigits(s.startTime)} تا {toFaDigits(s.endTime)})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              );
            })}
          </div>

          {/* General Note + Submit to Head Nurse */}
          <div className="space-y-3 border-t pt-4">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">
                توضیحات کلی برای سرپرستار بخش {data.person.unitName} (اختیاری)
              </label>
              <textarea
                value={proposalNote}
                onChange={(e) => setProposalNote(e.target.value)}
                rows={2}
                placeholder="مثلاً در هفته دوم ماه امکان شیفت شب ندارم یا ترجیح می‌دهم شیفت‌های عصر بیشتر باشد..."
                className="w-full rounded-xl border px-3 py-2 text-sm"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={savingProposal}
                onClick={() => saveProposal("draft")}
                className="rounded-xl border bg-white px-5 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                ذخیره موقت (پیش‌نویس)
              </button>
              <button
                type="button"
                disabled={savingProposal}
                onClick={() => saveProposal("submitted")}
                className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-6 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-teal-700 disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                {savingProposal
                  ? "در حال ارسال..."
                  : `ارسال پیشنهاد شیفت‌بندی به سرپرستار بخش ${data.person.unitName}`}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* ==================== TAB 3: LEAVE / SWAP / SHIFT CHANGE REQUESTS ==================== */}
      {activeTab === "requests" && (
        <div className="space-y-5">
          {/* Transparent Annual Leave Usage vs Configured Law Ceiling */}
          <div className="grid gap-3 rounded-2xl border border-teal-200 bg-teal-50/50 p-4 text-xs sm:grid-cols-3">
            <div>
              <div className="text-slate-600">
                مرخصی استحقاقی تأییدشده سال {toFaDigits(data.annualLeaveSummary.jalaliYear)} (ثبت‌های سامانه)
              </div>
              <div className="mt-1 text-base font-black text-teal-900">
                {toFaDigits(data.annualLeaveSummary.approvedEarnedDays)} از سقف{" "}
                {toFaDigits(data.annualLeaveSummary.annualEarnedCeiling)} روز
              </div>
              {data.annualLeaveSummary.specialWardExtraDays > 0 && (
                <div className="text-[11px] text-purple-800">
                  شامل {toFaDigits(data.annualLeaveSummary.specialWardExtraDays)} روز اضافه بخش ویژه (ماده ۳)
                </div>
              )}
            </div>
            <div>
              <div className="text-slate-600">مرخصی اضطراری خانواده (ماده ۷۴)</div>
              <div className="mt-1 text-base font-black text-sky-900">
                {toFaDigits(data.annualLeaveSummary.approvedEmergencyDays)} از سقف{" "}
                {toFaDigits(data.annualLeaveSummary.emergencyCeiling)} روز
              </div>
              <div className="text-[11px] text-slate-500">
                مرخصی استعلاجی تأییدشده امسال: {toFaDigits(data.annualLeaveSummary.approvedSickDays)} روز
              </div>
            </div>
            <div className="space-y-0.5 text-[11px] leading-5 text-slate-600">
              <div>
                • سقف مرخصی ساعتی در هر شیفت: <b>{toFaDigits(data.policy.maxHourlyLeaveHoursPerShift)} ساعت</b> (ماده ۷۶)
              </div>
              {data.policy.excludeOfficialHolidaysFromLeave && (
                <div>• جمعه‌ها و تعطیلات رسمی در مرخصی استحقاقی کسر نمی‌شود (ماده ۷۷)</div>
              )}
              <div>
                • استعلاجی بیش از <b>{toFaDigits(data.policy.sickLeaveMedicalCouncilThresholdDays)} روز</b> نیازمند شورای پزشکی است (ماده ۷۹)
              </div>
            </div>
          </div>

          <form
            onSubmit={submitRequest}
            className="space-y-4 rounded-2xl bg-white p-5 shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
              <div>
                <h2 className="text-base font-black text-slate-900">
                  ثبت درخواست مرخصی، جابه‌جایی یا تغییر شیفت
                </h2>
                <p className="text-xs text-slate-500">
                  درخواست شما پس از ثبت به <b>دفتر پرستاری بیمارستان</b> ارسال می‌شود و پس از تأیید به‌صورت خودکار روی برنامه شیفت اعمال می‌گردد.
                </p>
              </div>
            </div>

            <div className="grid items-end gap-3 md:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">نوع درخواست *</label>
                <select
                  value={reqType}
                  onChange={(e) => setReqType(e.target.value)}
                  className="w-full rounded-xl border bg-white px-3 py-2 text-sm font-bold"
                >
                  <option value="leave">مرخصی (استحقاقی، استعلاجی، ...)</option>
                  <option value="swap">جابه‌جایی شیفت با همکار</option>
                  <option value="shift_change">تغییر نوع شیفت در روز مشخص</option>
                  <option value="no_assign">عدم تخصیص در روز مشخص</option>
                </select>
              </div>

              {reqType === "leave" ? (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-600">نوع مرخصی</label>
                    <select
                      value={leaveSubtype}
                      onChange={(e) => setLeaveSubtype(e.target.value)}
                      className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
                    >
                      {LEAVE_SUBTYPES.map((lt) => (
                        <option key={lt} value={lt}>
                          {lt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <JalaliDatePicker
                    name="nurseLeaveStart"
                    label={leaveSubtype.includes("ساعتی") ? "تاریخ شیفت (شمسی)" : "از تاریخ (شمسی)"}
                    placeholder="تاریخ شروع مرخصی"
                    value={startDate}
                    onChange={setStartDate}
                    required
                  />
                  {leaveSubtype.includes("ساعتی") ? (
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-600">
                        تعداد ساعت (حداکثر {toFaDigits(data.policy.maxHourlyLeaveHoursPerShift)} س) *
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min={0.5}
                        max={data.policy.maxHourlyLeaveHoursPerShift}
                        value={hourlyLeaveHours}
                        onChange={(e) => setHourlyLeaveHours(e.target.value)}
                        required
                        className="w-full rounded-xl border px-3 py-2 text-sm font-bold"
                      />
                    </div>
                  ) : (
                    <JalaliDatePicker
                      name="nurseLeaveEnd"
                      label="تا تاریخ (شمسی)"
                      placeholder="تاریخ پایان مرخصی"
                      value={endDate}
                      onChange={setEndDate}
                      required
                    />
                  )}
                </>
              ) : (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-600">
                      عنوان درخواست *
                    </label>
                    <input
                      value={reqTitle}
                      onChange={(e) => setReqTitle(e.target.value)}
                      required
                      placeholder="مثلاً جابه‌جایی شیفت عصر"
                      className="w-full rounded-xl border px-3 py-2 text-sm"
                    />
                  </div>
                  <JalaliDatePicker
                    name="nurseTargetDate"
                    label="تاریخ مورد نظر (شمسی)"
                    placeholder="انتخاب تاریخ شمسی"
                    value={targetDate}
                    onChange={setTargetDate}
                    required
                  />
                  {reqType === "swap" && (
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-600">
                        همکار جایگزین در بخش *
                      </label>
                      <select
                        value={replacementId}
                        onChange={(e) => setReplacementId(e.target.value)}
                        required
                        className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
                      >
                        <option value="">انتخاب همکار جایگزین</option>
                        {data.coworkers.map((c) => (
                          <option key={c.id} value={String(c.id)}>
                            {c.name} ({c.personnelCode})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  {reqType === "shift_change" && (
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-600">
                        نوع شیفت درخواستی *
                      </label>
                      <select
                        value={requestedShiftId}
                        onChange={(e) => setRequestedShiftId(e.target.value)}
                        required
                        className="w-full rounded-xl border bg-white px-3 py-2 text-sm font-bold"
                      >
                        {nurseAllowedShifts.map((s) => (
                          <option key={s.id} value={String(s.id)}>
                            {s.name} ({toFaDigits(s.startTime)} تا {toFaDigits(s.endTime)})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </>
              )}

              {reqType === "leave" && (
                <div className="md:col-span-2">
                  <label className="mb-1 block text-xs text-slate-600">
                    عنوان دلخواه (اختیاری — پیش‌فرض: {leaveSubtype})
                  </label>
                  <input
                    value={reqTitle}
                    onChange={(e) => setReqTitle(e.target.value)}
                    placeholder={`مثلاً ${leaveSubtype} ۲ روزه`}
                    className="w-full rounded-xl border px-3 py-2 text-sm"
                  />
                </div>
              )}

              <div className={reqType === "leave" ? "md:col-span-2" : "md:col-span-4"}>
                <label className="mb-1 block text-xs text-slate-600">توضیحات برای دفتر پرستاری</label>
                <input
                  value={reqDesc}
                  onChange={(e) => setReqDesc(e.target.value)}
                  placeholder="توضیحات تکمیلی درخواست..."
                  className="w-full rounded-xl border px-3 py-2 text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submittingReq}
              className="w-full rounded-xl bg-teal-600 py-2.5 text-sm font-bold text-white hover:bg-teal-700 disabled:opacity-50"
            >
              {submittingReq
                ? "در حال ارسال..."
                : "ثبت درخواست و ارسال به دفتر پرستاری بیمارستان"}
            </button>
          </form>

          {/* Personal Requests History */}
          <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="font-black text-slate-900">
              سوابق و وضعیت درخواست‌های من ({toFaDigits(data.requests.length)})
            </h2>
            {data.requests.length === 0 ? (
              <p className="rounded-xl bg-slate-50 p-6 text-center text-xs text-slate-400">
                هنوز درخواستی ثبت نکرده‌اید.
              </p>
            ) : (
              <div className="space-y-2.5">
                {data.requests.map((r) => {
                  const st = requestStatusMeta(r.status);
                  const isPending = r.status === "pending_nursing" || r.status === "pending";
                  const rep = r.replacementPersonnelId
                    ? coworkerMap.get(r.replacementPersonnelId)
                    : null;
                  const reqShift = r.requestedShiftTypeId
                    ? shiftMap.get(r.requestedShiftTypeId)
                    : null;

                  return (
                    <div key={r.id} className="space-y-2 rounded-xl border bg-slate-50/50 p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-900">{r.title}</span>
                        <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-bold text-teal-800">
                          {REQUEST_TYPE_LABELS[r.type] || r.type}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${st.cls}`}
                        >
                          {st.label}
                        </span>
                        <span className="mr-auto text-[11px] text-slate-400">
                          ثبت: {formatJalaliDateTime(r.createdAt)}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-3 text-xs text-slate-600">
                        {r.leaveSubtype && (
                          <span className="rounded bg-slate-200/80 px-1.5 py-0.5 font-bold text-slate-700">
                            {r.leaveSubtype}
                          </span>
                        )}
                        {r.hourlyLeaveHours ? (
                          <span className="rounded bg-sky-100 px-1.5 py-0.5 font-bold text-sky-900">
                            مدت: {toFaDigits(r.hourlyLeaveHours)} ساعت
                          </span>
                        ) : null}
                        {r.startDate && <span>از تاریخ: <b>{formatJalali(r.startDate)}</b></span>}
                        {r.endDate && <span>تا تاریخ: <b>{formatJalali(r.endDate)}</b></span>}
                        {r.targetDate && <span>تاریخ مشخص: <b>{formatJalali(r.targetDate)}</b></span>}
                        {rep && <span>جایگزین: <b>{rep.name}</b></span>}
                        {reqShift && <span>شیفت درخواستی: <b>{reqShift.name}</b></span>}
                      </div>

                      {r.description && <p className="text-xs text-slate-600">{r.description}</p>}

                      {r.reviewNote && (
                        <div className="rounded-lg bg-white px-3 py-1.5 text-xs text-slate-600 border">
                          <b>نظر دفتر پرستاری:</b> {r.reviewNote}
                        </div>
                      )}

                      {r.status === "approved" && r.appliedSummary && (
                        <div className="flex items-start gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                          <span>{r.appliedSummary}</span>
                        </div>
                      )}

                      {isPending && (
                        <div className="flex justify-end">
                          <button
                            type="button"
                            disabled={cancellingId === r.id}
                            onClick={() => cancelRequest(r.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            {cancellingId === r.id ? "در حال لغو..." : "لغو درخواست"}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Lock,
  Megaphone,
  Printer,
  ShieldAlert,
  Users,
  X,
} from "lucide-react";
import type { OversightDashboardData } from "@/lib/oversight-queries";
import { FA_MONTHS, formatJalaliDateTime, formatJalaliLong, toFaDigits } from "@/lib/jalali";
import { callAction } from "@/components/action-form";
import {
  getFallbackSession,
  useFallbackToken,
  withFallbackToken,
} from "@/components/session-sync";

const STATUS_META: Record<string, { label: string; cls: string }> = {
  draft: { label: "پیش‌نویس", cls: "bg-slate-100 text-slate-700" },
  review: { label: "در بررسی دفتر پرستاری", cls: "bg-amber-100 text-amber-900" },
  approved: { label: "تأییدشده", cls: "bg-sky-100 text-sky-900" },
  published: { label: "نهایی و منتشرشده", cls: "bg-emerald-100 text-emerald-800" },
  locked: { label: "نهایی و قفل‌شده", cls: "bg-purple-100 text-purple-900" },
};

export default function HospitalDirectorWorkbench({
  initialData,
  isHospitalLocked,
  canApprove,
  canPublish,
}: {
  initialData: OversightDashboardData;
  isHospitalLocked: boolean;
  canApprove: boolean;
  canPublish: boolean;
}) {
  const [data, setData] = useState<OversightDashboardData>(initialData);
  const [viewYear, setViewYear] = useState(initialData.jy);
  const [viewMonth, setViewMonth] = useState(initialData.jm);
  const [hospitalId, setHospitalId] = useState<number>(
    initialData.hospitals[0]?.hospitalId || initialData.allHospitalOptions[0]?.id || 1
  );
  const [loading, setLoading] = useState(false);
  const [busyPeriodId, setBusyPeriodId] = useState<number | null>(null);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Directive modal
  const [directiveModal, setDirectiveModal] = useState<{
    unitId: number | null;
    unitName: string | null;
  } | null>(null);
  const [dirSubject, setDirSubject] = useState("");
  const [dirBody, setDirBody] = useState("");
  const [sendingDir, setSendingDir] = useState(false);

  const fallbackToken = useFallbackToken();

  const currentHospital = data.hospitals[0] || null;
  const years = useMemo(() => {
    const arr: number[] = [];
    for (let y = 1410; y >= 1403; y--) arr.push(y);
    return arr;
  }, []);

  async function reload(nextJy: number, nextJm: number, nextHospitalId: number) {
    setLoading(true);
    setToast(null);
    try {
      const params = new URLSearchParams({
        jy: String(nextJy),
        jm: String(nextJm),
        hospitalId: String(nextHospitalId),
      });
      const url = withFallbackToken(`/api/oversight-data?${params.toString()}`, getFallbackSession());
      const res = await fetch(url, { credentials: "include", cache: "no-store" });
      const json = await res.json();
      if (res.ok && json.ok && json.data) {
        setData(json.data as OversightDashboardData);
        setViewYear(nextJy);
        setViewMonth(nextJm);
        setHospitalId(nextHospitalId);
      } else {
        setToast({ type: "err", text: json.error || "خطا در بارگذاری کارتابل بیمارستان" });
      }
    } catch {
      setToast({ type: "err", text: "خطا در ارتباط با سرور" });
    }
    setLoading(false);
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
    reload(jy, jm, hospitalId);
  }

  async function handlePeriodStatus(periodId: number, status: string) {
    setBusyPeriodId(periodId);
    setToast(null);
    const res = await callAction("period.status", { id: periodId, status });
    setBusyPeriodId(null);
    if (!res.ok) {
      setToast({ type: "err", text: res.error || "خطا در تغییر وضعیت برنامه" });
      return;
    }
    setToast({ type: "ok", text: res.message || "وضعیت برنامه بخش به‌روزرسانی شد" });
    await reload(viewYear, viewMonth, hospitalId);
  }

  async function handleSendDirective(e: React.FormEvent) {
    e.preventDefault();
    if (!dirBody.trim() || !currentHospital) return;
    setSendingDir(true);
    setToast(null);
    const res = await callAction("oversight.sendDirective", {
      hospitalId: currentHospital.hospitalId,
      unitId: directiveModal?.unitId || null,
      subject: dirSubject.trim() || "دستور رئیس بیمارستان",
      body: dirBody.trim(),
    });
    setSendingDir(false);
    if (!res.ok) {
      setToast({ type: "err", text: res.error || "خطا در ارسال دستور" });
      return;
    }
    setDirSubject("");
    setDirBody("");
    setDirectiveModal(null);
    setToast({ type: "ok", text: res.message || "دستور مدیریتی ارسال شد" });
  }

  const exportHref = withFallbackToken(
    `/api/export/deputy-report?jy=${viewYear}&jm=${viewMonth}&hospitalId=${hospitalId}`,
    fallbackToken
  );

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-teal-700 text-white shadow-sm">
              <Building2 className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-black text-slate-900 sm:text-2xl">
                  کارتابل رئیس بیمارستان — {currentHospital?.hospitalName || "بیمارستان"}
                </h1>
                {isHospitalLocked && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-3 py-1 text-xs font-bold text-teal-800">
                    <Lock className="h-3.5 w-3.5" />
                    بیمارستان تحت مدیریت شما
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                پایش وضعیت شیفت‌بندی تمام بخش‌ها، کمبود نیرو، اضافه‌کاری و رعایت آیین‌نامه ارتقای بهره‌وری —{" "}
                {FA_MONTHS[viewMonth - 1]} {toFaDigits(viewYear)}
              </p>
            </div>
          </div>

          {/* Month & Hospital Controls */}
          <div className="no-print flex flex-wrap items-center gap-2">
            {!isHospitalLocked && data.allHospitalOptions.length > 1 && (
              <select
                value={hospitalId}
                disabled={loading}
                onChange={(e) => reload(viewYear, viewMonth, Number(e.target.value))}
                className="rounded-xl border bg-slate-50 px-3 py-2 text-xs font-bold"
              >
                {data.allHospitalOptions.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              disabled={loading}
              onClick={() => stepMonth(-1)}
              className="rounded-xl border bg-white p-2 hover:bg-slate-50"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <select
              value={viewMonth}
              disabled={loading}
              onChange={(e) => reload(viewYear, Number(e.target.value), hospitalId)}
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
              disabled={loading}
              onChange={(e) => reload(Number(e.target.value), viewMonth, hospitalId)}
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
              disabled={loading}
              onClick={() => stepMonth(1)}
              className="rounded-xl border bg-white p-2 hover:bg-slate-50"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setDirectiveModal({ unitId: null, unitName: null })}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-700"
            >
              <Megaphone className="h-3.5 w-3.5" />
              ارسال دستور به بخش‌ها
            </button>
            <a
              href={exportHref}
              className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Excel
            </a>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 rounded-xl border bg-white px-3 py-2 text-xs font-bold text-slate-700"
            >
              <Printer className="h-3.5 w-3.5" />
              چاپ
            </button>
          </div>
        </div>
      </div>

      {toast && (
        <div
          className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-sm font-medium ${
            toast.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} className="rounded p-1">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* EXECUTIVE KPI CARDS */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">پرسنل فعال بیمارستان</div>
          <div className="mt-1 text-3xl font-black text-teal-700">
            {toFaDigits(data.totals.activeStaffCount)}
          </div>
          <div className="text-[11px] text-slate-400">
            در {toFaDigits(data.totals.unitsCount)} بخش فعال
          </div>
        </div>

        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">وضعیت برنامه‌های ماه</div>
          <div className="mt-1 text-2xl font-black text-emerald-700">
            {toFaDigits(data.totals.finalizedPlansCount)}{" "}
            <span className="text-xs font-normal text-slate-500">
              / {toFaDigits(data.totals.unitsCount)} نهایی
            </span>
          </div>
          <div className="text-[11px] text-amber-700">
            {toFaDigits(data.totals.unfinalizedPlansCount)} بخش تأیید/منتشرنشده
          </div>
        </div>

        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">روزهای کمبود نیرو</div>
          <div
            className={`mt-1 text-3xl font-black ${
              data.totals.shortageDaysCount > 0 ? "text-red-600" : "text-emerald-700"
            }`}
          >
            {toFaDigits(data.totals.shortageDaysCount)}
          </div>
          <div className="text-[11px] text-slate-400">در مجموع بخش‌های ماه</div>
        </div>

        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">جمع کل ساعات (با ضریب)</div>
          <div className="mt-1 text-2xl font-black text-slate-900">
            {toFaDigits(data.totals.totalEffectiveHours)} س
          </div>
          <div className="text-[11px] text-slate-400">
            خام: {toFaDigits(data.totals.totalRawHours)} س • موظفی:{" "}
            {toFaDigits(data.totals.totalNetRequiredHours)} س
          </div>
        </div>

        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">اضافه‌کاری کل بیمارستان</div>
          <div className="mt-1 text-2xl font-black text-indigo-700">
            +{toFaDigits(data.totals.totalOvertimeHours)} س
          </div>
          <div
            className={`text-[11px] font-bold ${
              data.totals.overLimitStaffCount > 0 ? "text-red-600" : "text-emerald-700"
            }`}
          >
            {toFaDigits(data.totals.overLimitStaffCount)} نفر بالای سقف{" "}
            {toFaDigits(data.policy.maxMonthlyOvertimeHours)} س
          </div>
        </div>

        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">درخواست در انتظار / استثنا</div>
          <div className="mt-1 text-2xl font-black text-amber-700">
            {toFaDigits(data.totals.pendingRequestsCount)}
          </div>
          <div className="text-[11px] text-slate-500">
            استثنای ثبت‌شده: {toFaDigits(data.totals.overrideCount)} • چندبیمارستانی:{" "}
            {toFaDigits(data.totals.dualHospitalStaffCount)}
          </div>
        </div>
      </div>

      {/* ALL UNITS STATUS & TOTALS TABLE */}
      {currentHospital && (
        <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-black text-slate-900">
                جدول وضعیت شیفت‌بندی و کارکرد بخش‌های {currentHospital.hospitalName}
              </h2>
              <p className="text-xs text-slate-500">
                تأیید، انتشار یا قفل نهایی برنامه‌های هر بخش و مشاهده جمع کل بیمارستان با اعمال قوانین آیین‌نامه ارتقای بهره‌وری
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-xs">
              <thead>
                <tr className="border-b bg-slate-50 text-right text-slate-600">
                  <th className="p-2.5">بخش / سرپرستار</th>
                  <th className="p-2.5 text-center">پرسنل</th>
                  <th className="p-2.5 text-center">وضعیت برنامه ماه</th>
                  <th className="p-2.5 text-center">شیفت (ص/ع/ش/ت)</th>
                  <th className="p-2.5 text-center">کمبود نیرو</th>
                  <th className="bg-teal-50/70 p-2.5 text-center font-black text-teal-900">
                    جمع کل (با ضریب / موظفی / اضافه‌کار)
                  </th>
                  <th className="no-print p-2.5 text-center">اقدامات رئیس بیمارستان</th>
                </tr>
              </thead>
              <tbody>
                {currentHospital.units.map((u) => {
                  const stMeta = u.periodStatus
                    ? STATUS_META[u.periodStatus] || {
                        label: u.periodStatus,
                        cls: "bg-slate-100 text-slate-700",
                      }
                    : { label: "برنامه ایجاد نشده", cls: "bg-red-50 text-red-700" };
                  const isBusy = u.periodId !== null && busyPeriodId === u.periodId;

                  return (
                    <tr key={u.unitId} className="border-t hover:bg-slate-50/50">
                      <td className="p-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-slate-900">{u.unitName}</span>
                          {u.isSpecialWard && (
                            <span className="rounded-full bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold text-purple-800">
                              ماده ۳
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {u.managerName || "سرپرستار تعیین‌نشده"} • صعوبت{" "}
                          {toFaDigits(u.hardshipReductionHours)} س/هفته
                        </div>
                      </td>

                      <td className="p-2.5 text-center font-bold">
                        {toFaDigits(u.activeStaffCount)} نفر
                      </td>

                      <td className="p-2.5 text-center">
                        <span className={`inline-block rounded-full px-2.5 py-1 text-[11px] font-bold ${stMeta.cls}`}>
                          {stMeta.label}
                        </span>
                      </td>

                      <td className="p-2.5 text-center">
                        <div className="font-bold text-slate-800">
                          {toFaDigits(u.totalShifts)} شیفت
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {toFaDigits(u.morningShifts)}/{toFaDigits(u.eveningShifts)}/
                          {toFaDigits(u.nightShifts)}/{toFaDigits(u.holidayShifts)}
                        </div>
                      </td>

                      <td className="p-2.5 text-center">
                        {u.shortageDaysCount > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 font-bold text-red-700">
                            <AlertTriangle className="h-3 w-3" />
                            {toFaDigits(u.shortageDaysCount)} روز
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" />
                            تأمین
                          </span>
                        )}
                      </td>

                      <td className="bg-teal-50/40 p-2.5 text-center">
                        <div className="font-black text-teal-900">
                          {toFaDigits(u.totalEffectiveHours)} س (خام {toFaDigits(u.totalRawHours)})
                        </div>
                        <div className="text-[10px] text-slate-500">
                          موظفی: {toFaDigits(u.totalNetRequiredHours)} س •{" "}
                          <span className="font-bold text-emerald-700">
                            +{toFaDigits(u.totalOvertimeHours)} اضافه‌کار
                          </span>
                        </div>
                        {u.overLimitStaffCount > 0 && (
                          <div className="mt-0.5 text-[10px] font-bold text-red-600">
                            {toFaDigits(u.overLimitStaffCount)} نفر بالای سقف قانون
                          </div>
                        )}
                      </td>

                      <td className="no-print p-2.5">
                        <div className="flex flex-wrap items-center justify-center gap-1">
                          <Link
                            href={withFallbackToken(
                              u.periodId
                                ? `/schedule?period=${u.periodId}`
                                : `/schedule?unit=${u.unitId}`,
                              fallbackToken
                            )}
                            prefetch={false}
                            className="rounded-lg border bg-white px-2.5 py-1 font-bold text-slate-700 hover:bg-slate-100"
                          >
                            مشاهده جدول
                          </Link>
                          {u.periodId && canApprove && u.periodStatus !== "approved" && u.periodStatus !== "published" && u.periodStatus !== "locked" && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handlePeriodStatus(u.periodId!, "approved")}
                              className="rounded-lg bg-sky-600 px-2.5 py-1 font-bold text-white hover:bg-sky-700 disabled:opacity-50"
                            >
                              تأیید
                            </button>
                          )}
                          {u.periodId && canPublish && u.periodStatus !== "published" && u.periodStatus !== "locked" && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handlePeriodStatus(u.periodId!, "published")}
                              className="rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              انتشار
                            </button>
                          )}
                          {u.periodId && canPublish && u.periodStatus === "published" && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handlePeriodStatus(u.periodId!, "locked")}
                              className="rounded-lg bg-purple-700 px-2.5 py-1 font-bold text-white hover:bg-purple-800 disabled:opacity-50"
                            >
                              قفل
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setDirectiveModal({ unitId: u.unitId, unitName: u.unitName })
                            }
                            className="rounded-lg border border-teal-200 bg-teal-50 px-2 py-1 font-bold text-teal-800 hover:bg-teal-100"
                          >
                            تذکر
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-teal-400 bg-teal-900 font-black text-white">
                  <td className="p-2.5">جمع کل بیمارستان {currentHospital.hospitalName}</td>
                  <td className="p-2.5 text-center">
                    {toFaDigits(currentHospital.activeStaffCount)} نفر
                  </td>
                  <td className="p-2.5 text-center">
                    {toFaDigits(currentHospital.finalizedPlansCount)} نهایی /{" "}
                    {toFaDigits(currentHospital.unfinalizedPlansCount)} باز
                  </td>
                  <td className="p-2.5 text-center">
                    {toFaDigits(currentHospital.totalShifts)} شیفت
                  </td>
                  <td className="p-2.5 text-center">
                    {toFaDigits(currentHospital.shortageDaysCount)} روز کمبود
                  </td>
                  <td className="bg-teal-950 p-2.5 text-center text-emerald-300">
                    {toFaDigits(currentHospital.totalEffectiveHours)} س • موظفی{" "}
                    {toFaDigits(currentHospital.totalNetRequiredHours)} • +
                    {toFaDigits(currentHospital.totalOvertimeHours)} اضافه‌کار
                  </td>
                  <td className="no-print p-2.5 text-center text-teal-200">—</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}

      {/* ALERTS & CROSS-HOSPITAL STAFF ROW */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Compliance & Overtime Alerts */}
        <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 border-b pb-3">
            <ShieldAlert className="h-5 w-5 text-red-600" />
            <h2 className="font-black text-slate-900">
              هشدارهای عبور از سقف آیین‌نامه ({toFaDigits(data.complianceAlerts.length)})
            </h2>
          </div>
          {data.complianceAlerts.length === 0 ? (
            <p className="rounded-xl bg-emerald-50 p-4 text-xs font-bold text-emerald-800">
              تمام پرسنل این بیمارستان در محدوده مجاز سقف اضافه‌کاری (
              {toFaDigits(data.policy.maxMonthlyOvertimeHours)} ساعت) و سقف شب‌کاری هستند.
            </p>
          ) : (
            <div className="space-y-2">
              {data.complianceAlerts.map((a) => (
                <div
                  key={a.personnelId}
                  className="rounded-xl border border-red-200 bg-red-50/50 p-3 text-xs"
                >
                  <div className="flex items-center justify-between font-bold text-slate-900">
                    <span>
                      {a.fullName} ({a.unitName})
                    </span>
                    <span className="text-red-700">
                      +{toFaDigits(a.overtimeHours)} س اضافه‌کار
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-600">
                    با ضریب: {toFaDigits(a.effectiveHours)} س • موظفی: {toFaDigits(a.netRequiredHours)} س •
                    شب‌کاری: {toFaDigits(a.nightsCount)}/{toFaDigits(a.maxNightLimit)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Staff Working Across Multiple Units / Hospitals */}
        <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 border-b pb-3">
            <Users className="h-5 w-5 text-purple-700" />
            <h2 className="font-black text-slate-900">
              پرسنل دارای شیفت در چند بخش یا بیمارستان دیگر ({toFaDigits(data.dualEmployment.length)})
            </h2>
          </div>
          {data.dualEmployment.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500">
              در این ماه موردی از اشتغال هم‌زمان چندبخشی یا چندبیمارستانی ثبت نشده است.
            </p>
          ) : (
            <div className="space-y-2">
              {data.dualEmployment.map((d) => (
                <div key={d.personnelId} className="rounded-xl border bg-purple-50/40 p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-1 font-bold">
                    <span className="text-slate-900">
                      {d.fullName} ({d.primaryUnitName})
                    </span>
                    <span className="rounded-full bg-purple-100 px-2 py-0.5 text-[10px] text-purple-900">
                      {toFaDigits(d.hospitalCount)} بیمارستان / {toFaDigits(d.unitCount)} بخش
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1.5 text-[11px] text-slate-600">
                    {d.locations.map((loc) => (
                      <span
                        key={`${loc.hospitalId}-${loc.unitId}`}
                        className="rounded border bg-white px-2 py-0.5"
                      >
                        {loc.hospitalName} — {loc.unitName}: {toFaDigits(loc.shiftCount)} شیفت
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* AUDITED EXCEPTIONS */}
      {data.auditedOverrides.length > 0 && (
        <section className="space-y-2.5 rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="font-black text-slate-900">
            استثناهای ثبت‌شده در برنامه شیفت این ماه ({toFaDigits(data.auditedOverrides.length)})
          </h2>
          <div className="grid gap-2 md:grid-cols-2">
            {data.auditedOverrides.map((ov) => (
              <div key={ov.id} className="rounded-xl border bg-amber-50/50 p-3 text-xs">
                <div className="font-bold text-slate-900">
                  {ov.personnelName} ({ov.unitName}) —{" "}
                  {ov.date ? formatJalaliLong(ov.date) : ""}
                </div>
                <div className="mt-0.5 text-amber-900">{ov.reason}</div>
                <div className="mt-0.5 text-[10px] text-slate-500">
                  ثبت‌کننده: {ov.actorName} • {formatJalaliDateTime(ov.createdAt)}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* DIRECTIVE MODAL */}
      {directiveModal && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-900/50 p-4"
          onClick={() => setDirectiveModal(null)}
        >
          <form
            onSubmit={handleSendDirective}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b pb-3">
              <div className="font-black text-slate-900">
                {directiveModal.unitName
                  ? `ارسال تذکر / دستور به بخش ${directiveModal.unitName}`
                  : `ارسال دستور به همه بخش‌های ${currentHospital?.hospitalName || ""}`}
              </div>
              <button
                type="button"
                onClick={() => setDirectiveModal(null)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              value={dirSubject}
              onChange={(e) => setDirSubject(e.target.value)}
              required
              placeholder="موضوع دستور (مثلاً رفع کمبود شیفت شب اورژانس)"
              className="w-full rounded-xl border px-3 py-2 text-sm"
            />
            <textarea
              value={dirBody}
              onChange={(e) => setDirBody(e.target.value)}
              required
              rows={4}
              placeholder="متن دستور یا تذکر مدیریتی..."
              className="w-full rounded-xl border px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2 border-t pt-3">
              <button
                type="button"
                onClick={() => setDirectiveModal(null)}
                className="rounded-xl border px-4 py-2 text-xs font-bold text-slate-600"
              >
                انصراف
              </button>
              <button
                type="submit"
                disabled={sendingDir}
                className="rounded-xl bg-teal-600 px-5 py-2 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50"
              >
                {sendingDir ? "در حال ارسال..." : "ارسال دستور"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

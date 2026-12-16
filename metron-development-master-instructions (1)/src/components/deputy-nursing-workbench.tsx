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
  Landmark,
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
  review: { label: "در بررسی", cls: "bg-amber-100 text-amber-900" },
  approved: { label: "تأییدشده", cls: "bg-sky-100 text-sky-900" },
  published: { label: "منتشرشده", cls: "bg-emerald-100 text-emerald-800" },
  locked: { label: "قفل‌شده", cls: "bg-purple-100 text-purple-900" },
};

export default function DeputyNursingWorkbench({
  initialData,
  canApprove,
  canPublish,
}: {
  initialData: OversightDashboardData;
  canApprove: boolean;
  canPublish: boolean;
}) {
  const [data, setData] = useState<OversightDashboardData>(initialData);
  const [viewYear, setViewYear] = useState(initialData.jy);
  const [viewMonth, setViewMonth] = useState(initialData.jm);
  const [hospitalFilter, setHospitalFilter] = useState<string>(
    initialData.selectedHospitalId ? String(initialData.selectedHospitalId) : ""
  );
  const [tab, setTab] = useState<"hospitals" | "dual" | "compliance" | "directives">("hospitals");
  const [loading, setLoading] = useState(false);
  const [busyPeriodId, setBusyPeriodId] = useState<number | null>(null);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Directive composer state
  const [dirHospitalId, setDirHospitalId] = useState<string>("");
  const [dirSubject, setDirSubject] = useState("");
  const [dirBody, setDirBody] = useState("");
  const [sendingDir, setSendingDir] = useState(false);

  const fallbackToken = useFallbackToken();

  const years = useMemo(() => {
    const arr: number[] = [];
    for (let y = 1410; y >= 1403; y--) arr.push(y);
    return arr;
  }, []);

  const allUnitRows = useMemo(
    () => data.hospitals.flatMap((h) => h.units),
    [data.hospitals]
  );

  async function reload(nextJy: number, nextJm: number, nextHospitalStr: string) {
    setLoading(true);
    setToast(null);
    try {
      const params = new URLSearchParams({
        jy: String(nextJy),
        jm: String(nextJm),
      });
      if (nextHospitalStr) params.set("hospitalId", nextHospitalStr);
      const url = withFallbackToken(`/api/oversight-data?${params.toString()}`, getFallbackSession());
      const res = await fetch(url, { credentials: "include", cache: "no-store" });
      const json = await res.json();
      if (res.ok && json.ok && json.data) {
        setData(json.data as OversightDashboardData);
        setViewYear(nextJy);
        setViewMonth(nextJm);
        setHospitalFilter(nextHospitalStr);
      } else {
        setToast({ type: "err", text: json.error || "خطا در بارگذاری داده‌های معاونت درمان" });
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
    reload(jy, jm, hospitalFilter);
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
    setToast({ type: "ok", text: res.message || "وضعیت برنامه به‌روزرسانی شد" });
    await reload(viewYear, viewMonth, hospitalFilter);
  }

  async function handleSendDirective(e: React.FormEvent) {
    e.preventDefault();
    if (!dirBody.trim()) return;
    setSendingDir(true);
    setToast(null);
    const res = await callAction("oversight.sendDirective", {
      hospitalId: dirHospitalId ? Number(dirHospitalId) : null,
      subject: dirSubject.trim() || "ابلاغیه دفتر پرستاری معاونت درمان",
      body: dirBody.trim(),
    });
    setSendingDir(false);
    if (!res.ok) {
      setToast({ type: "err", text: res.error || "خطا در ارسال ابلاغیه" });
      return;
    }
    setDirSubject("");
    setDirBody("");
    setToast({ type: "ok", text: res.message || "ابلاغیه معاونت درمان ارسال شد" });
  }

  const exportHref = withFallbackToken(
    `/api/export/deputy-report?jy=${viewYear}&jm=${viewMonth}${hospitalFilter ? `&hospitalId=${hospitalFilter}` : ""}`,
    fallbackToken
  );

  const finalizePct =
    data.totals.unitsCount > 0
      ? Math.round((data.totals.finalizedPlansCount / data.totals.unitsCount) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="space-y-4 rounded-2xl border-2 border-indigo-200 bg-gradient-to-l from-indigo-50/60 via-white to-teal-50/40 p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-indigo-700 text-white shadow-sm">
              <Landmark className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-black text-slate-900 sm:text-2xl">
                کارتابل دفتر پرستاری معاونت درمان
              </h1>
              <p className="mt-0.5 text-xs text-slate-600">
                پایش کلان بیمارستان‌های تحت پوشش، اشتغال هم‌زمان چندبیمارستانی، اجرای قانون ارتقای بهره‌وری کارکنان بالینی و صدور ابلاغیه‌ها —{" "}
                <b>
                  {FA_MONTHS[viewMonth - 1]} {toFaDigits(viewYear)}
                </b>
              </p>
            </div>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            <select
              value={hospitalFilter}
              disabled={loading}
              onChange={(e) => reload(viewYear, viewMonth, e.target.value)}
              className="rounded-xl border bg-white px-3 py-2 text-xs font-bold"
            >
              <option value="">همه بیمارستان‌های تحت پوشش</option>
              {data.allHospitalOptions.map((h) => (
                <option key={h.id} value={String(h.id)}>
                  {h.name}
                </option>
              ))}
            </select>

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
              onChange={(e) => reload(viewYear, Number(e.target.value), hospitalFilter)}
              className="rounded-xl border bg-white px-3 py-2 text-xs font-bold"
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
              onChange={(e) => reload(Number(e.target.value), viewMonth, hospitalFilter)}
              className="rounded-xl border bg-white px-3 py-2 text-xs font-bold"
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

            <a
              href={exportHref}
              className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              گزارش Excel نظارتی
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

      {/* TOP KPI STRIP */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">بیمارستان‌ها / بخش‌ها</div>
          <div className="mt-1 text-2xl font-black text-indigo-700">
            {toFaDigits(data.totals.hospitalsCount)}{" "}
            <span className="text-sm font-medium text-slate-500">
              / {toFaDigits(data.totals.unitsCount)} بخش
            </span>
          </div>
          <div className="text-[11px] text-slate-400">
            {toFaDigits(data.totals.activeStaffCount)} پرسنل فعال
          </div>
        </div>

        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">نهایی‌سازی برنامه‌ها</div>
          <div className="mt-1 text-2xl font-black text-emerald-700">
            {toFaDigits(finalizePct)}٪
          </div>
          <div className="text-[11px] text-slate-500">
            {toFaDigits(data.totals.finalizedPlansCount)} نهایی •{" "}
            {toFaDigits(data.totals.unfinalizedPlansCount)} باز
          </div>
        </div>

        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">کمبود نیروی کل</div>
          <div
            className={`mt-1 text-2xl font-black ${
              data.totals.shortageDaysCount > 0 ? "text-red-600" : "text-emerald-700"
            }`}
          >
            {toFaDigits(data.totals.shortageDaysCount)} روز
          </div>
          <div className="text-[11px] text-slate-400">مجموع روزهای کمبود بخش‌ها</div>
        </div>

        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">اشتغال چندبیمارستانی</div>
          <div className="mt-1 text-2xl font-black text-fuchsia-700">
            {toFaDigits(data.totals.dualHospitalStaffCount)} نفر
          </div>
          <div className="text-[11px] text-slate-500">
            چندبخشی کل: {toFaDigits(data.totals.dualUnitStaffCount)} نفر
          </div>
        </div>

        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">جمع کل ساعات / اضافه‌کار</div>
          <div className="mt-1 text-xl font-black text-teal-800">
            {toFaDigits(data.totals.totalEffectiveHours)} س
          </div>
          <div className="text-[11px] font-bold text-indigo-700">
            +{toFaDigits(data.totals.totalOvertimeHours)} س اضافه‌کاری کل
          </div>
        </div>

        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">مغایرت آیین‌نامه / استثنا</div>
          <div
            className={`mt-1 text-2xl font-black ${
              data.totals.overLimitStaffCount > 0 ? "text-red-600" : "text-slate-700"
            }`}
          >
            {toFaDigits(data.totals.overLimitStaffCount)}
          </div>
          <div className="text-[11px] text-slate-500">
            استثنای ثبت‌شده: {toFaDigits(data.totals.overrideCount)}
          </div>
        </div>
      </div>

      {/* TABS */}
      <div className="no-print flex flex-wrap gap-2">
        {[
          {
            key: "hospitals",
            label: `مقایسه بیمارستان‌ها و بخش‌ها (${toFaDigits(data.hospitals.length)})`,
            icon: Building2,
          },
          {
            key: "dual",
            label: `پایش اشتغال هم‌زمان چندبیمارستانی (${toFaDigits(data.dualEmployment.length)})`,
            icon: Users,
          },
          {
            key: "compliance",
            label: `انطباق با آیین‌نامه بهره‌وری و استثناها (${toFaDigits(
              data.complianceAlerts.length + data.auditedOverrides.length
            )})`,
            icon: ShieldAlert,
          },
          {
            key: "directives",
            label: "صدور ابلاغیه و تذکر نظارتی",
            icon: Megaphone,
          },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key as typeof tab)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-bold transition ${
                active
                  ? "border-indigo-700 bg-indigo-700 text-white shadow-sm"
                  : "bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: HOSPITALS & ALL UNITS COMPARISON */}
      {tab === "hospitals" && (
        <div className="space-y-5">
          {/* Hospitals Rollup Table with Grand Total */}
          <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="text-base font-black text-slate-900">
              مقایسه کلان بیمارستان‌های تحت پوشش معاونت درمان
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] text-xs">
                <thead>
                  <tr className="border-b bg-slate-50 text-right text-slate-600">
                    <th className="p-2.5">بیمارستان</th>
                    <th className="p-2.5 text-center">بخش / پرسنل</th>
                    <th className="p-2.5 text-center">برنامه‌های نهایی / باز</th>
                    <th className="p-2.5 text-center">شیفت (شب / تعطیل)</th>
                    <th className="p-2.5 text-center">روزهای کمبود</th>
                    <th className="bg-indigo-50/70 p-2.5 text-center font-black text-indigo-950">
                      جمع کل (ساعات با ضریب / موظفی / اضافه‌کار)
                    </th>
                    <th className="no-print p-2.5 text-center">ورود به کارتابل</th>
                  </tr>
                </thead>
                <tbody>
                  {data.hospitals.map((h) => (
                    <tr key={h.hospitalId} className="border-t hover:bg-slate-50/50">
                      <td className="p-2.5">
                        <div className="font-black text-slate-900">{h.hospitalName}</div>
                        <div className="text-[10px] text-slate-400">
                          کد: {h.hospitalCode} {h.phone ? `• ${h.phone}` : ""}
                        </div>
                      </td>
                      <td className="p-2.5 text-center">
                        <b>{toFaDigits(h.unitsCount)}</b> بخش •{" "}
                        <b>{toFaDigits(h.activeStaffCount)}</b> نفر
                      </td>
                      <td className="p-2.5 text-center">
                        <span className="font-bold text-emerald-700">
                          {toFaDigits(h.finalizedPlansCount)} نهایی
                        </span>{" "}
                        /{" "}
                        <span className="font-bold text-amber-700">
                          {toFaDigits(h.unfinalizedPlansCount)} باز
                        </span>
                      </td>
                      <td className="p-2.5 text-center">
                        <b>{toFaDigits(h.totalShifts)}</b> ({toFaDigits(h.nightShifts)} /{" "}
                        {toFaDigits(h.holidayShifts)})
                      </td>
                      <td className="p-2.5 text-center">
                        {h.shortageDaysCount > 0 ? (
                          <span className="rounded-full bg-red-100 px-2 py-0.5 font-bold text-red-700">
                            {toFaDigits(h.shortageDaysCount)} روز
                          </span>
                        ) : (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700">
                            تأمین
                          </span>
                        )}
                      </td>
                      <td className="bg-indigo-50/40 p-2.5 text-center">
                        <div className="font-black text-indigo-950">
                          {toFaDigits(h.totalEffectiveHours)} س (خام {toFaDigits(h.totalRawHours)})
                        </div>
                        <div className="text-[10px] text-slate-500">
                          موظفی: {toFaDigits(h.totalNetRequiredHours)} س •{" "}
                          <span className="font-bold text-emerald-700">
                            +{toFaDigits(h.totalOvertimeHours)} اضافه‌کار
                          </span>
                        </div>
                      </td>
                      <td className="no-print p-2.5 text-center">
                        <Link
                          href={withFallbackToken(
                            `/hospital-director?hospitalId=${h.hospitalId}&jy=${viewYear}&jm=${viewMonth}`,
                            fallbackToken
                          )}
                          prefetch={false}
                          className="rounded-lg bg-indigo-600 px-3 py-1.5 font-bold text-white hover:bg-indigo-700"
                        >
                          کارتابل بیمارستان
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-indigo-400 bg-indigo-950 font-black text-white">
                    <td className="p-2.5">جمع کل معاونت درمان</td>
                    <td className="p-2.5 text-center">
                      {toFaDigits(data.totals.unitsCount)} بخش /{" "}
                      {toFaDigits(data.totals.activeStaffCount)} نفر
                    </td>
                    <td className="p-2.5 text-center">
                      {toFaDigits(data.totals.finalizedPlansCount)} نهایی /{" "}
                      {toFaDigits(data.totals.unfinalizedPlansCount)} باز
                    </td>
                    <td className="p-2.5 text-center">
                      {toFaDigits(data.totals.totalShifts)} شیفت
                    </td>
                    <td className="p-2.5 text-center">
                      {toFaDigits(data.totals.shortageDaysCount)} روز کمبود
                    </td>
                    <td className="bg-slate-900 p-2.5 text-center text-emerald-300">
                      {toFaDigits(data.totals.totalEffectiveHours)} س • موظفی{" "}
                      {toFaDigits(data.totals.totalNetRequiredHours)} • +
                      {toFaDigits(data.totals.totalOvertimeHours)} اضافه‌کار
                    </td>
                    <td className="no-print p-2.5 text-center text-indigo-300">—</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          {/* All Units Across Hospitals Detailed Table */}
          <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="text-base font-black text-slate-900">
              جزئیات نظارتی همه بخش‌ها ({toFaDigits(allUnitRows.length)} بخش)
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-xs">
                <thead>
                  <tr className="border-b bg-slate-50 text-right text-slate-600">
                    <th className="p-2">بیمارستان / بخش</th>
                    <th className="p-2 text-center">پرسنل</th>
                    <th className="p-2 text-center">وضعیت برنامه</th>
                    <th className="p-2 text-center">کل شیفت</th>
                    <th className="p-2 text-center">کمبود</th>
                    <th className="bg-teal-50/70 p-2 text-center font-black">جمع کل ساعات</th>
                    <th className="no-print p-2 text-center">اقدام نظارتی</th>
                  </tr>
                </thead>
                <tbody>
                  {allUnitRows.map((u) => {
                    const stMeta = u.periodStatus
                      ? STATUS_META[u.periodStatus] || {
                          label: u.periodStatus,
                          cls: "bg-slate-100",
                        }
                      : { label: "بدون برنامه", cls: "bg-red-50 text-red-700" };
                    const isBusy = u.periodId !== null && busyPeriodId === u.periodId;
                    return (
                      <tr key={u.unitId} className="border-t">
                        <td className="p-2">
                          <div className="font-bold text-slate-900">
                            {u.hospitalName} — {u.unitName}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            صعوبت {toFaDigits(u.hardshipReductionHours)} س{" "}
                            {u.isSpecialWard ? "• محیط غیرمتعارف (ماده ۳)" : ""}
                          </div>
                        </td>
                        <td className="p-2 text-center font-bold">{toFaDigits(u.activeStaffCount)}</td>
                        <td className="p-2 text-center">
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${stMeta.cls}`}>
                            {stMeta.label}
                          </span>
                        </td>
                        <td className="p-2 text-center">{toFaDigits(u.totalShifts)}</td>
                        <td className="p-2 text-center">
                          {u.shortageDaysCount > 0 ? (
                            <span className="font-bold text-red-600">
                              {toFaDigits(u.shortageDaysCount)} روز
                            </span>
                          ) : (
                            <span className="text-emerald-700">تأمین</span>
                          )}
                        </td>
                        <td className="bg-teal-50/40 p-2 text-center">
                          <b className="text-teal-900">{toFaDigits(u.totalEffectiveHours)} س</b>{" "}
                          <span className="text-[10px] text-slate-500">
                            (+{toFaDigits(u.totalOvertimeHours)} اضافه‌کار)
                          </span>
                        </td>
                        <td className="no-print p-2 text-center">
                          <div className="flex flex-wrap justify-center gap-1">
                            <Link
                              href={withFallbackToken(
                                u.periodId
                                  ? `/schedule?period=${u.periodId}`
                                  : `/schedule?unit=${u.unitId}`,
                                fallbackToken
                              )}
                              prefetch={false}
                              className="rounded-lg border bg-white px-2 py-1 font-bold hover:bg-slate-50"
                            >
                              جدول
                            </Link>
                            {u.periodId && canApprove && u.periodStatus === "review" && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handlePeriodStatus(u.periodId!, "approved")}
                                className="rounded-lg bg-sky-600 px-2 py-1 font-bold text-white"
                              >
                                تأیید
                              </button>
                            )}
                            {u.periodId && canPublish && u.periodStatus === "approved" && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handlePeriodStatus(u.periodId!, "published")}
                                className="rounded-lg bg-emerald-600 px-2 py-1 font-bold text-white"
                              >
                                انتشار
                              </button>
                            )}
                            {u.periodId && canPublish && u.periodStatus === "published" && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handlePeriodStatus(u.periodId!, "locked")}
                                className="rounded-lg bg-purple-700 px-2 py-1 font-bold text-white"
                              >
                                قفل
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: CROSS-HOSPITAL DUAL EMPLOYMENT MONITOR */}
      {tab === "dual" && (
        <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
          <div>
            <h2 className="text-base font-black text-slate-900">
              پایش اشتغال هم‌زمان پرستاران در چند بیمارستان و چند بخش (
              {toFaDigits(data.dualEmployment.length)} نفر)
            </h2>
            <p className="text-xs text-slate-500">
              شناسایی خودکار پرستارانی که در بیش از یک بیمارستان یا بخش شیفت دارند، به همراه مجموع ساعات کل با ضریب بهره‌وری و هشدار تداخل زمانی یا عبور از سقف ۸۰ ساعت اضافه‌کاری
            </p>
          </div>

          {data.dualEmployment.length === 0 ? (
            <div className="rounded-xl bg-slate-50 p-6 text-center text-xs text-slate-500">
              در این ماه موردی از اشتغال هم‌زمان چندبخشی یا چندبیمارستانی ثبت نشده است.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-xs">
                <thead>
                  <tr className="border-b bg-slate-50 text-right text-slate-600">
                    <th className="p-2.5">پرستار / بخش اصلی</th>
                    <th className="p-2.5">مراکز و بخش‌های دارای شیفت</th>
                    <th className="p-2.5 text-center">کل شیفت</th>
                    <th className="bg-teal-50/70 p-2.5 text-center font-black">
                      جمع کل ساعات (با ضریب / موظفی)
                    </th>
                    <th className="p-2.5 text-center">وضعیت نظارتی</th>
                  </tr>
                </thead>
                <tbody>
                  {data.dualEmployment.map((d) => (
                    <tr key={d.personnelId} className="border-t">
                      <td className="p-2.5">
                        <div className="font-bold text-slate-900">
                          {d.fullName} ({d.personnelCode})
                        </div>
                        <div className="text-[10px] text-slate-400">
                          بخش اصلی: {d.primaryHospitalName} — {d.primaryUnitName}
                        </div>
                      </td>
                      <td className="p-2.5">
                        <div className="flex flex-wrap gap-1.5">
                          {d.locations.map((loc) => (
                            <span
                              key={`${loc.hospitalId}-${loc.unitId}`}
                              className="rounded-lg border bg-purple-50 px-2 py-1 text-[11px] font-bold text-purple-900"
                            >
                              {loc.hospitalName} ({loc.unitName}): {toFaDigits(loc.shiftCount)} شیفت
                              ({toFaDigits(loc.rawHours)} س)
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="p-2.5 text-center font-bold">{toFaDigits(d.totalShifts)}</td>
                      <td className="bg-teal-50/40 p-2.5 text-center">
                        <div className="font-black text-teal-900">
                          {toFaDigits(d.totalEffectiveHours)} س
                        </div>
                        <div className="text-[10px] text-slate-500">
                          موظفی: {toFaDigits(d.netRequiredHours)} •{" "}
                          {d.overtimeHours > 0
                            ? `+${toFaDigits(d.overtimeHours)} اضافه‌کار`
                            : `${toFaDigits(Math.abs(d.overtimeHours))} کسر`}
                        </div>
                      </td>
                      <td className="p-2.5 text-center">
                        {d.hasSameDayOverlap ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-1 font-bold text-red-700">
                            <AlertTriangle className="h-3 w-3" />
                            تداخل زمانی!
                          </span>
                        ) : d.exceedsOvertimeLimit ? (
                          <span className="rounded-full bg-amber-100 px-2.5 py-1 font-bold text-amber-900">
                            عبور از سقف اضافه‌کار
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 font-bold text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" />
                            بدون تداخل
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 3: LAW COMPLIANCE & AUDITED OVERRIDES */}
      {tab === "compliance" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="font-black text-slate-900">
              پرسنل خارج از سقف آیین‌نامه ارتقای بهره‌وری ({toFaDigits(data.complianceAlerts.length)})
            </h2>
            {data.complianceAlerts.length === 0 ? (
              <p className="rounded-xl bg-emerald-50 p-4 text-xs font-bold text-emerald-800">
                در این ماه هیچ پرسنلی از سقف {toFaDigits(data.policy.maxMonthlyOvertimeHours)} ساعت اضافه‌کاری یا سقف شب‌کاری ماهانه عبور نکرده است.
              </p>
            ) : (
              <div className="space-y-2">
                {data.complianceAlerts.map((c) => (
                  <div
                    key={c.personnelId}
                    className="rounded-xl border border-red-200 bg-red-50/50 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between font-bold text-slate-900">
                      <span>
                        {c.fullName} ({c.hospitalName} — {c.unitName})
                      </span>
                      <span className="text-red-700">+{toFaDigits(c.overtimeHours)} س</span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-600">
                      با ضریب: {toFaDigits(c.effectiveHours)} س • موظفی:{" "}
                      {toFaDigits(c.netRequiredHours)} س • شب‌کاری: {toFaDigits(c.nightsCount)}/
                      {toFaDigits(c.maxNightLimit)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="font-black text-slate-900">
              گزارش استثناهای ثبت‌شده در کل بیمارستان‌ها ({toFaDigits(data.auditedOverrides.length)})
            </h2>
            {data.auditedOverrides.length === 0 ? (
              <p className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500">
                در این ماه استثنای اجباری ثبت نشده است.
              </p>
            ) : (
              <div className="space-y-2">
                {data.auditedOverrides.map((ov) => (
                  <div key={ov.id} className="rounded-xl border bg-amber-50/50 p-3 text-xs">
                    <div className="font-bold text-slate-900">
                      {ov.hospitalName} ({ov.unitName}) — {ov.personnelName}
                    </div>
                    <div className="mt-0.5 text-amber-900">دلیل ثبت‌شده: {ov.reason}</div>
                    <div className="mt-0.5 text-[10px] text-slate-500">
                      تأییدکننده: {ov.actorName} • تاریخ شیفت:{" "}
                      {ov.date ? formatJalaliLong(ov.date) : "—"} • ثبت:{" "}
                      {formatJalaliDateTime(ov.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: OFFICIAL DIRECTIVES */}
      {tab === "directives" && (
        <section className="rounded-2xl bg-white p-5 shadow-sm">
          <form onSubmit={handleSendDirective} className="mx-auto max-w-2xl space-y-4">
            <div className="flex items-center gap-2 border-b pb-3">
              <Megaphone className="h-5 w-5 text-indigo-700" />
              <div>
                <h2 className="font-black text-slate-900">
                  صدور ابلاغیه و تذکر رسمی دفتر پرستاری معاونت درمان
                </h2>
                <p className="text-xs text-slate-500">
                  ابلاغیه مستقیماً به صندوق پیام‌ها و اعلان‌های رئیس، مترون، مدیر پرستاری و سرپرستاران بیمارستان هدف ارسال و در حسابرسی ثبت می‌شود.
                </p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">
                  بیمارستان هدف
                </label>
                <select
                  value={dirHospitalId}
                  onChange={(e) => setDirHospitalId(e.target.value)}
                  className="w-full rounded-xl border bg-white px-3 py-2 text-sm font-bold"
                >
                  <option value="">همه بیمارستان‌های تحت پوشش</option>
                  {data.allHospitalOptions.map((h) => (
                    <option key={h.id} value={String(h.id)}>
                      {h.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">
                  موضوع ابلاغیه *
                </label>
                <input
                  value={dirSubject}
                  onChange={(e) => setDirSubject(e.target.value)}
                  required
                  placeholder="مثلاً رعایت سقف ۸۰ ساعت اضافه‌کاری در ماه آذر"
                  className="w-full rounded-xl border px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">
                متن ابلاغیه / تذکر نظارتی *
              </label>
              <textarea
                value={dirBody}
                onChange={(e) => setDirBody(e.target.value)}
                required
                rows={5}
                placeholder="متن کامل ابلاغیه معاونت درمان را بنویسید..."
                className="w-full rounded-xl border px-3 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={sendingDir}
              className="w-full rounded-xl bg-indigo-700 py-2.5 text-sm font-bold text-white hover:bg-indigo-800 disabled:opacity-50"
            >
              {sendingDir ? "در حال ارسال ابلاغیه..." : "ارسال رسمی ابلاغیه معاونت درمان"}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}

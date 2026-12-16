"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, FileSpreadsheet, Save } from "lucide-react";
import { callAction } from "@/components/action-form";
import { useFallbackToken, withFallbackToken } from "@/components/session-sync";
import {
  calculateDelayImpact,
  type ShiftPolicyConfig,
} from "@/lib/shift-policy-shared";
import { toFaDigits } from "@/lib/jalali";

export type AttendanceReportRow = {
  personnelId: number;
  personnelCode: string;
  fullName: string;
  yearsOfService: number;
  weeklyReduction: number;
  shiftCount: number;
  nights: number;
  holidayShifts: number;
  rawHours: number;
  effectiveHours: number;
  netRequiredHours: number;
  leaveDaysInMonth: number;
  actualWorkedHours: number | null;
  delayMinutes: number;
  status: string;
  notes: string | null;
};

export default function AttendanceReportPanel({
  periodId,
  rows,
  policy,
  canEdit,
  canApprove,
}: {
  periodId: number | null;
  rows: AttendanceReportRow[];
  policy: ShiftPolicyConfig;
  canEdit: boolean;
  canApprove: boolean;
}) {
  const router = useRouter();
  const fallbackToken = useFallbackToken();

  const [items, setItems] = useState<AttendanceReportRow[]>(rows);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  function updateRow(
    pid: number,
    patch: Partial<Pick<AttendanceReportRow, "delayMinutes" | "actualWorkedHours" | "notes">>
  ) {
    setItems((prev) => prev.map((r) => (r.personnelId === pid ? { ...r, ...patch } : r)));
  }

  async function saveRow(r: AttendanceReportRow, approve: boolean) {
    if (!periodId) return;
    setBusyId(r.personnelId);
    setFeedback(null);
    const res = await callAction("attendance.save", {
      periodId,
      personnelId: r.personnelId,
      delayMinutes: r.delayMinutes,
      actualWorkedHours: r.actualWorkedHours,
      approve,
      notes: r.notes || "",
    });
    setBusyId(null);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error || "خطا در ذخیره کارکرد" });
      return;
    }
    setItems((prev) =>
      prev.map((x) =>
        x.personnelId === r.personnelId
          ? { ...x, status: approve ? "approved" : "draft" }
          : x
      )
    );
    setFeedback({ type: "ok", text: res.message || "کارکرد ذخیره شد" });
    router.refresh();
  }

  const payrollHref = withFallbackToken(
    periodId ? `/api/export/payroll?period=${periodId}` : "/api/export/payroll",
    fallbackToken
  );

  return (
    <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm lg:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-bold">کارکرد واقعی، تأخیر ماهانه، ضریب بهره‌وری و اضافه‌کاری</h2>
          <p className="text-[11px] text-slate-500">
            قانون تأخیر ماهانه: تا {toFaDigits(policy.allowedMonthlyDelayMinutes)} دقیقه به مرخصی استحقاقی منتقل می‌شود؛ بیش از آن{" "}
            {policy.delayExceedsDeductAll ? "کل ساعات تأخیر" : "مازاد تأخیر"} از کارکرد کسر می‌گردد.
          </p>
        </div>
        <a
          href={payrollHref}
          className="no-print inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
        >
          <FileSpreadsheet className="h-4 w-4" />
          خروجی Excel حقوق و دستمزد
        </a>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-3 py-2 text-xs font-medium ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {items.length === 0 ? (
        <p className="py-6 text-center text-xs text-slate-400">
          برای دوره انتخاب‌شده هنوز تخصیص شیفتی ثبت نشده است.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b text-right text-xs text-slate-500">
                <th className="p-2">پرسنل</th>
                <th className="p-2">شیفت (شب/تعطیل)</th>
                <th className="p-2">خام / با ضریب</th>
                <th className="p-2">موظفی خالص</th>
                <th className="p-2">تأخیر (دقیقه)</th>
                <th className="p-2">کارکرد واقعی</th>
                <th className="p-2">اضافه‌کار / کسر</th>
                {canEdit && periodId && <th className="no-print p-2">ثبت / تأیید</th>}
              </tr>
            </thead>
            <tbody>
              {items.map((r) => {
                const delay = calculateDelayImpact(r.delayMinutes, policy);
                const baseWorked =
                  r.actualWorkedHours !== null && r.actualWorkedHours !== undefined
                    ? r.actualWorkedHours
                    : r.effectiveHours;
                const netWorked = Math.max(
                  0,
                  Math.round((baseWorked - delay.deductedFromWorkHours) * 10) / 10
                );
                const over = Math.round((netWorked - r.netRequiredHours) * 10) / 10;
                const overLimit =
                  policy.enforceMonthlyOvertimeLimit && over > policy.maxMonthlyOvertimeHours;
                const isBusy = busyId === r.personnelId;

                return (
                  <tr key={r.personnelId} className="border-t">
                    <td className="p-2">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-slate-900">{r.fullName}</span>
                        {r.status === "approved" && (
                          <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                            تأییدشده
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        سنوات {toFaDigits(r.yearsOfService)} سال • تقلیل {toFaDigits(r.weeklyReduction)} س/هفته
                        {r.leaveDaysInMonth > 0 && ` • ${toFaDigits(r.leaveDaysInMonth)} روز مرخصی`}
                      </div>
                    </td>

                    <td className="p-2 text-xs">
                      <b>{toFaDigits(r.shiftCount)}</b> ({toFaDigits(r.nights)} /{" "}
                      {toFaDigits(r.holidayShifts)})
                    </td>

                    <td className="p-2 text-xs">
                      <div className="text-slate-500">خام: {toFaDigits(r.rawHours)} س</div>
                      <div className="font-bold text-teal-800">
                        ضریب‌دار: {toFaDigits(r.effectiveHours)} س
                      </div>
                    </td>

                    <td className="p-2 text-xs font-bold">{toFaDigits(r.netRequiredHours)} س</td>

                    <td className="p-2 text-xs">
                      {canEdit && periodId ? (
                        <input
                          type="number"
                          min={0}
                          max={2000}
                          aria-label={`تأخیر ماهانه ${r.fullName}`}
                          value={r.delayMinutes}
                          onChange={(e) =>
                            updateRow(r.personnelId, {
                              delayMinutes: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-16 rounded-lg border px-2 py-1 text-center text-xs font-bold"
                        />
                      ) : (
                        <span>{toFaDigits(r.delayMinutes)} د</span>
                      )}
                      {delay.delayMinutes > 0 && (
                        <div
                          className={`mt-0.5 text-[10px] font-bold ${
                            delay.withinLimit ? "text-amber-700" : "text-red-700"
                          }`}
                        >
                          {delay.withinLimit
                            ? `${toFaDigits(delay.chargedToLeaveMinutes)} د ← مرخصی`
                            : `-${toFaDigits(delay.deductedFromWorkHours)} س کسر کارکرد`}
                        </div>
                      )}
                    </td>

                    <td className="p-2 text-xs">
                      {canEdit && periodId ? (
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          aria-label={`کارکرد واقعی ${r.fullName}`}
                          placeholder={String(r.effectiveHours)}
                          value={r.actualWorkedHours ?? ""}
                          onChange={(e) =>
                            updateRow(r.personnelId, {
                              actualWorkedHours:
                                e.target.value === "" ? null : Math.max(0, Number(e.target.value)),
                            })
                          }
                          className="w-20 rounded-lg border px-2 py-1 text-center text-xs font-bold"
                        />
                      ) : (
                        <b>{toFaDigits(netWorked)} س</b>
                      )}
                      {delay.deductedFromWorkHours > 0 && (
                        <div className="mt-0.5 text-[10px] text-slate-500">
                          خالص: {toFaDigits(netWorked)} س
                        </div>
                      )}
                    </td>

                    <td className="p-2 text-xs">
                      {over > 0 ? (
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 font-bold ${
                            overLimit
                              ? "bg-red-100 text-red-700"
                              : "bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          +{toFaDigits(over)} س{overLimit ? " (بیش از سقف)" : ""}
                        </span>
                      ) : (
                        <span className="text-slate-500">{toFaDigits(Math.abs(over))} س کسر</span>
                      )}
                    </td>

                    {canEdit && periodId && (
                      <td className="no-print p-2">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => saveRow(r, false)}
                            title="ذخیره پیش‌نویس کارکرد"
                            className="inline-flex items-center gap-1 rounded-lg border bg-white px-2 py-1 text-[11px] font-bold hover:bg-slate-50 disabled:opacity-50"
                          >
                            <Save className="h-3 w-3" />
                            ثبت
                          </button>
                          {canApprove && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => saveRow(r, true)}
                              title="تأیید نهایی کارکرد جهت ارسال به حقوق"
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              تأیید
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

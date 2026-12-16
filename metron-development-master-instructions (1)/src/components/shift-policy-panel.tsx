"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Calculator,
  Clock,
  FileCheck2,
  RotateCcw,
  Save,
  Scale,
  ShieldAlert,
} from "lucide-react";
import {
  calculateProductivityBreakdown,
  calculateShiftEffectiveMinutes,
  type ShiftPolicyConfig,
} from "@/lib/shift-policy-shared";
import { callAction } from "@/components/action-form";
import { toFaDigits } from "@/lib/jalali";

type TabKey = "productivity" | "coefficients" | "safety" | "leave";

export default function ShiftPolicyPanel({
  initialPolicy,
  canEdit,
}: {
  initialPolicy: ShiftPolicyConfig;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [policy, setPolicy] = useState<ShiftPolicyConfig>(initialPolicy);
  const [tab, setTab] = useState<TabKey>("productivity");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Live simulator inputs
  const [simYears, setSimYears] = useState(10);
  const [simHardship, setSimHardship] = useState(1.5);
  const [simRotating, setSimRotating] = useState(true);
  const [simNursingPass, setSimNursingPass] = useState(0);
  const [simLeaveDays, setSimLeaveDays] = useState(2);

  function setField<K extends keyof ShiftPolicyConfig>(key: K, value: ShiftPolicyConfig[K]) {
    setPolicy((prev) => ({ ...prev, [key]: value }));
  }

  const simResult = useMemo(
    () =>
      calculateProductivityBreakdown({
        yearsOfService: simYears,
        hardshipReductionHours: simHardship,
        isRotatingShift: simRotating,
        nursingPassHoursMonthly: simNursingPass,
        approvedLeaveDaysInMonth: simLeaveDays,
        personProductivityEnabled: true,
        policy,
      }),
    [simYears, simHardship, simRotating, simNursingPass, simLeaveDays, policy]
  );

  const simNight8h = useMemo(
    () =>
      calculateShiftEffectiveMinutes({
        durationMinutes: 480,
        shiftType: "night",
        isHoliday: false,
        policy,
      }),
    [policy]
  );

  const simHolidayDay8h = useMemo(
    () =>
      calculateShiftEffectiveMinutes({
        durationMinutes: 480,
        shiftType: "morning",
        isHoliday: true,
        policy,
      }),
    [policy]
  );

  const simHolidayNight8h = useMemo(
    () =>
      calculateShiftEffectiveMinutes({
        durationMinutes: 480,
        shiftType: "night",
        isHoliday: true,
        policy,
      }),
    [policy]
  );

  async function handleSave() {
    if (!canEdit) return;
    setSaving(true);
    setFeedback(null);
    const res = await callAction("policy.save", { policy });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error || "خطا در ذخیره تنظیمات قوانین" });
      return;
    }
    if (res.policy) setPolicy(res.policy as ShiftPolicyConfig);
    setFeedback({
      type: "ok",
      text: res.message || "تنظیمات قوانین با موفقیت ذخیره شد",
    });
    router.refresh();
  }

  async function handleReset() {
    if (!canEdit) return;
    if (
      !window.confirm(
        "تمام مقادیر به استانداردهای آیین‌نامه ارتقای بهره‌وری کارکنان بالینی و قوانین نوبت‌کاری بازگردانی شوند؟"
      )
    ) {
      return;
    }
    setSaving(true);
    setFeedback(null);
    const res = await callAction("policy.reset", {});
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error || "خطا در بازگردانی تنظیمات" });
      return;
    }
    if (res.policy) setPolicy(res.policy as ShiftPolicyConfig);
    setFeedback({ type: "ok", text: res.message || "تنظیمات به حالت استاندارد بازگردانی شد" });
    router.refresh();
  }

  return (
    <section className="space-y-5 rounded-2xl border-2 border-teal-200 bg-white p-5 shadow-sm">
      {/* HEADER */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
        <div className="flex items-start gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-teal-600 text-white shadow-sm">
            <Scale className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-lg font-black text-slate-900">
              تنظیمات قوانین شیفت‌بندی و آیین‌نامه ارتقای بهره‌وری کارکنان بالینی
            </h2>
            <p className="mt-0.5 text-xs leading-5 text-slate-500">
              مبتنی بر قانون ارتقای بهره‌وری کارکنان بالینی نظام سلامت (مواد ۲، ۳ و ۵ آیین‌نامه اجرایی) و قوانین نوبت‌کاری بیمارستانی — تمام اعداد و ضرایب کاملاً قابل تنظیم هستند و بلافاصله در موتور شیفت‌بندی، اعتبارسنجی تخصیص، درخواست مرخصی و گزارش کارکرد اعمال می‌شوند.
            </p>
          </div>
        </div>

        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-xl border bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              مقادیر استاندارد آیین‌نامه
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-5 py-2 text-xs font-black text-white shadow-sm hover:bg-teal-700 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {saving ? "در حال ذخیره..." : "ذخیره تنظیمات قوانین"}
            </button>
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-sm font-medium ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* TABS */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: "productivity", label: "۱. ساعات موظفی و تقلیل بهره‌وری", icon: Calculator },
          { key: "coefficients", label: "۲. ضرایب شب، تعطیلات و تحویل شیفت", icon: Clock },
          { key: "safety", label: "۳. محدودیت‌های اجباری و سقف اضافه‌کاری", icon: ShieldAlert },
          { key: "leave", label: "۴. قوانین مرخصی و تأخیر", icon: FileCheck2 },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key as TabKey)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                active
                  ? "border-teal-600 bg-teal-600 text-white shadow-sm"
                  : "bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: PRODUCTIVITY LAW & REQUIRED HOURS */}
      {tab === "productivity" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50/50 p-3.5">
            <label className="flex cursor-pointer items-center gap-2.5 text-sm font-bold text-teal-950">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={policy.productivityLawEnabled}
                onChange={(e) => setField("productivityLawEnabled", e.target.checked)}
                className="h-4 w-4 accent-teal-600"
              />
              اعمال فرمول کاهش ساعت کار «قانون ارتقای بهره‌وری کارکنان بالینی»
            </label>
            <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-teal-800 border">
              ماده ۲ آیین‌نامه اجرایی (مصوبه ۱۳۸۸)
            </span>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <label className="rounded-xl border bg-slate-50/70 p-3 text-xs">
              <span className="font-bold text-slate-800">ساعت کار پایه هفتگی</span>
              <div className="mt-0.5 text-[11px] text-slate-500">استاندارد ماده ۲: ۴۴ ساعت</div>
              <input
                type="number"
                step="0.5"
                disabled={!canEdit}
                value={policy.baseWeeklyHours}
                onChange={(e) => setField("baseWeeklyHours", Number(e.target.value))}
                className="mt-2 w-full rounded-xl border bg-white px-3 py-2 text-sm font-bold"
              />
            </label>

            <label className="rounded-xl border bg-slate-50/70 p-3 text-xs">
              <span className="font-bold text-slate-800">سقف تقلیل ساعت هفتگی بهره‌وری</span>
              <div className="mt-0.5 text-[11px] text-slate-500">حداکثر ۸ ساعت (کف ۳۶ ساعت/هفته)</div>
              <input
                type="number"
                step="0.5"
                disabled={!canEdit}
                value={policy.maxWeeklyReductionHours}
                onChange={(e) => setField("maxWeeklyReductionHours", Number(e.target.value))}
                className="mt-2 w-full rounded-xl border bg-white px-3 py-2 text-sm font-bold"
              />
            </label>

            <label className="rounded-xl border bg-slate-50/70 p-3 text-xs">
              <span className="font-bold text-slate-800">ضریب تبدیل هفته به ماه</span>
              <div className="mt-0.5 text-[11px] text-slate-500">۴ هفته (۱۷۶ س) یا ۴.۳۳ (۱۹۱ س)</div>
              <input
                type="number"
                step="0.01"
                disabled={!canEdit}
                value={policy.weeksPerMonthFactor}
                onChange={(e) => setField("weeksPerMonthFactor", Number(e.target.value))}
                className="mt-2 w-full rounded-xl border bg-white px-3 py-2 text-sm font-bold"
              />
            </label>
          </div>

          {/* Seniority Table (جدول شماره ۱ دستورالعمل وزارت بهداشت) */}
          <div className="space-y-2 rounded-xl border bg-slate-50/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-black text-slate-800">
                جدول تقلیل ساعت هفتگی بابت سنوات خدمت (جدول شماره ۱ وزارت بهداشت)
              </div>
              <span className="text-[11px] text-slate-500">واحد: ساعت در هفته</span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {[
                { key: "seniority0to4Reduction" as const, label: "۰ تا ۴ سال سابقه" },
                { key: "seniority4to8Reduction" as const, label: "۴ تا ۸ سال سابقه" },
                { key: "seniority8to12Reduction" as const, label: "۸ تا ۱۲ سال سابقه" },
                { key: "seniority12to16Reduction" as const, label: "۱۲ تا ۱۶ سال سابقه" },
                { key: "seniority16PlusReduction" as const, label: "بالای ۱۶ سال سابقه" },
              ].map((s) => (
                <label key={s.key} className="rounded-xl border bg-white p-2.5 text-xs">
                  <div className="font-bold text-slate-700">{s.label}</div>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={8}
                    disabled={!canEdit}
                    value={policy[s.key]}
                    onChange={(e) => setField(s.key, Number(e.target.value))}
                    className="mt-1.5 w-full rounded-lg border bg-slate-50 px-2 py-1.5 text-center text-sm font-black"
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <label className="rounded-xl border bg-slate-50/70 p-3 text-xs">
              <span className="font-bold text-slate-800">سقف کسر ساعت هفتگی صعوبت کار بخش (جدول ۲)</span>
              <div className="mt-0.5 text-[11px] text-slate-500">معمولاً ۰.۵ تا ۲ ساعت (بخش‌های ویژه و سرپرستاران تا ۲ ساعت)</div>
              <input
                type="number"
                step="0.5"
                min={0}
                max={4}
                disabled={!canEdit}
                value={policy.maxHardshipReductionHours}
                onChange={(e) => setField("maxHardshipReductionHours", Number(e.target.value))}
                className="mt-2 w-full rounded-xl border bg-white px-3 py-2 text-sm font-bold"
              />
            </label>

            <label className="rounded-xl border bg-slate-50/70 p-3 text-xs">
              <span className="font-bold text-slate-800">کسر ساعت هفتگی نوبت‌کاری در گردش</span>
              <div className="mt-0.5 text-[11px] text-slate-500">ماده ۳ دستورالعمل: ۱ ساعت در هفته برای کارکنان نوبت‌کار</div>
              <input
                type="number"
                step="0.5"
                min={0}
                max={4}
                disabled={!canEdit}
                value={policy.rotatingShiftReductionHours}
                onChange={(e) => setField("rotatingShiftReductionHours", Number(e.target.value))}
                className="mt-2 w-full rounded-xl border bg-white px-3 py-2 text-sm font-bold"
              />
            </label>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border bg-white p-3 text-xs font-bold text-slate-700">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={policy.deductApprovedLeaveFromRequired}
                onChange={(e) => setField("deductApprovedLeaveFromRequired", e.target.checked)}
                className="h-4 w-4 accent-teal-600"
              />
              کسر ساعات مرخصی تأییدشده از ساعات موظفی ماه (فرمول: موظفی − بهره‌وری − مرخصی)
            </label>
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border bg-white p-3 text-xs font-bold text-slate-700">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={policy.deductNursingPassFromRequired}
                onChange={(e) => setField("deductNursingPassFromRequired", e.target.checked)}
                className="h-4 w-4 accent-teal-600"
              />
              کسر ساعات «پاس شیر» از ساعات موظفی ماهانه پرسنل مشمول
            </label>
          </div>

          {/* LIVE SIMULATOR */}
          <div className="space-y-3 rounded-2xl border border-teal-200 bg-teal-50/40 p-4">
            <div className="text-xs font-black text-teal-900">
              شبیه‌ساز زنده فرمول موظفی ماهانه (مطابق تنظیمات بالا):
            </div>
            <div className="grid gap-2 sm:grid-cols-5">
              <label className="text-[11px] font-bold text-slate-600">
                سنوات (سال)
                <input
                  type="number"
                  min={0}
                  max={35}
                  value={simYears}
                  onChange={(e) => setSimYears(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border bg-white px-2 py-1 text-center text-xs font-bold"
                />
              </label>
              <label className="text-[11px] font-bold text-slate-600">
                صعوبت بخش (س)
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={2}
                  value={simHardship}
                  onChange={(e) => setSimHardship(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border bg-white px-2 py-1 text-center text-xs font-bold"
                />
              </label>
              <label className="text-[11px] font-bold text-slate-600">
                پاس شیر ماه (س)
                <input
                  type="number"
                  min={0}
                  max={40}
                  value={simNursingPass}
                  onChange={(e) => setSimNursingPass(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border bg-white px-2 py-1 text-center text-xs font-bold"
                />
              </label>
              <label className="text-[11px] font-bold text-slate-600">
                مرخصی ماه (روز)
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={simLeaveDays}
                  onChange={(e) => setSimLeaveDays(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border bg-white px-2 py-1 text-center text-xs font-bold"
                />
              </label>
              <label className="flex items-center gap-1.5 pt-4 text-xs font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={simRotating}
                  onChange={(e) => setSimRotating(e.target.checked)}
                />
                شیفت در گردش
              </label>
            </div>
            <div className="flex flex-wrap gap-3 rounded-xl bg-white p-3 text-xs">
              <span>
                تقلیل هفتگی: <b>{toFaDigits(simResult.totalWeeklyReduction)} ساعت</b> (سنوات{" "}
                {toFaDigits(simResult.seniorityReduction)} + صعوبت {toFaDigits(simResult.hardshipReduction)}{" "}
                + گردش {toFaDigits(simResult.rotatingReduction)})
              </span>
              <span>
                موظفی هفتگی خالص: <b className="text-teal-700">{toFaDigits(simResult.effectiveWeeklyHours)} ساعت</b>
              </span>
              <span>
                موظفی خالص ماه: <b className="text-emerald-700">{toFaDigits(simResult.netMonthlyRequiredHours)} ساعت</b>
              </span>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: COEFFICIENTS, HOLIDAY HOURS & HANDOVER */}
      {tab === "coefficients" && (
        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-3">
            <label className="rounded-xl border bg-slate-50/70 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">ضریب شیفت شب</span>
                <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                  ماده ۵ آیین‌نامه
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">استاندارد قانونی: ۱.۵ برابر</div>
              <input
                type="number"
                step="0.1"
                min={1}
                max={3}
                disabled={!canEdit}
                value={policy.nightCoefficient}
                onChange={(e) => setField("nightCoefficient", Number(e.target.value))}
                className="mt-2 w-full rounded-xl border bg-white px-3 py-2 text-sm font-black"
              />
            </label>

            <label className="rounded-xl border bg-slate-50/70 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">ضریب ایام تعطیل و جمعه</span>
                <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                  ماده ۵ آیین‌نامه
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">استاندارد قانونی: ۱.۵ برابر</div>
              <input
                type="number"
                step="0.1"
                min={1}
                max={3}
                disabled={!canEdit}
                value={policy.holidayCoefficient}
                onChange={(e) => setField("holidayCoefficient", Number(e.target.value))}
                className="mt-2 w-full rounded-xl border bg-white px-3 py-2 text-sm font-black"
              />
            </label>

            <label className="rounded-xl border bg-slate-50/70 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">ضریب شیفت عصر</span>
                <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                  قابل تنظیم تا ۱.۲
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">پیش‌فرض ۱.۰ (در صورت اعمال بیمارستان: ۱.۲)</div>
              <input
                type="number"
                step="0.1"
                min={1}
                max={2}
                disabled={!canEdit}
                value={policy.eveningCoefficient}
                onChange={(e) => setField("eveningCoefficient", Number(e.target.value))}
                className="mt-2 w-full rounded-xl border bg-white px-3 py-2 text-sm font-black"
              />
            </label>
          </div>

          {/* Holiday Calculation Mode (Coefficient vs Fixed Hours from Zonix) */}
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-2 rounded-xl border bg-slate-50/70 p-3.5 text-xs">
              <div className="font-bold text-slate-800">روش محاسبه ساعت شیفت‌های ایام تعطیل</div>
              <select
                disabled={!canEdit}
                value={policy.holidayCalcMode}
                onChange={(e) =>
                  setField("holidayCalcMode", e.target.value as "coefficient" | "fixed_hours")
                }
                className="w-full rounded-xl border bg-white px-3 py-2 text-xs font-bold"
              >
                <option value="coefficient">
                  روش ضریب قانونی (مدت شیفت × ضریب تعطیل {toFaDigits(policy.holidayCoefficient)})
                </option>
                <option value="fixed_hours">
                  روش ساعات ثابت تعطیلات (مطابق مقاله زونیکس: صبح/عصر ۱۰ س، شب ۱۹ س)
                </option>
              </select>

              {policy.holidayCalcMode === "fixed_hours" ? (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <label>
                    صبح/عصر تعطیل (ساعت)
                    <input
                      type="number"
                      step="0.5"
                      disabled={!canEdit}
                      value={policy.holidayDayShiftFixedHours}
                      onChange={(e) =>
                        setField("holidayDayShiftFixedHours", Number(e.target.value))
                      }
                      className="mt-1 w-full rounded-lg border bg-white px-2 py-1.5 text-center font-bold"
                    />
                  </label>
                  <label>
                    شیفت شب تعطیل (ساعت)
                    <input
                      type="number"
                      step="0.5"
                      disabled={!canEdit}
                      value={policy.holidayNightShiftFixedHours}
                      onChange={(e) =>
                        setField("holidayNightShiftFixedHours", Number(e.target.value))
                      }
                      className="mt-1 w-full rounded-lg border bg-white px-2 py-1.5 text-center font-bold"
                    />
                  </label>
                </div>
              ) : (
                <div className="pt-1">
                  <label className="block text-[11px] text-slate-600">
                    در صورت هم‌زمانی «شیفت شب» با «روز تعطیل»:
                  </label>
                  <select
                    disabled={!canEdit}
                    value={policy.nightHolidayCombineMode}
                    onChange={(e) =>
                      setField("nightHolidayCombineMode", e.target.value as "max" | "multiply")
                    }
                    className="mt-1 w-full rounded-lg border bg-white px-2.5 py-1.5 text-xs font-bold"
                  >
                    <option value="max">اعمال بیشینه ضریب (همان ۱.۵ برابر — رویه رایج)</option>
                    <option value="multiply">اعمال تجمیعی (ضریب شب × ضریب تعطیل)</option>
                  </select>
                </div>
              )}
            </div>

            {/* Handover Time (تبصره ماده ۵ + زونیکس) */}
            <div className="space-y-2 rounded-xl border bg-slate-50/70 p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">
                  زمان تغییر و تحول شیفت و بیماران (دقیقه)
                </span>
                <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold text-teal-800">
                  تبصره ماده ۵ + زونیکس
                </span>
              </div>
              <input
                type="number"
                step={5}
                min={0}
                max={120}
                disabled={!canEdit}
                value={policy.handoverMinutes}
                onChange={(e) => setField("handoverMinutes", Number(e.target.value))}
                className="w-full rounded-xl border bg-white px-3 py-2 text-sm font-bold"
              />
              <label className="flex cursor-pointer items-center gap-2 pt-1 font-medium text-slate-700">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={policy.includeHandoverInWorkedHours}
                  onChange={(e) => setField("includeHandoverInWorkedHours", e.target.checked)}
                  className="h-4 w-4 accent-teal-600"
                />
                افزودن زمان تحویل شیفت به ساعت کارکرد هر دو پرستار
              </label>
              <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={policy.noSleepDuringNightHoliday}
                  onChange={(e) => setField("noSleepDuringNightHoliday", e.target.checked)}
                  className="h-4 w-4 accent-teal-600"
                />
                نمایش یادآوری قانونی عدم تخصیص زمان خواب در شیفت شب و تعطیل (ماده ۵)
              </label>
            </div>
          </div>

          {/* Live Coefficient Preview */}
          <div className="flex flex-wrap gap-3 rounded-xl border border-teal-200 bg-teal-50/50 p-3.5 text-xs">
            <span>
              نمونه محاسبه شیفت ۸ ساعته شب عادی:{" "}
              <b className="text-indigo-800">
                {toFaDigits(Math.round((simNight8h.effectiveMinutes / 60) * 10) / 10)} ساعت
              </b>
            </span>
            <span>
              • شیفت ۸ ساعته صبح در روز تعطیل:{" "}
              <b className="text-rose-700">
                {toFaDigits(Math.round((simHolidayDay8h.effectiveMinutes / 60) * 10) / 10)} ساعت
              </b>
            </span>
            <span>
              • شیفت ۸ ساعته شب در روز تعطیل:{" "}
              <b className="text-purple-800">
                {toFaDigits(Math.round((simHolidayNight8h.effectiveMinutes / 60) * 10) / 10)} ساعت
              </b>
            </span>
          </div>
        </div>
      )}

      {/* TAB 3: MANDATORY SAFETY LIMITS & OVERTIME CEILING */}
      {tab === "safety" && (
        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-3">
            {/* Max 12h continuous */}
            <div className="space-y-2 rounded-xl border bg-slate-50/70 p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <label className="flex cursor-pointer items-center gap-1.5 font-bold text-slate-900">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={policy.enforceMaxConsecutiveWorkHours}
                    onChange={(e) => setField("enforceMaxConsecutiveWorkHours", e.target.checked)}
                    className="h-4 w-4 accent-teal-600"
                  />
                  سقف کار متوالی (ساعت)
                </label>
                <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                  ماده ۵ آیین‌نامه
                </span>
              </div>
              <input
                type="number"
                min={6}
                max={24}
                disabled={!canEdit || !policy.enforceMaxConsecutiveWorkHours}
                value={policy.maxConsecutiveWorkHours}
                onChange={(e) => setField("maxConsecutiveWorkHours", Number(e.target.value))}
                className="w-full rounded-xl border bg-white px-3 py-2 text-sm font-black disabled:opacity-50"
              />
              <p className="text-[11px] text-slate-500">
                استاندارد: ۱۲ ساعت متوالی (مانع تخصیص دو شیفت ۸ ساعته پشت‌سرهم = ۱۶ ساعت می‌شود).
              </p>
            </div>

            {/* Max 3 consecutive long shifts */}
            <div className="space-y-2 rounded-xl border bg-slate-50/70 p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <label className="flex cursor-pointer items-center gap-1.5 font-bold text-slate-900">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={policy.enforceMaxConsecutiveLongShifts}
                    onChange={(e) => setField("enforceMaxConsecutiveLongShifts", e.target.checked)}
                    className="h-4 w-4 accent-teal-600"
                  />
                  سقف شیفت لانگ متوالی (روز)
                </label>
                <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold text-teal-800">
                  مقاله زونیکس
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[11px]">
                  حداکثر روز
                  <input
                    type="number"
                    min={1}
                    max={10}
                    disabled={!canEdit || !policy.enforceMaxConsecutiveLongShifts}
                    value={policy.maxConsecutiveLongShifts}
                    onChange={(e) => setField("maxConsecutiveLongShifts", Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border bg-white px-2 py-1.5 text-center font-black"
                  />
                </label>
                <label className="text-[11px]">
                  آستانه لانگ (س)
                  <input
                    type="number"
                    min={8}
                    max={24}
                    disabled={!canEdit || !policy.enforceMaxConsecutiveLongShifts}
                    value={policy.longShiftThresholdHours}
                    onChange={(e) => setField("longShiftThresholdHours", Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border bg-white px-2 py-1.5 text-center font-black"
                  />
                </label>
              </div>
              <p className="text-[11px] text-slate-500">
                شیفت‌های ۱۲ ساعته و بیشتر حداکثر ۳ روز پشت‌سرهم مجاز هستند.
              </p>
            </div>

            {/* Max consecutive night shifts */}
            <div className="space-y-2 rounded-xl border bg-slate-50/70 p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <label className="flex cursor-pointer items-center gap-1.5 font-bold text-slate-900">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={policy.enforceMaxConsecutiveNightShifts}
                    onChange={(e) => setField("enforceMaxConsecutiveNightShifts", e.target.checked)}
                    className="h-4 w-4 accent-teal-600"
                  />
                  سقف شب‌کاری متوالی (شب)
                </label>
                <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                  ایمنی بیمار
                </span>
              </div>
              <input
                type="number"
                min={1}
                max={10}
                disabled={!canEdit || !policy.enforceMaxConsecutiveNightShifts}
                value={policy.maxConsecutiveNightShifts}
                onChange={(e) => setField("maxConsecutiveNightShifts", Number(e.target.value))}
                className="w-full rounded-xl border bg-white px-3 py-2 text-sm font-black disabled:opacity-50"
              />
              <p className="text-[11px] text-slate-500">
                پیش‌فرض: حداکثر ۳ شب متوالی جهت پیشگیری از خستگی مفرط.
              </p>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <label className="rounded-xl border bg-slate-50/70 p-3 text-xs">
              <span className="font-bold text-slate-800">حداقل فاصله استراحت بین دو شیفت (ساعت)</span>
              <input
                type="number"
                min={0}
                max={48}
                disabled={!canEdit}
                value={policy.minRestHours}
                onChange={(e) => setField("minRestHours", Number(e.target.value))}
                className="mt-2 w-full rounded-xl border bg-white px-3 py-2 text-sm font-bold"
              />
            </label>

            <label className="rounded-xl border bg-slate-50/70 p-3 text-xs">
              <span className="font-bold text-slate-800">حداقل روز استراحت (آف) پس از شیفت شب</span>
              <div className="mt-0.5 text-[11px] text-slate-500">در شیفت چرخشی قبل از شروع صبح/عصر (۱ یا ۲ روز)</div>
              <input
                type="number"
                min={0}
                max={4}
                disabled={!canEdit}
                value={policy.minOffDaysAfterNightBlock}
                onChange={(e) => setField("minOffDaysAfterNightBlock", Number(e.target.value))}
                className="mt-1.5 w-full rounded-xl border bg-white px-3 py-2 text-sm font-bold"
              />
            </label>

            <div className="space-y-2 rounded-xl border bg-slate-50/70 p-3 text-xs">
              <div className="flex items-center justify-between">
                <label className="flex cursor-pointer items-center gap-1.5 font-bold text-slate-900">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={policy.enforceMonthlyOvertimeLimit}
                    onChange={(e) => setField("enforceMonthlyOvertimeLimit", e.target.checked)}
                    className="h-4 w-4 accent-teal-600"
                  />
                  سقف اضافه‌کاری ماهانه (ساعت)
                </label>
                <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                  ماده ۵
                </span>
              </div>
              <input
                type="number"
                min={0}
                max={200}
                disabled={!canEdit || !policy.enforceMonthlyOvertimeLimit}
                value={policy.maxMonthlyOvertimeHours}
                onChange={(e) => setField("maxMonthlyOvertimeHours", Number(e.target.value))}
                className="w-full rounded-xl border bg-white px-3 py-2 text-sm font-black disabled:opacity-50"
              />
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { key: "forbidNightToMorning" as const, label: "ممنوعیت شیفت «صبح» بلافاصله پس از «شب»" },
              { key: "forbidNightToEvening" as const, label: "ممنوعیت شیفت «عصر» بلافاصله پس از «شب»" },
              { key: "forbidEveningToMorning" as const, label: "ممنوعیت شیفت «صبح» بلافاصله پس از «عصر»" },
              {
                key: "overtimeRequiresConsent" as const,
                label: "عدم تخصیص اضافه‌کاری اجباری بدون رضایت پرسنل (رأی دیوان عدالت)",
              },
            ].map((item) => (
              <label
                key={item.key}
                className="flex cursor-pointer items-start gap-2 rounded-xl border bg-white p-3 text-xs font-bold text-slate-700"
              >
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={policy[item.key]}
                  onChange={(e) => setField(item.key, e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-teal-600"
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: LEAVE & DELAY POLICIES */}
      {tab === "leave" && (
        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            <label className="rounded-xl border bg-slate-50/70 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">سقف مرخصی ساعتی در هر شیفت</span>
                <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold text-teal-800">
                  ماده ۷۶ / زونیکس
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">استاندارد: ۳ ساعت (حداکثر نصف شیفت روزانه)</div>
              <input
                type="number"
                step="0.5"
                min={1}
                max={12}
                disabled={!canEdit}
                value={policy.maxHourlyLeaveHoursPerShift}
                onChange={(e) => setField("maxHourlyLeaveHoursPerShift", Number(e.target.value))}
                className="mt-2 w-full rounded-xl border bg-white px-3 py-2 text-sm font-bold"
              />
            </label>

            <label className="rounded-xl border bg-slate-50/70 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">مرخصی استحقاقی سالانه (روز)</span>
                <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold text-teal-800">
                  ماده ۷۱
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">۳۰ روز کاری (یا ۲۸ روز = ۴ هفته)</div>
              <input
                type="number"
                min={0}
                max={60}
                disabled={!canEdit}
                value={policy.annualEarnedLeaveDays}
                onChange={(e) => setField("annualEarnedLeaveDays", Number(e.target.value))}
                className="mt-2 w-full rounded-xl border bg-white px-3 py-2 text-sm font-bold"
              />
            </label>

            <label className="rounded-xl border bg-slate-50/70 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">سقف ذخیره مرخصی در سال (روز)</span>
                <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                  ماده ۷۱
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">حداکثر نیمی از استحقاقی سالانه (۱۵ روز)</div>
              <input
                type="number"
                min={0}
                max={30}
                disabled={!canEdit}
                value={policy.maxAnnualCarryoverLeaveDays}
                onChange={(e) => setField("maxAnnualCarryoverLeaveDays", Number(e.target.value))}
                className="mt-2 w-full rounded-xl border bg-white px-3 py-2 text-sm font-bold"
              />
            </label>

            <label className="rounded-xl border bg-slate-50/70 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">مرخصی اضطراری خانواده (روز/سال)</span>
                <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-800">
                  ماده ۷۴
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">۷ روز علاوه بر مرخصی استحقاقی (غیرقابل ذخیره)</div>
              <input
                type="number"
                min={0}
                max={30}
                disabled={!canEdit}
                value={policy.emergencyFamilyLeaveDays}
                onChange={(e) => setField("emergencyFamilyLeaveDays", Number(e.target.value))}
                className="mt-2 w-full rounded-xl border bg-white px-3 py-2 text-sm font-bold"
              />
            </label>

            <label className="rounded-xl border bg-slate-50/70 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">مرخصی اضافه بخش‌های ویژه (روز)</span>
                <span className="rounded bg-purple-50 px-1.5 py-0.5 text-[10px] font-bold text-purple-800">
                  ماده ۳ بهره‌وری
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">محیط‌های غیرمتعارف (روانی/سوختگی): تا ۳۰ روز</div>
              <input
                type="number"
                min={0}
                max={60}
                disabled={!canEdit}
                value={policy.specialWardExtraLeaveDays}
                onChange={(e) => setField("specialWardExtraLeaveDays", Number(e.target.value))}
                className="mt-2 w-full rounded-xl border bg-white px-3 py-2 text-sm font-bold"
              />
            </label>

            <label className="rounded-xl border bg-slate-50/70 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">آستانه شورای پزشکی استعلاجی (روز)</span>
                <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                  ماده ۷۹
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">تا ۳ روز پزشک معتمد؛ بیشتر از ۳ روز شورای پزشکی</div>
              <input
                type="number"
                min={1}
                max={30}
                disabled={!canEdit}
                value={policy.sickLeaveMedicalCouncilThresholdDays}
                onChange={(e) =>
                  setField("sickLeaveMedicalCouncilThresholdDays", Number(e.target.value))
                }
                className="mt-2 w-full rounded-xl border bg-white px-3 py-2 text-sm font-bold"
              />
            </label>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-2 rounded-xl border bg-white p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">تأخیر مجاز ماهانه (دقیقه)</span>
                <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold text-teal-800">
                  زونیکس
                </span>
              </div>
              <input
                type="number"
                step={15}
                min={0}
                max={600}
                disabled={!canEdit}
                value={policy.allowedMonthlyDelayMinutes}
                onChange={(e) => setField("allowedMonthlyDelayMinutes", Number(e.target.value))}
                className="w-full rounded-xl border bg-slate-50 px-3 py-2 text-sm font-bold"
              />
              <label className="flex cursor-pointer items-center gap-2 pt-1 font-medium text-slate-700">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={policy.delayExceedsDeductAll}
                  onChange={(e) => setField("delayExceedsDeductAll", e.target.checked)}
                  className="h-4 w-4 accent-teal-600"
                />
                در صورت عبور از سقف ({toFaDigits(policy.allowedMonthlyDelayMinutes)} دقیقه)، کل ساعات تأخیر از کارکرد کسر شود
              </label>
            </div>

            <div className="space-y-2.5 rounded-xl border bg-white p-3.5 text-xs">
              <label className="flex cursor-pointer items-center gap-2 font-bold text-slate-800">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={policy.excludeOfficialHolidaysFromLeave}
                  onChange={(e) => setField("excludeOfficialHolidaysFromLeave", e.target.checked)}
                  className="h-4 w-4 accent-teal-600"
                />
                عدم احتساب جمعه‌ها و تعطیلات رسمی در بین مرخصی استحقاقی (ماده ۷۷)
              </label>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2.5">
                <label className="flex cursor-pointer items-center gap-2 font-bold text-slate-800">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={policy.enforceLeaveNoticeDays}
                    onChange={(e) => setField("enforceLeaveNoticeDays", e.target.checked)}
                    className="h-4 w-4 accent-teal-600"
                  />
                  مهلت اعلام قبلی مرخصی غیراستعلاجی:
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={0}
                    max={30}
                    disabled={!canEdit || !policy.enforceLeaveNoticeDays}
                    value={policy.minLeaveNoticeDays}
                    onChange={(e) => setField("minLeaveNoticeDays", Number(e.target.value))}
                    className="w-16 rounded-lg border bg-slate-50 px-2 py-1 text-center font-black disabled:opacity-50"
                  />
                  <span className="text-slate-600">روز قبل</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

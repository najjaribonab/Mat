"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileCheck2,
  Send,
  XCircle,
} from "lucide-react";
import JalaliDatePicker from "@/components/jalali-date-picker";
import { callAction } from "@/components/action-form";
import { formatJalali, formatJalaliDateTime, toFaDigits } from "@/lib/jalali";

export type RequestItemDTO = {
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
  leaveSubtype?: string | null;
  hourlyLeaveHours?: number | null;
  status: string;
  reviewNote: string | null;
  appliedAt: string | null;
  appliedSummary: string | null;
  createdAt: string;
};

export type RequestPersonOption = {
  id: number;
  name: string;
  personnelCode: string;
  unitName: string;
};

export type RequestShiftOption = {
  id: number;
  name: string;
  startTime: string;
  endTime: string;
};

const TYPE_LABELS: Record<string, string> = {
  leave: "مرخصی",
  swap: "جابه‌جایی شیفت",
  shift_change: "تغییر نوع شیفت",
  preference: "ترجیح شیفت",
  no_assign: "عدم تخصیص در روز مشخص",
};

function getStatusMeta(status: string) {
  if (status === "approved") {
    return {
      label: "تأیید دفتر پرستاری و اعمال‌شده روی برنامه",
      cls: "bg-emerald-50 text-emerald-800 border-emerald-200",
    };
  }
  if (status === "rejected") {
    return {
      label: "ردشده توسط دفتر پرستاری",
      cls: "bg-red-50 text-red-700 border-red-200",
    };
  }
  if (status === "cancelled") {
    return {
      label: "لغوشده",
      cls: "bg-slate-100 text-slate-600 border-slate-200",
    };
  }
  return {
    label: "ارسال‌شده به دفتر پرستاری (در انتظار تأیید)",
    cls: "bg-amber-50 text-amber-900 border-amber-200",
  };
}

export default function RequestsWorkbench({
  initialRequests,
  personnel,
  shifts,
  selfPersonnelId,
  maxHourlyLeaveHours = 3,
  canCreate,
  canNursingApprove,
}: {
  initialRequests: RequestItemDTO[];
  personnel: RequestPersonOption[];
  shifts: RequestShiftOption[];
  selfPersonnelId: number | null;
  maxHourlyLeaveHours?: number;
  canCreate: boolean;
  canNursingApprove: boolean;
}) {
  const router = useRouter();
  const [list, setList] = useState<RequestItemDTO[]>(initialRequests);
  const [filterTab, setFilterTab] = useState<"all" | "pending" | "approved" | "rejected">(
    canNursingApprove ? "pending" : "all"
  );

  // Form state
  const [personnelId, setPersonnelId] = useState<string>(
    selfPersonnelId ? String(selfPersonnelId) : personnel[0]?.id ? String(personnel[0].id) : ""
  );
  const [type, setType] = useState<string>("leave");
  const [leaveSubtype, setLeaveSubtype] = useState<string>("مرخصی استحقاقی");
  const [hourlyLeaveHours, setHourlyLeaveHours] = useState<string>("2");
  const [title, setTitle] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [replacementPersonnelId, setReplacementPersonnelId] = useState("");
  const [requestedShiftTypeId, setRequestedShiftTypeId] = useState(
    shifts[0]?.id ? String(shifts[0].id) : ""
  );
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Review state per request
  const [reviewNotes, setReviewNotes] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [conflictForReq, setConflictForReq] = useState<{
    id: number;
    note: string;
    message: string;
  } | null>(null);

  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const personMap = useMemo(() => new Map(personnel.map((p) => [p.id, p])), [personnel]);
  const shiftMap = useMemo(() => new Map(shifts.map((s) => [s.id, s])), [shifts]);

  const counts = useMemo(() => {
    let pending = 0,
      approved = 0,
      rejected = 0;
    for (const r of list) {
      if (r.status === "pending_nursing" || r.status === "pending") pending++;
      else if (r.status === "approved") approved++;
      else if (r.status === "rejected") rejected++;
    }
    return { all: list.length, pending, approved, rejected };
  }, [list]);

  const visibleList = useMemo(() => {
    if (filterTab === "all") return list;
    if (filterTab === "pending") {
      return list.filter((r) => r.status === "pending_nursing" || r.status === "pending");
    }
    return list.filter((r) => r.status === filterTab);
  }, [list, filterTab]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);

    const isHourly = type === "leave" && leaveSubtype.includes("ساعتی");
    const res = await callAction("request.create", {
      personnelId: selfPersonnelId || Number(personnelId),
      type,
      title: title.trim() || (type === "leave" ? leaveSubtype : ""),
      description: description.trim(),
      leaveSubtype: type === "leave" ? leaveSubtype : null,
      hourlyLeaveHours: isHourly ? Number(hourlyLeaveHours) : null,
      startDate: type === "leave" ? startDate : null,
      endDate: type === "leave" ? (isHourly ? startDate : endDate) : null,
      targetDate: type !== "leave" ? targetDate : null,
      replacementPersonnelId: type === "swap" && replacementPersonnelId ? Number(replacementPersonnelId) : null,
      requestedShiftTypeId:
        (type === "shift_change" || type === "preference") && requestedShiftTypeId
          ? Number(requestedShiftTypeId)
          : null,
    });

    setSubmitting(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error || "خطا در ثبت درخواست" });
      return;
    }

    const created = res.request as RequestItemDTO | undefined;
    if (created) {
      setList((prev) => [created, ...prev]);
    }
    setTitle("");
    setDescription("");
    setStartDate("");
    setEndDate("");
    setTargetDate("");
    setReplacementPersonnelId("");
    setFeedback({
      type: "ok",
      text: res.message || "درخواست ثبت و جهت تأیید به دفتر پرستاری ارسال شد",
    });
    router.refresh();
  }

  async function handleReview(id: number, status: "approved" | "rejected", force = false) {
    setBusyId(id);
    setFeedback(null);
    const note =
      (reviewNotes[id] || "").trim() ||
      (status === "approved"
        ? "تأیید و اعمال توسط دفتر پرستاری بیمارستان"
        : "ردشده توسط دفتر پرستاری بیمارستان");

    const res = await callAction("request.review", { id, status, note, force });
    setBusyId(null);

    if (!res.ok) {
      if (res.canOverride && status === "approved") {
        setConflictForReq({
          id,
          note,
          message: res.error || "تعارض با قوانین شیفت‌بندی در زمان اعمال درخواست",
        });
        return;
      }
      setFeedback({ type: "err", text: res.error || "خطا در بررسی درخواست" });
      return;
    }

    const updated = res.request as RequestItemDTO | undefined;
    if (updated) {
      setList((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    }
    setConflictForReq(null);
    setFeedback({ type: "ok", text: res.message || "نتیجه بررسی ثبت شد" });
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {/* WORKFLOW EXPLANATION HEADER */}
      <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-2xl font-black">
              {canNursingApprove
                ? "کارتابل دفتر پرستاری — بررسی، تأیید و اعمال درخواست‌ها"
                : "درخواست‌ها و مرخصی (ارسال به دفتر پرستاری)"}
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              هر درخواست پس از ثبت به دفتر پرستاری بیمارستان ارسال می‌شود؛ پیش از تأیید تغییری در جدول شیفت ایجاد نمی‌شود و پس از تأیید دفتر پرستاری به‌صورت خودکار روی شیفت‌بندی اعمال می‌گردد.
            </p>
          </div>
          {canNursingApprove && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3.5 py-1.5 text-xs font-black text-teal-800">
              <FileCheck2 className="h-4 w-4" />
              مجوز تأیید نهایی دفتر پرستاری فعال است
            </span>
          )}
        </div>

        {/* 3-Step Visual Pipeline */}
        <div className="grid gap-2 text-xs sm:grid-cols-3">
          <div className="flex items-center gap-2 rounded-xl border bg-slate-50 px-3 py-2">
            <Send className="h-4 w-4 shrink-0 text-teal-600" />
            <span>
              <b>۱. ثبت درخواست:</b> توسط پرستار یا سرپرستار بخش
            </span>
          </div>
          <div className="flex items-center gap-2 rounded-xl border bg-amber-50/70 px-3 py-2 text-amber-900">
            <Clock className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              <b>۲. تأیید دفتر پرستاری:</b> بررسی قوانین و تأیید/رد نهایی
            </span>
          </div>
          <div className="flex items-center gap-2 rounded-xl border bg-emerald-50/70 px-3 py-2 text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              <b>۳. اعمال خودکار:</b> تغییر مرخصی/جابه‌جایی/شیفت روی جدول
            </span>
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-2xl border px-4 py-3 text-sm font-medium ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* CREATE REQUEST FORM */}
      {canCreate && (
        <form
          onSubmit={handleCreate}
          className="space-y-4 rounded-2xl bg-white p-5 shadow-sm"
        >
          <div className="flex items-center justify-between border-b pb-3">
            <h2 className="font-black text-slate-900">ثبت درخواست جدید (ارسال به دفتر پرستاری)</h2>
            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800">
              پس از ثبت برای دفتر پرستاری ارسال می‌شود
            </span>
          </div>

          <div className="grid items-end gap-3 md:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">نوع درخواست *</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full rounded-xl border bg-white px-3 py-2 text-sm font-bold"
              >
                <option value="leave">مرخصی (استحقاقی / استعلاجی / ...)</option>
                <option value="swap">جابه‌جایی شیفت با همکار</option>
                <option value="shift_change">تغییر نوع شیفت در روز مشخص</option>
                <option value="no_assign">عدم تخصیص در روز مشخص</option>
                <option value="preference">ترجیح شیفت</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">عنوان درخواست *</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                placeholder={
                  type === "leave"
                    ? "مثلاً مرخصی استحقاقی ۲ روزه"
                    : type === "swap"
                      ? "مثلاً جابه‌جایی شیفت عصر"
                      : "عنوان درخواست..."
                }
                className="w-full rounded-xl border px-3 py-2 text-sm"
              />
            </div>

            {!selfPersonnelId && (
              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-bold text-slate-600">
                  پرستار / پرسنل درخواست‌کننده *
                </label>
                <select
                  value={personnelId}
                  onChange={(e) => setPersonnelId(e.target.value)}
                  required
                  className="w-full rounded-xl border bg-white px-3 py-2 text-sm font-medium"
                >
                  <option value="">انتخاب پرسنل</option>
                  {personnel.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.name} ({p.personnelCode}) — {p.unitName}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {type === "leave" ? (
              <>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-600">نوع مرخصی</label>
                  <select
                    value={leaveSubtype}
                    onChange={(e) => setLeaveSubtype(e.target.value)}
                    className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
                  >
                    <option>مرخصی استحقاقی</option>
                    <option>مرخصی ساعتی</option>
                    <option>مرخصی اضطراری خانواده (ماده ۷۴)</option>
                    <option>مرخصی استعلاجی</option>
                    <option>مرخصی بدون حقوق</option>
                    <option>مرخصی زایمان</option>
                    <option>مرخصی تشویقی</option>
                    <option>مأموریت اداری / آموزشی</option>
                  </select>
                </div>
                <JalaliDatePicker
                  name="startDate"
                  label={leaveSubtype.includes("ساعتی") ? "تاریخ شیفت (شمسی)" : "از تاریخ (شمسی)"}
                  placeholder="انتخاب تاریخ شروع مرخصی"
                  value={startDate}
                  onChange={setStartDate}
                  required
                />
                {leaveSubtype.includes("ساعتی") ? (
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-600">
                      ساعت مرخصی ساعتی (حداکثر {toFaDigits(maxHourlyLeaveHours)} س) *
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min={0.5}
                      max={maxHourlyLeaveHours}
                      value={hourlyLeaveHours}
                      onChange={(e) => setHourlyLeaveHours(e.target.value)}
                      required
                      className="w-full rounded-xl border px-3 py-2 text-sm font-bold"
                    />
                  </div>
                ) : (
                  <JalaliDatePicker
                    name="endDate"
                    label="تا تاریخ (شمسی)"
                    placeholder="انتخاب تاریخ پایان مرخصی"
                    value={endDate}
                    onChange={setEndDate}
                    required
                  />
                )}
              </>
            ) : (
              <JalaliDatePicker
                name="targetDate"
                label="تاریخ مورد نظر (شمسی)"
                placeholder="انتخاب تاریخ شمسی"
                value={targetDate}
                onChange={setTargetDate}
                required
              />
            )}

            {type === "swap" && (
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">
                  پرستار جایگزین *
                </label>
                <select
                  value={replacementPersonnelId}
                  onChange={(e) => setReplacementPersonnelId(e.target.value)}
                  required
                  className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
                >
                  <option value="">انتخاب جایگزین</option>
                  {personnel
                    .filter((p) => String(p.id) !== (selfPersonnelId ? String(selfPersonnelId) : personnelId))
                    .map((p) => (
                      <option key={p.id} value={String(p.id)}>
                        {p.name} ({p.personnelCode}) — {p.unitName}
                      </option>
                    ))}
                </select>
              </div>
            )}

            {(type === "shift_change" || type === "preference") && (
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">
                  نوع شیفت درخواستی *
                </label>
                <select
                  value={requestedShiftTypeId}
                  onChange={(e) => setRequestedShiftTypeId(e.target.value)}
                  required
                  className="w-full rounded-xl border bg-white px-3 py-2 text-sm font-bold"
                >
                  {shifts.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.name} ({toFaDigits(s.startTime)} تا {toFaDigits(s.endTime)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="md:col-span-4">
              <label className="mb-1 block text-xs text-slate-600">توضیحات تکمیلی</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="دلیل درخواست یا توضیحات برای دفتر پرستاری..."
                className="w-full rounded-xl border px-3 py-2 text-sm"
                rows={2}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-teal-600 py-2.5 text-sm font-bold text-white hover:bg-teal-700 disabled:opacity-50"
          >
            {submitting
              ? "در حال ارسال به دفتر پرستاری..."
              : "ثبت درخواست و ارسال به دفتر پرستاری بیمارستان"}
          </button>
        </form>
      )}

      {/* FILTER TABS */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: "pending", label: `در انتظار تأیید دفتر پرستاری (${toFaDigits(counts.pending)})` },
          { key: "approved", label: `تأیید و اعمال‌شده (${toFaDigits(counts.approved)})` },
          { key: "rejected", label: `ردشده (${toFaDigits(counts.rejected)})` },
          { key: "all", label: `همه درخواست‌ها (${toFaDigits(counts.all)})` },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilterTab(tab.key as typeof filterTab)}
            className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
              filterTab === tab.key
                ? "border-teal-600 bg-teal-600 text-white shadow-sm"
                : "bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* REQUESTS LIST */}
      <div className="space-y-3">
        {visibleList.length === 0 && (
          <div className="rounded-2xl bg-white p-8 text-center text-sm text-slate-400 shadow-sm">
            درخواستی در این بخش وجود ندارد.
          </div>
        )}

        {visibleList.map((r) => {
          const p = personMap.get(r.personnelId);
          const rep = r.replacementPersonnelId ? personMap.get(r.replacementPersonnelId) : null;
          const reqShift = r.requestedShiftTypeId ? shiftMap.get(r.requestedShiftTypeId) : null;
          const stMeta = getStatusMeta(r.status);
          const isPending = r.status === "pending_nursing" || r.status === "pending";
          const isBusy = busyId === r.id;

          return (
            <div key={r.id} className="space-y-2.5 rounded-2xl border bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-base font-black text-slate-900">{r.title}</span>
                <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-bold text-teal-800">
                  {TYPE_LABELS[r.type] || r.type}
                </span>
                <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${stMeta.cls}`}>
                  {stMeta.label}
                </span>
                <span className="mr-auto text-xs text-slate-500">
                  {p ? `${p.name} (${p.unitName})` : ""} • ثبت: {formatJalaliDateTime(r.createdAt)}
                </span>
              </div>

              <div className="flex flex-wrap gap-3 text-xs text-slate-600">
                {r.leaveSubtype && (
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-bold text-slate-700">
                    {r.leaveSubtype}
                  </span>
                )}
                {r.hourlyLeaveHours ? (
                  <span className="rounded bg-sky-100 px-2 py-0.5 font-bold text-sky-900">
                    مرخصی ساعتی: {toFaDigits(r.hourlyLeaveHours)} ساعت
                  </span>
                ) : null}
                {r.startDate && <span>از تاریخ: <b>{formatJalali(r.startDate)}</b></span>}
                {r.endDate && <span>تا تاریخ: <b>{formatJalali(r.endDate)}</b></span>}
                {r.targetDate && <span>تاریخ مشخص: <b>{formatJalali(r.targetDate)}</b></span>}
                {rep && <span>جایگزین: <b>{rep.name}</b></span>}
                {reqShift && (
                  <span>
                    شیفت درخواستی: <b>{reqShift.name} ({toFaDigits(reqShift.startTime)}-{toFaDigits(reqShift.endTime)})</b>
                  </span>
                )}
              </div>

              {r.description && <p className="text-sm text-slate-600">{r.description}</p>}

              {r.reviewNote && (
                <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  <b>نظر دفتر پرستاری:</b> {r.reviewNote}
                </div>
              )}

              {r.status === "approved" && r.appliedSummary && (
                <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <div>
                    <div>{r.appliedSummary}</div>
                    {r.appliedAt && (
                      <div className="mt-0.5 text-[11px] text-emerald-700">
                        زمان اعمال خودکار: {formatJalaliDateTime(r.appliedAt)}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* NURSING OFFICE REVIEW CONTROLS */}
              {isPending && canNursingApprove && (
                <div className="flex flex-col gap-2 border-t pt-3 sm:flex-row sm:items-center">
                  <input
                    value={reviewNotes[r.id] || ""}
                    onChange={(e) =>
                      setReviewNotes((prev) => ({ ...prev, [r.id]: e.target.value }))
                    }
                    placeholder="توضیح یا نظر دفتر پرستاری (اختیاری)..."
                    className="flex-1 rounded-xl border bg-slate-50 px-3 py-2 text-xs focus:bg-white focus:outline-none"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleReview(r.id, "approved", false)}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {isBusy ? "در حال اعمال..." : "تأیید و اعمال روی شیفت‌بندی"}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleReview(r.id, "rejected", false)}
                      className="inline-flex items-center gap-1 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      رد درخواست
                    </button>
                  </div>
                </div>
              )}

              {isPending && !canNursingApprove && (
                <div className="rounded-xl bg-amber-50/70 px-3 py-2 text-xs text-amber-900">
                  این درخواست در کارتابل <b>دفتر پرستاری بیمارستان</b> در انتظار بررسی است و پس از تأیید نهایی به‌صورت خودکار روی جدول شیفت اعمال خواهد شد.
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* CONFLICT OVERRIDE MODAL FOR NURSING OFFICE */}
      {conflictForReq && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-900/50 p-4"
          onClick={() => setConflictForReq(null)}
        >
          <div
            className="w-full max-w-md space-y-4 rounded-2xl bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 text-amber-700">
              <AlertTriangle className="h-5 w-5" />
              <h3 className="font-black">هشدار تعارض قوانین هنگام اعمال درخواست</h3>
            </div>
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-6 text-amber-900">
              {conflictForReq.message}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConflictForReq(null)}
                className="rounded-xl border px-4 py-2 text-xs font-bold text-slate-700"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={() => handleReview(conflictForReq.id, "approved", true)}
                className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700"
              >
                تأیید و اعمال با استثنای دفتر پرستاری
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

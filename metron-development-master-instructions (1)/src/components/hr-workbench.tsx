"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  Briefcase,
  FileSpreadsheet,
  Pencil,
  Search,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import JalaliDatePicker from "@/components/jalali-date-picker";
import ImportPersonnel from "@/components/import-personnel";
import { callAction } from "@/components/action-form";
import { useFallbackToken, withFallbackToken } from "@/components/session-sync";
import { formatJalali, toFaDigits, todayTehranDateOnly } from "@/lib/jalali";

export type HrHospitalOption = { id: number; name: string };
export type HrUnitOption = { id: number; hospitalId: number; name: string; code: string };
export type HrSimpleOption = { id: number; name: string; code: string };

export type HrPersonnelRow = {
  id: number;
  personnelCode: string;
  firstName: string;
  lastName: string;
  nationalCode: string | null;
  specialty: string | null;
  phone: string | null;
  emergencyPhone: string | null;
  jobGroupId: number | null;
  unitId: number | null;
  employmentType: string | null;
  status: string;
  hireDate: string | null;
  requiredHoursMonthly: number;
  maxConsecutiveShifts: number;
  minRestHours: number;
  maxNightPerMonth: number;
  yearsOfService: number;
  hardshipReductionHours: number;
  isRotatingShift: boolean;
  nursingPassHoursMonthly: number;
  productivityLawEnabled: boolean;
  overtimeConsent: boolean;
  allowedShiftTypeIds: number[];
  skillIds: number[];
  notes: string | null;
};

export type HrTransferRow = {
  id: number;
  personnelId: number;
  fromUnitId: number | null;
  toUnitId: number;
  effectiveDate: string;
  reason: string | null;
  createdAt: string;
};

export default function HrWorkbench({
  initialPersonnel,
  initialTransfers,
  hospitals,
  units,
  jobGroups,
  skills,
  shifts,
}: {
  initialPersonnel: HrPersonnelRow[];
  initialTransfers: HrTransferRow[];
  hospitals: HrHospitalOption[];
  units: HrUnitOption[];
  jobGroups: HrSimpleOption[];
  skills: HrSimpleOption[];
  shifts: HrSimpleOption[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"register" | "list" | "transfer" | "tools">("list");

  const [staffList, setStaffList] = useState<HrPersonnelRow[]>(initialPersonnel);
  const [transfers, setTransfers] = useState<HrTransferRow[]>(initialTransfers);

  // Filters on List tab
  const [search, setSearch] = useState("");
  const [filterHospitalId, setFilterHospitalId] = useState("");
  const [filterUnitId, setFilterUnitId] = useState("");
  const [filterStatus, setFilterStatus] = useState<"all" | "active" | "inactive">("all");

  // Register new personnel form
  const [personnelCode, setPersonnelCode] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [nationalCode, setNationalCode] = useState("");
  const [specialty, setSpecialty] = useState("");
  const [phone, setPhone] = useState("");
  const [emergencyPhone, setEmergencyPhone] = useState("");
  const [hireDate, setHireDate] = useState("");
  const [regHospitalId, setRegHospitalId] = useState(
    hospitals[0]?.id ? String(hospitals[0].id) : ""
  );
  const [regUnitId, setRegUnitId] = useState("");
  const [jobGroupId, setJobGroupId] = useState(
    jobGroups[0]?.id ? String(jobGroups[0].id) : ""
  );
  const [employmentType, setEmploymentType] = useState("رسمی");
  const [requiredHoursMonthly, setRequiredHoursMonthly] = useState(176);
  const [maxConsecutiveShifts, setMaxConsecutiveShifts] = useState(5);
  const [minRestHours, setMinRestHours] = useState(11);
  const [maxNightPerMonth, setMaxNightPerMonth] = useState(10);
  const [yearsOfService, setYearsOfService] = useState(0);
  const [hardshipReductionHours, setHardshipReductionHours] = useState(1);
  const [isRotatingShift, setIsRotatingShift] = useState(true);
  const [nursingPassHoursMonthly, setNursingPassHoursMonthly] = useState(0);
  const [productivityLawEnabled, setProductivityLawEnabled] = useState(true);
  const [overtimeConsent, setOvertimeConsent] = useState(true);
  const [allowedShiftIds, setAllowedShiftIds] = useState<number[]>(() =>
    shifts.map((s) => s.id)
  );
  const [selectedSkillIds, setSelectedSkillIds] = useState<number[]>([]);
  const [notes, setNotes] = useState("");

  // Edit modal
  const [editing, setEditing] = useState<HrPersonnelRow | null>(null);
  const [editFirstName, setEditFirstName] = useState("");
  const [editLastName, setEditLastName] = useState("");
  const [editNationalCode, setEditNationalCode] = useState("");
  const [editSpecialty, setEditSpecialty] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editEmergencyPhone, setEditEmergencyPhone] = useState("");
  const [editUnitId, setEditUnitId] = useState("");
  const [editJobGroupId, setEditJobGroupId] = useState("");
  const [editEmploymentType, setEditEmploymentType] = useState("رسمی");
  const [editStatus, setEditStatus] = useState("active");
  const [editHireDate, setEditHireDate] = useState("");
  const [editReqHours, setEditReqHours] = useState(176);
  const [editMaxConsec, setEditMaxConsec] = useState(5);
  const [editMinRest, setEditMinRest] = useState(11);
  const [editMaxNight, setEditMaxNight] = useState(10);
  const [editYearsOfService, setEditYearsOfService] = useState(0);
  const [editHardshipHours, setEditHardshipHours] = useState(1);
  const [editIsRotating, setEditIsRotating] = useState(true);
  const [editNursingPass, setEditNursingPass] = useState(0);
  const [editProdEnabled, setEditProdEnabled] = useState(true);
  const [editOvertimeConsent, setEditOvertimeConsent] = useState(true);
  const [editAllowedShifts, setEditAllowedShifts] = useState<number[]>([]);
  const [editSkillIds, setEditSkillIds] = useState<number[]>([]);

  // Transfer form
  const [trPersonId, setTrPersonId] = useState(
    initialPersonnel[0]?.id ? String(initialPersonnel[0].id) : ""
  );
  const [trToUnitId, setTrToUnitId] = useState("");
  const [trEffectiveDate, setTrEffectiveDate] = useState(() => todayTehranDateOnly());
  const [trReason, setTrReason] = useState("");

  // Job group / Skill creation
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupCode, setNewGroupCode] = useState("");
  const [newSkillName, setNewSkillName] = useState("");
  const [newSkillCode, setNewSkillCode] = useState("");

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const fallbackToken = useFallbackToken();

  const hospitalMap = useMemo(() => new Map(hospitals.map((h) => [h.id, h.name])), [hospitals]);
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);
  const groupMap = useMemo(() => new Map(jobGroups.map((g) => [g.id, g.name])), [jobGroups]);

  const regUnits = useMemo(() => {
    if (!regHospitalId) return units;
    const hid = Number(regHospitalId);
    return units.filter((u) => u.hospitalId === hid);
  }, [units, regHospitalId]);

  const filterUnits = useMemo(() => {
    if (!filterHospitalId) return units;
    const hid = Number(filterHospitalId);
    return units.filter((u) => u.hospitalId === hid);
  }, [units, filterHospitalId]);

  const filteredStaff = useMemo(() => {
    return staffList.filter((p) => {
      if (filterStatus !== "all" && p.status !== filterStatus) return false;
      if (filterUnitId && p.unitId !== Number(filterUnitId)) return false;
      if (filterHospitalId) {
        const u = p.unitId ? unitMap.get(p.unitId) : null;
        if (!u || u.hospitalId !== Number(filterHospitalId)) return false;
      }
      if (search.trim()) {
        const hay = `${p.firstName} ${p.lastName} ${p.personnelCode} ${p.nationalCode || ""} ${p.phone || ""} ${p.specialty || ""}`;
        if (!hay.includes(search.trim())) return false;
      }
      return true;
    });
  }, [staffList, filterStatus, filterUnitId, filterHospitalId, search, unitMap]);

  const activeCount = useMemo(
    () => staffList.filter((p) => p.status === "active").length,
    [staffList]
  );
  const inactiveCount = staffList.length - activeCount;

  function unitLabel(uId: number | null): string {
    if (!uId) return "بدون بخش";
    const u = unitMap.get(uId);
    if (!u) return "—";
    const hName = hospitalMap.get(u.hospitalId);
    return hName ? `${u.name} (${hName})` : u.name;
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setBusy(true);
    const res = await callAction("personnel.create", {
      personnelCode,
      firstName,
      lastName,
      nationalCode,
      specialty,
      phone,
      emergencyPhone,
      hireDate,
      unitId: regUnitId || null,
      jobGroupId: jobGroupId || null,
      employmentType,
      requiredHoursMonthly,
      maxConsecutiveShifts,
      minRestHours,
      maxNightPerMonth,
      yearsOfService,
      hardshipReductionHours,
      isRotatingShift,
      nursingPassHoursMonthly,
      productivityLawEnabled,
      overtimeConsent,
      allowedShiftTypeIds: allowedShiftIds,
      skillIds: selectedSkillIds,
      notes,
    });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error || "خطا در ثبت مشخصات پرسنل" });
      return;
    }
    const created = res.person as HrPersonnelRow | undefined;
    if (created) {
      setStaffList((prev) => [
        {
          ...created,
          allowedShiftTypeIds: Array.isArray(created.allowedShiftTypeIds)
            ? created.allowedShiftTypeIds
            : [],
          skillIds: Array.isArray(created.skillIds) ? created.skillIds : [],
        },
        ...prev,
      ]);
    }
    setPersonnelCode("");
    setFirstName("");
    setLastName("");
    setNationalCode("");
    setSpecialty("");
    setPhone("");
    setEmergencyPhone("");
    setHireDate("");
    setNotes("");
    setFeedback({ type: "ok", text: res.message || "پرونده پرسنلی با موفقیت ثبت شد" });
    setTab("list");
    router.refresh();
  }

  function openEdit(p: HrPersonnelRow) {
    setEditing(p);
    setEditFirstName(p.firstName);
    setEditLastName(p.lastName);
    setEditNationalCode(p.nationalCode || "");
    setEditSpecialty(p.specialty || "");
    setEditPhone(p.phone || "");
    setEditEmergencyPhone(p.emergencyPhone || "");
    setEditUnitId(p.unitId ? String(p.unitId) : "");
    setEditJobGroupId(p.jobGroupId ? String(p.jobGroupId) : "");
    setEditEmploymentType(p.employmentType || "رسمی");
    setEditStatus(p.status);
    setEditHireDate(p.hireDate || "");
    setEditReqHours(p.requiredHoursMonthly);
    setEditMaxConsec(p.maxConsecutiveShifts);
    setEditMinRest(p.minRestHours);
    setEditMaxNight(p.maxNightPerMonth);
    setEditYearsOfService(p.yearsOfService || 0);
    setEditHardshipHours(p.hardshipReductionHours ?? 1);
    setEditIsRotating(p.isRotatingShift ?? true);
    setEditNursingPass(p.nursingPassHoursMonthly || 0);
    setEditProdEnabled(p.productivityLawEnabled ?? true);
    setEditOvertimeConsent(p.overtimeConsent ?? true);
    setEditAllowedShifts(p.allowedShiftTypeIds || []);
    setEditSkillIds(p.skillIds || []);
    setFeedback(null);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setFeedback(null);
    const res = await callAction("personnel.update", {
      id: editing.id,
      firstName: editFirstName,
      lastName: editLastName,
      nationalCode: editNationalCode,
      specialty: editSpecialty,
      phone: editPhone,
      emergencyPhone: editEmergencyPhone,
      unitId: editUnitId || null,
      jobGroupId: editJobGroupId || null,
      employmentType: editEmploymentType,
      status: editStatus,
      hireDate: editHireDate,
      requiredHoursMonthly: editReqHours,
      maxConsecutiveShifts: editMaxConsec,
      minRestHours: editMinRest,
      maxNightPerMonth: editMaxNight,
      yearsOfService: editYearsOfService,
      hardshipReductionHours: editHardshipHours,
      isRotatingShift: editIsRotating,
      nursingPassHoursMonthly: editNursingPass,
      productivityLawEnabled: editProdEnabled,
      overtimeConsent: editOvertimeConsent,
      allowedShiftTypeIds: editAllowedShifts,
      skillIds: editSkillIds,
    });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error || "خطا در ویرایش پرسنل" });
      return;
    }
    const updated = res.person as HrPersonnelRow | undefined;
    if (updated) {
      setStaffList((prev) =>
        prev.map((x) =>
          x.id === updated.id
            ? {
                ...updated,
                allowedShiftTypeIds: Array.isArray(updated.allowedShiftTypeIds)
                  ? updated.allowedShiftTypeIds
                  : [],
                skillIds: Array.isArray(updated.skillIds) ? updated.skillIds : [],
              }
            : x
        )
      );
    }
    setEditing(null);
    setFeedback({ type: "ok", text: res.message || "مشخصات پرسنل به‌روزرسانی شد" });
    router.refresh();
  }

  async function handleToggleStatus(p: HrPersonnelRow) {
    setBusy(true);
    setFeedback(null);
    const res = await callAction("personnel.toggleStatus", { id: p.id });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error || "خطا در تغییر وضعیت" });
      return;
    }
    const updated = res.person as HrPersonnelRow | undefined;
    if (updated) {
      setStaffList((prev) =>
        prev.map((x) => (x.id === updated.id ? { ...x, status: updated.status } : x))
      );
    }
    setFeedback({ type: "ok", text: res.message || "وضعیت تغییر کرد" });
    router.refresh();
  }

  async function handleTransfer(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    const res = await callAction("personnel.transfer", {
      personnelId: Number(trPersonId),
      toUnitId: Number(trToUnitId),
      effectiveDate: trEffectiveDate,
      reason: trReason.trim(),
    });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error || "خطا در ثبت انتقال" });
      return;
    }
    const newTransfer = res.transfer as HrTransferRow | undefined;
    const updatedPerson = res.person as HrPersonnelRow | undefined;
    if (newTransfer) {
      setTransfers((prev) => [
        {
          ...newTransfer,
          createdAt:
            typeof newTransfer.createdAt === "string"
              ? newTransfer.createdAt
              : new Date().toISOString(),
        },
        ...prev,
      ]);
    }
    if (updatedPerson) {
      setStaffList((prev) =>
        prev.map((x) => (x.id === updatedPerson.id ? { ...x, unitId: updatedPerson.unitId } : x))
      );
    }
    setTrToUnitId("");
    setTrReason("");
    setFeedback({ type: "ok", text: res.message || "انتقال پرسنل با موفقیت ثبت شد" });
    router.refresh();
  }

  async function handleCreateJobGroup(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await callAction("jobGroup.create", {
      name: newGroupName.trim(),
      code: newGroupCode.trim(),
    });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error || "خطا در افزودن گروه شغلی" });
      return;
    }
    setNewGroupName("");
    setNewGroupCode("");
    setFeedback({ type: "ok", text: res.message || "گروه شغلی افزوده شد" });
    router.refresh();
  }

  async function handleCreateSkill(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await callAction("skill.create", {
      name: newSkillName.trim(),
      code: newSkillCode.trim(),
    });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error || "خطا در افزودن مهارت" });
      return;
    }
    setNewSkillName("");
    setNewSkillCode("");
    setFeedback({ type: "ok", text: res.message || "مهارت افزوده شد" });
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-teal-600 text-white">
            <Briefcase className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-black">کارتابل کارگزینی و امور پرسنلی</h1>
            <p className="text-xs text-slate-500">
              ثبت مشخصات و اضافه کردن پرسنل جدید، ویرایش پرونده، انتقال تاریخ‌دار بین بخش‌ها و بیمارستان‌ها و ورود/خروجی Excel
            </p>
          </div>
        </div>
        <a
          href={withFallbackToken("/api/export/personnel", fallbackToken)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
        >
          <FileSpreadsheet className="h-4 w-4" />
          خروجی Excel کل پرسنل
        </a>
      </div>

      {/* KPI CARDS */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">پرسنل فعال</div>
          <div className="mt-1 text-3xl font-black text-teal-700">{toFaDigits(activeCount)}</div>
        </div>
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">پرسنل غیرفعال (حفظ سابقه)</div>
          <div className="mt-1 text-3xl font-black text-slate-500">{toFaDigits(inactiveCount)}</div>
        </div>
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">بیمارستان‌ها / بخش‌ها</div>
          <div className="mt-1 text-3xl font-black text-slate-800">
            {toFaDigits(hospitals.length)} / {toFaDigits(units.length)}
          </div>
        </div>
        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">سوابق انتقال ثبت‌شده</div>
          <div className="mt-1 text-3xl font-black text-indigo-700">
            {toFaDigits(transfers.length)}
          </div>
        </div>
      </div>

      {/* TABS */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: "list", label: `فهرست و پرونده پرسنل (${toFaDigits(staffList.length)})`, icon: Users },
          { key: "register", label: "ثبت مشخصات و اضافه کردن پرسنل جدید", icon: UserPlus },
          { key: "transfer", label: `انتقال بین بخش‌ها و سوابق (${toFaDigits(transfers.length)})`, icon: ArrowLeftRight },
          { key: "tools", label: "ورود گروهی Excel، گروه‌های شغلی و مهارت‌ها", icon: FileSpreadsheet },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setTab(t.key as typeof tab);
                setFeedback(null);
              }}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold transition ${
                active
                  ? "border-teal-600 bg-teal-600 text-white shadow-sm"
                  : "bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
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

      {/* TAB 1: REGISTER NEW PERSONNEL */}
      {tab === "register" && (
        <form
          onSubmit={handleRegister}
          className="space-y-4 rounded-2xl bg-white p-5 shadow-sm"
        >
          <h2 className="border-b pb-3 text-base font-black text-slate-900">
            فرم ثبت مشخصات و تشکیل پرونده پرسنلی جدید (کارگزینی)
          </h2>

          <div className="grid gap-3 md:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">کد پرسنلی *</label>
              <input
                value={personnelCode}
                onChange={(e) => setPersonnelCode(e.target.value)}
                required
                placeholder="مثلاً P-4001"
                className="w-full rounded-xl border px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">نام *</label>
              <input
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                required
                placeholder="نام"
                className="w-full rounded-xl border px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">نام خانوادگی *</label>
              <input
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                required
                placeholder="نام خانوادگی"
                className="w-full rounded-xl border px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-600">کد ملی (اختیاری)</label>
              <input
                value={nationalCode}
                onChange={(e) => setNationalCode(e.target.value)}
                placeholder="۱۰ رقم"
                className="w-full rounded-xl border px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-600">شماره همراه</label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="۰۹۱۲..."
                className="w-full rounded-xl border px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-600">تلفن تماس اضطراری</label>
              <input
                value={emergencyPhone}
                onChange={(e) => setEmergencyPhone(e.target.value)}
                placeholder="شماره اضطراری"
                className="w-full rounded-xl border px-3 py-2 text-sm"
              />
            </div>
            <JalaliDatePicker
              name="hireDate"
              label="تاریخ شروع همکاری (شمسی)"
              placeholder="انتخاب تاریخ شمسی"
              value={hireDate}
              onChange={setHireDate}
            />
            <div>
              <label className="mb-1 block text-xs text-slate-600">تخصص / سمت</label>
              <input
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                placeholder="مثلاً پرستار مراقبت ویژه"
                className="w-full rounded-xl border px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">بیمارستان</label>
              <select
                value={regHospitalId}
                onChange={(e) => {
                  setRegHospitalId(e.target.value);
                  setRegUnitId("");
                }}
                className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
              >
                <option value="">همه بیمارستان‌ها</option>
                {hospitals.map((h) => (
                  <option key={h.id} value={String(h.id)}>
                    {h.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">بخش / واحد محل خدمت *</label>
              <select
                value={regUnitId}
                onChange={(e) => setRegUnitId(e.target.value)}
                required
                className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
              >
                <option value="">انتخاب بخش</option>
                {regUnits.map((u) => (
                  <option key={u.id} value={String(u.id)}>
                    {u.name} ({hospitalMap.get(u.hospitalId)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">گروه شغلی</label>
              <select
                value={jobGroupId}
                onChange={(e) => setJobGroupId(e.target.value)}
                className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
              >
                <option value="">انتخاب گروه شغلی</option>
                {jobGroups.map((g) => (
                  <option key={g.id} value={String(g.id)}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">نوع استخدام / قرارداد</label>
              <select
                value={employmentType}
                onChange={(e) => setEmploymentType(e.target.value)}
                className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
              >
                <option>رسمی</option>
                <option>پیمانی</option>
                <option>قراردادی</option>
                <option>طرحی</option>
                <option>شرکتی</option>
              </select>
            </div>
          </div>

          {/* Scheduling parameters */}
          <div className="grid gap-3 rounded-xl bg-slate-50 p-4 md:grid-cols-4">
            <label className="text-xs font-bold text-slate-600">
              ساعات موظفی ماهانه
              <input
                type="number"
                value={requiredHoursMonthly}
                onChange={(e) => setRequiredHoursMonthly(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border bg-white px-3 py-2 text-sm"
              />
            </label>
            <label className="text-xs font-bold text-slate-600">
              حداکثر شیفت متوالی (روز)
              <input
                type="number"
                value={maxConsecutiveShifts}
                onChange={(e) => setMaxConsecutiveShifts(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border bg-white px-3 py-2 text-sm"
              />
            </label>
            <label className="text-xs font-bold text-slate-600">
              حداقل استراحت (ساعت)
              <input
                type="number"
                value={minRestHours}
                onChange={(e) => setMinRestHours(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border bg-white px-3 py-2 text-sm"
              />
            </label>
            <label className="text-xs font-bold text-slate-600">
              سقف شب‌کاری در ماه
              <input
                type="number"
                value={maxNightPerMonth}
                onChange={(e) => setMaxNightPerMonth(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border bg-white px-3 py-2 text-sm"
              />
            </label>
          </div>

          {/* Productivity Law Fields per Personnel */}
          <div className="space-y-2 rounded-xl border border-teal-200 bg-teal-50/40 p-4">
            <div className="text-xs font-black text-teal-900">
              اطلاعات طرح ارتقای بهره‌وری (سنوات، صعوبت، پاس شیر و اضافه‌کاری)
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-xs font-bold text-slate-600">
                سنوات خدمت (سال)
                <input
                  type="number"
                  min={0}
                  max={40}
                  value={yearsOfService}
                  onChange={(e) => setYearsOfService(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border bg-white px-3 py-1.5 text-sm"
                />
              </label>
              <label className="text-xs font-bold text-slate-600">
                کسر صعوبت بخش (۰ تا ۲ س/هفته)
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={2}
                  value={hardshipReductionHours}
                  onChange={(e) => setHardshipReductionHours(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border bg-white px-3 py-1.5 text-sm"
                />
              </label>
              <label className="text-xs font-bold text-slate-600">
                ساعات پاس شیر ماهانه
                <input
                  type="number"
                  min={0}
                  max={40}
                  value={nursingPassHoursMonthly}
                  onChange={(e) => setNursingPassHoursMonthly(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border bg-white px-3 py-1.5 text-sm"
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-4 pt-1 text-xs font-bold text-slate-700">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={productivityLawEnabled}
                  onChange={(e) => setProductivityLawEnabled(e.target.checked)}
                />
                مشمول طرح ارتقای بهره‌وری
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={isRotatingShift}
                  onChange={(e) => setIsRotatingShift(e.target.checked)}
                />
                نوبت‌کاری در گردش
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={overtimeConsent}
                  onChange={(e) => setOvertimeConsent(e.target.checked)}
                />
                رضایت انجام اضافه‌کاری اختیاری
              </label>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <div className="mb-1.5 text-xs font-bold text-slate-600">انواع شیفت مجاز</div>
              <div className="flex flex-wrap gap-2">
                {shifts.map((s) => (
                  <label
                    key={s.id}
                    className="flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={allowedShiftIds.includes(s.id)}
                      onChange={() =>
                        setAllowedShiftIds((prev) =>
                          prev.includes(s.id) ? prev.filter((x) => x !== s.id) : [...prev, s.id]
                        )
                      }
                    />
                    {s.name}
                  </label>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-1.5 text-xs font-bold text-slate-600">مهارت‌ها و صلاحیت‌ها</div>
              <div className="flex flex-wrap gap-2">
                {skills.map((sk) => (
                  <label
                    key={sk.id}
                    className="flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={selectedSkillIds.includes(sk.id)}
                      onChange={() =>
                        setSelectedSkillIds((prev) =>
                          prev.includes(sk.id) ? prev.filter((x) => x !== sk.id) : [...prev, sk.id]
                        )
                      }
                    />
                    {sk.name}
                  </label>
                ))}
              </div>
            </div>
          </div>

          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="ملاحظات و محدودیت‌های پرونده پرسنلی..."
            className="w-full rounded-xl border px-3 py-2 text-sm"
            rows={2}
          />

          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-teal-600 px-8 py-2.5 text-sm font-bold text-white hover:bg-teal-700 disabled:opacity-50"
          >
            {busy ? "در حال ثبت..." : "ثبت پرونده پرسنلی در کارگزینی"}
          </button>
        </form>
      )}

      {/* TAB 2: PERSONNEL LIST & LIVE EDIT */}
      {tab === "list" && (
        <div className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-52 flex-1">
              <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="جستجو نام، کد پرسنلی، کد ملی یا تلفن..."
                className="w-full rounded-xl border bg-slate-50 py-2 pl-3 pr-9 text-sm focus:bg-white focus:outline-none"
              />
            </div>
            <select
              value={filterHospitalId}
              onChange={(e) => {
                setFilterHospitalId(e.target.value);
                setFilterUnitId("");
              }}
              className="rounded-xl border bg-white px-3 py-2 text-xs font-bold"
            >
              <option value="">همه بیمارستان‌ها</option>
              {hospitals.map((h) => (
                <option key={h.id} value={String(h.id)}>
                  {h.name}
                </option>
              ))}
            </select>
            <select
              value={filterUnitId}
              onChange={(e) => setFilterUnitId(e.target.value)}
              className="rounded-xl border bg-white px-3 py-2 text-xs font-bold"
            >
              <option value="">همه بخش‌ها</option>
              {filterUnits.map((u) => (
                <option key={u.id} value={String(u.id)}>
                  {u.name}
                </option>
              ))}
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as typeof filterStatus)}
              className="rounded-xl border bg-white px-3 py-2 text-xs font-bold"
            >
              <option value="all">همه وضعیت‌ها</option>
              <option value="active">فقط فعال</option>
              <option value="inactive">فقط غیرفعال</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-right text-xs text-slate-500">
                  <th className="p-2">کد</th>
                  <th className="p-2">نام و نام خانوادگی</th>
                  <th className="p-2">بخش و بیمارستان</th>
                  <th className="p-2">گروه / استخدام</th>
                  <th className="p-2">تلفن</th>
                  <th className="p-2">شروع همکاری</th>
                  <th className="p-2">وضعیت</th>
                  <th className="p-2">عملیات کارگزینی</th>
                </tr>
              </thead>
              <tbody>
                {filteredStaff.map((p) => (
                  <tr key={p.id} className="border-b last:border-b-0">
                    <td className="p-2 font-mono text-xs">{p.personnelCode}</td>
                    <td className="p-2">
                      <div className="font-bold text-slate-900">
                        {p.firstName} {p.lastName}
                      </div>
                      {p.specialty && (
                        <div className="text-[11px] text-slate-400">{p.specialty}</div>
                      )}
                    </td>
                    <td className="p-2 text-xs">{unitLabel(p.unitId)}</td>
                    <td className="p-2 text-xs">
                      {p.jobGroupId ? groupMap.get(p.jobGroupId) || "—" : "—"} •{" "}
                      {p.employmentType || "رسمی"}
                    </td>
                    <td className="p-2 text-xs text-slate-600">{p.phone || "—"}</td>
                    <td className="p-2 text-xs text-slate-500">
                      {p.hireDate ? formatJalali(p.hireDate) : "—"}
                    </td>
                    <td className="p-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          p.status === "active"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-red-50 text-red-700"
                        }`}
                      >
                        {p.status === "active" ? "فعال" : "غیرفعال"}
                      </span>
                    </td>
                    <td className="p-2">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          className="inline-flex items-center gap-1 rounded-lg border bg-white px-2.5 py-1 text-xs hover:bg-slate-50"
                        >
                          <Pencil className="h-3 w-3" />
                          ویرایش
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleToggleStatus(p)}
                          className="rounded-lg border bg-slate-50 px-2.5 py-1 text-xs hover:bg-slate-100"
                        >
                          {p.status === "active" ? "غیرفعال‌سازی" : "فعال‌سازی"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: UNIT / HOSPITAL TRANSFER WITH EFFECTIVE DATE & HISTORY */}
      {tab === "transfer" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <form
            onSubmit={handleTransfer}
            className="space-y-3 rounded-2xl bg-white p-5 shadow-sm"
          >
            <h2 className="font-black text-slate-900">
              انتقال پرسنل به بخش یا بیمارستان دیگر (با تاریخ اثر)
            </h2>
            <p className="text-xs text-slate-500">
              انتقال پرسنل بدون حذف سوابق قبلی انجام می‌شود و تاریخچه انتقال در پرونده ثبت می‌گردد.
            </p>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">انتخاب پرسنل *</label>
              <select
                value={trPersonId}
                onChange={(e) => setTrPersonId(e.target.value)}
                required
                className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
              >
                <option value="">انتخاب پرسنل</option>
                {staffList.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.firstName} {p.lastName} ({p.personnelCode}) — فعلی: {unitLabel(p.unitId)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">
                بخش و بیمارستان مقصد *
              </label>
              <select
                value={trToUnitId}
                onChange={(e) => setTrToUnitId(e.target.value)}
                required
                className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
              >
                <option value="">انتخاب بخش مقصد</option>
                {units.map((u) => (
                  <option key={u.id} value={String(u.id)}>
                    {u.name} ({hospitalMap.get(u.hospitalId)})
                  </option>
                ))}
              </select>
            </div>
            <JalaliDatePicker
              name="effectiveDate"
              label="تاریخ اثر انتقال (هجری شمسی)"
              value={trEffectiveDate}
              onChange={setTrEffectiveDate}
              required
            />
            <div>
              <label className="mb-1 block text-xs text-slate-600">علت / شماره حکم انتقال</label>
              <input
                value={trReason}
                onChange={(e) => setTrReason(e.target.value)}
                placeholder="مثلاً حکم کارگزینی شماره ..."
                className="w-full rounded-xl border px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-teal-600 py-2.5 text-sm font-bold text-white hover:bg-teal-700 disabled:opacity-50"
            >
              {busy ? "در حال ثبت..." : "ثبت انتقال پرسنل"}
            </button>
          </form>

          <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="font-black text-slate-900">
              سوابق انتقال‌های ثبت‌شده ({toFaDigits(transfers.length)})
            </h2>
            {transfers.length === 0 ? (
              <p className="text-xs text-slate-400">هنوز انتقالی ثبت نشده است.</p>
            ) : (
              <div className="space-y-2">
                {transfers.map((tr) => {
                  const p = staffList.find((x) => x.id === tr.personnelId);
                  return (
                    <div key={tr.id} className="rounded-xl border bg-slate-50 p-3 text-xs">
                      <div className="flex items-center justify-between font-bold text-slate-900">
                        <span>
                          {p ? `${p.firstName} ${p.lastName} (${p.personnelCode})` : `پرسنل #${tr.personnelId}`}
                        </span>
                        <span className="text-teal-700">
                          تاریخ اثر: {formatJalali(tr.effectiveDate)}
                        </span>
                      </div>
                      <div className="mt-1 text-slate-600">
                        از <b>{unitLabel(tr.fromUnitId)}</b> ← به <b>{unitLabel(tr.toUnitId)}</b>
                      </div>
                      {tr.reason && <div className="mt-1 text-slate-500">توضیح: {tr.reason}</div>}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: EXCEL IMPORT + JOB GROUPS + SKILLS */}
      {tab === "tools" && (
        <div className="space-y-4">
          <ImportPersonnel />
          <div className="grid gap-4 md:grid-cols-2">
            <form
              onSubmit={handleCreateJobGroup}
              className="space-y-3 rounded-2xl bg-white p-5 shadow-sm"
            >
              <h2 className="font-bold">گروه‌های شغلی ({toFaDigits(jobGroups.length)})</h2>
              <div className="flex gap-2">
                <input
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  required
                  placeholder="نام گروه شغلی (مثلاً کمک‌پرستار)"
                  className="flex-1 rounded-xl border px-3 py-2 text-sm"
                />
                <input
                  value={newGroupCode}
                  onChange={(e) => setNewGroupCode(e.target.value)}
                  required
                  placeholder="کد"
                  className="w-24 rounded-xl border px-3 py-2 text-sm"
                />
                <button
                  disabled={busy}
                  className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
                >
                  افزودن
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {jobGroups.map((g) => (
                  <span key={g.id} className="rounded-full bg-slate-100 px-3 py-1 text-xs">
                    {g.name} ({g.code})
                  </span>
                ))}
              </div>
            </form>

            <form
              onSubmit={handleCreateSkill}
              className="space-y-3 rounded-2xl bg-white p-5 shadow-sm"
            >
              <h2 className="font-bold">مهارت‌ها و صلاحیت‌ها ({toFaDigits(skills.length)})</h2>
              <div className="flex gap-2">
                <input
                  value={newSkillName}
                  onChange={(e) => setNewSkillName(e.target.value)}
                  required
                  placeholder="نام مهارت (مثلاً تریاژ اورژانس)"
                  className="flex-1 rounded-xl border px-3 py-2 text-sm"
                />
                <input
                  value={newSkillCode}
                  onChange={(e) => setNewSkillCode(e.target.value)}
                  required
                  placeholder="کد"
                  className="w-24 rounded-xl border px-3 py-2 text-sm"
                />
                <button
                  disabled={busy}
                  className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
                >
                  افزودن
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {skills.map((s) => (
                  <span key={s.id} className="rounded-full bg-slate-100 px-3 py-1 text-xs">
                    {s.name} ({s.code})
                  </span>
                ))}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT PERSONNEL MODAL */}
      {editing && (
        <div
          className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-900/50 p-4"
          onClick={() => setEditing(null)}
        >
          <form
            onSubmit={handleSaveEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl space-y-3 rounded-2xl bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-base font-black text-slate-900">
                ویرایش پرونده پرسنلی: {editing.firstName} {editing.lastName} ({editing.personnelCode})
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
              <input
                value={editFirstName}
                onChange={(e) => setEditFirstName(e.target.value)}
                required
                placeholder="نام"
                className="rounded-xl border px-3 py-2 text-sm"
              />
              <input
                value={editLastName}
                onChange={(e) => setEditLastName(e.target.value)}
                required
                placeholder="نام خانوادگی"
                className="rounded-xl border px-3 py-2 text-sm"
              />
              <input
                value={editNationalCode}
                onChange={(e) => setEditNationalCode(e.target.value)}
                placeholder="کد ملی"
                className="rounded-xl border px-3 py-2 text-sm"
              />
              <input
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                placeholder="شماره همراه"
                className="rounded-xl border px-3 py-2 text-sm"
              />
              <input
                value={editEmergencyPhone}
                onChange={(e) => setEditEmergencyPhone(e.target.value)}
                placeholder="تلفن اضطراری"
                className="rounded-xl border px-3 py-2 text-sm"
              />
              <input
                value={editSpecialty}
                onChange={(e) => setEditSpecialty(e.target.value)}
                placeholder="تخصص"
                className="rounded-xl border px-3 py-2 text-sm"
              />
              <select
                value={editUnitId}
                onChange={(e) => setEditUnitId(e.target.value)}
                className="rounded-xl border bg-white px-3 py-2 text-sm"
              >
                <option value="">بخش / واحد</option>
                {units.map((u) => (
                  <option key={u.id} value={String(u.id)}>
                    {u.name} ({hospitalMap.get(u.hospitalId)})
                  </option>
                ))}
              </select>
              <select
                value={editJobGroupId}
                onChange={(e) => setEditJobGroupId(e.target.value)}
                className="rounded-xl border bg-white px-3 py-2 text-sm"
              >
                <option value="">گروه شغلی</option>
                {jobGroups.map((g) => (
                  <option key={g.id} value={String(g.id)}>
                    {g.name}
                  </option>
                ))}
              </select>
              <select
                value={editEmploymentType}
                onChange={(e) => setEditEmploymentType(e.target.value)}
                className="rounded-xl border bg-white px-3 py-2 text-sm"
              >
                <option>رسمی</option>
                <option>پیمانی</option>
                <option>قراردادی</option>
                <option>طرحی</option>
                <option>شرکتی</option>
              </select>
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
              <JalaliDatePicker
                name="editHireDate"
                placeholder="تاریخ شروع همکاری (شمسی)"
                value={editHireDate}
                onChange={setEditHireDate}
              />
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value)}
                className="rounded-xl border bg-white px-3 py-2 text-sm"
              >
                <option value="active">فعال</option>
                <option value="inactive">غیرفعال</option>
              </select>
              <input
                type="number"
                value={editReqHours}
                onChange={(e) => setEditReqHours(Number(e.target.value))}
                placeholder="موظفی ماهانه"
                className="rounded-xl border px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <label className="text-xs">
                سقف متوالی
                <input
                  type="number"
                  value={editMaxConsec}
                  onChange={(e) => setEditMaxConsec(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border px-2 py-1.5 text-sm"
                />
              </label>
              <label className="text-xs">
                حداقل استراحت
                <input
                  type="number"
                  value={editMinRest}
                  onChange={(e) => setEditMinRest(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border px-2 py-1.5 text-sm"
                />
              </label>
              <label className="text-xs">
                سقف شب ماهانه
                <input
                  type="number"
                  value={editMaxNight}
                  onChange={(e) => setEditMaxNight(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border px-2 py-1.5 text-sm"
                />
              </label>
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-xl bg-teal-50/50 p-3">
              <label className="text-xs">
                سنوات (سال)
                <input
                  type="number"
                  min={0}
                  max={40}
                  value={editYearsOfService}
                  onChange={(e) => setEditYearsOfService(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border bg-white px-2 py-1.5 text-sm"
                />
              </label>
              <label className="text-xs">
                صعوبت (۰ تا ۲ س)
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={2}
                  value={editHardshipHours}
                  onChange={(e) => setEditHardshipHours(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border bg-white px-2 py-1.5 text-sm"
                />
              </label>
              <label className="text-xs">
                پاس شیر (س/ماه)
                <input
                  type="number"
                  min={0}
                  max={40}
                  value={editNursingPass}
                  onChange={(e) => setEditNursingPass(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border bg-white px-2 py-1.5 text-sm"
                />
              </label>
              <label className="flex items-center gap-1 text-xs">
                <input
                  type="checkbox"
                  checked={editProdEnabled}
                  onChange={(e) => setEditProdEnabled(e.target.checked)}
                />
                مشمول بهره‌وری
              </label>
              <label className="flex items-center gap-1 text-xs">
                <input
                  type="checkbox"
                  checked={editIsRotating}
                  onChange={(e) => setEditIsRotating(e.target.checked)}
                />
                نوبت در گردش
              </label>
              <label className="flex items-center gap-1 text-xs">
                <input
                  type="checkbox"
                  checked={editOvertimeConsent}
                  onChange={(e) => setEditOvertimeConsent(e.target.checked)}
                />
                رضایت اضافه‌کاری
              </label>
            </div>

            <div className="flex flex-wrap gap-2">
              {shifts.map((s) => (
                <label
                  key={s.id}
                  className="flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs"
                >
                  <input
                    type="checkbox"
                    checked={editAllowedShifts.includes(s.id)}
                    onChange={() =>
                      setEditAllowedShifts((prev) =>
                        prev.includes(s.id) ? prev.filter((x) => x !== s.id) : [...prev, s.id]
                      )
                    }
                  />
                  {s.name}
                </label>
              ))}
            </div>

            <div className="flex justify-end gap-2 border-t pt-3">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-xl border px-4 py-2 text-xs font-bold text-slate-600"
              >
                انصراف
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-teal-600 px-6 py-2 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50"
              >
                {busy ? "در حال ذخیره..." : "ذخیره تغییرات"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

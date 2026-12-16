"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  KeyRound,
  LogOut,
  MessageSquare,
  MonitorSmartphone,
  ShieldCheck,
  UserCircle2,
} from "lucide-react";
import { callAction } from "@/components/action-form";
import LogoutButton from "@/components/logout-button";
import { formatJalaliDateTime, toFaDigits } from "@/lib/jalali";

export type ProfileSessionRow = {
  id: number;
  deviceLabel: string;
  isCurrent: boolean;
  createdAt: string;
  expiresAt: string;
};

export type ProfilePageData = {
  id: number;
  username: string;
  fullName: string;
  phone: string | null;
  emergencyPhone: string | null;
  role: string;
  roleName: string;
  hospitalName: string | null;
  unitName: string | null;
  personnelCode: string | null;
  employmentType: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  canViewMessages: boolean;
  canSendMessages: boolean;
  canBroadcastMessages: boolean;
  permissionLabels: string[];
  activeSessions: ProfileSessionRow[];
};

export default function ProfileWorkbench({ initial }: { initial: ProfilePageData }) {
  const router = useRouter();

  // Basic info form state
  const [fullName, setFullName] = useState(initial.fullName);
  const [phone, setPhone] = useState(initial.phone || "");
  const [emergencyPhone, setEmergencyPhone] = useState(initial.emergencyPhone || "");
  const [savingInfo, setSavingInfo] = useState(false);
  const [infoMsg, setInfoMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Change password form state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [revokeOthersOnChange, setRevokeOthersOnChange] = useState(true);
  const [savingPw, setSavingPw] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Sessions state
  const [sessions, setSessions] = useState<ProfileSessionRow[]>(initial.activeSessions);
  const [revoking, setRevoking] = useState(false);
  const [sessMsg, setSessMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  async function handleSaveInfo(e: React.FormEvent) {
    e.preventDefault();
    setInfoMsg(null);
    setSavingInfo(true);
    const res = await callAction("profile.update", {
      fullName: fullName.trim(),
      phone: phone.trim(),
      ...(initial.personnelCode ? { emergencyPhone: emergencyPhone.trim() } : {}),
    });
    setSavingInfo(false);
    if (!res.ok) {
      setInfoMsg({ type: "err", text: res.error || "خطا در ذخیره اطلاعات پروفایل" });
      return;
    }
    setInfoMsg({ type: "ok", text: res.message || "اطلاعات پروفایل ذخیره شد" });
    router.refresh();
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwMsg(null);
    if (newPassword.length < 6) {
      setPwMsg({ type: "err", text: "رمز عبور جدید باید حداقل ۶ کاراکتر باشد" });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwMsg({ type: "err", text: "رمز عبور جدید و تکرار آن یکسان نیستند" });
      return;
    }
    setSavingPw(true);
    const res = await callAction("profile.changePassword", {
      currentPassword,
      newPassword,
      confirmPassword,
      revokeOthers: revokeOthersOnChange,
    });
    setSavingPw(false);
    if (!res.ok) {
      setPwMsg({ type: "err", text: res.error || "خطا در تغییر رمز عبور" });
      return;
    }
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    if (revokeOthersOnChange) {
      setSessions((prev) => prev.filter((s) => s.isCurrent));
    }
    setPwMsg({ type: "ok", text: res.message || "رمز عبور تغییر یافت" });
    router.refresh();
  }

  async function handleRevokeOthers() {
    setSessMsg(null);
    setRevoking(true);
    const res = await callAction("profile.revokeOtherSessions", {});
    setRevoking(false);
    if (!res.ok) {
      setSessMsg({ type: "err", text: res.error || "خطا در بستن سایر نشست‌ها" });
      return;
    }
    setSessions((prev) => prev.filter((s) => s.isCurrent));
    setSessMsg({ type: "ok", text: res.message || "سایر نشست‌های فعال بسته شدند" });
  }

  const chatBadge = initial.canSendMessages
    ? { label: "ارسال و بررسی پیام (کامل)", cls: "bg-emerald-50 text-emerald-800 border-emerald-200" }
    : initial.canViewMessages
      ? { label: "فقط مشاهده و چک کردن پیام‌ها", cls: "bg-amber-50 text-amber-900 border-amber-200" }
      : { label: "غیرفعال (نیازمند مجوز مدیر)", cls: "bg-slate-100 text-slate-600 border-slate-200" };

  return (
    <div className="space-y-6">
      {/* PROFILE HERO CARD */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-white p-5 shadow-sm">
        <div className="flex items-center gap-4">
          <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-teal-600 text-2xl font-black text-white shadow-sm">
            {fullName.trim().slice(0, 1) || "ک"}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-black text-slate-900 sm:text-2xl">{fullName}</h1>
              <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-bold text-teal-800">
                {initial.roleName}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
              <span>
                نام کاربری: <b className="text-slate-700">{initial.username}</b>
              </span>
              {initial.hospitalName && (
                <span>
                  بیمارستان: <b className="text-slate-700">{initial.hospitalName}</b>
                </span>
              )}
              {initial.unitName && (
                <span>
                  بخش: <b className="text-slate-700">{initial.unitName}</b>
                </span>
              )}
              {initial.personnelCode && (
                <span>
                  کد پرسنلی: <b className="text-slate-700">{initial.personnelCode}</b>
                </span>
              )}
              {initial.lastLoginAt && (
                <span>
                  آخرین ورود: <b className="text-slate-700">{formatJalaliDateTime(initial.lastLoginAt)}</b>
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <LogoutButton className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-red-700" />
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* 1. EDIT PROFILE INFO */}
        <form
          onSubmit={handleSaveInfo}
          className="space-y-4 rounded-2xl bg-white p-5 shadow-sm"
        >
          <div className="flex items-center gap-2 border-b pb-3">
            <UserCircle2 className="h-5 w-5 text-teal-600" />
            <div>
              <h2 className="font-black text-slate-900">ویرایش مشخصات پروفایل</h2>
              <p className="text-xs text-slate-500">
                نام نمایشی و اطلاعات تماس حساب کاربری خود را به‌روزرسانی کنید
              </p>
            </div>
          </div>

          {infoMsg && (
            <div
              className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                infoMsg.type === "ok"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-red-200 bg-red-50 text-red-700"
              }`}
            >
              {infoMsg.text}
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">
                نام و نام خانوادگی *
              </label>
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                minLength={2}
                className="w-full rounded-xl border px-3 py-2 text-sm"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">نام کاربری</label>
                <input
                  value={initial.username}
                  disabled
                  className="w-full rounded-xl border bg-slate-50 px-3 py-2 text-sm text-slate-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">پست سازمانی / نقش</label>
                <input
                  value={initial.roleName}
                  disabled
                  className="w-full rounded-xl border bg-slate-50 px-3 py-2 text-sm text-slate-500"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">
                  شماره تلفن همراه
                </label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="مثلاً ۰۹۱۲۳۴۵۶۷۸۹"
                  className="w-full rounded-xl border px-3 py-2 text-sm"
                />
              </div>
              {initial.personnelCode && (
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-600">
                    شماره تماس اضطراری
                  </label>
                  <input
                    value={emergencyPhone}
                    onChange={(e) => setEmergencyPhone(e.target.value)}
                    placeholder="شماره اضطراری"
                    className="w-full rounded-xl border px-3 py-2 text-sm"
                  />
                </div>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={savingInfo}
            className="w-full rounded-xl bg-teal-600 py-2.5 text-sm font-bold text-white hover:bg-teal-700 disabled:opacity-50"
          >
            {savingInfo ? "در حال ذخیره..." : "ذخیره مشخصات پروفایل"}
          </button>
        </form>

        {/* 2. CHANGE PASSWORD */}
        <form
          onSubmit={handleChangePassword}
          className="space-y-4 rounded-2xl bg-white p-5 shadow-sm"
        >
          <div className="flex items-center gap-2 border-b pb-3">
            <KeyRound className="h-5 w-5 text-teal-600" />
            <div>
              <h2 className="font-black text-slate-900">تغییر رمز عبور</h2>
              <p className="text-xs text-slate-500">
                برای امنیت حساب، از رمز عبور حداقل ۶ کاراکتری استفاده کنید
              </p>
            </div>
          </div>

          {pwMsg && (
            <div
              className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                pwMsg.type === "ok"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-red-200 bg-red-50 text-red-700"
              }`}
            >
              {pwMsg.text}
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">رمز عبور فعلی *</label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
                autoComplete="current-password"
                placeholder="رمز عبور فعلی خود را وارد کنید"
                className="w-full rounded-xl border px-3 py-2 text-sm"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">
                  رمز عبور جدید (حداقل ۶ کاراکتر) *
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  placeholder="••••••••"
                  className="w-full rounded-xl border px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600">
                  تکرار رمز عبور جدید *
                </label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  placeholder="••••••••"
                  className="w-full rounded-xl border px-3 py-2 text-sm"
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={revokeOthersOnChange}
                onChange={(e) => setRevokeOthersOnChange(e.target.checked)}
                className="h-4 w-4 accent-teal-600"
              />
              بستن خودکار نشست‌های فعال در سایر دستگاه‌ها پس از تغییر رمز
            </label>
          </div>

          <button
            type="submit"
            disabled={savingPw}
            className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {savingPw ? "در حال تغییر رمز..." : "تغییر رمز عبور"}
          </button>
        </form>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* 3. ACTIVE SESSIONS */}
        <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
            <div className="flex items-center gap-2">
              <MonitorSmartphone className="h-5 w-5 text-teal-600" />
              <div>
                <h2 className="font-black text-slate-900">
                  نشست‌های فعال شما ({toFaDigits(sessions.length)})
                </h2>
                <p className="text-xs text-slate-500">
                  مدیریت دستگاه‌هایی که با حساب شما وارد شده‌اند
                </p>
              </div>
            </div>

            {sessions.length > 1 && (
              <button
                type="button"
                disabled={revoking}
                onClick={handleRevokeOthers}
                className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                {revoking ? "در حال بستن..." : "خروج از سایر دستگاه‌ها"}
              </button>
            )}
          </div>

          {sessMsg && (
            <div
              className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                sessMsg.type === "ok"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-red-200 bg-red-50 text-red-700"
              }`}
            >
              {sessMsg.text}
            </div>
          )}

          <div className="space-y-2">
            {sessions.map((s) => (
              <div
                key={s.id}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                  s.isCurrent ? "border-teal-300 bg-teal-50/50" : "bg-slate-50"
                }`}
              >
                <div>
                  <div className="flex items-center gap-2 font-bold text-slate-900">
                    <span>{s.deviceLabel}</span>
                    {s.isCurrent && (
                      <span className="rounded-full bg-teal-600 px-2 py-0.5 text-[10px] text-white">
                        دستگاه فعلی
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    ورود: {formatJalaliDateTime(s.createdAt)} • اعتبار تا:{" "}
                    {formatJalaliDateTime(s.expiresAt)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 4. ROLE PERMISSIONS & CHAT ACCESS SUMMARY */}
        <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 border-b pb-3">
            <ShieldCheck className="h-5 w-5 text-teal-600" />
            <div>
              <h2 className="font-black text-slate-900">
                مجوزها و سطح دسترسی حساب شما ({toFaDigits(initial.permissionLabels.length)} مورد)
              </h2>
              <p className="text-xs text-slate-500">
                دسترسی‌های تعریف‌شده توسط مدیر سامانه برای پست «{initial.roleName}»
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border bg-slate-50 px-3 py-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-slate-700">
              <MessageSquare className="h-4 w-4 text-teal-600" />
              وضعیت دسترسی چت و پیام‌رسانی داخلی:
            </span>
            <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${chatBadge.cls}`}>
              {chatBadge.label}
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {initial.permissionLabels.map((label) => (
              <span
                key={label}
                className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-1 text-[11px] font-medium text-teal-900"
              >
                <CheckCircle2 className="h-3 w-3 text-teal-600" />
                {label}
              </span>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

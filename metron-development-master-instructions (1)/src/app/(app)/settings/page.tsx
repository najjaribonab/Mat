import { db } from "@/db";
import {
  users,
  holidays,
  rules,
  auditLogs,
  settings,
  hospitals,
  units,
  personnel,
} from "@/db/schema";
import { desc } from "drizzle-orm";
import { formatJalali, formatJalaliDateTime, toFaDigits } from "@/lib/jalali";
import { getAllRoles, getSessionUser, hasPermission } from "@/lib/auth";
import {
  SETTING_KEY_LABELS,
  translateAuditAction,
  translateAuditEntity,
} from "@/lib/labels";
import { getShiftPolicy } from "@/lib/shift-policy";
import { SHIFT_POLICY_SETTINGS_KEY } from "@/lib/shift-policy-shared";
import BackupManager from "@/components/backup-manager";
import SettingsAccessPanel from "@/components/settings-access-panel";
import ShiftPolicyPanel from "@/components/shift-policy-panel";
import JalaliDatePicker from "@/components/jalali-date-picker";
import { ActionButton, ActionForm } from "@/components/action-form";

export default async function SettingsPage() {
  const me = await getSessionUser();
  const [
    allRoles,
    allUsers,
    allHolidays,
    allRules,
    allLogs,
    allSettings,
    allHospitals,
    allUnits,
    allPersonnel,
    shiftPolicy,
  ] = await Promise.all([
    getAllRoles(),
    db.select().from(users).orderBy(users.id),
    db.select().from(holidays).orderBy(desc(holidays.date)),
    db.select().from(rules).orderBy(rules.id),
    db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(20),
    db.select().from(settings),
    db.select().from(hospitals),
    db.select().from(units),
    db.select().from(personnel),
    getShiftPolicy(),
  ]);
  const displaySettings = allSettings.filter((s) => s.key !== SHIFT_POLICY_SETTINGS_KEY);

  const canManageRoles = hasPermission(me, "roles.manage");
  const canManageUsers = hasPermission(me, "users.manage");
  const canManageSettings = hasPermission(me, "settings.manage");
  const canManageBackups = hasPermission(me, "backups.manage");
  const canViewAudit = hasPermission(me, "audit.view");

  const roleRows = allRoles.map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    description: r.description,
    permissions: Array.isArray(r.permissions) ? r.permissions : [],
    isSystem: r.isSystem,
  }));

  const userRows = allUsers.map((u) => ({
    id: u.id,
    username: u.username,
    fullName: u.fullName,
    role: u.role,
    chatAccess: u.chatAccess || "inherit",
    hospitalId: u.hospitalId,
    unitId: u.unitId,
    personnelId: u.personnelId,
    isActive: u.isActive,
    lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black">تنظیمات و مدیریت دسترسی‌ها</h1>
        <p className="text-sm text-slate-500">
          تعیین سطح دسترسی گروه‌ها (نقش‌ها)، ایجاد و مدیریت کاربران، تقویم تعطیلات شمسی، قوانین و پشتیبان‌گیری
        </p>
      </div>

      {/* Shift Policy & Iranian Clinical Productivity Law Settings */}
      {canManageSettings && (
        <ShiftPolicyPanel initialPolicy={shiftPolicy} canEdit={canManageSettings} />
      )}

      {/* Unified Live Role Permissions & User Management Panel */}
      {(canManageRoles || canManageUsers) && (
        <SettingsAccessPanel
          currentUserId={me?.id || 0}
          initialRoles={roleRows}
          initialUsers={userRows}
          hospitals={allHospitals.map((h) => ({ id: h.id, name: h.name }))}
          units={allUnits.map((u) => ({
            id: u.id,
            name: u.name,
            hospitalId: u.hospitalId,
          }))}
          personnel={allPersonnel.map((p) => ({
            id: p.id,
            name: `${p.firstName} ${p.lastName} (${p.personnelCode})`,
          }))}
          canManageRoles={canManageRoles}
          canManageUsers={canManageUsers}
        />
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Holidays (Jalali Date Picker) */}
        {canManageSettings && (
          <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="font-bold">تعطیلات رسمی ایران و تعطیلات اختصاصی بیمارستان</h2>
            <ActionForm actionName="holiday.create" className="space-y-3">
              <JalaliDatePicker
                name="date"
                label="تاریخ تعطیل (هجری شمسی)"
                placeholder="انتخاب تاریخ تعطیل از تقویم فارسی"
                required
              />
              <input
                name="title"
                required
                placeholder="عنوان تعطیلی (مثلاً عید نوروز)"
                className="w-full rounded-xl border px-3 py-2 text-sm"
              />
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="isOfficial" defaultChecked />
                تعطیل رسمی تقویم ایران
              </label>
              <button className="w-full rounded-xl bg-teal-600 py-2.5 text-sm font-bold text-white hover:bg-teal-700">
                ثبت تعطیلی
              </button>
            </ActionForm>
            <div className="flex max-h-48 flex-wrap gap-2 overflow-y-auto pt-2">
              {allHolidays.length === 0 && (
                <p className="text-xs text-slate-400">هنوز تعطیلی ثبت نشده است</p>
              )}
              {allHolidays.map((h) => (
                <span
                  key={h.id}
                  className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs"
                >
                  <span>
                    {formatJalali(h.date)} — {h.title}
                    {h.isOfficial ? "" : " (اختصاصی)"}
                  </span>
                  <ActionButton
                    actionName="holiday.delete"
                    payload={{ id: h.id }}
                    label="×"
                    className="rounded-full px-1 text-red-600 hover:bg-red-100"
                  />
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Custom Scoped Rules Engine */}
        {canManageSettings && (
          <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
            <div>
              <h2 className="font-bold">قوانین اختصاصی هر بخش / بیمارستان (موتور قوانین)</h2>
              <p className="mt-0.5 text-[11px] text-slate-500">
                علاوه بر قوانین کلی آیین‌نامه در بالا، می‌توانید محدودیت‌های سخت‌گیرانه‌تر برای یک بخش خاص (مثل ICU یا اورژانس) تعریف کنید تا در موتور شیفت‌بندی اعمال شوند.
              </p>
            </div>
            <ActionForm actionName="rule.create" className="space-y-3">
              <div className="grid gap-2 sm:grid-cols-3">
                <input
                  name="title"
                  required
                  placeholder="عنوان قانون (مثلاً سقف ۲ شب متوالی در ICU)"
                  className="rounded-xl border px-3 py-2 text-sm sm:col-span-2"
                />
                <input
                  name="limit"
                  type="number"
                  min={0}
                  required
                  placeholder="مقدار عددی (مثلاً ۲)"
                  className="rounded-xl border px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <select name="scope" className="rounded-xl border bg-white px-2.5 py-2 text-xs">
                  <option value="hospital">کل بیمارستان</option>
                  <option value="unit">بخش مشخص</option>
                  <option value="jobGroup">گروه شغلی</option>
                  <option value="person">فرد</option>
                </select>
                <select name="scopeId" className="rounded-xl border bg-white px-2.5 py-2 text-xs">
                  <option value="">همه (بدون محدودیت)</option>
                  {allUnits.map((u) => (
                    <option key={u.id} value={u.id}>
                      بخش: {u.name}
                    </option>
                  ))}
                </select>
                <select name="type" className="rounded-xl border bg-white px-2.5 py-2 text-xs">
                  <option value="max_consecutive">سقف روز کاری متوالی</option>
                  <option value="min_rest">حداقل استراحت (ساعت)</option>
                  <option value="max_night">سقف شب ماهانه</option>
                  <option value="max_consecutive_night">سقف شب متوالی</option>
                  <option value="max_long_shifts">سقف شیفت لانگ متوالی</option>
                  <option value="max_overtime">سقف اضافه‌کاری ماهانه</option>
                </select>
                <select name="severity" className="rounded-xl border bg-white px-2.5 py-2 text-xs">
                  <option value="mandatory">اجباری</option>
                  <option value="preferred">ترجیحی</option>
                </select>
              </div>
              <textarea
                name="description"
                placeholder="شرح قانون (اختیاری)"
                className="w-full rounded-xl border px-3 py-2 text-xs"
                rows={2}
              />
              <button className="w-full rounded-xl bg-teal-600 py-2.5 text-sm font-bold text-white hover:bg-teal-700">
                ثبت قانون اختصاصی در موتور شیفت‌بندی
              </button>
            </ActionForm>
            <div className="space-y-1.5 pt-2">
              {allRules.length === 0 && (
                <p className="text-xs text-slate-400">
                  قانون اختصاصی جداگانه‌ای ثبت نشده است (قوانین آیین‌نامه بالا به‌صورت سراسری فعال هستند).
                </p>
              )}
              {allRules.map((r) => {
                const cfg = (r.config as Record<string, unknown> | null) || {};
                const lim = cfg.limit !== undefined ? ` • مقدار: ${toFaDigits(String(cfg.limit))}` : "";
                const unitName =
                  r.scope === "unit" && r.scopeId
                    ? allUnits.find((u) => u.id === r.scopeId)?.name
                    : null;
                return (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-bold text-slate-800">{r.title}</span>
                      <span className="mr-1 text-slate-500">
                        ({r.severity === "mandatory" ? "اجباری" : "ترجیحی"}
                        {unitName ? ` • بخش ${unitName}` : ""}
                        {lim})
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <ActionButton
                        actionName="rule.toggle"
                        payload={{ id: r.id }}
                        label={r.isActive ? "غیرفعال" : "فعال"}
                      />
                      <ActionButton
                        actionName="rule.delete"
                        payload={{ id: r.id }}
                        label="حذف"
                        className="rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-xs text-red-700"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* General Settings */}
        {canManageSettings && (
          <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="font-bold">تنظیمات عمومی سامانه</h2>
            <ActionForm actionName="setting.save" className="space-y-3">
              <select
                name="key"
                required
                className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
              >
                {Object.entries(SETTING_KEY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
              <input
                name="value"
                required
                placeholder="مقدار تنظیم (مثلاً بیمارستان سینا یا Asia/Tehran)"
                className="w-full rounded-xl border px-3 py-2 text-sm"
              />
              <button className="w-full rounded-xl bg-slate-900 py-2.5 text-sm text-white hover:bg-slate-800">
                ذخیره تنظیم
              </button>
            </ActionForm>
            <div className="space-y-1 pt-2">
              {displaySettings.length === 0 && (
                <p className="text-xs text-slate-400">
                  تنظیم اختصاصی ثبت نشده است (منطقه زمانی پیش‌فرض: تهران — Asia/Tehran)
                </p>
              )}
              {displaySettings.map((s) => (
                <div key={s.key} className="rounded-xl bg-slate-50 px-3 py-2 text-sm">
                  <b>{SETTING_KEY_LABELS[s.key] || s.key}</b>: {String(s.value)}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Backup Manager */}
        {canManageBackups && <BackupManager />}

        {/* Audit Log */}
        {canViewAudit && (
          <div className="rounded-2xl bg-white p-5 shadow-sm lg:col-span-2">
            <h2 className="font-bold">
              گزارش حسابرسی عملیات ({toFaDigits(allLogs.length)} رویداد اخیر — غیرقابل حذف)
            </h2>
            <div className="mt-3 grid gap-1.5 md:grid-cols-2">
              {allLogs.length === 0 && (
                <p className="text-xs text-slate-400">هنوز عملیاتی ثبت نشده است</p>
              )}
              {allLogs.map((l) => (
                <div key={l.id} className="rounded-xl bg-slate-50 px-3 py-2 text-xs">
                  <b>{translateAuditAction(l.action)}</b> — {translateAuditEntity(l.entity)}{" "}
                  #{toFaDigits(l.entityId ?? 0)} • {formatJalaliDateTime(l.createdAt)}{" "}
                  {l.reason ? `• ${l.reason}` : ""}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

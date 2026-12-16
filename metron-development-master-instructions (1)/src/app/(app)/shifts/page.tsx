import { db } from "@/db";
import { shiftTypes } from "@/db/schema";
import { getSessionUser, hasPermission } from "@/lib/auth";
import { toFaDigits } from "@/lib/jalali";
import { ActionButton, ActionForm } from "@/components/action-form";
import PersianTimePicker from "@/components/persian-time-picker";

const TYPE_LABELS: Record<string, string> = {
  morning: "صبح",
  evening: "عصر",
  night: "شب",
  full: "۲۴ ساعته",
  oncall: "آنکال",
  admin: "اداری",
};

export default async function ShiftsPage() {
  const [me, all] = await Promise.all([getSessionUser(), db.select().from(shiftTypes)]);
  const canManageShifts = hasPermission(me, "shifts.manage");

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-black">انواع شیفت</h1>
      <div className="grid gap-4 lg:grid-cols-3">
        {canManageShifts && (
          <ActionForm
            actionName="shiftType.create"
            className="space-y-3 rounded-2xl bg-white p-5 shadow-sm"
          >
            <h2 className="font-bold">تعریف شیفت جدید</h2>
            <input
              name="name"
              required
              placeholder="نام شیفت (مثلاً شب ۱۲ ساعته)"
              className="w-full rounded-xl border px-3 py-2 text-sm"
            />
            <input
              name="code"
              required
              placeholder="کد شیفت"
              className="w-full rounded-xl border px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <PersianTimePicker
                name="startTime"
                label="ساعت شروع (۲۴ ساعته)"
                defaultValue="07:00"
              />
              <PersianTimePicker
                name="endTime"
                label="ساعت پایان (۲۴ ساعته)"
                defaultValue="19:00"
              />
            </div>
            <select name="type" className="w-full rounded-xl border bg-white px-3 py-2 text-sm">
              <option value="morning">صبح</option>
              <option value="evening">عصر</option>
              <option value="night">شب</option>
              <option value="full">۲۴ ساعته</option>
              <option value="oncall">آنکال</option>
              <option value="admin">اداری</option>
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                name="color"
                type="color"
                defaultValue="#3b82f6"
                className="h-10 w-full rounded-xl border px-2"
              />
              <input
                name="weight"
                type="number"
                defaultValue={1}
                placeholder="وزن عدالت"
                className="rounded-xl border px-3 py-2 text-sm"
              />
            </div>
            <p className="text-xs text-slate-500">
              شیفت عبوری از نیمه‌شب (مثلاً ۱۹:۰۰ تا ۰۷:۰۰) به‌صورت خودکار محاسبه می‌شود.
            </p>
            <button className="w-full rounded-xl bg-teal-600 py-2.5 text-sm font-bold text-white hover:bg-teal-700">
              ثبت شیفت
            </button>
          </ActionForm>
        )}

        <div
          className={`grid gap-3 sm:grid-cols-2 ${
            canManageShifts ? "lg:col-span-2" : "lg:col-span-3"
          }`}
        >
          {all.map((s) => (
            <div
              key={s.id}
              className="rounded-2xl bg-white p-4 shadow-sm"
              style={{ borderRight: `6px solid ${s.color}` }}
            >
              <div className="flex items-center justify-between">
                <span className="font-bold">{s.name}</span>
                <span
                  className="rounded-full px-2 py-0.5 text-xs text-white"
                  style={{ background: s.color }}
                >
                  {TYPE_LABELS[s.type] || s.type}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                کد: {s.code} • {toFaDigits(s.startTime.slice(0, 5))} تا{" "}
                {toFaDigits(s.endTime.slice(0, 5))} • مدت{" "}
                {toFaDigits(Math.round((s.durationMinutes / 60) * 10) / 10)} ساعت
              </p>
              {canManageShifts && (
                <div className="mt-2">
                  <ActionButton
                    actionName="shiftType.toggle"
                    payload={{ id: s.id }}
                    label={s.isActive ? "غیرفعال کردن" : "فعال کردن"}
                    className="rounded-lg bg-slate-100 px-3 py-1 text-xs hover:bg-slate-200"
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

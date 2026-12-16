import { db } from "@/db";
import { hospitals, units, personnel } from "@/db/schema";
import { getSessionUser, hasPermission } from "@/lib/auth";
import { toFaDigits } from "@/lib/jalali";
import { ActionButton, ActionForm } from "@/components/action-form";

export default async function UnitsPage() {
  const [me, allHospitals, allUnits, allPersonnel] = await Promise.all([
    getSessionUser(),
    db.select().from(hospitals).orderBy(hospitals.id),
    db.select().from(units).orderBy(units.id),
    db.select().from(personnel),
  ]);
  const canManageUnits = hasPermission(me, "units.manage");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black">بیمارستان‌ها و بخش‌ها (ساختار سازمانی)</h1>
        <p className="mt-1 text-xs leading-6 text-slate-600">
          در این بخش ساختار مراکز درمانی و زیرمجموعه‌های آن تعریف می‌شود: <b>بیمارستان</b> (مرکز درمانی اصلی شما و در صورت نیاز سایر بیمارستان‌های همکار جهت مشاهده تداخل شیفت پرسنل در بیمارستان‌های دیگر) و <b>بخش / واحد</b> (با تعیین حداقل نیرو، میزان کسر ساعت صعوبت بخش مطابق جدول ۲ آیین‌نامه بهره‌وری و نوع بخش محیط غیرمتعارف ماده ۳).
        </p>
      </div>

      {canManageUnits && (
        <div className="grid gap-4 lg:grid-cols-2">
          <ActionForm
            actionName="hospital.create"
            className="space-y-3 rounded-2xl bg-white p-5 shadow-sm"
          >
            <h2 className="font-bold">تعریف بیمارستان</h2>
            <input
              name="name"
              required
              placeholder="نام بیمارستان"
              className="w-full rounded-xl border px-3 py-2 text-sm"
            />
            <input
              name="code"
              required
              placeholder="کد بیمارستان"
              className="w-full rounded-xl border px-3 py-2 text-sm"
            />
            <input
              name="address"
              placeholder="نشانی"
              className="w-full rounded-xl border px-3 py-2 text-sm"
            />
            <input
              name="phone"
              placeholder="تلفن"
              className="w-full rounded-xl border px-3 py-2 text-sm"
            />
            <button className="w-full rounded-xl bg-teal-600 py-2.5 text-sm font-bold text-white hover:bg-teal-700">
              ثبت بیمارستان
            </button>
          </ActionForm>

          <ActionForm
            actionName="unit.create"
            className="space-y-3 rounded-2xl bg-white p-5 shadow-sm"
          >
            <h2 className="font-bold">تعریف واحد / بخش</h2>
            <select
              name="hospitalId"
              required
              className="w-full rounded-xl border bg-white px-3 py-2 text-sm"
            >
              <option value="">انتخاب بیمارستان</option>
              {allHospitals.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                name="name"
                required
                placeholder="نام واحد (مثلاً اورژانس)"
                className="rounded-xl border px-3 py-2 text-sm"
              />
              <input
                name="code"
                required
                placeholder="کد واحد"
                className="rounded-xl border px-3 py-2 text-sm"
              />
            </div>
            <input
              name="managerName"
              placeholder="نام مسئول / سرپرستار واحد"
              className="w-full rounded-xl border px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-3 gap-2">
              <label className="text-xs text-slate-600">
                حداقل نیرو
                <input
                  name="minStaff"
                  type="number"
                  defaultValue={1}
                  className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                />
              </label>
              <label className="text-xs text-slate-600">
                حداکثر نیرو
                <input
                  name="maxStaff"
                  type="number"
                  defaultValue={20}
                  className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                />
              </label>
              <label className="text-xs text-slate-600">
                صعوبت (۰–۲ س/هفته)
                <input
                  name="hardshipReductionHours"
                  type="number"
                  step="0.5"
                  min={0}
                  max={2}
                  defaultValue={1}
                  className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                />
              </label>
            </div>
            <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-purple-50/70 px-3 py-2 text-xs font-bold text-purple-900">
              <input type="checkbox" name="isSpecialWard" className="h-4 w-4 accent-purple-600" />
              بخش محیط غیرمتعارف (روانی / سوختگی — مشمول مرخصی اضافه ماده ۳ آیین‌نامه)
            </label>
            <button className="w-full rounded-xl bg-teal-600 py-2.5 text-sm font-bold text-white hover:bg-teal-700">
              ثبت واحد
            </button>
          </ActionForm>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {allHospitals.map((h) => (
          <div key={h.id} className="rounded-2xl bg-white p-5 shadow-sm">
            <h3 className="text-base font-black text-slate-900">{h.name}</h3>
            <p className="text-xs text-slate-500">
              کد: {h.code} {h.phone ? `• ${h.phone}` : ""}
            </p>
            <div className="mt-3 space-y-2.5">
              {allUnits
                .filter((u) => u.hospitalId === h.id)
                .map((u) => (
                  <div
                    key={u.id}
                    className="space-y-2 rounded-xl border bg-slate-50/70 p-3 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-slate-900">{u.name}</span>{" "}
                        <span className="text-xs text-slate-400">({u.code})</span>
                        {u.isSpecialWard && (
                          <span className="mr-1.5 rounded-full bg-purple-100 px-2 py-0.5 text-[10px] font-bold text-purple-800">
                            بخش ویژه ماده ۳
                          </span>
                        )}
                      </div>
                      <span className="flex items-center gap-2">
                        <span className="text-xs text-slate-500">
                          {toFaDigits(allPersonnel.filter((p) => p.unitId === u.id).length)} نفر •
                          صعوبت {toFaDigits(u.hardshipReductionHours)} س
                        </span>
                        {canManageUnits && (
                          <ActionButton
                            actionName="unit.toggle"
                            payload={{ id: u.id }}
                            label={u.isActive ? "غیرفعال" : "فعال"}
                          />
                        )}
                      </span>
                    </div>

                    {canManageUnits && (
                      <ActionForm
                        actionName="unit.updatePolicy"
                        extraPayload={{ id: u.id }}
                        resetOnSuccess={false}
                        className="flex flex-wrap items-center gap-2 border-t pt-2 text-xs"
                      >
                        <label className="flex items-center gap-1 text-slate-600">
                          صعوبت (س/هفته):
                          <input
                            name="hardshipReductionHours"
                            type="number"
                            step="0.5"
                            min={0}
                            max={2}
                            defaultValue={u.hardshipReductionHours}
                            className="w-16 rounded-lg border bg-white px-2 py-1 text-center font-bold"
                          />
                        </label>
                        <label className="flex items-center gap-1 text-slate-700">
                          <input
                            type="checkbox"
                            name="isSpecialWard"
                            defaultChecked={u.isSpecialWard}
                          />
                          محیط غیرمتعارف (ماده ۳)
                        </label>
                        <button className="mr-auto rounded-lg bg-slate-900 px-3 py-1 text-[11px] font-bold text-white hover:bg-slate-800">
                          ذخیره ضوابط بخش
                        </button>
                      </ActionForm>
                    )}
                  </div>
                ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

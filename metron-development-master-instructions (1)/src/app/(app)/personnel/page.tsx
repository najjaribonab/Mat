import Link from "next/link";
import { db } from "@/db";
import { hospitals, personnel, units, jobGroups } from "@/db/schema";
import { desc } from "drizzle-orm";
import { formatJalali, toFaDigits } from "@/lib/jalali";
import {
  appendFallbackSession,
  getFallbackSessionToken,
  getSessionUser,
  getUserUnitScope,
  hasPermission,
} from "@/lib/auth";

export default async function PersonnelPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const [params, fallbackToken, me] = await Promise.all([
    searchParams,
    getFallbackSessionToken(),
    getSessionUser(),
  ]);
  const q = params.q || "";
  const scope = getUserUnitScope(me);

  if (scope.missingUnit) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 shadow-sm">
        <h1 className="text-lg font-black text-amber-900">بخش شما در حساب کاربری مشخص نشده است</h1>
        <p className="mt-2 text-sm text-amber-800">
          برای مشاهده پرستاران بخش خود، مدیر سامانه باید واحد تحت سرپرستی شما را در تنظیمات کاربران ثبت کند.
        </p>
      </div>
    );
  }

  const [rawPersonnel, rawUnits, allHospitals, allGroups] = await Promise.all([
    db.select().from(personnel).orderBy(desc(personnel.createdAt)),
    db.select().from(units),
    db.select().from(hospitals),
    db.select().from(jobGroups),
  ]);

  const allPersonnel = scope.restricted
    ? rawPersonnel.filter((p) => p.unitId === scope.unitId)
    : rawPersonnel;
  const hospitalMap = new Map(allHospitals.map((h) => [h.id, h.name]));
  const unitMap = new Map(rawUnits.map((u) => [u.id, u]));
  const groupMap = new Map(allGroups.map((g) => [g.id, g.name]));

  const filtered = q
    ? allPersonnel.filter((p) =>
        `${p.firstName} ${p.lastName} ${p.personnelCode} ${p.specialty || ""}`.includes(q)
      )
    : allPersonnel;

  const canManageHr = hasPermission(me, "personnel.manage");

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black">
            {scope.restricted ? "پرستاران بخش تحت سرپرستی شما" : "فهرست پرسنل"}
          </h1>
          <p className="text-sm text-slate-500">
            {toFaDigits(filtered.length)} نفر • ثبت مشخصات، اضافه کردن، ویرایش و انتقال پرسنل از طریق کارتابل کارگزینی انجام می‌شود
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <form className="flex gap-2">
            {fallbackToken && <input type="hidden" name="_ms" value={fallbackToken} />}
            <input
              name="q"
              defaultValue={q}
              placeholder="جستجو نام یا کد پرسنلی..."
              className="rounded-xl border bg-white px-3 py-2 text-sm"
            />
            <button className="rounded-xl bg-teal-600 px-4 py-2 text-sm text-white">جستجو</button>
          </form>
          {canManageHr && (
            <Link
              href={appendFallbackSession("/hr", fallbackToken)}
              prefetch={false}
              className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-bold text-white hover:bg-teal-800"
            >
              ورود به کارتابل کارگزینی (ثبت/ویرایش پرسنل)
            </Link>
          )}
          <a
            href={appendFallbackSession("/api/export/personnel", fallbackToken)}
            className="rounded-xl bg-slate-900 px-4 py-2 text-sm text-white"
          >
            خروجی Excel
          </a>
        </div>
      </div>

      {!canManageHr && (
        <div className="rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900">
          این نما برای مشاهده پرستاران بخش شما است. افزودن پرسنل جدید، تغییر مشخصات یا انتقال نیرو بین بخش‌ها صرفاً از طریق <b>کارتابل کارگزینی</b> انجام می‌شود.
        </div>
      )}

      <div className="rounded-2xl bg-white p-5 shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-right text-xs text-slate-500">
                <th className="p-2">کد پرسنلی</th>
                <th className="p-2">نام و نام خانوادگی</th>
                <th className="p-2">بیمارستان / بخش</th>
                <th className="p-2">گروه شغلی</th>
                <th className="p-2">موظفی ماهانه</th>
                <th className="p-2">شروع همکاری</th>
                <th className="p-2">وضعیت</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => {
                const u = p.unitId ? unitMap.get(p.unitId) : null;
                const hName = u ? hospitalMap.get(u.hospitalId) : null;
                return (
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
                    <td className="p-2 text-xs">
                      {u ? `${u.name}${hName ? ` (${hName})` : ""}` : "—"}
                    </td>
                    <td className="p-2 text-xs">
                      {p.jobGroupId ? groupMap.get(p.jobGroupId) || "—" : "—"}
                    </td>
                    <td className="p-2 text-xs">{toFaDigits(p.requiredHoursMonthly)} ساعت</td>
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
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

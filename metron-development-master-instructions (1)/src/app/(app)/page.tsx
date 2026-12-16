import { db } from "@/db";
import {
  personnel,
  planningPeriods,
  assignments,
  requests,
  auditLogs,
  hospitals,
  holidays,
  units,
} from "@/db/schema";
import { eq, desc } from "drizzle-orm";
import { formatJalali, formatJalaliDateTime, formatJalaliLong, nowJalali, toFaDigits } from "@/lib/jalali";
import {
  appendFallbackSession,
  getSessionContext,
  getUserHospitalScope,
  getUserUnitScope,
  hasPermission,
} from "@/lib/auth";
import { getNursePortalData } from "@/lib/nurse-queries";
import { getExecutiveOversightData } from "@/lib/oversight-queries";
import { translateAuditAction, translateAuditEntity } from "@/lib/labels";
import NurseWorkbench from "@/components/nurse-workbench";
import HospitalDirectorWorkbench from "@/components/hospital-director-workbench";
import DeputyNursingWorkbench from "@/components/deputy-nursing-workbench";
import Link from "next/link";

export default async function DashboardPage() {
  const { user, fallbackToken } = await getSessionContext();
  if (!user) return null;

  // For Deputy of Treatment Nursing Office, render their multi-hospital oversight workbench directly on /
  if (user.role === "deputy_nursing") {
    const cur = nowJalali();
    const deputyData = await getExecutiveOversightData({
      jy: cur.jy,
      jm: cur.jm,
      hospitalIdFilter: null,
    });
    return (
      <DeputyNursingWorkbench
        initialData={deputyData}
        canApprove={hasPermission(user, "schedule.approve")}
        canPublish={hasPermission(user, "schedule.publish")}
      />
    );
  }

  // For Hospital President/Director, render their hospital-scoped executive workbench directly on /
  if (user.role === "hospital_manager") {
    const cur = nowJalali();
    const hScope = getUserHospitalScope(user);
    const directorData = await getExecutiveOversightData({
      jy: cur.jy,
      jm: cur.jm,
      hospitalIdFilter: hScope.hospitalId,
    });
    return (
      <HospitalDirectorWorkbench
        initialData={directorData}
        isHospitalLocked={hScope.restricted}
        canApprove={hasPermission(user, "schedule.approve")}
        canPublish={hasPermission(user, "schedule.publish")}
      />
    );
  }

  // For staff/nurse role, render their personal Nurse Workbench directly on /
  if (user?.role === "staff" && !hasPermission(user, "schedule.manage")) {
    if (!user.personnelId) {
      return (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 shadow-sm">
          <h1 className="text-lg font-black text-amber-900">
            حساب کاربری شما هنوز به پرونده پرسنلی متصل نشده است
          </h1>
          <p className="mt-2 text-sm leading-7 text-amber-800">
            لطفاً از مدیر سامانه یا کارگزینی بخواهید حساب کاربری شما را به پرونده پرسنلی‌تان متصل کنند تا شیفت‌های نهایی، پیشنهاد شیفت و درخواست‌های شما نمایش داده شود.
          </p>
        </div>
      );
    }
    const cur = nowJalali();
    const nurseData = await getNursePortalData({
      personnelId: user.personnelId,
      jy: cur.jy,
      jm: cur.jm,
    });
    if (nurseData) {
      return <NurseWorkbench initialData={nurseData} initialTab="finalized" />;
    }
  }

  const scope = getUserUnitScope(user);

  let allUnits: (typeof units.$inferSelect)[] = [];
  let allPersonnel: (typeof personnel.$inferSelect)[] = [];
  let allPeriods: (typeof planningPeriods.$inferSelect)[] = [];
  let allAssignments: (typeof assignments.$inferSelect)[] = [];
  let allRequests: (typeof requests.$inferSelect)[] = [];
  let allHospitals: (typeof hospitals.$inferSelect)[] = [];
  let allHolidays: (typeof holidays.$inferSelect)[] = [];
  let recentLogs: (typeof auditLogs.$inferSelect)[] = [];

  try {
    [
      allUnits,
      allPersonnel,
      allPeriods,
      allAssignments,
      allRequests,
      allHospitals,
      allHolidays,
      recentLogs,
    ] = await Promise.all([
      db.select().from(units).orderBy(units.id),
      db.select().from(personnel),
      db.select().from(planningPeriods).orderBy(desc(planningPeriods.createdAt)),
      db.select().from(assignments),
      db.select().from(requests).orderBy(desc(requests.createdAt)),
      db.select().from(hospitals),
      db.select().from(holidays),
      db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(5),
    ]);
  } catch (err) {
    console.error("Dashboard load error:", err);
  }

  const myUnit = scope.unitId ? allUnits.find((u) => u.id === scope.unitId) || null : null;

  const scopedPersonnel = scope.restricted
    ? scope.unitId
      ? allPersonnel.filter((p) => p.unitId === scope.unitId && p.status === "active")
      : []
    : allPersonnel.filter((p) => p.status === "active");
  const scopedPersonnelIds = new Set(scopedPersonnel.map((p) => p.id));

  const scopedPeriods = scope.restricted
    ? scope.unitId
      ? allPeriods.filter((p) => p.unitId === scope.unitId)
      : []
    : allPeriods;

  const scopedAssignments = scope.restricted
    ? scope.unitId
      ? allAssignments.filter((a) => a.unitId === scope.unitId)
      : []
    : allAssignments;

  const isPendingReq = (st: string) => st === "pending_nursing" || st === "pending";
  const scopedPendingRequests = scope.restricted
    ? allRequests.filter((r) => isPendingReq(r.status) && scopedPersonnelIds.has(r.personnelId))
    : allRequests.filter((r) => isPendingReq(r.status));
  const isHrRole = user?.role === "hr_manager";
  const isNursingOfficeRole =
    user?.role === "nursing_manager" || user?.role === "metron" || user?.role === "supervisor";

  const cards = scope.restricted
    ? [
        { title: "پرستاران فعال بخش", value: scopedPersonnel.length, href: "/personnel" },
        { title: "برنامه‌های شیفت بخش", value: scopedPeriods.length, href: "/schedule" },
        { title: "شیفت‌های ثبت‌شده بخش", value: scopedAssignments.length, href: "/schedule" },
        { title: "درخواست‌های در انتظار بخش", value: scopedPendingRequests.length, href: "/requests" },
      ]
    : [
        { title: "پرسنل فعال", value: scopedPersonnel.length, href: "/personnel" },
        { title: "دوره‌های برنامه‌ریزی", value: scopedPeriods.length, href: "/schedule" },
        { title: "تخصیص‌های شیفت", value: scopedAssignments.length, href: "/schedule" },
        { title: "درخواست‌های در انتظار", value: scopedPendingRequests.length, href: "/requests" },
        { title: "بیمارستان‌ها", value: allHospitals.length, href: "/units" },
        { title: "تعطیلات تقویم شمسی", value: allHolidays.length, href: "/calendar" },
      ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black">
            {scope.restricted && myUnit
              ? `کارتابل سرپرستار — بخش ${myUnit.name}`
              : "داشبورد مدیریت"}
          </h1>
          <p className="text-sm text-slate-500">
            {scope.restricted && myUnit
              ? `فقط پرستاران، شیفت‌ها و درخواست‌های بخش ${myUnit.name} نمایش داده می‌شوند`
              : "نمای کلی وضعیت سامانه، برنامه‌ها و درخواست‌ها"}{" "}
            • امروز {formatJalaliLong(new Date())}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {isHrRole && (
            <Link
              href={appendFallbackSession("/hr", fallbackToken)}
              prefetch={false}
              className="rounded-xl bg-teal-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-teal-700"
            >
              ورود به کارتابل کارگزینی (ثبت/انتقال پرسنل)
            </Link>
          )}
          {isNursingOfficeRole && (
            <Link
              href={appendFallbackSession("/requests", fallbackToken)}
              prefetch={false}
              className="rounded-xl bg-amber-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-amber-700"
            >
              کارتابل دفتر پرستاری ({toFaDigits(scopedPendingRequests.length)} درخواست در انتظار)
            </Link>
          )}
          <Link
            href={appendFallbackSession("/schedule", fallbackToken)}
            prefetch={false}
            className="rounded-xl bg-teal-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-teal-700"
          >
            {myUnit ? `ثبت شیفت‌های بخش ${myUnit.name}` : "ورود به کارتابل شیفت‌بندی"}
          </Link>
          {user?.role === "admin" && (
            <>
              <Link
                href={appendFallbackSession("/deputy-nursing", fallbackToken)}
                prefetch={false}
                className="rounded-xl bg-indigo-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-indigo-800"
              >
                دفتر پرستاری معاونت درمان
              </Link>
              <Link
                href={appendFallbackSession("/hospital-director", fallbackToken)}
                prefetch={false}
                className="rounded-xl border border-teal-300 bg-teal-50 px-4 py-2.5 text-sm font-bold text-teal-900 hover:bg-teal-100"
              >
                کارتابل رئیس بیمارستان
              </Link>
              <Link
                href={appendFallbackSession("/hr", fallbackToken)}
                prefetch={false}
                className="rounded-xl border bg-white px-4 py-2.5 text-sm font-bold text-teal-800 hover:bg-teal-50"
              >
                کارتابل کارگزینی
              </Link>
            </>
          )}
          <Link
            href={appendFallbackSession("/calendar", fallbackToken)}
            prefetch={false}
            className="rounded-xl border bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50"
          >
            تقویم شمسی
          </Link>
        </div>
      </div>

      {scope.missingUnit && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          حساب کاربری شما هنوز به بخشی متصل نشده است. از مدیر سامانه بخواهید بخش تحت سرپرستی شما را در «تنظیمات و دسترسی‌ها» مشخص کند.
        </div>
      )}

      <div
        className={`grid grid-cols-2 gap-4 ${
          scope.restricted ? "lg:grid-cols-4" : "lg:grid-cols-6"
        }`}
      >
        {cards.map((c) => (
          <Link
            key={c.title}
            href={appendFallbackSession(c.href, fallbackToken)}
            prefetch={false}
            className="rounded-2xl bg-white p-5 shadow-sm hover:shadow"
          >
            <div className="text-sm text-slate-500">{c.title}</div>
            <div className="mt-1 text-3xl font-black text-teal-700">{toFaDigits(c.value)}</div>
          </Link>
        ))}
      </div>

      {/* Quick Unit Shift Cards for multi-unit managers OR Nurse List for Head Nurse */}
      {scope.restricted && myUnit ? (
        <div className="rounded-2xl bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="font-bold">
              پرستاران بخش {myUnit.name} ({toFaDigits(scopedPersonnel.length)} نفر)
            </h2>
            <Link
              href={appendFallbackSession("/schedule", fallbackToken)}
              prefetch={false}
              className="text-xs font-bold text-teal-700 hover:underline"
            >
              باز کردن تقویم شیفت‌بندی ←
            </Link>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {scopedPersonnel.map((p) => (
              <span
                key={p.id}
                className="rounded-xl border bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
              >
                {p.firstName} {p.lastName}{" "}
                <span className="font-normal text-slate-400">({p.personnelCode})</span>
              </span>
            ))}
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="font-bold">ورود سریع به کارتابل شیفت‌بندی بخش‌ها</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {allUnits
              .filter((u) => u.isActive)
              .map((u) => {
                const cnt = allPersonnel.filter(
                  (p) => p.unitId === u.id && p.status === "active"
                ).length;
                return (
                  <Link
                    key={u.id}
                    href={appendFallbackSession(`/schedule?unit=${u.id}`, fallbackToken)}
                    prefetch={false}
                    className="flex items-center justify-between rounded-xl border bg-slate-50 p-4 hover:border-teal-500 hover:bg-teal-50/40"
                  >
                    <div>
                      <div className="font-bold text-slate-900">{u.name}</div>
                      <div className="text-xs text-slate-500">
                        {toFaDigits(cnt)} پرستار فعال • حداقل نیرو: {toFaDigits(u.minStaff)}
                      </div>
                    </div>
                    <span className="rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-bold text-white">
                      شیفت‌بندی
                    </span>
                  </Link>
                );
              })}
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="font-bold">آخرین دوره‌های برنامه‌ریزی</h2>
          <div className="mt-3 space-y-2">
            {scopedPeriods.length === 0 && (
              <p className="text-sm text-slate-400">هنوز دوره‌ای تعریف نشده است</p>
            )}
            {scopedPeriods.slice(0, 5).map((p) => (
              <Link
                key={p.id}
                href={appendFallbackSession(`/schedule?period=${p.id}`, fallbackToken)}
                prefetch={false}
                className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 text-sm hover:bg-slate-100"
              >
                <span className="font-medium">{p.title}</span>
                <span className="text-xs text-slate-500">
                  {formatJalali(p.startDate)} تا {formatJalali(p.endDate)}
                </span>
              </Link>
            ))}
          </div>
        </div>

        <div className="rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="font-bold">
            {scope.restricted ? "درخواست‌های در انتظار بخش" : "آخرین عملیات (حسابرسی)"}
          </h2>
          <div className="mt-3 space-y-2">
            {scope.restricted ? (
              scopedPendingRequests.length === 0 ? (
                <p className="text-sm text-slate-400">درخواست در انتظاری برای این بخش وجود ندارد</p>
              ) : (
                scopedPendingRequests.slice(0, 5).map((r) => {
                  const p = scopedPersonnel.find((x) => x.id === r.personnelId);
                  return (
                    <Link
                      key={r.id}
                      href={appendFallbackSession("/requests", fallbackToken)}
                      prefetch={false}
                      className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 text-sm hover:bg-slate-100"
                    >
                      <span>
                        {r.title} — {p ? `${p.firstName} ${p.lastName}` : ""}
                      </span>
                      <span className="text-xs text-slate-500">{formatJalali(r.createdAt)}</span>
                    </Link>
                  );
                })
              )
            ) : recentLogs.length === 0 ? (
              <p className="text-sm text-slate-400">عملیاتی ثبت نشده است</p>
            ) : (
              recentLogs.map((l) => (
                <div
                  key={l.id}
                  className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 text-sm"
                >
                  <span>
                    {translateAuditAction(l.action)} — {translateAuditEntity(l.entity)}
                  </span>
                  <span className="text-xs text-slate-500">
                    {formatJalaliDateTime(l.createdAt)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

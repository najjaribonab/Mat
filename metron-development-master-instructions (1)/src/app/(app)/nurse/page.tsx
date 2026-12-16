import { db } from "@/db";
import { personnel, units } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getSessionUser } from "@/lib/auth";
import { nowJalali } from "@/lib/jalali";
import { getNursePortalData } from "@/lib/nurse-queries";
import NurseWorkbench from "@/components/nurse-workbench";

export default async function NursePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; jy?: string; jm?: string; personnelId?: string }>;
}) {
  const [params, me] = await Promise.all([searchParams, getSessionUser()]);
  if (!me) return null;

  const canInspectOthers =
    me.role === "admin" || me.role === "nursing_manager" || me.role === "metron";

  let previewOptions: { id: number; name: string; unitName: string }[] | undefined = undefined;
  let targetPersonnelId: number | null = me.personnelId;

  if (canInspectOthers) {
    const [allActive, allUnits] = await Promise.all([
      db.select().from(personnel).where(eq(personnel.status, "active")).orderBy(personnel.id),
      db.select().from(units),
    ]);
    const uMap = new Map(allUnits.map((u) => [u.id, u.name]));
    previewOptions = allActive.map((p) => ({
      id: p.id,
      name: `${p.firstName} ${p.lastName} (${p.personnelCode})`,
      unitName: p.unitId ? uMap.get(p.unitId) || "—" : "—",
    }));
    const reqPid = params.personnelId ? Number(params.personnelId) : null;
    targetPersonnelId = reqPid || me.personnelId || allActive[0]?.id || null;
  }

  if (!targetPersonnelId) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 shadow-sm">
        <h1 className="text-lg font-black text-amber-900">
          حساب کاربری شما هنوز به پرونده پرسنلی متصل نشده است
        </h1>
        <p className="mt-2 text-sm leading-7 text-amber-800">
          برای دسترسی به کارتابل پرستار (شیفت‌های نهایی‌شده، ارسال پیشنهاد شیفت به سرپرستار و ثبت درخواست مرخصی)، از مدیر سامانه بخواهید در بخش «تنظیمات و دسترسی‌ها ← ویرایش کاربر»، حساب شما را به پرونده پرسنلی‌تان متصل کند.
        </p>
      </div>
    );
  }

  const cur = nowJalali();
  const jy = params.jy ? Number(params.jy) : cur.jy;
  const jm = params.jm ? Number(params.jm) : cur.jm;

  const initialData = await getNursePortalData({ personnelId: targetPersonnelId, jy, jm });
  if (!initialData) {
    return (
      <div className="rounded-2xl bg-white p-6 text-center shadow-sm">
        <h1 className="text-lg font-black text-slate-800">پرونده پرسنلی یافت نشد</h1>
      </div>
    );
  }

  const initialTab: "finalized" | "proposal" | "requests" =
    params.tab === "proposal"
      ? "proposal"
      : params.tab === "requests"
        ? "requests"
        : "finalized";

  return (
    <NurseWorkbench
      initialData={initialData}
      initialTab={initialTab}
      previewPersonnelOptions={previewOptions}
    />
  );
}

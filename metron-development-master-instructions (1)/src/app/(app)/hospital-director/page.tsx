import { db } from "@/db";
import { hospitals } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getSessionUser, getUserHospitalScope, hasPermission } from "@/lib/auth";
import { nowJalali } from "@/lib/jalali";
import { getExecutiveOversightData } from "@/lib/oversight-queries";
import HospitalDirectorWorkbench from "@/components/hospital-director-workbench";

export default async function HospitalDirectorPage({
  searchParams,
}: {
  searchParams: Promise<{ jy?: string; jm?: string; hospitalId?: string }>;
}) {
  const [params, me] = await Promise.all([searchParams, getSessionUser()]);
  if (!me) return null;

  if (!hasPermission(me, "hospital.dashboard") && !hasPermission(me, "deputy.oversight")) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 shadow-sm">
        <h1 className="text-lg font-black text-amber-900">
          عدم دسترسی به کارتابل رئیس بیمارستان
        </h1>
        <p className="mt-2 text-sm text-amber-800">
          این کارتابل مخصوص رئیس / مدیر بیمارستان و مقامات نظارتی مجاز است.
        </p>
      </div>
    );
  }

  const hScope = getUserHospitalScope(me);
  const allHospitals = await db
    .select()
    .from(hospitals)
    .where(eq(hospitals.isActive, true))
    .orderBy(hospitals.id);

  const reqHId = params.hospitalId ? Number(params.hospitalId) : null;
  const targetHospitalId = hScope.restricted
    ? hScope.hospitalId
    : reqHId || allHospitals[0]?.id || null;

  const cur = nowJalali();
  const jy = params.jy ? Number(params.jy) : cur.jy;
  const jm = params.jm ? Number(params.jm) : cur.jm;

  const initialData = await getExecutiveOversightData({
    jy,
    jm,
    hospitalIdFilter: targetHospitalId,
  });

  // For admin / deputy allow switching across all hospitals
  if (!hScope.restricted) {
    initialData.allHospitalOptions = allHospitals.map((h) => ({
      id: h.id,
      name: h.name,
      code: h.code,
    }));
  }

  return (
    <HospitalDirectorWorkbench
      initialData={initialData}
      isHospitalLocked={hScope.restricted}
      canApprove={hasPermission(me, "schedule.approve")}
      canPublish={hasPermission(me, "schedule.publish")}
    />
  );
}

import { getSessionUser, hasPermission } from "@/lib/auth";
import { nowJalali } from "@/lib/jalali";
import { getExecutiveOversightData } from "@/lib/oversight-queries";
import DeputyNursingWorkbench from "@/components/deputy-nursing-workbench";

export default async function DeputyNursingPage({
  searchParams,
}: {
  searchParams: Promise<{ jy?: string; jm?: string; hospitalId?: string }>;
}) {
  const [params, me] = await Promise.all([searchParams, getSessionUser()]);
  if (!me) return null;

  if (!hasPermission(me, "deputy.oversight")) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 shadow-sm">
        <h1 className="text-lg font-black text-amber-900">
          عدم دسترسی به کارتابل دفتر پرستاری معاونت درمان
        </h1>
        <p className="mt-2 text-sm text-amber-800">
          این کارتابل مخصوص دفتر پرستاری معاونت درمان دانشگاه (پایش چندبیمارستانی) و مدیر کل سامانه است.
        </p>
      </div>
    );
  }

  const cur = nowJalali();
  const jy = params.jy ? Number(params.jy) : cur.jy;
  const jm = params.jm ? Number(params.jm) : cur.jm;
  const reqHId = params.hospitalId ? Number(params.hospitalId) : null;

  const initialData = await getExecutiveOversightData({
    jy,
    jm,
    hospitalIdFilter: reqHId,
  });

  // Keep full hospital selector list even when filtered to one hospital
  if (reqHId) {
    const allData = await getExecutiveOversightData({ jy, jm, hospitalIdFilter: null });
    initialData.allHospitalOptions = allData.allHospitalOptions;
  }

  return (
    <DeputyNursingWorkbench
      initialData={initialData}
      canApprove={hasPermission(me, "schedule.approve")}
      canPublish={hasPermission(me, "schedule.publish")}
    />
  );
}

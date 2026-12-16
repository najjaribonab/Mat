import { NextResponse } from "next/server";
import { getSessionUser, getUserHospitalScope, hasPermission } from "@/lib/auth";
import { nowJalali } from "@/lib/jalali";
import { getExecutiveOversightData } from "@/lib/oversight-queries";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const me = await getSessionUser(req);
  if (!me) {
    return NextResponse.json({ ok: false, error: "احراز هویت لازم است" }, { status: 401 });
  }
  const canHospital = hasPermission(me, "hospital.dashboard");
  const canDeputy = hasPermission(me, "deputy.oversight");
  if (!canHospital && !canDeputy) {
    return NextResponse.json({ ok: false, error: "دسترسی ندارید" }, { status: 403 });
  }

  const url = new URL(req.url);
  const cur = nowJalali();
  const jy = Number(url.searchParams.get("jy")) || cur.jy;
  const jm = Number(url.searchParams.get("jm")) || cur.jm;
  const reqHospitalId = url.searchParams.get("hospitalId")
    ? Number(url.searchParams.get("hospitalId"))
    : null;

  const hScope = getUserHospitalScope(me);
  const effectiveHospitalId = hScope.restricted ? hScope.hospitalId : reqHospitalId;

  const data = await getExecutiveOversightData({
    jy,
    jm,
    hospitalIdFilter: effectiveHospitalId,
  });

  return NextResponse.json(
    { ok: true, data },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { nowJalali } from "@/lib/jalali";
import { getNursePortalData } from "@/lib/nurse-queries";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const me = await getSessionUser(req);
  if (!me) {
    return NextResponse.json({ ok: false, error: "احراز هویت لازم است" }, { status: 401 });
  }

  const url = new URL(req.url);
  const cur = nowJalali();
  const jy = Number(url.searchParams.get("jy")) || cur.jy;
  const jm = Number(url.searchParams.get("jm")) || cur.jm;
  if (jy < 1390 || jy > 1450 || jm < 1 || jm > 12) {
    return NextResponse.json({ ok: false, error: "ماه و سال شمسی نامعتبر است" }, { status: 400 });
  }

  const reqPid = url.searchParams.get("personnelId")
    ? Number(url.searchParams.get("personnelId"))
    : null;

  // Staff users are strictly locked to their own personnelId
  const canInspectOthers = me.role === "admin" || me.role === "nursing_manager" || me.role === "metron";
  const targetPersonnelId = me.personnelId
    ? canInspectOthers && reqPid
      ? reqPid
      : me.personnelId
    : canInspectOthers
      ? reqPid
      : null;

  if (!targetPersonnelId) {
    return NextResponse.json(
      { ok: false, error: "حساب کاربری شما به پرونده پرسنلی متصل نیست" },
      { status: 403 }
    );
  }

  const data = await getNursePortalData({ personnelId: targetPersonnelId, jy, jm });
  if (!data) {
    return NextResponse.json({ ok: false, error: "پرونده پرسنلی یافت نشد" }, { status: 404 });
  }

  return NextResponse.json(
    { ok: true, data },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

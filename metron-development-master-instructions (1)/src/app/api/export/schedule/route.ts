import { db } from "@/db";
import { assignments, personnel, shiftTypes, planningPeriods } from "@/db/schema";
import { getSessionUser, getUserUnitScope, hasPermission } from "@/lib/auth";
import { formatJalali } from "@/lib/jalali";
import * as XLSX from "xlsx";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await getSessionUser(req);
  if (!user) return new Response("احراز هویت لازم است", { status: 401 });
  if (!hasPermission(user, "schedule.view") && !hasPermission(user, "reports.view")) {
    return new Response("دسترسی ندارید", { status: 403 });
  }
  const scope = getUserUnitScope(user);
  if (scope.missingUnit) return new Response("واحد شما تعیین نشده است", { status: 403 });

  const url = new URL(req.url);
  const periodId = url.searchParams.get("period") ? Number(url.searchParams.get("period")) : null;

  const [rawAssignments, allPersonnel, allShifts, allPeriods] = await Promise.all([
    db.select().from(assignments),
    db.select().from(personnel),
    db.select().from(shiftTypes),
    db.select().from(planningPeriods),
  ]);

  const isStaffOnly = user.role === "staff" && !hasPermission(user, "schedule.manage");
  const finalizedPeriodIds = new Set(
    allPeriods
      .filter((pr) => pr.status === "published" || pr.status === "locked")
      .map((pr) => pr.id)
  );
  const unitAssignments = isStaffOnly
    ? user.personnelId
      ? rawAssignments.filter(
          (a) => a.personnelId === user.personnelId && finalizedPeriodIds.has(a.periodId)
        )
      : []
    : scope.restricted
      ? rawAssignments.filter((a) => a.unitId === scope.unitId)
      : rawAssignments;
  const filtered = periodId
    ? unitAssignments.filter((a) => a.periodId === periodId)
    : unitAssignments;

  const rows = filtered.map((a) => {
    const p = allPersonnel.find((x) => x.id === a.personnelId);
    const s = allShifts.find((x) => x.id === a.shiftTypeId);
    const period = allPeriods.find((x) => x.id === a.periodId);
    return {
      "دوره": period?.title || "",
      "پرسنل": p ? `${p.firstName} ${p.lastName}` : "",
      "کد پرسنلی": p?.personnelCode || "",
      "تاریخ (شمسی)": formatJalali(a.date),
      "شیفت": s?.name || "",
      "شروع": s?.startTime ? s.startTime.slice(0, 5) : "",
      "پایان": s?.endTime ? s.endTime.slice(0, 5) : "",
      "مدت (ساعت)": s ? Math.round((s.durationMinutes / 60) * 10) / 10 : "",
    };
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  ws["!cols"] = [{ wch: 20 }, { wch: 20 }, { wch: 14 }, { wch: 12 }, { wch: 16 }, { wch: 12 }, { wch: 12 }, { wch: 12 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "برنامه شیفت");
  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

  return new Response(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": "attachment; filename=schedule.xlsx",
    },
  });
}

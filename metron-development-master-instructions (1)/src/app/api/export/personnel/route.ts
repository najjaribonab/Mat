import { db } from "@/db";
import { personnel, units, jobGroups } from "@/db/schema";
import { getSessionUser, getUserUnitScope, hasPermission } from "@/lib/auth";
import * as XLSX from "xlsx";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await getSessionUser(req);
  if (!user) return new Response("احراز هویت لازم است", { status: 401 });
  if (!hasPermission(user, "personnel.view") && !hasPermission(user, "reports.view")) {
    return new Response("دسترسی ندارید", { status: 403 });
  }
  const scope = getUserUnitScope(user);
  if (scope.missingUnit) return new Response("واحد شما تعیین نشده است", { status: 403 });

  const [rawPersonnel, allUnits, allGroups] = await Promise.all([
    db.select().from(personnel),
    db.select().from(units),
    db.select().from(jobGroups),
  ]);
  const allPersonnel = scope.restricted
    ? rawPersonnel.filter((p) => p.unitId === scope.unitId)
    : rawPersonnel;

  const rows = allPersonnel.map((p) => ({
    "کد پرسنلی": p.personnelCode,
    "نام": p.firstName,
    "نام خانوادگی": p.lastName,
    "تلفن": p.phone || "",
    "واحد": allUnits.find((u) => u.id === p.unitId)?.name || "",
    "گروه شغلی": allGroups.find((g) => g.id === p.jobGroupId)?.name || "",
    "نوع استخدام": p.employmentType || "",
    "وضعیت": p.status === "active" ? "فعال" : "غیرفعال",
    "ساعات موظفی ماهانه": p.requiredHoursMonthly,
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  ws["!cols"] = [{ wch: 14 }, { wch: 14 }, { wch: 16 }, { wch: 16 }, { wch: 18 }, { wch: 16 }, { wch: 14 }, { wch: 10 }, { wch: 18 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "پرسنل");
  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

  return new Response(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": "attachment; filename=personnel.xlsx",
    },
  });
}

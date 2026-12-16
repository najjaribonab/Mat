import { getSessionUser, getUserHospitalScope, hasPermission } from "@/lib/auth";
import { FA_MONTHS, nowJalali } from "@/lib/jalali";
import { getExecutiveOversightData } from "@/lib/oversight-queries";
import * as XLSX from "xlsx";

export const dynamic = "force-dynamic";

const STATUS_FA: Record<string, string> = {
  draft: "پیش‌نویس",
  review: "در بررسی دفتر پرستاری",
  approved: "تأییدشده",
  published: "منتشرشده",
  locked: "قفل‌شده",
};

export async function GET(req: Request) {
  const me = await getSessionUser(req);
  if (!me) return new Response("احراز هویت لازم است", { status: 401 });
  if (!hasPermission(me, "deputy.oversight") && !hasPermission(me, "hospital.dashboard")) {
    return new Response("دسترسی ندارید", { status: 403 });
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

  const monthLabel = `${FA_MONTHS[jm - 1]} ${jy}`;

  const hospitalSheetRows = data.hospitals.map((h) => ({
    "ماه شمسی": monthLabel,
    "بیمارستان": h.hospitalName,
    "کد": h.hospitalCode,
    "تعداد بخش": h.unitsCount,
    "پرسنل فعال": h.activeStaffCount,
    "برنامه نهایی‌شده": h.finalizedPlansCount,
    "برنامه ناقص/تأییدنشده": h.unfinalizedPlansCount,
    "کل شیفت‌ها": h.totalShifts,
    "شب‌کاری": h.nightShifts,
    "شیفت تعطیل": h.holidayShifts,
    "ساعات خام": h.totalRawHours,
    "جمع کل با ضریب بهره‌وری": h.totalEffectiveHours,
    "موظفی خالص": h.totalNetRequiredHours,
    "جمع اضافه‌کاری (ساعت)": h.totalOvertimeHours,
    "روزهای کمبود نیرو": h.shortageDaysCount,
    "پرسنل بالای سقف قانون": h.overLimitStaffCount,
    "درخواست در انتظار": h.pendingRequestsCount,
  }));

  const unitSheetRows = data.hospitals.flatMap((h) =>
    h.units.map((u) => ({
      "ماه شمسی": monthLabel,
      "بیمارستان": u.hospitalName,
      "بخش": u.unitName,
      "سرپرستار": u.managerName || "",
      "صعوبت (س/هفته)": u.hardshipReductionHours,
      "بخش ویژه ماده ۳": u.isSpecialWard ? "بله" : "خیر",
      "پرسنل فعال": u.activeStaffCount,
      "وضعیت برنامه": u.periodStatus ? STATUS_FA[u.periodStatus] || u.periodStatus : "بدون برنامه",
      "کل شیفت‌ها": u.totalShifts,
      "صبح": u.morningShifts,
      "عصر": u.eveningShifts,
      "شب": u.nightShifts,
      "تعطیل": u.holidayShifts,
      "ساعات خام": u.totalRawHours,
      "جمع کل با ضریب": u.totalEffectiveHours,
      "موظفی خالص": u.totalNetRequiredHours,
      "اضافه‌کاری (ساعت)": u.totalOvertimeHours,
      "روزهای کمبود": u.shortageDaysCount,
      "عبور از سقف آیین‌نامه": u.overLimitStaffCount,
    }))
  );

  const dualSheetRows = data.dualEmployment.map((d) => ({
    "کد پرسنلی": d.personnelCode,
    "نام و نام خانوادگی": d.fullName,
    "بیمارستان اصلی": d.primaryHospitalName,
    "بخش اصلی": d.primaryUnitName,
    "تعداد بیمارستان": d.hospitalCount,
    "تعداد بخش": d.unitCount,
    "محل‌های اشتغال": d.locations
      .map((l) => `${l.hospitalName} (${l.unitName}): ${l.shiftCount} شیفت`)
      .join(" | "),
    "کل شیفت‌ها": d.totalShifts,
    "ساعات خام کل": d.totalRawHours,
    "جمع کل با ضریب": d.totalEffectiveHours,
    "موظفی خالص": d.netRequiredHours,
    "اضافه‌کاری کل": d.overtimeHours,
    "عبور از سقف ۸۰ س": d.exceedsOvertimeLimit ? "بله" : "خیر",
    "تداخل زمانی": d.hasSameDayOverlap ? "دارد" : "ندارد",
  }));

  const wb = XLSX.utils.book_new();
  const wsH = XLSX.utils.json_to_sheet(hospitalSheetRows.length ? hospitalSheetRows : [{ "پیام": "داده‌ای یافت نشد" }]);
  const wsU = XLSX.utils.json_to_sheet(unitSheetRows.length ? unitSheetRows : [{ "پیام": "داده‌ای یافت نشد" }]);
  const wsD = XLSX.utils.json_to_sheet(dualSheetRows.length ? dualSheetRows : [{ "پیام": "موردی یافت نشد" }]);

  XLSX.utils.book_append_sheet(wb, wsH, "خلاصه بیمارستان‌ها");
  XLSX.utils.book_append_sheet(wb, wsU, "جزئیات بخش‌ها");
  XLSX.utils.book_append_sheet(wb, wsD, "اشتغال چندبیمارستانی");

  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

  return new Response(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": "attachment; filename=metron-oversight-report.xlsx",
    },
  });
}

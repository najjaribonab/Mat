import { db } from "@/db";
import { personnel, units, jobGroups } from "@/db/schema";
import { getSessionUser, hasPermission } from "@/lib/auth";
import * as XLSX from "xlsx";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const user = await getSessionUser(req);
  if (!user) return Response.json({ error: "احراز هویت لازم است" }, { status: 401 });
  if (!hasPermission(user, "personnel.manage")) return Response.json({ error: "دسترسی ندارید" }, { status: 403 });

  const form = await req.formData();
  const file = form.get("file") as File | null;
  if (!file) return Response.json({ error: "فایل انتخاب نشده است" }, { status: 400 });

  const buffer = Buffer.from(await file.arrayBuffer());
  const wb = XLSX.read(buffer, { type: "buffer" });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);

  const [allUnits, allGroups] = await Promise.all([
    db.select().from(units),
    db.select().from(jobGroups),
  ]);

  let created = 0;
  const errors: string[] = [];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const code = String(r["کد پرسنلی"] || r["personnelCode"] || "").trim();
    const firstName = String(r["نام"] || r["firstName"] || "").trim();
    const lastName = String(r["نام خانوادگی"] || r["lastName"] || "").trim();
    if (!code || !firstName || !lastName) {
      errors.push(`ردیف ${i + 2}: کد پرسنلی، نام و نام خانوادگی الزامی است`);
      continue;
    }
    const dup = await db.select().from(personnel).where((await import("drizzle-orm")).eq(personnel.personnelCode, code)).limit(1);
    if (dup.length) {
      errors.push(`ردیف ${i + 2}: کد پرسنلی «${code}» تکراری است`);
      continue;
    }
    const unitName = String(r["واحد"] || "").trim();
    const groupName = String(r["گروه شغلی"] || "").trim();
    const unitId = allUnits.find((u) => u.name === unitName)?.id || null;
    const jobGroupId = allGroups.find((g) => g.name === groupName)?.id || null;
    await db.insert(personnel).values({
      personnelCode: code,
      firstName,
      lastName,
      phone: String(r["تلفن"] || ""),
      unitId,
      jobGroupId,
      employmentType: String(r["نوع استخدام"] || "رسمی"),
      requiredHoursMonthly: Number(r["ساعات موظفی ماهانه"] || 176),
    });
    created++;
  }

  return Response.json({ created, errors });
}

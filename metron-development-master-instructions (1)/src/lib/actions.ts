"use server";
import { db } from "@/db";
import { users, hospitals, units, jobGroups, skills, personnel, shiftTypes, holidays, rules, planningPeriods, staffingNeeds, assignments, requests, auditLogs, notifications, settings } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { redirect } from "next/navigation";
import {
  appendFallbackSession,
  createSession,
  destroySession,
  getFallbackSessionToken,
  hashPassword,
  verifyPassword,
  requireUser,
  canManage,
  canApprove,
} from "./auth";
import { buildShiftInterval, shiftDurationMinutes } from "./jalali";
import { validateAssignment, generateSchedule } from "./engine";

async function redirectWithSession(path: string): Promise<never> {
  const fallbackToken = await getFallbackSessionToken();
  redirect(appendFallbackSession(path, fallbackToken));
}

async function audit(userId: number, action: string, entity: string, entityId: number, before: unknown, after: unknown, reason?: string) {
  await db.insert(auditLogs).values({ userId, action, entity, entityId, before: before as never, after: after as never, reason });
}

async function notify(userId: number | null, title: string, message: string) {
  await db.insert(notifications).values({ userId, title, message });
}

// ---------- Auth ----------
export async function loginAction(formData: FormData) {
  const username = String(formData.get("username") || "").trim();
  const password = String(formData.get("password") || "");
  const rows = await db.select().from(users).where(eq(users.username, username)).limit(1);
  const u = rows[0];
  if (!u || !u.isActive || !(await verifyPassword(password, u.passwordHash))) {
    redirect("/login?error=invalid");
  }
  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, u.id));
  await createSession(u.id);
  redirect("/");
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}

// ---------- Users ----------
export async function createUserAction(formData: FormData) {
  const me = await requireUser();
  if (!canManage(me.role)) throw new Error("دسترسی ندارید");
  const username = String(formData.get("username") || "").trim();
  const password = String(formData.get("password") || "");
  const fullName = String(formData.get("fullName") || "").trim();
  const role = String(formData.get("role") || "staff");
  if (!username || !password || !fullName) throw new Error("فیلدهای الزامی را کامل کنید");
  const hash = await hashPassword(password);
  const [row] = await db.insert(users).values({ username, passwordHash: hash, fullName, role }).returning();
  await audit(me.id, "create", "user", row.id, null, { username, role });
  await redirectWithSession("/settings");
}

export async function toggleUserAction(id: number) {
  const me = await requireUser();
  if (!canManage(me.role)) throw new Error("دسترسی ندارید");
  const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
  const before = rows[0];
  await db.update(users).set({ isActive: !before.isActive }).where(eq(users.id, id));
  await audit(me.id, "toggle", "user", id, before, { isActive: !before.isActive });
  await redirectWithSession("/settings");
}

// ---------- Hospitals / Units ----------
export async function createHospitalAction(formData: FormData) {
  const me = await requireUser();
  if (!canManage(me.role)) throw new Error("دسترسی ندارید");
  const name = String(formData.get("name") || "").trim();
  const code = String(formData.get("code") || "").trim();
  const address = String(formData.get("address") || "");
  const phone = String(formData.get("phone") || "");
  if (!name || !code) throw new Error("نام و کد الزامی است");
  const [row] = await db.insert(hospitals).values({ name, code, address, phone }).returning();
  await audit(me.id, "create", "hospital", row.id, null, { name, code });
  await redirectWithSession("/units");
}

export async function createUnitAction(formData: FormData) {
  const me = await requireUser();
  if (!canManage(me.role)) throw new Error("دسترسی ندارید");
  const hospitalId = Number(formData.get("hospitalId"));
  const name = String(formData.get("name") || "").trim();
  const code = String(formData.get("code") || "").trim();
  const managerName = String(formData.get("managerName") || "");
  const minStaff = Number(formData.get("minStaff") || 1);
  const maxStaff = Number(formData.get("maxStaff") || 20);
  if (!name || !code || !hospitalId) throw new Error("فیلدهای الزامی را کامل کنید");
  const [row] = await db.insert(units).values({ hospitalId, name, code, managerName, minStaff, maxStaff }).returning();
  await audit(me.id, "create", "unit", row.id, null, { name, code });
  await redirectWithSession("/units");
}

export async function toggleUnitAction(id: number) {
  const me = await requireUser();
  if (!canManage(me.role)) throw new Error("دسترسی ندارید");
  const rows = await db.select().from(units).where(eq(units.id, id)).limit(1);
  await db.update(units).set({ isActive: !rows[0].isActive }).where(eq(units.id, id));
  await redirectWithSession("/units");
}

// ---------- Personnel ----------
export async function createPersonnelAction(formData: FormData) {
  const me = await requireUser();
  if (!canManage(me.role)) throw new Error("دسترسی ندارید");
  const personnelCode = String(formData.get("personnelCode") || "").trim();
  const firstName = String(formData.get("firstName") || "").trim();
  const lastName = String(formData.get("lastName") || "").trim();
  const phone = String(formData.get("phone") || "");
  const emergencyPhone = String(formData.get("emergencyPhone") || "");
  const jobGroupId = formData.get("jobGroupId") ? Number(formData.get("jobGroupId")) : null;
  const unitId = formData.get("unitId") ? Number(formData.get("unitId")) : null;
  const employmentType = String(formData.get("employmentType") || "رسمی");
  const requiredHoursMonthly = Number(formData.get("requiredHoursMonthly") || 176);
  const maxConsecutiveShifts = Number(formData.get("maxConsecutiveShifts") || 5);
  const minRestHours = Number(formData.get("minRestHours") || 11);
  const maxNightPerMonth = Number(formData.get("maxNightPerMonth") || 10);
  const allowedShiftTypeIds = formData.getAll("allowedShiftTypeIds").map(Number);
  const skillIds = formData.getAll("skillIds").map(Number);
  if (!personnelCode || !firstName || !lastName) throw new Error("کد پرسنلی و نام الزامی است");
  const dup = await db.select().from(personnel).where(eq(personnel.personnelCode, personnelCode)).limit(1);
  if (dup.length) throw new Error("کد پرسنلی تکراری است");
  const [row] = await db.insert(personnel).values({
    personnelCode, firstName, lastName, phone, emergencyPhone, jobGroupId, unitId, employmentType,
    requiredHoursMonthly, maxConsecutiveShifts, minRestHours, maxNightPerMonth, allowedShiftTypeIds, skillIds,
  }).returning();
  await audit(me.id, "create", "personnel", row.id, null, { personnelCode });
  await redirectWithSession("/personnel");
}

export async function updatePersonnelAction(formData: FormData) {
  const me = await requireUser();
  if (!canManage(me.role)) throw new Error("دسترسی ندارید");
  const id = Number(formData.get("id"));
  const firstName = String(formData.get("firstName") || "").trim();
  const lastName = String(formData.get("lastName") || "").trim();
  const phone = String(formData.get("phone") || "");
  const unitId = formData.get("unitId") ? Number(formData.get("unitId")) : null;
  const jobGroupId = formData.get("jobGroupId") ? Number(formData.get("jobGroupId")) : null;
  const status = String(formData.get("status") || "active");
  const requiredHoursMonthly = Number(formData.get("requiredHoursMonthly") || 176);
  const maxConsecutiveShifts = Number(formData.get("maxConsecutiveShifts") || 5);
  const minRestHours = Number(formData.get("minRestHours") || 11);
  const maxNightPerMonth = Number(formData.get("maxNightPerMonth") || 10);
  const allowedShiftTypeIds = formData.getAll("allowedShiftTypeIds").map(Number);
  const skillIds = formData.getAll("skillIds").map(Number);
  const before = (await db.select().from(personnel).where(eq(personnel.id, id)).limit(1))[0];
  await db.update(personnel).set({ firstName, lastName, phone, unitId, jobGroupId, status, requiredHoursMonthly, maxConsecutiveShifts, minRestHours, maxNightPerMonth, allowedShiftTypeIds, skillIds }).where(eq(personnel.id, id));
  await audit(me.id, "update", "personnel", id, before, { firstName, lastName, status });
  await redirectWithSession("/personnel");
}

export async function createJobGroupAction(formData: FormData) {
  const me = await requireUser();
  if (!canManage(me.role)) throw new Error("دسترسی ندارید");
  const name = String(formData.get("name") || "").trim();
  const code = String(formData.get("code") || "").trim();
  if (!name || !code) throw new Error("نام و کد الزامی است");
  await db.insert(jobGroups).values({ name, code });
  await redirectWithSession("/personnel");
}

export async function createSkillAction(formData: FormData) {
  const me = await requireUser();
  if (!canManage(me.role)) throw new Error("دسترسی ندارید");
  const name = String(formData.get("name") || "").trim();
  const code = String(formData.get("code") || "").trim();
  if (!name || !code) throw new Error("نام و کد الزامی است");
  await db.insert(skills).values({ name, code });
  await redirectWithSession("/personnel");
}

// ---------- Shift Types ----------
export async function createShiftTypeAction(formData: FormData) {
  const me = await requireUser();
  if (!canManage(me.role)) throw new Error("دسترسی ندارید");
  const name = String(formData.get("name") || "").trim();
  const code = String(formData.get("code") || "").trim();
  const startTime = String(formData.get("startTime") || "07:00");
  const endTime = String(formData.get("endTime") || "15:00");
  const type = String(formData.get("type") || "morning");
  const color = String(formData.get("color") || "#3b82f6");
  const weight = Number(formData.get("weight") || 1);
  const restMinutes = Number(formData.get("restMinutes") || 30);
  if (!name || !code) throw new Error("نام و کد الزامی است");
  const durationMinutes = shiftDurationMinutes(startTime, endTime);
  await db.insert(shiftTypes).values({ name, code, startTime, endTime, durationMinutes, restMinutes, type, color, weight });
  await audit(me.id, "create", "shift_type", 0, null, { name, code });
  await redirectWithSession("/shifts");
}

export async function toggleShiftTypeAction(id: number) {
  const me = await requireUser();
  if (!canManage(me.role)) throw new Error("دسترسی ندارید");
  const rows = await db.select().from(shiftTypes).where(eq(shiftTypes.id, id)).limit(1);
  await db.update(shiftTypes).set({ isActive: !rows[0].isActive }).where(eq(shiftTypes.id, id));
  await redirectWithSession("/shifts");
}

// ---------- Holidays / Rules ----------
export async function createHolidayAction(formData: FormData) {
  const me = await requireUser();
  if (!canManage(me.role)) throw new Error("دسترسی ندارید");
  const date = String(formData.get("date") || "");
  const title = String(formData.get("title") || "").trim();
  const isOfficial = formData.get("isOfficial") === "on";
  if (!date || !title) throw new Error("تاریخ و عنوان الزامی است");
  await db.insert(holidays).values({ date, title, isOfficial });
  await redirectWithSession("/settings");
}

export async function createRuleAction(formData: FormData) {
  const me = await requireUser();
  if (!canManage(me.role)) throw new Error("دسترسی ندارید");
  const title = String(formData.get("title") || "").trim();
  const description = String(formData.get("description") || "");
  const scope = String(formData.get("scope") || "hospital");
  const type = String(formData.get("type") || "max_consecutive");
  const severity = String(formData.get("severity") || "mandatory");
  const priority = Number(formData.get("priority") || 1);
  if (!title) throw new Error("عنوان الزامی است");
  await db.insert(rules).values({ title, description, scope, type, severity, priority });
  await redirectWithSession("/settings");
}

export async function toggleRuleAction(id: number) {
  const me = await requireUser();
  if (!canManage(me.role)) throw new Error("دسترسی ندارید");
  const rows = await db.select().from(rules).where(eq(rules.id, id)).limit(1);
  await db.update(rules).set({ isActive: !rows[0].isActive }).where(eq(rules.id, id));
  await redirectWithSession("/settings");
}

// ---------- Planning Periods ----------
export async function createPeriodAction(formData: FormData) {
  const me = await requireUser();
  if (!canManage(me.role)) throw new Error("دسترسی ندارید");
  const title = String(formData.get("title") || "").trim();
  const hospitalId = Number(formData.get("hospitalId"));
  const unitId = formData.get("unitId") ? Number(formData.get("unitId")) : null;
  const startDate = String(formData.get("startDate") || "");
  const endDate = String(formData.get("endDate") || "");
  if (!title || !startDate || !endDate) throw new Error("فیلدهای الزامی را کامل کنید");
  const [row] = await db.insert(planningPeriods).values({ title, hospitalId, unitId, startDate, endDate, createdBy: me.id }).returning();
  await audit(me.id, "create", "period", row.id, null, { title });
  await redirectWithSession("/schedule");
}

export async function updatePeriodStatusAction(id: number, status: string) {
  const me = await requireUser();
  if (!canManage(me.role)) throw new Error("دسترسی ندارید");
  const before = (await db.select().from(planningPeriods).where(eq(planningPeriods.id, id)).limit(1))[0];
  await db.update(planningPeriods).set({ status, version: before.version + 1 }).where(eq(planningPeriods.id, id));
  await audit(me.id, "status", "period", id, before, { status });
  await notify(null, "تغییر وضعیت برنامه", `برنامه «${before.title}» به وضعیت «${status}» تغییر کرد`);
  await redirectWithSession("/schedule");
}

export async function generateAction(periodId: number, unitId: number) {
  const me = await requireUser();
  if (!canManage(me.role)) throw new Error("دسترسی ندارید");
  const result = await generateSchedule(periodId, unitId);
  await audit(me.id, "generate", "period", periodId, null, result);
  await redirectWithSession(`/schedule?period=${periodId}&generated=${result.created}&shortages=${result.shortages.length}`);
}

// ---------- Staffing Needs ----------
export async function saveNeedAction(formData: FormData) {
  const me = await requireUser();
  if (!canManage(me.role)) throw new Error("دسترسی ندارید");
  const unitId = Number(formData.get("unitId"));
  const shiftTypeId = Number(formData.get("shiftTypeId"));
  const date = String(formData.get("date") || "");
  const minCount = Number(formData.get("minCount") || 1);
  const targetCount = Number(formData.get("targetCount") || minCount);
  if (!date) throw new Error("تاریخ الزامی است");
  const existing = await db.select().from(staffingNeeds).where(and(eq(staffingNeeds.unitId, unitId), eq(staffingNeeds.shiftTypeId, shiftTypeId), eq(staffingNeeds.date, date))).limit(1);
  if (existing.length) {
    await db.update(staffingNeeds).set({ minCount, targetCount }).where(eq(staffingNeeds.id, existing[0].id));
  } else {
    await db.insert(staffingNeeds).values({ unitId, shiftTypeId, date, minCount, targetCount });
  }
  await redirectWithSession("/schedule");
}

// ---------- Assignments ----------
export async function addAssignmentAction(formData: FormData) {
  const me = await requireUser();
  if (!canManage(me.role)) throw new Error("دسترسی ندارید");
  const periodId = Number(formData.get("periodId"));
  const personnelId = Number(formData.get("personnelId"));
  const unitId = Number(formData.get("unitId"));
  const shiftTypeId = Number(formData.get("shiftTypeId"));
  const date = String(formData.get("date") || "");
  const notes = String(formData.get("notes") || "");
  const force = formData.get("force") === "on";
  const period = (await db.select().from(planningPeriods).where(eq(planningPeriods.id, periodId)).limit(1))[0];
  if (period.status === "published" || period.status === "locked") throw new Error("برنامه منتشر/قفل‌شده قابل ویرایش نیست");
  const conflicts = await validateAssignment({ personnelId, unitId, shiftTypeId, date, periodId });
  const mandatory = conflicts.filter((c) => c.severity === "mandatory");
  if (mandatory.length && !force) throw new Error(mandatory.map((c) => c.message).join("؛ "));
  const shift = (await db.select().from(shiftTypes).where(eq(shiftTypes.id, shiftTypeId)).limit(1))[0];
  const { startAt, endAt } = buildShiftInterval(date, shift.startTime, shift.endTime);
  const [row] = await db.insert(assignments).values({ periodId, personnelId, unitId, shiftTypeId, date, startAt, endAt, notes, createdBy: me.id }).returning();
  await audit(me.id, force ? "create_force" : "create", "assignment", row.id, null, { personnelId, date, shiftTypeId }, force ? "استثنا با مجوز" : undefined);
  await redirectWithSession(`/schedule?period=${periodId}`);
}

export async function deleteAssignmentAction(id: number, periodId: number) {
  const me = await requireUser();
  if (!canManage(me.role)) throw new Error("دسترسی ندارید");
  const period = (await db.select().from(planningPeriods).where(eq(planningPeriods.id, periodId)).limit(1))[0];
  if (period.status === "published" || period.status === "locked") throw new Error("برنامه منتشر/قفل‌شده قابل ویرایش نیست");
  const before = (await db.select().from(assignments).where(eq(assignments.id, id)).limit(1))[0];
  await db.delete(assignments).where(eq(assignments.id, id));
  await audit(me.id, "delete", "assignment", id, before, null);
  await redirectWithSession(`/schedule?period=${periodId}`);
}

// ---------- Requests ----------
export async function createRequestAction(formData: FormData) {
  const me = await requireUser();
  const personnelId = me.personnelId || Number(formData.get("personnelId") || 0);
  const type = String(formData.get("type") || "leave");
  const title = String(formData.get("title") || "").trim();
  const description = String(formData.get("description") || "");
  const startDate = String(formData.get("startDate") || "") || null;
  const endDate = String(formData.get("endDate") || "") || null;
  const targetDate = String(formData.get("targetDate") || "") || null;
  const replacementPersonnelId = formData.get("replacementPersonnelId") ? Number(formData.get("replacementPersonnelId")) : null;
  if (!personnelId || !title) throw new Error("عنوان و پرسنل الزامی است");
  const [row] = await db.insert(requests).values({ personnelId, type, title, description, startDate, endDate, targetDate, replacementPersonnelId }).returning();
  await audit(me.id, "create", "request", row.id, null, { type, title });
  await notify(null, "درخواست جدید", `درخواست «${title}» ثبت شد`);
  await redirectWithSession("/requests");
}

export async function reviewRequestAction(id: number, status: string, note: string) {
  const me = await requireUser();
  if (!canApprove(me.role)) throw new Error("دسترسی ندارید");
  const before = (await db.select().from(requests).where(eq(requests.id, id)).limit(1))[0];
  await db.update(requests).set({ status, reviewerId: me.id, reviewNote: note }).where(eq(requests.id, id));
  await audit(me.id, "review", "request", id, before, { status, note });
  await notify(before.personnelId ? null : null, "تغییر وضعیت درخواست", `درخواست «${before.title}» ${status === "approved" ? "تأیید" : "رد"} شد`);
  await redirectWithSession("/requests");
}

// ---------- Settings ----------
export async function saveSettingAction(formData: FormData) {
  const me = await requireUser();
  if (!canManage(me.role)) throw new Error("دسترسی ندارید");
  const key = String(formData.get("key") || "");
  const value = String(formData.get("value") || "");
  if (!key) throw new Error("کلید الزامی است");
  await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
  await redirectWithSession("/settings");
}

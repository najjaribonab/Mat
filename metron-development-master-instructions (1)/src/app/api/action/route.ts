import { NextResponse } from "next/server";
import { db } from "@/db";
import {
  users,
  roles,
  hospitals,
  units,
  jobGroups,
  skills,
  personnel,
  personnelTransfers,
  shiftTypes,
  holidays,
  rules,
  planningPeriods,
  staffingNeeds,
  assignments,
  requests,
  shiftProposals,
  messages,
  attendanceRecords,
  userSessions,
  auditLogs,
  notifications,
  settings,
  type ShiftProposalEntry,
} from "@/db/schema";
import { and, eq, gte, isNull, lte, ne } from "drizzle-orm";
import {
  canAccessUnit,
  ensureDefaultRoles,
  getSessionContext,
  getUserUnitScope,
  hasPermission,
  hashPassword,
  verifyPassword,
} from "@/lib/auth";
import {
  ALL_PERMISSIONS,
  resolveChatCapabilities,
  type PermissionKey,
} from "@/lib/permissions";
import {
  FA_MONTHS,
  buildShiftInterval,
  dateOnlyToJalali,
  eachDay,
  formatJalali,
  jalaliMonthRange,
  shiftDurationMinutes,
  toDateOnly,
  toFaDigits,
} from "@/lib/jalali";
import { generateSchedule, validateAssignment } from "@/lib/engine";
import { getExternalAssignmentsForStaff } from "@/lib/schedule-queries";
import { getUnitProposalsForMonth } from "@/lib/nurse-queries";
import { getShiftPolicy, saveShiftPolicy } from "@/lib/shift-policy";
import { DEFAULT_SHIFT_POLICY } from "@/lib/shift-policy-shared";
import { todayTehranDateOnly } from "@/lib/jalali";

export const dynamic = "force-dynamic";

type Payload = Record<string, unknown>;

function str(v: unknown, fallback = ""): string {
  if (v === null || v === undefined) return fallback;
  return String(v).trim();
}

function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function optNum(v: unknown): number | null {
  if (v === null || v === undefined || String(v).trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function numArray(v: unknown): number[] {
  if (Array.isArray(v)) return v.map(Number).filter(Number.isFinite);
  if (v !== null && v !== undefined && String(v).trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? [n] : [];
  }
  return [];
}

function strArray(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  if (typeof v === "string" && v.trim()) return [v.trim()];
  return [];
}

function bool(v: unknown): boolean {
  return v === true || v === "true" || v === "on" || v === "1" || v === 1;
}

async function audit(
  userId: number,
  action: string,
  entity: string,
  entityId: number,
  before: unknown,
  after: unknown,
  reason?: string
) {
  await db.insert(auditLogs).values({
    userId,
    action,
    entity,
    entityId,
    before: before as never,
    after: after as never,
    reason,
  });
}

async function notify(userId: number | null, title: string, message: string) {
  await db.insert(notifications).values({ userId, title, message });
}

function errJson(error: string, status = 400) {
  return NextResponse.json(
    { ok: false, error },
    { status, headers: { "Cache-Control": "private, no-store" } }
  );
}

function okJson(data: Record<string, unknown> = {}) {
  return NextResponse.json(
    { ok: true, ...data },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

const VALID_CHAT_ACCESS = new Set(["inherit", "enabled", "read_only", "disabled"]);

export async function POST(req: Request) {
  try {
    const sessionCtx = await getSessionContext(req);
    const me = sessionCtx.user;
    if (!me) return errJson("نشست کاربری معتبر نیست؛ لطفاً دوباره وارد شوید", 401);

    const body = (await req.json().catch(() => null)) as {
      action?: string;
      payload?: Payload;
    } | null;
    const action = str(body?.action);
    const p: Payload = body?.payload || {};

    if (!action) return errJson("عملیات مشخص نشده است", 400);

    switch (action) {
      // ==================== USERS ====================
      case "user.create": {
        if (!hasPermission(me, "users.manage"))
          return errJson("شما مجوز ایجاد کاربر را ندارید", 403);
        await ensureDefaultRoles();
        const username = str(p.username);
        const password = String(p.password ?? "");
        const fullName = str(p.fullName);
        const phone = str(p.phone) || null;
        const role = str(p.role, "staff");
        const rawChatAccess = str(p.chatAccess, "inherit");
        const chatAccess = VALID_CHAT_ACCESS.has(rawChatAccess) ? rawChatAccess : "inherit";
        const hospitalId = optNum(p.hospitalId);
        const unitId = optNum(p.unitId);
        const personnelId = optNum(p.personnelId);

        if (!username || !password || !fullName)
          return errJson("نام کاربری، رمز عبور و نام کامل الزامی است");
        if (username.length < 3)
          return errJson("نام کاربری باید حداقل ۳ کاراکتر باشد");
        if (password.length < 6)
          return errJson("رمز عبور باید حداقل ۶ کاراکتر باشد");

        const dup = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.username, username))
          .limit(1);
        if (dup.length > 0) return errJson("این نام کاربری قبلاً ثبت شده است", 409);

        const roleRow = await db
          .select({ code: roles.code })
          .from(roles)
          .where(eq(roles.code, role))
          .limit(1);
        if (roleRow.length === 0) return errJson("گروه دسترسی (نقش) انتخاب‌شده معتبر نیست");

        const passwordHash = await hashPassword(password);
        const [row] = await db
          .insert(users)
          .values({
            username,
            passwordHash,
            fullName,
            phone,
            role,
            chatAccess,
            hospitalId,
            unitId,
            personnelId,
          })
          .returning();

        await audit(me.id, "create", "user", row.id, null, {
          username,
          fullName,
          role,
          chatAccess,
          hospitalId,
          unitId,
        });
        return okJson({
          message: `کاربر «${fullName}» با موفقیت ایجاد شد`,
          redirectTo: "/settings",
          id: row.id,
          user: {
            id: row.id,
            username: row.username,
            fullName: row.fullName,
            phone: row.phone,
            role: row.role,
            chatAccess: row.chatAccess,
            hospitalId: row.hospitalId,
            unitId: row.unitId,
            personnelId: row.personnelId,
            isActive: row.isActive,
            lastLoginAt: row.lastLoginAt ? row.lastLoginAt.toISOString() : null,
          },
        });
      }

      case "user.update": {
        if (!hasPermission(me, "users.manage"))
          return errJson("شما مجوز ویرایش کاربران را ندارید", 403);
        await ensureDefaultRoles();
        const id = num(p.id);
        const fullName = str(p.fullName);
        const phone = p.phone !== undefined ? str(p.phone) || null : undefined;
        const role = str(p.role);
        const rawChatAccess = p.chatAccess !== undefined ? str(p.chatAccess) : undefined;
        const chatAccess =
          rawChatAccess && VALID_CHAT_ACCESS.has(rawChatAccess) ? rawChatAccess : undefined;
        const hospitalId = optNum(p.hospitalId);
        const unitId = optNum(p.unitId);
        const personnelId = optNum(p.personnelId);
        const newPassword = String(p.newPassword ?? "");

        if (!id || !fullName || !role)
          return errJson("اطلاعات کاربر ناقص است");

        const existingRows = await db.select().from(users).where(eq(users.id, id)).limit(1);
        const before = existingRows[0];
        if (!before) return errJson("کاربر یافت نشد", 404);

        if (before.id === me.id && before.role === "admin" && role !== "admin") {
          return errJson("نمی‌توانید نقش مدیر کل حساب خودتان را تغییر دهید");
        }

        const roleRow = await db
          .select({ code: roles.code })
          .from(roles)
          .where(eq(roles.code, role))
          .limit(1);
        if (roleRow.length === 0) return errJson("گروه دسترسی انتخاب‌شده معتبر نیست");

        const nextChatAccess = chatAccess ?? before.chatAccess ?? "inherit";
        const nextPhone = phone !== undefined ? phone : before.phone;

        const patch: Partial<typeof users.$inferInsert> = {
          fullName,
          phone: nextPhone,
          role,
          chatAccess: nextChatAccess,
          hospitalId,
          unitId,
          personnelId,
        };
        if (newPassword) {
          if (newPassword.length < 6)
            return errJson("رمز عبور جدید باید حداقل ۶ کاراکتر باشد");
          patch.passwordHash = await hashPassword(newPassword);
        }

        await db.update(users).set(patch).where(eq(users.id, id));
        await audit(
          me.id,
          "update",
          "user",
          id,
          {
            fullName: before.fullName,
            role: before.role,
            chatAccess: before.chatAccess,
            unitId: before.unitId,
          },
          {
            fullName,
            role,
            chatAccess: nextChatAccess,
            hospitalId,
            unitId,
            passwordChanged: Boolean(newPassword),
          }
        );
        return okJson({
          message: `اطلاعات کاربر «${fullName}» به‌روزرسانی شد`,
          redirectTo: "/settings",
          user: {
            id: before.id,
            username: before.username,
            fullName,
            phone: nextPhone,
            role,
            chatAccess: nextChatAccess,
            hospitalId,
            unitId,
            personnelId,
            isActive: before.isActive,
            lastLoginAt: before.lastLoginAt ? before.lastLoginAt.toISOString() : null,
          },
        });
      }

      case "user.toggle": {
        if (!hasPermission(me, "users.manage"))
          return errJson("شما مجوز تغییر وضعیت کاربر را ندارید", 403);
        const id = num(p.id);
        if (id === me.id) return errJson("نمی‌توانید حساب کاربری خودتان را غیرفعال کنید");
        const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
        const before = rows[0];
        if (!before) return errJson("کاربر یافت نشد", 404);
        const nextActive = !before.isActive;
        await db.update(users).set({ isActive: nextActive }).where(eq(users.id, id));
        await audit(me.id, "toggle", "user", id, { isActive: before.isActive }, { isActive: nextActive });
        return okJson({
          message: nextActive ? "حساب کاربر فعال شد" : "حساب کاربر غیرفعال شد",
          redirectTo: "/settings",
          id,
          isActive: nextActive,
        });
      }

      // ==================== ROLES & PERMISSIONS ====================
      case "role.create": {
        if (!hasPermission(me, "roles.manage"))
          return errJson("شما مجوز تعریف گروه دسترسی را ندارید", 403);
        await ensureDefaultRoles();
        const name = str(p.name);
        const rawCode = str(p.code)
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, "_");
        const description = str(p.description);
        const rawPerms = strArray(p.permissions);
        const validSet = new Set<string>(ALL_PERMISSIONS);
        const permissions = rawPerms.filter((perm) => validSet.has(perm));

        if (!name) return errJson("نام فارسی گروه دسترسی الزامی است");
        const code = rawCode || `role_${Date.now().toString(36)}`;

        const dup = await db
          .select({ id: roles.id })
          .from(roles)
          .where(eq(roles.code, code))
          .limit(1);
        if (dup.length > 0) return errJson("کد این گروه دسترسی تکراری است", 409);

        const [row] = await db
          .insert(roles)
          .values({
            code,
            name,
            description: description || null,
            permissions: permissions.length > 0 ? permissions : ["dashboard.view"],
            isSystem: false,
          })
          .returning();

        await audit(me.id, "create", "role", row.id, null, { code, name, permissions });
        return okJson({
          message: `گروه دسترسی «${name}» ایجاد شد`,
          redirectTo: "/settings",
          id: row.id,
          role: {
            id: row.id,
            code: row.code,
            name: row.name,
            description: row.description,
            permissions: Array.isArray(row.permissions) ? row.permissions : [],
            isSystem: row.isSystem,
          },
        });
      }

      case "role.updatePermissions": {
        if (!hasPermission(me, "roles.manage"))
          return errJson("شما مجوز تغییر دسترسی گروه‌ها را ندارید", 403);
        await ensureDefaultRoles();
        const code = str(p.code);
        const name = str(p.name);
        const description = str(p.description);
        const rawPerms = strArray(p.permissions);
        const validSet = new Set<string>(ALL_PERMISSIONS);
        let permissions = Array.from(new Set(rawPerms.filter((perm) => validSet.has(perm))));

        const rows = await db.select().from(roles).where(eq(roles.code, code)).limit(1);
        const before = rows[0];
        if (!before) return errJson("گروه دسترسی یافت نشد", 404);

        if (code === "admin") {
          permissions = [...ALL_PERMISSIONS];
        }

        await db
          .update(roles)
          .set({
            name: name || before.name,
            description: description || before.description,
            permissions,
          })
          .where(eq(roles.id, before.id));

        await audit(
          me.id,
          "update_permissions",
          "role",
          before.id,
          { permissions: before.permissions },
          { permissions }
        );
        return okJson({
          message: `سطح دسترسی گروه «${name || before.name}» با موفقیت ذخیره شد`,
          redirectTo: "/settings",
          role: {
            id: before.id,
            code: before.code,
            name: name || before.name,
            description: description || before.description,
            permissions,
            isSystem: before.isSystem,
          },
        });
      }

      case "role.delete": {
        if (!hasPermission(me, "roles.manage"))
          return errJson("شما مجوز حذف گروه دسترسی را ندارید", 403);
        const code = str(p.code);
        const rows = await db.select().from(roles).where(eq(roles.code, code)).limit(1);
        const target = rows[0];
        if (!target) return errJson("گروه دسترسی یافت نشد", 404);
        if (target.isSystem) return errJson("گروه‌های پیش‌فرض سامانه قابل حذف نیستند");

        const assigned = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.role, code))
          .limit(1);
        if (assigned.length > 0)
          return errJson("ابتدا نقش کاربرانی که عضو این گروه هستند را تغییر دهید");

        await db.delete(roles).where(eq(roles.id, target.id));
        await audit(me.id, "delete", "role", target.id, target, null);
        return okJson({
          message: `گروه «${target.name}» حذف شد`,
          redirectTo: "/settings",
        });
      }

      // ==================== HOSPITALS & UNITS ====================
      case "hospital.create": {
        if (!hasPermission(me, "units.manage"))
          return errJson("شما مجوز ثبت بیمارستان را ندارید", 403);
        const name = str(p.name);
        const code = str(p.code);
        const address = str(p.address);
        const phone = str(p.phone);
        if (!name || !code) return errJson("نام و کد بیمارستان الزامی است");
        const dup = await db
          .select({ id: hospitals.id })
          .from(hospitals)
          .where(eq(hospitals.code, code))
          .limit(1);
        if (dup.length > 0) return errJson("کد بیمارستان تکراری است", 409);

        const [row] = await db
          .insert(hospitals)
          .values({ name, code, address, phone })
          .returning();
        await audit(me.id, "create", "hospital", row.id, null, { name, code });
        return okJson({ message: `بیمارستان «${name}» ثبت شد`, redirectTo: "/units" });
      }

      case "unit.create": {
        if (!hasPermission(me, "units.manage"))
          return errJson("شما مجوز ثبت واحد را ندارید", 403);
        const hospitalId = num(p.hospitalId);
        const name = str(p.name);
        const code = str(p.code);
        const managerName = str(p.managerName);
        const minStaff = num(p.minStaff, 1);
        const maxStaff = num(p.maxStaff, 20);
        const hardshipReductionHours = Math.min(2, Math.max(0, num(p.hardshipReductionHours, 1)));
        const isSpecialWard = bool(p.isSpecialWard);
        if (!hospitalId || !name || !code)
          return errJson("بیمارستان، نام واحد و کد واحد الزامی است");
        const [row] = await db
          .insert(units)
          .values({
            hospitalId,
            name,
            code,
            managerName,
            minStaff,
            maxStaff,
            hardshipReductionHours,
            isSpecialWard,
          })
          .returning();
        await audit(me.id, "create", "unit", row.id, null, {
          name,
          code,
          hardshipReductionHours,
          isSpecialWard,
        });
        return okJson({ message: `واحد «${name}» ثبت شد`, redirectTo: "/units" });
      }

      case "unit.updatePolicy": {
        if (!hasPermission(me, "units.manage") && !hasPermission(me, "settings.manage"))
          return errJson("شما مجوز ویرایش ضوابط واحد را ندارید", 403);
        const id = num(p.id);
        const before = (await db.select().from(units).where(eq(units.id, id)).limit(1))[0];
        if (!before) return errJson("واحد یافت نشد", 404);
        const hardshipReductionHours = Math.min(
          2,
          Math.max(0, num(p.hardshipReductionHours, before.hardshipReductionHours))
        );
        const isSpecialWard =
          p.isSpecialWard !== undefined ? bool(p.isSpecialWard) : before.isSpecialWard;
        await db
          .update(units)
          .set({ hardshipReductionHours, isSpecialWard })
          .where(eq(units.id, id));
        await audit(
          me.id,
          "update",
          "unit",
          id,
          {
            hardshipReductionHours: before.hardshipReductionHours,
            isSpecialWard: before.isSpecialWard,
          },
          { hardshipReductionHours, isSpecialWard }
        );
        return okJson({
          message: `ضوابط بهره‌وری واحد «${before.name}» ذخیره شد`,
          redirectTo: "/units",
        });
      }

      case "unit.toggle": {
        if (!hasPermission(me, "units.manage"))
          return errJson("شما مجوز تغییر وضعیت واحد را ندارید", 403);
        const id = num(p.id);
        const rows = await db.select().from(units).where(eq(units.id, id)).limit(1);
        if (!rows[0]) return errJson("واحد یافت نشد", 404);
        await db.update(units).set({ isActive: !rows[0].isActive }).where(eq(units.id, id));
        await audit(me.id, "toggle", "unit", id, { isActive: rows[0].isActive }, { isActive: !rows[0].isActive });
        return okJson({ message: "وضعیت واحد تغییر کرد", redirectTo: "/units" });
      }

      // ==================== PERSONNEL (HR / کارگزینی) ====================
      case "personnel.create": {
        if (!hasPermission(me, "personnel.manage"))
          return errJson("ثبت مشخصات و اضافه کردن پرسنل فقط از طریق کارتابل کارگزینی مجاز است", 403);
        const unitScope = getUserUnitScope(me);
        if (unitScope.missingUnit)
          return errJson("واحد شما در حساب کاربری مشخص نشده است", 403);
        const personnelCode = str(p.personnelCode);
        const firstName = str(p.firstName);
        const lastName = str(p.lastName);
        const nationalCode = str(p.nationalCode) || null;
        const specialty = str(p.specialty) || null;
        const phone = str(p.phone);
        const emergencyPhone = str(p.emergencyPhone);
        const jobGroupId = optNum(p.jobGroupId);
        const requestedUnitId = optNum(p.unitId);
        const unitId = unitScope.restricted ? unitScope.unitId : requestedUnitId;
        if (unitScope.restricted && requestedUnitId && requestedUnitId !== unitScope.unitId) {
          return errJson("شما فقط مجاز به ثبت پرسنل در بخش خودتان هستید", 403);
        }
        const employmentType = str(p.employmentType, "رسمی");
        const hireDate = str(p.hireDate) || null;
        const requiredHoursMonthly = num(p.requiredHoursMonthly, 176);
        const maxConsecutiveShifts = num(p.maxConsecutiveShifts, 5);
        const minRestHours = num(p.minRestHours, 11);
        const maxNightPerMonth = num(p.maxNightPerMonth, 10);
        const yearsOfService = Math.max(0, Math.min(50, num(p.yearsOfService, 0)));
        const hardshipReductionHours = Math.max(0, Math.min(2, num(p.hardshipReductionHours, 1)));
        const isRotatingShift = p.isRotatingShift === undefined ? true : bool(p.isRotatingShift);
        const nursingPassHoursMonthly = Math.max(0, Math.min(60, num(p.nursingPassHoursMonthly, 0)));
        const productivityLawEnabled =
          p.productivityLawEnabled === undefined ? true : bool(p.productivityLawEnabled);
        const overtimeConsent = p.overtimeConsent === undefined ? true : bool(p.overtimeConsent);
        const allowedShiftTypeIds = numArray(p.allowedShiftTypeIds);
        const skillIds = numArray(p.skillIds);
        const notes = str(p.notes) || null;

        if (!personnelCode || !firstName || !lastName)
          return errJson("کد پرسنلی، نام و نام خانوادگی الزامی است");

        const dup = await db
          .select({ id: personnel.id })
          .from(personnel)
          .where(eq(personnel.personnelCode, personnelCode))
          .limit(1);
        if (dup.length > 0) return errJson("کد پرسنلی تکراری است", 409);

        const [row] = await db
          .insert(personnel)
          .values({
            personnelCode,
            firstName,
            lastName,
            nationalCode,
            specialty,
            phone,
            emergencyPhone,
            jobGroupId,
            unitId,
            employmentType,
            hireDate,
            requiredHoursMonthly,
            maxConsecutiveShifts,
            minRestHours,
            maxNightPerMonth,
            yearsOfService,
            hardshipReductionHours,
            isRotatingShift,
            nursingPassHoursMonthly,
            productivityLawEnabled,
            overtimeConsent,
            allowedShiftTypeIds,
            skillIds,
            notes,
          })
          .returning();
        await audit(me.id, "create", "personnel", row.id, null, {
          personnelCode,
          firstName,
          lastName,
          unitId,
        });
        return okJson({
          message: `پرونده پرسنلی «${firstName} ${lastName}» در کارگزینی ثبت شد`,
          redirectTo: "/hr",
          person: row,
        });
      }

      case "personnel.update": {
        if (!hasPermission(me, "personnel.manage"))
          return errJson("ویرایش مشخصات پرسنل فقط از طریق کارتابل کارگزینی مجاز است", 403);
        const id = num(p.id);
        const firstName = str(p.firstName);
        const lastName = str(p.lastName);
        const nationalCode = p.nationalCode !== undefined ? str(p.nationalCode) || null : undefined;
        const specialty = p.specialty !== undefined ? str(p.specialty) || null : undefined;
        const phone = str(p.phone);
        const emergencyPhone =
          p.emergencyPhone !== undefined ? str(p.emergencyPhone) || null : undefined;
        const unitId = optNum(p.unitId);
        const jobGroupId = optNum(p.jobGroupId);
        const employmentType = str(p.employmentType);
        const status = str(p.status, "active");
        const hireDate = str(p.hireDate) || null;
        const requiredHoursMonthly = num(p.requiredHoursMonthly, 176);
        const maxConsecutiveShifts = num(p.maxConsecutiveShifts, 5);
        const minRestHours = num(p.minRestHours, 11);
        const maxNightPerMonth = num(p.maxNightPerMonth, 10);
        const allowedShiftTypeIds = numArray(p.allowedShiftTypeIds);
        const skillIds = numArray(p.skillIds);
        const notes = p.notes !== undefined ? str(p.notes) || null : undefined;

        const before = (await db.select().from(personnel).where(eq(personnel.id, id)).limit(1))[0];
        if (!before) return errJson("پرونده پرسنلی یافت نشد", 404);
        const unitScope = getUserUnitScope(me);
        if (unitScope.restricted && (!unitScope.unitId || before.unitId !== unitScope.unitId)) {
          return errJson("شما فقط مجاز به ویرایش پرسنل بخش خودتان هستید", 403);
        }
        const safeUnitId = unitScope.restricted ? unitScope.unitId : unitId;

        const yearsOfService =
          p.yearsOfService !== undefined
            ? Math.max(0, Math.min(50, num(p.yearsOfService, before.yearsOfService)))
            : before.yearsOfService;
        const hardshipReductionHours =
          p.hardshipReductionHours !== undefined
            ? Math.max(0, Math.min(2, num(p.hardshipReductionHours, before.hardshipReductionHours)))
            : before.hardshipReductionHours;
        const isRotatingShift =
          p.isRotatingShift !== undefined ? bool(p.isRotatingShift) : before.isRotatingShift;
        const nursingPassHoursMonthly =
          p.nursingPassHoursMonthly !== undefined
            ? Math.max(0, Math.min(60, num(p.nursingPassHoursMonthly, before.nursingPassHoursMonthly)))
            : before.nursingPassHoursMonthly;
        const productivityLawEnabled =
          p.productivityLawEnabled !== undefined
            ? bool(p.productivityLawEnabled)
            : before.productivityLawEnabled;
        const overtimeConsent =
          p.overtimeConsent !== undefined ? bool(p.overtimeConsent) : before.overtimeConsent;

        const [updated] = await db
          .update(personnel)
          .set({
            firstName: firstName || before.firstName,
            lastName: lastName || before.lastName,
            nationalCode: nationalCode !== undefined ? nationalCode : before.nationalCode,
            specialty: specialty !== undefined ? specialty : before.specialty,
            phone,
            emergencyPhone:
              emergencyPhone !== undefined ? emergencyPhone : before.emergencyPhone,
            unitId: safeUnitId,
            jobGroupId,
            employmentType: employmentType || before.employmentType,
            status,
            hireDate,
            requiredHoursMonthly,
            maxConsecutiveShifts,
            minRestHours,
            maxNightPerMonth,
            yearsOfService,
            hardshipReductionHours,
            isRotatingShift,
            nursingPassHoursMonthly,
            productivityLawEnabled,
            overtimeConsent,
            allowedShiftTypeIds,
            skillIds,
            notes: notes !== undefined ? notes : before.notes,
          })
          .where(eq(personnel.id, id))
          .returning();
        await audit(me.id, "update", "personnel", id, before, {
          firstName: updated.firstName,
          lastName: updated.lastName,
          status: updated.status,
          unitId: updated.unitId,
        });
        return okJson({
          message: `مشخصات «${updated.firstName} ${updated.lastName}» به‌روزرسانی شد`,
          redirectTo: "/hr",
          person: updated,
        });
      }

      case "personnel.toggleStatus": {
        if (!hasPermission(me, "personnel.manage"))
          return errJson("تغییر وضعیت فعالیت پرسنل فقط از طریق کارتابل کارگزینی مجاز است", 403);
        const id = num(p.id);
        const before = (await db.select().from(personnel).where(eq(personnel.id, id)).limit(1))[0];
        if (!before) return errJson("پرونده پرسنلی یافت نشد", 404);
        const nextStatus = before.status === "active" ? "inactive" : "active";
        const [updated] = await db
          .update(personnel)
          .set({ status: nextStatus })
          .where(eq(personnel.id, id))
          .returning();
        await audit(
          me.id,
          "toggle",
          "personnel",
          id,
          { status: before.status },
          { status: nextStatus }
        );
        return okJson({
          message:
            nextStatus === "active"
              ? `پرونده «${before.firstName} ${before.lastName}» فعال شد`
              : `پرونده «${before.firstName} ${before.lastName}» غیرفعال شد (سوابق حفظ می‌ماند)`,
          person: updated,
        });
      }

      case "personnel.transfer": {
        if (!hasPermission(me, "personnel.manage"))
          return errJson("انتقال پرسنل بین بخش‌ها فقط توسط کارگزینی مجاز است", 403);
        const personnelId = num(p.personnelId);
        const toUnitId = num(p.toUnitId);
        const effectiveDate = str(p.effectiveDate);
        const reason = str(p.reason);

        if (!personnelId || !toUnitId || !effectiveDate)
          return errJson("انتخاب پرسنل، بخش مقصد و تاریخ اثر (شمسی) الزامی است");

        const [personRows, destUnitRows] = await Promise.all([
          db.select().from(personnel).where(eq(personnel.id, personnelId)).limit(1),
          db.select().from(units).where(eq(units.id, toUnitId)).limit(1),
        ]);
        const person = personRows[0];
        const destUnit = destUnitRows[0];
        if (!person) return errJson("پرونده پرسنلی یافت نشد", 404);
        if (!destUnit) return errJson("بخش مقصد یافت نشد", 404);
        if (person.unitId === toUnitId)
          return errJson("این پرسنل هم‌اکنون در همین بخش قرار دارد");

        const fromUnitId = person.unitId;
        const [transfer] = await db
          .insert(personnelTransfers)
          .values({
            personnelId,
            fromUnitId,
            toUnitId,
            effectiveDate,
            reason: reason || null,
            createdBy: me.id,
          })
          .returning();

        const [updatedPerson] = await db
          .update(personnel)
          .set({ unitId: toUnitId })
          .where(eq(personnel.id, personnelId))
          .returning();

        await audit(
          me.id,
          "transfer",
          "personnel_transfer",
          transfer.id,
          { personnelId, fromUnitId },
          { personnelId, toUnitId, effectiveDate },
          reason || undefined
        );
        await notify(
          null,
          "انتقال پرسنل (کارگزینی)",
          `${person.firstName} ${person.lastName} با تاریخ اثر ${formatJalali(effectiveDate)} به بخش «${destUnit.name}» منتقل شد`
        );

        return okJson({
          message: `انتقال «${person.firstName} ${person.lastName}» به بخش «${destUnit.name}» ثبت و در سابقه ذخیره شد`,
          transfer,
          person: updatedPerson,
        });
      }

      case "jobGroup.create": {
        if (!hasPermission(me, "personnel.manage"))
          return errJson("شما مجوز افزودن گروه شغلی را ندارید", 403);
        const name = str(p.name);
        const code = str(p.code);
        if (!name || !code) return errJson("نام و کد گروه شغلی الزامی است");
        const dup = await db
          .select({ id: jobGroups.id })
          .from(jobGroups)
          .where(eq(jobGroups.code, code))
          .limit(1);
        if (dup.length > 0) return errJson("کد گروه شغلی تکراری است", 409);
        await db.insert(jobGroups).values({ name, code });
        return okJson({ message: `گروه شغلی «${name}» افزوده شد`, redirectTo: "/personnel" });
      }

      case "skill.create": {
        if (!hasPermission(me, "personnel.manage"))
          return errJson("شما مجوز افزودن مهارت را ندارید", 403);
        const name = str(p.name);
        const code = str(p.code);
        if (!name || !code) return errJson("نام و کد مهارت الزامی است");
        const dup = await db
          .select({ id: skills.id })
          .from(skills)
          .where(eq(skills.code, code))
          .limit(1);
        if (dup.length > 0) return errJson("کد مهارت تکراری است", 409);
        await db.insert(skills).values({ name, code });
        return okJson({ message: `مهارت «${name}» افزوده شد`, redirectTo: "/personnel" });
      }

      // ==================== SHIFT TYPES ====================
      case "shiftType.create": {
        if (!hasPermission(me, "shifts.manage"))
          return errJson("شما مجوز تعریف شیفت را ندارید", 403);
        const name = str(p.name);
        const code = str(p.code);
        const startTime = str(p.startTime, "07:00");
        const endTime = str(p.endTime, "15:00");
        const type = str(p.type, "morning");
        const color = str(p.color, "#3b82f6");
        const weight = num(p.weight, 1);
        const restMinutes = num(p.restMinutes, 30);
        if (!name || !code) return errJson("نام و کد شیفت الزامی است");

        const dup = await db
          .select({ id: shiftTypes.id })
          .from(shiftTypes)
          .where(eq(shiftTypes.code, code))
          .limit(1);
        if (dup.length > 0) return errJson("کد شیفت تکراری است", 409);

        const durationMinutes = shiftDurationMinutes(startTime, endTime);
        const [row] = await db
          .insert(shiftTypes)
          .values({
            name,
            code,
            startTime,
            endTime,
            durationMinutes,
            restMinutes,
            type,
            color,
            weight,
          })
          .returning();
        await audit(me.id, "create", "shift_type", row.id, null, { name, code });
        return okJson({ message: `شیفت «${name}» ثبت شد`, redirectTo: "/shifts" });
      }

      case "shiftType.toggle": {
        if (!hasPermission(me, "shifts.manage"))
          return errJson("شما مجوز تغییر وضعیت شیفت را ندارید", 403);
        const id = num(p.id);
        const rows = await db.select().from(shiftTypes).where(eq(shiftTypes.id, id)).limit(1);
        if (!rows[0]) return errJson("شیفت یافت نشد", 404);
        await db.update(shiftTypes).set({ isActive: !rows[0].isActive }).where(eq(shiftTypes.id, id));
        return okJson({ message: "وضعیت شیفت تغییر کرد", redirectTo: "/shifts" });
      }

      // ==================== HOLIDAYS / RULES / SETTINGS ====================
      case "holiday.create": {
        if (!hasPermission(me, "settings.manage"))
          return errJson("شما مجوز ثبت تعطیلات را ندارید", 403);
        const date = str(p.date);
        const title = str(p.title);
        const isOfficial = bool(p.isOfficial);
        if (!date || !title) return errJson("انتخاب تاریخ شمسی و عنوان تعطیل الزامی است");
        const [row] = await db.insert(holidays).values({ date, title, isOfficial }).returning();
        await audit(me.id, "create", "holiday", row.id, null, { date, title, isOfficial });
        return okJson({
          message: `تعطیلی «${title}» ثبت شد`,
          redirectTo: "/settings",
          holiday: {
            id: row.id,
            date: row.date,
            title: row.title,
            isOfficial: row.isOfficial,
          },
        });
      }

      case "holiday.delete": {
        if (!hasPermission(me, "settings.manage"))
          return errJson("شما مجوز حذف تعطیلات را ندارید", 403);
        const id = num(p.id);
        const before = (await db.select().from(holidays).where(eq(holidays.id, id)).limit(1))[0];
        if (!before) return errJson("تعطیلی یافت نشد", 404);
        await db.delete(holidays).where(eq(holidays.id, id));
        await audit(me.id, "delete", "holiday", id, before, null);
        return okJson({ message: "تعطیلی حذف شد", redirectTo: "/settings" });
      }

      case "rule.create": {
        if (!hasPermission(me, "settings.manage"))
          return errJson("شما مجوز تعریف قانون را ندارید", 403);
        const title = str(p.title);
        const description = str(p.description);
        const scope = str(p.scope, "hospital");
        const scopeId = optNum(p.scopeId);
        const type = str(p.type, "max_consecutive");
        const severity = str(p.severity, "mandatory");
        const priority = num(p.priority, 1);
        const limitVal = optNum(p.limit);
        if (!title) return errJson("عنوان قانون الزامی است");
        const config: Record<string, unknown> = {};
        if (limitVal !== null) config.limit = limitVal;
        const [row] = await db
          .insert(rules)
          .values({ title, description, scope, scopeId, type, severity, priority, config })
          .returning();
        await audit(me.id, "create", "rule", row.id, null, {
          title,
          scope,
          scopeId,
          type,
          severity,
          config,
        });
        return okJson({ message: `قانون اختصاصی «${title}» ثبت و در موتور قوانین فعال شد`, redirectTo: "/settings" });
      }

      case "rule.toggle": {
        if (!hasPermission(me, "settings.manage"))
          return errJson("شما مجوز تغییر وضعیت قانون را ندارید", 403);
        const id = num(p.id);
        const rows = await db.select().from(rules).where(eq(rules.id, id)).limit(1);
        if (!rows[0]) return errJson("قانون یافت نشد", 404);
        await db.update(rules).set({ isActive: !rows[0].isActive }).where(eq(rules.id, id));
        return okJson({ message: "وضعیت قانون تغییر کرد", redirectTo: "/settings" });
      }

      case "rule.delete": {
        if (!hasPermission(me, "settings.manage"))
          return errJson("شما مجوز حذف قانون را ندارید", 403);
        const id = num(p.id);
        const before = (await db.select().from(rules).where(eq(rules.id, id)).limit(1))[0];
        if (!before) return errJson("قانون یافت نشد", 404);
        await db.delete(rules).where(eq(rules.id, id));
        await audit(me.id, "delete", "rule", id, before, null);
        return okJson({ message: `قانون «${before.title}» حذف شد`, redirectTo: "/settings" });
      }

      case "setting.save": {
        if (!hasPermission(me, "settings.manage"))
          return errJson("شما مجوز تغییر تنظیمات عمومی را ندارید", 403);
        const key = str(p.key);
        const value = str(p.value);
        if (!key) return errJson("کلید تنظیم الزامی است");
        await db
          .insert(settings)
          .values({ key, value })
          .onConflictDoUpdate({ target: settings.key, set: { value } });
        await audit(me.id, "save", "setting", 0, null, { key, value });
        return okJson({ message: `تنظیم «${key}» ذخیره شد`, redirectTo: "/settings" });
      }

      case "policy.save": {
        if (!hasPermission(me, "settings.manage"))
          return errJson("شما مجوز ویرایش تنظیمات قوانین شیفت‌بندی را ندارید", 403);
        const before = await getShiftPolicy();
        const saved = await saveShiftPolicy(p.policy ?? p);
        await audit(me.id, "save", "setting", 0, before, saved, "به‌روزرسانی تنظیمات قوانین شیفت‌بندی و ارتقای بهره‌وری");
        return okJson({
          message: "تنظیمات قوانین شیفت‌بندی و آیین‌نامه ارتقای بهره‌وری با موفقیت ذخیره و در سامانه فعال شد",
          policy: saved,
        });
      }

      case "policy.reset": {
        if (!hasPermission(me, "settings.manage"))
          return errJson("شما مجوز بازگردانی تنظیمات قوانین را ندارید", 403);
        const before = await getShiftPolicy();
        const saved = await saveShiftPolicy(DEFAULT_SHIFT_POLICY);
        await audit(me.id, "save", "setting", 0, before, saved, "بازگردانی به مقادیر استاندارد آیین‌نامه بهره‌وری");
        return okJson({
          message: "تمام قوانین به مقادیر استاندارد آیین‌نامه ارتقای بهره‌وری بازگردانی شد",
          policy: saved,
        });
      }

      // ==================== SCHEDULE / PERIODS / ASSIGNMENTS ====================
      case "period.ensureMonth": {
        if (!hasPermission(me, "schedule.manage"))
          return errJson("شما مجوز ایجاد دوره شیفت‌بندی را ندارید", 403);
        const unitScope = getUserUnitScope(me);
        if (unitScope.missingUnit)
          return errJson("بخش شما در حساب کاربری مشخص نشده است", 403);

        const requestedUnitId = num(p.unitId);
        const unitId = unitScope.restricted ? unitScope.unitId! : requestedUnitId;
        if (!unitId) return errJson("انتخاب بخش الزامی است");
        if (!canAccessUnit(me, unitId))
          return errJson("شما فقط به بخش خودتان دسترسی دارید", 403);

        const jy = num(p.jy);
        const jm = num(p.jm);
        if (jy < 1390 || jy > 1450 || jm < 1 || jm > 12)
          return errJson("ماه و سال شمسی نامعتبر است");

        const unitRow = (await db.select().from(units).where(eq(units.id, unitId)).limit(1))[0];
        if (!unitRow) return errJson("بخش انتخاب‌شده یافت نشد", 404);

        const range = jalaliMonthRange(jy, jm);
        const existing = await db
          .select()
          .from(planningPeriods)
          .where(
            and(
              eq(planningPeriods.unitId, unitId),
              eq(planningPeriods.startDate, range.startDateOnly),
              eq(planningPeriods.endDate, range.endDateOnly)
            )
          )
          .limit(1);

        let periodRow = existing[0];
        let createdNew = false;
        if (!periodRow) {
          const title = `برنامه ${FA_MONTHS[jm - 1]} ${toFaDigits(jy)} — ${unitRow.name}`;
          const [inserted] = await db
            .insert(planningPeriods)
            .values({
              title,
              hospitalId: unitRow.hospitalId,
              unitId,
              startDate: range.startDateOnly,
              endDate: range.endDateOnly,
              status: "draft",
              createdBy: me.id,
            })
            .returning();
          periodRow = inserted;
          createdNew = true;
          await audit(me.id, "create", "period", inserted.id, null, {
            title,
            unitId,
            startDate: range.startDateOnly,
            endDate: range.endDateOnly,
          });
        }

        const [periodAssignments, unitNeeds, unitStaffRows] = await Promise.all([
          db.select().from(assignments).where(eq(assignments.periodId, periodRow.id)),
          db.select().from(staffingNeeds).where(eq(staffingNeeds.unitId, unitId)),
          db
            .select({ id: personnel.id })
            .from(personnel)
            .where(and(eq(personnel.unitId, unitId), eq(personnel.status, "active"))),
        ]);

        const externalAssignments = await getExternalAssignmentsForStaff({
          personnelIds: unitStaffRows.map((x) => x.id),
          currentUnitId: unitId,
          currentHospitalId: unitRow.hospitalId,
          startDate: periodRow.startDate,
          endDate: periodRow.endDate,
        });

        return okJson({
          message: createdNew
            ? `برنامه ماهانه «${periodRow.title}» آماده شیفت‌بندی شد`
            : `برنامه «${periodRow.title}» بارگذاری شد`,
          period: periodRow,
          assignments: periodAssignments.map((a) => ({
            id: a.id,
            periodId: a.periodId,
            personnelId: a.personnelId,
            unitId: a.unitId,
            shiftTypeId: a.shiftTypeId,
            date: a.date,
            status: a.status,
            notes: a.notes,
          })),
          externalAssignments,
          needs: unitNeeds.map((n) => ({
            id: n.id,
            unitId: n.unitId,
            shiftTypeId: n.shiftTypeId,
            date: n.date,
            minCount: n.minCount,
            targetCount: n.targetCount,
          })),
        });
      }

      case "period.create": {
        if (!hasPermission(me, "schedule.manage"))
          return errJson("شما مجوز ایجاد دوره برنامه‌ریزی را ندارید", 403);
        const unitScope = getUserUnitScope(me);
        if (unitScope.missingUnit)
          return errJson("بخش شما در حساب کاربری مشخص نشده است", 403);

        const title = str(p.title);
        const requestedUnitId = optNum(p.unitId);
        const unitId = unitScope.restricted ? unitScope.unitId : requestedUnitId;
        if (unitScope.restricted && requestedUnitId && requestedUnitId !== unitScope.unitId) {
          return errJson("شما فقط مجاز به ایجاد دوره برای بخش خودتان هستید", 403);
        }

        let hospitalId = num(p.hospitalId);
        if (!hospitalId && unitId) {
          const uRow = (await db.select().from(units).where(eq(units.id, unitId)).limit(1))[0];
          if (uRow) hospitalId = uRow.hospitalId;
        }
        const startDate = str(p.startDate);
        const endDate = str(p.endDate);
        if (!title || !hospitalId || !startDate || !endDate)
          return errJson("عنوان، بیمارستان و تاریخ شروع و پایان (شمسی) الزامی است");
        if (endDate < startDate)
          return errJson("تاریخ پایان نمی‌تواند قبل از تاریخ شروع باشد");
        const [row] = await db
          .insert(planningPeriods)
          .values({ title, hospitalId, unitId, startDate, endDate, createdBy: me.id })
          .returning();
        await audit(me.id, "create", "period", row.id, null, { title, startDate, endDate, unitId });
        return okJson({
          message: `دوره «${title}» ایجاد شد`,
          redirectTo: `/schedule?period=${row.id}`,
          period: row,
        });
      }

      case "period.status": {
        const id = num(p.id);
        const status = str(p.status);
        const permNeeded: PermissionKey =
          status === "published" || status === "locked"
            ? "schedule.publish"
            : status === "approved" || status === "review"
              ? "schedule.approve"
              : "schedule.manage";
        if (!hasPermission(me, permNeeded))
          return errJson("شما مجوز تغییر این وضعیت برنامه را ندارید", 403);

        const before = (
          await db.select().from(planningPeriods).where(eq(planningPeriods.id, id)).limit(1)
        )[0];
        if (!before) return errJson("دوره برنامه‌ریزی یافت نشد", 404);
        if (!canAccessUnit(me, before.unitId))
          return errJson("شما فقط مجاز به تغییر وضعیت برنامه بخش خودتان هستید", 403);

        const nextVersion = before.version + 1;
        await db
          .update(planningPeriods)
          .set({ status, version: nextVersion })
          .where(eq(planningPeriods.id, id));
        await audit(me.id, "status", "period", id, { status: before.status }, { status });
        await notify(
          null,
          "تغییر وضعیت برنامه",
          `برنامه «${before.title}» به وضعیت جدید تغییر کرد`
        );
        return okJson({
          message: "وضعیت دوره برنامه‌ریزی به‌روزرسانی شد",
          redirectTo: `/schedule?period=${id}`,
          period: { ...before, status, version: nextVersion },
        });
      }

      case "period.generate": {
        if (!hasPermission(me, "schedule.manage"))
          return errJson("شما مجوز اجرای شیفت‌بندی هوشمند را ندارید", 403);
        const periodId = num(p.periodId);
        const unitId = num(p.unitId);
        if (!periodId || !unitId) return errJson("دوره یا واحد مشخص نیست");
        if (!canAccessUnit(me, unitId))
          return errJson("شما فقط مجاز به شیفت‌بندی بخش خودتان هستید", 403);

        const periodRow = (
          await db.select().from(planningPeriods).where(eq(planningPeriods.id, periodId)).limit(1)
        )[0];
        if (!periodRow) return errJson("دوره برنامه‌ریزی یافت نشد", 404);
        if (periodRow.unitId && !canAccessUnit(me, periodRow.unitId))
          return errJson("شما به این دوره دسترسی ندارید", 403);

        const personnelIds = numArray(p.personnelIds);
        let dailyTargets: Record<number, number> | undefined = undefined;
        if (p.dailyTargets && typeof p.dailyTargets === "object" && !Array.isArray(p.dailyTargets)) {
          dailyTargets = {};
          for (const [k, v] of Object.entries(p.dailyTargets as Record<string, unknown>)) {
            const sid = Number(k);
            const cnt = Number(v);
            if (Number.isFinite(sid) && Number.isFinite(cnt) && cnt >= 0) {
              dailyTargets[sid] = cnt;
            }
          }
        }

        const result = await generateSchedule(periodId, unitId, {
          personnelIds: personnelIds.length > 0 ? personnelIds : undefined,
          dailyTargets,
          reviewerId: me.id,
        });
        await audit(me.id, "generate", "period", periodId, null, result);

        const jPeriod = dateOnlyToJalali(periodRow.startDate);
        const [freshAssignments, freshNeeds, freshProposals] = await Promise.all([
          db.select().from(assignments).where(eq(assignments.periodId, periodId)),
          db.select().from(staffingNeeds).where(eq(staffingNeeds.unitId, unitId)),
          jPeriod
            ? getUnitProposalsForMonth({ unitId, jy: jPeriod.jy, jm: jPeriod.jm })
            : Promise.resolve([]),
        ]);

        return okJson({
          message: `شیفت‌بندی هوشمند انجام شد: ${toFaDigits(result.created)} شیفت ثبت، ${toFaDigits(result.proposalsHonored)} پیشنهاد پرستار لحاظ، ${toFaDigits(result.leavesRespected)} روز مرخصی رعایت و ${toFaDigits(result.shortages.length)} مورد کمبود شناسایی شد`,
          redirectTo: `/schedule?period=${periodId}&generated=${result.created}&shortages=${result.shortages.length}`,
          result,
          assignments: freshAssignments.map((a) => ({
            id: a.id,
            periodId: a.periodId,
            personnelId: a.personnelId,
            unitId: a.unitId,
            shiftTypeId: a.shiftTypeId,
            date: a.date,
            status: a.status,
            notes: a.notes,
          })),
          needs: freshNeeds.map((n) => ({
            id: n.id,
            unitId: n.unitId,
            shiftTypeId: n.shiftTypeId,
            date: n.date,
            minCount: n.minCount,
            targetCount: n.targetCount,
          })),
          proposals: freshProposals,
        });
      }

      case "need.save": {
        if (!hasPermission(me, "schedule.manage"))
          return errJson("شما مجوز ثبت نیاز نیروی انسانی را ندارید", 403);
        const unitId = num(p.unitId);
        const shiftTypeId = num(p.shiftTypeId);
        const date = str(p.date);
        const minCount = num(p.minCount, 1);
        const targetCount = num(p.targetCount, minCount);
        const periodId = optNum(p.periodId);
        if (!unitId || !shiftTypeId || !date)
          return errJson("انتخاب شیفت و تاریخ (شمسی) الزامی است");
        if (!canAccessUnit(me, unitId))
          return errJson("شما فقط مجاز به ثبت نیاز بخش خودتان هستید", 403);

        const existing = await db
          .select()
          .from(staffingNeeds)
          .where(
            and(
              eq(staffingNeeds.unitId, unitId),
              eq(staffingNeeds.shiftTypeId, shiftTypeId),
              eq(staffingNeeds.date, date)
            )
          )
          .limit(1);
        if (existing.length > 0) {
          await db
            .update(staffingNeeds)
            .set({ minCount, targetCount })
            .where(eq(staffingNeeds.id, existing[0].id));
        } else {
          await db
            .insert(staffingNeeds)
            .values({ unitId, shiftTypeId, date, minCount, targetCount });
        }
        const freshNeeds = await db
          .select()
          .from(staffingNeeds)
          .where(eq(staffingNeeds.unitId, unitId));
        return okJson({
          message: "نیاز نیروی انسانی ذخیره شد",
          redirectTo: periodId ? `/schedule?period=${periodId}` : "/schedule",
          needs: freshNeeds,
        });
      }

      case "need.applyMonthPattern": {
        if (!hasPermission(me, "schedule.manage"))
          return errJson("شما مجوز ثبت نیاز نیروی انسانی را ندارید", 403);
        const unitId = num(p.unitId);
        const periodId = num(p.periodId);
        const pattern = Array.isArray(p.pattern)
          ? (p.pattern as { shiftTypeId?: unknown; minCount?: unknown; targetCount?: unknown }[])
          : [];
        if (!unitId || !periodId || pattern.length === 0)
          return errJson("اطلاعات الگوی نیاز نیرو ناقص است");
        if (!canAccessUnit(me, unitId))
          return errJson("شما فقط به بخش خودتان دسترسی دارید", 403);

        const periodRow = (
          await db.select().from(planningPeriods).where(eq(planningPeriods.id, periodId)).limit(1)
        )[0];
        if (!periodRow) return errJson("دوره برنامه‌ریزی یافت نشد", 404);

        const days = eachDay(
          new Date(periodRow.startDate + "T00:00:00"),
          new Date(periodRow.endDate + "T00:00:00")
        );

        let updatedCount = 0;
        for (const item of pattern) {
          const shiftTypeId = num(item.shiftTypeId);
          const minCount = Math.max(0, num(item.minCount, 0));
          const targetCount = Math.max(minCount, num(item.targetCount, minCount));
          if (!shiftTypeId) continue;

          for (const d of days) {
            const ds = toDateOnly(d);
            await db
              .insert(staffingNeeds)
              .values({ unitId, shiftTypeId, date: ds, minCount, targetCount })
              .onConflictDoUpdate({
                target: [staffingNeeds.unitId, staffingNeeds.shiftTypeId, staffingNeeds.date],
                set: { minCount, targetCount },
              });
            updatedCount++;
          }
        }

        const freshNeeds = await db
          .select()
          .from(staffingNeeds)
          .where(eq(staffingNeeds.unitId, unitId));

        await audit(me.id, "save", "period", periodId, null, {
          type: "need_pattern",
          unitId,
          updatedCount,
        });

        return okJson({
          message: `الگوی نیاز نیروی روزانه برای کل روزهای دوره (${toFaDigits(days.length)} روز) ذخیره شد`,
          needs: freshNeeds.map((n) => ({
            id: n.id,
            unitId: n.unitId,
            shiftTypeId: n.shiftTypeId,
            date: n.date,
            minCount: n.minCount,
            targetCount: n.targetCount,
          })),
        });
      }

      case "assignment.set": {
        if (!hasPermission(me, "schedule.manage"))
          return errJson("شما مجوز ثبت یا ویرایش شیفت را ندارید", 403);
        const periodId = num(p.periodId);
        const personnelId = num(p.personnelId);
        const unitId = num(p.unitId);
        const date = str(p.date);
        const shiftTypeId = optNum(p.shiftTypeId);
        const mode = str(p.mode, "replace");
        const notes = str(p.notes);
        const force = bool(p.force);
        const reason = str(p.reason);

        if (!periodId || !personnelId || !unitId || !date)
          return errJson("اطلاعات دوره، پرسنل، بخش و تاریخ الزامی است");
        if (!canAccessUnit(me, unitId))
          return errJson("شما فقط مجاز به ثبت شیفت برای بخش خودتان هستید", 403);

        const [periodRow, personRow] = await Promise.all([
          db.select().from(planningPeriods).where(eq(planningPeriods.id, periodId)).limit(1),
          db.select().from(personnel).where(eq(personnel.id, personnelId)).limit(1),
        ]);
        const period = periodRow[0];
        const person = personRow[0];
        if (!period) return errJson("دوره برنامه‌ریزی یافت نشد", 404);
        if (!person) return errJson("پرونده پرسنل یافت نشد", 404);
        if (period.unitId && !canAccessUnit(me, period.unitId))
          return errJson("شما به این دوره برنامه‌ریزی دسترسی ندارید", 403);
        if (person.unitId !== unitId)
          return errJson("این پرستار متعلق به بخش انتخاب‌شده نیست", 403);
        if (period.status === "published" || period.status === "locked")
          return errJson("برنامه منتشر یا قفل‌شده بدون بازگشایی مجاز قابل ویرایش نیست", 409);

        const existingOnDay = await db
          .select()
          .from(assignments)
          .where(
            and(
              eq(assignments.periodId, periodId),
              eq(assignments.personnelId, personnelId),
              eq(assignments.date, date)
            )
          );

        // Clear shift (rest day)
        if (!shiftTypeId) {
          const removedIds = existingOnDay.map((a) => a.id);
          for (const old of existingOnDay) {
            await db.delete(assignments).where(eq(assignments.id, old.id));
            await audit(me.id, "delete", "assignment", old.id, old, null);
          }
          return okJson({
            message: "شیفت این روز پاک شد (استراحت)",
            removedIds,
            assignment: null,
          });
        }

        // Validate against all rules
        const excludeIds = mode === "replace" ? existingOnDay.map((a) => a.id) : [];
        const conflicts = await validateAssignment({
          personnelId,
          unitId,
          shiftTypeId,
          date,
          periodId,
          excludeAssignmentIds: excludeIds,
        });
        const mandatory = conflicts.filter((c) => c.severity === "mandatory");
        if (mandatory.length > 0 && !force) {
          return NextResponse.json(
            {
              ok: false,
              error: mandatory.map((c) => c.message).join("؛ "),
              conflicts: mandatory,
              canOverride: true,
            },
            { status: 422, headers: { "Cache-Control": "private, no-store" } }
          );
        }

        if (mandatory.length > 0 && force && reason.length < 3) {
          return errJson("برای ثبت استثنا، وارد کردن دلیل مشخص الزامی است", 400);
        }

        const shift = (
          await db.select().from(shiftTypes).where(eq(shiftTypes.id, shiftTypeId)).limit(1)
        )[0];
        if (!shift) return errJson("نوع شیفت یافت نشد", 404);

        const removedIds: number[] = [];
        if (mode === "replace") {
          for (const old of existingOnDay) {
            await db.delete(assignments).where(eq(assignments.id, old.id));
            removedIds.push(old.id);
          }
        }

        const { startAt, endAt } = buildShiftInterval(date, shift.startTime, shift.endTime);
        const [row] = await db
          .insert(assignments)
          .values({
            periodId,
            personnelId,
            unitId,
            shiftTypeId,
            date,
            startAt,
            endAt,
            notes: notes || null,
            createdBy: me.id,
          })
          .returning();

        await audit(
          me.id,
          force && mandatory.length > 0 ? "create_force" : "create",
          "assignment",
          row.id,
          existingOnDay.length > 0 ? existingOnDay : null,
          { personnelId, date, shiftTypeId, notes },
          force && mandatory.length > 0 ? `استثنای مجاز: ${reason}` : undefined
        );

        return okJson({
          message: `شیفت «${shift.name}» برای ${person.firstName} ${person.lastName} ثبت شد`,
          removedIds,
          assignment: {
            id: row.id,
            periodId: row.periodId,
            personnelId: row.personnelId,
            unitId: row.unitId,
            shiftTypeId: row.shiftTypeId,
            date: row.date,
            status: row.status,
            notes: row.notes,
          },
        });
      }

      case "assignment.add": {
        if (!hasPermission(me, "schedule.manage"))
          return errJson("شما مجوز ثبت تخصیص شیفت را ندارید", 403);
        const periodId = num(p.periodId);
        const personnelId = num(p.personnelId);
        const unitId = num(p.unitId);
        const shiftTypeId = num(p.shiftTypeId);
        const date = str(p.date);
        const notes = str(p.notes);
        const force = bool(p.force);
        const reason = str(p.reason);

        if (!periodId || !personnelId || !shiftTypeId || !date)
          return errJson("انتخاب پرسنل، شیفت و تاریخ (شمسی) الزامی است");
        if (!canAccessUnit(me, unitId))
          return errJson("شما فقط مجاز به ثبت شیفت برای بخش خودتان هستید", 403);

        const [periodRows, personRows] = await Promise.all([
          db.select().from(planningPeriods).where(eq(planningPeriods.id, periodId)).limit(1),
          db.select().from(personnel).where(eq(personnel.id, personnelId)).limit(1),
        ]);
        const period = periodRows[0];
        const person = personRows[0];
        if (!period) return errJson("دوره برنامه‌ریزی یافت نشد", 404);
        if (!person) return errJson("پرونده پرسنل یافت نشد", 404);
        if (person.unitId !== unitId)
          return errJson("این پرسنل متعلق به بخش انتخاب‌شده نیست", 403);
        if (period.status === "published" || period.status === "locked")
          return errJson("برنامه منتشر یا قفل‌شده بدون بازگشایی مجاز قابل ویرایش نیست");

        const conflicts = await validateAssignment({
          personnelId,
          unitId,
          shiftTypeId,
          date,
          periodId,
        });
        const mandatory = conflicts.filter((c) => c.severity === "mandatory");
        if (mandatory.length > 0 && !force) {
          return NextResponse.json(
            {
              ok: false,
              error: mandatory.map((c) => c.message).join("؛ "),
              conflicts: mandatory,
              canOverride: true,
            },
            { status: 422, headers: { "Cache-Control": "private, no-store" } }
          );
        }

        const shift = (
          await db.select().from(shiftTypes).where(eq(shiftTypes.id, shiftTypeId)).limit(1)
        )[0];
        if (!shift) return errJson("نوع شیفت یافت نشد", 404);

        const { startAt, endAt } = buildShiftInterval(date, shift.startTime, shift.endTime);
        const [row] = await db
          .insert(assignments)
          .values({
            periodId,
            personnelId,
            unitId,
            shiftTypeId,
            date,
            startAt,
            endAt,
            notes,
            createdBy: me.id,
          })
          .returning();
        await audit(
          me.id,
          force ? "create_force" : "create",
          "assignment",
          row.id,
          null,
          { personnelId, date, shiftTypeId },
          force ? reason || "استثنا با مجوز" : undefined
        );
        return okJson({
          message: "تخصیص شیفت ثبت شد",
          redirectTo: `/schedule?period=${periodId}`,
          assignment: {
            id: row.id,
            periodId: row.periodId,
            personnelId: row.personnelId,
            unitId: row.unitId,
            shiftTypeId: row.shiftTypeId,
            date: row.date,
            status: row.status,
            notes: row.notes,
          },
        });
      }

      case "assignment.delete": {
        if (!hasPermission(me, "schedule.manage"))
          return errJson("شما مجوز حذف تخصیص شیفت را ندارید", 403);
        const id = num(p.id);
        const periodId = num(p.periodId);
        const period = (
          await db.select().from(planningPeriods).where(eq(planningPeriods.id, periodId)).limit(1)
        )[0];
        if (!period) return errJson("دوره برنامه‌ریزی یافت نشد", 404);
        if (period.status === "published" || period.status === "locked")
          return errJson("برنامه منتشر یا قفل‌شده قابل ویرایش نیست");

        const before = (
          await db.select().from(assignments).where(eq(assignments.id, id)).limit(1)
        )[0];
        if (!before) return errJson("تخصیص یافت نشد", 404);
        if (!canAccessUnit(me, before.unitId))
          return errJson("شما فقط مجاز به ویرایش شیفت‌های بخش خودتان هستید", 403);

        await db.delete(assignments).where(eq(assignments.id, id));
        await audit(me.id, "delete", "assignment", id, before, null);
        return okJson({
          message: "تخصیص شیفت حذف شد",
          redirectTo: `/schedule?period=${periodId}`,
          removedIds: [id],
        });
      }

      // ==================== REQUESTS -> NURSING OFFICE APPROVAL -> AUTO-APPLY ====================
      case "request.create": {
        if (!hasPermission(me, "requests.create"))
          return errJson("شما مجوز ثبت درخواست را ندارید", 403);
        const personnelId = me.personnelId || num(p.personnelId);
        const type = str(p.type, "leave");
        const title = str(p.title);
        const description = str(p.description);
        const startDate = str(p.startDate) || null;
        const endDate = str(p.endDate) || null;
        const targetDate = str(p.targetDate) || null;
        const replacementPersonnelId = optNum(p.replacementPersonnelId);
        const requestedShiftTypeId = optNum(p.requestedShiftTypeId);
        const leaveSubtype = str(p.leaveSubtype) || null;
        const hourlyLeaveHours = optNum(p.hourlyLeaveHours);

        if (!personnelId || !title)
          return errJson("انتخاب پرسنل و نوشتن عنوان درخواست الزامی است");
        if (type === "leave" && (!startDate || !endDate))
          return errJson("برای درخواست مرخصی، انتخاب تاریخ شروع و پایان (شمسی) الزامی است");
        if (startDate && endDate && endDate < startDate)
          return errJson("تاریخ پایان نمی‌تواند قبل از تاریخ شروع باشد");

        // Enforce configurable leave rules from ShiftPolicyConfig
        let policyNoteSuffix = "";
        if (type === "leave" && startDate) {
          const policy = await getShiftPolicy();
          const subtypeOrTitle = `${leaveSubtype || ""} ${title}`;
          const isSickLeave = subtypeOrTitle.includes("استعلاجی");
          const isHourlyLeave =
            subtypeOrTitle.includes("ساعتی") || (hourlyLeaveHours !== null && hourlyLeaveHours > 0);

          if (policy.enforceLeaveNoticeDays && !isSickLeave && policy.minLeaveNoticeDays > 0) {
            const todayStr = todayTehranDateOnly();
            const diffDays = Math.round(
              (new Date(startDate + "T00:00:00").getTime() -
                new Date(todayStr + "T00:00:00").getTime()) /
                86400000
            );
            if (diffDays < policy.minLeaveNoticeDays) {
              return errJson(
                `طبق تنظیمات مرخصی، ثبت مرخصی غیراستعلاجی باید حداقل ${toFaDigits(policy.minLeaveNoticeDays)} روز پیش از تاریخ شروع انجام شود`,
                422
              );
            }
          }

          if (isHourlyLeave) {
            if (!hourlyLeaveHours || hourlyLeaveHours <= 0) {
              return errJson("برای مرخصی ساعتی، وارد کردن تعداد ساعت الزامی است");
            }
            if (hourlyLeaveHours > policy.maxHourlyLeaveHoursPerShift) {
              return errJson(
                `طبق ماده ۷۶ و قوانین نوبت‌کاری، سقف مرخصی ساعتی در هر شیفت ${toFaDigits(policy.maxHourlyLeaveHoursPerShift)} ساعت است (بیش از این میزان به عنوان یک روز مرخصی استحقاقی ثبت شود)`,
                422
              );
            }
          }

          if (isSickLeave && endDate) {
            const daysCnt =
              Math.round(
                (new Date(endDate + "T00:00:00").getTime() -
                  new Date(startDate + "T00:00:00").getTime()) /
                  86400000
              ) + 1;
            if (daysCnt > policy.sickLeaveMedicalCouncilThresholdDays) {
              policyNoteSuffix = ` (یادآوری ماده ۷۹: مرخصی استعلاجی بیش از ${toFaDigits(policy.sickLeaveMedicalCouncilThresholdDays)} روز نیازمند تأیید شورای پزشکی است)`;
            }
          }
        }
        if (type === "swap" && (!targetDate || !replacementPersonnelId))
          return errJson("برای جابه‌جایی شیفت، انتخاب تاریخ (شمسی) و پرستار جایگزین الزامی است");
        if (type === "swap" && replacementPersonnelId === personnelId)
          return errJson("پرستار جایگزین نمی‌تواند با درخواست‌کننده یکی باشد");
        if (type === "no_assign" && !targetDate)
          return errJson("برای درخواست عدم تخصیص، انتخاب تاریخ مشخص الزامی است");
        if (type === "shift_change" && (!targetDate || !requestedShiftTypeId))
          return errJson("برای تغییر شیفت، انتخاب تاریخ (شمسی) و نوع شیفت درخواستی الزامی است");

        const person = (
          await db.select().from(personnel).where(eq(personnel.id, personnelId)).limit(1)
        )[0];
        if (!person) return errJson("پرونده پرسنل یافت نشد", 404);
        if (!me.personnelId && !canAccessUnit(me, person.unitId))
          return errJson("شما فقط مجاز به ثبت درخواست برای پرسنل بخش خودتان هستید", 403);

        const [row] = await db
          .insert(requests)
          .values({
            personnelId,
            type,
            title,
            description: description ? `${description}${policyNoteSuffix}` : policyNoteSuffix.trim() || null,
            startDate,
            endDate,
            targetDate,
            replacementPersonnelId,
            requestedShiftTypeId,
            leaveSubtype,
            hourlyLeaveHours,
            submittedBy: me.id,
            status: "pending_nursing",
          })
          .returning();

        await audit(me.id, "create", "request", row.id, null, {
          type,
          title,
          personnelId,
          status: "pending_nursing",
        });
        await notify(
          null,
          "درخواست جدید برای دفتر پرستاری",
          `درخواست «${title}» برای ${person.firstName} ${person.lastName} ثبت و جهت تأیید به دفتر پرستاری بیمارستان ارسال شد`
        );
        return okJson({
          message: `درخواست «${title}» ثبت شد و جهت تأیید نهایی به دفتر پرستاری بیمارستان ارسال گردید (تا پیش از تأیید، روی جدول شیفت اعمال نمی‌شود).`,
          redirectTo: "/requests",
          request: {
            ...row,
            appliedAt: row.appliedAt ? row.appliedAt.toISOString() : null,
            createdAt: row.createdAt.toISOString(),
          },
        });
      }

      case "request.review": {
        if (!hasPermission(me, "requests.nursing_approve"))
          return errJson(
            "تأیید یا رد نهایی درخواست‌ها و اعمال آن روی برنامه فقط بر عهده دفتر پرستاری بیمارستان است",
            403
          );
        const id = num(p.id);
        const status = str(p.status);
        const force = bool(p.force);
        const note = str(
          p.note,
          status === "approved"
            ? "تأیید و اعمال توسط دفتر پرستاری بیمارستان"
            : "رد شده توسط دفتر پرستاری بیمارستان"
        );
        if (status !== "approved" && status !== "rejected")
          return errJson("وضعیت بررسی نامعتبر است");

        const before = (
          await db.select().from(requests).where(eq(requests.id, id)).limit(1)
        )[0];
        if (!before) return errJson("درخواست یافت نشد", 404);
        if (before.status !== "pending_nursing" && before.status !== "pending")
          return errJson("این درخواست قبلاً بررسی و تعیین تکلیف شده است");

        const [personRows, allShifts, allPeriods] = await Promise.all([
          db.select().from(personnel).where(eq(personnel.id, before.personnelId)).limit(1),
          db.select().from(shiftTypes),
          db.select().from(planningPeriods),
        ]);
        const person = personRows[0];
        if (!person) return errJson("پرونده پرسنل درخواست‌کننده یافت نشد", 404);
        const shiftMap = new Map(allShifts.map((s) => [s.id, s]));
        const periodMap = new Map(allPeriods.map((pr) => [pr.id, pr]));

        if (status === "rejected") {
          const [updated] = await db
            .update(requests)
            .set({ status: "rejected", reviewerId: me.id, reviewNote: note })
            .where(eq(requests.id, id))
            .returning();
          await audit(me.id, "review", "request", id, before, { status: "rejected", note });
          await notify(
            null,
            "رد درخواست توسط دفتر پرستاری",
            `درخواست «${before.title}» (${person.firstName} ${person.lastName}) توسط دفتر پرستاری رد شد`
          );
          return okJson({
            message: "درخواست توسط دفتر پرستاری رد شد (تغییری در جدول شیفت ایجاد نشد)",
            request: {
              ...updated,
              appliedAt: updated.appliedAt ? updated.appliedAt.toISOString() : null,
              createdAt: updated.createdAt.toISOString(),
            },
          });
        }

        // ==================== APPROVAL + AUTOMATIC APPLICATION TO SCHEDULE ====================
        let appliedSummary = "";

        if (before.type === "leave" && before.startDate && before.endDate) {
          const overlapping = await db
            .select()
            .from(assignments)
            .where(
              and(
                eq(assignments.personnelId, before.personnelId),
                gte(assignments.date, before.startDate),
                lte(assignments.date, before.endDate)
              )
            );

          let removedCount = 0;
          let lockedCount = 0;
          for (const a of overlapping) {
            const per = periodMap.get(a.periodId);
            if (per && per.status === "locked") {
              lockedCount++;
              continue;
            }
            await db.delete(assignments).where(eq(assignments.id, a.id));
            await audit(
              me.id,
              "delete",
              "assignment",
              a.id,
              a,
              null,
              `حذف خودکار در اثر تأیید مرخصی #${before.id} توسط دفتر پرستاری`
            );
            removedCount++;
          }

          appliedSummary =
            removedCount > 0
              ? `مرخصی از ${formatJalali(before.startDate)} تا ${formatJalali(before.endDate)} اعمال شد؛ ${toFaDigits(removedCount)} شیفت متداخل از برنامه حذف و این بازه در تقویم مسدود گردید${lockedCount > 0 ? ` (${toFaDigits(lockedCount)} شیفت در دوره قفل‌شده بدون تغییر ماند)` : ""}.`
              : `مرخصی از ${formatJalali(before.startDate)} تا ${formatJalali(before.endDate)} در تقویم اعمال شد و تخصیص جدید در این بازه مسدود گردید.`;
        } else if (before.type === "no_assign" && before.targetDate) {
          const onDay = await db
            .select()
            .from(assignments)
            .where(
              and(
                eq(assignments.personnelId, before.personnelId),
                eq(assignments.date, before.targetDate)
              )
            );
          let removedCount = 0;
          for (const a of onDay) {
            const per = periodMap.get(a.periodId);
            if (per && per.status === "locked") continue;
            await db.delete(assignments).where(eq(assignments.id, a.id));
            await audit(
              me.id,
              "delete",
              "assignment",
              a.id,
              a,
              null,
              `حذف خودکار در اثر تأیید عدم تخصیص #${before.id} توسط دفتر پرستاری`
            );
            removedCount++;
          }
          appliedSummary =
            removedCount > 0
              ? `عدم تخصیص برای تاریخ ${formatJalali(before.targetDate)} اعمال و ${toFaDigits(removedCount)} شیفت این روز حذف شد.`
              : `عدم تخصیص برای تاریخ ${formatJalali(before.targetDate)} در سامانه ثبت و اعمال شد.`;
        } else if (before.type === "swap" && before.targetDate && before.replacementPersonnelId) {
          const rep = (
            await db
              .select()
              .from(personnel)
              .where(eq(personnel.id, before.replacementPersonnelId))
              .limit(1)
          )[0];
          if (!rep) return errJson("پرستار جایگزین یافت نشد", 404);

          const [reqAssigns, repAssigns] = await Promise.all([
            db
              .select()
              .from(assignments)
              .where(
                and(
                  eq(assignments.personnelId, before.personnelId),
                  eq(assignments.date, before.targetDate)
                )
              ),
            db
              .select()
              .from(assignments)
              .where(
                and(
                  eq(assignments.personnelId, rep.id),
                  eq(assignments.date, before.targetDate)
                )
              ),
          ]);

          const primaryReqAssign = reqAssigns[0];
          if (!primaryReqAssign) {
            return errJson(
              `برای ${person.firstName} ${person.lastName} در تاریخ ${formatJalali(before.targetDate)} شیفتی در جدول یافت نشد تا جابه‌جا شود`,
              422
            );
          }
          const reqPeriod = periodMap.get(primaryReqAssign.periodId);
          if (reqPeriod && reqPeriod.status === "locked") {
            return errJson("دوره برنامه‌ریزی این تاریخ قفل است؛ ابتدا قفل دوره را باز کنید", 409);
          }

          const primaryRepAssign = repAssigns[0] || null;
          if (primaryRepAssign) {
            const repPeriod = periodMap.get(primaryRepAssign.periodId);
            if (repPeriod && repPeriod.status === "locked") {
              return errJson("دوره برنامه‌ریزی پرستار جایگزین قفل است", 409);
            }
          }

          // Validate both nurses before applying swap
          const conflicts: string[] = [];
          const repConflicts = await validateAssignment({
            personnelId: rep.id,
            unitId: primaryReqAssign.unitId,
            shiftTypeId: primaryReqAssign.shiftTypeId,
            date: before.targetDate,
            periodId: primaryReqAssign.periodId,
            excludeAssignmentIds: primaryRepAssign ? [primaryRepAssign.id] : [],
          });
          for (const c of repConflicts.filter((x) => x.severity === "mandatory")) {
            conflicts.push(`جایگزین (${rep.firstName} ${rep.lastName}): ${c.message}`);
          }

          if (primaryRepAssign) {
            const reqConflicts = await validateAssignment({
              personnelId: person.id,
              unitId: primaryRepAssign.unitId,
              shiftTypeId: primaryRepAssign.shiftTypeId,
              date: before.targetDate,
              periodId: primaryRepAssign.periodId,
              excludeAssignmentIds: [primaryReqAssign.id],
            });
            for (const c of reqConflicts.filter((x) => x.severity === "mandatory")) {
              conflicts.push(`درخواست‌کننده (${person.firstName} ${person.lastName}): ${c.message}`);
            }
          }

          if (conflicts.length > 0 && !force) {
            return NextResponse.json(
              {
                ok: false,
                error: conflicts.join("؛ "),
                conflicts,
                canOverride: true,
              },
              { status: 422, headers: { "Cache-Control": "private, no-store" } }
            );
          }

          // Apply swap transactionally
          const reqShiftName = shiftMap.get(primaryReqAssign.shiftTypeId)?.name || "شیفت";
          await db
            .update(assignments)
            .set({ personnelId: rep.id })
            .where(eq(assignments.id, primaryReqAssign.id));
          await audit(
            me.id,
            "update",
            "assignment",
            primaryReqAssign.id,
            { personnelId: person.id },
            { personnelId: rep.id },
            `اعمال جابه‌جایی #${before.id} با تأیید دفتر پرستاری`
          );

          if (primaryRepAssign) {
            const repShiftName = shiftMap.get(primaryRepAssign.shiftTypeId)?.name || "شیفت";
            await db
              .update(assignments)
              .set({ personnelId: person.id })
              .where(eq(assignments.id, primaryRepAssign.id));
            await audit(
              me.id,
              "update",
              "assignment",
              primaryRepAssign.id,
              { personnelId: rep.id },
              { personnelId: person.id },
              `اعمال جابه‌جایی متقابل #${before.id} با تأیید دفتر پرستاری`
            );
            appliedSummary = `جابه‌جایی دوطرفه در تاریخ ${formatJalali(before.targetDate)} روی جدول شیفت اعمال شد: شیفت «${reqShiftName}» به ${rep.firstName} ${rep.lastName} و شیفت «${repShiftName}» به ${person.firstName} ${person.lastName} منتقل گردید.`;
          } else {
            appliedSummary = `جایگزینی شیفت «${reqShiftName}» تاریخ ${formatJalali(before.targetDate)} از ${person.firstName} ${person.lastName} به ${rep.firstName} ${rep.lastName} با موفقیت روی جدول شیفت اعمال شد.`;
          }
        } else if (
          (before.type === "shift_change" || before.type === "preference") &&
          before.targetDate &&
          before.requestedShiftTypeId
        ) {
          const shift = shiftMap.get(before.requestedShiftTypeId);
          if (!shift) return errJson("نوع شیفت درخواستی یافت نشد", 404);
          if (!person.unitId) return errJson("بخش این پرسنل مشخص نشده است", 400);

          // Find or create planning period for person's unit covering targetDate
          let targetPeriod = allPeriods.find(
            (pr) =>
              pr.unitId === person.unitId &&
              before.targetDate! >= pr.startDate &&
              before.targetDate! <= pr.endDate
          );

          if (!targetPeriod) {
            const uRow = (
              await db.select().from(units).where(eq(units.id, person.unitId)).limit(1)
            )[0];
            const jDate = dateOnlyToJalali(before.targetDate);
            if (uRow && jDate) {
              const range = jalaliMonthRange(jDate.jy, jDate.jm);
              const [createdP] = await db
                .insert(planningPeriods)
                .values({
                  title: `برنامه ${FA_MONTHS[jDate.jm - 1]} ${toFaDigits(jDate.jy)} — ${uRow.name}`,
                  hospitalId: uRow.hospitalId,
                  unitId: uRow.id,
                  startDate: range.startDateOnly,
                  endDate: range.endDateOnly,
                  status: "draft",
                  createdBy: me.id,
                })
                .returning();
              targetPeriod = createdP;
            }
          }

          if (!targetPeriod) return errJson("دوره برنامه‌ریزی مناسب یافت نشد", 400);
          if (targetPeriod.status === "locked") {
            return errJson("دوره برنامه‌ریزی این تاریخ قفل است", 409);
          }

          const existingOnDay = await db
            .select()
            .from(assignments)
            .where(
              and(
                eq(assignments.periodId, targetPeriod.id),
                eq(assignments.personnelId, person.id),
                eq(assignments.date, before.targetDate)
              )
            );

          const conflicts = await validateAssignment({
            personnelId: person.id,
            unitId: person.unitId,
            shiftTypeId: shift.id,
            date: before.targetDate,
            periodId: targetPeriod.id,
            excludeAssignmentIds: existingOnDay.map((a) => a.id),
          });
          const mandatory = conflicts.filter((c) => c.severity === "mandatory");
          if (mandatory.length > 0 && !force) {
            return NextResponse.json(
              {
                ok: false,
                error: mandatory.map((c) => c.message).join("؛ "),
                conflicts: mandatory.map((c) => c.message),
                canOverride: true,
              },
              { status: 422, headers: { "Cache-Control": "private, no-store" } }
            );
          }

          for (const old of existingOnDay) {
            await db.delete(assignments).where(eq(assignments.id, old.id));
          }
          const { startAt, endAt } = buildShiftInterval(
            before.targetDate,
            shift.startTime,
            shift.endTime
          );
          const [inserted] = await db
            .insert(assignments)
            .values({
              periodId: targetPeriod.id,
              personnelId: person.id,
              unitId: person.unitId,
              shiftTypeId: shift.id,
              date: before.targetDate,
              startAt,
              endAt,
              notes: `اعمال از درخواست تأییدشده #${before.id}`,
              createdBy: me.id,
            })
            .returning();
          await audit(
            me.id,
            "create",
            "assignment",
            inserted.id,
            existingOnDay.length > 0 ? existingOnDay : null,
            { personnelId: person.id, date: before.targetDate, shiftTypeId: shift.id },
            `اعمال تغییر شیفت #${before.id} با تأیید دفتر پرستاری`
          );
          appliedSummary = `شیفت «${shift.name}» در تاریخ ${formatJalali(before.targetDate)} برای ${person.firstName} ${person.lastName} روی جدول شیفت‌بندی اعمال شد.`;
        } else {
          appliedSummary = "درخواست توسط دفتر پرستاری بیمارستان تأیید و در پرونده ثبت شد.";
        }

        const appliedAt = new Date();
        const [updated] = await db
          .update(requests)
          .set({
            status: "approved",
            reviewerId: me.id,
            reviewNote: note,
            appliedAt,
            appliedSummary,
          })
          .where(eq(requests.id, id))
          .returning();

        await audit(me.id, "review", "request", id, before, {
          status: "approved",
          note,
          appliedSummary,
        });
        await notify(
          null,
          "تأیید و اعمال درخواست (دفتر پرستاری)",
          `درخواست «${before.title}» (${person.firstName} ${person.lastName}) تأیید و روی برنامه شیفت اعمال شد`
        );

        return okJson({
          message: `درخواست تأیید و روی برنامه اعمال شد: ${appliedSummary}`,
          request: {
            ...updated,
            appliedAt: updated.appliedAt ? updated.appliedAt.toISOString() : null,
            createdAt: updated.createdAt.toISOString(),
          },
        });
      }

      case "request.cancel": {
        const id = num(p.id);
        const before = (
          await db.select().from(requests).where(eq(requests.id, id)).limit(1)
        )[0];
        if (!before) return errJson("درخواست یافت نشد", 404);

        const isOwner =
          (me.personnelId && before.personnelId === me.personnelId) ||
          before.submittedBy === me.id ||
          me.role === "admin";
        if (!isOwner) return errJson("فقط ثبت‌کننده درخواست مجاز به لغو آن است", 403);
        if (before.status !== "pending_nursing" && before.status !== "pending") {
          return errJson("فقط درخواست‌های در انتظار بررسی قابل لغو هستند");
        }

        const [updated] = await db
          .update(requests)
          .set({ status: "cancelled", reviewNote: "لغوشده توسط درخواست‌کننده" })
          .where(eq(requests.id, id))
          .returning();

        await audit(me.id, "cancel", "request", id, before, { status: "cancelled" });
        return okJson({
          message: "درخواست با موفقیت لغو شد",
          request: {
            ...updated,
            appliedAt: updated.appliedAt ? updated.appliedAt.toISOString() : null,
            createdAt: updated.createdAt.toISOString(),
          },
        });
      }

      // ==================== NURSE SHIFT PROPOSALS -> HEAD NURSE ====================
      case "proposal.save": {
        const jy = num(p.jalaliYear);
        const jm = num(p.jalaliMonth);
        const note = str(p.note);
        const status = str(p.status, "submitted") === "draft" ? "draft" : "submitted";
        if (jy < 1390 || jy > 1450 || jm < 1 || jm > 12)
          return errJson("ماه و سال شمسی نامعتبر است");

        const canActAsOther = me.role === "admin";
        const targetPersonnelId = me.personnelId
          ? canActAsOther && optNum(p.personnelId)
            ? num(p.personnelId)
            : me.personnelId
          : canActAsOther
            ? num(p.personnelId)
            : 0;
        if (!targetPersonnelId)
          return errJson("حساب کاربری شما به پرونده پرسنلی متصل نیست", 403);

        const person = (
          await db
            .select()
            .from(personnel)
            .where(eq(personnel.id, targetPersonnelId))
            .limit(1)
        )[0];
        if (!person || !person.unitId)
          return errJson("پرونده پرسنلی یا بخش محل خدمت شما مشخص نیست", 400);

        // Sanitize entries map
        const rawEntries =
          p.entries && typeof p.entries === "object" && !Array.isArray(p.entries)
            ? (p.entries as Record<string, unknown>)
            : {};
        const range = jalaliMonthRange(jy, jm);
        const cleanedEntries: Record<string, ShiftProposalEntry> = {};
        let selectedCount = 0;

        for (const [dateKey, val] of Object.entries(rawEntries)) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) continue;
          if (dateKey < range.startDateOnly || dateKey > range.endDateOnly) continue;
          if (!val || typeof val !== "object") continue;
          const obj = val as { mode?: unknown; shiftTypeId?: unknown; note?: unknown };
          const mode = obj.mode === "shift" || obj.mode === "rest" ? obj.mode : "any";
          const shiftTypeId = mode === "shift" ? optNum(obj.shiftTypeId) : null;
          if (mode === "shift" && !shiftTypeId) continue;
          const entryNote = str(obj.note);
          if (mode === "any" && !entryNote) continue;
          cleanedEntries[dateKey] = {
            mode,
            shiftTypeId,
            ...(entryNote ? { note: entryNote } : {}),
          };
          selectedCount++;
        }

        if (status === "submitted" && selectedCount === 0 && !note) {
          return errJson("قبل از ارسال به سرپرستار، حداقل برای چند روز پیشنهاد شیفت یا استراحت انتخاب کنید");
        }

        const now = new Date();
        const existing = await db
          .select()
          .from(shiftProposals)
          .where(
            and(
              eq(shiftProposals.personnelId, person.id),
              eq(shiftProposals.jalaliYear, jy),
              eq(shiftProposals.jalaliMonth, jm)
            )
          )
          .limit(1);

        let saved: typeof shiftProposals.$inferSelect;
        if (existing.length > 0) {
          const [upd] = await db
            .update(shiftProposals)
            .set({
              unitId: person.unitId,
              entries: cleanedEntries,
              note: note || null,
              status,
              submittedAt: status === "submitted" ? now : existing[0].submittedAt,
              updatedAt: now,
            })
            .where(eq(shiftProposals.id, existing[0].id))
            .returning();
          saved = upd;
        } else {
          const [ins] = await db
            .insert(shiftProposals)
            .values({
              personnelId: person.id,
              unitId: person.unitId,
              jalaliYear: jy,
              jalaliMonth: jm,
              entries: cleanedEntries,
              note: note || null,
              status,
              submittedAt: status === "submitted" ? now : null,
              updatedAt: now,
            })
            .returning();
          saved = ins;
        }

        await audit(
          me.id,
          status === "submitted" ? "submit_proposal" : "save",
          "shift_proposal",
          saved.id,
          null,
          { personnelId: person.id, unitId: person.unitId, jy, jm, status, days: selectedCount }
        );

        if (status === "submitted") {
          await notify(
            null,
            "پیشنهاد شیفت‌بندی پرستار برای سرپرستار",
            `${person.firstName} ${person.lastName} پیشنهاد شیفت‌بندی ماه ${FA_MONTHS[jm - 1]} ${toFaDigits(jy)} (${toFaDigits(selectedCount)} روز) را برای سرپرستار بخش ارسال کرد`
          );
        }

        return okJson({
          message:
            status === "submitted"
              ? `پیشنهاد شیفت‌بندی ${FA_MONTHS[jm - 1]} ${toFaDigits(jy)} با موفقیت برای سرپرستار بخش ارسال شد`
              : "پیشنهاد شیفت‌بندی به‌صورت پیش‌نویس ذخیره شد",
          proposal: {
            id: saved.id,
            personnelId: saved.personnelId,
            unitId: saved.unitId,
            jalaliYear: saved.jalaliYear,
            jalaliMonth: saved.jalaliMonth,
            entries: saved.entries || {},
            note: saved.note,
            status: saved.status,
            reviewNote: saved.reviewNote,
            submittedAt: saved.submittedAt ? saved.submittedAt.toISOString() : null,
            reviewedAt: saved.reviewedAt ? saved.reviewedAt.toISOString() : null,
            updatedAt: saved.updatedAt.toISOString(),
          },
        });
      }

      case "proposal.review": {
        if (!hasPermission(me, "schedule.manage"))
          return errJson("فقط سرپرستار یا مسئول برنامه‌ریزی بخش مجاز به بررسی پیشنهادها است", 403);
        const id = num(p.id);
        const status = str(p.status);
        const reviewNote = str(p.reviewNote);
        if (!["reviewed", "applied", "rejected"].includes(status))
          return errJson("وضعیت بررسی نامعتبر است");

        const before = (
          await db.select().from(shiftProposals).where(eq(shiftProposals.id, id)).limit(1)
        )[0];
        if (!before) return errJson("پیشنهاد شیفت‌بندی یافت نشد", 404);
        if (!canAccessUnit(me, before.unitId))
          return errJson("شما فقط مجاز به بررسی پیشنهادهای پرستاران بخش خودتان هستید", 403);

        const now = new Date();
        const [updated] = await db
          .update(shiftProposals)
          .set({
            status,
            reviewerId: me.id,
            reviewNote: reviewNote || null,
            reviewedAt: now,
            updatedAt: now,
          })
          .where(eq(shiftProposals.id, id))
          .returning();

        await audit(me.id, "review_proposal", "shift_proposal", id, { status: before.status }, {
          status,
          reviewNote,
        });
        await notify(
          null,
          "پاسخ سرپرستار به پیشنهاد شیفت",
          `پیشنهاد شیفت ماه ${FA_MONTHS[before.jalaliMonth - 1]} ${toFaDigits(before.jalaliYear)} توسط سرپرستار بررسی شد`
        );

        return okJson({
          message:
            status === "rejected"
              ? "پیشنهاد پرستار رد و نظر شما ثبت شد"
              : "نظر سرپرستار روی پیشنهاد پرستار ثبت شد",
          proposal: {
            ...updated,
            submittedAt: updated.submittedAt ? updated.submittedAt.toISOString() : null,
            reviewedAt: updated.reviewedAt ? updated.reviewedAt.toISOString() : null,
            updatedAt: updated.updatedAt.toISOString(),
          },
        });
      }

      case "proposal.applyToSchedule": {
        if (!hasPermission(me, "schedule.manage"))
          return errJson("فقط سرپرستار یا مسئول برنامه‌ریزی بخش مجاز به اعمال پیشنهادها است", 403);
        const proposalId = num(p.proposalId);
        const periodId = num(p.periodId);

        const [propRows, periodRows, allShifts] = await Promise.all([
          db.select().from(shiftProposals).where(eq(shiftProposals.id, proposalId)).limit(1),
          db.select().from(planningPeriods).where(eq(planningPeriods.id, periodId)).limit(1),
          db.select().from(shiftTypes),
        ]);
        const prop = propRows[0];
        const period = periodRows[0];
        if (!prop) return errJson("پیشنهاد شیفت‌بندی یافت نشد", 404);
        if (!period) return errJson("دوره برنامه‌ریزی یافت نشد", 404);
        if (!canAccessUnit(me, prop.unitId) || !canAccessUnit(me, period.unitId))
          return errJson("شما فقط به بخش خودتان دسترسی دارید", 403);
        if (period.status === "published" || period.status === "locked")
          return errJson("برنامه منتشر یا قفل‌شده قابل ویرایش نیست", 409);

        const shiftMap = new Map(allShifts.map((s) => [s.id, s]));
        const entries = (prop.entries as Record<string, ShiftProposalEntry>) || {};
        const sortedDates = Object.keys(entries).sort();

        let appliedCount = 0;
        let clearedRestCount = 0;
        const skipped: string[] = [];

        for (const ds of sortedDates) {
          if (ds < period.startDate || ds > period.endDate) continue;
          const entry = entries[ds];
          if (!entry || entry.mode === "any") continue;

          const existingOnDay = await db
            .select()
            .from(assignments)
            .where(
              and(
                eq(assignments.periodId, period.id),
                eq(assignments.personnelId, prop.personnelId),
                eq(assignments.date, ds)
              )
            );

          if (entry.mode === "rest") {
            if (existingOnDay.length > 0) {
              for (const old of existingOnDay) {
                await db.delete(assignments).where(eq(assignments.id, old.id));
              }
              clearedRestCount++;
            }
            continue;
          }

          if (entry.mode === "shift" && entry.shiftTypeId) {
            const shift = shiftMap.get(entry.shiftTypeId);
            if (!shift) continue;
            const conflicts = await validateAssignment({
              personnelId: prop.personnelId,
              unitId: prop.unitId,
              shiftTypeId: shift.id,
              date: ds,
              periodId: period.id,
              excludeAssignmentIds: existingOnDay.map((a) => a.id),
            });
            const mandatory = conflicts.filter((c) => c.severity === "mandatory");
            if (mandatory.length > 0) {
              skipped.push(`${formatJalali(ds)} (${shift.name}): ${mandatory[0].message}`);
              continue;
            }
            for (const old of existingOnDay) {
              await db.delete(assignments).where(eq(assignments.id, old.id));
            }
            const { startAt, endAt } = buildShiftInterval(ds, shift.startTime, shift.endTime);
            await db.insert(assignments).values({
              periodId: period.id,
              personnelId: prop.personnelId,
              unitId: prop.unitId,
              shiftTypeId: shift.id,
              date: ds,
              startAt,
              endAt,
              notes: entry.note ? `پیشنهاد پرستار: ${entry.note}` : "اعمال‌شده از پیشنهاد پرستار",
              createdBy: me.id,
            });
            appliedCount++;
          }
        }

        const reviewNote =
          skipped.length > 0
            ? `${toFaDigits(appliedCount)} شیفت پیشنهادی اعمال شد؛ ${toFaDigits(skipped.length)} روز به‌علت تعارض قوانین اعمال نشد.`
            : `پیشنهاد شیفت‌بندی (${toFaDigits(appliedCount)} شیفت${clearedRestCount > 0 ? ` و ${toFaDigits(clearedRestCount)} روز استراحت` : ""}) با موفقیت توسط سرپرستار روی برنامه اعمال شد.`;
        const nextStatus = appliedCount > 0 || clearedRestCount > 0 ? "applied" : "reviewed";
        const now = new Date();

        const [updatedProp] = await db
          .update(shiftProposals)
          .set({
            status: nextStatus,
            reviewerId: me.id,
            reviewNote,
            reviewedAt: now,
            updatedAt: now,
          })
          .where(eq(shiftProposals.id, prop.id))
          .returning();

        await audit(me.id, "apply_proposal", "shift_proposal", prop.id, null, {
          periodId: period.id,
          appliedCount,
          clearedRestCount,
          skippedCount: skipped.length,
        });

        const freshAssignments = await db
          .select()
          .from(assignments)
          .where(eq(assignments.periodId, period.id));

        return okJson({
          message: reviewNote,
          appliedCount,
          clearedRestCount,
          skipped,
          proposal: {
            ...updatedProp,
            submittedAt: updatedProp.submittedAt ? updatedProp.submittedAt.toISOString() : null,
            reviewedAt: updatedProp.reviewedAt ? updatedProp.reviewedAt.toISOString() : null,
            updatedAt: updatedProp.updatedAt.toISOString(),
          },
          assignments: freshAssignments.map((a) => ({
            id: a.id,
            periodId: a.periodId,
            personnelId: a.personnelId,
            unitId: a.unitId,
            shiftTypeId: a.shiftTypeId,
            date: a.date,
            status: a.status,
            notes: a.notes,
          })),
        });
      }

      // ==================== SELF PROFILE & PASSWORD (ALL ROLES) ====================
      case "profile.update": {
        const fullName = str(p.fullName);
        const phone = str(p.phone) || null;
        const emergencyPhone = p.emergencyPhone !== undefined ? str(p.emergencyPhone) || null : undefined;

        if (!fullName || fullName.length < 2)
          return errJson("نام و نام خانوادگی معتبر وارد کنید");
        if (phone && !/^[0-9۰-۹+\-\s]{7,20}$/.test(phone))
          return errJson("شماره تلفن واردشده معتبر نیست");

        const before = (await db.select().from(users).where(eq(users.id, me.id)).limit(1))[0];
        if (!before) return errJson("حساب کاربری یافت نشد", 404);

        await db
          .update(users)
          .set({ fullName, phone })
          .where(eq(users.id, me.id));

        // If user is linked to a personnel record, keep phone & emergencyPhone synced
        if (me.personnelId) {
          const persPatch: Partial<typeof personnel.$inferInsert> = {};
          if (phone !== null) persPatch.phone = phone;
          if (emergencyPhone !== undefined) persPatch.emergencyPhone = emergencyPhone;
          if (Object.keys(persPatch).length > 0) {
            await db.update(personnel).set(persPatch).where(eq(personnel.id, me.personnelId));
          }
        }

        await audit(
          me.id,
          "update_profile",
          "user",
          me.id,
          { fullName: before.fullName, phone: before.phone },
          { fullName, phone }
        );

        return okJson({
          message: "اطلاعات پروفایل شما با موفقیت ذخیره شد",
          profile: { fullName, phone, emergencyPhone: emergencyPhone ?? null },
        });
      }

      case "profile.changePassword": {
        const currentPassword = String(p.currentPassword ?? "");
        const newPassword = String(p.newPassword ?? "");
        const confirmPassword = String(p.confirmPassword ?? "");
        const revokeOthers = bool(p.revokeOthers);

        if (!currentPassword || !newPassword || !confirmPassword)
          return errJson("رمز عبور فعلی، رمز جدید و تکرار آن الزامی است");
        if (newPassword.length < 6)
          return errJson("رمز عبور جدید باید حداقل ۶ کاراکتر باشد");
        if (newPassword !== confirmPassword)
          return errJson("رمز عبور جدید و تکرار آن یکسان نیستند");
        if (newPassword === currentPassword)
          return errJson("رمز عبور جدید باید با رمز عبور فعلی متفاوت باشد");

        const row = (await db.select().from(users).where(eq(users.id, me.id)).limit(1))[0];
        if (!row) return errJson("حساب کاربری یافت نشد", 404);

        const validCurrent = await verifyPassword(currentPassword, row.passwordHash);
        if (!validCurrent) return errJson("رمز عبور فعلی نادرست است", 400);

        const nextHash = await hashPassword(newPassword);
        await db.update(users).set({ passwordHash: nextHash }).where(eq(users.id, me.id));

        let revokedCount = 0;
        if (revokeOthers && sessionCtx.activeTokenHash) {
          const revoked = await db
            .update(userSessions)
            .set({ revokedAt: new Date() })
            .where(
              and(
                eq(userSessions.userId, me.id),
                isNull(userSessions.revokedAt),
                ne(userSessions.tokenHash, sessionCtx.activeTokenHash)
              )
            )
            .returning({ id: userSessions.id });
          revokedCount = revoked.length;
        }

        await audit(me.id, "change_password", "user", me.id, null, {
          revokedOtherSessions: revokedCount,
        });

        return okJson({
          message:
            revokedCount > 0
              ? `رمز عبور شما با موفقیت تغییر یافت و ${toFaDigits(revokedCount)} نشست دیگر باطل شد`
              : "رمز عبور شما با موفقیت تغییر یافت",
          revokedCount,
        });
      }

      case "profile.revokeOtherSessions": {
        if (!sessionCtx.activeTokenHash)
          return errJson("شناسه نشست فعلی قابل تشخیص نیست", 400);

        const revoked = await db
          .update(userSessions)
          .set({ revokedAt: new Date() })
          .where(
            and(
              eq(userSessions.userId, me.id),
              isNull(userSessions.revokedAt),
              ne(userSessions.tokenHash, sessionCtx.activeTokenHash)
            )
          )
          .returning({ id: userSessions.id });

        await audit(me.id, "revoke_sessions", "user", me.id, null, {
          revokedCount: revoked.length,
        });

        return okJson({
          message:
            revoked.length > 0
              ? `${toFaDigits(revoked.length)} نشست فعال دیگر با موفقیت بسته شد`
              : "نشست فعال دیگری به جز دستگاه فعلی وجود ندارد",
          revokedCount: revoked.length,
        });
      }

      // ==================== INTERNAL CHAT & MESSAGING (PERMISSION-CONTROLLED) ====================
      case "message.send": {
        if (!me.canSendMessages) {
          return errJson(
            "شما مجوز ارسال پیام در چت داخلی را ندارید؛ مدیر سامانه باید دسترسی «ارسال پیام» را فعال کند",
            403
          );
        }
        const recipientId = num(p.recipientId);
        const subject = str(p.subject) || null;
        const msgBody = str(p.body);

        if (!recipientId) return errJson("انتخاب گیرنده پیام الزامی است");
        if (recipientId === me.id) return errJson("نمی‌توانید به خودتان پیام ارسال کنید");
        if (!msgBody) return errJson("متن پیام نمی‌تواند خالی باشد");
        if (msgBody.length > 2000) return errJson("متن پیام نباید بیش از ۲۰۰۰ کاراکتر باشد");

        const [recRows, allRoles] = await Promise.all([
          db.select().from(users).where(eq(users.id, recipientId)).limit(1),
          db.select().from(roles),
        ]);
        const recipient = recRows[0];
        if (!recipient || !recipient.isActive)
          return errJson("کاربر گیرنده یافت نشد یا غیرفعال است", 404);

        const recRole = allRoles.find((r) => r.code === recipient.role);
        const recPerms = Array.isArray(recRole?.permissions) ? recRole.permissions : [];
        const recCaps = resolveChatCapabilities({
          role: recipient.role,
          chatAccess: recipient.chatAccess,
          permissions: recPerms,
        });
        if (!recCaps.canView && me.role !== "admin") {
          return errJson(
            `دسترسی چت داخلی برای «${recipient.fullName}» توسط مدیر سامانه فعال نشده است`,
            403
          );
        }

        const [inserted] = await db
          .insert(messages)
          .values({
            senderId: me.id,
            recipientId,
            subject,
            body: msgBody,
          })
          .returning();

        await notify(
          recipientId,
          `پیام جدید از ${me.fullName}`,
          msgBody.length > 90 ? `${msgBody.slice(0, 90)}...` : msgBody
        );

        return okJson({
          message: "پیام ارسال شد",
          chatMessage: {
            id: inserted.id,
            senderId: inserted.senderId,
            recipientId: inserted.recipientId,
            subject: inserted.subject,
            body: inserted.body,
            isRead: inserted.isRead,
            readAt: inserted.readAt ? inserted.readAt.toISOString() : null,
            createdAt: inserted.createdAt.toISOString(),
          },
        });
      }

      case "message.broadcast": {
        if (!me.canBroadcastMessages) {
          return errJson("شما مجوز ارسال پیام گروهی را ندارید", 403);
        }
        const scope = str(p.scope, "all");
        const targetUnitId = optNum(p.unitId);
        const targetRole = str(p.roleCode);
        const subject = str(p.subject) || "پیام گروهی";
        const msgBody = str(p.body);

        if (!msgBody) return errJson("متن پیام گروهی الزامی است");
        if (msgBody.length > 2000) return errJson("متن پیام نباید بیش از ۲۰۰۰ کاراکتر باشد");

        const [allActiveUsers, allRoles] = await Promise.all([
          db.select().from(users).where(eq(users.isActive, true)),
          db.select().from(roles),
        ]);
        const roleMap = new Map(allRoles.map((r) => [r.code, r]));

        const recipients = allActiveUsers.filter((u) => {
          if (u.id === me.id) return false;
          const rRow = roleMap.get(u.role);
          const perms = Array.isArray(rRow?.permissions) ? rRow.permissions : [];
          const caps = resolveChatCapabilities({
            role: u.role,
            chatAccess: u.chatAccess,
            permissions: perms,
          });
          if (!caps.canView) return false;
          if (scope === "unit") return targetUnitId !== null && u.unitId === targetUnitId;
          if (scope === "role") return Boolean(targetRole) && u.role === targetRole;
          return true;
        });

        if (recipients.length === 0) {
          return errJson("هیچ کاربر فعالی با دسترسی پیام‌رسانی در گروه انتخاب‌شده یافت نشد", 400);
        }

        const formattedSubject = subject.startsWith("[پیام گروهی]")
          ? subject
          : `[پیام گروهی] ${subject}`;

        for (const rec of recipients) {
          await db.insert(messages).values({
            senderId: me.id,
            recipientId: rec.id,
            subject: formattedSubject,
            body: msgBody,
          });
        }

        await audit(me.id, "broadcast_message", "message", 0, null, {
          scope,
          targetUnitId,
          targetRole,
          recipientCount: recipients.length,
          subject: formattedSubject,
        });
        await notify(
          null,
          formattedSubject,
          `ارسال‌شده توسط ${me.fullName} به ${toFaDigits(recipients.length)} نفر`
        );

        return okJson({
          message: `پیام گروهی با موفقیت برای ${toFaDigits(recipients.length)} نفر ارسال شد`,
          sentCount: recipients.length,
        });
      }

      case "message.markRead": {
        if (!me.canViewMessages) return errJson("دسترسی مشاهده پیام‌ها را ندارید", 403);
        const peerId = optNum(p.peerId);
        const now = new Date();
        if (peerId) {
          await db
            .update(messages)
            .set({ isRead: true, readAt: now })
            .where(
              and(
                eq(messages.senderId, peerId),
                eq(messages.recipientId, me.id),
                eq(messages.isRead, false)
              )
            );
        } else {
          await db
            .update(messages)
            .set({ isRead: true, readAt: now })
            .where(and(eq(messages.recipientId, me.id), eq(messages.isRead, false)));
        }
        return okJson({ message: "پیام‌ها به عنوان خوانده‌شده علامت خوردند" });
      }

      case "message.delete": {
        if (!me.canViewMessages) return errJson("دسترسی ندارید", 403);
        const id = num(p.id);
        const row = (await db.select().from(messages).where(eq(messages.id, id)).limit(1))[0];
        if (!row) return errJson("پیام یافت نشد", 404);
        if (row.senderId !== me.id && me.role !== "admin") {
          return errJson("فقط ارسال‌کننده پیام یا مدیر کل مجاز به حذف پیام است", 403);
        }
        await db.delete(messages).where(eq(messages.id, id));
        return okJson({ message: "پیام حذف شد", id });
      }

      // ==================== ATTENDANCE, DELAY & PAYROLL APPROVAL ====================
      case "attendance.save": {
        if (!hasPermission(me, "schedule.manage") && !hasPermission(me, "reports.view"))
          return errJson("شما مجوز ثبت کارکرد واقعی و تأخیر را ندارید", 403);
        const periodId = num(p.periodId);
        const personnelId = num(p.personnelId);
        const delayMinutes = Math.max(0, Math.min(2000, num(p.delayMinutes, 0)));
        const actualWorkedHours = optNum(p.actualWorkedHours);
        const approve = bool(p.approve);
        const notes = str(p.notes) || null;

        if (!periodId || !personnelId) return errJson("دوره و پرسنل الزامی است");

        const [periodRow, personRow] = await Promise.all([
          db.select().from(planningPeriods).where(eq(planningPeriods.id, periodId)).limit(1),
          db.select().from(personnel).where(eq(personnel.id, personnelId)).limit(1),
        ]);
        const period = periodRow[0];
        const person = personRow[0];
        if (!period || !person) return errJson("دوره یا پرونده پرسنلی یافت نشد", 404);
        const targetUnitId = person.unitId || period.unitId || 0;
        if (!canAccessUnit(me, targetUnitId))
          return errJson("شما فقط مجاز به ثبت کارکرد بخش خودتان هستید", 403);

        if (approve && !hasPermission(me, "schedule.approve") && !hasPermission(me, "personnel.manage")) {
          return errJson("شما مجوز تأیید نهایی کارکرد جهت ارسال به حقوق و دستمزد را ندارید", 403);
        }

        const now = new Date();
        const nextStatus = approve ? "approved" : "draft";

        const [saved] = await db
          .insert(attendanceRecords)
          .values({
            periodId,
            personnelId,
            unitId: targetUnitId,
            actualWorkedHours,
            delayMinutes,
            status: nextStatus,
            approvedBy: approve ? me.id : null,
            approvedAt: approve ? now : null,
            notes,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: [attendanceRecords.periodId, attendanceRecords.personnelId],
            set: {
              actualWorkedHours,
              delayMinutes,
              status: nextStatus,
              approvedBy: approve ? me.id : null,
              approvedAt: approve ? now : null,
              notes,
              updatedAt: now,
            },
          })
          .returning();

        await audit(me.id, approve ? "review" : "save", "personnel", personnelId, null, {
          type: "attendance",
          periodId,
          delayMinutes,
          actualWorkedHours,
          status: nextStatus,
        });

        return okJson({
          message: approve
            ? `کارکرد و تأخیر «${person.firstName} ${person.lastName}» تأیید شد`
            : `کارکرد واقعی و تأخیر «${person.firstName} ${person.lastName}» ذخیره شد`,
          record: {
            ...saved,
            approvedAt: saved.approvedAt ? saved.approvedAt.toISOString() : null,
            updatedAt: saved.updatedAt.toISOString(),
          },
        });
      }

      // ==================== EXECUTIVE DIRECTIVES (HOSPITAL DIRECTOR / DEPUTY NURSING) ====================
      case "oversight.sendDirective": {
        const canDirect =
          hasPermission(me, "hospital.dashboard") || hasPermission(me, "deputy.oversight");
        if (!canDirect)
          return errJson("شما مجوز ارسال ابلاغیه یا تذکر مدیریتی را ندارید", 403);

        const targetHospitalId = optNum(p.hospitalId);
        const targetUnitId = optNum(p.unitId);
        const subject = str(p.subject) || "ابلاغیه و تذکر مدیریتی";
        const bodyText = str(p.body);
        if (!bodyText) return errJson("متن ابلاغیه یا تذکر الزامی است");

        const isDeputyLevel = hasPermission(me, "deputy.oversight") || me.role === "admin";
        if (!isDeputyLevel && me.hospitalId && targetHospitalId && targetHospitalId !== me.hospitalId) {
          return errJson("رئیس بیمارستان فقط مجاز به ارسال دستور در بیمارستان خود است", 403);
        }

        const effectiveHospitalId = isDeputyLevel ? targetHospitalId : me.hospitalId;

        const allActiveUsers = await db.select().from(users).where(eq(users.isActive, true));
        const targetRoles = new Set([
          "hospital_manager",
          "nursing_manager",
          "metron",
          "supervisor",
          "head_nurse",
          "unit_manager",
          "planner",
        ]);

        const recipients = allActiveUsers.filter((u) => {
          if (u.id === me.id) return false;
          if (!targetRoles.has(u.role)) return false;
          if (targetUnitId) return u.unitId === targetUnitId || u.role === "nursing_manager" || u.role === "metron";
          if (effectiveHospitalId) return u.hospitalId === effectiveHospitalId;
          return true;
        });

        const prefix = isDeputyLevel ? "[ابلاغیه معاونت درمان]" : "[دستور رئیس بیمارستان]";
        const fullSubject = subject.startsWith("[") ? subject : `${prefix} ${subject}`;

        for (const rec of recipients) {
          await db.insert(messages).values({
            senderId: me.id,
            recipientId: rec.id,
            subject: fullSubject,
            body: bodyText,
          });
          await notify(rec.id, fullSubject, bodyText.slice(0, 140));
        }

        if (recipients.length === 0) {
          await notify(null, fullSubject, bodyText.slice(0, 140));
        }

        await audit(me.id, "send_directive", "message", 0, null, {
          hospitalId: effectiveHospitalId,
          unitId: targetUnitId,
          recipientCount: recipients.length,
          subject: fullSubject,
        });

        return okJson({
          message:
            recipients.length > 0
              ? `ابلاغیه با موفقیت برای ${toFaDigits(recipients.length)} مدیر/سرپرستار مرتبط ارسال و در پیام‌ها ثبت شد`
              : "ابلاغیه در مرکز اعلان‌ها و حسابرسی سامانه ثبت شد",
          sentCount: recipients.length,
        });
      }

      default:
        return errJson("عملیات درخواستی پشتیبانی نمی‌شود", 400);
    }
  } catch (err) {
    console.error("API /api/action error:", err);
    const msg =
      err instanceof Error && err.message ? err.message : "خطا در اجرای عملیات؛ لطفاً دوباره تلاش کنید";
    return errJson(msg, 400);
  }
}

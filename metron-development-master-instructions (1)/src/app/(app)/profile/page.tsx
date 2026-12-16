import { db } from "@/db";
import { hospitals, personnel, units, userSessions, users } from "@/db/schema";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { getSessionContext } from "@/lib/auth";
import { PERMISSION_CATALOG } from "@/lib/permissions";
import ProfileWorkbench from "@/components/profile-workbench";

function describeDevice(ua: string | null): string {
  if (!ua) return "مرورگر وب";
  const lower = ua.toLowerCase();
  const os = lower.includes("android")
    ? "اندروید"
    : lower.includes("iphone") || lower.includes("ipad")
      ? "آیفون / iOS"
      : lower.includes("windows")
        ? "ویندوز"
        : lower.includes("mac os") || lower.includes("macintosh")
          ? "مک"
          : lower.includes("linux")
            ? "لینوکس"
            : "دستگاه ناشناس";
  const browser = lower.includes("edg/")
    ? "اج (Edge)"
    : lower.includes("firefox")
      ? "فایرفاکس"
      : lower.includes("chrome")
        ? "کروم"
        : lower.includes("safari")
          ? "سافاری"
          : "مرورگر";
  return `${browser} (${os})`;
}

export default async function ProfilePage() {
  const { user: me, activeTokenHash } = await getSessionContext();
  if (!me) return null;

  const now = new Date();
  const [userRows, allHospitals, allUnits, personRows, activeSessions] = await Promise.all([
    db.select().from(users).where(eq(users.id, me.id)).limit(1),
    db.select().from(hospitals),
    db.select().from(units),
    me.personnelId
      ? db.select().from(personnel).where(eq(personnel.id, me.personnelId)).limit(1)
      : Promise.resolve([]),
    db
      .select()
      .from(userSessions)
      .where(
        and(
          eq(userSessions.userId, me.id),
          isNull(userSessions.revokedAt),
          gt(userSessions.expiresAt, now)
        )
      )
      .orderBy(desc(userSessions.createdAt))
      .limit(15),
  ]);

  const uRow = userRows[0];
  const pRow = personRows[0] || null;
  const uUnit = me.unitId ? allUnits.find((u) => u.id === me.unitId) || null : null;
  const hId = me.hospitalId || uUnit?.hospitalId || null;
  const uHospital = hId ? allHospitals.find((h) => h.id === hId) || null : null;

  const permLabelMap = new Map<string, string>(
    PERMISSION_CATALOG.map((item) => [item.key, item.label])
  );

  return (
    <ProfileWorkbench
      initial={{
        id: me.id,
        username: me.username,
        fullName: uRow?.fullName || me.fullName,
        phone: uRow?.phone || pRow?.phone || null,
        emergencyPhone: pRow?.emergencyPhone || null,
        role: me.role,
        roleName: me.roleName,
        hospitalName: uHospital?.name || null,
        unitName: uUnit?.name || null,
        personnelCode: pRow?.personnelCode || null,
        employmentType: pRow?.employmentType || null,
        lastLoginAt: uRow?.lastLoginAt ? uRow.lastLoginAt.toISOString() : null,
        createdAt: uRow?.createdAt ? uRow.createdAt.toISOString() : now.toISOString(),
        canViewMessages: me.canViewMessages,
        canSendMessages: me.canSendMessages,
        canBroadcastMessages: me.canBroadcastMessages,
        permissionLabels: me.permissions.map((k) => permLabelMap.get(k) || k),
        activeSessions: activeSessions.map((s) => ({
          id: s.id,
          deviceLabel: describeDevice(s.userAgent),
          isCurrent: Boolean(activeTokenHash && s.tokenHash === activeTokenHash),
          createdAt: s.createdAt.toISOString(),
          expiresAt: s.expiresAt.toISOString(),
        })),
      }}
    />
  );
}

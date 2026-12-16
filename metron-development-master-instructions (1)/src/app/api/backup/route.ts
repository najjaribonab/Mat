import { db } from "@/db";
import { users, hospitals, units, personnel, shiftTypes, assignments, requests, auditLogs } from "@/db/schema";
import { getSessionUser, hasPermission } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await getSessionUser(req);
  if (!user) return new Response("احراز هویت لازم است", { status: 401 });
  if (!hasPermission(user, "backups.manage")) return new Response("دسترسی ندارید", { status: 403 });

  const [u, h, un, p, s, a, r, logs] = await Promise.all([
    db.select().from(users),
    db.select().from(hospitals),
    db.select().from(units),
    db.select().from(personnel),
    db.select().from(shiftTypes),
    db.select().from(assignments),
    db.select().from(requests),
    db.select().from(auditLogs),
  ]);

  const backup = {
    exportedAt: new Date().toISOString(),
    exportedBy: user.username,
    users: u.map(({ passwordHash, ...rest }) => rest),
    hospitals: h,
    units: un,
    personnel: p,
    shiftTypes: s,
    assignments: a,
    requests: r,
    auditLogs: logs,
  };

  return new Response(JSON.stringify(backup, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": "attachment; filename=metron-backup.json",
    },
  });
}

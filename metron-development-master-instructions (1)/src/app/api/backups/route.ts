import { db } from "@/db";
import { users, hospitals, units, personnel, shiftTypes, assignments, requests, auditLogs, backups } from "@/db/schema";
import { getSessionUser, hasPermission } from "@/lib/auth";
import { desc } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const user = await getSessionUser(req);
  if (!user) return Response.json({ error: "احراز هویت لازم است" }, { status: 401 });
  if (!hasPermission(user, "backups.manage")) return Response.json({ error: "دسترسی ندارید" }, { status: 403 });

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

  const data = {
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

  const [row] = await db.insert(backups).values({ createdBy: user.id, data: data as never }).returning();
  return Response.json({ id: row.id, createdAt: row.createdAt });
}

export async function GET(req: Request) {
  const user = await getSessionUser(req);
  if (!user) return Response.json({ error: "احراز هویت لازم است" }, { status: 401 });
  if (!hasPermission(user, "backups.manage")) return Response.json({ error: "دسترسی ندارید" }, { status: 403 });
  const list = await db.select({ id: backups.id, createdAt: backups.createdAt }).from(backups).orderBy(desc(backups.createdAt)).limit(20);
  return Response.json(list);
}

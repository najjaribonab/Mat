import type { planningPeriods, auditLogs } from "@/db/schema";

export type PlanningPeriod = typeof planningPeriods.$inferSelect;
export type AuditLog = typeof auditLogs.$inferSelect;

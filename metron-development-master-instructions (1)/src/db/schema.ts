import { pgTable, serial, varchar, text, integer, doublePrecision, boolean, timestamp, date, time, jsonb, uniqueIndex, index } from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  username: varchar("username", { length: 64 }).notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  fullName: varchar("full_name", { length: 128 }).notNull(),
  phone: varchar("phone", { length: 32 }),
  role: varchar("role", { length: 32 }).notNull().default("staff"),
  chatAccess: varchar("chat_access", { length: 24 }).notNull().default("inherit"),
  hospitalId: integer("hospital_id"),
  unitId: integer("unit_id"),
  personnelId: integer("personnel_id"),
  isActive: boolean("is_active").notNull().default(true),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const hospitals = pgTable("hospitals", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 256 }).notNull(),
  code: varchar("code", { length: 32 }).notNull().unique(),
  address: text("address"),
  phone: varchar("phone", { length: 32 }),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const units = pgTable("units", {
  id: serial("id").primaryKey(),
  hospitalId: integer("hospital_id").notNull(),
  name: varchar("name", { length: 256 }).notNull(),
  code: varchar("code", { length: 32 }).notNull(),
  managerName: varchar("manager_name", { length: 128 }),
  minStaff: integer("min_staff").notNull().default(1),
  maxStaff: integer("max_staff").notNull().default(20),
  hardshipReductionHours: doublePrecision("hardship_reduction_hours").notNull().default(1),
  isSpecialWard: boolean("is_special_ward").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const jobGroups = pgTable("job_groups", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 128 }).notNull(),
  code: varchar("code", { length: 32 }).notNull().unique(),
  isActive: boolean("is_active").notNull().default(true),
});

export const skills = pgTable("skills", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 128 }).notNull(),
  code: varchar("code", { length: 32 }).notNull().unique(),
});

export const personnel = pgTable("personnel", {
  id: serial("id").primaryKey(),
  personnelCode: varchar("personnel_code", { length: 32 }).notNull().unique(),
  firstName: varchar("first_name", { length: 64 }).notNull(),
  lastName: varchar("last_name", { length: 64 }).notNull(),
  nationalCode: varchar("national_code", { length: 16 }),
  specialty: varchar("specialty", { length: 128 }),
  phone: varchar("phone", { length: 32 }),
  emergencyPhone: varchar("emergency_phone", { length: 32 }),
  jobGroupId: integer("job_group_id"),
  unitId: integer("unit_id"),
  employmentType: varchar("employment_type", { length: 64 }).default("رسمی"),
  status: varchar("status", { length: 32 }).notNull().default("active"),
  hireDate: date("hire_date"),
  requiredHoursMonthly: integer("required_hours_monthly").notNull().default(176),
  maxConsecutiveShifts: integer("max_consecutive_shifts").notNull().default(5),
  minRestHours: integer("min_rest_hours").notNull().default(11),
  maxNightPerMonth: integer("max_night_per_month").notNull().default(10),
  yearsOfService: integer("years_of_service").notNull().default(0),
  hardshipReductionHours: doublePrecision("hardship_reduction_hours").notNull().default(1),
  isRotatingShift: boolean("is_rotating_shift").notNull().default(true),
  nursingPassHoursMonthly: integer("nursing_pass_hours_monthly").notNull().default(0),
  productivityLawEnabled: boolean("productivity_law_enabled").notNull().default(true),
  overtimeConsent: boolean("overtime_consent").notNull().default(true),
  allowedShiftTypeIds: jsonb("allowed_shift_type_ids").$type<number[]>().default([]),
  skillIds: jsonb("skill_ids").$type<number[]>().default([]),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const shiftTypes = pgTable("shift_types", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 128 }).notNull(),
  code: varchar("code", { length: 32 }).notNull().unique(),
  startTime: time("start_time").notNull(),
  endTime: time("end_time").notNull(),
  durationMinutes: integer("duration_minutes").notNull().default(480),
  restMinutes: integer("rest_minutes").notNull().default(30),
  type: varchar("type", { length: 32 }).notNull().default("morning"),
  color: varchar("color", { length: 16 }).notNull().default("#3b82f6"),
  weight: integer("weight").notNull().default(1),
  isActive: boolean("is_active").notNull().default(true),
});

export const holidays = pgTable("holidays", {
  id: serial("id").primaryKey(),
  date: date("date").notNull(),
  title: varchar("title", { length: 256 }).notNull(),
  isOfficial: boolean("is_official").notNull().default(true),
  hospitalId: integer("hospital_id"),
});

export const rules = pgTable("rules", {
  id: serial("id").primaryKey(),
  title: varchar("title", { length: 256 }).notNull(),
  description: text("description"),
  scope: varchar("scope", { length: 32 }).notNull().default("hospital"),
  scopeId: integer("scope_id"),
  type: varchar("type", { length: 64 }).notNull(),
  severity: varchar("severity", { length: 32 }).notNull().default("mandatory"),
  priority: integer("priority").notNull().default(1),
  config: jsonb("config").$type<Record<string, unknown>>().default({}),
  isActive: boolean("is_active").notNull().default(true),
});

export const planningPeriods = pgTable("planning_periods", {
  id: serial("id").primaryKey(),
  title: varchar("title", { length: 256 }).notNull(),
  hospitalId: integer("hospital_id").notNull(),
  unitId: integer("unit_id"),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  status: varchar("status", { length: 32 }).notNull().default("draft"),
  version: integer("version").notNull().default(1),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const staffingNeeds = pgTable("staffing_needs", {
  id: serial("id").primaryKey(),
  unitId: integer("unit_id").notNull(),
  shiftTypeId: integer("shift_type_id").notNull(),
  date: date("date").notNull(),
  minCount: integer("min_count").notNull().default(1),
  targetCount: integer("target_count").notNull().default(1),
  requiredSkillIds: jsonb("required_skill_ids").$type<number[]>().default([]),
}, (t) => [uniqueIndex("staffing_needs_unique").on(t.unitId, t.shiftTypeId, t.date)]);

export const assignments = pgTable("assignments", {
  id: serial("id").primaryKey(),
  periodId: integer("period_id").notNull(),
  personnelId: integer("personnel_id").notNull(),
  unitId: integer("unit_id").notNull(),
  shiftTypeId: integer("shift_type_id").notNull(),
  date: date("date").notNull(),
  startAt: timestamp("start_at", { withTimezone: true }).notNull(),
  endAt: timestamp("end_at", { withTimezone: true }).notNull(),
  status: varchar("status", { length: 32 }).notNull().default("planned"),
  notes: text("notes"),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("assignments_period_idx").on(t.periodId), index("assignments_personnel_idx").on(t.personnelId)]);

export const requests = pgTable("requests", {
  id: serial("id").primaryKey(),
  personnelId: integer("personnel_id").notNull(),
  type: varchar("type", { length: 32 }).notNull(),
  title: varchar("title", { length: 256 }).notNull(),
  description: text("description"),
  startDate: date("start_date"),
  endDate: date("end_date"),
  targetDate: date("target_date"),
  replacementPersonnelId: integer("replacement_personnel_id"),
  requestedShiftTypeId: integer("requested_shift_type_id"),
  leaveSubtype: varchar("leave_subtype", { length: 64 }),
  hourlyLeaveHours: doublePrecision("hourly_leave_hours"),
  submittedBy: integer("submitted_by"),
  status: varchar("status", { length: 32 }).notNull().default("pending_nursing"),
  reviewerId: integer("reviewer_id"),
  reviewNote: text("review_note"),
  appliedAt: timestamp("applied_at", { withTimezone: true }),
  appliedSummary: text("applied_summary"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const personnelTransfers = pgTable("personnel_transfers", {
  id: serial("id").primaryKey(),
  personnelId: integer("personnel_id").notNull(),
  fromUnitId: integer("from_unit_id"),
  toUnitId: integer("to_unit_id").notNull(),
  effectiveDate: date("effective_date").notNull(),
  reason: text("reason"),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("personnel_transfers_person_idx").on(t.personnelId)]);

export type ShiftProposalEntry = {
  mode: "shift" | "rest" | "any";
  shiftTypeId: number | null;
  note?: string;
};

export const shiftProposals = pgTable("shift_proposals", {
  id: serial("id").primaryKey(),
  personnelId: integer("personnel_id").notNull(),
  unitId: integer("unit_id").notNull(),
  jalaliYear: integer("jalali_year").notNull(),
  jalaliMonth: integer("jalali_month").notNull(),
  entries: jsonb("entries").$type<Record<string, ShiftProposalEntry>>().notNull().default({}),
  note: text("note"),
  status: varchar("status", { length: 32 }).notNull().default("submitted"),
  reviewerId: integer("reviewer_id"),
  reviewNote: text("review_note"),
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  uniqueIndex("shift_proposals_person_month_unique").on(t.personnelId, t.jalaliYear, t.jalaliMonth),
  index("shift_proposals_unit_month_idx").on(t.unitId, t.jalaliYear, t.jalaliMonth),
]);

export const messages = pgTable("messages", {
  id: serial("id").primaryKey(),
  senderId: integer("sender_id").notNull(),
  recipientId: integer("recipient_id").notNull(),
  subject: varchar("subject", { length: 200 }),
  body: text("body").notNull(),
  isRead: boolean("is_read").notNull().default(false),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  index("messages_sender_idx").on(t.senderId),
  index("messages_recipient_idx").on(t.recipientId),
]);

export const attendanceRecords = pgTable("attendance_records", {
  id: serial("id").primaryKey(),
  periodId: integer("period_id").notNull(),
  personnelId: integer("personnel_id").notNull(),
  unitId: integer("unit_id").notNull(),
  actualWorkedHours: doublePrecision("actual_worked_hours"),
  delayMinutes: integer("delay_minutes").notNull().default(0),
  status: varchar("status", { length: 24 }).notNull().default("draft"),
  approvedBy: integer("approved_by"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  notes: text("notes"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  uniqueIndex("attendance_period_person_unique").on(t.periodId, t.personnelId),
]);

export const auditLogs = pgTable("audit_logs", {
  id: serial("id").primaryKey(),
  userId: integer("user_id"),
  action: varchar("action", { length: 64 }).notNull(),
  entity: varchar("entity", { length: 64 }).notNull(),
  entityId: integer("entity_id"),
  before: jsonb("before"),
  after: jsonb("after"),
  reason: text("reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const notifications = pgTable("notifications", {
  id: serial("id").primaryKey(),
  userId: integer("user_id"),
  title: varchar("title", { length: 256 }).notNull(),
  message: text("message").notNull(),
  isRead: boolean("is_read").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const settings = pgTable("settings", {
  key: varchar("key", { length: 64 }).primaryKey(),
  value: jsonb("value").notNull(),
});

export const backups = pgTable("backups", {
  id: serial("id").primaryKey(),
  createdBy: integer("created_by"),
  data: jsonb("data").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const userSessions = pgTable("user_sessions", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
  userAgent: text("user_agent"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("user_sessions_user_idx").on(t.userId)]);

export const roles = pgTable("roles", {
  id: serial("id").primaryKey(),
  code: varchar("code", { length: 64 }).notNull().unique(),
  name: varchar("name", { length: 128 }).notNull(),
  description: text("description"),
  permissions: jsonb("permissions").$type<string[]>().notNull().default([]),
  isSystem: boolean("is_system").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

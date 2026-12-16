import "server-only";
import bcrypt from "bcryptjs";
import * as jalaali from "jalaali-js";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { roles } from "@/db/schema";
import { DEFAULT_ROLES } from "@/lib/permissions";
import { FA_MONTHS, toFaDigits } from "@/lib/jalali";

const globalForBootstrap = globalThis as typeof globalThis & {
  __metronBootstrapPromise?: Promise<void>;
  __metronBootstrapped?: boolean;
};

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

async function runBootstrap(): Promise<void> {
  // 1. Ensure all 20 tables exist (matches src/db/schema.ts)
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS users (
      id serial PRIMARY KEY,
      username varchar(64) NOT NULL UNIQUE,
      password_hash text NOT NULL,
      full_name varchar(128) NOT NULL,
      phone varchar(32),
      role varchar(32) NOT NULL DEFAULT 'staff',
      chat_access varchar(24) NOT NULL DEFAULT 'inherit',
      hospital_id integer,
      unit_id integer,
      personnel_id integer,
      is_active boolean NOT NULL DEFAULT true,
      last_login_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `);
  await db.execute(sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS phone varchar(32);`);
  await db.execute(sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS chat_access varchar(24) NOT NULL DEFAULT 'inherit';`);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS hospitals (
      id serial PRIMARY KEY,
      name varchar(256) NOT NULL,
      code varchar(32) NOT NULL UNIQUE,
      address text,
      phone varchar(32),
      is_active boolean NOT NULL DEFAULT true,
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS units (
      id serial PRIMARY KEY,
      hospital_id integer NOT NULL,
      name varchar(256) NOT NULL,
      code varchar(32) NOT NULL,
      manager_name varchar(128),
      min_staff integer NOT NULL DEFAULT 1,
      max_staff integer NOT NULL DEFAULT 20,
      hardship_reduction_hours double precision NOT NULL DEFAULT 1,
      is_active boolean NOT NULL DEFAULT true,
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `);
  await db.execute(sql`ALTER TABLE units ADD COLUMN IF NOT EXISTS hardship_reduction_hours double precision NOT NULL DEFAULT 1;`);
  await db.execute(sql`ALTER TABLE units ADD COLUMN IF NOT EXISTS is_special_ward boolean NOT NULL DEFAULT false;`);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS job_groups (
      id serial PRIMARY KEY,
      name varchar(128) NOT NULL,
      code varchar(32) NOT NULL UNIQUE,
      is_active boolean NOT NULL DEFAULT true
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS skills (
      id serial PRIMARY KEY,
      name varchar(128) NOT NULL,
      code varchar(32) NOT NULL UNIQUE
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS personnel (
      id serial PRIMARY KEY,
      personnel_code varchar(32) NOT NULL UNIQUE,
      first_name varchar(64) NOT NULL,
      last_name varchar(64) NOT NULL,
      national_code varchar(16),
      specialty varchar(128),
      phone varchar(32),
      emergency_phone varchar(32),
      job_group_id integer,
      unit_id integer,
      employment_type varchar(64) DEFAULT 'رسمی',
      status varchar(32) NOT NULL DEFAULT 'active',
      hire_date date,
      required_hours_monthly integer NOT NULL DEFAULT 176,
      max_consecutive_shifts integer NOT NULL DEFAULT 5,
      min_rest_hours integer NOT NULL DEFAULT 11,
      max_night_per_month integer NOT NULL DEFAULT 10,
      allowed_shift_type_ids jsonb DEFAULT '[]'::jsonb,
      skill_ids jsonb DEFAULT '[]'::jsonb,
      notes text,
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `);

  // Safe column migrations for older DB snapshots
  await db.execute(sql`ALTER TABLE personnel ADD COLUMN IF NOT EXISTS national_code varchar(16);`);
  await db.execute(sql`ALTER TABLE personnel ADD COLUMN IF NOT EXISTS specialty varchar(128);`);
  await db.execute(sql`ALTER TABLE personnel ADD COLUMN IF NOT EXISTS years_of_service integer NOT NULL DEFAULT 0;`);
  await db.execute(sql`ALTER TABLE personnel ADD COLUMN IF NOT EXISTS hardship_reduction_hours double precision NOT NULL DEFAULT 1;`);
  await db.execute(sql`ALTER TABLE personnel ADD COLUMN IF NOT EXISTS is_rotating_shift boolean NOT NULL DEFAULT true;`);
  await db.execute(sql`ALTER TABLE personnel ADD COLUMN IF NOT EXISTS nursing_pass_hours_monthly integer NOT NULL DEFAULT 0;`);
  await db.execute(sql`ALTER TABLE personnel ADD COLUMN IF NOT EXISTS productivity_law_enabled boolean NOT NULL DEFAULT true;`);
  await db.execute(sql`ALTER TABLE personnel ADD COLUMN IF NOT EXISTS overtime_consent boolean NOT NULL DEFAULT true;`);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS shift_types (
      id serial PRIMARY KEY,
      name varchar(128) NOT NULL,
      code varchar(32) NOT NULL UNIQUE,
      start_time time NOT NULL,
      end_time time NOT NULL,
      duration_minutes integer NOT NULL DEFAULT 480,
      rest_minutes integer NOT NULL DEFAULT 30,
      type varchar(32) NOT NULL DEFAULT 'morning',
      color varchar(16) NOT NULL DEFAULT '#3b82f6',
      weight integer NOT NULL DEFAULT 1,
      is_active boolean NOT NULL DEFAULT true
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS holidays (
      id serial PRIMARY KEY,
      date date NOT NULL,
      title varchar(256) NOT NULL,
      is_official boolean NOT NULL DEFAULT true,
      hospital_id integer
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS rules (
      id serial PRIMARY KEY,
      title varchar(256) NOT NULL,
      description text,
      scope varchar(32) NOT NULL DEFAULT 'hospital',
      scope_id integer,
      type varchar(64) NOT NULL,
      severity varchar(32) NOT NULL DEFAULT 'mandatory',
      priority integer NOT NULL DEFAULT 1,
      config jsonb DEFAULT '{}'::jsonb,
      is_active boolean NOT NULL DEFAULT true
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS planning_periods (
      id serial PRIMARY KEY,
      title varchar(256) NOT NULL,
      hospital_id integer NOT NULL,
      unit_id integer,
      start_date date NOT NULL,
      end_date date NOT NULL,
      status varchar(32) NOT NULL DEFAULT 'draft',
      version integer NOT NULL DEFAULT 1,
      created_by integer,
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS staffing_needs (
      id serial PRIMARY KEY,
      unit_id integer NOT NULL,
      shift_type_id integer NOT NULL,
      date date NOT NULL,
      min_count integer NOT NULL DEFAULT 1,
      target_count integer NOT NULL DEFAULT 1,
      required_skill_ids jsonb DEFAULT '[]'::jsonb
    );
  `);
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS staffing_needs_unique ON staffing_needs (unit_id, shift_type_id, date);
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS assignments (
      id serial PRIMARY KEY,
      period_id integer NOT NULL,
      personnel_id integer NOT NULL,
      unit_id integer NOT NULL,
      shift_type_id integer NOT NULL,
      date date NOT NULL,
      start_at timestamptz NOT NULL,
      end_at timestamptz NOT NULL,
      status varchar(32) NOT NULL DEFAULT 'planned',
      notes text,
      created_by integer,
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS assignments_period_idx ON assignments (period_id);`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS assignments_personnel_idx ON assignments (personnel_id);`);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS requests (
      id serial PRIMARY KEY,
      personnel_id integer NOT NULL,
      type varchar(32) NOT NULL,
      title varchar(256) NOT NULL,
      description text,
      start_date date,
      end_date date,
      target_date date,
      replacement_personnel_id integer,
      requested_shift_type_id integer,
      submitted_by integer,
      status varchar(32) NOT NULL DEFAULT 'pending_nursing',
      reviewer_id integer,
      review_note text,
      applied_at timestamptz,
      applied_summary text,
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `);
  await db.execute(sql`ALTER TABLE requests ADD COLUMN IF NOT EXISTS requested_shift_type_id integer;`);
  await db.execute(sql`ALTER TABLE requests ADD COLUMN IF NOT EXISTS submitted_by integer;`);
  await db.execute(sql`ALTER TABLE requests ADD COLUMN IF NOT EXISTS leave_subtype varchar(64);`);
  await db.execute(sql`ALTER TABLE requests ADD COLUMN IF NOT EXISTS hourly_leave_hours double precision;`);
  await db.execute(sql`ALTER TABLE requests ADD COLUMN IF NOT EXISTS applied_at timestamptz;`);
  await db.execute(sql`ALTER TABLE requests ADD COLUMN IF NOT EXISTS applied_summary text;`);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id serial PRIMARY KEY,
      user_id integer,
      action varchar(64) NOT NULL,
      entity varchar(64) NOT NULL,
      entity_id integer,
      before jsonb,
      after jsonb,
      reason text,
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS notifications (
      id serial PRIMARY KEY,
      user_id integer,
      title varchar(256) NOT NULL,
      message text NOT NULL,
      is_read boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS settings (
      key varchar(64) PRIMARY KEY,
      value jsonb NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS backups (
      id serial PRIMARY KEY,
      created_by integer,
      data jsonb NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS user_sessions (
      id serial PRIMARY KEY,
      user_id integer NOT NULL,
      token_hash varchar(64) NOT NULL UNIQUE,
      user_agent text,
      expires_at timestamptz NOT NULL,
      revoked_at timestamptz,
      last_seen_at timestamptz NOT NULL DEFAULT now(),
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS user_sessions_user_idx ON user_sessions (user_id);`);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS roles (
      id serial PRIMARY KEY,
      code varchar(64) NOT NULL UNIQUE,
      name varchar(128) NOT NULL,
      description text,
      permissions jsonb NOT NULL DEFAULT '[]'::jsonb,
      is_system boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS personnel_transfers (
      id serial PRIMARY KEY,
      personnel_id integer NOT NULL,
      from_unit_id integer,
      to_unit_id integer NOT NULL,
      effective_date date NOT NULL,
      reason text,
      created_by integer,
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `);
  await db.execute(
    sql`CREATE INDEX IF NOT EXISTS personnel_transfers_person_idx ON personnel_transfers (personnel_id);`
  );

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS shift_proposals (
      id serial PRIMARY KEY,
      personnel_id integer NOT NULL,
      unit_id integer NOT NULL,
      jalali_year integer NOT NULL,
      jalali_month integer NOT NULL,
      entries jsonb NOT NULL DEFAULT '{}'::jsonb,
      note text,
      status varchar(32) NOT NULL DEFAULT 'submitted',
      reviewer_id integer,
      review_note text,
      submitted_at timestamptz,
      reviewed_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
  `);
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS shift_proposals_person_month_unique
    ON shift_proposals (personnel_id, jalali_year, jalali_month);
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS shift_proposals_unit_month_idx
    ON shift_proposals (unit_id, jalali_year, jalali_month);
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS messages (
      id serial PRIMARY KEY,
      sender_id integer NOT NULL,
      recipient_id integer NOT NULL,
      subject varchar(200),
      body text NOT NULL,
      is_read boolean NOT NULL DEFAULT false,
      read_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS messages_sender_idx ON messages (sender_id);`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS messages_recipient_idx ON messages (recipient_id);`);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS attendance_records (
      id serial PRIMARY KEY,
      period_id integer NOT NULL,
      personnel_id integer NOT NULL,
      unit_id integer NOT NULL,
      actual_worked_hours double precision,
      delay_minutes integer NOT NULL DEFAULT 0,
      status varchar(24) NOT NULL DEFAULT 'draft',
      approved_by integer,
      approved_at timestamptz,
      notes text,
      updated_at timestamptz NOT NULL DEFAULT now()
    );
  `);
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS attendance_period_person_unique
    ON attendance_records (period_id, personnel_id);
  `);

  // 2. Ensure default 11 roles exist
  for (const r of DEFAULT_ROLES) {
    await db
      .insert(roles)
      .values({
        code: r.code,
        name: r.name,
        description: r.description,
        permissions: r.permissions,
        isSystem: r.isSystem,
      })
      .onConflictDoNothing({ target: roles.code });
  }

  // 3. Seed baseline sample data ONLY if database is freshly empty (users table empty)
  const userCountRes = await db.execute(sql`SELECT count(*)::int AS c FROM users;`);
  const userCount = Number((userCountRes.rows[0] as { c?: number } | undefined)?.c || 0);

  if (userCount === 0) {
    const adminHash = await bcrypt.hash("admin123", 10);
    const demoHash = await bcrypt.hash("123456", 10);

    await db.execute(sql`
      INSERT INTO users (username, password_hash, full_name, role, is_active)
      VALUES ('admin', ${adminHash}, 'مدیر کل سامانه', 'admin', true)
      ON CONFLICT (username) DO NOTHING;
    `);

    // Hospitals
    await db.execute(sql`
      INSERT INTO hospitals (name, code, address, phone)
      VALUES
        ('بیمارستان سینا تهران', 'SINA-001', 'تهران، خیابان انقلاب', '021-12345678'),
        ('بیمارستان شهدای تجریش', 'TAJRISH-002', 'تهران، میدان تجریش', '021-22718001')
      ON CONFLICT (code) DO NOTHING;
    `);

    const hRows = await db.execute(sql`SELECT id, code FROM hospitals ORDER BY id;`);
    const hMap = new Map(
      (hRows.rows as { id: number; code: string }[]).map((r) => [r.code, r.id])
    );
    const h1 = hMap.get("SINA-001") || 1;
    const h2 = hMap.get("TAJRISH-002") || h1;

    // Units
    const unitCntRes = await db.execute(sql`SELECT count(*)::int AS c FROM units;`);
    if (Number((unitCntRes.rows[0] as { c?: number } | undefined)?.c || 0) === 0) {
      await db.execute(sql`
        INSERT INTO units (hospital_id, name, code, manager_name, min_staff, max_staff)
        VALUES
          (${h1}, 'اورژانس', 'ER', 'دکتر رضایی', 3, 15),
          (${h1}, 'بخش بستری داخلی', 'MED', 'خانم محمدی', 2, 12),
          (${h1}, 'مراقبت ویژه ICU', 'ICU', 'آقای کریمی', 2, 10),
          (${h2}, 'اورژانس تجریش', 'ER-T', 'دکتر نوری', 2, 12);
      `);
    }

    const uRows = await db.execute(sql`SELECT id, code FROM units ORDER BY id;`);
    const uMap = new Map(
      (uRows.rows as { id: number; code: string }[]).map((r) => [r.code, r.id])
    );
    const erUnitId = uMap.get("ER") || 1;
    const medUnitId = uMap.get("MED") || erUnitId;
    const icuUnitId = uMap.get("ICU") || erUnitId;
    const tajUnitId = uMap.get("ER-T") || erUnitId;

    // Job groups, skills, shift types
    await db.execute(sql`
      INSERT INTO job_groups (name, code)
      VALUES ('پرستار', 'NURSE'), ('پزشک', 'DOCTOR'), ('پشتیبانی', 'SUPPORT')
      ON CONFLICT (code) DO NOTHING;
    `);
    await db.execute(sql`
      INSERT INTO skills (name, code)
      VALUES ('احیای قلبی', 'CPR'), ('تزریقات', 'INJ'), ('مراقبت ویژه', 'ICU-CARE')
      ON CONFLICT (code) DO NOTHING;
    `);
    await db.execute(sql`
      INSERT INTO shift_types (name, code, start_time, end_time, duration_minutes, rest_minutes, type, color, weight)
      VALUES
        ('صبح', 'MORNING', '07:00', '15:00', 480, 30, 'morning', '#3b82f6', 1),
        ('عصر', 'EVENING', '15:00', '23:00', 480, 30, 'evening', '#f59e0b', 1),
        ('شب', 'NIGHT', '23:00', '07:00', 480, 30, 'night', '#6366f1', 2),
        ('۱۲ ساعته', '12H', '07:00', '19:00', 720, 60, 'full', '#10b981', 2)
      ON CONFLICT (code) DO NOTHING;
    `);

    const jgRows = await db.execute(sql`SELECT id FROM job_groups WHERE code = 'NURSE' LIMIT 1;`);
    const nurseGroupId = (jgRows.rows[0] as { id: number } | undefined)?.id || 1;
    const shRows = await db.execute(sql`SELECT id, code FROM shift_types ORDER BY id;`);
    const shList = shRows.rows as { id: number; code: string }[];
    const shMap = new Map(shList.map((s) => [s.code, s.id]));
    const allShiftIdsJson = JSON.stringify(shList.map((s) => s.id));

    // Sample personnel
    const samplePersonnel: [string, string, string, string, number, string][] = [
      ["P-1001", "علی", "احمدی", "09121234567", erUnitId, "رسمی"],
      ["P-1002", "سارا", "محمدی", "09129876543", erUnitId, "پیمانی"],
      ["P-1003", "رضا", "کریمی", "09121112233", erUnitId, "رسمی"],
      ["P-1004", "زهرا", "حسینی", "09123334455", erUnitId, "رسمی"],
      ["P-1005", "مهدی", "رضایی", "09124445566", erUnitId, "پیمانی"],
      ["P-2001", "فاطمه", "اکبری", "09125556677", medUnitId, "رسمی"],
      ["P-2002", "حسین", "موسوی", "09126667788", medUnitId, "قراردادی"],
      ["P-3001", "نرگس", "جعفری", "09129990011", icuUnitId, "رسمی"],
      ["P-3002", "محمد", "قاسمی", "09121011121", icuUnitId, "رسمی"],
    ];
    for (const [code, fn, ln, phone, uid, emp] of samplePersonnel) {
      await db.execute(sql`
        INSERT INTO personnel (personnel_code, first_name, last_name, phone, job_group_id, unit_id, employment_type, required_hours_monthly, allowed_shift_type_ids, skill_ids)
        VALUES (${code}, ${fn}, ${ln}, ${phone}, ${nurseGroupId}, ${uid}, ${emp}, 176, ${allShiftIdsJson}::jsonb, '[1]'::jsonb)
        ON CONFLICT (personnel_code) DO NOTHING;
      `);
    }

    const pRows = await db.execute(sql`SELECT id, personnel_code FROM personnel;`);
    const pMap = new Map(
      (pRows.rows as { id: number; personnel_code: string }[]).map((r) => [r.personnel_code, r.id])
    );
    const aliId = pMap.get("P-1001") || 1;
    const saraId = pMap.get("P-1002") || 2;

    // Demo role accounts
    await db.execute(sql`
      INSERT INTO users (username, password_hash, full_name, role, hospital_id, unit_id, personnel_id, is_active)
      VALUES
        ('hospital_director', ${demoHash}, 'دکتر رضوی — رئیس بیمارستان سینا (آزمایشی)', 'hospital_manager', ${h1}, NULL, NULL, true),
        ('deputy_nursing', ${demoHash}, 'دفتر پرستاری معاونت درمان (آزمایشی)', 'deputy_nursing', NULL, NULL, NULL, true),
        ('headnurse_er', ${demoHash}, 'سرپرستار بخش اورژانس (آزمایشی)', 'head_nurse', ${h1}, ${erUnitId}, NULL, true),
        ('headnurse_icu', ${demoHash}, 'سرپرستار بخش ICU (آزمایشی)', 'head_nurse', ${h1}, ${icuUnitId}, NULL, true),
        ('nursing_office', ${demoHash}, 'دفتر پرستاری بیمارستان سینا (آزمایشی)', 'nursing_manager', ${h1}, NULL, NULL, true),
        ('hr_office', ${demoHash}, 'کارگزینی و امور پرسنلی (آزمایشی)', 'hr_manager', ${h1}, NULL, NULL, true),
        ('nurse_ali', ${demoHash}, 'علی احمدی (پرستار اورژانس — آزمایشی)', 'staff', ${h1}, ${erUnitId}, ${aliId}, true),
        ('nurse_sara', ${demoHash}, 'سارا محمدی (پرستار اورژانس — آزمایشی)', 'staff', ${h1}, ${erUnitId}, ${saraId}, true)
      ON CONFLICT (username) DO NOTHING;
    `);

    // Official solar holidays (1404 & 1405)
    const solarHolidays: [number, number, string][] = [
      [1, 1, "عید نوروز"],
      [1, 2, "عید نوروز"],
      [1, 3, "عید نوروز"],
      [1, 4, "عید نوروز"],
      [1, 12, "روز جمهوری اسلامی ایران"],
      [1, 13, "روز طبیعت"],
      [3, 14, "رحلت امام خمینی (ره)"],
      [3, 15, "قیام ۱۵ خرداد"],
      [11, 22, "پیروزی انقلاب اسلامی"],
      [12, 29, "روز ملی شدن صنعت نفت ایران"],
    ];
    for (const jy of [1404, 1405]) {
      for (const [jm, jd, title] of solarHolidays) {
        const g = jalaali.toGregorian(jy, jm, jd);
        const ds = `${g.gy}-${pad2(g.gm)}-${pad2(g.gd)}`;
        await db.execute(sql`
          INSERT INTO holidays (date, title, is_official)
          VALUES (${ds}, ${title}, true);
        `);
      }
    }

    // Current draft period (ER) + previous published period (ER) + cross-ward/hospital demo shifts
    const now = new Date();
    const cur = jalaali.toJalaali(now.getFullYear(), now.getMonth() + 1, now.getDate());
    const curFirst = jalaali.toGregorian(cur.jy, cur.jm, 1);
    const curLen = jalaali.jalaaliMonthLength(cur.jy, cur.jm);
    const curLast = jalaali.toGregorian(cur.jy, cur.jm, curLen);
    const curStart = `${curFirst.gy}-${pad2(curFirst.gm)}-${pad2(curFirst.gd)}`;
    const curEnd = `${curLast.gy}-${pad2(curLast.gm)}-${pad2(curLast.gd)}`;

    let prevJm = cur.jm - 1;
    let prevJy = cur.jy;
    if (prevJm < 1) {
      prevJm = 12;
      prevJy -= 1;
    }
    const prevFirst = jalaali.toGregorian(prevJy, prevJm, 1);
    const prevLen = jalaali.jalaaliMonthLength(prevJy, prevJm);
    const prevLast = jalaali.toGregorian(prevJy, prevJm, prevLen);
    const prevStart = `${prevFirst.gy}-${pad2(prevFirst.gm)}-${pad2(prevFirst.gd)}`;
    const prevEnd = `${prevLast.gy}-${pad2(prevLast.gm)}-${pad2(prevLast.gd)}`;

    const erTitle = `برنامه ${FA_MONTHS[cur.jm - 1]} ${toFaDigits(cur.jy)} — اورژانس`;
    const icuTitle = `برنامه ${FA_MONTHS[cur.jm - 1]} ${toFaDigits(cur.jy)} — مراقبت ویژه ICU`;
    const tajTitle = `برنامه ${FA_MONTHS[cur.jm - 1]} ${toFaDigits(cur.jy)} — اورژانس تجریش`;
    const prevTitle = `برنامه ${FA_MONTHS[prevJm - 1]} ${toFaDigits(prevJy)} — اورژانس`;

    await db.execute(sql`
      INSERT INTO planning_periods (title, hospital_id, unit_id, start_date, end_date, status, version, created_by)
      VALUES
        (${erTitle}, ${h1}, ${erUnitId}, ${curStart}, ${curEnd}, 'draft', 1, 1),
        (${icuTitle}, ${h1}, ${icuUnitId}, ${curStart}, ${curEnd}, 'draft', 1, 1),
        (${tajTitle}, ${h2}, ${tajUnitId}, ${curStart}, ${curEnd}, 'draft', 1, 1),
        (${prevTitle}, ${h1}, ${erUnitId}, ${prevStart}, ${prevEnd}, 'published', 2, 1);
    `);

    const perRows = await db.execute(sql`SELECT id, unit_id, status FROM planning_periods ORDER BY id;`);
    const periodsList = perRows.rows as { id: number; unit_id: number; status: string }[];
    const prevPeriodId = periodsList.find((x) => x.status === "published")?.id;
    const icuPeriodId = periodsList.find((x) => x.unit_id === icuUnitId)?.id;
    const tajPeriodId = periodsList.find((x) => x.unit_id === tajUnitId)?.id;

    const mId = shMap.get("MORNING") || 1;
    const eId = shMap.get("EVENING") || 2;
    const nId = shMap.get("NIGHT") || 3;

    if (prevPeriodId) {
      const samplePrev: [number, number, number, string, string][] = [
        [1, aliId, mId, "07:00", "15:00"],
        [3, aliId, mId, "07:00", "15:00"],
        [5, aliId, eId, "15:00", "23:00"],
        [7, aliId, nId, "23:00", "07:00"],
        [10, aliId, mId, "07:00", "15:00"],
        [14, aliId, eId, "15:00", "23:00"],
        [18, aliId, nId, "23:00", "07:00"],
        [22, aliId, mId, "07:00", "15:00"],
        [2, saraId, eId, "15:00", "23:00"],
        [6, saraId, nId, "23:00", "07:00"],
      ];
      for (const [jd, pid, sid, st, et] of samplePrev) {
        const g = jalaali.toGregorian(prevJy, prevJm, jd);
        const ds = `${g.gy}-${pad2(g.gm)}-${pad2(g.gd)}`;
        const startAt = new Date(`${ds}T${st}:00`);
        const endAt = new Date(`${ds}T${et}:00`);
        if (endAt <= startAt) endAt.setDate(endAt.getDate() + 1);
        await db.execute(sql`
          INSERT INTO assignments (period_id, personnel_id, unit_id, shift_type_id, date, start_at, end_at, status, created_by)
          VALUES (${prevPeriodId}, ${pid}, ${erUnitId}, ${sid}, ${ds}, ${startAt}, ${endAt}, 'planned', 1);
        `);
      }
    }

    if (icuPeriodId) {
      const d3g = jalaali.toGregorian(cur.jy, cur.jm, 3);
      const d3 = `${d3g.gy}-${pad2(d3g.gm)}-${pad2(d3g.gd)}`;
      await db.execute(sql`
        INSERT INTO assignments (period_id, personnel_id, unit_id, shift_type_id, date, start_at, end_at, status, notes, created_by)
        VALUES (${icuPeriodId}, ${aliId}, ${icuUnitId}, ${eId}, ${d3}, ${new Date(`${d3}T15:00:00`)}, ${new Date(`${d3}T23:00:00`)}, 'planned', 'شیفت کمکی در ICU', 1);
      `);
    }

    if (tajPeriodId) {
      const d5g = jalaali.toGregorian(cur.jy, cur.jm, 5);
      const d5 = `${d5g.gy}-${pad2(d5g.gm)}-${pad2(d5g.gd)}`;
      const endDt = new Date(`${d5}T07:00:00`);
      endDt.setDate(endDt.getDate() + 1);
      await db.execute(sql`
        INSERT INTO assignments (period_id, personnel_id, unit_id, shift_type_id, date, start_at, end_at, status, notes, created_by)
        VALUES (${tajPeriodId}, ${saraId}, ${tajUnitId}, ${nId}, ${d5}, ${new Date(`${d5}T23:00:00`)}, ${endDt}, 'planned', 'شیفت در بیمارستان شهدای تجریش', 1);
      `);
    }
  }
}

export async function ensureDatabaseReady(): Promise<void> {
  if (globalForBootstrap.__metronBootstrapped) return;
  if (!globalForBootstrap.__metronBootstrapPromise) {
    globalForBootstrap.__metronBootstrapPromise = runBootstrap()
      .then(() => {
        globalForBootstrap.__metronBootstrapped = true;
      })
      .catch((err) => {
        globalForBootstrap.__metronBootstrapPromise = undefined;
        throw err;
      });
  }
  await globalForBootstrap.__metronBootstrapPromise;
}

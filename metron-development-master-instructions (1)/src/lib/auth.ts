import "server-only";
import crypto from "crypto";
import { cookies, headers } from "next/headers";
import { jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { db } from "@/db";
import { ensureDatabaseReady } from "@/db/bootstrap";
import { roles, users, userSessions } from "@/db/schema";
import { and, asc, eq, gt, isNull } from "drizzle-orm";
import {
  ALL_PERMISSIONS,
  DEFAULT_ROLES,
  DEFAULT_ROLE_LABELS,
  resolveChatCapabilities,
  type PermissionKey,
} from "./permissions";

export const SESSION_COOKIE_NAME = "metron_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 8;

const secret = new TextEncoder().encode(
  process.env.AUTH_SECRET || "metron-dev-secret-change-in-production-32chars"
);

async function ensureSessionsTable() {
  await ensureDatabaseReady();
}

export async function ensureDefaultRoles() {
  await ensureDatabaseReady();
}

export async function getAllRoles() {
  await ensureDefaultRoles();
  return db.select().from(roles).orderBy(asc(roles.id));
}

async function resolveRoleMeta(roleCode: string): Promise<{
  roleName: string;
  permissions: PermissionKey[];
}> {
  try {
    await ensureDefaultRoles();
    const rows = await db
      .select()
      .from(roles)
      .where(eq(roles.code, roleCode))
      .limit(1);
    const found = rows[0];
    if (found) {
      const perms = Array.isArray(found.permissions)
        ? (found.permissions as PermissionKey[])
        : [];
      return {
        roleName: found.name,
        permissions: roleCode === "admin" ? [...ALL_PERMISSIONS] : perms,
      };
    }
  } catch {
    // fallback to defaults
  }
  const def = DEFAULT_ROLES.find((r) => r.code === roleCode);
  return {
    roleName: def?.name || DEFAULT_ROLE_LABELS[roleCode] || roleCode,
    permissions: def ? [...def.permissions] : ["dashboard.view"],
  };
}

function hashSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function isLocalHost(host: string): boolean {
  const h = host.toLowerCase().trim();
  return (
    !h ||
    h.startsWith("localhost") ||
    h.startsWith("127.0.0.1") ||
    h.startsWith("169.254.") ||
    h.startsWith("[::1]")
  );
}

export function isSecureRequest(headersList: Headers, reqUrl?: string): boolean {
  const origin = (headersList.get("origin") || "").toLowerCase();
  if (origin.startsWith("https://")) return true;

  const referer = (headersList.get("referer") || "").toLowerCase();
  if (referer.startsWith("https://")) return true;

  const forwardedProto = (headersList.get("x-forwarded-proto") || "").toLowerCase();
  if (forwardedProto.includes("https")) return true;

  if (reqUrl && reqUrl.toLowerCase().startsWith("https://")) return true;

  const host = headersList.get("x-forwarded-host") || headersList.get("host") || "";
  if (host && !isLocalHost(host)) {
    return true;
  }

  return false;
}

export function getSessionCookieOptions(headersList: Headers, reqUrl?: string) {
  const secure = isSecureRequest(headersList, reqUrl);
  return {
    httpOnly: true,
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
    sameSite: (secure ? "none" : "lax") as "none" | "lax",
    secure,
    ...(secure ? { partitioned: true } : {}),
  };
}

export function getClearSessionCookieOptions(headersList: Headers, reqUrl?: string) {
  const secure = isSecureRequest(headersList, reqUrl);
  return {
    httpOnly: true,
    path: "/",
    maxAge: 0,
    sameSite: (secure ? "none" : "lax") as "none" | "lax",
    secure,
    ...(secure ? { partitioned: true } : {}),
  };
}

export async function createSessionRecord(
  userId: number,
  userAgent?: string | null
): Promise<string> {
  await ensureSessionsTable();
  const token = crypto.randomBytes(24).toString("hex");
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);
  await db.insert(userSessions).values({
    userId,
    tokenHash,
    userAgent: userAgent ? userAgent.slice(0, 250) : null,
    expiresAt,
  });
  return token;
}

export async function revokeSessionToken(token: string | null | undefined) {
  if (!token) return;
  try {
    await ensureSessionsTable();
    const tokenHash = hashSessionToken(token);
    await db
      .update(userSessions)
      .set({ revokedAt: new Date() })
      .where(eq(userSessions.tokenHash, tokenHash));
  } catch {
    // ignore revoke errors if token wasn't a DB session
  }
}

export async function hashPassword(pw: string) {
  return bcrypt.hash(pw, 10);
}

export async function verifyPassword(pw: string, hash: string) {
  return bcrypt.compare(pw, hash);
}

export async function createSession(userId: number) {
  const [c, h] = await Promise.all([cookies(), headers()]);
  const token = await createSessionRecord(userId, h.get("user-agent"));
  c.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions(h));
  return token;
}

export async function destroySession() {
  const [c, h] = await Promise.all([cookies(), headers()]);
  const tokens = new Set(
    [
      c.get(SESSION_COOKIE_NAME)?.value,
      h.get("x-metron-cookie-auth"),
      h.get("x-metron-fallback-auth"),
      h.get("x-metron-session"),
    ].filter(Boolean) as string[]
  );
  for (const tok of tokens) {
    await revokeSessionToken(tok);
  }
  c.set(SESSION_COOKIE_NAME, "", getClearSessionCookieOptions(h));
}

export function computeTokenHash(token: string): string {
  return hashSessionToken(token);
}

export type SessionUser = {
  id: number;
  username: string;
  fullName: string;
  phone: string | null;
  role: string;
  roleName: string;
  chatAccess: string;
  canViewMessages: boolean;
  canSendMessages: boolean;
  canBroadcastMessages: boolean;
  permissions: PermissionKey[];
  hospitalId: number | null;
  unitId: number | null;
  personnelId: number | null;
};

async function buildSessionUser(u: {
  id: number;
  username: string;
  fullName: string;
  phone?: string | null;
  role: string;
  chatAccess?: string | null;
  hospitalId: number | null;
  unitId: number | null;
  personnelId: number | null;
}): Promise<SessionUser> {
  const meta = await resolveRoleMeta(u.role);
  const chatAccess = u.chatAccess || "inherit";
  const chatCaps = resolveChatCapabilities({
    role: u.role,
    chatAccess,
    permissions: meta.permissions,
  });
  return {
    id: u.id,
    username: u.username,
    fullName: u.fullName,
    phone: u.phone ?? null,
    role: u.role,
    roleName: meta.roleName,
    chatAccess,
    canViewMessages: chatCaps.canView,
    canSendMessages: chatCaps.canSend,
    canBroadcastMessages: chatCaps.canBroadcast,
    permissions: meta.permissions,
    hospitalId: u.hospitalId,
    unitId: u.unitId,
    personnelId: u.personnelId,
  };
}

async function resolveUserByToken(token: string): Promise<SessionUser | null> {
  if (!token) return null;

  // 1. Check DB-backed revocable session token
  try {
    await ensureSessionsTable();
    const tokenHash = hashSessionToken(token);
    const now = new Date();
    const rows = await db
      .select({
        id: users.id,
        username: users.username,
        fullName: users.fullName,
        phone: users.phone,
        role: users.role,
        chatAccess: users.chatAccess,
        hospitalId: users.hospitalId,
        unitId: users.unitId,
        personnelId: users.personnelId,
        isActive: users.isActive,
      })
      .from(userSessions)
      .innerJoin(users, eq(userSessions.userId, users.id))
      .where(
        and(
          eq(userSessions.tokenHash, tokenHash),
          isNull(userSessions.revokedAt),
          gt(userSessions.expiresAt, now)
        )
      )
      .limit(1);

    const row = rows[0];
    if (row) {
      if (!row.isActive) return null;
      return buildSessionUser(row);
    }
  } catch {
    // fall through to JWT check
  }

  // 2. Backwards compatibility for legacy signed JWT tokens
  if (token.includes(".")) {
    try {
      const { payload } = await jwtVerify(token, secret);
      const userId = payload.userId as number;
      const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      const u = rows[0];
      if (!u || !u.isActive) return null;
      return buildSessionUser(u);
    } catch {
      return null;
    }
  }

  return null;
}

function extractQueryTokenFromRequest(req?: Request): string | null {
  if (!req) return null;
  try {
    return new URL(req.url).searchParams.get("_ms")?.trim() || null;
  } catch {
    return null;
  }
}

export async function getSessionContext(req?: Request): Promise<{
  user: SessionUser | null;
  mode: "cookie" | "fallback" | null;
  fallbackToken: string | null;
  activeTokenHash: string | null;
}> {
  const [c, h] = await Promise.all([cookies(), headers()]);

  const cookieToken = c.get(SESSION_COOKIE_NAME)?.value?.trim() || null;
  if (cookieToken) {
    const user = await resolveUserByToken(cookieToken);
    if (user) {
      return {
        user,
        mode: "cookie",
        fallbackToken: null,
        activeTokenHash: hashSessionToken(cookieToken),
      };
    }
  }

  const reqQueryToken = extractQueryTokenFromRequest(req);
  const authHeader = (req?.headers.get("authorization") || h.get("authorization") || "").trim();
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : null;

  const candidates = [
    reqQueryToken,
    h.get("x-metron-fallback-auth")?.trim() || null,
    req?.headers.get("x-metron-session")?.trim() || null,
    h.get("x-metron-session")?.trim() || null,
    bearerToken,
  ].filter(Boolean) as string[];

  const seen = new Set<string>();
  if (cookieToken) seen.add(cookieToken);

  for (const candidate of candidates) {
    if (seen.has(candidate)) continue;
    seen.add(candidate);
    const user = await resolveUserByToken(candidate);
    if (user) {
      return {
        user,
        mode: "fallback",
        fallbackToken: candidate,
        activeTokenHash: hashSessionToken(candidate),
      };
    }
  }

  return { user: null, mode: null, fallbackToken: null, activeTokenHash: null };
}

export async function getSessionUser(req?: Request): Promise<SessionUser | null> {
  const ctx = await getSessionContext(req);
  return ctx.user;
}

export async function getCookieOnlySessionUser(): Promise<SessionUser | null> {
  const c = await cookies();
  const cookieToken = c.get(SESSION_COOKIE_NAME)?.value?.trim();
  if (!cookieToken) return null;
  return resolveUserByToken(cookieToken);
}

export async function getFallbackSessionToken(): Promise<string | null> {
  const ctx = await getSessionContext();
  return ctx.mode === "fallback" ? ctx.fallbackToken : null;
}

export function appendFallbackSession(path: string, fallbackToken: string | null): string {
  if (!fallbackToken) return path;
  const hashIdx = path.indexOf("#");
  const base = hashIdx >= 0 ? path.slice(0, hashIdx) : path;
  const hash = hashIdx >= 0 ? path.slice(hashIdx) : "";
  const sep = base.includes("?") ? "&" : "?";
  if (base.includes("_ms=")) return path;
  return `${base}${sep}_ms=${encodeURIComponent(fallbackToken)}${hash}`;
}

export async function requireUser(req?: Request) {
  const u = await getSessionUser(req);
  if (!u) throw new Error("احراز هویت لازم است");
  return u;
}

export function hasPermission(user: SessionUser | null | undefined, perm: PermissionKey): boolean {
  if (!user) return false;
  if (user.role === "admin") return true;
  return user.permissions.includes(perm);
}

const UNIT_REQUIRED_ROLES = new Set(["head_nurse", "unit_manager"]);

export type UnitScope = {
  restricted: boolean;
  unitId: number | null;
  missingUnit: boolean;
};

export function getUserUnitScope(user: SessionUser | null | undefined): UnitScope {
  if (!user) return { restricted: true, unitId: null, missingUnit: true };
  if (user.role === "admin") return { restricted: false, unitId: null, missingUnit: false };
  if (user.unitId) return { restricted: true, unitId: user.unitId, missingUnit: false };
  if (UNIT_REQUIRED_ROLES.has(user.role)) {
    return { restricted: true, unitId: null, missingUnit: true };
  }
  return { restricted: false, unitId: null, missingUnit: false };
}

export function canAccessUnit(
  user: SessionUser | null | undefined,
  targetUnitId: number | null | undefined
): boolean {
  const scope = getUserUnitScope(user);
  if (!scope.restricted) return true;
  if (scope.missingUnit || !scope.unitId) return false;
  return Number(targetUnitId) === scope.unitId;
}

export type HospitalScope = {
  restricted: boolean;
  hospitalId: number | null;
};

export function getUserHospitalScope(user: SessionUser | null | undefined): HospitalScope {
  if (!user) return { restricted: true, hospitalId: null };
  if (user.role === "admin" || user.role === "deputy_nursing" || user.permissions.includes("deputy.oversight")) {
    return { restricted: false, hospitalId: null };
  }
  if (user.hospitalId) {
    return { restricted: true, hospitalId: user.hospitalId };
  }
  return { restricted: false, hospitalId: null };
}

export function canManage(role: string) {
  return [
    "admin",
    "hospital_manager",
    "hr_manager",
    "nursing_manager",
    "metron",
    "supervisor",
    "planner",
  ].includes(role);
}

export function canApprove(role: string) {
  return [
    "admin",
    "hospital_manager",
    "hr_manager",
    "nursing_manager",
    "metron",
    "supervisor",
    "head_nurse",
    "unit_manager",
  ].includes(role);
}

export const ROLE_LABELS: Record<string, string> = DEFAULT_ROLE_LABELS;

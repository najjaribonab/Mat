import { NextResponse } from "next/server";
import { db } from "@/db";
import { ensureDatabaseReady } from "@/db/bootstrap";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";
import {
  SESSION_COOKIE_NAME,
  createSessionRecord,
  getSessionCookieOptions,
  isSecureRequest,
  verifyPassword,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

function getPublicBaseUrl(req: Request): string {
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (host) {
    const proto = isSecureRequest(req.headers, req.url) ? "https" : "http";
    return `${proto}://${host}`;
  }
  return new URL(req.url).origin;
}

export async function POST(req: Request) {
  const contentType = req.headers.get("content-type") || "";
  const wantsJson =
    contentType.includes("application/json") ||
    (req.headers.get("accept") || "").includes("application/json");

  try {
    let username = "";
    let password = "";

    if (contentType.includes("application/json")) {
      const body = (await req.json()) as { username?: unknown; password?: unknown };
      username = String(body.username ?? "").trim();
      password = String(body.password ?? "");
    } else {
      const form = await req.formData();
      username = String(form.get("username") || "").trim();
      password = String(form.get("password") || "");
    }

    await ensureDatabaseReady();
    const rows = await db.select().from(users).where(eq(users.username, username)).limit(1);
    const u = rows[0];

    if (!u || !u.isActive || !(await verifyPassword(password, u.passwordHash))) {
      if (wantsJson) {
        return NextResponse.json(
          { ok: false, error: "نام کاربری یا رمز عبور نادرست است" },
          { status: 401 }
        );
      }
      return NextResponse.redirect(new URL("/login?error=invalid", getPublicBaseUrl(req)), {
        status: 303,
      });
    }

    await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, u.id));
    const token = await createSessionRecord(u.id, req.headers.get("user-agent"));
    const cookieOptions = getSessionCookieOptions(req.headers, req.url);

    const res = wantsJson
      ? NextResponse.json({
          ok: true,
          token,
          user: { id: u.id, username: u.username, fullName: u.fullName, role: u.role },
        })
      : NextResponse.redirect(new URL("/", getPublicBaseUrl(req)), { status: 303 });

    res.cookies.set(SESSION_COOKIE_NAME, token, cookieOptions);
    res.headers.set("Cache-Control", "private, no-store");
    return res;
  } catch (err) {
    console.error("Login error:", err);
    if (wantsJson) {
      return NextResponse.json(
        { ok: false, error: "خطا در بررسی ورود؛ لطفاً دوباره تلاش کنید" },
        { status: 500 }
      );
    }
    return NextResponse.redirect(new URL("/login?error=invalid", getPublicBaseUrl(req)), {
      status: 303,
    });
  }
}

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  SESSION_COOKIE_NAME,
  getClearSessionCookieOptions,
  isSecureRequest,
  revokeSessionToken,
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
  const c = await cookies();
  const cookieToken = c.get(SESSION_COOKIE_NAME)?.value?.trim();
  const headerToken = req.headers.get("x-metron-session")?.trim();
  const proxyCookieToken = req.headers.get("x-metron-cookie-auth")?.trim();
  const proxyFallbackToken = req.headers.get("x-metron-fallback-auth")?.trim();
  const queryToken = new URL(req.url).searchParams.get("_ms")?.trim();

  const tokensToRevoke = new Set(
    [cookieToken, headerToken, proxyCookieToken, proxyFallbackToken, queryToken].filter(
      Boolean
    ) as string[]
  );
  for (const tok of tokensToRevoke) {
    await revokeSessionToken(tok);
  }

  const wantsJson = (req.headers.get("accept") || "").includes("application/json");
  const res = wantsJson
    ? NextResponse.json({ ok: true })
    : NextResponse.redirect(new URL("/", getPublicBaseUrl(req)), { status: 303 });

  res.cookies.set(SESSION_COOKIE_NAME, "", getClearSessionCookieOptions(req.headers, req.url));
  res.headers.set("Cache-Control", "private, no-store");
  return res;
}

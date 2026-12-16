import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE_NAME = "metron_session";

function extractRefererToken(request: NextRequest): string | null {
  const referer = request.headers.get("referer");
  if (!referer) return null;
  try {
    const refUrl = new URL(referer);
    const reqHost =
      request.headers.get("x-forwarded-host") ||
      request.headers.get("host") ||
      request.nextUrl.host;
    if (reqHost && refUrl.host && refUrl.host.toLowerCase() !== reqHost.toLowerCase()) {
      return null;
    }
    const token = refUrl.searchParams.get("_ms")?.trim();
    return token || null;
  } catch {
    return null;
  }
}

export function proxy(request: NextRequest) {
  const requestHeaders = new Headers(request.headers);
  // Strip any externally injected internal auth headers
  requestHeaders.delete("x-metron-auth");
  requestHeaders.delete("x-metron-auth-mode");
  requestHeaders.delete("x-metron-cookie-auth");
  requestHeaders.delete("x-metron-fallback-auth");

  const cookieToken = request.cookies.get(SESSION_COOKIE_NAME)?.value?.trim();
  const queryToken = request.nextUrl.searchParams.get("_ms")?.trim();
  const headerToken = request.headers.get("x-metron-session")?.trim();
  const authHeader = request.headers.get("authorization")?.trim();
  const bearerToken =
    authHeader && authHeader.toLowerCase().startsWith("bearer ")
      ? authHeader.slice(7).trim()
      : null;
  const refererToken = extractRefererToken(request);

  if (cookieToken) {
    requestHeaders.set("x-metron-cookie-auth", cookieToken);
  }

  // Always propagate fallback token independently so a stale/revoked cookie never blocks it
  const fallbackToken = queryToken || headerToken || bearerToken || refererToken;
  if (fallbackToken) {
    requestHeaders.set("x-metron-fallback-auth", fallbackToken);
  }

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  response.headers.set("Cache-Control", "private, no-store, no-cache, must-revalidate");
  return response;
}

export const config = {
  matcher: [
    "/((?!api/health|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|woff2?)$).*)",
  ],
};

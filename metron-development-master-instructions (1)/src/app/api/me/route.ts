import { NextResponse } from "next/server";
import { getCookieOnlySessionUser, getSessionContext } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const cookieOnly = new URL(req.url).searchParams.get("cookieOnly") === "1";

  if (cookieOnly) {
    const user = await getCookieOnlySessionUser();
    if (!user) {
      return NextResponse.json(
        { authenticated: false, mode: null },
        { status: 401, headers: { "Cache-Control": "private, no-store" } }
      );
    }
    return NextResponse.json(
      { authenticated: true, mode: "cookie", user },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  }

  const ctx = await getSessionContext(req);
  if (!ctx.user) {
    return NextResponse.json(
      { authenticated: false, mode: null },
      { status: 401, headers: { "Cache-Control": "private, no-store" } }
    );
  }
  return NextResponse.json(
    { authenticated: true, mode: ctx.mode, user: ctx.user },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

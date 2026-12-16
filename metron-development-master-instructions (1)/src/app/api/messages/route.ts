import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getMessagesPortalData } from "@/lib/message-queries";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const me = await getSessionUser(req);
  if (!me) {
    return NextResponse.json({ ok: false, error: "احراز هویت لازم است" }, { status: 401 });
  }
  if (!me.canViewMessages) {
    return NextResponse.json(
      { ok: false, error: "دسترسی پیام‌رسانی و چت داخلی برای حساب شما فعال نشده است" },
      { status: 403 }
    );
  }

  const url = new URL(req.url);
  const peerId = url.searchParams.get("peerId") ? Number(url.searchParams.get("peerId")) : null;
  const markRead = url.searchParams.get("markRead") !== "0";

  const data = await getMessagesPortalData({
    me,
    peerId,
    markSelectedRead: markRead,
  });

  return NextResponse.json(
    { ok: true, data },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

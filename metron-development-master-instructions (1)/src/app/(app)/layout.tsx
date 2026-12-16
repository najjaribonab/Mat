import { Suspense } from "react";
import Link from "next/link";
import { MessageSquare, UserCircle2 } from "lucide-react";
import { appendFallbackSession, getSessionContext } from "@/lib/auth";
import { db } from "@/db";
import { ensureDatabaseReady } from "@/db/bootstrap";
import { notifications } from "@/db/schema";
import { eq, desc } from "drizzle-orm";
import { getUnreadMessagesCount } from "@/lib/message-queries";
import { formatJalaliLong, toFaDigits } from "@/lib/jalali";
import NavLinks from "@/components/nav-links";
import LogoutButton from "@/components/logout-button";
import SessionSync from "@/components/session-sync";
import LoginScreen from "@/components/login-screen";

export const dynamic = "force-dynamic";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await ensureDatabaseReady().catch((err) => {
    console.error("Bootstrap error in AppLayout:", err);
  });
  const { user, fallbackToken } = await getSessionContext();
  if (!user) {
    return <LoginScreen />;
  }

  let notifs: (typeof notifications.$inferSelect)[] = [];
  let unreadMessages = 0;
  try {
    const [nRows, unreadCnt] = await Promise.all([
      db
        .select()
        .from(notifications)
        .where(eq(notifications.isRead, false))
        .orderBy(desc(notifications.createdAt))
        .limit(5),
      user.canViewMessages ? getUnreadMessagesCount(user.id) : Promise.resolve(0),
    ]);
    notifs = nRows;
    unreadMessages = unreadCnt;
  } catch {
    notifs = [];
    unreadMessages = 0;
  }

  const todayLabel = formatJalaliLong(new Date());
  const profileHref = appendFallbackSession("/profile", fallbackToken);
  const messagesHref = appendFallbackSession("/messages", fallbackToken);

  return (
    <div className="min-h-screen lg:flex">
      <Suspense fallback={null}>
        <SessionSync fallbackToken={fallbackToken} />
      </Suspense>
      <aside className="no-print flex w-full shrink-0 flex-col bg-teal-950 text-white lg:sticky lg:top-0 lg:h-screen lg:w-64">
        <div className="flex items-center justify-between gap-3 p-4 lg:p-5">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-teal-500 text-xl font-black">
              م
            </div>
            <div>
              <div className="text-lg font-black">مترون</div>
              <div className="text-xs text-teal-200">مدیریت شیفت بیمارستان</div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 lg:hidden">
            <Link
              href={profileHref}
              prefetch={false}
              className="inline-flex items-center gap-1 rounded-xl bg-teal-800 px-2.5 py-1.5 text-xs font-bold hover:bg-teal-700"
            >
              <UserCircle2 className="h-3.5 w-3.5" />
              پروفایل
            </Link>
            <LogoutButton
              label="خروج"
              className="inline-flex items-center gap-1 rounded-xl bg-red-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-red-700"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          <Suspense fallback={null}>
            <NavLinks
              fallbackToken={fallbackToken}
              permissions={user.permissions}
              isAdmin={user.role === "admin"}
              role={user.role}
              canViewMessages={user.canViewMessages}
              unreadMessages={unreadMessages}
            />
          </Suspense>
        </div>

        <div className="hidden border-t border-teal-800 p-4 lg:block">
          <Link
            href={profileHref}
            prefetch={false}
            className="block rounded-xl p-2 transition hover:bg-teal-900"
          >
            <div className="flex items-center gap-2">
              <UserCircle2 className="h-5 w-5 shrink-0 text-teal-300" />
              <div className="min-w-0">
                <div className="truncate text-sm font-bold">{user.fullName}</div>
                <div className="truncate text-xs text-teal-200">
                  {user.roleName} • {user.username}
                </div>
              </div>
            </div>
          </Link>
          <div className="mt-2.5 grid grid-cols-2 gap-1.5">
            <Link
              href={profileHref}
              prefetch={false}
              className="rounded-xl bg-teal-800 py-2 text-center text-xs font-bold hover:bg-teal-700"
            >
              پروفایل من
            </Link>
            <LogoutButton
              label="خروج"
              className="inline-flex items-center justify-center gap-1 rounded-xl bg-red-600/90 py-2 text-xs font-bold text-white hover:bg-red-600"
            />
          </div>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b bg-white/95 px-4 py-2.5 backdrop-blur">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-slate-800">
              سامانه جامع شیفت‌بندی و نیروی انسانی
            </span>
            <span className="hidden rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800 md:inline-block">
              {todayLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {user.canViewMessages && (
              <Link
                href={messagesHref}
                prefetch={false}
                className="inline-flex items-center gap-1.5 rounded-xl border bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-teal-500 hover:bg-teal-50/60 hover:text-teal-800"
              >
                <MessageSquare className="h-3.5 w-3.5 text-teal-600" />
                <span>پیام‌ها</span>
                {unreadMessages > 0 && (
                  <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {toFaDigits(unreadMessages)}
                  </span>
                )}
              </Link>
            )}

            <div className="hidden items-center gap-1 rounded-xl bg-slate-50 px-2.5 py-1.5 text-xs text-slate-500 sm:inline-flex">
              <span>اعلان‌ها</span>
              {notifs.length > 0 && (
                <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {toFaDigits(notifs.length)}
                </span>
              )}
            </div>

            <Link
              href={profileHref}
              prefetch={false}
              className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50/60 px-3 py-1.5 text-xs font-bold text-teal-900 hover:bg-teal-100"
              title="مشاهده پروفایل و تغییر رمز عبور"
            >
              <UserCircle2 className="h-4 w-4 text-teal-700" />
              <span className="max-w-32 truncate">{user.fullName}</span>
              <span className="hidden rounded-full bg-white px-2 py-0.5 text-[10px] text-teal-700 sm:inline-block">
                {user.roleName}
              </span>
            </Link>

            <LogoutButton
              label="خروج"
              className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-600 hover:text-white"
            />
          </div>
        </header>
        <main className="p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}

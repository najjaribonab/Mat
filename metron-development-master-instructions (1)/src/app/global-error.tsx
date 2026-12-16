"use client";

import Link from "next/link";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="fa" dir="rtl">
      <body className="grid min-h-screen place-items-center bg-slate-100 p-6 font-sans text-slate-900">
        <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 text-center shadow-lg">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-red-50 text-xl font-black text-red-600">
            !
          </div>
          <h1 className="text-lg font-black text-slate-800">خطا در بارگذاری سامانه مترون</h1>
          <p className="text-sm text-slate-600">
            {error?.message || "مشکلی در بارگذاری صفحه رخ داد. لطفاً یک بار دیگر تلاش کنید."}
          </p>
          <div className="flex justify-center gap-2">
            <button
              type="button"
              onClick={() => reset()}
              className="rounded-xl bg-teal-600 px-5 py-2 text-sm font-bold text-white hover:bg-teal-700"
            >
              تلاش مجدد
            </button>
            <Link
              href="/"
              className="rounded-xl border bg-white px-5 py-2 text-sm text-slate-700 hover:bg-slate-50"
            >
              صفحه اصلی
            </Link>
          </div>
        </div>
      </body>
    </html>
  );
}

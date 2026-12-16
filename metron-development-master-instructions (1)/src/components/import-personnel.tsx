"use client";
import { useState } from "react";
import { getFallbackSession, withFallbackToken } from "@/components/session-sync";

export default function ImportPersonnel() {
  const [result, setResult] = useState<{ created: number; errors: string[] } | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const url = withFallbackToken("/api/import/personnel", getFallbackSession());
    setLoading(true);
    const res = await fetch(url, {
      method: "POST",
      body: form,
      credentials: "include",
    });
    const data = await res.json();
    setResult(data);
    setLoading(false);
  }

  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm">
      <h2 className="font-bold">ورود گروهی Excel پرسنل</h2>
      <p className="mt-1 text-xs text-slate-500">ستون‌ها: کد پرسنلی، نام، نام خانوادگی، تلفن، واحد، گروه شغلی، نوع استخدام، ساعات موظفی ماهانه</p>
      <form onSubmit={onSubmit} className="mt-3 flex gap-2">
        <input name="file" type="file" accept=".xlsx,.xls" required className="flex-1 rounded-xl border px-3 py-2 text-sm" />
        <button disabled={loading} className="rounded-xl bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50">
          {loading ? "در حال بررسی..." : "بارگذاری"}
        </button>
      </form>
      {result && (
        <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm">
          <div>موفق: {result.created} نفر ثبت شد</div>
          {result.errors?.length > 0 && (
            <ul className="mt-2 space-y-1 text-red-600">
              {result.errors.map((e, i) => <li key={i}>{e}</li>)}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

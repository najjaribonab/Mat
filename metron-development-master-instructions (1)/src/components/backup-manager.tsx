"use client";
import { useEffect, useState } from "react";
import {
  getFallbackSession,
  useFallbackToken,
  withFallbackToken,
} from "@/components/session-sync";
import { formatJalaliDateTime, toFaDigits } from "@/lib/jalali";

type Backup = { id: number; createdAt: string };

export default function BackupManager() {
  const [list, setList] = useState<Backup[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const fallbackToken = useFallbackToken();
  const downloadHref = withFallbackToken("/api/backup", fallbackToken);

  async function refreshBackups() {
    const url = withFallbackToken("/api/backups", getFallbackSession());
    const res = await fetch(url, {
      credentials: "include",
      cache: "no-store",
    });
    if (res.ok) setList(await res.json());
  }

  useEffect(() => {
    let active = true;
    const url = withFallbackToken("/api/backups", getFallbackSession());
    fetch(url, { credentials: "include", cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((rows) => {
        if (active && Array.isArray(rows)) setList(rows);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function create() {
    setLoading(true);
    setError("");
    const url = withFallbackToken("/api/backups", getFallbackSession());
    const res = await fetch(url, {
      method: "POST",
      credentials: "include",
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setError(data.error || "خطا در ساخت پشتیبان");
    }
    setLoading(false);
    await refreshBackups();
  }

  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm">
      <h2 className="font-bold">پشتیبان‌گیری با تاریخچه</h2>
      <p className="mt-1 text-xs text-slate-500">هر پشتیبان در دیتابیس ذخیره می‌شود و قابل دانلود است</p>
      {error && (
        <div className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button onClick={create} disabled={loading} className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
          {loading ? "در حال ساخت..." : "ساخت پشتیبان جدید"}
        </button>
        <a href={downloadHref} className="rounded-xl bg-slate-900 px-4 py-2 text-sm text-white">دانلود مستقیم JSON</a>
      </div>
      <div className="mt-3 space-y-1">
        {list.map((b) => (
          <div key={b.id} className="rounded-xl bg-slate-50 px-3 py-2 text-sm">
            پشتیبان #{toFaDigits(b.id)} — {formatJalaliDateTime(b.createdAt)}
          </div>
        ))}
        {list.length === 0 && <p className="text-xs text-slate-400">هنوز پشتیبانی ساخته نشده است</p>}
      </div>
    </div>
  );
}

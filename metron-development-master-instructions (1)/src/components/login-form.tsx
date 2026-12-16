"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { clearFallbackSession, setFallbackSession } from "@/components/session-sync";

export default function LoginForm({ initialError }: { initialError?: string }) {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(
    initialError === "invalid" ? "نام کاربری یا رمز عبور نادرست است" : ""
  );
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        credentials: "include",
        body: JSON.stringify({ username: username.trim(), password }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        token?: string;
        error?: string;
      };

      if (!res.ok || !data.ok) {
        setError(data.error || "نام کاربری یا رمز عبور نادرست است");
        setLoading(false);
        return;
      }

      // 1. Check whether the browser/iframe stored the HttpOnly session cookie natively
      const cookieCheck = await fetch("/api/me?cookieOnly=1", {
        credentials: "include",
        cache: "no-store",
      });

      if (cookieCheck.ok) {
        clearFallbackSession();
        router.replace("/");
        router.refresh();
        return;
      }

      // 2. Cookie blocked in preview iframe -> verify revocable DB session via _ms query param
      if (data.token) {
        const encoded = encodeURIComponent(data.token);
        const fallbackCheck = await fetch(`/api/me?_ms=${encoded}`, {
          credentials: "include",
          cache: "no-store",
        });

        if (fallbackCheck.ok) {
          setFallbackSession(data.token);
          router.replace(`/?_ms=${encoded}`);
          router.refresh();
          return;
        }
      }

      setError("خطا در ایجاد نشست کاربری؛ لطفاً دوباره تلاش کنید");
      setLoading(false);
    } catch {
      setError("خطا در ارتباط با سرور؛ لطفاً دوباره تلاش کنید");
      setLoading(false);
    }
  }

  return (
    <>
      {error && (
        <div className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        <div>
          <label className="mb-1 block text-sm font-medium">نام کاربری</label>
          <input
            name="username"
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="w-full rounded-xl border px-3 py-2.5 outline-none focus:border-teal-600"
            placeholder="admin"
            autoComplete="username"
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">رمز عبور</label>
          <input
            name="password"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-xl border px-3 py-2.5 outline-none focus:border-teal-600"
            placeholder="••••••••"
            autoComplete="current-password"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-xl bg-teal-600 py-3 font-bold text-white hover:bg-teal-700 disabled:opacity-60"
        >
          {loading ? "در حال ورود..." : "ورود به سامانه"}
        </button>
      </form>
    </>
  );
}

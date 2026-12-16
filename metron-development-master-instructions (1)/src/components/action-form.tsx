"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { getFallbackSession, withFallbackToken } from "@/components/session-sync";

export type ActionResponse = {
  ok: boolean;
  message?: string;
  error?: string;
  redirectTo?: string;
  [key: string]: unknown;
};

export async function callAction(
  action: string,
  payload: Record<string, unknown>
): Promise<ActionResponse> {
  const url = withFallbackToken("/api/action", getFallbackSession());
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    credentials: "include",
    cache: "no-store",
    body: JSON.stringify({ action, payload }),
  });

  const data = (await res.json().catch(() => null)) as ActionResponse | null;
  if (!data) {
    return {
      ok: false,
      error: "پاسخ معتبری از سرور دریافت نشد؛ لطفاً دوباره تلاش کنید",
    };
  }
  if (!res.ok || !data.ok) {
    return {
      ok: false,
      error: data.error || "خطا در انجام عملیات",
    };
  }
  return data;
}

function softNavigate(router: ReturnType<typeof useRouter>, targetPath?: string) {
  const sid = getFallbackSession();
  if (!targetPath) {
    router.refresh();
    return;
  }
  try {
    const current = new URL(window.location.href);
    const dest = new URL(withFallbackToken(targetPath, sid), window.location.origin);
    if (dest.pathname === current.pathname && dest.search === current.search) {
      router.refresh();
    } else {
      router.push(dest.pathname + dest.search + dest.hash);
      router.refresh();
    }
  } catch {
    router.refresh();
  }
}

type ActionFormProps = {
  actionName: string;
  extraPayload?: Record<string, unknown>;
  redirectTo?: string;
  resetOnSuccess?: boolean;
  className?: string;
  children: ReactNode;
  onSuccess?: (res: ActionResponse) => void;
};

export function ActionForm({
  actionName,
  extraPayload,
  redirectTo,
  resetOnSuccess = true,
  className = "",
  children,
  onSuccess,
}: ActionFormProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setSuccess("");

    const form = e.currentTarget;

    // Validate required JalaliDatePicker hidden fields
    const requiredDates = form.querySelectorAll<HTMLInputElement>(
      'input[data-jalali-required="true"]'
    );
    for (const input of requiredDates) {
      if (!input.value.trim()) {
        const label = input.dataset.jalaliLabel || "تاریخ";
        setError(`لطفاً «${label}» را از تقویم فارسی انتخاب کنید`);
        return;
      }
    }

    const fd = new FormData(form);
    const payload: Record<string, unknown> = { ...(extraPayload || {}) };

    const checkboxGroups = new Map<string, number>();
    form.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach((cb) => {
      if (cb.name) {
        checkboxGroups.set(cb.name, (checkboxGroups.get(cb.name) || 0) + 1);
      }
    });

    for (const [key, value] of fd.entries()) {
      const val = typeof value === "string" ? value : "";
      if ((checkboxGroups.get(key) || 0) > 1) {
        const arr = Array.isArray(payload[key]) ? (payload[key] as string[]) : [];
        arr.push(val);
        payload[key] = arr;
      } else if (key in payload) {
        const existing = payload[key];
        payload[key] = Array.isArray(existing) ? [...existing, val] : [existing, val];
      } else {
        payload[key] = val;
      }
    }

    setLoading(true);
    try {
      const res = await callAction(actionName, payload);
      if (!res.ok) {
        setError(res.error || "خطا در ثبت اطلاعات");
        setLoading(false);
        return;
      }
      setSuccess(res.message || "عملیات با موفقیت انجام شد");
      if (resetOnSuccess) {
        form.reset();
      }
      setLoading(false);
      if (onSuccess) {
        onSuccess(res);
        return;
      }
      softNavigate(router, redirectTo || res.redirectTo);
    } catch {
      setError("خطا در ارتباط با سرور؛ لطفاً دوباره تلاش کنید");
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className={className}>
      {error && (
        <div className="col-span-full rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
          {error}
        </div>
      )}
      {success && (
        <div className="col-span-full rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
          {success}
        </div>
      )}
      <fieldset disabled={loading} className="contents">
        {children}
      </fieldset>
    </form>
  );
}

type ActionButtonProps = {
  actionName: string;
  payload: Record<string, unknown>;
  label: string;
  loadingLabel?: string;
  redirectTo?: string;
  confirmMessage?: string;
  className?: string;
};

export function ActionButton({
  actionName,
  payload,
  label,
  loadingLabel = "...",
  redirectTo,
  confirmMessage,
  className = "rounded-lg border bg-white px-2 py-1 text-xs",
}: ActionButtonProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function onClick() {
    if (confirmMessage && !window.confirm(confirmMessage)) return;
    setLoading(true);
    try {
      const res = await callAction(actionName, payload);
      if (!res.ok) {
        window.alert(res.error || "خطا در انجام عملیات");
        setLoading(false);
        return;
      }
      setLoading(false);
      softNavigate(router, redirectTo || res.redirectTo);
    } catch {
      window.alert("خطا در ارتباط با سرور");
      setLoading(false);
    }
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      className={`${className} disabled:opacity-50`}
    >
      {loading ? loadingLabel : label}
    </button>
  );
}

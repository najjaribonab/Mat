"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import {
  clearFallbackSession,
  getFallbackSession,
  withFallbackToken,
} from "@/components/session-sync";

export default function LogoutButton({
  className,
  label = "خروج از حساب",
  showIcon = true,
}: {
  className?: string;
  label?: string;
  showIcon?: boolean;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function onLogout() {
    setLoading(true);
    try {
      const url = withFallbackToken("/api/logout", getFallbackSession());
      await fetch(url, {
        method: "POST",
        headers: { Accept: "application/json" },
        credentials: "include",
      });
    } finally {
      clearFallbackSession();
      router.replace("/");
      router.refresh();
    }
  }

  return (
    <button
      type="button"
      onClick={onLogout}
      disabled={loading}
      className={className}
    >
      {showIcon && <LogOut className="h-3.5 w-3.5 shrink-0" />}
      <span>{loading ? "در حال خروج..." : label}</span>
    </button>
  );
}

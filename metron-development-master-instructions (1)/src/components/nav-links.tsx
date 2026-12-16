"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { withFallbackToken } from "@/components/session-sync";
import { toFaDigits } from "@/lib/jalali";
import type { PermissionKey } from "@/lib/permissions";

const MANAGEMENT_NAV: {
  href: string;
  label: string;
  anyOf?: PermissionKey[];
  roles?: string[];
  requiresChat?: boolean;
}[] = [
  { href: "/", label: "داشبورد / کارتابل" },
  {
    href: "/deputy-nursing",
    label: "دفتر پرستاری معاونت درمان",
    anyOf: ["deputy.oversight"],
  },
  {
    href: "/hospital-director",
    label: "کارتابل رئیس بیمارستان",
    anyOf: ["hospital.dashboard"],
  },
  { href: "/schedule", label: "کارتابل شیفت‌بندی", anyOf: ["schedule.view", "schedule.manage"] },
  {
    href: "/nurse",
    label: "کارتابل پرستار",
    roles: ["admin", "nursing_manager", "metron", "staff"],
  },
  { href: "/hr", label: "کارتابل کارگزینی", anyOf: ["personnel.manage"] },
  {
    href: "/requests",
    label: "درخواست‌ها / دفتر پرستاری",
    anyOf: ["requests.create", "requests.review", "requests.nursing_approve"],
  },
  { href: "/messages", label: "پیام‌ها و چت داخلی", requiresChat: true },
  { href: "/calendar", label: "تقویم شمسی و تعطیلات" },
  { href: "/personnel", label: "فهرست پرسنل", anyOf: ["personnel.view", "personnel.manage"] },
  { href: "/units", label: "بیمارستان‌ها و بخش‌ها", anyOf: ["units.view", "units.manage"] },
  { href: "/shifts", label: "انواع شیفت", anyOf: ["shifts.view", "shifts.manage"] },
  { href: "/reports", label: "گزارش‌ها", anyOf: ["reports.view"] },
  {
    href: "/settings",
    label: "تنظیمات و دسترسی‌ها",
    anyOf: ["settings.manage", "users.manage", "roles.manage", "backups.manage", "audit.view"],
  },
  { href: "/profile", label: "پروفایل و تغییر رمز" },
];

const STAFF_NAV: { href: string; label: string; tab?: string; requiresChat?: boolean }[] = [
  { href: "/nurse", label: "شیفت‌های نهایی‌شده من", tab: "finalized" },
  { href: "/nurse?tab=proposal", label: "پیشنهاد شیفت به سرپرستار", tab: "proposal" },
  { href: "/nurse?tab=requests", label: "درخواست مرخصی و جابه‌جایی", tab: "requests" },
  { href: "/messages", label: "پیام‌ها و چت داخلی", requiresChat: true },
  { href: "/calendar", label: "تقویم شمسی و تعطیلات" },
  { href: "/profile", label: "پروفایل و تغییر رمز" },
];

export default function NavLinks({
  fallbackToken = null,
  permissions = [],
  isAdmin = false,
  role = "staff",
  canViewMessages = false,
  unreadMessages = 0,
}: {
  fallbackToken?: string | null;
  permissions?: string[];
  isAdmin?: boolean;
  role?: string;
  canViewMessages?: boolean;
  unreadMessages?: number;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentTab = searchParams.get("tab") || "finalized";

  if (role === "staff" && !permissions.includes("schedule.manage")) {
    const staffItems = STAFF_NAV.filter((n) => !n.requiresChat || canViewMessages);
    return (
      <nav className="flex gap-1 overflow-x-auto p-3 lg:flex-col">
        {staffItems.map((n) => {
          const active =
            n.tab !== undefined
              ? (pathname === "/" || pathname === "/nurse") && currentTab === n.tab
              : pathname === n.href || pathname.startsWith(n.href + "/");
          return (
            <Link
              key={n.href}
              href={withFallbackToken(n.href, fallbackToken)}
              prefetch={false}
              className={`flex items-center justify-between gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm transition ${
                active ? "bg-teal-700 font-bold text-white" : "hover:bg-teal-800"
              }`}
            >
              <span>{n.label}</span>
              {n.href === "/messages" && unreadMessages > 0 && (
                <span className="rounded-full bg-red-500 px-2 py-0.5 text-[11px] font-bold text-white">
                  {toFaDigits(unreadMessages)}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
    );
  }

  const visible = MANAGEMENT_NAV.filter((item) => {
    if (item.requiresChat) return isAdmin || canViewMessages;
    if (item.roles && !item.roles.includes(role)) return false;
    if (isAdmin || !item.anyOf) return true;
    return item.anyOf.some((p) => permissions.includes(p));
  });

  return (
    <nav className="flex gap-1 overflow-x-auto p-3 lg:flex-col">
      {visible.map((n) => {
        const active =
          n.href === "/"
            ? pathname === "/"
            : pathname === n.href || pathname.startsWith(n.href + "/");
        return (
          <Link
            key={n.href}
            href={withFallbackToken(n.href, fallbackToken)}
            prefetch={false}
            className={`flex items-center justify-between gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm transition ${
              active ? "bg-teal-700 font-bold text-white" : "hover:bg-teal-800"
            }`}
          >
            <span>{n.label}</span>
            {n.href === "/messages" && unreadMessages > 0 && (
              <span className="rounded-full bg-red-500 px-2 py-0.5 text-[11px] font-bold text-white">
                {toFaDigits(unreadMessages)}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

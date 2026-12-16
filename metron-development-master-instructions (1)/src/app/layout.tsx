import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "مترون | سامانه مدیریت شیفت‌بندی بیمارستان",
  description: "سامانه جامع مدیریت شیفت‌بندی و نیروی انسانی شیفتی بیمارستان‌های ایران",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fa" dir="rtl">
      <body className="bg-slate-100 text-slate-900 antialiased">{children}</body>
    </html>
  );
}

# معماری مترون

- Next.js App Router (Server Components + Server Actions) — منطق تجاری در `src/lib`
- PostgreSQL + Drizzle ORM (`src/db/schema.ts`)
- احراز هویت: JWT (jose) + bcryptjs، کوکی httpOnly، کنترل مجوز سمت سرور
- تقویم شمسی: jalaali-js در لایه نمایش؛ ذخیره میلادی در DB
- موتور شیفت: `src/lib/engine.ts` — اعتبارسنجی (تداخل، استراحت، متوالی، مرخصی، مهارت) + تولید حریصانه با امتیاز عدالت
- رابط: RTL کامل، فونت Vazirmatn، واکنش‌گرا
- حسابرسی: ثبت قبل/بعد همه عملیات حساس در `audit_logs`

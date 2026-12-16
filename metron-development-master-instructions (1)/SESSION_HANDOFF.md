# تحویل جلسه — مترون

۱. مرحله فعلی: نسخه ۲.۲ (ستون جمع کل شیفت‌بندی با اعمال قوانین + کارتابل رئیس بیمارستان + کارتابل دفتر پرستاری معاونت درمان)
۲. آخرین کار: ارتقای جدول شیفت‌بندی و چاپ با ستون «جمع کل» و ردیف «جمع کل بخش»، ساخت کارتابل رئیس بیمارستان (`/hospital-director`) و کارتابل دفتر پرستاری معاونت درمان (`/deputy-nursing`)، API زنده `/api/oversight-data`، عملیات `oversight.sendDirective` و خروجی اکسل چندشیتی `/api/export/deputy-report`
۳. فایل‌های مهم: src/lib/oversight-queries.ts، src/components/hospital-director-workbench.tsx، src/app/(app)/hospital-director/page.tsx، src/components/deputy-nursing-workbench.tsx، src/app/(app)/deputy-nursing/page.tsx، src/app/api/oversight-data/route.ts، src/app/api/export/deputy-report/route.ts، src/components/head-nurse-scheduler.tsx، src/app/(app)/schedule/print/page.tsx
۴. وضعیت اجرا: اعتبارسنجی نهایی و build_and_start پاس شد
۵. تست‌ها: تمام تست‌های احراز هویت دوحالته، RBAC سمت سرور، ایجاد/ویرایش کاربر، تقویم فارسی و موتور شیفت‌بندی (۸/۸) موفق
۶. مشکلات باز: پیامک خارجی اختیاری و پشتیبان‌گیری زمان‌بندی‌شده cron (وابسته به زیرساخت بیمارستان)
۷. تصمیمات: نشست قابل ابطال در `user_sessions`، فرم‌ها از طریق `POST /api/action` + `router.refresh()` بدون ریلود کامل iframe، ذخیره میلادی و نمایش شمسی در تمام لایه‌ها
۸. کار بعدی: تکمیل تست‌های یکپارچه سناریوهای مرزی گردش کار جابه‌جایی
۹. موارد عدم تکرار: سیستم نشست دوحالته، جدول `roles` و تقویم `JalaliDatePicker` تست شده‌اند؛ بازنویسی نکنید

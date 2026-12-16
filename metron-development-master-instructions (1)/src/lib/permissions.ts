export type PermissionKey =
  | "dashboard.view"
  | "hospital.dashboard"
  | "deputy.oversight"
  | "schedule.view"
  | "schedule.manage"
  | "schedule.approve"
  | "schedule.publish"
  | "personnel.view"
  | "personnel.manage"
  | "units.view"
  | "units.manage"
  | "shifts.view"
  | "shifts.manage"
  | "requests.create"
  | "requests.review"
  | "requests.nursing_approve"
  | "messages.view"
  | "messages.send"
  | "messages.broadcast"
  | "reports.view"
  | "settings.manage"
  | "users.manage"
  | "roles.manage"
  | "backups.manage"
  | "audit.view";

export type PermissionItem = {
  key: PermissionKey;
  label: string;
  description: string;
  group: string;
};

export const PERMISSION_CATALOG: PermissionItem[] = [
  {
    key: "dashboard.view",
    label: "مشاهده داشبورد",
    description: "دسترسی به نمای کلی و آمارهای سامانه",
    group: "عمومی و کارتابل‌های مدیریتی",
  },
  {
    key: "hospital.dashboard",
    label: "کارتابل رئیس بیمارستان",
    description: "نظارت کلان بر همه بخش‌های بیمارستان، کمبود نیرو، اضافه‌کاری و تأیید/انتشار برنامه‌ها",
    group: "عمومی و کارتابل‌های مدیریتی",
  },
  {
    key: "deputy.oversight",
    label: "کارتابل دفتر پرستاری معاونت درمان",
    description: "نظارت چندبیمارستانی، پایش اشتغال هم‌زمان، کنترل اجرای آیین‌نامه بهره‌وری و ارسال ابلاغیه",
    group: "عمومی و کارتابل‌های مدیریتی",
  },
  {
    key: "schedule.view",
    label: "مشاهده کارتابل شیفت‌بندی",
    description: "دیدن برنامه شیفت واحد و شیفت پرسنل در سایر بخش‌ها و چاپ آن",
    group: "شیفت‌بندی و برنامه‌ریزی",
  },
  {
    key: "schedule.manage",
    label: "ثبت و ویرایش شیفت‌ها (کارتابل سرپرستار)",
    description: "ثبت شیفت‌های بخش، نیاز نیرو، تخصیص دستی و تولید خودکار",
    group: "شیفت‌بندی و برنامه‌ریزی",
  },
  {
    key: "schedule.approve",
    label: "بررسی و تأیید برنامه شیفت",
    description: "تغییر وضعیت برنامه در گردش کار بررسی و تأیید",
    group: "شیفت‌بندی و برنامه‌ریزی",
  },
  {
    key: "schedule.publish",
    label: "انتشار و قفل برنامه شیفت",
    description: "انتشار نهایی، قفل کردن و بازگشایی مجاز برنامه",
    group: "شیفت‌بندی و برنامه‌ریزی",
  },
  {
    key: "personnel.view",
    label: "مشاهده پرونده پرسنل",
    description: "مشاهده فهرست و اطلاعات مجاز پرسنل (فقط خواندنی)",
    group: "کارگزینی و ساختار سازمانی",
  },
  {
    key: "personnel.manage",
    label: "کارتابل کارگزینی (ثبت، ویرایش و انتقال پرسنل)",
    description: "ثبت مشخصات پرسنل جدید، ویرایش، انتقال بین بخش‌ها و ورود Excel",
    group: "کارگزینی و ساختار سازمانی",
  },
  {
    key: "units.view",
    label: "مشاهده بیمارستان‌ها و واحدها",
    description: "مشاهده ساختار سازمانی و تعداد نیروها",
    group: "کارگزینی و ساختار سازمانی",
  },
  {
    key: "units.manage",
    label: "مدیریت بیمارستان‌ها و واحدها",
    description: "تعریف و فعال/غیرفعال‌سازی بیمارستان و واحد",
    group: "کارگزینی و ساختار سازمانی",
  },
  {
    key: "shifts.view",
    label: "مشاهده انواع شیفت",
    description: "مشاهده شیفت‌های تعریف‌شده و ساعات آن‌ها",
    group: "کارگزینی و ساختار سازمانی",
  },
  {
    key: "shifts.manage",
    label: "مدیریت انواع شیفت",
    description: "تعریف، رنگ‌بندی و فعال/غیرفعال‌سازی انواع شیفت",
    group: "کارگزینی و ساختار سازمانی",
  },
  {
    key: "requests.create",
    label: "ثبت درخواست و ارسال به دفتر پرستاری",
    description: "ثبت مرخصی، جابه‌جایی، تغییر یا ترجیح شیفت و ارسال برای تأیید",
    group: "درخواست‌ها، دفتر پرستاری و گزارش‌ها",
  },
  {
    key: "requests.review",
    label: "مشاهده و بررسی اولیه درخواست‌ها",
    description: "پیگیری وضعیت و مشاهده درخواست‌های پرسنل بخش",
    group: "درخواست‌ها، دفتر پرستاری و گزارش‌ها",
  },
  {
    key: "requests.nursing_approve",
    label: "تأیید نهایی و اعمال درخواست‌ها (دفتر پرستاری)",
    description: "تأیید یا رد نهایی درخواست‌ها در دفتر پرستاری بیمارستان و اعمال خودکار روی شیفت‌بندی",
    group: "درخواست‌ها، دفتر پرستاری و گزارش‌ها",
  },
  {
    key: "reports.view",
    label: "گزارش‌ها و خروجی Excel",
    description: "مشاهده کارکرد، اضافه‌کاری، چاپ و دانلود Excel",
    group: "درخواست‌ها، دفتر پرستاری و گزارش‌ها",
  },
  {
    key: "messages.view",
    label: "مشاهده و بررسی پیام‌ها (چت داخلی)",
    description: "چک کردن صندوق پیام‌ها و خواندن گفتگوها",
    group: "پیام‌رسانی و چت داخلی",
  },
  {
    key: "messages.send",
    label: "ارسال پیام به همکاران (چت داخلی)",
    description: "ارسال پیام جدید و پاسخ‌گویی به همکاران در چت داخلی",
    group: "پیام‌رسانی و چت داخلی",
  },
  {
    key: "messages.broadcast",
    label: "ارسال پیام گروهی (بخش یا بیمارستان)",
    description: "ارسال هم‌زمان پیام به اعضای یک بخش، یک نقش یا کل سامانه",
    group: "پیام‌رسانی و چت داخلی",
  },
  {
    key: "settings.manage",
    label: "تنظیمات عمومی، تعطیلات و قوانین",
    description: "مدیریت تعطیلات رسمی/اختصاصی، موتور قوانین و تنظیمات",
    group: "مدیریت و امنیت",
  },
  {
    key: "users.manage",
    label: "مدیریت کاربران سامانه",
    description: "ایجاد کاربر، تغییر گروه/واحد و فعال/غیرفعال‌سازی حساب",
    group: "مدیریت و امنیت",
  },
  {
    key: "roles.manage",
    label: "مدیریت گروه‌ها و سطوح دسترسی",
    description: "تعریف گروه جدید و تعیین دسترسی هر گروه (نقش)",
    group: "مدیریت و امنیت",
  },
  {
    key: "backups.manage",
    label: "پشتیبان‌گیری از سامانه",
    description: "ساخت پشتیبان جدید و دریافت فایل JSON",
    group: "مدیریت و امنیت",
  },
  {
    key: "audit.view",
    label: "مشاهده گزارش حسابرسی",
    description: "مشاهده تاریخچه تغییرات و عملیات حساس",
    group: "مدیریت و امنیت",
  },
];

export const ALL_PERMISSIONS: PermissionKey[] = PERMISSION_CATALOG.map((p) => p.key);

export type DefaultRoleDef = {
  code: string;
  name: string;
  description: string;
  permissions: PermissionKey[];
  isSystem: boolean;
};

export const DEFAULT_ROLES: DefaultRoleDef[] = [
  {
    code: "admin",
    name: "مدیر کل سامانه",
    description: "دسترسی کامل به تمامی بخش‌ها، کارتابل‌ها، کاربران، گروه‌ها و تنظیمات سامانه",
    permissions: [...ALL_PERMISSIONS],
    isSystem: true,
  },
  {
    code: "deputy_nursing",
    name: "دفتر پرستاری معاونت درمان",
    description: "کارتابل نظارتی کلان معاونت درمان دانشگاه: پایش تمام بیمارستان‌ها، اشتغال هم‌زمان، رعایت آیین‌نامه ارتقای بهره‌وری و ارسال ابلاغیه‌ها",
    permissions: [
      "dashboard.view",
      "deputy.oversight",
      "hospital.dashboard",
      "schedule.view",
      "schedule.approve",
      "schedule.publish",
      "personnel.view",
      "units.view",
      "shifts.view",
      "requests.review",
      "requests.nursing_approve",
      "messages.view",
      "messages.send",
      "messages.broadcast",
      "reports.view",
      "audit.view",
    ],
    isSystem: true,
  },
  {
    code: "hospital_manager",
    name: "رئیس / مدیر بیمارستان",
    description: "کارتابل رئیس بیمارستان: نظارت کلان بر تمام بخش‌ها، کمبود نیرو، اضافه‌کاری، تأیید و انتشار برنامه‌ها و صدور دستورات",
    permissions: [
      "dashboard.view",
      "hospital.dashboard",
      "schedule.view",
      "schedule.manage",
      "schedule.approve",
      "schedule.publish",
      "personnel.view",
      "personnel.manage",
      "units.view",
      "units.manage",
      "shifts.view",
      "shifts.manage",
      "requests.create",
      "requests.review",
      "requests.nursing_approve",
      "messages.view",
      "messages.send",
      "messages.broadcast",
      "reports.view",
      "settings.manage",
      "users.manage",
      "backups.manage",
      "audit.view",
    ],
    isSystem: true,
  },
  {
    code: "hr_manager",
    name: "کارگزینی / منابع انسانی",
    description: "کارتابل اختصاصی کارگزینی: ثبت مشخصات و اضافه کردن پرسنل، انتقال بین بخش‌ها، ورود Excel و گزارش کارکرد",
    permissions: [
      "dashboard.view",
      "schedule.view",
      "personnel.view",
      "personnel.manage",
      "units.view",
      "units.manage",
      "shifts.view",
      "requests.review",
      "messages.view",
      "messages.send",
      "reports.view",
      "users.manage",
      "audit.view",
    ],
    isSystem: true,
  },
  {
    code: "nursing_manager",
    name: "دفتر پرستاری / مدیر پرستاری",
    description: "کارتابل دفتر پرستاری بیمارستان: بررسی، تأیید/رد نهایی و اعمال درخواست‌ها، تأیید و انتشار برنامه‌های بخش‌ها",
    permissions: [
      "dashboard.view",
      "schedule.view",
      "schedule.manage",
      "schedule.approve",
      "schedule.publish",
      "personnel.view",
      "units.view",
      "shifts.view",
      "shifts.manage",
      "requests.create",
      "requests.review",
      "requests.nursing_approve",
      "messages.view",
      "messages.send",
      "messages.broadcast",
      "reports.view",
      "settings.manage",
    ],
    isSystem: true,
  },
  {
    code: "metron",
    name: "مترون بیمارستان",
    description: "مدیریت کلان دفتر پرستاری، تأیید و اعمال درخواست‌ها، قوانین، نیاز نیرو و انتشار برنامه بخش‌ها",
    permissions: [
      "dashboard.view",
      "schedule.view",
      "schedule.manage",
      "schedule.approve",
      "schedule.publish",
      "personnel.view",
      "units.view",
      "shifts.view",
      "shifts.manage",
      "requests.create",
      "requests.review",
      "requests.nursing_approve",
      "messages.view",
      "messages.send",
      "messages.broadcast",
      "reports.view",
      "settings.manage",
    ],
    isSystem: true,
  },
  {
    code: "supervisor",
    name: "سوپروایزر",
    description: "نظارت بر شیفت‌بندی بخش‌ها، تأیید درخواست‌ها در دفتر پرستاری و کنترل کمبود نیرو",
    permissions: [
      "dashboard.view",
      "schedule.view",
      "schedule.manage",
      "schedule.approve",
      "personnel.view",
      "units.view",
      "shifts.view",
      "requests.create",
      "requests.review",
      "requests.nursing_approve",
      "messages.view",
      "messages.send",
      "reports.view",
    ],
    isSystem: true,
  },
  {
    code: "head_nurse",
    name: "سرپرستار",
    description: "کارتابل شیفت‌بندی بخش خود، مشاهده شیفت پرسنل بخش در سایر بخش‌ها/بیمارستان‌ها و ثبت درخواست جهت ارسال به دفتر پرستاری",
    permissions: [
      "dashboard.view",
      "schedule.view",
      "schedule.manage",
      "schedule.approve",
      "personnel.view",
      "units.view",
      "shifts.view",
      "requests.create",
      "requests.review",
      "messages.view",
      "messages.send",
      "reports.view",
    ],
    isSystem: true,
  },
  {
    code: "planner",
    name: "مسئول برنامه‌ریزی",
    description: "تعریف دوره‌ها، ثبت نیاز نیرو، تخصیص و تولید خودکار برنامه شیفت",
    permissions: [
      "dashboard.view",
      "schedule.view",
      "schedule.manage",
      "personnel.view",
      "units.view",
      "shifts.view",
      "shifts.manage",
      "requests.create",
      "messages.view",
      "messages.send",
      "reports.view",
    ],
    isSystem: true,
  },
  {
    code: "unit_manager",
    name: "مسئول واحد",
    description: "مدیریت شیفت‌های واحد تحت سرپرستی و ارسال درخواست‌ها به دفتر پرستاری",
    permissions: [
      "dashboard.view",
      "schedule.view",
      "schedule.manage",
      "schedule.approve",
      "personnel.view",
      "units.view",
      "shifts.view",
      "requests.create",
      "requests.review",
      "messages.view",
      "messages.send",
      "reports.view",
    ],
    isSystem: true,
  },
  {
    code: "staff",
    name: "کارمند / پرستار",
    description: "مشاهده برنامه شخصی، ارسال پیشنهاد شیفت، ثبت درخواست مرخصی/جابه‌جایی و پیام‌رسانی داخلی در صورت مجوز",
    permissions: ["dashboard.view", "schedule.view", "requests.create", "messages.view", "messages.send"],
    isSystem: true,
  },
  {
    code: "auditor",
    name: "ناظر / حسابرس",
    description: "مشاهده بدون ویرایش برنامه‌ها، گزارش‌ها، پیام‌ها و سابقه حسابرسی عملیات",
    permissions: [
      "dashboard.view",
      "schedule.view",
      "personnel.view",
      "units.view",
      "shifts.view",
      "messages.view",
      "reports.view",
      "audit.view",
    ],
    isSystem: true,
  },
];

export const DEFAULT_ROLE_LABELS: Record<string, string> = Object.fromEntries(
  DEFAULT_ROLES.map((r) => [r.code, r.name])
);

export function hasPerm(
  permissions: string[] | undefined | null,
  perm: PermissionKey
): boolean {
  if (!permissions || !Array.isArray(permissions)) return false;
  return permissions.includes(perm);
}

export type ChatAccessMode = "inherit" | "enabled" | "read_only" | "disabled";

export const CHAT_ACCESS_LABELS: Record<ChatAccessMode, string> = {
  inherit: "طبق دسترسی گروه (پیش‌فرض)",
  enabled: "مجاز (مشاهده و ارسال پیام)",
  read_only: "فقط مشاهده (چک کردن پیام‌ها)",
  disabled: "غیرفعال (بدون دسترسی چت)",
};

export function resolveChatCapabilities(opts: {
  role: string;
  chatAccess?: string | null;
  permissions: string[];
}): { canView: boolean; canSend: boolean; canBroadcast: boolean } {
  if (opts.role === "admin") {
    return { canView: true, canSend: true, canBroadcast: true };
  }
  const mode = (opts.chatAccess || "inherit") as ChatAccessMode;
  const hasBroadcastPerm = opts.permissions.includes("messages.broadcast");
  if (mode === "disabled") {
    return { canView: false, canSend: false, canBroadcast: false };
  }
  if (mode === "read_only") {
    return { canView: true, canSend: false, canBroadcast: false };
  }
  if (mode === "enabled") {
    return { canView: true, canSend: true, canBroadcast: hasBroadcastPerm };
  }
  const canSend = opts.permissions.includes("messages.send");
  const canView = canSend || opts.permissions.includes("messages.view");
  return {
    canView,
    canSend,
    canBroadcast: canSend && hasBroadcastPerm,
  };
}

export function groupPermissions(): { group: string; items: PermissionItem[] }[] {
  const map = new Map<string, PermissionItem[]>();
  for (const item of PERMISSION_CATALOG) {
    const arr = map.get(item.group) || [];
    arr.push(item);
    map.set(item.group, arr);
  }
  return [...map.entries()].map(([group, items]) => ({ group, items }));
}

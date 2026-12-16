export const AUDIT_ACTION_LABELS: Record<string, string> = {
  create: "ایجاد",
  create_force: "تخصیص با استثنای مجاز",
  update: "ویرایش",
  update_permissions: "تغییر سطح دسترسی",
  toggle: "تغییر وضعیت فعال/غیرفعال",
  delete: "حذف",
  status: "تغییر وضعیت",
  generate: "تولید خودکار برنامه",
  review: "بررسی و اعمال درخواست (دفتر پرستاری)",
  cancel: "لغو درخواست",
  transfer: "انتقال پرسنل (کارگزینی)",
  submit_proposal: "ارسال پیشنهاد شیفت‌بندی به سرپرستار",
  apply_proposal: "اعمال پیشنهاد شیفت پرستار",
  review_proposal: "بررسی پیشنهاد شیفت پرستار",
  change_password: "تغییر رمز عبور",
  update_profile: "ویرایش پروفایل کاربری",
  revoke_sessions: "خروج از سایر نشست‌ها",
  broadcast_message: "ارسال پیام گروهی",
  send_directive: "ارسال ابلاغیه / تذکر مدیریتی",
  save: "ذخیره تنظیم",
};

export const AUDIT_ENTITY_LABELS: Record<string, string> = {
  user: "کاربر",
  role: "گروه دسترسی",
  hospital: "بیمارستان",
  unit: "واحد",
  personnel: "پرسنل",
  personnel_transfer: "انتقال پرسنل",
  shift_proposal: "پیشنهاد شیفت‌بندی پرستار",
  message: "پیام داخلی",
  shift_type: "نوع شیفت",
  period: "دوره برنامه‌ریزی",
  assignment: "تخصیص شیفت",
  request: "درخواست",
  holiday: "تعطیلی",
  rule: "قانون",
  setting: "تنظیم عمومی",
};

export const SETTING_KEY_LABELS: Record<string, string> = {
  hospital_name: "نام بیمارستان",
  timezone: "منطقه زمانی",
  default_monthly_hours: "ساعات موظفی ماهانه پیش‌فرض",
  min_rest_hours: "حداقل استراحت بین شیفت‌ها (ساعت)",
  max_consecutive_shifts: "سقف شیفت متوالی",
};

export function translateAuditAction(action: string): string {
  return AUDIT_ACTION_LABELS[action] || action;
}

export function translateAuditEntity(entity: string): string {
  return AUDIT_ENTITY_LABELS[entity] || entity;
}

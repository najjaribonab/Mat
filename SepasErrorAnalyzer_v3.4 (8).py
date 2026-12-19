# -*- coding: utf-8 -*-
"""
Sepas Error Analyzer v3.4
- تشخیص خودکار بدون نیاز به متن خطا
- پردازش همزمان چند XML
- الگوی مرجع کامل بخش‌های بیمارستانی ایران
- خروجی اکسل چندشیتی + گروه‌بندی ریزخدمات عین XML
- نمایش یافته‌ها در شیت‌های مرتبط (گروه‌ها و ریزخدمات)
"""

import tkinter as tk
from tkinter import filedialog, messagebox, scrolledtext
import xml.etree.ElementTree as ET
from openpyxl import Workbook
from openpyxl.styles import Font, Alignment, PatternFill, Border, Side
from openpyxl.utils import get_column_letter
from datetime import datetime
from collections import defaultdict
import os
import sys
import shutil
import re

# =============================================================================
# دانش خطاهای سپاس
# =============================================================================
ERROR_KNOWLEDGE = [
    {
        "keywords": [
            "error at verifyperson", "verifypersoninfo", "verifyperson2",
            "getpersonfromcivilservice", "getpersonfromresourceintegrator",
            "is_excepted", "error at getperson", "person not found",
        ],
        "category": "استعلام هویت",
        "title": "خطا در استعلام ثبت احوال (VerifyPerson)",
        "description": "سرویس ثبت احوال کد ملی/تاریخ تولد را تأیید نکرده یا سرویس قطع بوده است.",
        "solution": "کد ملی و سال تولد را با کارت ملی چک کنید؛ در صورت اختلال سرویس کمی بعد دوباره ارسال کنید.",
    },
    {
        "keywords": ["nationalcode is nothing", "nationalcode is empty", "soapmessagevo. nationalcode is nothing"],
        "category": "اجباری",
        "title": "کد ملی خالی است",
        "description": "برای بیمار ایرانی بالای ۱ سال کد ملی اجباری است.",
        "solution": "کد ملی ۱۰ رقمی وارد کنید (نوزاد زیر ۱ سال می‌تواند خالی باشد).",
    },
    {
        "keywords": ["nationalcode invalid", "invalid check digit", "nationalcode is block"],
        "category": "داده اشتباه",
        "title": "کد ملی نامعتبر است",
        "description": "کد ملی از نظر الگوریتم یا وضعیت معتبر نیست.",
        "solution": "کد ملی را اصلاح کنید.",
    },
    {
        "keywords": ["patient info is not matched with nationalcode", "person identifier do not match"],
        "category": "داده اشتباه",
        "title": "اطلاعات هویتی با کد ملی مطابقت ندارد",
        "description": "نام/نام‌خانوادگی/تاریخ تولد با پاسخ ثبت احوال یکی نیست.",
        "solution": "اطلاعات هویتی را با ثبت احوال یکسان کنید.",
    },
    {
        "keywords": ["final diagnosis is mandatory", "final diagnosis is not valid"],
        "category": "اجباری",
        "title": "تشخیص نهایی اجباری / نامعتبر است",
        "description": "در پرونده بستری باید حداقل یک تشخیص نهایی معتبر باشد.",
        "solution": "تشخیص نهایی با کد ICD معتبر ثبت کنید.",
    },
    {
        "keywords": ["conditionondischarge is mandatory"],
        "category": "اجباری",
        "title": "وضعیت ترخیص اجباری است",
        "description": "ConditionOnDischarge ثبت نشده است.",
        "solution": "وضعیت هنگام ترخیص را وارد کنید.",
    },
    {
        "keywords": [
            "admissiondate is mandatory", "admissiontype is mandatory", "medicalrecordtype is mandatory",
            "medicalrecordnumber is mandatory", "discharge is mandatory", "dischargedate is mandatory"
        ],
        "category": "اجباری",
        "title": "فیلد پذیرش/ترخیص اجباری خالی است",
        "description": "یکی از فیلدهای اجباری پذیرش یا ترخیص خالی است.",
        "solution": "تاریخ/نوع پذیرش، نوع پرونده، شماره پرونده و ترخیص را کامل کنید.",
    },
    {
        "keywords": [
            "servicedetails is mandatory", "service in servicedetails is mandatory",
            "servicetype in servicedetails is mandatory", "servicecount in servicedetails is mandatory"
        ],
        "category": "اجباری",
        "title": "ریز خدمات اجباری است یا ناقص است",
        "description": "ServiceDetails خالی یا فیلدهای اجباری خدمت ناقص است.",
        "solution": "ریز خدمات را با Service / ServiceType / ServiceCount کامل کنید.",
    },
    {
        "keywords": ["basicinsurancecontribution is not allowed"],
        "category": "بیمه",
        "title": "سهم بیمه پایه برای این بیمه مجاز نیست",
        "description": "معمولاً برای بیمه آزاد نباید سهم بیمه پایه ارسال شود.",
        "solution": "برای بیمه آزاد BasicInsuranceContribution را صفر/خالی کنید.",
    },
    {
        "keywords": ["insured number is mandatory in basic insurer"],
        "category": "بیمه",
        "title": "شماره بیمه برای بیمه پایه اجباری است",
        "description": "بیمه‌های پایه (تأمین اجتماعی، خدمات درمانی، نیروهای مسلح و …) شماره بیمه می‌خواهند.",
        "solution": "شماره بیمه بیمار را وارد کنید.",
    },
    {
        "keywords": ["insurerbox is invalid", "insurancebox is invalid"],
        "category": "بیمه",
        "title": "صندوق بیمه نامعتبر است",
        "description": "کد/مقدار صندوق بیمه با سازمان بیمه جور نیست.",
        "solution": "صندوق بیمه را مطابق جدول کدینگ سپاس انتخاب کنید.",
    },
    {
        "keywords": [
            "patientcontribution cost do not match in level 1", "total cost do not match in level 1",
            "other costs do not match in level 2", "other cost"
        ],
        "category": "محاسبات",
        "title": "عدم تطابق مبالغ بین سطوح صورتحساب",
        "description": "جمع سطح خلاصه با گروه‌ها یا سایر هزینه‌ها یکی نیست.",
        "solution": "مبالغ TotalCharge / سهم بیمار / OtherCosts را در همه سطوح یکسان کنید.",
    },
    {
        "keywords": [
            "magnitude of totalpatientcontribution is invalid", "magnitude of cost is invalid",
            "totalcharge is null", "servicecount of billsummary is invalid"
        ],
        "category": "محاسبات",
        "title": "مقدار عددی هزینه نامعتبر است",
        "description": "مبلغ منفی، خالی یا خارج از محدوده مجاز است.",
        "solution": "مقادیر Magnitude را اصلاح کنید (منفی نباشد).",
    },
    {
        "keywords": [
            "terminologyid is not registered", "is not register", "coding is invalid",
            "medical record type is invalid", "kvalue of service is invalid", "kvalue of service is mandatory"
        ],
        "category": "کدینگ",
        "title": "کد یا اصطلاح‌شناسی در سپاس ثبت نشده / نامعتبر است",
        "description": "کد خدمت، نوع پرونده یا KValue با کدینگ وزارت بهداشت مطابقت ندارد.",
        "solution": "کدها را با آخرین نسخه کدینگ سپاس به‌روزرسانی کنید.",
    },
    {
        "keywords": ["do_coded_text is not complete", "do_coded_text"],
        "category": "ساختار",
        "title": "فیلد کدشده ناقص است",
        "description": "Value / Coded_string / Terminology_id کامل نیست.",
        "solution": "هر سه بخش DO_CODED_TEXT را پر کنید.",
    },
    {
        "keywords": ["خطا در تعدیلات", "error در تعدیلات", "تعدیلات", "taadilat", "adjustment"],
        "category": "محاسبات",
        "title": "خطا در تعدیلات",
        "description": "ناهماهنگی محاسبات/تعدیلات؛ اغلب اختلاف جمع ریز با خلاصه یا گروه، یا مشکل یارانه/OtherCosts.",
        "solution": "جمع ریز خدمات، گروه‌ها و مبلغ کل را یکسان کنید؛ تشخیص نهایی، نوع پذیرش و نحوه توزیع یارانه را بررسی کنید.",
    },
    {
        "keywords": ["billsummaryvo", "patientbillmessagevo"],
        "category": "ساختار",
        "title": "خطا در اعتبارسنجی پیام صورتحساب",
        "description": "اعتبارسنج سپاس روی ساختار کلی پیام خطا داده است.",
        "solution": "خلاصه مالی، گروه‌ها و ریز خدمات را از نظر ساختار و مبالغ بررسی کنید.",
    },
]

BASIC_INSURERS = [
    "تامين اجتماعي", "تأمین اجتماعی", "تامين‌اجتماعي",
    "خدمات درماني", "خدمات درمانی", "سلامت", "بيمه سلامت", "بیمه سلامت",
    "نيروهاي مسلح", "نیروهای مسلح", "مسلح",
    "کميته امداد", "کمیته امداد",
    "بانک‌ها", "بانکها",
]
FREE_INSURER_KEYWORDS = ["آزاد", "آزاد غير", "غير بيمه", "غیر بیمه"]

# =============================================================================
# REFERENCE_PROFILES
# =============================================================================
REFERENCE_PROFILES = {
    "اورژانس_تحت_نظر": {
        "label": "اورژانس تحت نظر",
        "wards": [
            "اورژانس", "اورژانس جنرال", "اورژانس عمومی", "اورژانس زنان", "اورژانس اطفال",
            "اورژانس کودکان", "تریاژ", "اتاق احیا", "اتاق احیاء", "تحت نظر", "اتاق تحت نظر",
            "ایزوله اورژانس", "اتاق ایزوله", "گچ‌گیری", "اتاق گچ‌گیری", "اتاق اقدامات"
        ],
        "med_types": ["اورژانس تحت نظر", "اورژانس"],
        "required_final_dx": True,
        "required_discharge_cond": True,
        "national_code_adult": True,
        "expect_services": ["ويزيت", "ویزیت"],
    },
    "بستري": {
        "label": "بستری عادی",
        "wards": [
            "داخلي", "داخلی", "جراحي", "جراحی", "جراحی عمومی", "جراحی جنرال",
            "اطفال", "کودکان", "زنان", "زايمان", "زایمان",
            "ارتوپدي", "ارتوپدی", "مغز و اعصاب", "اعصاب", "نورولوژی",
            "قلب", "قلب و عروق", "عفوني", "عفونی", "ریه", "گوارش",
            "کلیه", "نفرولوژی", "اورولوژي", "اورولوژی",
            "پوست", "گوش و حلق و بيني", "گوش و حلق و بینی", "ENT",
            "چشم", "روان‌پزشکی", "روانپزشکی", "غدد", "روماتولوژی",
            "انکولوژی", "هماتولوژی", "خون"
        ],
        "med_types": ["بستري", "بستری"],
        "required_final_dx": True,
        "required_discharge_cond": True,
        "national_code_adult": True,
        "expect_services": ["هتلينگ", "هتلینگ"],
    },
    "مراقبت_ويژه": {
        "label": "مراقبت ویژه (ICU/CCU/NICU/PICU)",
        "wards": [
            "ICU", "آی سی یو", "آی‌سی‌یو", "مراقبت ويژه", "مراقبت ویژه",
            "CCU", "سی سی یو", "سی‌سی‌یو",
            "NICU", "PICU", "آی سی یو جراحی", "آی سی یو داخلی",
            "آی سی یو قلب", "آی سی یو مغز و اعصاب", "CICU"
        ],
        "med_types": ["بستري", "بستری"],
        "required_final_dx": True,
        "required_discharge_cond": True,
        "national_code_adult": True,
        "expect_services": ["هتلينگ", "هتلینگ"],
    },
    "اتاق_عمل": {
        "label": "اتاق عمل و جراحی",
        "wards": [
            "اتاق عمل", "اتاق عمل عمومی", "اتاق عمل تخصصی", "Hybrid OR",
            "ریکاوری", "PACU", "جراحی قلب باز", "اتاق عمل قلب",
            "اتاق عمل ارتوپدی", "اتاق عمل اعصاب", "اتاق عمل زنان",
            "اتاق عمل چشم", "اتاق عمل ENT", "اتاق عمل ارولوژی"
        ],
        "med_types": ["بستري", "بستری", "گلوبال"],
        "required_final_dx": True,
        "required_discharge_cond": True,
        "national_code_adult": True,
        "expect_services": [],
    },
    "نوزادان": {
        "label": "نوزادان",
        "wards": ["نوزادان", "نوزاد", "NICU", "بخش نوزادان"],
        "med_types": ["بستري", "بستری"],
        "required_final_dx": True,
        "required_discharge_cond": True,
        "national_code_adult": False,
        "expect_services": [],
    },
    "گلوبال": {
        "label": "گلوبال (زایمان / سزارین)",
        "wards": [
            "زايمان", "زایمان", "سزارين", "سزارین", "بلوک زايمان", "بلوک زایمان",
            "اتاق زایمان", "LDR", "اتاق عمل زنان", "اتاق عمل سزارین"
        ],
        "med_types": ["گلوبال"],
        "required_final_dx": True,
        "required_discharge_cond": True,
        "national_code_adult": True,
        "expect_services": ["گلوبال"],
        "require_global_package": True,
    },
    "همودياليز": {
        "label": "همودیالیز",
        "wards": ["همودياليز", "همودیالیز", "دياليز", "دیالیز"],
        "med_types": ["بستري موقت", "بستری موقت", "سرپايي", "سرپایی"],
        "required_final_dx": True,
        "required_discharge_cond": True,
        "national_code_adult": True,
        "expect_services": ["دياليز", "دیالیز"],
    },
    "بستري_موقت": {
        "label": "بستری موقت / اقدامات خاص",
        "wards": [
            "آندوسکوپی", "آنژیوگرافی", "Cath Lab", "سنگ‌شکن",
            "شیمی‌درمانی", "تزریق انکولوژی", "سوختگی"
        ],
        "med_types": ["بستري موقت", "بستری موقت"],
        "required_final_dx": True,
        "required_discharge_cond": True,
        "national_code_adult": True,
        "expect_services": [],
    },
    "سرپايي": {
        "label": "سرپایی / درمانگاه",
        "wards": [
            "درمانگاه", "کلينيک", "کلینیک", "سرپايي", "سرپایی",
            "فیزیوتراپی", "توانبخشی"
        ],
        "med_types": ["سرپايي", "سرپایی"],
        "required_final_dx": False,
        "required_discharge_cond": False,
        "national_code_adult": True,
        "expect_services": [],
    },
    "تشخيصي": {
        "label": "تشخیصی و پشتیبانی",
        "wards": [
            "آزمایشگاه", "پاتولوژی", "رادیولوژی", "سونوگرافی", "CT", "MRI",
            "ماموگرافی", "فلوروسکوپی", "داروخانه", "بانک خون"
        ],
        "med_types": ["سرپايي", "سرپایی", "بستري موقت", "بستری موقت"],
        "required_final_dx": False,
        "required_discharge_cond": False,
        "national_code_adult": True,
        "expect_services": [],
    },
    "پيش‌فرض": {
        "label": "پیش‌فرض",
        "wards": [],
        "med_types": [],
        "required_final_dx": True,
        "required_discharge_cond": True,
        "national_code_adult": True,
        "expect_services": [],
    },
}


class SepasAnalyzer:
    def __init__(self, root):
        self.root = root
        self.root.title("تحلیلگر خطای سپاس v3.4")
        self.root.geometry("920x480")
        self.root.minsize(820, 420)
        self.root.configure(bg="#f8fafc")
        self.root.resizable(True, True)

        if getattr(sys, "frozen", False):
            self.base_dir = os.path.dirname(sys.executable)
        else:
            self.base_dir = os.path.dirname(os.path.abspath(__file__))

        self.excel_dir = os.path.join(self.base_dir, "excel")
        self.xml_dir = os.path.join(self.base_dir, "xml")
        os.makedirs(self.excel_dir, exist_ok=True)
        os.makedirs(self.xml_dir, exist_ok=True)

        self.xml_paths = []
        self.create_ui()

    # ------------------------------------------------------------------ UI
    def create_ui(self):
        header = tk.Frame(self.root, bg="#0f172a")
        header.pack(fill="x")
        tk.Label(
            header, text="تحلیلگر خطای سپاس — نسخه ۳.۴",
            font=("Tahoma", 13, "bold"), bg="#0f172a", fg="white",
        ).pack(pady=(6, 0))
        tk.Label(
            header,
            text="گروه‌بندی ریزخدمات  |  نمایش خطا در شیت‌ها  |  تشخیص خودکار",
            font=("Tahoma", 8), bg="#0f172a", fg="#94a3b8",
        ).pack(pady=(0, 5))

        f1 = tk.LabelFrame(
            self.root, text=" ۱. انتخاب XML (تک‌فایل / چندفایل / پوشه) ",
            font=("Tahoma", 9, "bold"), bg="#f8fafc", padx=8, pady=4,
        )
        f1.pack(fill="x", padx=12, pady=(8, 2))

        btnrow = tk.Frame(f1, bg="#f8fafc")
        btnrow.pack(fill="x")
        tk.Button(btnrow, text="انتخاب فایل‌ها", command=self.browse_files,
                  font=("Tahoma", 9), bg="#2563eb", fg="white", padx=10, relief="flat").pack(side="left", padx=2)
        tk.Button(btnrow, text="انتخاب پوشه", command=self.browse_folder,
                  font=("Tahoma", 9), bg="#1d4ed8", fg="white", padx=10, relief="flat").pack(side="left", padx=2)
        tk.Button(btnrow, text="پاک کردن لیست", command=self.clear_files,
                  font=("Tahoma", 9), bg="#64748b", fg="white", padx=8, relief="flat").pack(side="left", padx=2)

        self.var_copy_xml = tk.BooleanVar(value=True)
        tk.Checkbutton(
            btnrow, text="کپی XML به پوشه xml", variable=self.var_copy_xml,
            font=("Tahoma", 8), bg="#f8fafc",
        ).pack(side="left", padx=8)

        self.lst_files = tk.Listbox(f1, height=3, font=("Consolas", 9), selectmode="extended")
        self.lst_files.pack(fill="x", pady=(4, 0))
        self.lbl_count = tk.Label(f1, text="۰ فایل", font=("Tahoma", 8), bg="#f8fafc", fg="#64748b", anchor="e")
        self.lbl_count.pack(fill="x")

        f2 = tk.LabelFrame(
            self.root,
            text=" ۲. متن خطای سپاس (اختیاری) ",
            font=("Tahoma", 9, "bold"), bg="#f8fafc", padx=8, pady=3,
        )
        f2.pack(fill="x", padx=12, pady=2)
        bf = tk.Frame(f2, bg="#f8fafc")
        bf.pack(fill="x")
        tk.Button(bf, text="چسباندن", command=self.paste_error, font=("Tahoma", 8),
                  bg="#0ea5e9", fg="white", relief="flat", padx=8).pack(side="right", padx=2)
        tk.Button(bf, text="پاک کردن", command=self.clear_error, font=("Tahoma", 8),
                  bg="#64748b", fg="white", relief="flat", padx=8).pack(side="right", padx=2)
        self.txt_error = scrolledtext.ScrolledText(f2, height=2, font=("Consolas", 9), wrap="word")
        self.txt_error.pack(fill="x", pady=(2, 0))

        f3 = tk.Frame(self.root, bg="#f8fafc")
        f3.pack(fill="x", padx=12, pady=6)
        tk.Button(
            f3, text="تحلیل و ساخت گزارش اکسل", command=self.run_analysis,
            font=("Tahoma", 10, "bold"), bg="#059669", fg="white",
            padx=14, pady=5, relief="flat",
        ).pack(side="right", padx=3)
        tk.Button(
            f3, text="باز کردن پوشه excel",
            command=lambda: os.startfile(self.excel_dir) if os.name == "nt"
            else os.system(f'xdg-open "{self.excel_dir}"'),
            font=("Tahoma", 9), bg="#64748b", fg="white", padx=10, relief="flat",
        ).pack(side="right", padx=3)

        self.status = tk.Label(
            self.root, text=f"آماده  |  excel: {self.excel_dir}",
            font=("Tahoma", 8), bg="#e2e8f0", anchor="e", padx=8, pady=3,
        )
        self.status.pack(fill="x", side="bottom")

    def browse_files(self):
        paths = filedialog.askopenfilenames(filetypes=[("XML", "*.xml"), ("All", "*.*")])
        if paths:
            for p in paths:
                if p not in self.xml_paths:
                    self.xml_paths.append(p)
            self.refresh_list()

    def browse_folder(self):
        folder = filedialog.askdirectory()
        if not folder:
            return
        for name in sorted(os.listdir(folder)):
            if name.lower().endswith(".xml"):
                p = os.path.join(folder, name)
                if p not in self.xml_paths:
                    self.xml_paths.append(p)
        self.refresh_list()

    def clear_files(self):
        self.xml_paths = []
        self.refresh_list()

    def refresh_list(self):
        self.lst_files.delete(0, tk.END)
        for p in self.xml_paths:
            self.lst_files.insert(tk.END, os.path.basename(p))
        self.lbl_count.config(text=f"{len(self.xml_paths)} فایل انتخاب شده")

    def paste_error(self):
        try:
            self.txt_error.delete("1.0", tk.END)
            self.txt_error.insert("1.0", self.root.clipboard_get())
        except tk.TclError:
            messagebox.showwarning("هشدار", "کلیپ‌بورد خالی است.")

    def clear_error(self):
        self.txt_error.delete("1.0", tk.END)

    # ------------------------------------------------------------------ XML helpers
    def local(self, tag):
        return tag.split("}")[-1] if tag and "}" in tag else (tag or "")

    def find(self, parent, name):
        if parent is None:
            return None
        for c in parent:
            if self.local(c.tag) == name:
                return c
        return None

    def findall(self, parent, name):
        if parent is None:
            return []
        return [c for c in parent if self.local(c.tag) == name]

    def find_deep(self, parent, name):
        if parent is None:
            return None
        for el in parent.iter():
            if self.local(el.tag) == name:
                return el
        return None

    def findall_deep(self, parent, name):
        if parent is None:
            return []
        return [el for el in parent.iter() if self.local(el.tag) == name]

    def text(self, el, default="-"):
        if el is None or el.text is None:
            return default
        return el.text.strip() or default

    def attr(self, el, name, default="-"):
        if el is None:
            return default
        return el.get(name, default) or default

    def val(self, el, default="-"):
        return self.attr(el, "Value", default)

    def mag(self, parent, tag_name):
        """خواندن Magnitude از فرزند مستقیم"""
        if parent is None:
            return None
        node = None
        for c in parent:
            if self.local(c.tag) == tag_name:
                node = c
                break
        if node is None:
            return None
        for c in node:
            if self.local(c.tag) == "Magnitude" and c.text:
                try:
                    return float(c.text.replace(",", ""))
                except Exception:
                    return None
        return None

    def service_count(self, service_el):
        """استخراج تعداد خدمت (از Magnitude)"""
        v = self.mag(service_el, "ServiceCount")
        if v is not None:
            return v
        # fallback
        sc = self.find(service_el, "ServiceCount")
        if sc is not None and sc.text:
            try:
                return float(sc.text.replace(",", ""))
            except Exception:
                pass
        return None

    def date_str(self, parent, tag_name):
        node = self.find(parent, tag_name) or self.find_deep(parent, tag_name)
        if node is None:
            return "-/-/-"
        return f"{self.text(self.find(node, 'Year'))}/{self.text(self.find(node, 'Month'))}/{self.text(self.find(node, 'Day'))}"

    def fmt_num(self, v):
        if v is None:
            return "-"
        try:
            if isinstance(v, float) and v.is_integer():
                v = int(v)
            return f"{v:,.0f}" if isinstance(v, (int, float)) else str(v)
        except Exception:
            return str(v)

    def get_yarane_amount(self, el):
        total = 0.0
        other = self.find(el, "OtherCosts")
        if other is None:
            return 0.0
        for oc in self.findall(other, "QuantitiesVO"):
            name_el = self.find(oc, "Name")
            name = self.val(name_el)
            code = self.attr(name_el, "Coded_string")
            if (name and "یارانه" in name) or code == "24":
                val_node = self.find(oc, "Value")
                mag_node = self.find(val_node, "Magnitude") if val_node is not None else None
                if mag_node is not None and mag_node.text:
                    try:
                        total += float(mag_node.text.replace(",", ""))
                    except Exception:
                        pass
        return total

    def get_age_years(self, person, admission):
        try:
            bd = self.find_deep(person, "BirthDate")
            ad = self.find_deep(admission, "AdmissionDate")
            if not bd or not ad:
                return None
            by = int(self.text(self.find(bd, "Year")) or 0)
            bm = int(self.text(self.find(bd, "Month")) or 1)
            bd_d = int(self.text(self.find(bd, "Day")) or 1)
            ay = int(self.text(self.find(ad, "Year")) or 0)
            am = int(self.text(self.find(ad, "Month")) or 1)
            ad_d = int(self.text(self.find(ad, "Day")) or 1)
            if by < 1300 or ay < 1300:
                return None
            age = ay - by
            if (am, ad_d) < (bm, bd_d):
                age -= 1
            return max(0, age)
        except Exception:
            return None

    def get_top_level_services(self, root):
        bill_services = self.find_deep(root, "BillServices")
        if bill_services is None:
            return []
        return self.findall(bill_services, "ServiceDetailsVO")

    def find_error_info(self, error_text):
        if not error_text or not error_text.strip():
            return None, False
        err = re.sub(r"\s+", " ", error_text.lower()).strip()
        for item in ERROR_KNOWLEDGE:
            for kw in item["keywords"]:
                if kw in err:
                    return dict(item), True
        return None, False

    def is_basic_insurer(self, insurer_val):
        if not insurer_val:
            return False
        for b in BASIC_INSURERS:
            if b in insurer_val:
                return True
        for f in FREE_INSURER_KEYWORDS:
            if f in insurer_val:
                return False
        return False

    def is_free_insurer(self, insurer_val):
        if not insurer_val:
            return False
        return any(f in insurer_val for f in FREE_INSURER_KEYWORDS)

    def select_profile(self, med, adm, ward, age, top_services):
        ward = (ward or "").strip()
        med = (med or "").strip()
        stypes = " ".join(self.val(self.find(s, "ServiceType")) or "" for s in top_services)

        if age is not None and age < 1:
            return "نوزادان", REFERENCE_PROFILES["نوزادان"]
        if "گلوبال" in med:
            return "گلوبال", REFERENCE_PROFILES["گلوبال"]
        if any(w in ward for w in REFERENCE_PROFILES["همودياليز"]["wards"]) or "دياليز" in stypes or "دیالیز" in stypes:
            return "همودياليز", REFERENCE_PROFILES["همودياليز"]
        if any(w in ward for w in REFERENCE_PROFILES["مراقبت_ويژه"]["wards"]):
            return "مراقبت_ويژه", REFERENCE_PROFILES["مراقبت_ويژه"]
        if any(w in ward for w in REFERENCE_PROFILES["نوزادان"]["wards"]):
            return "نوزادان", REFERENCE_PROFILES["نوزادان"]
        if "اورژانس تحت نظر" in med or (
            any(w in ward for w in REFERENCE_PROFILES["اورژانس_تحت_نظر"]["wards"])
            and ("اورژانس" in med or "اورژانس" in (adm or ""))
        ):
            return "اورژانس_تحت_نظر", REFERENCE_PROFILES["اورژانس_تحت_نظر"]
        if any(w in ward for w in REFERENCE_PROFILES["اتاق_عمل"]["wards"]):
            return "اتاق_عمل", REFERENCE_PROFILES["اتاق_عمل"]
        if "موقت" in med or any(w in ward for w in REFERENCE_PROFILES["بستري_موقت"]["wards"]):
            return "بستري_موقت", REFERENCE_PROFILES["بستري_موقت"]
        if "سرپايي" in med or "سرپایی" in med or any(w in ward for w in REFERENCE_PROFILES["سرپايي"]["wards"]):
            return "سرپايي", REFERENCE_PROFILES["سرپايي"]
        if any(w in ward for w in REFERENCE_PROFILES["تشخيصي"]["wards"]):
            return "تشخيصي", REFERENCE_PROFILES["تشخيصي"]
        if "بستري" in med or "بستری" in med or any(w in ward for w in REFERENCE_PROFILES["بستري"]["wards"]):
            return "بستري", REFERENCE_PROFILES["بستري"]
        return "پيش‌فرض", REFERENCE_PROFILES["پيش‌فرض"]

    def build_type_mismatch(self, groups, top_services):
        """محاسبه اختلاف مبلغ هر نوع خدمت بین گروه و ریز"""
        detail_by_type = defaultdict(float)
        for s in top_services:
            st = self.val(self.find(s, "ServiceType")) or "نامشخص"
            detail_by_type[st] += self.mag(s, "TotalCharge") or 0

        mismatched = []
        for g in groups:
            st = self.val(self.find(g, "ServiceType")) or "نامشخص"
            g_tc = self.mag(g, "TotalCharge") or 0
            d_tc = detail_by_type.get(st, 0)
            if abs(g_tc - d_tc) > 1:
                mismatched.append({
                    "type": st,
                    "group_tc": g_tc,
                    "detail_tc": d_tc,
                    "diff": g_tc - d_tc,
                })
        return mismatched

    def analyze_one(self, xml_path, error_text=""):
        tree = ET.parse(xml_path)
        root = tree.getroot()

        person = self.find_deep(root, "Person")
        admission = self.find_deep(root, "Admission")
        discharge = self.find_deep(root, "Discharge")
        bill = self.find_deep(root, "BillSummary")
        groups = self.findall_deep(root, "ServiceGroupRowVO")
        top_services = self.get_top_level_services(root)
        diags = self.findall_deep(root, "DiagnosisVO")
        ins = self.find_deep(root, "InsuranceVO")

        med = self.val(self.find(bill, "MedicalRecordType")) if bill is not None else "-"
        if med == "-":
            med = self.val(self.find_deep(root, "MedicalRecordType"))
        adm = self.val(self.find(admission, "AdmissionType")) if admission is not None else "-"
        ward_el = self.find(admission, "AdmissionWard") if admission is not None else None
        ward = self.text(self.find(ward_el, "Name")) if ward_el is not None else "-"
        age = self.get_age_years(person, admission)
        insurer = self.val(self.find(ins, "Insurer")) if ins is not None else self.val(self.find(bill, "Insurer") if bill is not None else None)

        sum_charge = self.mag(bill, "TotalCharge")
        sum_basic = self.mag(bill, "TotalBasicInsuranceContribution")
        sum_patient = self.mag(bill, "TotalPatientContribution")
        sum_g_charge = sum(self.mag(g, "TotalCharge") or 0 for g in groups)
        sum_g_patient = sum(self.mag(g, "PatientContribution") or 0 for g in groups)
        sum_d_charge = sum(self.mag(s, "TotalCharge") or 0 for s in top_services)
        sum_yarane = sum(self.get_yarane_amount(s) for s in top_services)
        mismatched = self.build_type_mismatch(groups, top_services)

        # --- بررسی ریز به ریز خدمات (برای هایلایت در اکسل) ---
        bad_services = []  # list of dict: {index, name, code, reasons}
        for i, s in enumerate(top_services):
            reasons = []
            tc = self.mag(s, "TotalCharge")
            pc = self.mag(s, "PatientContribution")
            bc = self.mag(s, "BasicInsuranceContribution")
            cnt = self.service_count(s)
            yar = self.get_yarane_amount(s)
            svc = self.find(s, "Service")
            name = self.val(svc) or "-"
            code = self.attr(svc, "Coded_string") or "-"

            if pc is not None and pc < 0:
                reasons.append(f"سهم بیمار منفی ({self.fmt_num(pc)})")
            if bc is not None and bc < 0:
                reasons.append(f"سهم بیمه منفی ({self.fmt_num(bc)})")
            if tc is not None and tc < 0:
                reasons.append(f"مبلغ کل منفی ({self.fmt_num(tc)})")
            if cnt is not None and cnt < 0:
                reasons.append(f"تعداد منفی ({self.fmt_num(cnt)})")

            # ناهماهنگی فقط وقتی سهم بیمار صراحتاً در XML پر شده باشد
            # اگر سهم بیمار خالی باشد، اختلاف با بیمه معمولاً طبیعی است (سهم بیمار در سطح گروه/خلاصه محاسبه می‌شود)
            if tc is not None and tc > 0 and pc is not None:
                parts_sum = pc + (bc or 0) + yar
                if abs(parts_sum - tc) > 100:
                    reasons.append(f"ناهماهنگی سهم‌ها با مبلغ کل (اختلاف {self.fmt_num(abs(parts_sum - tc))})")

            if reasons:
                bad_services.append({
                    "index": i,
                    "name": name,
                    "code": code,
                    "reasons": reasons,
                    "patient": pc,
                    "total": tc,
                })

        profile_key, profile = self.select_profile(med, adm, ward, age, top_services)
        findings = []

        # ثبت یافته برای خدمات مشکل‌دار
        if bad_services:
            sample = bad_services[:5]
            desc_parts = [f"{b['name']} ({b['code']}): {', '.join(b['reasons'])}" for b in sample]
            more = f" و {len(bad_services)-5} مورد دیگر" if len(bad_services) > 5 else ""
            findings.append({
                "severity": "high",
                "category": "محاسبات",
                "title": f"خدمت مشکل‌دار در ریز ({len(bad_services)} مورد)",
                "description": " | ".join(desc_parts) + more,
                "solution": "در شیت ریزخدمات، ردیف‌های قرمز را پیدا کنید و سهم بیمار/بیمه/مبلغ کل را اصلاح کنید.",
                "bad_service_indexes": [b["index"] for b in bad_services],
            })

        # --- قواعد الگو ---
        has_final = False
        for d in diags:
            st = self.val(self.find(d, "Status"))
            code = self.attr(self.find(d, "Status"), "Coded_string")
            if st and ("نهایی" in st or "final" in st.lower() or code == "3"):
                has_final = True
                break
        if profile.get("required_final_dx") and diags and not has_final:
            findings.append({
                "severity": "high", "category": "اجباری",
                "title": "تشخیص نهایی ثبت نشده",
                "description": f"الگوی «{profile['label']}» تشخیص نهایی می‌خواهد.",
                "solution": "یک تشخیص با وضعیت نهایی اضافه کنید.",
            })
        if profile.get("required_final_dx") and not diags:
            findings.append({
                "severity": "high", "category": "اجباری",
                "title": "هیچ تشخیصی ثبت نشده",
                "description": "لیست Diagnosis خالی است.",
                "solution": "حداقل تشخیص نهایی را ثبت کنید.",
            })

        cond = self.val(self.find(discharge, "ConditionOnDischarge")) if discharge is not None else "-"
        if profile.get("required_discharge_cond") and (not cond or cond == "-"):
            findings.append({
                "severity": "high", "category": "اجباری",
                "title": "وضعیت ترخیص خالی است",
                "description": "ConditionOnDischarge اجباری است.",
                "solution": "وضعیت ترخیص را وارد کنید.",
            })

        national_code = self.attr(person, "NationalCode")
        nationality = self.val(self.find(person, "Nationality"))
        is_iranian = "IRAN" in (nationality or "").upper() or nationality in ("ايران", "ایران", "-", "")
        if profile.get("national_code_adult") and is_iranian and (age is None or age >= 1):
            if not national_code or national_code == "-":
                findings.append({
                    "severity": "high", "category": "اجباری",
                    "title": "کد ملی خالی است",
                    "description": "بیمار ایرانی بالای ۱ سال باید کد ملی داشته باشد.",
                    "solution": "کد ملی ۱۰ رقمی وارد کنید.",
                })

        if not top_services:
            findings.append({
                "severity": "high", "category": "اجباری",
                "title": "ریز خدمات خالی است",
                "description": "ServiceDetailsVO وجود ندارد.",
                "solution": "ریز خدمات را پر کنید.",
            })
        if not groups:
            findings.append({
                "severity": "high", "category": "اجباری",
                "title": "گروه خدمات خالی است",
                "description": "ServiceGroupRow خالی است.",
                "solution": "گروه‌های خدمت را پر کنید.",
            })

        # مالی
        if sum_patient is not None and sum_patient < 0:
            findings.append({
                "severity": "high", "category": "محاسبات",
                "title": "سهم بیمار منفی است",
                "description": f"سهم بیمار = {self.fmt_num(sum_patient)}",
                "solution": "محاسبات سهم بیمار را اصلاح کنید.",
            })
        if sum_charge is not None and abs((sum_g_charge or 0) - sum_charge) > 1:
            findings.append({
                "severity": "high", "category": "محاسبات",
                "title": "مبلغ کل خلاصه ≠ جمع گروه‌ها",
                "description": f"خلاصه {self.fmt_num(sum_charge)} / گروه‌ها {self.fmt_num(sum_g_charge)}",
                "solution": "جمع گروه‌ها را با مبلغ کل یکی کنید.",
            })
        if sum_patient is not None and abs((sum_g_patient or 0) - sum_patient) > 1:
            findings.append({
                "severity": "high", "category": "محاسبات",
                "title": "سهم بیمار خلاصه ≠ جمع گروه‌ها",
                "description": f"خلاصه {self.fmt_num(sum_patient)} / گروه‌ها {self.fmt_num(sum_g_patient)}",
                "solution": "جمع سهم بیمار گروه‌ها را اصلاح کنید.",
            })

        # اختلاف گروه با ریز (مهم برای خطا در تعدیلات)
        if mismatched:
            parts = [f"{m['type']}: اختلاف {self.fmt_num(abs(m['diff']))}" for m in mismatched]
            findings.append({
                "severity": "high", "category": "محاسبات",
                "title": "اختلاف مبلغ گروه با ریز خدمات (مظنون به خطا در تعدیلات)",
                "description": " | ".join(parts),
                "solution": "برای هر نوع خدمت، مبلغ گروه باید با جمع ریز همان نوع یکی باشد. این مورد اغلب باعث «خطا در تعدیلات» می‌شود.",
                "mismatched_types": [m["type"] for m in mismatched],
            })
        elif sum_charge is not None and sum_d_charge is not None and abs(sum_d_charge - sum_charge) > 1:
            findings.append({
                "severity": "high", "category": "محاسبات",
                "title": "جمع ریز خدمات ≠ مبلغ کل صورتحساب",
                "description": f"ریز {self.fmt_num(sum_d_charge)} / کل {self.fmt_num(sum_charge)} / اختلاف {self.fmt_num(abs(sum_d_charge - sum_charge))}",
                "solution": "جمع ریز را با مبلغ کل یکی کنید.",
            })

        # بیمه
        if self.is_free_insurer(insurer) and (sum_basic or 0) > 0:
            findings.append({
                "severity": "medium", "category": "بیمه",
                "title": "سهم بیمه پایه برای بیمه آزاد پر شده",
                "description": f"بیمه «{insurer}» آزاد به نظر می‌رسد ولی سهم بیمه پایه = {self.fmt_num(sum_basic)}",
                "solution": "برای بیمه آزاد سهم بیمه پایه را صفر کنید.",
            })
        if self.is_basic_insurer(insurer):
            insured_no = self.text(self.find(ins, "InsuredNumber")) if ins is not None else "-"
            if not insured_no or insured_no == "-":
                findings.append({
                    "severity": "medium", "category": "بیمه",
                    "title": "شماره بیمه برای بیمه پایه خالی است",
                    "description": f"بیمه پایه «{insurer}» شماره بیمه می‌خواهد.",
                    "solution": "InsuredNumber را وارد کنید.",
                })

        # گلوبال
        if profile.get("require_global_package"):
            gp = self.find(bill, "GlobalPackage") if bill is not None else None
            if gp is None:
                gp = self.find_deep(root, "GlobalPackage")
            if gp is None or (self.attr(gp, "Coded_string") in ("", "-") and self.val(gp) in ("", "-")):
                findings.append({
                    "severity": "high", "category": "گلوبال",
                    "title": "بسته گلوبال خالی است",
                    "description": "پرونده گلوبال باید GlobalPackage داشته باشد.",
                    "solution": "کد بسته گلوبال را ثبت کنید.",
                })

        # خدمت مورد انتظار
        for exp in profile.get("expect_services") or []:
            found_exp = False
            for s in top_services:
                st = self.val(self.find(s, "ServiceType")) or ""
                nm = self.val(self.find(s, "Service")) or ""
                if exp in st or exp in nm:
                    found_exp = True
                    break
            for g in groups:
                if exp in (self.val(self.find(g, "ServiceType")) or ""):
                    found_exp = True
                    break
            if not found_exp and profile_key in ("همودياليز", "گلوبال"):
                findings.append({
                    "severity": "medium", "category": "الگو",
                    "title": f"خدمت مورد انتظار «{exp}» دیده نشد",
                    "description": f"در الگوی «{profile['label']}» معمولاً «{exp}» وجود دارد.",
                    "solution": f"بررسی کنید خدمت {exp} باید در پرونده باشد یا نه.",
                })

        # متن خطا (اولویت بالا)
        kw_info, kw_found = self.find_error_info(error_text)
        if kw_found and kw_info:
            titles = {f["title"] for f in findings}
            if kw_info["title"] not in titles:
                findings.insert(0, {
                    "severity": "high",
                    "category": kw_info["category"],
                    "title": kw_info["title"],
                    "description": kw_info["description"],
                    "solution": kw_info["solution"],
                })

        if not findings:
            findings.append({
                "severity": "info", "category": "بدون مورد واضح",
                "title": "مورد ساختاری واضحی در XML پیدا نشد",
                "description": f"الگو: {profile['label']} | جمع‌ها یکسان به نظر می‌رسد.",
                "solution": "متن خطای سپاس را برای تشخیص دقیق‌تر بچسبانید (مثلاً «خطا در تعدیلات»).",
            })

        patient_name = f"{self.attr(person, 'FirstName')} {self.attr(person, 'LastName')}"
        return {
            "file": os.path.basename(xml_path),
            "path": xml_path,
            "profile": profile["label"],
            "profile_key": profile_key,
            "patient": patient_name,
            "national_code": national_code,
            "med": med,
            "adm": adm,
            "ward": ward,
            "insurer": insurer,
            "sum_charge": sum_charge,
            "sum_patient": sum_patient,
            "sum_basic": sum_basic,
            "sum_d_charge": sum_d_charge,
            "sum_yarane": sum_yarane,
            "findings": findings,
            "mismatched": mismatched,
            "bad_services": bad_services,
            "root_data": {
                "person": person, "admission": admission, "discharge": discharge,
                "bill": bill, "groups": groups, "top_services": top_services,
                "diags": diags, "ins": ins, "root": root,
            },
        }

    # ------------------------------------------------------------------ استایل‌ها
    def style_header(self, ws, row, cols):
        fill = PatternFill("solid", fgColor="0f172a")
        font = Font(name="Tahoma", bold=True, color="FFFFFF", size=10)
        thin = Border(left=Side(style="thin"), right=Side(style="thin"),
                      top=Side(style="thin"), bottom=Side(style="thin"))
        for c in range(1, cols + 1):
            cell = ws.cell(row=row, column=c)
            cell.fill = fill
            cell.font = font
            cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
            cell.border = thin

    def apply_border(self, cell):
        thin = Border(left=Side(style="thin"), right=Side(style="thin"),
                      top=Side(style="thin"), bottom=Side(style="thin"))
        cell.border = thin

    def set_rtl(self, ws):
        ws.sheet_view.rightToLeft = True

    # ------------------------------------------------------------------ ساخت شیت‌ها
    def create_findings_sheet(self, wb, r, idx):
        ws = wb.create_sheet(f"{idx}_یافته‌ها"[:31])
        self.set_rtl(ws)

        title_font = Font(name="Tahoma", bold=True, size=12, color="0f172a")
        red = PatternFill("solid", fgColor="fecaca")
        orange = PatternFill("solid", fgColor="fed7aa")
        green = PatternFill("solid", fgColor="bbf7d0")

        ws["A1"] = f"یافته‌ها و خطاها — {r['file']}"
        ws["A1"].font = title_font
        ws.merge_cells("A1:E1")

        ws["A2"] = f"بیمار: {r['patient']}  |  کد ملی: {r['national_code']}  |  الگو: {r['profile']}"
        ws.merge_cells("A2:E2")

        headers = ["اولویت", "دسته", "عنوان", "شرح", "راه حل"]
        for c, h in enumerate(headers, 1):
            ws.cell(4, c, h)
        self.style_header(ws, 4, 5)

        for i, f in enumerate(r["findings"]):
            row = 5 + i
            vals = [
                f.get("severity", ""),
                f.get("category", ""),
                f.get("title", ""),
                f.get("description", ""),
                f.get("solution", ""),
            ]
            for c, v in enumerate(vals, 1):
                cell = ws.cell(row, c, v)
                self.apply_border(cell)
                cell.alignment = Alignment(horizontal="right", wrap_text=True, vertical="top")
                if f.get("severity") == "high":
                    cell.fill = red
                elif f.get("severity") == "medium":
                    cell.fill = orange
                elif f.get("severity") == "info":
                    cell.fill = green

        ws.column_dimensions["A"].width = 12
        ws.column_dimensions["B"].width = 14
        ws.column_dimensions["C"].width = 38
        ws.column_dimensions["D"].width = 55
        ws.column_dimensions["E"].width = 45
        ws.row_dimensions[4].height = 22

    def create_info_sheet(self, wb, r, idx):
        ws = wb.create_sheet(f"{idx}_اطلاعات"[:31])
        self.set_rtl(ws)

        title_font = Font(name="Tahoma", bold=True, size=12, color="0f172a")
        header_font = Font(name="Tahoma", bold=True, size=10)
        section_fill = PatternFill("solid", fgColor="e0f2fe")
        red = PatternFill("solid", fgColor="fecaca")

        ws["A1"] = f"اطلاعات پرونده — {r['file']}"
        ws["A1"].font = title_font
        ws.merge_cells("A1:B1")

        rd = r["root_data"]
        person = rd["person"]
        admission = rd["admission"]
        discharge = rd["discharge"]
        ins = rd["ins"]

        row = 3
        # یافته‌های مهم (خلاصه)
        important = [f for f in r["findings"] if f.get("severity") in ("high", "medium")]
        if important:
            ws.cell(row, 1, "یافته‌های مهم این پرونده").font = header_font
            ws.cell(row, 1).fill = red
            ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=2)
            row += 1
            for f in important[:6]:
                ws.cell(row, 1, f.get("title", ""))
                ws.cell(row, 2, f.get("description", "")[:80])
                self.apply_border(ws.cell(row, 1))
                self.apply_border(ws.cell(row, 2))
                row += 1
            row += 1

        # اطلاعات بیمار
        ws.cell(row, 1, "اطلاعات بیمار").font = header_font
        ws.cell(row, 1).fill = section_fill
        ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=2)
        row += 1

        info_patient = [
            ("نام و نام خانوادگی", r["patient"]),
            ("کد ملی", r["national_code"]),
            ("ملیت", self.val(self.find(person, "Nationality"))),
            ("جنسیت", self.val(self.find(person, "Gender"))),
            ("تاریخ تولد", self.date_str(person, "BirthDate")),
        ]
        for label, val in info_patient:
            ws.cell(row, 1, label).font = header_font
            ws.cell(row, 2, val)
            self.apply_border(ws.cell(row, 1))
            self.apply_border(ws.cell(row, 2))
            row += 1

        row += 1
        ws.cell(row, 1, "پذیرش و ترخیص").font = header_font
        ws.cell(row, 1).fill = section_fill
        ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=2)
        row += 1

        info_adm = [
            ("نوع پرونده", r["med"]),
            ("نوع پذیرش", r["adm"]),
            ("بخش پذیرش", r["ward"]),
            ("تاریخ پذیرش", self.date_str(admission, "AdmissionDate")),
            ("تاریخ ترخیص", self.date_str(discharge, "DischargeDate")),
            ("وضعیت ترخیص", self.val(self.find(discharge, "ConditionOnDischarge"))),
            ("الگوی مرجع", r["profile"]),
        ]
        for label, val in info_adm:
            ws.cell(row, 1, label).font = header_font
            ws.cell(row, 2, val)
            self.apply_border(ws.cell(row, 1))
            self.apply_border(ws.cell(row, 2))
            row += 1

        row += 1
        ws.cell(row, 1, "بیمه و خلاصه مالی").font = header_font
        ws.cell(row, 1).fill = section_fill
        ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=2)
        row += 1

        info_fin = [
            ("بیمه", r["insurer"]),
            ("شماره بیمه", self.text(self.find(ins, "InsuredNumber")) if ins is not None else "-"),
            ("مبلغ کل", self.fmt_num(r["sum_charge"])),
            ("سهم بیمار", self.fmt_num(r["sum_patient"])),
            ("سهم بیمه پایه", self.fmt_num(r["sum_basic"])),
            ("جمع ریز خدمات", self.fmt_num(r["sum_d_charge"])),
            ("یارانه", self.fmt_num(r["sum_yarane"])),
        ]
        for label, val in info_fin:
            ws.cell(row, 1, label).font = header_font
            ws.cell(row, 2, val)
            self.apply_border(ws.cell(row, 1))
            self.apply_border(ws.cell(row, 2))
            row += 1

        ws.column_dimensions["A"].width = 28
        ws.column_dimensions["B"].width = 55

    def create_diagnosis_sheet(self, wb, r, idx):
        ws = wb.create_sheet(f"{idx}_تشخیص‌ها"[:31])
        self.set_rtl(ws)

        title_font = Font(name="Tahoma", bold=True, size=12, color="0f172a")
        ws["A1"] = f"تشخیص‌ها — {r['file']}"
        ws["A1"].font = title_font
        ws.merge_cells("A1:E1")

        ws["A2"] = f"بیمار: {r['patient']}  |  کد ملی: {r['national_code']}"
        ws.merge_cells("A2:E2")

        headers = ["ردیف", "کد تشخیص", "نام تشخیص", "وضعیت", "کد وضعیت"]
        for c, h in enumerate(headers, 1):
            ws.cell(4, c, h)
        self.style_header(ws, 4, 5)

        diags = r["root_data"]["diags"]
        if not diags:
            ws.cell(5, 1, "هیچ تشخیصی ثبت نشده است")
            ws.merge_cells("A5:E5")
        else:
            for i, d in enumerate(diags, 1):
                dx = self.find(d, "Diagnosis")
                status = self.find(d, "Status")
                vals = [
                    i,
                    self.attr(dx, "Coded_string"),
                    self.val(dx),
                    self.val(status),
                    self.attr(status, "Coded_string"),
                ]
                for c, v in enumerate(vals, 1):
                    cell = ws.cell(4 + i, c, v)
                    self.apply_border(cell)
                    cell.alignment = Alignment(horizontal="right", wrap_text=True)

        ws.column_dimensions["A"].width = 8
        ws.column_dimensions["B"].width = 16
        ws.column_dimensions["C"].width = 45
        ws.column_dimensions["D"].width = 18
        ws.column_dimensions["E"].width = 12

    def create_groups_sheet(self, wb, r, idx):
        ws = wb.create_sheet(f"{idx}_گروه‌ها"[:31])
        self.set_rtl(ws)

        title_font = Font(name="Tahoma", bold=True, size=12, color="0f172a")
        header_font = Font(name="Tahoma", bold=True, size=10)
        red = PatternFill("solid", fgColor="fecaca")
        orange = PatternFill("solid", fgColor="fed7aa")
        yellow = PatternFill("solid", fgColor="fef08a")

        ws["A1"] = f"گروه‌های خدمت — {r['file']}"
        ws["A1"].font = title_font
        ws.merge_cells("A1:F1")

        ws["A2"] = f"بیمار: {r['patient']}  |  مبلغ کل پرونده: {self.fmt_num(r['sum_charge'])}"
        ws.merge_cells("A2:F2")

        # نمایش یافته‌های مرتبط با گروه‌ها / تعدیلات
        mismatch_types = set()
        for f in r["findings"]:
            if f.get("mismatched_types"):
                mismatch_types.update(f["mismatched_types"])
            if "تعدیلات" in f.get("title", "") or "اختلاف مبلغ گروه" in f.get("title", ""):
                ws["A3"] = f"⚠ یافته مرتبط: {f.get('title')} — {f.get('description', '')[:100]}"
                ws["A3"].fill = red
                ws.merge_cells("A3:F3")

        headers = ["ردیف", "نوع خدمت", "مبلغ کل گروه", "جمع ریز همین نوع", "اختلاف", "وضعیت"]
        for c, h in enumerate(headers, 1):
            ws.cell(5, c, h)
        self.style_header(ws, 5, 6)

        groups = r["root_data"]["groups"]
        services = r["root_data"]["top_services"]

        # محاسبه جمع ریز به ازای هر نوع
        detail_sum = defaultdict(float)
        for s in services:
            st = self.val(self.find(s, "ServiceType")) or "نامشخص"
            detail_sum[st] += self.mag(s, "TotalCharge") or 0

        if not groups:
            ws.cell(6, 1, "گروه خدمتی ثبت نشده است")
            ws.merge_cells("A6:F6")
        else:
            for i, g in enumerate(groups, 1):
                st = self.val(self.find(g, "ServiceType")) or "نامشخص"
                g_tc = self.mag(g, "TotalCharge") or 0
                d_tc = detail_sum.get(st, 0)
                diff = g_tc - d_tc
                status = "OK"
                if abs(diff) > 1:
                    status = "اختلاف دارد ⚠"
                vals = [
                    i,
                    st,
                    self.fmt_num(g_tc),
                    self.fmt_num(d_tc),
                    self.fmt_num(diff) if abs(diff) > 1 else "0",
                    status,
                ]
                for c, v in enumerate(vals, 1):
                    cell = ws.cell(5 + i, c, v)
                    self.apply_border(cell)
                    cell.alignment = Alignment(horizontal="right")
                    if abs(diff) > 1:
                        cell.fill = red if abs(diff) > 1000 else orange

        ws.column_dimensions["A"].width = 8
        ws.column_dimensions["B"].width = 38
        ws.column_dimensions["C"].width = 16
        ws.column_dimensions["D"].width = 18
        ws.column_dimensions["E"].width = 14
        ws.column_dimensions["F"].width = 16

    def create_services_sheet(self, wb, r, idx):
        """ریزخدمات گروه‌بندی‌شده عین XML (بر اساس ServiceType)"""
        ws = wb.create_sheet(f"{idx}_ریزخدمات"[:31])
        self.set_rtl(ws)

        title_font = Font(name="Tahoma", bold=True, size=12, color="0f172a")
        group_fill = PatternFill("solid", fgColor="dbeafe")
        group_font = Font(name="Tahoma", bold=True, size=10, color="1e3a8a")
        total_fill = PatternFill("solid", fgColor="fef3c7")
        red = PatternFill("solid", fgColor="fecaca")
        orange = PatternFill("solid", fgColor="fed7aa")

        ws["A1"] = f"ریز خدمات گروه‌بندی‌شده (عین XML) — {r['file']}"
        ws["A1"].font = title_font
        ws.merge_cells("A1:H1")

        ws["A2"] = f"بیمار: {r['patient']}  |  تعداد کل خدمات: {len(r['root_data']['top_services'])}"
        ws.merge_cells("A2:H2")

        # یافته‌های مرتبط با تعدیلات / اختلاف / مبلغ منفی
        row = 3
        for f in r["findings"]:
            title = f.get("title", "")
            if ("تعدیلات" in title or "اختلاف مبلغ گروه" in title or "جمع ریز" in title
                    or "مبلغ منفی" in title or "خدمت مشکل‌دار" in title
                    or "سهم بیمار منفی" in title or "سهم بیمار خلاصه" in title):
                ws.cell(row, 1, f"⚠ {title}: {f.get('description', '')[:140]}")
                ws.cell(row, 1).fill = red
                ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=8)
                row += 1

        # هشدار ویژه وقتی سهم بیمار خلاصه منفی است
        if r.get("sum_patient") is not None and r["sum_patient"] < 0:
            ws.cell(row, 1, f"⚠⚠ سهم بیمار در خلاصه صورتحساب منفی است ({self.fmt_num(r['sum_patient'])}) — این معمولاً باعث «خطا در تعدیلات» می‌شود. ردیف‌های قرمز زیر را بررسی کنید.")
            ws.cell(row, 1).fill = red
            ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=8)
            row += 1

        if r.get("bad_services"):
            ws.cell(row, 1, f"⚠ {len(r['bad_services'])} خدمت مشکل‌دار — ردیف‌های قرمز را بررسی کنید (سهم منفی یا ناهماهنگی مبلغ)")
            ws.cell(row, 1).fill = red
            ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=8)
            row += 1

        headers = ["ردیف", "نام خدمت", "کد", "نوع خدمت", "تعداد", "مبلغ کل", "سهم بیمار", "سهم بیمه"]
        for c, h in enumerate(headers, 1):
            ws.cell(row, c, h)
        self.style_header(ws, row, 8)
        header_row = row
        row += 1

        services = r["root_data"]["top_services"]
        if not services:
            ws.cell(row, 1, "ریز خدمتی ثبت نشده است")
            ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=8)
            return

        # نقشه خدمات مشکل‌دار (بر اساس index اصلی)
        bad_map = {}
        for b in r.get("bad_services") or []:
            bad_map[b["index"]] = b

        # گروه‌بندی بر اساس ServiceType (عین XML) — با حفظ index اصلی
        grouped = defaultdict(list)
        for orig_idx, s in enumerate(services):
            st = self.val(self.find(s, "ServiceType")) or "نامشخص"
            grouped[st].append((orig_idx, s))

        # محاسبه جمع گروه از XML برای مقایسه
        group_totals = {}
        for g in r["root_data"]["groups"]:
            st = self.val(self.find(g, "ServiceType")) or "نامشخص"
            group_totals[st] = self.mag(g, "TotalCharge") or 0

        seq = 0
        for stype, items in grouped.items():
            # هدر گروه
            detail_sum = sum(self.mag(s, "TotalCharge") or 0 for _, s in items)
            g_sum = group_totals.get(stype, 0)
            diff = detail_sum - g_sum
            status_txt = ""
            if abs(diff) > 1:
                status_txt = f"  ⚠ اختلاف با گروه: {self.fmt_num(diff)}"

            fill_to_use = group_fill if abs(diff) <= 1 else red
            cell = ws.cell(row, 1, f"▸ {stype}   |  تعداد: {len(items)}  |  جمع ریز: {self.fmt_num(detail_sum)}  |  مبلغ گروه: {self.fmt_num(g_sum)}{status_txt}")
            cell.font = group_font
            cell.fill = fill_to_use
            for c in range(1, 9):
                ws.cell(row, c).fill = fill_to_use
                self.apply_border(ws.cell(row, c))
            ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=8)
            row += 1

            for orig_idx, s in items:
                seq += 1
                svc = self.find(s, "Service")
                stype_el = self.find(s, "ServiceType")
                cnt = self.service_count(s)
                is_bad = orig_idx in bad_map
                reason_txt = ""
                if is_bad:
                    reason_txt = " ⚠ " + " | ".join(bad_map[orig_idx]["reasons"])

                vals = [
                    seq,
                    (self.val(svc) or "-") + reason_txt,
                    self.attr(svc, "Coded_string"),
                    self.val(stype_el),
                    self.fmt_num(cnt) if cnt is not None else "-",
                    self.fmt_num(self.mag(s, "TotalCharge")),
                    self.fmt_num(self.mag(s, "PatientContribution")),
                    self.fmt_num(self.mag(s, "BasicInsuranceContribution")),
                ]
                for c, v in enumerate(vals, 1):
                    cell = ws.cell(row, c, v)
                    self.apply_border(cell)
                    cell.alignment = Alignment(horizontal="right", wrap_text=True)
                    if is_bad:
                        cell.fill = red
                row += 1

            # ردیف جمع گروه
            ws.cell(row, 1, "")
            ws.cell(row, 2, f"جمع گروه «{stype}»")
            ws.cell(row, 6, self.fmt_num(detail_sum))
            for c in range(1, 9):
                ws.cell(row, c).fill = total_fill
                self.apply_border(ws.cell(row, c))
                ws.cell(row, c).font = Font(name="Tahoma", bold=True, size=9)
            row += 2  # فاصله بین گروه‌ها

        ws.column_dimensions["A"].width = 8
        ws.column_dimensions["B"].width = 42
        ws.column_dimensions["C"].width = 16
        ws.column_dimensions["D"].width = 28
        ws.column_dimensions["E"].width = 10
        ws.column_dimensions["F"].width = 14
        ws.column_dimensions["G"].width = 14
        ws.column_dimensions["H"].width = 14

    def run_analysis(self):
        if not self.xml_paths:
            messagebox.showerror("خطا", "حداقل یک فایل XML انتخاب کنید.")
            return
        error_text = self.txt_error.get("1.0", tk.END).strip()
        self.status.config(text="در حال تحلیل...")
        self.root.update()

        results = []
        errors_parse = []
        for p in self.xml_paths:
            try:
                if self.var_copy_xml.get():
                    try:
                        shutil.copy2(p, os.path.join(self.xml_dir, os.path.basename(p)))
                    except Exception:
                        pass
                results.append(self.analyze_one(p, error_text))
            except Exception as e:
                errors_parse.append(f"{os.path.basename(p)}: {e}")

        if not results and errors_parse:
            messagebox.showerror("خطا", "هیچ فایلی تحلیل نشد:\n" + "\n".join(errors_parse[:5]))
            return

        wb = Workbook()
        thin = Border(left=Side(style="thin"), right=Side(style="thin"),
                      top=Side(style="thin"), bottom=Side(style="thin"))
        red = PatternFill("solid", fgColor="fecaca")
        orange = PatternFill("solid", fgColor="fed7aa")
        green = PatternFill("solid", fgColor="bbf7d0")
        title_font = Font(name="Tahoma", bold=True, size=13, color="0f172a")

        # شیت خلاصه دسته
        ws = wb.active
        ws.title = "خلاصه دسته"
        self.set_rtl(ws)
        ws["A1"] = f"گزارش دسته‌ای سپاس — {datetime.now().strftime('%Y/%m/%d %H:%M')}"
        ws["A1"].font = title_font
        ws.merge_cells("A1:J1")

        headers = [
            "ردیف", "نام فایل", "بیمار", "کد ملی", "الگوی مرجع", "بخش",
            "نوع پرونده", "مبلغ کل", "تعداد خطا", "مهم‌ترین یافته",
        ]
        for c, h in enumerate(headers, 1):
            ws.cell(2, c, h)
        self.style_header(ws, 2, len(headers))

        for i, r in enumerate(results):
            top = r["findings"][0]
            n_err = sum(1 for f in r["findings"] if f.get("severity") in ("high", "medium"))
            if top.get("severity") == "info":
                n_err = 0
            vals = [
                i + 1, r["file"], r["patient"], r["national_code"], r["profile"],
                r["ward"], r["med"], self.fmt_num(r["sum_charge"]), n_err, top["title"],
            ]
            for c, v in enumerate(vals, 1):
                cell = ws.cell(i + 3, c, v)
                cell.border = thin
                cell.alignment = Alignment(horizontal="right", wrap_text=True)
                if n_err > 0 and c == 9:
                    cell.fill = red if n_err >= 2 else orange
                if n_err == 0 and c == 9:
                    cell.fill = green

        for c in range(1, 11):
            ws.column_dimensions[get_column_letter(c)].width = 15
        ws.column_dimensions["B"].width = 26
        ws.column_dimensions["J"].width = 42

        # شیت‌های جداگانه
        for idx, r in enumerate(results[:15], 1):
            self.create_findings_sheet(wb, r, idx)
            self.create_info_sheet(wb, r, idx)
            self.create_diagnosis_sheet(wb, r, idx)
            self.create_groups_sheet(wb, r, idx)
            self.create_services_sheet(wb, r, idx)

        out = os.path.join(
            self.excel_dir,
            f"Sepas_MultiSheet_{datetime.now().strftime('%Y%m%d_%H%M%S')}.xlsx",
        )
        wb.save(out)
        self.status.config(text=f"ذخیره شد: {out}")

        n_files = len(results)
        n_with_err = sum(
            1 for r in results
            if any(f.get("severity") in ("high", "medium") for f in r["findings"])
        )
        msg = (
            f"تعداد فایل تحلیل‌شده: {n_files}\n"
            f"دارای یافتهٔ مهم: {n_with_err}\n"
            f"گزارش:\n{out}\n\n"
            f"تغییرات v3.4:\n"
            f"• ریزخدمات گروه‌بندی‌شده عین XML\n"
            f"• نمایش اختلاف گروه/ریز در شیت گروه‌ها و ریزخدمات\n"
            f"• نمایش یافته‌ها در شیت‌های مرتبط"
        )
        if errors_parse:
            msg += "\n\nخطا در خواندن:\n" + "\n".join(errors_parse[:5])
        messagebox.showinfo("نتیجه", msg)


if __name__ == "__main__":
    root = tk.Tk()
    app = SepasAnalyzer(root)
    root.mainloop()

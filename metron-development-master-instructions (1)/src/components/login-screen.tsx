import LoginForm from "@/components/login-form";

export default function LoginScreen({ initialError }: { initialError?: string }) {
  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-br from-teal-900 via-teal-800 to-emerald-900 px-4 py-6">
      <div className="w-full max-w-md rounded-3xl bg-white p-8 shadow-2xl">
        <div className="text-center">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-teal-600 text-3xl font-black text-white">
            م
          </div>
          <h1 className="mt-4 text-2xl font-black">مترون</h1>
          <p className="mt-1 text-sm text-slate-500">
            سامانه مدیریت شیفت‌بندی بیمارستان
          </p>
        </div>
        <LoginForm initialError={initialError} />
        <div className="mt-4 space-y-1 rounded-xl bg-amber-50 px-4 py-3 text-xs leading-6 text-amber-900">
          <div className="font-bold">حساب‌های آزمایشی (برای بررسی هر کارتابل):</div>
          <div>
            • مدیر کل سامانه: <b>admin</b> / رمز <b>admin123</b>
          </div>
          <div>
            • دفتر پرستاری معاونت درمان: <b>deputy_nursing</b> / رمز <b>123456</b>
          </div>
          <div>
            • رئیس بیمارستان سینا: <b>hospital_director</b> / رمز <b>123456</b>
          </div>
          <div>
            • دفتر پرستاری بیمارستان: <b>nursing_office</b> / رمز <b>123456</b>
          </div>
          <div>
            • سرپرستار اورژانس: <b>headnurse_er</b> / رمز <b>123456</b>
          </div>
          <div>
            • کارتابل کارگزینی: <b>hr_office</b> / رمز <b>123456</b>
          </div>
          <div>
            • کارتابل پرستار (علی احمدی): <b>nurse_ali</b> / رمز <b>123456</b>
          </div>
        </div>
      </div>
    </main>
  );
}

import { LoginForm } from "@/modules/auth/components/login-form";

export default function LoginPage() {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center p-6 md:p-10 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-slate-900 via-[#0f172a] to-[#020617] dark:from-[#1e293b] dark:via-[#0f172a] dark:to-[#020617] animate-in fade-in duration-1000">
      <div className="w-full max-w-sm md:max-w-4xl animate-in slide-in-from-bottom-8 fade-in duration-700 ease-out">
        <LoginForm />
      </div>
    </div>
  );
}

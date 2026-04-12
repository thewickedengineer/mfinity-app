"use client";

import { useState, useEffect, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Loader2, Eye, EyeOff, AlertCircle, CheckCircle2 } from "lucide-react";
import { FinityIconStatic } from "@/components/finity-logo";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get("token") ?? "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!token) setError("Invalid reset link. Please request a new one.");
  }, [token]);

  function strength(p: string) {
    let s = 0;
    if (p.length >= 8) s++;
    if (/[A-Z]/.test(p)) s++;
    if (/[0-9]/.test(p)) s++;
    return s; // 0-3
  }
  const s = strength(password);
  const strengthLabel = ["", "Weak", "Fair", "Strong"][s];
  const strengthColor = ["", "#ef4444", "#f59e0b", "#10b981"][s];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    if (password.length < 8) { setError("Password must be at least 8 characters."); return; }
    if (password !== confirm) { setError("Passwords do not match."); return; }

    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Something went wrong. Please try again.");
      } else {
        setDone(true);
        setTimeout(() => router.replace("/login"), 3000);
      }
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="w-full max-w-[420px]">
      {/* Mobile logo */}
      <div className="flex items-center gap-2 mb-8 lg:hidden">
        <FinityIconStatic size={40} variant="dark" />
        <span className="text-xl font-bold" style={{ color: "#0d1629" }}>mFinity</span>
      </div>
      {/* Desktop logo */}
      <div className="hidden lg:flex items-center justify-center gap-2 mb-8">
        <FinityIconStatic size={48} variant="light" />
        <span className="text-2xl font-bold" style={{ color: "#1e3a5f" }}>mFinity</span>
      </div>

      {done ? (
        <div className="text-center">
          <div
            className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-5"
            style={{ background: "rgba(16,185,129,0.1)" }}
          >
            <CheckCircle2 className="w-8 h-8" style={{ color: "#10b981" }} />
          </div>
          <h2 className="text-2xl font-bold mb-3" style={{ color: "#0d1629" }}>Password updated!</h2>
          <p className="text-sm mb-6" style={{ color: "#64748b" }}>
            Your password has been reset successfully. Redirecting you to sign in…
          </p>
          <Link
            href="/login"
            className="inline-block px-6 py-3 rounded-xl text-sm font-semibold text-white hover:opacity-90 transition-opacity"
            style={{ background: "linear-gradient(135deg,#10b981,#059669)" }}
          >
            Sign In Now
          </Link>
        </div>
      ) : (
        <>
          <h2 className="text-2xl font-bold text-center mb-1" style={{ color: "#0d1629" }}>
            Set new password
          </h2>
          <p className="text-center text-sm mb-8" style={{ color: "#64748b" }}>
            Choose a strong password for your account
          </p>

          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            <div className="space-y-1.5">
              <label className="block text-sm font-semibold" style={{ color: "#0f172a" }}>
                New Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => { setPassword(e.target.value); if (error) setError(""); }}
                  className="w-full px-4 py-3 pr-12 rounded-xl text-sm outline-none transition-all"
                  style={{ border: "1.5px solid #e2e8f0", color: "#0f172a", background: "#fff" }}
                  onFocus={(e) => (e.currentTarget.style.borderColor = "#10b981")}
                  onBlur={(e) => (e.currentTarget.style.borderColor = "#e2e8f0")}
                />
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg"
                  style={{ color: "#94a3b8" }}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {/* Strength bar */}
              {password.length > 0 && (
                <div className="flex items-center gap-2 pt-1">
                  <div className="flex gap-1 flex-1">
                    {[1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className="h-1 flex-1 rounded-full transition-all duration-300"
                        style={{ background: i <= s ? strengthColor : "#e2e8f0" }}
                      />
                    ))}
                  </div>
                  <span className="text-xs font-medium" style={{ color: strengthColor }}>
                    {strengthLabel}
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-semibold" style={{ color: "#0f172a" }}>
                Confirm Password
              </label>
              <input
                type="password"
                autoComplete="new-password"
                placeholder="••••••••"
                value={confirm}
                onChange={(e) => { setConfirm(e.target.value); if (error) setError(""); }}
                className="w-full px-4 py-3 rounded-xl text-sm outline-none transition-all"
                style={{ border: "1.5px solid #e2e8f0", color: "#0f172a", background: "#fff" }}
                onFocus={(e) => (e.currentTarget.style.borderColor = "#10b981")}
                onBlur={(e) => (e.currentTarget.style.borderColor = "#e2e8f0")}
              />
            </div>

            {error && (
              <div
                className="flex items-center gap-2.5 px-4 py-3 rounded-xl text-sm"
                style={{ background: "#fef2f2", color: "#ef4444", border: "1px solid #fecaca" }}
              >
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !token}
              className="w-full py-3.5 rounded-xl text-sm font-semibold text-white flex items-center justify-center gap-2 transition-opacity hover:opacity-90"
              style={{
                background: loading ? "#94a3b8" : "linear-gradient(135deg,#10b981,#059669)",
                cursor: loading ? "not-allowed" : "pointer",
              }}
            >
              {loading ? <><Loader2 className="w-4 h-4 animate-spin" /> Updating…</> : "Update Password"}
            </button>
          </form>

          <p className="text-center text-sm mt-6" style={{ color: "#64748b" }}>
            Remember your password?{" "}
            <Link href="/login" className="font-semibold hover:underline" style={{ color: "#10b981" }}>
              Sign in
            </Link>
          </p>
        </>
      )}
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="min-h-screen flex">
      {/* Left panel */}
      <div
        className="hidden lg:flex flex-col justify-between w-[45%] p-12"
        style={{ background: "linear-gradient(150deg, #0c1a2e 0%, #0d2a3d 55%, #0a2e38 100%)" }}
      >
        <div className="flex items-center gap-3">
          <FinityIconStatic size={48} variant="dark" />
          <span className="text-2xl font-bold text-white tracking-tight">mFinity</span>
        </div>
        <div>
          <h1 className="text-4xl font-bold text-white leading-tight mb-6">
            Set a new<br />password.
          </h1>
          <p className="text-white/60 text-base leading-relaxed">
            Choose a strong password to keep your financial data secure.
            Use a mix of letters, numbers, and symbols.
          </p>
        </div>
        <p className="text-white/30 text-xs">© 2026 mFinity. All rights reserved.</p>
      </div>

      {/* Right panel */}
      <div className="flex-1 flex items-center justify-center p-8 bg-white">
        <Suspense fallback={<div />}>
          <ResetPasswordForm />
        </Suspense>
      </div>
    </div>
  );
}

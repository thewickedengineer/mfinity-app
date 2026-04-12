"use client";

import { useState, useEffect, Suspense } from "react";
import { signIn } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Loader2, Eye, EyeOff, AlertCircle, CheckCircle2 } from "lucide-react";
import { FinityIconStatic } from "@/components/finity-logo";


const features = [
  "Track every cent automatically",
  "Get smart spending insights",
  "Plan and achieve goals",
  "Bank-level security",
];

// Wrapped in Suspense so useSearchParams works in the App Router
function LoginForm() {
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [loading, setLoading] = useState(false);

  // NextAuth redirects to /login?error=CredentialsSignin on failed login.
  // Read that param once on mount so the error survives the page reload.
  useEffect(() => {
    const err = searchParams.get("error");
    if (err) {
      setError("Invalid email or password.");
    }
  }, [searchParams]);

  function isValidEmail(v: string) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  }

  function validateEmail() {
    const v = email.trim();
    if (!v) { setEmailError("Email address is required."); return false; }
    if (!isValidEmail(v)) { setEmailError("Enter a valid email address."); return false; }
    setEmailError("");
    return true;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const emailOk = validateEmail();
    if (!emailOk) return;
    if (!password) {
      setError("Please enter your password.");
      return;
    }

    setLoading(true);
    setError("");

    // Let NextAuth handle both success and failure redirects:
    //   success  → callbackUrl ("/")
    //   failure  → /login?error=CredentialsSignin  (caught by useEffect above)
    // Using redirect:true (default) avoids the NextAuth v5 client-side hang
    // that occurs when redirect:false is used with invalid credentials.
    try {
      await signIn("credentials", {
        email: email.trim(),
        password,
        callbackUrl: "/",
      });
    } catch {
      // Only runs if signIn itself throws before redirecting (e.g. network error)
      setError("Something went wrong. Please try again.");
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

      <h2 className="text-2xl font-bold text-center mb-1" style={{ color: "#0d1629" }}>
        Sign in to your account
      </h2>
      <p className="text-center text-sm mb-8" style={{ color: "#64748b" }}>
        Enter your credentials to access your dashboard
      </p>

      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div className="space-y-1.5">
          <label className="block text-sm font-semibold" style={{ color: "#0f172a" }}>
            Email address
          </label>
          <input
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => { setEmail(e.target.value); if (emailError) setEmailError(""); if (error) setError(""); }}
            onBlur={validateEmail}
            className="w-full px-4 py-3 rounded-xl text-sm outline-none transition-all"
            style={{
              border: `1.5px solid ${emailError ? "#ef4444" : "#e2e8f0"}`,
              color: "#0f172a",
              background: "#fff",
            }}
            onFocus={(e) => (e.currentTarget.style.borderColor = emailError ? "#ef4444" : "#10b981")}
          />
          {emailError && (
            <p className="flex items-center gap-1.5 text-xs" style={{ color: "#ef4444" }}>
              <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
              {emailError}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="block text-sm font-semibold" style={{ color: "#0f172a" }}>
              Password
            </label>
            <Link
              href="/forgot-password"
              className="text-xs font-medium hover:underline"
              style={{ color: "#10b981" }}
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => { setPassword(e.target.value); if (error) setError(""); }}
              className="w-full px-4 py-3 pr-12 rounded-xl text-sm outline-none transition-all"
              style={{
                border: "1.5px solid #e2e8f0",
                color: "#0f172a",
                background: "#fff",
              }}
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
          disabled={loading}
          className="w-full py-3.5 rounded-xl text-sm font-semibold text-white flex items-center justify-center gap-2 transition-opacity hover:opacity-90"
          style={{
            background: loading ? "#94a3b8" : "linear-gradient(135deg,#10b981,#059669)",
            cursor: loading ? "not-allowed" : "pointer",
          }}
        >
          {loading ? <><Loader2 className="w-4 h-4 animate-spin" /> Signing in…</> : "Sign in"}
        </button>
      </form>

      <p className="text-center text-sm mt-6" style={{ color: "#64748b" }}>
        No account?{" "}
        <Link href="/signup" className="font-semibold hover:underline" style={{ color: "#10b981" }}>
          Create one
        </Link>
      </p>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="min-h-screen flex">
      {/* Left panel */}
      <div
        className="hidden lg:flex flex-col justify-between w-[45%] p-12"
        style={{
          background: "linear-gradient(150deg, #0c1a2e 0%, #0d2a3d 55%, #0a2e38 100%)",
        }}
      >
        {/* Logo */}
        <div className="flex items-center gap-3">
          <FinityIconStatic size={48} variant="dark" />
          <span className="text-2xl font-bold text-white tracking-tight">mFinity</span>
        </div>

        {/* Hero */}
        <div>
          <h1 className="text-4xl font-bold text-white leading-tight mb-8">
            Welcome back to<br />your finances.
          </h1>
          <ul className="space-y-4 mb-10">
            {features.map((f) => (
              <li key={f} className="flex items-center gap-3">
                <CheckCircle2 className="w-5 h-5 flex-shrink-0" style={{ color: "#10b981" }} />
                <span className="text-white/80 text-sm">{f}</span>
              </li>
            ))}
          </ul>

          {/* Testimonial */}
          <div
            className="rounded-2xl p-6"
            style={{ background: "rgba(255,255,255,0.07)", backdropFilter: "blur(8px)" }}
          >
            <p className="text-white/80 text-sm leading-relaxed mb-3">
              &ldquo;mFinity helped me save over $5,000 in just six months. It&apos;s a game-changer!&rdquo;
            </p>
            <p className="text-white text-sm font-semibold">- Drashti T.</p>
          </div>
        </div>

        <p className="text-white/30 text-xs">© 2026 mFinity. All rights reserved.</p>
      </div>

      {/* Right panel */}
      <div className="flex-1 flex items-center justify-center p-8 bg-white">
        <Suspense fallback={<div />}>
          <LoginForm />
        </Suspense>
      </div>
    </div>
  );
}

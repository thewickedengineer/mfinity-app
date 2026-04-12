"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Loader2, Eye, EyeOff, AlertCircle, CheckCircle2 } from "lucide-react";
import { FinityIconStatic } from "@/components/finity-logo";


const features = [
  "Track every cent automatically",
  "Get smart spending insights",
  "Plan and achieve goals",
  "Bank-level security",
];

export default function SignupPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [loading, setLoading] = useState(false);

  function isValidEmail(v: string) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  }

  function validateEmail() {
    const v = email.trim();
    if (!v) { setEmailError("Email address is required."); return false; }
    if (!isValidEmail(v)) { setEmailError("Enter a valid email address (e.g. you@example.com)."); return false; }
    setEmailError("");
    return true;
  }

  const passwordStrength =
    password.length === 0 ? 0 :
    password.length < 6 ? 1 :
    password.length < 8 ? 2 : 3;

  const strengthLabel = ["", "Weak", "Fair", "Strong"][passwordStrength];
  const strengthColor = ["", "#ef4444", "#f59e0b", "#10b981"][passwordStrength];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) { setError("Please enter your name."); return; }
    const emailOk = validateEmail();
    if (!emailOk) return;
    if (password.length < 8) { setError("Password must be at least 8 characters."); return; }
    if (!agreed) { setError("Please agree to the Terms of Service and Privacy Policy."); return; }

    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), email: email.trim(), password }),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Failed to create account.");
        setLoading(false);
        return;
      }

      const result = await signIn("credentials", {
        email: email.trim(),
        password,
        redirect: false,
      });

      if (result?.ok) {
        router.replace("/");
      } else {
        router.replace("/login");
      }
    } catch {
      setError("Network error. Please try again.");
      setLoading(false);
    }
  }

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
            Take control of your<br />financial future.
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
        <div className="w-full max-w-[420px]">
          {/* Logo */}
          <div className="flex items-center justify-center gap-2 mb-6">
            <FinityIconStatic size={48} variant="light" />
            <span className="text-2xl font-bold" style={{ color: "#1e3a5f" }}>mFinity</span>
          </div>

          <h2 className="text-2xl font-bold text-center mb-1" style={{ color: "#0d1629" }}>
            Create your account
          </h2>
          <p className="text-center text-sm mb-8" style={{ color: "#64748b" }}>
            Sign up to start managing your finances smarter.
          </p>

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-sm font-semibold" style={{ color: "#0f172a" }}>Full Name</label>
              <input
                type="text"
                autoComplete="name"
                placeholder="e.g., Jane Doe"
                value={name}
                onChange={(e) => { setName(e.target.value); if (error) setError(""); }}
                className="w-full px-4 py-3 rounded-xl text-sm outline-none transition-all"
                style={{ border: "1.5px solid #e2e8f0", color: "#0f172a", background: "#fff" }}
                onFocus={(e) => (e.currentTarget.style.borderColor = "#10b981")}
                onBlur={(e) => (e.currentTarget.style.borderColor = "#e2e8f0")}
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-semibold" style={{ color: "#0f172a" }}>Email Address</label>
              <input
                type="email"
                autoComplete="email"
                placeholder="e.g., jane@example.com"
                value={email}
                onChange={(e) => { setEmail(e.target.value); if (emailError) setEmailError(""); if (error) setError(""); }}
                onBlur={validateEmail}
                className="w-full px-4 py-3 rounded-xl text-sm outline-none transition-all"
                style={{ border: `1.5px solid ${emailError ? "#ef4444" : "#e2e8f0"}`, color: "#0f172a", background: "#fff" }}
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
              <label className="block text-sm font-semibold" style={{ color: "#0f172a" }}>Password</label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Strong"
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
              {password.length > 0 && (
                <div className="space-y-1">
                  <div className="flex gap-1">
                    {[1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className="flex-1 h-1 rounded-full transition-all"
                        style={{ background: i <= passwordStrength ? strengthColor : "#e2e8f0" }}
                      />
                    ))}
                  </div>
                  <p className="text-xs" style={{ color: strengthColor }}>{strengthLabel}</p>
                </div>
              )}
              <p className="text-xs" style={{ color: "#94a3b8" }}>
                Must be at least 8 characters, include a number and symbol.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <input
                id="agree"
                type="checkbox"
                checked={agreed}
                onChange={(e) => { setAgreed(e.target.checked); if (error) setError(""); }}
                className="w-4 h-4 rounded cursor-pointer"
                style={{ accentColor: "#10b981" }}
              />
              <label htmlFor="agree" className="text-xs cursor-pointer" style={{ color: "#64748b" }}>
                I agree to the{" "}
                <span className="underline" style={{ color: "#10b981" }}>Terms of Service</span>
                {" "}and{" "}
                <span className="underline" style={{ color: "#10b981" }}>Privacy Policy</span>
              </label>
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
              className="w-full py-3.5 rounded-xl text-sm font-semibold text-white flex items-center justify-center gap-2 hover:opacity-90 transition-opacity"
              style={{
                background: loading ? "#94a3b8" : "linear-gradient(135deg,#10b981,#059669)",
                cursor: loading ? "not-allowed" : "pointer",
              }}
            >
              {loading ? <><Loader2 className="w-4 h-4 animate-spin" /> Creating account…</> : "Sign Up"}
            </button>
          </form>

          <p className="text-center text-sm mt-5" style={{ color: "#64748b" }}>
            Already have an account?{" "}
            <Link href="/login" className="font-semibold hover:underline" style={{ color: "#10b981" }}>
              Login
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

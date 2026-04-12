"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2, AlertCircle, CheckCircle2, ArrowLeft, Mail } from "lucide-react";
import { FinityIconStatic } from "@/components/finity-logo";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) {
      setError("Please enter your email address.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Something went wrong. Please try again.");
      } else {
        setSent(true);
      }
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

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
            Forgot your<br />password?
          </h1>
          <p className="text-white/60 text-base leading-relaxed">
            No worries — enter your email address and we&apos;ll send you a secure link to reset your password.
          </p>
        </div>
        <p className="text-white/30 text-xs">© 2026 mFinity. All rights reserved.</p>
      </div>

      {/* Right panel */}
      <div className="flex-1 flex items-center justify-center p-8 bg-white">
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

          {sent ? (
            /* Success state */
            <div className="text-center">
              <div
                className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-5"
                style={{ background: "rgba(16,185,129,0.1)" }}
              >
                <CheckCircle2 className="w-8 h-8" style={{ color: "#10b981" }} />
              </div>
              <h2 className="text-2xl font-bold mb-3" style={{ color: "#0d1629" }}>Check your email</h2>
              <p className="text-sm leading-relaxed mb-8" style={{ color: "#64748b" }}>
                If an account exists for <strong style={{ color: "#0d1629" }}>{email}</strong>,
                you&apos;ll receive a password reset link shortly.
                The link expires in 1 hour.
              </p>
              <Link
                href="/login"
                className="flex items-center justify-center gap-2 w-full py-3.5 rounded-xl text-sm font-semibold text-white hover:opacity-90 transition-opacity"
                style={{ background: "linear-gradient(135deg,#10b981,#059669)" }}
              >
                Back to Sign In
              </Link>
            </div>
          ) : (
            /* Form state */
            <>
              <h2 className="text-2xl font-bold text-center mb-1" style={{ color: "#0d1629" }}>
                Reset your password
              </h2>
              <p className="text-center text-sm mb-8" style={{ color: "#64748b" }}>
                Enter your account email and we&apos;ll send a reset link
              </p>

              <form onSubmit={handleSubmit} noValidate className="space-y-5">
                <div className="space-y-1.5">
                  <label className="block text-sm font-semibold" style={{ color: "#0f172a" }}>
                    Email address
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: "#94a3b8" }} />
                    <input
                      type="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => { setEmail(e.target.value); if (error) setError(""); }}
                      className="w-full pl-10 pr-4 py-3 rounded-xl text-sm outline-none transition-all"
                      style={{ border: "1.5px solid #e2e8f0", color: "#0f172a", background: "#fff" }}
                      onFocus={(e) => (e.currentTarget.style.borderColor = "#10b981")}
                      onBlur={(e) => (e.currentTarget.style.borderColor = "#e2e8f0")}
                    />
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
                  {loading ? <><Loader2 className="w-4 h-4 animate-spin" /> Sending…</> : "Send Reset Link"}
                </button>
              </form>

              <Link
                href="/login"
                className="flex items-center justify-center gap-2 mt-6 text-sm font-semibold hover:underline"
                style={{ color: "#64748b" }}
              >
                <ArrowLeft className="w-4 h-4" />
                Back to Sign In
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

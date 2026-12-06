"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { AlertCircle } from "lucide-react";
import { AuthLayout, AuthHeading, AuthFooterLink } from "@/components/auth/auth-layout";
import { Field, PasswordField, SubmitButton, Banner } from "@/components/auth/auth-field";
import { ProgressBar } from "@/components/ui/bits";

const FEATURES = [
  "Import PDF, CSV or XLSX from any bank",
  "Transactions categorised on the way in",
  "Net worth, cycles and recurring costs tracked",
  "Free while you're setting things up",
];

const STRENGTH = [
  { label: "", color: "var(--line)", pct: 0 },
  { label: "Weak", color: "var(--bad)", pct: 33 },
  { label: "Fair", color: "var(--warn)", pct: 66 },
  { label: "Strong", color: "var(--em)", pct: 100 },
] as const;

export default function SignupPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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

  const strength = STRENGTH[
    password.length === 0 ? 0 : password.length < 6 ? 1 : password.length < 8 ? 2 : 3
  ];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) { setError("Please enter your name."); return; }
    if (!validateEmail()) return;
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

      // Credentials are valid at this point, so redirect:false is safe here.
      const result = await signIn("credentials", { email: email.trim(), password, redirect: false });
      router.replace(result?.ok ? "/" : "/login");
    } catch {
      setError("Network error. Please try again.");
      setLoading(false);
    }
  }

  return (
    <AuthLayout
      headline={<>Start with a<br />single statement.</>}
      features={FEATURES}
    >
      <AuthHeading title="Create your account" sub="No card needed. Import a statement and see where you stand." />

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <Field
          label="Name"
          autoComplete="name"
          placeholder="Your name"
          value={name}
          onChange={(v) => { setName(v); if (error) setError(""); }}
        />

        <Field
          label="Email address"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(v) => { setEmail(v); if (emailError) setEmailError(""); if (error) setError(""); }}
          onBlur={validateEmail}
          error={emailError}
        />

        <div>
          <PasswordField
            label="Password"
            autoComplete="new-password"
            value={password}
            onChange={(v) => { setPassword(v); if (error) setError(""); }}
          />
          {password.length > 0 && (
            <div className="mt-2 flex items-center gap-2.5">
              <ProgressBar value={strength.pct} height={3} color={strength.color} />
              <span className="shrink-0 text-[10.5px] font-semibold" style={{ color: strength.color }}>
                {strength.label}
              </span>
            </div>
          )}
          <p className="mt-1.5 text-[10.5px]" style={{ color: "var(--ink3)" }}>
            At least 8 characters.
          </p>
        </div>

        <label className="flex cursor-pointer items-start gap-2.5">
          <input
            type="checkbox"
            checked={agreed}
            onChange={(e) => { setAgreed(e.target.checked); if (error) setError(""); }}
            className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-pointer"
            style={{ accentColor: "var(--em)" }}
          />
          <span className="text-[11.5px] leading-[1.5]" style={{ color: "var(--ink2)" }}>
            I agree to the Terms of Service and Privacy Policy.
          </span>
        </label>

        {error && (
          <Banner tone="bad" icon={<AlertCircle style={{ width: 13, height: 13 }} />}>{error}</Banner>
        )}

        <SubmitButton loading={loading} loadingLabel="Creating account…">Create account</SubmitButton>
      </form>

      <AuthFooterLink prompt="Already have an account?" href="/login" label="Sign in" />
    </AuthLayout>
  );
}
